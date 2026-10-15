migrate(
  (app) => {
    try {
      // 1. Atualizar apelidos da Loja 05 (Cacau Show Shopping Patio Pinda)
      // Adicionar: "SP PINDAMONHANGABA SH PATIO PINDA", "Pindamonhangaba Shopping Patio Pinda", "Patio Pinda"
      const loja05Records = app.findRecordsByFilter('lojas', 'codigo = "Loja 05"', '', 1, 0)
      if (loja05Records.length > 0) {
        const l05 = loja05Records[0]
        let apelidosAtuais = []
        try {
          const val = l05.get('apelidos')
          if (Array.isArray(val)) {
            apelidosAtuais = val
          } else if (typeof val === 'string' && val.trim().startsWith('[')) {
            apelidosAtuais = JSON.parse(val)
          }
        } catch (_) {}

        const novosApelidos = [
          'SP PINDAMONHANGABA SH PATIO PINDA',
          'Pindamonhangaba Shopping Patio Pinda',
          'Patio Pinda',
          'CACAU SHOW SHOPPING PATIO PINDA',
          'PATIO PINDA CACAU',
          'SHOPPING PATIO PINDA',
          'PINDA SHOPPING',
          'L05',
          'L5',
        ]

        const setUnicos = new Set()
        apelidosAtuais.forEach((a) => {
          if (a && typeof a === 'string') setUnicos.add(a.trim())
        })
        novosApelidos.forEach((a) => {
          if (a && typeof a === 'string') setUnicos.add(a.trim())
        })

        l05.set('apelidos', Array.from(setUnicos))
        app.save(l05)
      }

      // 2. Criar coleção loja_formas_pagamento_adicionais
      let colFormasAdicionais = null
      try {
        colFormasAdicionais = app.findCollectionByNameOrId('loja_formas_pagamento_adicionais')
      } catch (_) {
        colFormasAdicionais = null
      }

      const lojasColId = app.findCollectionByNameOrId('lojas').id

      if (!colFormasAdicionais) {
        colFormasAdicionais = new Collection({
          name: 'loja_formas_pagamento_adicionais',
          type: 'base',
          listRule: '@request.auth.id != ""',
          viewRule: '@request.auth.id != ""',
          createRule: '@request.auth.id != ""',
          updateRule: '@request.auth.id != ""',
          deleteRule: '@request.auth.id != ""',
          fields: [
            {
              name: 'loja_id',
              type: 'relation',
              required: true,
              collectionId: lojasColId,
              cascadeDelete: true,
              maxSelect: 1,
            },
            {
              name: 'nome_relatorio',
              type: 'text',
              required: true,
            },
            {
              name: 'chave_normalizada',
              type: 'text',
              required: true,
            },
            {
              name: 'tipo',
              type: 'select',
              required: true,
              values: ['cartao', 'dinheiro', 'eletronico', 'outro'],
              maxSelect: 1,
            },
            {
              name: 'categoria',
              type: 'text',
              required: false,
            },
            {
              name: 'conta_faturamento',
              type: 'bool',
              required: false,
            },
            {
              name: 'bandeiras',
              type: 'json',
              required: false,
            },
            {
              name: 'ativo',
              type: 'bool',
              required: false,
            },
            {
              name: 'observacoes',
              type: 'text',
              required: false,
            },
            {
              name: 'created',
              type: 'autodate',
              onCreate: true,
              onUpdate: false,
            },
            {
              name: 'updated',
              type: 'autodate',
              onCreate: true,
              onUpdate: true,
            },
          ],
          indexes: [
            'CREATE INDEX idx_formas_adic_loja ON loja_formas_pagamento_adicionais (loja_id)',
            'CREATE INDEX idx_formas_adic_chave ON loja_formas_pagamento_adicionais (loja_id, chave_normalizada)',
          ],
        })
        app.save(colFormasAdicionais)
      }

      // 3. Seed inicial da forma adicional na Loja 05:
      // "POS CREDITO-Pos Credito-Parc. 2x"
      if (loja05Records.length > 0) {
        const l05Id = loja05Records[0].id
        const nomeForma = 'POS CREDITO-Pos Credito-Parc. 2x'
        // Função de normalização alinhada com o parser
        const chaveNorm = 'poscreditoposcreditoparc2x'

        const existentes = app.findRecordsByFilter(
          'loja_formas_pagamento_adicionais',
          `loja_id = "${l05Id}" && chave_normalizada = "${chaveNorm}"`,
          '',
          1,
          0,
        )

        if (existentes.length === 0) {
          const recForma = new Record(colFormasAdicionais, {
            loja_id: l05Id,
            nome_relatorio: nomeForma,
            chave_normalizada: chaveNorm,
            tipo: 'cartao',
            categoria: 'Crédito',
            conta_faturamento: true,
            bandeiras: ['Mastercard', 'Visa'],
            ativo: true,
            observacoes: 'Forma adicional identificada no relatório do PDV da L05',
          })
          app.save(recForma)
        }
      }
    } catch (e) {
      console.log('Erro na migration 0119_apelidos_l05_e_formas_adicionais:', e)
      throw e
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('loja_formas_pagamento_adicionais')
      if (col) {
        app.delete(col)
      }
    } catch (_) {}
  },
)
