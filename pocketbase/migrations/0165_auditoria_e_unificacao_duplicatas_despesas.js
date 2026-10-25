/// <reference path="../pb_data/types.d.ts" />

/**
 * Migração 0165: Auditoria de duplicatas em descrições e fornecedores ativos
 * por nome normalizado (sem acento, minúsculas, sem espaços/hífens duplos).
 * Remapeia lançamentos e parcelas para as entidades oficiais, desativa as duplicatas
 * e valida os totais por loja × mês centavo a centavo antes e depois.
 */
migrate(
  (app) => {
    const normalizarNome = (str) => {
      if (!str) return ''
      return String(str)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[-_\s]+/g, ' ')
        .trim()
    }

    const normalizarChave = (str) => {
      return normalizarNome(str).replace(/[^a-z0-9]/g, '')
    }

    // =========================================================================
    // ETAPA 0: AUDITORIA PRÉVIA DE TOTAIS POR LOJA × MÊS (CENTAVO A CENTAVO)
    // =========================================================================
    const totaisAntes = {}
    let somaGeralAntes = 0
    let totalLancsAntes = 0

    const lancsOrig = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 30000, 0)
    totalLancsAntes = lancsOrig.length

    for (let i = 0; i < lancsOrig.length; i++) {
      const l = lancsOrig[i]
      const lojaId = l.getString('loja_id')
      const comp =
        l.getString('competencia') ||
        l.getInt('ano') + '-' + String(l.getInt('mes')).padStart(2, '0')
      const val = l.getFloat('valor')
      const chave = lojaId + '||' + comp
      totaisAntes[chave] = (totaisAntes[chave] || 0) + val
      somaGeralAntes += val
    }

    console.log(
      `[0165] AUDITORIA ANTES: ${totalLancsAntes} lançamentos. Soma total = ${somaGeralAntes.toFixed(2)}`,
    )

    // =========================================================================
    // ETAPA 1: AUDITORIA E DEDUPLICAÇÃO DE DESCRIÇÕES ATIVAS
    // =========================================================================
    const descricoesAtivas = app.findRecordsByFilter(
      'despesas_descricoes',
      'ativo = true',
      'created',
      5000,
      0,
    )
    console.log(`[0165] Total de descrições ativas encontradas: ${descricoesAtivas.length}`)

    // Agrupar por grupo_id + nomeNormalizado
    const gruposDescricoes = new Map() // chave -> Record[]
    for (let i = 0; i < descricoesAtivas.length; i++) {
      const d = descricoesAtivas[i]
      const grupoId = d.getString('grupo_id') || '__sem_grupo__'
      const nomeNorm = normalizarNome(d.getString('descricao_padronizada'))
      const chaveNorm = normalizarChave(d.getString('descricao_padronizada'))
      const compositeKey = `${grupoId}:::${chaveNorm}`

      if (!gruposDescricoes.has(compositeKey)) {
        gruposDescricoes.set(compositeKey, [])
      }
      gruposDescricoes.get(compositeKey).push(d)
    }

    const mapaRemapearDescId = new Map() // idDuplicada -> idOficial
    const relatorioDescricoesDuplicadas = []

    for (const [chave, lista] of gruposDescricoes.entries()) {
      if (lista.length > 1) {
        // Escolhe a oficial: preferência para registro que tenha observações contendo 'oficial' ou o mais antigo
        let oficial =
          lista.find((d) => (d.getString('observacoes') || '').toLowerCase().includes('oficial')) ||
          lista[0]

        for (const dup of lista) {
          if (dup.id !== oficial.id) {
            mapaRemapearDescId.set(dup.id, oficial.id)
            dup.set('ativo', false)
            dup.set(
              'observacoes',
              `Duplicata inativada pela migração 0165. Unificada em ${oficial.id}`,
            )
            app.save(dup)
            relatorioDescricoesDuplicadas.push({
              duplicadaId: dup.id,
              duplicadaNome: dup.getString('descricao_padronizada'),
              oficialId: oficial.id,
              oficialNome: oficial.getString('descricao_padronizada'),
              grupoId: oficial.getString('grupo_id'),
            })
          }
        }
      }
    }

    console.log(`[0165] Descrições duplicadas unificadas: ${relatorioDescricoesDuplicadas.length}`)

    // =========================================================================
    // ETAPA 2: AUDITORIA E DEDUPLICAÇÃO DE FORNECEDORES ATIVOS
    // =========================================================================
    const fornecedoresAtivos = app.findRecordsByFilter(
      'despesas_fornecedores',
      'ativo = true',
      'created',
      5000,
      0,
    )
    console.log(`[0165] Total de fornecedores ativos encontrados: ${fornecedoresAtivos.length}`)

    // Agrupar fornecedores por nomeNormalizado
    const gruposFornecedores = new Map() // chave -> Record[]
    for (let i = 0; i < fornecedoresAtivos.length; i++) {
      const f = fornecedoresAtivos[i]
      const chaveNorm = normalizarChave(f.getString('nome_padronizado'))
      if (!chaveNorm) continue

      if (!gruposFornecedores.has(chaveNorm)) {
        gruposFornecedores.set(chaveNorm, [])
      }
      gruposFornecedores.get(chaveNorm).push(f)
    }

    const mapaRemapearFornId = new Map() // idDuplicado -> idOficial
    const relatorioFornecedoresDuplicados = []

    for (const [chave, lista] of gruposFornecedores.entries()) {
      if (lista.length > 1) {
        // Escolhe o oficial: preferência para quem tem observações com 'oficial' ou o mais antigo
        let oficial =
          lista.find((f) => (f.getString('observacoes') || '').toLowerCase().includes('oficial')) ||
          lista[0]

        // Mesclar marcas e variações encontradas no oficial
        let marcasSet = new Set()
        try {
          const mRaw = oficial.get('marcas')
          if (Array.isArray(mRaw)) mRaw.forEach((m) => marcasSet.add(m))
        } catch (_) {}

        for (const dup of lista) {
          if (dup.id !== oficial.id) {
            mapaRemapearFornId.set(dup.id, oficial.id)
            try {
              const mDup = dup.get('marcas')
              if (Array.isArray(mDup)) mDup.forEach((m) => marcasSet.add(m))
            } catch (_) {}

            dup.set('ativo', false)
            dup.set(
              'observacoes',
              `Duplicata inativada pela migração 0165. Unificada em ${oficial.id}`,
            )
            app.save(dup)

            relatorioFornecedoresDuplicados.push({
              duplicadoId: dup.id,
              duplicadoNome: dup.getString('nome_padronizado'),
              oficialId: oficial.id,
              oficialNome: oficial.getString('nome_padronizado'),
            })
          }
        }

        oficial.set('marcas', Array.from(marcasSet))
        app.save(oficial)
      }
    }

    console.log(
      `[0165] Fornecedores duplicados unificados: ${relatorioFornecedoresDuplicados.length}`,
    )

    // =========================================================================
    // ETAPA 3: REMAPEAR LANÇAMENTOS E PARCELAS (SEM TOCAR EM VALOR, DATA, LOJA OU CLASSIFICAÇÃO)
    // =========================================================================
    let lancsAtualizados = 0
    if (mapaRemapearDescId.size > 0 || mapaRemapearFornId.size > 0) {
      for (let i = 0; i < lancsOrig.length; i++) {
        const lanc = lancsOrig[i]
        let alterou = false

        const dId = lanc.getString('descricao_id')
        if (dId && mapaRemapearDescId.has(dId)) {
          lanc.set('descricao_id', mapaRemapearDescId.get(dId))
          alterou = true
        }

        const fId = lanc.getString('fornecedor_id')
        if (fId && mapaRemapearFornId.has(fId)) {
          const novoFornId = mapaRemapearFornId.get(fId)
          lanc.set('fornecedor_id', novoFornId)
          // Atualiza fornecedor_nome para o nome oficial se necessário
          try {
            const fOfic = app.findRecordById('despesas_fornecedores', novoFornId)
            lanc.set('fornecedor_nome', fOfic.getString('nome_padronizado'))
          } catch (_) {}
          alterou = true
        }

        if (alterou) {
          app.save(lanc)
          lancsAtualizados++
        }
      }
      console.log(`[0165] Lançamentos remapeados para entidades oficiais: ${lancsAtualizados}`)

      // Remapear despesas_parcelas
      const parcelas = app.findRecordsByFilter('despesas_parcelas', '1 = 1', 'id', 30000, 0)
      let parcelasAtualizadas = 0
      for (let i = 0; i < parcelas.length; i++) {
        const p = parcelas[i]
        let alterou = false
        const fId = p.getString('fornecedor_id')
        if (fId && mapaRemapearFornId.has(fId)) {
          const novoFornId = mapaRemapearFornId.get(fId)
          p.set('fornecedor_id', novoFornId)
          try {
            const fOfic = app.findRecordById('despesas_fornecedores', novoFornId)
            p.set('fornecedor_nome', fOfic.getString('nome_padronizado'))
          } catch (_) {}
          alterou = true
        }

        if (alterou) {
          app.save(p)
          parcelasAtualizadas++
        }
      }
      console.log(`[0165] Parcelas remapeadas para fornecedores oficiais: ${parcelasAtualizadas}`)
    }

    // =========================================================================
    // ETAPA 4: VERIFICAÇÃO OBRIGATÓRIA CENTAVO A CENTAVO (ANTES VS DEPOIS)
    // =========================================================================
    const totaisDepois = {}
    let somaGeralDepois = 0
    let totalLancsDepois = 0

    const lancsPos = app.findRecordsByFilter('despesas_lancamentos', '1 = 1', 'id', 30000, 0)
    totalLancsDepois = lancsPos.length

    for (let i = 0; i < lancsPos.length; i++) {
      const l = lancsPos[i]
      const lojaId = l.getString('loja_id')
      const comp =
        l.getString('competencia') ||
        l.getInt('ano') + '-' + String(l.getInt('mes')).padStart(2, '0')
      const val = l.getFloat('valor')
      const chave = lojaId + '||' + comp
      totaisDepois[chave] = (totaisDepois[chave] || 0) + val
      somaGeralDepois += val
    }

    let divergencias = 0
    const todasChaves = new Set([...Object.keys(totaisAntes), ...Object.keys(totaisDepois)])
    for (const ch of todasChaves) {
      const vA = totaisAntes[ch] || 0
      const vD = totaisDepois[ch] || 0
      const diff = Math.abs(vA - vD)
      if (diff > 0.009) {
        console.log(
          `[0165] ERRO CRÍTICO: Divergência na chave ${ch}: antes=${vA.toFixed(2)}, depois=${vD.toFixed(2)} (dif=${diff.toFixed(2)})`,
        )
        divergencias++
      }
    }

    if (totalLancsAntes !== totalLancsDepois) {
      throw new Error(
        `[0165] Quantidade de lançamentos divergente! Antes=${totalLancsAntes}, Depois=${totalLancsDepois}`,
      )
    }

    if (divergencias > 0 || Math.abs(somaGeralAntes - somaGeralDepois) > 0.009) {
      throw new Error(
        `[0165] CONFERÊNCIA CENTAVO A CENTAVO FALHOU! ${divergencias} divergências. Soma antes=${somaGeralAntes.toFixed(2)}, soma depois=${somaGeralDepois.toFixed(2)}`,
      )
    }

    console.log(
      `[0165] CONFERÊNCIA CENTAVO A CENTAVO 100% APROVADA: ${totalLancsDepois} lançamentos, Total geral = R$ ${somaGeralDepois.toFixed(2)} idêntico ao original.`,
    )
  },
  (app) => {
    // Migração de consolidação e auditoria idempotente: noop
  },
)
