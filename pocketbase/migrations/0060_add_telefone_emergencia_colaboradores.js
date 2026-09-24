/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    let exists = false
    try {
      col.fields.getByName('telefone_emergencia')
      exists = true
    } catch (_) {
      exists = false
    }

    if (!exists) {
      col.fields.add(
        new TextField({
          name: 'telefone_emergencia',
          required: false,
        }),
      )
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    try {
      col.fields.removeByName('telefone_emergencia')
      app.save(col)
    } catch (_) {}
  },
)
