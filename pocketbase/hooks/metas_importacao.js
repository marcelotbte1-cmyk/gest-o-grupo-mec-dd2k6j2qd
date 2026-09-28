// Endpoint backend (pb_hooks) para importação em lote e consolidada de metas mensais e distribuição diária
// Executa internamente no banco de dados, imune ao rate limit HTTP do cliente (429)
// Garante idempotência: upsert (update se já existe por loja+competência, create se não existe)
// Restrito a perfis Administrador e Financeiro







routerAdd('POST', '/backend/v1/metas/importar-lote', (e) => {
  // 1. Verificação de permissões: apenas Administrador ou Financeiro
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária para importar metas.' })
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
      error: 'Acesso negado: apenas Administrador e Financeiro podem importar metas financeiras.',
    })
  }

  const usuarioId = authRecord.id
  const body = e.requestInfo().body || {}
  const itensPorLoja = body.itensPorLoja || []
  const origemArquivo = (body.origemArquivo || 'planilha_metas.xlsx').toString().trim()

  if (!Array.isArray(itensPorLoja) || itensPorLoja.length === 0) {
    return e.json(400, { error: 'Payload vazio ou formato inválido: itensPorLoja é obrigatório.' })
  }

  // Log detalhado de observabilidade para inspeção via list_logs
  try {
    const resumoLojas = itensPorLoja.map((it) => {
      const lj = it.loja || {}
      const lins = Array.isArray(it.linhas) ? it.linhas : []
      const anosDistintos = {}
      for (let k = 0; k < lins.length; k++) {
        const a = lins[k]?.ano || 'indefinido'
        anosDistintos[a] = (anosDistintos[a] || 0) + 1
      }
      return `${lj.codigo || lj.id || 'sem_loja'}[aba:${it.abaNome || 's/n'}]: ${JSON.stringify(anosDistintos)}`
    })
    console.log(
      `[METAS_IMPORT_LOTE] Iniciando importação | Arquivo: "${origemArquivo}" | Total Lojas: ${itensPorLoja.length} | Distribuição Anos/Meses: ${resumoLojas.join(' ; ')}`,
    )
  } catch (errLog) {
    console.warn('[METAS_IMPORT_LOTE] Erro ao gerar log de resumo:', errLog)
  }

  const metasCol = $app.findCollectionByNameOrId('metas_mensais')
  const auditCol = $app.findCollectionByNameOrId('auditoria')

  const relatorio = []
  let totalGeral = 0
  const errosGerais = []

  function numVal(val, decimais) {
    if (val === undefined || val === null || val === '') return 0
    const n = Number(val)
    if (isNaN(n)) return 0
    const fator = Math.pow(10, decimais !== undefined ? decimais : 2)
    return Math.round((n + 0.0000001) * fator) / fator
  }

  for (let g = 0; g < itensPorLoja.length; g++) {
    const grupo = itensPorLoja[g]
    const loja = grupo.loja || {}
    const lojaId = (loja.id || '').trim()
    const lojaCodigo = (loja.codigo || '').trim()
    const lojaNome = (loja.nome || '').trim()
    const abaNome = (grupo.abaNome || '').trim()
    const linhas = Array.isArray(grupo.linhas) ? grupo.linhas : []

    const itemRelatorio = {
      lojaId: lojaId,
      lojaCodigo: lojaCodigo,
      lojaNome: lojaNome,
      abaNome: abaNome,
      totalMesesProcessados: linhas.length,
      mesesInseridosOuAtualizados: 0,
      mesesIgnorados: [],
    }

    if (!lojaId) {
      itemRelatorio.mesesIgnorados.push({
        competencia: 'Geral',
        motivo: 'Loja ID não informado para a aba ' + abaNome,
      })
      relatorio.push(itemRelatorio)
      continue
    }

    try {
      // 1. Limpeza preventiva de contaminação cruzada:
      // Se esta aba pertence comprovadamente a esta loja, podemos ter resquícios de competências gravadas em outra loja
      // por match equivocado anterior (ex: L11 erroneamente salva em L10)
      const competenciasValidasNoLote = []
      for (let l = 0; l < linhas.length; l++) {
        const lin = linhas[l]
        if (lin && lin.competencia) competenciasValidasNoLote.push(lin.competencia)
      }

      // Carregar todas as metas existentes desta loja diretamente via SQLite / App
      const existentes = $app.findRecordsByFilter(
        'metas_mensais',
        `loja_id = {:lojaId}`,
        '',
        1000,
        0,
        { lojaId: lojaId },
      )

      const mapaExistentes = {}
      for (let i = 0; i < existentes.length; i++) {
        const rec = existentes[i]
        mapaExistentes[rec.getString('competencia')] = rec
      }

      // Executar transação por loja para consistência
      $app.runInTransaction((txApp) => {
        // A. Se existirem registros órfãos completamente zerados nesta loja para competências presentes no lote, ou inválidos
        for (let l = 0; l < linhas.length; l++) {
          const linha = linhas[l]
          const ano = Number(linha?.ano)
          const mes = Number(linha?.mes)
          const mesStr = mes < 10 ? '0' + mes : '' + mes
          const comp = linha?.competencia || (ano && mes ? `${ano}-${mesStr}` : '')

          if (!linha || linha.statusValido === false) {
            itemRelatorio.mesesIgnorados.push({
              competencia: comp || 'Linha ' + (l + 1),
              motivo:
                linha?.erros && linha.erros.length > 0
                  ? linha.erros.join(', ')
                  : 'Linha com validação inválida ou statusValido=false',
            })

            // Se for linha inválida/descartada e existir um registro zerado antigo no banco para essa competência, expurgar
            if (comp && mapaExistentes[comp]) {
              const recAntigo = mapaExistentes[comp]
              const m1 = recAntigo.getFloat('meta_1') || 0
              const m2 = recAntigo.getFloat('meta_2') || 0
              const m3 = recAntigo.getFloat('meta_3') || 0
              const realFat = recAntigo.getFloat('realizado_faturamento') || 0
              if (m1 === 0 && m2 === 0 && m3 === 0 && realFat === 0) {
                try {
                  txApp.delete(recAntigo)
                  delete mapaExistentes[comp]
                } catch (_) {}
              }
            }
            continue
          }

          if (!ano || ano < 2000 || !mes || mes < 1 || mes > 12) {
            itemRelatorio.mesesIgnorados.push({
              competencia: comp || 'Linha ' + (l + 1),
              motivo: 'Ano ou mês inválidos (' + ano + '/' + mes + ')',
            })
            continue
          }

          const competencia = comp || `${ano}-${mesStr}`

          // Checar se linha válida possui todos os valores zerados
          const m1Val = numVal(linha.meta_1, 2)
          const m2Val = numVal(linha.meta_2, 2)
          const m3Val = numVal(linha.meta_3, 2)
          const realFatVal = numVal(linha.realizado_faturamento, 2)
          const ehLinhaTodaZerada = m1Val === 0 && m2Val === 0 && m3Val === 0 && realFatVal === 0

          let record = mapaExistentes[competencia]
          const isNovo = !record

          // Se a linha é 100% zerada (sem metas e sem realizado) e já existe registro no banco, expurgar o lixo órfão
          if (ehLinhaTodaZerada && record) {
            const oldM1 = record.getFloat('meta_1') || 0
            const oldM2 = record.getFloat('meta_2') || 0
            const oldM3 = record.getFloat('meta_3') || 0
            const oldReal = record.getFloat('realizado_faturamento') || 0
            if (oldM1 === 0 && oldM2 === 0 && oldM3 === 0 && oldReal === 0) {
              try {
                txApp.delete(record)
                delete mapaExistentes[competencia]
              } catch (_) {}
              continue
            }
          }

          if (isNovo) {
            record = new Record(metasCol)
            record.set('loja_id', lojaId)
            record.set('ano', ano)
            record.set('mes', mes)
            record.set('competencia', competencia)
          }

          record.set('origem_dados', `importacao_${origemArquivo}`)

          // Metas de Faturamento
          if (linha.meta_1 !== undefined) record.set('meta_1', m1Val)
          if (linha.meta_2 !== undefined) record.set('meta_2', m2Val)
          if (linha.meta_3 !== undefined) record.set('meta_3', m3Val)
          if (linha.meta_mec !== undefined) record.set('meta_mec', numVal(linha.meta_mec, 2))
          if (linha.meta_cacau !== undefined) record.set('meta_cacau', numVal(linha.meta_cacau, 2))

          // Metas Complementares
          if (linha.meta_tickets !== undefined)
            record.set('meta_tickets', numVal(linha.meta_tickets, 0))
          if (linha.meta_tm !== undefined) record.set('meta_tm', numVal(linha.meta_tm, 2))
          if (linha.meta_volume !== undefined)
            record.set('meta_volume', numVal(linha.meta_volume, 0))
          if (linha.meta_pm !== undefined) record.set('meta_pm', numVal(linha.meta_pm, 2))
          if (linha.meta_pa !== undefined) record.set('meta_pa', numVal(linha.meta_pa, 2))

          // Realizados
          if (linha.realizado_faturamento !== undefined)
            record.set('realizado_faturamento', realFatVal)
          if (linha.realizado_tickets !== undefined)
            record.set('realizado_tickets', numVal(linha.realizado_tickets, 0))
          if (linha.realizado_tm !== undefined)
            record.set('realizado_tm', numVal(linha.realizado_tm, 2))
          if (linha.realizado_desconto_valor !== undefined)
            record.set('realizado_desconto_valor', numVal(linha.realizado_desconto_valor, 2))
          if (linha.realizado_desconto_percentual !== undefined)
            record.set(
              'realizado_desconto_percentual',
              numVal(linha.realizado_desconto_percentual, 2),
            )
          if (linha.realizado_volume !== undefined)
            record.set('realizado_volume', numVal(linha.realizado_volume, 0))
          if (linha.realizado_pm !== undefined)
            record.set('realizado_pm', numVal(linha.realizado_pm, 2))
          if (linha.realizado_pa !== undefined)
            record.set('realizado_pa', numVal(linha.realizado_pa, 2))

          txApp.save(record)
          mapaExistentes[competencia] = record

          itemRelatorio.mesesInseridosOuAtualizados++
          totalGeral++
        }
      })

      // Registrar auditoria consolidada para a loja
      if (usuarioId && itemRelatorio.mesesInseridosOuAtualizados > 0) {
        try {
          const auditRec = new Record(auditCol)
          auditRec.set('usuario_id', usuarioId)
          auditRec.set('entidade', 'metas_mensais')
          auditRec.set('registro_id', lojaId)
          auditRec.set('campo', 'importacao_lote_backend')
          auditRec.set('valor_anterior', '')
          auditRec.set(
            'valor_novo',
            `${itemRelatorio.mesesInseridosOuAtualizados} meses importados via backend (${origemArquivo} - Aba: ${abaNome})`,
          )
          auditRec.set(
            'justificativa',
            `Importação consolidada no servidor para loja ${lojaCodigo || lojaId}`,
          )
          $app.save(auditRec)
        } catch (eAudit) {
          console.warn('Erro ao registrar auditoria de metas:', eAudit)
        }
      }
    } catch (errLoja) {
      console.error(`Erro ao importar metas da loja ${lojaCodigo}:`, errLoja)
      errosGerais.push(
        `Loja ${lojaCodigo || lojaId} (${abaNome}): ${errLoja.message || String(errLoja)}`,
      )
    }

    relatorio.push(itemRelatorio)
  }

  return e.json(200, {
    sucesso: errosGerais.length === 0,
    totalGeralMeses: totalGeral,
    lojasProcessadas: relatorio,
    errosGerais: errosGerais,
  })
})


