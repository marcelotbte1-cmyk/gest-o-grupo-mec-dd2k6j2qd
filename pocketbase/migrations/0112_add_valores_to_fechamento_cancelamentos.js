migrate(
  (app) => {
    // Adicionar campo 'valores' (json) em fechamento_cancelamentos para armazenar
    // os cancelamentos confirmados divididos por forma de pagamento (coluna a coluna),
    // espelhando as colunas da conciliação.
    let col = null
    try {
      col = app.findCollectionByNameOrId('fechamento_cancelamentos')
    } catch (_) {}

    if (col) {
      if (!col.fields.getByName('valores')) {
        col.fields.add(
          new JSONField({
            name: 'valores',
            maxSize: 2000000,
          }),
        )
        app.save(col)
      }
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('fechamento_cancelamentos')
      if (col && col.fields.getByName('valores')) {
        col.fields.removeByName('valores')
        app.save(col)
      }
    } catch (_) {}
  },
)
