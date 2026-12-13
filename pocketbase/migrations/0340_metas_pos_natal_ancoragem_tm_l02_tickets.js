/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0340 — CORREÇÃO da 0339: ancoragem PÓS-NATAL + TM da L02.
 * Reconstrói TODAS as lojas × TODAS as competências de 2026 com a regra
 * definitiva atualizada (espelho de src/shared/metas-regra-definitiva.ts).
 *
 * CORREÇÕES contra a 0339 (regressões comprovadas no banco):
 *   A) ANCORAGEM PÓS-NATAL: dias ≥ 27/12 herdam a SEMANA pós-Natal de 2025
 *      deslocando +1 dia (a semana pós-Natal de 2026 começa no domingo
 *      27/12; a de 2025 começa no domingo 28/12):
 *        27/12/2026 → 28/12/2025 ('Dia sem movimento/fechado', meta 0) →
 *        dia 27/12/2026 FECHA com meta 0 e essa observação (era 2.165,89);
 *        28/12/2026 → 29/12/2025 (segunda comum, ~4.5k) → meta Cacau
 *        ~4.886,64 (era 21.969,78, herdando o pico pré-Natal).
 *      Na 0339, 27/12/2026 ancorava em 27/12/2025 (dist +2 do Natal,
 *      sábado com meta) e roubava peso dos demais dias — inclusive o
 *      06/12/2026 da L04 (10.896,66 em vez de ~11.277,08).
 *   B) TM SANITIZADO antes do cálculo de tickets: meta_tm da L02 dez/2026
 *      está 5809 (absurdo) e zera os tickets. Ordem: meta_tm mensal só se
 *      0 < TM ≤ 500; senão meta_fat ÷ meta_tickets do mês; senão TM
 *      realizado de 2025 × índice (meta_fat 2026 ÷ meta_fat 2025); senão TM
 *      vigente da própria grade. Tickets do dia =
 *      round(meta_fat_dia ÷ TM corrigido) — 0 em dia fechado/zerado.
 *   C) PRESERVAÇÃO idêntica à 0339: realizado_* NUNCA tocado; metas_mensais
 *      intactas; edições manuais de META (auditoria campo='edicao_manual_dia')
 *      mantêm as metas e entram no rateio do resíduo como peso FIXO. L11 e
 *      lojas SEM base 2025 própria mantêm regra própria.
 *
 * IDEMPOTENTE: recalcula sempre dos mesmos fontes; segunda execução grava
 * valores idênticos (0 dias alterados). CONFERÊNCIA OBRIGATÓRIA por
 * loja×mês — soma = meta mensal centavo a centavo em TODAS as colunas;
 * falha ABORTA (rollback), nada é commitado fora da regra.
 */
migrate(
  (app) => {
    var COLS = [
      { campo: 'meta_faturamento_dia', mensal: 'meta_faturamento' },
      { campo: 'meta_mec_dia', mensal: 'meta_mec' },
      { campo: 'meta_cacau_dia', mensal: 'meta_cacau' },
      { campo: 'meta_pe_dia', mensal: null },
      { campo: 'meta_1_dia', mensal: 'meta_1' },
      { campo: 'meta_2_dia', mensal: 'meta_2' },
      { campo: 'meta_3_dia', mensal: 'meta_3' },
    ]
    var CAMPOS_META_SNAP = [
      'peso_dia',
      'meta_faturamento_dia',
      'meta_mec_dia',
      'meta_cacau_dia',
      'meta_pe_dia',
      'meta_1_dia',
      'meta_2_dia',
      'meta_3_dia',
      'meta_tickets_dia',
      'meta_tm_dia',
    ]
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
    var TEXTO_FECHADO_SEM_MOV = 'Dia sem movimento/fechado'
    var TM_MAX_PLAUSIVEL = 500

    function toNum(v) {
      var n = Number(v)
      return isFinite(n) ? n : 0
    }
    function round2(v) {
      return Math.round(v * 100) / 100
    }
    function roundP(v) {
      return Math.round(v * 100000000) / 100000000
    }
    function diaSemanaDe(ano, mes, dia) {
      return new Date(ano, mes - 1, dia).getDay()
    }
    function distanciaFeriadoFixo(ano, mes, dia) {
      if (mes === 12 && dia >= 15 && dia <= 31) return dia - 25
      if (mes === 1 && dia >= 1 && dia <= 10) return dia - 1
      return null
    }
    // Espelho de encontrarDataEquivalente2025 (versão 0340): par exato
    // (mesmo dia caindo no mesmo dia da semana) → PÓS-NATAL (dias ≥ 27/12
    // herdam a semana pós-Natal de 2025, +1 dia) → ancorado no feriado fixo
    // (15/12 → 10/01) → deslize de 1-2 dias. null = sem par.
    // Independente de realizado: usado TAMBÉM na decisão de abertura.
    function encontrarDataEquivalente2025(ano26, mes, dia26, diasNoMes25) {
      var dsw26 = diaSemanaDe(ano26, mes, dia26)
      if (dia26 <= diasNoMes25 && diaSemanaDe(2025, mes, dia26) === dsw26) {
        return { mes25: mes, dia25: dia26 }
      }
      if (mes === 12 && dia26 >= 27) {
        return { mes25: 12, dia25: Math.min(dia26 + 1, diasNoMes25) }
      }
      var dist = distanciaFeriadoFixo(ano26, mes, dia26)
      if (dist !== null) {
        if (mes === 12) {
          var dA = 25 + dist
          if (dA >= 1 && dA <= 31) return { mes25: 12, dia25: dA }
        } else if (mes === 1) {
          var dA2 = 1 + dist
          if (dA2 >= 1 && dA2 <= 31) return { mes25: 1, dia25: dA2 }
        }
      }
      for (var ds = 1; ds <= 2; ds++) {
        var mais = dia26 + ds
        var menos = dia26 - ds
        if (mais <= diasNoMes25 && diaSemanaDe(2025, mes, mais) === dsw26) {
          return { mes25: mes, dia25: mais }
        }
        if (menos >= 1 && diaSemanaDe(2025, mes, menos) === dsw26) {
          return { mes25: mes, dia25: menos }
        }
      }
      return null
    }

    // ---- Mapa de edições manuais (idêntico à 0338/0339) ----
    var manualMeta = {}
    var pagina = 0
    var totalManuais = 0
    while (pagina < 40) {
      var regsAud = []
      try {
        regsAud = app.findRecordsByFilter(
          'auditoria',
          "entidade = 'metas_distribuicao_diaria' && campo = 'edicao_manual_dia'",
          'created',
          500,
          pagina * 500,
        )
      } catch (_) {}
      if (regsAud.length === 0) break
      for (var ia = 0; ia < regsAud.length; ia++) {
        var rid = String(regsAud[ia].get('registro_id') || '')
        if (!rid) continue
        totalManuais++
        var mudouMeta = false
        try {
          var ant = JSON.parse(String(regsAud[ia].get('valor_anterior') || '{}'))
          var nov = JSON.parse(String(regsAud[ia].get('valor_novo') || '{}'))
          for (var cm = 0; cm < CAMPOS_META_SNAP.length; cm++) {
            if (toNum(ant[CAMPOS_META_SNAP[cm]]) !== toNum(nov[CAMPOS_META_SNAP[cm]]))
              mudouMeta = true
          }
        } catch (eParse) {
          mudouMeta = false
        }
        if (mudouMeta) manualMeta[rid] = true
      }
      if (regsAud.length < 500) break
      pagina++
    }
    console.log(
      '[0340] auditoria: ' +
        totalManuais +
        ' edições manuais mapeadas (' +
        Object.keys(manualMeta).length +
        ' de meta/peso preservadas)',
    )

    // ---------------------------------------------------------------
    // Loop principal
    // ---------------------------------------------------------------
    var lojas = []
    try {
      lojas = app.findRecordsByFilter('lojas', 'id != ""', 'codigo', 500, 0)
    } catch (_) {}
    if (lojas.length === 0) {
      console.log('[0340] nenhuma loja encontrada. Nada a fazer.')
      return
    }

    var totalProcessados = 0
    var totalDiasAlterados = 0
    var totalReabertos = 0
    var totalFechados = 0
    var totalRegraPropria = 0
    var totalPulados = 0
    var totalTmCorrigidos = 0

    for (var iL = 0; iL < lojas.length; iL++) {
      var loja = lojas[iL]
      var lojaId = loja.id
      var codigo = String(loja.get('codigo') || lojaId)

      var recs26 = []
      try {
        recs26 = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          "loja_id = '" + lojaId + "' && competencia ~ '2026-'",
          'competencia,dia_mes',
          500,
          0,
        )
      } catch (_) {}
      if (recs26.length === 0) continue

      var porComp = {}
      for (var ga = 0; ga < recs26.length; ga++) {
        var comp = String(recs26[ga].get('competencia') || '')
        if (comp.indexOf('2026-') !== 0) continue
        if (!porComp[comp]) porComp[comp] = []
        porComp[comp].push(recs26[ga])
      }
      var comps = Object.keys(porComp)
      for (var ic = 0; ic < comps.length; ic++) {
        var COMP = comps[ic]
        var dias = porComp[COMP]
        var comp25 = COMP.replace('2026-', '2025-')
        var ano = parseInt(COMP.substring(0, 4), 10)
        var mes = parseInt(COMP.substring(5, 7), 10)
        var diasNoMes26 = new Date(ano, mes, 0).getDate()
        var diasNoMes25 = new Date(2025, mes, 0).getDate()

        var metaReg = null
        try {
          metaReg = app.findFirstRecordByFilter(
            'metas_mensais',
            "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
          )
        } catch (_) {}
        if (!metaReg) {
          console.log('[0340] ' + codigo + ' ' + COMP + ': sem metas_mensais — pulado.')
          totalPulados++
          continue
        }
        if (dias.length !== diasNoMes26) {
          console.log(
            '[0340] ' +
              codigo +
              ' ' +
              COMP +
              ': grade incompleta (' +
              dias.length +
              ' de ' +
              diasNoMes26 +
              ' dias) — pulado, regra própria mantida.',
          )
          totalPulados++
          continue
        }

        // ---- Fonte 2025: realizado E meta (abertura: o equivalente manda) ----
        var recs25 = []
        try {
          recs25 = app.findRecordsByFilter(
            'metas_distribuicao_diaria',
            "loja_id = '" + lojaId + "' && competencia = '" + comp25 + "'",
            'dia_mes',
            50,
            0,
          )
        } catch (_) {}
        var real25 = {}
        var meta25 = {}
        var obs25 = {}
        var tmReal25 = 0
        var contTmReal25 = 0
        var somaReal25 = 0
        var somaMetaFat25 = 0
        var somaTickets25 = 0
        for (var f25 = 0; f25 < recs25.length; f25++) {
          var dia25k = parseInt(String(recs25[f25].get('dia_mes')), 10)
          var v25 = toNum(recs25[f25].get('realizado_faturamento_dia'))
          real25[dia25k] = v25
          meta25[dia25k] = toNum(recs25[f25].get('meta_faturamento_dia'))
          obs25[dia25k] = String(recs25[f25].get('observacao') || '')
          somaReal25 += v25
          somaMetaFat25 += meta25[dia25k]
          somaTickets25 += toNum(recs25[f25].get('realizado_tickets_dia'))
          var tmD25 = toNum(recs25[f25].get('meta_tm_dia'))
          if (tmD25 > 0 && tmD25 <= TM_MAX_PLAUSIVEL) {
            tmReal25 += tmD25
            contTmReal25++
          }
        }
        if (recs25.length === 0) {
          console.log('[0340] ' + codigo + ' ' + COMP + ': SEM grade 2025 — regra própria MANTIDA.')
          totalRegraPropria++
          continue
        }

        // ---- Metas mensais por coluna (fallback: soma atual da grade) ----
        var mensais = {}
        var somaGrade = {}
        for (var sg = 0; sg < COLS.length; sg++) somaGrade[COLS[sg].campo] = 0
        for (var sd = 0; sd < dias.length; sd++) {
          for (var se = 0; se < COLS.length; se++) {
            somaGrade[COLS[se].campo] += toNum(dias[sd].get(COLS[se].campo))
          }
        }
        var temMensal = false
        for (var sc = 0; sc < COLS.length; sc++) {
          var campoS = COLS[sc].campo
          var valorMensal = COLS[sc].mensal ? toNum(metaReg.get(COLS[sc].mensal)) : 0
          if (!(valorMensal > 0)) valorMensal = round2(somaGrade[campoS])
          mensais[campoS] = valorMensal
          if (valorMensal > 0) temMensal = true
        }
        if (!temMensal) {
          console.log('[0340] ' + codigo + ' ' + COMP + ': metas mensais e grade zeradas — pulado.')
          totalPulados++
          continue
        }

        // Coluna-motor (peso e tickets)
        var campoDriver = 'meta_faturamento_dia'
        if (!(mensais[campoDriver] > 0)) {
          var melhor = 0
          for (var sd2 = 0; sd2 < COLS.length; sd2++) {
            var c2 = COLS[sd2].campo
            if (mensais[c2] > melhor) {
              melhor = mensais[c2]
              campoDriver = c2
            }
          }
        }
        var mensalDriver = mensais[campoDriver]
        if (!(mensalDriver > 0)) {
          console.log('[0340] ' + codigo + ' ' + COMP + ': sem coluna-motor com valor — pulado.')
          totalPulados++
          continue
        }

        // ---- TM meta do mês, SANITIZADO (regressão da L02: meta_tm 5809) ----
        // Ordem: (a) meta_tm mensal se 0 < TM ≤ 500; (b) TM realizado de 2025
        // (média dos dias plausíveis) × índice de crescimento meta_fat
        // 2026/2025; (c) meta_fat mensal ÷ meta_tickets mensal; (d) TM
        // plausível vigente na própria grade 2026. Nada acima de 500.
        var tmBruto = toNum(metaReg.get('meta_tm'))
        var tmMes = tmBruto > 0 && tmBruto <= TM_MAX_PLAUSIVEL ? tmBruto : 0
        var fonteTm = tmMes > 0 ? 'meta_tm mensal' : ''
        if (!(tmMes > 0)) {
          var ticketMensal = toNum(metaReg.get('meta_tickets'))
          if (ticketMensal > 0 && mensais.meta_faturamento_dia > 0) {
            var tmCalc = mensais.meta_faturamento_dia / ticketMensal
            if (tmCalc > 0 && tmCalc <= TM_MAX_PLAUSIVEL) {
              tmMes = tmCalc
              fonteTm = 'meta_fat ÷ meta_tickets'
            }
          }
        }
        if (!(tmMes > 0) && contTmReal25 > 0 && somaMetaFat25 > 0) {
          var tmMed25 = tmReal25 / contTmReal25
          var indice =
            mensais.meta_faturamento_dia > 0 ? mensais.meta_faturamento_dia / somaMetaFat25 : 1
          var tmEst = tmMed25 * indice
          if (tmEst > 0 && tmEst <= TM_MAX_PLAUSIVEL) {
            tmMes = tmEst
            fonteTm = 'TM realizado 2025 × índice'
          }
        }
        if (!(tmMes > 0)) {
          for (var st = 0; st < dias.length; st++) {
            var tmDia = toNum(dias[st].get('meta_tm_dia'))
            if (tmDia > 0 && tmDia <= TM_MAX_PLAUSIVEL) {
              tmMes = tmDia
              fonteTm = 'grade vigente'
              break
            }
          }
        }
        if (tmMes > 0) tmMes = round2(tmMes)
        if (tmMes > 0 && fonteTm !== 'meta_tm mensal') {
          totalTmCorrigidos++
          console.log(
            '[0340] ' +
              codigo +
              ' ' +
              COMP +
              ': TM corrigido ' +
              round2(tmBruto) +
              ' → ' +
              tmMes +
              ' (fonte: ' +
              fonteTm +
              ')',
          )
        }

        // ---- Estado atual da grade 2026 ----
        var preservado = {}
        var somaAntes = 0
        var pesoAtualDriver = {}
        for (var ea = 0; ea < dias.length; ea++) {
          var diaEa = parseInt(String(dias[ea].get('dia_mes')), 10)
          var recIdEa = String(dias[ea].get('id'))
          if (manualMeta[recIdEa]) preservado[diaEa] = true
          somaAntes += toNum(dias[ea].get(campoDriver))
          pesoAtualDriver[diaEa] = toNum(dias[ea].get('peso_dia'))
        }

        // =============================================================
        // REGRA DEFINITIVA 0340 — passo por dia
        // =============================================================
        var pesoBruto = {}
        var origemPeso = {}
        var detalheOrigem = {}
        var fechado26 = {}
        var listaEmprestimos = []
        var nAbertos = 0
        var nSemPeso = 0

        for (var da = 0; da < dias.length; da++) {
          var diaD = parseInt(String(dias[da].get('dia_mes')), 10)
          if (preservado[diaD]) continue

          // ---- (7) ABERTURA: o dia equivalente de 2025 MANDA ----
          // Domingo/feriado de 2026 (loja de Rua) abre SOMENTE se o
          // equivalente de 2025 (mesmo dia da semana, PÓS-NATAL, ancoragem,
          // deslize) teve realizado>0 OU meta>0.
          var dsw26 = diaSemanaDe(ano, mes, diaD)
          var ehDom26 = dsw26 === 0
          var diaEquiv = encontrarDataEquivalente2025(ano, mes, diaD, diasNoMes25)
          var eqReal = diaEquiv ? toNum(real25[diaEquiv.dia25]) : 0
          var eqMeta = diaEquiv ? toNum(meta25[diaEquiv.dia25]) : 0

          if (ehDom26) {
            if (eqReal > 0 || eqMeta > 0) {
              totalReabertos++
            } else {
              // FECHA: equivalente de 2025 sem movimento e sem meta
              fechado26[diaD] = true
              totalFechados++
              continue
            }
          }

          nAbertos++

          // ---- (1)(2)(1b) par 2025: exato → PÓS-NATAL/ancorado → deslize ----
          var pesoDia = 0
          var origem = ''
          var detalhe = ''
          var parExatoMesmoDia =
            diaEquiv &&
            diaD <= diasNoMes25 &&
            diaEquiv.mes25 === mes &&
            diaEquiv.dia25 === diaD &&
            diaSemanaDe(2025, mes, diaD) === dsw26
          if (eqReal > 0 && parExatoMesmoDia) {
            pesoDia = eqReal
            origem = 'exato'
            detalhe = diaD + '/' + mes + ' de 2025 (mesmo dia da semana)'
          }
          if (!pesoDia && diaEquiv && eqReal > 0) {
            // Ancoragem: PÓS-NATAL (≥27/12, herda a semana de 2025 +1 dia) e
            // janela 15/12 → 10/01. Na 0339 o 27/12 ancorava em 27/12/2025
            // (sábado com meta) — reabrindo dia fechado e roubando peso.
            pesoDia = eqReal
            origem = 'ancorado'
            detalhe = diaEquiv.dia25 + '/' + diaEquiv.mes25 + ' de 2025 (ancorado)'
          }
          // ---- (3) dia sem par: média das 3 últimas ocorrências ----
          if (!pesoDia) {
            var ocorrencias = []
            for (var dm = diasNoMes25; dm >= 1 && ocorrencias.length < 3; dm--) {
              if (diaSemanaDe(2025, mes, dm) === dsw26 && toNum(real25[dm]) > 0)
                ocorrencias.push(dm)
            }
            if (ocorrencias.length > 0) {
              var soma3 = 0
              for (var oc = 0; oc < ocorrencias.length; oc++)
                soma3 += toNum(real25[ocorrencias[oc]])
              pesoDia = soma3 / ocorrencias.length
              origem = 'media3'
              detalhe = 'média 3 últimas ' + NOMES[dsw26] + ' (' + ocorrencias.join(', ') + ')'
            }
          }
          // ---- segurança: vizinhos com base em 2025 (±3 dias) ----
          if (!pesoDia) {
            var somaViz = 0
            var qtdViz = 0
            for (var dv = -3; dv <= 3; dv++) {
              if (dv === 0) continue
              var diaV = diaD + dv
              if (diaV < 1 || diaV > diasNoMes25) continue
              var rv = toNum(real25[diaV])
              if (rv > 0) {
                somaViz += rv
                qtdViz++
              }
            }
            if (qtdViz > 0) {
              pesoDia = somaViz / qtdViz
              origem = 'vizinhos'
              detalhe = 'média de ' + qtdViz + ' vizinhos de 2025'
            }
          }

          if (!pesoDia) {
            pesoDia = 0
            origem = 'sem-base'
            detalhe = 'SEM base 2025'
            listaEmprestimos.push(diaD)
            nSemPeso++
          }
          pesoBruto[diaD] = pesoDia
          origemPeso[diaD] = origem
          detalheOrigem[diaD] = detalhe
        }

        if (nAbertos === 0) {
          console.log('[0340] ' + codigo + ' ' + COMP + ': todos os dias fechados — pulado.')
          totalPulados++
          continue
        }

        var somaBrutos = 0
        for (var k1 in pesoBruto) somaBrutos += pesoBruto[k1]

        // ---- Metas diárias por coluna (proporção bruta) + preservados ----
        var somaProvisoria = {}
        for (var mc = 0; mc < COLS.length; mc++) somaProvisoria[COLS[mc].campo] = 0
        var metasNovas = {}
        for (var mb = 0; mb < dias.length; mb++) {
          var diaM = parseInt(String(dias[mb].get('dia_mes')), 10)
          metasNovas[diaM] = {}
          if (fechado26[diaM]) {
            for (var mf = 0; mf < COLS.length; mf++) metasNovas[diaM][COLS[mf].campo] = 0
            continue
          }
          if (preservado[diaM]) {
            for (var mg = 0; mg < COLS.length; mg++) {
              metasNovas[diaM][COLS[mg].campo] = round2(toNum(dias[mb].get(COLS[mg].campo)))
            }
            for (var mh = 0; mh < COLS.length; mh++) {
              somaProvisoria[COLS[mh].campo] += metasNovas[diaM][COLS[mh].campo]
            }
            continue
          }
          var brutoDia = somaBrutos > 0 ? pesoBruto[diaM] / somaBrutos : 1 / nAbertos
          for (var mi = 0; mi < COLS.length; mi++) {
            var campM = COLS[mi].campo
            var valM = mensais[campM] > 0 ? round2(mensais[campM] * brutoDia) : 0
            metasNovas[diaM][campM] = valM
            somaProvisoria[campM] += valM
          }
        }

        // ---- (4) RESÍDUO dividido IGUALMENTE (centavo a centavo) ----
        var maiorParcelaResiduo = 0
        var abertosNaoPreservados = []
        for (var ab = 0; ab < dias.length; ab++) {
          var diaAb = parseInt(String(dias[ab].get('dia_mes')), 10)
          if (!fechado26[diaAb] && !preservado[diaAb]) abertosNaoPreservados.push(diaAb)
        }
        for (var rr = 0; rr < COLS.length; rr++) {
          var campR = COLS[rr].campo
          if (!(mensais[campR] > 0)) continue
          var somaProv = 0
          for (var sp in metasNovas) somaProv += metasNovas[sp][campR]
          var resR = round2(mensais[campR] - round2(somaProv))
          if (resR === 0) continue
          var centavos = Math.round(resR * 100)
          var sinal = centavos < 0 ? -1 : 1
          var abs = Math.abs(centavos)
          var parteCent = Math.floor(abs / abertosNaoPreservados.length)
          var resto = abs - parteCent * abertosNaoPreservados.length
          var parcelaMax = round2((parteCent + (resto > 0 ? 1 : 0)) / 100)
          if (parcelaMax > maiorParcelaResiduo) maiorParcelaResiduo = parcelaMax
          for (var dr = 0; dr < abertosNaoPreservados.length; dr++) {
            var diaR = abertosNaoPreservados[dr]
            var inc = (parteCent / 100) * sinal
            if (resto > 0) {
              inc += 0.01 * sinal
              resto--
            }
            metasNovas[diaR][campR] = round2(metasNovas[diaR][campR] + inc)
          }
        }

        // ---- Peso final persistido = peso EFETIVAMENTE usado ----
        var pesosFinais = {}
        for (var pw = 0; pw < dias.length; pw++) {
          var diaPw = parseInt(String(dias[pw].get('dia_mes')), 10)
          if (fechado26[diaPw] || !(mensalDriver > 0)) pesosFinais[diaPw] = 0
          else pesosFinais[diaPw] = roundP((metasNovas[diaPw][campoDriver] * 100) / mensalDriver)
        }

        // ---- CONFERÊNCIA OBRIGATÓRIA (aborta se falhar) ----
        var erros = []
        for (var cf = 0; cf < COLS.length; cf++) {
          var campC = COLS[cf].campo
          if (!(mensais[campC] > 0)) continue
          var somaFinal = 0
          for (var cd = 0; cd < dias.length; cd++) {
            var diaCd = parseInt(String(dias[cd].get('dia_mes')), 10)
            somaFinal += metasNovas[diaCd][campC]
            if (metasNovas[diaCd][campC] < 0) erros.push(campC + ' dia ' + diaCd + ' negativo')
            if (preservado[diaCd] && campC !== campoDriver) continue
            var esperadoC = round2((pesosFinais[diaCd] * mensais[campC]) / 100)
            // O rateio do resíduo (centavo a centavo) é independente do peso:
            // um dia pode receber até 1 centavo/aberto; a conferência da SOMA
            // (logo abaixo) é que garante o centavo a centavo contra a mensal.
            var tolC =
              campC === campoDriver ? 0.006 + maiorParcelaResiduo : 0.03 + maiorParcelaResiduo
            if (Math.abs(esperadoC - metasNovas[diaCd][campC]) > tolC) {
              erros.push(
                campC +
                  ' dia ' +
                  diaCd +
                  ': peso ' +
                  pesosFinais[diaCd] +
                  '% × mensal ' +
                  mensais[campC] +
                  ' = ' +
                  esperadoC +
                  ' ≠ meta ' +
                  metasNovas[diaCd][campC],
              )
            }
          }
          if (Math.abs(round2(somaFinal) - round2(mensais[campC])) > 0.005) {
            erros.push(
              campC + ': soma ' + round2(somaFinal) + ' ≠ mensal ' + round2(mensais[campC]),
            )
          }
        }
        if (erros.length > 0) {
          throw new Error(
            '[0340] CONFERÊNCIA FALHOU para ' + codigo + ' ' + COMP + ' → ' + erros.join(' | '),
          )
        }

        // ---- Gravação campo a campo (metas mensais e realizados intactos) ----
        var diasAlterados = 0
        var maiorDesvio = 0
        var diaMaiorDesvio = 0
        var somaDepois = 0
        var listaManuais = []
        var listaReabertos = []
        var listaFechados = []
        for (var gv = 0; gv < dias.length; gv++) {
          var rec = dias[gv]
          var diaG = parseInt(String(rec.get('dia_mes')), 10)
          var mudou = false
          var metaVelha = toNum(rec.get(campoDriver))
          var metaNova = metasNovas[diaG][campoDriver]
          var desvio = Math.abs(metaNova - metaVelha)
          if (desvio > maiorDesvio) {
            maiorDesvio = desvio
            diaMaiorDesvio = diaG
          }
          var pesoNovo = pesosFinais[diaG]
          if (roundP(toNum(rec.get('peso_dia'))) !== roundP(pesoNovo)) {
            rec.set('peso_dia', pesoNovo)
            mudou = true
          }
          for (var gc = 0; gc < COLS.length; gc++) {
            var campG = COLS[gc].campo
            if (round2(toNum(rec.get(campG))) !== round2(metasNovas[diaG][campG])) {
              rec.set(campG, metasNovas[diaG][campG])
              mudou = true
            }
          }
          if (tmMes > 0 && round2(toNum(rec.get('meta_tm_dia'))) !== round2(tmMes)) {
            rec.set('meta_tm_dia', round2(tmMes))
            mudou = true
          }
          var ticketsNovo = 0
          if (!fechado26[diaG] && tmMes > 0 && metasNovas[diaG][campoDriver] > 0) {
            ticketsNovo = Math.round(metasNovas[diaG][campoDriver] / tmMes)
          }
          if (fechado26[diaG] || tmMes > 0) {
            if (Math.round(toNum(rec.get('meta_tickets_dia'))) !== ticketsNovo) {
              rec.set('meta_tickets_dia', ticketsNovo)
              mudou = true
            }
          }
          // Observação: dia REABERTO limpa o texto de fechado antigo; dia
          // FECHADO pela regra grava o texto validado pelo usuário.
          var obsAtual = String(rec.get('observacao') || '')
          if (fechado26[diaG]) {
            if (obsAtual !== TEXTO_FECHADO_SEM_MOV) {
              rec.set('observacao', TEXTO_FECHADO_SEM_MOV)
              mudou = true
            }
          } else if (!preservado[diaG]) {
            var eraFechadoR =
              obsAtual.indexOf('Domingo (Loja de Rua fechada)') === 0 ||
              obsAtual.indexOf('Feriado') === 0 ||
              obsAtual === TEXTO_FECHADO_SEM_MOV
            if (eraFechadoR && obsAtual !== '') {
              rec.set('observacao', '')
              mudou = true
            }
          }
          if (mudou) diasAlterados++
          if (fechado26[diaG]) listaFechados.push(diaG)
          else if (eraReaberto(rec, obsAtual, preservado[diaG])) listaReabertos.push(diaG)
          if (preservado[diaG]) listaManuais.push(diaG)
          somaDepois += metasNovas[diaG][campoDriver]
        }
        for (var sv = 0; sv < dias.length; sv++) app.save(dias[sv])
        totalProcessados++
        totalDiasAlterados += diasAlterados

        // ---- RELATÓRIO ANTES/DEPOIS por loja×mês ----
        var msg =
          '[0340] ' +
          codigo +
          ' ' +
          COMP +
          ': ANTES soma R$ ' +
          round2(somaAntes).toFixed(2) +
          ' → DEPOIS soma R$ ' +
          round2(somaDepois).toFixed(2) +
          ' = mensal R$ ' +
          round2(mensalDriver).toFixed(2) +
          ' (coluna ' +
          campoDriver +
          ') ✓; ' +
          diasAlterados +
          ' dias alterados; maior desvio R$ ' +
          maiorDesvio.toFixed(2) +
          ' (dia ' +
          diaMaiorDesvio +
          ', peso ' +
          round2(pesoAtualDriver[diaMaiorDesvio] || 0).toFixed(2) +
          '% → ' +
          (pesosFinais[diaMaiorDesvio] || 0).toFixed(2) +
          '%); TM mês ' +
          tmMes +
          ' (' +
          (fonteTm || 'n/d') +
          '); base 2025 ' +
          comp25 +
          ' realizado R$ ' +
          round2(somaReal25).toFixed(2) +
          ' (' +
          nSemPeso +
          ' dias sem par direto em 2025)'
        var partes = []
        for (var pd = 0; pd < dias.length; pd++) {
          var diaPd = parseInt(String(dias[pd].get('dia_mes')), 10)
          if (origemPeso[diaPd]) partes.push(diaPd + '=' + detalheOrigem[diaPd])
        }
        if (partes.length > 0) msg += '; origem dos pesos: ' + partes.join(' | ')
        if (listaReabertos.length > 0)
          msg += '; REABERTOS pelo equivalente 2025: ' + listaReabertos.join(', ')
        if (listaFechados.length > 0)
          msg += '; FECHADOS sem movimento 2025: ' + listaFechados.join(', ')
        if (listaManuais.length > 0) {
          msg += '; EDIÇÃO MANUAL DE META PRESERVADA nos dias: ' + listaManuais.join(', ')
        }
        console.log(msg)
      }
    }

    console.log(
      '[0340] FIM: ' +
        totalProcessados +
        ' loja×competência reconstruídas; ' +
        totalDiasAlterados +
        ' dias alterados; ' +
        totalReabertos +
        ' domingos reabertos pelo equivalente 2025; ' +
        totalFechados +
        ' dias fechados sem movimento; ' +
        totalTmCorrigidos +
        ' TMs corrigidos; ' +
        totalRegraPropria +
        ' com regra própria mantida; ' +
        totalPulados +
        ' puladas (sem metas_mensais ou grade incompleta).',
    )

    function eraReaberto(rec, obsAtual, ehPreservado) {
      if (ehPreservado) return false
      return (
        obsAtual.indexOf('Domingo (Loja de Rua fechada)') === 0 ||
        obsAtual.indexOf('Feriado') === 0 ||
        obsAtual === TEXTO_FECHADO_SEM_MOV
      )
    }
  },
  (app) => {
    // Reversão: não aplicável — reconstrução de dados sob a regra definitiva;
    // reexecutar é seguro (idempotente).
  },
)
