/// Migração 0225 — Perdas: corrige deleteRule de perdas_registros (e produtos_catalogo).
/// A 0224 criou as coleções com deleteRule: null (superusuário apenas), o que fazia TODA
/// exclusão de lançamento em /perdas falhar com 403 para usuário autenticado comum.
/// Regra: qualquer usuário autenticado pode excluir — igual às demais regras da coleção.

migrate(
  (app) => {
    // ---------- perdas_registros ----------
    const registros = app.findCollectionByNameOrId('perdas_registros')
    if (registros.deleteRule !== "@request.auth.id != ''") {
      registros.deleteRule = "@request.auth.id != ''"
      app.save(registros)
      console.log("[0225] perdas_registros.deleteRule atualizada para @request.auth.id != ''")
    }

    // ---------- produtos_catalogo ----------
    // Mesma regra de origem (0224 criou com deleteRule: null); aplica a mesma correção
    // para que a exclusão de itens de catálogo também funcione para autenticados.
    const catalogo = app.findCollectionByNameOrId('produtos_catalogo')
    if (catalogo.deleteRule !== "@request.auth.id != ''") {
      catalogo.deleteRule = "@request.auth.id != ''"
      app.save(catalogo)
      console.log("[0225] produtos_catalogo.deleteRule atualizada para @request.auth.id != ''")
    }

    console.log('[0225] deleteRule de perdas aplicada.')
  },
  (app) => {
    // Down: volta ao estado original (deleteRule null = superusuário apenas)
    const registros = app.findCollectionByNameOrId('perdas_registros')
    registros.deleteRule = null
    app.save(registros)
    const catalogo = app.findCollectionByNameOrId('produtos_catalogo')
    catalogo.deleteRule = null
    app.save(catalogo)
  },
)
