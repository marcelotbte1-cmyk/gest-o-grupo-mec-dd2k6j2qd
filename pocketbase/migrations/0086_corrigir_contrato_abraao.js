migrate(
  (app) => {
    // Correção pontual solicitada na tarefa:
    // Colaborador Abraão Silva de Jesus (id: jsq8xjr9yzuxrug)
    // Contrato de trabalho (id: yvftkln8k28wxrz)
    // Definir situacao='Ativo' e data_rescisao='' (ou NULL)
    try {
      const contrato = app.findCollectionByNameOrId('contratos_trabalho')
      if (contrato) {
        app
          .db()
          .newQuery(`
        UPDATE contratos_trabalho
        SET situacao = 'Ativo', data_rescisao = ''
        WHERE id = 'yvftkln8k28wxrz' AND colaborador_id = 'jsq8xjr9yzuxrug'
      `)
          .execute()
      }
    } catch (err) {
      console.log('Erro ao atualizar contrato de Abraão na migração 0086:', err)
    }
  },
  (app) => {
    // Revert opcional
    try {
      app
        .db()
        .newQuery(`
      UPDATE contratos_trabalho
      SET data_rescisao = '2026-09-26 00:00:00.000Z'
      WHERE id = 'yvftkln8k28wxrz' AND colaborador_id = 'jsq8xjr9yzuxrug'
    `)
        .execute()
    } catch (_) {}
  },
)
