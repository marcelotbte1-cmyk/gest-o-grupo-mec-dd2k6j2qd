/// Migração 0224 — Módulo Perdas (L06/L11) + Folha de Ponto (bloqueio D+1 e ciclo de correção) + Férias programadas.
/// Idempotente: todas as alterações verificam o estado atual antes de aplicar.

migrate(
  (app) => {
    // ---------- (A) PERDAS: produtos_catalogo ----------
    let colCatalogo = null
    try {
      colCatalogo = app.findCollectionByNameOrId('produtos_catalogo')
    } catch (_) {}
    if (!colCatalogo) {
      const col = new Collection({
        system: false,
        name: 'produtos_catalogo',
        type: 'base',
        fields: [
          {
            type: 'relation',
            name: 'loja_id',
            collectionId: app.findCollectionByNameOrId('lojas').id,
            maxSelect: 1,
            required: true,
          },
          { type: 'text', name: 'codigo', required: true },
          { type: 'text', name: 'descricao', required: true },
          { type: 'number', name: 'preco_custo' },
          { type: 'number', name: 'preco_venda' },
          { type: 'bool', name: 'ativo' },
          { type: 'autodate', name: 'created', onCreate: true },
          { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
        ],
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null,
        indexes: [
          'CREATE INDEX idx_produtos_cat_loja_codigo ON produtos_catalogo (loja_id, codigo)',
        ],
      })
      app.save(col)
    }

    // ---------- (A) PERDAS: perdas_registros ----------
    let colRegistros = null
    try {
      colRegistros = app.findCollectionByNameOrId('perdas_registros')
    } catch (_) {}
    if (!colRegistros) {
      const col = new Collection({
        system: false,
        name: 'perdas_registros',
        type: 'base',
        fields: [
          {
            type: 'relation',
            name: 'loja_id',
            collectionId: app.findCollectionByNameOrId('lojas').id,
            maxSelect: 1,
            required: true,
          },
          { type: 'date', name: 'data', required: true },
          {
            type: 'relation',
            name: 'produto_catalogo_id',
            collectionId: app.findCollectionByNameOrId('produtos_catalogo').id,
            maxSelect: 1,
          },
          { type: 'text', name: 'produto_descricao', required: true },
          { type: 'number', name: 'quantidade', required: true },
          { type: 'number', name: 'preco_custo' },
          { type: 'number', name: 'preco_venda' },
          { type: 'number', name: 'total_custo', required: true },
          { type: 'text', name: 'motivo', required: true },
          { type: 'select', name: 'status', values: ['rascunho', 'fechado'], maxSelect: 1 },
          { type: 'text', name: 'competencia' },
          { type: 'text', name: 'criado_por_nome' },
          { type: 'autodate', name: 'created', onCreate: true },
          { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
        ],
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null,
        indexes: ['CREATE INDEX idx_perdas_reg_loja_data ON perdas_registros (loja_id, data)'],
      })
      app.save(col)
    }

    // Grupo de despesas 'Perdas' no catálogo único (despesas_grupos não tem coluna de código — casa por nome)
    try {
      const grupos = $app.findRecordsByFilter('despesas_grupos', 'nome = "Perdas"', '', 1, 0)
      if (!grupos.length) {
        const gCol = $app.findCollectionByNameOrId('despesas_grupos')
        const g = new Record(gCol)
        g.set('nome', 'Perdas')
        g.set('marca', 'Todas')
        g.set('ativo', true)
        $app.save(g)
      }
    } catch (err) {
      console.log('[0224] Falha ao garantir grupo Perdas em despesas_grupos:', err)
    }

    // ---------- (B) PONTO: ponto_lancamentos_diarios ----------
    const lanc = app.findCollectionByNameOrId('ponto_lancamentos_diarios')

    // tipo_dia: adiciona 'ferias' ao select (padrão da migração 0185)
    const tipoDia = lanc.fields.getByName('tipo_dia')
    if (tipoDia && !tipoDia.values.includes('ferias')) {
      tipoDia.values = tipoDia.values.concat(['ferias'])
      tipoDia.maxSelect = 1
      app.save(lanc)
    }

    // Campos do bloqueio D+1 e do ciclo de correção por dia
    const camposNovos = [
      { ctor: 'bool', name: 'correcao_solicitada' },
      { ctor: 'text', name: 'correcao_obs' },
      { ctor: 'date', name: 'reaberto_ate' },
      { ctor: 'text', name: 'preenchido_em' },
    ]
    let lancAlterada = false
    for (const def of camposNovos) {
      if (!lanc.fields.getByName(def.name)) {
        let field = null
        if (def.ctor === 'bool') field = new BoolField({ name: def.name })
        else if (def.ctor === 'date') field = new DateField({ name: def.name })
        else field = new TextField({ name: def.name })
        lanc.fields.add(field)
        lancAlterada = true
      }
    }
    if (lancAlterada) {
      app.save(lanc)
    }

    // Campos de reabertura de folha trancada por RH/Admin (justificativa auditada)
    const folhas = app.findCollectionByNameOrId('ponto_folhas')
    const camposFolha = [
      { ctor: 'bool', name: 'reaberta_por_rh' },
      { ctor: 'text', name: 'reabertura_justificativa' },
      { ctor: 'text', name: 'reabertura_por_nome' },
    ]
    let folhaAlterada = false
    for (const def of camposFolha) {
      if (!folhas.fields.getByName(def.name)) {
        let field = null
        if (def.ctor === 'bool') field = new BoolField({ name: def.name })
        else field = new TextField({ name: def.name })
        folhas.fields.add(field)
        folhaAlterada = true
      }
    }
    if (folhaAlterada) {
      app.save(folhas)
    }

    console.log('[0224] Migração Perdas + Ponto aplicada com sucesso.')
  },
  (app) => {
    // Down: não remove coleções de perdas nem campos do ponto (operação irreversível por segurança)
    return null
  },
)
