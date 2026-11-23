/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0253 — REPARA a grade 2026-11 conforme a REGRA DEFINITIVA de feriado:
 *
 *  1. SHOPPINGS (L01, L03, L04, L05, L06, L10): a migração 0249 zerou o dia
 *     02/11/2026 (Finados) por uma regra ERRADA. Shoppings só fecham 25/12 e
 *     01/01. Este passo RESTAURA o dia 02 com o rateio normal da meta mensal
 *     (peso da grade de 2025 da própria loja) e re-distribui o restante do mês
 *     proporcionalmente aos pesos, com soma mensal EXATA e resíduo de centavos
 *     no último dia aberto (salvaguarda anti-negativo, modelo 0245/0250).
 *  2. RUAS (L02, L07, L08, L09, L11): fecha domingo/feriado salvo campanha
 *     tipo 'abertura'. Qualquer dia com peso/metas em domingo ou feriado SEM
 *     campanha é ZERADO e a meta mensal é redistribuída nos dias abertos.
 *     (Hoje: L11 com metas nos dias 02 e 20/11/2026 — Finados e Consciência Negra.)
 *
 * Idempotente: recalcula e grava só quando diverge. Metas mensais, realizado,
 * pesos dos demais dias e outras competências ficam intactos.
 */
migrate(
  (app) => {
    var COMP = '2026-11'
    var DIA_FINADOS = 2
    var DIA_CONSCIENCIA = 20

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

    // Feriados nacionais de nov/2026 (mesma base de pontoCalculos.obterFeriado)
    var FERIADOS = {
      '2026-11-02': 'Finados',
      '2026-11-15': 'Proclamação da República',
      '2026-11-20': 'Consciência Negra',
    }

    function ehFeriado(dataIso) {
      return FERIADOS[dataIso] || null
    }
    function diaSemanaDe(dataIso) {
      var p = dataIso.split('-')
      return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12).getDay()
    }
    function arred2(v) {
      return Math.round(v * 100) / 100
    }

    // Campanhas por loja (qualquer tipo conta como "loja abre/exceção cadastrada")
    var campanhasPorLoja = {}
    var camps = []
    try {
      camps = app.findRecordsByFilter('ponto_campanhas', 'ano = 2026', '', 0, 0)
    } catch (e) {
      console.log('[0253] erro ao listar ponto_campanhas: ' + e)
    }
    for (var c = 0; c < camps.length; c++) {
      var lojaC = String(camps[c].get('loja_id') || '')
      var dataC = String(camps[c].get('data') || '').substring(0, 10)
      if (!lojaC || !dataC) continue
      if (!campanhasPorLoja[lojaC]) campanhasPorLoja[lojaC] = {}
      campanhasPorLoja[lojaC][dataC] = true
    }

    // Lojas: id → { codigo, shopping }
    var lojas = {}
    var recLojas = []
    try {
      recLojas = app.findRecordsByFilter('lojas', '', '', 0, 0)
    } catch (e) {
      console.log('[0253] erro ao listar lojas: ' + e)
    }
    for (var l = 0; l < recLojas.length; l++) {
      var codigo = String(recLojas[l].get('codigo') || '')
      var local = String(recLojas[l].get('local_tipo') || '')
      var shopping =
        local === 'Loja de Shopping' ||
        codigo === 'L01' ||
        codigo === 'L03' ||
        codigo === 'L04' ||
        codigo === 'L05' ||
        codigo === 'L06' ||
        codigo === 'L10'
      lojas[recLojas[l].get('id')] = { codigo: codigo, shopping: shopping }
    }

    function reprocessar(lojaId, codigo, diasAlvo, modo) {
      var recs = []
      try {
        recs = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
          'dia_mes',
          50,
          0,
        )
      } catch (e) {
        console.log('[0253] ' + codigo + ': erro ao buscar grade: ' + e)
        return
      }
      if (recs.length === 0) {
        console.log('[0253] ' + codigo + ': sem grade ' + COMP + '. Pulando.')
        return
      }

      // Classifica cada dia: aberto (peso>0) x fechado (peso 0)
      // Modo 'restaurar' (shopping): o dia alvo VOLTA a abrir com o peso de 2025;
      //   peso de referência do dia 02 = peso_dia da grade 2025-11 da própria loja.
      // Modo 'zerar' (rua): dias alvo (dom/feriado sem campanha) ficam zerados.
      var pesoReferenciaDia02 = 0
      if (modo === 'restaurar') {
        try {
          var hist = app.findFirstRecordByFilter(
            'metas_distribuicao_diaria',
            "loja_id = '" + lojaId + "' && competencia = '2025-11' && dia_mes = " + DIA_FINADOS,
          )
          if (hist) pesoReferenciaDia02 = Number(hist.get('peso_dia')) || 0
        } catch (_) {}
      }

      var mapa = []
      var somaPesosAbertos = 0
      var ultimoAberto = null
      for (var i = 0; i < recs.length; i++) {
        var dm = Number(recs[i].get('dia_mes')) || 0
        var dataIso = COMP + '-' + (dm < 10 ? '0' + dm : '' + dm)
        var ds = diaSemanaDe(dataIso)
        var fer = ehFeriado(dataIso)
        var campanha = campanhasPorLoja[lojaId] && campanhasPorLoja[lojaId][dataIso]

        var aberto
        var peso
        if (modo === 'restaurar') {
          // Shopping: abre em todo feriado exceto Natal/Ano Novo; dia 02 volta a abrir.
          var ehFechFixo = fer === 'Natal' || fer === 'Ano Novo'
          aberto = !ehFechFixo
          if (dm === DIA_FINADOS) {
            peso = pesoReferenciaDia02
          } else {
            peso = Number(recs[i].get('peso_dia')) || 0
          }
          if (aberto && peso <= 0 && dm === DIA_FINADOS) {
            // Sem referência de 2025: usa o peso médio dos dias abertos atuais
            var somaTmp = 0
            var qtdTmp = 0
            for (var t = 0; t < recs.length; t++) {
              var pw = Number(recs[t].get('peso_dia')) || 0
              if (pw > 0 && (Number(recs[t].get('dia_mes')) || 0) !== DIA_FINADOS) {
                somaTmp += pw
                qtdTmp++
              }
            }
            peso = qtdTmp > 0 ? somaTmp / qtdTmp : 0
          }
        } else {
          // Rua: fecha dom/feriado salvo campanha
          aberto = !(ds === 0 || fer) || Boolean(campanha)
          peso = aberto ? Number(recs[i].get('peso_dia')) || 0 : 0
        }

        if (aberto && peso > 0) {
          somaPesosAbertos += peso
          ultimoAberto = recs[i]
        }
        mapa.push({ rec: recs[i], dm: dm, aberto: aberto, peso: peso })
      }

      if (!(somaPesosAbertos > 0) || !ultimoAberto) {
        console.log('[0253] ' + codigo + ': sem dias abertos após regra. Pulando.')
        return
      }

      // Meta mensal = soma ATUAL da grade (mensal intacta por construção)
      var metaMensal = {}
      for (var m = 0; m < COLS.length; m++) metaMensal[COLS[m]] = 0
      metaMensal[COL_TICKETS] = 0
      for (var r = 0; r < recs.length; r++) {
        for (var m2 = 0; m2 < COLS.length; m2++) {
          metaMensal[COLS[m2]] += Number(recs[r].get(COLS[m2])) || 0
        }
        metaMensal[COL_TICKETS] += Number(recs[r].get(COL_TICKETS)) || 0
      }

      // Recalcula TODOS os dias abertos pelo rateio dos pesos
      var somaNova = {}
      for (var m3 = 0; m3 < COLS.length; m3++) somaNova[COLS[m3]] = 0
      var somaTickets = 0
      var alteracoes = 0

      for (var r2 = 0; r2 < mapa.length; r2++) {
        var item = mapa[r2]
        var rec = item.rec
        var dm2 = item.dm

        var novoObs = null
        var pesoGravar = 0
        if (!item.aberto || item.peso <= 0) {
          pesoGravar = 0
        } else {
          pesoGravar = arred2((item.peso / somaPesosAbertos) * 100 * 100) / 100
        }

        var props = {}
        if (Math.abs(pesoGravar - (Number(rec.get('peso_dia')) || 0)) > 0.00005) {
          props['peso_dia'] = pesoGravar
        }

        if (!item.aberto || item.peso <= 0) {
          for (var m4 = 0; m4 < COLS.length; m4++) {
            if ((Number(rec.get(COLS[m4])) || 0) !== 0) props[COLS[m4]] = 0
          }
          if ((Number(rec.get(COL_TICKETS)) || 0) !== 0) props[COL_TICKETS] = 0
          if ((Number(rec.get('meta_tm_dia')) || 0) !== 0) props['meta_tm_dia'] = 0
          // Observação de fechamento, só quando este passo é quem zera o dia
          // (peso atual > 0 → dia passava como aberto e agora fecha).
          if ((Number(rec.get('peso_dia')) || 0) > 0) {
            var ds2 = diaSemanaDe(COMP + '-' + (dm2 < 10 ? '0' + dm2 : '' + dm2))
            var fer2 = ehFeriado(COMP + '-' + (dm2 < 10 ? '0' + dm2 : '' + dm2))
            if (fer2) {
              novoObs = 'Feriado: ' + fer2
            } else if (ds2 === 0) {
              novoObs = 'Domingo (Loja de Rua fechada)'
            }
          }
        } else {
          var fator = item.peso / somaPesosAbertos
          for (var m5 = 0; m5 < COLS.length; m5++) {
            var coluna = COLS[m5]
            var mensal = metaMensal[coluna]
            if (!(mensal > 0)) continue
            var novo = arred2(mensal * fator)
            var atual = Number(rec.get(coluna)) || 0
            if (Math.abs(novo - atual) > 0.004) props[coluna] = novo
            somaNova[coluna] += novo
          }
          if (metaMensal[COL_TICKETS] > 0) {
            var tkNovo = Math.round(metaMensal[COL_TICKETS] * fator)
            var tkAtual = Number(rec.get(COL_TICKETS)) || 0
            if (tkNovo !== tkAtual) props[COL_TICKETS] = tkNovo
            somaTickets += tkNovo
          }
          // TM diário segue da meta de faturamento ÷ tickets do próprio dia
          var fatDia = Number(rec.get('meta_faturamento_dia')) || 0
          if (props['meta_faturamento_dia'] !== undefined) fatDia = props['meta_faturamento_dia']
          var tkDia = Number(rec.get(COL_TICKETS)) || 0
          if (props[COL_TICKETS] !== undefined) tkDia = props[COL_TICKETS]
          var tmNovo = tkDia > 0 && fatDia > 0 ? arred2(fatDia / tkDia) : 0
          if (Math.abs(tmNovo - (Number(rec.get('meta_tm_dia')) || 0)) > 0.004) {
            props['meta_tm_dia'] = tmNovo
          }
        }

        // Observação: quando o dia estava aberto e volta a abrir (shopping),
        // limpa a observação de fechamento antiga.
        if (item.aberto && item.peso > 0) {
          var obsAtual = String(rec.get('observacao') || '')
          if (obsAtual.indexOf('Feriado') === 0 || obsAtual.indexOf('Domingo') === 0) {
            props['observacao'] = ''
          }
          if (obsAtual.indexOf('shopping fechado') !== -1) {
            props['observacao'] = ''
          }
        }
        if (novoObs !== null && (Number(rec.get('peso_dia')) || 0) > 0) {
          props['observacao'] = novoObs
        }

        if (Object.keys(props).length > 0) {
          for (var key in props) {
            rec.set(key, props[key])
          }
          app.save(rec)
          alteracoes++
        }
      }

      // Resíduo: fecha a soma mensal EXATAMENTE na meta mensal, no ÚLTIMO dia
      // aberto, JAMAIS negativo (modelo 0250).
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
            alteracoes++
          }
        }
      }
      for (var m6 = 0; m6 < COLS.length; m6++) {
        var col = COLS[m6]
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
            alteracoes++
          }
        }
      }

      console.log(
        '[0253] ' + codigo + ' (' + modo + '): ' + alteracoes + ' registro(s) atualizado(s).',
      )
    }

    // 1. SHOPPINGS: restaura o dia 02/11 com rateio normal.
    var SHOP_IDS = [
      'dy6oazr7q797mcx',
      'krnegjs5pl95f3u',
      'nvc6720ejwqosa1',
      'ngh7bbs5ztc0dpx',
      'cmgrvzs3knq4jfg',
      'rkgcjbp5x4gd2bu',
    ]
    var SHOP_CODS = ['L01', 'L03', 'L04', 'L05', 'L06', 'L10']
    for (var s = 0; s < SHOP_IDS.length; s++) {
      reprocessar(SHOP_IDS[s], SHOP_CODS[s], [DIA_FINADOS], 'restaurar')
    }

    // 2. RUAS: zera dom/feriado sem campanha (L11 = wluuao2jw3ilwbn etc.)
    var RUA_IDS = [
      'becg4shg8ob32sk',
      'hev3e8a658yxv9a',
      'ntw4a5iaer4dvcg',
      'xb80vxbsmju7dfe',
      'wluuao2jw3ilwbn',
    ]
    var RUA_CODS = ['L02', 'L07', 'L08', 'L09', 'L11']
    for (var s2 = 0; s2 < RUA_IDS.length; s2++) {
      reprocessar(RUA_IDS[s2], RUA_CODS[s2], [DIA_FINADOS, DIA_CONSCIENCIA], 'zerar')
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados derivados.
  },
)
