migrate(
  (app) => {
    // 1. Criar coleção despesas_grupos
    if (!app.hasTable('despesas_grupos')) {
      const gruposCol = new Collection({
        name: 'despesas_grupos',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome', type: 'text', required: true },
          {
            name: 'marca',
            type: 'select',
            required: true,
            values: ['Cacau Show', 'Pingo Doce', 'Under Down', 'Havaianas', 'Todas'],
            maxSelect: 1,
          },
          { name: 'ativo', type: 'bool' },
          { name: 'ordem', type: 'number' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_desp_grupos_marca ON despesas_grupos (marca)',
          'CREATE INDEX idx_desp_grupos_nome ON despesas_grupos (nome)',
        ],
      })
      app.save(gruposCol)
    }

    // 2. Criar coleção despesas_descricoes
    if (!app.hasTable('despesas_descricoes')) {
      const gruposCol = app.findCollectionByNameOrId('despesas_grupos')
      const descricoesCol = new Collection({
        name: 'despesas_descricoes',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'descricao_padronizada', type: 'text', required: true },
          { name: 'grupo_id', type: 'relation', collectionId: gruposCol.id, maxSelect: 1 },
          { name: 'grupos_nomes', type: 'json' }, // array de nomes de grupos quando pertencer a mais de um
          { name: 'marcas', type: 'json' }, // ["Cacau Show", "Havaianas", etc.]
          { name: 'lojas_codigos', type: 'json' }, // ["L1", "L2", "L5", etc.]
          { name: 'codigos_originais', type: 'text' },
          { name: 'variacoes_encontradas', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_desp_desc_padrao ON despesas_descricoes (descricao_padronizada)',
          'CREATE INDEX idx_desp_desc_grupo ON despesas_descricoes (grupo_id)',
        ],
      })
      app.save(descricoesCol)
    }

    // 3. Criar coleção despesas_fornecedores
    if (!app.hasTable('despesas_fornecedores')) {
      const fornecedoresCol = new Collection({
        name: 'despesas_fornecedores',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'nome_padronizado', type: 'text', required: true },
          { name: 'cnpj', type: 'text' },
          { name: 'contato', type: 'text' },
          { name: 'marcas', type: 'json' }, // ["Cacau Show", "Havaianas", etc.]
          { name: 'lojas_codigos', type: 'json' }, // ["L1", "L2", ...]
          { name: 'variacoes_encontradas', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_desp_forn_nome ON despesas_fornecedores (nome_padronizado)',
          'CREATE INDEX idx_desp_forn_cnpj ON despesas_fornecedores (cnpj)',
        ],
      })
      app.save(fornecedoresCol)
    }

    // 4. Criar coleção despesas_lancamentos
    if (!app.hasTable('despesas_lancamentos')) {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      const gruposCol = app.findCollectionByNameOrId('despesas_grupos')
      const descricoesCol = app.findCollectionByNameOrId('despesas_descricoes')
      const fornecedoresCol = app.findCollectionByNameOrId('despesas_fornecedores')
      const usersCol = app.findCollectionByNameOrId('users')

      const lancamentosCol = new Collection({
        name: 'despesas_lancamentos',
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
          { name: 'competencia', type: 'text', required: true }, // "YYYY-MM"
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number', required: true },
          {
            name: 'grupo_id',
            type: 'relation',
            required: true,
            collectionId: gruposCol.id,
            maxSelect: 1,
          },
          {
            name: 'descricao_id',
            type: 'relation',
            required: true,
            collectionId: descricoesCol.id,
            maxSelect: 1,
          },
          {
            name: 'fornecedor_id',
            type: 'relation',
            collectionId: fornecedoresCol.id,
            maxSelect: 1,
          },
          { name: 'fornecedor_nome', type: 'text' },
          { name: 'valor', type: 'number', required: true },
          { name: 'observacao', type: 'text' },
          { name: 'criado_por_id', type: 'relation', collectionId: usersCol.id, maxSelect: 1 },
          { name: 'criado_por_nome', type: 'text' },
          { name: 'atualizado_por_id', type: 'relation', collectionId: usersCol.id, maxSelect: 1 },
          { name: 'atualizado_por_nome', type: 'text' },
          { name: 'historico_auditoria', type: 'json' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_desp_lanc_loja_comp ON despesas_lancamentos (loja_id, competencia)',
          'CREATE INDEX idx_desp_lanc_comp ON despesas_lancamentos (competencia)',
          'CREATE INDEX idx_desp_lanc_grupo ON despesas_lancamentos (grupo_id)',
        ],
      })
      app.save(lancamentosCol)
    }

    // 5. Garantir a existência da pseudo-loja CANAIS
    try {
      let lojaCanais = null
      try {
        lojaCanais = app.findFirstRecordByData('lojas', 'codigo', 'CANAIS')
      } catch (_) {
        // não encontrada por código
      }

      if (!lojaCanais) {
        // Localiza a empresa Cacau Show (ex: Chocotau ou Chococentro)
        let empresaCacau = null
        try {
          empresaCacau = app.findFirstRecordByData('lojas', 'codigo', 'Loja 02')
        } catch (_) {}

        const empresaId = empresaCacau ? empresaCacau.get('empresa_id') : ''
        const lojasCol = app.findCollectionByNameOrId('lojas')
        const novaLoja = new Record(lojasCol, {
          codigo: 'CANAIS',
          nome: 'Canais (Vendas Corporativas)',
          segmento: 'Franquia Cacau Show',
          local_tipo: 'Loja de Rua',
          cidade: 'Taubaté/SP',
          gerente: 'Comercial Cacau Show',
          responsavel_fechamento: 'Financeiro',
          qtd_caixas: 0,
          percentual_gis: 0,
          modulo_fornecedor: false,
          modulo_telemetria: false,
          d_plus_deposito: 0,
        })
        if (empresaId) {
          novaLoja.set('empresa_id', empresaId)
        }
        app.save(novaLoja)

        // Vincular modelo de metas para CANAIS (cacau_pingo)
        try {
          const modOper = app.findFirstRecordByData(
            'metas_modelos_operacao',
            'codigo',
            'cacau_pingo',
          )
          const metasConfigCol = app.findCollectionByNameOrId('metas_lojas_config')
          const novaConfig = new Record(metasConfigCol, {
            loja_id: novaLoja.id,
            modelo_id: modOper.id,
            observacoes: 'Vínculo automático CANAIS (Cacau Show)',
          })
          app.save(novaConfig)
        } catch (errCfg) {
          console.log('Aviso ao vincular modelo de metas CANAIS:', errCfg)
        }
      }
    } catch (errLoja) {
      console.log('Aviso ao garantir pseudo-loja CANAIS:', errLoja)
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      app.delete(lancCol)
    } catch (_) {}
    try {
      const fornCol = app.findCollectionByNameOrId('despesas_fornecedores')
      app.delete(fornCol)
    } catch (_) {}
    try {
      const descCol = app.findCollectionByNameOrId('despesas_descricoes')
      app.delete(descCol)
    } catch (_) {}
    try {
      const grupCol = app.findCollectionByNameOrId('despesas_grupos')
      app.delete(grupCol)
    } catch (_) {}
  },
)
