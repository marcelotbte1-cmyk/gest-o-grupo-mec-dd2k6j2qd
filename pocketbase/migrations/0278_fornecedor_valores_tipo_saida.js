/// <reference path="../pb_data/types.d.ts" />
// 0278 — correção do backfill de 0277 em fornecedor_valores: tipo = 'saida'
// (o módulo Fornecedor retira dinheiro do caixa para abastecer os fornecedores,
// como no Caixinha — decisão do usuário). Backfill campo a campo (JSVM: sem
// objeto em set(), sem transação).
migrate(
  (app) => {
    let antigos = []
    try {
      antigos = app.findRecordsByFilter(
        'fornecedor_valores',
        "tipo = '' || tipo = null || tipo = 'entrada'",
        'created',
        500,
        0,
      )
    } catch (erroConsulta) {
      console.warn('0278: consulta do backfill falhou', erroConsulta)
      antigos = []
    }
    for (let a = 0; a < antigos.length; a++) {
      try {
        antigos[a].set('tipo', 'saida')
        app.save(antigos[a])
      } catch (erroBackfill) {
        console.warn('0278: falha no backfill de tipo', erroBackfill)
      }
    }
  },
  (app) => {
    // down não restaura 'entrada' em lote (não distingue original de backfill);
    // no-op seguro.
  },
)
