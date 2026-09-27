migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('users')
    const politicaCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')

    // 1. Data e registro da última alteração em rh_politica_loja_perfil
    if (!politicaCol.fields.getByName('ultima_alteracao_data')) {
      politicaCol.fields.add(
        new DateField({
          name: 'ultima_alteracao_data',
        }),
      )
    }

    if (!politicaCol.fields.getByName('ultima_alteracao_usuario_id')) {
      politicaCol.fields.add(
        new RelationField({
          name: 'ultima_alteracao_usuario_id',
          collectionId: usersCol.id,
          maxSelect: 1,
        }),
      )
    }

    if (!politicaCol.fields.getByName('ultima_alteracao_resumo')) {
      politicaCol.fields.add(
        new TextField({
          name: 'ultima_alteracao_resumo',
        }),
      )
    }

    // Seção onde ocorreu a alteração ('geral', 'fixa', 'bonificacoes', 'beneficios')
    if (!politicaCol.fields.getByName('ultima_alteracao_secao')) {
      politicaCol.fields.add(
        new TextField({
          name: 'ultima_alteracao_secao',
        }),
      )
    }

    app.save(politicaCol)
  },
  (app) => {
    try {
      const politicaCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')
      politicaCol.fields.removeByName('ultima_alteracao_data')
      politicaCol.fields.removeByName('ultima_alteracao_usuario_id')
      politicaCol.fields.removeByName('ultima_alteracao_resumo')
      politicaCol.fields.removeByName('ultima_alteracao_secao')
      app.save(politicaCol)
    } catch (_) {}
  },
)
