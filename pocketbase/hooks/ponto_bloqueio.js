// BLOQUEIO D+1 PELO PREENCHIMENTO — folha de ponto.
// Autoridade no servidor: funcionário comum não altera dia cujo prazo
// (23:59 do dia seguinte ao preenchimento) já passou. RH e Administrador
// podem alterar dias trancados. Gerente de loja não edita folha de funcionário.
// O front (src/services/pontoBloqueio.ts) repete o mesmo cálculo para travar
// os campos na tela antes de o servidor recusar o update.
// IMPORTANTE: a JSVM do PocketBase executa callbacks em pool separado — toda a
// lógica fica INLINE dentro de cada callback (nada de funções top-level).

onRecordUpdate((e) => {
  try {
    const auth = e.requestInfo().auth
    if (!auth) {
      // Sem usuário autenticado (ex.: token de assinatura pública por PIN):
      // deixa seguir — a própria coleção limita o que dá para mexer por regra.
      return e.next()
    }

    const perfil = String(auth.profile?.perfil || auth.get('perfil') || '')
      .trim()
      .toLowerCase()
    if (perfil === 'rh' || perfil === 'administrador' || perfil === 'admin') {
      return e.next() // RH e Administrador podem alterar dias trancados
    }

    // Funcionário comum: checa o prazo D+1 por dia
    const agora = new Date()
    // 1) campo explícito de data de preenchimento do dia (fonte da verdade);
    // 2) fallback: created do registro (quando o dia foi criado/preenchido);
    // nunca a data de referência da batida (lancamento.data).
    let dataPreenchimento = ''
    try {
      dataPreenchimento = e.record.getString('preenchido_em') || ''
    } catch (_) {}
    if (!dataPreenchimento) {
      try {
        dataPreenchimento = String(e.record.created() || '')
      } catch (_) {}
    }

    if (dataPreenchimento) {
      const d = new Date(String(dataPreenchimento).replace(' ', 'T'))
      if (!isNaN(d.getTime())) {
        // prazo = 23:59:59 do dia seguinte à data do preenchimento
        const prazo = new Date(d.getFullYear(), d.getMonth(), d.getDate())
        prazo.setDate(prazo.getDate() + 1)
        prazo.setHours(23, 59, 59, 999)
        if (agora.getTime() > prazo.getTime()) {
          return e.json(
            400,
            'Dia trancado: o prazo de ajuste (até 23:59 do dia seguinte ao preenchimento) já passou. Solicite correção ao gerente ou reabertura por RH/Administrador.',
          )
        }
      }
    }

    return e.next()
  } catch (erroInterno) {
    // Nunca bloquear por erro interno do hook: segue o fluxo normal
    console.error('ponto_bloqueio: erro interno', erroInterno)
    return e.next()
  }
}, 'ponto_lancamentos_diarios')

// Coleção auditoria: usuario_id (relation users) é OBRIGATÓRIO em todo create.
onRecordCreate((e) => {
  try {
    if (!e.record.getString('usuario_id')) {
      const auth = e.requestInfo().auth
      if (auth && auth.id) {
        e.record.set('usuario_id', auth.id)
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
    console.error('ponto_bloqueio: erro no preenchimento de usuario_id em auditoria', erroInterno)
    return e.next()
  }
}, 'auditoria')
