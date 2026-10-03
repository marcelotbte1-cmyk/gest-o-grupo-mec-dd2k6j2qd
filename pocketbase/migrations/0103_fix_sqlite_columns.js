migrate(
  (app) => {
    // Adicionar created e updated que faltam no SQLite
    try {
      app
        .db()
        .newQuery("ALTER TABLE conciliacao_lancamentos ADD COLUMN created TEXT DEFAULT ''")
        .execute()
    } catch (_) {}
    try {
      app
        .db()
        .newQuery("ALTER TABLE conciliacao_lancamentos ADD COLUMN updated TEXT DEFAULT ''")
        .execute()
    } catch (_) {}

    // Recriar índices
    try {
      app
        .db()
        .newQuery(
          'CREATE UNIQUE INDEX IF NOT EXISTS idx_conc_lanc_chave ON conciliacao_lancamentos (chave_dedup)',
        )
        .execute()
    } catch (_) {}
    try {
      app
        .db()
        .newQuery(
          'CREATE INDEX IF NOT EXISTS idx_conc_lanc_loja_data ON conciliacao_lancamentos (loja_id, data)',
        )
        .execute()
    } catch (_) {}

    // Teste de criação e leitura real
    const col = app.findCollectionByNameOrId('conciliacao_lancamentos')
    const loja = app.findFirstRecordByData('lojas', 'codigo', 'Loja 01')
    const user = app.findFirstRecordByData('_pb_users_auth_', 'email', 'marcelotbte1@gmail.com')

    let testeCreate = null
    try {
      const rec = new Record(col)
      rec.set('loja_id', loja.id)
      rec.set('data', '2026-09-01 00:00:00.000Z')
      rec.set('chave_dedup', 'teste_sucesso_0103')
      rec.set('valores', { dinheiro: 100, totalDia: 100 })
      rec.set('taxas_operadoras', {})
      rec.set('ultima_fonte_importada', 'teste')
      rec.set('atualizado_por_id', user.id)
      app.save(rec)
      testeCreate = { ok: true, id: rec.id }
      // Deleta para não sujar dados reais
      app.delete(rec)
    } catch (e) {
      testeCreate = { ok: false, err: e.message || String(e) }
    }

    // Teste de query com filtro por data
    let testeQuery = null
    try {
      const found = app.findRecordsByFilter(
        'conciliacao_lancamentos',
        "data >= '2026-09-01 00:00:00.000Z' && data <= '2026-09-30 23:59:59.999Z'",
        '-created',
        10,
        0,
      )
      testeQuery = { ok: true, count: found.length }
    } catch (e) {
      testeQuery = { ok: false, err: e.message || String(e) }
    }

    const p = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_CONC_TEST')
    p.set('valor', JSON.stringify({ testeCreate, testeQuery }))
    app.save(p)
  },
  (app) => {},
)
