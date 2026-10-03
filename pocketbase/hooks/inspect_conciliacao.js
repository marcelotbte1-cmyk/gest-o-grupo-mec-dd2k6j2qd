// Temporary inspection hook
routerAdd('GET', '/backend/v1/conciliacao/inspect-files', (e) => {
  const urls = {
    ifood:
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-948e3.xlsx',
    cielo:
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-3d467.xlsx',
    alelo:
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-226fe.xlsx',
  }

  const result = {}
  for (const key of ['ifood', 'cielo', 'alelo']) {
    try {
      const res = $http.send({
        url: urls[key],
        method: 'GET',
      })
      if (res.statusCode !== 200) {
        result[key] = { error: 'Status ' + res.statusCode }
        continue
      }
      // Note: $documents.toMarkdown expects { file: ... } or { record: ... }
      // But let's see if we can convert or inspect
      result[key] = {
        status: res.statusCode,
        length: res.body ? res.body.length : 0,
        headers: res.headers,
      }
    } catch (err) {
      result[key] = { error: err.message }
    }
  }

  return e.json(200, result)
})
