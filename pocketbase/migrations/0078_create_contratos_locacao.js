migrate(
  (app) => {
    // 1. Coleção: contratos_locacao
    // Armazena o contrato de locação de imóvel de cada loja do Grupo MeC (1 por loja)
    const contratosLocacao = new Collection({
      name: 'contratos_locacao',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule:
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
      updateRule:
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
      deleteRule:
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: app.findCollectionByNameOrId('lojas').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'metragem', type: 'number' },
        {
          name: 'tipo_reajuste',
          type: 'select',
          values: ['indice', 'percentual_fixo'],
          maxSelect: 1,
        },
        { name: 'indice_reajuste', type: 'text' }, // IPCA | IGP-DI | IGP-M
        { name: 'percentual_reajuste', type: 'number' }, // ex: 0.04 ou 0.05
        { name: 'mes_base_reajuste', type: 'text' }, // ex: "jul/2024"
        { name: 'aluguel_minimo', type: 'number' },
        { name: 'aluguel_m2_inicial', type: 'number' },
        { name: 'data_inicio', type: 'date' },
        { name: 'data_vencimento', type: 'date' },
        { name: 'data_negociacao_renovatoria', type: 'date' },
        { name: 'reajuste_1', type: 'number' },
        { name: 'reajuste_2', type: 'number' },
        { name: 'reajuste_3', type: 'number' },
        { name: 'reajuste_4', type: 'number' },
        { name: 'reajuste_5', type: 'number' },
        {
          name: 'origem_dados',
          type: 'select',
          values: ['planilha', 'manual'],
          maxSelect: 1,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_contratos_locacao_loja ON contratos_locacao (loja_id)',
        'CREATE INDEX idx_contratos_locacao_vencimento ON contratos_locacao (data_vencimento)',
      ],
    })
    app.save(contratosLocacao)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('contratos_locacao')
      app.delete(col)
    } catch (_) {}
  },
)
