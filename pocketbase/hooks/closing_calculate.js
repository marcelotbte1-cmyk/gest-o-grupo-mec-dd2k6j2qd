cronAdd('diag_read_xlsx_8', '* * * * *', () => {
  try {
    const url =
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
    const res = $http.send({ url: url, method: 'GET', timeout: 60 })
    const file = $filesystem.fileFromBytes(res.raw, 'planilha.xlsx')
    const conv = $documents.toMarkdown({ file: file })
    const md = conv.markdown || ''

    const sections = md.split('## ')
    const list = []
    for (let s = 1; s < sections.length; s++) {
      const sec = sections[s]
      const lines = sec.split('\n')
      const title = lines[0].trim()
      // pega a linha de cabeçalho da tabela se houver
      const hLine = lines.find((l) => l.includes('FORNECEDOR')) || ''
      list.push(`${title} => ${hLine.substring(0, 120)}`)
    }

    let rec = $app.findFirstRecordByFilter('configuracoes_loja', "chave = 'DIAG_XLSX'")
    if (rec) {
      rec.set('valor', list.join('\n').substring(0, 4500))
      $app.save(rec)
    }
    cronRemove('diag_read_xlsx_8')
  } catch (err) {
    console.error('[CRON_DIAG] ERR:', err)
  }
})

// Rota de diagnóstico para retornar o dump
routerAdd('GET', '/backend/v1/diag/dump', (e) => {
  const target = e.requestInfo().query.sheet || 'BOLETOS - L1'
  const url =
    'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
  const res = $http.send({ url: url, method: 'GET', timeout: 60 })
  const file = $filesystem.fileFromBytes(res.raw, 'planilha.xlsx')
  const conv = $documents.toMarkdown({ file: file })
  const md = conv.markdown || ''

  const sections = md.split('## ')
  const matched = sections.find((s) => s.trim().startsWith(target))
  if (!matched) {
    return e.json(200, {
      found: false,
      allTitles: sections.slice(1).map((s) => s.split('\n')[0].trim()),
    })
  }

  const lines = matched
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .slice(0, 15)
  return e.json(200, {
    found: true,
    title: target,
    lines: lines,
  })
})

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

  // Diagnóstico temporário
  if (data.action === 'diag_despesas_boletos') {
    try {
      const url =
        'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
      const res = $http.send({ url: url, method: 'GET', timeout: 60 })
      console.log('DOWNLOAD STATUS:', res.statusCode, 'RAW LEN:', res.raw ? res.raw.length : 0)
      const file = $filesystem.fileFromBytes(res.raw, 'planilha.xlsx')
      console.log('FILE CREATED:', file.name, file.size)
      const conv = $documents.toMarkdown({ file: file })
      console.log('CONV SUCCESS! LEN:', conv.markdown ? conv.markdown.length : 0)
      return e.json(200, {
        ok: true,
        status: res.statusCode,
        bodyLen: res.raw ? res.raw.length : 0,
        mdLen: conv.markdown ? conv.markdown.length : 0,
        sampleMd: conv.markdown ? conv.markdown.substring(0, 3000) : '',
      })
    } catch (err) {
      console.error('DIAG ERROR:', err)
      return e.json(500, {
        ok: false,
        error: String(err),
      })
    }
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
