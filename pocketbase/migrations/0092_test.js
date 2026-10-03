migrate(
  (app) => {
    // Vamos ler o arquivo local ou fazer $http se disponível, mas migrations rodam no backend!
    // Em migrations temos $secrets, $security, etc. Tem $http? Não, migration API:
    // "Hook-ONLY globals ($http, $apis, routerAdd, etc.) are not available in migrations."
    // Mas app.db().newQuery(...) pode ler registros.
    console.log('Migration 0092 running test')
  },
  (app) => {},
)
