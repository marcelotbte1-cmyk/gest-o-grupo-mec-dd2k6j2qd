// 0276 — BACKFILL: espelhar o módulo 'ponto' do perfil Administrador para o
// perfil RH na coleção perfil_permissoes.
//
// Contexto: o RH dedicado passou a ter os mesmos poderes do Administrador na
// folha de ponto (Conferir e Concluir, Solicitar correção, Fechamento mensal,
// Arquivar folha, Admin editar, Admin excluir). A matriz de permissões
// (perfil_permissoes) precisa refletir isso: TODAS as linhas do módulo 'ponto'
// do perfil Administrador (visualizar/criar/editar/excluir com o valor atual de
// permitido) são copiadas para o perfil RH.
//
// Idempotente: para cada (acao) do módulo 'ponto',
//   - linha do RH já existe  -> atualiza permitido para o valor do
//     Administrador (só grava quando difere);
//   - linha do RH não existe -> insere com o valor do Administrador.
// Não toca em outros módulos nem em outros perfis. Se o Administrador não tiver
// nenhuma linha do módulo 'ponto', nada é gravado.
//
// IMPORTANTE (JSVM): usa o `app` recebido, set campo a campo e app.save(rec)
// direto — sem Record.set(objeto) e sem transação.
migrate(
  (app) => {
    const colPp = app.findCollectionByNameOrId('perfil_permissoes')
    const acoes = ['visualizar', 'criar', 'editar', 'excluir']

    // Linhas do módulo 'ponto' do perfil Administrador (fonte do espelho).
    let linhasAdmin = []
    try {
      linhasAdmin = app.findRecordsByFilter(
        'perfil_permissoes',
        "perfil = 'Administrador' && modulo = 'ponto'",
        '',
        0,
        0,
      )
    } catch (_) {
      linhasAdmin = []
    }

    if (linhasAdmin.length === 0) {
      console.log('0276: Administrador sem linhas do módulo ponto — nada a espelhar')
      return
    }

    // Mapa acao -> permitido a partir das linhas do Administrador.
    const permitidoPorAcao = {}
    for (let i = 0; i < linhasAdmin.length; i++) {
      permitidoPorAcao[linhasAdmin[i].getString('acao')] = linhasAdmin[i].getBool('permitido')
    }

    let inseridos = 0
    let atualizados = 0
    for (let i = 0; i < acoes.length; i++) {
      const acao = acoes[i]
      // Só espelha ações que o Administrador tem linha (mantém o valor real).
      if (!(acao in permitidoPorAcao)) continue
      const permitidoAlvo = permitidoPorAcao[acao]

      let existente = []
      try {
        existente = app.findRecordsByFilter(
          'perfil_permissoes',
          "perfil = 'RH' && modulo = 'ponto' && acao = '" + acao + "'",
          '',
          1,
          0,
        )
      } catch (_) {
        existente = []
      }

      if (existente.length > 0) {
        if (existente[0].getBool('permitido') !== permitidoAlvo) {
          existente[0].set('permitido', permitidoAlvo)
          app.save(existente[0])
          atualizados++
        }
        continue
      }

      const novo = new Record(colPp)
      novo.set('perfil', 'RH')
      novo.set('modulo', 'ponto')
      novo.set('acao', acao)
      novo.set('permitido', permitidoAlvo)
      app.save(novo)
      inseridos++
    }
    console.log(
      '0276: espelho ponto Administrador -> RH — inseridos ' +
        inseridos +
        ', atualizados ' +
        atualizados,
    )
  },
  (app) => {
    // Down: nada a desfazer — a matriz do RH pode ter valores próprios
    // posteriores e o espelho é apenas um backfill de dados.
  },
)
