migrate(
  (app) => {
    const darfCol = app.findCollectionByNameOrId('darf_simples_mensais')

    if (!darfCol.fields.getByName('valor_icms_dif')) {
      darfCol.fields.add(new NumberField({ name: 'valor_icms_dif' }))
    }

    app.save(darfCol)
  },
  (app) => {
    try {
      const darfCol = app.findCollectionByNameOrId('darf_simples_mensais')
      const f = darfCol.fields.getByName('valor_icms_dif')
      if (f) {
        darfCol.fields.remove(f)
        app.save(darfCol)
      }
    } catch (_) {}
  },
)
