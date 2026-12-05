// Endpoints públicos para visualização e assinatura de holerites por token
// GET /backend/v1/holerites/assinatura/{token}: obtém metadados do holerite para conferência
// POST /backend/v1/holerites/assinatura/{token}: registra assinatura capturando IP, CPF, nome e imagem
//
// CORS: rotas custom /backend/v1/* não recebem os cabeçalhos CORS automáticos do PocketBase
// (que cobrem apenas /api/*). O formulário público roda em origem distinta (*.goskip.app), então
// o navegador faz preflight OPTIONS e bloqueia o fetch sem Access-Control-Allow-*.

const preflightHolerite = (e) => {
  const origem = e.request.header.get('Origin') || '*'
  e.response.header().set('Access-Control-Allow-Origin', origem)
  e.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  e.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
  e.response.header().set('Access-Control-Max-Age', '86400')
  return e.noContent(204)
}

routerAdd('OPTIONS', '/backend/v1/holerites/assinatura/{token}', preflightHolerite)

routerAdd('GET', '/backend/v1/holerites/assinatura/{token}', (e) => {
  // Helper local de resposta com CORS (o JSVM do PocketBase não permite
  // referenciar declarações top-level dentro de callbacks)
  const responderHolerite = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    ev.response.header().set('Access-Control-Max-Age', '86400')
    return ev.json(status, corpo)
  }

  const token = (e.request.pathValue('token') || '').trim()
  if (!token) {
    return responderHolerite(e, 400, { error: 'Token de assinatura não fornecido.' })
  }

  let holeriteRecord = null
  try {
    const records = $app.findRecordsByFilter('holerites', `token_assinatura = {:token}`, '', 1, 0, {
      token: token,
    })
    if (records.length > 0) {
      holeriteRecord = records[0]
    }
  } catch (err) {
    return responderHolerite(e, 500, { error: 'Erro ao buscar holerite: ' + err.message })
  }

  if (!holeriteRecord) {
    return responderHolerite(e, 404, {
      error: 'Link de assinatura de holerite inválido ou não encontrado.',
    })
  }

  const expiraStr = holeriteRecord.getString('token_expira')
  let expirado = false
  if (expiraStr) {
    const expiraDate = new Date(expiraStr)
    if (expiraDate < new Date()) {
      expirado = true
    }
  }

  // Buscar colaborador
  let colaborador = null
  const colabId = holeriteRecord.getString('colaborador')
  if (colabId) {
    try {
      const c = $app.findRecordById('colaboradores', colabId)
      let cargoNome = ''
      const cargoId = c.getString('cargo_id')
      if (cargoId) {
        try {
          const cargoRec = $app.findRecordById('cargos', cargoId)
          cargoNome = cargoRec.getString('nome')
        } catch (_) {}
      }
      // CPF NÃO vai para a página pública — só a indicação de que existe CPF
      // cadastrado (a validação real acontece no POST, no servidor).
      const cpfCadastrado = c.getString('cpf')
      colaborador = {
        id: c.id,
        nome_completo: c.getString('nome_completo'),
        cpf: '',
        cpf_cadastrado: Boolean((cpfCadastrado || '').replace(/\D/g, '')),
        expand: {
          cargo_id: { id: cargoId, nome: cargoNome },
        },
      }
    } catch (_) {}
  }

  // Buscar loja
  let loja = null
  const lojaId = holeriteRecord.getString('loja')
  if (lojaId) {
    try {
      const l = $app.findRecordById('lojas', lojaId)
      loja = {
        id: l.id,
        codigo: l.getString('codigo'),
        nome: l.getString('nome'),
      }
    } catch (_) {}
  }

  const arquivo = holeriteRecord.getString('arquivo')
  const assinaturaImagem = holeriteRecord.getString('assinatura_imagem')

  // Determinar base URL do backend PocketBase a partir do host da requisição recebida
  let baseUrl = ''
  try {
    const proto =
      e.request.header.get('X-Forwarded-Proto') ||
      e.request.header.get('x-forwarded-proto') ||
      'https'
    const host =
      e.request.header.get('X-Forwarded-Host') ||
      e.request.header.get('x-forwarded-host') ||
      e.request.host ||
      e.request.header.get('Host') ||
      e.request.header.get('host') ||
      ''
    if (host) {
      baseUrl = `${proto}://${host}`
    }
  } catch (_) {}

  const relArquivoUrl = arquivo ? `/api/files/holerites/${holeriteRecord.id}/${arquivo}` : null
  const relAssinaturaUrl = assinaturaImagem
    ? `/api/files/holerites/${holeriteRecord.id}/${assinaturaImagem}`
    : null

  const absArquivoUrl = relArquivoUrl
    ? baseUrl
      ? `${baseUrl}${relArquivoUrl}`
      : relArquivoUrl
    : null
  const absAssinaturaUrl = relAssinaturaUrl
    ? baseUrl
      ? `${baseUrl}${relAssinaturaUrl}`
      : relAssinaturaUrl
    : null

  return responderHolerite(e, 200, {
    exige_cpf: Boolean(
      colaborador && (colaborador.cpf_cadastrado || holeriteRecord.getString('assinatura_cpf')),
    ),
    holerite: {
      id: holeriteRecord.id,
      loja: lojaId,
      competencia: holeriteRecord.getString('competencia'),
      colaborador: colabId,
      status: holeriteRecord.getString('status'),
      enviado_em: holeriteRecord.getString('enviado_em'),
      assinado_em: holeriteRecord.getString('assinado_em'),
      ip_assinatura: holeriteRecord.getString('ip_assinatura'),
      assinatura_nome: holeriteRecord.getString('assinatura_nome'),
      // CPF assinado não é reexposto na página pública (só a validação no POST)
      assinatura_cpf: '',
      arquivo: arquivo,
      assinatura_imagem: assinaturaImagem,
      arquivo_url: absArquivoUrl,
      assinatura_imagem_url: absAssinaturaUrl,
      expand: {
        colaborador: colaborador,
        loja: loja,
      },
    },
    expirado: expirado,
  })
})

routerAdd('POST', '/backend/v1/holerites/assinatura/{token}', (e) => {
  // Helper local de resposta com CORS (o JSVM do PocketBase não permite
  // referenciar declarações top-level dentro de callbacks)
  const responderHolerite = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    ev.response.header().set('Access-Control-Max-Age', '86400')
    return ev.json(status, corpo)
  }

  const token = (e.request.pathValue('token') || '').trim()
  if (!token) {
    return responderHolerite(e, 400, { error: 'Token de assinatura não fornecido.' })
  }

  let holeriteRecord = null
  try {
    const records = $app.findRecordsByFilter('holerites', `token_assinatura = {:token}`, '', 1, 0, {
      token: token,
    })
    if (records.length > 0) {
      holeriteRecord = records[0]
    }
  } catch (err) {
    return responderHolerite(e, 500, { error: 'Erro ao buscar holerite: ' + err.message })
  }

  if (!holeriteRecord) {
    return responderHolerite(e, 404, { error: 'Link de assinatura inválido ou não encontrado.' })
  }

  if (holeriteRecord.getString('status') === 'assinado') {
    return responderHolerite(e, 400, {
      error: 'Este holerite já foi assinado anteriormente e está arquivado (imutável).',
    })
  }

  const expiraStr = holeriteRecord.getString('token_expira')
  if (expiraStr && new Date(expiraStr) < new Date()) {
    return responderHolerite(e, 400, {
      error: 'Este link de assinatura expirou. Solicite um novo envio ao RH.',
    })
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

  const cpfLimpo = cpfDigitado.replace(/\D/g, '')
  if (!cpfLimpo || cpfLimpo.length !== 11) {
    return responderHolerite(e, 400, { error: 'CPF inválido. Deve conter 11 dígitos numéricos.' })
  }

  // Validar CPF contra colaborador vinculado
  let colabRecord = null
  const colabId = holeriteRecord.getString('colaborador')
  if (colabId) {
    try {
      colabRecord = $app.findRecordById('colaboradores', colabId)
    } catch (_) {}
  }

  if (!colabRecord) {
    return responderHolerite(e, 400, {
      error: 'Este documento não pertence a você',
    })
  }
  // Referência de identidade: CPF do colaborador; fallback para o CPF já
  // registrado em uma assinatura anterior deste holerite.
  const cpfColab = (colabRecord.getString('cpf') || '').replace(/\D/g, '')
  const cpfAnterior = (holeriteRecord.getString('assinatura_cpf') || '').replace(/\D/g, '')
  const cpfReferencia = cpfColab || cpfAnterior
  if (!cpfReferencia || cpfReferencia !== cpfLimpo) {
    return responderHolerite(e, 400, {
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

  holeriteRecord.set('status', 'assinado')
  holeriteRecord.set('assinado_em', agoraIso)
  holeriteRecord.set('ip_assinatura', clientIp)
  holeriteRecord.set(
    'assinatura_nome',
    nomeDigitado || (colabRecord ? colabRecord.getString('nome_completo') : 'Colaborador'),
  )
  holeriteRecord.set('assinatura_cpf', cpfFormatado)

  // Se veio imagem da assinatura base64, salvar arquivo.
  // ATENÇÃO: $security.base64Decode NÃO existe nesta versão do JSVM do PocketBase
  // (erro "Object has no member base64Decode" engolido pelo try/catch — a rubrica
  // era descartada). Usamos decodificador Base64 puro em JavaScript, declarado
  // DENTRO do callback (declarações top-level de hooks/*.js não são visíveis
  // dentro de callbacks routerAdd — dá ReferenceError em runtime).
  if (imagemBase64 && imagemBase64.includes('base64,')) {
    // Decodificador Base64 puro JS -> array de bytes (Uint8Array, exportado como []byte pelo goja)
    const decodificadorBase64 = (entrada) => {
      const TABELA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
      const limpa = String(entrada)
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .replace(/[^A-Za-z0-9+/=]/g, '')
      const base64 = limpa.replace(/=+$/, '')
      if (!base64) {
        throw new Error('Conteúdo base64 vazio após limpeza.')
      }
      const bytes = []
      let buffer = 0
      let bitsAcumulados = 0
      for (let i = 0; i < base64.length; i++) {
        const idx = TABELA.indexOf(base64.charAt(i))
        if (idx === -1) {
          throw new Error('Caractere inválido em base64 na posição ' + i)
        }
        buffer = (buffer << 6) | idx
        bitsAcumulados += 6
        if (bitsAcumulados >= 8) {
          bitsAcumulados -= 8
          bytes.push((buffer >> bitsAcumulados) & 0xff)
        }
      }
      return new Uint8Array(bytes)
    }

    try {
      const parts = imagemBase64.split('base64,')
      const base64Data = (parts[1] || '').trim()
      if (!base64Data) {
        throw new Error('Base64 da assinatura vazio.')
      }
      const bytes = decodificadorBase64(base64Data)
      if (!bytes || bytes.length === 0) {
        throw new Error('Decodificação resultou em zero bytes.')
      }
      const file = $filesystem.fileFromBytes(bytes, `assinatura_${holeriteRecord.id}.png`)
      holeriteRecord.set('assinatura_imagem', file)
      console.log(
        `Rubrica do holerite ${holeriteRecord.id} decodificada e anexada (${bytes.length} bytes).`,
      )
    } catch (errImg) {
      console.error('Falha ao decodificar imagem da assinatura do holerite:', errImg)
    }
  }

  $app.save(holeriteRecord)

  // Registrar auditoria com usuario_id obrigatório
  try {
    const auditCol = $app.findCollectionByNameOrId('auditoria')
    const audit = new Record(auditCol)
    let systemUserId = holeriteRecord.getString('usuario_id') || ''
    if (!systemUserId) {
      try {
        const uRecs = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
        if (uRecs.length > 0) systemUserId = uRecs[0].id
      } catch (_) {}
    }

    audit.set('usuario_id', systemUserId)
    audit.set('entidade', 'holerites')
    audit.set('registro_id', holeriteRecord.id)
    audit.set('campo', 'ASSINATURA ELETRÔNICA DE HOLERITE')
    audit.set('valor_anterior', 'aguardando_assinatura')
    audit.set(
      'valor_novo',
      JSON.stringify({
        cpf: cpfFormatado,
        nome: holeriteRecord.getString('assinatura_nome'),
        em: agoraIso,
        ip: clientIp,
        competencia: holeriteRecord.getString('competencia'),
      }),
    )
    audit.set(
      'justificativa',
      `Holerite assinado eletronicamente pelo colaborador (CPF: ${cpfFormatado}) via IP ${clientIp} em ${agoraIso}.`,
    )
    $app.save(audit)
  } catch (errAudit) {
    console.log('Falha na auditoria da assinatura de holerite:', errAudit)
  }

  return responderHolerite(e, 200, {
    success: true,
    message: 'Holerite assinado com sucesso!',
    holerite_id: holeriteRecord.id,
    assinado_em: agoraIso,
    ip_assinatura: clientIp,
  })
})

// Rota autenticada (ou restrita a RH/Admin) para desfazer assinatura de holerite
// Evitar conflito de padrão de rotas com /backend/v1/holerites/assinatura/{token}:
// Usamos /backend/v1/holerites/reverter-assinatura/{id} onde ambos têm segmento fixo na posição 4
routerAdd('POST', '/backend/v1/holerites/reverter-assinatura/{id}', (e) => {
  const holeriteId = (e.request.pathValue('id') || '').trim()
  if (!holeriteId) {
    return e.json(400, { error: 'ID do holerite não fornecido.' })
  }

  // Verificar autenticação
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Acesso restrito: usuário não autenticado.' })
  }

  const perfil = authRecord.getString('perfil')
  if (perfil !== 'Administrador' && perfil !== 'RH') {
    return e.json(403, {
      error:
        'Apenas usuários com perfil Administrador ou RH podem desfazer a assinatura de holerites.',
    })
  }

  let holeriteRecord = null
  try {
    holeriteRecord = $app.findRecordById('holerites', holeriteId)
  } catch (err) {
    return e.json(404, { error: 'Holerite não encontrado: ' + err.message })
  }

  const statusAnterior = holeriteRecord.getString('status')
  if (statusAnterior !== 'assinado') {
    return e.json(400, {
      error: `Este holerite não está com status assinado (status atual: ${statusAnterior}).`,
    })
  }

  const assinadoEmAnt = holeriteRecord.getString('assinado_em')
  const cpfAnt = holeriteRecord.getString('assinatura_cpf')
  const nomeAnt = holeriteRecord.getString('assinatura_nome')
  const ipAnt = holeriteRecord.getString('ip_assinatura')
  const tokenAtual = holeriteRecord.getString('token_assinatura')
  const tokenExpiraAtual = holeriteRecord.getString('token_expira')
  const competencia = holeriteRecord.getString('competencia')

  // Limpar campos de assinatura e voltar status para aguardando_assinatura
  // Mantendo estritamente token_assinatura e token_expira para o mesmo link continuar funcionando
  holeriteRecord.set('status', 'aguardando_assinatura')
  holeriteRecord.set('assinado_em', null)
  holeriteRecord.set('assinatura_cpf', '')
  holeriteRecord.set('assinatura_nome', '')
  holeriteRecord.set('ip_assinatura', '')
  holeriteRecord.set('assinatura_imagem', null)
  // Preservar token e expiração
  holeriteRecord.set('token_assinatura', tokenAtual)
  holeriteRecord.set('token_expira', tokenExpiraAtual)

  $app.save(holeriteRecord)

  // Auditoria obrigatória com usuario_id
  try {
    const auditCol = $app.findCollectionByNameOrId('auditoria')
    const audit = new Record(auditCol)
    audit.set('usuario_id', authRecord.id)
    audit.set('entidade', 'holerites')
    audit.set('registro_id', holeriteRecord.id)
    audit.set('campo', 'REVERSÃO DE ASSINATURA DE HOLERITE')
    audit.set('valor_anterior', 'assinado')
    audit.set('valor_novo', 'aguardando_assinatura')
    audit.set(
      'justificativa',
      `Assinatura de holerite revertida por ${authRecord.getString('name') || 'usuário'} (Perfil: ${perfil}). Dados anteriores: CPF ${cpfAnt}, Nome: ${nomeAnt}, IP: ${ipAnt}, Assinado em: ${assinadoEmAnt}. Competência: ${competencia}. Link de assinatura mantido ativo.`,
    )
    $app.save(audit)
  } catch (errAudit) {
    console.log('Falha ao registrar auditoria de reversão de holerite:', errAudit)
  }

  return e.json(200, {
    success: true,
    message:
      'Assinatura do holerite revertida com sucesso. O status retornou para aguardando assinatura.',
    holerite_id: holeriteRecord.id,
    status: 'aguardando_assinatura',
    token_assinatura: tokenAtual,
  })
})
