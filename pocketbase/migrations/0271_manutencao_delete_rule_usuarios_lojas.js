// 0271 — Corrige a regra de EXCLUSÃO de manutencao_corretiva e manutencao_preventiva
//
// Problema: o perfil Compras/Logística vê o botão excluir nas listas de
// manutenção (corrige/preventiva), mas o servidor rejeita — a deleteRule aceita
// somente perfis Administrador e Financeiro via @request.auth.perfil.
//
// Correção: mantém listRule/viewRule/createRule/updateRule EXATAMENTE como
// estão e regrava apenas a deleteRule aceitando também o vínculo do usuário
// com a loja do registro, no padrão da migração 0230:
//   @collection.usuarios_lojas.usuario_id ?= @request.auth.id &&
//   @collection.usuarios_lojas.ativo ?= true &&
//   @collection.usuarios_lojas.loja_id ?= loja_id
// Administrador e Financeiro continuam sempre permitidos. NUNCA usar
// @request.auth.loja_id (users NÃO tem campo loja_id — quebra batch com 400).
// Idempotente: apenas regrava a deleteRule.
migrate(
  (app) => {
    const regraDelete =
      "@request.auth.id != '' && (" +
      "@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || " +
      '@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ' +
      '@collection.usuarios_lojas.ativo ?= true && ' +
      '@collection.usuarios_lojas.loja_id ?= loja_id)'

    const corretiva = app.findCollectionByNameOrId('manutencao_corretiva')
    corretiva.deleteRule = regraDelete
    app.save(corretiva)

    const preventiva = app.findCollectionByNameOrId('manutencao_preventiva')
    preventiva.deleteRule = regraDelete
    app.save(preventiva)
  },
  (app) => {
    // down: restaura a deleteRule anterior (só Administrador/Financeiro)
    const regraDeleteAnterior =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"

    const corretiva = app.findCollectionByNameOrId('manutencao_corretiva')
    corretiva.deleteRule = regraDeleteAnterior
    app.save(corretiva)

    const preventiva = app.findCollectionByNameOrId('manutencao_preventiva')
    preventiva.deleteRule = regraDeleteAnterior
    app.save(preventiva)
  },
)
