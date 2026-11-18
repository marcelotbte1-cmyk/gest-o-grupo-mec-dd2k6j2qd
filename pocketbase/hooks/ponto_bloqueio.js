// BLOQUEIO D+1 PELO PREENCHIMENTO — folha de ponto.
// Autoridade no servidor: funcionário comum não altera dia cujo prazo
// (23:59 do dia seguinte ao preenchimento) já passou. RH e Administrador
// podem alterar dias trancados. Gerente de loja não edita folha de funcionário.
// O front (src/services/pontoBloqueio.ts) repete o mesmo cálculo para travar
// os campos na tela antes de o servidor recusar o update.
//
// API correta: em hooks de record CRUD o usuário autenticado vem de e.auth
// (e.requestInfo() NÃO existe neste contexto — causava
// "TypeError: Object has no member 'requestInfo'" e, por isso, TODA gravação
// de ponto caía no catch interno). Mesmo padrão dos hooks contratos_locacao.js,
// despesas_importacao.js e ponto_afastamento.js.
//
// FAIL-OPEN: qualquer falha interna de leitura deste hook NUNCA impede o save —
// só loga aviso. O 400 é devolvido APENAS quando a regra D+1 realmente se
// aplica (funcionário comum editando dia cujo prazo de 23:59 do dia seguinte
// ao preenchimento já passou).
//
// IMPORTANTE: a JSVM do PocketBase executa callbacks em pool separado — toda a
// lógica fica INLINE dentro de cada callback (nada de funções top-level).

onRecordUpdate((e) => {
  try {
    // e.auth pode não existir em contextos sem requisição (jobs, assinatura
    // pública por PIN): protegido — sem auth segue o fluxo normal (fail-open).
    let auth = null
    try {
      auth = e.auth
    } catch (_) {
      auth = null
    }
    if (!auth) {
      // Sem usuário autenticado (ex.: token de assinatura pública por PIN):
      // deixa seguir — a própria coleção limita o que dá para mexer por regra.
      return e.next()
    }

    let perfil = ''
    try {
      perfil = String(auth.get('perfil') || '')
        .trim()
        .toLowerCase()
    } catch (_) {
      perfil = ''
    }
    if (perfil === 'rh' || perfil === 'administrador' || perfil === 'admin') {
      return e.next() // RH e Administrador podem alterar dias trancados
    }

    // Funcionário comum (inclusive gerente de loja): checa o prazo D+1 por dia
    const agora = new Date()

    // O front nunca envia preenchido_em: o SERVIDOR estampa aqui a data/hora do
    // preenchimento no primeiro update em que o dia ganha batidas (entrada ou
    // saída). Sem isso, o prazo D+1 "do preenchimento" não tem de onde vir.
    let temBatidas = false
    try {
      temBatidas = !!(e.record.getString('entrada') || e.record.getString('saida'))
    } catch (_) {}
    if (!temBatidas) {
      // Dia ainda sem batida nenhuma: é o dia em preenchimento AGORA.
      // Não existe prazo a vencer — o funcionário está preenchendo.
      return e.next()
    }

    let dataPreenchimento = ''
    try {
      dataPreenchimento = e.record.getString('preenchido_em') || ''
    } catch (_) {}
    if (!dataPreenchimento) {
      // Dia com batidas mas SEM estampa (grades geradas em massa antes da
      // estampa existir): NUNCA usar created como referência de prazo — created
      // é antigo e trancava a folha inteira. É o primeiro preenchimento legítimo
      // que o servidor está vendo: estampa AGORA e LIBERA o save; o prazo D+1
      // passa a valer a partir desta estampa.
      const agoraIso = agora.toISOString()
      try {
        e.record.set('preenchido_em', agoraIso)
      } catch (_) {}
      dataPreenchimento = agoraIso
      console.log(
        'ponto_bloqueio: dia com batidas sem preenchido_em — estampado agora, save liberado, id=' +
          String(e.record.id || ''),
      )
    } else {
      // Garante a estampa persistida (preenchido_em já existia).
      try {
        e.record.set('preenchido_em', dataPreenchimento)
      } catch (_) {}
    }

    if (!dataPreenchimento) {
      // Sem fonte de data nenhuma: fail-open (não há como calcular o prazo).
      return e.next()
    }

    const d = new Date(String(dataPreenchimento).replace(' ', 'T'))
    if (isNaN(d.getTime())) {
      // Data ilegível: fail-open — erro de leitura jamais derruba o save.
      console.warn('ponto_bloqueio: preenchido_em ilegível, save liberado', dataPreenchimento)
      return e.next()
    }

    // prazo = 23:59:59 do dia seguinte à data do preenchimento
    const prazo = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    prazo.setDate(prazo.getDate() + 1)
    prazo.setHours(23, 59, 59, 999)
    if (agora.getTime() > prazo.getTime()) {
      // Reabertura DIRETA por RH/Administrador (B3): o dia com janela própria
      // (reaberto_ate, sem correcao_solicitada) fica editável pelo funcionário
      // ATÉ O FIM de D+1 da reabertura — depois tranca de novo.
      try {
        const reabertoAteTxt = String(e.record.getString('reaberto_ate') || '')
        if (reabertoAteTxt) {
          const correcaoSolicitada = (() => {
            try {
              return e.record.getBool('correcao_solicitada')
            } catch (_) {
              return false
            }
          })()
          if (!correcaoSolicitada) {
            const janela = new Date(String(reabertoAteTxt).replace(' ', 'T'))
            if (!isNaN(janela.getTime())) {
              const fimJanela = new Date(janela.getFullYear(), janela.getMonth(), janela.getDate())
              fimJanela.setHours(23, 59, 59, 999)
              if (agora.getTime() <= fimJanela.getTime()) {
                return e.next()
              }
            }
          }
        }
      } catch (_) {
        // Falha na verificação da janela: segue para as demais regras.
      }
      // Ciclo de correção do gerente: quando a folha do mês tem
      // motivo_solicitacao_ajuste preenchido ("Solicitar correção"), o dia está
      // REABERTO para o colaborador corrigir até o fim do mês da competência ou
      // até salvar a correção (o front limpa o campo após salvar) — não recusa.
      // Gerente de loja continua SEM editar folha de funcionário. created nunca
      // é usado como referência; falha na verificação NÃO libera (recusa normal).
      try {
        const folhaId = String(e.record.getString('folha_id') || '')
        const perfilSemReabertura =
          perfil === 'gerente de loja' || perfil === 'gerente' || perfil === 'rh'
        if (folhaId && !perfilSemReabertura) {
          const folhaRec = $app.findRecordById('ponto_folhas', folhaId)
          const motivoAjuste = String(folhaRec.getString('motivo_solicitacao_ajuste') || '').trim()
          if (motivoAjuste) {
            return e.next()
          }
        }
      } catch (_) {
        // Não conseguiu verificar: segue para a recusa normal (não libera).
      }
      // ÚNICO ponto em que o hook recusa o save: regra D+1 realmente aplicável.
      return e.json(
        400,
        'Dia trancado: o prazo de ajuste (até 23:59 do dia seguinte ao preenchimento) já passou. Solicite correção ao gerente ou reabertura por RH/Administrador.',
      )
    }

    return e.next()
  } catch (erroInterno) {
    // Nunca bloquear por erro interno do hook: segue o fluxo normal (fail-open)
    console.warn('ponto_bloqueio: aviso interno (save liberado)', erroInterno)
    return e.next()
  }
}, 'ponto_lancamentos_diarios')

// Coleção auditoria: usuario_id (relation users) é OBRIGATÓRIO em todo create.
onRecordCreate((e) => {
  try {
    if (!e.record.getString('usuario_id')) {
      let authId = ''
      try {
        authId = (e.auth && e.auth.id) || ''
      } catch (_) {
        authId = ''
      }
      if (authId) {
        e.record.set('usuario_id', authId)
      }
    }
    if (!e.record.getString('usuario_id')) {
      return e.json(
        400,
        'Registro de auditoria exige usuario_id (relation users) — envie o usuário responsável pela ação.',
      )
    }
    return e.next()
  } catch (erroInterno) {
    console.warn('ponto_bloqueio: aviso no preenchimento de usuario_id em auditoria', erroInterno)
    return e.next()
  }
}, 'auditoria')
