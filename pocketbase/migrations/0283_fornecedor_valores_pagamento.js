// 0283 — fornecedor_valores: campos de pagamento (status_pagamento, pago_em,
// pago_por), espelhando o que a 0269 já fez em pix_fornecedor. O lançamento do
// módulo Fornecedor nasce 'pago' (dinheiro direto na loja) com pago_em = data do
// lançamento; registros antigos ficam como estão (já eram pagos na prática).
//
// IMPORTANTE (JSVM): dentro do migrate((app) => ...) usa-se o `app` recebido;
// nenhuma gravação usa Record.set(objeto) nem transação. Idempotente: cada passo
// verifica se o campo já existe antes de gravar.
migrate(
  (app) => {
    const valCol = app.findCollectionByNameOrId('fornecedor_valores')
    const campos = [
      [
        'status_pagamento',
        new SelectField({ name: 'status_pagamento', maxSelect: 1, values: ['a_pagar', 'pago'] }),
      ],
      ['pago_em', new DateField({ name: 'pago_em' })],
      [
        'pago_por',
        new RelationField({ name: 'pago_por', collectionId: '_pb_users_auth_', maxSelect: 1 }),
      ],
    ]
    let mudou = false
    for (let i = 0; i < campos.length; i++) {
      if (!valCol.fields.getByName(campos[i][0])) {
        valCol.fields.add(campos[i][1])
        mudou = true
      }
    }
    if (mudou) app.save(valCol)

    // Backfill: registro sem status (anterior à evolução) vira 'pago' com
    // pago_em = data do lançamento (a regra do módulo é dinheiro direto na loja).
    let antigos = []
    try {
      antigos = app.findRecordsByFilter(
        'fornecedor_valores',
        "status_pagamento = '' || status_pagamento = null",
        '-created',
        500,
        0,
      )
    } catch (erroConsulta) {
      console.warn('0283: consulta do backfill falhou', erroConsulta)
      antigos = []
    }
    for (let a = 0; a < antigos.length; a++) {
      try {
        antigos[a].set('status_pagamento', 'pago')
        const data = String(antigos[a].get('data') || '')
        if (data) {
          antigos[a].set('pago_em', data.slice(0, 10))
        }
        app.save(antigos[a])
      } catch (erroBackfill) {
        console.warn('0283: falha no backfill de status_pagamento', erroBackfill)
      }
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('fornecedor_valores')
      if (col) {
        const nomes = ['status_pagamento', 'pago_em', 'pago_por']
        for (let i = 0; i < nomes.length; i++) {
          try {
            col.fields.removeByName(nomes[i])
          } catch (_) {}
        }
        app.save(col)
      }
    } catch (_) {}
  },
)
