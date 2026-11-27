/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0285 — Recalcular os saldos das folhas em aberto (dessincronização
 * do Banco de Horas).
 *
 * Causa raiz: o hook ponto_batch.js gravava os dias com $app.save(rec) e NUNCA
 * regravava saldo_normal_minutos / saldo_feriado_minutos em ponto_folhas — a
 * folha ficava atrás da soma real dos dias (caso real: 2:38 gravado contra
 * 2:53 de dias + 6:45 de acumulado = 9:38 no card do cabeçalho).
 *
 * Regra (mesma régua da 0255, definitiva do usuário):
 * - folhas SOMENTE em status 'Em preenchimento' e 'Conferência' (fechadas/
 *   assinadas/arquivadas ficam exatamente como estão — histórico assinado é
 *   imutável);
 * - saldo = soma de saldo_dia_minutos dos lançamentos (separando eh_feriado,
 *   positivos E negativos, assinado) + saldo_inicial da própria folha;
 * - FALTA INJUSTIFICADA nunca entra no Banco de Horas (o saldo_dia do dia já é
 *   0 para ela, gravado pelo front — aqui é espelho fiel, sem regra extra);
 * - Horas a Descontar (saldo_horas_compensar_minutos), total trabalhado e
 *   total justificado também recompostos dos lançamentos.
 *
 * JSVM (obrigatório): set('campo', valor) campo a campo — Record.set(objeto)
 * NÃO grava; sem $app.runTransaction. Idempotente: recalcula sempre a partir
 * dos dados atuais — rodar em banco já correto não muda nada; banco vazio é
 * no-op.
 */
migrate(
  (app) => {
    const STATUSES = ['Em preenchimento', 'Conferência']
    let recalc = 0
    let falhas = 0

    for (let s = 0; s < STATUSES.length; s++) {
      let folhas = []
      try {
        folhas = app.findRecordsByFilter(
          'ponto_folhas',
          "status = '" + STATUSES[s] + "'",
          'created',
          500,
          0,
        )
      } catch (_) {
        folhas = []
      }
      if (!folhas || folhas.length === 0) continue

      for (let i = 0; i < folhas.length; i++) {
        const folha = folhas[i]
        if (!folha) continue
        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'ponto_lancamentos_diarios',
            "folha_id = '" + folha.id + "'",
            'dia_ordem',
            500,
            0,
          )
        } catch (_) {
          lancs = []
        }

        let normalMes = 0
        let feriadoMes = 0
        let compensar = 0
        let trabalhado = 0
        let justificado = 0
        if (lancs && lancs.length > 0) {
          for (let j = 0; j < lancs.length; j++) {
            const l = lancs[j]
            if (!l) continue
            const sd = l.getInt('saldo_dia_minutos') || 0
            if (l.getBool('eh_feriado')) {
              feriadoMes += sd
            } else {
              normalMes += sd
            }
            compensar += l.getInt('horas_compensar_minutos') || 0
            trabalhado += l.getInt('horas_trabalhadas_minutos') || 0
            justificado += l.getInt('horas_justificadas_minutos') || 0
          }
        }

        folha.set(
          'saldo_normal_minutos',
          normalMes + (folha.getInt('saldo_inicial_normal_minutos') || 0),
        )
        folha.set(
          'saldo_feriado_minutos',
          feriadoMes + (folha.getInt('saldo_inicial_feriado_minutos') || 0),
        )
        folha.set('saldo_horas_compensar_minutos', compensar)
        folha.set('total_horas_trabalhadas_minutos', trabalhado)
        folha.set('total_horas_justificadas_minutos', justificado)
        try {
          app.save(folha)
          recalc++
        } catch (erroSave) {
          falhas++
          console.warn(
            '0285: falha ao regravar folha ' +
              folha.id +
              ': ' +
              String((erroSave && erroSave.message) || erroSave || ''),
          )
        }
      }
    }

    console.log('0285: folhas recalculadas = ' + recalc + ', falhas = ' + falhas)
  },
  (app) => {
    // Reversão não destrutiva: nada a desfazer — os valores anteriores não são
    // reconstituíveis e o próximo salvamento da folha regrava os saldos.
  },
)
