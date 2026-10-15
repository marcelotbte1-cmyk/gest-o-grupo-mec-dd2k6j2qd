migrate(
  (app) => {
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')

      // 1. Adicionar campo 'apelidos' (JSON) na coleção lojas caso não exista
      if (!lojasCol.fields.getByName('apelidos')) {
        lojasCol.fields.add(
          new JSONField({
            name: 'apelidos',
            required: false,
          }),
        )
        app.save(lojasCol)
      }

      // 2. Apelidos plausíveis para as lojas existentes
      // DECISÃO DO USUÁRIO: "SP TAUBATE CENTRO" pertence à Loja 02 (Cacau Show Centro I).
      // A Loja 07 (Taubaté Centro II) tem rótulo próprio no relatório (ex: "TAUBATE CENTRO II"), sem conflito.
      const apelidosPorLoja = {
        'Loja 01': [
          'SP TAUBATE SHOPPING',
          'TAUBATE SHOPPING',
          'CACAU SHOW TAUBATE SHOPPING',
          'L01',
          'L1',
        ],
        'Loja 02': [
          'SP TAUBATE CENTRO',
          'TAUBATE CENTRO I',
          'CACAU SHOW CENTRO I',
          'CENTRO I',
          'L02',
          'L2',
        ],
        'Loja 03': ['UNDER DOWN', 'UNDER DOWN TAUBATE', 'L03', 'L3'],
        'Loja 04': ['HAVAIANAS TAUBATE SHOPPING', 'HAV TAUBATE SHOPPING', 'L04', 'L4'],
        'Loja 05': [
          'CACAU SHOW SHOPPING PATIO PINDA',
          'PATIO PINDA CACAU',
          'SHOPPING PATIO PINDA',
          'PINDA SHOPPING',
          'L05',
          'L5',
        ],
        'Loja 06': ['PINGO DOCE TAUBATE SHOPPING', 'PINGO DOCE SHOPPING', 'L06', 'L6'],
        'Loja 07': [
          'SP TAUBATE CENTRO II',
          'TAUBATE CENTRO II',
          'CACAU SHOW TAUBATE CENTRO II',
          'CENTRO II',
          'L07',
          'L7',
        ],
        'Loja 08': ['CACAU SHOW SANTA TERESINHA', 'SANTA TERESINHA', 'STA TERESINHA', 'L08', 'L8'],
        'Loja 09': ['HAVAIANAS TAUBATE CENTRO', 'HAV TAUBATE CENTRO', 'L09', 'L9'],
        'Loja 10': ['HAVAIANAS SHOPPING PATIO PINDA', 'HAV PATIO PINDA', 'HAVAIANAS PINDA', 'L10'],
        'Loja 11': ['PINGO DOCE TAUBATE CENTRO', 'PINGO DOCE CENTRO', 'L11'],
        CANAIS: ['CANAIS', 'VENDAS CORPORATIVAS'],
        RET: ['RETAGUARDA', 'ESCRITORIO', 'MATRIZ'],
      }

      const todasLojas = app.findRecordsByFilter('lojas', '1 = 1', 'codigo', 100, 0)
      for (let i = 0; i < todasLojas.length; i++) {
        const record = todasLojas[i]
        const cod = record.getString('codigo')
        const apelidosSugeridos = apelidosPorLoja[cod] || []

        // Mesclar com apelidos já existentes (se houver)
        let apelidosAtuais = []
        try {
          const val = record.get('apelidos')
          if (Array.isArray(val)) {
            apelidosAtuais = val
          } else if (typeof val === 'string' && val.trim().startsWith('[')) {
            apelidosAtuais = JSON.parse(val)
          }
        } catch (_) {}

        const setUnicos = new Set()
        apelidosAtuais.forEach((a) => {
          if (a && typeof a === 'string') setUnicos.add(a.trim())
        })
        apelidosSugeridos.forEach((a) => {
          if (a && typeof a === 'string') setUnicos.add(a.trim())
        })

        // Garante que para a Loja 02 "SP TAUBATE CENTRO" sempre estará presente
        if (cod === 'Loja 02') {
          setUnicos.add('SP TAUBATE CENTRO')
        }

        const listaFinal = Array.from(setUnicos)
        record.set('apelidos', listaFinal)
        app.save(record)
      }
    } catch (e) {
      console.log('Erro na migration 0117_adicionar_apelidos_lojas:', e)
      throw e
    }
  },
  (app) => {
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      if (lojasCol.fields.getByName('apelidos')) {
        lojasCol.fields.removeByName('apelidos')
        app.save(lojasCol)
      }
    } catch (_) {}
  },
)
