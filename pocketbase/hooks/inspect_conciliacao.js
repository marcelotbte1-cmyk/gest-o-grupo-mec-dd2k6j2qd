// Cron job temporário para inspecionar os 3 arquivos XLSX
cronAdd('inspect_temp_xlsx', '* * * * *', () => {
  const urls = {
    ifood:
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-948e3.xlsx',
    cielo:
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-3d467.xlsx',
    alelo:
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-226fe.xlsx',
  }

  const results = {}

  for (const key of ['ifood', 'cielo', 'alelo']) {
    try {
      const res = $http.send({
        url: urls[key],
        method: 'GET',
      })
      if (res.statusCode !== 200) {
        results[key] = { error: 'Status ' + res.statusCode }
        continue
      }
      
      let md = ''
      try {
        const mdRes = $documents.toMarkdown({ file: res.body })
        md = mdRes.markdown || ''
      } catch (errMd) {
        md = 'ERR_MD: ' + errMd.message
      }

      results[key] = {
        size: res.body ? res.body.length : 0,
        mdLen: md.length,
        preview: md.slice(0, 3000),
      }
    } catch (e) {
      results[key] = { error: e.message }
    }
  }

  // Grava em conciliacao_lancamentos para lermos via db_query
  try {
    const concCol = $app.findCollectionByNameOrId('conciliacao_lancamentos')
    const anyLoja = $app.findFirstRecordByData('lojas', 'codigo', 'Loja 01')
    
    // Deleta registros anteriores com chave CRON_INSPECT
    try {
      const old = $app.findRecordsByFilter('conciliacao_lancamentos', "chave_dedup ~ 'CRON_INSPECT'", '', 10, 0)
      for (const r of old) {
        $app.delete(r)
      }
    } catch (_) {}

    for (const k of Object.keys(results)) {
      const r = new Record(concCol)
      r.set('loja_id', anyLoja.id)
      r.set('data', '2026-09-01 00:00:00.000Z')
      r.set('chave_dedup', 'CRON_INSPECT_' + k)
      r.set('observacoes', JSON.stringify(results[k]).slice(0, 15000))
      $app.save(r)
    }
    console.log('[INSPECT_CRON_SUCCESS]')
  } catch (errSave) {
    console.error('[INSPECT_CRON_SAVE_ERR] ' + errSave.message)
  }
})
