migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col.fields.getByName('nacionalidade')) {
      col.fields.add(
        new TextField({
          name: 'nacionalidade',
          required: false,
        }),
      )
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    const field = col.fields.getByName('nacionalidade')
    if (field) {
      col.fields.removeByName('nacionalidade')
      app.save(col)
    }
  },
)
