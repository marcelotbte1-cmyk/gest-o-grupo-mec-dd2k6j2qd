/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0247 — CORRETIVA: meta_cacau_dia ainda COPIADA da meta_mec_dia
 * nos dias 1 a 29 (competência 2026-11).
 *
 * A migração 0241 só corrigiu o dia 30 (era o único dia cuja Cacau divergia
 * da MeC na leitura dela: ela exigia TODOS os dias idênticos para atuar, e o
 * dia 30 já corrigido fez as lojas L02/L07/L08 serem puladas — "identicos"
 * ficou false e o passo inteiro foi descartado).
 *
 * Escopo: TODAS as lojas com meta_cacau ≠ meta_mec em metas_mensais 2026-11.
 * Recalcula, de TODOS os dias (1 a 30):
 *   meta_cacau_dia = (meta_cacau mensal / soma dos pesos dos dias abertos) * peso_dia
 *   meta_2_dia     = idem, onde ele espelha a Cacau (meta_2 == meta_cacau mensal)
 *   meta_mec_dia   = idem sobre a meta_mec mensal (recompõe o rateio e o
 *                    resíduo do último dia quando o dia 30 estava inflado pela Cacau)
 * Dias fechados (Domingos/feriados, peso_dia = 0) ficam 0.
 * Metas mensais, pesos e meta_faturamento_dia ficam INTACTOS.
 *
 * Idempotente: em nova execução, os dias já fecham na meta mensal e nada muda.
 */
migrate(
  (app) => {
    var COMP = '2026-11'
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    var lojas = app.findRecordsByFilter('lojas', 'id != ""', 'codigo', 500, 0)

    for (var i = 0; i < lojas.length; i++) {
      var loja = lojas[i]
      var lojaId = loja.id
      var codigo = String(loja.get('codigo') || lojaId)

      var metaReg = null
      try {
        metaReg = app.findFirstRecordByFilter(
          'metas_mensais',
          "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
        )
      } catch (_) {}
      if (!metaReg) continue

      var metaMecMensal = Number(metaReg.get('meta_mec')) || 0
      var metaCacauMensal = Number(metaReg.get('meta_cacau')) || 0
      var meta2Mensal = Number(metaReg.get('meta_2')) || 0
      var meta1Mensal = Number(metaReg.get('meta_1')) || 0
      // Só atua onde Cacau e MeC são independentes e DIFERENTES
      if (!(metaMecMensal > 0) || !(metaCacauMensal > 0)) continue
      if (metaMecMensal === metaCacauMensal) continue

      var recs = []
      try {
        recs = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
          'dia_mes',
          50,
          0,
        )
      } catch (_) {}
      if (recs.length === 0) continue

      // Soma dos pesos dos dias abertos (peso_dia > 0)
      var somaPesosAbertos = 0
      for (var s = 0; s < recs.length; s++) {
        somaPesosAbertos += Number(recs[s].get('peso_dia')) || 0
      }
      if (!(somaPesosAbertos > 0)) {
        console.log('[0247] ' + codigo + ': soma de pesos zerada. Pulando.')
        continue
      }

      // Verifica se há algo a corrigir (idempotência): cada dia aberto deve ser
      // o rateio cravado da sua meta mensal (tolerância de centavo).
      var precisa = false
      for (var p = 0; p < recs.length && !precisa; p++) {
        var pesoP = Number(recs[p].get('peso_dia')) || 0
        if (!(pesoP > 0)) {
          if ((Number(recs[p].get('meta_cacau_dia')) || 0) !== 0) precisa = true
          continue
        }
        var mecEsperado = Math.round((metaMecMensal / somaPesosAbertos) * pesoP * 100) / 100
        var cacEsperado = Math.round((metaCacauMensal / somaPesosAbertos) * pesoP * 100) / 100
        var mecAtual = Math.round((Number(recs[p].get('meta_mec_dia')) || 0) * 100) / 100
        var cacAtual = Math.round((Number(recs[p].get('meta_cacau_dia')) || 0) * 100) / 100
        if (Math.abs(mecAtual - mecEsperado) > 0.01) precisa = true
        if (Math.abs(cacAtual - cacEsperado) > 0.01) precisa = true
      }
      if (!precisa) continue

      var ultimoIdx = -1
      for (var u = 0; u < recs.length; u++) {
        if ((Number(recs[u].get('peso_dia')) || 0) > 0) ultimoIdx = u
      }

      // Recalcula MeC e Cacau de TODOS os dias pelo peso_dia (rateio independente)
      for (var r = 0; r < recs.length; r++) {
        var rec = recs[r]
        var pesoR = Number(rec.get('peso_dia')) || 0
        if (!(pesoR > 0)) {
          // Dia fechado: metas zeradas
          rec.set('meta_mec_dia', 0)
          rec.set('meta_cacau_dia', 0)
        } else {
          rec.set(
            'meta_mec_dia',
            Math.round((metaMecMensal / somaPesosAbertos) * pesoR * 100) / 100,
          )
          rec.set(
            'meta_cacau_dia',
            Math.round((metaCacauMensal / somaPesosAbertos) * pesoR * 100) / 100,
          )
        }
        // meta_2_dia espelha a Cacau quando meta_2 == meta_cacau (perfil Cacau Show)
        if (meta2Mensal === metaCacauMensal) {
          rec.set('meta_2_dia', rec.get('meta_cacau_dia'))
        }
      }

      // Crava o resíduo de arredondamento no último dia aberto (soma = mensal)
      if (ultimoIdx >= 0) {
        var somaMec = 0
        var somaCac = 0
        for (var g = 0; g < recs.length; g++) {
          somaMec += Number(recs[g].get('meta_mec_dia')) || 0
          somaCac += Number(recs[g].get('meta_cacau_dia')) || 0
        }
        var resMec = Math.round((metaMecMensal - somaMec) * 100) / 100
        var resCac = Math.round((metaCacauMensal - somaCac) * 100) / 100
        // Salvaguarda anti-negativo: resíduo só é aplicado se for um ajuste
        // plausível de centavos; caso contrário o dia mantém o rateio puro.
        var tolerMec = Math.max(2, metaMecMensal * 0.02)
        var tolerCac = Math.max(2, metaCacauMensal * 0.02)
        if (resMec !== 0 && resMec >= -0.05 && resMec <= tolerMec) {
          recs[ultimoIdx].set(
            'meta_mec_dia',
            Math.round((Number(recs[ultimoIdx].get('meta_mec_dia')) + resMec) * 100) / 100,
          )
        }
        if (resCac !== 0 && resCac >= -0.05 && resCac <= tolerCac) {
          recs[ultimoIdx].set(
            'meta_cacau_dia',
            Math.round((Number(recs[ultimoIdx].get('meta_cacau_dia')) + resCac) * 100) / 100,
          )
        }
      }

      var alterados = 0
      for (var w = 0; w < recs.length; w++) {
        app.save(recs[w])
        alterados++
      }

      var somaMecFim = 0
      var somaCacFim = 0
      var negMec = 0
      var negCac = 0
      for (var f = 0; f < recs.length; f++) {
        var vMec = Number(recs[f].get('meta_mec_dia')) || 0
        var vCac = Number(recs[f].get('meta_cacau_dia')) || 0
        somaMecFim += vMec
        somaCacFim += vCac
        if (vMec < 0) negMec++
        if (vCac < 0) negCac++
      }
      console.log(
        '[0247] ' +
          codigo +
          ' ' +
          COMP +
          ': ' +
          alterados +
          ' dias regravados. Soma MeC ' +
          somaMecFim.toFixed(2) +
          ' (mensal ' +
          metaMecMensal.toFixed(2) +
          (negMec > 0 ? ' | ' + negMec + ' dias MeC NEGATIVOS' : '') +
          ') | soma Cacau ' +
          somaCacFim.toFixed(2) +
          ' (mensal ' +
          metaCacauMensal.toFixed(2) +
          (negCac > 0 ? ' | ' + negCac + ' dias Cacau NEGATIVOS' : '') +
          ')',
      )
      void meta1Mensal
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados desalinhados.
  },
)
