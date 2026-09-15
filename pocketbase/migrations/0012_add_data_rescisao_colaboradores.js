/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir que a coleção colaboradores tenha o campo data_rescisao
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

    // 2. Preencher a data_rescisao nos colaboradores inativos que tenham contrato com data_rescisao
    try {
      app
        .db()
        .newQuery(`
        UPDATE colaboradores
        SET data_rescisao = (
          SELECT ct.data_rescisao
          FROM contratos_trabalho ct
          WHERE ct.colaborador_id = colaboradores.id
            AND ct.data_rescisao IS NOT NULL
            AND ct.data_rescisao != ''
            AND (ct.excluido_em IS NULL OR ct.excluido_em = '')
          ORDER BY ct.data_inicio DESC, ct.created DESC
          LIMIT 1
        )
        WHERE (data_rescisao IS NULL OR data_rescisao = '')
          AND EXISTS (
            SELECT 1 FROM contratos_trabalho ct
            WHERE ct.colaborador_id = colaboradores.id
              AND ct.data_rescisao IS NOT NULL
              AND ct.data_rescisao != ''
              AND (ct.excluido_em IS NULL OR ct.excluido_em = '')
          )
      `)
        .execute()
    } catch (err) {
      console.warn('Aviso ao sincronizar data_rescisao retroativa em colaboradores:', err)
    }
  },
  (app) => {
    try {
      const colabCollection = app.findCollectionByNameOrId('colaboradores')
      colabCollection.fields.removeByName('data_rescisao')
      app.save(colabCollection)
    } catch (_) {}
  },
)
