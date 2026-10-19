/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Backfill idempotente: marcar origem_importacao = true em todos os lançamentos
    // e parcelas históricos de importação que ainda estavam como false/null
    try {
      const lancs = app.findRecordsByFilter(
        'despesas_lancamentos',
        'origem_importacao = false || origem_importacao = null',
        'id',
        50000,
        0,
      )
      for (let i = 0; i < lancs.length; i++) {
        const l = lancs[i]
        const obs = (l.getString('observacao') || '').toLowerCase()
        const criador = (l.getString('criado_por_nome') || '').toLowerCase()
        const forn = (l.getString('fornecedor_nome') || '').toLowerCase()
        const ehImportado =
          obs.includes('importado') ||
          obs.includes('boleto') ||
          obs.includes('despesas -') ||
          obs.includes('boletos -') ||
          obs.includes('competência') ||
          obs.includes('competencia') ||
          criador.includes('importador') ||
          forn.includes('linda de morrer')
        if (ehImportado) {
          try {
            l.set('origem_importacao', true)
            app.save(l)
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (errL) {
      console.log(
        '[migration 0149] Erro ao marcar origem_importacao em despesas_lancamentos:',
        errL,
      )
    }

    try {
      const parcs = app.findRecordsByFilter(
        'despesas_parcelas',
        'origem_importacao = false || origem_importacao = null',
        'id',
        50000,
        0,
      )
      for (let i = 0; i < parcs.length; i++) {
        const p = parcs[i]
        const obs = (p.getString('observacao') || '').toLowerCase()
        const criador = (p.getString('pago_por_nome') || '').toLowerCase()
        const forn = (p.getString('fornecedor_nome') || '').toLowerCase()
        const ehImportado =
          obs.includes('importado') ||
          obs.includes('boleto') ||
          obs.includes('despesas -') ||
          obs.includes('boletos -') ||
          obs.includes('competência') ||
          obs.includes('competencia') ||
          criador.includes('importador') ||
          forn.includes('linda de morrer')
        if (ehImportado) {
          try {
            p.set('origem_importacao', true)
            app.save(p)
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (errP) {
      console.log('[migration 0149] Erro ao marcar origem_importacao em despesas_parcelas:', errP)
    }

    // 2. Remoção cirúrgica de duplicatas históricas conhecidas em BOLETOS - L3 (loja krnegjs5pl95f3u)
    // Registro antigo "Linda de Morrer" R$ 1.742 e valor suspeito R$ 8,00
    try {
      const lancsL3Linda = app.findRecordsByFilter(
        'despesas_lancamentos',
        "(fornecedor_nome ~ 'Linda' || fornecedor_nome ~ 'LINDA' || observacao ~ 'Linda' || observacao ~ 'LINDA') && valor = 1742",
        '-created',
        50,
        0,
      )
      // Se houver mais de 1 registro de Linda de Morrer 1742, mantém o mais novo e remove os duplicados antigos
      if (lancsL3Linda.length > 1) {
        for (let i = 1; i < lancsL3Linda.length; i++) {
          const lDup = lancsL3Linda[i]
          try {
            // Remove parcelas associadas
            const parcsDup = app.findRecordsByFilter(
              'despesas_parcelas',
              `lancamento_id = '${lDup.id}'`,
              'id',
              50,
              0,
            )
            for (let j = 0; j < parcsDup.length; j++) {
              app.delete(parcsDup[j])
            }
            app.delete(lDup)
          } catch (eDelDup) {
            console.log('[migration 0149] Aviso ao remover duplicata Linda de Morrer:', eDelDup)
          }
        }
      }

      // Remover lançamento residual suspeito de R$ 8,00 se for de origem importada em L3
      const lancsL3Suspeito8 = app.findRecordsByFilter(
        'despesas_lancamentos',
        "valor = 8 && (observacao ~ 'Boleto' || observacao ~ 'boleto' || observacao ~ 'BOLETO' || origem_importacao = true)",
        'id',
        50,
        0,
      )
      for (let i = 0; i < lancsL3Suspeito8.length; i++) {
        const l8 = lancsL3Suspeito8[i]
        try {
          const parcs8 = app.findRecordsByFilter(
            'despesas_parcelas',
            `lancamento_id = '${l8.id}'`,
            'id',
            50,
            0,
          )
          for (let j = 0; j < parcs8.length; j++) {
            app.delete(parcs8[j])
          }
          app.delete(l8)
        } catch (eDel8) {
          /* ignore */
        }
      }
    } catch (errLinda) {
      console.log('[migration 0149] Erro na limpeza de duplicatas Linda de Morrer:', errLinda)
    }
  },
  () => {
    // down migration: noop
  },
)
