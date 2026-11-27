/// <reference path="../pb_data/types.d.ts" />
// 0290 — HISTÓRICO DA FOLHA DE PONTO: GERENTE COM users.perfil 'Funcionário'
// ACESSA A LOJA PELO VÍNCULO ATIVO EM usuarios_lojas
//
// A migração 0289 endureceu as regras de ponto_folhas e ponto_lancamentos_diarios
// colocando @request.auth.perfil != 'Funcionário' como exigência do caminho por loja
// (@collection.usuarios_lojas.usuario_id ?= @request.auth.id && ativo && loja_id ?= ...).
// Isso bloqueou gerentes reais cujo users.perfil é 'Funcionário' (cadastro livre em
// /admin/usuarios) com vínculo ativo de gerência na loja da folha.
//
// Correção: o vínculo ATIVO com a loja da folha é a autorização — o caminho por loja
//volta a valer para QUALQUER perfil (incluindo 'Funcionário'), e a exigência
// @request.auth.perfil != 'Funcionário' é REMOVIDA. A exceção por e-mail
// (colaborador_id.email = @request.auth.email) permanece intacta para o funcionário
// comum ler a própria folha/lancamentos mesmo sem vínculo de gerência.
//
// Preservado sem alteração:
//   - delete (só Administrador/RH)
//   - create de ponto_folhas (regra antiga, RH/Admin/Financeiro/vínculo de loja)
//   - regras de RH/Financeiro/Administrador
//   - comportamento de gravação: update/create continuam permitidos no caminho por
//     vínculo (gerente preenche/confere/conclui folhas da sua loja — fluxo atual).
//
// Padrão JSVM: Collection NÃO tem .set(); regras como col.listRule = string +
// app.save(col); a string de regra NÃO aceita comentários /* */.

const REGRAS_FOLHAS =
  "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_atuante_id || colaborador_id.email = @request.auth.email)"

const REGRAS_LANCAMENTOS =
  "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= folha_id.loja_atuante_id || folha_id.colaborador_id.email = @request.auth.email)"

migrate(
  (app) => {
    const folhas = app.findCollectionByNameOrId('ponto_folhas')
    folhas.listRule = REGRAS_FOLHAS
    folhas.viewRule = REGRAS_FOLHAS
    folhas.updateRule = REGRAS_FOLHAS
    // create/delete inalterados
    app.save(folhas)

    const lanc = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    lanc.listRule = REGRAS_LANCAMENTOS
    lanc.viewRule = REGRAS_LANCAMENTOS
    lanc.createRule = REGRAS_LANCAMENTOS
    lanc.updateRule = REGRAS_LANCAMENTOS
    // deleteRule inalterado
    app.save(lanc)
  },
  (app) => {
    // Reversão: volta às regras da 0289 (com a exigência de perfil no caminho por loja)
    const antigaFolhas =
      "@request.auth.id != '' && ((((@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_atuante_id)) && @request.auth.perfil != 'Funcionário') || (colaborador_id.email = @request.auth.email)))"
    const antigaLanc =
      "@request.auth.id != '' && ((((@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= folha_id.loja_atuante_id)) && @request.auth.perfil != 'Funcionário') || (folha_id.colaborador_id.email = @request.auth.email)))"

    const folhas = app.findCollectionByNameOrId('ponto_folhas')
    folhas.listRule = antigaFolhas
    folhas.viewRule = antigaFolhas
    folhas.updateRule = antigaFolhas
    app.save(folhas)

    const lanc = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    lanc.listRule = antigaLanc
    lanc.viewRule = antigaLanc
    lanc.createRule = antigaLanc
    lanc.updateRule = antigaLanc
    app.save(lanc)
  },
)
