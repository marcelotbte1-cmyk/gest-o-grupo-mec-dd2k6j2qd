migrate(
  (app) => {
    // Testar a persistência real dos 4 casos na coleção conciliacao_lancamentos
    const col = app.findCollectionByNameOrId('conciliacao_lancamentos')
    const loja = app.findFirstRecordByData('lojas', 'codigo', 'Loja 01')
    const user = app.findFirstRecordByData('_pb_users_auth_', 'email', 'marcelotbte1@gmail.com')

    const resultados = {}

    // Caso 1: Importação Cielo (Débito TEF, Crédito TEF 1x, Crédito TEF Parc, PIX TEF)
    try {
      const chave1 = `${loja.id}_2026-09-01`
      const rec1 = new Record(col)
      rec1.set('loja_id', loja.id)
      rec1.set('data', '2026-09-01 00:00:00.000Z')
      rec1.set('chave_dedup', chave1)
      rec1.set('valores', {
        cartaoDebTef: 100,
        cartaoCred1x: 250,
        cartaoCredParc: 300,
        pixTef: 80,
        totalDia: 730,
      })
      rec1.set('taxas_operadoras', {
        cielo: { totalTaxas: 22.3, atualizadoEm: '2026-10-03T20:25:00.000Z' },
      })
      rec1.set('ultima_fonte_importada', 'cielo')
      rec1.set('atualizado_por_id', user.id)
      app.save(rec1)
      resultados.caso1_cielo = { ok: true, id: rec1.id }
    } catch (e) {
      resultados.caso1_cielo = { ok: false, err: e.message || String(e) }
    }

    // Caso 2: Importação Alelo (Alimentação TEF) no mesmo dia (atualiza e mescla)
    try {
      const chave2 = `${loja.id}_2026-09-01`
      const rec2 = app.findFirstRecordByData('conciliacao_lancamentos', 'chave_dedup', chave2)
      const val = rec2.get('valores') || {}
      val.alimentacaoTef = 120
      let total = 0
      for (const [k, v] of Object.entries(val)) {
        if (k !== 'totalDia') total += Number(v) || 0
      }
      val.totalDia = Math.round(total * 100) / 100
      rec2.set('valores', val)
      const taxas = rec2.get('taxas_operadoras') || {}
      taxas.alelo = { totalTaxas: 6, atualizadoEm: '2026-10-03T20:25:00.000Z' }
      rec2.set('taxas_operadoras', taxas)
      rec2.set('ultima_fonte_importada', 'alelo')
      app.save(rec2)
      resultados.caso2_alelo = { ok: true, totalDia: val.totalDia }
    } catch (e) {
      resultados.caso2_alelo = { ok: false, err: e.message || String(e) }
    }

    // Caso 3: Importação iFood (coluna iFood) no mesmo dia (atualiza e mescla)
    try {
      const chave3 = `${loja.id}_2026-09-01`
      const rec3 = app.findFirstRecordByData('conciliacao_lancamentos', 'chave_dedup', chave3)
      const val = rec3.get('valores') || {}
      val.ifood = 107.9
      let total = 0
      for (const [k, v] of Object.entries(val)) {
        if (k !== 'totalDia') total += Number(v) || 0
      }
      val.totalDia = Math.round(total * 100) / 100
      rec3.set('valores', val)
      const taxas = rec3.get('taxas_operadoras') || {}
      taxas.ifood = { totalTaxas: 25.3, atualizadoEm: '2026-10-03T20:25:00.000Z' }
      rec3.set('taxas_operadoras', taxas)
      rec3.set('ultima_fonte_importada', 'ifood')
      app.save(rec3)
      resultados.caso3_ifood = { ok: true, totalDia: val.totalDia }
    } catch (e) {
      resultados.caso3_ifood = { ok: false, err: e.message || String(e) }
    }

    // Caso 4: Digitação manual de Dinheiro na CONCILIAÇÃO com recálculo do totalDia
    try {
      const chave4 = `${loja.id}_2026-09-01`
      const rec4 = app.findFirstRecordByData('conciliacao_lancamentos', 'chave_dedup', chave4)
      const val = rec4.get('valores') || {}
      val.dinheiro = 450.5
      let total = 0
      for (const [k, v] of Object.entries(val)) {
        if (k !== 'totalDia') total += Number(v) || 0
      }
      val.totalDia = Math.round(total * 100) / 100
      rec4.set('valores', val)
      rec4.set('atualizado_por_id', user.id)
      app.save(rec4)
      resultados.caso4_manual = { ok: true, dinheiro: val.dinheiro, totalDia: val.totalDia }
    } catch (e) {
      resultados.caso4_manual = { ok: false, err: e.message || String(e) }
    }

    // Salvar diagnóstico
    let p = null
    try {
      p = app.findFirstRecordByData('parametros_rh', 'chave', 'DEBUG_4CASOS')
    } catch (_) {}
    if (!p) {
      const prCol = app.findCollectionByNameOrId('parametros_rh')
      p = new Record(prCol)
      p.set('chave', 'DEBUG_4CASOS')
      p.set('descricao', 'Resultado 4 casos reais')
    }
    p.set('valor', JSON.stringify(resultados))
    app.save(p)
  },
  (app) => {},
)
