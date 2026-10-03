migrate(
  (app) => {
    // 1. Criar coleção 'fechamento_operacoes' se não existir
    try {
      let col = null
      try {
        col = app.findCollectionByNameOrId('fechamento_operacoes')
      } catch (_) {}

      if (!col) {
        col = new Collection({
          name: 'fechamento_operacoes',
          type: 'base',
          listRule: "@request.auth.id != ''",
          viewRule: "@request.auth.id != ''",
          createRule: "@request.auth.id != ''",
          updateRule: "@request.auth.id != ''",
          deleteRule: "@request.auth.id != ''",
          fields: [
            new TextField({ name: 'codigo', required: true }),
            new TextField({ name: 'nome', required: true }),
            new TextField({ name: 'software_pdv' }),
            new TextField({ name: 'software_retaguarda' }),
            new TextField({ name: 'status_implantacao' }), // 'ativo' | 'em_implantacao'
            new BoolField({ name: 'ativo' }),
            new JSONField({ name: 'configuracoes' }),
          ],
        })
        app.save(col)
      }

      // Seed das 4 operações do Grupo MeC
      const operacoesIniciais = [
        {
          codigo: 'cacau_show',
          nome: 'Cacau Show',
          software_pdv: 'Software Show + Mazza (Revenda)',
          software_retaguarda: 'Master Retail',
          status_implantacao: 'ativo',
          ativo: true,
          configuracoes: {
            permite_mazza: true,
            permite_ifood: true,
            permite_moedas: true,
            reforco_como_fundo: true,
            sangria_caixinha_automatica: true,
            dias_tolerancia_deposito: 1,
            max_pdvs: 4,
          },
        },
        {
          codigo: 'havaianas',
          nome: 'Havaianas',
          software_pdv: 'CIGAM',
          software_retaguarda: 'CIGAM Retaguarda',
          status_implantacao: 'em_implantacao',
          ativo: false,
          configuracoes: {},
        },
        {
          codigo: 'pingo_doce',
          nome: 'Pingo Doce',
          software_pdv: 'Datacaixa',
          software_retaguarda: 'Datacaixa Gestão',
          status_implantacao: 'em_implantacao',
          ativo: false,
          configuracoes: {},
        },
        {
          codigo: 'under_down',
          nome: 'Under Down',
          software_pdv: 'Gestão Click',
          software_retaguarda: 'Gestão Click',
          status_implantacao: 'em_implantacao',
          ativo: false,
          configuracoes: {},
        },
      ]

      for (const op of operacoesIniciais) {
        try {
          const existing = app.findRecordsByFilter(
            'fechamento_operacoes',
            `codigo = '${op.codigo}'`,
            '',
            1,
            0,
          )
          if (!existing || existing.length === 0) {
            const rec = new Record(col)
            rec.set('codigo', op.codigo)
            rec.set('nome', op.nome)
            rec.set('software_pdv', op.software_pdv)
            rec.set('software_retaguarda', op.software_retaguarda)
            rec.set('status_implantacao', op.status_implantacao)
            rec.set('ativo', op.ativo)
            rec.set('configuracoes', op.configuracoes)
            app.save(rec)
          }
        } catch (_) {}
      }
    } catch (e) {
      console.log('Erro ao criar/semear fechamento_operacoes:', e)
    }

    // 2. Expandir coleção fechamentos para acomodar os novos dados da conciliação e auditoria
    try {
      const fechCol = app.findCollectionByNameOrId('fechamentos')

      const camposAdicionar = [
        { name: 'responsavel_nome', field: new TextField({ name: 'responsavel_nome' }) },
        { name: 'total_loja', field: new NumberField({ name: 'total_loja' }) },
        { name: 'total_mazza', field: new NumberField({ name: 'total_mazza' }) },
        { name: 'total_dinheiro', field: new NumberField({ name: 'total_dinheiro' }) },
        { name: 'total_cartao', field: new NumberField({ name: 'total_cartao' }) },
        { name: 'total_pix', field: new NumberField({ name: 'total_pix' }) },
        { name: 'total_ifood', field: new NumberField({ name: 'total_ifood' }) },
        { name: 'total_moedas', field: new NumberField({ name: 'total_moedas' }) },
        { name: 'total_sangria', field: new NumberField({ name: 'total_sangria' }) },
        {
          name: 'total_sangria_caixinha',
          field: new NumberField({ name: 'total_sangria_caixinha' }),
        },
        { name: 'total_reforco', field: new NumberField({ name: 'total_reforco' }) },
        { name: 'total_envelope', field: new NumberField({ name: 'total_envelope' }) },
        { name: 'meta_dia_esperada', field: new NumberField({ name: 'meta_dia_esperada' }) },
        { name: 'meta_atingimento_pct', field: new NumberField({ name: 'meta_atingimento_pct' }) },
        { name: 'detalhes_conciliacao', field: new JSONField({ name: 'detalhes_conciliacao' }) },
        { name: 'detalhes_pdvs', field: new JSONField({ name: 'detalhes_pdvs' }) },
        {
          name: 'status_conciliacao_texto',
          field: new TextField({ name: 'status_conciliacao_texto' }),
        },
        { name: 'conciliado_financeiro', field: new BoolField({ name: 'conciliado_financeiro' }) },
      ]

      for (const item of camposAdicionar) {
        if (!fechCol.fields.getByName(item.name)) {
          fechCol.fields.add(item.field)
        }
      }
      app.save(fechCol)
    } catch (e) {
      console.log('Erro ao expandir campos de fechamentos:', e)
    }

    // 3. Criar coleção 'ifood_vendas' para importação de extrato/relatório da plataforma iFood
    try {
      let ifoodCol = null
      try {
        ifoodCol = app.findCollectionByNameOrId('ifood_vendas')
      } catch (_) {}

      if (!ifoodCol) {
        const lojasCol = app.findCollectionByNameOrId('lojas')
        ifoodCol = new Collection({
          name: 'ifood_vendas',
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
            new TextField({ name: 'pedido_id' }),
            new NumberField({ name: 'valor_bruto', required: true }),
            new NumberField({ name: 'taxa_plataforma' }),
            new NumberField({ name: 'valor_liquido' }),
            new TextField({ name: 'status' }), // 'Concluído' | 'Cancelado'
            new TextField({ name: 'origem_arquivo' }),
            new TextField({ name: 'hash_dedup' }),
          ],
        })
        app.save(ifoodCol)
      }
    } catch (e) {
      console.log('Erro ao criar ifood_vendas:', e)
    }
  },
  (app) => {
    // Reversão
    try {
      const col = app.findCollectionByNameOrId('fechamento_operacoes')
      if (col) app.delete(col)
    } catch (_) {}
    try {
      const ifoodCol = app.findCollectionByNameOrId('ifood_vendas')
      if (ifoodCol) app.delete(ifoodCol)
    } catch (_) {}
  },
)
