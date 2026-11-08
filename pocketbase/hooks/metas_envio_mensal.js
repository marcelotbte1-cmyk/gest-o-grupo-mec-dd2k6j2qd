// Endpoint e Cron para Envio Automático Mensal e Manual das Metas Diárias por E-mail (via Gmail do Owner)
// e registro de acompanhamento na coleção metas_envios_logs + auditoria.

// Endpoint HTTP para disparo do envio de metas (tanto lote quanto loja individual)
routerAdd('POST', '/backend/v1/metas/enviar-emails', (e) => {
  const auth = e.auth
  if (!auth) {
    return e.json(401, { error: 'Autenticação necessária para envio de metas.' })
  }

  const perfil = auth.get('perfil') || ''
  if (perfil !== 'Administrador' && perfil !== 'Financeiro') {
    return e.json(403, {
      error: 'Apenas Administrador e Financeiro podem disparar envios de metas.',
    })
  }

  let body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (_) {}

  const competencia = (body.competencia || '').toString().trim()
  if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) {
    return e.json(400, { error: 'Competência inválida. Formato esperado: YYYY-MM.' })
  }

  const lojaIdEspecifica = body.loja_id ? body.loja_id.toString().trim() : null
  const base64XlsxPreGerado = body.base64_xlsx ? body.base64_xlsx.toString() : null
  const nomeArquivoPreGerado = body.nome_arquivo ? body.nome_arquivo.toString().trim() : null
  const usuarioNome = auth.get('nome') || auth.get('email') || 'Administrador'

  const disparadoPor = lojaIdEspecifica
    ? `Disparo Manual: ${usuarioNome} (Loja Individual)`
    : `Disparo Manual: ${usuarioNome} (Todas as Lojas)`

  const logsCol = $app.findCollectionByNameOrId('metas_envios_logs')
  const auditoriaCol = $app.findCollectionByNameOrId('auditoria')

  let adminUsuarioId = auth.id

  let lojas = []
  if (lojaIdEspecifica) {
    try {
      const l = $app.findRecordById('lojas', lojaIdEspecifica)
      if (l) lojas = [l]
    } catch (eLoja) {
      console.error(`[METAS_ENVIO] Loja ${lojaIdEspecifica} não encontrada:`, eLoja)
    }
  } else {
    try {
      lojas = $app.findRecordsByFilter('lojas', '', 'codigo', 100, 0)
    } catch (eLojas) {
      console.error('[METAS_ENVIO] Erro ao listar lojas:', eLojas)
    }
  }

  const resultados = []
  const agoraIso = new Date().toISOString()
  const partesComp = competencia.split('-')
  const anoStr = partesComp[0]
  const mesStr = partesComp[1]
  const compFormatada = `${mesStr}/${anoStr}`

  for (let i = 0; i < lojas.length; i++) {
    const loja = lojas[i]
    const lojaId = loja.id
    const lojaNome = (loja.get('nome') || '').toString().trim()
    const lojaCodigo = (loja.get('codigo') || '').toString().trim()
    const emailEnvioMetasRaw = (loja.get('email_envio_metas') || '').toString().trim()

    const emails = emailEnvioMetasRaw
      .split(/[,;]+/)
      .map((em) => em.trim())
      .filter((em) => em.length > 0 && em.includes('@'))

    const itemResultado = {
      loja_id: lojaId,
      loja_nome: lojaNome,
      loja_codigo: lojaCodigo,
      destinatarios: emails.join(', '),
      status: 'sem_email',
      mensagem: '',
    }

    if (emails.length === 0) {
      itemResultado.status = 'sem_email'
      itemResultado.mensagem = 'Loja sem e-mail cadastrado para envio de metas.'

      try {
        const logRec = new Record(logsCol)
        logRec.set('competencia', competencia)
        logRec.set('loja_id', lojaId)
        logRec.set('loja_nome', lojaNome)
        logRec.set('loja_codigo', lojaCodigo)
        logRec.set('destinatarios', '')
        logRec.set('status', 'sem_email')
        logRec.set('mensagem', itemResultado.mensagem)
        logRec.set('disparado_por', disparadoPor)
        logRec.set('disparado_em', agoraIso)
        $app.save(logRec)
      } catch (eLog) {
        console.warn(`[METAS_ENVIO] Falha ao salvar log sem_email para ${lojaCodigo}:`, eLog)
      }

      resultados.push(itemResultado)
      continue
    }

    try {
      const assunto = `Metas Diárias — ${lojaCodigo ? lojaCodigo + ' — ' : ''}${lojaNome} — ${compFormatada}`
      const corpoTexto = [
        `Olá, equipe ${lojaNome}!`,
        ``,
        `Segue em anexo a planilha de Distribuição Diária de Metas referente à competência ${compFormatada}.`,
        ``,
        `Loja: ${lojaCodigo} — ${lojaNome}`,
        `Competência: ${compFormatada}`,
        ``,
        `Atenciosamente,`,
        `Gestão Grupo MeC`,
      ].join('\n')

      const paramsEnvio = {
        to: emails,
        subject: assunto,
        body: corpoTexto,
      }

      if (base64XlsxPreGerado) {
        paramsEnvio.attachments = [
          {
            filename:
              nomeArquivoPreGerado || `Metas-Diarias-${lojaCodigo || 'Loja'}-${competencia}.xlsx`,
            content: base64XlsxPreGerado,
            encoding: 'base64',
          },
        ]
      }

      console.log(
        `[METAS_ENVIO] Disparando e-mail para ${emails.join(', ')} (Loja: ${lojaCodigo}) via $connectors.executeAsOwner...`,
      )

      const resEnvio = $connectors.executeAsOwner('gmail', 'send_email', paramsEnvio)

      itemResultado.status = 'enviado'
      itemResultado.mensagem = `E-mail enviado com sucesso para ${emails.join(', ')}.`
      console.log(
        `[METAS_ENVIO] Sucesso no envio para ${lojaCodigo}:`,
        JSON.stringify(resEnvio || {}),
      )

      try {
        const logRec = new Record(logsCol)
        logRec.set('competencia', competencia)
        logRec.set('loja_id', lojaId)
        logRec.set('loja_nome', lojaNome)
        logRec.set('loja_codigo', lojaCodigo)
        logRec.set('destinatarios', emails.join(', '))
        logRec.set('status', 'enviado')
        logRec.set('mensagem', itemResultado.mensagem)
        logRec.set('disparado_por', disparadoPor)
        logRec.set('disparado_em', agoraIso)
        $app.save(logRec)
      } catch (eLog) {
        console.warn(`[METAS_ENVIO] Falha ao salvar log enviado para ${lojaCodigo}:`, eLog)
      }

      try {
        if (adminUsuarioId) {
          const audRec = new Record(auditoriaCol)
          audRec.set('usuario_id', adminUsuarioId)
          audRec.set('entidade', 'metas_mensais')
          audRec.set('registro_id', `${lojaId}_${competencia}`)
          audRec.set('campo', 'ENVIO DE METAS POR E-MAIL')
          audRec.set('valor_anterior', '')
          audRec.set(
            'valor_novo',
            JSON.stringify({
              competencia: competencia,
              loja_id: lojaId,
              loja_codigo: lojaCodigo,
              destinatarios: emails,
              disparado_por: disparadoPor,
            }),
          )
          audRec.set(
            'justificativa',
            `Envio da planilha de metas diárias de ${compFormatada} para ${emails.join(', ')}.`,
          )
          $app.save(audRec)
        }
      } catch (eAud) {
        console.warn(`[METAS_ENVIO] Falha ao registrar auditoria para ${lojaCodigo}:`, eAud)
      }
    } catch (errEnvio) {
      const errMsg =
        (errEnvio && (errEnvio.message || String(errEnvio))) || 'Erro desconhecido ao enviar e-mail'
      console.error(
        `[METAS_ENVIO] Erro ao enviar para ${lojaCodigo} (${emails.join(', ')}):`,
        errEnvio,
      )

      itemResultado.status = 'erro'
      itemResultado.mensagem = `Falha no envio: ${errMsg}`

      try {
        const logRec = new Record(logsCol)
        logRec.set('competencia', competencia)
        logRec.set('loja_id', lojaId)
        logRec.set('loja_nome', lojaNome)
        logRec.set('loja_codigo', lojaCodigo)
        logRec.set('destinatarios', emails.join(', '))
        logRec.set('status', 'erro')
        logRec.set('mensagem', itemResultado.mensagem)
        logRec.set('disparado_por', disparadoPor)
        logRec.set('disparado_em', agoraIso)
        $app.save(logRec)
      } catch (eLog) {
        console.warn(`[METAS_ENVIO] Falha ao salvar log erro para ${lojaCodigo}:`, eLog)
      }
    }

    resultados.push(itemResultado)
  }

  return e.json(200, {
    competencia: competencia,
    disparado_por: disparadoPor,
    total_lojas: lojas.length,
    enviados: resultados.filter((r) => r.status === 'enviado').length,
    sem_email: resultados.filter((r) => r.status === 'sem_email').length,
    erros: resultados.filter((r) => r.status === 'erro').length,
    resultados: resultados,
  })
})

// JOB MENSAL no backend (cronAdd):
// Todo dia 1º às 7h BRT (10:00 UTC)
// Varre todas as lojas + Canais (lasdb60j4uujslt) e Retaguarda (bu6xg2jtq1br3x6),
// gerando e enviando por e-mail para as lojas com e-mail cadastrado.
cronAdd('metas_envio_mensal_automatico', '0 10 1 * *', () => {
  const agora = new Date()
  const ano = agora.getUTCFullYear()
  const mes = agora.getUTCMonth() + 1
  const competencia = `${ano}-${String(mes).padStart(2, '0')}`

  console.log(
    `[CRON METAS] Iniciando job mensal de envio de metas para competência: ${competencia}...`,
  )

  const logsCol = $app.findCollectionByNameOrId('metas_envios_logs')
  const auditoriaCol = $app.findCollectionByNameOrId('auditoria')

  let adminUsuarioId = ''
  try {
    const adminUsers = $app.findRecordsByFilter('users', 'perfil = "Administrador"', '', 1, 0)
    if (adminUsers.length > 0) {
      adminUsuarioId = adminUsers[0].id
    }
  } catch (_) {}

  let lojas = []
  try {
    lojas = $app.findRecordsByFilter('lojas', '', 'codigo', 100, 0)
  } catch (eLojas) {
    console.error('[CRON METAS] Erro ao listar lojas:', eLojas)
    return
  }

  const disparadoPor = 'Job Agendado Mensal (Dia 1º às 7h BRT)'
  const agoraIso = agora.toISOString()
  const partesComp = competencia.split('-')
  const compFormatada = `${partesComp[1]}/${partesComp[0]}`

  for (let i = 0; i < lojas.length; i++) {
    const loja = lojas[i]
    const lojaId = loja.id
    const lojaNome = (loja.get('nome') || '').toString().trim()
    const lojaCodigo = (loja.get('codigo') || '').toString().trim()
    const emailEnvioMetasRaw = (loja.get('email_envio_metas') || '').toString().trim()

    const emails = emailEnvioMetasRaw
      .split(/[,;]+/)
      .map((em) => em.trim())
      .filter((em) => em.length > 0 && em.includes('@'))

    if (emails.length === 0) {
      try {
        const logRec = new Record(logsCol)
        logRec.set('competencia', competencia)
        logRec.set('loja_id', lojaId)
        logRec.set('loja_nome', lojaNome)
        logRec.set('loja_codigo', lojaCodigo)
        logRec.set('destinatarios', '')
        logRec.set('status', 'sem_email')
        logRec.set('mensagem', 'Loja sem e-mail cadastrado para envio de metas.')
        logRec.set('disparado_por', disparadoPor)
        logRec.set('disparado_em', agoraIso)
        $app.save(logRec)
      } catch (eLog) {
        console.warn(`[CRON METAS] Falha ao registrar log sem_email para ${lojaCodigo}:`, eLog)
      }
      continue
    }

    try {
      const assunto = `Metas Diárias — ${lojaCodigo ? lojaCodigo + ' — ' : ''}${lojaNome} — ${compFormatada}`
      const corpoTexto = [
        `Olá, equipe ${lojaNome}!`,
        ``,
        `A competência ${compFormatada} está iniciando. Acesse a Distribuição Diária de Metas no sistema de Gestão Grupo MeC.`,
        ``,
        `Loja: ${lojaCodigo} — ${lojaNome}`,
        `Competência: ${compFormatada}`,
        ``,
        `Atenciosamente,`,
        `Gestão Grupo MeC`,
      ].join('\n')

      const paramsEnvio = {
        to: emails,
        subject: assunto,
        body: corpoTexto,
      }

      $connectors.executeAsOwner('gmail', 'send_email', paramsEnvio)

      try {
        const logRec = new Record(logsCol)
        logRec.set('competencia', competencia)
        logRec.set('loja_id', lojaId)
        logRec.set('loja_nome', lojaNome)
        logRec.set('loja_codigo', lojaCodigo)
        logRec.set('destinatarios', emails.join(', '))
        logRec.set('status', 'enviado')
        logRec.set('mensagem', `E-mail enviado com sucesso para ${emails.join(', ')}.`)
        logRec.set('disparado_por', disparadoPor)
        logRec.set('disparado_em', agoraIso)
        $app.save(logRec)
      } catch (eLog) {
        console.warn(`[CRON METAS] Falha ao salvar log enviado para ${lojaCodigo}:`, eLog)
      }

      try {
        if (adminUsuarioId) {
          const audRec = new Record(auditoriaCol)
          audRec.set('usuario_id', adminUsuarioId)
          audRec.set('entidade', 'metas_mensais')
          audRec.set('registro_id', `${lojaId}_${competencia}`)
          audRec.set('campo', 'ENVIO DE METAS POR E-MAIL (CRON)')
          audRec.set('valor_anterior', '')
          audRec.set(
            'valor_novo',
            JSON.stringify({
              competencia: competencia,
              loja_id: lojaId,
              loja_codigo: lojaCodigo,
              destinatarios: emails,
              disparado_por: disparadoPor,
            }),
          )
          audRec.set(
            'justificativa',
            `Job mensal automático enviou e-mail de metas para ${emails.join(', ')}.`,
          )
          $app.save(audRec)
        }
      } catch (eAud) {
        console.warn(`[CRON METAS] Falha ao registrar auditoria para ${lojaCodigo}:`, eAud)
      }
    } catch (errEnvio) {
      console.error(`[CRON METAS] Erro ao enviar para ${lojaCodigo}:`, errEnvio)
      try {
        const logRec = new Record(logsCol)
        logRec.set('competencia', competencia)
        logRec.set('loja_id', lojaId)
        logRec.set('loja_nome', lojaNome)
        logRec.set('loja_codigo', lojaCodigo)
        logRec.set('destinatarios', emails.join(', '))
        logRec.set('status', 'erro')
        logRec.set(
          'mensagem',
          `Falha no envio: ${errEnvio && errEnvio.message ? errEnvio.message : String(errEnvio)}`,
        )
        logRec.set('disparado_por', disparadoPor)
        logRec.set('disparado_em', agoraIso)
        $app.save(logRec)
      } catch (eLog) {
        console.warn(`[CRON METAS] Falha ao salvar log erro para ${lojaCodigo}:`, eLog)
      }
    }
  }

  console.log(`[CRON METAS] Concluído processamento para ${competencia}.`)
})
