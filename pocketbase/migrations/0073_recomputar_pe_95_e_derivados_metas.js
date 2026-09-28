migrate(
  (app) => {
    // Migração 0073:
    // (3) Recomputar PE = 95% da meta_1 (meta_mec = round(meta_1 * 0.95, 2)) nas lojas Under Down (L03) e Havaianas (L04, L09, L10)
    //     onde a relação não bate (meta_mec != round(meta_1 * 0.95, 2) quando meta_1 > 0).
    // (4) Recomputar parâmetros derivados automáticos em Havaianas e Under Down:
    //     TM = round(realizado_faturamento / realizado_tickets, 2)
    //     PM = round(realizado_faturamento / realizado_volume, 2)
    //     PA = round(realizado_volume / realizado_tickets, 2)
    //     (com divisão por zero tratada como 0)
    try {
      const db = app.db()

      // Subquery de IDs das lojas Under Down e Havaianas
      const lojasAlvoSubquery = `
        SELECT id FROM lojas 
        WHERE UPPER(codigo) IN ('LOJA 03', 'LOJA 3', 'L03', 'L3', 'LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10')
           OR UPPER(nome) LIKE '%UNDER DOWN%'
           OR UPPER(nome) LIKE '%HAVAIANAS%'
      `

      // 1. Recomputar PE (meta_mec) = round(meta_1 * 0.95, 2)
      db.newQuery(`
        UPDATE metas_mensais
        SET meta_mec = ROUND(meta_1 * 0.95, 2)
        WHERE loja_id IN (${lojasAlvoSubquery})
          AND meta_1 > 0
          AND (meta_mec IS NULL OR meta_mec != ROUND(meta_1 * 0.95, 2))
      `).execute()

      // 2. Se meta_1 for 0 ou nulo, garantir PE (meta_mec) = 0
      db.newQuery(`
        UPDATE metas_mensais
        SET meta_mec = 0
        WHERE loja_id IN (${lojasAlvoSubquery})
          AND (meta_1 IS NULL OR meta_1 = 0)
          AND meta_mec > 0
      `).execute()

      // 3. Recomputar TM para Under Down e Havaianas
      db.newQuery(`
        UPDATE metas_mensais
        SET realizado_tm = CASE 
          WHEN realizado_tickets > 0 AND realizado_faturamento > 0 THEN ROUND(realizado_faturamento / realizado_tickets, 2)
          ELSE 0
        END
        WHERE loja_id IN (${lojasAlvoSubquery})
          AND (realizado_faturamento > 0 OR realizado_tickets > 0)
      `).execute()

      // 4. Recomputar PM e PA para Havaianas
      const lojasHavaianasSubquery = `
        SELECT id FROM lojas 
        WHERE UPPER(codigo) IN ('LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10')
           OR UPPER(nome) LIKE '%HAVAIANAS%'
      `

      db.newQuery(`
        UPDATE metas_mensais
        SET 
          realizado_pm = CASE 
            WHEN realizado_volume > 0 AND realizado_faturamento > 0 THEN ROUND(realizado_faturamento / realizado_volume, 2)
            ELSE 0
          END,
          realizado_pa = CASE 
            WHEN realizado_tickets > 0 AND realizado_volume > 0 THEN ROUND(CAST(realizado_volume AS REAL) / CAST(realizado_tickets AS REAL), 2)
            ELSE 0
          END
        WHERE loja_id IN (${lojasHavaianasSubquery})
          AND (realizado_faturamento > 0 OR realizado_volume > 0 OR realizado_tickets > 0)
      `).execute()

      console.log(
        '[MIGRATION 0073] PE (95%) e parâmetros derivados (TM, PM, PA) recomputados com sucesso.',
      )
    } catch (err) {
      console.warn('[MIGRATION 0073] Erro ao recomputar PE e derivados:', err)
    }
  },
  (app) => {
    // down: no-op
  },
)
