/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0250 — CORRETIVA da 0249: meta_tickets_dia INTEIRO.
 *
 * A primeira aplicação da 0249 rateou meta_tickets_dia pelo peso fracionário e
 * gravou tickets decimais (ex.: 226.25 na L01). Esta migração reprocessa a
 * MESMA regra da 0249 (dia 02/11/2026 fechado nas 6 shoppings, redistribuição
 * proporcional pelos dias abertos) mas com tickets arredondados para inteiro
 * e o resíduo inteiro de tickets cravado no ÚLTIMO dia aberto (jamais negativo).
 * Idempotente: refaz o cálculo e grava só quando diverge.
 */
migrate(
  (app) => {
    var COMP = '2026-11'
    var DIA_FECHADO = 2
    var OBS_FECHADO = 'Feriado: Finados (shopping fechado)'

    var SHOPS = [
      { id: 'dy6oazr7q797mcx', codigo: 'L01' },
      { id: 'krnegjs5pl95f3u', codigo: 'L03' },
      { id: 'nvc6720ejwqosa1', codigo: 'L04' },
      { id: 'ngh7bbs5ztc0dpx', codigo: 'L05' },
      { id: 'cmgrvzs3knq4jfg', codigo: 'L06' },
      { id: 'rkgcjbp5x4gd2bu', codigo: 'L10' },
    ]

    var COLS = [
      'meta_faturamento_dia',
      'meta_mec_dia',
      'meta_cacau_dia',
      'meta_pe_dia',
      'meta_1_dia',
      'meta_2_dia',
      'meta_3_dia',
    ]
    var COL_TICKETS = 'meta_tickets_dia'

    var arred2 = function (v) {
      return Math.round(v * 100) / 100
    }

    for (var s = 0; s < SHOPS.length; s++) {
      var loja = SHOPS[s]

      var recs = []
      try {
        recs = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + loja.id + "' && competencia = '" + COMP + "'",
          'dia_mes',
          50,
          0,
        )
      } catch (_) {}
      if (recs.length === 0) {
        console.log('[0250] ' + loja.codigo + ': sem grade 2026-11. Pulando.')
        continue
      }

      var ultimoAberto = null
      var somaPesoAbertos = 0
      for (var i = 0; i < recs.length; i++) {
        var dm = Number(recs[i].get('dia_mes')) || 0
        var pd = Number(recs[i].get('peso_dia')) || 0
        if (pd > 0 && dm !== DIA_FECHADO) {
          somaPesoAbertos += pd
          ultimoAberto = recs[i]
        }
      }
      if (!(somaPesoAbertos > 0) || !ultimoAberto) {
        console.log('[0250] ' + loja.codigo + ': sem dias abertos. Pulando.')
        continue
      }

      // Metas mensais = soma atual da grade (mensal intacta pela 0249)
      var metaMensal = {}
      for (var m = 0; m < COLS.length; m++) metaMensal[COLS[m]] = 0
      metaMensal[COL_TICKETS] = 0
      for (var r = 0; r < recs.length; r++) {
        for (var m2 = 0; m2 < COLS.length; m2++) {
          metaMensal[COLS[m2]] += Number(recs[r].get(COLS[m2])) || 0
        }
        metaMensal[COL_TICKETS] += Number(recs[r].get(COL_TICKETS)) || 0
      }

      var fator = 100 / somaPesoAbertos
      var somaNova = {}
      for (var m3 = 0; m3 < COLS.length; m3++) somaNova[COLS[m3]] = 0
      var somaTickets = 0

      for (var r2 = 0; r2 < recs.length; r2++) {
        var rec = recs[r2]
        var dm2 = Number(rec.get('dia_mes')) || 0
        if (dm2 === DIA_FECHADO) continue

        var peso = Number(rec.get('peso_dia')) || 0
        if (peso <= 0) continue

        var mudou = false
        for (var m4 = 0; m4 < COLS.length; m4++) {
          var coluna = COLS[m4]
          var mensal = metaMensal[coluna]
          if (!(mensal > 0)) continue
          var novo = arred2((mensal * fator * peso) / 100)
          var atual = Number(rec.get(coluna)) || 0
          if (Math.abs(novo - atual) > 0.004) {
            rec.set(coluna, novo)
            mudou = true
          }
          somaNova[coluna] += novo
        }

        if (metaMensal[COL_TICKETS] > 0) {
          var tkNovo = Math.round((metaMensal[COL_TICKETS] * fator * peso) / 100)
          var tkAtual = Number(rec.get(COL_TICKETS)) || 0
          if (tkNovo !== tkAtual) {
            rec.set(COL_TICKETS, tkNovo)
            mudou = true
          }
          somaTickets += tkNovo

          var fatNovo = Number(rec.get('meta_faturamento_dia')) || 0
          var tmNovo = tkNovo > 0 && fatNovo > 0 ? arred2(fatNovo / tkNovo) : 0
          var tmAtual = Number(rec.get('meta_tm_dia')) || 0
          if (tkNovo > 0 && fatNovo > 0 && Math.abs(tmNovo - tmAtual) > 0.004) {
            rec.set('meta_tm_dia', tmNovo)
            mudou = true
          }
        }

        if (mudou) {
          app.save(rec)
        }
      }

      // Resíduo inteiro de tickets no último dia aberto (jamais negativo)
      if (metaMensal[COL_TICKETS] > 0) {
        var residuoTk = Math.round(metaMensal[COL_TICKETS]) - somaTickets
        if (residuoTk !== 0) {
          var tkUlt = Number(ultimoAberto.get(COL_TICKETS)) || 0
          var novoTkUlt = tkUlt + residuoTk
          if (novoTkUlt >= 0) {
            ultimoAberto.set(COL_TICKETS, novoTkUlt)
            var fatUlt = Number(ultimoAberto.get('meta_faturamento_dia')) || 0
            if (fatUlt > 0 && novoTkUlt > 0) {
              ultimoAberto.set('meta_tm_dia', arred2(fatUlt / novoTkUlt))
            }
            app.save(ultimoAberto)
          }
        }
      }

      // Resíduo de centavos das colunas monetárias no último dia aberto (jamais negativo)
      for (var m5 = 0; m5 < COLS.length; m5++) {
        var col = COLS[m5]
        var mensalCol = arred2(metaMensal[col])
        if (!(mensalCol > 0)) continue
        var somaCol = arred2(somaNova[col])
        var residuo = arred2(mensalCol - somaCol)
        if (residuo !== 0 && Math.abs(residuo) <= Math.max(2, mensalCol * 0.02)) {
          var valUlt = Number(ultimoAberto.get(col)) || 0
          var novoUlt = arred2(valUlt + residuo)
          if (novoUlt >= 0) {
            ultimoAberto.set(col, novoUlt)
            if (col === 'meta_faturamento_dia') {
              var tkUlt2 = Number(ultimoAberto.get(COL_TICKETS)) || 0
              if (tkUlt2 > 0) {
                ultimoAberto.set('meta_tm_dia', arred2(novoUlt / tkUlt2))
              }
            }
            app.save(ultimoAberto)
          }
        }
      }

      console.log('[0250] ' + loja.codigo + ': tickets da grade 2026-11 normalizados para inteiro.')
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados derivados.
  },
)
