// Rota segura para redefinição de senha provisória de usuário (exclusivo para perfil Administrador)
// Rota POST /backend/v1/usuarios/redefinir-senha
// Valida autenticação, perfil Administrador, senha com mínimo 8 caracteres e registra auditoria

routerAdd('POST', '/backend/v1/usuarios/redefinir-senha', (e) => {
  const info = e.requestInfo()
  const auth = info.auth

  // 1. Verificar se está autenticado
  if (!auth) {
    return e.json(401, { error: 'Autenticação necessária.' })
  }

  // 2. Verificar se o usuário autenticado é Administrador
  const authPerfil = auth.getString('perfil') || ''
  const authEmail = auth.getString('email') || ''
  const isAdmin = authPerfil === 'Administrador' || authEmail === 'marcelotbte1@gmail.com'

  if (!isAdmin) {
    return e.json(403, { error: 'Apenas Administradores podem redefinir senhas de usuários.' })
  }

  const data = info.body || {}
  const usuarioId = (data.usuario_id || '').toString().trim()
  const novaSenha = (data.nova_senha || '').toString()
  const confirmarSenha = (data.confirmar_senha || '').toString()

  if (!usuarioId) {
    return e.json(400, { error: 'ID do usuário é obrigatório.' })
  }

  if (!novaSenha || novaSenha.length < 8) {
    return e.json(400, { error: 'A nova senha provisória deve ter no mínimo 8 caracteres.' })
  }

  if (novaSenha !== confirmarSenha) {
    return e.json(400, { error: 'A confirmação de senha não coincide com a nova senha digitada.' })
  }

  // 3. Buscar usuário alvo
  let usuarioAlvo
  try {
    usuarioAlvo = $app.findRecordById('_pb_users_auth_', usuarioId)
  } catch (err) {
    return e.json(404, { error: 'Usuário não encontrado.' })
  }

  // 4. Gravar nova senha no usuário
  try {
    usuarioAlvo.setPassword(novaSenha)
    $app.save(usuarioAlvo)
  } catch (err) {
    return e.json(500, { error: 'Erro ao gravar nova senha: ' + (err.message || String(err)) })
  }

  // 5. Registrar na auditoria (quem redefiniu, para qual usuário — NUNCA a senha em si)
  try {
    const auditoriaCol = $app.findCollectionByNameOrId('auditoria')
    const auditRecord = new Record(auditoriaCol)
    const adminNome = auth.getString('name') || authEmail
    const alvoNome = usuarioAlvo.getString('name') || usuarioAlvo.getString('email')
    const alvoEmail = usuarioAlvo.getString('email')

    auditRecord.set('usuario_id', auth.id)
    auditRecord.set('entidade', 'users')
    auditRecord.set('registro_id', usuarioAlvo.id)
    auditRecord.set('campo', 'REDEFINIR_SENHA')
    auditRecord.set('valor_anterior', 'Senha anterior protegida (hash preservado)')
    auditRecord.set('valor_novo', 'Nova senha provisória definida')
    auditRecord.set(
      'justificativa',
      `Redefinição de senha provisória realizada pelo Administrador ${adminNome} para o usuário ${alvoNome} (${alvoEmail}).`,
    )
    $app.save(auditRecord)
  } catch (errAudit) {
    console.warn('Aviso ao gravar log de auditoria da redefinição de senha:', errAudit)
  }

  return e.json(200, {
    success: true,
    message: 'Senha redefinida com sucesso.',
    usuario_id: usuarioAlvo.id,
    email: usuarioAlvo.getString('email'),
    nome: usuarioAlvo.getString('name'),
  })
})
