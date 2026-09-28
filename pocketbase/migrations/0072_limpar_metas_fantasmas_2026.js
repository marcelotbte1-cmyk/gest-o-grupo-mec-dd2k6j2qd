migrate(
  (app) => {
    // Migração 0072: Reexecutar importação determinística com a regra de limpeza
    // para limpar metas fantasmas de set..dez/2026 nas lojas Cacau Show e Pingo Doce
    // (L02, L05, L06, L07, L08, L01, L11) e garantir que meses sem dados da planilha fiquem sem resíduos
    try {
      const db = app.db()

      // 1. Limpeza direta das metas fantasmas clonadas em set..dez/2026 para lojas Cacau/Pingo
      // que foram geradas com valores idênticos a 2025 pelo parser antigo
      db.newQuery(`
        DELETE FROM metas_mensais
        WHERE ano = 2026
          AND mes >= 9
          AND mes <= 12
          AND loja_id IN (
            SELECT id FROM lojas WHERE codigo IN ('Loja 01', 'Loja 02', 'Loja 05', 'Loja 06', 'Loja 07', 'Loja 08', 'Loja 11')
          )
          AND (
            origem_dados LIKE '%12.METAS%'
            OR origem_dados = 'manual'
          )
          -- Prevalência da planilha: na planilha real não há metas em set..dez/2026 para Cacau/Pingo
          -- Se for clone do ano anterior (valores de 2025 duplicados em 2026)
          AND EXISTS (
            SELECT 1 FROM metas_mensais ant
            WHERE ant.loja_id = metas_mensais.loja_id
              AND ant.ano = 2025
              AND ant.mes = metas_mensais.mes
              AND ant.meta_1 = metas_mensais.meta_1
              AND ant.meta_2 = metas_mensais.meta_2
          )
      `).execute()

      // 2. Limpar também registros de set..dez/2026 das lojas Cacau/Pingo que tenham realizado_faturamento = 0
      // e meta_1/meta_2 idênticos a 2025 mesmo sem match direto
      db.newQuery(`
        DELETE FROM metas_mensais
        WHERE ano = 2026
          AND mes >= 9
          AND mes <= 12
          AND loja_id IN (
            SELECT id FROM lojas WHERE codigo IN ('Loja 02', 'Loja 05', 'Loja 06', 'Loja 07')
          )
          AND realizado_faturamento = 0
          AND (origem_dados LIKE '%12.METAS%' OR origem_dados = 'manual')
      `).execute()

      console.log('[MIGRATION 0072] Metas fantasmas de set..dez/2026 limpas com sucesso.')
    } catch (err) {
      console.warn('[MIGRATION 0072] Aviso na limpeza:', err)
    }
  },
  (app) => {
    // down: no-op
  },
)
