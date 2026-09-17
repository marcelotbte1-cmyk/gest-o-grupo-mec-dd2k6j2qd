/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) {
      throw new Error('Colecao colaboradores nao encontrada')
    }

    const fieldsToAdd = [
      'nacionalidade',
      'profissao',
      'ctps_numero',
      'ctps_serie',
      'endereco_numero',
    ]

    let addedCount = 0
    for (const name of fieldsToAdd) {
      let exists = false
      try {
        col.fields.getByName(name)
        exists = true
      } catch (_) {
        exists = false
      }

      if (!exists) {
        col.fields.add(
          new TextField({
            name: name,
            required: false,
          }),
        )
        addedCount++
      }
    }

    if (addedCount > 0) {
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    const fieldsToRemove = [
      'nacionalidade',
      'profissao',
      'ctps_numero',
      'ctps_serie',
      'endereco_numero',
    ]

    for (const name of fieldsToRemove) {
      try {
        col.fields.removeByName(name)
      } catch (_) {}
    }

    app.save(col)
  },
)
