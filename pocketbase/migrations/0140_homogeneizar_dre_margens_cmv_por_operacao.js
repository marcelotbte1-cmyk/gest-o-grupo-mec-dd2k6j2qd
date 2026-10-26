/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const collectionMargens = app.findCollectionByNameOrId('dre_margens_cmv')
    const lojas = app.findAllRecords('lojas')

    // Mapeia cada loja para sua operacao_codigo e operacao_nome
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
    // Para cada grupo, descobre o registro mais recente (maior updated / created)
    const grupos = new Map() // chave: `${competencia}_${operacaoCodigo}` => { margemMaisRecente, maiorData, registros: [] }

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
          lojasMapeadas: new Map(), // loja_id => record
        })
      }

      const g = grupos.get(chave)
      g.lojasMapeadas.set(lojaId, reg)

      if (dt >= g.dataRecente) {
        g.dataRecente = dt
        g.margem = margemVal
      }
    }

    // Para cada grupo (competencia + operacao), homogeneiza todas as lojas da operacao
    grupos.forEach((info) => {
      const lojasDaOp = lojasPorOperacao.get(info.operacaoCodigo) || []
      const opInfo = (lojasDaOp.length > 0 && mapaLojaOperacao.get(lojasDaOp[0].id)) || {
        codigo: info.operacaoCodigo,
        nome:
          info.operacaoCodigo === 'cacau_show'
            ? 'Cacau Show'
            : info.operacaoCodigo === 'pingo_doce'
              ? 'Pingo Doce'
              : info.operacaoCodigo === 'havaianas'
                ? 'Havaianas'
                : 'Under Down',
      }

      lojasDaOp.forEach((loja) => {
        const regExistente = info.lojasMapeadas.get(loja.id)
        if (regExistente) {
          if (
            Math.abs(regExistente.getFloat('margem_cmv_percentual') - info.margem) > 0.0001 ||
            regExistente.getString('operacao_codigo') !== opInfo.codigo
          ) {
            regExistente.set('margem_cmv_percentual', info.margem)
            regExistente.set('operacao_codigo', opInfo.codigo)
            regExistente.set('operacao_nome', opInfo.nome)
            regExistente.set(
              'observacao',
              'Homogeneizado por operacao/competencia (valor mais recente do grupo)',
            )
            app.save(regExistente)
          }
        } else {
          // Cria para lojas faltantes da mesma operacao
          const novo = new Record(collectionMargens)
          novo.set('competencia', info.competencia)
          novo.set('loja_id', loja.id)
          novo.set('operacao_codigo', opInfo.codigo)
          novo.set('operacao_nome', opInfo.nome)
          novo.set('margem_cmv_percentual', info.margem)
          novo.set('observacao', 'Criado por homogeneizacao do grupo de lojas da operacao')
          app.save(novo)
        }
      })
    })
  },
  (app) => {
    // Nao ha rollback destrutivo para homogeneizacao de valores
  },
)
