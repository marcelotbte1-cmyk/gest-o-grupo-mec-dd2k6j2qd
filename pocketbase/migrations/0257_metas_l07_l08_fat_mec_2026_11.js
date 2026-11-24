/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0257 — CORRETIVA L07/L08 (rua): completa a 0256.
 *
 * A 0256 regenerou os PESOS variáveis de 2026-11 a partir da base 2025-11 da
 * própria loja (fim do 4,3478 chapado), mas deixou meta_faturamento_dia = 0:
 * em L07/L08 o campo metas_mensais.meta_faturamento vem vazio (o total da loja
 * vive em meta_mec/meta_cacau) e a soma da grade de fat já estava zerada.
 * Nas bases 2025 de L07/L08 fat_dia ≡ mec_dia exatamente — este é o padrão.
 *
 * 0257 refaz o MESMO cálculo da 0256 com a correção: quando meta_faturamento
 * mensal é vazio, o alvo do fat = meta mec mensal; tickets recalculados de
 * fat ÷ TM do dia (inteiro). Domingos fechados e dias feriados de rua ficam
 * com peso 0 e todas as metas 0. Metas mensais INTACTAS: soma diária = mensal
 * por coluna (resíduo cravado no último dia aberto, anti-negativo).
 *
 * JSVM não aceita objeto em Record.set(): grava campo a campo com set().
 * Idempotente por (loja_id, data): sempre recalcula e regrava.
 */
migrate(
  (app) => {
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
    var COMP_ALVO = '2026-11'
    var COMP_FONTE = '2025-11'

    var LOJAS = [
      { id: 'becg4shg8ob32sk', codigo: 'L07' },
      { id: 'hev3e8a658yxv9a', codigo: 'L08' },
    ]

    var CAMPOS_META = [
      { mensal: 'meta_mec', dia: 'meta_mec_dia' },
      { mensal: 'meta_cacau', dia: 'meta_cacau_dia' },
      { mensal: 'meta_pe', dia: 'meta_pe_dia' },
      { mensal: 'meta_1', dia: 'meta_1_dia' },
      { mensal: 'meta_2', dia: 'meta_2_dia' },
      { mensal: 'meta_3', dia: 'meta_3_dia' },
      { mensal: 'meta_faturamento', dia: 'meta_faturamento_dia' },
    ]

    // Ocorrências de cada dia da semana em 2026-11 (30 dias, começa em Domingo)
    var totalDias = new Date(2026, 11, 0).getDate() // 30
    var ocorrencias = [0, 0, 0, 0, 0, 0, 0]
    for (var o = 1; o <= totalDias; o++) ocorrencias[new Date(2026, 10, o, 12).getDay()]++

    for (var i = 0; i < LOJAS.length; i++) {
      var loja = LOJAS[i]

      var metaReg = null
      try {
        metaReg = app.findFirstRecordByFilter(
          'metas_mensais',
          "loja_id = '" + loja.id + "' && competencia = '" + COMP_ALVO + "'",
        )
      } catch (_) {}
      if (!metaReg) {
        console.log('[0257] ' + loja.codigo + ': sem metas_mensais ' + COMP_ALVO + '. Pulando.')
        continue
      }

      var recs = []
      try {
        recs = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + loja.id + "' && competencia = '" + COMP_ALVO + "'",
          'dia_mes',
          50,
          0,
        )
      } catch (_) {}
      if (recs.length === 0) {
        console.log('[0257] ' + loja.codigo + ': sem grade diária ' + COMP_ALVO + '. Pulando.')
        continue
      }

      // ---- Metas mensais por coluna (mensais intactas) ----
      // Usa metas_mensais; onde o campo mensal está vazio, cai para a soma
      // ATUAL da grade dessa coluna (padrão 0249: preenchido reescalado,
      // zerado permanece zerado). Caso L07/L08: meta_faturamento mensal vazio
      // → alvo do fat = meta mec mensal (base 2025 mostra fat ≡ mec).
      var mensais = {}
      var temMensal = false
      for (var c = 0; c < CAMPOS_META.length; c++) {
        mensais[CAMPOS_META[c].dia] = Number(metaReg.get(CAMPOS_META[c].mensal)) || 0
        if (mensais[CAMPOS_META[c].dia] > 0) temMensal = true
      }

      var somaGrade = {}
      for (var sg = 0; sg < CAMPOS_META.length; sg++) somaGrade[CAMPOS_META[sg].dia] = 0
      for (var sg2 = 0; sg2 < recs.length; sg2++) {
        for (var sg3 = 0; sg3 < CAMPOS_META.length; sg3++) {
          somaGrade[CAMPOS_META[sg3].dia] += Number(recs[sg2].get(CAMPOS_META[sg3].dia)) || 0
        }
      }
      for (var c2 = 0; c2 < CAMPOS_META.length; c2++) {
        var campoDia = CAMPOS_META[c2].dia
        if (!(mensais[campoDia] > 0) && somaGrade[campoDia] > 0) {
          mensais[campoDia] = Math.round(somaGrade[campoDia] * 100) / 100
          temMensal = true
        }
      }
      if (!(mensais['meta_faturamento_dia'] > 0) && mensais['meta_mec_dia'] > 0) {
        mensais['meta_faturamento_dia'] = mensais['meta_mec_dia']
      }
      if (!temMensal) {
        console.log('[0257] ' + loja.codigo + ': metas mensais e grade zeradas. Pulando.')
        continue
      }

      // ---- Pesos por ocorrência: média dos peso_dia da PRÓPRIA loja em 2025-11 ----
      var somaPesosDia = [0, 0, 0, 0, 0, 0, 0]
      var qtdPesosDia = [0, 0, 0, 0, 0, 0, 0]
      var temBase2025 = false
      try {
        var recs2025 = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + loja.id + "' && competencia = '" + COMP_FONTE + "'",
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

      if (!temBase2025) {
        console.log(
          '[0257] ' +
            loja.codigo +
            ': SEM base 2025-11 própria — sem fallback nesta migração. Pulando.',
        )
        continue
      }

      var pesosOcorr = [0, 0, 0, 0, 0, 0, 0]
      for (var d = 1; d < 7; d++) {
        pesosOcorr[d] = qtdPesosDia[d] > 0 ? somaPesosDia[d] / qtdPesosDia[d] : 0
      }
      pesosOcorr[0] = 0 // Domingo: loja de Rua fechada

      // Normaliza para somar 100 exatamente nas ocorrências de 2026-11
      var somaNorm = 0
      for (var n = 1; n < 7; n++) somaNorm += pesosOcorr[n] * ocorrencias[n]
      if (!(somaNorm > 0)) {
        console.log('[0257] ' + loja.codigo + ': normalização zerada. Pulando.')
        continue
      }
      for (var n2 = 1; n2 < 7; n2++) {
        pesosOcorr[n2] = Math.round(((pesosOcorr[n2] * 100) / somaNorm) * 10000) / 10000
      }

      // ---- Reescreve peso e metas diárias campo a campo (mensais intactas) ----
      var ultimoIdx = -1
      for (var g = 0; g < recs.length; g++) {
        var rec = recs[g]
        var dowG = NOMES.indexOf(String(rec.get('dia_semana') || ''))
        var aberto = dowG > 0
        var pesoNovo = aberto ? pesosOcorr[dowG] : 0
        var fator = pesoNovo / 100
        rec.set('peso_dia', pesoNovo)
        rec.set(
          'meta_faturamento_dia',
          Math.round(mensais['meta_faturamento_dia'] * fator * 100) / 100,
        )
        rec.set(
          'meta_mec_dia',
          mensais['meta_mec_dia'] > 0 ? Math.round(mensais['meta_mec_dia'] * fator * 100) / 100 : 0,
        )
        rec.set(
          'meta_cacau_dia',
          mensais['meta_cacau_dia'] > 0
            ? Math.round(mensais['meta_cacau_dia'] * fator * 100) / 100
            : 0,
        )
        rec.set(
          'meta_pe_dia',
          mensais['meta_pe_dia'] > 0 ? Math.round(mensais['meta_pe_dia'] * fator * 100) / 100 : 0,
        )
        rec.set(
          'meta_1_dia',
          mensais['meta_1_dia'] > 0 ? Math.round(mensais['meta_1_dia'] * fator * 100) / 100 : 0,
        )
        rec.set(
          'meta_2_dia',
          mensais['meta_2_dia'] > 0 ? Math.round(mensais['meta_2_dia'] * fator * 100) / 100 : 0,
        )
        rec.set(
          'meta_3_dia',
          mensais['meta_3_dia'] > 0 ? Math.round(mensais['meta_3_dia'] * fator * 100) / 100 : 0,
        )
        // Tickets: inteiro, derivado de fat ÷ TM do dia (padrão 0240)
        var tks = Number(rec.get('meta_tickets_dia')) || 0
        if (tks > 0) {
          var tm = Number(rec.get('meta_tm_dia')) || 0
          rec.set(
            'meta_tickets_dia',
            tm > 0 ? Math.round((mensais['meta_faturamento_dia'] * fator) / tm) : tks,
          )
        }
        if (aberto) ultimoIdx = g
      }

      // ---- Resíduo por coluna no último dia aberto, anti-negativo (0244/0245) ----
      var residuoFat = 0
      for (var mt = 0; mt < CAMPOS_META.length; mt++) {
        var campoRes = CAMPOS_META[mt].dia
        if (!(mensais[campoRes] > 0) || ultimoIdx < 0) continue
        var somaCol = 0
        for (var s = 0; s < recs.length; s++) somaCol += Number(recs[s].get(campoRes)) || 0
        var resCol = Math.round((mensais[campoRes] - somaCol) * 100) / 100
        if (resCol !== 0) {
          var ult = recs[ultimoIdx]
          var valorNovo = Math.round((Number(ult.get(campoRes)) + resCol) * 100) / 100
          if (valorNovo < 0) continue // salvaguarda anti-negativo
          ult.set(campoRes, valorNovo)
          if (campoRes === 'meta_faturamento_dia') residuoFat = resCol
        }
      }

      for (var v = 0; v < recs.length; v++) app.save(recs[v])

      // ---- Log de verificação ----
      var tabela = ''
      for (var t = 0; t < 7; t++) {
        tabela +=
          NOMES[t] + ': peso ' + pesosOcorr[t].toFixed(2) + '% (ocorr ' + ocorrencias[t] + ') | '
      }
      var somaFim = 0
      var somaMecFim = 0
      var somaCacauFim = 0
      var fat12Fim = 0
      for (var f = 0; f < recs.length; f++) {
        somaFim += Number(recs[f].get('meta_faturamento_dia')) || 0
        somaMecFim += Number(recs[f].get('meta_mec_dia')) || 0
        somaCacauFim += Number(recs[f].get('meta_cacau_dia')) || 0
        fat12Fim += Number(recs[f].get('meta_1_dia')) || 0
      }
      console.log(
        '[0257] ' +
          loja.codigo +
          ' ' +
          COMP_ALVO +
          ': ' +
          tabela +
          'soma fat R$ ' +
          somaFim.toFixed(2) +
          ' (alvo ' +
          mensais['meta_faturamento_dia'].toFixed(2) +
          ', resíduo ' +
          residuoFat.toFixed(2) +
          ') | mec R$ ' +
          somaMecFim.toFixed(2) +
          ' (alvo ' +
          mensais['meta_mec_dia'].toFixed(2) +
          ') | cacau R$ ' +
          somaCacauFim.toFixed(2) +
          ' (alvo ' +
          mensais['meta_cacau_dia'].toFixed(2) +
          ') | meta_1 R$ ' +
          fat12Fim.toFixed(2) +
          ' (alvo ' +
          mensais['meta_1_dia'].toFixed(2) +
          ')',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados desalinhados.
  },
)
