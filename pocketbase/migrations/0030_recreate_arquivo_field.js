migrate(
  (app) => {
    // Restaurar descrição original de "Advertência" e "Documento pessoal"
    const tipos = app.findRecordsByFilter(
      'rh_tipos_documentos',
      'nome = "Advertência" || nome = "Documento pessoal"',
      'nome',
      10,
      0,
    )
    for (const t of tipos) {
      if (t.getString('nome') === 'Advertência') {
        t.set('descricao', 'Advertências disciplinares formais aplicadas')
        app.save(t)
      } else if (t.getString('nome') === 'Documento pessoal') {
        t.set('descricao', 'RG, CPF, CNH, Título de Eleitor, Certidão')
        app.save(t)
      }
    }

    // Corrigir campo arquivo em rh_modelos_documentos
    const colModelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (colModelos) {
      // 1. Remover o campo arquivo atual que pode estar corrompido pela alteração direta de mimeTypes=[]
      try {
        colModelos.fields.removeByName('arquivo')
      } catch (_) {}

      // 2. Adicionar campo arquivo novo do zero: tipo FileField, required: false, maxSelect: 1, maxSize: 20MB, mimeTypes: []
      colModelos.fields.add(
        new FileField({
          name: 'arquivo',
          required: false,
          maxSelect: 1,
          maxSize: 20971520, // 20MB
          mimeTypes: [],
          thumbs: [],
          protected: false,
        }),
      )

      app.save(colModelos)
    }
  },
  (app) => {
    // Reversão
  },
)
