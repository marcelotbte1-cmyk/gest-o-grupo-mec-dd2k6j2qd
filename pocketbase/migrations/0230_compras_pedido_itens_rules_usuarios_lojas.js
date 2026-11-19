// 0230 — Alinha as regras de API de compras_pedido_itens ao padrão de compras_pedidos
//
// Problema: as regras list/view/create/update/delete de compras_pedido_itens usavam
// @request.auth.loja_id = pedido_id.loja_id, mas a coleção users NÃO tem campo loja_id.
// A regra falha para qualquer perfil de loja e o POST /api/batch que grava os itens
// do rascunho aborta com 400 'Batch transaction failed'.
//
// Correção: mesmo padrão de compras_pedidos (0212) — perfis de escritório
// (@request.auth.perfil) OU vínculo ativo via @collection.usuarios_lojas com a
// loja do pedido (pedido_id.loja_id). Idempotente: apenas regrava as regras.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('compras_pedido_itens')

    const regraEscritorio =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
      "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || " +
      "@request.auth.perfil = 'Compras' || @request.auth.perfil = 'Compras/MNT' || @request.auth.perfil = 'Compras/Mnt'"

    const regraVinculoLoja =
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= pedido_id.loja_id'

    const regraBase =
      "@request.auth.id != '' && (" + regraEscritorio + ' || ' + regraVinculoLoja + ')'

    col.listRule = regraBase
    col.viewRule = regraBase
    col.createRule = regraBase
    col.updateRule = regraBase
    col.deleteRule = regraBase

    app.save(col)
  },
  (app) => {
    // down: restaura as regras anteriores (padrão quebrado com @request.auth.loja_id)
    const col = app.findCollectionByNameOrId('compras_pedido_itens')

    const regraEscritorio =
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
      "@request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || " +
      "@request.auth.perfil = 'Compras' || @request.auth.perfil = 'Compras/MNT' || @request.auth.perfil = 'Compras/Mnt'"

    const regraLoja = '@request.auth.loja_id = pedido_id.loja_id'
    const regraBase = "@request.auth.id != '' && (" + regraEscritorio + ' || ' + regraLoja + ')'
    const regraDelete = "@request.auth.id != '' && (" + regraEscritorio + ' || ' + regraLoja + ')'

    col.listRule = regraBase
    col.viewRule = regraBase
    col.createRule = regraBase
    col.updateRule = regraBase
    col.deleteRule = regraDelete

    app.save(col)
  },
)
