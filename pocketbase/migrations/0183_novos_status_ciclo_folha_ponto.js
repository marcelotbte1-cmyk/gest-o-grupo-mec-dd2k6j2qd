migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const statusField = col.fields.getByName('status')
    if (statusField) {
      statusField.values = [
        'Em preenchimento',
        'Concluída pelo gerente',
        'Conferida',
        'Em fechamento RH',
        'Aguardando assinaturas',
        'Fechada',
        'Fechada/Arquivada',
        'Arquivada',
      ]
    }

    if (!col.fields.getByName('arquivado_em')) {
      col.fields.add(new DateField({ name: 'arquivado_em' }))
    }
    if (!col.fields.getByName('arquivado_por_id')) {
      const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
      col.fields.add(
        new RelationField({
          name: 'arquivado_por_id',
          collectionId: usersCol.id,
          maxSelect: 1,
        }),
      )
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const statusField = col.fields.getByName('status')
    if (statusField) {
      statusField.values = ['Em preenchimento', 'Conferida', 'Aguardando assinaturas', 'Fechada']
    }
    app.save(col)
  },
)
