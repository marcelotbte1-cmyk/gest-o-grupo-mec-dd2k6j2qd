/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0240 — CORRETIVA FINAL: peso_dia = participação da OCORRÊNCIA do dia
 * na meta mensal (mesma semântica da grade de 2025: Sábado 3,04 => meta ~R$ 4 mil),
 * e não a soma do dia da semana inteiro (0237/0239 gravaram 12,72 em cada sábado).
 * Fonte dos pesos: MÉDIA dos peso_dia da grade 2025-11 da própria loja (base já
 * corrigida pela 0237), normalizada para somar 100 nas ocorrências de 2026-11.
 * Lojas sem base 2025 (L09/L11) usam o fallback de rua. Meta mensal intacta:
 * soma das metas diárias = meta mensal (diferença cravada no último dia aberto).
 * Idempotente: sempre atualiza pelo unique (loja_id, data).
 */
migrate(
  (app) => {
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    var LOJAS_RUA = [
      { id: 'ntw4a5iaer4dvcg', codigo: 'L02' },
      { id: 'becg4shg8ob32sk', codigo: 'L07' },
      { id: 'hev3e8a658yxv9a', codigo: 'L08' },
      { id: 'xb80vxbsmju7dfe', codigo: 'L09' },
      { id: 'wluuao2jw3ilwbn', codigo: 'L11' },
    ]

    var FALLBACK_RUA = [0, 3.86, 3.73, 4.14, 3.99, 5.61, 2.92]

    // Ocorrências de cada dia da semana em 2026-11 (30 dias, começa em Domingo)
    var ocorrencias26 = [0, 0, 0, 0, 0, 0, 0]
    for (var oc = 1; oc <= 30; oc++) ocorrencias26[new Date(2026, 10, oc, 12).getDay()]++

    for (var i = 0; i < LOJAS_RUA.length; i++) {
      var loja = LOJAS_RUA[i]

      var metaReg = null
      try {
        metaReg = app.findFirstRecordByFilter(
          'metas_mensais',
          "loja_id = '" + loja.id + "' && competencia = '2026-11'",
        )
      } catch (_) {}
      if (!metaReg) {
        console.log('[0240] ' + loja.codigo + ': sem metas_mensais 2026-11. Pulando.')
        continue
      }

      // Mantém as metas diárias JÁ geradas (0237) e refaz apenas os pesos:
      // reescala cada dia aberto proporcionalmente ao novo peso.
      var recs26 = []
      try {
        recs26 = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + loja.id + "' && competencia = '2026-11'",
          'dia_mes',
          50,
          0,
        )
      } catch (_) {}
      if (recs26.length === 0) {
        console.log('[0240] ' + loja.codigo + ': sem grade 2026-11. Pulando.')
        continue
      }

      // ---- Pesos por ocorrência: média dos peso_dia da grade 2025-11 ----
      var somaPesosDia = [0, 0, 0, 0, 0, 0, 0]
      var qtdPesosDia = [0, 0, 0, 0, 0, 0, 0]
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
          var p = Number(recs2025[a].get('peso_dia')) || 0
          var idx = NOMES.indexOf(String(recs2025[a].get('dia_semana') || ''))
          if (p > 0 && idx > 0) {
            somaPesosDia[idx] += p
            qtdPesosDia[idx] += 1
            temBase2025 = true
          }
        }
      } catch (_) {}

      var pesosOcorr = [0, 0, 0, 0, 0, 0, 0]
      if (temBase2025) {
        for (var d = 1; d < 7; d++) {
          pesosOcorr[d] = qtdPesosDia[d] > 0 ? somaPesosDia[d] / qtdPesosDia[d] : 0
        }
      } else {
        pesosOcorr = FALLBACK_RUA.slice()
      }
      pesosOcorr[0] = 0 // Domingo: loja de Rua fechada

      // Normaliza para somar 100 exatamente nas ocorrências de 2026-11
      var somaNorm = 0
      for (var n = 1; n < 7; n++) somaNorm += pesosOcorr[n] * ocorrencias26[n]
      if (somaNorm > 0) {
        for (var n2 = 1; n2 < 7; n2++) {
          pesosOcorr[n2] = Math.round(((pesosOcorr[n2] * 100) / somaNorm) * 10000) / 10000
        }
      }

      // ---- Reescala as metas diárias existentes pelos novos pesos ----
      var metaMensalGrade = 0
      for (var s = 0; s < recs26.length; s++) {
        metaMensalGrade += Number(recs26[s].get('meta_faturamento_dia')) || 0
      }
      if (!(metaMensalGrade > 0)) {
        console.log('[0240] ' + loja.codigo + ': grade 2026-11 somando zero. Pulando.')
        continue
      }

      var sabAntes = 0
      var sabDepois = 0
      var somaApos = 0
      var residuo = 0
      var ultimoIdx = -1
      for (var r = 0; r < recs26.length; r++) {
        var rec = recs26[r]
        var dow = NOMES.indexOf(String(rec.get('dia_semana') || ''))
        var aberto = dow > 0
        var pesoNovo = aberto ? pesosOcorr[dow] : 0
        if (Number(rec.get('dia_mes')) === 7) {
          sabAntes = Number(rec.get('peso_dia')) || 0
          sabDepois = pesoNovo
        }
        var fator = pesoNovo / 100
        rec.set('peso_dia', pesoNovo)
        rec.set('meta_faturamento_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        if (Number(rec.get('meta_mec_dia')) > 0) {
          rec.set('meta_mec_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        }
        if (Number(rec.get('meta_cacau_dia')) > 0) {
          rec.set('meta_cacau_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        }
        if (Number(rec.get('meta_pe_dia')) > 0) {
          rec.set('meta_pe_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        }
        if (Number(rec.get('meta_1_dia')) > 0) {
          rec.set('meta_1_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        }
        if (Number(rec.get('meta_2_dia')) > 0) {
          rec.set('meta_2_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        }
        if (Number(rec.get('meta_3_dia')) > 0) {
          rec.set('meta_3_dia', Math.round(metaMensalGrade * fator * 100) / 100)
        }
        var tks = Number(rec.get('meta_tickets_dia')) || 0
        if (tks > 0) {
          var tm = Number(rec.get('meta_tm_dia')) || 0
          rec.set('meta_tickets_dia', tm > 0 ? Math.round((metaMensalGrade * fator) / tm) : tks)
        }
        if (aberto) ultimoIdx = r
      }

      // Crava a diferença no último dia aberto: soma diária = meta mensal intacta
      if (ultimoIdx >= 0) {
        var somaDepois = 0
        for (var s2 = 0; s2 < recs26.length; s2++) {
          somaDepois += Number(recs26[s2].get('meta_faturamento_dia')) || 0
        }
        residuo = Math.round((metaMensalGrade - somaDepois) * 100) / 100
        if (residuo !== 0) {
          var ult = recs26[ultimoIdx]
          ult.set(
            'meta_faturamento_dia',
            Math.round((Number(ult.get('meta_faturamento_dia')) + residuo) * 100) / 100,
          )
        }
      }

      for (var g = 0; g < recs26.length; g++) app.save(recs26[g])

      var metaSab = 0
      for (var s3 = 0; s3 < recs26.length; s3++) {
        if (Number(recs26[s3].get('dia_mes')) === 7) {
          metaSab = Number(recs26[s3].get('meta_faturamento_dia')) || 0
        }
      }
      console.log(
        '[0240] ' +
          loja.codigo +
          ' 2026-11 pesos regenerados por ocorrência. Peso Sábado 07/11: antes ' +
          sabAntes.toFixed(2) +
          '% -> depois ' +
          sabDepois.toFixed(2) +
          '% (meta R$ ' +
          metaSab.toFixed(2) +
          ' | meta mensal R$ ' +
          metaMensalGrade.toFixed(2) +
          ' mantida, resíduo cravado ' +
          residuo.toFixed(2) +
          ')',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados desalinhados.
  },
)
