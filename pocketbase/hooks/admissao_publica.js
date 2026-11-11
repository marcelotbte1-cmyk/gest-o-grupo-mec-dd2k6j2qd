// Endpoint público para consulta e submissão de Pré-Cadastro / Admissão pelo candidato
// Rota GET /backend/v1/admissao/info: retorna lojas e cargos para preenchimento dos selects, e dados da loja do token
// Rota POST /backend/v1/admissao/submeter: validação de CPF único, capitalização, criação de colaborador com situação 'Pré-cadastro pendente de aprovação' e notificação para o RH
//
// CORS: rotas custom /backend/v1/* NÃO recebem os cabeçalhos CORS automáticos do PocketBase
// (que só cobrem /api/*). O frontend público roda em origem diferente (*.goskip.app), então o
// navegador faz preflight OPTIONS e bloqueia o fetch sem Access-Control-Allow-*. Aqui tratamos
// OPTIONS manualmente e anexamos os cabeçalhos em TODA resposta das rotas de admissão.

const preflightAdmissaoInline = (e) => {
  const origem = e.request.header.get('Origin') || ''
  const origemPermitida = origem || '*'
  e.response.header().set('Access-Control-Allow-Origin', origemPermitida)
  e.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  e.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
  e.response.header().set('Access-Control-Max-Age', '86400')
  return e.noContent(204)
}

routerAdd('OPTIONS', '/backend/v1/admissao/catalogo', preflightAdmissaoInline)
routerAdd('OPTIONS', '/backend/v1/admissao/info', preflightAdmissaoInline)
routerAdd('OPTIONS', '/backend/v1/admissao/submeter', preflightAdmissaoInline)

const obterCatalogoAdmissao = (e) => {
  // Helper local de resposta com CORS (declarado dentro do callback: o JSVM do
  // PocketBase não permite referenciar declarações top-level dentro de callbacks)
  const responderAdmissao = (ev, status, corpo) => {
    ev.response.header().set('Access-Control-Allow-Origin', '*')
    ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    ev.response.header().set('Access-Control-Max-Age', '86400')
    return ev.json(status, corpo)
  }

  const token = (e.requestInfo().query.token || '').toString().trim()

  const resolverLojaPorToken = (token) => {
    if (!token) return null
    const tokenLimpo = token.toString().trim()
    if (!tokenLimpo) return null

    // 1. Buscar loja por token_admissao
    try {
      const lj = $app.findFirstRecordByFilter('lojas', `token_admissao = {:token}`, {
        token: tokenLimpo,
      })
      if (lj) return lj
    } catch (_) {}

    // 2. Buscar por id direto
    try {
      const lj = $app.findRecordById('lojas', tokenLimpo)
      if (lj) return lj
    } catch (_) {}

    // 3. Buscar por configuracoes_loja (chave = 'token_admissao' && valor = token)
    try {
      const cfg = $app.findFirstRecordByFilter(
        'configuracoes_loja',
        `chave = 'token_admissao' && valor = {:token}`,
        { token: tokenLimpo },
      )
      if (cfg) {
        const cfgLojaId = cfg.getString('loja_id')
        if (cfgLojaId) {
          const lj = $app.findRecordById('lojas', cfgLojaId)
          if (lj) return lj
        }
      }
    } catch (_) {}

    // 4. Fallback: comparar código normalizado
    try {
      const todasLojas = $app.findRecordsByFilter('lojas', '1 = 1', 'codigo', 100, 0)
      for (let idx = 0; idx < todasLojas.length; idx++) {
        const lj = todasLojas[idx]
        const codLimpo = (lj.getString('codigo') || '').toLowerCase().replace(/[^a-z0-9]/g, '')
        const tokenGerado = codLimpo ? `${codLimpo}-${lj.id.substring(0, 4)}` : lj.id
        if (tokenGerado.toLowerCase() === tokenLimpo.toLowerCase() || lj.id === tokenLimpo) {
          return lj
        }
      }
    } catch (_) {}

    return null
  }

  let lojaSelecionada = null
  if (token) {
    const l = resolverLojaPorToken(token)
    if (l) {
      lojaSelecionada = {
        id: l.id,
        codigo: l.getString('codigo'),
        nome: l.getString('nome'),
        cidade: l.getString('cidade'),
      }
    }
  }

  // Lista pública de lojas: estritamente campos não sensíveis (id, codigo, nome, cidade)
  let lojas = []
  try {
    const records = $app.findRecordsByFilter('lojas', '1 = 1', 'codigo', 200, 0)
    for (let i = 0; i < records.length; i++) {
      const r = records[i]
      lojas.push({
        id: r.id,
        codigo: r.getString('codigo'),
        nome: r.getString('nome'),
        cidade: r.getString('cidade'),
      })
    }
  } catch (errLojas) {
    console.log('Erro ao carregar lojas em admissaoCatalogo:', errLojas)
  }

  // Lista pública de cargos ativos (id, nome)
  let cargos = []
  try {
    const cRecords = $app.findRecordsByFilter('cargos', 'ativo = true', 'nome', 200, 0)
    for (let i = 0; i < cRecords.length; i++) {
      const cr = cRecords[i]
      cargos.push({
        id: cr.id,
        nome: cr.getString('nome'),
      })
    }
  } catch (errCargos) {
    console.log('Erro ao carregar cargos em admissaoCatalogo:', errCargos)
  }

  return responderAdmissao(e, 200, {
    success: true,
    lojaSelecionada: lojaSelecionada,
    lojas: lojas,
    cargos: cargos,
  })
}

// Rota oficial solicitada na tarefa
routerAdd('GET', '/backend/v1/admissao/catalogo', obterCatalogoAdmissao)

// Alias mantido para compatibilidade com chamadas existentes
routerAdd('GET', '/backend/v1/admissao/info', obterCatalogoAdmissao)

routerAdd('POST', '/backend/v1/admissao/submeter', (e) => {
  // Helper local de resposta com CORS (declarado dentro do callback: o JSVM do
  // PocketBase não permite referenciar declarações top-level dentro de callbacks)
  const responderAdmissao = (_ev, status, corpo) => {
    _ev.response.header().set('Access-Control-Allow-Origin', '*')
    _ev.response.header().set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    _ev.response.header().set('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept')
    _ev.response.header().set('Access-Control-Max-Age', '86400')
    return _ev.json(status, corpo)
  }

  const data = e.requestInfo().body || {}

  // Resolver a loja: primeiro pelo token recebido no body, depois pelo loja_id explícito
  const tokenRaw = (data.token || data.token_admissao || '').toString().trim()
  const lojaIdRaw = (data.loja_id || data.loja_atuante_id || '').toString().trim()
  let lojaFinalRecord = null

  if (tokenRaw) {
    // 1. Buscar loja por token_admissao
    try {
      lojaFinalRecord = $app.findFirstRecordByFilter('lojas', `token_admissao = {:token}`, {
        token: tokenRaw,
      })
    } catch (_) {}

    // 2. Fallback: buscar loja por id = token
    if (!lojaFinalRecord) {
      try {
        lojaFinalRecord = $app.findRecordById('lojas', tokenRaw)
      } catch (_) {}
    }

    // 3. Fallback: buscar por configuracoes_loja (chave = 'token_admissao' && valor = token)
    if (!lojaFinalRecord) {
      try {
        const cfg = $app.findFirstRecordByFilter(
          'configuracoes_loja',
          `chave = 'token_admissao' && valor = {:token}`,
          { token: tokenRaw },
        )
        if (cfg) {
          const cfgLojaId = cfg.getString('loja_id')
          if (cfgLojaId) {
            lojaFinalRecord = $app.findRecordById('lojas', cfgLojaId)
          }
        }
      } catch (_) {}
    }

    // 4. Fallback: buscar lojas e comparar código normalizado
    if (!lojaFinalRecord) {
      try {
        const todasLojas = $app.findRecordsByFilter('lojas', '1 = 1', '', 100, 0)
        for (let idx = 0; idx < todasLojas.length; idx++) {
          const lj = todasLojas[idx]
          const codLimpo = (lj.getString('codigo') || '').toLowerCase().replace(/[^a-z0-9]/g, '')
          const tokenGerado = codLimpo ? `${codLimpo}-${lj.id.substring(0, 4)}` : lj.id
          if (tokenGerado.toLowerCase() === tokenRaw.toLowerCase() || lj.id === tokenRaw) {
            lojaFinalRecord = lj
            break
          }
        }
      } catch (_) {}
    }
  }

  // Se não foi identificado pelo token mas foi enviado loja_id válido (ex: link genérico /admissao)
  if (!lojaFinalRecord && lojaIdRaw) {
    try {
      lojaFinalRecord = $app.findRecordById('lojas', lojaIdRaw)
    } catch (_) {}
  }

  // Nunca gravar pré-cadastro sem loja
  if (!lojaFinalRecord) {
    return responderAdmissao(e, 400, {
      error: 'Loja pretendida não identificada. Selecione a unidade onde deseja trabalhar.',
    })
  }

  const lojaFinalId = lojaFinalRecord.id

  // Validações essenciais
  const nomeCompletoRaw = (data.nome_completo || '').toString().trim()
  const cpfRaw = (data.cpf || '').toString().trim()
  const cargoId = (data.cargo_id || '').toString().trim()

  if (!nomeCompletoRaw) {
    return responderAdmissao(e, 400, { error: 'Nome completo é obrigatório.' })
  }
  if (!cpfRaw) {
    return responderAdmissao(e, 400, { error: 'CPF é obrigatório.' })
  }

  // Normalização do CPF: apenas dígitos
  const cpfDigits = cpfRaw.replace(/\D/g, '')
  if (cpfDigits.length !== 11) {
    return responderAdmissao(e, 400, { error: 'CPF inválido. Deve conter 11 dígitos numéricos.' })
  }

  // Validação algorítmica de CPF (dígitos verificadores)
  if (/^(\d)\1{10}$/.test(cpfDigits)) {
    return responderAdmissao(e, 400, { error: 'CPF inválido.' })
  }
  let soma = 0
  for (let i = 0; i < 9; i++) {
    soma += parseInt(cpfDigits.charAt(i), 10) * (10 - i)
  }
  let resto = (soma * 10) % 11
  if (resto === 10 || resto === 11) resto = 0
  if (resto !== parseInt(cpfDigits.charAt(9), 10)) {
    return responderAdmissao(e, 400, { error: 'CPF informado é inválido.' })
  }

  soma = 0
  for (let i = 0; i < 10; i++) {
    soma += parseInt(cpfDigits.charAt(i), 10) * (11 - i)
  }
  resto = (soma * 10) % 11
  if (resto === 10 || resto === 11) resto = 0
  if (resto !== parseInt(cpfDigits.charAt(10), 10)) {
    return responderAdmissao(e, 400, { error: 'CPF informado é inválido.' })
  }

  // Reconciliação por CPF normalizado:
  // Se já existir registro com situação 'Pré-cadastro pendente de aprovação', atualizar o registro existente em vez de duplicar.
  // Se o CPF existir em cadastro Ativo, Inativo ou outro, avisar que já possui cadastro.
  let colabPendenteExistente = null
  try {
    const todosColabs = $app.findRecordsByFilter('colaboradores', '1 = 1', '-created', 1000, 0)
    for (let i = 0; i < todosColabs.length; i++) {
      const c = todosColabs[i]
      const cDigits = (c.getString('cpf') || '').replace(/\D/g, '')
      if (cDigits === cpfDigits) {
        const sit = c.getString('situacao')
        if (sit === 'Pré-cadastro pendente de aprovação') {
          if (!colabPendenteExistente) {
            colabPendenteExistente = c
          }
        } else {
          return responderAdmissao(e, 400, {
            error:
              'O CPF informado já possui cadastro no sistema (' +
              c.getString('nome_completo') +
              ' — Situação: ' +
              sit +
              '). Por favor, entre em contato diretamente com o setor de RH.',
            jaExiste: true,
            colaboradorNome: c.getString('nome_completo'),
          })
        }
      }
    }
  } catch (err) {
    // Continua se falhar o loop geral
  }

  // Capitalização de nomes e termos
  // Conectivos: de, da, do, dos, das, e
  const capitalizar = (str) => {
    if (!str) return ''
    const conectivos = { de: true, da: true, do: true, dos: true, das: true, e: true }
    const palavras = str.toString().trim().split(/\s+/)
    return palavras
      .map((p, idx) => {
        const lower = p.toLowerCase()
        if (idx > 0 && conectivos[lower]) return lower
        if (/^[0-9]+$/.test(p)) return p
        return lower.charAt(0).toUpperCase() + lower.slice(1)
      })
      .join(' ')
  }

  const nomeFormatado = capitalizar(nomeCompletoRaw)
  const nomeMaeFormatado = capitalizar(data.nome_mae || '')
  const cidadeFormatada = capitalizar(data.cidade || '')
  const bairroFormatado = capitalizar(data.bairro || '')
  const contatoEmergenciaFormatado = capitalizar(data.contato_emergencia || '')

  // Limpeza de telefone e CEP (apenas números / limpo)
  const celularLimpo = (data.celular || '').toString().replace(/\D/g, '')
  const cepLimpo = (data.cep || '').toString().replace(/\D/g, '')
  const cpfFormatadoBanco = `${cpfDigits.slice(0, 3)}.${cpfDigits.slice(3, 6)}.${cpfDigits.slice(6, 9)}-${cpfDigits.slice(9, 11)}`

  // Estado civil: valores aceitos
  const estadosCivisValidos = [
    'Solteiro(a)',
    'Casado(a)',
    'Divorciado(a)',
    'Viúvo(a)',
    'União Estável',
    'Outro',
  ]
  let estadoCivilFinal = (data.estado_civil || '').toString().trim()
  if (estadoCivilFinal && !estadosCivisValidos.includes(estadoCivilFinal)) {
    // Normalizar aproximação
    const ecLower = estadoCivilFinal.toLowerCase()
    if (ecLower.indexOf('solteir') >= 0) estadoCivilFinal = 'Solteiro(a)'
    else if (ecLower.indexOf('casad') >= 0) estadoCivilFinal = 'Casado(a)'
    else if (ecLower.indexOf('divorc') >= 0) estadoCivilFinal = 'Divorciado(a)'
    else if (ecLower.indexOf('viuv') >= 0 || ecLower.indexOf('viúv') >= 0)
      estadoCivilFinal = 'Viúvo(a)'
    else if (ecLower.indexOf('uniao') >= 0 || ecLower.indexOf('estavel') >= 0)
      estadoCivilFinal = 'União Estável'
    else estadoCivilFinal = 'Outro'
  }

  // Criar ou atualizar registro na coleção 'colaboradores' com situação 'Pré-cadastro pendente de aprovação'
  const colabCol = $app.findCollectionByNameOrId('colaboradores')
  const record = colabPendenteExistente || new Record(colabCol)

  record.set('nome_completo', nomeFormatado)
  record.set('situacao', 'Pré-cadastro pendente de aprovação')
  record.set('cpf', cpfFormatadoBanco)
  if (data.rg) record.set('rg', data.rg.toString().trim())
  if (data.ctps_numero) record.set('ctps_numero', data.ctps_numero.toString().trim())
  if (data.ctps_serie) record.set('ctps_serie', data.ctps_serie.toString().trim())
  if (data.ctps) record.set('ctps', data.ctps.toString().trim())
  if (data.pis) record.set('pis', data.pis.toString().trim())
  if (data.data_nascimento) record.set('data_nascimento', data.data_nascimento.toString().trim())
  if (data.nacionalidade) record.set('nacionalidade', capitalizar(data.nacionalidade))
  if (estadoCivilFinal) record.set('estado_civil', estadoCivilFinal)
  if (nomeMaeFormatado) record.set('nome_mae', nomeMaeFormatado)
  record.set('possui_filhos', Boolean(data.possui_filhos))
  record.set('qtd_filhos', Number(data.qtd_filhos) || 0)
  if (celularLimpo) record.set('celular', celularLimpo)
  if (data.email) record.set('email', data.email.toString().trim().toLowerCase())
  if (contatoEmergenciaFormatado) record.set('contato_emergencia', contatoEmergenciaFormatado)
  if (data.endereco) record.set('endereco', capitalizar(data.endereco.toString().trim()))
  if (data.endereco_numero) record.set('endereco_numero', data.endereco_numero.toString().trim())
  if (data.complemento) record.set('complemento', data.complemento.toString().trim())
  if (bairroFormatado) record.set('bairro', bairroFormatado)
  if (cepLimpo) record.set('cep', cepLimpo)
  if (cidadeFormatada) record.set('cidade', cidadeFormatada)
  if (cargoId) record.set('cargo_id', cargoId)
  // Usar a loja identificada para loja_atuante_id e loja_registro_id
  record.set('loja_atuante_id', lojaFinalId)
  record.set('loja_registro_id', lojaFinalId)

  $app.save(record)

  // Auditoria obrigatória com usuario_id (relation users)
  try {
    const auditoriaCol = $app.findCollectionByNameOrId('auditoria')
    let userAdmin = null
    try {
      userAdmin = $app.findFirstRecordByFilter('users', '1 = 1')
    } catch (_) {}

    if (userAdmin && auditoriaCol) {
      const audRec = new Record(auditoriaCol)
      audRec.set('usuario_id', userAdmin.id)
      audRec.set('entidade', 'colaboradores')
      audRec.set('registro_id', record.id)
      audRec.set('campo', colabPendenteExistente ? 'EDITAR COLABORADORES' : 'CRIAR COLABORADORES')
      audRec.set(
        'justificativa',
        colabPendenteExistente
          ? 'Reenvio de pré-cadastro público de admissão (mesmo CPF pendente - dados atualizados)'
          : 'Envio de pré-cadastro público de admissão',
      )
      $app.save(audRec)
    }
  } catch (errAud) {
    console.log('Aviso ao registrar auditoria em admissao_publica:', errAud)
  }

  // Criar ou atualizar vínculo em usuarios_lojas logo após salvar o colaborador
  try {
    const usuariosLojasCol = $app.findCollectionByNameOrId('usuarios_lojas')
    let vinculo = null
    try {
      vinculo = $app.findFirstRecordByFilter('usuarios_lojas', `usuario = {:usrId}`, {
        usrId: record.id,
      })
    } catch (_) {}

    if (!vinculo) {
      vinculo = new Record(usuariosLojasCol)
      vinculo.set('usuario', record.id)
    }
    vinculo.set('loja_id', lojaFinalId)
    vinculo.set('perfil', 'Colaborador')
    vinculo.set('loja_principal', true)
    vinculo.set('ativo', true)
    $app.save(vinculo)
  } catch (errVinculo) {
    console.log(
      'Aviso ao criar/atualizar vínculo em usuarios_lojas para admissão pública:',
      errVinculo,
    )
  }

  // Notificação no sistema para o RH
  try {
    const notifCol = $app.findCollectionByNameOrId('notificacoes')
    const notif = new Record(notifCol)
    notif.set(
      'titulo',
      colabPendenteExistente
        ? 'Pré-Cadastro de Admissão Atualizado'
        : 'Novo Pré-Cadastro de Admissão',
    )
    notif.set(
      'descricao',
      colabPendenteExistente
        ? `O candidato ${nomeFormatado} reenviou seus dados de admissão com novas informações. Aguarda conferência do RH.`
        : `O candidato ${nomeFormatado} concluiu o formulário de admissão pelo link público. Aguarda conferência e aprovação do RH.`,
    )
    notif.set('perfil_alvo', 'Administrador,RH,Gerente')
    notif.set('lida', false)
    notif.set('link', '/rh/colaboradores?aba=pendentes')
    $app.save(notif)
  } catch (errNotif) {
    console.log('Erro ao salvar notificacao de pre-cadastro:', errNotif)
  }

  return responderAdmissao(e, colabPendenteExistente ? 200 : 201, {
    success: true,
    message: colabPendenteExistente
      ? 'Pré-cadastro existente atualizado com sucesso!'
      : 'Pré-cadastro realizado com sucesso!',
    id: record.id,
    nome: nomeFormatado,
    situacao: 'Pré-cadastro pendente de aprovação',
  })
})
