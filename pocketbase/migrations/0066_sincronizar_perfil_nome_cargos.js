migrate(
  (app) => {
    // Sincronizar rh_politica_loja_perfil.perfil_nome a partir dos nomes cadastrados na tabela cargos
    // que possuem perfil_politica_chave preenchido.
    try {
      const cargosCol = app.findCollectionByNameOrId('cargos')
      const polCol = app.findCollectionByNameOrId('rh_politica_loja_perfil')
      if (!cargosCol || !polCol) return

      // Buscar cargos ativos que possuem chave de perfil vinculada
      const cargos = app.findRecordsByFilter(
        'cargos',
        "perfil_politica_chave != ''",
        'nome',
        100,
        0,
      )

      cargos.forEach((c) => {
        const chave = c.getString('perfil_politica_chave')
        const nomeCargo = c.getString('nome')
        if (chave && nomeCargo) {
          // Atualizar perfil_nome nos registros de rh_politica_loja_perfil com a mesma chave
          app
            .db()
            .newQuery(
              'UPDATE rh_politica_loja_perfil SET perfil_nome = {:nome} WHERE perfil_chave = {:chave}',
            )
            .bind({ nome: nomeCargo, chave })
            .execute()
        }
      })
    } catch (err) {
      console.log('Aviso ao sincronizar perfil_nome na migração 0066:', err)
    }
  },
  (app) => {
    // Rollback não precisa reverter nomes de perfil
  },
)
