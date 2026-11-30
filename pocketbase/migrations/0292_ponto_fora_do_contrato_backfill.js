/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0292 — Dia FORA DO CONTRATO gravado com tipo errado gera falta indevida.
 *
 * Caso real: Diana Aline (L04), folha 44lyu8l789p4mj2 (ciclo 11/2026,
 * 26/10–25/11, admissão 03/11). O dia 26/10 ficou gravado como tipo_dia
 * 'trabalho' com jornada_prevista 440 e debito_minutos 440 (falta injustificada
 * de 07:20 em 'Horas a Descontar'), embora a justificativa JÁ dissesse
 * 'Fora do contrato: antes da admissão (03/11)' — caminho antigo que aplicava o
 * aviso sem converter o tipo (corrigido no motor na 0.0.794, aqui é o backfill).
 *
 * O que faz (idempotente — rodar de novo não muda nada; banco vazio é no-op):
 * 1. Folha alvo 44lyu8l789p4mj2 tratada explicitamente (mesmo que o status mude).
 * 2. Varredura das folhas em 'Em preenchimento' e 'Conferência' (Fechada/
 *    Assinada/Arquivada NUNCA são tocadas): todo dia que
 *    (a) esteja fora da janela de contrato (antes da admissão / após a rescisão
 *        do contrato vigente — mesma regra de recontratação da 0284), OU
 *    (b) carregue justificativa iniciada por 'Fora do contrato'
 *    e NÃO esteja corretamente como 'afastado' zerado → vira 'afastado' com
 *    jornada 0, débito 0, horas_compensar 0, horas_justificadas 0, sem batidas,
 *    com o aviso 'fora_do_contrato' nas inconsistências.
 * 3. Recalcula os saldos das folhas tocadas a partir dos lançamentos regravados
 *    (mesma régua da 0285): Banco de Horas = soma assinada de saldo_dia por
 *    banco_tipo + saldo_inicial; Horas a Descontar = soma horas_compensar;
 *    total trabalhado e total justificado recompostos.
 *
 * IMPORTANTE (JSVM): Record.set(objeto) NÃO grava — sempre campo a campo com
 * set('campo', valor), padrão da 0255/0261; sem transação.
 */
migrate(
  (app) => {
    const STATUS = ['Em preenchimento', 'Conferência']
    const FOLHA_ALVO = '44lyu8l789p4mj2'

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

    // Janela do colaborador: data_admissao/data_rescisao; fallback contratos_trabalho.
    // Recontratação: rescisão só vale do contrato vigente (Ativo/Prorrogado/Efetivado).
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
          let vigente = false
          let rescisaoVigente = ''
          let primeiraRescisao = ''
          for (let i = 0; i < contratos.length; i++) {
            const sit = String(contratos[i].getString('situacao') || '').trim()
            if (!janela.admissao) {
              janela.admissao = soData(contratos[i].getString('data_inicio'))
            }
            const fim = soData(contratos[i].getString('data_rescisao'))
            if (!primeiraRescisao && fim) primeiraRescisao = fim
            if (sit === 'Ativo' || sit === 'Prorrogado' || sit === 'Efetivado') {
              vigente = true
              if (!rescisaoVigente && fim) rescisaoVigente = fim
            }
          }
          if (!janela.rescisao) {
            janela.rescisao = vigente ? rescisaoVigente : primeiraRescisao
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

    // Converte o dia para o estado correto 'fora do contrato'. Retorna true
    // quando algo de fato mudou (idempotência).
    function corrigirDiaFora(lanc, janela) {
      const data = lanc.getString('data')
      const fora = diaForaDaJanela(data, janela)
      const just = String(lanc.getString('justificativa') || '')
      const marcadoFora = just.indexOf('Fora do contrato') === 0
      if (!fora && !marcadoFora) return false

      const jaCorreto =
        lanc.getString('tipo_dia') === 'afastado' &&
        (Number(lanc.get('jornada_prevista_minutos')) || 0) === 0 &&
        (Number(lanc.get('debito_minutos')) || 0) === 0 &&
        (Number(lanc.get('horas_compensar_minutos')) || 0) === 0 &&
        (Number(lanc.get('horas_justificadas_minutos')) || 0) === 0
      if (jaCorreto) return false

      const aviso = fora ? rotuloAviso(data, janela) : just || 'Fora do contrato'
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
          JSON.stringify([{ tipo: 'fora_do_contrato', mensagem: aviso, severidade: 'aviso' }]),
        ],
        ['justificativa', aviso],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(lanc, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(lanc)
        } catch (e) {
          console.log('[0292] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // Recalcula os saldos da folha a partir dos lançamentos regravados (régua 0285)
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
        console.log('[0292] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return false
      }
      let saldoNormal = 0
      let saldoFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0
      let totalJustificado = 0
      for (let i = 0; i < lancs.length; i++) {
        const saldoDia = Number(lancs[i].get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lancs[i].get('horas_compensar_minutos')) || 0
        totalTrabalhado += Number(lancs[i].get('horas_trabalhadas_minutos')) || 0
        totalJustificado += Number(lancs[i].get('horas_justificadas_minutos')) || 0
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
        ['total_horas_justificadas_minutos', totalJustificado],
      ]
      let mudou = false
      for (let c = 0; c < campos.length; c++) {
        if (setSeDifere(folha, campos[c][0], campos[c][1])) mudou = true
      }
      if (mudou) {
        try {
          app.save(folha)
        } catch (e) {
          console.log('[0292] Falha ao gravar folha ' + folha.id + ': ' + e)
          return false
        }
      }
      return mudou
    }

    // Trata uma folha: corrige os dias fora do contrato e recalcula saldos
    function tratarFolha(folha) {
      const janela = janelaDoColaborador(String(folha.getString('colaborador_id') || ''))
      if (!janela.admissao && !janela.rescisao) return 0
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
        console.log('[0292] Falha ao buscar lancamentos da folha ' + folha.id + ': ' + e)
        return 0
      }
      let corrigidos = 0
      for (let i = 0; i < lancs.length; i++) {
        if (corrigirDiaFora(lancs[i], janela)) corrigidos++
      }
      if (corrigidos > 0) {
        recalcularSaldos(folha)
      }
      return corrigidos
    }

    // 1) Folha alvo (Diana Aline, L04, 11/2026) — tratada mesmo se o status mudar
    try {
      const alvo = app.findRecordById('ponto_folhas', FOLHA_ALVO)
      const n = tratarFolha(alvo)
      console.log('[0292] Folha alvo ' + FOLHA_ALVO + ': ' + n + ' dias corrigidos')
    } catch (e) {
      console.log('[0292] Folha alvo ' + FOLHA_ALVO + ' não encontrada: ' + e)
    }

    // 2) Varredura das folhas abertas ('Em preenchimento' e 'Conferência')
    let tocadas = 0
    for (let s = 0; s < STATUS.length; s++) {
      let folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          "status = '" + STATUS[s] + "'",
          'created',
          500,
          0,
        )
      } catch (e) {
        console.log('[0292] Falha ao buscar folhas "' + STATUS[s] + '": ' + e)
        continue
      }
      for (let f = 0; f < folhas.length; f++) {
        try {
          const n = tratarFolha(folhas[f])
          if (n > 0) {
            tocadas++
            console.log(
              '[0292] Folha ' +
                folhas[f].id +
                ' (' +
                String(folhas[f].getString('colaborador_id') || '') +
                '): ' +
                n +
                ' dias corrigidos',
            )
          }
        } catch (e) {
          console.log('[0292] Falha na folha ' + folhas[f].id + ': ' + e)
        }
      }
    }
    console.log('[0292] Folhas corrigidas no total: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (dados zerados não são reconstruíveis) — no-op
  },
)
