// Migração 0077: Atualizar metas_fiscais_cnpj importadas da planilha para fonte_faturamento = 'planilha'
// Anteriormente gravado como 'metas' pela importação inicial.
// Mantém a possibilidade de alteração manual pelo modal Configurar CNPJ.

migrate(
  (app) => {
    // Atualiza todos os registros de metas_fiscais_cnpj que vieram da planilha ou estão como 'metas' para 'planilha'
    app
      .db()
      .newQuery(`
    UPDATE metas_fiscais_cnpj
    SET fonte_faturamento = 'planilha'
    WHERE fonte_faturamento = 'metas'
  `)
      .execute()
  },
  (app) => {
    app
      .db()
      .newQuery(`
    UPDATE metas_fiscais_cnpj
    SET fonte_faturamento = 'metas'
    WHERE fonte_faturamento = 'planilha'
  `)
      .execute()
  },
)
