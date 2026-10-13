import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import type { DespesaGrupo, DespesaDescricao, DespesaFornecedor, MarcaDespesa } from '@/types'

export interface ItemDespesaUnificadaImport {
  descricaoPadronizada: string
  grupos: string[] // ex: ["Custo de ocupação", "Sem grupo identificado"]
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
 * Normaliza e separa lista separada por vírgula ou ponto-e-vírgula
 */
export function separarLista(texto: any): string[] {
  if (texto === undefined || texto === null) return []
  const str = String(texto).trim()
  if (!str) return []
  return str
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter((s) => Boolean(s))
}

/**
 * Normaliza a string de marca para um dos nomes padrão
 */
export function normalizarNomeMarca(marcaStr: string): MarcaDespesa {
  const norm = marcaStr.trim().toLowerCase()
  if (norm.includes('cacau')) return 'Cacau Show'
  if (norm.includes('havaianas')) return 'Havaianas'
  if (norm.includes('pingo')) return 'Pingo Doce'
  if (norm.includes('under')) return 'Under Down'
  return 'Todas'
}

/**
 * Lê o workbook XLSX de despesas e fornecedores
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

  // 1. Aba: "Lojas e marcas"
  const abaLojas = workbook.SheetNames.find(
    (n) =>
      n.toLowerCase().includes('lojas e marcas') ||
      n.toLowerCase().includes('loja e marca') ||
      n.toLowerCase().includes('lojas'),
  )

  if (abaLojas) {
    const sheet = workbook.Sheets[abaLojas]
    const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

    // Achar linha de cabeçalho
    let headerRowIdx = -1
    for (let r = 0; r < Math.min(data.length, 5); r++) {
      const row = data[r]
      if (
        Array.isArray(row) &&
        row.some(
          (c) =>
            String(c || '')
              .toLowerCase()
              .includes('loja') ||
            String(c || '')
              .toLowerCase()
              .includes('marca'),
        )
      ) {
        headerRowIdx = r
        break
      }
    }

    const start = headerRowIdx >= 0 ? headerRowIdx + 1 : 1
    for (let r = start; r < data.length; r++) {
      const row = data[r]
      if (!Array.isArray(row) || row.length < 2) continue
      const rawLoja = String(row[0] || '').trim()
      const rawMarca = String(row[1] || '').trim()
      if (!rawLoja && !rawMarca) continue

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
    avisos.push('Aba "Lojas e marcas" não encontrada no arquivo (usando marcas padrão).')
  }

  // 2. Aba: "Despesas unificadas"
  const abaDespesas = workbook.SheetNames.find(
    (n) =>
      n.toLowerCase().includes('despesas unificadas') ||
      n.toLowerCase().includes('despesa unificada') ||
      n.toLowerCase().includes('despesas'),
  )

  if (!abaDespesas) {
    erros.push('Aba "Despesas unificadas" não encontrada no arquivo XLSX.')
  } else {
    const sheet = workbook.Sheets[abaDespesas]
    const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

    let colDesc = 0
    let colGrupo = 1
    let colMarcas = 2
    let colLojas = 3
    let colCodigos = 4
    let colVariacoes = 5

    let headerRowIdx = -1
    for (let r = 0; r < Math.min(data.length, 5); r++) {
      const row = data[r]
      if (
        Array.isArray(row) &&
        row.some((c) =>
          String(c || '')
            .toLowerCase()
            .includes('descri'),
        )
      ) {
        headerRowIdx = r
        row.forEach((cell, idx) => {
          const s = String(cell || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
          if (s.includes('descri')) colDesc = idx
          else if (s.includes('grupo')) colGrupo = idx
          else if (s.includes('marca')) colMarcas = idx
          else if (s.includes('loja')) colLojas = idx
          else if (s.includes('codigo')) colCodigos = idx
          else if (s.includes('variac')) colVariacoes = idx
        })
        break
      }
    }

    const start = headerRowIdx >= 0 ? headerRowIdx + 1 : 1
    for (let r = start; r < data.length; r++) {
      const row = data[r]
      if (!Array.isArray(row)) continue
      const rawDesc = String(row[colDesc] || '').trim()
      if (!rawDesc) continue

      const rawGrupo = String(row[colGrupo] || '').trim()
      const rawMarcas = row[colMarcas]
      const rawLojas = row[colLojas]
      const rawCodigos = String(row[colCodigos] || '').trim()
      const rawVariacoes = String(row[colVariacoes] || '').trim()

      const grupos = separarLista(rawGrupo)
      // Se não tem grupo ou veio vazio, cria "Sem grupo identificado"
      if (grupos.length === 0) {
        grupos.push('Sem grupo identificado')
      }
      for (const g of grupos) {
        gruposSet.add(g)
      }

      const marcas = separarLista(rawMarcas)
      for (const m of marcas) {
        marcasSet.add(m)
      }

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

  // 3. Aba: "Fornecedores unificados"
  const abaFornecedores = workbook.SheetNames.find(
    (n) =>
      n.toLowerCase().includes('fornecedores unificados') ||
      n.toLowerCase().includes('fornecedor unificado') ||
      n.toLowerCase().includes('fornecedores'),
  )

  if (!abaFornecedores) {
    avisos.push('Aba "Fornecedores unificados" não encontrada no arquivo XLSX.')
  } else {
    const sheet = workbook.Sheets[abaFornecedores]
    const data: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })

    let colForn = 0
    let colMarcas = 1
    let colLojas = 2
    let colVariacoes = 3

    let headerRowIdx = -1
    for (let r = 0; r < Math.min(data.length, 5); r++) {
      const row = data[r]
      if (
        Array.isArray(row) &&
        row.some((c) =>
          String(c || '')
            .toLowerCase()
            .includes('fornecedor'),
        )
      ) {
        headerRowIdx = r
        row.forEach((cell, idx) => {
          const s = String(cell || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
          if (s.includes('fornecedor')) colForn = idx
          else if (s.includes('marca')) colMarcas = idx
          else if (s.includes('loja')) colLojas = idx
          else if (s.includes('variac')) colVariacoes = idx
        })
        break
      }
    }

    const start = headerRowIdx >= 0 ? headerRowIdx + 1 : 1
    for (let r = start; r < data.length; r++) {
      const row = data[r]
      if (!Array.isArray(row)) continue
      const rawForn = String(row[colForn] || '').trim()
      if (!rawForn) continue

      const rawMarcas = row[colMarcas]
      const rawLojas = row[colLojas]
      const rawVariacoes = String(row[colVariacoes] || '').trim()

      const marcas = separarLista(rawMarcas)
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
 * - Grupos: busca por nome + marca; se existir, atualiza; senão, cria.
 * - Descrições: busca por descricao_padronizada; se existir, atualiza mesclando marcas/lojas; senão, cria.
 * - Fornecedores: busca por nome_padronizado; se existir, atualiza mesclando marcas/lojas; senão, cria.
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
        mapaMarcaPorGrupo.get(g)!.add(m)
      }
    }
  }

  // Salvar/atualizar grupos identificados
  if (onProgresso) onProgresso('Processando grupos de despesas...')
  for (const nomeGrupo of dadosParse.gruposIdentificados) {
    const nomeLimpo = nomeGrupo.trim()
    if (!nomeLimpo) continue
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
      // Atualiza se mudou algo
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
