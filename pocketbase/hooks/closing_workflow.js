// Workflow de fechamento: Enviar, Revisar, Conciliar, Aprovar, Corrigir
routerAdd('POST', '/backend/v1/fechamentos/{id}/transicao', (e) => {
  const fechamentoId = e.request.pathValue('id')
  const body = e.requestInfo().body
  const novoStatus = body.status
  const justificativa = body.justificativa || ''
  const userId = e.auth?.id

  if (!novoStatus) {
    return e.json(400, { error: 'novoStatus é obrigatório' })
  }

  const fechamento = $app.findRecordById('fechamentos', fechamentoId)
  const statusAntigo = fechamento.getString('status')

  // R006: Sequência de status
  fechamento.set('status', novoStatus)
  if (justificativa) {
    fechamento.set('justificativa', justificativa)
  }
  $app.save(fechamento)

  // R007: Log de Auditoria
  const auditCol = $app.findCollectionByNameOrId('auditoria')
  const audit = new Record(auditCol)
  audit.set('usuario_id', userId || fechamento.getString('usuario_id'))
  audit.set('entidade', 'fechamentos')
  audit.set('registro_id', fechamentoId)
  audit.set('campo', 'status')
  audit.set('valor_anterior', statusAntigo)
  audit.set('valor_novo', novoStatus)
  audit.set('justificativa', justificativa || `Transição de status para ${novoStatus}`)
  $app.save(audit)

  // Se transicionou para Enviado pela loja ou Conciliado com divergência, checar e criar ocorrências
  if (novoStatus === 'Enviado pela loja' || novoStatus === 'Divergência') {
    const sobraFalta = fechamento.getFloat('sobra_falta')
    const lojaId = fechamento.getString('loja_id')
    const ocorrenciasCol = $app.findCollectionByNameOrId('ocorrencias')

    if (Math.abs(sobraFalta) > 0.1) {
      const tipoOcorrencia = sobraFalta > 0 ? 'Sobra de caixa' : 'Falta de caixa'
      const o = new Record(ocorrenciasCol)
      o.set('loja_id', lojaId)
      o.set('tipo', tipoOcorrencia)
      o.set('categoria', 'Caixa')
      o.set('prioridade', 'Alta')
      o.set('origem', 'Automática')
      o.set('valor', Math.abs(sobraFalta))
      o.set('descricao', `${tipoOcorrencia} de R$ ${Math.abs(sobraFalta).toFixed(2)} no fechamento`)
      o.set('status', 'Aberta')
      o.set('fechamento_id', fechamentoId)
      $app.save(o)
    }
  }

  return e.json(200, {
    success: true,
    fechamento_id: fechamentoId,
    status_anterior: statusAntigo,
    status_novo: novoStatus,
  })
})
