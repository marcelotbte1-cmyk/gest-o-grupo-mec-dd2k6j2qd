migrate(
  (app) => {
    // Migração 0189: Reconciliação direta via SQL em metas_mensais a partir de metas_distribuicao_diaria
    try {
      const sqlReconciliar = `
        UPDATE metas_mensais
        SET 
          realizado_faturamento = (
            SELECT ROUND(SUM(COALESCE(d.realizado_faturamento_dia, 0)), 2)
            FROM metas_distribuicao_diaria d
            WHERE d.loja_id = metas_mensais.loja_id 
              AND d.competencia = metas_mensais.competencia
          ),
          origem_dados = 'soma da distribuição diária',
          updated = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE EXISTS (
          SELECT 1 
          FROM metas_distribuicao_diaria d 
          WHERE d.loja_id = metas_mensais.loja_id 
            AND d.competencia = metas_mensais.competencia
            AND COALESCE(d.realizado_faturamento_dia, 0) > 0
        )
      `

      app.db().newQuery(sqlReconciliar).execute()

      // Recalcular ticket médio se houver realizado_tickets > 0
      const sqlRecalcularTm = `
        UPDATE metas_mensais
        SET 
          realizado_tm = ROUND(realizado_faturamento / realizado_tickets, 2)
        WHERE origem_dados = 'soma da distribuição diária'
          AND COALESCE(realizado_tickets, 0) > 0
          AND COALESCE(realizado_faturamento, 0) > 0
      `
      app.db().newQuery(sqlRecalcularTm).execute()

      // Recalcular preço médio se houver realizado_volume > 0
      const sqlRecalcularPm = `
        UPDATE metas_mensais
        SET 
          realizado_pm = ROUND(realizado_faturamento / realizado_volume, 2)
        WHERE origem_dados = 'soma da distribuição diária'
          AND COALESCE(realizado_volume, 0) > 0
          AND COALESCE(realizado_faturamento, 0) > 0
      `
      app.db().newQuery(sqlRecalcularPm).execute()

      // Inserir metas_mensais para lojas/competências que têm distribuição diária mas ainda não tinham registro mensal
      const sqlInserirFaltantes = `
        INSERT INTO metas_mensais (
          id, loja_id, ano, mes, competencia, realizado_faturamento, origem_dados,
          realizado_tickets, realizado_tm, realizado_volume, realizado_pm,
          created, updated
        )
        SELECT 
          substr(hex(randomblob(8)), 1, 15) AS id,
          d.loja_id,
          CAST(substr(d.competencia, 1, 4) AS INTEGER) AS ano,
          CAST(substr(d.competencia, 6, 2) AS INTEGER) AS mes,
          d.competencia,
          ROUND(SUM(COALESCE(d.realizado_faturamento_dia, 0)), 2) AS realizado_faturamento,
          'soma da distribuição diária' AS origem_dados,
          SUM(COALESCE(d.realizado_tickets_dia, 0)) AS realizado_tickets,
          CASE 
            WHEN SUM(COALESCE(d.realizado_tickets_dia, 0)) > 0 
            THEN ROUND(SUM(COALESCE(d.realizado_faturamento_dia, 0)) / SUM(COALESCE(d.realizado_tickets_dia, 0)), 2)
            ELSE 0 
          END AS realizado_tm,
          SUM(COALESCE(d.realizado_volume_dia, 0)) AS realizado_volume,
          CASE 
            WHEN SUM(COALESCE(d.realizado_volume_dia, 0)) > 0 
            THEN ROUND(SUM(COALESCE(d.realizado_faturamento_dia, 0)) / SUM(COALESCE(d.realizado_volume_dia, 0)), 2)
            ELSE 0 
          END AS realizado_pm,
          strftime('%Y-%m-%d %H:%M:%f', 'now') AS created,
          strftime('%Y-%m-%d %H:%M:%f', 'now') AS updated
        FROM metas_distribuicao_diaria d
        LEFT JOIN metas_mensais m ON m.loja_id = d.loja_id AND m.competencia = d.competencia
        WHERE m.id IS NULL
          AND d.loja_id IS NOT NULL 
          AND d.competencia IS NOT NULL
        GROUP BY d.loja_id, d.competencia
        HAVING SUM(COALESCE(d.realizado_faturamento_dia, 0)) > 0
      `
      app.db().newQuery(sqlInserirFaltantes).execute()
    } catch (err) {
      console.warn('[MIGRATION 0189] Erro:', err)
    }
  },
  (app) => {},
)
