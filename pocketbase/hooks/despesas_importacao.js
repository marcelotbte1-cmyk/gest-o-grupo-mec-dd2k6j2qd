// Endpoint backend (pb_hooks) para gravação e limpeza server-side de despesas e parcelas v1.1.0
// Grava e limpa em transação atômica SQLite interna via $app ($app.db() / dbx)
// Elimina requisições HTTP lentas, falhas de /api/batch e exclusões individuais.

/**
 * Rota para limpeza atômica SERVER-SIDE direta via SQL por loja × tipo.
 * Apaga primeiro as parcelas e depois os lançamentos dentro de transação,
 * eliminando chamadas ao /api/batch e exclusões individuais lentas.
 */

routerAdd('POST', '/backend/v1/despesas/limpar-loja', (e) => {
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária.' })
  }

  const userPerfil = (authRecord.getString('perfil') || '').trim().toLowerCase()
  const userEmail = (authRecord.getString('email') || '').trim().toLowerCase()
  const podeLimpar =
    userEmail === 'marcelotbte1@gmail.com' ||
    userPerfil === 'administrador' ||
    userPerfil.includes('admin') ||
    userPerfil.includes('financeiro')

  if (!podeLimpar) {
    return e.json(403, {
      error: 'Acesso negado: apenas Administrador e Financeiro podem limpar despesas.',
    })
  }

  const body = e.requestInfo().body || {}
  const lojaId = String(body.loja_id || body.lojaId || '').trim()
  let tipos = body.tipos || (body.tipo ? [body.tipo] : [])
  if (typeof tipos === 'string') tipos = [tipos]

  if (!lojaId) {
    return e.json(400, { error: 'loja_id é obrigatório.' })
  }

  if (!Array.isArray(tipos) || tipos.length === 0) {
    tipos = ['despesa', 'fornecedor']
  }

  let parcelasExcluidas = 0
  let lancamentosExcluidos = 0

  $app.runInTransaction((txApp) => {
    for (let i = 0; i < tipos.length; i++) {
      const tipo = String(tipos[i]).trim()
      // 1. Apagar primeiro as parcelas da loja × tipo
      const resP = txApp
        .db()
        .newQuery('DELETE FROM despesas_parcelas WHERE loja_id = {:lojaId} AND tipo = {:tipo}')
        .bind({ lojaId: lojaId, tipo: tipo })
        .execute()
      if (resP && typeof resP.rowsAffected === 'function') {
        try {
          parcelasExcluidas += resP.rowsAffected()
        } catch (_) {}
      }

      // 2. Apagar depois os lançamentos da loja × tipo
      const resL = txApp
        .db()
        .newQuery('DELETE FROM despesas_lancamentos WHERE loja_id = {:lojaId} AND tipo = {:tipo}')
        .bind({ lojaId: lojaId, tipo: tipo })
        .execute()
      if (resL && typeof resL.rowsAffected === 'function') {
        try {
          lancamentosExcluidos += resL.rowsAffected()
        } catch (_) {}
      }
    }
  })

  return e.json(200, {
    sucesso: true,
    lojaId,
    tipos,
    parcelasExcluidas,
    lancamentosExcluidos,
  })
})

/**
 * Limpeza atômica server-side de resíduos órfãos das abas SALARIOS / CAROLLUCAS via SQL.
 */
routerAdd('POST', '/backend/v1/despesas/limpar-apoio', (e) => {
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária.' })
  }

  let parcelasExcluidas = 0
  let lancamentosExcluidos = 0

  $app.runInTransaction((txApp) => {
    const resP = txApp
      .db()
      .newQuery(
        "DELETE FROM despesas_parcelas WHERE (LOWER(observacao) LIKE '%salario%' OR LOWER(observacao) LIKE '%carollucas%' OR LOWER(observacao) LIKE '%carolucas%' OR LOWER(descricao) LIKE '%carollucas%' OR LOWER(descricao) LIKE '%carolucas%' OR LOWER(fornecedor_nome) LIKE '%carollucas%' OR LOWER(fornecedor_nome) LIKE '%carolucas%')",
      )
      .execute()
    if (resP && typeof resP.rowsAffected === 'function') {
      try {
        parcelasExcluidas += resP.rowsAffected()
      } catch (_) {}
    }

    const resL = txApp
      .db()
      .newQuery(
        "DELETE FROM despesas_lancamentos WHERE (LOWER(observacao) LIKE '%salario%' OR LOWER(observacao) LIKE '%carollucas%' OR LOWER(observacao) LIKE '%carolucas%' OR LOWER(fornecedor_nome) LIKE '%carollucas%' OR LOWER(fornecedor_nome) LIKE '%carolucas%')",
      )
      .execute()
    if (resL && typeof resL.rowsAffected === 'function') {
      try {
        lancamentosExcluidos += resL.rowsAffected()
      } catch (_) {}
    }
  })

  return e.json(200, {
    sucesso: true,
    parcelasExcluidas,
    lancamentosExcluidos,
  })
})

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

  function gerarIdPB() {
    try {
      if (typeof $security !== 'undefined' && $security.pseudorandomStringWithAlphabet) {
        return $security.pseudorandomStringWithAlphabet(15, 'abcdefghijklmnopqrstuvwxyz0123456789')
      }
    } catch (_) {}
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
    let res = ''
    for (let i = 0; i < 15; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return res
  }

  function normalizarDataIso(d) {
    if (!d) return ''
    let s = String(d).trim()
    if (!s) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return s + ' 00:00:00.000Z'
    }
    if (s.includes('T')) {
      s = s.replace('T', ' ')
    }
    if (!s.endsWith('Z') && !s.includes('+') && !s.includes('-')) {
      s = s + '.000Z'
    }
    return s
  }

  function inserirRegistroDireto(txApp, tabela, colunas) {
    if (txApp.db && typeof txApp.db().insert === 'function') {
      txApp.db().insert(tabela, colunas).execute()
      return
    }
    const keys = Object.keys(colunas)
    const placeholders = keys.map((k) => '{:' + k + '}').join(', ')
    const sql = 'INSERT INTO ' + tabela + ' (' + keys.join(', ') + ') VALUES (' + placeholders + ')'
    txApp.db().newQuery(sql).bind(colunas).execute()
  }

  let gravados = 0
  let falhados = 0
  const motivosFalha = []
  const idsLancGravados = []
  const idsParcGravados = []

  const agoraIso = new Date().toISOString().replace('T', ' ')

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
          const lancId = strVal(lPayload.id) || gerarIdPB()
          const dataVal = strVal(lPayload.data)
          const classif = strVal(lPayload.classificacao)
          const obs = strVal(lPayload.observacao)
          const qtdParc = Number(lPayload.qtd_parcelas) || 1
          const criadoPorId = strVal(lPayload.criado_por_id || authRecord.id)
          const atualizadoPorId = strVal(lPayload.atualizado_por_id || authRecord.id)
          const fornNome = strVal(lPayload.fornecedor_nome)
          const grupoId = strVal(lPayload.grupo_id || lPayload.grupoId)
          const descId = strVal(lPayload.descricao_id || lPayload.descricaoId)
          const fornId = strVal(lPayload.fornecedor_id || lPayload.fornecedorId)

          const colsLanc = {
            id: lancId,
            loja_id: lojaId,
            competencia: competencia,
            ano: ano,
            mes: mes,
            valor: valor,
            tipo: tipo,
            data: dataVal ? normalizarDataIso(dataVal) : '',
            classificacao: classif === 'CMV' || classif === 'Despesa' ? classif : '',
            observacao: obs,
            origem_importacao: 1,
            qtd_parcelas: qtdParc,
            periodicidade: strVal(lPayload.periodicidade) || 'mensal',
            intervalo_dias: Number(lPayload.intervalo_dias) || 30,
            criado_por_id: criadoPorId,
            criado_por_nome: strVal(lPayload.criado_por_nome) || 'Importador',
            atualizado_por_id: atualizadoPorId,
            atualizado_por_nome: strVal(lPayload.atualizado_por_nome) || 'Importador',
            fornecedor_nome: fornNome,
            grupo_id: grupoId,
            descricao_id: descId,
            fornecedor_id: fornId,
            created: agoraIso,
            updated: agoraIso,
          }

          inserirRegistroDireto(txApp, 'despesas_lancamentos', colsLanc)
          idsLancGravados.push(lancId)

          // 2. Gravar Parcela vinculada se enviada via inserção direta na mesma transação
          if (pPayload) {
            const parcId = strVal(pPayload.id) || gerarIdPB()
            const pClassif = strVal(pPayload.classificacao) || classif
            const pFornId = strVal(pPayload.fornecedor_id) || fornId
            const pFornNome = strVal(pPayload.fornecedor_nome) || fornNome
            const pValor = pPayload.valor !== undefined ? numVal(pPayload.valor, 2) : valor
            const dataVenc = strVal(pPayload.data_vencimento) || dataVal || `${competencia}-01`
            const statusParc = strVal(pPayload.status) === 'Pendente' ? 'Pendente' : 'Paga'
            const ehPaga = statusParc === 'Paga'
            const dtPag = ehPaga ? strVal(pPayload.data_pagamento) || dataVenc : ''
            const pagoPorId = ehPaga ? strVal(pPayload.pago_por_id || authRecord.id) : ''
            const pagoPorNome = ehPaga ? strVal(pPayload.pago_por_nome) || 'Importador' : ''
            const pObs = strVal(pPayload.observacao) || obs

            const colsParc = {
              id: parcId,
              lancamento_id: lancId,
              loja_id: strVal(pPayload.loja_id) || lojaId,
              tipo: strVal(pPayload.tipo) || tipo,
              classificacao: pClassif === 'CMV' || pClassif === 'Despesa' ? pClassif : '',
              fornecedor_id: pFornId,
              fornecedor_nome: pFornNome,
              descricao: strVal(pPayload.descricao) || fornNome || 'Despesa',
              numero_parcela: Number(pPayload.numero_parcela) || 1,
              total_parcelas: Number(pPayload.total_parcelas) || qtdParc,
              identificador_parcela: strVal(pPayload.identificador_parcela) || '1/1',
              valor: pValor,
              data_vencimento: normalizarDataIso(dataVenc),
              status: statusParc,
              data_pagamento: dtPag ? normalizarDataIso(dtPag) : '',
              pago_por_id: pagoPorId,
              pago_por_nome: pagoPorNome,
              origem_importacao: 1,
              observacao: pObs,
              created: agoraIso,
              updated: agoraIso,
            }

            inserirRegistroDireto(txApp, 'despesas_parcelas', colsParc)
            idsParcGravados.push(parcId)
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
