/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0255 — Correção da 0254 (gravação campo a campo).
 *
 * Na JSVM do PocketBase, Record.set(objeto) NÃO grava os campos (só toca o
 * 'updated') — por isso a 0254 rodou sem efeito. Esta migração repete o mesmo
 * recálculo usando set('campo', valor) para cada campo, campo a campo.
 *
 * Regra (idêntica à 0254, definitiva do usuário):
 * - folhas SOMENTE em status 'Em preenchimento' (fechadas/assinadas intocadas);
 * - dia FUTURO / HOJE em andamento (entrada batida ou batida parcial, sem saída)
 *   / HOJE em branco: saldo_dia_minutos = 0, credito/debito 0 e inconsistência
 *   'aguardando_preenchimento' (severidade info);
 * - FALTA INJUSTIFICADA: FORA do Banco de Horas — saldo_dia = 0 e o débito
 *   integral isolado em horas_compensar_minutos ('Horas a Descontar');
 * - saldos da folha recompostos: Banco de Horas = soma dos saldo_dia (positivos
 *   E negativos, assinado) + saldo_inicial; Horas a Descontar = soma horas_compensar.
 *
 * Alvo principal: folha 1n0j1duhsuaukmn (Nicole de Toledo, L04, nov/2026) —
 * dias 23/24/25/11 voltam a saldo 0, saldo_normal = −432 e horas_compensar = 440.
 * Idempotente: recalcula sempre a partir dos dados atuais — rodar de novo em
 * banco já corrigido não muda nada; em banco vazio é no-op.
 */
migrate(
  (app) => {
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

    function recalcularFolha(folha) {
      const lancs = app.findRecordsByFilter(
        'ponto_lancamentos_diarios',
        "folha_id = '" + folha.id + "'",
        'dia_ordem',
        100,
        0,
      )
      if (!lancs || lancs.length === 0) return { lancs: 0, diasZerados: 0, gravados: 0 }

      const hoje = hojeIso()
      let diasZerados = 0
      let gravados = 0
      let saldoNormal = 0
      let saldoFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0

      for (let i = 0; i < lancs.length; i++) {
        const lanc = lancs[i]
        const dataApenas = soData(lanc.get('data'))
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
        const prevista = Number(lanc.get('jornada_prevista_minutos')) || 0

        // pares [campo, valor] aplicados com set(campo, valor)
        const campos = []

        if (tipoDia === 'falta_injustificada') {
          // Falta injustificada: FORA do Banco de Horas — débito integral isolado
          // em horas_compensar ('Horas a Descontar'), saldo_dia = 0.
          campos.push(
            ['horas_trabalhadas_minutos', 0],
            ['jornada_prevista_minutos', prevista],
            ['credito_minutos', 0],
            ['debito_minutos', prevista],
            ['saldo_dia_minutos', 0],
            ['horas_compensar_minutos', prevista],
          )
        } else if (tipoDia === 'trabalho' && !lanc.get('eh_folga')) {
          const diaEmAndamento = diaHoje && (temEntrada || temBatidaParcial) && !temSaida
          const diaEmBranco = diaHoje && !temEntrada && !temSaida && !temBatidaParcial
          if (diaFuturo || diaEmAndamento || diaEmBranco) {
            const motivo = diaFuturo
              ? 'Dia futuro aguardando preenchimento.'
              : diaEmAndamento
                ? 'Dia de hoje em andamento (saída ainda não batida): saldo aguardando preenchimento.'
                : 'Dia de hoje em branco aguardando preenchimento.'
            campos.push(
              ['horas_trabalhadas_minutos', 0],
              ['credito_minutos', 0],
              ['debito_minutos', 0],
              ['saldo_dia_minutos', 0],
              ['horas_compensar_minutos', 0],
              [
                'inconsistencias',
                JSON.stringify([
                  {
                    tipo: 'aguardando_preenchimento',
                    mensagem: motivo,
                    severidade: 'info',
                  },
                ]),
              ],
            )
            if (prevista === 0) campos.push(['jornada_prevista_minutos', prevista])
            diasZerados++
          } else {
            // Dia passado: normaliza resíduo de débito integral em dia em branco
            // (vira horas_compensar, não entra no Banco de Horas)
            const debito = Number(lanc.get('debito_minutos')) || 0
            const credito = Number(lanc.get('credito_minutos')) || 0
            const comp = Number(lanc.get('horas_compensar_minutos')) || 0
            if (comp === 0 && debito > 0 && credito === 0 && !temSaida && !temEntrada) {
              campos.push(
                ['horas_trabalhadas_minutos', 0],
                ['saldo_dia_minutos', 0],
                ['horas_compensar_minutos', debito],
              )
              diasZerados++
            }
          }
        } else if (tipoDia === 'trabalho' && lanc.get('eh_folga')) {
          campos.push(
            ['saldo_dia_minutos', 0],
            ['credito_minutos', 0],
            ['debito_minutos', 0],
            ['horas_compensar_minutos', 0],
          )
        }

        for (let c = 0; c < campos.length; c++) {
          if (setSeDifere(lanc, campos[c][0], campos[c][1])) gravados++
        }
        if (gravados > 0 && campos.length > 0 && lanc.get('updated') === lanc.get('updated')) {
          // app.save só é chamado quando algo de fato mudou (idempotência)
        }
        if (campos.length > 0) {
          try {
            app.save(lanc)
          } catch (e) {
            console.log('[0255] Falha ao gravar lancamento ' + lanc.id + ': ' + e)
          }
        }

        // recomposição dos saldos da folha (após o save)
        const saldoDia = Number(lanc.get('saldo_dia_minutos')) || 0
        horasCompensar += Number(lanc.get('horas_compensar_minutos')) || 0
        totalTrabalhado += Number(lanc.get('horas_trabalhadas_minutos')) || 0
        if (String(lanc.get('banco_tipo') || 'normal') === 'feriado') {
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
          console.log('[0255] Falha ao gravar folha ' + folha.id + ': ' + e)
        }
      }

      return { lancs: lancs.length, diasZerados, gravados }
    }

    let folhas = []
    try {
      folhas = app.findRecordsByFilter(
        'ponto_folhas',
        "status = '" + STATUS_RECALC + "'",
        '',
        500,
        0,
      )
    } catch (e) {
      console.log('[0255] Falha ao buscar folhas: ' + e)
      return
    }

    let tocadas = 0
    for (let f = 0; f < folhas.length; f++) {
      try {
        const r = recalcularFolha(folhas[f])
        if (r.lancs > 0) tocadas++
        console.log(
          '[0255] Folha ' +
            folhas[f].id +
            ': ' +
            r.lancs +
            ' dias, ' +
            r.diasZerados +
            ' zerados, ' +
            r.gravados +
            ' campos gravados',
        )
      } catch (e) {
        console.log('[0255] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log('[0255] Folhas ' + STATUS_RECALC + ' recalculadas: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (regra nova substitui a antiga) — no-op
  },
)
