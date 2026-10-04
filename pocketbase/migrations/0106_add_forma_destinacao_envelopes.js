migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('envelopes')
    if (!col.fields.getByName('forma_destinacao')) {
      col.fields.add(
        new SelectField({
          name: 'forma_destinacao',
          values: ['Entregue via protocolo', 'Depósito banco'],
          maxSelect: 1,
          required: false,
        }),
      )
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('envelopes')
      col.fields.removeByName('forma_destinacao')
      app.save(col)
    } catch (_) {}
  },
)
