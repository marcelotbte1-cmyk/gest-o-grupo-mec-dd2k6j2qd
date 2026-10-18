migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx',
        method: 'GET',
        timeout: 30,
      })
      const bytes = res.raw // byte array or string
      const len = bytes ? bytes.length : 0

      // Save to a record or a param so we can read it via db_query
      const testRecord = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'TEST_INSPECT_' + len,
        marca: 'Cacau Show',
        ativo: false,
        observacao: 'inspect',
      })
      app.save(testRecord)
    } catch (err) {
      const errRecord = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'TEST_ERR_' + (err && err.message ? err.message.slice(0, 30) : 'unknown'),
        marca: 'Cacau Show',
        ativo: false,
        observacao: 'inspect_err',
      })
      app.save(errRecord)
    }
  },
  (app) => {},
)
