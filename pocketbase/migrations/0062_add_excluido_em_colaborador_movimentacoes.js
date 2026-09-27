migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('colaborador_movimentacoes')
      if (!col.fields.getByName('excluido_em')) {
        col.fields.add(
          new DateField({
            name: 'excluido_em',
          }),
        )
        app.save(col)
      }
    } catch (e) {
      console.log('Aviso ao adicionar excluido_em em colaborador_movimentacoes:', e)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('colaborador_movimentacoes')
      const f = col.fields.getByName('excluido_em')
      if (f) {
        col.fields.removeByName('excluido_em')
        app.save(col)
      }
    } catch (_) {}
  },
)
