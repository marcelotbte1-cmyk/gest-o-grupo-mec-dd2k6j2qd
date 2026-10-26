migrate(
  (app) => {
    // (1) MIGRAÇÃO idempotente:
    // Para cada colaborador com situacao='Ativo' e sem data_rescisao:
    // pegar o contrato mais recente não excluído (por data_inicio DESC, created DESC).
    // Se estiver Inativo/Rescindido com data_rescisao, definir situacao='Ativo' e limpar data_rescisao ('')
    // Exceção: NÃO mexer em contratos de colaboradores Inativos.
    try {
      const colabCollection = app.findCollectionByNameOrId('colaboradores')
      const contratoCollection = app.findCollectionByNameOrId('contratos_trabalho')
      if (!colabCollection || !contratoCollection) return

      // Buscar colaboradores Ativos sem data_rescisao
      const rowsColabs = arrayOf(
        new DynamicModel({
          id: '',
          nome_completo: '',
        }),
      )

      app
        .db()
        .newQuery(
          "SELECT id, nome_completo FROM colaboradores WHERE situacao = 'Ativo' AND (data_rescisao = '' OR data_rescisao IS NULL)",
        )
        .all(rowsColabs)

      for (let i = 0; i < rowsColabs.length; i++) {
        const colab = rowsColabs[i]
        const colabId = colab.id
        const colabNome = colab.nome_completo

        // Buscar contrato mais recente não excluído deste colaborador
        const rowsContratos = arrayOf(
          new DynamicModel({
            id: '',
            situacao: '',
            data_rescisao: '',
            data_inicio: '',
          }),
        )

        app
          .db()
          .newQuery(
            "SELECT id, situacao, data_rescisao, data_inicio FROM contratos_trabalho WHERE colaborador_id = {:colabId} AND (excluido_em = '' OR excluido_em IS NULL) ORDER BY data_inicio DESC, created DESC LIMIT 1",
          )
          .bind({ colabId: colabId })
          .all(rowsContratos)

        if (rowsContratos.length > 0) {
          const ct = rowsContratos[0]
          const temRescisao = ct.data_rescisao && ct.data_rescisao !== ''
          const isInativoOuRescindido = ct.situacao === 'Inativo' || ct.situacao === 'Rescindido'

          if (temRescisao || isInativoOuRescindido) {
            console.log(
              '[MIGRATION 0169] Corrigindo contrato residual:',
              ct.id,
              'do colaborador:',
              colabNome,
              '(ID:',
              colabId,
              ') - Anterior: situacao=' + ct.situacao + ', data_rescisao=' + ct.data_rescisao,
            )

            app
              .db()
              .newQuery(
                "UPDATE contratos_trabalho SET situacao = 'Ativo', data_rescisao = '' WHERE id = {:ctId}",
              )
              .bind({ ctId: ct.id })
              .execute()
          }
        }
      }
    } catch (err) {
      console.log('Erro na migração 0169_corrigir_rescisao_residual_contratos_ativos:', err)
    }
  },
  (app) => {
    // Reversão no-op intencional pois trata-se de saneamento de dados residuais
  },
)
