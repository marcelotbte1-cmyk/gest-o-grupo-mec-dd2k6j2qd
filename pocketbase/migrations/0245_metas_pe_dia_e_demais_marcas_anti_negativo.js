/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0245 — CORRETIVA: varredura completa de meta_*_dia NEGATIVO.
 *
 * A migração 0244 cobriu o último dia aberto de cada loja/competência, mas
 * processou somente registros quando a meta mensal existia e era positiva
 * (metas_mensais.meta_*), deixando de fora a coluna meta_pe_dia, cuja base
 * mensal não vem de metas_mensais (regra do sistema: meta_pe_dia = 95% da
 * meta_1 nas lojas Under Down/Havaianas — migração 0073; LAYOUT_B do
 * importador grava meta_pe_dia = meta_1_dia * 0.95; LAYOUT_A/C gravam 0).
 *
 * Este passo varre TODOS os registros de metas_distribuicao_diaria (qualquer
 * loja, competência e dia) e corrige qualquer valor negativo:
 *   - meta_pe_dia negativo  → 0 (se meta_1_dia <= 0) ou round(meta_1_dia * 0.95, 2);
 *   - outro meta_X_dia negativo → 0 se a respectiva meta mensal da loja na
 *     competência não existir ou for <= 0; caso exista, recompõe pelo rateio
 *     do peso_dia sobre a meta mensal (nunca negativo).
 *
 * Nenhum dia positivo é alterado; metas mensais e pesos ficam intactos.
 * Idempotente: em nova execução sem negativos, zero correções.
 */
migrate(
  (app) => {
    const db = app.db()
    const COLS = [
      'meta_faturamento_dia',
      'meta_mec_dia',
      'meta_cacau_dia',
      'meta_pe_dia',
      'meta_1_dia',
      'meta_2_dia',
      'meta_3_dia',
    ]

    // Mapeamento coluna diária → coluna mensal em metas_mensais
    const COL_MENSAL = {
      meta_faturamento_dia: 'meta_1',
      meta_mec_dia: 'meta_mec',
      meta_cacau_dia: 'meta_cacau',
      meta_1_dia: 'meta_1',
      meta_2_dia: 'meta_2',
      meta_3_dia: 'meta_3',
    }

    // 1) Localiza registros com QUALQUER meta_*_dia negativo
    const negCond = COLS.map((c) => `${c} < 0`).join(' OR ')
    const ids = []
    try {
      const res = db.newQuery(`SELECT id FROM metas_distribuicao_diaria WHERE ${negCond}`).all()
      for (let i = 0; i < res.length; i++) ids.push(res[i].get('id'))
    } catch (e) {
      console.log('[0245] erro ao localizar negativos: ' + e)
      return
    }

    console.log('[0245] registros com meta_*_dia negativo: ' + ids.length)

    let corrigidos = 0
    for (let i = 0; i < ids.length; i++) {
      let rec = null
      try {
        rec = app.findRecordById('metas_distribuicao_diaria', ids[i])
      } catch (_) {
        continue
      }

      const lojaId = String(rec.get('loja_id') || '')
      const comp = String(rec.get('competencia') || '')
      const pesoDia = Number(rec.get('peso_dia')) || 0
      const m1 = Number(rec.get('meta_1_dia')) || 0
      let alterou = false
      const antes = []

      // Metas mensais da loja/competência (podem não existir)
      let metaMensal = null
      try {
        metaMensal = app.findFirstRecordByFilter(
          'metas_mensais',
          `loja_id = '${lojaId}' && competencia = '${comp}'`,
        )
      } catch (_) {}

      const mensais = {}
      if (metaMensal) {
        for (const c in COL_MENSAL) {
          mensais[c] = Number(metaMensal.get(COL_MENSAL[c])) || 0
        }
      }

      for (let k = 0; k < COLS.length; k++) {
        const campo = COLS[k]
        const v = Number(rec.get(campo)) || 0
        if (!(v < 0)) continue

        antes.push(campo + '=' + v)

        if (campo === 'meta_pe_dia') {
          // Regra do sistema: PE = 95% da meta_1 do dia; sem base → 0
          const novo = m1 > 0 ? Math.round(m1 * 0.95 * 100) / 100 : 0
          rec.set(campo, novo)
        } else {
          const mensal = mensais[campo] || 0
          let novo = 0
          if (mensal > 0) {
            // Recompõe pelo rateio do peso_dia sobre a meta mensal
            if (pesoDia > 0) {
              novo = Math.round(mensal * (pesoDia / 100) * 100) / 100
            } else {
              // Sem peso: média entre os dias abertos da competência
              let somaPesos = 0
              let qtd = 0
              try {
                const colegas = app.findRecordsByFilter(
                  'metas_distribuicao_diaria',
                  `loja_id = '${lojaId}' && competencia = '${comp}'`,
                  'dia_mes',
                  50,
                  0,
                )
                for (let p = 0; p < colegas.length; p++) {
                  const pw = Number(colegas[p].get('peso_dia')) || 0
                  if (pw > 0) {
                    somaPesos += pw
                    qtd++
                  }
                }
              } catch (_) {}
              novo = qtd > 0 && somaPesos > 0 ? Math.round((mensal / somaPesos) * 100) / 100 : 0
            }
          }
          if (!(novo > 0)) novo = 0
          rec.set(campo, novo)
        }
        alterou = true
      }

      if (alterou) {
        app.save(rec)
        corrigidos++
        console.log('[0245] corrigido id=' + ids[i] + ' (' + comp + '): ' + antes.join('; '))
      }
    }

    console.log('[0245] registros corrigidos: ' + corrigidos)
  },
  (app) => {
    // Reversão: não aplicável — correção de dados.
  },
)
