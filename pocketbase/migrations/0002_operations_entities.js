migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const pdvsCol = app.findCollectionByNameOrId('pdvs')
    const meiosCol = app.findCollectionByNameOrId('meios_pagamento')
    const contasCol = app.findCollectionByNameOrId('contas_bancarias')

    // 10. fechamentos
    const fechamentos = new Collection({
      name: 'fechamentos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'pdv_id', type: 'relation', collectionId: pdvsCol.id, maxSelect: 1 },
        {
          name: 'usuario_id',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
        },
        {
          name: 'status',
          type: 'select',
          values: [
            'Em preenchimento',
            'Enviado pela loja',
            'Em conferência',
            'Conciliado',
            'Divergência',
            'Corrigido',
            'Aprovado',
          ],
          maxSelect: 1,
          required: true,
        },
        { name: 'total_dia', type: 'number' },
        { name: 'total_pdv', type: 'number' },
        { name: 'quantidade_tickets', type: 'number' },
        { name: 'ticket_medio', type: 'number' },
        { name: 'valor_gis', type: 'number' },
        { name: 'temperatura_loja', type: 'number' },
        { name: 'temperatura_estoque', type: 'number' },
        { name: 'fundo_esperado', type: 'number' },
        { name: 'fundo_contado', type: 'number' },
        { name: 'sobra_falta', type: 'number' },
        { name: 'fornecedor_saldo', type: 'number' },
        { name: 'observacoes', type: 'text' },
        { name: 'justificativa', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_fechamento_loja_data ON fechamentos (loja_id, data)',
        'CREATE INDEX idx_fechamento_data ON fechamentos (data)',
        'CREATE INDEX idx_fechamento_status ON fechamentos (status)',
      ],
    })
    app.save(fechamentos)

    // 11. fechamento_itens
    const fechamentosCol = app.findCollectionByNameOrId('fechamentos')
    const fechamentoItens = new Collection({
      name: 'fechamento_itens',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'fechamento_id',
          type: 'relation',
          required: true,
          collectionId: fechamentosCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'meio_pagamento_id',
          type: 'relation',
          required: true,
          collectionId: meiosCol.id,
          maxSelect: 1,
        },
        { name: 'valor', type: 'number', required: true },
        { name: 'origem', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_fech_itens_fechamento ON fechamento_itens (fechamento_id)',
        'CREATE INDEX idx_fech_itens_meio ON fechamento_itens (meio_pagamento_id)',
      ],
    })
    app.save(fechamentoItens)

    // 12. caixinha_movimentos
    const caixinhaMovimentos = new Collection({
      name: 'caixinha_movimentos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'tipo',
          type: 'select',
          values: ['Entrada', 'Saída'],
          maxSelect: 1,
          required: true,
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'comprovante', type: 'file', maxSelect: 1, maxSize: 10485760 },
        { name: 'fechamento_id', type: 'relation', collectionId: fechamentosCol.id, maxSelect: 1 },
        { name: 'usuario_id', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_caixinha_loja ON caixinha_movimentos (loja_id)',
        'CREATE INDEX idx_caixinha_created ON caixinha_movimentos (created DESC)',
      ],
    })
    app.save(caixinhaMovimentos)

    // 13. movimentacoes_bancarias
    const movimentacoesBancarias = new Collection({
      name: 'movimentacoes_bancarias',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'conta_id',
          type: 'relation',
          required: true,
          collectionId: contasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'historico', type: 'text', required: true },
        { name: 'documento', type: 'text' },
        { name: 'valor', type: 'number', required: true },
        {
          name: 'tipo',
          type: 'select',
          values: ['Credito', 'Debito'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'status_conciliacao',
          type: 'select',
          values: ['Pendente', 'Conciliado', 'Divergente'],
          maxSelect: 1,
          required: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_mov_banco_conta ON movimentacoes_bancarias (conta_id)',
        'CREATE INDEX idx_mov_banco_data ON movimentacoes_bancarias (data)',
      ],
    })
    app.save(movimentacoesBancarias)

    // 14. envelopes
    const movBancariaCol = app.findCollectionByNameOrId('movimentacoes_bancarias')
    const envelopes = new Collection({
      name: 'envelopes',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'protocolo', type: 'text' },
        {
          name: 'status',
          type: 'select',
          values: ['Aberto', 'Recolhido', 'Entregue', 'Depositado', 'Conciliado'],
          maxSelect: 1,
          required: true,
        },
        { name: 'deposito_id', type: 'relation', collectionId: movBancariaCol.id, maxSelect: 1 },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_envelopes_loja ON envelopes (loja_id)',
        'CREATE INDEX idx_envelopes_status ON envelopes (status)',
      ],
    })
    app.save(envelopes)

    // 15. fornecedor_movimentos
    const fornecedorMovimentos = new Collection({
      name: 'fornecedor_movimentos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'tipo',
          type: 'select',
          values: ['Entrada', 'Saída'],
          maxSelect: 1,
          required: true,
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'comprovante', type: 'file', maxSelect: 1, maxSize: 10485760 },
        {
          name: 'status_conferencia',
          type: 'select',
          values: ['Pendente', 'Conferido'],
          maxSelect: 1,
          required: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_fornecedor_loja ON fornecedor_movimentos (loja_id)'],
    })
    app.save(fornecedorMovimentos)

    // 16. metas
    const metas = new Collection({
      name: 'metas',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'nome', type: 'text', required: true }, // Meta MEC, Meta Cacau, Meta 1, Meta 2, Meta 3, Ponto de equilíbrio
        { name: 'periodo', type: 'text', required: true }, // "2025-01", "2025-02"
        { name: 'valor_meta', type: 'number', required: true },
        {
          name: 'tipo_regra',
          type: 'select',
          values: ['crescimento_ano_anterior', 'valor_fixo', 'ponto_equilibrio'],
          maxSelect: 1,
          required: true,
        },
        { name: 'percentual_min', type: 'number' },
        { name: 'percentual_max', type: 'number' },
        { name: 'fonte', type: 'text' },
        { name: 'responsavel', type: 'text' },
        {
          name: 'status',
          type: 'select',
          values: ['Ativa', 'Inativa'],
          maxSelect: 1,
          required: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_metas_loja_periodo ON metas (loja_id, periodo)'],
    })
    app.save(metas)

    // 17. vendas_pdv
    const vendasPdv = new Collection({
      name: 'vendas_pdv',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'pdv_id',
          type: 'relation',
          required: true,
          collectionId: pdvsCol.id,
          maxSelect: 1,
        },
        { name: 'data', type: 'date', required: true },
        { name: 'total', type: 'number', required: true },
        { name: 'tickets', type: 'number' },
        { name: 'origem_arquivo', type: 'text' },
        { name: 'arquivo_hash', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_vendas_pdv_loja_data ON vendas_pdv (loja_id, data)',
        'CREATE INDEX idx_vendas_pdv_hash ON vendas_pdv (arquivo_hash)',
      ],
    })
    app.save(vendasPdv)

    // 18. transacoes_adquirente
    const transacoesAdquirente = new Collection({
      name: 'transacoes_adquirente',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'adquirente',
          type: 'select',
          values: ['Cielo', 'Rede', 'Outra'],
          maxSelect: 1,
          required: true,
        },
        { name: 'nsu', type: 'text' },
        { name: 'bandeira', type: 'text' },
        { name: 'parcela', type: 'number' },
        { name: 'valor_bruto', type: 'number', required: true },
        { name: 'taxa', type: 'number' },
        { name: 'valor_liquido', type: 'number' },
        { name: 'data_transacao', type: 'date', required: true },
        { name: 'data_recebimento_prevista', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: ['Previsto', 'Liquidado', 'Divergente', 'Dados incompletos'],
          maxSelect: 1,
          required: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_trans_adq_loja ON transacoes_adquirente (loja_id)',
        'CREATE INDEX idx_trans_adq_data ON transacoes_adquirente (data_transacao)',
      ],
    })
    app.save(transacoesAdquirente)

    // 19. recebiveis
    const transCol = app.findCollectionByNameOrId('transacoes_adquirente')
    const recebiveis = new Collection({
      name: 'recebiveis',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'transacao_id',
          type: 'relation',
          required: true,
          collectionId: transCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'valor_previsto', type: 'number', required: true },
        { name: 'valor_liquidado', type: 'number' },
        { name: 'data_prevista', type: 'date', required: true },
        { name: 'data_liquidada', type: 'date' },
        {
          name: 'status',
          type: 'select',
          values: ['Previsto', 'Liquidado', 'Divergente'],
          maxSelect: 1,
          required: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_recebiveis_transacao ON recebiveis (transacao_id)',
        'CREATE INDEX idx_recebiveis_prevista ON recebiveis (data_prevista)',
      ],
    })
    app.save(recebiveis)

    // 20. conciliacoes
    const conciliacoes = new Collection({
      name: 'conciliacoes',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'tipo',
          type: 'select',
          values: [
            'PDV_Fechamento',
            'Fechamento_Adquirente',
            'Recebivel_Banco',
            'Envelope_Deposito',
          ],
          maxSelect: 1,
          required: true,
        },
        { name: 'origem_id', type: 'text', required: true },
        { name: 'destino_id', type: 'text' },
        { name: 'origem_valor', type: 'number' },
        { name: 'destino_valor', type: 'number' },
        { name: 'diferenca', type: 'number' },
        {
          name: 'status',
          type: 'select',
          values: ['Conciliado', 'Divergência'],
          maxSelect: 1,
          required: true,
        },
        { name: 'usuario_id', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_conciliacoes_tipo ON conciliacoes (tipo)',
        'CREATE INDEX idx_conciliacoes_origem ON conciliacoes (origem_id)',
      ],
    })
    app.save(conciliacoes)

    // 21. ocorrencias
    const ocorrencias = new Collection({
      name: 'ocorrencias',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'tipo',
          type: 'select',
          values: [
            'Falta de caixa',
            'Sobra de caixa',
            'Divergência PDV',
            'Divergência Cielo',
            'Divergência Rede',
            'Divergência Itaú',
            'PIX',
            'Voucher',
            'iFood',
            'Temperatura irregular',
            'Depósito/Envelope divergente',
            'Outros',
          ],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'categoria',
          type: 'select',
          values: [
            'Caixa',
            'Conciliação',
            'Adquirente',
            'Banco',
            'Pagamento',
            'Marketplace',
            'Operacional',
            'Outro',
          ],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'prioridade',
          type: 'select',
          values: ['Alta', 'Média', 'Baixa'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'origem',
          type: 'select',
          values: ['Automática', 'Manual'],
          maxSelect: 1,
          required: true,
        },
        { name: 'valor', type: 'number' },
        { name: 'descricao', type: 'text', required: true },
        { name: 'responsavel_id', type: 'relation', collectionId: '_pb_users_auth_', maxSelect: 1 },
        {
          name: 'status',
          type: 'select',
          values: ['Aberta', 'Em análise', 'Resolvida'],
          maxSelect: 1,
          required: true,
        },
        { name: 'justificativa', type: 'text' },
        { name: 'fechamento_id', type: 'relation', collectionId: fechamentosCol.id, maxSelect: 1 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_ocorrencias_loja ON ocorrencias (loja_id)',
        'CREATE INDEX idx_ocorrencias_status ON ocorrencias (status)',
        'CREATE INDEX idx_ocorrencias_prioridade ON ocorrencias (prioridade)',
      ],
    })
    app.save(ocorrencias)

    // 22. anexos
    const anexos = new Collection({
      name: 'anexos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'entidade_tipo',
          type: 'select',
          values: ['fechamento', 'caixinha', 'envelope', 'fornecedor', 'ocorrencia'],
          maxSelect: 1,
          required: true,
        },
        { name: 'entidade_id', type: 'text', required: true },
        { name: 'arquivo', type: 'file', required: true, maxSelect: 1, maxSize: 15728640 },
        { name: 'descricao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_anexos_entidade ON anexos (entidade_tipo, entidade_id)'],
    })
    app.save(anexos)

    // 23. auditoria
    const auditoria = new Collection({
      name: 'auditoria',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'usuario_id',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
        },
        { name: 'entidade', type: 'text', required: true },
        { name: 'registro_id', type: 'text', required: true },
        { name: 'campo', type: 'text' },
        { name: 'valor_anterior', type: 'text' },
        { name: 'valor_novo', type: 'text' },
        { name: 'justificativa', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_auditoria_registro ON auditoria (entidade, registro_id)',
        'CREATE INDEX idx_auditoria_created ON auditoria (created DESC)',
      ],
    })
    app.save(auditoria)
  },
  (app) => {
    const toDelete = [
      'auditoria',
      'anexos',
      'ocorrencias',
      'conciliacoes',
      'recebiveis',
      'transacoes_adquirente',
      'vendas_pdv',
      'metas',
      'fornecedor_movimentos',
      'envelopes',
      'movimentacoes_bancarias',
      'caixinha_movimentos',
      'fechamento_itens',
      'fechamentos',
    ]
    for (const name of toDelete) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
