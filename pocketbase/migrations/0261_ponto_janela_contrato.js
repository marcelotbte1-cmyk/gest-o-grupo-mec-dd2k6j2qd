/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0261 — JANELA DE CONTRATO na folha de ponto (limpeza de dados).
 *
 * Regra do usuário: a folha só pode ser preenchida a partir da data de início
 * do contrato (admissão) e até a data de rescisão, quando houver.
 *
 * O que faz (idempotente — rodar de novo não muda nada; em banco vazio é no-op):
 * 1. Folha alvo vhy23wmduj6yizs (Beatriz Isabelle, L01, nov/2026, ciclo
 *    26/10–25/11, admissão 17/11/2026): zera os dias 26/10 a 16/11 — sem
 *    batidas, saldo_dia 0, tipo_dia 'afastado' com justificativa
 *    'Fora do contrato: antes da admissão (17/11)'.
 * 2. Varredura de TODAS as folhas em status 'Em preenchimento': qualquer dia
 *    fora da janela (antes da data_admissao do colaborador ou após a
 *    data_rescisao, se houver) recebe o mesmo tratamento. Fallback: janela do
 *    contrato de trabalho (contratos_trabalho) quando o campo do colaborador
 *    estiver vazio.
 * 3. Recalcula os saldos das folhas tocadas (só dias dentro da janela contam):
 *    Banco de Horas = soma assinada dos saldo_dia por banco_tipo + saldo_inicial;
 *    Horas a Descontar = soma horas_compensar.
 *
 * Folhas Fechadas/Assinadas/Arquivadas NUNCA são tocadas.
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava campos — gravação sempre
 * campo a campo com set('campo', valor), padrão da 0255.
 */
migrate(
  (app) => {
    const STATUS = 'Em preenchimento'
    const FOLHA_ALVO = 'vhy23wmduj6yizs'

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

    // Janela do colaborador: data_admissao/data_rescisao; fallback contratos_trabalho
    function janelaDoColaborador(colabId) {
      const janela = { admissao: '', rescisao: '' }
      if (!colabId) return janela
      try {
        const colab = app.findRecordById('colaboradores', colabId)
        janela.admissao = soData(colab.getString('data_admissao'))
        janela.rescisao = soData(colab.getString('data_rescisao'))
      } catch (_) {}
      if (!janela.admissao || !janela.rescisao) {
        try {
          const contratos = app.findRecordsByFilter(
            'contratos_trabalho',
            "colaborador_id = '" + colabId + "' && excluido_em = ''",
            '-data_inicio',
            20,
            0,
          )
          for (let i = 0; i < contratos.length; i++) {
            if (!janela.admissao) janela.admissao = soData(contratos[i].getString('data_inicio'))
            if (!janela.rescisao) janela.rescisao = soData(contratos[i].getString('data_rescisao'))
          }
        } catch (_) {}
      }
      return janela
    }

    function diaForaDaJanela(data, janela) {
      const d = soData(data)
      if (!d) return false
      if (janela.admissao && d < janela.admissao) return true
      if (janela.rescisao && d > janela.rescisao) return true
      return false
    }

    function rotuloAviso(data, janela) {
      const d = soData(data)
      const fmt = (iso) => {
        const p = String(iso).split('-')
        return p.length === 3 ? p[2] + '/' + p[1] : iso
      }
      if (janela.admissao && d && d < janela.admissao) {
        return 'Fora do contrato: antes da admissão (' + fmt(janela.admissao) + ')'
      }
      if (janela.rescisao && d && d > janela.rescisao) {
        return 'Fora do contrato: após a rescisão (' + fmt(janela.rescisao) + ')'
      }
      return 'Fora do contrato'
    }

    // Zera o dia fora da janela: sem batidas, saldo 0, tipo 'afastado' + aviso.
    // Retorna true quando algo de fato mudou (idempotência).
    function zerarDiaFora(lanc, janela) {
      const data = lanc.getString('data')
      if (!diaForaDaJanela(data, janela)) return false

      const just = rotuloAviso(data, janela)
      const campos = [
        ['tipo_dia', 'afastado'],
        ['eh_folga', false],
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
        [
          'inconsistencias',
          JSON.stringify([{ tipo: 'fora_do_contrato', mensagem: just, severidade: 'aviso' }]),
        ],
        ['justificativa', just],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(lanc, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(lanc)
        } catch (e) {
          console.log('[0261] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          return false
        }
      }
      return mudou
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
        console.log('[0261] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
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
          console.log('[0261] Falha ao gravar folha ' + folha.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // Trata uma folha: zera dias fora da janela e recalcula saldos
    function tratarFolha(folha, janela) {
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
        console.log('[0261] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return { dias: 0, zerados: 0 }
      }
      let zerados = 0
      for (let i = 0; i < lancs.length; i++) {
        if (zerarDiaFora(lancs[i], janela)) zerados++
      }
      if (zerados > 0) {
        recalcularSaldos(folha)
      }
      return { dias: lancs.length, zerados: zerados }
    }

    // 1) Folha alvo (Beatriz) — tratada mesmo se o status mudar depois
    try {
      const alvo = app.findRecordById('ponto_folhas', FOLHA_ALVO)
      const j = janelaDoColaborador(String(alvo.getString('colaborador_id') || ''))
      const r = tratarFolha(alvo, j)
      console.log(
        '[0261] Folha alvo ' + FOLHA_ALVO + ': ' + r.dias + ' dias, ' + r.zerados + ' zerados',
      )
    } catch (e) {
      console.log('[0261] Folha alvo ' + FOLHA_ALVO + ' não encontrada: ' + e)
    }

    // 2) Varredura de todas as folhas 'Em preenchimento'
    let folhas = []
    try {
      folhas = app.findRecordsByFilter('ponto_folhas', "status = '" + STATUS + "'", '', 500, 0)
    } catch (e) {
      console.log('[0261] Falha ao buscar folhas: ' + e)
      return
    }

    let tocadas = 0
    for (let f = 0; f < folhas.length; f++) {
      try {
        const folha = folhas[f]
        const j = janelaDoColaborador(String(folha.getString('colaborador_id') || ''))
        if (!j.admissao && !j.rescisao) continue
        const r = tratarFolha(folha, j)
        if (r.zerados > 0) {
          tocadas++
          console.log(
            '[0261] Folha ' +
              folha.id +
              ' (' +
              String(folha.getString('colaborador_id') || '') +
              '): ' +
              r.zerados +
              ' dias zerados (admissao ' +
              (j.admissao || '—') +
              ', rescisao ' +
              (j.rescisao || '—') +
              ')',
          )
        }
      } catch (e) {
        console.log('[0261] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log('[0261] Folhas ' + STATUS + ' corrigidas: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (dados zerados não são reconstruíveis) — no-op
  },
)
