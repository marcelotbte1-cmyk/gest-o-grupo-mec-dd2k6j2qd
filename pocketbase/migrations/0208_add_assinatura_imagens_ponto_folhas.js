migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    if (!col) return

    if (!col.fields.getByName('assinatura_funcionario_imagem')) {
      col.fields.add(
        new FileField({
          name: 'assinatura_funcionario_imagem',
          required: false,
          maxSelect: 1,
          maxSize: 5242880, // 5MB
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
          thumbs: [],
          protected: false,
        }),
      )
    }

    if (!col.fields.getByName('assinatura_gerente_imagem')) {
      col.fields.add(
        new FileField({
          name: 'assinatura_gerente_imagem',
          required: false,
          maxSelect: 1,
          maxSize: 5242880, // 5MB
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
          thumbs: [],
          protected: false,
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('ponto_folhas')
      if (col) {
        const f1 = col.fields.getByName('assinatura_funcionario_imagem')
        if (f1) col.fields.remove(f1)
        const f2 = col.fields.getByName('assinatura_gerente_imagem')
        if (f2) col.fields.remove(f2)
        app.save(col)
      }
    } catch (_) {}
  },
)
