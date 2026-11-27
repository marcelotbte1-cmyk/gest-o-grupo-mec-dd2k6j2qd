// 0282 — CRUD manual do catálogo de Perdas: campo 'unidade' (texto, opcional)
// em produtos_catalogo, ao lado do upload de planilha já existente (0224).
// Idempotente: só cria o campo se ele ainda não existir na coleção.
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('produtos_catalogo')
    const jaExiste = collection.fields.getByName('unidade')
    if (!jaExiste) {
      collection.fields.add(
        new TextField({
          name: 'unidade',
          max: 20,
        }),
      )
      app.save(collection)
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('produtos_catalogo')
    const campo = collection.fields.getByName('unidade')
    if (campo) {
      collection.fields.removeByName('unidade')
      app.save(collection)
    }
  },
)
