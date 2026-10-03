migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('conciliacao_lancamentos')
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    const loja = app.findFirstRecordByData('lojas', 'codigo', 'Loja 01')
    const user = app.findFirstRecordByData('_pb_users_auth_', 'email', 'marcelotbte1@gmail.com')

    // Teste 1: com data ISO '2026-09-01 00:00:00.000Z'
    let err1 = null
    try {
      const rec1 = new Record(col)
      rec1.set('loja_id', loja.id)
      rec1.set('data', '2026-09-01 00:00:00.000Z')
      rec1.set('chave_dedup', 'test_dedup_1')
      rec1.set('valores', { dinheiro: 100 })
      rec1.set('atualizado_por_id', user.id)
      app.save(rec1)
      app.delete(rec1)
    } catch (e) {
      err1 = e.message || String(e)
      if (e.data) err1 += ' data=' + JSON.stringify(e.data)
    }

    // Teste 2: com data '2026-09-01'
    let err2 = null
    try {
      const rec2 = new Record(col)
      rec2.set('loja_id', loja.id)
      rec2.set('data', '2026-09-01')
      rec2.set('chave_dedup', 'test_dedup_2')
      rec2.set('valores', { dinheiro: 100 })
      rec2.set('atualizado_por_id', user.id)
      app.save(rec2)
      app.delete(rec2)
    } catch (e) {
      err2 = e.message || String(e)
      if (e.data) err2 += ' data=' + JSON.stringify(e.data)
    }

    // Salvar diagnóstico no parametros_rh
    let p = null
    try {
      p = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_CONC_TEST')
    } catch (_) {}
    if (!p) {
      const prCol = app.findCollectionByNameOrId('parametros_rh')
      p = new Record(prCol)
      p.set('chave', 'DEBUG_CONC_TEST')
      p.set('descricao', 'Resultado teste create')
    }
    p.set('valor', JSON.stringify({ err1, err2, lojaId: loja.id, userId: user.id }))
    app.save(p)
  },
  (app) => {},
)
