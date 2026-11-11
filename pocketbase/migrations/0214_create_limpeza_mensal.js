migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const usersCol =
      app.findCollectionByNameOrId('users') || app.findCollectionByNameOrId('_pb_users_auth_')

    const PERFIS_GESTAO =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras'"
    const REGRA_LOJA_USUARIOS =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true'

    // 1. limpeza_fornecedores — auto-cadastro com dedup por nome (feito no service)
    if (!app.hasTable('limpeza_fornecedores')) {
      const fornCol = new Collection({
        name: 'limpeza_fornecedores',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != '' && (" + PERFIS_GESTAO + ')',
        updateRule: "@request.auth.id != '' && (" + PERFIS_GESTAO + ')',
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        fields: [
          { name: 'nome', type: 'text', required: true },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE INDEX idx_limpeza_forn_nome ON limpeza_fornecedores (nome)'],
      })
      app.save(fornCol)
    }

    // 2. limpeza_catalogo_itens — item, categoria (Limpeza/Descartável), fornecedor, lojas L01..L11
    if (!app.hasTable('limpeza_catalogo_itens')) {
      const fornRef = app.findCollectionByNameOrId('limpeza_fornecedores')
      const catCol = new Collection({
        name: 'limpeza_catalogo_itens',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != '' && (" + PERFIS_GESTAO + ')',
        updateRule: "@request.auth.id != '' && (" + PERFIS_GESTAO + ')',
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        fields: [
          { name: 'item', type: 'text', required: true },
          {
            name: 'categoria',
            type: 'select',
            required: true,
            values: ['Limpeza', 'Descartável'],
            maxSelect: 1,
          },
          { name: 'fornecedor', type: 'text' },
          {
            name: 'fornecedor_id',
            type: 'relation',
            collectionId: fornRef.id,
            maxSelect: 1,
          },
          { name: 'lojas_codigos', type: 'json' },
          { name: 'unidade', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'ordem', type: 'number' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_limpeza_cat_cat ON limpeza_catalogo_itens (categoria)',
          'CREATE INDEX idx_limpeza_cat_ativo ON limpeza_catalogo_itens (ativo)',
          'CREATE INDEX idx_limpeza_cat_item ON limpeza_catalogo_itens (item)',
        ],
      })
      app.save(catCol)
    }

    // 3. limpeza_pedidos — pedido mensal por loja, competencia 'AAAA-MM'
    if (!app.hasTable('limpeza_pedidos')) {
      const pedCol = new Collection({
        name: 'limpeza_pedidos',
        type: 'base',
        listRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= loja_id)',
        viewRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= loja_id)',
        createRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= loja_id)',
        updateRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= loja_id)',
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        fields: [
          {
            name: 'loja_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          { name: 'competencia', type: 'text', required: true },
          {
            name: 'status',
            type: 'select',
            values: ['Aberto', 'Enviado', 'Concluído'],
            maxSelect: 1,
          },
          {
            name: 'criado_por_id',
            type: 'relation',
            collectionId: usersCol.id,
            maxSelect: 1,
          },
          { name: 'enviado_em', type: 'date' },
          {
            name: 'enviado_por_id',
            type: 'relation',
            collectionId: usersCol.id,
            maxSelect: 1,
          },
          { name: 'concluido_em', type: 'date' },
          {
            name: 'concluido_por_id',
            type: 'relation',
            collectionId: usersCol.id,
            maxSelect: 1,
          },
          { name: 'observacao', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_limpeza_ped_loja_comp ON limpeza_pedidos (loja_id, competencia)',
          'CREATE INDEX idx_limpeza_ped_comp ON limpeza_pedidos (competencia)',
          'CREATE INDEX idx_limpeza_ped_status ON limpeza_pedidos (status)',
        ],
      })
      app.save(pedCol)
    }

    // 4. limpeza_pedido_itens
    if (!app.hasTable('limpeza_pedido_itens')) {
      const pedRef = app.findCollectionByNameOrId('limpeza_pedidos')
      const catRef = app.findCollectionByNameOrId('limpeza_catalogo_itens')
      const itensCol = new Collection({
        name: 'limpeza_pedido_itens',
        type: 'base',
        listRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)',
        viewRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)',
        createRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)',
        updateRule:
          "@request.auth.id != '' && (" +
          PERFIS_GESTAO +
          ' || ' +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)',
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
          REGRA_LOJA_USUARIOS +
          ' && ' +
          '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)',
        fields: [
          {
            name: 'pedido_id',
            type: 'relation',
            required: true,
            collectionId: pedRef.id,
            maxSelect: 1,
          },
          {
            name: 'catalogo_item_id',
            type: 'relation',
            collectionId: catRef.id,
            maxSelect: 1,
          },
          { name: 'quantidade_solicitada', type: 'number' },
          {
            name: 'situacao',
            type: 'select',
            values: ['Pendente', 'Entregue', 'Faltante'],
            maxSelect: 1,
          },
          { name: 'quantidade_entregue', type: 'number' },
          { name: 'data_entrega', type: 'date' },
          { name: 'observacao', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_limpeza_item_ped ON limpeza_pedido_itens (pedido_id)',
          'CREATE INDEX idx_limpeza_item_cat ON limpeza_pedido_itens (catalogo_item_id)',
          'CREATE INDEX idx_limpeza_item_sit ON limpeza_pedido_itens (situacao)',
        ],
      })
      app.save(itensCol)
    }

    // 5. limpeza_auditoria — usuario_id OBRIGATÓRIO (mesma regra do compras_auditoria)
    if (!app.hasTable('limpeza_auditoria')) {
      const auditCol = new Collection({
        name: 'limpeza_auditoria',
        type: 'base',
        listRule:
          "@request.auth.id != '' && (" +
          "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        viewRule:
          "@request.auth.id != '' && (" +
          "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        createRule: "@request.auth.id != ''",
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'usuario_id',
            type: 'relation',
            required: true,
            collectionId: usersCol.id,
            maxSelect: 1,
          },
          { name: 'usuario_nome', type: 'text' },
          { name: 'acao', type: 'text', required: true },
          { name: 'entidade', type: 'text' },
          { name: 'registro_id', type: 'text' },
          {
            name: 'loja_id',
            type: 'relation',
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          { name: 'competencia', type: 'text' },
          { name: 'detalhes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_limpeza_aud_user ON limpeza_auditoria (usuario_id)',
          'CREATE INDEX idx_limpeza_aud_comp ON limpeza_auditoria (competencia)',
          'CREATE INDEX idx_limpeza_aud_loja ON limpeza_auditoria (loja_id)',
        ],
      })
      app.save(auditCol)
    }
  },
  (app) => {
    try {
      const audit = app.findCollectionByNameOrId('limpeza_auditoria')
      if (audit) app.delete(audit)
    } catch (_) {}
    try {
      const itens = app.findCollectionByNameOrId('limpeza_pedido_itens')
      if (itens) app.delete(itens)
    } catch (_) {}
    try {
      const ped = app.findCollectionByNameOrId('limpeza_pedidos')
      if (ped) app.delete(ped)
    } catch (_) {}
    try {
      const cat = app.findCollectionByNameOrId('limpeza_catalogo_itens')
      if (cat) app.delete(cat)
    } catch (_) {}
    try {
      const forn = app.findCollectionByNameOrId('limpeza_fornecedores')
      if (forn) app.delete(forn)
    } catch (_) {}
  },
)
