/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0260 — L07/L08 2026-11: FECHAR os feriados (regra 0253) que a 0259
 * deixou abertos, e regravar o registro 'pesos_diarios_2025' com o mapa correto.
 *
 * A 0259 calculou os pesos pela base 2025 e gravou o registro (destravando o
 * gerador), mas não aplicou a regra de Rua: Finados (02/11) e Consciência Negra
 * (20/11) ficaram com peso e metas — e os pesos gravados somavam mais de 100.
 *
 * Aqui: Rua fecha domingo/feriado salvo campanha tipo 'abertura'; dia fechado =
 * peso 0 e TODAS as metas 0; pesos das ocorrências abertas renormalizados para
 * 100 exato (resíduo cravado no último dia aberto, anti-negativo, padrão
 * 0244/0245). Metas mensais INTACTAS (alvo = campo mensal; onde vazio, soma
 * atual da grade; L07/L08: meta_faturamento mensal vazio → alvo = meta mec).
 *
 * JSVM não aceita objeto em Record.set(): grava campo a campo com set().
 * Idempotente por (loja_id, data).
 */
migrate(
  (app) => {
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
    var COMP_ALVO = '2026-11'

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

    var FERIADOS = {
      '2026-11-02': 'Finados',
      '2026-11-15': 'Proclamação da República',
      '2026-11-20': 'Consciência Negra',
    }

    var hojeIso = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'

    // Campanhas por loja — somente tipo 'abertura' abre a Rua em dom/feriado
    var campanhasPorLoja = {}
    try {
      var camps = app.findRecordsByFilter('ponto_campanhas', 'ano = 2026', '', 0, 0)
      for (var cp = 0; cp < camps.length; cp++) {
        var tipoC = String(camps[cp].get('tipo') || 'abertura')
        if (tipoC === 'fechamento') continue
        var lojaC = String(camps[cp].get('loja_id') || '')
        var dataC = String(camps[cp].get('data') || '').substring(0, 10)
        if (!lojaC || !dataC) continue
        if (!campanhasPorLoja[lojaC]) campanhasPorLoja[lojaC] = {}
        campanhasPorLoja[lojaC][dataC] = true
      }
    } catch (e) {
      console.log('[0260] erro ao listar ponto_campanhas: ' + e)
    }

    for (var i = 0; i < LOJAS.length; i++) {
      var loja = LOJAS[i]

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
        console.log('[0260] ' + loja.codigo + ': sem grade diária ' + COMP_ALVO + '. Pulando.')
        continue
      }

      // ---- Alvo mensal por coluna: mensal intacto; vazio → soma atual da grade ----
      var metaReg = null
      try {
        metaReg = app.findFirstRecordByFilter(
          'metas_mensais',
          "loja_id = '" + loja.id + "' && competencia = '" + COMP_ALVO + "'",
        )
      } catch (_) {}

      var mensais = {}
      for (var m0 = 0; m0 < CAMPOS_META.length; m0++) mensais[CAMPOS_META[m0].dia] = 0

      var somaGrade = {}
      for (var sg = 0; sg < CAMPOS_META.length; sg++) somaGrade[CAMPOS_META[sg].dia] = 0
      for (var sg2 = 0; sg2 < recs.length; sg2++) {
        for (var sg3 = 0; sg3 < CAMPOS_META.length; sg3++) {
          somaGrade[CAMPOS_META[sg3].dia] += Number(recs[sg2].get(CAMPOS_META[sg3].dia)) || 0
        }
      }

      var temAlvo = false
      if (metaReg) {
        for (var c1 = 0; c1 < CAMPOS_META.length; c1++) {
          var campoM = CAMPOS_META[c1]
          var vM = Number(metaReg.get(campoM.mensal)) || 0
          if (vM > 0) {
            mensais[campoM.dia] = vM
            temAlvo = true
          }
        }
      }
      for (var c2 = 0; c2 < CAMPOS_META.length; c2++) {
        var campoDia = CAMPOS_META[c2].dia
        if (!(mensais[campoDia] > 0) && somaGrade[campoDia] > 0) {
          mensais[campoDia] = Math.round(somaGrade[campoDia] * 100) / 100
          temAlvo = true
        }
      }
      if (!(mensais['meta_faturamento_dia'] > 0) && mensais['meta_mec_dia'] > 0) {
        mensais['meta_faturamento_dia'] = mensais['meta_mec_dia']
        temAlvo = true
      }
      if (!temAlvo) {
        console.log('[0260] ' + loja.codigo + ': sem alvo mensal nem grade. Pulando.')
        continue
      }

      // ---- Pesos por ocorrência: média dos peso_dia JÁ GRAVADOS nos dias abertos ----
      // (a 0259 já gravou os pesos variáveis da base 2025; aqui só separamos os
      // feriados e renormalizamos. Se a grade ainda estiver chapada — rodando em
      // cópia sem a 0259 — busca a base 2025-11 da própria loja.)
      var chapada = true
      var primeiroPeso = -1
      for (var chk = 0; chk < recs.length; chk++) {
        var dowChk = NOMES.indexOf(String(recs[chk].get('dia_semana') || ''))
        var dataChk = String(recs[chk].get('data') || '').substring(0, 10)
        var ferChk = FERIADOS[dataChk] || null
        var camChk = campanhasPorLoja[loja.id] && campanhasPorLoja[loja.id][dataChk]
        var abertoChk = !(dowChk === 0 || ferChk) || Boolean(camChk)
        var pesoChk = Number(recs[chk].get('peso_dia')) || 0
        if (abertoChk && pesoChk > 0) {
          if (primeiroPeso < 0) primeiroPeso = pesoChk
          else if (Math.abs(pesoChk - primeiroPeso) > 0.01) chapada = false
        }
      }

      var pesosOcorr = [0, 0, 0, 0, 0, 0, 0]
      var somaPesosDia2 = [0, 0, 0, 0, 0, 0, 0]
      var qtdPesosDia2 = [0, 0, 0, 0, 0, 0, 0]
      if (chapada) {
        // Base 2025-11 da própria loja (média por dia da semana)
        var somaPesosDia = [0, 0, 0, 0, 0, 0, 0]
        var qtdPesosDia = [0, 0, 0, 0, 0, 0, 0]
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
            if (p > 0 && idx >= 0) {
              somaPesosDia[idx] += p
              qtdPesosDia[idx] += 1
            }
          }
        } catch (_) {}
        for (var d0 = 0; d0 < 7; d0++) {
          pesosOcorr[d0] = qtdPesosDia[d0] > 0 ? somaPesosDia[d0] / qtdPesosDia[d0] : 0
        }
        console.log('[0260] ' + loja.codigo + ': grade chapada — recalcular da base 2025-11.')
      } else {
        for (var g0 = 0; g0 < recs.length; g0++) {
          var dow0 = NOMES.indexOf(String(recs[g0].get('dia_semana') || ''))
          var dataIso0 = String(recs[g0].get('data') || '').substring(0, 10)
          var fer0 = FERIADOS[dataIso0] || null
          var cam0 = campanhasPorLoja[loja.id] && campanhasPorLoja[loja.id][dataIso0]
          var aberto0 = !(dow0 === 0 || fer0) || Boolean(cam0)
          if (aberto0) {
            var pw0 = Number(recs[g0].get('peso_dia')) || 0
            if (pw0 > 0) {
              somaPesosDia2[dow0] += pw0
              qtdPesosDia2[dow0] += 1
            }
          }
        }
        for (var d1 = 0; d1 < 7; d1++) {
          pesosOcorr[d1] = qtdPesosDia2[d1] > 0 ? somaPesosDia2[d1] / qtdPesosDia2[d1] : 0
        }
      }
      pesosOcorr[0] = 0 // Domingo: loja de Rua fechada

      // ---- Abertura de cada dia + normalização pelas ocorrências abertas ----
      var abertoPorRec = []
      var ocorrenciasAbertas = [0, 0, 0, 0, 0, 0, 0]
      var somaNorm = 0
      for (var g1 = 0; g1 < recs.length; g1++) {
        var dow1 = NOMES.indexOf(String(recs[g1].get('dia_semana') || ''))
        var dataIso1 = String(recs[g1].get('data') || '').substring(0, 10)
        var fer1 = FERIADOS[dataIso1] || null
        var cam1 = campanhasPorLoja[loja.id] && campanhasPorLoja[loja.id][dataIso1]
        var aberto1 = !(dow1 === 0 || fer1) || Boolean(cam1)
        abertoPorRec.push(aberto1)
        if (aberto1 && pesosOcorr[dow1] > 0) {
          ocorrenciasAbertas[dow1]++
          somaNorm += pesosOcorr[dow1]
        }
      }

      if (!(somaNorm > 0)) {
        console.log('[0260] ' + loja.codigo + ': normalização zerada. Pulando.')
        continue
      }
      for (var n2 = 0; n2 < 7; n2++) {
        if (ocorrenciasAbertas[n2] > 0) {
          pesosOcorr[n2] = Math.round(((pesosOcorr[n2] * 100) / somaNorm) * 10000) / 10000
        } else {
          pesosOcorr[n2] = 0
        }
      }

      // ---- Reescreve peso e metas diárias campo a campo ----
      var ultimoIdx = -1
      for (var g2 = 0; g2 < recs.length; g2++) {
        var rec = recs[g2]
        var dowG = NOMES.indexOf(String(rec.get('dia_semana') || ''))
        var aberto = abertoPorRec[g2]
        var pesoNovo = aberto ? pesosOcorr[dowG] : 0
        var fator = pesoNovo / 100
        rec.set('peso_dia', pesoNovo)
        for (var m1 = 0; m1 < CAMPOS_META.length; m1++) {
          var campoM2 = CAMPOS_META[m1].dia
          rec.set(
            campoM2,
            aberto && mensais[campoM2] > 0 ? Math.round(mensais[campoM2] * fator * 100) / 100 : 0,
          )
        }
        // Tickets: inteiro, derivado de fat ÷ TM do dia; fechado = 0
        var tm = Number(rec.get('meta_tm_dia')) || 0
        var tksNovo =
          aberto && tm > 0 ? Math.round((mensais['meta_faturamento_dia'] * fator) / tm) : 0
        rec.set('meta_tickets_dia', tksNovo)
        if (aberto && pesoNovo > 0) ultimoIdx = g2
      }

      // ---- Resíduo por coluna no último dia aberto, anti-negativo ----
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
          if (valorNovo < 0) continue
          ult.set(campoRes, valorNovo)
          if (campoRes === 'meta_faturamento_dia') residuoFat = resCol
        }
      }

      for (var v = 0; v < recs.length; v++) app.save(recs[v])

      // ---- Regravar o registro 'pesos_diarios_2025' com o mapa corrigido ----
      var pesosMapa = {}
      for (var m = 0; m < recs.length; m++) {
        var dataStr = String(recs[m].get('data') || '').substring(0, 10)
        if (dataStr) pesosMapa[dataStr] = Number(recs[m].get('peso_dia')) || 0
      }
      var jsonPesos = JSON.stringify({
        competencia: COMP_ALVO,
        gravadoEm: hojeIso,
        fator: 1,
        pesos: pesosMapa,
      })
      var descPesos =
        'Pesos diários propostos com base no realizado de 2025 (alinhamento posicional de dia da semana)'

      var regCfg = null
      try {
        regCfg = app.findFirstRecordByFilter(
          'configuracoes_loja',
          "loja_id = '" + loja.id + "' && chave = 'pesos_diarios_2025'",
        )
      } catch (_) {}

      if (regCfg) {
        regCfg.set('valor', jsonPesos)
        regCfg.set('descricao', descPesos)
        regCfg.set('pesos_diarios_propostos', pesosMapa)
        regCfg.set('pesos_diarios_competencia', COMP_ALVO)
        regCfg.set('pesos_diarios_fator', 1)
        regCfg.set('pesos_diarios_gravado_em', hojeIso)
        app.save(regCfg)
      } else {
        var cfgCol = app.findCollectionByNameOrId('configuracoes_loja')
        var novaCfg = new Record(cfgCol)
        novaCfg.set('loja_id', loja.id)
        novaCfg.set('chave', 'pesos_diarios_2025')
        novaCfg.set('valor', jsonPesos)
        novaCfg.set('descricao', descPesos)
        novaCfg.set('pesos_diarios_propostos', pesosMapa)
        novaCfg.set('pesos_diarios_competencia', COMP_ALVO)
        novaCfg.set('pesos_diarios_fator', 1)
        novaCfg.set('pesos_diarios_gravado_em', hojeIso)
        app.save(novaCfg)
      }

      // ---- Log de verificação ----
      var tabela = ''
      for (var t = 0; t < 7; t++) {
        tabela +=
          NOMES[t] +
          ': peso ' +
          pesosOcorr[t].toFixed(2) +
          '% (abertas ' +
          ocorrenciasAbertas[t] +
          ') | '
      }
      var somaFim = 0
      var somaMecFim = 0
      for (var f = 0; f < recs.length; f++) {
        somaFim += Number(recs[f].get('meta_faturamento_dia')) || 0
        somaMecFim += Number(recs[f].get('meta_mec_dia')) || 0
      }
      console.log(
        '[0260] ' +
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
          ')',
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — correção de dados desalinhados.
  },
)
