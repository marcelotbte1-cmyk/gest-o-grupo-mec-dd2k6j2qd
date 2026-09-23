migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. Expandir valores de status para incluir 'Aguardando assinaturas'
    // Status possíveis: 'Em preenchimento', 'Conferida', 'Aguardando assinaturas', 'Fechada'
    const statusField = col.fields.getByName('status')
    if (statusField) {
      statusField.values = ['Em preenchimento', 'Conferida', 'Aguardando assinaturas', 'Fechada']
    }

    // 2. Campos de Assinatura do Funcionário
    if (!col.fields.getByName('assinatura_funcionario_cpf')) {
      col.fields.add(new TextField({ name: 'assinatura_funcionario_cpf' }))
    }
    if (!col.fields.getByName('assinatura_funcionario_nome')) {
      col.fields.add(new TextField({ name: 'assinatura_funcionario_nome' }))
    }
    if (!col.fields.getByName('assinatura_funcionario_em')) {
      col.fields.add(new DateField({ name: 'assinatura_funcionario_em' }))
    }
    if (!col.fields.getByName('assinatura_funcionario_ip')) {
      col.fields.add(new TextField({ name: 'assinatura_funcionario_ip' }))
    }
    if (!col.fields.getByName('assinatura_funcionario_token')) {
      col.fields.add(new TextField({ name: 'assinatura_funcionario_token' }))
    }
    if (!col.fields.getByName('assinatura_funcionario_token_expira')) {
      col.fields.add(new DateField({ name: 'assinatura_funcionario_token_expira' }))
    }

    // 3. Campos de Assinatura do Gerente
    if (!col.fields.getByName('assinatura_gerente_cpf')) {
      col.fields.add(new TextField({ name: 'assinatura_gerente_cpf' }))
    }
    if (!col.fields.getByName('assinatura_gerente_nome')) {
      col.fields.add(new TextField({ name: 'assinatura_gerente_nome' }))
    }
    if (!col.fields.getByName('assinatura_gerente_em')) {
      col.fields.add(new DateField({ name: 'assinatura_gerente_em' }))
    }
    if (!col.fields.getByName('assinatura_gerente_ip')) {
      col.fields.add(new TextField({ name: 'assinatura_gerente_ip' }))
    }
    if (!col.fields.getByName('assinatura_gerente_token')) {
      col.fields.add(new TextField({ name: 'assinatura_gerente_token' }))
    }
    if (!col.fields.getByName('assinatura_gerente_token_expira')) {
      col.fields.add(new DateField({ name: 'assinatura_gerente_token_expira' }))
    }
    if (!col.fields.getByName('assinatura_gerente_usuario_id')) {
      col.fields.add(
        new RelationField({
          name: 'assinatura_gerente_usuario_id',
          collectionId: usersCol.id,
          maxSelect: 1,
        }),
      )
    }

    // 4. Data em que o lote foi enviado para assinaturas
    if (!col.fields.getByName('enviado_para_assinatura_em')) {
      col.fields.add(new DateField({ name: 'enviado_para_assinatura_em' }))
    }

    // 5. Ajustar regras da collection ponto_folhas e ponto_lancamentos_diarios
    // para permitir visualização e atualização via link público tokenizado (assinatura sem login)
    col.viewRule = ''
    col.updateRule = ''
    app.save(col)

    // ponto_lancamentos_diarios também precisa de viewRule pública para exibir espelho na rota sem login
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    lancCol.viewRule = ''
    app.save(lancCol)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const fieldsToRemove = [
      'enviado_para_assinatura_em',
      'assinatura_gerente_usuario_id',
      'assinatura_gerente_token_expira',
      'assinatura_gerente_token',
      'assinatura_gerente_ip',
      'assinatura_gerente_em',
      'assinatura_gerente_nome',
      'assinatura_gerente_cpf',
      'assinatura_funcionario_token_expira',
      'assinatura_funcionario_token',
      'assinatura_funcionario_ip',
      'assinatura_funcionario_em',
      'assinatura_funcionario_nome',
      'assinatura_funcionario_cpf',
    ]

    for (const f of fieldsToRemove) {
      const field = col.fields.getByName(f)
      if (field) {
        col.fields.removeByName(f)
      }
    }

    const statusField = col.fields.getByName('status')
    if (statusField) {
      statusField.values = ['Em preenchimento', 'Conferida', 'Fechada']
    }

    col.viewRule = "@request.auth.id != ''"
    col.updateRule = "@request.auth.id != ''"
    app.save(col)

    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    lancCol.viewRule = "@request.auth.id != ''"
    app.save(lancCol)
  },
)
