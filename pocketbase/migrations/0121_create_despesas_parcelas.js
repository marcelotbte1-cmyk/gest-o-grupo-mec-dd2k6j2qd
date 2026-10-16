migrate(
  (app) => {
    // 1. Criar coleção despesas_parcelas
    if (!app.hasTable('despesas_parcelas')) {
      const lancamentosCol = app.findCollectionByNameOrId('despesas_lancamentos')
      const lojasCol = app.findCollectionByNameOrId('lojas')
      const fornecedoresCol = app.findCollectionByNameOrId('despesas_fornecedores')
      const usersCol = app.findCollectionByNameOrId('users')

      const parcelasCol = new Collection({
        name: 'despesas_parcelas',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'lancamento_id',
            type: 'relation',
            required: true,
            collectionId: lancamentosCol.id,
            maxSelect: 1,
            cascadeDelete: true,
          },
          {
            name: 'loja_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          {
            name: 'tipo',
            type: 'select',
            values: ['despesa', 'fornecedor'],
            maxSelect: 1,
          },
          {
            name: 'fornecedor_id',
            type: 'relation',
            collectionId: fornecedoresCol.id,
            maxSelect: 1,
          },
          { name: 'fornecedor_nome', type: 'text' },
          { name: 'descricao', type: 'text' },
          { name: 'numero_parcela', type: 'number', required: true }, // ex: 1, 2, ...
          { name: 'total_parcelas', type: 'number', required: true }, // ex: 5
          { name: 'identificador_parcela', type: 'text', required: true }, // ex: "1/5"
          { name: 'valor', type: 'number', required: true },
          { name: 'data_vencimento', type: 'date', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['Pendente', 'Paga'],
            maxSelect: 1,
          },
          { name: 'data_pagamento', type: 'date' },
          { name: 'pago_por_id', type: 'relation', collectionId: usersCol.id, maxSelect: 1 },
          { name: 'pago_por_nome', type: 'text' },
          { name: 'observacao', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_desp_parc_lanc ON despesas_parcelas (lancamento_id)',
          'CREATE INDEX idx_desp_parc_loja ON despesas_parcelas (loja_id)',
          'CREATE INDEX idx_desp_parc_venc ON despesas_parcelas (data_vencimento)',
          'CREATE INDEX idx_desp_parc_status ON despesas_parcelas (status)',
          'CREATE INDEX idx_desp_parc_forn ON despesas_parcelas (fornecedor_id)',
          'CREATE INDEX idx_desp_parc_venc_status ON despesas_parcelas (data_vencimento, status)',
        ],
      })
      app.save(parcelasCol)
    }

    // 2. Adicionar campos informativos em despesas_lancamentos se não existirem
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      let changed = false
      if (!lancCol.fields.getByName('qtd_parcelas')) {
        lancCol.fields.add(
          new NumberField({
            name: 'qtd_parcelas',
            required: false,
          }),
        )
        changed = true
      }
      if (!lancCol.fields.getByName('periodicidade')) {
        lancCol.fields.add(
          new TextField({
            name: 'periodicidade',
            required: false,
          }),
        )
        changed = true
      }
      if (!lancCol.fields.getByName('intervalo_dias')) {
        lancCol.fields.add(
          new NumberField({
            name: 'intervalo_dias',
            required: false,
          }),
        )
        changed = true
      }
      if (changed) {
        app.save(lancCol)
      }
    } catch (errLanc) {
      console.log('Aviso ao adicionar campos de parcelamento em despesas_lancamentos:', errLanc)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('despesas_parcelas')
      app.delete(col)
    } catch (_) {}
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      if (lancCol.fields.getByName('qtd_parcelas')) lancCol.fields.removeByName('qtd_parcelas')
      if (lancCol.fields.getByName('periodicidade')) lancCol.fields.removeByName('periodicidade')
      if (lancCol.fields.getByName('intervalo_dias')) lancCol.fields.removeByName('intervalo_dias')
      app.save(lancCol)
    } catch (_) {}
  },
)
