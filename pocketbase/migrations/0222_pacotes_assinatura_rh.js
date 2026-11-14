/// Pacotes de assinatura conjunta de documentos RH (rubrica única aplicada a vários documentos).
/// Cria duas coleções: rh_pacotes_assinatura (pacote + token) e rh_pacotes_assinatura_itens (um item por documento).
migrate(
  (app) => {
    const colabId = app.findCollectionByNameOrId('colaboradores').id
    const modelosId = app.findCollectionByNameOrId('rh_modelos_documentos').id
    const usersId = '_pb_users_auth_'

    const pacotes = new Collection({
      type: 'base',
      name: 'rh_pacotes_assinatura',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'colaborador_id',
          type: 'relation',
          required: true,
          collectionId: colabId,
          maxSelect: 1,
          cascadeDelete: false,
        },
        { name: 'token', type: 'text', required: true },
        { name: 'status', type: 'select', maxSelect: 1, values: ['pendente', 'assinado'] },
        { name: 'criado_por_id', type: 'relation', collectionId: usersId, maxSelect: 1 },
        { name: 'criado_por_nome', type: 'text' },
        { name: 'celular_envio', type: 'text' },
        { name: 'assinatura_imagem', type: 'file', maxSelect: 1, maxSize: 5242880 },
        { name: 'assinatura_nome', type: 'text' },
        { name: 'assinatura_cpf', type: 'text' },
        { name: 'ip_assinatura', type: 'text' },
        { name: 'assinado_em', type: 'date' },
        { name: 'observacao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_pacotes_assin_token ON rh_pacotes_assinatura (token)',
        'CREATE INDEX idx_pacotes_assin_colab ON rh_pacotes_assinatura (colaborador_id)',
      ],
    })
    app.save(pacotes)

    const itens = new Collection({
      type: 'base',
      name: 'rh_pacotes_assinatura_itens',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'pacote_id',
          type: 'relation',
          required: true,
          collectionId: pacotes.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'modelo_id', type: 'relation', collectionId: modelosId, maxSelect: 1 },
        { name: 'titulo', type: 'text', required: true },
        {
          name: 'pdf_original',
          type: 'file',
          maxSelect: 1,
          maxSize: 52428800,
          mimeTypes: ['application/pdf'],
        },
        {
          name: 'pdf_assinado',
          type: 'file',
          maxSelect: 1,
          maxSize: 52428800,
          mimeTypes: ['application/pdf'],
        },
        { name: 'status', type: 'select', maxSelect: 1, values: ['pendente', 'assinado'] },
        { name: 'assinado_em', type: 'date' },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_pacotes_assin_itens_pacote ON rh_pacotes_assinatura_itens (pacote_id)',
      ],
    })
    app.save(itens)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('rh_pacotes_assinatura_itens'))
    } catch (e) {}
    try {
      app.delete(app.findCollectionByNameOrId('rh_pacotes_assinatura'))
    } catch (e) {}
  },
)
