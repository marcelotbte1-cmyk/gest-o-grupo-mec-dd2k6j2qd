/// <reference path="../pb_data/types.d.ts" />
// 0280 — fornecedor_movimentos: campo data (date) do lançamento. O módulo
// Fornecedor (/fornecedor) passa a registrar a data informada no Novo
// Lançamento; registros antigos ficam com data vazia e a tela usa created como
// fallback de exibição. Sem backfill possível (não há origem da data antiga).
migrate(
  (app) => {
    const coll = app.findCollectionByNameOrId('fornecedor_movimentos')
    if (!coll.fields.getByName('data')) {
      coll.fields.add(new DateField({ name: 'data' }))
      app.save(coll)
    }
  },
  (app) => {
    try {
      const coll = app.findCollectionByNameOrId('fornecedor_movimentos')
      const f = coll.fields.getByName('data')
      if (f) {
        coll.fields.remove(f)
        app.save(coll)
      }
    } catch (_) {}
  },
)
