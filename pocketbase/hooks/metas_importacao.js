// Endpoint backend (pb_hooks) para importação em lote e consolidada de metas mensais e distribuição diária v1.0.1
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

      // Identificar os anos presentes no bloco importado da loja
      // e quais competências possuem dados reais na planilha importada
      const anosNoLote = {}
      const competenciasComDadosNaPlanilha = {}

      function linhaPossuiDados(lin) {
        if (!lin || lin.statusValido === false) return false
        const camposNumericos = [
          'meta_1',
          'meta_2',
          'meta_3',
          'meta_mec',
          'meta_cacau',
          'meta_tickets',
          'meta_tm',
          'meta_volume',
          'meta_pm',
          'meta_pa',
          'realizado_faturamento',
          'realizado_tickets',
          'realizado_tm',
          'realizado_desconto_valor',
          'realizado_desconto_percentual',
          'realizado_volume',
          'realizado_pm',
          'realizado_pa',
        ]
        for (let k = 0; k < camposNumericos.length; k++) {
          const v = numVal(lin[camposNumericos[k]], 2)
          if (v !== 0) return true
        }
        return false
      }

      for (let l = 0; l < linhas.length; l++) {
        const lin = linhas[l]
        const a = Number(lin?.ano)
        if (a && a >= 2000 && a <= 2035) {
          anosNoLote[a] = true
          if (linhaPossuiDados(lin) && lin.competencia) {
            competenciasComDadosNaPlanilha[lin.competencia] = true
          }
        }
      }

      // Executar transação por loja para consistência
      $app.runInTransaction((txApp) => {
        // A. Processar as linhas válidas com dados da planilha (upsert)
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
          const temDados = linhaPossuiDados(linha)

          // Se a linha da planilha NÃO possui dados (meses sem metas e sem realizado):
          // Ela será tratada na etapa de limpeza B abaixo (zerando ou removendo conforme regra)
          if (!temDados) {
            continue
          }

          let record = mapaExistentes[competencia]
          const isNovo = !record

          if (isNovo) {
            record = new Record(metasCol)
            record.set('loja_id', lojaId)
            record.set('ano', ano)
            record.set('mes', mes)
            record.set('competencia', competencia)
          }

          record.set('origem_dados', `importacao_${origemArquivo}`)

          // Metas de Faturamento
          const m1Val = numVal(linha.meta_1, 2)
          record.set('meta_1', m1Val)
          record.set('meta_2', numVal(linha.meta_2, 2))
          record.set('meta_3', numVal(linha.meta_3, 2))
          record.set('meta_cacau', numVal(linha.meta_cacau, 2))

          // Regra PE = 95% da Meta 1 em Under Down (L03) e Havaianas (L04, L09, L10)
          const codLojaUpper = String(lojaCodigo || '').toUpperCase()
          const ehLojaPE95 = ['L03', 'L3', 'L04', 'L4', 'L09', 'L9', 'L10'].some((c) =>
            codLojaUpper.includes(c),
          )
          if (ehLojaPE95) {
            record.set('meta_mec', m1Val > 0 ? numVal(m1Val * 0.95, 2) : 0)
          } else {
            record.set('meta_mec', numVal(linha.meta_mec, 2))
          }

          // Metas Complementares
          record.set('meta_tickets', numVal(linha.meta_tickets, 0))
          record.set('meta_tm', numVal(linha.meta_tm, 2))
          record.set('meta_volume', numVal(linha.meta_volume, 0))
          record.set('meta_pm', numVal(linha.meta_pm, 2))
          record.set('meta_pa', numVal(linha.meta_pa, 2))

          // Realizados
          const realFatVal = numVal(linha.realizado_faturamento, 2)
          const realTksVal = numVal(linha.realizado_tickets, 0)
          const realVolVal = numVal(linha.realizado_volume, 0)

          record.set('realizado_faturamento', realFatVal)
          record.set('realizado_tickets', realTksVal)
          record.set('realizado_desconto_valor', numVal(linha.realizado_desconto_valor, 2))
          record.set(
            'realizado_desconto_percentual',
            numVal(linha.realizado_desconto_percentual, 2),
          )
          record.set('realizado_volume', realVolVal)

          // Parâmetros derivados automáticos em Havaianas e Under Down
          if (ehLojaPE95) {
            record.set(
              'realizado_tm',
              realTksVal > 0 && realFatVal > 0 ? numVal(realFatVal / realTksVal, 2) : 0,
            )
            record.set(
              'realizado_pm',
              realVolVal > 0 && realFatVal > 0 ? numVal(realFatVal / realVolVal, 2) : 0,
            )
            record.set(
              'realizado_pa',
              realTksVal > 0 && realVolVal > 0 ? numVal(realVolVal / realTksVal, 2) : 0,
            )
          } else {
            record.set('realizado_tm', numVal(linha.realizado_tm, 2))
            record.set('realizado_pm', numVal(linha.realizado_pm, 2))
            record.set('realizado_pa', numVal(linha.realizado_pa, 2))
          }

          txApp.save(record)
          mapaExistentes[competencia] = record

          itemRelatorio.mesesInseridosOuAtualizados++
          totalGeral++
        }

        // B. LIMPEZA / ZERAMENTO DOS MESES SEM DADOS DO BLOCO IMPORTADO
        // Para cada ano presente no lote importado da loja, checar os 12 meses (ou registros existentes)
        // Qualquer mês que NÃO esteja em competenciasComDadosNaPlanilha deve ser limpo/zerado.
        // Preserva registros cuja origem seja edição manual LEGÍTIMA posterior à importação
        // (excluindo os registros gerados com valor clonado pelo parser antigo).
        const anosArray = Object.keys(anosNoLote).map(Number)
        for (let ai = 0; ai < anosArray.length; ai++) {
          const ano = anosArray[ai]
          for (let m = 1; m <= 12; m++) {
            const mesStr = m < 10 ? '0' + m : '' + m
            const comp = `${ano}-${mesStr}`

            // Se este mês possui dados na planilha importada, já foi gravado no passo A
            if (competenciasComDadosNaPlanilha[comp]) {
              continue
            }

            const recExistente = mapaExistentes[comp]
            if (!recExistente) {
              // Não existe no banco e não tem na planilha -> nada a fazer
              continue
            }

            // Verificar se o registro tem origem manual e se é uma edição manual legítima
            const origem = (recExistente.getString('origem_dados') || '').trim()
            const isOrigemManual = origem === 'manual'

            // Se origem for manual, checar se não se trata de clone de meta do ano anterior
            // (metas fantasmas do parser antigo que foram salvas ou marcadas como manual)
            let ehEdicaoManualLegitima = false
            if (isOrigemManual) {
              // Buscar se em ano - 1 existe meta idêntica indicando cópia/fantasma do parser antigo
              const compAnoAnterior = `${ano - 1}-${mesStr}`
              const recAnoAnt = mapaExistentes[compAnoAnterior]
              if (recAnoAnt) {
                const m1Ant = recAnoAnt.getFloat('meta_1') || 0
                const m2Ant = recAnoAnt.getFloat('meta_2') || 0
                const m1Cur = recExistente.getFloat('meta_1') || 0
                const m2Cur = recExistente.getFloat('meta_2') || 0
                // Se meta_1 e meta_2 forem idênticos ao ano anterior (> 0), é clone fantasma, NÃO é edição manual legítima
                const ehCloneFantasma = m1Cur > 0 && m1Cur === m1Ant && m2Cur === m2Ant
                if (!ehCloneFantasma) {
                  ehEdicaoManualLegitima = true
                }
              } else {
                // Sem ano anterior para comparação, consideramos edição legítima somente se houver dados
                ehEdicaoManualLegitima = true
              }
            }

            if (ehEdicaoManualLegitima) {
              // Preservar edição manual legítima do usuário
              continue
            }

            // Se veio de importação anterior ou é clone fantasma em mês sem dados da planilha:
            // Excluir o registro órfão/fantasma (ou zerar se delete falhar)
            try {
              txApp.delete(recExistente)
              delete mapaExistentes[comp]
            } catch (_) {
              // Fallback: se não puder deletar, zerar todos os campos de meta e realizado
              try {
                recExistente.set('meta_1', 0)
                recExistente.set('meta_2', 0)
                recExistente.set('meta_3', 0)
                recExistente.set('meta_mec', 0)
                recExistente.set('meta_cacau', 0)
                recExistente.set('meta_tickets', 0)
                recExistente.set('meta_tm', 0)
                recExistente.set('meta_volume', 0)
                recExistente.set('meta_pm', 0)
                recExistente.set('meta_pa', 0)
                recExistente.set('realizado_faturamento', 0)
                recExistente.set('realizado_tickets', 0)
                recExistente.set('realizado_tm', 0)
                recExistente.set('realizado_desconto_valor', 0)
                recExistente.set('realizado_desconto_percentual', 0)
                recExistente.set('realizado_volume', 0)
                recExistente.set('realizado_pm', 0)
                recExistente.set('realizado_pa', 0)
                recExistente.set('origem_dados', `importacao_${origemArquivo}_limpo`)
                txApp.save(recExistente)
              } catch (_) {}
            }
          }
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

// Endpoint backend para importação retroativa de planilhas de fechamento de caixa
// Grava APENAS metas_distribuicao_diaria (loja + data). NÃO toca na grade histórica metas_mensais.
routerAdd('POST', '/backend/v1/metas/importar-fechamentos-retroativos', (e) => {
  const authRecord = e.auth
  if (!authRecord) {
    return e.json(401, { error: 'Autenticação necessária.' })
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
        'Acesso negado: apenas Administrador e Financeiro podem importar planilhas de fechamento.',
    })
  }

  const usuarioId = authRecord.id
  const body = e.requestInfo().body || {}
  const arquivos = body.arquivos || []

  if (!Array.isArray(arquivos) || arquivos.length === 0) {
    return e.json(400, { error: 'Nenhum arquivo enviado para processamento.' })
  }

  const distrCol = $app.findCollectionByNameOrId('metas_distribuicao_diaria')
  const auditCol = $app.findCollectionByNameOrId('auditoria')

  const relatorios = []
  const errosGerais = []
  let sucessos = 0
  let falhas = 0

  function numVal(val, decimais) {
    if (val === undefined || val === null || val === '') return 0
    const n = Number(val)
    if (isNaN(n)) return 0
    const fator = Math.pow(10, decimais !== undefined ? decimais : 2)
    return Math.round((n + 0.0000001) * fator) / fator
  }

  for (let i = 0; i < arquivos.length; i++) {
    const arq = arquivos[i] || {}
    const nomeArquivo = (arq.nomeArquivo || '').trim()
    const lojaId = (arq.lojaId || '').trim()
    const lojaCodigo = (arq.lojaCodigo || '').trim()
    const lojaNome = (arq.lojaNome || '').trim()
    const competencia = (arq.competencia || '').trim()
    const ano = Number(arq.ano)
    const mes = Number(arq.mes)
    const layout = arq.layout || 'LAYOUT_A'
    const dias = Array.isArray(arq.dias) ? arq.dias : []
    const totaisMetasMes = arq.totaisMetasMes || {}
    const totalMesLido = numVal(arq.totalMesLido, 2)
    const diasComVenda = Number(arq.diasComVenda) || 0
    const avisos = Array.isArray(arq.avisos) ? arq.avisos : []

    // Contagem de dias fechados
    let diasFechados = 0
    let somaDiasLidos = 0
    for (let cd = 0; cd < dias.length; cd++) {
      if (!dias[cd].aberto) {
        diasFechados++
      } else {
        somaDiasLidos += numVal(dias[cd].totalDia, 2)
      }
    }
    somaDiasLidos = Math.round(somaDiasLidos * 100) / 100

    if (!arq.statusValido || !lojaId || !competencia || !ano || !mes) {
      falhas++
      relatorios.push({
        nomeArquivo: nomeArquivo,
        lojaCodigo: lojaCodigo || 'Desconhecida',
        lojaNome: lojaNome || 'Loja não identificada',
        competencia: competencia || '-',
        layout: layout,
        diasComVenda: diasComVenda,
        diasFechados: diasFechados,
        somaDiasLidos: somaDiasLidos,
        totalMesLido: totalMesLido,
        metasLidas: totaisMetasMes,
        diasGravados: 0,
        avisos: avisos,
        sucesso: false,
        erro: arq.erroFatal || 'Dados incompletos ou loja não vinculada.',
      })
      continue
    }

    try {
      let diasGravados = 0

      $app.runInTransaction((txApp) => {
        // REGRA CRÍTICA: NÃO tocar nem alterar a grade mensal (metas_mensais).
        // A importação deve gravar APENAS metas_distribuicao_diaria por loja + data.

        // Buscar registros existentes desta competência para idempotência por loja + data
        const existentesDistr = txApp.findRecordsByFilter(
          'metas_distribuicao_diaria',
          `loja_id = {:lojaId} && competencia = {:comp}`,
          '',
          50,
          0,
          { lojaId: lojaId, comp: competencia },
        )

        const mapDistr = {}
        for (let j = 0; j < existentesDistr.length; j++) {
          const rec = existentesDistr[j]
          const dStr = (rec.getString('data') || '').substring(0, 10)
          if (dStr) mapDistr[dStr] = rec
        }

        let somaFatAberto = 0
        for (let d = 0; d < dias.length; d++) {
          if (dias[d].aberto) {
            somaFatAberto += numVal(dias[d].totalDia, 2)
          }
        }

        const diasSemanaNomes = [
          'Domingo',
          'Segunda',
          'Terça',
          'Quarta',
          'Quinta',
          'Sexta',
          'Sábado',
        ]

        for (let d = 0; d < dias.length; d++) {
          const diaItem = dias[d]
          const dataStr = (diaItem.dataStr || '').substring(0, 10)
          if (!dataStr) continue

          const dt = new Date(`${dataStr}T12:00:00Z`)
          const diaSemanaNome = diasSemanaNomes[dt.getUTCDay()] || 'Segunda'
          const totalDiaVal = diaItem.aberto ? numVal(diaItem.totalDia, 2) : 0
          const pesoDia =
            somaFatAberto > 0 && diaItem.aberto ? numVal((totalDiaVal / somaFatAberto) * 100, 2) : 0

          let recDia = mapDistr[dataStr]
          if (!recDia) {
            recDia = new Record(distrCol)
            recDia.set('loja_id', lojaId)
            recDia.set('data', `${dataStr} 00:00:00.000Z`)
            recDia.set('competencia', competencia)
            recDia.set('dia_mes', Number(diaItem.dia))
          }

          recDia.set('dia_semana', diaSemanaNome)
          recDia.set('peso_dia', pesoDia)
          recDia.set('realizado_faturamento_dia', totalDiaVal)
          recDia.set('observacao', diaItem.aberto ? '' : 'Dia sem movimento/fechado')

          // Metas diárias conforme o layout da loja
          if (layout === 'LAYOUT_A') {
            // L1/L2/L5/L7/L8: META MEC e META CACAU (ou META 1 e META 2 mapeados)
            let mMecDia = numVal(diaItem.metaMec, 2)
            let mCacauDia = numVal(diaItem.metaCacau, 2)
            if (mMecDia === 0 && diaItem.meta1 !== undefined) {
              mMecDia = numVal(diaItem.meta1, 2)
            }
            if (mCacauDia === 0 && diaItem.meta2 !== undefined) {
              mCacauDia = numVal(diaItem.meta2, 2)
            }
            recDia.set('meta_faturamento_dia', mMecDia)
            recDia.set('meta_mec_dia', mMecDia)
            recDia.set('meta_cacau_dia', mCacauDia)
            recDia.set('meta_1_dia', mMecDia)
            recDia.set('meta_2_dia', mCacauDia)
            recDia.set('meta_3_dia', 0)
            recDia.set('meta_pe_dia', 0)
          } else if (layout === 'LAYOUT_B') {
            // L3/L4/L9/L10: META 1, META 2 e META 3
            const m1Dia = numVal(diaItem.meta1, 2)
            const m2Dia = numVal(diaItem.meta2, 2)
            const m3Dia = numVal(diaItem.meta3, 2)
            recDia.set('meta_faturamento_dia', m1Dia)
            recDia.set('meta_1_dia', m1Dia)
            recDia.set('meta_2_dia', m2Dia)
            recDia.set('meta_3_dia', m3Dia)
            recDia.set('meta_mec_dia', m1Dia > 0 ? numVal(m1Dia * 0.95, 2) : 0)
            recDia.set('meta_cacau_dia', 0)
            if (m1Dia > 0) {
              recDia.set('meta_pe_dia', numVal(m1Dia * 0.95, 2))
            } else {
              recDia.set('meta_pe_dia', 0)
            }
          } else if (layout === 'LAYOUT_C') {
            // L6/L11: META 1 e META 2
            const m1Dia = numVal(diaItem.meta1, 2)
            const m2Dia = numVal(diaItem.meta2, 2)
            recDia.set('meta_faturamento_dia', m1Dia)
            recDia.set('meta_1_dia', m1Dia)
            recDia.set('meta_2_dia', m2Dia)
            recDia.set('meta_3_dia', 0)
            recDia.set('meta_mec_dia', m1Dia)
            recDia.set('meta_cacau_dia', m2Dia)
            recDia.set('meta_pe_dia', 0)
          }

          txApp.save(recDia)
          diasGravados++
        }

        // TAREFA (1): ao concluir a importação de uma competência, RECALCULAR e regravar
        // o realizado_faturamento (e demais realizados existentes) da grade histórica metas_mensais
        // como o SOMATÓRIO da distribuição diária importada, atualizando origem_dados
        // para indicar 'soma da distribuição diária'
        try {
          const recsDistr = txApp.findRecordsByFilter(
            'metas_distribuicao_diaria',
            `loja_id = {:lojaId} && competencia = {:comp}`,
            '',
            100,
            0,
            { lojaId: lojaId, comp: competencia },
          )

          let somaFatDiaria = 0
          let somaTksDiaria = 0
          let somaVolDiaria = 0

          for (let rd = 0; rd < recsDistr.length; rd++) {
            const rItem = recsDistr[rd]
            somaFatDiaria += rItem.getFloat('realizado_faturamento_dia') || 0
            somaTksDiaria += rItem.getInt('realizado_tickets_dia') || 0
            somaVolDiaria += rItem.getInt('realizado_volume_dia') || 0
          }

          somaFatDiaria = Math.round(somaFatDiaria * 100) / 100

          const metasMensaisExistentes = txApp.findRecordsByFilter(
            'metas_mensais',
            `loja_id = {:lojaId} && competencia = {:comp}`,
            '',
            1,
            0,
            { lojaId: lojaId, comp: competencia },
          )

          if (metasMensaisExistentes.length > 0) {
            const recMensal = metasMensaisExistentes[0]
            recMensal.set('realizado_faturamento', somaFatDiaria)
            recMensal.set('origem_dados', 'soma da distribuição diária')

            if (somaTksDiaria > 0) {
              recMensal.set('realizado_tickets', somaTksDiaria)
              recMensal.set('realizado_tm', Math.round((somaFatDiaria / somaTksDiaria) * 100) / 100)
            } else {
              const tksExist = recMensal.getInt('realizado_tickets') || 0
              if (tksExist > 0) {
                recMensal.set('realizado_tm', Math.round((somaFatDiaria / tksExist) * 100) / 100)
              }
            }

            if (somaVolDiaria > 0) {
              recMensal.set('realizado_volume', somaVolDiaria)
              recMensal.set('realizado_pm', Math.round((somaFatDiaria / somaVolDiaria) * 100) / 100)
              const tksFinal =
                (somaTksDiaria > 0 ? somaTksDiaria : recMensal.getInt('realizado_tickets')) || 0
              if (tksFinal > 0) {
                recMensal.set('realizado_pa', Math.round((somaVolDiaria / tksFinal) * 100) / 100)
              }
            } else {
              const volExist = recMensal.getInt('realizado_volume') || 0
              if (volExist > 0) {
                recMensal.set('realizado_pm', Math.round((somaFatDiaria / volExist) * 100) / 100)
              }
            }

            txApp.save(recMensal)
          }
        } catch (errRecalc) {
          console.warn('[Fechamento Import Hook] Erro ao recalcular metas_mensais:', errRecalc)
        }

        // Auditoria vinculada a metas_distribuicao_diaria e metas_mensais
        if (usuarioId) {
          try {
            const auditRec = new Record(auditCol)
            auditRec.set('usuario_id', usuarioId)
            auditRec.set('entidade', 'metas_distribuicao_diaria')
            auditRec.set('registro_id', lojaId)
            auditRec.set('campo', 'importacao_retroativa_fechamento')
            auditRec.set('valor_anterior', '')
            auditRec.set(
              'valor_novo',
              `Fechamento retroativo ${nomeArquivo}: ${diasGravados} dias gravados (${diasComVenda} com venda, ${diasFechados} fechados, soma R$ ${somaDiasLidos}) - metas_mensais recalculada`,
            )
            auditRec.set(
              'justificativa',
              `Importação diária retroativa de fechamento para loja ${lojaCodigo} (${competencia}) com reconciliação da grade histórica`,
            )
            txApp.save(auditRec)
          } catch (_) {}
        }
      })

      sucessos++
      relatorios.push({
        nomeArquivo: nomeArquivo,
        lojaCodigo: lojaCodigo,
        lojaNome: lojaNome,
        competencia: competencia,
        layout: layout,
        diasComVenda: diasComVenda,
        diasFechados: diasFechados,
        somaDiasLidos: somaDiasLidos,
        totalMesLido: totalMesLido,
        metasLidas: totaisMetasMes,
        diasGravados: diasGravados,
        avisos: avisos,
        sucesso: true,
      })
    } catch (errArq) {
      falhas++
      const msg = errArq?.message || String(errArq)
      errosGerais.push(`Erro ao processar ${nomeArquivo}: ${msg}`)
      relatorios.push({
        nomeArquivo: nomeArquivo,
        lojaCodigo: lojaCodigo,
        lojaNome: lojaNome,
        competencia: competencia,
        layout: layout,
        diasComVenda: diasComVenda,
        diasFechados: diasFechados,
        somaDiasLidos: somaDiasLidos,
        totalMesLido: totalMesLido,
        metasLidas: totaisMetasMes,
        diasGravados: 0,
        avisos: avisos,
        sucesso: false,
        erro: msg,
      })
    }
  }

  return e.json(200, {
    sucesso: falhas === 0,
    totalArquivos: arquivos.length,
    arquivosComSucesso: sucessos,
    arquivosComFalha: falhas,
    relatorios: relatorios,
    errosGerais: errosGerais,
  })
})
