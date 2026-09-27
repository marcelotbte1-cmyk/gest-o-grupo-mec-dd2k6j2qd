migrate(
  (app) => {
    // 1. Padronizar grafia do cargo "Líder de Equipe" -> "Líder de equipe" mantendo ativo e perfil 'gerente'
    try {
      const liderRec = app.findFirstRecordByData('cargos', 'nome', 'Líder de Equipe')
      liderRec.set('nome', 'Líder de equipe')
      liderRec.set('perfil_politica_chave', 'gerente')
      liderRec.set('ativo', true)
      app.save(liderRec)
    } catch (_) {
      try {
        const liderRec2 = app.findFirstRecordByData('cargos', 'nome', 'Líder de equipe')
        liderRec2.set('perfil_politica_chave', 'gerente')
        liderRec2.set('ativo', true)
        app.save(liderRec2)
      } catch (_) {}
    }

    // Garantir que Subgerente está ativo e com perfil 'gerente'
    try {
      const subRec = app.findFirstRecordByData('cargos', 'nome', 'Subgerente')
      subRec.set('perfil_politica_chave', 'gerente')
      subRec.set('ativo', true)
      app.save(subRec)
    } catch (_) {}

    // Garantir que os 11 cargos oficiais do Quadro estão ativos
    const cargosOficiaisNomes = [
      'Funcionário',
      'Gerente',
      'Confeiteira',
      'Supervisor 1',
      'Supervisor 2',
      'Financeiro',
      'Comercial',
      'Marketing',
      'Logística / Manutenção',
      'Compras / TI',
      'Aux. Escritório',
    ]

    for (const nomeOficial of cargosOficiaisNomes) {
      try {
        const oficialRec = app.findFirstRecordByData('cargos', 'nome', nomeOficial)
        oficialRec.set('ativo', true)
        app.save(oficialRec)
      } catch (_) {}
    }

    // 2. Mapeamento de cargos legados para os cargos oficiais canônicos correspondentes
    // Ex.: Vendedor/Vendedor(a)/Atendente/Atendente de Loja/Aux de Loja/Operador(a) de Caixa -> Funcionário
    // Aux de Cozinha/Cozinha -> Confeiteira
    // Retaguarda/Administrativo -> Aux. Escritório
    const mapaUnificacao = [
      { legado: 'Vendedor', oficial: 'Funcionário' },
      { legado: 'Vendedor(a)', oficial: 'Funcionário' },
      { legado: 'Atendente', oficial: 'Funcionário' },
      { legado: 'Atendente de Loja', oficial: 'Funcionário' },
      { legado: 'Operador(a) de Caixa', oficial: 'Funcionário' },
      { legado: 'Aux de Loja', oficial: 'Funcionário' },
      { legado: 'Cozinha', oficial: 'Confeiteira' },
      { legado: 'Aux de Cozinha', oficial: 'Confeiteira' },
      { legado: 'Retaguarda', oficial: 'Aux. Escritório' },
      { legado: 'Administrativo', oficial: 'Aux. Escritório' },
    ]

    for (const item of mapaUnificacao) {
      let recLegado = null
      let recOficial = null

      try {
        recLegado = app.findFirstRecordByData('cargos', 'nome', item.legado)
      } catch (_) {}

      try {
        recOficial = app.findFirstRecordByData('cargos', 'nome', item.oficial)
      } catch (_) {}

      if (recLegado && recOficial && recLegado.id !== recOficial.id) {
        const idLegado = recLegado.id
        const idOficial = recOficial.id

        // 2.1 Migrar vínculos em colaboradores.cargo_id
        app
          .db()
          .newQuery('UPDATE colaboradores SET cargo_id = {:novo} WHERE cargo_id = {:antigo}')
          .bind({ novo: idOficial, antigo: idLegado })
          .execute()

        // 2.2 Migrar vínculos em colaborador_movimentacoes.cargo_anterior_id
        app
          .db()
          .newQuery(
            'UPDATE colaborador_movimentacoes SET cargo_anterior_id = {:novo} WHERE cargo_anterior_id = {:antigo}',
          )
          .bind({ novo: idOficial, antigo: idLegado })
          .execute()

        // 2.3 Migrar vínculos em colaborador_movimentacoes.cargo_novo_id
        app
          .db()
          .newQuery(
            'UPDATE colaborador_movimentacoes SET cargo_novo_id = {:novo} WHERE cargo_novo_id = {:antigo}',
          )
          .bind({ novo: idOficial, antigo: idLegado })
          .execute()

        // 2.4 Marcar o registro legado como inativo (ativo = false) - NÃO apagar fisicamente
        recLegado.set('ativo', false)
        app.save(recLegado)
      }
    }
  },
  (app) => {
    // Reverter: reativar legados e restaurar grafia se necessário
    try {
      const legadosNomes = [
        'Vendedor',
        'Vendedor(a)',
        'Atendente',
        'Atendente de Loja',
        'Operador(a) de Caixa',
        'Aux de Loja',
        'Cozinha',
        'Aux de Cozinha',
        'Retaguarda',
        'Administrativo',
      ]
      for (const nome of legadosNomes) {
        try {
          const rec = app.findFirstRecordByData('cargos', 'nome', nome)
          rec.set('ativo', true)
          app.save(rec)
        } catch (_) {}
      }
    } catch (_) {}
  },
)
