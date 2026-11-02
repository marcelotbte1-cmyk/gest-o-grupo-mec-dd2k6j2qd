migrate(
  (app) => {
    // Isolamento por loja nas REGRAS DE API do PocketBase para os 6 módulos de loja:
    // Fechamento Diário, Histórico de Fechamentos, Caixinha, Metas, Folha de Ponto e Início.
    //
    // Regra de Negócio:
    // - Administrador e Financeiro: mantêm visão irrestrita multi-loja.
    // - Loja / Gerente / Funcionário: têm acesso ESTRITAMENTE restrito aos registros da sua própria loja
    //   (verificado pelo vínculo ativo na coleção 'usuarios_lojas' onde usuario_id = @request.auth.id).
    //
    // Coleção auditoria: mantida com usuario_id obrigatório em todo create (@request.auth.id != '' && @request.body.usuario_id = @request.auth.id).

    const regraAdminOuLoja = (campoLoja) =>
      `@request.auth.id != '' && (` +
      `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || ` +
      `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= ${campoLoja}` +
      `)`

    // Para ponto_lancamentos_diarios (relação indireta folha_id.loja_atuante_id)
    const regraAdminOuLojaLancamentos =
      `@request.auth.id != '' && (` +
      `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || ` +
      `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= folha_id.loja_atuante_id` +
      `)`

    // Para fechamento_itens (relação indireta fechamento_id.loja_id)
    const regraAdminOuLojaFechamentoItens =
      `@request.auth.id != '' && (` +
      `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || ` +
      `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= fechamento_id.loja_id` +
      `)`

    // Regra padrão de auditoria: autenticado e usuário do registro é o autor
    const regraAuditoriaCreate = `@request.auth.id != '' && @request.body.usuario_id = @request.auth.id`

    // 1. fechamentos
    const fechamentos = app.findCollectionByNameOrId('fechamentos')
    if (fechamentos) {
      const r = regraAdminOuLoja('loja_id')
      fechamentos.listRule = r
      fechamentos.viewRule = r
      fechamentos.createRule = r
      fechamentos.updateRule = r
      fechamentos.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(fechamentos)
    }

    // 2. fechamento_itens
    const fechamentoItens = app.findCollectionByNameOrId('fechamento_itens')
    if (fechamentoItens) {
      fechamentoItens.listRule = regraAdminOuLojaFechamentoItens
      fechamentoItens.viewRule = regraAdminOuLojaFechamentoItens
      fechamentoItens.createRule = regraAdminOuLojaFechamentoItens
      fechamentoItens.updateRule = regraAdminOuLojaFechamentoItens
      fechamentoItens.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(fechamentoItens)
    }

    // 3. fechamento_cancelamentos
    const fechamentoCancelamentos = app.findCollectionByNameOrId('fechamento_cancelamentos')
    if (fechamentoCancelamentos) {
      const r = regraAdminOuLoja('loja_id')
      fechamentoCancelamentos.listRule = r
      fechamentoCancelamentos.viewRule = r
      fechamentoCancelamentos.createRule = r
      fechamentoCancelamentos.updateRule = r
      fechamentoCancelamentos.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(fechamentoCancelamentos)
    }

    // 4. caixinha_movimentos
    const caixinhaMovimentos = app.findCollectionByNameOrId('caixinha_movimentos')
    if (caixinhaMovimentos) {
      const r = regraAdminOuLoja('loja_id')
      caixinhaMovimentos.listRule = r
      caixinhaMovimentos.viewRule = r
      caixinhaMovimentos.createRule = r
      caixinhaMovimentos.updateRule = r
      caixinhaMovimentos.deleteRule = r
      app.save(caixinhaMovimentos)
    }

    // 5. metas (legadas)
    const metas = app.findCollectionByNameOrId('metas')
    if (metas) {
      const r = regraAdminOuLoja('loja_id')
      metas.listRule = r
      metas.viewRule = r
      metas.createRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metas.updateRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metas.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(metas)
    }

    // 6. metas_mensais
    const metasMensais = app.findCollectionByNameOrId('metas_mensais')
    if (metasMensais) {
      const r = regraAdminOuLoja('loja_id')
      metasMensais.listRule = r
      metasMensais.viewRule = r
      metasMensais.createRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metasMensais.updateRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metasMensais.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(metasMensais)
    }

    // 7. metas_distribuicao_diaria
    const metasDistr = app.findCollectionByNameOrId('metas_distribuicao_diaria')
    if (metasDistr) {
      const r = regraAdminOuLoja('loja_id')
      metasDistr.listRule = r
      metasDistr.viewRule = r
      metasDistr.createRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metasDistr.updateRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metasDistr.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(metasDistr)
    }

    // 8. metas_lojas_config
    const metasLojasConfig = app.findCollectionByNameOrId('metas_lojas_config')
    if (metasLojasConfig) {
      const r = regraAdminOuLoja('loja_id')
      metasLojasConfig.listRule = r
      metasLojasConfig.viewRule = r
      metasLojasConfig.createRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metasLojasConfig.updateRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      metasLojasConfig.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(metasLojasConfig)
    }

    // 9. ponto_folhas
    const pontoFolhas = app.findCollectionByNameOrId('ponto_folhas')
    if (pontoFolhas) {
      const r =
        `@request.auth.id != '' && (` +
        `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || ` +
        `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_atuante_id` +
        `)`
      pontoFolhas.listRule = r
      pontoFolhas.viewRule = r
      pontoFolhas.createRule = r
      pontoFolhas.updateRule = r
      pontoFolhas.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'RH')`
      app.save(pontoFolhas)
    }

    // 10. ponto_lancamentos_diarios
    const pontoLancamentos = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    if (pontoLancamentos) {
      const r =
        `@request.auth.id != '' && (` +
        `@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || ` +
        `@collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= folha_id.loja_atuante_id` +
        `)`
      pontoLancamentos.listRule = r
      pontoLancamentos.viewRule = r
      pontoLancamentos.createRule = r
      pontoLancamentos.updateRule = r
      pontoLancamentos.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'RH')`
      app.save(pontoLancamentos)
    }

    // 11. ocorrencias (exibidas no Início/Dashboard da Loja)
    const ocorrencias = app.findCollectionByNameOrId('ocorrencias')
    if (ocorrencias) {
      const r = regraAdminOuLoja('loja_id')
      ocorrencias.listRule = r
      ocorrencias.viewRule = r
      ocorrencias.createRule = r
      ocorrencias.updateRule = r
      ocorrencias.deleteRule = `@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')`
      app.save(ocorrencias)
    }

    // 12. auditoria: reforçar que usuario_id é obrigatório em todo create e coincide com auth
    const auditoria = app.findCollectionByNameOrId('auditoria')
    if (auditoria) {
      auditoria.createRule = regraAuditoriaCreate
      auditoria.updateRule = `@request.auth.id != '' && @request.auth.perfil = 'Administrador'`
      auditoria.deleteRule = `@request.auth.id != '' && @request.auth.perfil = 'Administrador'`
      app.save(auditoria)
    }
  },
  (app) => {
    // Reverter para regras amplas caso necessário
    const colecoesLoja = [
      'fechamentos',
      'fechamento_itens',
      'fechamento_cancelamentos',
      'caixinha_movimentos',
      'metas',
      'metas_mensais',
      'metas_distribuicao_diaria',
      'metas_lojas_config',
      'ponto_folhas',
      'ponto_lancamentos_diarios',
      'ocorrencias',
    ]

    for (const nome of colecoesLoja) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        if (col) {
          col.listRule = "@request.auth.id != ''"
          col.viewRule = "@request.auth.id != ''"
          col.createRule = "@request.auth.id != ''"
          col.updateRule = "@request.auth.id != ''"
          col.deleteRule = "@request.auth.id != ''"
          app.save(col)
        }
      } catch (_) {}
    }

    try {
      const aud = app.findCollectionByNameOrId('auditoria')
      if (aud) {
        aud.createRule = "@request.auth.id != ''"
        app.save(aud)
      }
    } catch (_) {}
  },
)
