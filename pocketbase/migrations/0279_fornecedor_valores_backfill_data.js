/// <reference path="../pb_data/types.d.ts" />
// 0279 — complemento do backfill de data em fornecedor_valores (a consulta
// "data = ''" da 0277 não pegou registros com data vazia no filtro do JSVM):
// data ausente cai no dia 1º do mês da competência (mes).
migrate(
  (app) => {
    let antigos = []
    try {
      antigos = app.findRecordsByFilter(
        'fornecedor_valores',
        "data = '' || data = null",
        'created',
        500,
        0,
      )
    } catch (erroConsulta) {
      console.warn('0279: consulta do backfill falhou', erroConsulta)
      antigos = []
    }
    for (let a = 0; a < antigos.length; a++) {
      try {
        if (antigos[a].get('data')) continue
        const mes = String(antigos[a].get('mes') || '')
        if (/^\d{4}-\d{2}$/.test(mes)) {
          antigos[a].set('data', `${mes}-01 00:00:00.000Z`)
          app.save(antigos[a])
        }
      } catch (erroBackfill) {
        console.warn('0279: falha no backfill de data', erroBackfill)
      }
    }
  },
  (app) => {
    // down: no-op seguro (não dá para distinguir backfill de original)
  },
)
