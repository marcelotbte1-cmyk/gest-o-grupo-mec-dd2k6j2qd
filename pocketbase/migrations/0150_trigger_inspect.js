// Trigger migration
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('parametros_rh')
      let pRec = null
      try {
        pRec = app.findFirstRecordByData('parametros_rh', 'chave', 'TRIGGER_TEST')
      } catch (_) {
        pRec = new Record(col)
        pRec.set('chave', 'TRIGGER_TEST')
      }
      pRec.set('valor', 'RUN_' + new Date().toISOString())
      app.save(pRec)
    } catch (e) {
      console.log('Err mig 0150:', e)
    }
  },
  (app) => {},
)
