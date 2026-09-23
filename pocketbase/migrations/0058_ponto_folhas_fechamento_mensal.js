migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. Atualizar select field status para incluir 'Fechada': ['Em preenchimento', 'Conferida', 'Fechada']
    const statusField = col.fields.getByName('status')
    if (statusField) {
      statusField.values = ['Em preenchimento', 'Conferida', 'Fechada']
    }

    // 2. Saldos iniciais carregados do mês anterior
    if (!col.fields.getByName('saldo_inicial_normal_minutos')) {
      col.fields.add(new NumberField({ name: 'saldo_inicial_normal_minutos', onlyInt: true }))
    }
    if (!col.fields.getByName('saldo_inicial_feriado_minutos')) {
      col.fields.add(new NumberField({ name: 'saldo_inicial_feriado_minutos', onlyInt: true }))
    }

    // 3. Saldos repassados para o mês seguinte (decisão do RH)
    if (!col.fields.getByName('saldo_repassado_normal_minutos')) {
      col.fields.add(new NumberField({ name: 'saldo_repassado_normal_minutos', onlyInt: true }))
    }
    if (!col.fields.getByName('saldo_repassado_feriado_minutos')) {
      col.fields.add(new NumberField({ name: 'saldo_repassado_feriado_minutos', onlyInt: true }))
    }

    // 4. Saldos encaminhados para a contabilidade para pagamento (decisão do RH)
    if (!col.fields.getByName('saldo_pago_normal_minutos')) {
      col.fields.add(new NumberField({ name: 'saldo_pago_normal_minutos', onlyInt: true }))
    }
    if (!col.fields.getByName('saldo_pago_feriado_minutos')) {
      col.fields.add(new NumberField({ name: 'saldo_pago_feriado_minutos', onlyInt: true }))
    }

    // 5. Metadados do fechamento (quem fechou, quando e payload detalhado com justificativas/decisões)
    if (!col.fields.getByName('fechado_por_id')) {
      col.fields.add(
        new RelationField({
          name: 'fechado_por_id',
          collectionId: usersCol.id,
          maxSelect: 1,
        }),
      )
    }
    if (!col.fields.getByName('fechado_em')) {
      col.fields.add(new DateField({ name: 'fechado_em' }))
    }
    if (!col.fields.getByName('dados_fechamento')) {
      col.fields.add(new JSONField({ name: 'dados_fechamento', maxSize: 524288 }))
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('ponto_folhas')
    const fieldsToRemove = [
      'dados_fechamento',
      'fechado_em',
      'fechado_por_id',
      'saldo_pago_feriado_minutos',
      'saldo_pago_normal_minutos',
      'saldo_repassado_feriado_minutos',
      'saldo_repassado_normal_minutos',
      'saldo_inicial_feriado_minutos',
      'saldo_inicial_normal_minutos',
    ]

    for (const f of fieldsToRemove) {
      const field = col.fields.getByName(f)
      if (field) {
        col.fields.removeByName(f)
      }
    }

    const statusField = col.fields.getByName('status')
    if (statusField) {
      statusField.values = ['Em preenchimento', 'Conferida']
    }

    app.save(col)
  },
)
