migrate(
  (app) => {
    // Corrige idempotentente lançamentos manuais recentes de despesas onde o valor gravado
    // foi multiplicado por 100 devido ao parse com .replace(/\./g, '') sobre strings com ponto decimal
    // (ex: "5085.06" virou 508506, enquanto a parcela gravada manteve 5085.06).
    try {
      const lancamentos = app.findRecordsByFilter(
        'despesas_lancamentos',
        '(origem_importacao = false || origem_importacao = null) && valor > 1000',
        '-created',
        50,
        0,
      )

      for (const lanc of lancamentos) {
        const lancId = lanc.id
        const parcelas = app.findRecordsByFilter(
          'despesas_parcelas',
          `lancamento_id = "${lancId}"`,
          'numero_parcela',
          100,
          0,
        )

        if (parcelas.length === 0) continue

        let somaParcelas = 0
        for (const p of parcelas) {
          somaParcelas += p.getFloat('valor')
        }

        const valorLanc = lanc.getFloat('valor')
        // Se a soma das parcelas bate exatamente com valorLanc / 100 (erro de 100x na gravação do lançamento)
        if (somaParcelas > 0 && Math.abs(valorLanc - somaParcelas * 100) < 0.05) {
          lanc.set('valor', somaParcelas)
          app.save(lanc)
          console.log(`[0154] Corrigido lançamento ${lancId}: ${valorLanc} -> ${somaParcelas}`)
        }
      }
    } catch (err) {
      console.log('[0154] Aviso ao revalidar lançamentos de despesas:', err)
    }
  },
  () => {},
)
