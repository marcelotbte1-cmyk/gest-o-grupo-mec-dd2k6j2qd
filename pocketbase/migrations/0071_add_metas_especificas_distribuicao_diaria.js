/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('metas_distribuicao_diaria')

    if (!col.fields.getByName('meta_pe_dia')) {
      col.fields.add(new NumberField({ name: 'meta_pe_dia' }))
    }
    if (!col.fields.getByName('meta_1_dia')) {
      col.fields.add(new NumberField({ name: 'meta_1_dia' }))
    }
    if (!col.fields.getByName('meta_2_dia')) {
      col.fields.add(new NumberField({ name: 'meta_2_dia' }))
    }
    if (!col.fields.getByName('meta_3_dia')) {
      col.fields.add(new NumberField({ name: 'meta_3_dia' }))
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('metas_distribuicao_diaria')
    const toRemove = ['meta_pe_dia', 'meta_1_dia', 'meta_2_dia', 'meta_3_dia']
    for (const name of toRemove) {
      const field = col.fields.getByName(name)
      if (field) {
        col.fields.removeByName(name)
      }
    }
    app.save(col)
  },
)
