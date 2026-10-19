// Trigger migration 0151
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('parametros_rh')
      const pRec = new Record(col)
      pRec.set('chave', 'TRIGGER_TEST')
      pRec.set('valor', 'RUN_' + new Date().toISOString() + '_' + Math.random())
      app.save(pRec)
    } catch (e) {
      console.log('Err mig 0151:', e)
    }
  },
  (app) => {},
)
