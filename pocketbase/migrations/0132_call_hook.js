migrate(
  (app) => {
    try {
      const res = $http.send({
        url: 'https://gestao-operacional-grupo-mec-be3ab.shrd00.internal.goskip.dev/backend/v1/inspect-boletos',
        method: 'GET',
        timeout: 30,
      })
      const r = new Record(app.findCollectionByNameOrId('despesas_grupos'), {
        nome: 'HOOK_RES_' + res.statusCode,
        marca: 'Cacau Show',
        ativo: false,
        observacoes: res.body.slice(0, 400),
      })
      app.save(r)
    } catch (err) {}
  },
  (app) => {},
)
