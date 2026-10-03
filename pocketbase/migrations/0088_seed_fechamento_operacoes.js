migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('fechamento_operacoes')
      if (!col) return

      const operacoes = [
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

      for (const op of operacoes) {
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
        } catch (e) {
          console.log('Erro ao semear operacao ' + op.codigo, e)
        }
      }
    } catch (err) {
      console.log('Erro geral seed fechamento_operacoes:', err)
    }
  },
  (app) => {
    try {
      const records = app.findRecordsByFilter('fechamento_operacoes', '', '', 10, 0)
      for (const r of records) {
        app.delete(r)
      }
    } catch (_) {}
  },
)
