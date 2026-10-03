routerAdd('GET', '/backend/v1/analise-jjj', (e) => {
  try {
    const res = $http.send({
      url: 'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/jjj-f8fe2.xlsx',
      method: 'GET',
    })
    return e.json(200, {
      status: res.statusCode,
      headers: res.headers,
      bodyLength: res.raw ? res.raw.length : res.body ? res.body.length : 0,
    })
  } catch (err) {
    return e.json(500, { error: err.message })
  }
})
