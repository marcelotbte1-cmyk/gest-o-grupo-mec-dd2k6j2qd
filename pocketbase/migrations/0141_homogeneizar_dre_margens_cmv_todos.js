/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const collectionMargens = app.findCollectionByNameOrId('dre_margens_cmv')
    const lojas = app.findAllRecords('lojas')

    // Mapeia cada loja para sua operacao_codigo e operacao_nome canônicos
    function identificarOperacao(loja) {
      const cod = (loja.getString('codigo') || '').toUpperCase()
      const nome = (loja.getString('nome') || '').toLowerCase()

      if (cod === 'L06' || cod === 'L11' || nome.includes('pingo doce') || nome.includes('pingo')) {
        return { codigo: 'pingo_doce', nome: 'Pingo Doce' }
      }
      if (nome.includes('havaianas')) {
        return { codigo: 'havaianas', nome: 'Havaianas' }
      }
      if (nome.includes('under down') || nome.includes('underdown')) {
        return { codigo: 'under_down', nome: 'Under Down' }
      }
      return { codigo: 'cacau_show', nome: 'Cacau Show' }
    }

    const mapaLojaOperacao = new Map()
    const lojasPorOperacao = new Map()

    for (let i = 0; i < lojas.length; i++) {
      const l = lojas[i]
      const op = identificarOperacao(l)
      mapaLojaOperacao.set(l.id, op)

      if (!lojasPorOperacao.has(op.codigo)) {
        lojasPorOperacao.set(op.codigo, [])
      }
      lojasPorOperacao.get(op.codigo).push(l)
    }

    const todasMargens = app.findAllRecords('dre_margens_cmv')

    // Agrupa margens existentes por competencia + operacao_codigo
    // Pega o registro com maior data (updated ou created) para definir a margem do grupo
    const grupos = new Map() // chave: `${competencia}_${operacaoCodigo}` => { competencia, operacaoCodigo, margem, dataRecente, nome }

    for (let i = 0; i < todasMargens.length; i++) {
      const reg = todasMargens[i]
      const comp = reg.getString('competencia')
      let opCod = reg.getString('operacao_codigo')
      const lojaId = reg.getString('loja_id')

      if (!opCod && lojaId && mapaLojaOperacao.has(lojaId)) {
        opCod = mapaLojaOperacao.get(lojaId).codigo
      }
      if (!opCod) {
        opCod = 'cacau_show'
      }

      const chave = `${comp}_${opCod}`
      const dt = reg.getString('updated') || reg.getString('created') || ''
      const margemVal = reg.getFloat('margem_cmv_percentual')

      if (!grupos.has(chave)) {
        grupos.set(chave, {
          competencia: comp,
          operacaoCodigo: opCod,
          margem: margemVal,
          dataRecente: dt,
        })
      } else {
        const g = grupos.get(chave)
        if (dt >= g.dataRecente) {
          g.dataRecente = dt
          g.margem = margemVal
        }
      }
    }

    // 1. Atualiza TODOS os registros existentes na coleção cujo operacao_codigo coincida
    for (let i = 0; i < todasMargens.length; i++) {
      const reg = todasMargens[i]
      const comp = reg.getString('competencia')
      let opCod = reg.getString('operacao_codigo')
      const lojaId = reg.getString('loja_id')

      if (!opCod && lojaId && mapaLojaOperacao.has(lojaId)) {
        opCod = mapaLojaOperacao.get(lojaId).codigo
      }
      if (!opCod) opCod = 'cacau_show'

      const chave = `${comp}_${opCod}`
      const info = grupos.get(chave)
      if (info) {
        const margemAlvo = info.margem
        const opNome =
          opCod === 'cacau_show'
            ? 'Cacau Show'
            : opCod === 'pingo_doce'
              ? 'Pingo Doce'
              : opCod === 'havaianas'
                ? 'Havaianas'
                : 'Under Down'

        let precisaSalvar = false
        if (Math.abs(reg.getFloat('margem_cmv_percentual') - margemAlvo) > 0.0001) {
          reg.set('margem_cmv_percentual', margemAlvo)
          precisaSalvar = true
        }
        if (reg.getString('operacao_codigo') !== opCod) {
          reg.set('operacao_codigo', opCod)
          precisaSalvar = true
        }
        if (reg.getString('operacao_nome') !== opNome) {
          reg.set('operacao_nome', opNome)
          precisaSalvar = true
        }
        if (precisaSalvar) {
          reg.set(
            'observacao',
            'Homogeneizado por operacao/competencia (valor mais recente do grupo)',
          )
          app.save(reg)
        }
      }
    }

    // 2. Garante que cada loja da operação possua seu registro na competência
    grupos.forEach((info) => {
      const lojasDaOp = lojasPorOperacao.get(info.operacaoCodigo) || []
      const opNome =
        info.operacaoCodigo === 'cacau_show'
          ? 'Cacau Show'
          : info.operacaoCodigo === 'pingo_doce'
            ? 'Pingo Doce'
            : info.operacaoCodigo === 'havaianas'
              ? 'Havaianas'
              : 'Under Down'

      // Lista os loja_ids que já possuem registro para essa competencia + operacao
      const lojasComRegistro = new Set()
      const margensComp = app.findAllRecords('dre_margens_cmv')
      for (let j = 0; j < margensComp.length; j++) {
        const m = margensComp[j]
        if (
          m.getString('competencia') === info.competencia &&
          m.getString('operacao_codigo') === info.operacaoCodigo
        ) {
          lojasComRegistro.add(m.getString('loja_id'))
        }
      }

      lojasDaOp.forEach((loja) => {
        if (!lojasComRegistro.has(loja.id)) {
          const novo = new Record(collectionMargens)
          novo.set('competencia', info.competencia)
          novo.set('loja_id', loja.id)
          novo.set('operacao_codigo', info.operacaoCodigo)
          novo.set('operacao_nome', opNome)
          novo.set('margem_cmv_percentual', info.margem)
          novo.set('observacao', 'Criado por homogeneizacao do grupo de lojas da operacao')
          app.save(novo)
          lojasComRegistro.add(loja.id)
        }
      })
    })
  },
  (app) => {},
)
