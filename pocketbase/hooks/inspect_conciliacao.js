// Endpoint utilitário para consulta pontual de dados de inspeção se necessário
routerAdd('GET', '/backend/v1/custom-write-md', (e) => {
  const rec = $app.findFirstRecordByData(
    'rh_modelos_documentos',
    'nome',
    'INSPECAO_RESULTADO_FINAL',
  )
  return e.json(200, { content: rec ? rec.getString('conteudo_modelo') : 'NOT_FOUND' })
})
