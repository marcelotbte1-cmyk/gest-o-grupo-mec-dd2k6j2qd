migrate(
  (app) => {
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    const fieldArquivo = colModelos.fields.getByName('arquivo')
    const tipos = app.findRecordsByFilter(
      'rh_tipos_documentos',
      'nome = "Advertência"',
      'nome',
      1,
      0,
    )
    if (tipos.length > 0) {
      const tipo = tipos[0]
      tipo.set(
        'descricao',
        JSON.stringify({
          arquivoProps: {
            name: fieldArquivo.name,
            type: fieldArquivo.type,
            required: fieldArquivo.required,
            maxSelect: fieldArquivo.maxSelect,
            maxSize: fieldArquivo.maxSize,
            mimeTypes: fieldArquivo.mimeTypes,
            thumbs: fieldArquivo.thumbs,
            protected: fieldArquivo.protected,
          },
          collectionRules: {
            listRule: colModelos.listRule,
            viewRule: colModelos.viewRule,
            createRule: colModelos.createRule,
            updateRule: colModelos.updateRule,
            deleteRule: colModelos.deleteRule,
          },
        }),
      )
      app.save(tipo)
    }
  },
  (app) => {},
)
