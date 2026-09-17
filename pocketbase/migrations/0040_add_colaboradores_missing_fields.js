/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    const fieldsToAdd = [
      'nacionalidade',
      'profissao',
      'ctps_numero',
      'ctps_serie',
      'endereco_numero',
    ]

    let hasChanges = false
    for (let i = 0; i < fieldsToAdd.length; i++) {
      const fieldName = fieldsToAdd[i]
      let exists = false
      try {
        col.fields.getByName(fieldName)
        exists = true
      } catch (_) {
        exists = false
      }

      if (!exists) {
        col.fields.add(
          new TextField({
            name: fieldName,
            required: false,
          }),
        )
        hasChanges = true
      }
    }

    if (hasChanges) {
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

    for (let i = 0; i < fieldsToRemove.length; i++) {
      try {
        col.fields.removeByName(fieldsToRemove[i])
      } catch (_) {}
    }

    app.save(col)
  },
)
