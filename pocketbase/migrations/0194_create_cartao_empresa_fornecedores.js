migrate(
  (app) => {
    // 1. Criar coleção cartao_empresa_fornecedores própria do módulo Cartão da Empresa
    if (!app.hasTable('cartao_empresa_fornecedores')) {
      const fornecedoresCartaoCol = new Collection({
        name: 'cartao_empresa_fornecedores',
        type: 'base',
        listRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        viewRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        createRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        updateRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')",
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        fields: [
          { name: 'nome', type: 'text', required: true },
          { name: 'cnpj', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'origem', type: 'text' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_cartao_forn_nome ON cartao_empresa_fornecedores (nome)',
          'CREATE INDEX idx_cartao_forn_ativo ON cartao_empresa_fornecedores (ativo)',
        ],
      })
      app.save(fornecedoresCartaoCol)
    }

    // 2. Adicionar fornecedor_cartao_id como relação para a coleção própria de fornecedores do cartão
    const lancCol = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
    const fornCartaoCol = app.findCollectionByNameOrId('cartao_empresa_fornecedores')

    if (lancCol && fornCartaoCol) {
      if (!lancCol.fields.getByName('fornecedor_cartao_id')) {
        lancCol.fields.add(
          new RelationField({
            name: 'fornecedor_cartao_id',
            collectionId: fornCartaoCol.id,
            maxSelect: 1,
            required: false,
          }),
        )
        app.save(lancCol)
      }
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
      if (lancCol && lancCol.fields.getByName('fornecedor_cartao_id')) {
        lancCol.fields.removeByName('fornecedor_cartao_id')
        app.save(lancCol)
      }
    } catch (_) {}

    try {
      const col = app.findCollectionByNameOrId('cartao_empresa_fornecedores')
      if (col) app.delete(col)
    } catch (_) {}
  },
)
