migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    let field = null
    try {
      field = col.fields.getByName('cargo_confianca')
    } catch (_) {}

    if (!field) {
      col.fields.add(
        new BoolField({
          name: 'cargo_confianca',
          type: 'bool',
          required: false,
        }),
      )
      app.save(col)
    }

    // Mapear cargos cujo nome contenha 'gerente'
    const cargosGerente = {}
    try {
      const cargos = app.findRecordsByFilter('cargos', '', '', 500)
      for (let i = 0; i < cargos.length; i++) {
        const c = cargos[i]
        const nome = (c.getString('nome') || '').toLowerCase().trim()
        if (nome.includes('gerente')) {
          cargosGerente[c.id] = true
        }
      }
    } catch (e) {
      console.log('Erro ao ler cargos:', e)
    }

    // Backfill colaboradores
    try {
      const colabs = app.findRecordsByFilter('colaboradores', '', '', 2000)
      for (let i = 0; i < colabs.length; i++) {
        const colab = colabs[i]
        const cargoId = colab.getString('cargo_id')
        const ehGerente = Boolean(cargoId && cargosGerente[cargoId])
        colab.set('cargo_confianca', ehGerente)
        app.save(colab)
      }
      console.log('Backfill 0181 concluído com sucesso')
    } catch (e) {
      console.log('Erro ao atualizar colaboradores:', e)
    }
  },
  (app) => {},
)
