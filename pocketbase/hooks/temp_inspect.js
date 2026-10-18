routerAdd('GET', '/backend/v1/custom/inspect-xlsx', (e) => {
  const url =
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
  const res = $http.send({
    url: url,
    method: 'GET',
    timeout: 60,
  })

  // Retorna informações da resposta
  return e.json(200, {
    status: res.statusCode,
    headers: res.headers,
    bodyLength: res.raw ? res.raw.length : res.body ? res.body.length : 0,
  })
})
