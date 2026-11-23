/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0242 — L11 (id wluuao2jw3ilwbn, Loja de Rua inaugurada em jun/26):
 * SEM referência 2025 e SEM fallback de outra loja. Os pesos diários são
 * calculados a partir da MÉDIA DOS ÚLTIMOS 3 MESES DE 2026 COM REALIZADO PRÓPRIO
 * (ago, set e out/2026): para cada dia da semana, peso = média do realizado
 * daquele dia da semana nos 3 meses ÷ total do período, normalizado para somar
 * 100% no mês-alvo (2026-11). Domingos de loja de rua fechada ficam com peso 0.
 *
 * Só a divisão diária muda: a META MENSAL da L11 fica INTACTA (a soma das metas
 * diárias continua igual à meta mensal; resíduo de arredondamento cravado no
 * último dia aberto). Nenhuma outra loja é afetada. Idempotente.
 */
migrate(
  (app) => {
    var LOJA_ID = 'wluuao2jw3ilwbn'
    var COMP_ALVO = '2026-11'
    var COMP_FONTE = ['2026-08', '2026-09', '2026-10']
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    // Metas mensais da L11 em 2026-11 (intactas)
    var metaReg = null
    try {
      metaReg = app.findFirstRecordByFilter(
        'metas_mensais',
        "loja_id = '" + LOJA_ID + "' && competencia = '" + COMP_ALVO + "'",
      )
    } catch (_) {}
    if (!metaReg) {
      console.log('[0242] L11: sem metas_mensais ' + COMP_ALVO + '. Nada a fazer.')
      return
    }
    var metaFatMensal = Number(metaReg.get('meta_faturamento')) || 0
    var metaMecMensal = Number(metaReg.get('meta_mec')) || 0
    var metaCacauMensal = Number(metaReg.get('meta_cacau')) || 0
    var metaPeMensal = Number(metaReg.get('meta_pe')) || 0
    var meta1Mensal = Number(metaReg.get('meta_1')) || 0
    var meta2Mensal = Number(metaReg.get('meta_2')) || 0
    var meta3Mensal = Number(metaReg.get('meta_3')) || 0

    var recs = []
    try {
      recs = app.findRecordsByFilter(
        'metas_distribuicao_diaria',
        "loja_id = '" + LOJA_ID + "' && competencia = '" + COMP_ALVO + "'",
        'dia_mes',
        50,
        0,
      )
    } catch (_) {}
    if (recs.length === 0) {
      console.log('[0242] L11: sem grade diária ' + COMP_ALVO + '. Nada a fazer.')
      return
    }

    // ---- Passo 1: base = média do realizado PRÓPRIO por dia da semana nos 3 meses ----
    // somaRealizado[diaSemana] = soma do realizado de todas as ocorrências do dia
    // da semana nos 3 meses; qtdOcorr[diaSemana] = nº de ocorrências COM venda > 0.
    var somaRealizado = [0, 0, 0, 0, 0, 0, 0]
    var qtdOcorr = [0, 0, 0, 0, 0, 0, 0]
    var totalPeriodo = 0
    var mesesComBase = []

    for (var m = 0; m < COMP_FONTE.length; m++) {
      var fonte = COMP_FONTE[m]
      var recsFonte = []
      try {
        recsFonte = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + LOJA_ID + "' && competencia = '" + fonte + "'",
          'dia_mes',
          50,
          0,
        )
      } catch (_) {}
      if (recsFonte.length === 0) continue

      var somaMes = 0
      var somasMes = [0, 0, 0, 0, 0, 0, 0]
      var ocorrMes = [0, 0, 0, 0, 0, 0, 0]
      for (var r = 0; r < recsFonte.length; r++) {
        var dow = NOMES.indexOf(String(recsFonte[r].get('dia_semana') || ''))
        if (dow < 0) continue
        var venda = Number(recsFonte[r].get('realizado_faturamento_dia')) || 0
        if (venda > 0) {
          somasMes[dow] += venda
          ocorrMes[dow] += 1
          somaMes += venda
        }
      }
      if (somaMes > 0) {
        mesesComBase.push(fonte)
        for (var d = 0; d < 7; d++) {
          somaRealizado[d] += somasMes[d]
          qtdOcorr[d] += ocorrMes[d]
        }
        totalPeriodo += somaMes
      }
    }

    if (!(totalPeriodo > 0)) {
      console.log(
        '[0242] L11: nenhum realizado próprio em ' + COMP_FONTE.join(', ') + '. Nada a fazer.',
      )
      return
    }

    // Peso bruto do dia da semana = média do realizado do dia ÷ total do período.
    // Dias da semana nunca abertos (Domingo de rua fechada) ficam com peso 0.
    var pesosBrutos = [0, 0, 0, 0, 0, 0, 0]
    for (var w = 0; w < 7; w++) {
      var media = qtdOcorr[w] > 0 ? somaRealizado[w] / qtdOcorr[w] : 0
      pesosBrutos[w] = media / totalPeriodo
    }
    pesosBrutos[0] = 0 // Domingo: loja de Rua fechada

    // ---- Passo 2: normaliza para somar 100% nas ocorrências de 2026-11 ----
    var totalDias = new Date(2026, 11, 0).getDate() // 30 (Nov/2026)
    var ocorrencias = [0, 0, 0, 0, 0, 0, 0]
    for (var o = 1; o <= totalDias; o++) ocorrencias[new Date(2026, 10, o, 12).getDay()]++

    var somaNorm = 0
    for (var n = 1; n < 7; n++) somaNorm += pesosBrutos[n] * ocorrencias[n]
    if (!(somaNorm > 0)) {
      console.log('[0242] L11: normalização zerada. Nada a fazer.')
      return
    }
    var pesosOcorr = [0, 0, 0, 0, 0, 0, 0]
    for (var n2 = 1; n2 < 7; n2++) {
      pesosOcorr[n2] = Math.round(((pesosBrutos[n2] * 100) / somaNorm) * 10000) / 10000
    }

    // ---- Passo 3: grava peso e metas diárias (metas mensais intactas) ----
    var ultimoIdx = -1
    for (var g = 0; g < recs.length; g++) {
      var rec = recs[g]
      var dowG = NOMES.indexOf(String(rec.get('dia_semana') || ''))
      var aberto = dowG > 0
      var pesoNovo = aberto ? pesosOcorr[dowG] : 0
      var fator = pesoNovo / 100
      rec.set('peso_dia', pesoNovo)
      rec.set('meta_faturamento_dia', Math.round(metaFatMensal * fator * 100) / 100)
      rec.set('meta_mec_dia', metaMecMensal > 0 ? Math.round(metaMecMensal * fator * 100) / 100 : 0)
      rec.set(
        'meta_cacau_dia',
        metaCacauMensal > 0 ? Math.round(metaCacauMensal * fator * 100) / 100 : 0,
      )
      rec.set('meta_pe_dia', metaPeMensal > 0 ? Math.round(metaPeMensal * fator * 100) / 100 : 0)
      rec.set('meta_1_dia', meta1Mensal > 0 ? Math.round(meta1Mensal * fator * 100) / 100 : 0)
      rec.set('meta_2_dia', meta2Mensal > 0 ? Math.round(meta2Mensal * fator * 100) / 100 : 0)
      rec.set('meta_3_dia', meta3Mensal > 0 ? Math.round(meta3Mensal * fator * 100) / 100 : 0)
      if (aberto) ultimoIdx = g
    }

    // Crava o resíduo de arredondamento no último dia aberto, POR METÁRICA:
    // soma diária de cada coluna = meta mensal correspondente (intacta)
    var metricas = [
      { m: metaFatMensal, d: 'meta_faturamento_dia' },
      { m: metaMecMensal, d: 'meta_mec_dia' },
      { m: metaCacauMensal, d: 'meta_cacau_dia' },
      { m: metaPeMensal, d: 'meta_pe_dia' },
      { m: meta1Mensal, d: 'meta_1_dia' },
      { m: meta2Mensal, d: 'meta_2_dia' },
      { m: meta3Mensal, d: 'meta_3_dia' },
    ]
    var residuo = 0
    for (var mt = 0; mt < metricas.length; mt++) {
      if (!(metricas[mt].m > 0) || ultimoIdx < 0) continue
      var somaCol = 0
      for (var s = 0; s < recs.length; s++) somaCol += Number(recs[s].get(metricas[mt].d)) || 0
      var resCol = Math.round((metricas[mt].m - somaCol) * 100) / 100
      if (resCol !== 0) {
        recs[ultimoIdx].set(
          metricas[mt].d,
          Math.round((Number(recs[ultimoIdx].get(metricas[mt].d)) + resCol) * 100) / 100,
        )
        if (metricas[mt].d === 'meta_faturamento_dia') residuo = resCol
      }
    }

    for (var v = 0; v < recs.length; v++) app.save(recs[v])

    // ---- Log: tabela dia da semana × peso + verificação por metas ----
    var somaFinal = 0
    var soma1Fim = 0
    var soma2Fim = 0
    for (var f = 0; f < recs.length; f++) {
      somaFinal += Number(recs[f].get('meta_faturamento_dia')) || 0
      soma1Fim += Number(recs[f].get('meta_1_dia')) || 0
      soma2Fim += Number(recs[f].get('meta_2_dia')) || 0
    }
    var tabela = ''
    for (var t = 0; t < 7; t++) {
      var nomeDia = NOMES[t]
      var pesoPct = pesosOcorr[t]
      var metaDiaMedia = 0
      var conta = 0
      for (var z = 0; z < recs.length; z++) {
        if (
          String(recs[z].get('dia_semana') || '') === nomeDia &&
          (Number(recs[z].get('peso_dia')) || 0) > 0
        ) {
          metaDiaMedia += Number(recs[z].get('meta_faturamento_dia')) || 0
          conta++
        }
      }
      tabela +=
        nomeDia +
        ': peso ' +
        pesoPct.toFixed(2) +
        '% (ocorrências ' +
        ocorrencias[t] +
        (conta > 0 ? ', meta média/dia R$ ' + (metaDiaMedia / conta).toFixed(2) : '') +
        ') | '
    }
    console.log(
      '[0242] L11 ' +
        COMP_ALVO +
        ': pesos derivados do realizado próprio de ' +
        mesesComBase.join(', ') +
        ' (sem fallback de outra loja). ' +
        tabela +
        'Soma meta_1 diária R$ ' +
        soma1Fim.toFixed(2) +
        ' (mensal ' +
        meta1Mensal.toFixed(2) +
        ') | soma meta_2 diária R$ ' +
        soma2Fim.toFixed(2) +
        ' (mensal ' +
        meta2Mensal.toFixed(2) +
        ') | soma meta_faturamento R$ ' +
        somaFinal.toFixed(2) +
        ' (resíduo cravado ' +
        residuo.toFixed(2) +
        ')',
    )
  },
  (app) => {
    // Reversão: não aplicável — os pesos anteriores eram fallback de outra loja.
  },
)
