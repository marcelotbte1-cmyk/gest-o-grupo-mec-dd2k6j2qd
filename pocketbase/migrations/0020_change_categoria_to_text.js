migrate(
  (app) => {
    const modelosCol = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (modelosCol) {
      try {
        // Substituir categoria por TextField para total flexibilidade
        const catField = modelosCol.fields.getByName('categoria')
        if (catField) {
          modelosCol.fields.removeByName('categoria')
          modelosCol.fields.add(
            new TextField({
              name: 'categoria',
              required: false,
            }),
          )
        }
      } catch (_) {}

      app.save(modelosCol)
    }
  },
  (app) => {
    // Reversão
  },
)
