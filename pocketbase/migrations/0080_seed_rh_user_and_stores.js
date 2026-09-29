migrate(
  (app) => {
    // 1. Atualizar campo perfil em usuarios_lojas para permitir 'RH'
    try {
      const ulCol = app.findCollectionByNameOrId('usuarios_lojas')
      const perfilField = ulCol.fields.getByName('perfil')
      if (perfilField) {
        if (perfilField.values && Array.isArray(perfilField.values)) {
          if (!perfilField.values.includes('RH')) {
            perfilField.values.push('RH')
          }
        }
        perfilField.required = false
        app.save(ulCol)
        console.log(
          'Campo perfil de usuarios_lojas atualizado com sucesso (RH adicionado aos values).',
        )
      }
    } catch (e) {
      console.log('Aviso ao flexibilizar perfil em usuarios_lojas:', e)
    }

    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const usuariosLojasCol = app.findCollectionByNameOrId('usuarios_lojas')

    // Garantir que usersCol também aceita 'RH' se for SelectField
    try {
      const uPerfilField = usersCol.fields.getByName('perfil')
      if (uPerfilField && uPerfilField.values && Array.isArray(uPerfilField.values)) {
        if (!uPerfilField.values.includes('RH')) {
          uPerfilField.values.push('RH')
        }
        app.save(usersCol)
      }
    } catch (e) {
      console.log('Aviso ao atualizar perfil em users:', e)
    }

    const emailRH = 'rh@grupomec.com.br'
    let rhUser

    try {
      rhUser = app.findFirstRecordByData('_pb_users_auth_', 'email', emailRH)
      console.log('Usuário RH já existe no banco:', rhUser.id)
    } catch (_) {
      // Usuário não existe, criar
      rhUser = new Record(usersCol)
      rhUser.set('email', emailRH)
      rhUser.set('name', 'RH (Recursos Humanos)')
      rhUser.set('perfil', 'RH')
      rhUser.set('ativo', true)
      rhUser.setPassword('MeC@rh2026')
      rhUser.setVerified(true)
      app.save(rhUser)
      console.log('Usuário RH criado com sucesso:', rhUser.id)
    }

    // Buscar lojas do usuário Financeiro existente para espelhar
    let finUser
    try {
      finUser = app.findFirstRecordByData('_pb_users_auth_', 'email', 'financeiro@grupomec.com.br')
    } catch (_) {
      try {
        finUser = app.findFirstRecordByData('_pb_users_auth_', 'perfil', 'Financeiro')
      } catch (errFin) {
        console.log('Nenhum usuário Financeiro encontrado para espelhamento:', errFin)
      }
    }

    if (finUser) {
      const lojasFin = app.findRecordsByFilter(
        'usuarios_lojas',
        `usuario_id = '${finUser.id}' && ativo = true`,
        'created',
        100,
        0,
      )

      console.log(`Encontradas ${lojasFin.length} lojas do usuário Financeiro para vincular ao RH.`)

      for (const ulFin of lojasFin) {
        const lojaId = ulFin.get('loja_id')
        try {
          app.findFirstRecordByFilter(
            'usuarios_lojas',
            `usuario_id = '${rhUser.id}' && loja_id = '${lojaId}'`,
          )
        } catch (_) {
          const novoUl = new Record(usuariosLojasCol)
          novoUl.set('usuario_id', rhUser.id)
          novoUl.set('loja_id', lojaId)
          novoUl.set('perfil', 'RH')
          novoUl.set('loja_principal', ulFin.get('loja_principal') || false)
          novoUl.set('ativo', true)
          app.save(novoUl)
          console.log(`Vinculada loja ${lojaId} ao usuário RH`)
        }
      }
    } else {
      // Se não achar o Financeiro, vincular a todas as lojas ativas
      const todasLojas = app.findRecordsByFilter('lojas', '', 'codigo', 100, 0)
      for (let i = 0; i < todasLojas.length; i++) {
        const l = todasLojas[i]
        try {
          app.findFirstRecordByFilter(
            'usuarios_lojas',
            `usuario_id = '${rhUser.id}' && loja_id = '${l.id}'`,
          )
        } catch (_) {
          const novoUl = new Record(usuariosLojasCol)
          novoUl.set('usuario_id', rhUser.id)
          novoUl.set('loja_id', l.id)
          novoUl.set('perfil', 'RH')
          novoUl.set('loja_principal', i === 0)
          novoUl.set('ativo', true)
          app.save(novoUl)
        }
      }
    }
  },
  (app) => {
    try {
      const rhUser = app.findFirstRecordByData('_pb_users_auth_', 'email', 'rh@grupomec.com.br')
      if (rhUser) {
        // Remover vínculos de loja
        const uls = app.findRecordsByFilter(
          'usuarios_lojas',
          `usuario_id = '${rhUser.id}'`,
          'created',
          100,
          0,
        )
        for (const ul of uls) {
          app.delete(ul)
        }
        app.delete(rhUser)
      }
    } catch (_) {}
  },
)
