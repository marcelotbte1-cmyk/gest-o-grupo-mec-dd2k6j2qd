migrate(
  (app) => {
    // 1. Criar coleção cartao_empresa_competencias (controle mensal por competência)
    if (!app.hasTable('cartao_empresa_competencias')) {
      const competenciasCol = new Collection({
        name: 'cartao_empresa_competencias',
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
          { name: 'competencia', type: 'text', required: true },
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['Aberta', 'Em auditoria', 'Fechada'],
            maxSelect: 1,
          },
          { name: 'fechado_em', type: 'date' },
          {
            name: 'fechado_por_id',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'fechado_por_nome', type: 'text' },
          { name: 'total_lancamentos', type: 'number' },
          { name: 'total_valor', type: 'number' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_cartao_comp ON cartao_empresa_competencias (competencia)',
        ],
      })
      app.save(competenciasCol)
    }

    // 2. Criar coleção cartao_empresa_lancamentos (compras corporativas com cartão)
    if (!app.hasTable('cartao_empresa_lancamentos')) {
      const fornecedoresCol = app.findCollectionByNameOrId('despesas_fornecedores')
      const gruposCol = app.findCollectionByNameOrId('despesas_grupos')
      const descCol = app.findCollectionByNameOrId('despesas_descricoes')

      const lancamentosCol = new Collection({
        name: 'cartao_empresa_lancamentos',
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
          { name: 'competencia', type: 'text', required: true },
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number', required: true },
          { name: 'data', type: 'date', required: true },
          {
            name: 'fornecedor_id',
            type: 'relation',
            collectionId: fornecedoresCol.id,
            maxSelect: 1,
          },
          { name: 'fornecedor_nome', type: 'text', required: true },
          { name: 'valor', type: 'number', required: true },
          { name: 'nf_numero', type: 'text' },
          {
            name: 'nf_anexo',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760,
          },
          { name: 'descricao', type: 'text' },
          { name: 'lojas_ids', type: 'json' },
          { name: 'lojas_nomes', type: 'json' },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['Lancado', 'Em auditoria', 'Auditado'],
            maxSelect: 1,
          },
          {
            name: 'tipo_enquadramento',
            type: 'select',
            values: ['despesa', 'fornecedor'],
            maxSelect: 1,
          },
          {
            name: 'classificacao',
            type: 'select',
            values: ['Despesa', 'CMV'],
            maxSelect: 1,
          },
          {
            name: 'grupo_id',
            type: 'relation',
            collectionId: gruposCol.id,
            maxSelect: 1,
          },
          {
            name: 'descricao_id',
            type: 'relation',
            collectionId: descCol.id,
            maxSelect: 1,
          },
          {
            name: 'criado_por_id',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'criado_por_nome', type: 'text' },
          {
            name: 'auditado_por_id',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'auditado_por_nome', type: 'text' },
          { name: 'auditado_em', type: 'date' },
          { name: 'fechado_em', type: 'date' },
          {
            name: 'fechado_por_id',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'despesas_geradas_ids', type: 'json' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_cartao_lanc_comp ON cartao_empresa_lancamentos (competencia)',
          'CREATE INDEX idx_cartao_lanc_status ON cartao_empresa_lancamentos (status)',
          'CREATE INDEX idx_cartao_lanc_data ON cartao_empresa_lancamentos (data)',
        ],
      })
      app.save(lancamentosCol)
    }

    // 3. Pré-cadastro idempotente de Fornecedores do Cartão de Crédito Corporativo
    // Padrão de capitalização obrigatório: Title Case com conectivos de/da/do/das/dos/e/para/com em minúsculas
    const conectivos = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'para', 'com'])
    const siglas = new Set([
      'ti',
      'cnpj',
      'cpf',
      'me',
      'epp',
      'sa',
      'ltda',
      'mei',
      'amc',
      'ea',
      'sp',
      'ibac',
    ])

    function capitalizarNomeFornecedor(str) {
      if (!str) return ''
      const palavras = String(str).trim().split(/\s+/)
      return palavras
        .map((p, idx) => {
          const lower = p.toLowerCase()
          if (idx > 0 && conectivos.has(lower)) return lower
          if (siglas.has(lower)) return lower.toUpperCase()
          if (lower.includes('-')) {
            return lower
              .split('-')
              .map((sub, sIdx) => {
                if ((idx > 0 || sIdx > 0) && conectivos.has(sub)) return sub
                if (siglas.has(sub)) return sub.toUpperCase()
                return sub.charAt(0).toUpperCase() + sub.slice(1)
              })
              .join('-')
          }
          if (lower.includes('/')) {
            return lower
              .split('/')
              .map((sub, sIdx) => {
                if ((idx > 0 || sIdx > 0) && conectivos.has(sub)) return sub
                if (siglas.has(sub)) return sub.toUpperCase()
                return sub.charAt(0).toUpperCase() + sub.slice(1)
              })
              .join('/')
          }
          return lower.charAt(0).toUpperCase() + lower.slice(1)
        })
        .join(' ')
    }

    // Lista abrangente de fornecedores comuns de caixinha e compras corporativas no cartão
    const fornecedoresPlanilhaCartao = [
      'Kalunga',
      'Mercado Livre',
      'Amazon',
      'Leroy Merlin',
      'Posto de Combustível',
      'Posto Ipiranga',
      'Posto Shell',
      'Posto Petrobras',
      'Uber',
      '99 App',
      'Google Gsuite e Workspace',
      'Microsoft 365',
      'Apple Servicos',
      'Adobe Systems',
      'Canva',
      'Cartório de Notas',
      'Correios Sedex',
      'Supermercado Shibata',
      'Supermercado Pão de Açúcar',
      'Carrefour',
      'Atacadão',
      'Assaí Atacadista',
      'Tenda Atacado',
      'Spani Atacadista',
      'Drogaria São Paulo',
      'Raia Drogasil',
      'Cobasi',
      'Petz',
      'Distribuidora de Bebidas',
      'Belfesta Artigos de Festa',
      'Monouso Descartáveis',
      'Nobel Pack Embalagens',
      'Chocodoce Insumos',
      'Casa Valduga',
      'Ibac Chocolates',
      'Oxford Canecas e Brindes',
      'Loja de Materiais Elétricos',
      'Chaveiro 24 Horas',
      'Papelaria Central',
      'Gráfica Rápida',
      'Manutenção de Ar-condicionado',
      'Dedetizadora Vale',
      'Lojas Americanas',
      'Magazine Luiza',
      'Camicado Casa',
      'Tok&Stok',
      'Fast Shop',
      'Construcard Materiais',
    ]

    const fornCol = app.findCollectionByNameOrId('despesas_fornecedores')
    if (fornCol) {
      for (const bruto of fornecedoresPlanilhaCartao) {
        const nomeFormatado = capitalizarNomeFornecedor(bruto)
        if (!nomeFormatado) continue

        // Verifica existência idempotente
        const jaExiste = app.findRecordsByFilter(
          'despesas_fornecedores',
          `nome_padronizado ~ '${nomeFormatado.replace(/'/g, "\\'")}'`,
          'id',
          1,
          0,
        )

        if (jaExiste.length === 0) {
          const rec = new Record(fornCol)
          rec.set('nome_padronizado', nomeFormatado)
          rec.set('ativo', true)
          rec.set('marcas', ['Todas'])
          rec.set('lojas_codigos', [])
          rec.set('variacoes_encontradas', nomeFormatado.toUpperCase())
          rec.set('observacoes', 'Pré-cadastro automático via Cartão da Empresa')
          app.save(rec)
        }
      }
    }
  },
  (app) => {
    try {
      const lanc = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
      if (lanc) app.delete(lanc)
    } catch (_) {}
    try {
      const comp = app.findCollectionByNameOrId('cartao_empresa_competencias')
      if (comp) app.delete(comp)
    } catch (_) {}
  },
)
