migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const usersCol =
      app.findCollectionByNameOrId('users') || app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. compras_catalogo_itens
    // item text, categoria text, lojas_codigos json multi ['L01','L06','L11'], unidade text, ativo bool, ordem number
    if (!app.hasTable('compras_catalogo_itens')) {
      const catalogoCol = new Collection({
        name: 'compras_catalogo_itens',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        updateRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        fields: [
          { name: 'item', type: 'text', required: true },
          { name: 'categoria', type: 'text', required: true },
          { name: 'lojas_codigos', type: 'json' },
          { name: 'unidade', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'ordem', type: 'number' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_compras_cat_cat ON compras_catalogo_itens (categoria)',
          'CREATE INDEX idx_compras_cat_ativo ON compras_catalogo_itens (ativo)',
        ],
      })
      app.save(catalogoCol)
    }

    // 2. compras_pedidos: atualizar campos para suportar pedidos semanais por competência
    // Campos necessários:
    // loja_id (já existe)
    // competencia (text 'AAAA-MM-DD' data da segunda-feira da semana)
    // status (select: Aberto, Enviado, Concluído, Pendente, etc.)
    // criado_por_id (relation users)
    // enviado_em, enviado_por_id
    // concluido_em, concluido_por_id
    // observacao (já existe)
    const pedidosCol = app.findCollectionByNameOrId('compras_pedidos')
    if (pedidosCol) {
      const existingFieldNames = new Set(pedidosCol.fields.map((f) => f.name))

      if (!existingFieldNames.has('competencia')) {
        pedidosCol.fields.push(new Field({ name: 'competencia', type: 'text' }))
      }

      if (!existingFieldNames.has('criado_por_id')) {
        pedidosCol.fields.push(
          new Field({
            name: 'criado_por_id',
            type: 'relation',
            collectionId: usersCol.id,
            maxSelect: 1,
          }),
        )
      }

      if (!existingFieldNames.has('enviado_em')) {
        pedidosCol.fields.push(new Field({ name: 'enviado_em', type: 'date' }))
      }

      if (!existingFieldNames.has('enviado_por_id')) {
        pedidosCol.fields.push(
          new Field({
            name: 'enviado_por_id',
            type: 'relation',
            collectionId: usersCol.id,
            maxSelect: 1,
          }),
        )
      }

      if (!existingFieldNames.has('concluido_em')) {
        pedidosCol.fields.push(new Field({ name: 'concluido_em', type: 'date' }))
      }

      if (!existingFieldNames.has('concluido_por_id')) {
        pedidosCol.fields.push(
          new Field({
            name: 'concluido_por_id',
            type: 'relation',
            collectionId: usersCol.id,
            maxSelect: 1,
          }),
        )
      }

      // Tornar descricao, data e status compatíveis com os fluxos
      const descField = pedidosCol.fields.find((f) => f.name === 'descricao')
      if (descField) {
        descField.required = false
      }
      const dataField = pedidosCol.fields.find((f) => f.name === 'data')
      if (dataField) {
        dataField.required = false
      }

      // Adicionar valores 'Aberto', 'Enviado', 'Concluído' ao status
      const statusField = pedidosCol.fields.find((f) => f.name === 'status')
      if (statusField) {
        const valSet = new Set(statusField.values || [])
        ;['Aberto', 'Enviado', 'Concluído', 'Pendente', 'Cancelado'].forEach((v) => valSet.add(v))
        statusField.values = Array.from(valSet)
      }

      // API Rules de compras_pedidos com isolamento
      pedidosCol.listRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"
      pedidosCol.viewRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"
      pedidosCol.createRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"
      pedidosCol.updateRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"

      // Índice para loja + competencia
      const idxSet = new Set(pedidosCol.indexes || [])
      idxSet.add('CREATE INDEX idx_compras_ped_loja_comp ON compras_pedidos (loja_id, competencia)')
      idxSet.add('CREATE INDEX idx_compras_ped_comp ON compras_pedidos (competencia)')
      pedidosCol.indexes = Array.from(idxSet)

      app.save(pedidosCol)
    }

    // 3. compras_pedido_itens
    // pedido_id relation compras_pedidos OBRIGATÓRIO, catalogo_item_id relation compras_catalogo_itens, quantidade_solicitada number, situacao text: Pendente/Entregue/Faltante, quantidade_entregue number, data_entrega date, observacao text
    if (!app.hasTable('compras_pedido_itens')) {
      const catalogoCol = app.findCollectionByNameOrId('compras_catalogo_itens')

      const itensCol = new Collection({
        name: 'compras_pedido_itens',
        type: 'base',
        listRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)",
        viewRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)",
        createRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)",
        updateRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)",
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= pedido_id.loja_id)",
        fields: [
          {
            name: 'pedido_id',
            type: 'relation',
            required: true,
            collectionId: pedidosCol.id,
            maxSelect: 1,
          },
          {
            name: 'catalogo_item_id',
            type: 'relation',
            collectionId: catalogoCol.id,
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
          'CREATE INDEX idx_compras_item_ped ON compras_pedido_itens (pedido_id)',
          'CREATE INDEX idx_compras_item_cat ON compras_pedido_itens (catalogo_item_id)',
          'CREATE INDEX idx_compras_item_sit ON compras_pedido_itens (situacao)',
        ],
      })
      app.save(itensCol)
    }

    // 4. compras_auditoria
    // usuario_id relation users OBRIGATÓRIO — sem ele dá 400 'Failed to create record'
    if (!app.hasTable('compras_auditoria')) {
      const auditoriaCol = new Collection({
        name: 'compras_auditoria',
        type: 'base',
        listRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        viewRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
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
          'CREATE INDEX idx_compras_aud_user ON compras_auditoria (usuario_id)',
          'CREATE INDEX idx_compras_aud_comp ON compras_auditoria (competencia)',
          'CREATE INDEX idx_compras_aud_loja ON compras_auditoria (loja_id)',
        ],
      })
      app.save(auditoriaCol)
    }
  },
  (app) => {
    try {
      const audit = app.findCollectionByNameOrId('compras_auditoria')
      if (audit) app.delete(audit)
    } catch (_) {}
    try {
      const itens = app.findCollectionByNameOrId('compras_pedido_itens')
      if (itens) app.delete(itens)
    } catch (_) {}
    try {
      const cat = app.findCollectionByNameOrId('compras_catalogo_itens')
      if (cat) app.delete(cat)
    } catch (_) {}
  },
)
