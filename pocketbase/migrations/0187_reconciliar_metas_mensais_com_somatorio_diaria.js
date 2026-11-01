migrate(
  (app) => {
    // Migração 0187: Backfill Idempotente
    // Reconciliar metas_mensais com o somatório de metas_distribuicao_diaria:
    // Para cada loja_id + competencia existente em metas_distribuicao_diaria que possua
    // somatório de realizado_faturamento_dia > 0 (ou dias lançados):
    // Recalcular em metas_mensais o realizado_faturamento = soma de metas_distribuicao_diaria.realizado_faturamento_dia,
    // atualizando origem_dados para 'soma da distribuição diária'.
    // Idempotente e funciona como no-op se o banco estiver vazio.
    try {
      const db = app.db()

      // Verificar se as tabelas existem antes de executar
      const checkTables = db
        .newQuery(
          "SELECT count(*) as total FROM sqlite_master WHERE type='table' AND name IN ('metas_mensais', 'metas_distribuicao_diaria')",
        )
        .all()

      const totalTabelas =
        (checkTables && checkTables[0] && (checkTables[0].total || checkTables[0]['count(*)'])) || 0
      if (totalTabelas < 2) {
        console.log('[MIGRATION 0187] Tabelas de metas ainda não existem. No-op.')
        return
      }

      // Query para buscar o somatório da distribuição diária por loja e competência
      const querySomas = `
        SELECT 
          loja_id, 
          competencia, 
          ROUND(SUM(COALESCE(realizado_faturamento_dia, 0)), 2) AS soma_fat,
          SUM(COALESCE(realizado_tickets_dia, 0)) AS soma_tickets,
          SUM(COALESCE(realizado_volume_dia, 0)) AS soma_volume
        FROM metas_distribuicao_diaria
        WHERE loja_id IS NOT NULL AND competencia IS NOT NULL AND competencia != ''
        GROUP BY loja_id, competencia
        HAVING SUM(COALESCE(realizado_faturamento_dia, 0)) > 0
      `

      const grupos = db.newQuery(querySomas).all()
      if (!grupos || grupos.length === 0) {
        console.log(
          '[MIGRATION 0187] Nenhum registro de distribuição diária com realizado encontrado. No-op.',
        )
        return
      }

      console.log(
        `[MIGRATION 0187] Encontrados ${grupos.length} pares loja/competência com distribuição diária.`,
      )

      for (let i = 0; i < grupos.length; i++) {
        const item = grupos[i]
        const lojaId = item.loja_id
        const comp = item.competencia
        const somaFat = Math.round((Number(item.soma_fat) || 0) * 100) / 100
        const somaTks = Number(item.soma_tickets) || 0
        const somaVol = Number(item.soma_volume) || 0

        if (!lojaId || !comp || somaFat <= 0) continue

        // Atualizar via SQL direto em metas_mensais
        const sqlUpdate = `
          UPDATE metas_mensais
          SET 
            realizado_faturamento = {:somaFat},
            origem_dados = 'soma da distribuição diária',
            realizado_tickets = CASE WHEN {:somaTks} > 0 THEN {:somaTks} ELSE realizado_tickets END,
            realizado_tm = CASE 
              WHEN {:somaTks} > 0 THEN ROUND({:somaFat} / {:somaTks}, 2)
              WHEN COALESCE(realizado_tickets, 0) > 0 THEN ROUND({:somaFat} / realizado_tickets, 2)
              ELSE realizado_tm
            END,
            realizado_volume = CASE WHEN {:somaVol} > 0 THEN {:somaVol} ELSE realizado_volume END,
            realizado_pm = CASE 
              WHEN {:somaVol} > 0 THEN ROUND({:somaFat} / {:somaVol}, 2)
              WHEN COALESCE(realizado_volume, 0) > 0 THEN ROUND({:somaFat} / realizado_volume, 2)
              ELSE realizado_pm
            END,
            updated = strftime('%Y-%m-%d %H:%M:%f', 'now')
          WHERE loja_id = {:lojaId} AND competencia = {:comp}
        `

        const resExec = db
          .newQuery(sqlUpdate)
          .bind({
            somaFat: somaFat,
            somaTks: somaTks,
            somaVol: somaVol,
            lojaId: lojaId,
            comp: comp,
          })
          .execute()

        // Se não atualizou nenhuma linha (registro ainda não existia), inserir
        const rowsExistentes = db
          .newQuery(
            'SELECT id FROM metas_mensais WHERE loja_id = {:lojaId} AND competencia = {:comp}',
          )
          .bind({ lojaId: lojaId, comp: comp })
          .all()

        if (!rowsExistentes || rowsExistentes.length === 0) {
          const partesComp = comp.split('-')
          const ano = parseInt(partesComp[0], 10) || 2026
          const mes = parseInt(partesComp[1], 10) || 1

          const sqlInsert = `
            INSERT INTO metas_mensais (
              id, loja_id, ano, mes, competencia, realizado_faturamento, origem_dados,
              realizado_tickets, realizado_tm, realizado_volume, realizado_pm,
              created, updated
            ) VALUES (
              substr(hex(randomblob(8)), 1, 15),
              {:lojaId}, {:ano}, {:mes}, {:comp}, {:somaFat}, 'soma da distribuição diária',
              {:somaTks},
              CASE WHEN {:somaTks} > 0 THEN ROUND({:somaFat} / {:somaTks}, 2) ELSE 0 END,
              {:somaVol},
              CASE WHEN {:somaVol} > 0 THEN ROUND({:somaFat} / {:somaVol}, 2) ELSE 0 END,
              strftime('%Y-%m-%d %H:%M:%f', 'now'),
              strftime('%Y-%m-%d %H:%M:%f', 'now')
            )
          `

          db.newQuery(sqlInsert)
            .bind({
              lojaId: lojaId,
              ano: ano,
              mes: mes,
              comp: comp,
              somaFat: somaFat,
              somaTks: somaTks,
              somaVol: somaVol,
            })
            .execute()
        }
      }

      console.log(
        '[MIGRATION 0187] Reconciliação de metas_mensais com somatório da distribuição diária concluída com sucesso.',
      )
    } catch (err) {
      console.warn('[MIGRATION 0187] Erro ao reconciliar metas_mensais:', err)
    }
  },
  (app) => {
    // down: no-op (dados de histórico preservados)
  },
)
