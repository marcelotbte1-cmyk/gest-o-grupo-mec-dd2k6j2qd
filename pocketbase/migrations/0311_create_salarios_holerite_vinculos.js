/// <reference path="../types.d.ts" />

// Vínculos holerite → colaborador do módulo Salários: quando o nome do recibo
// de holerite (PDF) não casa com nenhuma linha da matriz, o usuário liga o nome
// do recibo a um colaborador; o vínculo fica salvo para os meses seguintes.
// Nenhum valor de holerite vem aqui — só a estrutura.
migrate(
  (app) => {
    let collection = null
    try {
      collection = app.findCollectionByNameOrId('salarios_holerite_vinculos')
    } catch (e) {
      collection = null
    }
    if (collection) return

    const colabCol = app.findCollectionByNameOrId('colaboradores')
    collection = new Collection({
      type: 'base',
      name: 'salarios_holerite_vinculos',
      listRule: '@request.auth.id != ""',
      viewRule: '@request.auth.id != ""',
      createRule: '@request.auth.id != ""',
      updateRule: '@request.auth.id != ""',
      deleteRule: '@request.auth.id != ""',
      fields: [
        { name: 'nome_holerite', type: 'text', required: true },
        {
          name: 'colaborador_id',
          type: 'relation',
          required: true,
          collectionId: colabCol.id,
          maxSelect: 1,
        },
      ],
    })
    app.save(collection)
  },
  (app) => {
    let collection = null
    try {
      collection = app.findCollectionByNameOrId('salarios_holerite_vinculos')
    } catch (e) {
      collection = null
    }
    if (collection) app.delete(collection)
  },
)
