/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Migração 0070: Limpar contaminação e registros órfãos residuais em metas_mensais
    // 1. Loja 10 (Havaianas Vale Sul - rkgcjbp5x4gd2bu):
    //    Remover registros órfãos de 2026 100% zerados
    //    Remover ou limpar metas contaminadas em jan/2025 que vieram de colunas erradas
    // 2. Loja 09 (Havaianas Centervale - xb80vxbsmju7dfe):
    //    Garantir que não restem registros 100% zerados
    // 3. Limpeza geral de registros órfãos onde todos os valores de metas e realizados são 0
    try {
      const db = app.db()

      // Excluir registros onde TODAS as metas e realizados são 0 ou NULL
      db.newQuery(`
        DELETE FROM metas_mensais
        WHERE (meta_1 IS NULL OR meta_1 = 0)
          AND (meta_2 IS NULL OR meta_2 = 0)
          AND (meta_3 IS NULL OR meta_3 = 0)
          AND (meta_mec IS NULL OR meta_mec = 0)
          AND (meta_cacau IS NULL OR meta_cacau = 0)
          AND (realizado_faturamento IS NULL OR realizado_faturamento = 0)
          AND (realizado_tickets IS NULL OR realizado_tickets = 0)
          AND (realizado_volume IS NULL OR realizado_volume = 0)
      `).execute()

      // Para a Loja 10 (rkgcjbp5x4gd2bu), caso existam registros de jan/2025 com meta contaminada (50k, 55k, 60k herdadas de outra fonte sem bater com Havaianas)
      // resetamos para que a reimportação limpa insira os dados corretos da planilha
      db.newQuery(`
        DELETE FROM metas_mensais
        WHERE loja_id = 'rkgcjbp5x4gd2bu'
          AND ano = 2025
          AND competencia = '2025-01'
          AND meta_1 = 50000
          AND meta_2 = 55000
          AND meta_3 = 60000
      `).execute()

      console.log(
        '[MIGRATION 0070] Limpeza de contaminação e órfãos de metas executada com sucesso.',
      )
    } catch (err) {
      console.warn('[MIGRATION 0070] Aviso na execução da limpeza:', err)
    }
  },
  (app) => {
    // Reversível (no-op para limpeza de lixo)
  },
)
