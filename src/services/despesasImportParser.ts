import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import type { DespesaGrupo, DespesaDescricao, DespesaFornecedor, MarcaDespesa } from '@/types'

export interface ItemDespesaUnificadaImport {
  descricaoPadronizada: string
  grupos: string[] // ex: ["Custo de ocupação"]
  marcas: string[] // ex: ["Cacau Show", "Havaianas"]
  lojas: string[] // ex: ["L1", "L2", "L5"]
  codigosOriginais?: string
  variacoesEncontradas?: string
}

export interface ItemFornecedorUnificadoImport {
  fornecedorPadronizado: string
  marcas: string[]
  lojas: string[]
  variacoesEncontradas?: string
}

export interface ItemLojaMarcaImport {
  lojaCodigo: string
  marca: string
  ignorar: boolean
}

export interface ResultadoParseDespesasFornecedores {
  sucesso: boolean
  despesas: ItemDespesaUnificadaImport[]
  fornecedores: ItemFornecedorUnificadoImport[]
  lojasMarcas: ItemLojaMarcaImport[]
  gruposIdentificados: string[]
  marcasIdentificadas: string[]
  avisos: string[]
  erros: string[]
}

export interface ResultadoGravacaoDespesasFornecedores {
  gruposCriados: number
  gruposAtualizados: number
  descricoesCriadas: number
  descricoesAtualizadas: number
  fornecedoresCriados: number
  fornecedoresAtualizados: number
  erros: string[]
}

/**
 * Normaliza e separa lista separada por vírgula, barra ou ponto-e-vírgula
 */
export function separarLista(texto: any): string[] {
  if (texto === undefined || texto === null) return []
  const str = String(texto).trim()
  if (!str) return []
  return str
    .split(/[,;\n\r]+/)
    .map((s) => s.trim())
    .filter((s) => Boolean(s))
}

/**
 * Normaliza a string de marca para um dos nomes padrão
 */
export function normalizarNomeMarca(marcaStr: string): MarcaDespesa {
  const norm = (marcaStr || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (norm.includes('cacau')) return 'Cacau Show'
  if (norm.includes('havaianas')) return 'Havaianas'
  if (norm.includes('pingo')) return 'Pingo Doce'
  if (norm.includes('under')) return 'Under Down'
  return 'Todas'
}

/**
 * Normaliza texto para comparação de cabeçalho
 */
function normalizarHeader(texto: any): string {
  if (texto === undefined || texto === null) return ''
  return String(texto)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * Verifica se um texto é linha de total / subtotal
 */
function ehLinhaTotal(texto: string): boolean {
  const n = normalizarHeader(texto)
  return (
    n.startsWith('total') ||
    n.startsWith('subtotal') ||
    n.startsWith('sub-total') ||
    n.includes('total geral') ||
    n === 'total' ||
    n === 'subtotal'
  )
}

/**
 * Verifica se um valor é puramente numérico (ex: "100", "200", 124.32),
 * o que indica código ou valor deslocado e NÃO descrição textual padronizada.
 */
function ehNumeroPuro(val: any): boolean {
  if (typeof val === 'number') return true
  if (val === undefined || val === null) return false
  const s = String(val).trim().replace(/\./g, '').replace(',', '.')
  if (!s) return false
  return !isNaN(Number(s)) && !isNaN(parseFloat(s))
}

/**
 * Lê o workbook XLSX de despesas e fornecedores.
 * Localiza a linha de cabeçalho de cada aba e mapeia as colunas PELO NOME DO CABEÇALHO,
 * nunca por posição fixa; ignora linhas de totais/subtotais e linhas em branco.
 */
export function parseWorkbookDespesasFornecedores(
  workbook: XLSX.WorkBook,
): ResultadoParseDespesasFornecedores {
  const avisos: string[] = []
  const erros: string[] = []
  const despesas: ItemDespesaUnificadaImport[] = []
  const fornecedores: ItemFornecedorUnificadoImport[] = []
  const lojasMarcas: ItemLojaMarcaImport[] = []
  const gruposSet = new Set<string>()
  const marcasSet = new Set<string>()

  // -------------------------------------------------------------
  // 1. Aba: "Lojas e marcas"
  // -------------------------------------------------------------
  const abaLojas = workbook.SheetNames.find((n) => {
    const limpo = normalizarHeader(n)
    return limpo.includes('lojas e marcas') || limpo.includes('loja e marca') || limpo === 'lojas'
  })

  if (abaLojas) {
    const sheet = workbook.Sheets[abaLojas]
    const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

    // Achar linha de cabeçalho pelo nome
    let headerRowIdx = -1
    let colLoja = -1
    let colMarca = -1

    for (let r = 0; r < Math.min(data.length, 15); r++) {
      const row = data[r]
      if (!Array.isArray(row)) continue

      let achouLoja = -1
      let achouMarca = -1

      row.forEach((cell, idx) => {
        const h = normalizarHeader(cell)
        if (h === 'loja' || h.includes('lojas') || h.includes('codigo loja')) achouLoja = idx
        if (h === 'marca' || h.includes('marcas')) achouMarca = idx
      })

      if (achouLoja >= 0 && achouMarca >= 0) {
        headerRowIdx = r
        colLoja = achouLoja
        colMarca = achouMarca
        break
      }
    }

    if (headerRowIdx >= 0) {
      for (let r = headerRowIdx + 1; r < data.length; r++) {
        const row = data[r]
        if (!Array.isArray(row)) continue
        const rawLoja = String(row[colLoja] || '').trim()
        const rawMarca = String(row[colMarca] || '').trim()
        if (!rawLoja && !rawMarca) continue
        if (ehLinhaTotal(rawLoja) || ehLinhaTotal(rawMarca)) continue

        // Regra da planilha: ignorar L12
        const ignorar = rawLoja.toUpperCase() === 'L12' || rawLoja.toUpperCase().includes('LOJA 12')

        lojasMarcas.push({
          lojaCodigo: rawLoja,
          marca: rawMarca,
          ignorar,
        })

        if (rawMarca && !ignorar) {
          marcasSet.add(rawMarca)
        }
      }
    } else {
      avisos.push('Cabeçalho de "Lojas e marcas" não localizado com as colunas Loja e Marca.')
    }
  } else {
    avisos.push('Aba "Lojas e marcas" não encontrada no arquivo (usando marcas padrão).')
  }

  // -------------------------------------------------------------
  // 2. Aba: "Despesas unificadas"
  // Colunas esperadas: "Descrição padronizada", "Grupo de despesas", "Marcas", "Lojas", "Códigos originais", "Variações encontradas"
  // -------------------------------------------------------------
  const abaDespesas = workbook.SheetNames.find((n) => {
    const limpo = normalizarHeader(n)
    return (
      limpo.includes('despesas unificadas') ||
      limpo.includes('despesa unificada') ||
      limpo === 'despesas'
    )
  })

  if (!abaDespesas) {
    erros.push('Aba "Despesas unificadas" não encontrada no arquivo XLSX.')
  } else {
    const sheet = workbook.Sheets[abaDespesas]
    const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

    let colDesc = -1
    let colGrupo = -1
    let colMarcas = -1
    let colLojas = -1
    let colCodigos = -1
    let colVariacoes = -1
    let headerRowIdx = -1

    // Localizar linha de cabeçalho pelo nome
    for (let r = 0; r < Math.min(data.length, 15); r++) {
      const row = data[r]
      if (!Array.isArray(row)) continue

      let cDesc = -1
      let cGrupo = -1
      let cMarcas = -1
      let cLojas = -1
      let cCodigos = -1
      let cVariacoes = -1

      row.forEach((cell, idx) => {
        const h = normalizarHeader(cell)
        if (!h) return

        // Descrição padronizada
        if (
          h.includes('descricao padronizada') ||
          (h.includes('descricao') && !h.includes('grupo'))
        ) {
          cDesc = idx
        }
        // Grupo de despesas
        else if (h.includes('grupo')) {
          cGrupo = idx
        }
        // Marcas
        else if (h.includes('marca')) {
          cMarcas = idx
        }
        // Lojas
        else if (h.includes('loja')) {
          cLojas = idx
        }
        // Códigos originais
        else if (h.includes('codigo') || h.includes('cod.')) {
          cCodigos = idx
        }
        // Variações encontradas
        else if (h.includes('variac')) {
          cVariacoes = idx
        }
      })

      // Consideramos cabeçalho válido se encontrou pelo menos Descrição e Grupo
      if (cDesc >= 0 && (cGrupo >= 0 || cMarcas >= 0 || cLojas >= 0)) {
        headerRowIdx = r
        colDesc = cDesc
        colGrupo = cGrupo
        colMarcas = cMarcas
        colLojas = cLojas
        colCodigos = cCodigos
        colVariacoes = cVariacoes
        break
      }
    }

    if (headerRowIdx < 0 || colDesc < 0) {
      erros.push(
        'Cabeçalho da aba "Despesas unificadas" não localizado. Certifique-se de que constam colunas como "Descrição padronizada" e "Grupo de despesas".',
      )
    } else {
      for (let r = headerRowIdx + 1; r < data.length; r++) {
        const row = data[r]
        if (!Array.isArray(row) || row.length === 0) continue

        const cellDesc = row[colDesc]
        const rawDesc = String(cellDesc || '').trim()
        if (!rawDesc) continue

        // Ignorar linhas de cabeçalho repetidas, totais, subtotais
        if (ehLinhaTotal(rawDesc)) continue
        if (normalizarHeader(rawDesc).includes('descricao')) continue

        // Ignorar se a descrição padronizada for pura numeração (ex: 100, 200, COD., etc.)
        if (ehNumeroPuro(cellDesc) || rawDesc.toUpperCase() === 'COD.' || rawDesc === 'xxxx') {
          continue
        }

        const rawGrupo = colGrupo >= 0 ? String(row[colGrupo] || '').trim() : ''
        if (ehLinhaTotal(rawGrupo) || normalizarHeader(rawGrupo).includes('grupo de despesas')) {
          // pode ser cabeçalho repetido ou linha inválida
          continue
        }

        const rawMarcas = colMarcas >= 0 ? row[colMarcas] : null
        const rawLojas = colLojas >= 0 ? row[colLojas] : null
        const rawCodigos = colCodigos >= 0 ? String(row[colCodigos] || '').trim() : ''
        const rawVariacoes = colVariacoes >= 0 ? String(row[colVariacoes] || '').trim() : ''

        const grupos = separarLista(rawGrupo)
        if (grupos.length === 0) {
          grupos.push('Sem grupo identificado')
        }
        for (const g of grupos) {
          gruposSet.add(g)
        }

        // Marcas: não aceitar números puros como marca (ex: "2", "12")
        const marcasRaw = separarLista(rawMarcas)
        const marcas = marcasRaw.filter((m) => !ehNumeroPuro(m))
        for (const m of marcas) {
          marcasSet.add(m)
        }

        // Lojas: se vier número puro que não seja L1, L2, etc., avaliar
        const lojas = separarLista(rawLojas)

        despesas.push({
          descricaoPadronizada: rawDesc,
          grupos,
          marcas,
          lojas,
          codigosOriginais: rawCodigos || undefined,
          variacoesEncontradas: rawVariacoes || undefined,
        })
      }
    }
  }

  // -------------------------------------------------------------
  // 3. Aba: "Fornecedores unificados"
  // Colunas esperadas: "Fornecedor padronizado", "Marcas", "Lojas", "Variações encontradas"
  // -------------------------------------------------------------
  const abaFornecedores = workbook.SheetNames.find((n) => {
    const limpo = normalizarHeader(n)
    return (
      limpo.includes('fornecedores unificados') ||
      limpo.includes('fornecedor unificado') ||
      limpo === 'fornecedores' ||
      limpo.includes('fornecedor')
    )
  })

  if (!abaFornecedores) {
    avisos.push('Aba "Fornecedores unificados" não encontrada no arquivo XLSX.')
  } else {
    const sheet = workbook.Sheets[abaFornecedores]
    const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

    let colForn = -1
    let colMarcas = -1
    let colLojas = -1
    let colVariacoes = -1
    let headerRowIdx = -1

    for (let r = 0; r < Math.min(data.length, 15); r++) {
      const row = data[r]
      if (!Array.isArray(row)) continue

      let cForn = -1
      let cMarcas = -1
      let cLojas = -1
      let cVariacoes = -1

      row.forEach((cell, idx) => {
        const h = normalizarHeader(cell)
        if (!h) return

        if (
          h.includes('fornecedor') ||
          h.includes('razao social') ||
          h.includes('nome padronizado')
        ) {
          cForn = idx
        } else if (h.includes('marca')) {
          cMarcas = idx
        } else if (h.includes('loja')) {
          cLojas = idx
        } else if (h.includes('variac')) {
          cVariacoes = idx
        }
      })

      if (cForn >= 0) {
        headerRowIdx = r
        colForn = cForn
        colMarcas = cMarcas
        colLojas = cLojas
        colVariacoes = cVariacoes
        break
      }
    }

    if (headerRowIdx < 0 || colForn < 0) {
      avisos.push(
        'Cabeçalho da aba "Fornecedores unificados" não identificado com coluna de Fornecedor.',
      )
    } else {
      for (let r = headerRowIdx + 1; r < data.length; r++) {
        const row = data[r]
        if (!Array.isArray(row) || row.length === 0) continue

        const cellForn = row[colForn]
        const rawForn = String(cellForn || '').trim()
        if (!rawForn) continue

        // Ignorar totais, cabeçalhos repetidos e numerações espúrias
        if (ehLinhaTotal(rawForn)) continue
        if (normalizarHeader(rawForn).includes('fornecedor')) continue
        if (ehNumeroPuro(cellForn)) continue

        const rawMarcas = colMarcas >= 0 ? row[colMarcas] : null
        const rawLojas = colLojas >= 0 ? row[colLojas] : null
        const rawVariacoes = colVariacoes >= 0 ? String(row[colVariacoes] || '').trim() : ''

        const marcasRaw = separarLista(rawMarcas)
        const marcas = marcasRaw.filter((m) => !ehNumeroPuro(m))
        for (const m of marcas) {
          marcasSet.add(m)
        }

        const lojas = separarLista(rawLojas)

        fornecedores.push({
          fornecedorPadronizado: rawForn,
          marcas,
          lojas,
          variacoesEncontradas: rawVariacoes || undefined,
        })
      }
    }
  }

  return {
    sucesso: erros.length === 0,
    despesas,
    fornecedores,
    lojasMarcas,
    gruposIdentificados: Array.from(gruposSet).sort(),
    marcasIdentificadas: Array.from(marcasSet).sort(),
    avisos,
    erros,
  }
}

/**
 * Gravação idempotente no PocketBase:
 * - Grupos: busca por nome; atualiza a marca com base nas marcas específicas da planilha
 *   (se todas as despesas do grupo apontarem para uma marca específica, ajusta para essa marca; senão 'Todas').
 * - Descrições: idempotência com chave = descrição_padronizada + marcas.
 * - Fornecedores: idempotência com chave = fornecedor_padronizado + marcas.
 */
export async function salvarLoteDespesasFornecedores(
  dadosParse: ResultadoParseDespesasFornecedores,
  onProgresso?: (msg: string) => void,
): Promise<ResultadoGravacaoDespesasFornecedores> {
  const res: ResultadoGravacaoDespesasFornecedores = {
    gruposCriados: 0,
    gruposAtualizados: 0,
    descricoesCriadas: 0,
    descricoesAtualizadas: 0,
    fornecedoresCriados: 0,
    fornecedoresAtualizados: 0,
    erros: [],
  }

  // 1. Carrega todos os grupos já existentes para memória
  if (onProgresso) onProgresso('Carregando grupos existentes no banco...')
  const gruposExistentes = await pb
    .collection('despesas_grupos')
    .getFullList<DespesaGrupo>({ sort: 'nome' })
    .catch(() => [] as DespesaGrupo[])

  const mapaGruposPorNome = new Map<string, DespesaGrupo>()
  for (const g of gruposExistentes) {
    mapaGruposPorNome.set(g.nome.trim().toUpperCase(), g)
  }

  // Mapear qual marca associar a cada grupo
  // Analisa os itens de despesa para inferir a marca do grupo
  const mapaMarcaPorGrupo = new Map<string, Set<string>>()
  for (const d of dadosParse.despesas) {
    for (const g of d.grupos) {
      if (!mapaMarcaPorGrupo.has(g)) {
        mapaMarcaPorGrupo.set(g, new Set())
      }
      for (const m of d.marcas) {
        if (m) mapaMarcaPorGrupo.get(g)!.add(m)
      }
    }
  }

  // Salvar/atualizar grupos identificados
  if (onProgresso) onProgresso('Processando grupos de despesas...')
  for (const nomeGrupo of dadosParse.gruposIdentificados) {
    const nomeLimpo = nomeGrupo.trim()
    if (!nomeLimpo || nomeLimpo.toUpperCase() === 'GRUPO DE DESPESAS') continue
    const key = nomeLimpo.toUpperCase()

    const marcasSet = mapaMarcaPorGrupo.get(nomeGrupo) || new Set()
    let marcaGrupo: MarcaDespesa = 'Todas'
    if (marcasSet.size === 1) {
      marcaGrupo = normalizarNomeMarca(Array.from(marcasSet)[0])
    } else if (marcasSet.size > 1) {
      marcaGrupo = 'Todas'
    }

    const existente = mapaGruposPorNome.get(key)
    if (existente) {
      try {
        await pb.collection('despesas_grupos').update(existente.id, {
          marca: marcaGrupo,
          ativo: true,
        })
        res.gruposAtualizados++
      } catch (e: any) {
        res.erros.push(`Erro ao atualizar grupo ${nomeLimpo}: ${e?.message || e}`)
      }
    } else {
      try {
        const criado = await pb.collection('despesas_grupos').create<DespesaGrupo>({
          nome: nomeLimpo,
          marca: marcaGrupo,
          ativo: true,
          ordem: 0,
        })
        mapaGruposPorNome.set(key, criado)
        res.gruposCriados++
      } catch (e: any) {
        res.erros.push(`Erro ao criar grupo ${nomeLimpo}: ${e?.message || e}`)
      }
    }
  }

  // 2. Carrega descrições já existentes
  if (onProgresso) onProgresso('Carregando descrições existentes no banco...')
  const descricoesExistentes = await pb
    .collection('despesas_descricoes')
    .getFullList<DespesaDescricao>({ sort: 'descricao_padronizada' })
    .catch(() => [] as DespesaDescricao[])

  // Mapa de descrições: chave única combinando descricao_padronizada normalizada
  const mapaDescPorNome = new Map<string, DespesaDescricao>()
  for (const d of descricoesExistentes) {
    mapaDescPorNome.set(d.descricao_padronizada.trim().toUpperCase(), d)
  }

  // Salvar/atualizar descrições
  if (onProgresso) onProgresso(`Gravando ${dadosParse.despesas.length} descrições de despesas...`)
  let countDesc = 0
  for (const item of dadosParse.despesas) {
    countDesc++
    if (countDesc % 20 === 0 && onProgresso) {
      onProgresso(`Gravando descrições (${countDesc}/${dadosParse.despesas.length})...`)
    }

    const key = item.descricaoPadronizada.trim().toUpperCase()
    const primeiroGrupoNome = item.grupos[0] || 'Sem grupo identificado'
    const grupoRec = mapaGruposPorNome.get(primeiroGrupoNome.trim().toUpperCase())

    const existente = mapaDescPorNome.get(key)
    if (existente) {
      // Mescla marcas e lojas
      const marcasUnificadas = Array.from(new Set([...(existente.marcas || []), ...item.marcas]))
      const lojasUnificadas = Array.from(
        new Set([...(existente.lojas_codigos || []), ...item.lojas]),
      )
      const gruposUnificados = Array.from(
        new Set([...(existente.grupos_nomes || []), ...item.grupos]),
      )

      try {
        await pb.collection('despesas_descricoes').update(existente.id, {
          grupo_id: grupoRec?.id || existente.grupo_id || null,
          grupos_nomes: gruposUnificados,
          marcas: marcasUnificadas,
          lojas_codigos: lojasUnificadas,
          codigos_originais: item.codigosOriginais || existente.codigos_originais || '',
          variacoes_encontradas: item.variacoesEncontradas || existente.variacoes_encontradas || '',
          ativo: true,
        })
        res.descricoesAtualizadas++
      } catch (e: any) {
        res.erros.push(
          `Erro ao atualizar descrição ${item.descricaoPadronizada}: ${e?.message || e}`,
        )
      }
    } else {
      try {
        const criado = await pb.collection('despesas_descricoes').create<DespesaDescricao>({
          descricao_padronizada: item.descricaoPadronizada.trim(),
          grupo_id: grupoRec?.id || null,
          grupos_nomes: item.grupos,
          marcas: item.marcas,
          lojas_codigos: item.lojas,
          codigos_originais: item.codigosOriginais || '',
          variacoes_encontradas: item.variacoesEncontradas || '',
          ativo: true,
        })
        mapaDescPorNome.set(key, criado)
        res.descricoesCriadas++
      } catch (e: any) {
        res.erros.push(`Erro ao criar descrição ${item.descricaoPadronizada}: ${e?.message || e}`)
      }
    }
  }

  // 3. Carrega fornecedores já existentes
  if (onProgresso) onProgresso('Carregando fornecedores existentes no banco...')
  const fornExistentes = await pb
    .collection('despesas_fornecedores')
    .getFullList<DespesaFornecedor>({ sort: 'nome_padronizado' })
    .catch(() => [] as DespesaFornecedor[])

  const mapaFornPorNome = new Map<string, DespesaFornecedor>()
  for (const f of fornExistentes) {
    mapaFornPorNome.set(f.nome_padronizado.trim().toUpperCase(), f)
  }

  // Salvar/atualizar fornecedores
  if (onProgresso)
    onProgresso(`Gravando ${dadosParse.fornecedores.length} fornecedores unificados...`)
  let countForn = 0
  for (const item of dadosParse.fornecedores) {
    countForn++
    if (countForn % 20 === 0 && onProgresso) {
      onProgresso(`Gravando fornecedores (${countForn}/${dadosParse.fornecedores.length})...`)
    }

    const key = item.fornecedorPadronizado.trim().toUpperCase()
    const existente = mapaFornPorNome.get(key)

    if (existente) {
      const marcasUnificadas = Array.from(new Set([...(existente.marcas || []), ...item.marcas]))
      const lojasUnificadas = Array.from(
        new Set([...(existente.lojas_codigos || []), ...item.lojas]),
      )

      try {
        await pb.collection('despesas_fornecedores').update(existente.id, {
          marcas: marcasUnificadas,
          lojas_codigos: lojasUnificadas,
          variacoes_encontradas: item.variacoesEncontradas || existente.variacoes_encontradas || '',
          ativo: true,
        })
        res.fornecedoresAtualizados++
      } catch (e: any) {
        res.erros.push(
          `Erro ao atualizar fornecedor ${item.fornecedorPadronizado}: ${e?.message || e}`,
        )
      }
    } else {
      try {
        const criado = await pb.collection('despesas_fornecedores').create<DespesaFornecedor>({
          nome_padronizado: item.fornecedorPadronizado.trim(),
          marcas: item.marcas,
          lojas_codigos: item.lojas,
          variacoes_encontradas: item.variacoesEncontradas || '',
          ativo: true,
        })
        mapaFornPorNome.set(key, criado)
        res.fornecedoresCriados++
      } catch (e: any) {
        res.erros.push(`Erro ao criar fornecedor ${item.fornecedorPadronizado}: ${e?.message || e}`)
      }
    }
  }

  return res
}
