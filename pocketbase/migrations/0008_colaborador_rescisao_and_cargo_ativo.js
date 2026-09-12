/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Adicionar campo data_rescisao na coleção colaboradores
    const colabCollection = app.findCollectionByNameOrId('colaboradores')
    let colabHasRescisao = false
    try {
      colabCollection.fields.getByName('data_rescisao')
      colabHasRescisao = true
    } catch (_) {
      colabHasRescisao = false
    }

    if (!colabHasRescisao) {
      colabCollection.fields.add(
        new DateField({
          name: 'data_rescisao',
          required: false,
        }),
      )
      app.save(colabCollection)
    }

    // 2. Adicionar campo ativo na coleção cargos (para inativação segura sem apagar histórico)
    const cargosCollection = app.findCollectionByNameOrId('cargos')
    let cargoHasAtivo = false
    try {
      cargosCollection.fields.getByName('ativo')
      cargoHasAtivo = true
    } catch (_) {
      cargoHasAtivo = false
    }

    if (!cargoHasAtivo) {
      cargosCollection.fields.add(
        new BoolField({
          name: 'ativo',
          required: false,
        }),
      )
      app.save(cargosCollection)

      // Definir como ativo=true para os cargos existentes
      try {
        app.db().newQuery('UPDATE cargos SET ativo = 1 WHERE ativo IS NULL').execute()
      } catch (err) {
        console.warn('Erro ao atualizar ativo em cargos:', err)
      }
    }

    // 3. Adicionar campo situacao_id em contratos_trabalho se ainda não houver
    const contratosCollection = app.findCollectionByNameOrId('contratos_trabalho')
    let contratoHasSitId = false
    try {
      contratosCollection.fields.getByName('situacao_id')
      contratoHasSitId = true
    } catch (_) {
      contratoHasSitId = false
    }

    if (!contratoHasSitId) {
      contratosCollection.fields.add(
        new RelationField({
          name: 'situacao_id',
          collectionId: app.findCollectionByNameOrId('rh_situacoes_contrato').id,
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
      app.save(contratosCollection)
    }
  },
  (app) => {
    // Revert
    try {
      const colabCollection = app.findCollectionByNameOrId('colaboradores')
      colabCollection.fields.removeByName('data_rescisao')
      app.save(colabCollection)
    } catch (_) {}

    try {
      const cargosCollection = app.findCollectionByNameOrId('cargos')
      cargosCollection.fields.removeByName('ativo')
      app.save(cargosCollection)
    } catch (_) {}

    try {
      const contratosCollection = app.findCollectionByNameOrId('contratos_trabalho')
      contratosCollection.fields.removeByName('situacao_id')
      app.save(contratosCollection)
    } catch (_) {}
  },
)
