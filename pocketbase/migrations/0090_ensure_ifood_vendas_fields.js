migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ifood_vendas')
    const lojasCol = app.findCollectionByNameOrId('lojas')

    if (!col.fields.getByName('loja_id')) {
      col.fields.add(
        new RelationField({
          name: 'loja_id',
          collectionId: lojasCol.id,
          required: true,
          maxSelect: 1,
        }),
      )
    }
    if (!col.fields.getByName('data')) {
      col.fields.add(new DateField({ name: 'data', required: true }))
    }
    if (!col.fields.getByName('pedido_id')) {
      col.fields.add(new TextField({ name: 'pedido_id' }))
    }
    if (!col.fields.getByName('valor_bruto')) {
      col.fields.add(new NumberField({ name: 'valor_bruto', required: true }))
    }
    if (!col.fields.getByName('taxa_plataforma')) {
      col.fields.add(new NumberField({ name: 'taxa_plataforma' }))
    }
    if (!col.fields.getByName('valor_liquido')) {
      col.fields.add(new NumberField({ name: 'valor_liquido' }))
    }
    if (!col.fields.getByName('status')) {
      col.fields.add(new TextField({ name: 'status' }))
    }
    if (!col.fields.getByName('origem_arquivo')) {
      col.fields.add(new TextField({ name: 'origem_arquivo' }))
    }
    if (!col.fields.getByName('hash_dedup')) {
      col.fields.add(new TextField({ name: 'hash_dedup' }))
    }
    app.save(col)
  },
  (app) => {
    // No revert needed
  },
)
