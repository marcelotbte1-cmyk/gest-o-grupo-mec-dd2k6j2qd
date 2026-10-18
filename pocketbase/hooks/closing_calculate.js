// Motor de regras: cálculo de fechamento
routerAdd('POST', '/backend/v1/fechamentos/calcular', (e) => {
  const data = e.requestInfo().body
  const lojaId = data.loja_id
  const itens = data.itens || [] // [{ meio_id, valor }]
  const tickets = Number(data.quantidade_tickets) || 0
  const fundoContado = Number(data.fundo_contado) || 0
  const totalPdv = Number(data.total_pdv) || 0
  const tempLoja = data.temperatura_loja != null ? Number(data.temperatura_loja) : null
  const tempEstoque = data.temperatura_estoque != null ? Number(data.temperatura_estoque) : null

  if (!lojaId) {
    return e.json(400, { error: 'loja_id é obrigatório' })
  }

  const loja = $app.findRecordById('lojas', lojaId)

  // Buscar meios ativos e que compõem venda
  const lojaMeios = $app.findRecordsByFilter(
    'loja_meios_pagamento',
    `loja_id = '${lojaId}' && ativo = true`,
  )
  const compoeVendaMap = {}
  for (const lm of lojaMeios) {
    compoeVendaMap[lm.getString('meio_pagamento_id')] = lm.getBool('compoe_venda')
  }

  // R001: Somar apenas meios que compõem venda
  let totalDia = 0
  let totalInformado = 0
  for (const item of itens) {
    const val = Number(item.valor) || 0
    totalInformado += val
    if (compoeVendaMap[item.meio_id] !== false) {
      totalDia += val
    }
  }

  // R002: Ticket médio
  const ticketMedio = tickets > 0 ? totalDia / tickets : 0
  const alertaTickets = totalDia > 0 && tickets === 0

  // GIS: se configurado na loja
  const pctGis = loja.getFloat('percentual_gis') || 0
  const valorGis = pctGis > 0 ? totalDia * pctGis : null

  // Fundo Fixo e R004 (Sobra/Falta)
  // Obter fundo fixo esperado
  const pdvs = $app.findRecordsByFilter('pdvs', `loja_id = '${lojaId}' && ativo = true`)
  let fundoEsperado = 0
  for (const p of pdvs) {
    fundoEsperado += p.getFloat('fundo_fixo') || 0
  }
  const sobraFalta = fundoContado - fundoEsperado

  // R003: Diferença PDV
  const difPdv = totalDia - totalPdv
  const tolPdv = 1.0
  const concPdv = Math.abs(difPdv) <= tolPdv

  // Validação Temperatura (T01 - T05) se modulo_telemetria
  let tempLojaIrregular = false
  let tempEstoqueIrregular = false
  if (loja.getBool('modulo_telemetria')) {
    if (tempLoja != null && (tempLoja < 22.0 || tempLoja > 24.8)) tempLojaIrregular = true
    if (tempEstoque != null && (tempEstoque < 22.0 || tempEstoque > 24.8))
      tempEstoqueIrregular = true
  }

  return e.json(200, {
    total_dia: Math.round(totalDia * 100) / 100,
    total_informado: Math.round(totalInformado * 100) / 100,
    ticket_medio: Math.round(ticketMedio * 100) / 100,
    alerta_tickets: alertaTickets,
    valor_gis: valorGis != null ? Math.round(valorGis * 100) / 100 : null,
    fundo_esperado: fundoEsperado,
    fundo_contado: fundoContado,
    sobra_falta: Math.round(sobraFalta * 100) / 100,
    dif_pdv: Math.round(difPdv * 100) / 100,
    conciliado_pdv: concPdv,
    temperatura_loja_irregular: tempLojaIrregular,
    temperatura_estoque_irregular: tempEstoqueIrregular,
  })
})
