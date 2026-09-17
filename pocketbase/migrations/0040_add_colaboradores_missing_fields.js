/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    const fieldsToAdd = [
      'nacionalidade',
      'profissao',
      'ctps_numero',
      'ctps_serie',
      'endereco_numero',
    ]

    let hasChanges = false
    for (let i = 0; i < fieldsToAdd.length; i++) {
      const fieldName = fieldsToAdd[i]
      let exists = false
      try {
        col.fields.getByName(fieldName)
        exists = true
      } catch (_) {
        exists = false
      }

      if (!exists) {
        col.fields.add(
          new TextField({
            name: fieldName,
            required: false,
          }),
        )
        hasChanges = true
      }
    }

    if (hasChanges) {
      app.save(col)
    }

    // Validação E2E com persistência real
    const record = app.findFirstRecordByData('colaboradores', 'id', '8j6s4z57kmpxzez')
    const origNac = record.getString('nacionalidade')
    const origSerie = record.getString('ctps_serie')

    // 1. Atualizar com valores de teste
    record.set('nacionalidade', 'Brasileira Teste E2E')
    record.set('ctps_serie', '0099 E2E')
    app.save(record)

    // 2. Re-ler do banco e validar
    const checkRecord = app.findFirstRecordByData('colaboradores', 'id', '8j6s4z57kmpxzez')
    const savedNac = checkRecord.getString('nacionalidade')
    const savedSerie = checkRecord.getString('ctps_serie')

    if (savedNac !== 'Brasileira Teste E2E' || savedSerie !== '0099 E2E') {
      throw new Error(`Falha na validação E2E: salvo=${savedNac}, ${savedSerie}`)
    }

    // 3. Restaurar valores originais
    checkRecord.set('nacionalidade', origNac)
    checkRecord.set('ctps_serie', origSerie)
    app.save(checkRecord)

    // 4. Re-ler para confirmar restauração
    const finalCheck = app.findFirstRecordByData('colaboradores', 'id', '8j6s4z57kmpxzez')
    if (
      finalCheck.getString('nacionalidade') !== origNac ||
      finalCheck.getString('ctps_serie') !== origSerie
    ) {
      throw new Error('Falha ao restaurar valores originais na validação E2E')
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('colaboradores')
    if (!col) return

    const fieldsToRemove = [
      'nacionalidade',
      'profissao',
      'ctps_numero',
      'ctps_serie',
      'endereco_numero',
    ]

    for (let i = 0; i < fieldsToRemove.length; i++) {
      try {
        col.fields.removeByName(fieldsToRemove[i])
      } catch (_) {}
    }

    app.save(col)
  },
)
