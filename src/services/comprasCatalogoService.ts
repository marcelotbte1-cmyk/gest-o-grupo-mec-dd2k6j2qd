import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { executarFilaExclusoes } from '@/lib/filaExclusao'
import pb from '@/lib/pocketbase/client'
import {
  CategoriaComprasFixa,
  ComprasCatalogoItem,
  normalizarCategoriaCompras,
  normalizarChaveDedup,
  normalizarCodigoLojaCompras,
  registrarAuditoriaCompras,
} from './comprasTipos'

// ==========================================
// CRUD DO CATÁLOGO
// ==========================================

export async function listarItensCatalogo(filtros?: {
  somenteAtivos?: boolean
  lojaCodigo?: string
  categoria?: string
}): Promise<ComprasCatalogoItem[]> {
  try {
    const parts: string[] = []
    if (filtros?.somenteAtivos) {
      parts.push('ativo = true')
    }
    if (filtros?.categoria && filtros.categoria !== 'todas') {
      parts.push(`categoria = '${filtros.categoria.replace(/'/g, "\\'")}'`)
    }

    const filter = parts.length > 0 ? parts.join(' && ') : ''

    const itens = await pb.collection('compras_catalogo_itens').getFullList<ComprasCatalogoItem>({
      filter,
      sort: 'ordem,categoria,item',
    })

    if (filtros?.lojaCodigo) {
      const sigla = normalizarCodigoLojaCompras(filtros.lojaCodigo)
      return itens.filter((it) => {
        const cods = Array.isArray(it.lojas_codigos)
          ? it.lojas_codigos.map(normalizarCodigoLojaCompras)
          : []
        return cods.length === 0 || cods.includes(sigla)
      })
    }

    return itens
  } catch (err) {
    console.error('Erro ao listar itens do catálogo de compras:', err)
    return []
  }
}

export async function salvarItemCatalogo(dados: {
  id?: string
  item: string
  categoria: string
  lojas_codigos?: string[]
  unidade?: string
  ativo?: boolean
  ordem?: number
}): Promise<ComprasCatalogoItem> {
  const itemFormatado = capitalizarTitulo((dados.item || '').trim())
  const categoriaFormatada = normalizarCategoriaCompras(dados.categoria)
  const unidadeFormatada = (dados.unidade || 'UN').trim().toUpperCase()

  const lojasCodigos =
    Array.isArray(dados.lojas_codigos) && dados.lojas_codigos.length > 0
      ? Array.from(new Set(dados.lojas_codigos.map(normalizarCodigoLojaCompras).filter(Boolean)))
      : ['L01', 'L06', 'L11']

  const payload = {
    item: itemFormatado,
    categoria: categoriaFormatada,
    lojas_codigos: lojasCodigos,
    unidade: unidadeFormatada,
    ativo: dados.ativo !== undefined ? dados.ativo : true,
    ordem: Number.isFinite(dados.ordem) ? Number(dados.ordem) : 0,
  }

  if (dados.id) {
    const res = await pb
      .collection('compras_catalogo_itens')
      .update<ComprasCatalogoItem>(dados.id, payload)
    await registrarAuditoriaCompras({
      acao: 'edicao_catalogo',
      entidade: 'compras_catalogo_itens',
      registroId: res.id,
      detalhes: `Item "${itemFormatado}" editado na categoria "${categoriaFormatada}"`,
    })
    return res
  }

  const res = await pb.collection('compras_catalogo_itens').create<ComprasCatalogoItem>(payload)
  await registrarAuditoriaCompras({
    acao: 'criacao_catalogo',
    entidade: 'compras_catalogo_itens',
    registroId: res.id,
    detalhes: `Item "${itemFormatado}" criado na categoria "${categoriaFormatada}"`,
  })
  return res
}

export async function alternarAtivoItemCatalogo(
  id: string,
  novoAtivo: boolean,
): Promise<ComprasCatalogoItem> {
  const res = await pb.collection('compras_catalogo_itens').update<ComprasCatalogoItem>(id, {
    ativo: novoAtivo,
  })
  await registrarAuditoriaCompras({
    acao: novoAtivo ? 'ativar_catalogo' : 'desativar_catalogo',
    entidade: 'compras_catalogo_itens',
    registroId: id,
    detalhes: `Item marcado como ${novoAtivo ? 'Ativo' : 'Desativado'}`,
  })
  return res
}

export async function excluirItemCatalogo(id: string): Promise<boolean> {
  const item = await pb
    .collection('compras_catalogo_itens')
    .getOne<ComprasCatalogoItem>(id)
    .catch(() => null)
  await pb.collection('compras_catalogo_itens').delete(id)
  await registrarAuditoriaCompras({
    acao: 'exclusao_catalogo',
    entidade: 'compras_catalogo_itens',
    registroId: id,
    detalhes: `Item "${item?.item || id}" excluído do catálogo`,
  })
  return true
}

export async function excluirItensCatalogoEmLote(
  ids: string[],
  onProgresso?: (progresso: { processados: number; total: number }) => void,
): Promise<{ sucessos: number; falhas: number }> {
  const resultados = await executarFilaExclusoes(
    ids,
    async (id) => {
      await pb.collection('compras_catalogo_itens').delete(id)
    },
    {
      delayMs: 80,
      onProgresso: (concluidos, total) => {
        onProgresso?.({ processados: concluidos, total })
      },
    },
  )
  const sucessos = resultados.filter((r) => r.sucesso).length
  const falhas = resultados.filter((r) => !r.sucesso).length
  return { sucessos, falhas }
}

// ==========================================
// IMPORTAÇÃO XLSX DO CATÁLOGO — LAYOUT REAL
// ==========================================
//
// Planilha "Compras mercado. L6_L11.xlsx" (arquivo real de importação):
//
// Aba 'Mercado L6 e L11' (nome pode conter espaço duplo — normalizar espaços):
//   blocos LADO A LADO no cabeçalho, cada bloco = [cabeçalho da categoria][L6][L11];
//   itens na vertical na 1ª coluna do bloco; quantidades nas colunas L6/L11 são
//   PEDIDO da semana, não catálogo — item entra mesmo sem quantidade;
//   linhas em branco dentro do bloco são apenas separadores.
//   Cabeçalhos: BEBIDA → Bebidas, DOCES → Doces, MERCADO EM GERAL → Mercado em Geral.
//   A aba NÃO tem Descartáveis.
//
// Aba 'Mercado L1' → loja L01: pares [categoria | QTDE] lado a lado
//   (Bebidas, Mercado em Geral), podendo haver um TERCEIRO par duplicado
//   (mesmos itens) — eliminado por dedup; célula com nome de categoria conhecida
//   no meio de um bloco (ex. 'DESCARTÁVEIS') = TROCA DE SEÇÃO, nunca item;
//   linha com quantidade e nome em branco = ignorar; células só com
//   pontos/espaços = ignorar.

/** Normaliza texto para comparação: trim, minúsculas, sem acentos, espaços simples. */
function normalizarTextoBasico(str: unknown): string {
  return String(str ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/** Nomes de categoria/seção que NUNCA podem virar item do catálogo (chaves normalizadas). */
const NOMES_CATEGORIA_CONHECIDAS = new Set([
  'bebida',
  'bebidas',
  'doce',
  'doces',
  'descartavel',
  'descartaveis',
  'descartavel e embalagens',
  'descartaveis e embalagens',
  'embalagens',
  'geladeira',
  'mercado',
  'mercado em geral',
  'geral',
  'limpeza',
  'limpeza e higiene',
  'mercearia',
  'alimentos',
])

/** Reconhece nomes de categoria/seção que NUNCA devem virar item do catálogo. */
function ehNomeDeCategoriaConhecida(texto: string): boolean {
  return NOMES_CATEGORIA_CONHECIDAS.has(normalizarTextoBasico(texto))
}

/** Prefixos de categoria do MAIOR para o menor (evita 'mercado' engolir 'mercado em geral'). */
const PREFIXOS_CATEGORIA_CABECALHO = Array.from(NOMES_CATEGORIA_CONHECIDAS).sort(
  (a, b) => b.length - a.length,
)

/** Resto do cabeçalho formado só por identificações de loja: 'l6/l11', 'l6 e l11', 'l1'. */
const REGEX_IDENTIFICACAO_LOJAS = /^l\s*0?\d{1,2}(\s*[/,\-e]\s*l\s*0?\d{1,2})*$/

/**
 * Cabeçalho de categoria com a identificação das lojas GRUDADA no texto
 * (ex.: 'BEBIDA L6/L11', 'MERCADO EM GERAL L6/L11'). Devolve o nome puro da
 * categoria (prefixo conhecido) e as lojas citadas, ou null.
 */
function extrairCabecalhoCategoriaComLojas(
  texto: string,
): { categoria: string; lojas: string[] } | null {
  const norm = normalizarTextoBasico(texto)
  for (const prefixo of PREFIXOS_CATEGORIA_CABECALHO) {
    if (!norm.startsWith(prefixo + ' ')) continue
    const resto = norm.slice(prefixo.length + 1).trim()
    if (!REGEX_IDENTIFICACAO_LOJAS.test(resto)) continue
    const codigos = (resto.match(/l\s*0?\d{1,2}/g) || []).map(
      (t) => 'L' + t.replace(/\D/g, '').padStart(2, '0'),
    )
    return { categoria: prefixo, lojas: Array.from(new Set(codigos)) }
  }
  return null
}

/** Cabeçalho de categoria: nome puro conhecido OU nome seguido da identificação de loja. */
function ehCabecalhoDeCategoria(texto: string): boolean {
  return ehNomeDeCategoriaConhecida(texto) || extrairCabecalhoCategoriaComLojas(texto) !== null
}

/** Nome de item com menos de 2 letras (ex.: '-2922.2.1,') é registro corrupto, nunca item. */
function ehItemCorrupto(texto: unknown): boolean {
  return (String(texto ?? '').match(/[a-zA-ZÀ-ÿ]/g) || []).length < 2
}

/** Converte um cabeçalho de categoria da planilha para uma das categorias fixas. */
function categoriaDeCabecalho(texto: string): CategoriaComprasFixa {
  return normalizarCategoriaCompras(texto)
}

/** Detecta a(s) loja(s) representada(s) pela aba, pelo nome dela (espaços normalizados). */
function lojasDaAba(sheetName: string): string[] {
  const nomeNorm = normalizarTextoBasico(sheetName)

  const temL6 = /(^|[^0-9])l\s*0?6([^0-9]|$)/.test(nomeNorm)
  const temL11 = /(^|[^0-9])l\s*11([^0-9]|$)/.test(nomeNorm)
  const temL1 = /(^|[^0-9])l\s*0?1([^0-9]|$)/.test(nomeNorm)

  // Aba conjunta L6/L11
  if (temL6 && temL11) return ['L06', 'L11']
  if (temL11) return ['L11']
  if (temL6) return ['L06']
  if (temL1) return ['L01']
  return []
}

export interface LinhaPlanilhaItemImport {
  categoria: string
  item: string
  unidade: string
  lojas_codigos: string[]
  ordem?: number
  /** Nome da aba de origem (para a contagem arquivo × banco por aba) */
  aba?: string
}

export interface ContagemAbaImportacao {
  aba: string
  itensArquivo: number
  itensNoBanco: number
}

export interface ResultadoImportacaoCatalogo {
  totalLidas: number
  inseridos: number
  atualizados: number
  ignoradasVazias: number
  lixoRemovidos: number
  erros: string[]
  contagensPorAba: ContagemAbaImportacao[]
}

/** Conteúdo de uma célula como string limpa ('' quando vazia). */
function celulaStr(linha: any[], col: number): string {
  const val = linha?.[col]
  if (val === null || val === undefined) return ''
  const s = typeof val === 'string' ? val : String(val)
  return s.replace(/\s+/g, ' ').trim()
}

/** Célula só com pontos/espaços/símbolos (ex. "...", ". . .") não é item nem quantidade. */
function ehLixoPontos(texto: string): boolean {
  return texto.length > 0 && !/[a-z0-9]/i.test(texto.replace(/[.,]/g, ''))
}

/** Quantidade preenchida (pedido da semana) — usada apenas para descartar lixo. */
function quantidadePreenchida(val: any): boolean {
  if (val === null || val === undefined || val === '') return false
  if (typeof val === 'number') return true
  const s = String(val).trim()
  return s.length > 0 && !ehLixoPontos(s)
}

interface BlocoCabecalho {
  cabecalho: string
  colCabecalho: number
  colunasLojas: number[]
  lojas: string[]
}

/**
 * Localiza, em UMA linha, os blocos [categoria][L6][L11] (ou [categoria | QTDE]) lado a lado.
 * Com permitirFallback, categoria sem colunas de loja na mesma linha também abre bloco
 * (seções verticais, uma categoria por linha), herdando as lojas da aba.
 */
function localizarBlocos(
  linha: any[],
  lojasAba: string[],
  permitirFallback: boolean,
): BlocoCabecalho[] {
  const blocos: BlocoCabecalho[] = []
  const colunasConsumidas = new Set<number>()

  for (let c = 0; c < linha.length; c++) {
    if (colunasConsumidas.has(c)) continue
    const val = celulaStr(linha, c)
    if (!val) continue
    const cabecalhoComLojas = extrairCabecalhoCategoriaComLojas(val)
    if (!cabecalhoComLojas && !ehNomeDeCategoriaConhecida(val)) continue

    // Cabeçalho de categoria em c. Procura colunas L6/L11/L1/QTDE à direita,
    // até a próxima célula que seja outra categoria (início de outro bloco).
    const colunasLojas: number[] = []
    const lojas: string[] = []
    let c2 = c + 1
    while (c2 < linha.length) {
      const val2 = celulaStr(linha, c2)
      if (!val2) {
        c2++
        continue
      }
      if (ehCabecalhoDeCategoria(val2)) break

      const norm = normalizarTextoBasico(val2)
      if (/^l\s*0?6$/.test(norm)) {
        colunasLojas.push(c2)
        lojas.push('L06')
      } else if (/^l\s*11$/.test(norm)) {
        colunasLojas.push(c2)
        lojas.push('L11')
      } else if (/^l\s*0?1$/.test(norm)) {
        colunasLojas.push(c2)
        lojas.push('L01')
      } else if (/^(qtde|qtd|quantidade)$/.test(norm)) {
        colunasLojas.push(c2)
        // Par [categoria | QTDE] (aba L1): a loja vem do nome da aba
        lojas.push(...lojasAba)
      } else {
        break
      }
      c2++
    }

    if (colunasLojas.length === 0 && !cabecalhoComLojas) {
      if (permitirFallback && lojasAba.length > 0) {
        // Seção vertical (categoria sozinha): herda as lojas da aba
        blocos.push({ cabecalho: val, colCabecalho: c, colunasLojas: [c], lojas: [...lojasAba] })
        colunasConsumidas.add(c)
      }
      continue
    }

    colunasConsumidas.add(c)
    for (const cl of colunasLojas) colunasConsumidas.add(cl)
    const lojasEmbutidas = cabecalhoComLojas?.lojas ?? []
    blocos.push({
      cabecalho: cabecalhoComLojas ? cabecalhoComLojas.categoria : val,
      colCabecalho: c,
      colunasLojas,
      lojas: lojasEmbutidas.length > 0 ? lojasEmbutidas : lojas,
    })
    c = c2 - 1
  }

  return blocos
}

/**
 * Processa UMA aba (matriz bidimensional) anexando as linhas de itens detectadas.
 * O cabeçalho localiza os blocos; cada bloco é varrido na vertical até troca de
 * seção (célula com nome de categoria) ou fim da planilha. Linhas em branco no
 * meio do bloco são separadores; quantidade sem nome de item é ignorada.
 */
function processarAbaCatalogoMatriz(
  matriz: any[][],
  lojasAba: string[],
  nomeAba: string,
  linhas: LinhaPlanilhaItemImport[],
): void {
  if (lojasAba.length === 0) return

  // Localiza a(s) linha(s) de cabeçalho; fallback para seções verticais
  const linhasCabecalho: Array<{ r: number; blocos: BlocoCabecalho[] }> = []
  for (let r = 0; r < matriz.length; r++) {
    const linha = matriz[r]
    if (!Array.isArray(linha)) continue
    const blocos = localizarBlocos(linha, lojasAba, false)
    if (blocos.length > 0) linhasCabecalho.push({ r, blocos })
  }

  const usarFallback = linhasCabecalho.length === 0
  if (usarFallback) {
    for (let r = 0; r < matriz.length; r++) {
      const linha = matriz[r]
      if (!Array.isArray(linha)) continue
      const blocos = localizarBlocos(linha, lojasAba, true)
      if (blocos.length > 0) linhasCabecalho.push({ r, blocos })
    }
  }

  if (linhasCabecalho.length === 0) return

  // Ordena por linha e varre cada bloco até o limite do próximo cabeçalho
  linhasCabecalho.sort((a, b) => a.r - b.r)

  for (let h = 0; h < linhasCabecalho.length; h++) {
    const { r, blocos } = linhasCabecalho[h]
    const limite = h + 1 < linhasCabecalho.length ? linhasCabecalho[h + 1].r : matriz.length

    for (const bloco of blocos) {
      const cat = categoriaDeCabecalho(bloco.cabecalho)
      const lojasBloco = Array.from(new Set(bloco.lojas.map(normalizarCodigoLojaCompras)))

      for (let rr = r + 1; rr < limite; rr++) {
        const linhaItem = matriz[rr]
        if (!Array.isArray(linhaItem)) continue

        const nomeItem = celulaStr(linhaItem, bloco.colCabecalho)
        if (!nomeItem) continue // separador em branco / linha só com quantidade
        if (ehCabecalhoDeCategoria(nomeItem)) break // troca de seção
        if (ehLixoPontos(nomeItem)) continue // lixo de pontos/espaços
        if (ehItemCorrupto(nomeItem)) continue // sem 2 letras: corrupto

        // Quantidade é pedido da semana, não catálogo — item entra mesmo sem ela
        void bloco.colunasLojas.some((c) => quantidadePreenchida(linhaItem[c]))

        linhas.push({
          item: capitalizarTitulo(nomeItem),
          categoria: cat,
          unidade: 'UN',
          lojas_codigos: lojasBloco,
          ordem: rr,
          aba: nomeAba,
        })
      }
    }
  }
}

/**
 * Lê a planilha do catálogo (layout real de blocos lado a lado) e devolve a lista
 * de itens deduplicada por nome normalizado (união de lojas; a primeira categoria
 * vista prevalece — elimina o par duplicado da aba L1).
 */
export function processarPlanilhaCatalogoXlsx(buffer: ArrayBuffer): LinhaPlanilhaItemImport[] {
  const wb = XLSX.read(buffer, { type: 'array' })
  const linhas: LinhaPlanilhaItemImport[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws) continue

    const matriz: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    if (!matriz || matriz.length === 0) continue

    processarAbaCatalogoMatriz(matriz, lojasDaAba(sheetName), sheetName, linhas)
  }

  // Dedup por nome normalizado: união de lojas (nunca cadastra duas vezes)
  const mapa = new Map<string, LinhaPlanilhaItemImport>()
  for (const l of linhas) {
    const chave = normalizarChaveDedup(l.item)
    if (!chave) continue
    const existente = mapa.get(chave)
    if (existente) {
      existente.lojas_codigos = Array.from(
        new Set([...existente.lojas_codigos, ...l.lojas_codigos]),
      )
    } else {
      mapa.set(chave, { ...l, lojas_codigos: [...l.lojas_codigos] })
    }
  }

  return Array.from(mapa.values())
}

/** Agrupa as linhas lidas por aba de origem (contagem arquivo × banco). */
export function contarLinhasPorAba(linhas: LinhaPlanilhaItemImport[]): ContagemAbaImportacao[] {
  const mapa = new Map<string, number>()
  for (const l of linhas) {
    const aba = l.aba || '(sem aba)'
    mapa.set(aba, (mapa.get(aba) || 0) + 1)
  }
  return Array.from(mapa.entries()).map(([aba, itensArquivo]) => ({
    aba,
    itensArquivo,
    itensNoBanco: itensArquivo,
  }))
}

/**
 * Remove do catálogo os registros-lixo de importações anteriores: registros cujo
 * item é exatamente um nome de categoria ('Bebidas', 'Doces', 'Descartáveis',
 * 'Geladeira', 'Mercado Em Geral' e equivalentes), usando a fila de exclusão
 * anti-429 (lotes + retry com backoff).
 */
export async function limparItensLixoCatalogo(
  onProgresso?: (progresso: { processados: number; total: number }) => void,
): Promise<number> {
  try {
    const existentes = await pb.collection('compras_catalogo_itens').getFullList<{
      id: string
      item: string
    }>()
    const idsLixo = existentes
      .filter((ex) => ehCabecalhoDeCategoria(ex.item) || ehItemCorrupto(ex.item))
      .map((ex) => ex.id)

    if (idsLixo.length === 0) return 0

    const res = await excluirItensCatalogoEmLote(idsLixo, onProgresso)
    if (res.sucessos > 0) {
      await registrarAuditoriaCompras({
        acao: 'limpeza_lixo_catalogo',
        detalhes: `Limpeza de registros-lixo do catálogo: ${res.sucessos} registro(s) de seção removido(s) (${res.falhas} falha(s))`,
      })
    }
    return res.sucessos
  } catch (err: any) {
    console.warn('[catalogo] Falha na limpeza de itens-lixo:', err?.message || err)
    return 0
  }
}

/**
 * Importa as linhas processadas para o catálogo:
 * 1) limpa registros-lixo de importações anteriores (fila anti-429);
 * 2) itens existentes são ATUALIZADOS (categoria, união das lojas, unidade),
 *    nunca duplicados; novos são criados;
 * 3) devolve contagem arquivo × banco por aba.
 */
export async function importarCatalogoXlsx(
  linhas: LinhaPlanilhaItemImport[],
): Promise<ResultadoImportacaoCatalogo> {
  const resultado: ResultadoImportacaoCatalogo = {
    totalLidas: linhas.length,
    inseridos: 0,
    atualizados: 0,
    ignoradasVazias: 0,
    lixoRemovidos: 0,
    erros: [],
    contagensPorAba: contarLinhasPorAba(linhas),
  }

  if (linhas.length === 0) {
    return resultado
  }

  const falhasPorAba = new Map<string, number>()

  try {
    // (2) Limpeza prévia dos registros-lixo das importações anteriores
    resultado.lixoRemovidos = await limparItensLixoCatalogo()

    const existentes = await pb
      .collection('compras_catalogo_itens')
      .getFullList<ComprasCatalogoItem>()
    const mapaExistentes = new Map<string, ComprasCatalogoItem>()
    for (const ex of existentes) {
      const chave = normalizarChaveDedup(ex.item)
      if (chave) mapaExistentes.set(chave, ex)
    }

    for (const linha of linhas) {
      const chave = normalizarChaveDedup(linha.item)
      if (!chave) {
        resultado.ignoradasVazias++
        continue
      }

      const itemTitulo = capitalizarTitulo(linha.item)
      const catTitulo = normalizarCategoriaCompras(linha.categoria)
      const lojasNorm = Array.from(
        new Set(linha.lojas_codigos.map(normalizarCodigoLojaCompras).filter(Boolean)),
      )

      const existente = mapaExistentes.get(chave)

      if (existente) {
        const lojasAtuais = Array.isArray(existente.lojas_codigos)
          ? existente.lojas_codigos.map(normalizarCodigoLojaCompras)
          : []
        const novasLojas = Array.from(new Set([...lojasAtuais, ...lojasNorm]))

        try {
          await pb.collection('compras_catalogo_itens').update(existente.id, {
            categoria: catTitulo,
            lojas_codigos: novasLojas,
            unidade: linha.unidade || existente.unidade || 'UN',
            ativo: true,
          })
          mapaExistentes.set(chave, { ...existente, categoria: catTitulo })
          resultado.atualizados++
        } catch (errUpd: any) {
          resultado.erros.push(
            `Falha ao atualizar "${itemTitulo}": ${errUpd?.message || String(errUpd)}`,
          )
          registrarFalhaAba(resultado, linha.aba, falhasPorAba)
        }
      } else {
        try {
          const novo = await pb.collection('compras_catalogo_itens').create<ComprasCatalogoItem>({
            item: itemTitulo,
            categoria: catTitulo,
            lojas_codigos: lojasNorm,
            unidade: linha.unidade || 'UN',
            ativo: true,
            ordem: linha.ordem || 0,
          })
          mapaExistentes.set(chave, novo)
          resultado.inseridos++
        } catch (errIns: any) {
          resultado.erros.push(
            `Falha ao inserir "${itemTitulo}": ${errIns?.message || String(errIns)}`,
          )
          registrarFalhaAba(resultado, linha.aba, falhasPorAba)
        }
      }
    }

    // (3) Contagem arquivo × banco por aba (itens que chegaram ao banco)
    resultado.contagensPorAba = contarLinhasPorAba(linhas).map((c) => ({
      ...c,
      itensNoBanco: c.itensArquivo - (falhasPorAba.get(c.aba) || 0),
    }))

    await registrarAuditoriaCompras({
      acao: 'importacao_catalogo_xlsx',
      detalhes: `Importação de planilha XLSX finalizada: ${resultado.inseridos} criados, ${resultado.atualizados} atualizados, ${resultado.lixoRemovidos} lixo removido, ${resultado.erros.length} erros`,
    })
  } catch (err: any) {
    resultado.erros.push(`Erro geral na importação: ${err?.message || String(err)}`)
  }

  return resultado
}

function registrarFalhaAba(
  resultado: ResultadoImportacaoCatalogo,
  aba: string | undefined,
  falhasPorAba: Map<string, number>,
): void {
  const nome = aba || '(sem aba)'
  falhasPorAba.set(nome, (falhasPorAba.get(nome) || 0) + 1)
  void resultado
}
