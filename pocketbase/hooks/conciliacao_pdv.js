// Conciliação de PDV e Ocorrências
routerAdd('POST', '/backend/v1/conciliacoes/processar-pdv', (e) => {
  const body = e.requestInfo().body
  const fechamentoId = body.fechamento_id
  const userId = e.auth?.id

  if (!fechamentoId) {
    return e.json(400, { error: 'fechamento_id é obrigatório' })
  }

  const fechamento = $app.findRecordById('fechamentos', fechamentoId)
  const totalDia = fechamento.getFloat('total_dia')
  const totalPdv = fechamento.getFloat('total_pdv')
  const dif = Math.round((totalDia - totalPdv) * 100) / 100
  const lojaId = fechamento.getString('loja_id')

  const tolerancia = 1.0 // R003
  const isOk = Math.abs(dif) <= tolerancia

  // Registrar ou atualizar registro de conciliação
  const concCol = $app.findCollectionByNameOrId('conciliacoes')
  const conc = new Record(concCol)
  conc.set('tipo', 'PDV_Fechamento')
  conc.set('origem_id', fechamentoId)
  conc.set('origem_valor', totalDia)
  conc.set('destino_valor', totalPdv)
  conc.set('diferenca', dif)
  conc.set('status', isOk ? 'Conciliado' : 'Divergência')
  if (userId) conc.set('usuario_id', userId)
  $app.save(conc)

  // Atualizar status do fechamento
  fechamento.set('status', isOk ? 'Conciliado' : 'Divergência')
  $app.save(fechamento)

  if (!isOk) {
    // Criar ocorrência automática R003
    const ocorrenciasCol = $app.findCollectionByNameOrId('ocorrencias')
    const o = new Record(ocorrenciasCol)
    o.set('loja_id', lojaId)
    o.set('tipo', 'Divergência PDV')
    o.set('categoria', 'Conciliação')
    o.set('prioridade', 'Crítica')
    o.set('origem', 'Automática')
    o.set('valor', Math.abs(dif))
    o.set(
      'descricao',
      `Divergência entre PDV (R$ ${totalPdv.toFixed(2)}) e Fechamento (R$ ${totalDia.toFixed(2)}): diferença de R$ ${dif.toFixed(2)}`,
    )
    o.set('status', 'Aberta')
    o.set('fechamento_id', fechamentoId)
    $app.save(o)
  }

  return e.json(200, {
    conciliado: isOk,
    diferenca: dif,
    status_fechamento: isOk ? 'Conciliado' : 'Divergência',
  })
})
