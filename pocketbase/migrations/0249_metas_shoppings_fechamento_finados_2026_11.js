/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0249 — RECALCULO: distribuição diária 2026-11 das 6 lojas de Shopping
 * (L01, L03, L04, L05, L06, L10) com o dia 02/11/2026 (Finados) FECHADO por
 * exceção de operação (campanha tipo 'fechamento', migração 0248).
 *
 * Reproduz em dados o que gerarDistribuicaoDiaria (src/services/metas.ts) já faz
 * no gerador: dia fechado grava peso_dia 0, TODAS as colunas de meta em 0 e a
 * observação 'Feriado: Finados (shopping fechado)'; o peso do dia fechado sai da
 * base de rateio e a meta mensal é redistribuída proporcionalmente pelos dias
 * abertos restantes — com preservação do perfil de cada coluna (o que estava
 * preenchido é rateado pelo novo peso; colunas zeradas continuam zeradas).
 *
 * Resíduo de centavos: cravado no ÚLTIMO dia aberto da competência (31/11 não
 * existe → último dia = 30), SOMANDO ao valor do dia, jamais negativo
 * (salvaguarda anti-negativo, padrão 0244/0245/0246).
 *
 * Idempotente: filtro por condição (competência + loja + dia_mes 2), refaz o
 * cálculo e só grava quando o estado alvo diverge do atual; dia 02 já zerado e
 * grade já redistribuída = no-op. NÃO toca lojas de Rua, metas mensais nem
 * realizado (exceto preservar o realizado existente do dia 02, que fica intato).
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
    // Tickets ficam fora do rateio fracionário: inteiro, resíduo inteiro no último dia.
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
        console.log('[0249] ' + loja.codigo + ': sem grade 2026-11. Pulando.')
        continue
      }

      // Localiza o dia fechado e o último dia aberto (com peso > 0)
      var diaFechado = null
      var ultimoAberto = null
      var somaPesoAbertos = 0
      for (var i = 0; i < recs.length; i++) {
        var dm = Number(recs[i].get('dia_mes')) || 0
        var pd = Number(recs[i].get('peso_dia')) || 0
        if (dm === DIA_FECHADO) diaFechado = recs[i]
        if (pd > 0 && dm !== DIA_FECHADO) {
          somaPesoAbertos += pd
          ultimoAberto = recs[i]
        }
      }

      var alterou = false

      // ---- 1) Zera o dia fechado (mantém realizado, se houver) ----
      if (diaFechado) {
        var pdAtual = Number(diaFechado.get('peso_dia')) || 0
        var jaZerado = pdAtual === 0
        for (var c = 0; c < COLS.length; c++) {
          if ((Number(diaFechado.get(COLS[c])) || 0) !== 0) jaZerado = false
        }
        if (!jaZerado) {
          diaFechado.set('peso_dia', 0)
          for (var c2 = 0; c2 < COLS.length; c2++) diaFechado.set(COLS[c2], 0)
          diaFechado.set('meta_tm_dia', 0)
          diaFechado.set('observacao', OBS_FECHADO)
          // realizado manual NÃO é tocado (preservado, regra do gerador)
          app.save(diaFechado)
          alterou = true
          console.log('[0249] ' + loja.codigo + ': dia 02/11/2026 zerado (Finados).')
        }
      }

      // ---- 2) Redistribui metas mensais pelos dias abertos restantes ----
      // Base: metas mensais = soma ATUAL da grade (mensal intacta), reescalada
      // pelo fator (100 / soma dos pesos abertos remanescentes em %).
      if (somaPesoAbertos > 0 && ultimoAberto) {
        var metaMensal = {}
        for (var m = 0; m < COLS.length; m++) {
          metaMensal[COLS[m]] = 0
        }
        for (var r = 0; r < recs.length; r++) {
          for (var m2 = 0; m2 < COLS.length; m2++) {
            metaMensal[COLS[m2]] += Number(recs[r].get(COLS[m2])) || 0
          }
        }

        var fator = 100 / somaPesoAbertos

        var somaNova = {}
        for (var m3 = 0; m3 < COLS.length; m3++) somaNova[COLS[m3]] = 0

        var ticketsMensal = metaMensal[COL_TICKETS]
        var somaTickets = 0

        for (var r2 = 0; r2 < recs.length; r2++) {
          var rec = recs[r2]
          var dm2 = Number(rec.get('dia_mes')) || 0
          if (dm2 === DIA_FECHADO) continue

          var peso = Number(rec.get('peso_dia')) || 0
          if (peso <= 0) continue // dias fechados naturais (domingos Rua etc.) ficam como estão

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

          // Tickets diário: INTEIRO, rateado pelo mesmo peso (só quando a mensal > 0)
          if (ticketsMensal > 0) {
            var tkNovo = Math.round((ticketsMensal * fator * peso) / 100)
            var tkAtual = Number(rec.get(COL_TICKETS)) || 0
            if (tkNovo !== tkAtual) {
              rec.set(COL_TICKETS, tkNovo)
              mudou = true
            }
            somaTickets += tkNovo

            // TM diário: recalcula a partir de faturamento ÷ tickets (quando ambos > 0)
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
            alterou = true
          }
        }

        // ---- 3) Resíduo de centavos (colunas monetárias) e de tickets (inteiro)
        // no ÚLTIMO dia aberto (jamais negativo) ----
        if (ticketsMensal > 0) {
          var residuoTk = Math.round(ticketsMensal - somaTickets)
          if (residuoTk !== 0) {
            var ultTk = ultimoAberto
            var tkUlt = Number(ultTk.get(COL_TICKETS)) || 0
            var novoTkUlt = tkUlt + residuoTk
            if (novoTkUlt >= 0) {
              ultTk.set(COL_TICKETS, novoTkUlt)
              var fatUlt = Number(ultTk.get('meta_faturamento_dia')) || 0
              if (fatUlt > 0 && novoTkUlt > 0) {
                ultTk.set('meta_tm_dia', arred2(fatUlt / novoTkUlt))
              }
              app.save(ultTk)
              alterou = true
            }
          }
        }
        for (var m5 = 0; m5 < COLS.length; m5++) {
          var col = COLS[m5]
          var mensalCol = arred2(metaMensal[col])
          if (!(mensalCol > 0)) continue
          var somaCol = arred2(somaNova[col])
          var residuo = arred2(mensalCol - somaCol)
          // Salvaguarda: resíduo é diferença de centavos (|resíduo| ≤ 2% da mensal);
          // o dia ajustado nunca fica negativo (if novoUlt >= 0)
          if (residuo !== 0 && Math.abs(residuo) <= Math.max(2, mensalCol * 0.02)) {
            var ult2 = ultimoAberto
            var valUlt = Number(ult2.get(col)) || 0
            var novoUlt = arred2(valUlt + residuo)
            if (novoUlt >= 0) {
              ult2.set(col, novoUlt)
              // TM do último dia acompanha, quando derivável
              if (col === 'meta_faturamento_dia') {
                var tkUlt = Number(ult2.get('meta_tickets_dia')) || 0
                if (tkUlt > 0) {
                  ult2.set('meta_tm_dia', arred2(novoUlt / tkUlt))
                }
              }
              app.save(ult2)
              alterou = true
            }
          }
        }
      }

      console.log(
        '[0249] ' +
          loja.codigo +
          ': recálculo 2026-11 ' +
          (alterou ? 'aplicado' : 'já consistente (no-op)') +
          '.',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — recalcula dados derivados; reexecutar o gerador
    // (botão Recalcular distribuição) restaura o estado anterior.
  },
)
