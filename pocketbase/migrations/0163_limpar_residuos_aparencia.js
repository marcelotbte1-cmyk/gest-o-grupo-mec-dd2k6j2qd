/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Limpeza de registros de dump temporário deixados em configuracoes_aparencia
    try {
      const col = app.findCollectionByNameOrId('configuracoes_aparencia')
      if (!col) return

      const records = app.findRecordsByFilter(
        'configuracoes_aparencia',
        "chave != 'tema_padrao'",
        '-created',
        100,
      )

      for (const record of records) {
        try {
          app.delete(record)
        } catch (e) {
          console.warn('Erro ao deletar registro residual aparencia:', record.id, e)
        }
      }
    } catch (err) {
      console.warn('Migracao 0163: erro ao limpar registros residuais:', err)
    }
  },
  (app) => {
    // Operacao idempotente de limpeza sem rollback necessario
  },
)
