// API rules do Cartão da Empresa abertas a perfis customizados de compras.
//
// Sintoma: usuário com perfil 'Compras/MNT' (customizado) ou 'Compras/Logística'
// recebia listagem VAZIA em /cartao-empresa apesar de existirem lançamentos
// (competência 2026-11 confirmada no banco) — as rules da coleção só aceitavam
// perfis fixos: 'Administrador','Financeiro','Auxiliar financeiro',
// 'Responsável pelas Compras','Compras'.
//
// Novo estado:
//   - list/view: qualquer usuário AUTENTICADO pode LER (o gate fino continua
//     no frontend pela matriz de permissões — can('cartao_empresa','visualizar'));
//   - create/update: autenticado + perfis de escritório e de compras
//     (os já listados + 'Compras/Logística' + 'Compras/MNT');
//   - delete: inalterado (Administrador e Financeiro).
//
// Idempotente: sobrescreve as rules com o mesmo valor.

const PERFIS_ESCRITORIO = [
  "@request.auth.perfil = 'Administrador'",
  "@request.auth.perfil = 'Financeiro'",
  "@request.auth.perfil = 'Auxiliar financeiro'",
  "@request.auth.perfil = 'Auxiliar Financeiro'",
  "@request.auth.perfil = 'Responsável pelas Compras'",
  "@request.auth.perfil = 'Compras'",
  "@request.auth.perfil = 'Compras/Logística'",
  "@request.auth.perfil = 'Compras/MNT'",
].join(' || ')

migrate(
  (app) => {
    const regraLeitura = "@request.auth.id != ''"
    const regraEscrita = `@request.auth.id != '' && (${PERFIS_ESCRITORIO})`
    const regraExclusao =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"

    for (const nome of ['cartao_empresa_lancamentos', 'cartao_empresa_competencias']) {
      const col = app.findCollectionByNameOrId(nome)
      col.listRule = regraLeitura
      col.viewRule = regraLeitura
      col.createRule = regraEscrita
      col.updateRule = regraEscrita
      col.deleteRule = regraExclusao
      app.save(col)
      console.log(`[0216] Rules atualizadas em ${nome}: leitura autenticada, escrita restrita`)
    }
  },
  (app) => {
    const regraOriginal =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')"
    const regraExclusaoOriginal =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"

    for (const nome of ['cartao_empresa_lancamentos', 'cartao_empresa_competencias']) {
      const col = app.findCollectionByNameOrId(nome)
      col.listRule = regraOriginal
      col.viewRule = regraOriginal
      col.createRule = regraOriginal
      col.updateRule = regraOriginal
      col.deleteRule = regraExclusaoOriginal
      app.save(col)
    }
  },
)
