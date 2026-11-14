// Adiciona campo text 'local_compra' em compras_pedido_itens e limpeza_pedido_itens,
// usado como 'Local da Compra' editável pelo gestor na aba Pedidos da Semana / do Mês.
migrate(
  (app) => {
    for (const nome of ['compras_pedido_itens', 'limpeza_pedido_itens']) {
      const col = app.findCollectionByNameOrId(nome)
      if (!col.fields.getByName('local_compra')) {
        col.fields.add(new TextField({ name: 'local_compra', max: 120 }))
        app.save(col)
      }
    }
  },
  (app) => {
    for (const nome of ['compras_pedido_itens', 'limpeza_pedido_itens']) {
      try {
        const col = app.findCollectionByNameOrId(nome)
        const f = col.fields.getByName('local_compra')
        if (f) {
          col.fields.remove(f)
          app.save(col)
        }
      } catch (_) {}
    }
  },
)
