// 0298 — 'Pão de Sal' não aparecia para a L11 na tela Pix Fornecedor: a base de
// fornecedores (fornecedor_base) tinha o fornecedor só para a L01 e a L06, e a
// tela filtra pela loja do usuário. Cria o registro da L11 (idempotente:
// índice único idx_forn_loja_nome garante um registro por loja+nome).
migrate(
  (app) => {
    const lojaL11 = 'wluuao2jw3ilwbn'
    const nome = 'Pão de Sal'

    const existentes = app.findRecordsByFilter(
      'fornecedor_base',
      `loja_atuante_id = "${lojaL11}" && nome = "${nome}"`,
      '',
      1,
      0,
    )
    if (existentes.length > 0) {
      console.log(
        `0298: 'Pão de Sal' já existe para a L11 (registro ${existentes[0].id}) — nada a fazer`,
      )
      return
    }

    const rec = new Record(app.findCollectionByNameOrId('fornecedor_base'))
    rec.set('loja_atuante_id', lojaL11)
    rec.set('nome', nome)
    rec.set('ativo', true)
    app.save(rec)
    console.log(`0298: criado 'Pão de Sal' (L11) em fornecedor_base como ${rec.id}`)
  },
  (app) => {
    // down: remove apenas o registro criado aqui (nunca os de L01/L06)
    const existentes = app.findRecordsByFilter(
      'fornecedor_base',
      `loja_atuante_id = "wluuao2jw3ilwbn" && nome = "Pão de Sal"`,
      '',
      1,
      0,
    )
    for (const rec of existentes) app.delete(rec)
  },
)
