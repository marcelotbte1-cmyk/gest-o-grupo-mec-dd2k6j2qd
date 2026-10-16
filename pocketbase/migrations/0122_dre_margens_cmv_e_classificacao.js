migrate(
  (app) => {
    // 1. Criar coleção 'dre_margens_cmv'
    if (!app.hasTable('dre_margens_cmv')) {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      const usersCol = app.findCollectionByNameOrId('users')

      const dreMargensCol = new Collection({
        name: 'dre_margens_cmv',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'competencia', type: 'text', required: true }, // "YYYY-MM"
          {
            name: 'loja_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          { name: 'operacao_codigo', type: 'text', required: true }, // 'cacau_show', 'havaianas', 'pingo_doce', 'under_down'
          { name: 'operacao_nome', type: 'text' },
          { name: 'margem_cmv_percentual', type: 'number', required: true }, // ex: 38.5 para 38.5%
          { name: 'ajustado_por_id', type: 'relation', collectionId: usersCol.id, maxSelect: 1 },
          { name: 'ajustado_por_nome', type: 'text' },
          { name: 'observacao', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_dre_margens_comp_loja_op ON dre_margens_cmv (competencia, loja_id, operacao_codigo)',
          'CREATE INDEX idx_dre_margens_comp ON dre_margens_cmv (competencia)',
          'CREATE INDEX idx_dre_margens_loja ON dre_margens_cmv (loja_id)',
          'CREATE INDEX idx_dre_margens_op ON dre_margens_cmv (operacao_codigo)',
        ],
      })
      app.save(dreMargensCol)
    }

    // 2. Adicionar campo 'classificacao' em despesas_lancamentos se não existir
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      if (!lancCol.fields.getByName('classificacao')) {
        lancCol.fields.add(
          new SelectField({
            name: 'classificacao',
            required: false,
            values: ['CMV', 'Despesa'],
            maxSelect: 1,
          }),
        )
        app.save(lancCol)
      }
    } catch (errLanc) {
      console.log('Aviso ao adicionar campo classificacao em despesas_lancamentos:', errLanc)
    }

    // 3. Adicionar campo 'classificacao' em despesas_parcelas se não existir
    try {
      const parcCol = app.findCollectionByNameOrId('despesas_parcelas')
      if (!parcCol.fields.getByName('classificacao')) {
        parcCol.fields.add(
          new SelectField({
            name: 'classificacao',
            required: false,
            values: ['CMV', 'Despesa'],
            maxSelect: 1,
          }),
        )
        app.save(parcCol)
      }
    } catch (errParc) {
      console.log('Aviso ao adicionar campo classificacao em despesas_parcelas:', errParc)
    }

    // 4. Backfill inicial idempotente:
    // Lançamentos cujo tipo seja 'fornecedor' recebem 'CMV' se classificacao estiver vazia
    // Lançamentos cujo tipo seja 'despesa' recebem 'Despesa'
    try {
      app
        .db()
        .newQuery(`
        UPDATE despesas_lancamentos
        SET classificacao = 'CMV'
        WHERE (classificacao IS NULL OR classificacao = '') AND tipo = 'fornecedor'
      `)
        .execute()

      app
        .db()
        .newQuery(`
        UPDATE despesas_lancamentos
        SET classificacao = 'Despesa'
        WHERE (classificacao IS NULL OR classificacao = '') AND (tipo = 'despesa' OR tipo IS NULL OR tipo = '')
      `)
        .execute()

      app
        .db()
        .newQuery(`
        UPDATE despesas_parcelas
        SET classificacao = 'CMV'
        WHERE (classificacao IS NULL OR classificacao = '') AND tipo = 'fornecedor'
      `)
        .execute()

      app
        .db()
        .newQuery(`
        UPDATE despesas_parcelas
        SET classificacao = 'Despesa'
        WHERE (classificacao IS NULL OR classificacao = '') AND (tipo = 'despesa' OR tipo IS NULL OR tipo = '')
      `)
        .execute()
    } catch (errBackfill) {
      console.log('Aviso no backfill de classificacao:', errBackfill)
    }
  },
  (app) => {
    try {
      const dreCol = app.findCollectionByNameOrId('dre_margens_cmv')
      app.delete(dreCol)
    } catch (_) {}
    try {
      const lancCol = app.findCollectionByNameOrId('despesas_lancamentos')
      if (lancCol.fields.getByName('classificacao')) {
        lancCol.fields.removeByName('classificacao')
        app.save(lancCol)
      }
    } catch (_) {}
    try {
      const parcCol = app.findCollectionByNameOrId('despesas_parcelas')
      if (parcCol.fields.getByName('classificacao')) {
        parcCol.fields.removeByName('classificacao')
        app.save(parcCol)
      }
    } catch (_) {}
  },
)
