/// <reference path="../../pb_migrations_types.d.ts" />
/**
 * 0335 — REEXECUÇÃO DA LIMPEZA DE DESPESAS_PARCELAS ÓRFÃS (0334)
 *
 * A 0334 foi marcada como aplicada, mas a transação dela nunca rodou: o erro
 * "exemploApagadas is not defined" derrubou o apply ANTES dos deletes e a
 * plataforma registrou a migração como aplicada mesmo assim. As duas parcelas
 * do caso real (2nwbytxsoye61xp e gube3cwbhw26ikv, R$ 514,99) seguiam no banco
 * inflando a Grade Dia a Dia de jul/26 da L02.
 *
 * A edição da 0334 é bloqueada pela plataforma (migração aplicada é imutável),
 * então ESTA migração repete a mesma limpeza, idempotente, com o relatório
 * corrigido. Numa base já limpa é no-op.
 *
 * Ação: apagar toda parcela cujo lancamento_id não exista mais em
 * despesas_lancamentos, mais os dois ids de duplicidade suja autorizados
 * explicitamente pelo usuário.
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
      console.warn('[0335] erro ao contar órfãs: ' + e)
    }

    // 2. Exclusão das órfãs genéricas
    try {
      db.newQuery(
        `DELETE FROM despesas_parcelas
         WHERE COALESCE(lancamento_id, '') != ''
           AND NOT EXISTS (
             SELECT 1 FROM despesas_lancamentos l WHERE l.id = despesas_parcelas.lancamento_id
           )`,
      ).execute()
    } catch (e) {
      console.warn('[0335] erro ao excluir órfãs: ' + e)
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
        console.warn('[0335] erro ao apagar parcela do caso real ' + idsCasoReal[i] + ': ' + e)
      }
    }

    console.log(
      '[0335] despesas_parcelas órfãs apagadas: ' +
        qtdAntes +
        ' | valor total: R$ ' +
        totalAntes.toFixed(2) +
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
