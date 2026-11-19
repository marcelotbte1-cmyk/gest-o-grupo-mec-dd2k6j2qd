// 0233 — Vínculo de lojas no perfil personalizado (coleção perfis_personalizados)
//
// Cria (se não existir) a coleção perfis_personalizados com:
//   - perfil_key (text, único) — chave do perfil na matriz de permissões
//   - perfil_nome (text)        — nome de exibição
//   - lojas_vinculados (relation múltipla → lojas) — lojas que o perfil oferece
//     aos seus usuários (inclui COZ - Cozinha e RET - Retaguarda, que já existem
//     na coleção lojas desde as migrações 0231/0218)
//
// Migração IDEMPOTENTE: se a coleção já existir (run interrompido aplicou a
// 0232 sem commitar o arquivo), apenas garante o campo lojas_vinculados.
// Regras de API: list/view para qualquer autenticado; create/update/delete
// restritos a Administrador e Financeiro (mesmo padrão dos parâmetros).

migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('perfis_personalizados')
      console.log('0233: coleção perfis_personalizados já existe — garantindo campos.')
    } catch (_) {
      col = null
    }

    if (!col) {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      col = new Collection({
        name: 'perfis_personalizados',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        updateRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        deleteRule:
          "@request.auth.id != '' && (@request.auth.perfil = 'Administrador' || @request.auth.perfil = 'Financeiro')",
        fields: [
          { name: 'perfil_key', type: 'text', required: true },
          { name: 'perfil_nome', type: 'text' },
          {
            name: 'lojas_vinculados',
            type: 'relation',
            collectionId: lojasCol.id,
            maxSelect: 99,
            cascadeDelete: false,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_perfis_pers_key ON perfis_personalizados (perfil_key)'],
      })
      app.save(col)
      console.log('0233: coleção perfis_personalizados criada.')
      return
    }

    // Coleção já existe: garantir o campo lojas_vinculados (idempotente)
    if (!col.fields.getByName('lojas_vinculados')) {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      col.fields.add(
        new Field({
          name: 'lojas_vinculados',
          type: 'relation',
          collectionId: lojasCol.id,
          maxSelect: 99,
          cascadeDelete: false,
        }),
      )
      app.save(col)
      console.log('0233: campo lojas_vinculados adicionado a perfis_personalizados.')
    }
  },
  (app) => {
    // down: remove a coleção se ela existir (dados de vínculo são descartados)
    try {
      const col = app.findCollectionByNameOrId('perfis_personalizados')
      app.delete(col)
      console.log('0233 (down): coleção perfis_personalizados removida.')
    } catch (_) {}
  },
)
