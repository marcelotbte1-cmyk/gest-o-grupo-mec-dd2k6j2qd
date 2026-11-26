// 0268 — Coleções dos novos módulos "Pix Fornecedor" e "Fornecedor" (SOMENTE L06 e L11)
//
// Segue o padrão do Mercado Semanal (0212) e das Perdas (0224): coleções base com
// loja_atuante_id (relation lojas) e regras de API por perfil de escritório OU vínculo
// ativo via @collection.usuarios_lojas (padrão da migração 0230 — NUNCA
// @request.auth.loja_id, users não tem loja_id e a regra quebra o batch com 400).
//
// fornecedor_base: base de fornecedores por loja (aba FORNECEDOR da planilha) —
//   alimenta o select de fornecedor da tela de PIX.
// pix_fornecedor: pagamentos via PIX (aba PIX da planilha).
// fornecedor_valores: valores consolidados por fornecedor/mês (aba VALORES
//   CONSOLIDADOS da planilha) — visão consolidada do módulo Fornecedor.
//
// Idempotente: só cria quando a tabela não existe. Nenhum dado de planilha é
// embutido aqui — a carga real acontece pelo importador na tela.
migrate(
  (app) => {
    const lojasCol = app.findCollectionByNameOrId('lojas')

    const regraEscritorio =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
      "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Auxiliar Financeiro'"

    const regraVinculoLoja =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= loja_atuante_id'

    const regraBase =
      "@request.auth.id != '' && (" + regraEscritorio + ' || ' + regraVinculoLoja + ')'

    // 1. fornecedor_base — base de fornecedores por loja (L06/L11)
    if (!app.hasTable('fornecedor_base')) {
      const fornCol = new Collection({
        name: 'fornecedor_base',
        type: 'base',
        listRule: regraBase,
        viewRule: regraBase,
        createRule: regraBase,
        updateRule: regraBase,
        deleteRule: regraBase,
        fields: [
          {
            name: 'loja_atuante_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          { name: 'nome', type: 'text', required: true },
          { name: 'contato', type: 'text' },
          { name: 'telefone', type: 'text' },
          { name: 'documento', type: 'text' },
          { name: 'valor_referencia', type: 'number' },
          { name: 'observacao', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          // chave única de importação: loja + nome (importar 2x não duplica)
          'CREATE UNIQUE INDEX idx_forn_loja_nome ON fornecedores_loja (loja_atuante_id, nome)',
        ],
      })
      app.save(fornCol)
    }

    // 3. fornecedor_valores — valores consolidados por fornecedor/mês (L06/L11)
    if (!app.hasTable('fornecedor_valores')) {
      const valCol = new Collection({
        name: 'fornecedor_valores',
        type: 'base',
        listRule: regraBase,
        viewRule: regraBase,
        createRule: regraBase,
        updateRule: regraBase,
        deleteRule: regraBase,
        fields: [
          {
            name: 'loja_atuante_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          { name: 'mes', type: 'text', required: true },
          { name: 'fornecedor', type: 'text', required: true },
          { name: 'categoria', type: 'text' },
          { name: 'valor', type: 'number', required: true },
          { name: 'quantidade', type: 'number' },
          { name: 'observacao', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_fval_loja_mes ON fornecedor_valores (loja_atuante_id, mes)',
          // chave única de importação: loja + mês + fornecedor + categoria
          'CREATE UNIQUE INDEX idx_fval_unica ON fornecedor_valores (loja_atuante_id, mes, fornecedor, categoria)',
        ],
      })
      app.save(valCol)
    }

    // 2. pix_fornecedor — controle de pagamentos via PIX por loja (L06/L11)
    if (!app.hasTable('pix_fornecedor')) {
      const fornCol = app.findCollectionByNameOrId('fornecedor_base')

      const pixCol = new Collection({
        name: 'pix_fornecedor',
        type: 'base',
        listRule: regraBase,
        viewRule: regraBase,
        createRule: regraBase,
        updateRule: regraBase,
        deleteRule: regraBase,
        fields: [
          {
            name: 'loja_atuante_id',
            type: 'relation',
            required: true,
            collectionId: lojasCol.id,
            maxSelect: 1,
          },
          {
            name: 'fornecedor_id',
            type: 'relation',
            collectionId: fornCol.id,
            maxSelect: 1,
          },
          { name: 'fornecedor_nome', type: 'text', required: true },
          { name: 'data', type: 'date', required: true },
          { name: 'valor', type: 'number', required: true },
          {
            name: 'status',
            type: 'select',
            values: ['Pendente', 'Pago', 'Cancelado'],
            maxSelect: 1,
          },
          { name: 'descricao', type: 'text' },
          { name: 'chave_pix', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_pix_forn_loja_data ON pix_fornecedor (loja_atuante_id, data)',
          'CREATE INDEX idx_pix_forn_status ON pix_fornecedor (status)',
          // chave única de importação: loja + data + fornecedor (importar 2x não duplica)
          'CREATE UNIQUE INDEX idx_pix_forn_unica ON pix_fornecedor (loja_atuante_id, data, fornecedor_nome)',
        ],
      })
      app.save(pixCol)
    }
  },
  (app) => {
    try {
      const pix = app.findCollectionByNameOrId('pix_fornecedor')
      if (pix) app.delete(pix)
    } catch (_) {}
    try {
      const val = app.findCollectionByNameOrId('fornecedor_valores')
      if (val) app.delete(val)
    } catch (_) {}
    try {
      const forn = app.findCollectionByNameOrId('fornecedor_base')
      if (forn) app.delete(forn)
    } catch (_) {}
  },
)
