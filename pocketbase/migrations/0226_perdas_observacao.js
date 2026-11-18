/// <reference path="../pb_data/types.d.ts" />
// 0226 — campo 'observacao' (texto livre, opcional) em perdas_registros.
// Idempotente: só cria o campo se ele ainda não existir na coleção.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('perdas_registros')
    const jaExiste = collection.fields.getByName('observacao')
    if (!jaExiste) {
      collection.fields.add(
        new TextField({
          name: 'observacao',
          max: 500,
        }),
      )
      app.save(collection)
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('perdas_registros')
    const campo = collection.fields.getByName('observacao')
    if (campo) {
      collection.fields.removeByName('observacao')
      app.save(collection)
    }
  },
)
