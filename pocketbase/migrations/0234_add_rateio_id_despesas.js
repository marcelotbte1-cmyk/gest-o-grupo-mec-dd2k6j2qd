/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('despesas_lancamentos')
      if (!col) {
        console.log('[migration 0234] Coleção despesas_lancamentos não encontrada.')
        return
      }
      if (!col.fields.getByName('rateio_id')) {
        col.fields.add(
          new TextField({
            name: 'rateio_id',
            required: false,
          }),
        )
        app.save(col)
        console.log('[migration 0234] Campo rateio_id adicionado a despesas_lancamentos.')
      }
    } catch (err) {
      console.log(
        '[migration 0234] Erro ao adicionar campo rateio_id em despesas_lancamentos:',
        err,
      )
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('despesas_lancamentos')
      if (!col) return
      if (col.fields.getByName('rateio_id')) {
        col.fields.removeByName('rateio_id')
        app.save(col)
      }
    } catch (err) {
      /* ignore */
    }
  },
)
