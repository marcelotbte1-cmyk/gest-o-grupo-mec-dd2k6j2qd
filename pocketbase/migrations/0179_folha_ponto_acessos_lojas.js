migrate(
  (app) => {
    // 1. Atualizar select field de usuarios_lojas para incluir 'Loja' e 'Gerente de Loja'
    const usuariosLojasColl = app.findCollectionByNameOrId('usuarios_lojas')
    if (usuariosLojasColl) {
      const perfilField = usuariosLojasColl.fields.getByName('perfil')
      if (perfilField) {
        const currentVals = perfilField.values || []
        const newVals = [...currentVals]
        if (!newVals.includes('Loja')) newVals.push('Loja')
        if (!newVals.includes('Gerente de Loja')) newVals.push('Gerente de Loja')
        perfilField.values = newVals
        usuariosLojasColl.fields.add(perfilField)
        app.save(usuariosLojasColl)
      }
    }

    // 2. Adicionar campos em colaboradores para PIN do ponto
    const colaboradores = app.findCollectionByNameOrId('colaboradores')
    if (colaboradores) {
      if (!colaboradores.fields.getByName('pin_ponto_hash')) {
        colaboradores.fields.add(
          new TextField({
            name: 'pin_ponto_hash',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!colaboradores.fields.getByName('pin_ponto_criado_em')) {
        colaboradores.fields.add(
          new TextField({
            name: 'pin_ponto_criado_em',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!colaboradores.fields.getByName('pin_ponto_resetado_em')) {
        colaboradores.fields.add(
          new TextField({
            name: 'pin_ponto_resetado_em',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!colaboradores.fields.getByName('pin_ponto_resetado_por')) {
        colaboradores.fields.add(
          new TextField({
            name: 'pin_ponto_resetado_por',
            type: 'text',
            required: false,
          }),
        )
      }
      app.save(colaboradores)
    }

    // 3. Adicionar campos em ponto_folhas para notificação anti-spam e solicitação de ajuste
    const pontoFolhas = app.findCollectionByNameOrId('ponto_folhas')
    if (pontoFolhas) {
      if (!pontoFolhas.fields.getByName('notificado_incompleto_em')) {
        pontoFolhas.fields.add(
          new TextField({
            name: 'notificado_incompleto_em',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!pontoFolhas.fields.getByName('notificado_3dias_em')) {
        pontoFolhas.fields.add(
          new TextField({
            name: 'notificado_3dias_em',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!pontoFolhas.fields.getByName('motivo_solicitacao_ajuste')) {
        pontoFolhas.fields.add(
          new TextField({
            name: 'motivo_solicitacao_ajuste',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!pontoFolhas.fields.getByName('solicitado_ajuste_em')) {
        pontoFolhas.fields.add(
          new TextField({
            name: 'solicitado_ajuste_em',
            type: 'text',
            required: false,
          }),
        )
      }
      if (!pontoFolhas.fields.getByName('solicitado_ajuste_por')) {
        pontoFolhas.fields.add(
          new TextField({
            name: 'solicitado_ajuste_por',
            type: 'text',
            required: false,
          }),
        )
      }
      app.save(pontoFolhas)
    }

    // 4. Adicionar campo trocar_senha_proximo_login em users
    const users = app.findCollectionByNameOrId('users')
    if (users) {
      if (!users.fields.getByName('trocar_senha_proximo_login')) {
        users.fields.add(
          new BoolField({
            name: 'trocar_senha_proximo_login',
            type: 'bool',
            required: false,
          }),
        )
      }
      app.save(users)
    }

    // 5. Criação em massa dos logins das 11 lojas: 11 'Loja' e 11 'Gerente de Loja'
    // Senha inicial temporária: GrupoMeC@2026
    const lojas = app.findRecordsByFilter('lojas', '', 'codigo', 50)

    for (let i = 1; i <= 11; i++) {
      const numStr = i < 10 ? '0' + i : '' + i
      const usernameLoja = 'loja' + numStr
      const emailLoja = 'loja' + numStr + '@grupomec.com.br'

      const usernameGerente = 'gerente' + numStr
      const emailGerente = 'gerente' + numStr + '@grupomec.com.br'

      // Encontrar a loja correspondente pelo código
      const lojaCorrespondente =
        lojas.find((l) => {
          const cod = l.getString('codigo') || ''
          return cod.includes(numStr) || cod.includes(' ' + i)
        }) || lojas[i - 1]

      const lojaId = lojaCorrespondente ? lojaCorrespondente.id : ''

      // A) Conta perfil Loja
      let userLoja = null
      try {
        userLoja = app.findFirstRecordByFilter('users', 'username = {:u} || email = {:e}', {
          u: usernameLoja,
          e: emailLoja,
        })
      } catch (err) {
        // não existe
      }

      if (!userLoja) {
        userLoja = new Record(users)
        userLoja.set('username', usernameLoja)
        userLoja.set('email', emailLoja)
        userLoja.set('name', 'Ponto Loja ' + numStr)
        userLoja.set('perfil', 'Loja')
        userLoja.set('ativo', true)
        userLoja.set('trocar_senha_proximo_login', true)
        userLoja.setPassword('GrupoMeC@2026')
        app.save(userLoja)
      } else {
        userLoja.set('perfil', 'Loja')
        userLoja.set('ativo', true)
        app.save(userLoja)
      }

      // Vincular em usuarios_lojas
      if (lojaId && usuariosLojasColl) {
        let vinculoLoja = null
        try {
          vinculoLoja = app.findFirstRecordByFilter(
            'usuarios_lojas',
            'usuario_id = {:u} && loja_id = {:l}',
            { u: userLoja.id, l: lojaId },
          )
        } catch (e) {}

        if (!vinculoLoja) {
          vinculoLoja = new Record(usuariosLojasColl)
          vinculoLoja.set('usuario_id', userLoja.id)
          vinculoLoja.set('loja_id', lojaId)
          vinculoLoja.set('perfil', 'Loja')
          vinculoLoja.set('loja_principal', true)
          vinculoLoja.set('ativo', true)
          app.save(vinculoLoja)
        }
      }

      // B) Conta perfil Gerente de Loja
      let userGerente = null
      try {
        userGerente = app.findFirstRecordByFilter('users', 'username = {:u} || email = {:e}', {
          u: usernameGerente,
          e: emailGerente,
        })
      } catch (err) {
        // não existe
      }

      if (!userGerente) {
        userGerente = new Record(users)
        userGerente.set('username', usernameGerente)
        userGerente.set('email', emailGerente)
        userGerente.set('name', 'Gerente Loja ' + numStr)
        userGerente.set('perfil', 'Gerente de Loja')
        userGerente.set('ativo', true)
        userGerente.set('trocar_senha_proximo_login', true)
        userGerente.setPassword('GrupoMeC@2026')
        app.save(userGerente)
      } else {
        userGerente.set('perfil', 'Gerente de Loja')
        userGerente.set('ativo', true)
        app.save(userGerente)
      }

      // Vincular em usuarios_lojas
      if (lojaId && usuariosLojasColl) {
        let vinculoGerente = null
        try {
          vinculoGerente = app.findFirstRecordByFilter(
            'usuarios_lojas',
            'usuario_id = {:u} && loja_id = {:l}',
            { u: userGerente.id, l: lojaId },
          )
        } catch (e) {}

        if (!vinculoGerente) {
          vinculoGerente = new Record(usuariosLojasColl)
          vinculoGerente.set('usuario_id', userGerente.id)
          vinculoGerente.set('loja_id', lojaId)
          vinculoGerente.set('perfil', 'Gerente de Loja')
          vinculoGerente.set('loja_principal', true)
          vinculoGerente.set('ativo', true)
          app.save(vinculoGerente)
        }
      }
    }
  },
  (app) => {
    // Rollback
  },
)
