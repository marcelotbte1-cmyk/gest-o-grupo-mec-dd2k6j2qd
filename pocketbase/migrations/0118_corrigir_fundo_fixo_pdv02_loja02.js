migrate(
  (app) => {
    // Corrige o fundo fixo do PDV02 da Loja 02 (Cacau Show Centro I) para R$ 200,00
    // L02 possui 2 PDVs com fundo de R$ 200,00 cada (total esperado R$ 400,00)
    app
      .db()
      .newQuery(
        `UPDATE pdvs
         SET fundo_fixo = 200
         WHERE codigo = 'PDV02'
           AND loja_id IN (SELECT id FROM lojas WHERE codigo = 'Loja 02' OR codigo = 'L02')`,
      )
      .execute()
  },
  (app) => {
    // Rollback para o valor anterior caso necessário
    app
      .db()
      .newQuery(
        `UPDATE pdvs
         SET fundo_fixo = 500
         WHERE codigo = 'PDV02'
           AND loja_id IN (SELECT id FROM lojas WHERE codigo = 'Loja 02' OR codigo = 'L02')`,
      )
      .execute()
  },
)
