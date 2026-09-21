migrate(
  (app) => {
    // Definir ativo = true para todos os users
    app.db().newQuery('UPDATE users SET ativo = 1 WHERE ativo = 0 OR ativo IS NULL').execute()
  },
  (app) => {},
)
