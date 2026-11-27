/// <reference path="../pb_data/types.d.ts" />
// 0289 — HISTÓRICO DA FOLHA DE PONTO: FUNCIONÁRIO COMUM LÊ SOMENTE AS PRÓPRIAS FOLHAS
//
// Regras vigentes (ponto_folhas e ponto_lancamentos_diarios, list/view/create/update):
//   @request.auth.id != '' && (perfil em Administrador/Financeiro/RH
//     || vínculo usuarios_lojas na loja da folha)
// Um perfil 'Funcionário' em usuarios_lojas da própria loja PASSA nessas regras —
// inclusive update/create sobre folhas de TODOS da loja. Esta migração endurece:
//   - ponto_folhas list/view: funcionário lê SOMENTE folha própria (colaborador_id.email = auth.email);
//     gerente/loja/RH/Admin/Financeiro continuam como antes.
//   - ponto_folhas update: funcionário só atualiza a PRÓPRIA folha (preserva o fluxo
//     da folha atual, que grava saldos da folha mestre direto pela API em salvarGradePonto).
//   - ponto_folhas create/delete: inalterados (RH/gerente criam; funcionário não cria
//     pela regra antiga — a autocriação da folha seguinte pelo funcionário passa no
//     vínculo por usuarios_lojas, que permanece para create).
//   - ponto_lancamentos_diarios list/view: funcionário lê lançamentos só da própria folha.
//   - ponto_lancamentos_diarios create/update: funcionário grava só na PRÓPRIA folha
//     (preserva a tela da folha atual, que grava lançamentos do próprio ciclo).
//   - delete: inalterado.
// Padrão das migrações 0230/0255+: JSVM sem transação, sem objeto em Record.set —
// Collection NÃO tem .set() na JSVM: as regras são atribuídas diretamente como
// propriedade (col.listRule = ...) e salvas com app.save(col).
// O perfil testado é SEMPRE o de users (@request.auth.perfil, texto livre) —
// usuarios_lojas.perfil é select fechado e não serve para isso.

const MARCADOR = 'HISTORICO_FUNC_0289'

const REGRAS_ANTIGAS_FOLHAS =
  "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= loja_atuante_id)"

const REGRAS_ANTIGAS_LANCAMENTOS =
  "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'RH' || @collection.usuarios_lojas.usuario_id ?= @request.auth.id && @collection.usuarios_lojas.ativo ?= true && @collection.usuarios_lojas.loja_id ?= folha_id.loja_atuante_id)"

function regraComExcecaoFuncionario(antiga, excecao) {
  // list/view/update/create: o que era permitido pela regra antiga continua valendo
  // para RH/Admin/Financeiro/gerente; o funcionário só entra pela exceção (folha própria)
  return (
    "@request.auth.id != '' && ((((" +
    antiga +
    ") && @request.auth.perfil != 'Funcionário') || (" +
    excecao +
    ')))'
  )
}

const EXCECAO_FOLHA_PROPIA = 'colaborador_id.email = @request.auth.email'
const EXCECAO_LANCAMENTO_PROPIO = 'folha_id.colaborador_id.email = @request.auth.email'

migrate(
  (app) => {
    // --- ponto_folhas: list/view/update com exceção da folha própria ---
    const folhas = app.findCollectionByNameOrId('ponto_folhas')
    folhas.listRule = regraComExcecaoFuncionario(REGRAS_ANTIGAS_FOLHAS, EXCECAO_FOLHA_PROPIA)
    folhas.viewRule = regraComExcecaoFuncionario(REGRAS_ANTIGAS_FOLHAS, EXCECAO_FOLHA_PROPIA)
    folhas.updateRule = regraComExcecaoFuncionario(REGRAS_ANTIGAS_FOLHAS, EXCECAO_FOLHA_PROPIA)
    // create/delete inalterados
    app.save(folhas)

    // --- ponto_lancamentos_diarios: list/view/create/update com exceção da folha própria ---
    const lanc = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    lanc.listRule = regraComExcecaoFuncionario(
      REGRAS_ANTIGAS_LANCAMENTOS,
      EXCECAO_LANCAMENTO_PROPIO,
    )
    lanc.viewRule = regraComExcecaoFuncionario(
      REGRAS_ANTIGAS_LANCAMENTOS,
      EXCECAO_LANCAMENTO_PROPIO,
    )
    lanc.createRule = regraComExcecaoFuncionario(
      REGRAS_ANTIGAS_LANCAMENTOS,
      EXCECAO_LANCAMENTO_PROPIO,
    )
    lanc.updateRule = regraComExcecaoFuncionario(
      REGRAS_ANTIGAS_LANCAMENTOS,
      EXCECAO_LANCAMENTO_PROPIO,
    )
    // deleteRule inalterado
    app.save(lanc)
  },
  (app) => {
    // Reversão: volta às regras anteriores ao marcador
    const folhas = app.findCollectionByNameOrId('ponto_folhas')
    folhas.listRule = REGRAS_ANTIGAS_FOLHAS
    folhas.viewRule = REGRAS_ANTIGAS_FOLHAS
    folhas.updateRule = REGRAS_ANTIGAS_FOLHAS
    app.save(folhas)

    const lanc = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    lanc.listRule = REGRAS_ANTIGAS_LANCAMENTOS
    lanc.viewRule = REGRAS_ANTIGAS_LANCAMENTOS
    lanc.createRule = REGRAS_ANTIGAS_LANCAMENTOS
    lanc.updateRule = REGRAS_ANTIGAS_LANCAMENTOS
    app.save(lanc)
  },
)
