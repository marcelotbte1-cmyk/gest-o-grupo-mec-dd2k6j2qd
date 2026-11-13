// 0219 — libera list/view/create/update das coleções de manutenção
// (manutencao_corretiva e manutencao_preventiva) a qualquer usuário autenticado.
// Causa: as regras da migração 0197 só liberavam registros para Administrador/
// Financeiro ou quem tinha vínculo ativo na loja em usuarios_lojas; perfis de
// escritório sem vínculo (ex.: 'Compras/Mnt' com 1 vínculo) recebiam só os
// chamados da loja vinculada e ficavam zerados no filtro 'Todas as lojas'.
// Dado operacional, sem valor financeiro; o gate fino fica na matriz de
// permissões do frontend. delete permanece restrito a Administrador/Financeiro.
// Nenhuma outra coleção é alterada.
migrate(
  (app) => {
    const regraLeitura = "@request.auth.id != ''"
    const regraDelete =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"
    for (const nome of ['manutencao_corretiva', 'manutencao_preventiva']) {
      const col = app.findCollectionByNameOrId(nome)
      col.listRule = regraLeitura
      col.viewRule = regraLeitura
      col.createRule = regraLeitura
      col.updateRule = regraLeitura
      col.deleteRule = regraDelete
      app.save(col)
    }
  },
  (app) => {
    // Reverte para as regras da migração 0197 (isolamento por loja).
    const regra =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_id)"
    const regraDelete =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"
    for (const nome of ['manutencao_corretiva', 'manutencao_preventiva']) {
      const col = app.findCollectionByNameOrId(nome)
      col.listRule = regra
      col.viewRule = regra
      col.createRule = regra
      col.updateRule = regra
      col.deleteRule = regraDelete
      app.save(col)
    }
  },
)
