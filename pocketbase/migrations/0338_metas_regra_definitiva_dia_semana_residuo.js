/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0338 — RECONSTRUÇÃO TOTAL das metas diárias de 2026 sob a REGRA
 * DEFINITIVA FINAL do usuário (substitui a versão da 0337, que usava
 * "mesmo dia do mês" — posicional — em vez de "mesmo dia da semana"):
 *
 *   (1) Dia equivalente de 2026 = MESMO DIA DA SEMANA do mesmo mês de 2025,
 *       deslocado pela diferença de calendário. Ex.: 06/12/2026 (domingo)
 *       herda o peso do domingo 07/12/2025, NUNCA do sábado 06/12/2025 —
 *       cada dia da semana tem perfil de vendas próprio.
 *
 *   (2) ANCORAGEM de feriados fixos (janela 15/12 → 10/01): um dia a N dias
 *       de 25/12 (ou de 01/01) herda o dia a N dias de 25/12/01-01 de 2025,
 *       mantendo o mesmo dia da semana quando possível — o pico pré-Natal
 *       nunca vaza para a semana pós-Natal.
 *
 *   (3) Dia de 2026 SEM par em 2025 (deslize de 1-2 dias do calendário):
 *       peso = MÉDIA das 3 ÚLTIMAS ocorrências daquele mesmo dia da semana
 *       no mês de 2025.
 *
 *   (4) RESÍDUO: o que sobrar/faltar para a soma das metas diárias cravar a
 *       meta mensal é DIVIDIDO pelo número de dias do mês e somado IGUAL em
 *       TODOS os dias (nunca concentrado num único dia). Soma final 01→31 =
 *       meta mensal centavo a centavo.
 *
 *   (5) peso_dia persistido = peso efetivamente usado; tickets =
 *       round(meta_fat_dia ÷ TM meta do mês); TM do dia = TM meta do mês.
 *
 * Mesmo algoritmo de src/shared/metas-regra-definitiva.ts (fonte única no app);
 * espelhado aqui porque o JSVM não importá-lo.
 *
 * PRESERVAÇÃO: realizado_* NUNCA é tocado. Dias com edição manual de META
 * (auditoria campo='edicao_manual_dia' com meta/peso alterados) mantêm as
 * metas gravadas e entram no rateio do resíduo como peso FIXO. Edições
 * manuais de REALIZADO também são listadas. Dias FECHADOS em 2026 (observacao
 * com metas zeradas) ficam com peso 0 e meta 0.
 *
 * CONFERÊNCIA OBRIGATÓRIA (por loja×mês): soma = meta mensal centavo a
 * centavo em TODAS as colunas. A meta do dia é a FONTE e o peso_dia é
 * derivado DE VOLTA dela (meta_driver ÷ mensal_driver, 8 casas), então a
 * coluna-motor confere peso×mensal com tolerância de meio centavo; as
 * demais colunas têm arredondamento por dia e resíduo em centavos
 * independentes (regra: resíduo rateado IGUAL entre os dias), então
 * conferem com tolerância de 3 centavos. Dias com edição manual de meta
 * preservada não conferem peso×mensal nas colunas não-motor (o valor
 * manual pode divergir do rateio por definição). Falha ABORTA
 * (rollback) — nada é commitado fora da regra.
 *
 * Idempotente: recalcula sempre dos mesmos fontes; segunda execução grava
 * valores idênticos (0 dias alterados). Metas MENSALIS (metas_mensais)
 * intactas. L11 e lojas SEM base 2025 própria: regra própria vigente mantida
 * (média do realizado próprio dos últimos 3 meses), com log explícito — sem
 * fallback silencioso.
 */
migrate(
  (app) => {
    // -----------------------------------------------------------------
    // REGRA DEFINITIVA — fonte única do algoritmo (espelho de
    // src/shared/metas-regra-definitiva.ts). Colunas de meta diária e a
    // fonte mensal de cada uma (null = soma atual da grade).
    // -----------------------------------------------------------------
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

    var NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    function toNum(v) {
      var n = Number(v)
      return isFinite(n) ? n : 0
    }
    function round2(v) {
      return Math.round(v * 100) / 100
    }
    function round4(v) {
      return Math.round(v * 10000) / 10000
    }
    // 8 casas: com 4 casas o erro do peso (0,00005%) contra metas mensais
    // grandes (ex. R$ 1,5 mi) chega a R$ 0,75 e derruba a conferência
    // obrigatória (tol 0,02). Com 8 casas o erro fica < R$ 0,001 em qualquer
    // meta do grupo.
    function roundP(v) {
      return Math.round(v * 100000000) / 100000000
    }

    // ---------------------------------------------------------------
    // Mapa de edições manuais (auditoria campo='edicao_manual_dia'):
    // distinguir edição de META/peso (preservada pela reconstrução) de
    // edição somente de REALIZADO (nunca tocada de qualquer forma).
    // ---------------------------------------------------------------
    var manualMeta = {}
    var manualReal = {}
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
      '[0338] auditoria: ' +
        totalManuais +
        ' edições manuais mapeadas (' +
        Object.keys(manualMeta).length +
        ' de meta/peso, ' +
        Object.keys(manualReal).length +
        ' somente realizado)',
    )

    // Dia da semana JS: 0=Dom..6=Sáb; NOME_DIA_SEMANA_JS no app usa ordem
    // Domingo..Sábado, igual à coluna dia_semana da grade.
    function diaSemanaDe(ano, mes, dia) {
      return new Date(ano, mes - 1, dia).getDay()
    }

    // Distância em DIAS ao feriado fixo mais próximo (25/12 ou 01/01),
    // com SINAL: negativo = ANTES do feriado, positivo = DEPOIS. 0 = é o
    // próprio feriado. Fora da janela de ancoragem (15/12 → 10/01) = null.
    // A janela atravessa o ano: 15-31/12 ancoram em 25/12; 01-10/01 de 2026
    // ancoram em 01/01/2026 (e o par de 2025 em 01/01/2025).
    function distanciaFeriadoFixo(ano, mes, dia) {
      if (mes === 12 && dia >= 15 && dia <= 31) return dia - 25
      if (mes === 1 && dia >= 1 && dia <= 10) return dia - 1
      return null
    }

    /**
     * Passo 1 da regra: dia equivalente de 2025 (dia do mês, exato).
     * Retorna {mes25, dia25} ou null se impossível (dia sem par no mês de
     * 2025, ex. 30/02 → 30/02).
     */
    function parExato(ano26, mes, dia26, diasNoMes25) {
      if (dia26 <= diasNoMes25) return { mes25: mes, dia25: dia26 }
      return null
    }

    /**
     * Passo 2 da regra: dia equivalente de 2025 pela MESMA distância
     * assinada ao feriado fixo (ancoragem). dia = {mes, dia} de 2026.
     * Ex.: 28/12/2026 (dist +3 de 25/12) → 28/12/2025 (dist +3 de 25/12).
     */
    function parAncorado(ano26, mes, dia26) {
      var d26 = distanciaFeriadoFixo(ano26, mes, dia26)
      if (d26 === null) return null
      if (mes === 12) return { mes25: 12, dia25: 25 + d26 } // d26 ∈ [-10, +6]
      return { mes25: 1, dia25: 1 + d26 } // d26 ∈ [0, +9] em janeiro
    }

    // ---------------------------------------------------------------
    // Loop principal
    // ---------------------------------------------------------------
    var lojas = []
    try {
      lojas = app.findRecordsByFilter('lojas', 'id != ""', 'codigo', 500, 0)
    } catch (_) {}
    if (lojas.length === 0) {
      console.log('[0338] nenhuma loja encontrada. Nada a fazer.')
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
          console.log('[0338] ' + codigo + ' ' + COMP + ': sem metas_mensais — pulado.')
          totalPulados++
          continue
        }
        if (dias.length !== diasNoMes26) {
          console.log(
            '[0338] ' +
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
            '[0338] ' +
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
          var campoS = COLS[sc].campo
          var valorMensal = COLS[sc].mensal ? toNum(metaReg.get(COLS[sc].mensal)) : 0
          if (!(valorMensal > 0)) valorMensal = round2(somaGrade[campoS])
          mensais[campoS] = valorMensal
          if (valorMensal > 0) temMensal = true
        }
        if (!temMensal) {
          console.log('[0338] ' + codigo + ' ' + COMP + ': metas mensais e grade zeradas — pulado.')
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
          console.log('[0338] ' + codigo + ' ' + COMP + ': sem coluna-motor com valor — pulado.')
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

        // ---- Estado atual: fechados 2026, preservados (edição manual de meta) ----
        var fechado26 = {}
        var preservado = {}
        var somaAntes = 0
        var pesoAtualDriver = {}
        for (var ea = 0; ea < dias.length; ea++) {
          var diaEa = parseInt(String(dias[ea].get('dia_mes')), 10)
          var obsEa = String(dias[ea].get('observacao') || '')
          var metaDiaEa = 0
          for (var eb = 0; eb < COLS.length; eb++) metaDiaEa += toNum(dias[ea].get(COLS[eb].campo))
          fechado26[diaEa] = obsEa !== '' && metaDiaEa === 0
          var recIdEa = String(dias[ea].get('id'))
          if (manualMeta[recIdEa]) preservado[diaEa] = true
          somaAntes += toNum(dias[ea].get(campoDriver))
          pesoAtualDriver[diaEa] = toNum(dias[ea].get('peso_dia'))
        }

        // =============================================================
        // REGRA DEFINITIVA — passo por dia
        // =============================================================
        // Peso-BRUTO de cada dia aberto NÃO preservado (proporções). A
        // normalização para "soma de pesos = 100%" é feita depois, para que
        // o resíduo fique 100% na etapa (4).
        var pesoBruto = {} // dia -> peso bruto
        var origemPeso = {} // dia -> 'exato' | 'ancorado' | 'media3' | 'vizinhos'
        var detalheOrigem = {}
        var nAbertos = 0
        var nSemPeso = 0
        var listaEmprestimos = []

        for (var da = 0; da < dias.length; da++) {
          var diaD = parseInt(String(dias[da].get('dia_mes')), 10)
          if (fechado26[diaD]) continue
          if (preservado[diaD]) continue
          nAbertos++

          var dsw26 = diaSemanaDe(ano, mes, diaD)

          // --- (1) par exato mesmo dia do mês ---
          var parEx = parExato(ano, mes, diaD, diasNoMes25)
          if (
            parEx &&
            toNum(real25[parEx.dia25]) > 0 &&
            diaSemanaDe(2025, mes, parEx.dia25) === dsw26
          ) {
            pesoBruto[diaD] = toNum(real25[parEx.dia25])
            origemPeso[diaD] = 'exato'
            detalheOrigem[diaD] = parEx.dia25 + '/' + mes
            continue
          }

          // --- (2) ancoragem por feriado fixo (janela 15/12 → 10/01) ---
          var parAn = parAncorado(ano, mes, diaD)
          if (parAn && toNum(real25[parAn.dia25]) > 0) {
            pesoBruto[diaD] = toNum(real25[parAn.dia25])
            origemPeso[diaD] = 'ancorado'
            detalheOrigem[diaD] = parAn.dia25 + '/' + parAn.mes25 + ' (feriado)'
            continue
          }

          // --- (1b) mesmo dia da semana, deslize de 1-2 dias ---
          var parSem = null
          for (var ds = 1; ds <= 2 && !parSem; ds++) {
            var candMais = diaD + ds
            var candMenos = diaD - ds
            if (
              candMais <= diasNoMes25 &&
              diaSemanaDe(2025, mes, candMais) === dsw26 &&
              toNum(real25[candMais]) > 0
            )
              parSem = candMais
            else if (
              candMenos >= 1 &&
              diaSemanaDe(2025, mes, candMenos) === dsw26 &&
              toNum(real25[candMenos]) > 0
            )
              parSem = candMenos
          }
          if (parSem) {
            pesoBruto[diaD] = toNum(real25[parSem])
            origemPeso[diaD] = 'mesmo-dia-semana'
            detalheOrigem[diaD] = parSem + '/' + mes + ' (mesmo dia sem., deslize)'
            continue
          }

          // --- (3) MÉDIA das 3 ÚLTIMAS ocorrências do mesmo dia da semana ---
          var ocorrencias = []
          for (var dm = diasNoMes25; dm >= 1 && ocorrencias.length < 3; dm--) {
            if (diaSemanaDe(2025, mes, dm) === dsw26 && toNum(real25[dm]) > 0) ocorrencias.push(dm)
          }
          if (ocorrencias.length > 0) {
            var soma3 = 0
            for (var oc = 0; oc < ocorrencias.length; oc++) soma3 += toNum(real25[ocorrencias[oc]])
            pesoBruto[diaD] = soma3 / ocorrencias.length
            origemPeso[diaD] = 'media3'
            detalheOrigem[diaD] =
              'média 3 últimas ' + NOMES[dsw26] + ' (' + ocorrencias.join(', ') + ')'
            continue
          }

          // --- sem base: vizinhos com base em 2025 (±3 dias, mesmo mês) ---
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
            pesoBruto[diaD] = somaViz / qtdViz
            origemPeso[diaD] = 'vizinhos'
            detalheOrigem[diaD] = 'média de ' + qtdViz + ' vizinhos de 2025'
          } else {
            pesoBruto[diaD] = 0
            origemPeso[diaD] = 'sem-base'
            detalheOrigem[diaD] = 'SEM base 2025'
          }
          listaEmprestimos.push(diaD)
          nSemPeso++
        }

        if (nAbertos === 0) {
          console.log('[0338] ' + codigo + ' ' + COMP + ': todos os dias fechados — pulado.')
          totalPulados++
          continue
        }

        // Soma dos pesos brutos (normalização implícita — o rateio abaixo
        // distribui a meta mensal proporcionalmente aos pesos brutos e o
        // RESÍDUO (etapa 4) crava a soma = meta mensal).
        var somaBrutos = 0
        for (var k1 in pesoBruto) somaBrutos += pesoBruto[k1]

        // ---- Metas diárias por coluna (proporção bruta) + preservados ----
        var somaProvisoria = {}
        for (var mc = 0; mc < COLS.length; mc++) somaProvisoria[COLS[mc].campo] = 0
        var metasNovas = {} // dia -> { campo: valor }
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

        // ---- (4) RESÍDUO dividido IGUALMENTE entre os dias abertos NÃO preservados ----
        var residuoAplicado = {}
        for (var rc = 0; rc < COLS.length; rc++) residuoAplicado[COLS[rc].campo] = 0
        for (var rr = 0; rr < COLS.length; rr++) {
          var campR = COLS[rr].campo
          if (!(mensais[campR] > 0)) continue
          var resR = round2(mensais[campR] - round2(somaProvisoria[campR]))
          if (resR === 0) continue
          var parte = resR / nAbertos // centavos fracionários por dia
          // Distribui centavo a centavo: floor + resto nos primeiros dias
          var centavos = Math.round(resR * 100)
          var parteCent = Math.trunc(centavos / nAbertos)
          var resto = centavos - parteCent * nAbertos
          var sinal = resR < 0 ? -1 : 1
          var parteAbs = Math.abs(parteCent) * sinal
          var restantes = Math.abs(resto)
          for (var dr = 0; dr < dias.length && restantes >= 0; dr++) {
            var diaR = parseInt(String(dias[dr].get('dia_mes')), 10)
            if (fechado26[diaR] || preservado[diaR]) continue
            var incremento = parteAbs
            if (restantes > 0) incremento += sinal * 0.01
            metasNovas[diaR][campR] = round2(metasNovas[diaR][campR] + incremento)
            residuoAplicado[campR] += incremento
            restantes--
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
            if (metasNovas[diaCd][campC] < 0) {
              erros.push(campC + ' dia ' + diaCd + ' negativo')
            }
            if (preservado[diaCd] && campC !== campoDriver) continue
            var esperadoC = round2((pesosFinais[diaCd] * mensais[campC]) / 100)
            // Coluna-motor: peso derivado da própria meta → erro só do
            // roundP de 8 casas (< R$ 0,001). Demais colunas: arredondamento
            // por dia + resíduo em centavos independentes → até 2 centavos
            // (0,03 cobre a borda de ponto flutuante).
            var tolC = campC === campoDriver ? 0.006 : 0.03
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
            '[0338] CONFERÊNCIA FALHOU para ' + codigo + ' ' + COMP + ' → ' + erros.join(' | '),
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
          else if (fechado26[diaG]) {
            // fechado: nada
          }
        }
        for (var sv = 0; sv < dias.length; sv++) app.save(dias[sv])
        totalProcessados++

        // ---- RELATÓRIO ANTES/DEPOIS por loja×mês ----
        var msg =
          '[0338] ' +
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
          '%); base 2025 ' +
          comp25 +
          ' R$ ' +
          round2(soma25).toFixed(2) +
          ' (' +
          nSemPeso +
          ' dias sem par direto em 2025)'
        var partes = []
        for (var pd = 0; pd < dias.length; pd++) {
          var diaPd = parseInt(String(dias[pd].get('dia_mes')), 10)
          if (origemPeso[diaPd]) partes.push(diaPd + '=' + detalheOrigem[diaPd])
        }
        if (partes.length > 0) msg += '; origem dos pesos: ' + partes.join(' | ')
        if (listaManuais.length > 0) {
          msg += '; EDIÇÃO MANUAL DE META PRESERVADA nos dias: ' + listaManuais.join(', ')
        }
        console.log(msg)
      }
    }

    console.log(
      '[0338] FIM: ' +
        totalProcessados +
        ' loja×competência reconstruídas pela regra definitiva (dia da semana + ancoragem feriados + resíduo rateado); ' +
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
