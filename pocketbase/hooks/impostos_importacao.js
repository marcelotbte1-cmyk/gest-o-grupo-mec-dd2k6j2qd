// Endpoint backend (pb_hooks) para importação em lote e consolidada de Impostos (Simples Nacional / DARF e Metas Fiscais) v1.0.0
// Executa internamente no banco de dados SQLite, imune ao rate limit HTTP do cliente (429)
// Garante idempotência: upsert por loja_id + competencia (índice idx_darf_loja_comp) e empresa_id + ano (idx_metas_fiscais_empresa_ano)
// Restrito a perfis Administrador e Financeiro

routerAdd('POST', '/backend/v1/impostos/importar-lote', (e) => {
  // 1. Verificação de permissões: apenas Administrador ou Financeiro
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária para importar dados fiscais.' })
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
      error: 'Acesso negado: apenas Administrador e Financeiro podem importar dados de impostos.',
    })
  }

  const usuarioId = authRecord.id
  const body = e.requestInfo().body || {}
  const itensMes = Array.isArray(body.itensMes) ? body.itensMes : []
  const metasFiscais = Array.isArray(body.metasFiscais) ? body.metasFiscais : []
  const origemArquivo = (body.origemArquivo || '3.controle-do-simples-federal.xlsx')
    .toString()
    .trim()
  const tetoPadrao = Number(body.tetoPadrao) || 4800000

  if (itensMes.length === 0 && metasFiscais.length === 0) {
    return e.json(400, {
      error: 'Payload vazio ou formato inválido: itensMes ou metasFiscais é obrigatório.',
    })
  }

  console.log(
    `[IMPOSTOS_IMPORT_LOTE] Iniciando importação | Arquivo: "${origemArquivo}" | Total Itens DARF: ${itensMes.length} | Metas Fiscais: ${metasFiscais.length}`,
  )

  const darfCol = $app.findCollectionByNameOrId('darf_simples_mensais')
  const metasFiscaisCol = $app.findCollectionByNameOrId('metas_fiscais_cnpj')
  const auditCol = $app.findCollectionByNameOrId('auditoria')
  const origemPadronizada = 'planilha_simples'

  function numVal(val, decimais) {
    if (val === undefined || val === null || val === '') return 0
    const n = Number(val)
    if (isNaN(n)) return 0
    const fator = Math.pow(10, decimais !== undefined ? decimais : 2)
    return Math.round((n + 0.0000001) * fator) / fator
  }

  // Carregar lojas e empresas para mapeamento
  const lojasList = $app.findRecordsByFilter('lojas', '', 'codigo', 100, 0)
  const mapaLojas = {}

  for (let i = 0; i < lojasList.length; i++) {
    const l = lojasList[i]
    const id = l.id
    const codigo = (l.getString('codigo') || '').trim()
    const nome = (l.getString('nome') || '').trim()
    const empresaId = (l.getString('empresa_id') || '').trim()

    const lojaInfo = { id: id, codigo: codigo, nome: nome, empresaId: empresaId }

    if (id) mapaLojas[id] = lojaInfo
    if (codigo) {
      mapaLojas[codigo] = lojaInfo
      mapaLojas[codigo.toUpperCase()] = lojaInfo
      // Extrair número para formatos como L1, L01, Loja 1, Loja 01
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

  let criadosDarf = 0
  let atualizadosDarf = 0
  let metasCriadas = 0
  let metasAtualizadas = 0
  const erros = []

  // Executar a gravação de DARFs e Metas Fiscais dentro de transação atômica no SQLite
  try {
    $app.runInTransaction((txApp) => {
      // 1. PROCESSAR ITENS MENSAIS DE DARF (UPSERT IDEMPOTENTE)
      for (let i = 0; i < itensMes.length; i++) {
        const item = itensMes[i]
        const codBuscado = (item.lojaCodigo || item.abaLojaKey || item.lojaId || '').trim()
        const loja = mapaLojas[codBuscado] || mapaLojas[codBuscado.toUpperCase()]

        if (!loja) {
          erros.push(`Loja não encontrada para código/chave "${codBuscado}" na linha ${i + 1}`)
          continue
        }

        const lojaId = loja.id
        const empresaId = loja.empresaId || ''
        const ano = Number(item.ano)
        const mes = Number(item.mes)
        const mesStr = mes < 10 ? '0' + mes : '' + mes
        const competencia = (item.competencia || `${ano}-${mesStr}`).trim()

        if (!ano || ano < 2000 || !mes || mes < 1 || mes > 12 || !competencia) {
          erros.push(
            `Competência inválida (${ano}/${mes} - "${competencia}") para loja ${loja.codigo}`,
          )
          continue
        }

        const faturamentoBase = numVal(item.faturamentoBase, 2)
        const valorImpostos = numVal(item.valorImpostos, 2)
        const aliquotaEfetiva =
          faturamentoBase > 0 ? numVal((valorImpostos / faturamentoBase) * 100, 4) : 0

        // Vencimento dia 20 do mês seguinte se não fornecido
        let dataVencimento = (item.dataVencimento || '').trim()
        let mesPagamento = (item.mesPagamento || '').trim()
        if (!dataVencimento || !mesPagamento) {
          let mesProx = mes + 1
          let anoProx = ano
          if (mesProx > 12) {
            mesProx = 1
            anoProx++
          }
          const mesProxStr = mesProx < 10 ? '0' + mesProx : '' + mesProx
          if (!dataVencimento) dataVencimento = `${anoProx}-${mesProxStr}-20`
          if (!mesPagamento) mesPagamento = `${anoProx}-${mesProxStr}`
        }

        // Buscar se já existe registro para loja_id + competencia (idx_darf_loja_comp)
        let darfRecord = null
        try {
          darfRecord = txApp.findFirstRecordByData(
            'darf_simples_mensais',
            'loja_id',
            lojaId,
            'competencia',
            competencia,
          )
        } catch (_) {
          // Caso findFirstRecordByData aceite apenas 1 par campo/valor na assinatura:
          // buscar via findRecordsByFilter
          try {
            const achados = txApp.findRecordsByFilter(
              'darf_simples_mensais',
              `loja_id = {:lid} && competencia = {:comp}`,
              '',
              1,
              0,
              { lid: lojaId, comp: competencia },
            )
            if (achados && achados.length > 0) {
              darfRecord = achados[0]
            }
          } catch (eSearch) {
            console.warn(
              `[IMPOSTOS_IMPORT_LOTE] Erro na busca darf loja ${lojaId} comp ${competencia}:`,
              eSearch,
            )
          }
        }

        const isNovo = !darfRecord
        if (isNovo) {
          darfRecord = new Record(darfCol)
          darfRecord.set('loja_id', lojaId)
          darfRecord.set('competencia', competencia)
          darfRecord.set('ano', ano)
          darfRecord.set('mes', mes)
        }

        if (empresaId) {
          darfRecord.set('empresa_id', empresaId)
        }
        darfRecord.set('data_vencimento', dataVencimento)
        darfRecord.set('mes_pagamento', mesPagamento)
        darfRecord.set('faturamento_base', faturamentoBase)
        darfRecord.set('valor_impostos', valorImpostos)
        darfRecord.set('aliquota_efetiva', aliquotaEfetiva)
        darfRecord.set('origem_dados', origemPadronizada)

        const obsOriginal = (
          item.observacoes ||
          (item.aliquotaEfetivaOriginal ? `Aba % original: ${item.aliquotaEfetivaOriginal}%` : '')
        )
          .toString()
          .trim()
        if (obsOriginal) {
          darfRecord.set('observacoes', obsOriginal)
        }

        txApp.save(darfRecord)

        if (isNovo) {
          criadosDarf++
        } else {
          atualizadosDarf++
        }
      }

      // 2. PROCESSAR METAS FISCAIS POR CNPJ/EMPRESA (UPSERT IDEMPOTENTE)
      for (let k = 0; k < metasFiscais.length; k++) {
        const mf = metasFiscais[k]
        const codBuscado = (mf.lojaCodigo || mf.abaLojaKey || mf.lojaId || '').trim()
        const loja = mapaLojas[codBuscado] || mapaLojas[codBuscado.toUpperCase()]

        const empresaId = (mf.empresa_id || (loja ? loja.empresaId : '')).trim()
        if (!empresaId) {
          // Se não há empresa_id associado, não podemos gravar na metas_fiscais_cnpj que exige empresa_id
          continue
        }

        const anoMeta = Number(mf.ano) || 2026
        const metaFiscalAnual = numVal(
          mf.meta_fiscal_anual !== undefined ? mf.meta_fiscal_anual : mf.metaFiscal2026,
          2,
        )
        const tetoRbt12 = numVal(mf.teto_rbt12 !== undefined ? mf.teto_rbt12 : tetoPadrao, 2)
        const fonteFaturamento = (mf.fonte_faturamento || 'planilha').trim()
        const sociosParticipacao = (mf.socios_participacao || mf.sociosParticipacao || '')
          .toString()
          .trim()
        const rbt12Planilha = numVal(mf.rbt12Planilha, 2)
        const obs = (
          mf.observacoes || (rbt12Planilha > 0 ? `RBT12 Planilha ref: ${rbt12Planilha}` : '')
        )
          .toString()
          .trim()

        let metaRecord = null
        try {
          const achadosMeta = txApp.findRecordsByFilter(
            'metas_fiscais_cnpj',
            `empresa_id = {:eid} && ano = {:ano}`,
            '',
            1,
            0,
            { eid: empresaId, ano: anoMeta },
          )
          if (achadosMeta && achadosMeta.length > 0) {
            metaRecord = achadosMeta[0]
          }
        } catch (eMetaSearch) {
          console.warn(
            `[IMPOSTOS_IMPORT_LOTE] Erro busca meta fiscal empresa ${empresaId} ano ${anoMeta}:`,
            eMetaSearch,
          )
        }

        const isNovaMeta = !metaRecord
        if (isNovaMeta) {
          metaRecord = new Record(metasFiscaisCol)
          metaRecord.set('empresa_id', empresaId)
          metaRecord.set('ano', anoMeta)
        }

        if (loja && loja.id) {
          metaRecord.set('loja_id', loja.id)
        }
        metaRecord.set('meta_fiscal_anual', metaFiscalAnual)
        metaRecord.set('teto_rbt12', tetoRbt12 || 4800000)
        metaRecord.set('fonte_faturamento', fonteFaturamento)
        if (sociosParticipacao) {
          metaRecord.set('socios_participacao', sociosParticipacao)
        }
        if (obs) {
          metaRecord.set('observacoes', obs)
        }

        txApp.save(metaRecord)

        if (isNovaMeta) {
          metasCriadas++
        } else {
          metasAtualizadas++
        }
      }
    })

    // Registrar auditoria se houve processamento
    if (
      usuarioId &&
      (criadosDarf > 0 || atualizadosDarf > 0 || metasCriadas > 0 || metasAtualizadas > 0)
    ) {
      try {
        const auditRec = new Record(auditCol)
        auditRec.set('usuario_id', usuarioId)
        auditRec.set('entidade', 'darf_simples_mensais')
        auditRec.set('registro_id', 'lote_impostos')
        auditRec.set('campo', 'importacao_lote_backend')
        auditRec.set('valor_anterior', '')
        auditRec.set(
          'valor_novo',
          `DARFs: ${criadosDarf} criados, ${atualizadosDarf} atualizados. Metas fiscais: ${metasCriadas + metasAtualizadas} gravadas. (${origemArquivo})`,
        )
        auditRec.set('justificativa', `Importação idempotente de impostos em lote server-side`)
        $app.save(auditRec)
      } catch (eAudit) {
        console.warn('[IMPOSTOS_IMPORT_LOTE] Erro ao gravar auditoria:', eAudit)
      }
    }
  } catch (errTx) {
    console.error('[IMPOSTOS_IMPORT_LOTE] Erro fatal durante a transação:', errTx)
    return e.json(500, {
      sucesso: false,
      error: `Erro ao gravar lote de impostos no banco: ${errTx.message || String(errTx)}`,
      erros: erros,
    })
  }

  console.log(
    `[IMPOSTOS_IMPORT_LOTE] Concluído com sucesso! DARFs: ${criadosDarf} criados, ${atualizadosDarf} atualizados | Metas Fiscais: ${metasCriadas} criadas, ${metasAtualizadas} atualizadas | Erros: ${erros.length}`,
  )

  return e.json(200, {
    sucesso: true,
    totalProcessadosDarf: criadosDarf + atualizadosDarf,
    criadosDarf: criadosDarf,
    atualizadosDarf: atualizadosDarf,
    metasCriadas: metasCriadas,
    metasAtualizadas: metasAtualizadas,
    totalMetasFiscais: metasCriadas + metasAtualizadas,
    erros: erros,
  })
})
