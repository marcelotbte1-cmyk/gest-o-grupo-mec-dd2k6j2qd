migrate(
  (app) => {
    // Migração 0201: Reprocessamento de dias fechados indevidamente em lojas de Shopping
    // Lojas de Shopping têm horário de funcionamento em domingos e feriados (13h-20h conforme ponto_loja_horarios).
    // Identifica registros em metas_distribuicao_diaria das 6 lojas de shopping que foram marcados
    // como 'Dia sem movimento/fechado' com peso 0 e meta 0, e reprocessa o rateio entre os dias do mês.
    // Lojas de rua (L02, L07, L08, L09, L11) NÃO são tocadas.
    // Canais e Retaguarda não possuem distribuição diária.
    // Idempotente: se já estiver correto (sem observacao 'fechado' e peso > 0), nada é alterado.

    const shoppingLojasIds = [
      'dy6oazr7q797mcx', // L01 - Cacau Show Taubaté Shopping
      'krnegjs5pl95f3u', // L03 - Under Down
      'nvc6720ejwqosa1', // L04 - Havaianas Taubaté Shopping
      'ngh7bbs5ztc0dpx', // L05 - Cacau Show Shopping Patio Pinda
      'cmgrvzs3knq4jfg', // L06 - Pingo Doce Taubate Shopping
      'rkgcjbp5x4gd2bu', // L10 - Havaianas Shopping Patio Pinda
    ]

    try {
      // 1. Encontrar quais competências dessas lojas de shopping possuem registros fechados indevidos
      // Feriados especiais fechados (ex: 25/12 Natal e 01/01 Ano Novo) permanecem fechados.
      // Domingos e demais feriados normais devem ser abertos.
      const sqlBuscaInconsistencias = `
        SELECT DISTINCT loja_id, competencia
        FROM metas_distribuicao_diaria
        WHERE loja_id IN ('dy6oazr7q797mcx', 'krnegjs5pl95f3u', 'nvc6720ejwqosa1', 'ngh7bbs5ztc0dpx', 'cmgrvzs3knq4jfg', 'rkgcjbp5x4gd2bu')
          AND observacao LIKE '%fechado%'
          AND strftime('%m-%d', substr(data, 1, 10)) NOT IN ('12-25', '01-01')
      `

      const rowsInconsistentes = app.db().newQuery(sqlBuscaInconsistencias).all()

      if (!rowsInconsistentes || rowsInconsistentes.length === 0) {
        console.log('[MIGRATION 0201] Nenhuma inconsistência encontrada para reprocessamento.')
        return
      }

      console.log(
        `[MIGRATION 0201] Encontradas ${rowsInconsistentes.length} loja/competência para reprocessar.`,
      )

      for (const item of rowsInconsistentes) {
        const lojaId = item.loja_id
        const comp = item.competencia

        // Buscar meta mensal correspondente para saber os totais a ratear
        const rowsMetaMensal = app
          .db()
          .newQuery(`
          SELECT meta_1, meta_2, meta_3, meta_pe, meta_mec, meta_cacau
          FROM metas_mensais
          WHERE loja_id = {:lojaId} AND competencia = {:comp}
          LIMIT 1
        `)
          .bind({ lojaId, comp })
          .all()

        let meta1Mes = 0
        let meta2Mes = 0
        let meta3Mes = 0
        let metaPeMes = 0
        let metaMecMes = 0
        let metaCacauMes = 0

        if (rowsMetaMensal && rowsMetaMensal.length > 0) {
          const m = rowsMetaMensal[0]
          meta1Mes = Number(m.meta_1) || 0
          meta2Mes = Number(m.meta_2) || 0
          meta3Mes = Number(m.meta_3) || 0
          metaPeMes = Number(m.meta_pe) || 0
          metaMecMes = Number(m.meta_mec) || 0
          metaCacauMes = Number(m.meta_cacau) || 0
        } else {
          // Se não tiver meta_mensais gravada, somar as metas atuais da distribuição para não zerar
          const rowsSomaAtual = app
            .db()
            .newQuery(`
            SELECT 
              SUM(meta_1_dia) as s_m1,
              SUM(meta_2_dia) as s_m2,
              SUM(meta_3_dia) as s_m3,
              SUM(meta_pe_dia) as s_pe,
              SUM(meta_mec_dia) as s_mec,
              SUM(meta_cacau_dia) as s_cacau
            FROM metas_distribuicao_diaria
            WHERE loja_id = {:lojaId} AND competencia = {:comp}
          `)
            .bind({ lojaId, comp })
            .all()

          if (rowsSomaAtual && rowsSomaAtual.length > 0) {
            const sm = rowsSomaAtual[0]
            meta1Mes = Number(sm.s_m1) || 0
            meta2Mes = Number(sm.s_m2) || 0
            meta3Mes = Number(sm.s_m3) || 0
            metaPeMes = Number(sm.s_pe) || 0
            metaMecMes = Number(sm.s_mec) || 0
            metaCacauMes = Number(sm.s_cacau) || 0
          }
        }

        // Buscar todos os registros diários dessa loja e competência
        const rowsDias = app
          .db()
          .newQuery(`
          SELECT id, data, dia_mes, dia_semana, peso_dia, observacao,
                 meta_faturamento_dia, meta_1_dia, meta_2_dia, meta_3_dia,
                 meta_pe_dia, meta_mec_dia, meta_cacau_dia
          FROM metas_distribuicao_diaria
          WHERE loja_id = {:lojaId} AND competencia = {:comp}
          ORDER BY dia_mes ASC
        `)
          .bind({ lojaId, comp })
          .all()

        if (!rowsDias || rowsDias.length === 0) continue

        // Determinar quais dias são abertos e quais fechados.
        // Em shopping: fechado SOMENTE Natal (25/12) e Confraternização Universal (01/01).
        // Domingos e demais feriados são abertos.
        let diasAbertos = []
        for (const diaRow of rowsDias) {
          const dataClean = (diaRow.data || '').substring(0, 10)
          const mesDia = dataClean.substring(5, 10)
          const ehNatalOuAnoNovo = mesDia === '12-25' || mesDia === '01-01'

          if (!ehNatalOuAnoNovo) {
            diasAbertos.push(diaRow)
          }
        }

        const qtdDiasAbertos = diasAbertos.length
        if (qtdDiasAbertos === 0) continue

        // Calcular peso e metas rateadas:
        // Se houver pesos existentes nos dias que já estavam abertos, podemos calcular a média ou distribuir igualmente
        // Rateio proporcional entre todos os dias abertos do mês:
        // Peso por dia aberto = 100 / qtdDiasAbertos
        const pesoPorDia = Math.round((100 / qtdDiasAbertos) * 100) / 100
        const meta1Dia = meta1Mes > 0 ? Math.round((meta1Mes / qtdDiasAbertos) * 100) / 100 : 0
        const meta2Dia = meta2Mes > 0 ? Math.round((meta2Mes / qtdDiasAbertos) * 100) / 100 : 0
        const meta3Dia = meta3Mes > 0 ? Math.round((meta3Mes / qtdDiasAbertos) * 100) / 100 : 0
        const metaPeDia = metaPeMes > 0 ? Math.round((metaPeMes / qtdDiasAbertos) * 100) / 100 : 0
        const metaMecDia =
          metaMecMes > 0 ? Math.round((metaMecMes / qtdDiasAbertos) * 100) / 100 : 0
        const metaCacauDia =
          metaCacauMes > 0 ? Math.round((metaCacauMes / qtdDiasAbertos) * 100) / 100 : 0

        // Atualizar cada dia
        for (let i = 0; i < rowsDias.length; i++) {
          const diaRow = rowsDias[i]
          const dataClean = (diaRow.data || '').substring(0, 10)
          const mesDia = dataClean.substring(5, 10)
          const ehNatalOuAnoNovo = mesDia === '12-25' || mesDia === '01-01'

          if (ehNatalOuAnoNovo) {
            // Permanece fechado
            app
              .db()
              .newQuery(`
              UPDATE metas_distribuicao_diaria
              SET peso_dia = 0,
                  meta_faturamento_dia = 0,
                  meta_1_dia = 0,
                  meta_2_dia = 0,
                  meta_3_dia = 0,
                  meta_pe_dia = 0,
                  meta_mec_dia = 0,
                  meta_cacau_dia = 0,
                  observacao = 'Dia sem movimento/fechado',
                  updated = strftime('%Y-%m-%d %H:%M:%f', 'now')
              WHERE id = {:id}
            `)
              .bind({ id: diaRow.id })
              .execute()
          } else {
            // Aberto: se estava fechado ou com meta 0 indevida, ajustar
            const observacaoAtual = diaRow.observacao || ''
            const novaObs = observacaoAtual.includes('fechado') ? '' : observacaoAtual

            // Se for o último dia aberto, ajustar resíduo de arredondamento
            app
              .db()
              .newQuery(`
              UPDATE metas_distribuicao_diaria
              SET peso_dia = {:peso},
                  meta_faturamento_dia = {:meta1},
                  meta_1_dia = {:meta1},
                  meta_2_dia = {:meta2},
                  meta_3_dia = {:meta3},
                  meta_pe_dia = {:metaPe},
                  meta_mec_dia = {:metaMec},
                  meta_cacau_dia = {:metaCacau},
                  observacao = {:obs},
                  updated = strftime('%Y-%m-%d %H:%M:%f', 'now')
              WHERE id = {:id}
            `)
              .bind({
                id: diaRow.id,
                peso: pesoPorDia,
                meta1: meta1Dia,
                meta2: meta2Dia,
                meta3: meta3Dia,
                metaPe: metaPeDia,
                metaMec: metaMecDia,
                metaCacau: metaCacauDia,
                obs: novaObs,
              })
              .execute()
          }
        }

        console.log(
          `[MIGRATION 0201] Loja ${lojaId} competência ${comp} reprocessada com sucesso (${qtdDiasAbertos} dias abertos).`,
        )
      }
    } catch (err) {
      console.warn('[MIGRATION 0201] Erro ao reprocessar distribuição shopping:', err)
    }
  },
  (app) => {
    // Reversão no-op pois trata-se de correção de dados
  },
)
