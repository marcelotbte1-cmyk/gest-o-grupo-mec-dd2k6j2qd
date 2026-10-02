migrate(
  (app) => {
    const docsCol = app.findCollectionByNameOrId('documentos_colaborador')
    if (docsCol) {
      try {
        const tipoField = docsCol.fields.getByName('tipo')
        if (tipoField) {
          docsCol.fields.removeByName('tipo')
          docsCol.fields.add(
            new TextField({
              name: 'tipo',
              required: false,
            }),
          )
        }
      } catch (_) {}

      app.save(docsCol)
    }
  },
  (app) => {
    const docsCol = app.findCollectionByNameOrId('documentos_colaborador')
    if (docsCol) {
      try {
        docsCol.fields.removeByName('tipo')
        docsCol.fields.add(
          new SelectField({
            name: 'tipo',
            required: false,
            values: [
              'Documento Pessoal',
              'Contrato',
              'Exame Admissional/Periódico',
              'Atestado',
              'Termo',
              'Outro',
            ],
            maxSelect: 1,
          }),
        )
        app.save(docsCol)
      } catch (_) {}
    }
  },
)
