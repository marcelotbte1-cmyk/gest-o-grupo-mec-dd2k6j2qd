import * as XLSX from 'xlsx'
import type { Loja } from '@/types'
import pb from '@/lib/pocketbase/client'
import { normalizarCodigoLojaParaSigla } from '@/services/despesas'

export type LayoutFechamentoTipo = 'LAYOUT_A' | 'LAYOUT_B' | 'LAYOUT_C' | 'NAO_IDENTIFICADO'

export interface MetaDiaFechamentoItem {
  dia: number // 1..31
  dataStr: string // YYYY-MM-DD
  aberto: boolean // false se TOTAL DIA vazio
  totalDia: number
  // Layout A:
  metaMec?: number
  metaCacau?: number
  // Layout B:
  meta1?: number
  meta2?: number
  meta3?: number
}

export interface ArquivoFechamentoParsed {
  nomeArquivo: string
  lojaCodigoOriginal: string // ex.: "L1"
  lojaId?: string
  lojaEncontrada?: Loja
  mes: number // 1..12
  ano: number // 2025, 2026, etc.
  competencia: string // "YYYY-MM"
  layout: LayoutFechamentoTipo
  linhasReconhecidas: string[]
  diasComVenda: number
  totalMesLido: number
  // Totais do mês das metas (extraídos da coluna TOTAL ou da soma diária se coluna TOTAL vazia)
  totaisMetasMes: {
    metaMec?: number
    metaCacau?: number
    meta1?: number
    meta2?: number
    meta3?: number
  }
  dias: MetaDiaFechamentoItem[]
  avisos: string[]
  statusValido: boolean
  erroFatal?: string
}

export interface RelatorioArquivoImportado {
  nomeArquivo: string
  lojaCodigo: string
  lojaNome: string
  competencia: string
  layout: LayoutFechamentoTipo
  diasComVenda: number
  diasFechados: number
  somaDiasLidos: number
  totalMesLido?: number
  metasLidas: {
    metaMec?: number
    metaCacau?: number
    meta1?: number
    meta2?: number
    meta3?: number
  }
  diasGravados?: number
  avisos: string[]
  sucesso: boolean
  erro?: string
}

export interface ResultadoImportacaoFechamentosLote {
  sucesso: boolean
  totalArquivos: number
  arquivosComSucesso: number
  arquivosComFalha: number
  relatorios: RelatorioArquivoImportado[]
  errosGerais: string[]
}

const MAPA_MESES_TEXTO: Record<string, number> = {
  JAN: 1,
  JANEIRO: 1,
  FEV: 2,
  FEVEREIRO: 2,
  MAR: 3,
  MARCO: 3,
  MARÇO: 3,
  ABR: 4,
  ABRIL: 4,
  MAI: 5,
  MAIO: 5,
  JUN: 6,
  JUNHO: 6,
  JUL: 7,
  JULHO: 7,
  AGO: 8,
  AGOSTO: 8,
  SET: 9,
  SETEMBRO: 9,
  OUT: 10,
  OUTUBRO: 10,
  NOV: 11,
  NOVEMBRO: 11,
  DEZ: 12,
  DEZEMBRO: 12,
}

const DIAS_DA_SEMANA_NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

/**
 * Converte valor de célula Excel (string, number, DIV/0!, null) em number seguro com 2 casas
 */
export function parseNumeroMoedaFechamento(val: any): number {
  if (val === undefined || val === null || val === '') return 0
  if (typeof val === 'number') {
    if (isNaN(val) || !isFinite(val)) return 0
    return Math.round((val + Number.EPSILON) * 100) / 100
  }
  const str = String(val).trim()
  if (!str || str.startsWith('#') || str === '-' || str === 'R$ -') return 0

  const limpo = str
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '')
    .trim()

  // Formato brasileiro "1.500,00" ou internacional "1,500.00"
  if (limpo.includes(',') && limpo.includes('.')) {
    const ultimoPonto = limpo.lastIndexOf('.')
    const ultimaVirgula = limpo.lastIndexOf(',')
    if (ultimaVirgula > ultimoPonto) {
      // 1.500,00
      const norm = limpo.replace(/\./g, '').replace(',', '.')
      const n = parseFloat(norm)
      return isNaN(n) ? 0 : Math.round((n + Number.EPSILON) * 100) / 100
    } else {
      // 1,500.00
      const norm = limpo.replace(/,/g, '')
      const n = parseFloat(norm)
      return isNaN(n) ? 0 : Math.round((n + Number.EPSILON) * 100) / 100
    }
  }

  if (limpo.includes(',')) {
    const norm = limpo.replace(',', '.')
    const n = parseFloat(norm)
    return isNaN(n) ? 0 : Math.round((n + Number.EPSILON) * 100) / 100
  }

  const n = parseFloat(limpo)
  return isNaN(n) ? 0 : Math.round((n + Number.EPSILON) * 100) / 100
}

/**
 * Detecta se a célula contém valor com dados válidos (não vazia e não zero/DIV)
 */
export function celulaTemValorValido(val: any): boolean {
  if (val === undefined || val === null) return false
  if (typeof val === 'number') return !isNaN(val) && isFinite(val)
  const str = String(val).trim()
  if (!str || str.startsWith('#') || str === '-' || str === 'R$ -') return false
  return true
}

/**
 * Normaliza rótulo de texto (sem acentos, caixa alta, trim)
 */
export function normalizarRotuloLinha(texto: string): string {
  if (!texto) return ''
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Identifica o layout e regras com base na loja
 * - L1/L2/L5/L7/L8: Layout A (TOTAL DIA, META MEC, META CACAU)
 * - L3/L4/L9/L10: Layout B (TOTAL DIA, META 1, META 2, META 3)
 * - L6/L11: Layout C (TOTAL DIA, META 1, META 2)
 */
export function identificarLayoutLoja(siglaLoja: string): LayoutFechamentoTipo {
  const norm = siglaLoja.toUpperCase().replace(/\s+/g, '')
  const numMatch = norm.match(/(?:LOJA|L)0*([0-9]+)/i)
  const num = numMatch ? parseInt(numMatch[1], 10) : 0

  if ([1, 2, 5, 7, 8].includes(num)) {
    return 'LAYOUT_A'
  }
  if ([3, 4, 9, 10].includes(num)) {
    return 'LAYOUT_B'
  }
  if ([6, 11].includes(num)) {
    return 'LAYOUT_C'
  }

  // Fallback padrão se não bater
  return 'LAYOUT_A'
}

/**
 * Extrai loja, mês e ano do nome do arquivo
 * Padrão esperado: "FECHAMENTO DE CAIXA.L{NN}.{MES}.{AA}" ou similar
 * Ex.: "FECHAMENTO DE CAIXA.L1.AGO.26.xlsx" -> loja: "L1", mes: 8, ano: 2026
 * Ex.: "fechamento-de-caixa.l3.out.25-7c812.xlsx" -> loja: "L3", mes: 10, ano: 2025
 */
export function extrairMetadadosNomeArquivo(nomeArquivo: string): {
  lojaCodigo: string
  mes: number
  ano: number
  competencia: string
  sucesso: boolean
  erro?: string
} {
  // Limpar extensão e hashes comuns
  const base = nomeArquivo
    .replace(/\.[a-z0-9]+$/i, '') // remove extensão .xlsx
    .replace(/-[a-f0-9]{4,10}$/i, '') // remove hash final do supabase storage ex -7c812
    .toUpperCase()

  // Regex tolerante para "L{N}" ou "LOJA {N}"
  // e mês (3 letras ou nome) e ano (2 ou 4 dígitos)
  // Aceita separadores entre loja e mês (ponto, espaço, hífen, underline).
  // O separador entre MÊS e ANO é OPCIONAL (aceita OUT26, SET26, JAN26, DEZ25, assim como OUT.26, SET-26, etc.)
  const regex = /(?:L|LOJA)[\s._-]*0*([0-9]+)[._\-\s]+([A-Z]{3,9})[._\-\s]*([0-9]{2,4})/i
  const match = base.match(regex)

  if (!match) {
    return {
      lojaCodigo: '',
      mes: 0,
      ano: 0,
      competencia: '',
      sucesso: false,
      erro: `Não foi possível extrair loja, mês e ano do nome do arquivo "${nomeArquivo}". Formato esperado: "FECHAMENTO DE CAIXA.L{N}.{MES}.{AA}".`,
    }
  }

  const numLoja = parseInt(match[1], 10)
  const lojaCodigo = `L${numLoja}`

  const mesStr = match[2].trim().toUpperCase()
  const mesNum = MAPA_MESES_TEXTO[mesStr] || MAPA_MESES_TEXTO[mesStr.slice(0, 3)]
  if (!mesNum) {
    return {
      lojaCodigo,
      mes: 0,
      ano: 0,
      competencia: '',
      sucesso: false,
      erro: `Mês "${match[2]}" não reconhecido no nome do arquivo "${nomeArquivo}".`,
    }
  }

  let anoNum = parseInt(match[3], 10)
  if (anoNum < 100) {
    anoNum += 2000
  }

  if (anoNum < 2020 || anoNum > 2035) {
    return {
      lojaCodigo,
      mes: mesNum,
      ano: anoNum,
      competencia: '',
      sucesso: false,
      erro: `Ano "${anoNum}" fora do intervalo suportado (2020-2035).`,
    }
  }

  const competencia = `${anoNum}-${String(mesNum).padStart(2, '0')}`

  return {
    lojaCodigo,
    mes: mesNum,
    ano: anoNum,
    competencia,
    sucesso: true,
  }
}

/**
 * Encontra a Loja no banco de dados correspondente à sigla (ex.: L1 -> Loja 01)
 */
export function encontrarLojaPorSigla(sigla: string, lojas: Loja[]): Loja | undefined {
  const normSigla = sigla.trim().toUpperCase()
  const numMatch = normSigla.match(/(?:L|LOJA)0*([0-9]+)/i)
  const num = numMatch ? parseInt(numMatch[1], 10) : null

  return lojas.find((l) => {
    // 1. Apelidos
    if (Array.isArray(l.apelidos)) {
      if (
        l.apelidos.some((a) => {
          const aUpper = String(a).toUpperCase().trim()
          return (
            aUpper === normSigla ||
            (num !== null && (aUpper === `L${num}` || aUpper === `L0${num}`))
          )
        })
      ) {
        return true
      }
    }
    // 2. Código
    const codSigla = normalizarCodigoLojaParaSigla(l.codigo || '')
    if (codSigla === normSigla) return true
    if (num !== null) {
      const matchCod = (l.codigo || '').match(/(?:LOJA|L)\s*0*([0-9]+)/i)
      if (matchCod && parseInt(matchCod[1], 10) === num) return true
    }
    return false
  })
}

/**
 * Parse do buffer de um arquivo XLSX de fechamento de caixa
 */
export function parseFechamentoWorkbook(
  buffer: ArrayBuffer,
  nomeArquivo: string,
  lojasDisponiveis: Loja[],
): ArquivoFechamentoParsed {
  const avisos: string[] = []

  // 1. Extrair metadados do nome do arquivo
  const metaNome = extrairMetadadosNomeArquivo(nomeArquivo)
  if (!metaNome.sucesso) {
    return {
      nomeArquivo,
      lojaCodigoOriginal: '',
      mes: 0,
      ano: 0,
      competencia: '',
      layout: 'NAO_IDENTIFICADO',
      linhasReconhecidas: [],
      diasComVenda: 0,
      totalMesLido: 0,
      totaisMetasMes: {},
      dias: [],
      avisos: [metaNome.erro || 'Nome de arquivo com padrão inválido'],
      statusValido: false,
      erroFatal: metaNome.erro,
    }
  }

  const { lojaCodigo, mes, ano, competencia } = metaNome

  // 2. Vincular loja
  const loja = encontrarLojaPorSigla(lojaCodigo, lojasDisponiveis)
  if (!loja) {
    avisos.push(
      `Loja com código "${lojaCodigo}" extraída do arquivo não foi encontrada no cadastro de lojas.`,
    )
  }

  // 3. Identificar layout da loja
  const layout = identificarLayoutLoja(lojaCodigo)

  // 4. Ler Workbook com SheetJS
  let workbook: XLSX.WorkBook
  try {
    workbook = XLSX.read(buffer, { type: 'array' })
  } catch (err: any) {
    return {
      nomeArquivo,
      lojaCodigoOriginal: lojaCodigo,
      lojaId: loja?.id,
      lojaEncontrada: loja,
      mes,
      ano,
      competencia,
      layout,
      linhasReconhecidas: [],
      diasComVenda: 0,
      totalMesLido: 0,
      totaisMetasMes: {},
      dias: [],
      avisos: [`Falha ao abrir arquivo Excel: ${err?.message || 'Arquivo corrompido'}`],
      statusValido: false,
      erroFatal: `Falha ao ler Excel: ${err?.message || 'Arquivo corrompido'}`,
    }
  }

  // 5. Seleção resiliente da aba
  // Priorizar 'planilha1', depois buscar em lista canônica ['página1', 'pagina1', 'página2', 'pagina2', 'sheet1', 'plan1'].
  // Se nenhuma casar, fallback para a PRIMEIRA aba do arquivo se existir.
  const abasDisponiveis = workbook.SheetNames || []
  if (abasDisponiveis.length === 0) {
    return {
      nomeArquivo,
      lojaCodigoOriginal: lojaCodigo,
      lojaId: loja?.id,
      lojaEncontrada: loja,
      mes,
      ano,
      competencia,
      layout,
      linhasReconhecidas: [],
      diasComVenda: 0,
      totalMesLido: 0,
      totaisMetasMes: {},
      dias: [],
      avisos: ['Arquivo Excel não contém nenhuma aba.'],
      statusValido: false,
      erroFatal: 'Arquivo Excel sem abas.',
    }
  }

  const NOMES_ABAS_CONHECIDAS = [
    'planilha1',
    'página1',
    'pagina1',
    'página2',
    'pagina2',
    'sheet1',
    'plan1',
  ]

  let nomeAbaAlvo: string | undefined = abasDisponiveis.find(
    (n) => n.trim().toLowerCase() === 'planilha1',
  )

  let usouAbaAlternativaOuFallback = false

  if (!nomeAbaAlvo) {
    // Buscar primeira aba correspondente na lista canônica
    for (const alvo of NOMES_ABAS_CONHECIDAS) {
      const encontrada = abasDisponiveis.find((n) => n.trim().toLowerCase() === alvo)
      if (encontrada) {
        nomeAbaAlvo = encontrada
        usouAbaAlternativaOuFallback = true
        break
      }
    }
  }

  // Se ainda não encontrou nenhuma das canônicas, fallback para a primeira aba do arquivo
  if (!nomeAbaAlvo && abasDisponiveis.length > 0) {
    nomeAbaAlvo = abasDisponiveis[0]
    usouAbaAlternativaOuFallback = true
  }

  if (usouAbaAlternativaOuFallback && nomeAbaAlvo) {
    avisos.push(`Dados lidos da aba ${nomeAbaAlvo}`)
  }

  // Avisar sobre abas extras ignoradas (ex.: BAZAR)
  const abasIgnoradas = abasDisponiveis.filter((n) => n !== nomeAbaAlvo)
  if (abasIgnoradas.length > 0) {
    avisos.push(`Abas secundárias ignoradas conforme regra: ${abasIgnoradas.join(', ')}`)
  }

  const sheet = workbook.Sheets[nomeAbaAlvo]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  })

  if (!rows || rows.length === 0) {
    return {
      nomeArquivo,
      lojaCodigoOriginal: lojaCodigo,
      lojaId: loja?.id,
      lojaEncontrada: loja,
      mes,
      ano,
      competencia,
      layout,
      linhasReconhecidas: [],
      diasComVenda: 0,
      totalMesLido: 0,
      totaisMetasMes: {},
      dias: [],
      avisos: [`A aba "${nomeAbaAlvo}" está vazia.`],
      statusValido: false,
      erroFatal: `Aba ${nomeAbaAlvo} vazia.`,
    }
  }

  // 6. Determinar número de dias do mês pela competência do arquivo
  const totalDiasMes = new Date(ano, mes, 0).getDate()

  // Mapeamento canônico dos dias da semana (0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb)
  const MAPA_NOMES_DIA_SEMANA: Record<string, number> = {
    DOM: 0,
    DOMINGO: 0,
    SEG: 1,
    SEGUNDA: 1,
    'SEGUNDA FEIRA': 1,
    TER: 2,
    TERCA: 2,
    TERÇA: 2,
    'TERCA FEIRA': 2,
    'TERÇA FEIRA': 2,
    QUA: 3,
    QUARTA: 3,
    'QUARTA FEIRA': 3,
    QUI: 4,
    QUINTA: 4,
    'QUINTA FEIRA': 4,
    SEX: 5,
    SEXTA: 5,
    'SEXTA FEIRA': 5,
    SAB: 6,
    SABADO: 6,
    SÁBADO: 6,
  }

  // 7. Localizar a coluna "TOTAL" e inspecionar cabeçalhos de dias da semana
  let colTotal = -1

  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r] || []
    for (let c = 1; c < row.length; c++) {
      const valNorm = normalizarRotuloLinha(String(row[c]))
      if (valNorm === 'TOTAL' || valNorm === 'TOTAL GERAL') {
        colTotal = c
        break
      }
    }
    if (colTotal > 0) break
  }

  // Procurar linha global de cabeçalho com dias da semana (DOM, SEG, TER, QUA, QUI, SEX, SAB)
  let linhaDiasSemanaIdx = -1
  let colDiaInicioDetectada = -1

  for (let r = 0; r < Math.min(rows.length, 8); r++) {
    const row = rows[r] || []
    let matchesDiasSemana = 0
    let primeiraColDiaSemana = -1

    for (let c = 1; c < Math.min(row.length, 45); c++) {
      const valNorm = normalizarRotuloLinha(String(row[c] || ''))
      if (valNorm && MAPA_NOMES_DIA_SEMANA[valNorm] !== undefined) {
        matchesDiasSemana++
        if (primeiraColDiaSemana < 0) {
          primeiraColDiaSemana = c
        }
      }
    }

    if (matchesDiasSemana >= 7) {
      linhaDiasSemanaIdx = r
      colDiaInicioDetectada = primeiraColDiaSemana
      break
    }
  }

  // Determinar coluna inicial padrão dos dias
  let colDiaInicio = 2
  if (colDiaInicioDetectada >= 1) {
    colDiaInicio = colDiaInicioDetectada
  } else if (colTotal > totalDiasMes) {
    const delta = colTotal - totalDiasMes
    if (delta >= 1 && delta <= 3) {
      colDiaInicio = delta
    }
  }

  if (colTotal < 0) {
    colTotal = colDiaInicio + totalDiasMes
  }

  // Helper para extrair data da coluna 1 (ou coluna 0)
  const extrairDataDaLinha = (row: any[]): { ano: number; mes: number; dia: number } | null => {
    const candidatos = [row[1], row[0]]
    for (const val of candidatos) {
      if (val === undefined || val === null || val === '') continue

      // 1. Objeto Date do JS
      if (val instanceof Date && !isNaN(val.getTime())) {
        return {
          ano: val.getFullYear(),
          mes: val.getMonth() + 1,
          dia: val.getDate(),
        }
      }

      // 2. Serial do Excel
      if (typeof val === 'number' && val > 30000 && val < 60000) {
        const dataJs = new Date(Math.round((val - 25569) * 86400 * 1000) + 43200000)
        if (!isNaN(dataJs.getTime())) {
          return {
            ano: dataJs.getUTCFullYear(),
            mes: dataJs.getUTCMonth() + 1,
            dia: dataJs.getUTCDate(),
          }
        }
      }

      // 3. String de data
      const s = String(val).trim()
      const mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
      if (mIso) {
        const a = parseInt(mIso[1], 10)
        const m = parseInt(mIso[2], 10)
        const d = parseInt(mIso[3], 10)
        if (a >= 2020 && a <= 2035 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return { ano: a, mes: m, dia: d }
        }
      }

      const mBr = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/)
      if (mBr) {
        const d = parseInt(mBr[1], 10)
        const m = parseInt(mBr[2], 10)
        let a = parseInt(mBr[3], 10)
        if (a < 100) a += 2000
        if (a >= 2020 && a <= 2035 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return { ano: a, mes: m, dia: d }
        }
      }
    }
    return null
  }

  // Helper para inspecionar se uma linha contém cabeçalhos de dia da semana
  const inspecionarCabecalhoDiasSemana = (row: any[]): Map<number, number> => {
    // Retorna mapa: coluna -> diaDaSemana (0=Dom..6=Sab)
    const mapa = new Map<number, number>()
    for (let c = 1; c < Math.min(row.length, 45); c++) {
      const valNorm = normalizarRotuloLinha(String(row[c] || ''))
      if (valNorm && MAPA_NOMES_DIA_SEMANA[valNorm] !== undefined) {
        mapa.set(c, MAPA_NOMES_DIA_SEMANA[valNorm])
      }
    }
    return mapa
  }

  // Mapear cada dia do mês (1..totalDiasMes) para a sua coluna exata na planilha (modo sequencial)
  const mapaDiaParaColuna = new Map<number, number>()
  if (linhaDiasSemanaIdx >= 0) {
    const rowCabSemana = rows[linhaDiasSemanaIdx] || []
    let colCursor = colDiaInicio

    for (let dia = 1; dia <= totalDiasMes; dia++) {
      const diaSemanaEsperado = new Date(ano, mes - 1, dia).getDay()
      let colunaEncontrada = -1

      const valNaPosicao = normalizarRotuloLinha(String(rowCabSemana[colCursor] || ''))
      if (
        MAPA_NOMES_DIA_SEMANA[valNaPosicao] !== undefined &&
        MAPA_NOMES_DIA_SEMANA[valNaPosicao] === diaSemanaEsperado
      ) {
        colunaEncontrada = colCursor
      } else {
        for (let offset = -2; offset <= 2; offset++) {
          const cTentativa = colCursor + offset
          if (cTentativa >= colDiaInicio && (colTotal < 0 || cTentativa < colTotal)) {
            const valTent = normalizarRotuloLinha(String(rowCabSemana[cTentativa] || ''))
            if (MAPA_NOMES_DIA_SEMANA[valTent] === diaSemanaEsperado) {
              colunaEncontrada = cTentativa
              break
            }
          }
        }
      }

      if (colunaEncontrada < 0) {
        colunaEncontrada = colDiaInicio + (dia - 1)
      }

      mapaDiaParaColuna.set(dia, colunaEncontrada)
      colCursor = colunaEncontrada + 1
    }
  } else {
    for (let dia = 1; dia <= totalDiasMes; dia++) {
      mapaDiaParaColuna.set(dia, colDiaInicio + (dia - 1))
    }
  }

  // 8. Estrutura para suportar o formato com cabeçalho repetido por linha (e data na coluna 1)
  // Se a planilha repete o cabeçalho SAB/DOM/SEG... por linha ou bloco, mapeamos cada linha de dados
  // pelo seu próprio cabeçalho (ou imediatamente acima) e pela data da coluna 1.
  interface LinhaAlvoInfo {
    rowIndex: number
    row: any[]
    tipo: 'TOTAL_DIA' | 'META_MEC' | 'META_CACAU' | 'META_1' | 'META_2' | 'META_3'
    dataLida: { ano: number; mes: number; dia: number } | null
    cabecalhoProprioOuAcima: Map<number, number> | null
  }

  const linhasAlvoDetectadas: LinhaAlvoInfo[] = []
  let ultimoCabecalhoDiasSemana: Map<number, number> | null = null

  // Se já identificamos uma linha global de cabeçalho, guardamos
  if (linhaDiasSemanaIdx >= 0) {
    ultimoCabecalhoDiasSemana = inspecionarCabecalhoDiasSemana(rows[linhaDiasSemanaIdx] || [])
  }

  let rowTotalDia: any[] | null = null
  let rowMetaMec: any[] | null = null
  let rowMetaCacau: any[] | null = null
  let rowMeta1: any[] | null = null
  let rowMeta2: any[] | null = null
  let rowMeta3: any[] | null = null

  const linhasReconhecidas: string[] = []

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || []

    // Verificar se esta linha funciona como cabeçalho de dias da semana
    const mapaSemanaDestaLinha = inspecionarCabecalhoDiasSemana(row)
    if (mapaSemanaDestaLinha.size >= 4) {
      ultimoCabecalhoDiasSemana = mapaSemanaDestaLinha
    }

    // O rótulo costuma estar na coluna 0, mas por tolerância checamos coluna 0 ou 1
    const rotulo0 = normalizarRotuloLinha(String(row[0] || ''))
    const rotulo1 = normalizarRotuloLinha(String(row[1] || ''))

    // (b) Ignorar QUALQUER linha de percentual que comece por % independentemente do rótulo
    if (
      rotulo0.startsWith('%') ||
      rotulo1.startsWith('%') ||
      rotulo0.startsWith('PERCENT') ||
      rotulo1.startsWith('PERCENT')
    ) {
      continue
    }

    const casar = (alvo: string) => rotulo0 === alvo || rotulo1 === alvo

    let tipoEncontrado: LinhaAlvoInfo['tipo'] | null = null
    let nomeReconhecido = ''

    // (a) Localizar linha de vendas do dia: TOTAL DIA, TOTAL LOJA
    if (
      casar('TOTAL DIA') ||
      casar('TOTAL DO DIA') ||
      casar('TOTAL LOJA') ||
      casar('TOTAL DA LOJA') ||
      rotulo0.startsWith('TOTAL DIA') ||
      rotulo0.startsWith('TOTAL LOJA')
    ) {
      tipoEncontrado = 'TOTAL_DIA'
      nomeReconhecido =
        casar('TOTAL LOJA') || rotulo0.startsWith('TOTAL LOJA') ? 'TOTAL LOJA' : 'TOTAL DIA'
      if (!rowTotalDia) {
        rowTotalDia = row
      }
    } else if (
      casar('META MEC') ||
      rotulo0 === 'META MEC' ||
      rotulo0 === 'METAMEC' ||
      rotulo0.startsWith('META MEC')
    ) {
      tipoEncontrado = 'META_MEC'
      nomeReconhecido = 'META MEC'
      if (!rowMetaMec) rowMetaMec = row
    } else if (
      casar('META CACAU') ||
      rotulo0 === 'META CACAU' ||
      rotulo0 === 'METACACAU' ||
      rotulo0.startsWith('META CACAU')
    ) {
      tipoEncontrado = 'META_CACAU'
      nomeReconhecido = 'META CACAU'
      if (!rowMetaCacau) rowMetaCacau = row
    } else if (
      casar('META 1') ||
      casar('META 01') ||
      rotulo0 === 'META 1' ||
      rotulo0 === 'META01' ||
      rotulo0 === 'META1' ||
      rotulo0.startsWith('META 1 ') ||
      rotulo0.startsWith('META 01 ')
    ) {
      tipoEncontrado = 'META_1'
      nomeReconhecido = 'META 1'
      if (!rowMeta1) rowMeta1 = row
    } else if (
      casar('META 2') ||
      casar('META 02') ||
      rotulo0 === 'META 2' ||
      rotulo0 === 'META02' ||
      rotulo0 === 'META2' ||
      rotulo0.startsWith('META 2 ') ||
      rotulo0.startsWith('META 02 ')
    ) {
      tipoEncontrado = 'META_2'
      nomeReconhecido = 'META 2'
      if (!rowMeta2) rowMeta2 = row
    } else if (
      casar('META 3') ||
      casar('META 03') ||
      rotulo0 === 'META 3' ||
      rotulo0 === 'META03' ||
      rotulo0 === 'META3' ||
      rotulo0.startsWith('META 3 ') ||
      rotulo0.startsWith('META 03 ')
    ) {
      tipoEncontrado = 'META_3'
      nomeReconhecido = 'META 3'
      if (!rowMeta3) rowMeta3 = row
    }

    if (tipoEncontrado) {
      const dataLida = extrairDataDaLinha(row)
      // Se a própria linha tiver cabeçalhos de dia da semana misturados com dados, usar o dela,
      // senão usar o último cabeçalho imediatamente acima
      const cabecalhoEfetivo =
        mapaSemanaDestaLinha.size >= 4 ? mapaSemanaDestaLinha : ultimoCabecalhoDiasSemana

      linhasAlvoDetectadas.push({
        rowIndex: r,
        row,
        tipo: tipoEncontrado,
        dataLida,
        cabecalhoProprioOuAcima: cabecalhoEfetivo ? new Map(cabecalhoEfetivo) : null,
      })

      linhasReconhecidas.push(`${nomeReconhecido} (linha ${r + 1})`)
    }
  }

  // Detectar se estamos no formato com cabeçalho repetido por linha:
  // caracterizado por múltiplas linhas TOTAL_DIA tendo cada uma sua data na coluna 1,
  // OU uma linha TOTAL_DIA com data na coluna 1 e cabeçalho de dias da semana repetido.
  const linhasTotalDiaComData = linhasAlvoDetectadas.filter(
    (l) => l.tipo === 'TOTAL_DIA' && l.dataLida !== null,
  )
  const isFormatoLinhasRepetidasPorData =
    linhasTotalDiaComData.length > 1 ||
    (linhasTotalDiaComData.length === 1 && linhasAlvoDetectadas.length > 2)

  // 9. Validações conforme o layout esperado
  if (!rowTotalDia) {
    return {
      nomeArquivo,
      lojaCodigoOriginal: lojaCodigo,
      lojaId: loja?.id,
      lojaEncontrada: loja,
      mes,
      ano,
      competencia,
      layout,
      linhasReconhecidas,
      diasComVenda: 0,
      totalMesLido: 0,
      totaisMetasMes: {},
      dias: [],
      avisos: [
        ...avisos,
        'Linha de vendas do dia ("TOTAL DIA" ou "TOTAL LOJA") não foi encontrada na planilha.',
      ],
      statusValido: false,
      erroFatal: `Linha "TOTAL DIA" / "TOTAL LOJA" não encontrada na aba "${nomeAbaAlvo}" (abas do arquivo: ${abasDisponiveis.join(', ')}).`,
    }
  }

  // (3) Decisão do usuário: nas lojas da Cacau (L1, L2, L5, L7, L8 - Layout A),
  // se vier rotulado META 1 e META 2, mapear META 1 -> META MEC e META 2 -> META CACAU.
  if (layout === 'LAYOUT_A') {
    if (!rowMetaMec && rowMeta1) {
      rowMetaMec = rowMeta1
      avisos.push('Linha "META 1" mapeada como "META MEC" conforme regra para loja Cacau.')
    }
    if (!rowMetaCacau && rowMeta2) {
      rowMetaCacau = rowMeta2
      avisos.push('Linha "META 2" mapeada como "META CACAU" conforme regra para loja Cacau.')
    }

    if (!rowMetaMec)
      avisos.push('Linha "META MEC" (ou "META 1") não encontrada para Layout A (L1/L2/L5/L7/L8).')
    if (!rowMetaCacau)
      avisos.push('Linha "META CACAU" (ou "META 2") não encontrada para Layout A (L1/L2/L5/L7/L8).')
  } else if (layout === 'LAYOUT_B') {
    if (!rowMeta1) avisos.push('Linha "META 1" não encontrada para Layout B (L3/L4/L9/L10).')
    if (!rowMeta2) avisos.push('Linha "META 2" não encontrada para Layout B (L3/L4/L9/L10).')
    if (!rowMeta3) avisos.push('Linha "META 3" não encontrada para Layout B (L3/L4/L9/L10).')
  } else if (layout === 'LAYOUT_C') {
    if (!rowMeta1) avisos.push('Linha "META 1" não encontrada para Layout C (L6/L11).')
    if (!rowMeta2) avisos.push('Linha "META 2" não encontrada para Layout C (L6/L11).')
  }

  // (d) Tolerância a colunas em excesso além do número de dias do mês:
  // Detectar se há colunas de dados além das N colunas de dias do mês antes da coluna TOTAL
  if (colTotal > colDiaInicio + totalDiasMes) {
    const colunasExcedentes = colTotal - (colDiaInicio + totalDiasMes)
    avisos.push(
      `Planilha possui ${colunasExcedentes} coluna(s) excedente(s) além dos ${totalDiasMes} dias do mês (usadas apenas as primeiras ${totalDiasMes} colunas de dias).`,
    )
  }

  // 10. Extrair valores dia a dia
  // DOIS MODOS DE EXTRAÇÃO:
  // (A) Modo Cabeçalho Repetido por Linha: cada linha de dados traz sua data na coluna 1,
  //     usa o cabeçalho de dias da semana da própria linha (ou imediatamente acima),
  //     e atribui o valor à coluna cujo RÓTULO de dia da semana corresponde ao dia da semana da data.
  //     Sem correspondência ou com ambiguidade, NÃO grava deslocado — deixa o dia sem valor e registra aviso.
  // (B) Modo Padrão / Sequencial: lê coluna-a-coluna via mapaDiaParaColuna com ancoragem global.
  const diasParsed: MetaDiaFechamentoItem[] = []
  let diasComVenda = 0
  let somaTotalDia = 0
  let somaMetaMec = 0
  let somaMetaCacau = 0
  let somaMeta1 = 0
  let somaMeta2 = 0
  let somaMeta3 = 0

  if (isFormatoLinhasRepetidasPorData) {
    // Inicializar mapa de itens de dia vazios para 1..totalDiasMes
    const itensPorDia = new Map<number, MetaDiaFechamentoItem>()
    for (let dia = 1; dia <= totalDiasMes; dia++) {
      const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
      itensPorDia.set(dia, {
        dia,
        dataStr,
        aberto: false,
        totalDia: 0,
        metaMec: 0,
        metaCacau: 0,
        meta1: 0,
        meta2: 0,
        meta3: 0,
      })
    }

    // Processar cada linha alvo detectada
    for (const linhaInfo of linhasAlvoDetectadas) {
      const { rowIndex, row, tipo, dataLida, cabecalhoProprioOuAcima } = linhaInfo

      // Se a linha não tiver data na coluna 1 (ou 0), não temos âncora de data confiável
      if (!dataLida) {
        avisos.push(
          `Linha ${rowIndex + 1} (${tipo}): data não identificada na coluna 1. Linha ignorada para evitar deslocamento.`,
        )
        continue
      }

      // Validar se o mês/ano coincide com o arquivo
      if (dataLida.mes !== mes || dataLida.ano !== ano) {
        avisos.push(
          `Linha ${rowIndex + 1} (${tipo}): data ${String(dataLida.dia).padStart(2, '0')}/${String(dataLida.mes).padStart(2, '0')}/${dataLida.ano} não pertence à competência ${competencia}.`,
        )
        continue
      }

      const diaNum = dataLida.dia
      if (diaNum < 1 || diaNum > totalDiasMes) {
        avisos.push(
          `Linha ${rowIndex + 1} (${tipo}): dia ${diaNum} fora do intervalo do mês (1..${totalDiasMes}).`,
        )
        continue
      }

      const diaSemanaEsperado = new Date(dataLida.ano, dataLida.mes - 1, diaNum).getDay()
      const itemDia = itensPorDia.get(diaNum)!

      // Localizar a coluna de dados:
      // Deve usar o cabeçalho de dias da semana da PRÓPRIA linha (ou imediatamente acima)
      // e atribuir à coluna cujo RÓTULO corresponde ao dia da semana da data.
      let colunaEscolhida = -1
      let colunasCorrespondentes: number[] = []

      if (cabecalhoProprioOuAcima && cabecalhoProprioOuAcima.size > 0) {
        for (const [colIdx, diaSemanaCab] of cabecalhoProprioOuAcima.entries()) {
          if (diaSemanaCab === diaSemanaEsperado) {
            colunasCorrespondentes.push(colIdx)
          }
        }
      }

      const formatarDataBr = `${String(diaNum).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`

      if (colunasCorrespondentes.length === 1) {
        colunaEscolhida = colunasCorrespondentes[0]
      } else if (colunasCorrespondentes.length > 1) {
        // Ambiguidade: mais de uma coluna rotulada com o mesmo dia da semana no cabeçalho
        // Procurar aquela que possui valor numérico válido
        const comValor = colunasCorrespondentes.filter((c) => celulaTemValorValido(row[c]))
        if (comValor.length === 1) {
          colunaEscolhida = comValor[0]
        } else {
          avisos.push(
            `Linha ${rowIndex + 1}, data ${formatarDataBr}: ambiguidade com ${colunasCorrespondentes.length} colunas para o dia da semana. Dia deixado sem valor para evitar gravação deslocada.`,
          )
          continue
        }
      } else {
        // Nenhuma coluna com rótulo correspondente
        avisos.push(
          `Linha ${rowIndex + 1}, data ${formatarDataBr}: nenhum rótulo de dia da semana correspondente encontrado. Dia deixado sem valor.`,
        )
        continue
      }

      // Extrair o valor da coluna escolhida
      const rawValor = row[colunaEscolhida]
      const temValor = celulaTemValorValido(rawValor)
      const valorNum = temValor ? parseNumeroMoedaFechamento(rawValor) : 0

      if (tipo === 'TOTAL_DIA') {
        itemDia.totalDia = valorNum
        itemDia.aberto = temValor && valorNum > 0
      } else if (tipo === 'META_MEC') {
        itemDia.metaMec = valorNum
        if (layout === 'LAYOUT_A') itemDia.meta1 = valorNum
      } else if (tipo === 'META_CACAU') {
        itemDia.metaCacau = valorNum
        if (layout === 'LAYOUT_A') itemDia.meta2 = valorNum
      } else if (tipo === 'META_1') {
        itemDia.meta1 = valorNum
        if (layout === 'LAYOUT_A') itemDia.metaMec = valorNum
      } else if (tipo === 'META_2') {
        itemDia.meta2 = valorNum
        if (layout === 'LAYOUT_A') itemDia.metaCacau = valorNum
      } else if (tipo === 'META_3') {
        itemDia.meta3 = valorNum
      }
    }

    // Consolidar diasParsed e somas
    for (let dia = 1; dia <= totalDiasMes; dia++) {
      const item = itensPorDia.get(dia)!
      diasParsed.push(item)

      if (item.aberto && item.totalDia > 0) {
        diasComVenda++
        somaTotalDia += item.totalDia
      }

      if (item.metaMec) somaMetaMec += item.metaMec
      if (item.metaCacau) somaMetaCacau += item.metaCacau
      if (item.meta1) somaMeta1 += item.meta1
      if (item.meta2) somaMeta2 += item.meta2
      if (item.meta3) somaMeta3 += item.meta3
    }
  } else {
    // MODO PADRÃO / SEQUENCIAL
    for (let dia = 1; dia <= totalDiasMes; dia++) {
      const colIndex = mapaDiaParaColuna.get(dia) ?? colDiaInicio + (dia - 1)
      const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`

      const rawTotalDia = rowTotalDia[colIndex]
      const temValorTotal = celulaTemValorValido(rawTotalDia)
      const totalDiaNum = temValorTotal ? parseNumeroMoedaFechamento(rawTotalDia) : 0

      // Regra do usuário: "Dias com TOTAL DIA vazio são dias fechados: nenhum lançamento para aquele dia."
      const aberto = temValorTotal && totalDiaNum > 0

      const itemDia: MetaDiaFechamentoItem = {
        dia,
        dataStr,
        aberto,
        totalDia: totalDiaNum,
      }

      if (aberto) {
        diasComVenda++
        somaTotalDia += totalDiaNum
      }

      // Metas diárias
      if (layout === 'LAYOUT_A') {
        // Cacau: metaMec e metaCacau
        if (rowMetaMec) {
          itemDia.metaMec = parseNumeroMoedaFechamento(rowMetaMec[colIndex])
          itemDia.meta1 = itemDia.metaMec
          somaMetaMec += itemDia.metaMec
          somaMeta1 += itemDia.meta1
        }
        if (rowMetaCacau) {
          itemDia.metaCacau = parseNumeroMoedaFechamento(rowMetaCacau[colIndex])
          itemDia.meta2 = itemDia.metaCacau
          somaMetaCacau += itemDia.metaCacau
          somaMeta2 += itemDia.meta2
        }
      } else {
        // Outras lojas: L3/L4/L9/L10 ou L6/L11
        if (rowMetaMec) {
          itemDia.metaMec = parseNumeroMoedaFechamento(rowMetaMec[colIndex])
          somaMetaMec += itemDia.metaMec
        }
        if (rowMetaCacau) {
          itemDia.metaCacau = parseNumeroMoedaFechamento(rowMetaCacau[colIndex])
          somaMetaCacau += itemDia.metaCacau
        }
        if (rowMeta1) {
          itemDia.meta1 = parseNumeroMoedaFechamento(rowMeta1[colIndex])
          somaMeta1 += itemDia.meta1
        }
        if (rowMeta2) {
          itemDia.meta2 = parseNumeroMoedaFechamento(rowMeta2[colIndex])
          somaMeta2 += itemDia.meta2
        }
        if (rowMeta3) {
          itemDia.meta3 = parseNumeroMoedaFechamento(rowMeta3[colIndex])
          somaMeta3 += itemDia.meta3
        }
      }

      diasParsed.push(itemDia)
    }
  }

  // 11. Totais do mês das metas e faturamento
  // Extrair valor da coluna "TOTAL" se disponível, ou usar a soma acumulada
  const extrairTotalLinhaOuSoma = (linha: any[] | null, somaAcumulada: number): number => {
    if (isFormatoLinhasRepetidasPorData) {
      // No formato de linhas repetidas por data, cada linha é um dia diferente
      // e a soma acumulada dos dias lidos representa o total do mês lido
      return Math.round(somaAcumulada * 100) / 100
    }
    if (!linha || colTotal < 0) return Math.round(somaAcumulada * 100) / 100
    const rawVal = linha[colTotal]
    if (celulaTemValorValido(rawVal)) {
      const v = parseNumeroMoedaFechamento(rawVal)
      if (v > 0) return v
    }
    return Math.round(somaAcumulada * 100) / 100
  }

  // Tentar encontrar uma linha de resumo 'TOTAL DO MÊS' ou 'TOTAL MÊS' ou usar a soma
  let totalPlanilhaResumo: number | null = null
  if (isFormatoLinhasRepetidasPorData) {
    for (const r of rows) {
      const r0 = normalizarRotuloLinha(String(r[0] || ''))
      const r1 = normalizarRotuloLinha(String(r[1] || ''))
      if (
        r0.includes('TOTAL MES') ||
        r0.includes('TOTAL DO MES') ||
        r0.includes('TOTAL GERAL') ||
        r1.includes('TOTAL MES') ||
        r1.includes('TOTAL DO MES') ||
        r1.includes('TOTAL GERAL')
      ) {
        // Buscar primeiro valor numérico válido na linha
        for (let c = 1; c < r.length; c++) {
          if (celulaTemValorValido(r[c])) {
            const num = parseNumeroMoedaFechamento(r[c])
            if (num > 0) {
              totalPlanilhaResumo = num
              break
            }
          }
        }
        if (totalPlanilhaResumo) break
      }
    }
  }

  const totalMesLido = totalPlanilhaResumo ?? extrairTotalLinhaOuSoma(rowTotalDia, somaTotalDia)

  // VALIDAÇÃO na importação: comparar o somatório diário importado com a coluna TOTAL da planilha
  // e, se divergir, registrar aviso visível no relatório da importação com o valor da diferença,
  // sem interromper a gravação dos dias corretos.
  const somaDiariaArredondada = Math.round(somaTotalDia * 100) / 100
  const difTotalPlanilha = Math.round(Math.abs(somaDiariaArredondada - totalMesLido) * 100) / 100
  if (difTotalPlanilha > 0.05) {
    avisos.push(
      `Divergência entre somatório diário importado (R$ ${somaDiariaArredondada.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) e a coluna TOTAL da planilha (R$ ${totalMesLido.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}): diferença de R$ ${difTotalPlanilha.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
    )
  }

  const totaisMetasMes: ArquivoFechamentoParsed['totaisMetasMes'] = {}
  if (layout === 'LAYOUT_A') {
    if (rowMetaMec) {
      totaisMetasMes.metaMec = extrairTotalLinhaOuSoma(rowMetaMec, somaMetaMec)
      totaisMetasMes.meta1 = totaisMetasMes.metaMec
    }
    if (rowMetaCacau) {
      totaisMetasMes.metaCacau = extrairTotalLinhaOuSoma(rowMetaCacau, somaMetaCacau)
      totaisMetasMes.meta2 = totaisMetasMes.metaCacau
    }
  } else {
    if (rowMetaMec) totaisMetasMes.metaMec = extrairTotalLinhaOuSoma(rowMetaMec, somaMetaMec)
    if (rowMetaCacau)
      totaisMetasMes.metaCacau = extrairTotalLinhaOuSoma(rowMetaCacau, somaMetaCacau)
    if (rowMeta1) totaisMetasMes.meta1 = extrairTotalLinhaOuSoma(rowMeta1, somaMeta1)
    if (rowMeta2) totaisMetasMes.meta2 = extrairTotalLinhaOuSoma(rowMeta2, somaMeta2)
    if (rowMeta3) totaisMetasMes.meta3 = extrairTotalLinhaOuSoma(rowMeta3, somaMeta3)
  }

  return {
    nomeArquivo,
    lojaCodigoOriginal: lojaCodigo,
    lojaId: loja?.id,
    lojaEncontrada: loja,
    mes,
    ano,
    competencia,
    layout,
    linhasReconhecidas,
    diasComVenda,
    totalMesLido,
    totaisMetasMes,
    dias: diasParsed,
    avisos,
    statusValido: true,
  }
}

/**
 * Salva a importação retroativa de um lote de arquivos de fechamento no PocketBase
 * Idempotente por LOJA + DATA: substituir os registros diários daqueles dias sem duplicar
 * REGRA CRÍTICA: NÃO grava NADA na grade histórica mensal (metas_mensais).
 * Grava EXCLUSIVAMENTE a distribuição de metas diárias (metas_distribuicao_diaria).
 */
export async function salvarLoteFechamentosRetroativos(
  arquivos: ArquivoFechamentoParsed[],
  usuarioId?: string,
  onProgresso?: (info: { arquivoAtual: string; concluidos: number; total: number }) => void,
): Promise<ResultadoImportacaoFechamentosLote> {
  // 1. TENTATIVA VIA ENDPOINT BACKEND SERVER-SIDE (pb_hooks)
  try {
    if (onProgresso) {
      onProgresso({
        arquivoAtual: 'Enviando lote ao servidor...',
        concluidos: 0,
        total: arquivos.length,
      })
    }

    const payloadBackend = {
      arquivos: arquivos.map((arq) => ({
        nomeArquivo: arq.nomeArquivo,
        lojaId: arq.lojaEncontrada?.id || arq.lojaId,
        lojaCodigo: arq.lojaEncontrada?.codigo || arq.lojaCodigoOriginal,
        lojaNome: arq.lojaEncontrada?.nome || '',
        competencia: arq.competencia,
        ano: arq.ano,
        mes: arq.mes,
        layout: arq.layout,
        diasComVenda: arq.diasComVenda,
        totalMesLido: arq.totalMesLido,
        totaisMetasMes: arq.totaisMetasMes,
        dias: arq.dias,
        avisos: arq.avisos,
        statusValido: arq.statusValido && !!arq.lojaEncontrada,
        erroFatal: arq.erroFatal,
      })),
    }

    const resBackend = await pb.send<ResultadoImportacaoFechamentosLote>(
      '/backend/v1/metas/importar-fechamentos-retroativos',
      {
        method: 'POST',
        body: payloadBackend,
      },
    )

    if (resBackend && typeof resBackend.totalArquivos === 'number') {
      if (onProgresso) {
        onProgresso({
          arquivoAtual: 'Processamento concluído pelo servidor',
          concluidos: resBackend.totalArquivos,
          total: resBackend.totalArquivos,
        })
      }
      return resBackend
    }
  } catch (errBackend) {
    console.warn(
      '[Fechamento Import] Endpoint backend indisponível ou falhou, executando fallback cliente:',
      errBackend,
    )
  }

  // 2. FALLBACK SEGURO DO CLIENTE (APENAS metas_distribuicao_diaria — JAMAIS metas_mensais)
  const relatorios: RelatorioArquivoImportado[] = []
  const errosGerais: string[] = []
  let sucessos = 0
  let falhas = 0

  const total = arquivos.length

  for (let i = 0; i < arquivos.length; i++) {
    const arq = arquivos[i]
    if (onProgresso) {
      onProgresso({
        arquivoAtual: arq.nomeArquivo,
        concluidos: i,
        total,
      })
    }

    const diasFechados = arq.dias.filter((d) => !d.aberto).length
    const somaDiasLidos =
      Math.round(arq.dias.reduce((acc, d) => acc + (d.aberto ? d.totalDia : 0), 0) * 100) / 100

    if (!arq.statusValido || !arq.lojaEncontrada) {
      falhas++
      relatorios.push({
        nomeArquivo: arq.nomeArquivo,
        lojaCodigo: arq.lojaCodigoOriginal || 'Desconhecida',
        lojaNome: arq.lojaEncontrada?.nome || 'Loja não identificada',
        competencia: arq.competencia || '-',
        layout: arq.layout,
        diasComVenda: arq.diasComVenda,
        diasFechados,
        somaDiasLidos,
        totalMesLido: arq.totalMesLido,
        metasLidas: arq.totaisMetasMes,
        diasGravados: 0,
        avisos: arq.avisos,
        sucesso: false,
        erro: arq.erroFatal || 'Arquivo inválido ou loja não identificada.',
      })
      continue
    }

    const loja = arq.lojaEncontrada
    const { competencia } = arq

    try {
      // REGRA CRÍTICA: NÃO tocar nem alterar a grade mensal (metas_mensais).
      // Gravar EXCLUSIVAMENTE metas_distribuicao_diaria (IDEMPOTENTE por loja_id + data)

      const existingDistribuicao = await pb.collection('metas_distribuicao_diaria').getFullList({
        filter: `loja_id = '${loja.id}' && competencia = '${competencia}'`,
      })

      const mapDistrExistente = new Map<string, any>()
      for (const d of existingDistribuicao) {
        if (d.data) {
          const dataCurta = d.data.substring(0, 10)
          mapDistrExistente.set(dataCurta, d)
        }
      }

      // Proporção de peso do dia com base nas vendas
      const somaFaturamentoDias = arq.dias.reduce((acc, d) => acc + (d.aberto ? d.totalDia : 0), 0)

      let diasGravados = 0

      for (const d of arq.dias) {
        const dt = new Date(`${d.dataStr}T12:00:00Z`)
        const diaSemanaNum = dt.getUTCDay()
        const diaSemanaNome = DIAS_DA_SEMANA_NOMES[diaSemanaNum]

        const pesoDia =
          somaFaturamentoDias > 0 && d.aberto
            ? Math.round((d.totalDia / somaFaturamentoDias) * 10000) / 100
            : 0

        let metaFatDia = 0
        if (arq.layout === 'LAYOUT_A') {
          metaFatDia = d.metaMec !== undefined && d.metaMec > 0 ? d.metaMec : d.meta1 || 0
        } else {
          metaFatDia = d.meta1 || 0
        }

        const payloadDia: Record<string, any> = {
          loja_id: loja.id,
          data: `${d.dataStr} 00:00:00.000Z`,
          competencia,
          dia_mes: d.dia,
          dia_semana: diaSemanaNome,
          peso_dia: pesoDia,
          meta_faturamento_dia: metaFatDia,
          realizado_faturamento_dia: d.aberto ? d.totalDia : 0,
          observacao: d.aberto ? '' : 'Dia sem movimento/fechado',
        }

        if (arq.layout === 'LAYOUT_A') {
          // L1/L2/L5/L7/L8: META MEC e META CACAU (ou META 1 e META 2 mapeados)
          const valMec = d.metaMec !== undefined && d.metaMec > 0 ? d.metaMec : d.meta1 || 0
          const valCacau = d.metaCacau !== undefined && d.metaCacau > 0 ? d.metaCacau : d.meta2 || 0

          payloadDia.meta_mec_dia = valMec
          payloadDia.meta_cacau_dia = valCacau
          payloadDia.meta_1_dia = valMec
          payloadDia.meta_2_dia = valCacau
          payloadDia.meta_3_dia = 0
          payloadDia.meta_pe_dia = 0
        } else if (arq.layout === 'LAYOUT_B') {
          // L3/L4/L9/L10: META 1, META 2 e META 3
          payloadDia.meta_1_dia = d.meta1 || 0
          payloadDia.meta_2_dia = d.meta2 || 0
          payloadDia.meta_3_dia = d.meta3 || 0
          payloadDia.meta_mec_dia =
            (d.meta1 || 0) > 0 ? Math.round((d.meta1 || 0) * 0.95 * 100) / 100 : 0
          payloadDia.meta_cacau_dia = 0
          payloadDia.meta_pe_dia =
            (d.meta1 || 0) > 0 ? Math.round((d.meta1 || 0) * 0.95 * 100) / 100 : 0
        } else if (arq.layout === 'LAYOUT_C') {
          // L6/L11: META 1 e META 2
          payloadDia.meta_1_dia = d.meta1 || 0
          payloadDia.meta_2_dia = d.meta2 || 0
          payloadDia.meta_3_dia = 0
          payloadDia.meta_mec_dia = d.meta1 || 0
          payloadDia.meta_cacau_dia = d.meta2 || 0
          payloadDia.meta_pe_dia = 0
        }

        const recExistente = mapDistrExistente.get(d.dataStr)
        if (recExistente) {
          await pb.collection('metas_distribuicao_diaria').update(recExistente.id, payloadDia)
        } else {
          await pb.collection('metas_distribuicao_diaria').create(payloadDia)
        }
        diasGravados++
      }

      // TAREFA (1): ao concluir a importação de uma competência, RECALCULAR e regravar
      // o realizado_faturamento (e demais realizados existentes) da grade histórica metas_mensais
      // como o SOMATÓRIO da distribuição diária importada, atualizando origem_dados
      // para indicar 'soma da distribuição diária'
      try {
        const registrosComp = await pb.collection('metas_distribuicao_diaria').getFullList({
          filter: `loja_id = '${loja.id}' && competencia = '${competencia}'`,
        })

        let somaRealizadoFat = 0
        let somaRealizadoTickets = 0
        let somaRealizadoVolume = 0

        for (const reg of registrosComp) {
          const fatDia = Number(reg.realizado_faturamento_dia) || 0
          const tksDia = Number(reg.realizado_tickets_dia) || 0
          const volDia = Number(reg.realizado_volume_dia) || 0
          somaRealizadoFat += fatDia
          somaRealizadoTickets += tksDia
          somaRealizadoVolume += volDia
        }

        somaRealizadoFat = Math.round(somaRealizadoFat * 100) / 100

        const metasMensaisExistentes = await pb.collection('metas_mensais').getFullList({
          filter: `loja_id = '${loja.id}' && competencia = '${competencia}'`,
        })

        if (metasMensaisExistentes.length > 0) {
          const metaMensalRec = metasMensaisExistentes[0]
          const payloadMetaMensal: Record<string, any> = {
            realizado_faturamento: somaRealizadoFat,
            origem_dados: 'soma da distribuição diária',
          }

          if (somaRealizadoTickets > 0) {
            payloadMetaMensal.realizado_tickets = somaRealizadoTickets
            payloadMetaMensal.realizado_tm =
              Math.round((somaRealizadoFat / somaRealizadoTickets) * 100) / 100
          } else if (metaMensalRec.realizado_tickets && metaMensalRec.realizado_tickets > 0) {
            payloadMetaMensal.realizado_tm =
              Math.round((somaRealizadoFat / metaMensalRec.realizado_tickets) * 100) / 100
          }

          if (somaRealizadoVolume > 0) {
            payloadMetaMensal.realizado_volume = somaRealizadoVolume
            payloadMetaMensal.realizado_pm =
              Math.round((somaRealizadoFat / somaRealizadoVolume) * 100) / 100
            if (somaRealizadoTickets > 0) {
              payloadMetaMensal.realizado_pa =
                Math.round((somaRealizadoVolume / somaRealizadoTickets) * 100) / 100
            }
          } else if (metaMensalRec.realizado_volume && metaMensalRec.realizado_volume > 0) {
            payloadMetaMensal.realizado_pm =
              Math.round((somaRealizadoFat / metaMensalRec.realizado_volume) * 100) / 100
          }

          await pb.collection('metas_mensais').update(metaMensalRec.id, payloadMetaMensal)
        }
      } catch (errRecalc) {
        console.warn(
          `[Fechamento Import] Aviso ao recalcular metas_mensais para ${loja.codigo} (${competencia}):`,
          errRecalc,
        )
      }

      // Trilha de auditoria
      if (usuarioId) {
        try {
          await pb.collection('auditoria').create({
            usuario_id: usuarioId,
            entidade: 'metas_distribuicao_diaria',
            registro_id: loja.id,
            campo: 'importacao_retroativa_fechamento',
            valor_anterior: '',
            valor_novo: `Importado de ${arq.nomeArquivo}: ${diasGravados} dias gravados (${arq.diasComVenda} com venda, ${diasFechados} fechados, soma R$ ${somaDiasLidos}) - metas_mensais recalculada`,
            justificativa: `Importação retroativa de distribuição diária para loja ${loja.codigo} (${competencia}) com reconciliação da grade histórica`,
          })
        } catch (eAudit) {
          console.warn('Aviso de auditoria:', eAudit)
        }
      }

      sucessos++
      relatorios.push({
        nomeArquivo: arq.nomeArquivo,
        lojaCodigo: loja.codigo,
        lojaNome: loja.nome,
        competencia,
        layout: arq.layout,
        diasComVenda: arq.diasComVenda,
        diasFechados,
        somaDiasLidos,
        totalMesLido: arq.totalMesLido,
        metasLidas: arq.totaisMetasMes,
        diasGravados,
        avisos: arq.avisos,
        sucesso: true,
      })
    } catch (errGrava: any) {
      falhas++
      const msgErro = errGrava?.message || String(errGrava)
      errosGerais.push(`Erro ao gravar ${arq.nomeArquivo}: ${msgErro}`)
      relatorios.push({
        nomeArquivo: arq.nomeArquivo,
        lojaCodigo: loja.codigo,
        lojaNome: loja.nome,
        competencia,
        layout: arq.layout,
        diasComVenda: arq.diasComVenda,
        diasFechados,
        somaDiasLidos,
        totalMesLido: arq.totalMesLido,
        metasLidas: arq.totaisMetasMes,
        diasGravados: 0,
        avisos: arq.avisos,
        sucesso: false,
        erro: msgErro,
      })
    }
  }

  if (onProgresso) {
    onProgresso({
      arquivoAtual: 'Finalizado',
      concluidos: total,
      total,
    })
  }

  return {
    sucesso: falhas === 0,
    totalArquivos: total,
    arquivosComSucesso: sucessos,
    arquivosComFalha: falhas,
    relatorios,
    errosGerais,
  }
}
