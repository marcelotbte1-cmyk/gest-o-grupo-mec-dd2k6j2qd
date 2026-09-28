migrate(
  (app) => {
    const darfCol = app.findCollectionByNameOrId('darf_simples_mensais')

    // (7a) Adicionar campos individuais por tributo
    if (!darfCol.fields.getByName('valor_pis')) {
      darfCol.fields.add(new NumberField({ name: 'valor_pis' }))
    }
    if (!darfCol.fields.getByName('valor_cofins')) {
      darfCol.fields.add(new NumberField({ name: 'valor_cofins' }))
    }
    if (!darfCol.fields.getByName('valor_cpp')) {
      darfCol.fields.add(new NumberField({ name: 'valor_cpp' }))
    }
    if (!darfCol.fields.getByName('valor_irpj')) {
      darfCol.fields.add(new NumberField({ name: 'valor_irpj' }))
    }
    if (!darfCol.fields.getByName('valor_csll')) {
      darfCol.fields.add(new NumberField({ name: 'valor_csll' }))
    }

    app.save(darfCol)

    // (7b) Padronizar dados existentes com origem_dados = 'planilha_simples'
    try {
      app
        .db()
        .newQuery(`
        UPDATE darf_simples_mensais
        SET origem_dados = 'planilha_simples'
        WHERE origem_dados IS NOT NULL AND origem_dados != ''
      `)
        .execute()
    } catch (e) {
      console.warn('[MIGRATION 0076] Erro ao atualizar origem_dados:', e)
    }
  },
  (app) => {
    try {
      const darfCol = app.findCollectionByNameOrId('darf_simples_mensais')
      const nomes = ['valor_pis', 'valor_cofins', 'valor_cpp', 'valor_irpj', 'valor_csll']
      nomes.forEach((nome) => {
        const f = darfCol.fields.getByName(nome)
        if (f) darfCol.fields.remove(f)
      })
      app.save(darfCol)
    } catch (_) {}
  },
)
