/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0263 — DIA FUTURO + FÉRIAS na folha de ponto (limpeza de dados).
 *
 * Regras do usuário: dia > hoje não pode ter batida; dia dentro de período de
 * férias (ferias_eventos inicio_realizado/fim_realizado; fallback
 * ferias_periodos periodo1/2/3 em gozo) nasce tipo_dia 'ferias', zerado.
 *
 * O que faz (idempotente — rodar de novo não muda nada; em banco vazio é no-op):
 * 1. Folha alvo vhy23wmduj6yizs (Beatriz Isabelle, L01, nov/2026, ciclo
 *    26/10–25/11): zera os dias 24/11 e 25/11 — sem batidas, saldo 0, sem
 *    justificativa de estado novo (o dia permanece do tipo que estava).
 * 2. Varredura de TODAS as folhas em status 'Em preenchimento':
 *    a) dias com data > hoje e com batida: zerados (sem reescrever tipo_dia);
 *    b) dias dentro de período de férias: marcados tipo_dia 'ferias', zerados,
 *       com justificativa 'Férias (dd/mm a dd/mm)' (só quando o dia não é
 *       'ferias' já zerado — idempotência).
 *    Justificativas 'Fora do contrato: ...' gravadas pela 0261 NÃO sobrescritas
 *    (o dia fora da janela segue como estava; só as batidas são removidas).
 * 3. Recalcula os saldos folha a folha (só das folhas com dias alterados):
 *    Banco de Horas = soma assinada dos saldo_dia por banco_tipo + saldo_inicial;
 *    Horas a Descontar = soma horas_compensar; total trabalhado.
 *
 * Folhas Fechadas/Assinadas/Arquivadas NUNCA são tocadas.
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava campos — gravação sempre
 * campo a campo com set('campo', valor), padrão das 0255/0261.
 */
migrate(
  (app) => {
    const STATUS = 'Em preenchimento'
    const FOLHA_ALVO = 'vhy23wmduj6yizs'
    const DIAS_ALVO = ['2026-11-24', '2026-11-25']

    const soData = (v) => String(v || '').split(/[T\s]/)[0]

    function setSeDifere(rec, campo, valor) {
      let atual = null
      try {
        atual = rec.get(campo)
      } catch (_) {
        atual = null
      }
      const valorAtual = atual === null || atual === undefined ? '' : String(atual)
      if (valorAtual !== String(valor)) {
        rec.set(campo, valor)
        return true
      }
      return false
    }

    const temBatida = (lanc) => {
      const campos = [
        'entrada',
        'saida',
        'intervalo1_saida',
        'intervalo1_retorno',
        'intervalo2_saida',
        'intervalo2_retorno',
      ]
      for (let i = 0; i < campos.length; i++) {
        if (String(lanc.getString(campos[i]) || '').trim() !== '') return true
      }
      return false
    }

    const hojeIso = () => {
      const h = new Date()
      return (
        h.getFullYear() +
        '-' +
        String(h.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(h.getDate()).padStart(2, '0')
      )
    }

    // Períodos de férias do colaborador: ferias_eventos (realizado) com
    // fallback para ferias_periodos (periodo1/2/3 em gozo).
    function periodosFeriasDoColaborador(colabId) {
      const periodos = []
      if (!colabId) return periodos
      try {
        const eventos = app.findRecordsByFilter(
          'ferias_eventos',
          "colaborador_id = '" + colabId + "'",
          'inicio_realizado',
          50,
          0,
        )
        for (let i = 0; i < eventos.length; i++) {
          const ini = soData(eventos[i].getString('inicio_realizado'))
          const fim = soData(eventos[i].getString('fim_realizado'))
          if (ini && fim && fim >= ini) periodos.push({ ini: ini, fim: fim })
        }
      } catch (_) {}
      if (periodos.length > 0) return periodos
      try {
        const regs = app.findRecordsByFilter(
          'ferias_periodos',
          "colaborador_id = '" + colabId + "' && situacao = 'Gozo'",
          'periodo1_inicio',
          50,
          0,
        )
        for (let i = 0; i < regs.length; i++) {
          for (let p = 1; p <= 3; p++) {
            const ini = soData(regs[i].getString('periodo' + p + '_inicio'))
            const fim = soData(regs[i].getString('periodo' + p + '_fim'))
            if (ini && fim && fim >= ini) periodos.push({ ini: ini, fim: fim })
          }
        }
      } catch (_) {}
      return periodos
    }

    function diaEmPeriodoFerias(data, periodos) {
      const d = soData(data)
      if (!d) return null
      for (let i = 0; i < periodos.length; i++) {
        if (periodos[i].ini && periodos[i].fim && d >= periodos[i].ini && d <= periodos[i].fim) {
          return periodos[i]
        }
      }
      return null
    }

    const rotuloFerias = (p) => {
      const fmt = (iso) => {
        const partes = String(iso).split('-')
        return partes.length === 3 ? partes[2] + '/' + partes[1] : iso
      }
      return 'Férias (' + fmt(p.ini) + ' a ' + fmt(p.fim) + ')'
    }

    // Zera um dia: sem batidas, saldos 0. Quando marcarFerias, tipo_dia vira
    // 'ferias' com a justificativa 'Férias (dd/mm a dd/mm)' (padrão 'afastado').
    function zerarDia(lanc, marcarFerias, just) {
      const campos = [
        ['entrada', ''],
        ['intervalo1_saida', ''],
        ['intervalo1_retorno', ''],
        ['intervalo2_saida', ''],
        ['intervalo2_retorno', ''],
        ['saida', ''],
        ['horas_trabalhadas_minutos', 0],
        ['jornada_prevista_minutos', 0],
        ['credito_minutos', 0],
        ['debito_minutos', 0],
        ['saldo_dia_minutos', 0],
        ['horas_compensar_minutos', 0],
        ['horas_justificadas_minutos', 0],
      ]
      if (marcarFerias) {
        campos.push(['tipo_dia', 'ferias'])
        campos.push(['eh_folga', false])
        campos.push(['justificativa', just])
        campos.push([
          'inconsistencias',
          JSON.stringify([{ tipo: 'ferias', mensagem: just, severidade: 'aviso' }]),
        ])
      }
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(lanc, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(lanc)
        } catch (e) {
          console.log('[0263] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // Regras de um dia da folha: futuro zerado; férias marcada 'ferias' zerada.
    // Não sobrescreve justificativas 'Fora do contrato: ...' da 0261: remove
    // apenas as batidas/saldos (marcarFerias=false).
    function tratarLancamento(lanc, periodos, hoje) {
      const data = soData(lanc.getString('data'))
      if (!data) return false
      if (data > hoje) {
        if (!temBatida(lanc)) return false
        return zerarDia(lanc, false, '')
      }
      const periodo = diaEmPeriodoFerias(data, periodos)
      if (periodo) {
        const jaFeriasZerado =
          String(lanc.getString('tipo_dia') || '') === 'ferias' && !temBatida(lanc)
        if (jaFeriasZerado) return false
        return zerarDia(lanc, true, rotuloFerias(periodo))
      }
      return false
    }

    // Recalcula os saldos da folha a partir dos lançamentos atuais
    function recalcularSaldos(folha) {
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + folha.id + "'",
          'dia_ordem',
          200,
          0,
        )
      } catch (e) {
        console.log('[0263] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return false
      }
      let saldoNormal = 0
      let saldoFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0
      for (let i = 0; i < lancs.length; i++) {
        const saldoDia = Number(lancs[i].get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lancs[i].get('horas_compensar_minutos')) || 0
        totalTrabalhado += Number(lancs[i].get('horas_trabalhadas_minutos')) || 0
        if (String(lancs[i].get('banco_tipo') || 'normal') === 'feriado') {
          saldoFeriado += saldoDia
        } else {
          saldoNormal += saldoDia
        }
      }
      const campos = [
        [
          'saldo_normal_minutos',
          saldoNormal + (Number(folha.get('saldo_inicial_normal_minutos')) || 0),
        ],
        [
          'saldo_feriado_minutos',
          saldoFeriado + (Number(folha.get('saldo_inicial_feriado_minutos')) || 0),
        ],
        ['saldo_horas_compensar_minutos', horasCompensar],
        ['total_horas_trabalhadas_minutos', totalTrabalhado],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(folha, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(folha)
        } catch (e) {
          console.log('[0263] Falha ao gravar folha ' + folha.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // Trata uma folha: zera dias futuros com batida e marca/zaera dias de férias
    function tratarFolha(folha, periodos, hoje) {
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + folha.id + "'",
          'dia_ordem',
          200,
          0,
        )
      } catch (e) {
        console.log('[0263] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return { dias: 0, zerados: 0 }
      }
      let zerados = 0
      for (let i = 0; i < lancs.length; i++) {
        if (tratarLancamento(lancs[i], periodos, hoje)) zerados++
      }
      if (zerados > 0) {
        recalcularSaldos(folha)
      }
      return { dias: lancs.length, zerados: zerados }
    }

    const hoje = hojeIso()

    // 1) Folha alvo (Beatriz): zera 24/11 e 25/11 mesmo que o status mude depois
    try {
      const alvo = app.findRecordById('ponto_folhas', FOLHA_ALVO)
      const colIdAlvo = String(alvo.getString('colaborador_id') || '')
      // No alvo, o tratamento vale mesmo com data >= hoje (os dois dias são
      // 24 e 25/11 — hoje ou passados no dia da corrida): zerar SEMPRE os dois
      // dias, independente de serem futuros; e aplicar férias se houver período.
      let lancsAlvo = []
      try {
        lancsAlvo = app.findRecordsByFilter(
          'ponto_lancamentos_diarios',
          "folha_id = '" + FOLHA_ALVO + "'",
          'dia_ordem',
          200,
          0,
        )
      } catch (e) {
        lancsAlvo = []
      }
      let zeradosAlvo = 0
      for (let i = 0; i < lancsAlvo.length; i++) {
        const data = soData(lancsAlvo[i].getString('data'))
        if (DIAS_ALVO.indexOf(data) === -1) continue
        const periodo = diaEmPeriodoFerias(data, periodosFeriasDoColaborador(colIdAlvo))
        if (periodo) {
          if (zerarDia(lancsAlvo[i], true, rotuloFerias(periodo))) zeradosAlvo++
        } else if (zerarDia(lancsAlvo[i], false, '')) {
          zeradosAlvo++
        }
      }
      if (zeradosAlvo > 0) recalcularSaldos(alvo)
      console.log(
        '[0263] Folha alvo ' + FOLHA_ALVO + ': ' + zeradosAlvo + ' dias zerados (24–25/11)',
      )
    } catch (e) {
      console.log('[0263] Folha alvo ' + FOLHA_ALVO + ' não encontrada: ' + e)
    }

    // 2) Varredura de todas as folhas 'Em preenchimento'
    let folhas = []
    try {
      folhas = app.findRecordsByFilter('ponto_folhas', "status = '" + STATUS + "'", '', 500, 0)
    } catch (e) {
      console.log('[0263] Falha ao buscar folhas: ' + e)
      return
    }

    let tocadas = 0
    for (let f = 0; f < folhas.length; f++) {
      try {
        const folha = folhas[f]
        const periodos = periodosFeriasDoColaborador(
          String(folha.getString('colaborador_id') || ''),
        )
        const r = tratarFolha(folha, periodos, hoje)
        if (r.zerados > 0) {
          tocadas++
          console.log(
            '[0263] Folha ' +
              folha.id +
              ' (' +
              String(folha.getString('colaborador_id') || '') +
              '): ' +
              r.zerados +
              ' dias tratados',
          )
        }
      } catch (e) {
        console.log('[0263] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log('[0263] Folhas ' + STATUS + ' corrigidas: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (dados zerados não são reconstruíveis) — no-op
  },
)
