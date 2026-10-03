migrate(
  (app) => {
    // 1. Criar coleção 'conciliacao_lancamentos' para os valores externos de conciliação por loja + data
    try {
      let concCol = null
      try {
        concCol = app.findCollectionByNameOrId('conciliacao_lancamentos')
      } catch (_) {}

      if (!concCol) {
        const lojasCol = app.findCollectionByNameOrId('lojas')
        concCol = new Collection({
          name: 'conciliacao_lancamentos',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: "@request.auth.id != ''",
          fields: [
            new RelationField({
              name: 'loja_id',
              collectionId: lojasCol.id,
              required: true,
              maxSelect: 1,
            }),
            new DateField({ name: 'data', required: true }),
            new TextField({ name: 'chave_dedup' }), // loja_id_YYYY-MM-DD
            new JSONField({ name: 'valores' }), // { dinheiro, cartao_cred_1x, cartao_cred_parc, cartao_deb, pix_tef, pix_pos, alimentacao_tef, pos_deb, pos_cred, pos_cred_parc, ifood, ecommerce, mazza_dinheiro, boleto }
            new TextField({ name: 'observacoes' }),
            new RelationField({
              name: 'atualizado_por_id',
              collectionId: '_pb_users_auth_',
              maxSelect: 1,
            }),
            new AutodateField({ name: 'created', onCreate: true, onUpdate: false }),
            new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
          ],
        })
        app.save(concCol)

        try {
          concCol.addIndex('idx_conc_lanc_chave', true, 'chave_dedup', '')
          concCol.addIndex('idx_conc_lanc_loja_data', false, 'loja_id, data', '')
          app.save(concCol)
        } catch (idxErr) {
          console.log('Aviso ao criar índices em conciliacao_lancamentos:', idxErr)
        }
      }
    } catch (e) {
      console.log('Erro ao criar coleção conciliacao_lancamentos:', e)
    }

    // 2. Criar coleção 'mazza_sessoes' para registrar o detalhamento de sessões e vendas por meio de pagamento do Mazza
    try {
      let mazzaCol = null
      try {
        mazzaCol = app.findCollectionByNameOrId('mazza_sessoes')
      } catch (_) {}

      if (!mazzaCol) {
        const lojasCol = app.findCollectionByNameOrId('lojas')
        mazzaCol = new Collection({
          name: 'mazza_sessoes',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: "@request.auth.id != ''",
          fields: [
            new RelationField({
              name: 'loja_id',
              collectionId: lojasCol.id,
              required: true,
              maxSelect: 1,
            }),
            new DateField({ name: 'data', required: true }),
            new TextField({ name: 'sessao' }), // ex: "292"
            new TextField({ name: 'caixa' }), // ex: "Caixa 1" ou "790 - Caixa 1"
            new TextField({ name: 'operador' }), // ex: "Bianca Pereira Baptista"
            new TextField({ name: 'abertura' }), // ex: "03/10/2026 09:30"
            // Meios de pagamento da sessão
            new NumberField({ name: 'boleto' }),
            new NumberField({ name: 'cartao_credito' }),
            new NumberField({ name: 'cartao_debito' }),
            new NumberField({ name: 'dinheiro' }),
            new NumberField({ name: 'pix' }),
            new NumberField({ name: 'total_meios' }),
            // Resumo em dinheiro
            new NumberField({ name: 'fundo_caixa' }),
            new NumberField({ name: 'recebimentos_dinheiro' }),
            new NumberField({ name: 'suprimentos' }),
            new NumberField({ name: 'sangrias' }),
            new NumberField({ name: 'sangrias_caixinha' }),
            new NumberField({ name: 'cancelamentos_dinheiro' }),
            new NumberField({ name: 'saldo_atual' }),
            // Resumo operacional
            new NumberField({ name: 'pedidos_qtd' }),
            new NumberField({ name: 'cancelamentos_qtd' }),
            new JSONField({ name: 'movimentacoes' }),
            new JSONField({ name: 'pedidos' }),
            new TextField({ name: 'origem_arquivo' }),
            new TextField({ name: 'hash_dedup' }),
            new AutodateField({ name: 'created', onCreate: true, onUpdate: false }),
            new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
          ],
        })
        app.save(mazzaCol)

        try {
          mazzaCol.addIndex('idx_mazza_sess_hash', false, 'hash_dedup', '')
          mazzaCol.addIndex('idx_mazza_sess_loja_data', false, 'loja_id, data', '')
          app.save(mazzaCol)
        } catch (idxErr) {
          console.log('Aviso ao criar índices em mazza_sessoes:', idxErr)
        }
      }
    } catch (e) {
      console.log('Erro ao criar coleção mazza_sessoes:', e)
    }

    // 3. Garantir campos adicionais de detalhe Mazza no fechamento (total_mazza_dinheiro, total_mazza_cartao_cred, etc.)
    try {
      const fechCol = app.findCollectionByNameOrId('fechamentos')
      const novosCampos = [
        { name: 'total_mazza_dinheiro', field: new NumberField({ name: 'total_mazza_dinheiro' }) },
        {
          name: 'total_mazza_cartao_cred',
          field: new NumberField({ name: 'total_mazza_cartao_cred' }),
        },
        {
          name: 'total_mazza_cartao_deb',
          field: new NumberField({ name: 'total_mazza_cartao_deb' }),
        },
        { name: 'total_mazza_pix', field: new NumberField({ name: 'total_mazza_pix' }) },
        { name: 'total_mazza_boleto', field: new NumberField({ name: 'total_mazza_boleto' }) },
        {
          name: 'detalhes_mazza_sessoes',
          field: new JSONField({ name: 'detalhes_mazza_sessoes' }),
        },
      ]

      for (const item of novosCampos) {
        if (!fechCol.fields.getByName(item.name)) {
          fechCol.fields.add(item.field)
        }
      }
      app.save(fechCol)
    } catch (e) {
      console.log('Erro ao adicionar campos Mazza em fechamentos:', e)
    }
  },
  (app) => {
    try {
      const concCol = app.findCollectionByNameOrId('conciliacao_lancamentos')
      if (concCol) app.delete(concCol)
    } catch (_) {}
    try {
      const mazzaCol = app.findCollectionByNameOrId('mazza_sessoes')
      if (mazzaCol) app.delete(mazzaCol)
    } catch (_) {}
  },
)
