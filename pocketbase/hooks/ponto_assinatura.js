// Endpoints públicos para visualização e assinatura de folha de ponto por token (Portaria MTP 671/2021)
// Rota GET /backend/v1/ponto/assinatura/{token}: obtém espelho de folha e lançamentos diários sem expor dados de outras folhas
// Rota POST /backend/v1/ponto/assinatura/{token}: registra assinatura eletrônica validando token e CPF contra o cadastro oficial
//
// CORS: rotas custom /backend/v1/* não recebem os cabeçalhos CORS automáticos do PocketBase
// (que cobrem apenas /api/*). O formulário público roda em origem distinta (*.goskip.app), então
// o navegador faz preflight OPTIONS e bloqueia o fetch sem Access-Control-Allow-*.

const preflightPonto = (e) => {
  const origem = e.request.header.get('Origin') || '*'
  e.response.header().set('Access-Control-Allow-Origin', origem)
  e.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  e.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
  e.response.header().set('Access-Control-Max-Age', '86400')
  return e.noContent(204)
}

routerAdd('OPTIONS', '/backend/v1/ponto/assinatura/{token}', preflightPonto)

routerAdd('GET', '/backend/v1/ponto/assinatura/{token}', (e) => {
  // Helper local de resposta com CORS (o JSVM do PocketBase não permite
  // referenciar declarações top-level dentro de callbacks)
  const responderPonto = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    ev.response.header().set('Access-Control-Max-Age', '86400')
    return ev.json(status, corpo)
  }

  const token = (e.request.pathValue('token') || '').trim()

  if (!token) {
    return responderPonto(e, 400, { error: 'Token de assinatura não fornecido.' })
  }

  // 1. Procurar folha pelo token (funcionario ou gerente)
  let folhaRecord = null
  let papel = 'funcionario'

  try {
    const folhasFunc = $app.findRecordsByFilter(
      'ponto_folhas',
      `assinatura_funcionario_token = {:token}`,
      '',
      1,
      0,
      { token: token },
    )
    if (folhasFunc.length > 0) {
      folhaRecord = folhasFunc[0]
      papel = 'funcionario'
    }
  } catch (_) {}

  if (!folhaRecord) {
    try {
      const folhasGer = $app.findRecordsByFilter(
        'ponto_folhas',
        `assinatura_gerente_token = {:token}`,
        '',
        1,
        0,
        { token: token },
      )
      if (folhasGer.length > 0) {
        folhaRecord = folhasGer[0]
        papel = 'gerente'
      }
    } catch (_) {}
  }

  if (!folhaRecord) {
    return responderPonto(e, 404, { error: 'Link de assinatura inválido ou não encontrado.' })
  }

  // 2. Verificar expiração
  const expiraStr =
    papel === 'funcionario'
      ? folhaRecord.getString('assinatura_funcionario_token_expira')
      : folhaRecord.getString('assinatura_gerente_token_expira')

  let expirado = false
  if (expiraStr) {
    const expiraDate = new Date(expiraStr)
    if (expiraDate < new Date()) {
      expirado = true
    }
  }

  // 3. Buscar dados expandidos necessários: colaborador e loja
  let colaborador = null
  const colabId = folhaRecord.getString('colaborador_id')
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

      colaborador = {
        id: c.id,
        nome_completo: c.getString('nome_completo'),
        cpf: c.getString('cpf'),
        expand: {
          cargo_id: {
            id: cargoId,
            nome: cargoNome,
          },
        },
      }
    } catch (_) {}
  }

  let loja = null
  const lojaId = folhaRecord.getString('loja_atuante_id')
  if (lojaId) {
    try {
      const l = $app.findRecordById('lojas', lojaId)
      loja = {
        id: l.id,
        codigo: l.getString('codigo'),
        nome: l.getString('nome'),
        gerente: l.getString('gerente'),
      }
    } catch (_) {}
  }

  let conferidoPor = null
  const confId = folhaRecord.getString('conferido_por_id')
  if (confId) {
    try {
      const u = $app.findRecordById('users', confId)
      conferidoPor = { id: u.id, name: u.getString('name') }
    } catch (_) {}
  }

  let fechadoPor = null
  const fechId = folhaRecord.getString('fechado_por_id')
  if (fechId) {
    try {
      const u = $app.findRecordById('users', fechId)
      fechadoPor = { id: u.id, name: u.getString('name') }
    } catch (_) {}
  }

  // 4. Montar URLs absolutas das rubricas / imagens de assinatura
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

  const funcImgFile = folhaRecord.getString('assinatura_funcionario_imagem')
  const gerImgFile = folhaRecord.getString('assinatura_gerente_imagem')

  const relFuncImgUrl = funcImgFile
    ? `/api/files/ponto_folhas/${folhaRecord.id}/${funcImgFile}`
    : null
  const relGerImgUrl = gerImgFile ? `/api/files/ponto_folhas/${folhaRecord.id}/${gerImgFile}` : null

  const absFuncImgUrl = relFuncImgUrl
    ? baseUrl
      ? `${baseUrl}${relFuncImgUrl}`
      : relFuncImgUrl
    : null
  const absGerImgUrl = relGerImgUrl ? (baseUrl ? `${baseUrl}${relGerImgUrl}` : relGerImgUrl) : null

  // 5. Montar objeto da folha apenas com os campos necessários ao espelho
  const dadosFechamentoRaw = folhaRecord.get('dados_fechamento')
  let dadosFechamento = null
  if (dadosFechamentoRaw) {
    try {
      dadosFechamento =
        typeof dadosFechamentoRaw === 'string' ? JSON.parse(dadosFechamentoRaw) : dadosFechamentoRaw
    } catch (_) {
      dadosFechamento = dadosFechamentoRaw
    }
  }

  const folhaPayload = {
    id: folhaRecord.id,
    colaborador_id: colabId,
    loja_atuante_id: lojaId,
    competencia_ano: folhaRecord.getInt('competencia_ano'),
    competencia_mes: folhaRecord.getInt('competencia_mes'),
    periodo_inicio: folhaRecord.getString('periodo_inicio'),
    periodo_fim: folhaRecord.getString('periodo_fim'),
    titulo: folhaRecord.getString('titulo'),
    tipo_jornada: folhaRecord.getString('tipo_jornada'),
    status: folhaRecord.getString('status'),
    saldo_normal_minutos: folhaRecord.getInt('saldo_normal_minutos'),
    saldo_feriado_minutos: folhaRecord.getInt('saldo_feriado_minutos'),
    total_horas_trabalhadas_minutos: folhaRecord.getInt('total_horas_trabalhadas_minutos'),
    observacoes: folhaRecord.getString('observacoes'),
    conferido_por_id: confId,
    conferido_em: folhaRecord.getString('conferido_em'),
    saldo_inicial_normal_minutos: folhaRecord.getInt('saldo_inicial_normal_minutos'),
    saldo_inicial_feriado_minutos: folhaRecord.getInt('saldo_inicial_feriado_minutos'),
    saldo_repassado_normal_minutos: folhaRecord.getInt('saldo_repassado_normal_minutos'),
    saldo_repassado_feriado_minutos: folhaRecord.getInt('saldo_repassado_feriado_minutos'),
    saldo_pago_normal_minutos: folhaRecord.getInt('saldo_pago_normal_minutos'),
    saldo_pago_feriado_minutos: folhaRecord.getInt('saldo_pago_feriado_minutos'),
    fechado_por_id: fechId,
    fechado_em: folhaRecord.getString('fechado_em'),
    dados_fechamento: dadosFechamento,
    assinatura_funcionario_cpf: folhaRecord.getString('assinatura_funcionario_cpf'),
    assinatura_funcionario_nome: folhaRecord.getString('assinatura_funcionario_nome'),
    assinatura_funcionario_em: folhaRecord.getString('assinatura_funcionario_em'),
    assinatura_funcionario_imagem: funcImgFile,
    assinatura_funcionario_imagem_url: absFuncImgUrl,
    assinatura_gerente_cpf: folhaRecord.getString('assinatura_gerente_cpf'),
    assinatura_gerente_nome: folhaRecord.getString('assinatura_gerente_nome'),
    assinatura_gerente_em: folhaRecord.getString('assinatura_gerente_em'),
    assinatura_gerente_imagem: gerImgFile,
    assinatura_gerente_imagem_url: absGerImgUrl,
    expand: {
      colaborador_id: colaborador,
      loja_atuante_id: loja,
      conferido_por_id: conferidoPor,
      fechado_por_id: fechadoPor,
    },
  }

  // 6. Buscar os lançamentos diários da folha
  let lancamentos = []
  try {
    const lancRecords = $app.findRecordsByFilter(
      'ponto_lancamentos_diarios',
      `folha_id = {:folhaId}`,
      'data',
      100,
      0,
      { folhaId: folhaRecord.id },
    )

    for (let i = 0; i < lancRecords.length; i++) {
      const lr = lancRecords[i]
      let inconsistencias = []
      try {
        const rawInc = lr.get('inconsistencias')
        if (rawInc) {
          inconsistencias = typeof rawInc === 'string' ? JSON.parse(rawInc) : rawInc
        }
      } catch (_) {}

      lancamentos.push({
        id: lr.id,
        folha_id: lr.getString('folha_id'),
        data: lr.getString('data'),
        dia_semana: lr.getString('dia_semana'),
        dia_ordem: lr.getInt('dia_ordem'),
        eh_feriado: lr.getBool('eh_feriado'),
        nome_feriado: lr.getString('nome_feriado'),
        eh_folga: lr.getBool('eh_folga'),
        entrada: lr.getString('entrada'),
        intervalo1_saida: lr.getString('intervalo1_saida'),
        intervalo1_retorno: lr.getString('intervalo1_retorno'),
        intervalo2_saida: lr.getString('intervalo2_saida'),
        intervalo2_retorno: lr.getString('intervalo2_retorno'),
        saida: lr.getString('saida'),
        horas_trabalhadas_minutos: lr.getInt('horas_trabalhadas_minutos'),
        jornada_prevista_minutos: lr.getInt('jornada_prevista_minutos'),
        credito_minutos: lr.getInt('credito_minutos'),
        debito_minutos: lr.getInt('debito_minutos'),
        saldo_dia_minutos: lr.getInt('saldo_dia_minutos'),
        banco_tipo: lr.getString('banco_tipo'),
        inconsistencias: inconsistencias,
        justificativa: lr.getString('justificativa'),
      })
    }
  } catch (_) {}

  return responderPonto(e, 200, {
    folha: folhaPayload,
    lancamentos: lancamentos,
    papel: papel,
    expirado: expirado,
  })
})

routerAdd('POST', '/backend/v1/ponto/assinatura/{token}', (e) => {
  // Helper local de resposta com CORS (o JSVM do PocketBase não permite
  // referenciar declarações top-level dentro de callbacks)
  const responderPonto = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    ev.response.header().set('Access-Control-Max-Age', '86400')
    return ev.json(status, corpo)
  }

  const token = (e.request.pathValue('token') || '').trim()

  if (!token) {
    return responderPonto(e, 400, { error: 'Token de assinatura não fornecido.' })
  }

  let body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (_) {
    try {
      body = e.request.json()
    } catch (_) {}
  }

  const cpfDigitado = (body.cpfDigitado || body.cpf || '').toString().trim()
  const nomeDigitado = (body.nomeDigitado || body.nome || '').toString().trim()
  const imagemBase64 = (body.imagem_base64 || body.imagemBase64 || '').toString().trim()

  const cpfLimpo = cpfDigitado.replace(/\D/g, '')
  if (cpfLimpo.length !== 11) {
    return responderPonto(e, 400, { error: 'CPF deve conter 11 dígitos numéricos.' })
  }

  // 1. Localizar a folha pelo token
  let folhaRecord = null
  let papel = 'funcionario'

  try {
    const folhasFunc = $app.findRecordsByFilter(
      'ponto_folhas',
      `assinatura_funcionario_token = {:token}`,
      '',
      1,
      0,
      { token: token },
    )
    if (folhasFunc.length > 0) {
      folhaRecord = folhasFunc[0]
      papel = 'funcionario'
    }
  } catch (_) {}

  if (!folhaRecord) {
    try {
      const folhasGer = $app.findRecordsByFilter(
        'ponto_folhas',
        `assinatura_gerente_token = {:token}`,
        '',
        1,
        0,
        { token: token },
      )
      if (folhasGer.length > 0) {
        folhaRecord = folhasGer[0]
        papel = 'gerente'
      }
    } catch (_) {}
  }

  if (!folhaRecord) {
    return responderPonto(e, 404, { error: 'Link de assinatura inválido ou não encontrado.' })
  }

  // 2. Validar expiração
  const expiraStr =
    papel === 'funcionario'
      ? folhaRecord.getString('assinatura_funcionario_token_expira')
      : folhaRecord.getString('assinatura_gerente_token_expira')

  if (expiraStr) {
    const expiraDate = new Date(expiraStr)
    if (expiraDate < new Date()) {
      return responderPonto(e, 410, {
        error: 'Este link seguro de assinatura expirou. Solicite um novo link ao RH.',
      })
    }
  }

  // 3. Validar CPF contra o cadastro oficial
  const colabId = folhaRecord.getString('colaborador_id')
  let colabRecord = null
  if (colabId) {
    try {
      colabRecord = $app.findRecordById('colaboradores', colabId)
    } catch (_) {}
  }

  const lojaId = folhaRecord.getString('loja_atuante_id')
  let lojaRecord = null
  if (lojaId) {
    try {
      lojaRecord = $app.findRecordById('lojas', lojaId)
    } catch (_) {}
  }

  const cpfFormatado = `${cpfLimpo.slice(0, 3)}.${cpfLimpo.slice(3, 6)}.${cpfLimpo.slice(6, 9)}-${cpfLimpo.slice(9, 11)}`

  if (papel === 'funcionario') {
    const cpfCadastrado = colabRecord ? (colabRecord.getString('cpf') || '').replace(/\D/g, '') : ''
    if (cpfCadastrado && cpfCadastrado !== cpfLimpo) {
      return responderPonto(e, 400, {
        error: 'O CPF digitado não coincide com o CPF do colaborador cadastrado.',
      })
    }
  }

  const agoraIso = new Date().toISOString()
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

  // 4. Salvar imagem base64 se fornecida.
  // ATENÇÃO: $security.base64Decode NÃO existe nesta versão do JSVM do PocketBase
  // (erro "Object has no member base64Decode" engolido pelo try/catch — a rubrica
  // era descartada). Usamos decodificador Base64 puro em JavaScript, declarado
  // DENTRO do callback (declarações top-level de hooks/*.js não são visíveis
  // dentro de callbacks routerAdd — dá ReferenceError em runtime).
  let arquivoSalvoNome = ''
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
        throw new Error('Base64 da rubrica vazio.')
      }
      const bytes = decodificadorBase64(base64Data)
      if (!bytes || bytes.length === 0) {
        throw new Error('Decodificação resultou em zero bytes.')
      }
      const file = $filesystem.fileFromBytes(bytes, `rubrica_${papel}_${folhaRecord.id}.png`)
      if (papel === 'funcionario') {
        folhaRecord.set('assinatura_funcionario_imagem', file)
      } else {
        folhaRecord.set('assinatura_gerente_imagem', file)
      }
      arquivoSalvoNome = `rubrica_${papel}_${folhaRecord.id}.png`
      console.log(
        `Rubrica de ${papel} da folha ${folhaRecord.id} decodificada e anexada (${bytes.length} bytes).`,
      )
    } catch (errImg) {
      console.error(`Falha ao decodificar rubrica base64 de ${papel}:`, errImg)
    }
  }

  // 5. Gravar os dados de assinatura na folha
  if (papel === 'funcionario') {
    folhaRecord.set('assinatura_funcionario_cpf', cpfFormatado)
    folhaRecord.set(
      'assinatura_funcionario_nome',
      nomeDigitado || (colabRecord ? colabRecord.getString('nome_completo') : 'Funcionário'),
    )
    folhaRecord.set('assinatura_funcionario_em', agoraIso)
    folhaRecord.set('assinatura_funcionario_ip', clientIp)
  } else {
    folhaRecord.set('assinatura_gerente_cpf', cpfFormatado)
    folhaRecord.set(
      'assinatura_gerente_nome',
      nomeDigitado || (lojaRecord ? lojaRecord.getString('gerente') : 'Gerente Responsável'),
    )
    folhaRecord.set('assinatura_gerente_em', agoraIso)
    folhaRecord.set('assinatura_gerente_ip', clientIp)
  }

  // 6. Verificar se ambas assinaturas estão presentes -> migrar para 'Fechada'
  const temAssinaturaFuncionario =
    papel === 'funcionario' ? true : Boolean(folhaRecord.getString('assinatura_funcionario_cpf'))
  const temAssinaturaGerente =
    papel === 'gerente' ? true : Boolean(folhaRecord.getString('assinatura_gerente_cpf'))

  if (temAssinaturaFuncionario && temAssinaturaGerente) {
    // Quando funcionário e gerente assinam, a folha fica 'Fechada'
    folhaRecord.set('status', 'Fechada')
  }

  $app.save(folhaRecord)

  // 7. Gravar log na collection auditoria
  try {
    const auditCol = $app.findCollectionByNameOrId('auditoria')
    const audit = new Record(auditCol)
    let systemUserId = e.auth?.id || ''
    if (!systemUserId) {
      try {
        const uRecs = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
        if (uRecs.length > 0) {
          systemUserId = uRecs[0].id
        }
      } catch (_) {}
    }

    audit.set('usuario_id', systemUserId)
    audit.set('entidade', 'ponto_folhas')
    audit.set('registro_id', folhaRecord.id)
    audit.set('campo', `ASSINATURA ELETRÔNICA SIMPLES (${papel.toUpperCase()})`)
    audit.set('valor_anterior', '')
    audit.set(
      'valor_novo',
      JSON.stringify({
        papel: papel,
        cpf: cpfFormatado,
        nome:
          papel === 'funcionario'
            ? folhaRecord.getString('assinatura_funcionario_nome')
            : folhaRecord.getString('assinatura_gerente_nome'),
        em: agoraIso,
        ip: clientIp,
        via_token: true,
        tem_rubrica: Boolean(
          papel === 'funcionario'
            ? folhaRecord.getString('assinatura_funcionario_imagem')
            : folhaRecord.getString('assinatura_gerente_imagem'),
        ),
        status_resultante: folhaRecord.getString('status'),
      }),
    )
    audit.set(
      'justificativa',
      `Assinatura eletrônica com rubrica manuscrita conforme Portaria MTP 671/2021 realizada via token por ${papel} (CPF: ${cpfFormatado}) em ${agoraIso}.`,
    )
    $app.save(audit)
  } catch (errAudit) {
    console.log('Falha na auditoria da assinatura por token:', errAudit)
  }

  // 8. Determinar base URL para links de arquivos retornados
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

  const funcImgFile = folhaRecord.getString('assinatura_funcionario_imagem')
  const gerImgFile = folhaRecord.getString('assinatura_gerente_imagem')

  const relFuncImgUrl = funcImgFile
    ? `/api/files/ponto_folhas/${folhaRecord.id}/${funcImgFile}`
    : null
  const relGerImgUrl = gerImgFile ? `/api/files/ponto_folhas/${folhaRecord.id}/${gerImgFile}` : null

  const absFuncImgUrl = relFuncImgUrl
    ? baseUrl
      ? `${baseUrl}${relFuncImgUrl}`
      : relFuncImgUrl
    : null
  const absGerImgUrl = relGerImgUrl ? (baseUrl ? `${baseUrl}${relGerImgUrl}` : relGerImgUrl) : null

  // 9. Retornar folha atualizada com expand
  let cargoNome = ''
  if (colabRecord) {
    const cargoId = colabRecord.getString('cargo_id')
    if (cargoId) {
      try {
        const cargoRec = $app.findRecordById('cargos', cargoId)
        cargoNome = cargoRec.getString('nome')
      } catch (_) {}
    }
  }

  const colaboradorExpand = colabRecord
    ? {
        id: colabRecord.id,
        nome_completo: colabRecord.getString('nome_completo'),
        cpf: colabRecord.getString('cpf'),
        expand: {
          cargo_id: {
            id: colabRecord.getString('cargo_id'),
            nome: cargoNome,
          },
        },
      }
    : null

  const lojaExpand = lojaRecord
    ? {
        id: lojaRecord.id,
        codigo: lojaRecord.getString('codigo'),
        nome: lojaRecord.getString('nome'),
        gerente: lojaRecord.getString('gerente'),
      }
    : null

  const dadosFechamentoRaw = folhaRecord.get('dados_fechamento')
  let dadosFechamento = null
  if (dadosFechamentoRaw) {
    try {
      dadosFechamento =
        typeof dadosFechamentoRaw === 'string' ? JSON.parse(dadosFechamentoRaw) : dadosFechamentoRaw
    } catch (_) {
      dadosFechamento = dadosFechamentoRaw
    }
  }

  return responderPonto(e, 200, {
    success: true,
    message: 'Assinatura eletrônica registrada com sucesso!',
    folha: {
      id: folhaRecord.id,
      colaborador_id: folhaRecord.getString('colaborador_id'),
      loja_atuante_id: folhaRecord.getString('loja_atuante_id'),
      competencia_ano: folhaRecord.getInt('competencia_ano'),
      competencia_mes: folhaRecord.getInt('competencia_mes'),
      periodo_inicio: folhaRecord.getString('periodo_inicio'),
      periodo_fim: folhaRecord.getString('periodo_fim'),
      titulo: folhaRecord.getString('titulo'),
      tipo_jornada: folhaRecord.getString('tipo_jornada'),
      status: folhaRecord.getString('status'),
      saldo_normal_minutos: folhaRecord.getInt('saldo_normal_minutos'),
      saldo_feriado_minutos: folhaRecord.getInt('saldo_feriado_minutos'),
      total_horas_trabalhadas_minutos: folhaRecord.getInt('total_horas_trabalhadas_minutos'),
      observacoes: folhaRecord.getString('observacoes'),
      conferido_por_id: folhaRecord.getString('conferido_por_id'),
      conferido_em: folhaRecord.getString('conferido_em'),
      saldo_inicial_normal_minutos: folhaRecord.getInt('saldo_inicial_normal_minutos'),
      saldo_inicial_feriado_minutos: folhaRecord.getInt('saldo_inicial_feriado_minutos'),
      saldo_repassado_normal_minutos: folhaRecord.getInt('saldo_repassado_normal_minutos'),
      saldo_repassado_feriado_minutos: folhaRecord.getInt('saldo_repassado_feriado_minutos'),
      saldo_pago_normal_minutos: folhaRecord.getInt('saldo_pago_normal_minutos'),
      saldo_pago_feriado_minutos: folhaRecord.getInt('saldo_pago_feriado_minutos'),
      fechado_por_id: folhaRecord.getString('fechado_por_id'),
      fechado_em: folhaRecord.getString('fechado_em'),
      dados_fechamento: dadosFechamento,
      assinatura_funcionario_cpf: folhaRecord.getString('assinatura_funcionario_cpf'),
      assinatura_funcionario_nome: folhaRecord.getString('assinatura_funcionario_nome'),
      assinatura_funcionario_em: folhaRecord.getString('assinatura_funcionario_em'),
      assinatura_funcionario_imagem: funcImgFile,
      assinatura_funcionario_imagem_url: absFuncImgUrl,
      assinatura_gerente_cpf: folhaRecord.getString('assinatura_gerente_cpf'),
      assinatura_gerente_nome: folhaRecord.getString('assinatura_gerente_nome'),
      assinatura_gerente_em: folhaRecord.getString('assinatura_gerente_em'),
      assinatura_gerente_imagem: gerImgFile,
      assinatura_gerente_imagem_url: absGerImgUrl,
      expand: {
        colaborador_id: colaboradorExpand,
        loja_atuante_id: lojaExpand,
      },
    },
  })
})
