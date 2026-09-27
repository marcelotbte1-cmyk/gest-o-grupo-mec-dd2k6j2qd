migrate(
  (app) => {
    // Limpeza de contaminação cruzada e registros órfãos zerados em metas_mensais:
    // 1. Loja 10 (Havaianas Shopping Patio Pinda, id 'rkgcjbp5x4gd2bu'):
    // Remover registros órfãos 100% zerados
    app
      .db()
      .newQuery(`
    DELETE FROM metas_mensais
    WHERE loja_id = 'rkgcjbp5x4gd2bu'
      AND meta_1 = 0 AND meta_2 = 0 AND meta_3 = 0
      AND realizado_faturamento = 0
  `)
      .execute()

    // 2. Loja 10 (Havaianas) que recebeu dados da Cacau da Loja 11 (2025/2026 com meta_1=50000, 40000, 45000, 150000 etc. e meta_volume=0):
    // Se houver contaminação gravada em Loja 10 com origem_dados ~ '12.METAS' e meta_volume = 0 mas com ticket médio ou metas de Cacau:
    // Limpar os registros contaminados de 2025/2026 para que a nova importação registre a correta Havaianas
    app
      .db()
      .newQuery(`
    DELETE FROM metas_mensais
    WHERE loja_id = 'rkgcjbp5x4gd2bu'
      AND origem_dados LIKE '%12.METAS%'
      AND (
        (ano = 2025 AND meta_1 IN (50000, 40000, 45000, 36000, 38000, 150000))
        OR (ano = 2026 AND meta_1 IN (40000, 45000, 150000))
      )
  `)
      .execute()

    // 3. Under Down (Loja 03, id 'krnegjs5pl95f3u'):
    // Expurgar registros com anos incorretos (ex: 2027) gerados antes da correção do parser
    app
      .db()
      .newQuery(`
    DELETE FROM metas_mensais
    WHERE loja_id = 'krnegjs5pl95f3u'
      AND ano > 2026
  `)
      .execute()

    // 4. Expurgar quaisquer outros registros 100% zerados (órfãos sem metas e sem realizado) de qualquer loja
    app
      .db()
      .newQuery(`
    DELETE FROM metas_mensais
    WHERE meta_1 = 0 AND meta_2 = 0 AND meta_3 = 0
      AND realizado_faturamento = 0
      AND meta_volume = 0 AND realizado_volume = 0
      AND meta_tickets = 0 AND realizado_tickets = 0
  `)
      .execute()
  },
  (app) => {
    // down: no-op
  },
)
