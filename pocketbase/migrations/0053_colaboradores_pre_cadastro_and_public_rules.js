/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir que a situação 'Pré-cadastro pendente de aprovação' seja aceita na coleção colaboradores
    try {
      const colabCol = app.findCollectionByNameOrId('colaboradores')
      const sitField = colabCol.fields.getByName('situacao')
      if (sitField) {
        const valores = Array.from(sitField.values || [])
        if (!valores.includes('Pré-cadastro pendente de aprovação')) {
          valores.push('Pré-cadastro pendente de aprovação')
          sitField.values = valores
          sitField.maxSelect = 1
        }
      }

      // Permitir create anônimo/público ou garantir rule relaxada para permitir envio do formulário público
      // Observação: Na admissão pública o usuário não está logado.
      // createRule precisa permitir criação se situacao for 'Pré-cadastro pendente de aprovação' OU se logado.
      colabCol.createRule = '' // público pode criar colaboradores (pré-cadastro)
      app.save(colabCol)
    } catch (e) {
      console.log('Erro ao atualizar valores de situacao em colaboradores:', e)
    }

    // 2. Garantir campo token_admissao na coleção lojas usando addField
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      let temToken = false
      try {
        lojasCol.fields.getByName('token_admissao')
        temToken = true
      } catch (_) {
        temToken = false
      }

      if (!temToken) {
        lojasCol.fields.add(
          new TextField({
            name: 'token_admissao',
            required: false,
          }),
        )
      }

      // Garantir listRule/viewRule permitindo leitura pública para carregar lojas no form de admissão
      lojasCol.listRule = ''
      lojasCol.viewRule = ''
      app.save(lojasCol)

      // Preencher tokens padrão
      const todasLojas = app.findRecordsByFilter('lojas', '1 = 1', 'codigo', 100, 0)
      for (let i = 0; i < todasLojas.length; i++) {
        const lj = todasLojas[i]
        const atual = lj.getString('token_admissao')
        if (!atual) {
          const codLimpo = lj
            .getString('codigo')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
          const tokenPadrao = codLimpo ? `${codLimpo}-${lj.id.substring(0, 4)}` : lj.id
          lj.set('token_admissao', tokenPadrao)
          app.save(lj)
        }
      }
    } catch (e) {
      console.log('Erro ao garantir token_admissao em lojas:', e)
    }

    // 3. Garantir listRule/viewRule pública para cargos (necessário no form público de admissão)
    try {
      const cargosCol = app.findCollectionByNameOrId('cargos')
      cargosCol.listRule = ''
      cargosCol.viewRule = ''
      app.save(cargosCol)
    } catch (e) {
      console.log('Erro ao atualizar access rules de cargos:', e)
    }

    // 4. Garantir createRule pública para notificacoes (para que envio público possa notificar o RH)
    try {
      const notifCol = app.findCollectionByNameOrId('notificacoes')
      notifCol.createRule = ''
      app.save(notifCol)
    } catch (e) {
      console.log('Erro ao atualizar access rules de notificacoes:', e)
    }
  },
  (app) => {
    // Reverter regras se necessário
  },
)
