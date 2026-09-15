/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const colab = app.findCollectionByNameOrId('colaboradores')
    colab.fields.add(new DateField({ name: 'data_rescisao' }))
    app.save(colab)

    const ferias = app.findCollectionByNameOrId('ferias_periodos')
    ferias.fields.add(new DateField({ name: 'periodo1_inicio' }))
    ferias.fields.add(new DateField({ name: 'periodo1_fim' }))
    ferias.fields.add(new NumberField({ name: 'periodo1_dias' }))
    ferias.fields.add(new DateField({ name: 'periodo2_inicio' }))
    ferias.fields.add(new DateField({ name: 'periodo2_fim' }))
    ferias.fields.add(new NumberField({ name: 'periodo2_dias' }))
    ferias.fields.add(new DateField({ name: 'periodo3_inicio' }))
    ferias.fields.add(new DateField({ name: 'periodo3_fim' }))
    ferias.fields.add(new NumberField({ name: 'periodo3_dias' }))
    ferias.fields.add(new NumberField({ name: 'abono_pecuniario_dias' }))
    ferias.fields.add(new DateField({ name: 'abono_pecuniario_data' }))
    ferias.fields.add(new TextField({ name: 'abono_pecuniario_obs' }))
    ferias.fields.add(new NumberField({ name: 'saldo_restante' }))
    ferias.fields.add(new BoolField({ name: 'necessita_revisao_manual' }))
    ferias.fields.add(new TextField({ name: 'historico_migracao' }))
    app.save(ferias)

    const modelos = app.findCollectionByNameOrId('rh_modelos_documentos')
    const tipos = app.findCollectionByNameOrId('rh_tipos_documentos')
    modelos.fields.add(
      new RelationField({
        name: 'tipo_documento_id',
        collectionId: tipos.id,
        maxSelect: 1,
      }),
    )
    app.save(modelos)

    const docs = app.findCollectionByNameOrId('documentos_colaborador')
    docs.fields.add(
      new RelationField({
        name: 'tipo_documento_id',
        collectionId: tipos.id,
        maxSelect: 1,
      }),
    )
    app.save(docs)
  },
  (app) => {},
)
