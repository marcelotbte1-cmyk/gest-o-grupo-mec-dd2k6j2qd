migrate(
  (app) => {
    // 1. empresas (CNPJs do grupo)
    const empresas = new Collection({
      name: 'empresas',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'cnpj', type: 'text', required: true },
        { name: 'razao_social', type: 'text', required: true },
        { name: 'nome_fantasia', type: 'text', required: true },
        {
          name: 'status',
          type: 'select',
          values: ['Ativo', 'Inativo'],
          maxSelect: 1,
          required: true,
        },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_empresas_cnpj ON empresas (cnpj)'],
    })
    app.save(empresas)

    // 2. lojas
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const lojas = new Collection({
      name: 'lojas',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'empresa_id',
          type: 'relation',
          required: true,
          collectionId: empresasCol.id,
          maxSelect: 1,
        },
        { name: 'codigo', type: 'text', required: true }, // e.g. "Loja 01", "Loja 02"
        { name: 'nome', type: 'text', required: true },
        {
          name: 'segmento',
          type: 'select',
          values: [
            'Franquia Cacau Show',
            'Franquia da Havaianas',
            'Multimarcas Vestuário',
            'Doceria e Cafeteria',
          ],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'local_tipo',
          type: 'select',
          values: ['Loja de Shopping', 'Loja de Rua'],
          maxSelect: 1,
          required: true,
        },
        { name: 'cidade', type: 'text' },
        { name: 'gerente', type: 'text' },
        { name: 'responsavel_fechamento', type: 'text' },
        { name: 'qtd_caixas', type: 'number' },
        { name: 'percentual_gis', type: 'number' }, // e.g. 0.70
        { name: 'modulo_fornecedor', type: 'bool' }, // lojas 06 e 11
        { name: 'modulo_telemetria', type: 'bool' }, // temperatura (01, 02, 05, 07, 08)
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_lojas_codigo ON lojas (codigo)',
        'CREATE INDEX idx_lojas_empresa ON lojas (empresa_id)',
      ],
    })
    app.save(lojas)

    // 3. usuarios_lojas
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const usuariosLojas = new Collection({
      name: 'usuarios_lojas',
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
          cascadeDelete: true,
        },
        {
          name: 'loja_id',
          type: 'relation',
          required: true,
          collectionId: lojasCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'perfil',
          type: 'select',
          values: ['Funcionário', 'Gerente', 'Auxiliar financeiro', 'Financeiro', 'Administrador'],
          maxSelect: 1,
          required: true,
        },
        { name: 'loja_principal', type: 'bool' },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_user_loja ON usuarios_lojas (usuario_id, loja_id)',
        'CREATE INDEX idx_user_loja_user ON usuarios_lojas (usuario_id)',
        'CREATE INDEX idx_user_loja_loja ON usuarios_lojas (loja_id)',
      ],
    })
    app.save(usuariosLojas)

    // 4. pdvs
    const pdvs = new Collection({
      name: 'pdvs',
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
        { name: 'codigo', type: 'text', required: true }, // PDV01, PDV02, PDV03
        {
          name: 'fornecedor',
          type: 'select',
          values: ['Software Show', 'Gestão Click', 'CIGAM', 'Datacaixa'],
          maxSelect: 1,
          required: true,
        },
        { name: 'fundo_fixo', type: 'number' },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_pdvs_loja ON pdvs (loja_id)'],
    })
    app.save(pdvs)

    // 5. meios_pagamento
    const meiosPagamento = new Collection({
      name: 'meios_pagamento',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        {
          name: 'categoria',
          type: 'select',
          values: [
            'Dinheiro',
            'PIX',
            'Débito',
            'Crédito',
            'Voucher/Benefício',
            'Ecommerce',
            'Interno',
            'Outro',
          ],
          maxSelect: 1,
          required: true,
        },
        { name: 'operador', type: 'text' },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_meios_nome ON meios_pagamento (nome)'],
    })
    app.save(meiosPagamento)

    // 6. loja_meios_pagamento
    const meiosCol = app.findCollectionByNameOrId('meios_pagamento')
    const lojaMeios = new Collection({
      name: 'loja_meios_pagamento',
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
          name: 'meio_pagamento_id',
          type: 'relation',
          required: true,
          collectionId: meiosCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'ativo', type: 'bool' },
        { name: 'compoe_venda', type: 'bool' },
        { name: 'conciliar', type: 'bool' },
        {
          name: 'adquirente',
          type: 'select',
          values: ['Cielo', 'Rede', 'Itau', 'Outra', 'Nenhuma'],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_loja_meio ON loja_meios_pagamento (loja_id, meio_pagamento_id)',
        'CREATE INDEX idx_loja_meios_loja ON loja_meios_pagamento (loja_id)',
      ],
    })
    app.save(lojaMeios)

    // 7. configuracoes_loja
    const configuracoesLoja = new Collection({
      name: 'configuracoes_loja',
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
        { name: 'chave', type: 'text', required: true },
        { name: 'valor', type: 'text', required: true },
        { name: 'descricao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_config_loja_chave ON configuracoes_loja (loja_id, chave)',
        'CREATE INDEX idx_config_loja ON configuracoes_loja (loja_id)',
      ],
    })
    app.save(configuracoesLoja)

    // 8. regras
    const regras = new Collection({
      name: 'regras',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'id_regra', type: 'text', required: true },
        { name: 'escopo', type: 'select', values: ['Grupo', 'Loja'], maxSelect: 1, required: true },
        { name: 'loja_id', type: 'relation', collectionId: lojasCol.id, maxSelect: 1 },
        { name: 'segmento', type: 'text' },
        { name: 'modulo', type: 'text', required: true },
        { name: 'nome', type: 'text', required: true },
        { name: 'gatilho', type: 'text' },
        { name: 'entrada_fonte', type: 'text' },
        { name: 'logica', type: 'text' },
        { name: 'parametro', type: 'text' },
        { name: 'tolerancia', type: 'number' },
        { name: 'resultado', type: 'text' },
        { name: 'acao_ok', type: 'text' },
        { name: 'acao_divergencia', type: 'text' },
        {
          name: 'prioridade',
          type: 'select',
          values: ['Crítica', 'Alta', 'Média', 'Baixa'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'status',
          type: 'select',
          values: ['Validado', 'Proposta', 'Validar', 'Ativo', 'Inativo'],
          maxSelect: 1,
          required: true,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_regras_id ON regras (id_regra)',
        'CREATE INDEX idx_regras_loja ON regras (loja_id)',
        'CREATE INDEX idx_regras_modulo ON regras (modulo)',
      ],
    })
    app.save(regras)

    // 9. contas_bancarias
    const contasBancarias = new Collection({
      name: 'contas_bancarias',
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
        { name: 'banco', type: 'text', required: true },
        { name: 'agencia', type: 'text', required: true },
        { name: 'conta', type: 'text', required: true },
        { name: 'tipo_conta', type: 'text' },
        { name: 'cnpj_titular', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_contas_loja ON contas_bancarias (loja_id)'],
    })
    app.save(contasBancarias)
  },
  (app) => {
    const toDelete = [
      'contas_bancarias',
      'regras',
      'configuracoes_loja',
      'loja_meios_pagamento',
      'meios_pagamento',
      'pdvs',
      'usuarios_lojas',
      'lojas',
      'empresas',
    ]
    for (const name of toDelete) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
