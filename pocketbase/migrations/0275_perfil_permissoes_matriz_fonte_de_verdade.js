// 0275 — MATRIZ DE PERMISSÕES COMO FONTE DE VERDADE (Fase 1 — só dados e regras).
//
// 1) Nova coleção perfil_permissoes: uma linha por (perfil, módulo, ação) com
//    permitido=true/false. Fonte de verdade das regras do servidor.
//    Regra de API: só Administrador/Financeiro listam e gerenciam a coleção.
// 2) Backfill idempotente a partir do formato atual da matriz
//    (parametros_rh.chave='permissoes_granulares_config', formato
//    {perfil: {modulo: {visualizar,criar,editar,excluir}}}), espelhando o que já
//    funciona hoje — incluindo o perfil 'Compras/Mnt'. Perfis da matriz com
//    módulo indefinido recebem as 4 ações com permitido=false (negação explícita).
//    Existe um limite no formato antigo: a matriz guarda o PERFIL DO USUÁRIO
//    (users.perfil), não o perfil do vínculo da loja (usuarios_lojas.perfil).
//    Na regra de API cruzamos pelas DUAS fontes (perfil do vínculo OU perfil do
//    usuário — ver regraVinculoComMatriz abaixo).
// 3) Regra delete das coleções cartao_empresa_lancamentos, manutencao_corretiva,
//    manutencao_preventiva e pix_fornecedor aceita:
//      Administrador OU Financeiro OU (vínculo ativo em usuarios_lojas na loja
//      do registro && existir perfil_permissoes do perfil do vínculo OU do perfil
//      do usuário com modulo do módulo e acao='excluir' e permitido=true).
//    Padrão 0230/0271 via @collection.usuarios_lojas — NUNCA
//    @request.auth.loja_id (users não tem loja_id — quebra o batch com 400).
//
// IMPORTANTE (JSVM): $app NÃO existe no corpo top-level da migração — usa-se o
// `app` recebido. Nenhuma gravação usa Record.set(objeto) nem transação: set
// campo a campo e app.save(rec) direto. Idempotente: cada passo verifica antes
// de gravar.
migrate(
  (app) => {
    // ---- 1. Coleção perfil_permissoes --------------------------------------
    let colPerf
    try {
      colPerf = app.findCollectionByNameOrId('perfil_permissoes')
    } catch (_) {
      colPerf = null
    }
    if (!colPerf) {
      const regraGerir =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"
      colPerf = new Collection({
        name: 'perfil_permissoes',
        type: 'base',
        listRule: regraGerir,
        viewRule: regraGerir,
        createRule: regraGerir,
        updateRule: regraGerir,
        deleteRule: regraGerir,
        fields: [
          { name: 'perfil', type: 'text', required: true },
          { name: 'modulo', type: 'text', required: true },
          {
            name: 'acao',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['visualizar', 'criar', 'editar', 'excluir'],
          },
          { name: 'permitido', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          // uma linha por perfil + módulo + ação
          'CREATE UNIQUE INDEX idx_perfil_perm_unica ON perfil_permissoes (perfil, modulo, acao)',
        ],
      })
      app.save(colPerf)
    }

    // ---- 2. Backfill da matriz ---------------------------------------------
    // Formato atual: {perfil: {modulo: {visualizar,criar,editar,excluir}}}
    let matriz = null
    try {
      const reg = app.findFirstRecordByFilter(
        'parametros_rh',
        "chave = 'permissoes_granulares_config'",
      )
      if (reg) {
        const bruto = reg.getString('valor')
        if (bruto) matriz = JSON.parse(bruto)
      }
    } catch (_) {
      matriz = null
    }

    let inseridos = 0
    let atualizados = 0
    if (matriz && typeof matriz === 'object') {
      const acoes = ['visualizar', 'criar', 'editar', 'excluir']
      const colPp = app.findCollectionByNameOrId('perfil_permissoes')
      for (const perfil of Object.keys(matriz)) {
        const modulosPerfil = matriz[perfil]
        if (!modulosPerfil || typeof modulosPerfil !== 'object') continue
        for (const modulo of Object.keys(modulosPerfil)) {
          const acoesModulo = modulosPerfil[modulo] || {}
          for (const acao of acoes) {
            const permitido = Boolean(acoesModulo[acao])
            const filtro =
              "perfil = '" +
              perfil.replace(/'/g, "\\'") +
              "' && modulo = '" +
              modulo.replace(/'/g, "\\'") +
              "' && acao = '" +
              acao +
              "'"
            let existente = []
            try {
              existente = app.findRecordsByFilter('perfil_permissoes', filtro, '', 1, 0)
            } catch (_) {
              existente = []
            }
            if (existente.length > 0) {
              if (existente[0].getBool('permitido') !== permitido) {
                existente[0].set('permitido', permitido)
                app.save(existente[0])
                atualizados++
              }
              continue
            }
            const novo = new Record(colPp)
            novo.set('perfil', perfil)
            novo.set('modulo', modulo)
            novo.set('acao', acao)
            novo.set('permitido', permitido)
            app.save(novo)
            inseridos++
          }
        }
      }
    }
    console.log(
      '0275: perfil_permissoes backfill — inseridos ' + inseridos + ', atualizados ' + atualizados,
    )

    // ---- 3. Regra delete das 4 coleções ------------------------------------
    // Perfil do vínculo (usuarios_lojas.perfil) OU perfil do usuário
    // (users.perfil via @request.auth.perfil) tem 'excluir' permitido na matriz
    // para o MÓDULO da coleção (o módulo entra como literal — as coleções não
    // têm campo modulo; Manutenção corretiva e preventiva compartilham o módulo
    // 'manutencao' da matriz).
    const regraVinculoComMatriz = (campoLoja, idModulo) =>
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= ' +
      campoLoja +
      ' && (@collection.perfil_permissoes.perfil ?= @collection.usuarios_lojas.perfil || ' +
      '@collection.perfil_permissoes.perfil ?= @request.auth.perfil) && ' +
      "@collection.perfil_permissoes.modulo ?= '" +
      idModulo +
      "' && " +
      "@collection.perfil_permissoes.acao ?= 'excluir' && " +
      '@collection.perfil_permissoes.permitido ?= true'

    const regraDelete = (campoLoja, idModulo) =>
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || " +
      "@request.auth.perfil = 'Financeiro' || " +
      regraVinculoComMatriz(campoLoja, idModulo) +
      ')'

    // ---- 2b. Recriar pix_fornecedor se perdida ------------------------------
    // A coleção criada pela 0268 não existe mais no banco live (o módulo PIX
    // inteiro falharia com 404). Recria com a MESMA definição da 0268+0269
    // (campos e regras de list/view/create/update idênticas à regraBase) e a
    // regra delete nova da matriz. Idempotente: só cria quando não existe.
    let colPix = null
    try {
      colPix = app.findCollectionByNameOrId('pix_fornecedor')
    } catch (_) {
      colPix = null
    }
    if (!colPix) {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      const fornBaseCol = app.findCollectionByNameOrId('fornecedor_base')
      const regraEscritorioPix =
        "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
        "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Auxiliar Financeiro'"
      const regraVinculoLojaPix =
        '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
        '@collection.usuarios_lojas.ativo ?= true && ' +
        '@collection.usuarios_lojas.loja_id ?= loja_atuante_id'
      const regraBasePix =
        "@request.auth.id != '' && (" + regraEscritorioPix + ' || ' + regraVinculoLojaPix + ')'
      colPix = new Collection({
        name: 'pix_fornecedor',
        type: 'base',
        listRule: regraBasePix,
        viewRule: regraBasePix,
        createRule: regraBasePix,
        updateRule: regraBasePix,
        deleteRule: regraBasePix,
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
            collectionId: fornBaseCol.id,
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
          {
            name: 'status_pagamento',
            type: 'select',
            maxSelect: 1,
            values: ['a_pagar', 'pago'],
          },
          { name: 'pago_em', type: 'date' },
          {
            name: 'pago_por',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'auditado', type: 'bool' },
          { name: 'auditado_em', type: 'date' },
          {
            name: 'auditado_por',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_pix_forn_loja_data ON pix_fornecedor (loja_atuante_id, data)',
          'CREATE INDEX idx_pix_forn_status ON pix_fornecedor (status)',
          'CREATE UNIQUE INDEX idx_pix_forn_unica ON pix_fornecedor (loja_atuante_id, data, fornecedor_nome)',
        ],
      })
      app.save(colPix)
      console.log('0275: coleção pix_fornecedor recriada (perdida do banco live)')
    }

    // (cartao_empresa_lancamentos fica fora: não tem campo loja_id — o rateio
    // vive em lojas_ids, campo json — e recebe a regraCartao exclusiva abaixo.)
    const alvos = [
      ['manutencao_corretiva', 'loja_id', 'manutencao'],
      ['manutencao_preventiva', 'loja_id', 'manutencao'],
      ['pix_fornecedor', 'loja_atuante_id', 'pix_fornecedor'],
    ]
    // Cartão da Empresa: lancamentos não tem loja_id — a loja vive no rateio
    // (lojas_ids, json de ids). O vínculo precisa casar com UMA loja do rateio;
    // para a regra não exigir que TODOS os @collection.usuarios_lojas do usuário
    // apontem para o rateio (match-all dos ?= sobre campo multivalorado), o
    // cruzamento loja×rateio fica num OR por igualdade ?= em ambos os lados.
    const regraCartao =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || " +
      "@request.auth.perfil = 'Financeiro' || " +
      '(@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= lojas_ids) && ' +
      '(@collection.perfil_permissoes.perfil ?= @collection.usuarios_lojas.perfil || ' +
      '@collection.perfil_permissoes.perfil ?= @request.auth.perfil) && ' +
      "@collection.perfil_permissoes.modulo ?= 'cartao_empresa' && " +
      "@collection.perfil_permissoes.acao ?= 'excluir' && " +
      '@collection.perfil_permissoes.permitido ?= true)'
    for (let i = 0; i < alvos.length; i++) {
      const col = app.findCollectionByNameOrId(alvos[i][0])
      col.deleteRule = regraDelete(alvos[i][1], alvos[i][2])
      app.save(col)
      console.log('0275: deleteRule reescrita — ' + alvos[i][0])
    }

    const colCartaoFinal = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
    colCartaoFinal.deleteRule = regraCartao
    app.save(colCartaoFinal)
    console.log('0275: deleteRule reescrita — cartao_empresa_lancamentos (rateio lojas_ids)')
  },
  (app) => {
    // Down: restaura as regras delete anteriores. A coleção perfil_permissoes
    // permanece (dados úteis para a Fase 2); regra antiga da Manutenção:
    // escritório OU vínculo ativo; Cartão: só escritório; PIX: vínculo ativo.
    const regraVinculo = (campoLoja) =>
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= ' +
      campoLoja
    try {
      const col = app.findCollectionByNameOrId('manutencao_corretiva')
      col.deleteRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || " +
        "@request.auth.perfil = 'Financeiro' || " +
        regraVinculo('loja_id') +
        ')'
      app.save(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('manutencao_preventiva')
      col.deleteRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || " +
        "@request.auth.perfil = 'Financeiro' || " +
        regraVinculo('loja_id') +
        ')'
      app.save(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('cartao_empresa_lancamentos')
      col.deleteRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || " +
        "@request.auth.perfil = 'Financeiro')"
      app.save(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('pix_fornecedor')
      col.deleteRule =
        "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || " +
        "@request.auth.perfil = 'Financeiro' || " +
        regraVinculo('loja_atuante_id') +
        ')'
      app.save(col)
    } catch (_) {}
  },
)
