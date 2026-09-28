// Endpoint backend (pb_hooks) para importação em lote e operações de Contratos de Locação v1.0.0
// Rota idempotente para salvar contratos de locação por loja_id (idx_contratos_locacao_loja)
// Restrito a usuários autenticados com perfil Administrador ou Financeiro

routerAdd('POST', '/backend/v1/contratos-locacao/importar-lote', (e) => {
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária para importar contratos de locação.' })
  }

  const userPerfil = (authRecord.getString('perfil') || '').trim()
  const userEmail = (authRecord.getString('email') || '').trim().toLowerCase()
  const perfilLower = userPerfil.toLowerCase()
  const podeImportar =
    userEmail === 'marcelotbte1@gmail.com' ||
    perfilLower === 'administrador' ||
    perfilLower.includes('admin') ||
    perfilLower.includes('financeiro')

  if (!podeImportar) {
    return e.json(403, {
      error:
        'Acesso negado: apenas Administrador e Financeiro podem importar contratos de locação.',
    })
  }

  const body = e.requestInfo().body || {}
  const contratos = Array.isArray(body.contratos) ? body.contratos : []
  const origemArquivo = (body.origemArquivo || '10.CONTRATOS LOCAÇÃO.xlsx').toString().trim()

  if (contratos.length === 0) {
    return e.json(400, {
      error: 'Payload vazio ou formato inválido: array contratos é obrigatório.',
    })
  }

  const contratosCol = $app.findCollectionByNameOrId('contratos_locacao')
  const auditCol = $app.findCollectionByNameOrId('auditoria')

  function numVal(val, decimais) {
    if (val === undefined || val === null || val === '') return null
    const n = Number(val)
    if (isNaN(n)) return null
    const fator = Math.pow(10, decimais !== undefined ? decimais : 2)
    return Math.round((n + 0.0000001) * fator) / fator
  }

  function strVal(val) {
    if (val === undefined || val === null) return ''
    return String(val).trim()
  }

  // Mapeamento de lojas existentes
  const lojasList = $app.findRecordsByFilter('lojas', '', 'codigo', 100, 0)
  const mapaLojas = {}

  for (let i = 0; i < lojasList.length; i++) {
    const l = lojasList[i]
    const id = l.id
    const codigo = (l.getString('codigo') || '').trim()
    const nome = (l.getString('nome') || '').trim()
    const lojaInfo = { id: id, codigo: codigo, nome: nome }

    if (id) mapaLojas[id] = lojaInfo
    if (codigo) {
      mapaLojas[codigo] = lojaInfo
      mapaLojas[codigo.toUpperCase()] = lojaInfo
      const numMatch = codigo.replace(/\D/g, '')
      if (numMatch) {
        const n = parseInt(numMatch, 10)
        mapaLojas[`L${n}`] = lojaInfo
        mapaLojas[`L${n}`.toUpperCase()] = lojaInfo
        const n2 = n < 10 ? '0' + n : '' + n
        mapaLojas[`LOJA ${n2}`] = lojaInfo
        mapaLojas[`LOJA ${n}`] = lojaInfo
      }
    }
  }

  let criados = 0
  let atualizados = 0
  const erros = []

  try {
    $app.runInTransaction((txApp) => {
      for (let i = 0; i < contratos.length; i++) {
        const c = contratos[i]
        const codBuscado = (c.lojaCodigo || c.lojaId || '').trim()
        const loja = mapaLojas[codBuscado] || mapaLojas[codBuscado.toUpperCase()]

        if (!loja) {
          erros.push(`Loja não encontrada para identificador "${codBuscado}" na linha ${i + 1}`)
          continue
        }

        const lojaId = loja.id

        // Buscar registro existente por loja_id
        let contratoRecord = null
        try {
          const achados = txApp.findRecordsByFilter(
            'contratos_locacao',
            'loja_id = {:lid}',
            '',
            1,
            0,
            { lid: lojaId },
          )
          if (achados && achados.length > 0) {
            contratoRecord = achados[0]
          }
        } catch (eSearch) {
          console.warn(
            `[CONTRATOS_IMPORT] Erro ao buscar contrato existente loja ${lojaId}:`,
            eSearch,
          )
        }

        const isNovo = !contratoRecord
        if (isNovo) {
          contratoRecord = new Record(contratosCol)
          contratoRecord.set('loja_id', lojaId)
        }

        // Metragem
        const metragem = numVal(c.metragem, 2)
        if (metragem !== null) contratoRecord.set('metragem', metragem)

        // Tipo de reajuste e valores
        const tipoReajuste = strVal(c.tipo_reajuste)
        if (tipoReajuste === 'indice' || tipoReajuste === 'percentual_fixo') {
          contratoRecord.set('tipo_reajuste', tipoReajuste)
        } else if (c.percentual_reajuste !== undefined && c.percentual_reajuste !== null) {
          contratoRecord.set('tipo_reajuste', 'percentual_fixo')
        } else if (c.indice_reajuste) {
          contratoRecord.set('tipo_reajuste', 'indice')
        }

        if (c.indice_reajuste !== undefined) {
          contratoRecord.set('indice_reajuste', strVal(c.indice_reajuste))
        }

        const percReaj = numVal(c.percentual_reajuste, 4)
        if (percReaj !== null) {
          contratoRecord.set('percentual_reajuste', percReaj)
        }

        if (c.mes_base_reajuste !== undefined) {
          contratoRecord.set('mes_base_reajuste', strVal(c.mes_base_reajuste))
        }

        // Valores monetários
        const aluguelMinimo = numVal(c.aluguel_minimo, 2)
        if (aluguelMinimo !== null) contratoRecord.set('aluguel_minimo', aluguelMinimo)

        const aluguelM2 = numVal(c.aluguel_m2_inicial, 2)
        if (aluguelM2 !== null) contratoRecord.set('aluguel_m2_inicial', aluguelM2)

        // Datas
        if (c.data_inicio) contratoRecord.set('data_inicio', strVal(c.data_inicio))
        if (c.data_vencimento) contratoRecord.set('data_vencimento', strVal(c.data_vencimento))
        if (c.data_negociacao_renovatoria) {
          contratoRecord.set('data_negociacao_renovatoria', strVal(c.data_negociacao_renovatoria))
        }

        // Reajustes 1 a 5
        const r1 = numVal(c.reajuste_1, 2)
        if (r1 !== null) contratoRecord.set('reajuste_1', r1)
        const r2 = numVal(c.reajuste_2, 2)
        if (r2 !== null) contratoRecord.set('reajuste_2', r2)
        const r3 = numVal(c.reajuste_3, 2)
        if (r3 !== null) contratoRecord.set('reajuste_3', r3)
        const r4 = numVal(c.reajuste_4, 2)
        if (r4 !== null) contratoRecord.set('reajuste_4', r4)
        const r5 = numVal(c.reajuste_5, 2)
        if (r5 !== null) contratoRecord.set('reajuste_5', r5)

        contratoRecord.set('origem_dados', strVal(c.origem_dados) || 'planilha')
        if (c.observacoes !== undefined) {
          contratoRecord.set('observacoes', strVal(c.observacoes))
        }

        txApp.save(contratoRecord)

        if (isNovo) {
          criados++
        } else {
          atualizados++
        }
      }
    })

    // Auditoria
    if (authRecord.id && (criados > 0 || atualizados > 0)) {
      try {
        const auditRec = new Record(auditCol)
        auditRec.set('usuario_id', authRecord.id)
        auditRec.set('entidade', 'contratos_locacao')
        auditRec.set('registro_id', 'lote_contratos')
        auditRec.set('campo', 'importacao_lote_backend')
        auditRec.set('valor_anterior', '')
        auditRec.set(
          'valor_novo',
          `Contratos: ${criados} criados, ${atualizados} atualizados. (${origemArquivo})`,
        )
        auditRec.set('justificativa', 'Importação idempotente de contratos de locação')
        $app.save(auditRec)
      } catch (eAudit) {
        console.warn('[CONTRATOS_IMPORT] Erro ao gravar auditoria:', eAudit)
      }
    }
  } catch (errTx) {
    console.error('[CONTRATOS_IMPORT] Erro fatal durante a transação:', errTx)
    return e.json(500, {
      sucesso: false,
      error: `Erro ao gravar lote de contratos: ${errTx.message || String(errTx)}`,
      erros: erros,
    })
  }

  return e.json(200, {
    sucesso: true,
    total: criados + atualizados,
    criados: criados,
    atualizados: atualizados,
    erros: erros,
  })
})
