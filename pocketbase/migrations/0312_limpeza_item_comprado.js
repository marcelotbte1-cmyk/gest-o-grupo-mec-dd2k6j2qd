migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('limpeza_pedido_itens')
    if (!col.fields.getByName('comprado')) {
      col.fields.add(new BoolField({ name: 'comprado' }))
      app.save(col)
    }
    const registros = app.findRecordsByFilter('limpeza_pedido_itens', 'comprado != true', '', 0, 0)
    for (let i = 0; i < registros.length; i++) {
      const r = registros[i]
      if (r.get('comprado') !== true) {
        r.set('comprado', false)
        app.save(r)
      }
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('limpeza_pedido_itens')
    const f = col.fields.getByName('comprado')
    if (f) {
      col.fields.remove(f)
      app.save(col)
    }
  },
)
