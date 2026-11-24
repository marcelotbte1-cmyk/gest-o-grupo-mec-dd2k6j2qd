/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0256 — CORRETIVA L07/L08 (rua): pesos diários chapados em 4,3478
 * em 2026-11. A 0240 gravou o fallback de rua por engano: as duas lojas TÊM
 * base 2025-11 completa e variada, e o fallback só deveria valer para L09/L11.
 *
 * Refaz os pesos com a MESMA receita da 0240, mas SEM FALLBACK: fonte =
 * média dos peso_dia da PRÓPRIA loja em 2025-11 por dia da semana (Sáb 3,04 /
 * Seg 4,02 / Ter 3,89 / Qua 4,32 / Qui 4,16 / Sex 5,85), normalizada para
 * somar 100 nas ocorrências de 2026-11. Domingos/feriados fechados ficam com
 * peso 0 e meta 0. Metas mensais de metas_mensais INTACTAS: recalcula cada
 * meta diária = mensal × peso/100 e crava o resíduo de arredondamento por
 * coluna no último dia aberto.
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
      { mensal: 'meta_faturamento', dia: 'meta_faturamento_dia' },
      { mensal: 'meta_mec', dia: 'meta_mec_dia' },
      { mensal: 'meta_cacau', dia: 'meta_cacau_dia' },
      { mensal: 'meta_pe', dia: 'meta_pe_dia' },
      { mensal: 'meta_1', dia: 'meta_1_dia' },
      { mensal: 'meta_2', dia: 'meta_2_dia' },
      { mensal: 'meta_3', dia: 'meta_3_dia' },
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
        console.log('[0256] ' + loja.codigo + ': sem metas_mensais ' + COMP_ALVO + '. Pulando.')
        continue
      }

      // Metas mensais por coluna: usa metas_mensais; onde o campo mensal está
      // vazio (meta_faturamento da L07/L08 = 0, o total vive em mec/cacau),
      // cai para a SOMA ATUAL da grade dessa coluna (padrão 0249: o que estava
      // preenchido é reescalado pelo novo peso; coluna zerada continua zerada).
      var mensais = {}
      var temMensal = false
      for (var c = 0; c < CAMPOS_META.length; c++) {
        var valorMensal = Number(metaReg.get(CAMPOS_META[c].mensal)) || 0
        if (!(valorMensal > 0)) valorMensal = 0
        mensais[CAMPOS_META[c].dia] = valorMensal
        if (valorMensal > 0) temMensal = true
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
        console.log('[0256] ' + loja.codigo + ': sem grade diária ' + COMP_ALVO + '. Pulando.')
        continue
      }

      // Fallback por coluna: onde o campo mensal está vazio mas a grade tem
      // valores, usa a soma ATUAL da grade como alvo mensal (padrão 0249).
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
      // Caso L07/L08 nov/2026: meta_faturamento mensal E soma da grade de fat
      // zerados (o total da loja vive em mec/cacau e a base 2025 mostra
      // fat_dia ≡ mec_dia exatamente). Alvo do fat = meta mec mensal.
      if (!(mensais['meta_faturamento_dia'] > 0) && mensais['meta_mec_dia'] > 0) {
        mensais['meta_faturamento_dia'] = mensais['meta_mec_dia']
      }
      if (!temMensal) {
        console.log('[0256] ' + loja.codigo + ': metas mensais e grade zeradas. Pulando.')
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
          '[0256] ' +
            loja.codigo +
            ': SEM base 2025-11 própria — não aplica fallback (regra: 0256 é só para L07/L08, que têm base). Pulando.',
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
        console.log('[0256] ' + loja.codigo + ': normalização zerada. Pulando.')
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

      // ---- Resíduo de arredondamento por coluna, cravado no último dia aberto ----
      var residuoFat = 0
      for (var mt = 0; mt < CAMPOS_META.length; mt++) {
        var campoDia = CAMPOS_META[mt].dia
        if (!(mensais[campoDia] > 0) || ultimoIdx < 0) continue
        var somaCol = 0
        for (var s = 0; s < recs.length; s++) somaCol += Number(recs[s].get(campoDia)) || 0
        var resCol = Math.round((mensais[campoDia] - somaCol) * 100) / 100
        if (resCol !== 0) {
          var ult = recs[ultimoIdx]
          ult.set(campoDia, Math.round((Number(ult.get(campoDia)) + resCol) * 100) / 100)
          if (campoDia === 'meta_faturamento_dia') residuoFat = resCol
        }
      }

      for (var v = 0; v < recs.length; v++) app.save(recs[v])

      // ---- Log de verificação: peso por dia da semana + soma das colunas ----
      var tabela = ''
      for (var t = 0; t < 7; t++) {
        tabela +=
          NOMES[t] +
          ': peso ' +
          pesosOcorr[t].toFixed(2) +
          '% (ocorrências ' +
          ocorrencias[t] +
          ') | '
      }
      var somaFim = 0
      for (var f = 0; f < recs.length; f++)
        somaFim += Number(recs[f].get('meta_faturamento_dia')) || 0
      console.log(
        '[0256] ' +
          loja.codigo +
          ' ' +
          COMP_ALVO +
          ' pesos regenerados da base 2025-11 da própria loja. ' +
          tabela +
          'Soma meta_faturamento diária R$ ' +
          somaFim.toFixed(2) +
          ' (mensal R$ ' +
          mensais['meta_faturamento_dia'].toFixed(2) +
          ', resíduo cravado ' +
          residuoFat.toFixed(2) +
          ')',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados desalinhados (peso chapado).
  },
)
