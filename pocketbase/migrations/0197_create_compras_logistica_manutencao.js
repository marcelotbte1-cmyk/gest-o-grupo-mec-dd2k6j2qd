migrate(
  (app) => {
    // 1. Coleções para o Novo Módulo Compras/Logística/Manutenção
    //
    // Regra de Isolamento por Loja (conforme migrações 0192/0196):
    // Administrador e Financeiro: irrestritos.
    // Usuários de loja/gerente: apenas da própria loja via vínculo ativo em usuarios_lojas.

    const lojasCol = app.findCollectionByNameOrId('lojas')
    const lojasId = lojasCol ? lojasCol.id : 'lojas'

    const regraAdminOuLoja = (campoLoja) =>
      `@request.auth.id != '' && (` +
      `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || ` +
      `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= ${campoLoja}` +
      `)`

    const regraExclusao = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`

    // (A) manutencao_preventiva
    const colManutencaoPreventiva = new Collection({
      name: 'manutencao_preventiva',
      type: 'base',
      listRule: regraAdminOuLoja('loja_id'),
      viewRule: regraAdminOuLoja('loja_id'),
      createRule: regraAdminOuLoja('loja_id'),
      updateRule: regraAdminOuLoja('loja_id'),
      deleteRule: regraExclusao,
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'numero', type: 'number', required: false },
        { name: 'atividade', type: 'text', required: true },
        {
          name: 'periodicidade',
          type: 'select',
          required: true,
          values: [
            'Anual',
            'Semestral',
            'Trimestral',
            'Bimestral',
            'Mensal',
            'Quinzenal',
            'Semanal',
            'Livre',
          ],
          maxSelect: 1,
        },
        { name: 'periodicidade_dias', type: 'number', required: false },
        { name: 'data_base', type: 'date', required: false },
        { name: 'data_realizacao', type: 'date', required: false },
        { name: 'data_a_ser_feita', type: 'date', required: false },
        { name: 'mes_conclusao', type: 'text', required: false },
        { name: 'observacao', type: 'text', required: false },
        { name: 'historico_execucoes', type: 'json', required: false },
        { name: 'chave_dedup', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_mnt_prev_loja ON manutencao_preventiva (loja_id)',
        'CREATE INDEX idx_mnt_prev_data_feita ON manutencao_preventiva (data_a_ser_feita)',
        'CREATE INDEX idx_mnt_prev_dedup ON manutencao_preventiva (chave_dedup)',
      ],
    })
    app.save(colManutencaoPreventiva)

    // (B) manutencao_corretiva
    const colManutencaoCorretiva = new Collection({
      name: 'manutencao_corretiva',
      type: 'base',
      listRule: regraAdminOuLoja('loja_id'),
      viewRule: regraAdminOuLoja('loja_id'),
      createRule: regraAdminOuLoja('loja_id'),
      updateRule: regraAdminOuLoja('loja_id'),
      deleteRule: regraExclusao,
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'atividade_servico', type: 'text', required: true },
        {
          name: 'situacao',
          type: 'select',
          required: true,
          values: ['Pendente', 'Resolvido'],
          maxSelect: 1,
        },
        {
          name: 'prioridade',
          type: 'select',
          required: true,
          values: ['Alta', 'Média', 'Baixa'],
          maxSelect: 1,
        },
        { name: 'responsavel', type: 'text', required: false },
        { name: 'local', type: 'text', required: false },
        { name: 'semana_data', type: 'text', required: false },
        { name: 'comprar', type: 'text', required: false },
        { name: 'observacao', type: 'text', required: false },
        { name: 'data_resolucao', type: 'date', required: false },
        {
          name: 'resolvido_por_id',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_mnt_corr_loja ON manutencao_corretiva (loja_id)',
        'CREATE INDEX idx_mnt_corr_sit ON manutencao_corretiva (situacao)',
        'CREATE INDEX idx_mnt_corr_prio ON manutencao_corretiva (prioridade)',
        'CREATE INDEX idx_mnt_corr_data ON manutencao_corretiva (data)',
      ],
    })
    app.save(colManutencaoCorretiva)

    // (C) compras_pedidos
    const colCompras = new Collection({
      name: 'compras_pedidos',
      type: 'base',
      listRule: regraAdminOuLoja('loja_id'),
      viewRule: regraAdminOuLoja('loja_id'),
      createRule: regraAdminOuLoja('loja_id'),
      updateRule: regraAdminOuLoja('loja_id'),
      deleteRule: regraExclusao,
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'descricao', type: 'text', required: true },
        { name: 'fornecedor', type: 'text', required: false },
        { name: 'valor', type: 'number', required: false },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['Pendente', 'Aprovado', 'Em cotação', 'Entregue', 'Cancelado'],
          maxSelect: 1,
        },
        { name: 'responsavel', type: 'text', required: false },
        { name: 'observacao', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_compras_loja ON compras_pedidos (loja_id)',
        'CREATE INDEX idx_compras_data ON compras_pedidos (data)',
        'CREATE INDEX idx_compras_status ON compras_pedidos (status)',
      ],
    })
    app.save(colCompras)

    // (D) logistica_remessas
    const colLogistica = new Collection({
      name: 'logistica_remessas',
      type: 'base',
      listRule: regraAdminOuLoja('loja_id'),
      viewRule: regraAdminOuLoja('loja_id'),
      createRule: regraAdminOuLoja('loja_id'),
      updateRule: regraAdminOuLoja('loja_id'),
      deleteRule: regraExclusao,
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'descricao', type: 'text', required: true },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          values: ['Transferência', 'Entrega', 'Devolução', 'Suprimentos', 'Outro'],
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          required: true,
          values: ['Planejado', 'Em trânsito', 'Entregue', 'Cancelado'],
          maxSelect: 1,
        },
        { name: 'origem', type: 'text', required: false },
        { name: 'destino', type: 'text', required: false },
        { name: 'responsavel', type: 'text', required: false },
        { name: 'valor', type: 'number', required: false },
        { name: 'observacao', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_log_loja ON logistica_remessas (loja_id)',
        'CREATE INDEX idx_log_data ON logistica_remessas (data)',
        'CREATE INDEX idx_log_status ON logistica_remessas (status)',
      ],
    })
    app.save(colLogistica)
  },
  (app) => {
    const colecoes = [
      'logistica_remessas',
      'compras_pedidos',
      'manutencao_corretiva',
      'manutencao_preventiva',
    ]
    for (const nome of colecoes) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        if (col) app.delete(col)
      } catch (_) {}
    }
  },
)
