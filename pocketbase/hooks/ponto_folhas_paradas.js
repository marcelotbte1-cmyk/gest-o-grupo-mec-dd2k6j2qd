// Verificação diária de folhas 'Em preenchimento' com pendências ou paradas
// (B) NOTIFICAÇÃO DE FOLHA PARADA:
// 1. Campo obrigatório faltando (ex: trabalho sem batidas ou batida incompleta até a data de ontem/hoje)
// 2. Mais de 3 dias consecutivos sem preenchimento
// Anti-spam: registrar na folha notificado_incompleto_em e notificado_3dias_em
// Destinatários: Sino para login Loja da loja, Gerente da loja, RH e Administrador

// Endpoint HTTP para disparar verificação sob demanda (RH / Gerente / Admin)
routerAdd('POST', '/backend/v1/ponto/verificar-folhas-paradas', (e) => {
  const agora = new Date()
  const hojeIso = agora.toISOString().split('T')[0]

  let folhasEmPreenchimento = []
  try {
    folhasEmPreenchimento = $app.findRecordsByFilter(
      'ponto_folhas',
      'status = "Em preenchimento"',
      '-competencia_ano,-competencia_mes',
      500,
      0,
    )
  } catch (err) {
    return e.json(500, { error: 'Erro ao buscar folhas em preenchimento: ' + err })
  }

  if (!folhasEmPreenchimento || folhasEmPreenchimento.length === 0) {
    return e.json(200, { success: true, total_analisadas: 0, notificadas: 0 })
  }

  const notifCol = $app.findCollectionByNameOrId('notificacoes')
  if (!notifCol) return e.json(500, { error: 'Collection notificacoes não encontrada' })

  const mapaLojas = {}
  try {
    const lojas = $app.findRecordsByFilter('lojas', '1=1', '', 50, 0)
    for (let i = 0; i < lojas.length; i++) {
      mapaLojas[lojas[i].id] = lojas[i].getString('codigo') + ' - ' + lojas[i].getString('nome')
    }
  } catch (_) {}

  const mapaColabs = {}
  const mapaColabsConfianca = {}
  try {
    const colabs = $app.findRecordsByFilter('colaboradores', '1=1', '', 500, 0)
    for (let i = 0; i < colabs.length; i++) {
      mapaColabs[colabs[i].id] = colabs[i].getString('nome_completo')
      if (colabs[i].getBool('cargo_confianca') === true) {
        mapaColabsConfianca[colabs[i].id] = true
      }
    }
  } catch (_) {}

  const mapaUsuariosLoja = {}
  try {
    const ulList = $app.findRecordsByFilter('usuarios_lojas', 'ativo = true', '', 200, 0)
    for (let i = 0; i < ulList.length; i++) {
      const ul = ulList[i]
      const lid = ul.getString('loja_id')
      if (!mapaUsuariosLoja[lid]) mapaUsuariosLoja[lid] = []
      mapaUsuariosLoja[lid].push({
        usuario_id: ul.getString('usuario_id'),
        perfil: ul.getString('perfil'),
      })
    }
  } catch (_) {}

  let totalNotificadas = 0

  for (let f = 0; f < folhasEmPreenchimento.length; f++) {
    const folha = folhasEmPreenchimento[f]
    const folhaId = folha.id
    const lojaId = folha.getString('loja_atuante_id')
    const colabId = folha.getString('colaborador_id')
    // Colaborador marcado como cargo de confiança NÃO deve receber notificação de folha parada
    if (colabId && mapaColabsConfianca[colabId]) {
      continue
    }
    const nomeColab = mapaColabs[colabId] || 'Colaborador'
    const nomeLoja = mapaLojas[lojaId] || 'Loja'

    const notifIncompletoEm = folha.getString('notificado_incompleto_em') || ''
    const notif3DiasEm = folha.getString('notificado_3dias_em') || ''

    let lancamentos = []
    try {
      lancamentos = $app.findRecordsByFilter(
        'ponto_lancamentos_diarios',
        `folha_id = "${folhaId}" && data <= "${hojeIso}"`,
        'data',
        100,
        0,
      )
    } catch (_) {
      continue
    }

    if (lancamentos.length === 0) continue

    let temInconsistenciaOuIncompleto = false
    let diasConsecutivosSemPreenchimento = 0
    let maxDiasConsecutivosSemPreenchimento = 0

    for (let l = 0; l < lancamentos.length; l++) {
      const lanc = lancamentos[l]
      const tipoDia = lanc.getString('tipo_dia')
      const dt = lanc.getString('data')

      if (dt < hojeIso) {
        if (tipoDia === 'trabalho') {
          const ent = (lanc.getString('entrada') || '').trim()
          const sai = (lanc.getString('saida') || '').trim()
          const totalMin = lanc.getInt('horas_trabalhadas_minutos') || 0
          const inconsistenciasStr = lanc.getString('inconsistencias') || '[]'

          const batidaFaltando = !ent || !sai || totalMin === 0
          let temInconsistencias = false
          try {
            const arr = JSON.parse(inconsistenciasStr)
            if (Array.isArray(arr) && arr.length > 0) temInconsistencias = true
          } catch (_) {}

          if (batidaFaltando || temInconsistencias) {
            temInconsistenciaOuIncompleto = true
            diasConsecutivosSemPreenchimento++
            if (diasConsecutivosSemPreenchimento > maxDiasConsecutivosSemPreenchimento) {
              maxDiasConsecutivosSemPreenchimento = diasConsecutivosSemPreenchimento
            }
          } else {
            diasConsecutivosSemPreenchimento = 0
          }
        }
      }
    }

    const usuariosDestinoIds = []
    if (lojaId && mapaUsuariosLoja[lojaId]) {
      const listaUl = mapaUsuariosLoja[lojaId]
      for (let u = 0; u < listaUl.length; u++) {
        if (listaUl[u].usuario_id) {
          usuariosDestinoIds.push(listaUl[u].usuario_id)
        }
      }
    }

    let atualizouFolha = false
    if (temInconsistenciaOuIncompleto && notifIncompletoEm !== hojeIso) {
      try {
        const notif = new Record(notifCol)
        notif.set('titulo', `Folha com Batida Pendente: ${nomeColab}`)
        notif.set(
          'descricao',
          `A folha de ponto de ${nomeColab} (${nomeLoja}) possui dias de trabalho com batida obrigatória pendente ou inconsistência. Necessário preenchimento no computador da loja.`,
        )
        notif.set('perfil_alvo', 'Administrador,RH,Gerente de Loja,Loja')
        notif.set('lida', false)
        notif.set('link', `/rh/folhas-ponto/${folhaId}`)
        $app.save(notif)

        if (usuariosDestinoIds.length > 0 && notifCol.fields.getByName('usuario_id')) {
          for (let u = 0; u < usuariosDestinoIds.length; u++) {
            try {
              const notifUser = new Record(notifCol)
              notifUser.set('titulo', `Folha com Batida Pendente: ${nomeColab}`)
              notifUser.set(
                'descricao',
                `A folha de ponto de ${nomeColab} (${nomeLoja}) possui dias de trabalho pendentes de preenchimento.`,
              )
              notifUser.set('usuario_id', usuariosDestinoIds[u])
              notifUser.set('lida', false)
              notifUser.set('link', `/rh/folhas-ponto/${folhaId}`)
              $app.save(notifUser)
            } catch (_) {}
          }
        }
        totalNotificadas++
      } catch (errN) {
        console.log('[FOLHAS_PARADAS] Erro ao criar notificação de pendência:', errN)
      }

      folha.set('notificado_incompleto_em', hojeIso)
      atualizouFolha = true
    }

    if (maxDiasConsecutivosSemPreenchimento >= 3 && notif3DiasEm !== hojeIso) {
      try {
        const notif = new Record(notifCol)
        notif.set('titulo', `Folha Parada há mais de 3 dias: ${nomeColab}`)
        notif.set(
          'descricao',
          `ALERTA: A folha de ponto de ${nomeColab} (${nomeLoja}) está há ${maxDiasConsecutivosSemPreenchimento} dias consecutivos sem preenchimento. Favor atualizar os registros no computador da loja.`,
        )
        notif.set('perfil_alvo', 'Administrador,RH,Gerente de Loja,Loja')
        notif.set('lida', false)
        notif.set('link', `/rh/folhas-ponto/${folhaId}`)
        $app.save(notif)

        if (usuariosDestinoIds.length > 0 && notifCol.fields.getByName('usuario_id')) {
          for (let u = 0; u < usuariosDestinoIds.length; u++) {
            try {
              const notifUser = new Record(notifCol)
              notifUser.set('titulo', `Folha Parada há mais de 3 dias: ${nomeColab}`)
              notifUser.set(
                'descricao',
                `ALERTA: A folha de ponto de ${nomeColab} está há ${maxDiasConsecutivosSemPreenchimento} dias consecutivos sem preenchimento.`,
              )
              notifUser.set('usuario_id', usuariosDestinoIds[u])
              notifUser.set('lida', false)
              notifUser.set('link', `/rh/folhas-ponto/${folhaId}`)
              $app.save(notifUser)
            } catch (_) {}
          }
        }
        totalNotificadas++
      } catch (errN) {
        console.log('[FOLHAS_PARADAS] Erro ao criar notificação de 3 dias parados:', errN)
      }

      folha.set('notificado_3dias_em', hojeIso)
      atualizouFolha = true
    }

    if (atualizouFolha) {
      try {
        $app.save(folha)
      } catch (errSave) {
        console.log('[FOLHAS_PARADAS] Erro ao salvar folha:', errSave)
      }
    }
  }

  return e.json(200, {
    success: true,
    total_analisadas: folhasEmPreenchimento.length,
    notificadas: totalNotificadas,
  })
})

// Cron job diário: roda às 07:00 BRT (10:00 UTC) todo dia verificando folhas paradas
cronAdd('ponto_verificar_folhas_paradas_diario', '0 10 * * *', () => {
  const agora = new Date()
  const hojeIso = agora.toISOString().split('T')[0]

  let folhasEmPreenchimento = []
  try {
    folhasEmPreenchimento = $app.findRecordsByFilter(
      'ponto_folhas',
      'status = "Em preenchimento"',
      '-competencia_ano,-competencia_mes',
      500,
      0,
    )
  } catch (err) {
    console.log('[CRON_FOLHAS_PARADAS] Erro ao buscar folhas:', err)
    return
  }

  if (!folhasEmPreenchimento || folhasEmPreenchimento.length === 0) return

  const notifCol = $app.findCollectionByNameOrId('notificacoes')
  if (!notifCol) return

  const mapaLojas = {}
  try {
    const lojas = $app.findRecordsByFilter('lojas', '1=1', '', 50, 0)
    for (let i = 0; i < lojas.length; i++) {
      mapaLojas[lojas[i].id] = lojas[i].getString('codigo') + ' - ' + lojas[i].getString('nome')
    }
  } catch (_) {}

  const mapaColabs = {}
  const mapaColabsConfianca = {}
  try {
    const colabs = $app.findRecordsByFilter('colaboradores', '1=1', '', 500, 0)
    for (let i = 0; i < colabs.length; i++) {
      mapaColabs[colabs[i].id] = colabs[i].getString('nome_completo')
      if (colabs[i].getBool('cargo_confianca') === true) {
        mapaColabsConfianca[colabs[i].id] = true
      }
    }
  } catch (_) {}

  const mapaUsuariosLoja = {}
  try {
    const ulList = $app.findRecordsByFilter('usuarios_lojas', 'ativo = true', '', 200, 0)
    for (let i = 0; i < ulList.length; i++) {
      const ul = ulList[i]
      const lid = ul.getString('loja_id')
      if (!mapaUsuariosLoja[lid]) mapaUsuariosLoja[lid] = []
      mapaUsuariosLoja[lid].push({
        usuario_id: ul.getString('usuario_id'),
        perfil: ul.getString('perfil'),
      })
    }
  } catch (_) {}

  for (let f = 0; f < folhasEmPreenchimento.length; f++) {
    const folha = folhasEmPreenchimento[f]
    const folhaId = folha.id
    const lojaId = folha.getString('loja_atuante_id')
    const colabId = folha.getString('colaborador_id')
    // Colaborador marcado como cargo de confiança NÃO deve receber notificação de folha parada
    if (colabId && mapaColabsConfianca[colabId]) {
      continue
    }
    const nomeColab = mapaColabs[colabId] || 'Colaborador'
    const nomeLoja = mapaLojas[lojaId] || 'Loja'

    const notifIncompletoEm = folha.getString('notificado_incompleto_em') || ''
    const notif3DiasEm = folha.getString('notificado_3dias_em') || ''

    let lancamentos = []
    try {
      lancamentos = $app.findRecordsByFilter(
        'ponto_lancamentos_diarios',
        `folha_id = "${folhaId}" && data <= "${hojeIso}"`,
        'data',
        100,
        0,
      )
    } catch (_) {
      continue
    }

    if (lancamentos.length === 0) continue

    let temInconsistenciaOuIncompleto = false
    let diasConsecutivosSemPreenchimento = 0
    let maxDiasConsecutivosSemPreenchimento = 0

    for (let l = 0; l < lancamentos.length; l++) {
      const lanc = lancamentos[l]
      const tipoDia = lanc.getString('tipo_dia')
      const dt = lanc.getString('data')

      if (dt < hojeIso) {
        if (tipoDia === 'trabalho') {
          const ent = (lanc.getString('entrada') || '').trim()
          const sai = (lanc.getString('saida') || '').trim()
          const totalMin = lanc.getInt('horas_trabalhadas_minutos') || 0
          const inconsistenciasStr = lanc.getString('inconsistencias') || '[]'

          const batidaFaltando = !ent || !sai || totalMin === 0
          let temInconsistencias = false
          try {
            const arr = JSON.parse(inconsistenciasStr)
            if (Array.isArray(arr) && arr.length > 0) temInconsistencias = true
          } catch (_) {}

          if (batidaFaltando || temInconsistencias) {
            temInconsistenciaOuIncompleto = true
            diasConsecutivosSemPreenchimento++
            if (diasConsecutivosSemPreenchimento > maxDiasConsecutivosSemPreenchimento) {
              maxDiasConsecutivosSemPreenchimento = diasConsecutivosSemPreenchimento
            }
          } else {
            diasConsecutivosSemPreenchimento = 0
          }
        }
      }
    }

    const usuariosDestinoIds = []
    if (lojaId && mapaUsuariosLoja[lojaId]) {
      const listaUl = mapaUsuariosLoja[lojaId]
      for (let u = 0; u < listaUl.length; u++) {
        if (listaUl[u].usuario_id) {
          usuariosDestinoIds.push(listaUl[u].usuario_id)
        }
      }
    }

    let atualizouFolha = false
    if (temInconsistenciaOuIncompleto && notifIncompletoEm !== hojeIso) {
      try {
        const notif = new Record(notifCol)
        notif.set('titulo', `Folha com Batida Pendente: ${nomeColab}`)
        notif.set(
          'descricao',
          `A folha de ponto de ${nomeColab} (${nomeLoja}) possui dias de trabalho com batida obrigatória pendente ou inconsistência. Necessário preenchimento no computador da loja.`,
        )
        notif.set('perfil_alvo', 'Administrador,RH,Gerente de Loja,Loja')
        notif.set('lida', false)
        notif.set('link', `/rh/folhas-ponto/${folhaId}`)
        $app.save(notif)

        if (usuariosDestinoIds.length > 0 && notifCol.fields.getByName('usuario_id')) {
          for (let u = 0; u < usuariosDestinoIds.length; u++) {
            try {
              const notifUser = new Record(notifCol)
              notifUser.set('titulo', `Folha com Batida Pendente: ${nomeColab}`)
              notifUser.set(
                'descricao',
                `A folha de ponto de ${nomeColab} (${nomeLoja}) possui dias de trabalho pendentes de preenchimento.`,
              )
              notifUser.set('usuario_id', usuariosDestinoIds[u])
              notifUser.set('lida', false)
              notifUser.set('link', `/rh/folhas-ponto/${folhaId}`)
              $app.save(notifUser)
            } catch (_) {}
          }
        }
      } catch (errN) {
        console.log('[CRON_FOLHAS_PARADAS] Erro ao criar notificação de pendência:', errN)
      }

      folha.set('notificado_incompleto_em', hojeIso)
      atualizouFolha = true
    }

    if (maxDiasConsecutivosSemPreenchimento >= 3 && notif3DiasEm !== hojeIso) {
      try {
        const notif = new Record(notifCol)
        notif.set('titulo', `Folha Parada há mais de 3 dias: ${nomeColab}`)
        notif.set(
          'descricao',
          `ALERTA: A folha de ponto de ${nomeColab} (${nomeLoja}) está há ${maxDiasConsecutivosSemPreenchimento} dias consecutivos sem preenchimento. Favor atualizar os registros no computador da loja.`,
        )
        notif.set('perfil_alvo', 'Administrador,RH,Gerente de Loja,Loja')
        notif.set('lida', false)
        notif.set('link', `/rh/folhas-ponto/${folhaId}`)
        $app.save(notif)

        if (usuariosDestinoIds.length > 0 && notifCol.fields.getByName('usuario_id')) {
          for (let u = 0; u < usuariosDestinoIds.length; u++) {
            try {
              const notifUser = new Record(notifCol)
              notifUser.set('titulo', `Folha Parada há mais de 3 dias: ${nomeColab}`)
              notifUser.set(
                'descricao',
                `ALERTA: A folha de ponto de ${nomeColab} está há ${maxDiasConsecutivosSemPreenchimento} dias consecutivos sem preenchimento.`,
              )
              notifUser.set('usuario_id', usuariosDestinoIds[u])
              notifUser.set('lida', false)
              notifUser.set('link', `/rh/folhas-ponto/${folhaId}`)
              $app.save(notifUser)
            } catch (_) {}
          }
        }
      } catch (errN) {
        console.log('[CRON_FOLHAS_PARADAS] Erro ao criar notificação de 3 dias parados:', errN)
      }

      folha.set('notificado_3dias_em', hojeIso)
      atualizouFolha = true
    }

    if (atualizouFolha) {
      try {
        $app.save(folha)
      } catch (errSave) {
        console.log('[CRON_FOLHAS_PARADAS] Erro ao salvar folha:', errSave)
      }
    }
  }
})
