migrate(
  (app) => {
    // Isolamento da coleção 'lojas' e extensão das regras das coleções de 'metas'
    // com a EXCEÇÃO CANAIS EXCLUSIVA para quem tem vínculo ativo com a Loja 02 (Cacau Show Centro I).
    //
    // Regra de Negócio:
    // 1. Administrador, Financeiro, Auxiliar financeiro e RH:
    //    Mantêm visão irrestrita multi-loja (list e view de todas as lojas e metas).
    // 2. Perfis de loja (Loja / Gerente / Gerente de Loja / Funcionário):
    //    Apenas as lojas onde possuem vínculo ativo em 'usuarios_lojas'.
    // 3. Exceção Canais:
    //    A loja CANAIS (e seus registros em metas_mensais, metas_distribuicao_diaria, metas_lojas_config e metas)
    //    também fica visível para quem tem vínculo ativo com a Loja 02 (Cacau Show Centro I).
    //    Nenhuma outra loja vê Canais.
    // 4. Create/Update/Delete existentes permanecem inalterados.

    // Localizar IDs das lojas L02 e CANAIS
    let l02Id = ''
    let canaisId = ''

    try {
      const l02Rec = app.findFirstRecordByData('lojas', 'codigo', 'Loja 02')
      if (l02Rec) l02Id = l02Rec.id
    } catch (_) {}

    try {
      const canaisRec = app.findFirstRecordByData('lojas', 'codigo', 'CANAIS')
      if (canaisRec) canaisId = canaisRec.id
    } catch (_) {}

    // Fallback se não encontrar por codigo exato
    if (!l02Id) {
      try {
        const records = app.findRecordsByFilter(
          'lojas',
          "codigo ~ '02' || nome ~ 'Centro I'",
          '',
          1,
        )
        if (records && records.length > 0) l02Id = records[0].id
      } catch (_) {}
    }

    if (!canaisId) {
      try {
        const records = app.findRecordsByFilter(
          'lojas',
          "codigo = 'CANAIS' || nome ~ 'Canais'",
          '',
          1,
        )
        if (records && records.length > 0) canaisId = records[0].id
      } catch (_) {}
    }

    console.log(`[0196_isolamento_lojas_metas] Loja 02 ID: ${l02Id}, Canais ID: ${canaisId}`)

    // Clausula para perfis irrestritos
    const condicaoIrrestrita =
      `@request.auth.perfil = 'Administrador' || ` +
      `@request.auth.perfil = 'Financeiro' || ` +
      `@request.auth.perfil = 'Auxiliar financeiro' || ` +
      `@request.auth.perfil = 'RH'`

    // Clausula para vínculo direto com a loja do registro
    const condicaoVinculoDireto = (campoLoja) =>
      `(@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= ${campoLoja})`

    // Clausula da exceção Canais para quem tem vínculo com a Loja 02
    // Se o registro for da loja CANAIS, e o usuário tiver vínculo ativo com a L02, libera a leitura.
    let condicaoExcecaoCanais = ''
    if (l02Id && canaisId) {
      condicaoExcecaoCanais = (campoLoja) =>
        `(${campoLoja} = '${canaisId}' && @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= '${l02Id}')`
    } else {
      // Fallback dinâmico caso os IDs não estejam fixados
      condicaoExcecaoCanais = (campoLoja) =>
        `(${campoLoja}.codigo = 'CANAIS' && @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id.codigo ?= 'Loja 02')`
    }

    // Montar regra completa de leitura (list/view) para coleção 'lojas' (onde o campo da loja é 'id')
    const regraLojasList =
      `@request.auth.id != '' && (` +
      `${condicaoIrrestrita} || ` +
      `${condicaoVinculoDireto('id')} || ` +
      `${condicaoExcecaoCanais('id')}` +
      `)`

    // Montar regra completa de leitura (list/view) para coleções que possuem campo 'loja_id'
    const regraMetasLojaIdList =
      `@request.auth.id != '' && (` +
      `${condicaoIrrestrita} || ` +
      `${condicaoVinculoDireto('loja_id')} || ` +
      `${condicaoExcecaoCanais('loja_id')}` +
      `)`

    // 1. Atualizar coleção 'lojas' (somente listRule e viewRule)
    const colLojas = app.findCollectionByNameOrId('lojas')
    if (colLojas) {
      colLojas.listRule = regraLojasList
      colLojas.viewRule = regraLojasList
      // create/update/delete permanecem como estavam (ou apenas autenticado/admin)
      app.save(colLojas)
      console.log('[0196_isolamento_lojas_metas] Regras de lojas atualizadas com sucesso')
    }

    // 2. Atualizar coleção 'metas' (legada)
    const colMetas = app.findCollectionByNameOrId('metas')
    if (colMetas) {
      colMetas.listRule = regraMetasLojaIdList
      colMetas.viewRule = regraMetasLojaIdList
      app.save(colMetas)
      console.log('[0196_isolamento_lojas_metas] Regras de metas atualizadas com sucesso')
    }

    // 3. Atualizar coleção 'metas_mensais'
    const colMetasMensais = app.findCollectionByNameOrId('metas_mensais')
    if (colMetasMensais) {
      colMetasMensais.listRule = regraMetasLojaIdList
      colMetasMensais.viewRule = regraMetasLojaIdList
      app.save(colMetasMensais)
      console.log('[0196_isolamento_lojas_metas] Regras de metas_mensais atualizadas com sucesso')
    }

    // 4. Atualizar coleção 'metas_distribuicao_diaria'
    const colMetasDistr = app.findCollectionByNameOrId('metas_distribuicao_diaria')
    if (colMetasDistr) {
      colMetasDistr.listRule = regraMetasLojaIdList
      colMetasDistr.viewRule = regraMetasLojaIdList
      app.save(colMetasDistr)
      console.log(
        '[0196_isolamento_lojas_metas] Regras de metas_distribuicao_diaria atualizadas com sucesso',
      )
    }

    // 5. Atualizar coleção 'metas_lojas_config'
    const colMetasLojasConfig = app.findCollectionByNameOrId('metas_lojas_config')
    if (colMetasLojasConfig) {
      colMetasLojasConfig.listRule = regraMetasLojaIdList
      colMetasLojasConfig.viewRule = regraMetasLojaIdList
      app.save(colMetasLojasConfig)
      console.log(
        '[0196_isolamento_lojas_metas] Regras de metas_lojas_config atualizadas com sucesso',
      )
    }
  },
  (app) => {
    // Reverter regras para a migração 0192 anterior
    const regra0192 = (campoLoja) =>
      `@request.auth.id != '' && (` +
      `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || ` +
      `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= ${campoLoja}` +
      `)`

    const colLojas = app.findCollectionByNameOrId('lojas')
    if (colLojas) {
      colLojas.listRule = "@request.auth.id != ''"
      colLojas.viewRule = "@request.auth.id != ''"
      app.save(colLojas)
    }

    const colecoesMetas = [
      'metas',
      'metas_mensais',
      'metas_distribuicao_diaria',
      'metas_lojas_config',
    ]
    for (const nome of colecoesMetas) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        if (col) {
          col.listRule = regra0192('loja_id')
          col.viewRule = regra0192('loja_id')
          app.save(col)
        }
      } catch (_) {}
    }
  },
)
