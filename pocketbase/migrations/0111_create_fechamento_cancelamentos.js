migrate(
  (app) => {
    // Criar coleção fechamento_cancelamentos para registrar abatimentos manuais de vendas canceladas
    // por loja + dia, com valor, observação livre e trilha de auditoria completa.
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const lojasCol = app.findCollectionByNameOrId('lojas')
    let fechamentosCol = null
    try {
      fechamentosCol = app.findCollectionByNameOrId('fechamentos')
    } catch (_) {}

    let col = null
    try {
      col = app.findCollectionByNameOrId('fechamento_cancelamentos')
    } catch (_) {}

    if (!col) {
      const fields = [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'chave_dedup', type: 'text' },
        { name: 'valor', type: 'number' },
        { name: 'observacao', type: 'text' },
        { name: 'valor_anterior', type: 'number' },
        { name: 'usuario_id', type: 'relation', collectionId: usersCol.id, maxSelect: 1 },
        { name: 'usuario_nome', type: 'text' },
        { name: 'historico_auditoria', type: 'json' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ]

      if (fechamentosCol) {
        fields.push({
          name: 'fechamento_id',
          type: 'relation',
          collectionId: fechamentosCol.id,
          maxSelect: 1,
        })
      }

      col = new Collection({
        name: 'fechamento_cancelamentos',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: fields,
        indexes: [],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('fechamento_cancelamentos')
      app.delete(col)
    } catch (_) {}
  },
)
