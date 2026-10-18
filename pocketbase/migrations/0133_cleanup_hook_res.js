// Cleanup migration
migrate(
  (app) => {
    const records = app.findRecordsByFilter('despesas_grupos', "nome ~ 'HOOK_RES_'")
    for (let i = 0; i < records.length; i++) {
      app.delete(records[i])
    }
  },
  (app) => {},
)
