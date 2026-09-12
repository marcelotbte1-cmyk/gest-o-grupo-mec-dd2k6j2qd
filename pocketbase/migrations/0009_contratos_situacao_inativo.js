migrate(
  (app) => {
    // 1. Atualizar a coleção contratos_trabalho para que 'situacao' aceite 'Inativo'
    try {
      const contratosCol = app.findCollectionByNameOrId('contratos_trabalho')
      const situacaoField = contratosCol.fields.getByName('situacao')
      if (situacaoField) {
        // Se ainda não tiver 'Inativo' nos valores permitidos
        const valores = Array.from(situacaoField.values || [])
        if (!valores.includes('Inativo')) {
          valores.push('Inativo')
        }
        situacaoField.values = valores
        situacaoField.maxSelect = 1
        app.save(contratosCol)
      }
    } catch (e) {
      console.log('Erro ao atualizar valores de situacao em contratos_trabalho:', e)
    }

    // 2. Garantir que rh_situacoes_contrato tenha 'Inativo' cadastrado e ativo
    try {
      const colSit = app.findCollectionByNameOrId('rh_situacoes_contrato')
      try {
        app.findFirstRecordByData('rh_situacoes_contrato', 'nome', 'Inativo')
      } catch (_) {
        const rec = new Record(colSit)
        rec.set('nome', 'Inativo')
        rec.set('ativo', true)
        app.save(rec)
      }
    } catch (e) {
      console.log('Erro ao garantir Inativo em rh_situacoes_contrato:', e)
    }
  },
  (app) => {
    try {
      const contratosCol = app.findCollectionByNameOrId('contratos_trabalho')
      const situacaoField = contratosCol.fields.getByName('situacao')
      if (situacaoField) {
        situacaoField.values = ['Ativo', 'Prorrogado', 'Efetivado', 'Rescindido']
        app.save(contratosCol)
      }
    } catch (_) {}
  },
)
