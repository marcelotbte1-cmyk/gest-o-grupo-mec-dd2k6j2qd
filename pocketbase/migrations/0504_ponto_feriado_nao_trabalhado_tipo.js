migrate(
  (app) => {
    const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
    const tipoDiaField = lancCol.fields.getByName('tipo_dia')

    if (tipoDiaField) {
      tipoDiaField.values = [
        'trabalho',
        'folga',
        'folga_semanal',
        'folga_banco_horas',
        'folga_feriado',
        'folga_compensatoria',
        'falta_injustificada',
        'falta_justificada',
        'afastado',
        'ferias',
        'feriado_nao_trabalhado',
      ]
      tipoDiaField.maxSelect = 1
      app.save(lancCol)
    }
  },
  (app) => {
    try {
      const lancCol = app.findCollectionByNameOrId('ponto_lancamentos_diarios')
      const tipoDiaField = lancCol.fields.getByName('tipo_dia')
      if (tipoDiaField) {
        tipoDiaField.values = [
          'trabalho',
          'folga',
          'folga_semanal',
          'folga_banco_horas',
          'folga_feriado',
          'folga_compensatoria',
          'falta_injustificada',
          'falta_justificada',
          'afastado',
          'ferias',
        ]
        app.save(lancCol)
      }
    } catch (_) {}
  },
)
