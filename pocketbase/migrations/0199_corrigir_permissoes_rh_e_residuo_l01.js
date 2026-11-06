migrate(
  (app) => {
    // 1. Corrigir matriz de permissões granulares em parametros_rh para garantir RH com acesso a colaboradores
    try {
      const param = app.findFirstRecordByFilter(
        'parametros_rh',
        "chave = 'permissoes_granulares_config'",
      )
      if (param) {
        const valStr = param.get('valor') || ''
        if (valStr) {
          const config = JSON.parse(valStr)
          if (!config.RH) {
            config.RH = {}
          }
          config.RH.colaboradores = {
            visualizar: true,
            criar: true,
            editar: true,
            excluir: true,
          }
          param.set('valor', JSON.stringify(config))
          app.save(param)
        }
      }
    } catch (err) {
      console.warn('[MIGRATION 0199] Erro ao atualizar permissoes_granulares_config:', err)
    }

    // 2. Limpar resíduo do 03/11/2026 da Loja 01 (dy6oazr7q797mcx)
    try {
      const loja01 = app.findFirstRecordByFilter(
        'lojas',
        "codigo = 'Loja 01' || id = 'dy6oazr7q797mcx'",
      )
      if (loja01) {
        const regResiduo = app.findFirstRecordByFilter(
          'metas_distribuicao_diaria',
          `loja_id = '${loja01.id}' && data >= '2026-11-03 00:00:00' && data <= '2026-11-03 23:59:59'`,
        )
        if (regResiduo) {
          regResiduo.set('realizado_faturamento_dia', 0)
          regResiduo.set('realizado_tickets_dia', 0)
          regResiduo.set('realizado_tm_dia', 0)
          app.save(regResiduo)
        }

        // Recalcular meta mensal da L01 para 2026-11 somando a distribuição diária
        const metaMensal = app.findFirstRecordByFilter(
          'metas_mensais',
          `loja_id = '${loja01.id}' && competencia = '2026-11'`,
        )
        if (metaMensal) {
          const diasL01 = app.findRecordsByFilter(
            'metas_distribuicao_diaria',
            `loja_id = '${loja01.id}' && competencia = '2026-11'`,
          )
          let somaFat = 0
          let somaTks = 0
          for (let i = 0; i < diasL01.length; i++) {
            somaFat += Number(diasL01[i].get('realizado_faturamento_dia')) || 0
            somaTks += Number(diasL01[i].get('realizado_tickets_dia')) || 0
          }
          const tm = somaTks > 0 ? Math.round((somaFat / somaTks) * 100) / 100 : 0
          metaMensal.set('realizado_faturamento', Math.round(somaFat * 100) / 100)
          metaMensal.set('realizado_tickets', somaTks)
          metaMensal.set('realizado_tm', tm)
          app.save(metaMensal)
        }
      }
    } catch (errL01) {
      console.warn('[MIGRATION 0199] Erro ao limpar resíduo 03/11 da L01:', errL01)
    }
  },
  (app) => {},
)
