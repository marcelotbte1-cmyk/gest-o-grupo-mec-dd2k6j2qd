migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    // Permite que o próprio usuário se exclua ou que um Administrador exclua contas de usuários
    usersCol.deleteRule =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || id = @request.auth.id)"
    app.save(usersCol)
  },
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    usersCol.deleteRule = 'id = @request.auth.id'
    app.save(usersCol)
  },
)
