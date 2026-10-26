migrate(
  (app) => {
    // Localizar o lançamento do FGTS editado de id '3m26ibcql1fuuel'
    // cujo valor é 141.42 e a parcela pendente correspondente ficou com 133.92
    try {
      const lanc = app.findRecordById('despesas_lancamentos', '3m26ibcql1fuuel')
      if (!lanc) return

      const valorLanc = lanc.getFloat('valor') // 141.42
      if (!valorLanc || valorLanc <= 0) return

      const parcelas = app.findRecordsByFilter(
        'despesas_parcelas',
        "lancamento_id = '3m26ibcql1fuuel' && status = 'Pendente'",
      )

      if (parcelas.length === 1) {
        const p = parcelas[0]
        const valAnt = p.getFloat('valor')
        if (Math.abs(valAnt - valorLanc) >= 0.01) {
          p.set('valor', valorLanc)
          app.save(p)

          // Trilha de auditoria no lançamento
          const histAtual = lanc.get('historico_auditoria') || []
          const histArr = Array.isArray(histAtual) ? histAtual : []
          histArr.push({
            data: new Date().toISOString(),
            usuario_id: lanc.getString('atualizado_por_id') || null,
            usuario_nome: lanc.getString('atualizado_por_nome') || 'Sistema',
            valor_anterior: valAnt,
            valor_novo: valorLanc,
            acao: 'edicao',
            detalhes:
              'Reprecificação automática da parcela pendente de FGTS para alinhar ao valor do lançamento (R$ 141,42)',
          })
          lanc.set('historico_auditoria', histArr)
          app.save(lanc)
        }
      }
    } catch (err) {
      console.log('Aviso ao sincronizar parcela FGTS na migração 0171:', err)
    }
  },
  (app) => {
    // Down migration no-op
  },
)
