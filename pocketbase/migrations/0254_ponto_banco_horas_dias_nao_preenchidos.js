/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0254 — REGRA DEFINITIVA DO BANCO DE HORAS (folha de ponto):
 * DIA NÃO PREENCHIDO NÃO GERA DÉBITO.
 *
 * Recalcula SOMENTE folhas em status 'Em preenchimento' (folhas já fechadas/
 * assinadas NÃO são tocadas — histórico permanece como assinado):
 * - dia FUTURO, dia de HOJE em andamento (entrada batida, saída vazia) ou dia de
 *   HOJE em branco: saldo_dia_minutos = 0, credito = 0, debito = 0,
 *   inconsistencia 'aguardando_preenchimento' (severidade info).
 * - FALTA INJUSTIFICADA: nunca entra no Banco de Horas — saldo_dia = 0 e o
 *   débito integral fica isolado em horas_compensar_minutos ('Horas a
 *   Descontar', repassada à contabilidade p/ desconto em salário).
 * - saldos da folha recompostos: Banco de Horas = soma dos saldo_dia (positivos
 *   e negativos) + saldo_inicial; Horas a Descontar = soma horas_compensar.
 *
 * Trata especificamente o caso verificado da Nicole de Toledo (L04, competência
 * nov/2026, folha 1n0j1duhsuaukmn): dias 23 (hoje em andamento), 24 e 25/11
 * (futuros) estavam gravados com saldo_dia −440 e poluíam o saldo da folha em
 * −2192. Idempotente: rodar de novo não muda nada (recalcula sempre pelos
 * lançamentos atuais).
 */
migrate(
  (app) => {
    const STATUS_RECALC = 'Em preenchimento'

    // ---- helpers locais (sem depender de código do front) ----
    const soData = (v) => String(v || '').split(/[T\s]/)[0]
    const hojeIso = () => {
      const d = new Date()
      const p = (n) => String(n).padStart(2, '0')
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    }

    function recalcularFolha(folha) {
      const lancs = app.findRecordsByFilter(
        'ponto_lancamentos_diarios',
        "folha_id = '" + folha.id + "'",
        'dia_ordem',
        100,
        0,
      )
      if (!lancs || lancs.length === 0) return { lancs: 0, diasZerados: 0 }

      const hoje = hojeIso()
      let diasZerados = 0
      let saldoNormal = 0
      let saldoFeriado = 0
      let horasCompensar = 0
      let totalTrabalhado = 0

      for (let i = 0; i < lancs.length; i++) {
        const lanc = lancs[i]
        const dataApenas = soData(lanc.get('data'))
        const tipoDia = String(
          lanc.get('tipo_dia') || (lanc.get('eh_folga') ? 'folga' : 'trabalho'),
        )
        const entrada = String(lanc.get('entrada') || '')
        const saida = String(lanc.get('saida') || '')
        const temEntrada = entrada !== ''
        const temSaida = saida !== ''
        const diaFuturo = dataApenas > hoje
        const diaHoje = dataApenas === hoje
        const prevista = Number(lanc.get('jornada_prevista_minutos')) || 0
        const tipoJornada = String(folha.get('tipo_jornada') || '8h')

        const atualizados = {}

        if (tipoDia === 'falta_injustificada') {
          // Falta injustificada: FORA do Banco de Horas — débito integral isolado
          // em horas_compensar ('Horas a Descontar'), saldo_dia = 0.
          atualizados['horas_trabalhadas_minutos'] = 0
          atualizados['jornada_prevista_minutos'] = prevista
          atualizados['credito_minutos'] = 0
          atualizados['debito_minutos'] = prevista
          atualizados['saldo_dia_minutos'] = 0
          atualizados['horas_compensar_minutos'] = prevista
        } else if (tipoDia === 'trabalho' && !lanc.get('eh_folga')) {
          const diaEmAndamento = diaHoje && temEntrada && !temSaida
          const diaEmBranco = diaHoje && !temEntrada && !temSaida
          if (diaFuturo || diaEmAndamento || diaEmBranco) {
            const motivo = diaFuturo
              ? 'Dia futuro aguardando preenchimento.'
              : diaEmAndamento
                ? 'Dia de hoje em andamento (saída ainda não batida): saldo aguardando preenchimento.'
                : 'Dia de hoje em branco aguardando preenchimento.'
            atualizados['horas_trabalhadas_minutos'] = 0
            atualizados['credito_minutos'] = 0
            atualizados['debito_minutos'] = 0
            atualizados['saldo_dia_minutos'] = 0
            atualizados['horas_compensar_minutos'] = 0
            atualizados['inconsistencias'] = JSON.stringify([
              { tipo: 'aguardando_preenchimento', mensagem: motivo, severidade: 'info' },
            ])
            // jornada prevista preservada
            if (prevista === 0) atualizados['jornada_prevista_minutos'] = prevista
            diasZerados++
          } else {
            // dia passado preenchido: normaliza falta injustificada residual —
            // débito integral vai para horas_compensar, não para o saldo do dia
            const debito = Number(lanc.get('debito_minutos')) || 0
            const credito = Number(lanc.get('credito_minutos')) || 0
            const comp = Number(lanc.get('horas_compensar_minutos')) || 0
            if (comp === 0 && debito > 0 && credito === 0 && !temSaida && !temEntrada) {
              atualizados['horas_trabalhadas_minutos'] = 0
              atualizados['saldo_dia_minutos'] = 0
              atualizados['horas_compensar_minutos'] = debito
              diasZerados++
            }
          }
        } else if (tipoDia === 'trabalho' && lanc.get('eh_folga')) {
          atualizados['saldo_dia_minutos'] = 0
          atualizados['credito_minutos'] = 0
          atualizados['debito_minutos'] = 0
          atualizados['horas_compensar_minutos'] = 0
        }

        if (Object.keys(atualizados).length > 0) {
          lanc.set(atualizados)
          app.save(lanc)
        }

        // recomposição dos saldos da folha (depois do save)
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
      folha.set({
        saldo_normal_minutos: saldoNormal + saldoInicialNormal,
        saldo_feriado_minutos: saldoFeriado + saldoInicialFeriado,
        saldo_horas_compensar_minutos: horasCompensar,
        total_horas_trabalhadas_minutos: totalTrabalhado,
      })
      app.save(folha)

      return { lancs: lancs.length, diasZerados }
    }

    // ---- Recalcula todas as folhas 'Em preenchimento' ----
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
      console.log('[0254] Falha ao buscar folhas: ' + e)
      return
    }

    let tocadas = 0
    for (let f = 0; f < folhas.length; f++) {
      try {
        const r = recalcularFolha(folhas[f])
        if (r.lancs > 0) tocadas++
        console.log(
          '[0254] Folha ' + folhas[f].id + ': ' + r.lancs + ' dias, ' + r.diasZerados + ' zerados',
        )
      } catch (e) {
        console.log('[0254] Falha na folha ' + folhas[f].id + ': ' + e)
      }
    }
    console.log('[0254] Folhas ' + STATUS_RECALC + ' recalculadas: ' + tocadas)
  },
  (app) => {
    // down: irreversível por design (regra nova substitui a antiga) — no-op
  },
)
