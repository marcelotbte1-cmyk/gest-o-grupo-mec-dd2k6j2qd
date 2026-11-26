/// <reference path="../pb_data/types.d.ts" />
// 0277 — fornecedor_valores: tipo de movimento (entrada/saida) e data do
// lançamento (dia/mês/ano). Backfill: tipo = 'entrada' e data = 1º dia do mês
// da competência (comportamento antigo). Competência (mes) continua sendo a
// chave do histórico; a data organiza o dia do lançamento.
migrate(
  (app) => {
    const coll = app.findCollectionByNameOrId('fornecedor_valores')

    let mudou = false
    if (!coll.fields.getByName('tipo')) {
      coll.fields.add(new SelectField({ name: 'tipo', maxSelect: 1, values: ['entrada', 'saida'] }))
      mudou = true
    }
    if (!coll.fields.getByName('data')) {
      coll.fields.add(new DateField({ name: 'data' }))
      mudou = true
    }
    if (mudou) app.save(coll)

    // Backfill campo a campo (JSVM: sem objeto em set(), sem transação)
    let antigos = []
    try {
      antigos = app.findRecordsByFilter(
        'fornecedor_valores',
        "data = '' || data = null || tipo = '' || tipo = null",
        'created',
        500,
        0,
      )
    } catch (erroConsulta) {
      console.warn('0277: consulta do backfill falhou', erroConsulta)
      antigos = []
    }
    for (let a = 0; a < antigos.length; a++) {
      try {
        if (!antigos[a].get('tipo')) antigos[a].set('tipo', 'entrada')
        const mes = String(antigos[a].get('mes') || '')
        if (!antigos[a].get('data') && /^\d{4}-\d{2}$/.test(mes)) {
          antigos[a].set('data', `${mes}-01 00:00:00.000Z`)
        }
        app.save(antigos[a])
      } catch (erroBackfill) {
        console.warn('0277: falha no backfill de tipo/data', erroBackfill)
      }
    }
  },
  (app) => {
    try {
      const coll = app.findCollectionByNameOrId('fornecedor_valores')
      let mudou = false
      const tipo = coll.fields.getByName('tipo')
      if (tipo) {
        coll.fields.remove(tipo)
        mudou = true
      }
      const data = coll.fields.getByName('data')
      if (data) {
        coll.fields.remove(data)
        mudou = true
      }
      if (mudou) app.save(coll)
    } catch (_) {}
  },
)
