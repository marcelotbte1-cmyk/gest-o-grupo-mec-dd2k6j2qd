migrate(
  (app) => {
    // 1. Ampliar enum tipo de ocorrencias se necessário (adicionar 'Divergência de fundo de troco')
    try {
      const ocorrenciasCol = app.findCollectionByNameOrId('ocorrencias')
      const tipoField = ocorrenciasCol.fields.getByName('tipo')
      if (tipoField && Array.isArray(tipoField.values)) {
        const novosTipos = [
          'Falta de caixa',
          'Sobra de caixa',
          'Divergência PDV',
          'Divergência Cielo',
          'Divergência Rede',
          'Divergência Itaú',
          'PIX',
          'Voucher',
          'iFood',
          'Temperatura irregular',
          'Depósito/Envelope divergente',
          'Divergência de fundo de troco',
          'Outros',
        ]
        tipoField.values = novosTipos
        tipoField.maxSelect = novosTipos.length
        app.save(ocorrenciasCol)
      }
    } catch (e) {
      console.log('Erro ao atualizar enum ocorrencias:', e)
    }

    // 2. Adicionar campo 'd_plus_deposito' em configuracoes_loja ou lojas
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
      console.log('Erro ao adicionar d_plus_deposito em lojas:', e)
    }

    // Adicionar também hash_dedup em movimentacoes_bancarias para garantir idempotência do extrato
    try {
      const movBancoCol = app.findCollectionByNameOrId('movimentacoes_bancarias')
      if (!movBancoCol.fields.getByName('hash_dedup')) {
        movBancoCol.fields.add(
          new TextField({
            name: 'hash_dedup',
            required: false,
          }),
        )
        app.save(movBancoCol)
      }
    } catch (e) {
      console.log('Erro ao adicionar hash_dedup em movimentacoes_bancarias:', e)
    }

    // Adicionar hash_dedup em transacoes_adquirente para garantir idempotência de importação
    try {
      const transAdqCol = app.findCollectionByNameOrId('transacoes_adquirente')
      if (!transAdqCol.fields.getByName('hash_dedup')) {
        transAdqCol.fields.add(
          new TextField({
            name: 'hash_dedup',
            required: false,
          }),
        )
        app.save(transAdqCol)
      }
    } catch (e) {
      console.log('Erro ao adicionar hash_dedup em transacoes_adquirente:', e)
    }

    // 3. Seed dos PDVs da L01 (Cacau Show Taubaté Shopping):
    // PDV 01 = 1.100,00; PDV 02 = 200,00; PDV 03 = 200,00; PDV 05 = 0,00
    try {
      let loja01 = null
      try {
        loja01 = app.findFirstRecordByData('lojas', 'codigo', 'Loja 01')
      } catch (_) {
        try {
          loja01 = app.findFirstRecordByData('lojas', 'codigo', 'L01')
        } catch (_) {}
      }

      if (loja01) {
        const pdvsCol = app.findCollectionByNameOrId('pdvs')
        const pdvsL01Config = [
          { codigo: 'PDV01', fundo_fixo: 1100, fornecedor: 'Software Show' },
          { codigo: 'PDV02', fundo_fixo: 200, fornecedor: 'Software Show' },
          { codigo: 'PDV03', fundo_fixo: 200, fornecedor: 'Software Show' },
          { codigo: 'PDV05', fundo_fixo: 0, fornecedor: 'Software Show' },
        ]

        for (const cfg of pdvsL01Config) {
          try {
            // Tenta encontrar por loja_id e codigo
            const records = app.findRecordsByFilter(
              'pdvs',
              `loja_id = '${loja01.id}' && (codigo = '${cfg.codigo}' || codigo = '${cfg.codigo.replace('0', ' 0')}')`,
              '',
              1,
              0,
            )
            if (records && records.length > 0) {
              const rec = records[0]
              rec.set('fundo_fixo', cfg.fundo_fixo)
              rec.set('ativo', true)
              app.save(rec)
            } else {
              const rec = new Record(pdvsCol)
              rec.set('loja_id', loja01.id)
              rec.set('codigo', cfg.codigo)
              rec.set('fornecedor', cfg.fornecedor)
              rec.set('fundo_fixo', cfg.fundo_fixo)
              rec.set('ativo', true)
              app.save(rec)
            }
          } catch (pdvErr) {
            console.log('Erro ao configurar PDV ' + cfg.codigo + ':', pdvErr)
          }
        }
      }
    } catch (e) {
      console.log('Erro ao semear PDVs L01:', e)
    }

    // 4. Rotina de recálculo de fechamentos com reforço indevidamente agregado
    // Procura por itens de fechamento com descrição/origem de reforço ou fecha que tenham reforço
    let fechamentosCorrigidos = 0
    let valorTotalCorrigido = 0

    try {
      // Verifica se existem fechamento_itens vinculados a meios com nome 'Reforço' ou origem ~ 'reforco'
      const itensReforco = app.findRecordsByFilter(
        'fechamento_itens',
        "origem ~ 'reforco' || origem ~ 'reforço'",
        '',
        500,
        0,
      )

      for (const item of itensReforco) {
        const fechId = item.get('fechamento_id')
        const val = item.get('valor') || 0
        if (fechId && val > 0) {
          try {
            const fech = app.findFirstRecordByData('fechamentos', 'id', fechId)
            const totDia = fech.get('total_dia') || 0
            const totPdv = fech.get('total_pdv') || 0

            fech.set('total_dia', Math.max(0, Math.round((totDia - val) * 100) / 100))
            fech.set('total_pdv', Math.max(0, Math.round((totPdv - val) * 100) / 100))
            app.save(fech)

            fechamentosCorrigidos++
            valorTotalCorrigido += val
          } catch (_) {}
        }
      }

      console.log(
        `[Migração 0083] Recálculo concluído: ${fechamentosCorrigidos} fechamentos corrigidos, total R$ ${valorTotalCorrigido.toFixed(2)} removidos do faturamento.`,
      )
    } catch (err) {
      console.log('Erro na rotina de recálculo de reforço:', err)
    }
  },
  (app) => {
    // Reversão básica
    try {
      const lojasCol = app.findCollectionByNameOrId('lojas')
      const f = lojasCol.fields.getByName('d_plus_deposito')
      if (f) {
        lojasCol.fields.remove(f)
        app.save(lojasCol)
      }
    } catch (_) {}
  },
)
