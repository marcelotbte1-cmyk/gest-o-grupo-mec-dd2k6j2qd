migrate(
  (app) => {
    // Vamos ler o valor completo de testeCreate e resultados
    const p = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_TABLE_INFO')
    const val = JSON.parse(p.getString('valor'))

    const p2 = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_CONC_TEST')
    p2.set(
      'valor',
      'testeCreate: ' +
        JSON.stringify(val.testeCreate) +
        ' | alterResults: ' +
        JSON.stringify(val.resultados),
    )
    app.save(p2)
  },
  (app) => {},
)
