migrate(
  (app) => {
    const collection = new Collection({
      name: 'configuracoes_aparencia',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'chave', type: 'text', required: true },
        { name: 'cor_fundo', type: 'text' },
        { name: 'cor_primaria', type: 'text' },
        { name: 'cor_sidebar_fundo', type: 'text' },
        { name: 'cor_sidebar_texto', type: 'text' },
        { name: 'cor_erro', type: 'text' },
        {
          name: 'atualizado_por_id',
          type: 'relation',
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
        },
        { name: 'atualizado_por_nome', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_conf_aparencia_chave ON configuracoes_aparencia (chave)'],
    })

    app.save(collection)

    // Inserir registro padrão único 'tema_padrao'
    const record = new Record(collection)
    record.set('chave', 'tema_padrao')
    record.set('cor_fundo', '#f8fafc') // slate-50 / default background
    record.set('cor_primaria', '#0f172a') // slate-900 / default primary
    record.set('cor_sidebar_fundo', '#0f172a') // slate-900 / default sidebar
    record.set('cor_sidebar_texto', '#e2e8f0') // slate-200 / default sidebar text
    record.set('cor_erro', '#ef4444') // red-500 / default error
    record.set('atualizado_por_nome', 'Sistema')
    app.save(record)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('configuracoes_aparencia')
      app.delete(col)
    } catch (_) {}
  },
)
