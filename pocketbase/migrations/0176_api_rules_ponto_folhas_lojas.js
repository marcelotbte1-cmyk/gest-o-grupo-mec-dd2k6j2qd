migrate(
  (app) => {
    // 1. ponto_folhas
    const pontoFolhas = app.findCollectionByNameOrId('ponto_folhas')
    if (pontoFolhas) {
      pontoFolhas.viewRule = "@request.auth.id != ''"
      pontoFolhas.updateRule = "@request.auth.id != ''"
      if (!pontoFolhas.listRule) {
        pontoFolhas.listRule = "@request.auth.id != ''"
      }
      app.save(pontoFolhas)
    }

    // 2. ponto_lancamentos_diarios
    const pontoLancamentos = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    if (pontoLancamentos) {
      pontoLancamentos.viewRule = "@request.auth.id != ''"
      if (!pontoLancamentos.listRule) {
        pontoLancamentos.listRule = "@request.auth.id != ''"
      }
      if (!pontoLancamentos.updateRule) {
        pontoLancamentos.updateRule = "@request.auth.id != ''"
      }
      app.save(pontoLancamentos)
    }

    // 3. colaboradores
    const colaboradores = app.findCollectionByNameOrId('colaboradores')
    if (colaboradores) {
      if (!colaboradores.viewRule) {
        colaboradores.viewRule = "@request.auth.id != ''"
      }
      if (!colaboradores.listRule) {
        colaboradores.listRule = "@request.auth.id != ''"
      }
      app.save(colaboradores)
    }

    // 4. lojas
    const lojas = app.findCollectionByNameOrId('lojas')
    if (lojas) {
      lojas.viewRule = "@request.auth.id != ''"
      lojas.listRule = "@request.auth.id != ''"
      app.save(lojas)
    }
  },
  (app) => {
    // Rollback para estado anterior se necessário
    const pontoFolhas = app.findCollectionByNameOrId('ponto_folhas')
    if (pontoFolhas) {
      pontoFolhas.viewRule = null
      pontoFolhas.updateRule = null
      app.save(pontoFolhas)
    }

    const pontoLancamentos = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    if (pontoLancamentos) {
      pontoLancamentos.viewRule = null
      app.save(pontoLancamentos)
    }

    const lojas = app.findCollectionByNameOrId('lojas')
    if (lojas) {
      lojas.viewRule = null
      lojas.listRule = null
      app.save(lojas)
    }
  },
)
