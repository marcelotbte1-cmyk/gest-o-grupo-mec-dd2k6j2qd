/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')

    // 1. Coleção: metas_modelos_operacao
    // Modelos: Cacau Show / Pingo Doce, Under Down, Havaianas
    let modelosCol
    try {
      modelosCol = app.findCollectionByNameOrId('metas_modelos_operacao')
    } catch (_) {
      modelosCol = new Collection({
        name: 'metas_modelos_operacao',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'codigo', type: 'text', required: true }, // 'cacau_pingo', 'under_down', 'havaianas'
          { name: 'nome', type: 'text', required: true },
          { name: 'descricao', type: 'text' },
          { name: 'indicadores', type: 'json' }, // lista de chaves de indicadores
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_metas_mod_codigo ON metas_modelos_operacao (codigo)'],
      })
      app.save(modelosCol)
    }

    // Seed modelos padrão
    const modelosIniciais = [
      {
        codigo: 'cacau_pingo',
        nome: 'Cacau Show / Pingo Doce',
        descricao: 'Indicadores: M1, M2, Faturamento Líquido, Qtde de Tickets, TM (ticket médio).',
        indicadores: ['m1', 'm2', 'faturamento_liquido', 'quantidade_tickets', 'ticket_medio'],
        ativo: true,
      },
      {
        codigo: 'under_down',
        nome: 'Under Down',
        descricao:
          'Indicadores: M1, M2, M3, Faturamento Líquido, Tíquetes, TM, Desconto e % Desconto.',
        indicadores: [
          'm1',
          'm2',
          'm3',
          'faturamento_liquido',
          'quantidade_tickets',
          'ticket_medio',
          'desconto_valor',
          'desconto_percentual',
        ],
        ativo: true,
      },
      {
        codigo: 'havaianas',
        nome: 'Havaianas',
        descricao:
          'Indicadores: M1, M2, M3, Fat Líq, Volume, Qtde Tickets, PM (preço médio), Ticket Médio e P/A (peças por atendimento).',
        indicadores: [
          'm1',
          'm2',
          'm3',
          'faturamento_liquido',
          'volume_pecas',
          'quantidade_tickets',
          'preco_medio',
          'ticket_medio',
          'pecas_por_atendimento',
        ],
        ativo: true,
      },
    ]

    for (const m of modelosIniciais) {
      try {
        app.findFirstRecordByData('metas_modelos_operacao', 'codigo', m.codigo)
      } catch (_) {
        const rec = new Record(modelosCol)
        rec.set('codigo', m.codigo)
        rec.set('nome', m.nome)
        rec.set('descricao', m.descricao)
        rec.set('indicadores', m.indicadores)
        rec.set('ativo', m.ativo)
        app.save(rec)
      }
    }

    // 2. Coleção: metas_lojas_config (Vínculo Loja -> Modelo de Operação)
    let lojaConfigCol
    try {
      lojaConfigCol = app.findCollectionByNameOrId('metas_lojas_config')
    } catch (_) {
      lojaConfigCol = new Collection({
        name: 'metas_lojas_config',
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
            name: 'modelo_id',
            type: 'relation',
            required: true,
            collectionId: modelosCol.id,
            maxSelect: 1,
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_metas_loja_cfg ON metas_lojas_config (loja_id)'],
      })
      app.save(lojaConfigCol)
    }

    // Auto-vincular lojas existentes aos seus modelos padrão:
    // Cacau Show / Pingo Doce (L1, L2, L5, L6, L7, L8, L11, L12): cacau_pingo
    // Under Down (L3): under_down
    // Havaianas (L4, L9, L10): havaianas
    const cacauRec = app.findFirstRecordByData('metas_modelos_operacao', 'codigo', 'cacau_pingo')
    const underRec = app.findFirstRecordByData('metas_modelos_operacao', 'codigo', 'under_down')
    const havaRec = app.findFirstRecordByData('metas_modelos_operacao', 'codigo', 'havaianas')

    const todasLojas = app.findRecordsByFilter('lojas', "codigo != ''", 'codigo', 100, 0)
    for (const lj of todasLojas) {
      try {
        app.findFirstRecordByData('metas_lojas_config', 'loja_id', lj.id)
      } catch (_) {
        const cod = (lj.getString('codigo') || '').toUpperCase()
        const seg = (lj.getString('segmento') || '').toLowerCase()
        let modId = cacauRec.id

        if (cod.includes('03') || cod.includes('UNDER') || seg.includes('multimarcas')) {
          modId = underRec.id
        } else if (
          cod.includes('04') ||
          cod.includes('09') ||
          cod.includes('10') ||
          seg.includes('havaianas')
        ) {
          modId = havaRec.id
        }

        const recConfig = new Record(lojaConfigCol)
        recConfig.set('loja_id', lj.id)
        recConfig.set('modelo_id', modId)
        recConfig.set('observacoes', 'Vínculo padrão inicial')
        app.save(recConfig)
      }
    }

    // 3. Coleção: metas_mensais
    // Registros mensais por loja e competência (ano + mes) com metas M1/M2/M3 (e Meta MEC/Cacau),
    // valores planejados e realizados de todos os indicadores.
    let metasMensaisCol
    try {
      metasMensaisCol = app.findCollectionByNameOrId('metas_mensais')
    } catch (_) {
      metasMensaisCol = new Collection({
        name: 'metas_mensais',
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
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number', required: true }, // 1 a 12
          { name: 'competencia', type: 'text', required: true }, // '2025-01'

          // Planejamento de Metas Faturamento
          { name: 'meta_1', type: 'number' },
          { name: 'meta_2', type: 'number' },
          { name: 'meta_3', type: 'number' },
          { name: 'meta_mec', type: 'number' },
          { name: 'meta_cacau', type: 'number' },
          { name: 'meta_tickets', type: 'number' },
          { name: 'meta_tm', type: 'number' },
          { name: 'meta_volume', type: 'number' },
          { name: 'meta_pm', type: 'number' },
          { name: 'meta_pa', type: 'number' },

          // Realizados
          { name: 'realizado_faturamento', type: 'number' },
          { name: 'realizado_tickets', type: 'number' },
          { name: 'realizado_tm', type: 'number' },
          { name: 'realizado_desconto_valor', type: 'number' },
          { name: 'realizado_desconto_percentual', type: 'number' },
          { name: 'realizado_volume', type: 'number' },
          { name: 'realizado_pm', type: 'number' },
          { name: 'realizado_pa', type: 'number' },

          // Indicadores e dados extras
          { name: 'origem_dados', type: 'text' }, // 'manual', 'importacao', 'fechamentos'
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_metas_mensais_loja_comp ON metas_mensais (loja_id, competencia)',
          'CREATE INDEX idx_metas_mensais_loja_ano ON metas_mensais (loja_id, ano)',
        ],
      })
      app.save(metasMensaisCol)
    }

    // 4. Coleção: metas_distribuicao_diaria
    // Distribuição diária do faturamento e ticket médio da meta mensal por dia do mês
    let distrCol
    try {
      distrCol = app.findCollectionByNameOrId('metas_distribuicao_diaria')
    } catch (_) {
      distrCol = new Collection({
        name: 'metas_distribuicao_diaria',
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
          { name: 'competencia', type: 'text', required: true }, // '2025-01'
          { name: 'dia_mes', type: 'number', required: true },
          { name: 'dia_semana', type: 'text' }, // 'Segunda', 'Terça', etc.
          { name: 'peso_dia', type: 'number' }, // % ou proporção atribuída ao dia

          // Valores distribuídos
          { name: 'meta_faturamento_dia', type: 'number' },
          { name: 'meta_mec_dia', type: 'number' },
          { name: 'meta_cacau_dia', type: 'number' },
          { name: 'meta_tm_dia', type: 'number' },
          { name: 'meta_tickets_dia', type: 'number' },

          // Realizados do dia (puxado do fechamento ou inserido)
          { name: 'realizado_faturamento_dia', type: 'number' },
          { name: 'realizado_tickets_dia', type: 'number' },
          { name: 'realizado_tm_dia', type: 'number' },

          { name: 'observacao', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_metas_distr_loja_data ON metas_distribuicao_diaria (loja_id, data)',
          'CREATE INDEX idx_metas_distr_loja_comp ON metas_distribuicao_diaria (loja_id, competencia)',
        ],
      })
      app.save(distrCol)
    }
  },
  (app) => {
    const cols = [
      'metas_distribuicao_diaria',
      'metas_mensais',
      'metas_lojas_config',
      'metas_modelos_operacao',
    ]
    for (const name of cols) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
