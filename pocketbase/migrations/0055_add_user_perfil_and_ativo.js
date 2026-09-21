migrate(
  (app) => {
    // 1. Atualizar regras da coleção 'users' para permitir que usuários autenticados possam listar e gerenciar
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    usersCol.listRule = "@request.auth.id != ''"
    usersCol.viewRule = "@request.auth.id != ''"
    usersCol.updateRule = "@request.auth.id != ''"
    app.save(usersCol)

    // 2. Adicionar campos 'perfil' e 'ativo' na coleção users se não existirem
    if (!usersCol.fields.getByName('perfil')) {
      usersCol.fields.add(
        new TextField({
          name: 'perfil',
          required: false,
        }),
      )
    }
    if (!usersCol.fields.getByName('ativo')) {
      usersCol.fields.add(
        new BoolField({
          name: 'ativo',
          required: false,
        }),
      )
    }
    app.save(usersCol)

    // 3. Relaxar / expandir o campo perfil da coleção usuarios_lojas para texto seletivo flexível
    // Para aceitar perfis customizados sem erro de constraint no usuarios_lojas
    try {
      const ulCol = app.findCollectionByNameOrId('usuarios_lojas')
      const perfilField = ulCol.fields.getByName('perfil')
      if (perfilField && perfilField.type === 'select') {
        // Remover select e colocar como text para aceitar qualquer perfil customizado
        ulCol.fields.removeByName('perfil')
        ulCol.fields.add(
          new TextField({
            name: 'perfil',
            required: false,
          }),
        )
        app.save(ulCol)
      }
    } catch (e) {
      console.log('Aviso ao atualizar perfil em usuarios_lojas:', e)
    }

    // 4. Popular perfil e ativo nos users existentes com base em usuarios_lojas
    try {
      const records = app.findRecordsByFilter('_pb_users_auth_', '', 'created', 100, 0)
      for (const u of records) {
        if (!u.get('perfil')) {
          let perfilEncontrado = ''
          try {
            const ul = app.findFirstRecordByFilter(
              'usuarios_lojas',
              `usuario_id = '${u.id}' && ativo = true`,
            )
            if (ul) perfilEncontrado = ul.get('perfil') || ''
          } catch (_) {}

          if (!perfilEncontrado) {
            if (u.get('email') === 'marcelotbte1@gmail.com') {
              perfilEncontrado = 'Administrador'
            } else if (u.get('email') === 'financeiro@grupomec.com.br') {
              perfilEncontrado = 'Financeiro'
            } else if (u.get('email') === 'auxiliar.fin@grupomec.com.br') {
              perfilEncontrado = 'Auxiliar Financeiro'
            } else if (u.get('name') && u.get('name').toLowerCase().includes('gerente')) {
              perfilEncontrado = 'Gerente de Loja'
            } else {
              perfilEncontrado = 'Gerente de Loja'
            }
          }
          u.set('perfil', perfilEncontrado)
        }
        if (u.get('ativo') === undefined || u.get('ativo') === null) {
          u.set('ativo', true)
        }
        app.save(u)
      }
    } catch (e) {
      console.log('Aviso ao sincronizar perfil dos users:', e)
    }
  },
  (app) => {
    // Reverter regras se necessário
  },
)
