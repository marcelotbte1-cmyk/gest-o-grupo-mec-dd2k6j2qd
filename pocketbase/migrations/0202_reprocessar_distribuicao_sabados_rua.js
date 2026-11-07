/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0202: Reprocessar sábados fechados indevidamente (L07, L08, L09) em 2025-11
 * + auditar L02 e L11 + garantir que nenhum dia aberto fique zerado.
 *
 * Lojas de rua abrem aos sábados (conforme ponto_loja_horarios, ex. L07 sáb 08:45-14:00).
 * Em 2025-11, os sábados 01, 08, 15, 22 e 29/11 das lojas L07, L08 e L09 foram marcados
 * incorretamente como 'Dia sem movimento/fechado' com peso 0 e meta 0.
 *
 * Esta migração:
 * 1. Reprocessa L07, L08 e L09 em 2025-11: sábados abertos com peso e meta calculados;
 * 2. Audita L02 e L11 para garantir nenhum dia aberto zerado indevidamente;
 * 3. Fecha as metas diárias cravado com a meta mensal;
 * 4. É totalmente idempotente e não duplica registros.
 */
migrate(
  (app) => {
    const FERIADOS_2025_11 = {
      '2025-11-02': 'Finados',
      '2025-11-15': 'Proclamação da República',
      '2025-11-20': 'Dia da Consciência Negra',
    }

    const NOMES_DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    function ehDiaAbertoRua(diaSemanaNum, dataStr) {
      // 0 = Domingo: Fechado para loja de rua
      if (diaSemanaNum === 0) {
        return { aberto: false, motivo: 'Domingo (Loja de Rua fechada)' }
      }
      // Feriado em dia de semana (segunda a sexta): fechado
      // Sábado (diaSemanaNum === 6): lojas de rua abrem sábado conforme horário cadastrado
      if (diaSemanaNum !== 6 && FERIADOS_2025_11[dataStr]) {
        return { aberto: false, motivo: `Feriado: ${FERIADOS_2025_11[dataStr]}` }
      }
      return { aberto: true }
    }

    const lojasAlvo = [
      { id: 'becg4shg8ob32sk', codigo: 'L07', layout: 'LAYOUT_A' },
      { id: 'hev3e8a658yxv9a', codigo: 'L08', layout: 'LAYOUT_A' },
      { id: 'xb80vxbsmju7dfe', codigo: 'L09', layout: 'LAYOUT_B' },
      { id: 'ntw4a5iaer4dvcg', codigo: 'L02', layout: 'LAYOUT_A' },
      { id: 'wluuao2jw3ilwbn', codigo: 'L11', layout: 'LAYOUT_C' },
    ]

    function reprocessarLojaRua(lojaInfo) {
      const { id: lojaId, codigo, layout } = lojaInfo

      // 1. Carregar meta mensal de 2025-11
      let metaReg = null
      try {
        metaReg = app.findFirstRecordByFilter(
          'metas_mensais',
          `loja_id = '${lojaId}' && competencia = '2025-11'`,
        )
      } catch (_) {}

      if (!metaReg) {
        console.log(`[0202] Loja ${codigo}: sem registro em metas_mensais para 2025-11. Pulando.`)
        return
      }

      const meta1 = Number(metaReg.get('meta_1')) || 0
      const meta2 = Number(metaReg.get('meta_2')) || 0
      const meta3 = Number(metaReg.get('meta_3')) || 0
      const metaMec = Number(metaReg.get('meta_mec')) || 0
      const metaCacau = Number(metaReg.get('meta_cacau')) || 0
      const metaTm = Number(metaReg.get('meta_tm')) || 0
      const metaTickets = Number(metaReg.get('meta_tickets')) || 0

      let metaFatMensal = 0
      let metaMecMensal = 0
      let metaCacauMensal = 0
      let meta1Mensal = 0
      let meta2Mensal = 0
      let meta3Mensal = 0
      let metaPeMensal = 0

      if (layout === 'LAYOUT_A') {
        const realMec = metaMec > 0 ? metaMec : meta1
        const realCacau = metaCacau > 0 ? metaCacau : meta2
        metaFatMensal = realMec > 0 ? realMec : realCacau
        metaMecMensal = realMec
        metaCacauMensal = realCacau
        meta1Mensal = realMec
        meta2Mensal = realCacau
      } else if (layout === 'LAYOUT_B') {
        const peCalculado = meta1 > 0 ? Math.round(meta1 * 0.95 * 100) / 100 : metaMec || 0
        metaFatMensal = meta1 > 0 ? meta1 : peCalculado > 0 ? peCalculado : meta2
        metaMecMensal = peCalculado
        meta1Mensal = meta1
        meta2Mensal = meta2
        meta3Mensal = meta3
        metaPeMensal = peCalculado
      } else {
        metaFatMensal = meta1 > 0 ? meta1 : meta2
        metaMecMensal = meta1
        metaCacauMensal = meta2
        meta1Mensal = meta1
        meta2Mensal = meta2
      }

      if (metaFatMensal <= 0) {
        console.log(`[0202] Loja ${codigo}: meta de faturamento zero/inválida. Pulando.`)
        return
      }

      // 2. Carregar registros diários existentes
      let recsExistentes = []
      try {
        recsExistentes = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          `loja_id = '${lojaId}' && competencia = '2025-11'`,
          'dia_mes',
          50,
          0,
        )
      } catch (_) {}

      const mapaExistentes = new Map()
      for (const r of recsExistentes) {
        mapaExistentes.set(Number(r.get('dia_mes')), r)
      }

      // 3. Pesos da semana (padrão loja de rua: seg-sex com peso normal, sáb ~2.92%)
      // Tentativa de ler configuracoes_loja 'pesos_dias_semana'
      let pesosSemana = [0, 3.86, 3.73, 4.14, 3.99, 5.61, 2.92] // fallback rua alinhado com L02
      try {
        const cfg = app.findFirstRecordByFilter(
          'configuracoes_loja',
          `loja_id = '${lojaId}' && chave = 'pesos_dias_semana'`,
        )
        if (cfg && cfg.get('valor')) {
          const parsed = JSON.parse(cfg.get('valor'))
          if (Array.isArray(parsed) && parsed.length === 7) {
            // Se sábado estava 0 no cfg mas loja abre sábado, usar fallback 2.92
            if (!parsed[6] || parsed[6] <= 0) parsed[6] = 2.92
            pesosSemana = parsed
          }
        }
      } catch (_) {}

      // 4. Montar os 30 dias de novembro/2025
      const diasMes = []
      let somaPesosAbertos = 0

      for (let dia = 1; dia <= 30; dia++) {
        const dataStr = `2025-11-${String(dia).padStart(2, '0')}`
        const dt = new Date(2025, 10, dia, 12)
        const diaSemanaNum = dt.getDay()
        const diaSemanaNome = NOMES_DIAS_SEMANA[diaSemanaNum]

        const status = ehDiaAbertoRua(diaSemanaNum, dataStr)
        const aberto = status.aberto
        const motivoFechado = status.motivo || ''

        const pesoBruto = aberto ? Number(pesosSemana[diaSemanaNum]) || 1 : 0
        if (aberto) somaPesosAbertos += pesoBruto

        diasMes.push({
          dia,
          dataStr,
          diaSemanaNum,
          diaSemanaNome,
          aberto,
          motivoFechado,
          pesoBruto,
        })
      }

      if (somaPesosAbertos <= 0) somaPesosAbertos = 1

      // 5. Calcular metas diárias e ajustar cravado no último dia aberto
      let somaFatCalc = 0
      let somaMecCalc = 0
      let somaCacauCalc = 0
      let somaPeCalc = 0
      let soma1Calc = 0
      let soma2Calc = 0
      let soma3Calc = 0
      let somaTicketsCalc = 0

      const diasCalculados = diasMes.map((d) => {
        const proporcao = d.aberto ? d.pesoBruto / somaPesosAbertos : 0
        const pesoPct = Math.round(proporcao * 10000) / 100

        const metaFatDia = d.aberto ? Math.round(metaFatMensal * proporcao * 100) / 100 : 0
        const metaMecDia =
          d.aberto && metaMecMensal ? Math.round(metaMecMensal * proporcao * 100) / 100 : 0
        const metaCacauDia =
          d.aberto && metaCacauMensal ? Math.round(metaCacauMensal * proporcao * 100) / 100 : 0
        const metaPeDia =
          d.aberto && metaPeMensal ? Math.round(metaPeMensal * proporcao * 100) / 100 : 0
        const meta1Dia =
          d.aberto && meta1Mensal ? Math.round(meta1Mensal * proporcao * 100) / 100 : metaFatDia
        const meta2Dia =
          d.aberto && meta2Mensal ? Math.round(meta2Mensal * proporcao * 100) / 100 : 0
        const meta3Dia =
          d.aberto && meta3Mensal ? Math.round(meta3Mensal * proporcao * 100) / 100 : 0

        const metaTmDia = metaTm || 0
        const metaTicketsDia = d.aberto
          ? metaTmDia > 0
            ? Math.round(metaFatDia / metaTmDia)
            : metaTickets > 0
              ? Math.round(metaTickets * proporcao)
              : 0
          : 0

        somaFatCalc += metaFatDia
        somaMecCalc += metaMecDia
        somaCacauCalc += metaCacauDia
        somaPeCalc += metaPeDia
        soma1Calc += meta1Dia
        soma2Calc += meta2Dia
        soma3Calc += meta3Dia
        somaTicketsCalc += metaTicketsDia

        return {
          ...d,
          pesoPct,
          metaFatDia,
          metaMecDia,
          metaCacauDia,
          metaPeDia,
          meta1Dia,
          meta2Dia,
          meta3Dia,
          metaTmDia,
          metaTicketsDia,
        }
      })

      // Ajuste de fechamento no último dia aberto (para bater cravado com a meta mensal)
      const ultimoAberto = [...diasCalculados].reverse().find((d) => d.aberto)
      if (ultimoAberto) {
        const difFat = Math.round((metaFatMensal - somaFatCalc) * 100) / 100
        const difMec = metaMecMensal ? Math.round((metaMecMensal - somaMecCalc) * 100) / 100 : 0
        const difCacau = metaCacauMensal
          ? Math.round((metaCacauMensal - somaCacauCalc) * 100) / 100
          : 0
        const difPe = metaPeMensal ? Math.round((metaPeMensal - somaPeCalc) * 100) / 100 : 0
        const dif1 = meta1Mensal ? Math.round((meta1Mensal - soma1Calc) * 100) / 100 : difFat
        const dif2 = meta2Mensal ? Math.round((meta2Mensal - soma2Calc) * 100) / 100 : 0
        const dif3 = meta3Mensal ? Math.round((meta3Mensal - soma3Calc) * 100) / 100 : 0
        const difTickets = metaTickets > 0 ? metaTickets - somaTicketsCalc : 0

        ultimoAberto.metaFatDia = Math.round((ultimoAberto.metaFatDia + difFat) * 100) / 100
        if (metaMecMensal)
          ultimoAberto.metaMecDia = Math.round((ultimoAberto.metaMecDia + difMec) * 100) / 100
        if (metaCacauMensal)
          ultimoAberto.metaCacauDia = Math.round((ultimoAberto.metaCacauDia + difCacau) * 100) / 100
        if (metaPeMensal)
          ultimoAberto.metaPeDia = Math.round((ultimoAberto.metaPeDia + difPe) * 100) / 100
        if (meta1Mensal)
          ultimoAberto.meta1Dia = Math.round((ultimoAberto.meta1Dia + dif1) * 100) / 100
        if (meta2Mensal)
          ultimoAberto.meta2Dia = Math.round((ultimoAberto.meta2Dia + dif2) * 100) / 100
        if (meta3Mensal)
          ultimoAberto.meta3Dia = Math.round((ultimoAberto.meta3Dia + dif3) * 100) / 100
        if (metaTickets > 0)
          ultimoAberto.metaTicketsDia = Math.max(0, ultimoAberto.metaTicketsDia + difTickets)
      }

      // 6. Atualizar ou criar registros em metas_distribuicao_diaria
      const col = app.findCollectionByNameOrId('metas_distribuicao_diaria')
      let atualizados = 0
      let criados = 0

      for (const d of diasCalculados) {
        const existente = mapaExistentes.get(d.dia)
        const rec = existente || new Record(col)

        rec.set('loja_id', lojaId)
        rec.set('data', `${d.dataStr} 00:00:00.000Z`)
        rec.set('competencia', '2025-11')
        rec.set('dia_mes', d.dia)
        rec.set('dia_semana', d.diaSemanaNome)
        rec.set('peso_dia', d.pesoPct)
        rec.set('meta_faturamento_dia', d.metaFatDia)
        rec.set('meta_mec_dia', d.metaMecDia)
        rec.set('meta_cacau_dia', d.metaCacauDia)
        rec.set('meta_pe_dia', d.metaPeDia)
        rec.set('meta_1_dia', d.meta1Dia)
        rec.set('meta_2_dia', d.meta2Dia)
        rec.set('meta_3_dia', d.meta3Dia)
        rec.set('meta_tm_dia', d.metaTmDia)
        rec.set('meta_tickets_dia', d.metaTicketsDia)
        rec.set('observacao', d.aberto ? '' : d.motivoFechado)

        app.save(rec)
        if (existente) atualizados++
        else criados++
      }

      console.log(
        `[0202] Loja ${codigo} (${lojaId}) reprocessada com sucesso: ${atualizados} atualizados, ${criados} criados. Sábados abertos com peso e meta calculados.`,
      )
    }

    // Executar reprocessamento para L07, L08, L09 e auditar L02 e L11
    for (const loja of lojasAlvo) {
      try {
        reprocessarLojaRua(loja)
      } catch (err) {
        console.error(`[0202] Erro ao reprocessar loja ${loja.codigo}:`, err)
      }
    }
  },
  (app) => {
    // Reversão não é necessária pois dados anteriores estavam incorretos (sábados zerados)
  },
)
