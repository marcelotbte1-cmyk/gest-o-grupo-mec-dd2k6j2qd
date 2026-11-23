/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0241 — CORRETIVA: meta_cacau_dia = rateio da meta CACAU mensal
 * (independente), nunca cópia da meta MeC. Metas MeC e Cacau são independentes
 * e individuais por loja; a soma das duas não é 'Meta Total'.
 *
 * Escopo: competência 2026-11, todas as lojas em metas_mensais que tenham
 * meta Mec e Cacau com valores DIFERENTES e cuja grade diária tenha
 * meta_cacau_dia idêntico a meta_mec_dia. Recalcula:
 *   meta_cacau_dia = (meta_cacau mensal / soma dos pesos dos dias abertos) * peso_dia
 *   meta_mec_dia   = (meta_mec mensal   / soma dos pesos dos dias abertos) * peso_dia
 * Mantém metas mensais intactas e preserva o resíduo de arredondamento no
 * último dia aberto (soma diária = meta mensal cravado). Idempotente.
 */
migrate(
  (app) => {
    var COMP = '2026-11'
    var partes = COMP.split('-')
    var anoC = parseInt(partes[0], 10)
    var mesC = parseInt(partes[1], 10)
    var totalDias = new Date(anoC, mesC, 0).getDate()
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

      // Só corrige quando o bug existe: cacau idêntico ao mec em todos os dias
      var identicos = true
      var temDado = false
      for (var v = 0; v < recs.length; v++) {
        var mecV = Number(recs[v].get('meta_mec_dia')) || 0
        var cacV = Number(recs[v].get('meta_cacau_dia')) || 0
        if (mecV !== 0 || cacV !== 0) temDado = true
        if (mecV !== cacV) identicos = false
      }
      if (!temDado || !identicos) continue

      // Soma dos pesos dos dias abertos
      var somaPesosAbertos = 0
      for (var s = 0; s < recs.length; s++) {
        var dow = NOMES.indexOf(String(recs[s].get('dia_semana') || ''))
        var peso = Number(recs[s].get('peso_dia')) || 0
        if (dow > 0 && peso > 0) somaPesosAbertos += peso
      }
      if (!(somaPesosAbertos > 0)) {
        console.log('[0241] ' + codigo + ': soma de pesos zerada. Pulando.')
        continue
      }

      var ultimoIdx = -1
      for (var r = 0; r < recs.length; r++) {
        var rec = recs[r]
        var dowR = NOMES.indexOf(String(rec.get('dia_semana') || ''))
        var pesoR = Number(rec.get('peso_dia')) || 0
        if (dowR > 0 && pesoR > 0) ultimoIdx = r
        if (dowR <= 0 || !(pesoR > 0)) {
          // Dia fechado: metas zeradas
          rec.set('meta_mec_dia', 0)
          rec.set('meta_cacau_dia', 0)
          continue
        }
        rec.set('meta_mec_dia', Math.round((metaMecMensal / somaPesosAbertos) * pesoR * 100) / 100)
        rec.set(
          'meta_cacau_dia',
          Math.round((metaCacauMensal / somaPesosAbertos) * pesoR * 100) / 100,
        )
      }

      // Crava o resíduo de arredondamento no último dia aberto
      if (ultimoIdx >= 0) {
        var somaMec = 0
        var somaCac = 0
        for (var g = 0; g < recs.length; g++) {
          somaMec += Number(recs[g].get('meta_mec_dia')) || 0
          somaCac += Number(recs[g].get('meta_cacau_dia')) || 0
        }
        var resMec = Math.round((metaMecMensal - somaMec) * 100) / 100
        var resCac = Math.round((metaCacauMensal - somaCac) * 100) / 100
        if (resMec !== 0) {
          recs[ultimoIdx].set(
            'meta_mec_dia',
            Math.round((Number(recs[ultimoIdx].get('meta_mec_dia')) + resMec) * 100) / 100,
          )
        }
        if (resCac !== 0) {
          recs[ultimoIdx].set(
            'meta_cacau_dia',
            Math.round((Number(recs[ultimoIdx].get('meta_cacau_dia')) + resCac) * 100) / 100,
          )
        }
      }

      for (var w = 0; w < recs.length; w++) app.save(recs[w])

      var somaMecFim = 0
      var somaCacFim = 0
      for (var f = 0; f < recs.length; f++) {
        somaMecFim += Number(recs[f].get('meta_mec_dia')) || 0
        somaCacFim += Number(recs[f].get('meta_cacau_dia')) || 0
      }
      console.log(
        '[0241] ' +
          codigo +
          ' ' +
          COMP +
          ': meta_cacau_dia regenerado como rateio INDEPENDENTE. Soma MeC ' +
          somaMecFim.toFixed(2) +
          ' (meta mensal ' +
          metaMecMensal.toFixed(2) +
          ') | soma Cacau ' +
          somaCacFim.toFixed(2) +
          ' (meta mensal ' +
          metaCacauMensal.toFixed(2) +
          ')',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados desalinhados.
  },
)
