migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const lojasId = lojasCol ? lojasCol.id : 'lojas'
    const colabsCol = app.findCollectionByNameOrId('colaboradores')
    const colabsId = colabsCol ? colabsCol.id : 'colaboradores'
    const usersCol = app.findCollectionByNameOrId('users')
    const usersId = usersCol ? usersCol.id : 'users'

    const regraAdminOuLoja = (campoLoja) =>
      `@request.auth.id != '' && (` +
      `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || ` +
      `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= ${campoLoja}` +
      `)`

    const regraAdminOuRH = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH')`

    // Verificar se a coleção já existe
    try {
      const existente = app.findCollectionByNameOrId('holerites')
      if (existente) return
    } catch (_) {}

    const colHolerites = new Collection({
      name: 'holerites',
      type: 'base',
      listRule: regraAdminOuLoja('loja'),
      viewRule: regraAdminOuLoja('loja'),
      createRule: regraAdminOuLoja('loja'),
      updateRule: regraAdminOuLoja('loja'),
      deleteRule: regraAdminOuRH,
      fields: [
        {
          name: 'loja',
          type: 'relation',
          required: true,
          collectionId: lojasId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'competencia',
          type: 'text',
          required: true,
        },
        {
          name: 'colaborador',
          type: 'relation',
          required: true,
          collectionId: colabsId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'arquivo',
          type: 'file',
          required: false,
          maxSelect: 1,
          maxSize: 10485760, // 10MB
          mimeTypes: ['application/pdf'],
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['importado', 'aguardando_assinatura', 'assinado'],
          maxSelect: 1,
        },
        {
          name: 'enviado_em',
          type: 'date',
          required: false,
        },
        {
          name: 'assinado_em',
          type: 'date',
          required: false,
        },
        {
          name: 'ip_assinatura',
          type: 'text',
          required: false,
        },
        {
          name: 'assinatura_imagem',
          type: 'file',
          required: false,
          maxSelect: 1,
          maxSize: 5242880, // 5MB
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
        },
        {
          name: 'assinatura_nome',
          type: 'text',
          required: false,
        },
        {
          name: 'assinatura_cpf',
          type: 'text',
          required: false,
        },
        {
          name: 'token_assinatura',
          type: 'text',
          required: false,
        },
        {
          name: 'token_expira',
          type: 'date',
          required: false,
        },
        {
          name: 'usuario_id',
          type: 'relation',
          required: true,
          collectionId: usersId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_holerites_loja_comp ON holerites (loja, competencia)',
        'CREATE INDEX idx_holerites_colab ON holerites (colaborador)',
        'CREATE INDEX idx_holerites_status ON holerites (status)',
        'CREATE INDEX idx_holerites_token ON holerites (token_assinatura)',
      ],
    })

    app.save(colHolerites)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('holerites')
      if (col) app.delete(col)
    } catch (_) {}
  },
)
