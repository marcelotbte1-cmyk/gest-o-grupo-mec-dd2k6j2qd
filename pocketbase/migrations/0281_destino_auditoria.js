/// <reference path="../pb_data/types.d.ts" />
// 0281 — destino da auditoria (CANAIS / COZINHA) com rateio fixo. Campo texto
// opcional nos três lançamentos auditáveis: cartão da empresa, PIX fornecedor
// e fornecedor. Vazio = comportamento atual (lojas marcadas / loja atuante).
migrate(
  (app) => {
    for (const nome of ['cartao_empresa_lancamentos', 'pix_fornecedor', 'fornecedor_valores']) {
      const coll = app.findCollectionByNameOrId(nome)
      if (!coll.fields.getByName('destino_auditoria')) {
        coll.fields.add(new TextField({ name: 'destino_auditoria' }))
        app.save(coll)
      }
    }
  },
  (app) => {
    for (const nome of ['cartao_empresa_lancamentos', 'pix_fornecedor', 'fornecedor_valores']) {
      try {
        const coll = app.findCollectionByNameOrId(nome)
        const f = coll.fields.getByName('destino_auditoria')
        if (f) {
          coll.fields.remove(f)
          app.save(coll)
        }
      } catch (_) {}
    }
  },
)
