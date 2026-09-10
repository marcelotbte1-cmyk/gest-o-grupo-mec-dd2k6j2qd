migrate(
  (app) => {
    const colabCol = app.findCollectionByNameOrId('colaboradores')
    const empresasCol = app.findCollectionByNameOrId('empresas')
    const lojasCol = app.findCollectionByNameOrId('lojas')
    const cargosCol = app.findCollectionByNameOrId('cargos')
    const docsCol = app.findCollectionByNameOrId('documentos_colaborador')
    const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

    const colaboradorMovimentacoes = new Collection({
      name: 'colaborador_movimentacoes',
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
          name: 'tipo',
          type: 'select',
          values: [
            'Admissão',
            'Alteração de cargo/função',
            'Promoção',
            'Transferência de Loja Atuante',
            'Transferência de Loja de Registro',
            'Transferência entre CNPJs',
            'Alteração salarial',
            'Alteração de jornada/carga horária',
            'Afastamento',
            'Retorno de afastamento',
            'Rescisão',
            'Recontratação',
            'Alteração contratual',
            'Outro',
          ],
          maxSelect: 1,
          required: true,
        },
        {
          name: 'data_vigencia',
          type: 'date',
          required: true,
        },
        {
          name: 'cnpj_anterior_id',
          type: 'relation',
          collectionId: empresasCol.id,
          maxSelect: 1,
        },
        {
          name: 'cnpj_novo_id',
          type: 'relation',
          collectionId: empresasCol.id,
          maxSelect: 1,
        },
        {
          name: 'loja_registro_anterior_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        {
          name: 'loja_registro_nova_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        {
          name: 'loja_atuante_anterior_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        {
          name: 'loja_atuante_nova_id',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 1,
        },
        {
          name: 'cargo_anterior_id',
          type: 'relation',
          collectionId: cargosCol.id,
          maxSelect: 1,
        },
        {
          name: 'cargo_novo_id',
          type: 'relation',
          collectionId: cargosCol.id,
          maxSelect: 1,
        },
        {
          name: 'salario_anterior',
          type: 'number',
        },
        {
          name: 'salario_novo',
          type: 'number',
        },
        {
          name: 'jornada_anterior',
          type: 'text',
        },
        {
          name: 'jornada_nova',
          type: 'text',
        },
        {
          name: 'motivo',
          type: 'text',
        },
        {
          name: 'observacoes',
          type: 'text',
        },
        {
          name: 'documento_id',
          type: 'relation',
          collectionId: docsCol.id,
          maxSelect: 1,
        },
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
        'CREATE INDEX idx_colab_mov_colab ON colaborador_movimentacoes (colaborador_id)',
        'CREATE INDEX idx_colab_mov_tipo ON colaborador_movimentacoes (tipo)',
        'CREATE INDEX idx_colab_mov_vigencia ON colaborador_movimentacoes (data_vigencia)',
      ],
    })

    app.save(colaboradorMovimentacoes)
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('colaborador_movimentacoes')
      app.delete(col)
    } catch (_) {}
  },
)
