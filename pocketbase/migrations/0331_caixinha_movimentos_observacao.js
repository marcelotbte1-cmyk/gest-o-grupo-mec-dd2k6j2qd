/// <reference path="../pb_data/types.d.ts" />
// 0331: campo observacao (texto, opcional) em caixinha_movimentos.
// fornecedor_valores JÁ POSSUI observacao — nada a fazer lá.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('caixinha_movimentos')

    // Idempotente: se o campo já existir, sai sem alterar nada.
    const jaExiste = collection.fields.getByName('observacao')
    if (jaExiste) {
      return
    }

    collection.fields.add(
      new TextField({
        name: 'observacao',
        required: false,
      }),
    )

    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('caixinha_movimentos')
    const campo = collection.fields.getByName('observacao')
    if (campo) {
      collection.fields.removeByName('observacao')
      app.save(collection)
    }
  },
)
