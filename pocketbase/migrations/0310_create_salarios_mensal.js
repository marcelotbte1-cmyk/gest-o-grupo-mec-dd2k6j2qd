/// <reference path="../types.d.ts" />

// Coleção do módulo Salários (Financeiro/Admin): linhas importadas da planilha
// mensal ou lançadas manualmente. Nenhum valor de planilha vem aqui — só a estrutura.
migrate(
  (app) => {
    let collection = null
    try {
      collection = app.findCollectionByNameOrId('salarios_mensal')
    } catch (e) {
      collection = null
    }
    if (collection) return

    collection = new Collection({
      type: 'base',
      name: 'salarios_mensal',
      listRule: '@request.auth.id != ""',
      viewRule: '@request.auth.id != ""',
      createRule: '@request.auth.id != ""',
      updateRule: '@request.auth.id != ""',
      deleteRule: '@request.auth.id != ""',
      fields: [
        { name: 'mes_pagto', type: 'text' },
        { name: 'registro_loja', type: 'text' },
        { name: 'loja_atuante', type: 'text' },
        { name: 'nome', type: 'text' },
        { name: 'salario_liquido', type: 'number' },
        { name: 'por_fora', type: 'number' },
        { name: 'comissoes', type: 'number' },
        { name: 'vales', type: 'number' },
        { name: 'adiantamento', type: 'number' },
        { name: 'decimo_terceiro', type: 'number' },
        { name: 'vale_transporte', type: 'number' },
        { name: 'cred_pingo', type: 'number' },
        { name: 'alimentacao', type: 'number' },
        { name: 'combustivel', type: 'number' },
        { name: 'pagamento', type: 'number' },
        {
          name: 'status_pagamento',
          type: 'select',
          maxSelect: 1,
          values: ['pendente', 'agendado', 'pago'],
        },
        { name: 'ratear_retaguarda', type: 'bool' },
        { name: 'despesa_lancada', type: 'bool' },
        { name: 'despesa_lancada_em', type: 'date' },
      ],
    })
    app.save(collection)
  },
  (app) => {
    let collection = null
    try {
      collection = app.findCollectionByNameOrId('salarios_mensal')
    } catch (e) {
      collection = null
    }
    if (collection) app.delete(collection)
  },
)
