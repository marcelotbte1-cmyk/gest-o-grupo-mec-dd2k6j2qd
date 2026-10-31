migrate(
  (app) => {
    // 1. Atualizar ponto_lancamentos_diarios com horas_justificadas_minutos
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    if (!lancCol.fields.getByName('horas_justificadas_minutos')) {
      lancCol.fields.add(
        new NumberField({
          name: 'horas_justificadas_minutos',
          onlyInt: true,
        }),
      )
      app.save(lancCol)
    }

    // 2. Atualizar ponto_folhas com aberta_por_funcionario e total_horas_justificadas_minutos
    const folhasCol = app.findCollectionByNameOrId('ponto_folhas')
    let saveFolhas = false

    if (!folhasCol.fields.getByName('aberta_por_funcionario')) {
      folhasCol.fields.add(
        new BoolField({
          name: 'aberta_por_funcionario',
        }),
      )
      saveFolhas = true
    }

    if (!folhasCol.fields.getByName('total_horas_justificadas_minutos')) {
      folhasCol.fields.add(
        new NumberField({
          name: 'total_horas_justificadas_minutos',
          onlyInt: true,
        }),
      )
      saveFolhas = true
    }

    if (saveFolhas) {
      app.save(folhasCol)
    }
  },
  (app) => {
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    const fJust = lancCol.fields.getByName('horas_justificadas_minutos')
    if (fJust) {
      lancCol.fields.remove(fJust)
      app.save(lancCol)
    }

    const folhasCol = app.findCollectionByNameOrId('ponto_folhas')
    const fAberta = folhasCol.fields.getByName('aberta_por_funcionario')
    if (fAberta) {
      folhasCol.fields.remove(fAberta)
    }
    const fTotJust = folhasCol.fields.getByName('total_horas_justificadas_minutos')
    if (fTotJust) {
      folhasCol.fields.remove(fTotJust)
    }
    app.save(folhasCol)
  },
)
