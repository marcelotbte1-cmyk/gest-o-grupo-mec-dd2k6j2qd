// REABERTURA DIRETA DE DIA/FOLHA TRANCADA — SOMENTE RH OU ADMINISTRADOR (B3).
//
// Autoridade no servidor: quando um update em ponto_lancamentos_diarios ZERA
// a tranca de um dia (preenchido_em null/vazio OU reaberto_ate definido/limpo
// sem ser pelo ciclo de correção do gerente), exige:
//   - usuário autenticado com perfil RH ou Administrador;
//   - justificativa em e.requestInfo().body.justificativa_reabertura (obrigatória).
// E grava o registro de auditoria (usuario_id = quem reabriu, com os dias).
// Gerente de loja e Funcionário NUNCA reabrem: 400 com motivo exato.
//
// Mesmo padrão do ponto_bloqueio.js: e.auth (nunca requestInfo para auth),
// fail-open em erro interno de leitura (nunca derruba um save legítimo).
//
// IMPORTANTE: a JSVM do PocketBase executa callbacks em pool separado — toda a
// lógica fica INLINE dentro de cada callback (nada de funções top-level).

onRecordUpdate((e) => {
  try {
    // e.auth pode não existir em contextos sem requisição (assinatura pública
    // por PIN, jobs): protegido — sem auth segue o fluxo normal (fail-open).
    let auth = null
    try {
      auth = e.auth
    } catch (_) {
      auth = null
    }
    if (!auth) {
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

    // O que caracteriza REABERTURA DE DIA neste update:
    //  - limpar a tranca: preenchido_em indo para null/vazio;
    //  - reabrir por janela: reaberto_ate sendo definido (ou estendido)
    //    sem que seja o ciclo de correção do gerente (correcao_solicitada).
    const trancavaAntes = (() => {
      try {
        return !!e.record.original().getString('preenchido_em')
      } catch (_) {
        return false
      }
    })()

    const agoraReabre = (() => {
      try {
        if (trancavaAntes && !e.record.getString('preenchido_em')) return true
      } catch (_) {}
      try {
        const reabertoAte = e.record.getString('reaberto_ate') || ''
        if (!reabertoAte) return false
        const correcaoSolicitada = (() => {
          try {
            return e.record.getBool('correcao_solicitada')
          } catch (_) {
            return false
          }
        })()
        if (correcaoSolicitada) return false // ciclo do gerente: regra própria
        // Definir/estender a janela em dia sem correção é reabertura.
        const jaTinha = (() => {
          try {
            return String(e.record.original().getString('reaberto_ate') || '')
          } catch (_) {
            return ''
          }
        })()
        return !jaTinha || e.record.getString('reaberto_ate') !== jaTinha
      } catch (_) {
        return false
      }
    })()

    if (!agoraReabre) {
      return e.next()
    }

    // AÇÃO DE REABERTURA: perfil RH/Admin OBRIGATÓRIO.
    if (perfil !== 'rh' && perfil !== 'administrador' && perfil !== 'admin') {
      return e.json(
        400,
        'Reabertura de dia trancado é exclusiva de RH ou Administrador. Gerente de loja deve usar "Solicitar correção" na conferência mensal.',
      )
    }

    // Justificativa OBRIGATÓRIA (auditoria) na reabertura direta.
    let justificativa = ''
    try {
      justificativa = String(e.requestInfo().body.justificativa_reabertura || '').trim()
    } catch (_) {
      justificativa = ''
    }
    if (!justificativa) {
      return e.json(
        400,
        'Justificativa obrigatória: informe o motivo da reabertura do dia (auditoria).',
      )
    }

    // AUDITORIA: usuario_id = quem reabriu (RH/Admin autenticado), com folha,
    // dia reaberto e justificativa. Falha ao gravar auditoria NUNCA derruba o
    // save — mas é logada.
    try {
      const folhaId = String(e.record.getString('folha_id') || '')
      const dataDia = String(e.record.getString('data') || '')
      const colecao = $app.findCollectionByNameOrId('auditoria')
      const reg = new Record(colecao)
      reg.set('usuario_id', auth.id)
      reg.set('entidade', 'ponto_lancamentos_diarios')
      reg.set('registro_id', String(e.record.id || ''))
      reg.set('campo', 'REABERTURA DIRETA DE DIA DA FOLHA DE PONTO (RH/ADMIN)')
      reg.set('valor_anterior', JSON.stringify({ folha_id: folhaId, dia: dataDia }))
      reg.set(
        'valor_novo',
        JSON.stringify({
          folha_id: folhaId,
          dia: dataDia,
          reaberto_ate: String(e.record.getString('reaberto_ate') || ''),
        }),
      )
      reg.set('justificativa', justificativa)
      $app.save(reg)
      console.log(
        'ponto_reabertura: auditoria gravada usuario=' + String(auth.id || '') + ' dia=' + dataDia,
      )
    } catch (erroAuditoria) {
      console.warn('ponto_reabertura: falha ao gravar auditoria', erroAuditoria)
    }

    return e.next()
  } catch (erroInterno) {
    // Fail-open: erro interno de leitura deste hook nunca impede o save.
    console.warn('ponto_reabertura: aviso interno (save liberado)', erroInterno)
    return e.next()
  }
}, 'ponto_lancamentos_diarios')
