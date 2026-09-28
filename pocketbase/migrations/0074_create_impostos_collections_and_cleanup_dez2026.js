migrate(
  (app) => {
    // 1. Coleção: darf_simples_mensais
    // Armazena dados de impostos / DARF mensal por loja/empresa e competência
    const darfCollection = new Collection({
      name: 'darf_simples_mensais',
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
          collectionId: app.findCollectionByNameOrId('lojas').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'empresa_id',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('empresas').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'ano', type: 'number', required: true },
        { name: 'mes', type: 'number', required: true },
        { name: 'competencia', type: 'text', required: true }, // '2025-01'
        { name: 'data_vencimento', type: 'date' }, // Dia 20 do mês seguinte
        { name: 'mes_pagamento', type: 'text' }, // '2025-02'
        { name: 'faturamento_base', type: 'number' }, // Faturamento importado da planilha
        { name: 'valor_impostos', type: 'number' }, // Valor DARF / impostos Simples Nacional
        { name: 'aliquota_efetiva', type: 'number' }, // percentual derivado ou registrado (% impostos / faturamento)
        { name: 'origem_dados', type: 'text' },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_darf_loja_comp ON darf_simples_mensais (loja_id, competencia)',
        'CREATE INDEX idx_darf_comp ON darf_simples_mensais (competencia)',
        'CREATE INDEX idx_darf_ano ON darf_simples_mensais (ano)',
      ],
    })
    app.save(darfCollection)

    // 2. Coleção: metas_fiscais_cnpj
    // Parâmetros fiscais por empresa/CNPJ: meta fiscal anual, teto RBT12, fonte de faturamento configurável
    const metasFiscaisCollection = new Collection({
      name: 'metas_fiscais_cnpj',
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
          collectionId: app.findCollectionByNameOrId('empresas').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        {
          name: 'loja_id',
          type: 'relation',
          required: false,
          collectionId: app.findCollectionByNameOrId('lojas').id,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'ano', type: 'number', required: true },
        { name: 'meta_fiscal_anual', type: 'number' }, // Ex: 5.400.000 para L1, 2.000.000 para L2...
        { name: 'teto_rbt12', type: 'number' }, // Padrão 4.800.000
        {
          name: 'fonte_faturamento',
          type: 'select',
          values: ['metas', 'fechamentos', 'planilha'],
          maxSelect: 1,
        },
        { name: 'socios_participacao', type: 'text' }, // Ex: Cintia(99%)ADM / Lourdes(1%)
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_metas_fiscais_empresa_ano ON metas_fiscais_cnpj (empresa_id, ano)',
      ],
    })
    app.save(metasFiscaisCollection)

    // 3. Item de dados: ZERAR realizado fantasma de dez/2026 das lojas L03/L04/L09/L10
    // Realizado de dez/2026 ainda não aconteceu; manter metas de planejamento intocadas
    try {
      const db = app.db()
      db.newQuery(`
        UPDATE metas_mensais
        SET realizado_faturamento = 0,
            realizado_tickets = 0,
            realizado_tm = 0,
            realizado_volume = 0,
            realizado_pm = 0,
            realizado_pa = 0,
            realizado_desconto_valor = 0,
            realizado_desconto_percentual = 0
        WHERE ano = 2026
          AND mes = 12
          AND loja_id IN (
            SELECT id FROM lojas WHERE codigo IN ('Loja 03', 'Loja 04', 'Loja 09', 'Loja 10')
          )
      `).execute()
      console.log('[MIGRATION 0074] Realizado dez/2026 zerado para L03, L04, L09, L10.')
    } catch (err) {
      console.warn('[MIGRATION 0074] Erro ao zerar realizado dez/2026:', err)
    }
  },
  (app) => {
    try {
      const c1 = app.findCollectionByNameOrId('darf_simples_mensais')
      app.delete(c1)
    } catch (_) {}
    try {
      const c2 = app.findCollectionByNameOrId('metas_fiscais_cnpj')
      app.delete(c2)
    } catch (_) {}
  },
)
