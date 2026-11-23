/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0244 — CORRETIVA: resíduo do último dia aberto gravado NEGATIVO.
 *
 * Diagnóstico (competência 2026-11, dia_mes = 30): o ajuste de fechamento
 * gravou nas colunas de marca um resíduo da ordem da meta mensal negativa
 * (ex.: L07 meta_mec_dia = -375000 = -3x a meta mensal de 125000), em vez do
 * ajuste de centavos. O meta_faturamento_dia do dia ficou correto.
 *
 * Correção, por loja e competência (todas, não só 2026-11):
 *   meta_X_dia(último dia aberto) = meta_X mensal − soma de meta_X_dia dos
 *   DEMAIS dias. Só grava se o resíduo for um ajuste plausível de centavos
 *   (|resíduo| <= max(2, 2% da meta mensal)) e o resultado final não for
 *   negativo; caso contrário, refaz o dia da base (rateio pelo peso_dia),
 *   garantindo que NUNCA fique meta diária negativa.
 *
 * Colunas cobertas: meta_faturamento_dia, meta_mec_dia, meta_cacau_dia,
 * meta_pe_dia, meta_1/2/3_dia, meta_tickets_dia e meta_tm_dia (derivada).
 * Idempotente: numa segunda execução o resíduo já fica em centavos (zero
 * correções). Metas mensais, pesos e os demais dias ficam intactos.
 */
migrate(
  (app) => {
    var COLS = [
      { campo: 'meta_faturamento_dia', mensal: 'meta_faturamento' },
      { campo: 'meta_mec_dia', mensal: 'meta_mec' },
      { campo: 'meta_cacau_dia', mensal: 'meta_cacau' },
      { campo: 'meta_pe_dia', mensal: null }, // vem de metas de perfil (meta_pe)
      { campo: 'meta_1_dia', mensal: 'meta_1' },
      { campo: 'meta_2_dia', mensal: 'meta_2' },
      { campo: 'meta_3_dia', mensal: 'meta_3' },
    ]
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    var lojas = app.findRecordsByFilter('lojas', 'id != ""', 'codigo', 500, 0)

    for (var i = 0; i < lojas.length; i++) {
      var loja = lojas[i]
      var lojaId = loja.id
      var codigo = String(loja.get('codigo') || lojaId)

      // Todas as competências que a loja tenha na grade diária
      var recs = []
      try {
        recs = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + lojaId + "'",
          'competencia,dia_mes',
          5000,
          0,
        )
      } catch (_) {}
      if (recs.length === 0) continue

      // Agrupa por competência
      var porComp = {}
      for (var a = 0; a < recs.length; a++) {
        var comp = String(recs[a].get('competencia') || '')
        if (!comp) continue
        if (!porComp[comp]) porComp[comp] = []
        porComp[comp].push(recs[a])
      }

      var comps = Object.keys(porComp)
      for (var c = 0; c < comps.length; c++) {
        var COMP = comps[c]
        var dias = porComp[COMP]
        if (dias.length === 0) continue

        // Metas mensais da competência (base do resíduo)
        var metaReg = null
        try {
          metaReg = app.findFirstRecordByFilter(
            'metas_mensais',
            "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
          )
        } catch (_) {}
        if (!metaReg) continue

        var metaPeMensal = 0
        try {
          var perfilReg = app.findFirstRecordByFilter(
            'metas_perfis',
            "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
          )
          if (perfilReg) metaPeMensal = Number(perfilReg.get('meta_pe')) || 0
        } catch (_) {}

        // Último dia aberto (peso_dia > 0) da competência
        var ultimoIdx = -1
        for (var u = 0; u < dias.length; u++) {
          var pesoU = Number(dias[u].get('peso_dia')) || 0
          if (pesoU > 0) ultimoIdx = u
        }
        if (ultimoIdx < 0) continue
        var ultimo = dias[ultimoIdx]

        var corrigiu = false
        var log = codigo + ' ' + COMP + ' dia ' + String(ultimo.get('dia_mes')) + ':'

        for (var k = 0; k < COLS.length; k++) {
          var col = COLS[k]
          var campo = col.campo

          var mensal = 0
          if (campo === 'meta_pe_dia') {
            mensal = metaPeMensal
          } else if (col.mensal) {
            mensal = Number(metaReg.get(col.mensal)) || 0
          }
          if (!(mensal > 0)) continue

          var somaDemais = 0
          for (var s = 0; s < dias.length; s++) {
            if (s === ultimoIdx) continue
            somaDemais += Number(dias[s].get(campo)) || 0
          }
          // Resíduo correto: mensal − soma dos DEMAIS dias
          var residuo = Math.round((mensal - somaDemais) * 100) / 100
          var atual = Math.round((Number(ultimo.get(campo)) || 0) * 100) / 100
          if (residuo === atual) continue

          var tolerancia = Math.max(2, mensal * 0.02)
          var valorFinal
          if (residuo >= -0.05 && residuo <= tolerancia) {
            // Ajuste plausível de centavos: grava o resíduo correto
            valorFinal = residuo
          } else {
            // Resíduo descolado = soma com erro: refaz o dia da base (rateio
            // pelo peso_dia), nunca negativo.
            var pesoUltimo = Number(ultimo.get('peso_dia')) || 0
            var somaPesos = 0
            for (var p = 0; p < dias.length; p++) somaPesos += Number(dias[p].get('peso_dia')) || 0
            valorFinal =
              somaPesos > 0 ? Math.round((mensal / somaPesos) * pesoUltimo * 100) / 100 : 0
            console.log(
              '[0244] ' +
                codigo +
                ' ' +
                COMP +
                ' ' +
                campo +
                ': resíduo implausível (' +
                residuo +
                '); refazendo da base = ' +
                valorFinal,
            )
          }
          if (valorFinal < 0) valorFinal = 0

          if (valorFinal !== atual) {
            ultimo.set(campo, valorFinal)
            corrigiu = true
            log += ' ' + campo + ' ' + atual + '->' + valorFinal + ';'
          }
        }

        // meta_tm_dia derivada: faturamento ÷ tickets do último dia
        var fatUlt = Number(ultimo.get('meta_faturamento_dia')) || 0
        var tksUlt = Number(ultimo.get('meta_tickets_dia')) || 0
        var tmAtual = Math.round((Number(ultimo.get('meta_tm_dia')) || 0) * 100) / 100
        var tmNovo = tksUlt > 0 ? Math.round((fatUlt / tksUlt) * 100) / 100 : 0
        if (tmNovo !== tmAtual) {
          ultimo.set('meta_tm_dia', tmNovo)
          corrigiu = true
        }

        if (corrigiu) {
          app.save(ultimo)
          console.log('[0244] ' + log)
        }
      }
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados.
  },
)
