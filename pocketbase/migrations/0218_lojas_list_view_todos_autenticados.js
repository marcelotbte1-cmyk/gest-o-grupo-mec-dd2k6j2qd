// 0218 — libera a LISTA COMPLETA da coleção 'lojas' (catálogo) a qualquer usuário autenticado.
// Causa: regras list/view da migração 0192 só liberavam a lista completa para
// Administrador/Financeiro/Auxiliar financeiro/RH; demais perfis recebiam somente
// as lojas com vínculo ativo em usuarios_lojas, travando o seletor de lojas de
// perfis de escritório/customizados (ex.: 'Compras/Mnt') em 1 loja.
// 'lojas' é catálogo (código, nome, segmento, cidade) sem dado sensível; o
// isolamento real de dados por loja permanece nas coleções de movimento.
// create/update/delete permanecem como estão.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lojas')
    const regra = "@request.auth.id != ''"
    col.listRule = regra
    col.viewRule = regra
    app.save(col)
  },
  (app) => {
    // Reverte para as regras da migração 0192 (com a exceção de 0196 mantida).
    const col = app.findCollectionByNameOrId('lojas')
    const regra =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'RH' || (@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= id) || (id = 'lasdb60j4uujslt' && @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= 'ntw4a5iaer4dvcg'))"
    col.listRule = regra
    col.viewRule = regra
    app.save(col)
  },
)
