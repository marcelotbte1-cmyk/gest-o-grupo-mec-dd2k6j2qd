migrate(
  (app) => {
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    const tipoDiaField = lancCol.fields.getByName('tipo_dia')

    if (tipoDiaField) {
      // Atualiza valores do select para incluir 'afastado'
      tipoDiaField.values = [
        'trabalho',
        'folga',
        'falta_injustificada',
        'falta_justificada',
        'afastado',
      ]
      tipoDiaField.maxSelect = 1
      app.save(lancCol)
    } else {
      lancCol.fields.add(
        new SelectField({
          name: 'tipo_dia',
          values: ['trabalho', 'folga', 'falta_injustificada', 'falta_justificada', 'afastado'],
          maxSelect: 1,
          required: false,
        }),
      )
      app.save(lancCol)
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
      const tipoDiaField = lancCol.fields.getByName('tipo_dia')
      if (tipoDiaField) {
        tipoDiaField.values = ['trabalho', 'folga', 'falta_injustificada', 'falta_justificada']
        app.save(lancCol)
      }
    } catch (_) {}
  },
)
