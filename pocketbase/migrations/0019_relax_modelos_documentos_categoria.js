migrate(
  (app) => {
    const modelosCol = app.findCollectionByNameOrId('rh_modelos_documentos')
    if (modelosCol) {
      // 1. Remover obrigatoriedade de categoria para permitir qualquer categoria ou string
      try {
        const catField = modelosCol.fields.getByName('categoria')
        if (catField) {
          catField.required = false
          // Adiciona as categorias comuns aos values do SelectField se for select
          if (catField.values && Array.isArray(catField.values)) {
            const novasCats = [
              'Modelos de Contratos de Trabalho',
              'Termos Aditivos',
              'Modelos de Advertências',
              'Modelos de Suspensões',
              'Regras e Regulamentos do Grupo MeC',
              'Outros Documentos de RH',
              'Documento pessoal',
              'Contrato de trabalho',
              'Exame admissional/periódico',
              'Atestado',
              'Advertência',
              'Suspensão',
              'Comprovante de endereço',
              'Exame demissional',
            ]
            for (const c of novasCats) {
              if (!catField.values.includes(c)) {
                catField.values.push(c)
              }
            }
          }
        }
      } catch (_) {}

      // 2. Garantir que usuario_id não seja required
      try {
        const userField = modelosCol.fields.getByName('usuario_id')
        if (userField) {
          userField.required = false
        }
      } catch (_) {}

      app.save(modelosCol)
    }
  },
  (app) => {
    // Reversão
  },
)
