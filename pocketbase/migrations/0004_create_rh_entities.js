migrate(
  (app) => {
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
    const lojasCol = app.findCollectionByNameOrId('lojas')

    // 1. cargos: nome, ativo (bool)
    const cargos = new Collection({
      name: 'cargos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_cargos_nome ON cargos (nome)'],
    })
    app.save(cargos)
    const cargosCol = app.findCollectionByNameOrId('cargos')

    // 2. colaboradores (cadastro-mestre único)
    const colaboradores = new Collection({
      name: 'colaboradores',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'nome_completo', type: 'text', required: true },
        {
          name: 'situacao',
          type: 'select',
          values: ['Ativo', 'Inativo'],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'cargo_id',
          type: 'relation',
          collectionId: cargosCol.id,
          maxSelect: 1,
        },
        {
          name: 'loja_atuante_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        {
          name: 'loja_registro_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        { name: 'data_admissao', type: 'date' },
        { name: 'data_nascimento', type: 'date' },
        { name: 'cpf', type: 'text' }, // TEXTO — nunca número, preservar zeros à esquerda
        { name: 'rg', type: 'text' },
        { name: 'ctps', type: 'text' },
        { name: 'pis', type: 'text' },
        { name: 'celular', type: 'text' },
        { name: 'email', type: 'text' },
        { name: 'endereco', type: 'text' },
        { name: 'complemento', type: 'text' },
        { name: 'bairro', type: 'text' },
        { name: 'cidade', type: 'text' },
        { name: 'cep', type: 'text' },
        {
          name: 'estado_civil',
          type: 'select',
          values: [
            'Solteiro(a)',
            'Casado(a)',
            'Divorciado(a)',
            'Viúvo(a)',
            'União Estável',
            'Outro',
          ],
          maxSelect: 1,
        },
        { name: 'possui_filhos', type: 'bool' },
        { name: 'qtd_filhos', type: 'number', onlyInt: true },
        { name: 'contato_emergencia', type: 'text' },
        { name: 'nome_mae', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_colab_loja_atuante ON colaboradores (loja_atuante_id)',
        'CREATE INDEX idx_colab_loja_registro ON colaboradores (loja_registro_id)',
        'CREATE INDEX idx_colab_cargo ON colaboradores (cargo_id)',
        'CREATE INDEX idx_colab_situacao ON colaboradores (situacao)',
        'CREATE INDEX idx_colab_cpf ON colaboradores (cpf)',
      ],
    })
    app.save(colaboradores)
    const colabCol = app.findCollectionByNameOrId('colaboradores')

    // 3. contratos_trabalho
    const contratos = new Collection({
      name: 'contratos_trabalho',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'colaborador_id',
          type: 'relation',
          required: true,
          collectionId: colabCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'data_inicio', type: 'date', required: true },
        { name: 'primeira_prorrogacao', type: 'date' },
        { name: 'segunda_prorrogacao', type: 'date' },
        { name: 'contrato_experiencia', type: 'bool' },
        {
          name: 'situacao',
          type: 'select',
          values: ['Ativo', 'Prorrogado', 'Efetivado', 'Rescindido'],
          maxSelect: 1,
          required: true,
        },
        { name: 'data_rescisao', type: 'date' },
        { name: 'observacoes', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_contratos_colab ON contratos_trabalho (colaborador_id)',
        'CREATE INDEX idx_contratos_situacao ON contratos_trabalho (situacao)',
      ],
    })
    app.save(contratos)

    // 4. folgas_movimentos
    const folgas = new Collection({
      name: 'folgas_movimentos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'colaborador_id',
          type: 'relation',
          required: true,
          collectionId: colabCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'data', type: 'date', required: true },
        {
          name: 'tipo',
          type: 'select',
          values: ['Crédito de folga', 'Concessão', 'Ajuste', 'Cancelamento'],
          maxSelect: 1,
          required: true,
        },
        { name: 'qtd_dias', type: 'number', required: true },
        { name: 'motivo', type: 'text' },
        { name: 'observacao', type: 'text' },
        {
          name: 'responsavel_id',
          type: 'relation',
          collectionId: usersCol.id,
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_folgas_colab ON folgas_movimentos (colaborador_id)',
        'CREATE INDEX idx_folgas_data ON folgas_movimentos (data)',
        'CREATE INDEX idx_folgas_tipo ON folgas_movimentos (tipo)',
      ],
    })
    app.save(folgas)

    // 5. ferias_periodos
    const feriasPeriodos = new Collection({
      name: 'ferias_periodos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'colaborador_id',
          type: 'relation',
          required: true,
          collectionId: colabCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'inicio_aquisitivo', type: 'date', required: true },
        { name: 'fim_aquisitivo', type: 'date', required: true },
        { name: 'limite_concessao', type: 'date', required: true },
        {
          name: 'situacao',
          type: 'select',
          values: ['Dentro do prazo', 'A vencer', 'Vencido', 'Programado', 'Usufruído'],
          maxSelect: 1,
          required: true,
        },
        { name: 'dias_direito', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_ferias_per_colab ON ferias_periodos (colaborador_id)',
        'CREATE INDEX idx_ferias_per_situacao ON ferias_periodos (situacao)',
        'CREATE INDEX idx_ferias_per_limite ON ferias_periodos (limite_concessao)',
      ],
    })
    app.save(feriasPeriodos)
    const perCol = app.findCollectionByNameOrId('ferias_periodos')

    // 6. ferias_eventos
    const feriasEventos = new Collection({
      name: 'ferias_eventos',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'periodo_id',
          type: 'relation',
          required: true,
          collectionId: perCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { name: 'inicio_planejado', type: 'date' },
        { name: 'fim_planejado', type: 'date' },
        { name: 'dias_planejados', type: 'number' },
        { name: 'venda_abono_dias', type: 'number' },
        { name: 'inicio_realizado', type: 'date' },
        { name: 'fim_realizado', type: 'date' },
        { name: 'dias_realizados', type: 'number' },
        { name: 'dias_pendentes', type: 'number' },
        { name: 'previsao_utilizacao', type: 'text' },
        { name: 'observacao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_ferias_ev_periodo ON ferias_eventos (periodo_id)',
        'CREATE INDEX idx_ferias_ev_ini_plan ON ferias_eventos (inicio_planejado)',
        'CREATE INDEX idx_ferias_ev_ini_real ON ferias_eventos (inicio_realizado)',
      ],
    })
    app.save(feriasEventos)

    // 7. documentos_colaborador
    const documentos = new Collection({
      name: 'documentos_colaborador',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'colaborador_id',
          type: 'relation',
          required: true,
          collectionId: colabCol.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: 'arquivo',
          type: 'file',
          maxSelect: 1,
          maxSize: 10485760, // 10MB
        },
        { name: 'descricao', type: 'text' },
        {
          name: 'tipo',
          type: 'select',
          values: [
            'Documento Pessoal',
            'Contrato',
            'Exame Admissional/Periódico',
            'Atestado',
            'Termo',
            'Outro',
          ],
          maxSelect: 1,
        },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_docs_colab ON documentos_colaborador (colaborador_id)'],
    })
    app.save(documentos)

    // 8. parametros_rh (para cálculos configuráveis: aquisitivo, concessão, dias férias, folga)
    const parametrosRh = new Collection({
      name: 'parametros_rh',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'chave', type: 'text', required: true },
        { name: 'valor', type: 'text', required: true },
        { name: 'descricao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_params_rh_chave ON parametros_rh (chave)'],
    })
    app.save(parametrosRh)
  },
  (app) => {
    const toDelete = [
      'parametros_rh',
      'documentos_colaborador',
      'ferias_eventos',
      'ferias_periodos',
      'folgas_movimentos',
      'contratos_trabalho',
      'colaboradores',
      'cargos',
    ]
    for (const name of toDelete) {
      try {
        const col = app.findCollectionByNameOrId(name)
        app.delete(col)
      } catch (_) {}
    }
  },
)
