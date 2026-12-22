/// <reference path="../pb_data/types.d.ts" />
// 0503 — Campo Nº Recibo Débito no livro de Fornecedores (fornecedor_valores),
// igual ao já existente em caixinha_movimentos (migração 0105): texto livre,
// opcional, gravado somente em lançamentos de SAÍDA. Sem dados novos — só a
// coluna para o formulário da tela /fornecedores-base guardar o número.

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('fornecedor_valores')
    if (!col.fields.getByName('numero_recibo_debito')) {
      col.fields.add(new Field({ type: 'text', name: 'numero_recibo_debito' }))
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('fornecedor_valores')
      if (col.fields.getByName('numero_recibo_debito')) {
        col.fields.removeByName('numero_recibo_debito')
        app.save(col)
      }
    } catch (_) {}
  },
)
