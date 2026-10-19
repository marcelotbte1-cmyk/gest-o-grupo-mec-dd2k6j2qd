/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Adicionar campo 'origem_importacao' (bool) em despesas_lancamentos e despesas_parcelas
    const addOrigemImportacaoField = (collectionName) => {
      try {
        const col = app.findCollectionByNameOrId(collectionName)
        if (!col) return
        const existingField = col.fields.getByName('origem_importacao')
        if (!existingField) {
          col.fields.add(
            new BoolField({
              name: 'origem_importacao',
              required: false,
            }),
          )
          app.save(col)
        }
      } catch (err) {
        console.log(
          `[migration 0148] Erro ao adicionar campo origem_importacao em ${collectionName}:`,
          err,
        )
      }
    }

    addOrigemImportacaoField('despesas_lancamentos')
    addOrigemImportacaoField('despesas_parcelas')

    // 2. Backfill idempotente: marcar todos os lançamentos e parcelas existentes originados de importação
    // (observação contendo 'Importado de', 'Boleto', 'competência', ou 'DESPESAS -' / 'BOLETOS -')
    try {
      const lancs = app.findRecordsByFilter(
        'despesas_lancamentos',
        'origem_importacao = false || origem_importacao = null',
        'id',
        50000,
        0,
      )
      for (let i = 0; i < lancs.length; i++) {
        const l = lancs[i]
        const obs = (l.getString('observacao') || '').toLowerCase()
        const ehImportado =
          obs.includes('importado') ||
          obs.includes('boleto') ||
          obs.includes('despesas -') ||
          obs.includes('boletos -')
        if (ehImportado) {
          try {
            l.set('origem_importacao', true)
            app.save(l)
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (eLancs) {
      console.log('[migration 0148] Erro no backfill de despesas_lancamentos:', eLancs)
    }

    try {
      const parcs = app.findRecordsByFilter(
        'despesas_parcelas',
        'origem_importacao = false || origem_importacao = null',
        'id',
        50000,
        0,
      )
      for (let i = 0; i < parcs.length; i++) {
        const p = parcs[i]
        const obs = (p.getString('observacao') || '').toLowerCase()
        const ehImportado =
          obs.includes('importado') ||
          obs.includes('boleto') ||
          obs.includes('despesas -') ||
          obs.includes('boletos -')
        if (ehImportado) {
          try {
            p.set('origem_importacao', true)
            app.save(p)
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (eParcs) {
      console.log('[migration 0148] Erro no backfill de despesas_parcelas:', eParcs)
    }
  },
  (app) => {
    // down migration
    const removeField = (collectionName) => {
      try {
        const col = app.findCollectionByNameOrId(collectionName)
        if (!col) return
        col.fields.removeByName('origem_importacao')
        app.save(col)
      } catch (e) {
        /* ignore */
      }
    }
    removeField('despesas_parcelas')
    removeField('despesas_lancamentos')
  },
)
