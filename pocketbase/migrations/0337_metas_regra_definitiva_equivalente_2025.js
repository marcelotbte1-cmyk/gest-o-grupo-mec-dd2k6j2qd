/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0337 — RECONSTRUÇÃO TOTAL das metas diárias de 2026 sob a REGRA
 * DEFINITIVA do usuário:
 *
 *   peso_dia = realizado_2025(dia equivalente) ÷ realizado_2025(mês)
 *   meta_X_dia = meta mensal 2026 × peso_dia
 *   resíduo de arredondamento no ÚLTIMO dia aberto (soma = meta mensal,
 *   centavo a centavo)
 *   meta_tickets_dia = round(meta_fat_dia ÷ TM meta do mês); TM do dia = TM
 *   meta do mês
 *
 * Dia equivalente = MESMO DIA DO MÊS em 2025 (decembro tem os mesmos 31 dias e
 * os feriados fixos 25/12 e 01/01 caem no mesmo dia do mês nos dois anos, então
 * "mesmo dia do mês" == "mesma distância a 25/12 e 01/01": um dia a N dias
 * depois do Natal em 2026 herda o peso do dia a N dias depois do Natal em
 * 2025). NUNCA por N-ésima ocorrência do dia da semana — regra antiga das
 * migrações 0237–0260, que deslizava ~1 semana nos feriados fixos (ex.:
 * 28/12/2026 L07 gravava 9,27% de segunda padrão em vez do pós-Natal de
 * 28/12/2025).
 *
 * Escopo: TODAS as lojas × TODAS as competências 2026-01..2026-12 já geradas.
 * Lojas/competências SEM base 2025 própria (L11, CANAIS, …): regra própria
 * vigente (média do realizado próprio dos últimos 3 meses) MANTIDA, com log
 * explícito — sem fallback silencioso.
 *
 * Dia da 2026 sem realizado no equivalente de 2025 (loja fechada, domingo):
 * peso emprestado da MÉDIA dos vizinhos com realizado (±3 dias, mesmo mês de
 * 2025) e registrado no relatório. Dias FECHADOS em 2026 (observacao de
 * feriado/domingo com metas zeradas) permanecem com peso 0 e meta 0 — o peso do
 * equivalente deles sai naturalmente da normalização entre os dias abertos.
 *
 * PRESERVAÇÃO: realizado_* NUNCA é tocado. Dias com edição manual de META
 * (auditoria campo='edicao_manual_dia' com meta/peso alterados) mantêm as metas
 * gravadas — só o peso_dia é reencaixado ao valor da meta preservada — e são
 * listados no relatório. Edições manuais de REALIZADO são preservadas de
 * automaticamente (o migration não escreve nesse campo) e também listadas.
 *
 * CONFERÊNCIA OBRIGATÓRIA (por loja×mês, dentro do migration): soma das metas
 * diárias = meta mensal (centavo a centavo) e round(peso_dia × meta mensal,
 * 2) = meta_X_dia em todos os dias (tolerância de 1 centavo; no dia do resíduo,
 * |resíduo| + 1 centavo). Qualquer falha ABORTA a migração (rollback) — nada é
 * commitado fora da regra.
 *
 * Idempotente: recalcula sempre dos mesmos fontes; segunda execução grava
 * valores idênticos (0 dias alterados). Metas MENSALIS (metas_mensais) intactas.
 * JSVM não aceita objeto em Record.set(): grava campo a campo com set().
 */
migrate(
  (app) => {
    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    // Colunas de meta diária e a fonte mensal de cada uma (null = soma da grade)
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
    var CAMPOS_REAL_SNAP = [
      'realizado_faturamento_dia',
      'realizado_tickets_dia',
      'realizado_tm_dia',
    ]

    function toNum(v) {
      var n = Number(v)
      return isFinite(n) ? n : 0
    }
    function round2(v) {
      return Math.round(v * 100) / 100
    }

    // ---------------------------------------------------------------
    // 1. Mapa de edições manuais (auditoria campo='edicao_manual_dia')
    // ---------------------------------------------------------------
    var manualMeta = {} // id do registro -> true (meta/peso editados à mão)
    var manualReal = {} // id do registro -> true (somente realizado editado à mão)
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
        var mudouReal = false
        try {
          var ant = JSON.parse(String(regsAud[ia].get('valor_anterior') || '{}'))
          var nov = JSON.parse(String(regsAud[ia].get('valor_novo') || '{}'))
          for (var cm = 0; cm < CAMPOS_META_SNAP.length; cm++) {
            if (toNum(ant[CAMPOS_META_SNAP[cm]]) !== toNum(nov[CAMPOS_META_SNAP[cm]]))
              mudouMeta = true
          }
          for (var cr = 0; cr < CAMPOS_REAL_SNAP.length; cr++) {
            if (toNum(ant[CAMPOS_REAL_SNAP[cr]]) !== toNum(nov[CAMPOS_REAL_SNAP[cr]]))
              mudouReal = true
          }
        } catch (eParse) {
          // Snapshot ilegível: assume que tocou realizado (não bloqueia a regra)
          mudouReal = true
        }
        if (mudouMeta) manualMeta[rid] = true
        else if (mudouReal) manualReal[rid] = true
      }
      if (regsAud.length < 500) break
      pagina++
    }
    console.log(
      '[0337] auditoria: ' +
        totalManuais +
        ' edições manuais mapeadas (' +
        Object.keys(manualMeta).length +
        ' de meta/peso, ' +
        Object.keys(manualReal).length +
        ' somente realizado)',
    )

    // ---------------------------------------------------------------
    // 2. Lojas × competências 2026
    // ---------------------------------------------------------------
    var lojas = []
    try {
      lojas = app.findRecordsByFilter('lojas', 'id != ""', 'codigo', 500, 0)
    } catch (_) {}
    if (lojas.length === 0) {
      console.log('[0337] nenhuma loja encontrada. Nada a fazer.')
      return
    }

    var totalProcessados = 0
    var totalRegraPropria = 0
    var totalPulados = 0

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

      // Agrupa por competência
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
        var diasNoMes = new Date(ano, mes, 0).getDate()

        var metaReg = null
        try {
          metaReg = app.findFirstRecordByFilter(
            'metas_mensais',
            "loja_id = '" + lojaId + "' && competencia = '" + COMP + "'",
          )
        } catch (_) {}
        if (!metaReg) {
          console.log('[0337] ' + codigo + ' ' + COMP + ': sem metas_mensais — pulado.')
          totalPulados++
          continue
        }
        if (dias.length !== diasNoMes) {
          console.log(
            '[0337] ' +
              codigo +
              ' ' +
              COMP +
              ': grade incompleta (' +
              dias.length +
              ' de ' +
              diasNoMes +
              ' dias) — pulado, regra própria mantida.',
          )
          totalPulados++
          continue
        }

        // ---- Fonte 2025: realizado real do banco (mesma coleção) ----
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
        var soma25 = 0
        for (var f25 = 0; f25 < recs25.length; f25++) {
          var v25 = toNum(recs25[f25].get('realizado_faturamento_dia'))
          real25[parseInt(String(recs25[f25].get('dia_mes')), 10)] = v25
          soma25 += v25
        }
        if (!(soma25 > 0)) {
          console.log(
            '[0337] ' +
              codigo +
              ' ' +
              COMP +
              ': SEM base 2025 própria (' +
              comp25 +
              ' soma R$ 0,00) — regra própria vigente MANTIDA (média do realizado próprio dos últimos 3 meses), sem fallback.',
          )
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
          var campo = COLS[sc].campo
          var valorMensal = COLS[sc].mensal ? toNum(metaReg.get(COLS[sc].mensal)) : 0
          if (!(valorMensal > 0)) valorMensal = round2(somaGrade[campo])
          mensais[campo] = valorMensal
          if (valorMensal > 0) temMensal = true
        }
        if (!temMensal) {
          console.log('[0337] ' + codigo + ' ' + COMP + ': metas mensais e grade zeradas — pulado.')
          totalPulados++
          continue
        }

        // Coluna-motor (peso e tickets): fat se existir; senão a de maior mensal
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
          console.log('[0337] ' + codigo + ' ' + COMP + ': sem coluna-metro com valor — pulado.')
          totalPulados++
          continue
        }

        // ---- TM meta do mês ----
        var tmMes = toNum(metaReg.get('meta_tm'))
        if (!(tmMes > 0)) {
          for (var st = 0; st < dias.length; st++) {
            var tmDia = toNum(dias[st].get('meta_tm_dia'))
            if (tmDia > 0) {
              tmMes = tmDia
              break
            }
          }
        }

        // ---- Estado atual: fechados em 2026, preservados (edição manual de meta) ----
        var fechado26 = {}
        var preservado = {}
        var somaAntes = 0
        var pesoAtualDriver = {}
        for (var ea = 0; ea < dias.length; ea++) {
          var diaEa = parseInt(String(dias[ea].get('dia_mes')), 10)
          var obs = String(dias[ea].get('observacao') || '')
          var metaDiaEa = 0
          for (var eb = 0; eb < COLS.length; eb++) metaDiaEa += toNum(dias[ea].get(COLS[eb].campo))
          fechado26[diaEa] = obs !== '' && metaDiaEa === 0
          var recId = String(dias[ea].get('id'))
          if (manualMeta[recId]) preservado[diaEa] = true
          somaAntes += toNum(dias[ea].get(campoDriver))
          pesoAtualDriver[diaEa] = toNum(dias[ea].get('peso_dia'))
        }

        // ---- Peso-base de cada dia aberto: realizado do dia equivalente 2025 ----
        var base = {}
        var emprestimos = []
        var nAbertos = 0
        for (var da = 0; da < dias.length; da++) {
          var diaD = parseInt(String(dias[da].get('dia_mes')), 10)
          if (fechado26[diaD]) continue
          nAbertos++
          if (preservado[diaD]) continue
          var r25 = toNum(real25[diaD])
          if (r25 > 0) {
            base[diaD] = r25
            continue
          }
          // Equivalente de 2025 sem realizado (fechado/domingo): média dos
          // vizinhos com realizado, ±3 dias, mesmo mês de 2025.
          var somaViz = 0
          var qtdViz = 0
          for (var dv = -3; dv <= 3; dv++) {
            if (dv === 0) continue
            var diaV = diaD + dv
            if (diaV < 1 || diaV > diasNoMes) continue
            var rv = toNum(real25[diaV])
            if (rv > 0) {
              somaViz += rv
              qtdViz++
            }
          }
          if (qtdViz > 0) {
            base[diaD] = somaViz / qtdViz
            emprestimos.push(diaD)
          } else {
            base[diaD] = 0
            emprestimos.push(diaD)
          }
        }
        if (nAbertos === 0) {
          console.log('[0337] ' + codigo + ' ' + COMP + ': todos os dias fechados — pulado.')
          totalPulados++
          continue
        }

        // ---- Pesos em centésimos de % (soma EXATA de 10000 = 100,00%) ----
        var somaBase = 0
        for (var k1 in base) somaBase += base[k1]
        var units = {}
        var fracs = []
        var somaUnits = 0
        if (somaBase > 0) {
          for (var k2 in base) {
            var bruto = (base[k2] / somaBase) * 10000
            var piso = Math.floor(bruto)
            units[k2] = piso
            somaUnits += piso
            fracs.push({ dia: k2, frac: bruto - piso })
          }
          // Ordena por maior fração (insertion sort — JSVM conservador)
          for (var so = 1; so < fracs.length; so++) {
            var chave = fracs[so]
            var j = so - 1
            while (j >= 0 && fracs[j].frac < chave.frac) {
              fracs[j + 1] = fracs[j]
              j--
            }
            fracs[j + 1] = chave
          }
          var restante = 10000 - somaUnits
          var fi = 0
          while (restante > 0 && fracs.length > 0) {
            units[fracs[fi % fracs.length].dia] += 1
            restante--
            fi++
          }
          while (restante < 0 && fracs.length > 0) {
            var diaMenor = fracs[fracs.length - 1].dia
            if (units[diaMenor] > 0) {
              units[diaMenor] -= 1
              restante++
            } else {
              break
            }
          }
        }

        // ---- Metas diárias por coluna + preservados ----
        var somaANova = {}
        for (var mc = 0; mc < COLS.length; mc++) somaANova[COLS[mc].campo] = 0
        var metasNovas = {} // dia -> { campo: valor }
        for (var mb = 0; mb < dias.length; mb++) {
          var diaM = parseInt(String(dias[mb].get('dia_mes')), 10)
          metasNovas[diaM] = {}
          if (fechado26[diaM]) {
            for (var mf = 0; mf < COLS.length; mf++) metasNovas[diaM][COLS[mf].campo] = 0
            continue
          }
          if (preservado[diaM]) {
            // Mantém as metas gravadas; peso reencaixado à meta preservada
            for (var mg = 0; mg < COLS.length; mg++) {
              metasNovas[diaM][COLS[mg].campo] = round2(toNum(dias[mb].get(COLS[mg].campo)))
            }
            for (var mh = 0; mh < COLS.length; mh++) {
              somaANova[COLS[mh].campo] += metasNovas[diaM][COLS[mh].campo]
            }
            continue
          }
          var u = units[diaM] || 0
          for (var mi = 0; mi < COLS.length; mi++) {
            var camp = COLS[mi].campo
            var val = mensais[camp] > 0 ? round2((mensais[camp] * u) / 10000) : 0
            metasNovas[diaM][camp] = val
            somaANova[camp] += val
          }
        }

        // ---- Último dia aberto NÃO preservado (crava o resíduo) ----
        var idxResiduo = -1
        for (var ur = dias.length - 1; ur >= 0; ur--) {
          var diaUr = parseInt(String(dias[ur].get('dia_mes')), 10)
          if (!fechado26[diaUr] && !preservado[diaUr]) {
            idxResiduo = ur
            break
          }
        }
        var residuoDriver = 0
        var residuoAplicado = {}
        for (var rc = 0; rc < COLS.length; rc++) residuoAplicado[COLS[rc].campo] = 0
        if (idxResiduo >= 0) {
          var diaRes = parseInt(String(dias[idxResiduo].get('dia_mes')), 10)
          for (var rr = 0; rr < COLS.length; rr++) {
            var campR = COLS[rr].campo
            if (!(mensais[campR] > 0)) continue
            var resR = round2(mensais[campR] - somaANova[campR])
            if (resR === 0) continue
            var novoVal = round2(metasNovas[diaRes][campR] + resR)
            if (novoVal < 0) {
              // Resíduo negativo maior que o dia: procura o maior dia aberto
              var diaMaior = -1
              var valMaior = -1
              for (var rn = 0; rn < dias.length; rn++) {
                var diaRn = parseInt(String(dias[rn].get('dia_mes')), 10)
                if (fechado26[diaRn] || preservado[diaRn]) continue
                if (metasNovas[diaRn][campR] > valMaior) {
                  valMaior = metasNovas[diaRn][campR]
                  diaMaior = diaRn
                }
              }
              if (diaMaior < 0 || valMaior + resR < 0) {
                throw new Error(
                  '[0337] ' +
                    codigo +
                    ' ' +
                    COMP +
                    ' ' +
                    campR +
                    ': resíduo ' +
                    resR +
                    ' não cabe em nenhum dia (conferência falhou).',
                )
              }
              metasNovas[diaMaior][campR] = round2(valMaior + resR)
              residuoAplicado[campR] += resR
              if (campR === campoDriver) residuoDriver += resR
            } else {
              metasNovas[diaRes][campR] = novoVal
              residuoAplicado[campR] += resR
              if (campR === campoDriver) residuoDriver += resR
            }
          }
          // Peso do dia do resíduo reencaixado à meta final (coluna-motor)
          units[diaRes] = Math.round((metasNovas[diaRes][campoDriver] * 10000) / mensalDriver)
        }

        // ---- Peso final persistido: reflete o peso efetivamente usado ----
        var pesosFinais = {}
        for (var pw = 0; pw < dias.length; pw++) {
          var diaPw = parseInt(String(dias[pw].get('dia_mes')), 10)
          if (fechado26[diaPw]) {
            pesosFinais[diaPw] = 0
          } else if (preservado[diaPw]) {
            pesosFinais[diaPw] = round2((metasNovas[diaPw][campoDriver] * 100) / mensalDriver)
          } else {
            pesosFinais[diaPw] = round2((units[diaPw] || 0) / 100)
          }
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
            if (metasNovas[diaCd][campC] < 0) {
              erros.push(campC + ' dia ' + diaCd + ' negativo')
            }
            var esperado = round2((pesosFinais[diaCd] * mensais[campC]) / 100)
            var tol = 0.011
            if (preservado[diaCd]) tol = Math.max(0.011, mensais[campC] * 0.02)
            else if (Math.abs(residuoAplicado[campC]) > 0)
              tol = Math.abs(residuoAplicado[campC]) + 0.011
            if (Math.abs(esperado - metasNovas[diaCd][campC]) > tol) {
              erros.push(
                campC +
                  ' dia ' +
                  diaCd +
                  ': peso ' +
                  pesosFinais[diaCd] +
                  '% × mensal ' +
                  mensais[campC] +
                  ' = ' +
                  esperado +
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
            '[0337] CONFERÊNCIA FALHOU para ' + codigo + ' ' + COMP + ' → ' + erros.join(' | '),
          )
        }

        // ---- Gravação campo a campo (metas mensais e realizados intactos) ----
        var diasAlterados = 0
        var maiorDesvio = 0
        var diaMaiorDesvio = 0
        var somaDepois = 0
        var listaManuais = []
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
          if (round2(toNum(rec.get('peso_dia'))) !== round2(pesoNovo)) {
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
          // TM do dia = TM meta do mês; tickets = round(motor ÷ TM)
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
          if (mudou) diasAlterados++
          somaDepois += metasNovas[diaG][campoDriver]
          if (preservado[diaG]) listaManuais.push(diaG)
        }
        for (var sv = 0; sv < dias.length; sv++) app.save(dias[sv])
        totalProcessados++

        // ---- RELATÓRIO ANTES/DEPOIS ----
        var msg =
          '[0337] ' +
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
          pesosFinais[diaMaiorDesvio].toFixed(2) +
          '%); base 2025 ' +
          comp25 +
          ' R$ ' +
          round2(soma25).toFixed(2)
        if (emprestimos.length > 0) {
          msg += '; pesos emprestados dos vizinhos de 2025 nos dias: ' + emprestimos.join(', ')
        }
        if (listaManuais.length > 0) {
          msg += '; EDIÇÃO MANUAL DE META PRESERVADA nos dias: ' + listaManuais.join(', ')
        }
        if (residuoDriver !== 0) {
          msg +=
            '; resíduo de arredondamento R$ ' + residuoDriver.toFixed(2) + ' no último dia aberto'
        }
        console.log(msg)
      }
    }

    console.log(
      '[0337] FIM: ' +
        totalProcessados +
        ' loja×competência reconstruídas pela regra definitiva; ' +
        totalRegraPropria +
        ' com regra própria mantida (sem base 2025); ' +
        totalPulados +
        ' puladas (sem metas_mensais ou grade incompleta).',
    )
  },
  (app) => {
    // Reversão: não aplicável — reconstrução de dados sob a regra definitiva;
    // reexecutar é seguro (idempotente).
  },
)
