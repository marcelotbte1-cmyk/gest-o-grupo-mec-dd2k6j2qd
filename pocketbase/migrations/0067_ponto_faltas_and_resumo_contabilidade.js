migrate(
  (app) => {
    // 1. Atualizar ponto_lancamentos_diarios com os campos de falta e atestado
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')

    if (!lancCol.fields.getByName('tipo_dia')) {
      lancCol.fields.add(
        new SelectField({
          name: 'tipo_dia',
          values: ['trabalho', 'folga', 'falta_injustificada', 'falta_justificada'],
          maxSelect: 1,
          required: false,
        }),
      )
    }

    if (!lancCol.fields.getByName('tipo_atestado')) {
      lancCol.fields.add(
        new TextField({
          name: 'tipo_atestado',
          required: false,
        }),
      )
    }

    if (!lancCol.fields.getByName('atestado_dias')) {
      lancCol.fields.add(
        new NumberField({
          name: 'atestado_dias',
          required: false,
        }),
      )
    }

    if (!lancCol.fields.getByName('atestado_referencia')) {
      lancCol.fields.add(
        new TextField({
          name: 'atestado_referencia',
          required: false,
        }),
      )
    }

    if (!lancCol.fields.getByName('horas_compensar_minutos')) {
      lancCol.fields.add(
        new NumberField({
          name: 'horas_compensar_minutos',
          onlyInt: true,
          required: false,
        }),
      )
    }

    app.save(lancCol)

    // 2. Atualizar ponto_folhas com saldo_horas_compensar_minutos
    const folhasCol = app.findCollectionByNameOrId('ponto_folhas')

    if (!folhasCol.fields.getByName('saldo_horas_compensar_minutos')) {
      folhasCol.fields.add(
        new NumberField({
          name: 'saldo_horas_compensar_minutos',
          onlyInt: true,
          required: false,
        }),
      )
    }

    app.save(folhasCol)

    // 3. Criar nova coleção rh_resumo_contabilidade
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    // Regras: restrito a usuários autenticados com perfil Administrador ou Financeiro
    const authRule =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"

    const resumoCol = new Collection({
      name: 'rh_resumo_contabilidade',
      type: 'base',
      listRule: authRule,
      viewRule: authRule,
      createRule: authRule,
      updateRule: authRule,
      deleteRule: authRule,
      fields: [
        {
          name: 'loja_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
          required: true,
          cascadeDelete: false,
        },
        {
          name: 'competencia_ano',
          type: 'number',
          required: true,
          onlyInt: true,
        },
        {
          name: 'competencia_mes',
          type: 'number',
          required: true,
          onlyInt: true,
        },
        {
          name: 'status',
          type: 'select',
          values: ['Aberto', 'Fechado'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'fechado_por_id',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
          required: false,
        },
        {
          name: 'fechado_em',
          type: 'date',
          required: false,
        },
        {
          name: 'itens',
          type: 'json',
          required: false,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_rh_resumo_loja_comp ON rh_resumo_contabilidade (loja_id, competencia_ano, competencia_mes)',
        'CREATE INDEX idx_rh_resumo_status ON rh_resumo_contabilidade (status)',
      ],
    })

    app.save(resumoCol)
  },
  (app) => {
    try {
      const resumoCol = app.findCollectionByNameOrId('rh_resumo_contabilidade')
      app.delete(resumoCol)
    } catch (_) {}

    try {
      const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
      lancCol.fields.removeByName('tipo_dia')
      lancCol.fields.removeByName('tipo_atestado')
      lancCol.fields.removeByName('atestado_dias')
      lancCol.fields.removeByName('atestado_referencia')
      lancCol.fields.removeByName('horas_compensar_minutos')
      app.save(lancCol)
    } catch (_) {}

    try {
      const folhasCol = app.findCollectionByNameOrId('ponto_folhas')
      folhasCol.fields.removeByName('saldo_horas_compensar_minutos')
      app.save(folhasCol)
    } catch (_) {}
  },
)
