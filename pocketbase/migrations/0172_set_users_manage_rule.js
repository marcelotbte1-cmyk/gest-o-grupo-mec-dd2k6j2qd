migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    // Permitir que Administradores gerenciem contas (redefinir senha sem exigir senha anterior)
    usersCol.manageRule =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.email = 'marcelotbte1@gmail.com')"
    app.save(usersCol)
  },
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    usersCol.manageRule = null
    app.save(usersCol)
  },
)
