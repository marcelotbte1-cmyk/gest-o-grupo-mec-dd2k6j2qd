/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0246 — RETOQUE: meta_pe_dia do dia 30/11/2026 da L09, resíduo sobrevivente.
 *
 * Registro id 5ntxfsutv717bd3 (loja xb80vxbsmju7dfe = L09, competencia 2026-11,
 * dia_mes = 30) ficou com meta_pe_dia = -222300 — a coluna PE ficou para trás
 * na correção anti-negativo 0244/0245 para esta loja.
 *
 * Regra do sistema (metas.ts, gerarDistribuicaoDiaria): nas lojas de perfil
 * Havaianas/Under Down (L09 incluída) a meta PE mensal é rateada pelos dias
 * pelo peso_dia, e o ÚLTIMO DIA COM VENDA fecha o somatório exatamente na
 * meta PE mensal (resíduo de arredondamento em centavos, jamais negativo).
 *
 * Cálculo da base (reconstruído da grade): meta PE mensal efetiva de nov/2026
 * da L09 = soma dos dias 1..29 + rateio do dia 30 pelo peso_dia (2.8541%,
 * mesma base que fecha as colunas meta_1_dia/meta_faturamento_dia deste dia).
 * Idempotente: refaz o cálculo, compara e só grava se o valor divergir ou for
 * negativo; nunca grava negativo (salvaguarda anti-negativo).
 *
 * Idempotente para TODAS as lojas/competências: qualquer outro registro ainda
 * com meta_pe_dia negativo recebe round(meta_1_dia * 0.95, 2) (regra PE = 95%
 * da Meta 1, migração 0073) quando meta_1_dia > 0; sem base positiva → 0.
 */
migrate(
  (app) => {
    const db = app.db()
    const LOJA_L09 = 'xb80vxbsmju7dfe'
    const COMP = '2026-11'

    const arred2 = (v) => Math.round(v * 100) / 100

    // 1) RETOQUE PRINCIPAL — L09, 2026-11, dia 30: resíduo correto da coluna PE.
    let alvo = null
    try {
      alvo = app.findFirstRecordByFilter(
        'metas_distribuicao_diaria',
        `loja_id = '${LOJA_L09}' && competencia = '${COMP}' && dia_mes = 30`,
      )
    } catch (_) {}

    if (alvo) {
      const pesoDia = Number(alvo.get('peso_dia')) || 0
      const meta1Dia = Number(alvo.get('meta_1_dia')) || 0
      let metaPeMensalBase = 0

      // Base reconstruída a partir da própria grade: soma dias 1..29 + rateio do dia 30
      try {
        const dias = app.findRecordsByFilter(
          'metas_distribuicao_diaria',
          `loja_id = '${LOJA_L09}' && competencia = '${COMP}' && dia_mes <= 29`,
          'dia_mes',
          50,
          0,
        )
        let soma1a29 = 0
        for (let i = 0; i < dias.length; i++) {
          soma1a29 += Number(dias[i].get('meta_1_dia')) || 0
        }
        const rateioDia30 = pesoDia > 0 ? arred2((soma1a29 / (100 - pesoDia)) * pesoDia) : 0
        metaPeMensalBase = arred2(soma1a29 + rateioDia30)
      } catch (e) {
        console.log('[0246] erro ao reconstruir base PE mensal da L09: ' + e)
      }

      // Fallback: meta PE mensal = 95% da Meta 1 mensal da loja (regra PE = 95%)
      if (!(metaPeMensalBase > 0)) {
        try {
          const mensal = app.findFirstRecordByFilter(
            'metas_mensais',
            `loja_id = '${LOJA_L09}' && competencia = '${COMP}'`,
          )
          if (mensal) {
            const meta1Mensal = Number(mensal.get('meta_1')) || 0
            metaPeMensalBase = meta1Mensal > 0 ? arred2(meta1Mensal * 0.95) : 0
          }
        } catch (_) {}
      }

      let novoValor = 0
      let motivo = ''
      if (metaPeMensalBase > 0) {
        // Resíduo correto = meta PE mensal − soma dos dias 1..29
        let soma1a29Pe = 0
        try {
          const diasPe = app.findRecordsByFilter(
            'metas_distribuicao_diaria',
            `loja_id = '${LOJA_L09}' && competencia = '${COMP}' && dia_mes <= 29`,
            'dia_mes',
            50,
            0,
          )
          for (let i = 0; i < diasPe.length; i++) {
            soma1a29Pe += Number(diasPe[i].get('meta_pe_dia')) || 0
          }
        } catch (_) {}
        const residuo = arred2(metaPeMensalBase - soma1a29Pe)
        if (residuo >= 0) {
          novoValor = residuo
          motivo = 'residuo correto (mensal reconstruida − soma dias 1..29)'
        } else {
          // Salvaguarda anti-negativo: refaz a base pelo rateio do peso do dia 30
          const rateioPeso = pesoDia > 0 ? arred2(metaPeMensalBase * (pesoDia / 100)) : 0
          novoValor = rateioPeso > 0 ? rateioPeso : 0
          motivo = 'residuo negativo — base refeita pelo rateio do peso_dia (anti-negativo)'
        }
      } else if (meta1Dia > 0) {
        // Sem base mensal reconstruível: regra PE = 95% da Meta 1 do dia
        novoValor = arred2(meta1Dia * 0.95)
        motivo = 'fallback PE = 95% da meta_1_dia'
      } else {
        novoValor = 0
        motivo = 'sem base positiva — gravado 0 (anti-negativo)'
      }

      // Salvaguarda final: nunca gravar negativo
      if (novoValor < 0) {
        novoValor = 0
        motivo = 'salvaguarda final anti-negativo — gravado 0'
      }

      const valorAtual = Number(alvo.get('meta_pe_dia')) || 0
      console.log(
        '[0246] L09 2026-11 dia 30: base PE mensal reconstruida=' +
          metaPeMensalBase +
          '; valor atual=' +
          valorAtual +
          '; novo valor=' +
          novoValor +
          '; motivo=' +
          motivo,
      )

      if (valorAtual < 0 || Math.abs(valorAtual - novoValor) > 0.01) {
        alvo.set('meta_pe_dia', novoValor)
        app.save(alvo)
        console.log('[0246] L09 dia 30 gravado: meta_pe_dia=' + novoValor)
      } else {
        console.log('[0246] L09 dia 30 já correto, nada gravado')
      }
    } else {
      console.log('[0246] registro L09 2026-11 dia 30 não encontrado — nada a fazer')
    }

    // 2) VARREDURA DE SEGURANÇA — nenhuma meta_pe_dia negativa em qualquer loja/competência.
    const COLS = [
      'meta_faturamento_dia',
      'meta_mec_dia',
      'meta_cacau_dia',
      'meta_pe_dia',
      'meta_1_dia',
      'meta_2_dia',
      'meta_3_dia',
    ]
    const negCond = COLS.map((c) => `${c} < 0`).join(' OR ')
    let ids = []
    try {
      const res = db.newQuery(`SELECT id FROM metas_distribuicao_diaria WHERE ${negCond}`).all()
      for (let i = 0; i < res.length; i++) ids.push(res[i].get('id'))
    } catch (e) {
      console.log('[0246] erro ao varrer negativos: ' + e)
      return
    }

    console.log('[0246] registros restantes com meta_*_dia negativo: ' + ids.length)

    let corrigidos = 0
    for (let i = 0; i < ids.length; i++) {
      let rec = null
      try {
        rec = app.findRecordById('metas_distribuicao_diaria', ids[i])
      } catch (_) {
        continue
      }
      const antes = []
      for (let k = 0; k < COLS.length; k++) {
        const campo = COLS[k]
        const v = Number(rec.get(campo)) || 0
        if (!(v < 0)) continue
        antes.push(campo + '=' + v)
        if (campo === 'meta_pe_dia') {
          const m1 = Number(rec.get('meta_1_dia')) || 0
          rec.set(campo, m1 > 0 ? arred2(m1 * 0.95) : 0)
        } else {
          rec.set(campo, 0)
        }
      }
      if (antes.length > 0) {
        app.save(rec)
        corrigidos++
        console.log('[0246] corrigido id=' + ids[i] + ': ' + antes.join('; '))
      }
    }

    console.log('[0246] registros adicionais corrigidos na varredura: ' + corrigidos)
  },
  (app) => {
    // Reversão: não aplicável — correção de dados idempotente.
  },
)
