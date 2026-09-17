migrate(
  (app) => {
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (!colModelos) return

    // Buscar o campo conteudo_modelo existente
    const field = colModelos.fields.getByName('conteudo_modelo')
    if (field) {
      // Atualizar o limite máximo para 100.000 caracteres
      field.max = 100000
    } else {
      // Se por algum motivo não existir, cria com max 100.000
      colModelos.fields.add(
        new TextField({
          name: 'conteudo_modelo',
          required: false,
          max: 100000,
        }),
      )
    }

    app.save(colModelos)
  },
  (app) => {
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (!colModelos) return
    const field = colModelos.fields.getByName('conteudo_modelo')
    if (field) {
      field.max = 5000
      app.save(colModelos)
    }
  },
)
