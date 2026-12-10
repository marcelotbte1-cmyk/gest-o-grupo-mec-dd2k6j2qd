// 0333 — Fornecedor / Pix Fornecedor: lançamentos individuais (histórico bruto)
//
// Regra nova: cada lançamento é INDEPENDENTE — mesmo fornecedor no mesmo dia
// (ou no mesmo mês, em fornecedor_valores) gera linhas separadas na grade.
// Os índices únicos de consolidação são removidos para a gravação nunca mais
// somar/merge por fornecedor. Nada retroativo: os registros já consolidados
// continuam visíveis exatamente como estão.
migrate(
  (app) => {
    const val = app.findCollectionByNameOrId('fornecedor_valores')
    val.indexes = val.indexes.filter((idx) => !String(idx).includes('idx_fval_unica'))
    app.save(val)

    const pix = app.findCollectionByNameOrId('pix_fornecedor')
    pix.indexes = pix.indexes.filter((idx) => !String(idx).includes('idx_pix_forn_unica'))
    app.save(pix)
  },
  (app) => {
    const val = app.findCollectionByNameOrId('fornecedor_valores')
    val.indexes.push(
      'CREATE UNIQUE INDEX idx_fval_unica ON fornecedor_valores (loja_atuante_id, mes, fornecedor, categoria)',
    )
    app.save(val)

    const pix = app.findCollectionByNameOrId('pix_fornecedor')
    pix.indexes.push(
      'CREATE UNIQUE INDEX idx_pix_forn_unica ON pix_fornecedor (loja_atuante_id, data, fornecedor_nome)',
    )
    app.save(pix)
  },
)
