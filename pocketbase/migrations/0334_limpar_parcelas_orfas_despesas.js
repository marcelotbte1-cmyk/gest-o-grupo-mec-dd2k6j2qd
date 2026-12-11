/// <reference path="../../pb_migrations_types.d.ts" />
/**
 * 0334 — LIMPEZA DE DESPESAS_PARCELAS ÓRFÃS
 *
 * Problema real: a Grade Dia a Dia (Regime de Caixa) em /despesas lê
 * despesas_parcelas Pagas (posicionadas por data_pagamento) enquanto a listagem
 * detalhada lê despesas_lancamentos. Lançamentos excluídos antes da cascata
 * explícita deixaram parcelas órfãs, que continuavam somando na grade.
 * Caso concreto: parcelas 2nwbytxsoye61xp e gube3cwbhw26ikv (lançamentos
 * ah8mu88lo75hmf0 e gblfkt2db3okcol, competência 2026-01, pagas em 01/07/2026)
 * inflavam jul/26 da L02 em R$ 514,99.
 *
 * Ação: apagar toda parcela cujo lancamento_id não exista mais em
 * despesas_lancamentos. Idempotente: numa base já limpa não faz nada.
 * O relatório em console mostra contagem e valor para conferência com a
 * planilha (fonte da verdade).
 */
migrate(
  (app) => {
    const db = app.db()

    // 1. Contagem e valor ANTES (relatório para conferência centavo a centavo)
    let qtdAntes = 0
    let totalAntes = 0
    try {
      const res = db
        .newQuery(
          `SELECT COUNT(*) AS qtd, COALESCE(SUM(valor), 0) AS total
           FROM despesas_parcelas p
           WHERE COALESCE(p.lancamento_id, '') != ''
             AND NOT EXISTS (
               SELECT 1 FROM despesas_lancamentos l WHERE l.id = p.lancamento_id
             )`,
        )
        .all()
      if (res.length > 0) {
        qtdAntes = Number(res[0].get('qtd')) || 0
        totalAntes = Number(res[0].get('total')) || 0
      }
    } catch (e) {
      console.warn('[0334] erro ao contar órfãs: ' + e)
    }

    // 2. Exclusão das órfãs
    try {
      db.newQuery(
        `DELETE FROM despesas_parcelas
         WHERE COALESCE(lancamento_id, '') != ''
           AND NOT EXISTS (
             SELECT 1 FROM despesas_lancamentos l WHERE l.id = despesas_parcelas.lancamento_id
           )`,
      ).execute()
    } catch (e) {
      console.warn('[0334] erro ao excluir órfãs: ' + e)
    }

    // 3. Caso concreto relatado: as duas parcelas pagas em 01/07/2026 que inflavam
    //    a Grade Dia a Dia de jul/26 da L02 em R$ 514,99 (172,26 + 342,73).
    //    Seus lançamentos-pai existem (competência 2026-01), mas são duplicidade
    //    suja: autorização explícita do usuário para apagar ESTES ids.
    let qtdCasoReal = 0
    let totalCasoReal = 0
    const idsCasoReal = ['2nwbytxsoye61xp', 'gube3cwbhw26ikv']
    for (let i = 0; i < idsCasoReal.length; i++) {
      try {
        const rows = db
          .newQuery('SELECT id, valor FROM despesas_parcelas WHERE id = {:id}')
          .bind({ id: idsCasoReal[i] })
          .all()
        if (rows.length > 0) {
          qtdCasoReal++
          totalCasoReal += Number(rows[0].get('valor')) || 0
          db.newQuery('DELETE FROM despesas_parcelas WHERE id = {:id}')
            .bind({ id: idsCasoReal[i] })
            .execute()
        }
      } catch (e) {
        console.warn('[0334] erro ao apagar parcela do caso real ' + idsCasoReal[i] + ': ' + e)
      }
    }

    console.log(
      '[0334] despesas_parcelas órfãs apagadas: ' +
        qtdAntes +
        ' | valor total: R$ ' +
        totalAntes.toFixed(2) +
        exemploApagadas +
        ' | caso real (duplicidade suja): ' +
        qtdCasoReal +
        ' apagadas | R$ ' +
        totalCasoReal.toFixed(2),
    )
  },
  (app) => {
    // Down: irreversível (parcelas órfãs não têm pai para voltar); nada a fazer.
  },
)
