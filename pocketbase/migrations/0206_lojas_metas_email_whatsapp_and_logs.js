migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')

    if (!lojasCol.fields.getByName('email_envio_metas')) {
      lojasCol.fields.add(new TextField({ name: 'email_envio_metas' }))
    }

    if (!lojasCol.fields.getByName('whatsapp_envio_metas')) {
      lojasCol.fields.add(new TextField({ name: 'whatsapp_envio_metas' }))
    }

    app.save(lojasCol)

    let logsCol = null
    try {
      logsCol = app.findCollectionByNameOrId('metas_envios_logs')
    } catch (_) {}

    if (!logsCol) {
      const novaCol = new Collection({
        name: 'metas_envios_logs',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'competencia', type: 'text', required: true },
          {
            name: 'loja_id',
            type: 'relation',
            collectionId: lojasCol.id,
            required: false,
            maxSelect: 1,
          },
          { name: 'loja_nome', type: 'text' },
          { name: 'loja_codigo', type: 'text' },
          { name: 'destinatarios', type: 'text' },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['enviado', 'sem_email', 'erro'],
            maxSelect: 1,
          },
          { name: 'mensagem', type: 'text' },
          { name: 'disparado_por', type: 'text' },
          { name: 'disparado_em', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(novaCol)
    }
  },
  (app) => {
    try {
      const logsCol = app.findCollectionByNameOrId('metas_envios_logs')
      if (logsCol) app.delete(logsCol)
    } catch (_) {}

    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      if (lojasCol) {
        const f1 = lojasCol.fields.getByName('email_envio_metas')
        if (f1) lojasCol.fields.remove(f1)
        const f2 = lojasCol.fields.getByName('whatsapp_envio_metas')
        if (f2) lojasCol.fields.remove(f2)
        app.save(lojasCol)
      }
    } catch (_) {}
  },
)
