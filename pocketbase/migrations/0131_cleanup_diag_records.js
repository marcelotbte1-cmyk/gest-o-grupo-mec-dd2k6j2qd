// Cleans up the test probe records from despesas_grupos
migrate(
  (app) => {
    const records = app.findRecordsByFilter(
      'despesas_grupos',
      "nome ~ 'TEST_' || nome ~ 'SHEET' || nome ~ 'RAW_' || nome ~ 'ZIP_' || nome ~ 'WB_'",
    )
    for (let i = 0; i < records.length; i++) {
      app.delete(records[i])
    }
  },
  (app) => {},
)
