/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0267 — Ponto L08: backfill da jornada 440 (7h20) nas folhas existentes.
 *
 * Recalcula os lançamentos das folhas da L08 (hev3e8a658yxv9a, TODAS as
 * competências) usando jornada prevista de 440 min para TODOS os dias seg–sáb,
 * e recomosta os saldos das folhas. MATRIZ DE DECISÃO DO USUÁRIO (idêntica à
 * 0255/0264): RECALCULA SOMENTE folhas em status 'Em preenchimento' — folhas
 * Fechadas/Assinadas/Arquivadas ficam como estão; a reabertura pelo fluxo
 * existente as recalcula se necessário.
 *
 * Mesma matemática do front (recalcularDia em src/lib/pontoCalculos.ts):
 * - trabalho: prevista = 440 (seg–sáb, sobrepõe rua 480/240 e sábado sem limite);
 *   trabalhado = (saída − entrada) − intervalos; dia futuro/hoje em andamento ou
 *   em branco = saldo 0 ('aguardando_preenchimento', severidade info);
 * - falta injustificada: FORA do Banco de Horas — débito integral isolado em
 *   horas_compensar, saldo_dia = 0;
 * - falta justificada: débito integral, saldo_dia = −prevista;
 * - banco_tipo e domingos/feriados preservados (só a jornada muda);
 * - saldos da folha recompostos campo a campo (JSVM: sem objeto em Record.set(),
 *   sem runTransaction).
 *
 * Idempotente: roda sempre a partir dos dados atuais — em banco já corrigido não
 * muda nada (grava só campo que difere); em banco vazio é no-op.
 */
migrate(
  (app) => {
    const LOJA_L08_ID = 'hev3e8a658yxv9a'
    const JORNADA = 440
    const STATUS_RECALC = 'Em preenchimento'

    const soData = (v) => String(v || '').split(/[T\s]/)[0]
    const hojeIso = () => {
      const d = new Date()
      const p = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    }

    function setSeDifere(rec, campo, valor) {
      const atual = rec.get(campo)
      const valorAtual = atual === null || atual === undefined ? '' : String(atual)
      if (valorAtual !== String(valor)) {
        rec.set(campo, valor)
        return true
      }
      return false
    }

    function minutosEntre(ini, fim) {
      const p = (s) => String(s || '').split(':')
      const a = p(ini)
      const b = p(fim)
      const h1 = Number(a[0]) || 0
      const m1 = Number(a[1]) || 0
      const h2 = Number(b[0]) || 0
      const m2 = Number(b[1]) || 0
      let min = h2 * 60 + m2 - (h1 * 60 + m1)
      if (min < 0) min += 24 * 60
      return min
    }

    function calcIntervalos(lanc) {
      let total = 0
      const i1s = String(lanc.get('intervalo1_saida') || '')
      const i1r = String(lanc.get('intervalo1_retorno') || '')
      const i2s = String(lanc.get('intervalo2_saida') || '')
      const i2r = String(lanc.get('intervalo2_retorno') || '')
      if (i1s && i1r) total += minutosEntre(i1s, i1r)
      if (i2s && i2r) total += minutosEntre(i2s, i2r)
      return total
    }

    function recalcularFolha(folha) {
      const lancs = app.findRecordsByFilter(
        'ponto_lancamentos_diarios',
        "folha_id = '" + folha.id + "'",
        'dia_ordem',
        100,
        0,
      )
      if (!lancs || lancs.length === 0) return { lancs: 0, tocados: 0 }

      const hoje = hojeIso()
      let tocados = 0
      let saldoNormal = 0
      let saldoFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0

      for (let i = 0; i < lancs.length; i++) {
        const lanc = lancs[i]
        const dataApenas = soData(lanc.get('data'))
        const diaSemana = String(lanc.get('dia_semana') || '').toUpperCase()
        const tipoDia = String(
          lanc.get('tipo_dia') || (lanc.get('eh_folga') ? 'folga_semanal' : 'trabalho'),
        )
        const temEntrada = String(lanc.get('entrada') || '') !== ''
        const temSaida = String(lanc.get('saida') || '') !== ''
        const temIntervalo =
          String(lanc.get('intervalo1_saida') || '') !== '' ||
          String(lanc.get('intervalo1_retorno') || '') !== '' ||
          String(lanc.get('intervalo2_saida') || '') !== '' ||
          String(lanc.get('intervalo2_retorno') || '') !== ''
        const temBatidaParcial = temEntrada !== temSaida && !temIntervalo
        const diaFuturo = dataApenas > hoje
        const diaHoje = dataApenas === hoje
        const previstaAntes = Number(lanc.get('jornada_prevista_minutos')) || 0
        const bancoTipo = String(lanc.get('banco_tipo') || 'normal')

        const ehDiaEscala440 =
          !diaFuturo && diaSemana !== 'DOM' && !lanc.get('eh_folga') && tipoDia !== 'ferias'

        const campos = []

        if (tipoDia === 'trabalho' && !lanc.get('eh_folga')) {
          const diaEmAndamento = diaHoje && (temEntrada || temBatidaParcial) && !temSaida
          const diaEmBranco = diaHoje && !temEntrada && !temSaida && !temBatidaParcial

          if (diaFuturo || diaEmAndamento || diaEmBranco) {
            // Igual ao front: dia futuro/hoje em andamento/hoje em branco = saldo 0
            campos.push(
              ['horas_trabalhadas_minutos', 0],
              ['credito_minutos', 0],
              ['debito_minutos', 0],
              ['saldo_dia_minutos', 0],
              ['horas_compensar_minutos', 0],
            )
          } else if (ehDiaEscala440) {
            // Dia seg–sáb já passado: jornada prevista 440 (sobrepõe 480/240 e
            // a exceção de sábado sem limite) e matemática idêntica ao front.
            const entrada = String(lanc.get('entrada') || '')
            const saida = String(lanc.get('saida') || '')
            let trabalhado = 0
            if (entrada && saida) {
              trabalhado = minutosEntre(entrada, saida) - calcIntervalos(lanc)
              if (trabalhado < 0) trabalhado = 0
            }
            const saldoDia = trabalhado - JORNADA
            const credito = saldoDia > 0 ? saldoDia : 0
            const debito = saldoDia < 0 ? -saldoDia : 0

            campos.push(
              ['jornada_prevista_minutos', JORNADA],
              ['horas_trabalhadas_minutos', trabalhado],
              ['credito_minutos', credito],
              ['debito_minutos', debito],
              ['saldo_dia_minutos', saldoDia],
              ['horas_compensar_minutos', 0],
            )
          }
        }

        let mudou = false
        for (let c = 0; c < campos.length; c++) {
          if (setSeDifere(lanc, campos[c][0], campos[c][1])) mudou = true
        }
        if (mudou) {
          try {
            app.save(lanc)
            tocados++
          } catch (e) {
            console.log('[0267] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          }
        }

        // recomposição dos saldos da folha (após o save)
        const saldoDia = Number(lanc.get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lanc.get('horas_compensar_minutos')) || 0
        totalTrabalhado += Number(lanc.get('horas_trabalhadas_minutos')) || 0
        if (bancoTipo === 'feriado') {
          saldoFeriado += saldoDia
        } else {
          saldoNormal += saldoDia
        }
      }

      const saldoInicialNormal = Number(folha.get('saldo_inicial_normal_minutos')) || 0
      const saldoInicialFeriado = Number(folha.get('saldo_inicial_feriado_minutos')) || 0
      const novosSaldos = [
        ['saldo_normal_minutos', saldoNormal + saldoInicialNormal],
        ['saldo_feriado_minutos', saldoFeriado + saldoInicialFeriado],
        ['saldo_horas_compensar_minutos', horasCompensar],
        ['total_horas_trabalhadas_minutos', totalTrabalhado],
      ]
      let folhaMudou = false
      for (let c = 0; c < novosSaldos.length; c++) {
        if (setSeDifere(folha, novosSaldos[c][0], novosSaldos[c][1])) folhaMudou = true
      }
      if (folhaMudou) {
        try {
          app.save(folha)
        } catch (e) {
          console.log('[0267] Falha ao gravar folha ' + folha.id + ': ' + e)
        }
      }

      return { lancs: lancs.length, tocados }
    }

    // Folhas da L08 (loja_atuante_id = L08) em 'Em preenchimento', todas as competências
    let folhas = []
    try {
      folhas = app.findRecordsByFilter(
        'ponto_folhas',
        "loja_atuante_id = '" + LOJA_L08_ID + "' && status = '" + STATUS_RECALC + "'",
        '',
        0,
        0,
      )
    } catch (e) {
      console.log('[0267] Falha ao buscar folhas da L08: ' + e)
      return
    }

    let tocadas = 0
    for (let f = 0; f < folhas.length; f++) {
      try {
        const r = recalcularFolha(folhas[f])
        if (r.lancs > 0) tocadas++
        console.log(
          '[0267] Folha ' + folhas[f].id + ': ' + r.lancs + ' dias, ' + r.tocados + ' gravados',
        )
      } catch (e) {
        console.log('[0267] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log('[0267] Folhas L08 ' + STATUS_RECALC + ' recalculadas: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (jornada 440 vira regra da L08) — no-op
  },
)
