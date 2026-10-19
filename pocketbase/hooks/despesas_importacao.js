// Endpoint backend (pb_hooks) para gravação server-side de lote de despesas e parcelas v1.0.0
// Recebe JSON com lote de lançamentos + parcelas e grava em transação atômica SQLite interna via $app
// Evita requisições HTTP individuais lentas e contorna falhas do /api/batch do PocketBase.

routerAdd('POST', '/backend/v1/despesas/importar-lote', (e) => {
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária para importar despesas.' })
  }

  const userPerfil = (authRecord.getString('perfil') || '').trim().toLowerCase()
  const userEmail = (authRecord.getString('email') || '').trim().toLowerCase()
  const podeImportar =
    userEmail === 'marcelotbte1@gmail.com' ||
    userPerfil === 'administrador' ||
    userPerfil.includes('admin') ||
    userPerfil.includes('financeiro')

  if (!podeImportar) {
    return e.json(403, {
      error: 'Acesso negado: apenas Administrador e Financeiro podem importar despesas.',
    })
  }

  const body = e.requestInfo().body || {}
  const itens = Array.isArray(body.itens) ? body.itens : []

  if (itens.length === 0) {
    return e.json(400, {
      sucesso: false,
      error: 'Payload vazio ou formato inválido: array itens é obrigatório.',
      gravados: 0,
      falhados: 0,
      motivosFalha: [],
    })
  }

  const lancCol = $app.findCollectionByNameOrId('despesas_lancamentos')
  const parcCol = $app.findCollectionByNameOrId('despesas_parcelas')

  function numVal(val, decimais) {
    if (val === undefined || val === null || val === '') return 0
    const n = Number(val)
    if (isNaN(n)) return 0
    const fator = Math.pow(10, decimais !== undefined ? decimais : 2)
    return Math.round((n + 0.0000001) * fator) / fator
  }

  function strVal(val) {
    if (val === undefined || val === null) return ''
    return String(val).trim()
  }

  let gravados = 0
  let falhados = 0
  const motivosFalha = []
  const idsLancGravados = []
  const idsParcGravados = []

  try {
    $app.runInTransaction((txApp) => {
      for (let i = 0; i < itens.length; i++) {
        const itemObj = itens[i]
        const idx = itemObj.indice !== undefined ? itemObj.indice : i
        const lPayload = itemObj.lancamento || itemObj
        const pPayload = itemObj.parcela || null

        const lojaId = strVal(lPayload.loja_id || lPayload.lojaId)
        const competencia = strVal(lPayload.competencia)
        const ano = Number(lPayload.ano)
        const mes = Number(lPayload.mes)
        const valor = numVal(lPayload.valor, 2)
        const tipo = strVal(lPayload.tipo) || 'despesa'

        if (!lojaId || !competencia || !ano || !mes) {
          falhados++
          motivosFalha.push({
            indice: idx,
            motivo: `Dados obrigatórios ausentes no lançamento (loja_id: "${lojaId}", comp: "${competencia}", ano: ${ano}, mes: ${mes})`,
          })
          continue
        }

        try {
          const lancRec = new Record(lancCol)
          lancRec.set('loja_id', lojaId)
          lancRec.set('competencia', competencia)
          lancRec.set('ano', ano)
          lancRec.set('mes', mes)
          lancRec.set('valor', valor)
          lancRec.set('tipo', tipo)

          const dataVal = strVal(lPayload.data)
          if (dataVal) lancRec.set('data', dataVal)

          const classif = strVal(lPayload.classificacao)
          if (classif === 'CMV' || classif === 'Despesa') {
            lancRec.set('classificacao', classif)
          }

          const obs = strVal(lPayload.observacao)
          if (obs) lancRec.set('observacao', obs)

          lancRec.set('origem_importacao', true)

          const qtdParc = Number(lPayload.qtd_parcelas) || 1
          lancRec.set('qtd_parcelas', qtdParc)
          lancRec.set('periodicidade', strVal(lPayload.periodicidade) || 'mensal')
          lancRec.set('intervalo_dias', Number(lPayload.intervalo_dias) || 30)

          const criadoPorId = strVal(lPayload.criado_por_id || authRecord.id)
          if (criadoPorId) lancRec.set('criado_por_id', criadoPorId)
          lancRec.set('criado_por_nome', strVal(lPayload.criado_por_nome) || 'Importador')

          const atualizadoPorId = strVal(lPayload.atualizado_por_id || authRecord.id)
          if (atualizadoPorId) lancRec.set('atualizado_por_id', atualizadoPorId)
          lancRec.set('atualizado_por_nome', strVal(lPayload.atualizado_por_nome) || 'Importador')

          const fornNome = strVal(lPayload.fornecedor_nome)
          if (fornNome) lancRec.set('fornecedor_nome', fornNome)

          const grupoId = strVal(lPayload.grupo_id || lPayload.grupoId)
          if (grupoId) lancRec.set('grupo_id', grupoId)

          const descId = strVal(lPayload.descricao_id || lPayload.descricaoId)
          if (descId) lancRec.set('descricao_id', descId)

          const fornId = strVal(lPayload.fornecedor_id || lPayload.fornecedorId)
          if (fornId) lancRec.set('fornecedor_id', fornId)

          txApp.save(lancRec)
          idsLancGravados.push(lancRec.id)

          // 2. Gravar Parcela vinculada se enviada
          if (pPayload) {
            const parcRec = new Record(parcCol)
            parcRec.set('lancamento_id', lancRec.id)
            parcRec.set('loja_id', strVal(pPayload.loja_id) || lojaId)
            parcRec.set('tipo', strVal(pPayload.tipo) || tipo)

            const pClassif = strVal(pPayload.classificacao) || classif
            if (pClassif === 'CMV' || pClassif === 'Despesa') {
              parcRec.set('classificacao', pClassif)
            }

            const pFornId = strVal(pPayload.fornecedor_id) || fornId
            if (pFornId) parcRec.set('fornecedor_id', pFornId)

            const pFornNome = strVal(pPayload.fornecedor_nome) || fornNome
            if (pFornNome) parcRec.set('fornecedor_nome', pFornNome)

            parcRec.set('descricao', strVal(pPayload.descricao) || fornNome || 'Despesa')
            parcRec.set('numero_parcela', Number(pPayload.numero_parcela) || 1)
            parcRec.set('total_parcelas', Number(pPayload.total_parcelas) || qtdParc)
            parcRec.set('identificador_parcela', strVal(pPayload.identificador_parcela) || '1/1')

            const pValor = pPayload.valor !== undefined ? numVal(pPayload.valor, 2) : valor
            parcRec.set('valor', pValor)

            const dataVenc = strVal(pPayload.data_vencimento) || dataVal || `${competencia}-01`
            parcRec.set('data_vencimento', dataVenc)

            const statusParc = strVal(pPayload.status) === 'Pendente' ? 'Pendente' : 'Paga'
            parcRec.set('status', statusParc)

            if (statusParc === 'Paga') {
              const dtPag = strVal(pPayload.data_pagamento) || dataVenc
              parcRec.set('data_pagamento', dtPag)
              const pagoPorId = strVal(pPayload.pago_por_id || authRecord.id)
              if (pagoPorId) parcRec.set('pago_por_id', pagoPorId)
              parcRec.set('pago_por_nome', strVal(pPayload.pago_por_nome) || 'Importador')
            }

            parcRec.set('origem_importacao', true)
            const pObs = strVal(pPayload.observacao) || obs
            if (pObs) parcRec.set('observacao', pObs)

            txApp.save(parcRec)
            idsParcGravados.push(parcRec.id)
          }

          gravados++
        } catch (errItem) {
          falhados++
          motivosFalha.push({
            indice: idx,
            motivo: `Erro ao gravar registro: ${errItem.message || String(errItem)}`,
          })
          console.warn(`[DESPESAS_IMPORT_LOTE] Falha no item ${idx}:`, errItem)
        }
      }
    })
  } catch (errTx) {
    console.error('[DESPESAS_IMPORT_LOTE] Erro fatal na transação:', errTx)
    return e.json(500, {
      sucesso: false,
      error: `Erro fatal ao executar transação SQLite: ${errTx.message || String(errTx)}`,
      gravados: 0,
      falhados: itens.length,
      motivosFalha: [{ indice: -1, motivo: errTx.message || String(errTx) }],
    })
  }

  return e.json(200, {
    sucesso: falhados === 0,
    gravados: gravados,
    falhados: falhados,
    motivosFalha: motivosFalha,
    totalRecebido: itens.length,
    idsLancamentos: idsLancGravados,
    idsParcelas: idsParcGravados,
  })
})
