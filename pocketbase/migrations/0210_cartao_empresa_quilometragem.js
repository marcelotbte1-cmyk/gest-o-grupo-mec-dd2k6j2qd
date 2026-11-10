migrate(
  (app) => {
    const lancCol = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
    if (!lancCol.fields.getByName('quilometragem')) {
      lancCol.fields.add(new NumberField({ name: 'quilometragem', onlyInt: false }))
      app.save(lancCol)
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
      const f = lancCol.fields.getByName('quilometragem')
      if (f) {
        lancCol.fields.remove(f)
        app.save(lancCol)
      }
    } catch (_) {}
  },
)
