// Migração 0203 — Adiciona o valor 'Compras/Logística' ao select usuarios_lojas.perfil.
// users.perfil é text (não precisa de migração). Este valor habilita o novo perfil
// de Compras/Logística no vínculo usuário x loja criado pela tela /admin/usuarios.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('usuarios_lojas')
    const campo = col.fields.getByName('perfil')
    const valores = [...campo.values]
    if (!valores.includes('Compras/Logística')) {
      valores.push('Compras/Logística')
    }
    campo.values = valores
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('usuarios_lojas')
    const campo = col.fields.getByName('perfil')
    campo.values = campo.values.filter((v) => v !== 'Compras/Logística')
    app.save(col)
  },
)
