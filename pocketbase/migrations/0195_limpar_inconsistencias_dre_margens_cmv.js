/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Verificar se a tabela dre_margens_cmv existe
    if (!app.hasTable('dre_margens_cmv')) {
      return
    }

    const lojas = app.findAllRecords('lojas')

    // Determina a operação da loja conforme regras de segmento / nome / código:
    // Segmento: Franquia Cacau Show -> cacau_show
    // Segmento: Franquia da Havaianas -> havaianas
    // Segmento: Multimarcas Vestuário -> under_down
    // Segmento: Doceria e Cafeteria -> pingo_doce
    function identificarOperacao(loja) {
      const seg = (loja.getString('segmento') || '').toLowerCase()
      const nome = (loja.getString('nome') || '').toLowerCase()
      const cod = (loja.getString('codigo') || '').toUpperCase()

      if (seg.includes('cacau') || nome.includes('cacau') || cod === 'CANAIS') {
        return { codigo: 'cacau_show', nome: 'Cacau Show' }
      }
      if (seg.includes('havaianas') || nome.includes('havaianas')) {
        return { codigo: 'havaianas', nome: 'Havaianas' }
      }
      if (seg.includes('pingo') || nome.includes('pingo') || seg.includes('doceria')) {
        return { codigo: 'pingo_doce', nome: 'Pingo Doce' }
      }
      if (
        seg.includes('under') ||
        nome.includes('under') ||
        seg.includes('vestuário') ||
        seg.includes('vestuario')
      ) {
        return { codigo: 'under_down', nome: 'Under Down' }
      }
      return { codigo: 'cacau_show', nome: 'Cacau Show' }
    }

    const mapaLojaOperacao = new Map()
    for (let i = 0; i < lojas.length; i++) {
      const l = lojas[i]
      mapaLojaOperacao.set(l.id, identificarOperacao(l))
    }

    const todasMargens = app.findAllRecords('dre_margens_cmv')

    // Passo A: Identificar registros com operacao_codigo inconsistente com a loja
    // e excluir.
    const registrosRestantes = []

    for (let i = 0; i < todasMargens.length; i++) {
      const reg = todasMargens[i]
      const lojaId = reg.getString('loja_id')
      const operacaoCodigo = reg.getString('operacao_codigo')

      if (lojaId && mapaLojaOperacao.has(lojaId)) {
        const opCorreta = mapaLojaOperacao.get(lojaId)
        if (operacaoCodigo !== opCorreta.codigo) {
          // Registro inconsistente (ex.: loja Cacau Show com operacao pingo_doce): excluir
          app.delete(reg)
          continue
        }
      }
      registrosRestantes.push(reg)
    }

    // Passo B: Para duplicatas restantes do mesmo par (competencia, loja_id, operacao_codigo),
    // manter apenas o registro com updated mais recente e excluir os mais antigos.
    const mapaPares = new Map() // chave: `${competencia}_${loja_id}_${operacao_codigo}` => array de records

    for (let i = 0; i < registrosRestantes.length; i++) {
      const reg = registrosRestantes[i]
      const comp = reg.getString('competencia')
      const lojaId = reg.getString('loja_id')
      const opCod = reg.getString('operacao_codigo')
      const chave = `${comp}_${lojaId}_${opCod}`

      if (!mapaPares.has(chave)) {
        mapaPares.set(chave, [])
      }
      mapaPares.get(chave).push(reg)
    }

    mapaPares.forEach((records) => {
      if (records.length <= 1) return

      // Ordena por data (updated || created) decrescente: o mais recente fica no índice 0
      records.sort((a, b) => {
        const dtA = a.getString('updated') || a.getString('created') || ''
        const dtB = b.getString('updated') || b.getString('created') || ''
        if (dtA > dtB) return -1
        if (dtA < dtB) return 1
        return 0
      })

      // Exclui todos a partir do índice 1
      for (let j = 1; j < records.length; j++) {
        app.delete(records[j])
      }
    })
  },
  (app) => {
    // Migração de saneamento de dados; rollback não recria dados inconsistentes
  },
)
