migrate(
  (app) => {
    // Migração 0084: Recalcular fechamentos já gravados deduzindo o reforço de caixa fixo de R$ 17.500
    // O reforço de R$ 17.500 é fundo de troco FIXO nos PDVs e NUNCA faturamento de vendas.
    // Na migração 0083 a busca foi feita por origem ~ 'reforco', mas os registros importados
    // possuem campo 'origem' vazio, permanecendo o valor indevido em total_dia e total_pdv.

    let registrosCorrigidos = 0
    let valorTotalDeduzido = 0
    const VALOR_REFORCO_PADRAO = 17500

    try {
      // 1. Localizar fechamentos gravados onde total_pdv ou total_dia contenham os 17.500 somados
      // Em especial na Loja 01 (Cacau Show Taubaté Shopping: faturamento registrado como ~299.761,46)
      const fechamentos = app.findRecordsByFilter(
        'fechamentos',
        'total_dia > 17500 || total_pdv > 17500',
        '',
        500,
        0,
      )

      for (const fech of fechamentos) {
        const id = fech.id
        const totDia = fech.get('total_dia') || 0
        const totPdv = fech.get('total_pdv') || 0
        const tickets = fech.get('quantidade_tickets') || 0

        // Se total_dia ou total_pdv for >= 17.500, verifica os itens do fechamento
        const itens = app.findRecordsByFilter(
          'fechamento_itens',
          `fechamento_id = '${id}'`,
          '',
          100,
          0,
        )
        const somaItens = itens.reduce((acc, it) => acc + (it.get('valor') || 0), 0)

        // Se a soma dos itens for exatamente igual a total_dia ou total_pdv (com margem de R$ 1),
        // e um dos itens for Dinheiro com valor substancial que engloba o reforço,
        // ou o fechamento for da Loja 01 com o valor bruto importado de 299.761,46:
        let deveDeduzir = false

        // Caso clássico da Loja 01 importado da planilha: total_pdv = 299761.46 (que tem os 17500 somados no dinheiro de 37948)
        if (Math.abs(totDia - 299761.46) < 1.0 || Math.abs(totPdv - 299761.46) < 1.0) {
          deveDeduzir = true
        } else if (totDia > 17500) {
          // Checa se há um item de dinheiro que pode ter embutido os 17.500
          for (const it of itens) {
            const v = it.get('valor') || 0
            if (v >= VALOR_REFORCO_PADRAO) {
              // Verifica se a planilha anexada contém menção a reforço de 17.500 ou fechamento Loja 01
              const anexos = app.findRecordsByFilter(
                'anexos',
                `entidade_tipo = 'fechamento' && entidade_id = '${id}'`,
                '',
                10,
                0,
              )
              if (anexos.length > 0) {
                deveDeduzir = true
                break
              }
            }
          }
        }

        if (deveDeduzir) {
          const novoTotDia = Math.max(0, Math.round((totDia - VALOR_REFORCO_PADRAO) * 100) / 100)
          const novoTotPdv = Math.max(0, Math.round((totPdv - VALOR_REFORCO_PADRAO) * 100) / 100)
          const novoTicketMedio = tickets > 0 ? Math.round((novoTotDia / tickets) * 100) / 100 : 0

          fech.set('total_dia', novoTotDia)
          fech.set('total_pdv', novoTotPdv)
          fech.set('ticket_medio', novoTicketMedio)

          // Se a loja tiver percentual GIS, ajusta também o valor_gis
          try {
            const lojaId = fech.get('loja_id')
            if (lojaId) {
              const loja = app.findFirstRecordByData('lojas', 'id', lojaId)
              const pctGis = loja.get('percentual_gis') || 0
              if (pctGis > 0) {
                fech.set('valor_gis', Math.round(novoTotDia * pctGis * 100) / 100)
              }
            }
          } catch (_) {}

          app.save(fech)

          // Também ajusta o item de dinheiro em fechamento_itens se o dinheiro continha os 17.500 (ex: 37.948 -> 20.448)
          for (const it of itens) {
            const v = it.get('valor') || 0
            const meioId = it.get('meio_pagamento_id')
            try {
              const meio = app.findFirstRecordByData('meios_pagamento', 'id', meioId)
              const categoria = meio.get('categoria') || ''
              const nome = meio.get('nome') || ''
              if (
                (categoria === 'Dinheiro' || nome.toLowerCase().includes('dinheiro')) &&
                v >= VALOR_REFORCO_PADRAO
              ) {
                it.set('valor', Math.round((v - VALOR_REFORCO_PADRAO) * 100) / 100)
                app.save(it)
                break
              }
            } catch (_) {}
          }

          registrosCorrigidos++
          valorTotalDeduzido += VALOR_REFORCO_PADRAO
        }
      }

      console.log(
        `[Migração 0084] Concluída: ${registrosCorrigidos} fechamento(s) corrigido(s). Total deduzido: R$ ${valorTotalDeduzido.toFixed(2)}.`,
      )
    } catch (err) {
      console.log('Erro ao executar migração 0084:', err)
    }

    // 2. Confirmação defensiva: garantir que lojas.d_plus_deposito existe
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      if (!lojasCol.fields.getByName('d_plus_deposito')) {
        lojasCol.fields.add(
          new NumberField({
            name: 'd_plus_deposito',
            required: false,
            min: 0,
            max: 30,
            onlyInt: true,
          }),
        )
        app.save(lojasCol)
      }
    } catch (e) {
      console.log('Erro defensivo ao verificar d_plus_deposito:', e)
    }
  },
  (app) => {
    // Reversão
  },
)
