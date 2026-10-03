cronAdd('temp_analise_cron', '*/1 * * * *', () => {
  try {
    const url =
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/jjj-e0287.xlsx'
    const res = $http.send({
      url: url,
      method: 'GET',
    })

    console.log(
      '[ANALISE] Download status:',
      res.statusCode,
      'bytes:',
      res.raw ? res.raw.length : 0,
    )

    // Salvar na tabela configuracoes_loja ou auditoria para podermos consultar via db_query!
    const colConfig = $app.findCollectionByNameOrId('configuracoes_loja')
    let rec = null
    try {
      rec = $app.findFirstRecordByData('configuracoes_loja', 'chave', 'TEMP_ANALISE_FINANCAS_360')
    } catch (_) {}

    if (!rec) {
      rec = new Record(colConfig)
      rec.set('chave', 'TEMP_ANALISE_FINANCAS_360')
      // Loja aleatoria para satisfazer foreign key se tiver
      const lojas = $app.findRecordsByFilter('lojas', '', '', 1, 0)
      if (lojas.length > 0) {
        rec.set('loja_id', lojas[0].id)
      }
    }

    rec.set('descricao', 'Status: ' + res.statusCode + ' Bytes: ' + (res.raw ? res.raw.length : 0))
    $app.save(rec)
    console.log('[ANALISE] Salvo com sucesso!')
  } catch (err) {
    console.error('[ANALISE] Erro:', err.message)
  }
})
