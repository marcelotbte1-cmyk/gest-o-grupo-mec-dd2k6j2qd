migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('parametros_rh')
    if (!col) return

    const valorField = col.fields.getByName('valor')
    if (valorField) {
      valorField.max = 1000000
    } else {
      col.fields.add(
        new TextField({
          name: 'valor',
          required: true,
          max: 1000000,
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('parametros_rh')
    if (!col) return
    const valorField = col.fields.getByName('valor')
    if (valorField) {
      valorField.max = 0
      app.save(col)
    }
  },
)
