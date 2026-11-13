// Cartão da Empresa — API rules das TRÊS coleções (fornecedores, lançamentos,
// competências) com o mesmo padrão da 0216.
//
// Sintoma: fornecedores ficavam zerados para o perfil customizado 'Compras/Mnt'
// (gravado com 'm' minúsculo). A 0216 só cobriu lançamentos e competências, e
// as rules de competências citavam 'Compras/MNT' com maiúsculas (case-sensitive).
//
// Novo estado:
//   - list/view: qualquer usuário AUTENTICADO (o gate fino fica no frontend pela
//     matriz de permissões — can('cartao_empresa', ...));
//   - create/update: autenticado + perfis de escritório e de compras, incluindo
//     as variantes de case de 'Compras/Logística' e 'Compras/MNT';
//   - delete: inalterado (Administrador e Financeiro).
//
// Idempotente: sobrescreve as rules com o mesmo valor.
// Todo o código fica dentro dos callbacks (JSVM não enxerga top-level).

migrate(
  (app) => {
    const perfisEscritorio = [
      "@request.auth.perfil = 'Administrador'",
      "@request.auth.perfil = 'Financeiro'",
      "@request.auth.perfil = 'Auxiliar financeiro'",
      "@request.auth.perfil = 'Auxiliar Financeiro'",
      "@request.auth.perfil = 'Responsável pelas Compras'",
      "@request.auth.perfil = 'Compras'",
      "@request.auth.perfil = 'Compras/Logística'",
      "@request.auth.perfil = 'Compras/Logistica'",
      "@request.auth.perfil = 'Compras/MNT'",
      "@request.auth.perfil = 'Compras/Mnt'",
    ].join(' || ')

    const regraLeitura = "@request.auth.id != ''"
    const regraEscrita = `@request.auth.id != '' && (${perfisEscritorio})`
    const regraExclusao =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"

    for (const nome of [
      'cartao_empresa_fornecedores',
      'cartao_empresa_lancamentos',
      'cartao_empresa_competencias',
    ]) {
      const col = app.findCollectionByNameOrId(nome)
      col.listRule = regraLeitura
      col.viewRule = regraLeitura
      col.createRule = regraEscrita
      col.updateRule = regraEscrita
      col.deleteRule = regraExclusao
      app.save(col)
      console.log(`[0217] Rules atualizadas em ${nome}`)
    }
  },
  (app) => {
    const regraOriginal =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro' || @request.auth.perfil = 'Auxiliar financeiro' || @request.auth.perfil = 'Responsável pelas Compras' || @request.auth.perfil = 'Compras')"
    const regraExclusaoOriginal =
      "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')"

    const col = app.findCollectionByNameOrId('cartao_empresa_fornecedores')
    col.listRule = regraOriginal
    col.viewRule = regraOriginal
    col.createRule = regraOriginal
    col.updateRule = regraOriginal
    col.deleteRule = regraExclusaoOriginal
    app.save(col)
  },
)
