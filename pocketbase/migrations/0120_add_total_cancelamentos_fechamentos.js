migrate(
  (app) => {
    try {
      const fechCol = app.findCollectionByNameOrId('fechamentos')
      if (!fechCol.fields.getByName('total_cancelamentos')) {
        fechCol.fields.add(new NumberField({ name: 'total_cancelamentos' }))
        app.save(fechCol)
      }
    } catch (e) {
      console.log('Erro ao adicionar campo total_cancelamentos em fechamentos:', e)
      throw e
    }
  },
  (app) => {
    try {
      const fechCol = app.findCollectionByNameOrId('fechamentos')
      const f = fechCol.fields.getByName('total_cancelamentos')
      if (f) {
        fechCol.fields.remove(f)
        app.save(fechCol)
      }
    } catch (_) {}
  },
)
