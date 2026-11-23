/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0237 — CORREÇÃO METAS:
 * (1) L07/L08 (lojas de Rua) em 2025-11: realizado do SÁBADO foi gravado no DOMINGO
 *     seguinte pela função Reprocessar realizado (datas tratadas em UTC viravam o dia
 *     seguinte no fuso de Brasília). Reposiciona: Domingo perde o realizado e o Sábado
 *     anterior recebe o valor. Total do mês permanece idêntico (só reposicionado).
 * (2) L09 e L11 NÃO têm nenhum realizado de 2025-11 gravado — a fonte original (planilha
 *     de fechamentos retroativos) não foi fornecida, então NENHUM realizado é inventado.
 *     Os pesos diários delas usam o padrão de loja de rua (fallback do config/L02).
 * (3) Regenera a distribuição diária 2026-11 das lojas de Rua (L02, L07, L08, L09, L11)
 *     com pesos derivados da base 2025-11 corrigida (Domingo peso 0), MANTENDO a meta
 *     mensal de cada loja intacta — só a divisão diária muda; a soma fecha cravado.
 * Idempotente: pode rodar mais de uma vez sem duplicar nem multiplicar valores.
 */
migrate(
  (app) => {
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    // Pares (domingo, sábado anterior) com desalinhamento confirmado no banco
    var REPOSICIONAMENTOS = [
      {
        lojaId: 'becg4shg8ob32sk',
        codigo: 'L07',
        pares: [
          { dom: '2025-11-02', sab: '2025-11-01' },
          { dom: '2025-11-09', sab: '2025-11-08' },
          { dom: '2025-11-16', sab: '2025-11-15' },
          { dom: '2025-11-23', sab: '2025-11-22' },
        ],
      },
      {
        lojaId: 'hev3e8a658yxv9a',
        codigo: 'L08',
        pares: [
          { dom: '2025-11-02', sab: '2025-11-01' },
          { dom: '2025-11-09', sab: '2025-11-08' },
          { dom: '2025-11-16', sab: '2025-11-15' },
          { dom: '2025-11-23', sab: '2025-11-22' },
        ],
      },
    ]

    var LOJAS_RUA = [
      { id: 'ntw4a5iaer4dvcg', codigo: 'L02', layout: 'LAYOUT_A' },
      { id: 'becg4shg8ob32sk', codigo: 'L07', layout: 'LAYOUT_A' },
      { id: 'hev3e8a658yxv9a', codigo: 'L08', layout: 'LAYOUT_A' },
      { id: 'xb80vxbsmju7dfe', codigo: 'L09', layout: 'LAYOUT_B' },
      { id: 'wluuao2jw3ilwbn', codigo: 'L11', layout: 'LAYOUT_C' },
    ]

    var FALLBACK_RUA = [0, 3.86, 3.73, 4.14, 3.99, 5.61, 2.92]

    function buscarDia(lojaId, dataDia) {
      try {
        return app.findFirstRecordByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" +
            lojaId +
            "' && data >= '" +
            dataDia +
            " 00:00:00.000Z' && data < '" +
            dataDia +
            " 23:59:59.000Z'",
        )
      } catch (_) {
        return null
      }
    }

    // ---------- PASSO 1: reposicionar realizado Sábado->Domingo (L07/L08, 2025-11) ----------
    for (var r = 0; r < REPOSICIONAMENTOS.length; r++) {
      var item = REPOSICIONAMENTOS[r]
      for (var p = 0; p < item.pares.length; p++) {
        var par = item.pares[p]
        var domRec = buscarDia(item.lojaId, par.dom)
        if (!domRec) continue
        var valorDom = Number(domRec.get('realizado_faturamento_dia')) || 0
        var obsDom = String(domRec.get('observacao') || '')
        var veioDesalinhado = valorDom > 0 && obsDom.indexOf('fechada') !== -1
        if (!veioDesalinhado) continue // já corrigido (idempotência)

        var sabRec = buscarDia(item.lojaId, par.sab)
        if (!sabRec) continue

        var valorSab = Number(sabRec.get('realizado_faturamento_dia')) || 0
        sabRec.set('realizado_faturamento_dia', Math.round((valorSab + valorDom) * 100) / 100)
        app.save(sabRec)

        domRec.set('realizado_faturamento_dia', 0)
        domRec.set('realizado_tickets_dia', 0)
        domRec.set('realizado_volume_dia', 0)
        app.save(domRec)

        console.log(
          '[0237] ' +
            item.codigo +
            ': R$ ' +
            valorDom.toFixed(2) +
            ' movido de ' +
            par.dom +
            ' (Domingo) para ' +
            par.sab +
            ' (Sábado)',
        )
      }
    }

    // ---------- PASSO 2: regenerar distribuição 2026-11 das lojas de Rua ----------
    for (var i = 0; i < LOJAS_RUA.length; i++) {
      var loja = LOJAS_RUA[i]

      // 2.1 meta mensal de 2026-11 (NÃO muda)
      var metaReg = null
      try {
        metaReg = app.findFirstRecordByFilter(
          'metas_mensais',
          "loja_id = '" + loja.id + "' && competencia = '2026-11'",
        )
      } catch (_) {}
      if (!metaReg) {
        console.log('[0237] ' + loja.codigo + ': sem metas_mensais 2026-11. Pulando regeneração.')
        continue
      }

      var m1 = Number(metaReg.get('meta_1')) || 0
      var m2 = Number(metaReg.get('meta_2')) || 0
      var m3 = Number(metaReg.get('meta_3')) || 0
      var mMec = Number(metaReg.get('meta_mec')) || 0
      var mCacau = Number(metaReg.get('meta_cacau')) || 0
      var mTm = Number(metaReg.get('meta_tm')) || 0
      var mTickets = Number(metaReg.get('meta_tickets')) || 0

      var fatMensal, mecMensal, cacauMensal, peMensal, c1, c2, c3
      mecMensal = cacauMensal = peMensal = c1 = c2 = c3 = 0
      if (loja.layout === 'LAYOUT_A') {
        var rmec = mMec > 0 ? mMec : m1
        var rcac = mCacau > 0 ? mCacau : m2
        fatMensal = rmec > 0 ? rmec : rcac
        mecMensal = rmec
        cacauMensal = rcac
        c1 = rmec
        c2 = rcac
      } else if (loja.layout === 'LAYOUT_B') {
        var pe = m1 > 0 ? Math.round(m1 * 0.95 * 100) / 100 : mMec || 0
        fatMensal = m1 > 0 ? m1 : pe > 0 ? pe : m2
        mecMensal = pe
        c1 = m1
        c2 = m2
        c3 = m3
        peMensal = pe
      } else {
        fatMensal = m1 > 0 ? m1 : m2
        mecMensal = m1
        cacauMensal = m2
        c1 = m1
        c2 = m2
      }
      if (!(fatMensal > 0)) {
        console.log('[0237] ' + loja.codigo + ': meta mensal 2026-11 zerada. Pulando.')
        continue
      }

      // 2.2 pesos por dia da semana a partir da base 2025-11 CORRIGIDA
      // Peso POR OCORRÊNCIA: média de realizado do dia da semana (dias com venda)
      // dividida pelo realizado total do mês. Ex.: Sábado com 4 dias vendendo
      // 3010/3813/2922/3907 em um mês de ~107k => peso ~3,19% por sábado.
      var somaPorDia = [0, 0, 0, 0, 0, 0, 0]
      var qtdPorDia = [0, 0, 0, 0, 0, 0, 0]
      var temBase2025 = false
      try {
        var recs2025 = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + loja.id + "' && competencia = '2025-11'",
          'dia_mes',
          50,
          0,
        )
        for (var a = 0; a < recs2025.length; a++) {
          var v = Number(recs2025[a].get('realizado_faturamento_dia')) || 0
          var idx = NOMES.indexOf(String(recs2025[a].get('dia_semana') || ''))
          if (v > 0 && idx > 0) {
            somaPorDia[idx] += v
            qtdPorDia[idx] += 1
            temBase2025 = true
          }
        }
      } catch (_) {}

      var pesosSemana = [0, 0, 0, 0, 0, 0, 0]
      if (temBase2025) {
        var somaTotal = 0
        for (var d0 = 0; d0 < 7; d0++) somaTotal += somaPorDia[d0]
        // Ocorrências na grade de 2026-11: nov/2026 tem 4 sábados (07/14/21/28)
        var ocorrencias26 = [0, 0, 0, 0, 0, 0, 0]
        for (var oc = 1; oc <= 30; oc++) ocorrencias26[new Date(2026, 10, oc, 12).getDay()]++
        var somaPonderada = 0
        for (var d1 = 1; d1 < 7; d1++) {
          if (qtdPorDia[d1] > 0 && ocorrencias26[d1] > 0) {
            // média de venda do dia D / soma das MÉDIAS => peso da ocorrência soma 100%
            somaPonderada += somaPorDia[d1] / qtdPorDia[d1]
          }
        }
        for (var d1b = 1; d1b < 7; d1b++) {
          var pesoOcorr = 0
          if (qtdPorDia[d1b] > 0 && ocorrencias26[d1b] > 0) {
            pesoOcorr = (somaPorDia[d1b] / qtdPorDia[d1b] / somaPonderada) * 100
          } else if (somaPonderada > 0) {
            pesoOcorr = (1 / (6 * somaPonderada)) * 100 // dia sem base em 2025: rateia o resto
          }
          pesosSemana[d1b] = pesoOcorr
        }
      } else {
        // L09/L11: sem realizado 2025 — usa fallback (config da loja, senão padrão rua L02)
        try {
          var cfg = app.findFirstRecordByFilter(
            'configuracoes_loja',
            "loja_id = '" + loja.id + "' && chave = 'pesos_dias_semana'",
          )
          if (cfg && cfg.get('valor')) {
            var parsed = JSON.parse(cfg.get('valor'))
            if (parsed && parsed.length === 7) pesosSemana = parsed
          }
        } catch (_) {}
        if (!pesosSemana[6] || pesosSemana[6] <= 0) pesosSemana = FALLBACK_RUA.slice()
      }
      // Loja de Rua: Domingo NUNCA abre
      pesosSemana[0] = 0

      var somaAbertos = 0
      for (var d2 = 1; d2 < 7; d2++) somaAbertos += pesosSemana[d2] > 0 ? pesosSemana[d2] : 0
      if (!(somaAbertos > 0)) somaAbertos = 1

      // peso do Sábado ANTES (para o relatório antes/depois)
      var sabAntes = 0
      try {
        var sabAntesRec = buscarDia(loja.id, '2026-11-01') // 01/11/2026 é Sábado
        if (sabAntesRec) sabAntes = Number(sabAntesRec.get('peso_dia')) || 0
      } catch (_) {}

      // 2.3 gerar os 30 dias de 2026-11
      var dias = []
      var somaFat = 0,
        somaMec = 0,
        somaCac = 0,
        somaPe = 0,
        soma1 = 0,
        soma2 = 0,
        soma3 = 0
      for (var dia = 1; dia <= 30; dia++) {
        var dataStr = '2026-11-' + (dia < 10 ? '0' + dia : '' + dia)
        var dow = new Date(2026, 10, dia, 12).getDay()
        var aberto = dow !== 0
        var proporcao = aberto && pesosSemana[dow] > 0 ? pesosSemana[dow] / somaAbertos : 0
        var pesoPct = Math.round(proporcao * 10000) / 100
        var fatDia = aberto ? Math.round(fatMensal * proporcao * 100) / 100 : 0
        var mecDia = aberto && mecMensal ? Math.round(mecMensal * proporcao * 100) / 100 : 0
        var cacDia = aberto && cacauMensal ? Math.round(cacauMensal * proporcao * 100) / 100 : 0
        var peDia = aberto && peMensal ? Math.round(peMensal * proporcao * 100) / 100 : 0
        var d1v = aberto && c1 ? Math.round(c1 * proporcao * 100) / 100 : fatDia
        var d2v = aberto && c2 ? Math.round(c2 * proporcao * 100) / 100 : 0
        var d3v = aberto && c3 ? Math.round(c3 * proporcao * 100) / 100 : 0
        var tksDia = aberto
          ? mTm > 0
            ? Math.round(fatDia / mTm)
            : mTickets > 0
              ? Math.round(mTickets * proporcao)
              : 0
          : 0
        somaFat += fatDia
        somaMec += mecDia
        somaCac += cacDia
        somaPe += peDia
        soma1 += d1v
        soma2 += d2v
        soma3 += d3v
        dias.push({
          dia: dia,
          dataStr: dataStr,
          dow: dow,
          nome: NOMES[dow],
          aberto: aberto,
          pesoPct: pesoPct,
          fatDia: fatDia,
          mecDia: mecDia,
          cacDia: cacDia,
          peDia: peDia,
          d1v: d1v,
          d2v: d2v,
          d3v: d3v,
          tksDia: tksDia,
        })
      }

      // fechamento cravado no último dia aberto: soma diária = meta mensal
      var ultimo = null
      for (var u = dias.length - 1; u >= 0; u--) {
        if (dias[u].aberto) {
          ultimo = dias[u]
          break
        }
      }
      if (ultimo) {
        var df = Math.round((fatMensal - somaFat) * 100) / 100
        var dp = peMensal ? Math.round((peMensal - somaPe) * 100) / 100 : 0
        var dm = mecMensal ? Math.round((mecMensal - somaMec) * 100) / 100 : 0
        var dc = cacauMensal ? Math.round((cacauMensal - somaCac) * 100) / 100 : 0
        var dw1 = c1 ? Math.round((c1 - soma1) * 100) / 100 : df
        var dw2 = c2 ? Math.round((c2 - soma2) * 100) / 100 : 0
        var dw3 = c3 ? Math.round((c3 - soma3) * 100) / 100 : 0
        var dt = mTickets > 0 ? mTickets - soma3 * 0 : 0
        var somaTks = 0
        for (var t = 0; t < dias.length; t++) somaTks += dias[t].tksDia
        dt = mTickets > 0 ? mTickets - somaTks : 0
        ultimo.fatDia = Math.round((ultimo.fatDia + df) * 100) / 100
        if (peMensal) ultimo.peDia = Math.round((ultimo.peDia + dp) * 100) / 100
        if (mecMensal) ultimo.mecDia = Math.round((ultimo.mecDia + dm) * 100) / 100
        if (cacauMensal) ultimo.cacDia = Math.round((ultimo.cacDia + dc) * 100) / 100
        if (c1) ultimo.d1v = Math.round((ultimo.d1v + dw1) * 100) / 100
        else ultimo.d1v = ultimo.fatDia
        if (c2) ultimo.d2v = Math.round((ultimo.d2v + dw2) * 100) / 100
        if (c3) ultimo.d3v = Math.round((ultimo.d3v + dw3) * 100) / 100
        if (mTickets > 0) ultimo.tksDia = Math.max(0, ultimo.tksDia + dt)
      }

      // 2.4 gravar
      var col = app.findCollectionByNameOrId('metas_distribuicao_diaria')
      var existentes = {}
      try {
        var recs26 = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + loja.id + "' && competencia = '2026-11'",
          'dia_mes',
          50,
          0,
        )
        for (var e = 0; e < recs26.length; e++) {
          existentes[Number(recs26[e].get('dia_mes'))] = recs26[e]
        }
      } catch (_) {}

      for (var g = 0; g < dias.length; g++) {
        var dd = dias[g]
        var rec = existentes[dd.dia] || new Record(col)
        rec.set('loja_id', loja.id)
        rec.set('data', dd.dataStr + ' 00:00:00.000Z')
        rec.set('competencia', '2026-11')
        rec.set('dia_mes', dd.dia)
        rec.set('dia_semana', dd.nome)
        rec.set('peso_dia', dd.pesoPct)
        rec.set('meta_faturamento_dia', dd.fatDia)
        rec.set('meta_mec_dia', dd.mecDia)
        rec.set('meta_cacau_dia', dd.cacDia)
        rec.set('meta_pe_dia', dd.peDia)
        rec.set('meta_1_dia', dd.d1v)
        rec.set('meta_2_dia', dd.d2v)
        rec.set('meta_3_dia', dd.d3v)
        rec.set('meta_tm_dia', mTm || 0)
        rec.set('meta_tickets_dia', dd.tksDia)
        rec.set('observacao', dd.aberto ? '' : 'Domingo (Loja de Rua fechada)')
        // realizado de 2026 fica como está (mês futuro) — só zeramos se o registro for novo
        if (!existentes[dd.dia]) {
          rec.set('realizado_faturamento_dia', 0)
          rec.set('realizado_tickets_dia', 0)
          rec.set('realizado_volume_dia', 0)
        }
        app.save(rec)
      }

      var sabDepois = 0
      for (var s2 = 0; s2 < dias.length; s2++) {
        if (dias[s2].dia === 7) sabDepois = dias[s2].pesoPct
      }
      console.log(
        '[0237] ' +
          loja.codigo +
          ' 2026-11 regenerada. Peso Sábado: antes ' +
          sabAntes.toFixed(2) +
          '% -> depois ' +
          sabDepois.toFixed(2) +
          '% (sábado 08/11 meta ~ R$ ' +
          (fatMensal * (sabDepois / 100)).toFixed(2) +
          ')',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — os dados anteriores estavam desalinhados.
  },
)
