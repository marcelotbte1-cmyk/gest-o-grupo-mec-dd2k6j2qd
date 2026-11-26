// 0269 — Evolução dos módulos Pix Fornecedor e Fornecedor (L06/L11):
// auditoria, pagamento e fechamento de competência (formato Cartão da Empresa).
//
// - fornecedor_base (0268): novo campo chave_pix (text) + índice único loja+nome
//   (a 0268 criou o índice apontando para a tabela errada 'fornecedores_loja').
// - pix_fornecedor: status_pagamento (a_pagar/pago), pago_em (date), pago_por
//   (relation users), auditado (bool), auditado_em (date), auditado_por (relation users).
//   Lançamentos antigos são backfillados como 'a_pagar'.
// - fornecedor_valores (0268): campos de auditoria — o lançamento do módulo
//   Fornecedor nasce 'pago' (dinheiro direto na loja) e só falta auditar.
// - competencias_fechadas: coleção nova, unique loja+modulo+mes. NÃO mexe no
//   fechamento de Cartão da Empresa/despesas (coleção do Cartão permanece intocada).
//
// IMPORTANTE (JSVM): $app NÃO existe no corpo top-level de uma migração — dentro
// do migrate((app) => ...) usa-se o `app` recebido. Nenhuma gravação usa
// Record.set(objeto) nem transação. Idempotente: cada passo verifica se o
// campo/coleção/índice já existe antes de gravar.
migrate(
  (app) => {
    // ---- 1. fornecedor_base.chave_pix + índice único correto ---------------
    const fornCol = app.findCollectionByNameOrId('fornecedor_base')
    if (!fornCol.fields.getByName('chave_pix')) {
      fornCol.fields.add(new TextField({ name: 'chave_pix', max: 0, required: false }))
      app.save(fornCol)
    }
    const temIndiceLojaNome = (fornCol.indexes || []).some(
      (ix) => String(ix).indexOf('idx_forn_loja_nome') !== -1,
    )
    if (!temIndiceLojaNome) {
      const colIdx = app.findCollectionByNameOrId('fornecedor_base')
      colIdx.indexes.push(
        'CREATE UNIQUE INDEX idx_forn_loja_nome ON fornecedor_base (loja_atuante_id, nome)',
      )
      try {
        app.save(colIdx)
      } catch (erroIndice) {
        // não bloqueia o deploy se houver duplicidade de nomes na base existente
        console.warn('0269: índice único loja+nome não criado', erroIndice)
      }
    }

    // ---- 2. pix_fornecedor: pagamento e auditoria --------------------------
    const pixCol = app.findCollectionByNameOrId('pix_fornecedor')
    const camposPix = [
      [
        'status_pagamento',
        new SelectField({ name: 'status_pagamento', maxSelect: 1, values: ['a_pagar', 'pago'] }),
      ],
      ['pago_em', new DateField({ name: 'pago_em' })],
      [
        'pago_por',
        new RelationField({ name: 'pago_por', collectionId: '_pb_users_auth_', maxSelect: 1 }),
      ],
      ['auditado', new BoolField({ name: 'auditado' })],
      ['auditado_em', new DateField({ name: 'auditado_em' })],
      [
        'auditado_por',
        new RelationField({ name: 'auditado_por', collectionId: '_pb_users_auth_', maxSelect: 1 }),
      ],
    ]
    let pixMudou = false
    for (let i = 0; i < camposPix.length; i++) {
      if (!pixCol.fields.getByName(camposPix[i][0])) {
        pixCol.fields.add(camposPix[i][1])
        pixMudou = true
      }
    }
    if (pixMudou) app.save(pixCol)

    // Backfill: lançamento PIX anterior à evolução vira 'a_pagar'
    let antigos = []
    try {
      antigos = app.findRecordsByFilter(
        'pix_fornecedor',
        "status_pagamento = '' || status_pagamento = null",
        '-created',
        500,
        0,
      )
    } catch (erroConsulta) {
      console.warn('0269: consulta do backfill falhou', erroConsulta)
      antigos = []
    }
    for (let a = 0; a < antigos.length; a++) {
      try {
        antigos[a].set('status_pagamento', 'a_pagar')
        app.save(antigos[a])
      } catch (erroBackfill) {
        console.warn('0269: falha no backfill de status_pagamento', erroBackfill)
      }
    }

    // ---- 3. fornecedor_valores: campos de auditoria ------------------------
    const valCol = app.findCollectionByNameOrId('fornecedor_valores')
    const camposAud = [
      ['auditado', new BoolField({ name: 'auditado' })],
      ['auditado_em', new DateField({ name: 'auditado_em' })],
      [
        'auditado_por',
        new RelationField({ name: 'auditado_por', collectionId: '_pb_users_auth_', maxSelect: 1 }),
      ],
    ]
    let valMudou = false
    for (let i = 0; i < camposAud.length; i++) {
      if (!valCol.fields.getByName(camposAud[i][0])) {
        valCol.fields.add(camposAud[i][1])
        valMudou = true
      }
    }
    if (valMudou) app.save(valCol)

    // ---- 4. competencias_fechadas ------------------------------------------
    if (!app.hasTable('competencias_fechadas')) {
      const lojasCol = app.findCollectionByNameOrId('lojas')

      const regraEscritorio =
        "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
        "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Auxiliar Financeiro'"

      const regraVinculoLoja =
        '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
        '@collection.usuarios_lojas.ativo ?= true && ' +
        '@collection.usuarios_lojas.loja_id ?= loja_id'

      const regraLeitura =
        "@request.auth.id != '' && (" + regraEscritorio + ' || ' + regraVinculoLoja + ')'

      const col = new Collection({
        name: 'competencias_fechadas',
        type: 'base',
        listRule: regraLeitura,
        viewRule: regraLeitura,
        // fechar/reabrir competência é ação do escritório (Financeiro/Admin)
        createRule: "@request.auth.id != '' && (" + regraEscritorio + ')',
        updateRule: "@request.auth.id != '' && (" + regraEscritorio + ')',
        deleteRule: "@request.auth.id != '' && (" + regraEscritorio + ')',
        fields: [
          {
            name: 'loja_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          {
            name: 'modulo',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['pix_fornecedor', 'fornecedores'],
          },
          { name: 'mes', type: 'text', required: true },
          { name: 'fechado_em', type: 'date' },
          {
            name: 'fechado_por',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          // competência única por loja + módulo + mês
          'CREATE UNIQUE INDEX idx_competencias_fechadas_unica ON competencias_fechadas (loja_id, modulo, mes)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('competencias_fechadas')
      if (col) app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('pix_fornecedor')
      if (col) {
        const nomes = [
          'status_pagamento',
          'pago_em',
          'pago_por',
          'auditado',
          'auditado_em',
          'auditado_por',
        ]
        for (let i = 0; i < nomes.length; i++) {
          try {
            col.fields.removeByName(nomes[i])
          } catch (_) {}
        }
        app.save(col)
      }
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('fornecedor_valores')
      if (col) {
        const nomes = ['auditado', 'auditado_em', 'auditado_por']
        for (let i = 0; i < nomes.length; i++) {
          try {
            col.fields.removeByName(nomes[i])
          } catch (_) {}
        }
        app.save(col)
      }
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('fornecedor_base')
      if (col) {
        try {
          col.fields.removeByName('chave_pix')
        } catch (_) {}
        const semIndice = (col.indexes || []).filter(
          (ix) => String(ix).indexOf('idx_forn_loja_nome') === -1,
        )
        if (semIndice.length !== (col.indexes || []).length) {
          col.indexes = semIndice
        }
        app.save(col)
      }
    } catch (_) {}
  },
)
