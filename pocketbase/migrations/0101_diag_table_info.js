migrate(
  (app) => {
    // Vamos inspecionar adicionando uma coluna diretamente ou recriando a tabela limpa
    // Como a coleção está 100% VAZIA (0 registros), podemos garantir as colunas SQLite
    const colsParaAdicionar = [
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN atualizado_por_id TEXT DEFAULT ''",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN taxas_operadoras JSON DEFAULT '{}'",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN ultima_fonte_importada TEXT DEFAULT ''",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN observacoes TEXT DEFAULT ''",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN chave_dedup TEXT DEFAULT ''",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN valores JSON DEFAULT '{}'",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN data TEXT DEFAULT ''",
      "ALTER TABLE conciliacao_lancamentos ADD COLUMN loja_id TEXT DEFAULT ''",
    ]

    const resultados = []
    for (const sql of colsParaAdicionar) {
      try {
        app.db().newQuery(sql).execute()
        resultados.push({ sql, ok: true })
      } catch (e) {
        resultados.push({ sql, ok: false, err: e.message || String(e) })
      }
    }

    // Agora vamos testar um create real com a SDK interna
    const col = app.findCollectionByNameOrId('conciliacao_lancamentos')
    const loja = app.findFirstRecordByData('lojas', 'codigo', 'Loja 01')
    const user = app.findFirstRecordByData('_pb_users_auth_', 'email', 'marcelotbte1@gmail.com')

    let testeCreate = null
    try {
      const rec = new Record(col)
      rec.set('loja_id', loja.id)
      rec.set('data', '2026-09-01 00:00:00.000Z')
      rec.set('chave_dedup', 'teste_sucesso_0101')
      rec.set('valores', { dinheiro: 100 })
      rec.set('taxas_operadoras', {})
      rec.set('ultima_fonte_importada', 'teste')
      rec.set('atualizado_por_id', user.id)
      app.save(rec)
      testeCreate = { ok: true, id: rec.id }
      app.delete(rec)
    } catch (e) {
      testeCreate = { ok: false, err: e.message || String(e) }
    }

    let p = null
    try {
      p = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_TABLE_INFO')
    } catch (_) {}
    if (!p) {
      const prCol = app.findCollectionByNameOrId('parametros_rh')
      p = new Record(prCol)
      p.set('chave', 'DEBUG_TABLE_INFO')
      p.set('descricao', 'Alter table e teste create')
    }
    p.set('valor', JSON.stringify({ resultados, testeCreate }))
    app.save(p)
  },
  (app) => {},
)
