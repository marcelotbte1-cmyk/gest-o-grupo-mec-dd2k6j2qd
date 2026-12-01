/// <reference path="../pb_data/types.d.ts" />
// 0300 — Backfill idempotente do BUG DE RATEIO: lançamentos com rateio_id preenchido
// tiveram as parcelas gravadas com o VALOR TOTAL do rateio em vez do VALOR RATEADO
// da loja (o cabeçalho está certo; a parcela, errada).
// Regras:
//  - Parcela PENDENTE com valor != valor do cabeçalho: corrige direto para o valor do cabeçalho.
//  - Parcela PAGA com valor errado: NÃO altera (movimento de caixa real) — apenas REPORTA
//    no log: loja, valor gravado, valor devido, diferença (decisão do Financeiro).
migrate(
  (app) => {
    // Índice de parcelas por lançamento
    const mapa = new Map()
    const parcelas = app.findRecordsByFilter('despesas_parcelas', 'id != ""', '', 0, 0)
    for (const p of parcelas) {
      const lancId = p.get('lancamento_id') + ''
      if (!lancId) continue
      let arr = mapa.get(lancId)
      if (!arr) {
        arr = []
        mapa.set(lancId, arr)
      }
      arr.push(p)
    }

    // Lojas para o relatório (id -> codigo)
    const mapaLojas = new Map()
    try {
      const lojas = app.findRecordsByFilter('lojas', 'id != ""', '', 0, 0)
      for (const l of lojas) {
        mapaLojas.set(l.id + '', l.get('codigo') + '')
      }
    } catch (eLojas) {
      console.log('[0300] aviso ao carregar lojas: ' + eLojas)
    }

    let pendentesCorrigidas = 0
    let pagasReportadas = 0
    const relatorioPagas = []

    const lancamentos = app.findRecordsByFilter('despesas_lancamentos', "rateio_id != ''", '', 0, 0)
    for (const lanc of lancamentos) {
      const valorCabecalhoCentavos = Math.round((lanc.getFloat('valor') || 0) * 100)
      const lista = mapa.get(lanc.id + '') || []
      const codLoja = mapaLojas.get(lanc.get('loja_id') + '') || lanc.get('loja_id') + ''

      for (const p of lista) {
        const valorGravadoCentavos = Math.round((p.getFloat('valor') || 0) * 100)
        if (valorGravadoCentavos === valorCabecalhoCentavos) continue // já correto

        const status = (p.get('status') + '').trim()
        if (status === 'Paga') {
          // Movimento de caixa real: não altera — só reporta
          pagasReportadas += 1
          relatorioPagas.push(
            'parcela=' +
              (p.get('identificador_parcela') || p.get('numero_parcela') + '/1') +
              ' | loja=' +
              codLoja +
              ' | lancamento=' +
              lanc.id +
              ' | rateio=' +
              (lanc.get('rateio_id') + '') +
              ' | valor_gravado=' +
              (valorGravadoCentavos / 100).toFixed(2) +
              ' | valor_devido=' +
              (valorCabecalhoCentavos / 100).toFixed(2) +
              ' | diferenca=' +
              ((valorGravadoCentavos - valorCabecalhoCentavos) / 100).toFixed(2),
          )
          continue
        }

        // Pendente (ou qualquer outro status não pago): corrige direto
        p.set('valor', valorCabecalhoCentavos / 100)
        app.save(p)
        pendentesCorrigidas += 1
      }
    }

    console.log(
      '[0300] backfill rateio concluído: ' +
        pendentesCorrigidas +
        ' parcela(s) PENDENTE(S) corrigida(s)',
    )
    if (relatorioPagas.length > 0) {
      console.log(
        '[0300] ===== PARCELAS PAGAS COM VALOR DIVERGENTE (não alteradas — decisão do Financeiro) =====',
      )
      for (const linha of relatorioPagas) {
        console.log('[0300] PAGA DIVERGENTE: ' + linha)
      }
      console.log('[0300] total de parcelas PAGAS divergentes reportadas: ' + pagasReportadas)
    } else {
      console.log('[0300] nenhuma parcela PAGA divergente encontrada')
    }
  },
  (app) => {
    // Rollback seguro: correções derivadas do cabeçalho (fonte correta); não destrói dados.
  },
)
