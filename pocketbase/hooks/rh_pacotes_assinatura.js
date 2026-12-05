// Endpoints públicos para o pacote de assinatura conjunta de documentos RH.
// GET  /backend/v1/rh/pacotes-assinatura/{token} -> metadados do pacote + itens
// POST /backend/v1/rh/pacotes-assinatura/{token} -> registra a rubrica ÚNICA do pacote:
//   o navegador carimba a rubrica em cada PDF (pdf-lib) e envia os PDFs assinados em base64;
//   o hook grava cada PDF em rh_pacotes_assinatura_itens.pdf_assinado, marca status/assinado_em
//   e cria um registro em documentos_colaborador (prontuário do colaborador) com o mesmo arquivo.
//
// CORS: rotas /backend/v1/* não recebem os cabeçalhos CORS automáticos do PocketBase (que cobrem
// apenas /api/*) e o formulário público roda em origem distinta (*.goskip.app), então o navegador
// faz preflight OPTIONS e bloqueia o fetch sem Access-Control-Allow-*.

routerAdd('OPTIONS', '/backend/v1/rh/pacotes-assinatura/{token}', (e) => {
  const origem = e.request.header.get('Origin') || '*'
  e.response.header().set('Access-Control-Allow-Origin', origem)
  e.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  e.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
  e.response.header().set('Access-Control-Max-Age', '86400')
  return e.noContent(204)
})

routerAdd('GET', '/backend/v1/rh/pacotes-assinatura/{token}', (e) => {
  // Helpers locais: declarações top-level de hooks/*.js NÃO são visíveis dentro de
  // callbacks routerAdd (dá ReferenceError em runtime no JSVM do PocketBase).
  const responder = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    return ev.json(status, corpo)
  }

  const token = (e.request.pathValue('token') || '').trim()
  if (!token) {
    return responder(e, 400, { error: 'Token de assinatura não fornecido.' })
  }

  let pacote = null
  try {
    const recs = $app.findRecordsByFilter('rh_pacotes_assinatura', 'token = {:token}', '', 1, 0, {
      token: token,
    })
    if (recs.length > 0) pacote = recs[0]
  } catch (err) {
    return responder(e, 500, { error: 'Erro ao buscar pacote: ' + err.message })
  }

  if (!pacote) {
    return responder(e, 404, { error: 'Link de assinatura inválido ou não encontrado.' })
  }

  // Colaborador
  let colaborador = null
  const colabId = pacote.getString('colaborador_id')
  if (colabId) {
    try {
      const c = $app.findRecordById('colaboradores', colabId)
      // CPF NÃO vai para a página pública — só a indicação de que existe CPF
      // cadastrado (a validação real acontece no POST, no servidor).
      const cpfCadastrado = c.getString('cpf')
      colaborador = {
        id: c.id,
        nome_completo: c.getString('nome_completo'),
        cpf: '',
        cpf_cadastrado: Boolean((cpfCadastrado || '').replace(/\D/g, '')),
      }
    } catch (_) {}
  }

  // Base URL a partir dos cabeçalhos da requisição (proxy X-Forwarded-*)
  let baseUrl = ''
  try {
    const proto = e.request.header.get('X-Forwarded-Proto') || 'https'
    const host =
      e.request.header.get('X-Forwarded-Host') ||
      e.request.header.get('Host') ||
      e.request.host ||
      ''
    if (host) baseUrl = `${proto}://${host}`
  } catch (_) {}

  let itens = []
  try {
    const itensRecs = $app.findRecordsByFilter(
      'rh_pacotes_assinatura_itens',
      'pacote_id = {:pid}',
      'created',
      0,
      0,
      { pid: pacote.id },
    )
    itens = itensRecs.map((r) => {
      const nomeOriginal = r.getString('pdf_original')
      const nomeAssinado = r.getString('pdf_assinado')
      const relOriginal = nomeOriginal
        ? `/api/files/rh_pacotes_assinatura_itens/${r.id}/${nomeOriginal}`
        : null
      const relAssinado = nomeAssinado
        ? `/api/files/rh_pacotes_assinatura_itens/${r.id}/${nomeAssinado}`
        : null
      return {
        id: r.id,
        titulo: r.getString('titulo'),
        status: r.getString('status'),
        assinado_em: r.getString('assinado_em'),
        pdf_original_url: relOriginal ? (baseUrl ? baseUrl + relOriginal : relOriginal) : null,
        pdf_assinado_url: relAssinado ? (baseUrl ? baseUrl + relAssinado : relAssinado) : null,
      }
    })
  } catch (errItens) {
    return responder(e, 500, { error: 'Erro ao carregar itens do pacote: ' + errItens.message })
  }

  const assinaturaImagem = pacote.getString('assinatura_imagem')
  const relRubrica = assinaturaImagem
    ? `/api/files/rh_pacotes_assinatura/${pacote.id}/${assinaturaImagem}`
    : null

  return responder(e, 200, {
    // CPF NÃO é exposto aqui — só a indicação de que existe CPF cadastrado
    // (a validação real acontece no POST, no servidor).
    exige_cpf: Boolean(colaborador && colaborador.cpf_cadastrado),
    pacote: {
      id: pacote.id,
      status: pacote.getString('status'),
      assinado_em: pacote.getString('assinado_em'),
      ip_assinatura: pacote.getString('ip_assinatura'),
      assinatura_nome: pacote.getString('assinatura_nome'),
      assinatura_cpf: pacote.getString('assinatura_cpf'),
      assinatura_imagem_url: relRubrica ? (baseUrl ? baseUrl + relRubrica : relRubrica) : null,
      criado_por_nome: pacote.getString('criado_por_nome'),
      observacao: pacote.getString('observacao'),
      colaborador: colaborador,
    },
    itens: itens,
    expirado: false,
  })
})

routerAdd('POST', '/backend/v1/rh/pacotes-assinatura/{token}', (e) => {
  const responder = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    return ev.json(status, corpo)
  }

  const token = (e.request.pathValue('token') || '').trim()
  if (!token) {
    return responder(e, 400, { error: 'Token de assinatura não fornecido.' })
  }

  let pacote = null
  try {
    const recs = $app.findRecordsByFilter('rh_pacotes_assinatura', 'token = {:token}', '', 1, 0, {
      token: token,
    })
    if (recs.length > 0) pacote = recs[0]
  } catch (err) {
    return responder(e, 500, { error: 'Erro ao buscar pacote: ' + err.message })
  }

  if (!pacote) {
    return responder(e, 404, { error: 'Link de assinatura inválido ou não encontrado.' })
  }

  if (pacote.getString('status') === 'assinado') {
    return responder(e, 400, { error: 'Este pacote já foi assinado e está arquivado (imutável).' })
  }

  // Parse body
  let body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (_) {
    try {
      body = e.request.json()
    } catch (_) {}
  }

  const cpfDigitado = (body.cpf || '').trim()
  const nomeDigitado = (body.nome || '').trim()
  const imagemBase64 = (body.imagem_base64 || '').trim()
  const assinados = Array.isArray(body.assinados) ? body.assinados : []

  const cpfLimpo = cpfDigitado.replace(/\D/g, '')
  if (!cpfLimpo || cpfLimpo.length !== 11) {
    return responder(e, 400, { error: 'CPF inválido. Deve conter 11 dígitos numéricos.' })
  }
  if (!assinados.length) {
    return responder(e, 400, { error: 'Nenhum PDF assinado recebido.' })
  }

  // Validar CPF contra o colaborador do pacote
  let colabRecord = null
  const colabId = pacote.getString('colaborador_id')
  if (colabId) {
    try {
      colabRecord = $app.findRecordById('colaboradores', colabId)
    } catch (_) {}
  }
  if (colabRecord) {
    const cpfColab = (colabRecord.getString('cpf') || '').replace(/\D/g, '')
    if (cpfColab !== cpfLimpo) {
      return responder(e, 400, {
        error: 'Este documento não pertence a você',
      })
    }
  } else {
    return responder(e, 400, {
      error: 'Este documento não pertence a você',
    })
  }

  // Capturar IP
  let clientIp = '127.0.0.1'
  try {
    const headerIp =
      e.request.header.get('X-Forwarded-For') || e.request.header.get('x-forwarded-for')
    if (headerIp) {
      clientIp = headerIp.split(',')[0].trim()
    } else if (e.request.remoteAddr) {
      clientIp = e.request.remoteAddr
    }
  } catch (_) {}

  const agoraIso = new Date().toISOString()
  const cpfFormatado = cpfLimpo.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  const nomeAssinatura =
    nomeDigitado || (colabRecord ? colabRecord.getString('nome_completo') : 'Colaborador')

  // Decodificador Base64 puro JS -> Uint8Array ($security.base64Decode NÃO existe nesta versão
  // do JSVM — ver comentário equivalente em holerites_assinatura.js).
  const decodificadorBase64 = (entrada) => {
    const TABELA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const limpa = String(entrada)
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .replace(/[^A-Za-z0-9+/=]/g, '')
    const base64 = limpa.replace(/=+$/, '')
    if (!base64) throw new Error('Conteúdo base64 vazio após limpeza.')
    const bytes = []
    let buffer = 0
    let bitsAcumulados = 0
    for (let i = 0; i < base64.length; i++) {
      const idx = TABELA.indexOf(base64.charAt(i))
      if (idx === -1) throw new Error('Caractere inválido em base64 na posição ' + i)
      buffer = (buffer << 6) | idx
      bitsAcumulados += 6
      if (bitsAcumulados >= 8) {
        bitsAcumulados -= 8
        bytes.push((buffer >> bitsAcumulados) & 0xff)
      }
    }
    return new Uint8Array(bytes)
  }

  // Rubrica do pacote (PNG) — armazenada uma única vez no pacote
  let rubricaFile = null
  if (imagemBase64 && imagemBase64.includes('base64,')) {
    try {
      const parts = imagemBase64.split('base64,')
      const base64Data = (parts[1] || '').trim()
      if (!base64Data) throw new Error('Base64 da rubrica vazio.')
      const bytes = decodificadorBase64(base64Data)
      if (!bytes || !bytes.length) throw new Error('Decodificação resultou em zero bytes.')
      rubricaFile = $filesystem.fileFromBytes(bytes, `rubrica_pacote_${pacote.id}.png`)
    } catch (errImg) {
      console.error('Falha ao decodificar rubrica do pacote:', errImg)
    }
  }

  // Carimbar data/hora em formato PocketBase (yyyy-MM-dd HH:mm:ss.SSSZ)
  const agoraPb = agoraIso.replace('T', ' ').replace('Z', ' +0000 UTC')

  const colecaoDocs = $app.findCollectionByNameOrId('documentos_colaborador')

  let itensAssinados = 0
  let docsAnexados = 0
  const falhas = []

  for (const item of assinados) {
    const itemId = (item.item_id || '').trim()
    const pdfBase64 = (item.pdf_base64 || '').trim()
    const tituloItem = (item.titulo || 'Documento').trim()

    let itemRecord = null
    try {
      itemRecord = $app.findRecordById('rh_pacotes_assinatura_itens', itemId)
    } catch (_) {}

    if (!itemRecord || itemRecord.getString('pacote_id') !== pacote.id) {
      falhas.push({ titulo: tituloItem, erro: 'item não pertence a este pacote' })
      continue
    }
    if (itemRecord.getString('status') === 'assinado') {
      continue // idempotente: já assinado, ignora
    }
    if (!pdfBase64) {
      falhas.push({ titulo: tituloItem, erro: 'PDF assinado vazio' })
      continue
    }

    try {
      const pdfBytes = decodificadorBase64(pdfBase64)
      if (!pdfBytes.length) throw new Error('PDF decodificado vazio')
      const nomeArquivo = `assinado_${Date.now()}_${itemId}.pdf`
      const pdfFile = $filesystem.fileFromBytes(pdfBytes, nomeArquivo)

      itemRecord.set('pdf_assinado', pdfFile)
      itemRecord.set('status', 'assinado')
      itemRecord.set('assinado_em', agoraPb)
      $app.save(itemRecord)
      itensAssinados++

      // Anexa ao prontuário do colaborador (documentos_colaborador) — sem escaneamento à caneta
      try {
        const doc = new Record(colecaoDocs)
        doc.set('colaborador_id', colabId)
        doc.set('tipo', 'Assinatura eletrônica - Pacote RH')
        doc.set(
          'descricao',
          `${tituloItem} — assinado eletronicamente por ${nomeAssinatura} (CPF ${cpfFormatado}) em ${agoraIso}.`,
        )
        doc.set(
          'arquivo',
          $filesystem.fileFromBytes(pdfBytes, `pacote_${pacote.id}_${nomeArquivo}`),
        )
        $app.save(doc)
        docsAnexados++
      } catch (errDoc) {
        falhas.push({
          titulo: tituloItem,
          erro: 'falha ao anexar ao prontuário: ' + errDoc.message,
        })
      }
    } catch (errItem) {
      falhas.push({ titulo: tituloItem, erro: errItem.message })
    }
  }

  // Se todos os itens com PDF foram assinados, marca o pacote como assinado
  let restantes = 0
  try {
    const pendentes = $app.findRecordsByFilter(
      'rh_pacotes_assinatura_itens',
      'pacote_id = {:pid} && status = "pendente"',
      '',
      0,
      0,
      { pid: pacote.id },
    )
    restantes = pendentes.length
  } catch (_) {}

  if (restantes === 0 && itensAssinados > 0) {
    pacote.set('status', 'assinado')
    pacote.set('assinado_em', agoraPb)
    pacote.set('ip_assinatura', clientIp)
    pacote.set('assinatura_nome', nomeAssinatura)
    pacote.set('assinatura_cpf', cpfFormatado)
    if (rubricaFile) {
      pacote.set('assinatura_imagem', rubricaFile)
    }
    $app.save(pacote)
  } else if (itensAssinados > 0 && rubricaFile) {
    // assinatura parcial: guarda a rubrica mesmo assim
    pacote.set('assinatura_imagem', rubricaFile)
    $app.save(pacote)
  }

  // Auditoria (usuario_id é obrigatório na coleção auditoria)
  try {
    const auditCol = $app.findCollectionByNameOrId('auditoria')
    const audit = new Record(auditCol)
    let systemUserId = pacote.getString('criado_por_id') || ''
    if (!systemUserId) {
      try {
        const uRecs = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
        if (uRecs.length > 0) systemUserId = uRecs[0].id
      } catch (_) {}
    }
    audit.set('usuario_id', systemUserId)
    audit.set('entidade', 'rh_pacotes_assinatura')
    audit.set('registro_id', pacote.id)
    audit.set('campo', 'ASSINATURA ELETRÔNICA DE PACOTE DE DOCUMENTOS')
    audit.set('valor_anterior', 'pendente')
    audit.set(
      'valor_novo',
      JSON.stringify({
        cpf: cpfFormatado,
        nome: nomeAssinatura,
        em: agoraIso,
        ip: clientIp,
        itens_assinados: itensAssinados,
        documentos_anexados: docsAnexados,
        falhas: falhas,
      }),
    )
    audit.set(
      'justificativa',
      `Pacote de assinatura conjunta assinado eletronicamente por ${nomeAssinatura} (CPF ${cpfFormatado}) via IP ${clientIp} em ${agoraIso}.`,
    )
    $app.save(audit)
  } catch (errAudit) {
    console.log('Falha na auditoria da assinatura do pacote:', errAudit)
  }

  return responder(e, 200, {
    success: true,
    message: 'Pacote assinado com sucesso!',
    pacote_status: restantes === 0 && itensAssinados > 0 ? 'assinado' : 'parcial',
    itens_assinados: itensAssinados,
    documentos_anexados: docsAnexados,
    falhas: falhas,
    assinado_em: agoraIso,
    ip_assinatura: clientIp,
  })
})
