migrate(
  (app) => {
    // 1. Criar coleções auxiliares administráveis para o RH
    // (a) rh_situacoes_colaborador
    if (!app.hasTable('rh_situacoes_colaborador')) {
      const colSituacoesColab = new Collection({
        name: 'rh_situacoes_colaborador',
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
        indexes: ['CREATE UNIQUE INDEX idx_rh_sit_colab_nome ON rh_situacoes_colaborador (nome)'],
      })
      app.save(colSituacoesColab)
    }

    // (b) rh_situacoes_contrato
    if (!app.hasTable('rh_situacoes_contrato')) {
      const colSituacoesContrato = new Collection({
        name: 'rh_situacoes_contrato',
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
        indexes: ['CREATE UNIQUE INDEX idx_rh_sit_contrato_nome ON rh_situacoes_contrato (nome)'],
      })
      app.save(colSituacoesContrato)
    }

    // (c) rh_tipos_movimentacao
    if (!app.hasTable('rh_tipos_movimentacao')) {
      const colTiposMov = new Collection({
        name: 'rh_tipos_movimentacao',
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
        indexes: ['CREATE UNIQUE INDEX idx_rh_tipos_mov_nome ON rh_tipos_movimentacao (nome)'],
      })
      app.save(colTiposMov)
    }

    // 2. Adicionar campo 'excluido_em' na coleção contratos_trabalho para Soft Delete
    try {
      const contratosCol = app.findCollectionByNameOrId('contratos_trabalho')
      if (!contratosCol.fields.getByName('excluido_em')) {
        contratosCol.fields.add(
          new DateField({
            name: 'excluido_em',
          }),
        )
        app.save(contratosCol)
      }
    } catch (e) {
      console.log('Aviso ao adicionar excluido_em em contratos_trabalho:', e)
    }

    // 3. Seed inicial dos dados das 3 coleções auxiliares com dados padrão
    // (a) Situações de Colaborador
    const colSitColab = app.findCollectionByNameOrId('rh_situacoes_colaborador')
    const situacoesColabSeed = ['Ativo', 'Inativo', 'Afastado', 'Em Férias']
    for (const nome of situacoesColabSeed) {
      try {
        app.findFirstRecordByData('rh_situacoes_colaborador', 'nome', nome)
      } catch (_) {
        const rec = new Record(colSitColab)
        rec.set('nome', nome)
        rec.set('ativo', true)
        app.save(rec)
      }
    }

    // (b) Situações de Contrato
    const colSitContrato = app.findCollectionByNameOrId('rh_situacoes_contrato')
    const situacoesContratoSeed = ['Ativo', 'Prorrogado', 'Efetivado', 'Rescindido', 'Suspenso']
    for (const nome of situacoesContratoSeed) {
      try {
        app.findFirstRecordByData('rh_situacoes_contrato', 'nome', nome)
      } catch (_) {
        const rec = new Record(colSitContrato)
        rec.set('nome', nome)
        rec.set('ativo', true)
        app.save(rec)
      }
    }

    // (c) 14 Tipos de Movimentação já existentes
    const colTipos = app.findCollectionByNameOrId('rh_tipos_movimentacao')
    const tiposSeed = [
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
    ]
    for (const nome of tiposSeed) {
      try {
        app.findFirstRecordByData('rh_tipos_movimentacao', 'nome', nome)
      } catch (_) {
        const rec = new Record(colTipos)
        rec.set('nome', nome)
        rec.set('ativo', true)
        app.save(rec)
      }
    }
  },
  (app) => {
    // Reversão
    try {
      const c1 = app.findCollectionByNameOrId('rh_tipos_movimentacao')
      app.delete(c1)
    } catch (_) {}
    try {
      const c2 = app.findCollectionByNameOrId('rh_situacoes_contrato')
      app.delete(c2)
    } catch (_) {}
    try {
      const c3 = app.findCollectionByNameOrId('rh_situacoes_colaborador')
      app.delete(c3)
    } catch (_) {}
  },
)
