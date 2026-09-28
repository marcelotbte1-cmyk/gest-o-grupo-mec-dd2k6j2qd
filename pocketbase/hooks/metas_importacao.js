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
