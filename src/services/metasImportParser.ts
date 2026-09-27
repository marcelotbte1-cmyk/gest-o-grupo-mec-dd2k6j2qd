import * as XLSX from 'xlsx'
import type { CodigoModeloOperacao, Loja, MetaMensal, MetaModeloOperacao } from '@/types'

export interface LinhaMetaImportada {
  idTemp: string
  lojaId?: string
  lojaCodigo?: string
  lojaNome?: string
  abaOrigem: string
  ano: number
  mes: number
  competencia: string // 'YYYY-MM'
  mesNome: string

  // Metas
  meta_1?: number
  meta_2?: number
  meta_3?: number
  meta_mec?: number
  meta_cacau?: number
  meta_tickets?: number
  meta_tm?: number
  meta_volume?: number
  meta_pm?: number
  meta_pa?: number

  // Realizados
  realizado_faturamento?: number
  realizado_tickets?: number
  realizado_tm?: number
  realizado_desconto_valor?: number
  realizado_desconto_percentual?: number
  realizado_volume?: number
  realizado_pm?: number
  realizado_pa?: number

  // Status de validação da linha
  statusValido: boolean
  erros: string[]
  avisos: string[]
  valoresOriginais: Record<string, any>
}

export interface BlocoAnualPlanilhaMeta {
  anoDetectado?: number
  headerRowIndex: number
  colunas: string[]
  linhasBrutas: Record<string, any>[]
}

export interface AbaPlanilhaMeta {
  nome: string
  colunas: string[]
  linhasBrutas: Record<string, any>[]
  lojaDetectada?: Loja
  headerRowIndex: number
  blocos?: BlocoAnualPlanilhaMeta[]
}

export interface ConsolidadoPorLoja {
  loja: Loja
  abaNome: string
  linhas: LinhaMetaImportada[]
  linhasValidasCount: number
  linhasComErroCount: number
  competencias: string[] // ex: ['2023-01', '2023-02'...]
  anosDetectados: number[]
  totalFaturamentoRealizado: number
  totalMeta1: number
  modeloOperacao: CodigoModeloOperacao | string
  outliersDetectados?: { competencia: string; motivo: string; valor: number }[]
}

export interface ResultadoParsePlanilhaMetas {
  abas: AbaPlanilhaMeta[]
  linhasMapeadas: LinhaMetaImportada[]
  colunasDetectadas: string[]
  linhasValidasCount: number
  linhasComErroCount: number
  consolidadoLojas: ConsolidadoPorLoja[]
  abasSemLoja: string[]
}

const MESES_NOMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const MESES_ABREV: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  fev: 2,
  fevereiro: 2,
  mar: 3,
  marco: 3,
  março: 3,
  abr: 4,
  abril: 4,
  mai: 5,
  maio: 5,
  jun: 6,
  junho: 6,
  jul: 7,
  julho: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  setembro: 9,
  out: 10,
  outubro: 10,
  nov: 11,
  novembro: 11,
  dez: 12,
  dezembro: 12,
}

/**
 * Converte valor numérico em moeda/número pt-BR para number
 * Trata R$, %, pontos de milhar, vírgulas, parênteses negativos (123)
 */
/**
 * Arredonda números para eliminar artefatos de ponto flutuante do JS / IEEE 754
 * Ex.: 184999.99997 -> 185000, 194249.9999685 -> 194250, 200000.00002 -> 200000
 */
export function arredondarPrecisao(valor: number, casasDecimais: number = 2): number {
  if (!valor || isNaN(valor)) return 0

  // Se a diferença para o inteiro mais próximo for ínfima (< 0.0005), ajusta para o inteiro
  const maisProximo = Math.round(valor)
  if (Math.abs(valor - maisProximo) < 0.0005) {
    return maisProximo
  }

  // Arredondamento padrão para N casas decimais
  const fator = Math.pow(10, casasDecimais)
  return Math.round((valor + Number.EPSILON) * fator) / fator
}

/**
 * Converte valor numérico em moeda/número pt-BR para number
 * Trata R$, %, pontos de milhar, vírgulas, parênteses negativos (123)
 * e aplica arredondamento de precisão para evitar ruídos de ponto flutuante
 */
export function parseNumeroBR(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : arredondarPrecisao(val, 4)
  }

  const s = String(val).trim()
  if (!s || s === '-' || s === '—' || s === 'N/A' || s === 'n/a') return 0

  // Tratamento de formato negativo entre parênteses: (1.234,50) -> -1234.50
  const isParenthesesNegative = /^\((.*)\)$/.test(s)
  let clean = isParenthesesNegative ? s.replace(/^\((.*)\)$/, '$1').trim() : s

  // Se já for formato puro '1234.56' ou '-1234.56'
  if (/^-?\d+(\.\d+)?$/.test(clean)) {
    const n = parseFloat(clean)
    const valFinal = isParenthesesNegative ? -Math.abs(n) : n
    return arredondarPrecisao(valFinal, 4)
  }

  // Remove R$, espaços, símbolos de porcentagem
  let limpo = clean.replace(/[R$\s%]/g, '')

  // Troca ponto separador de milhar por nada, e vírgula por ponto
  if (limpo.includes(',') && limpo.includes('.')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.')
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.')
  }

  const num = parseFloat(limpo)
  if (isNaN(num)) return 0
  const res = isParenthesesNegative ? -Math.abs(num) : num
  return arredondarPrecisao(res, 4)
}

/**
 * Converte texto ou valor serial para objeto { ano, mes }
 */
export function extrairAnoDeTextoOuCelula(val: any): number | null {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number') {
    if (val >= 2020 && val <= 2035 && Number.isInteger(val)) return val
    if (val >= 20 && val <= 35 && Number.isInteger(val)) return 2000 + val
    return null
  }
  const s = String(val).trim()
  if (!s) return null

  // 1. Número de 4 dígitos isolado ou com delimitadores: "2022", "Ano 2023", "2024 - Metas", "Exercício 2025"
  const m4 = s.match(/(?:^|[^\d])(202[0-9]|203[0-5])(?:[^\d]|$)/)
  if (m4) {
    const a = parseInt(m4[1], 10)
    if (a >= 2020 && a <= 2035) return a
  }

  // 2. Formato tipo "2023 Jan", "2024/Dez", "2025-Mar"
  const mAnoMes = s.match(/^(202[0-9]|203[0-5])[\s/._-]+[a-zçãé]+/i)
  if (mAnoMes) {
    const a = parseInt(mAnoMes[1], 10)
    if (a >= 2020 && a <= 2035) return a
  }

  // 3. Formato tipo "Jan/22", "Jan-23", "Dez/24", "Jan/25", "Jan/26"
  const mMesAno2 = s.match(/^[a-zçãé]+[\s/._-]+(2[0-9]|3[0-5])$/i)
  if (mMesAno2) {
    return 2000 + parseInt(mMesAno2[1], 10)
  }

  return null
}
export function parseMesAno(
  val: any,
  anoPadrao?: number | null,
): { ano: number; mes: number } | null {
  if (val === null || val === undefined || val === '') return null

  // Se for objeto Date JS
  if (val instanceof Date && !isNaN(val.getTime())) {
    return { ano: val.getUTCFullYear(), mes: val.getUTCMonth() + 1 }
  }

  // Se for número serial de data do Excel
  if (typeof val === 'number') {
    // Número inteiro 1 a 12
    if (val >= 1 && val <= 12 && Number.isInteger(val)) {
      return { ano: anoPadrao && anoPadrao >= 2000 ? anoPadrao : 0, mes: val }
    }
    // Serial date
    const dataJs = new Date(Math.round((val - 25569) * 86400 * 1000))
    if (!isNaN(dataJs.getTime()) && dataJs.getUTCFullYear() >= 2000) {
      return { ano: dataJs.getUTCFullYear(), mes: dataJs.getUTCMonth() + 1 }
    }
  }

  const s = String(val).trim().toLowerCase()
  if (
    !s ||
    s === 'total' ||
    s === 'total geral' ||
    s === 'soma' ||
    s === 'média' ||
    s === 'media'
  ) {
    return null
  }

  // Formato ISO YYYY-MM ou YYYY-MM-DD
  const matchIso = s.match(/^(\d{4})[-/](\d{1,2})/)
  if (matchIso) {
    const a = parseInt(matchIso[1], 10)
    const m = parseInt(matchIso[2], 10)
    if (a >= 2000 && a <= 2100 && m >= 1 && m <= 12) {
      return { ano: a, mes: m }
    }
  }

  // Formato MM/YYYY ou MM-YYYY
  const matchMmYyyy = s.match(/^(\d{1,2})[-/](\d{4})/)
  if (matchMmYyyy) {
    const m = parseInt(matchMmYyyy[1], 10)
    const a = parseInt(matchMmYyyy[2], 10)
    if (a >= 2000 && a <= 2100 && m >= 1 && m <= 12) {
      return { ano: a, mes: m }
    }
  }

  // Formato MM/YY ou MM-YY (ex: 01/24)
  const matchMmYy = s.match(/^(\d{1,2})[-/](\d{2})$/)
  if (matchMmYy) {
    const m = parseInt(matchMmYy[1], 10)
    const yy = parseInt(matchMmYy[2], 10)
    if (m >= 1 && m <= 12) {
      return { ano: 2000 + yy, mes: m }
    }
  }

  // Formato texto "Jan/2024", "Janeiro 2024", "Jan/24", "Jan-24", "Jan/23", "2024/Jan" ou "2024-Jan"
  // Caso 1: Mês antes e Ano depois (ex: Jan/2024, Janeiro 2023, Fev/25)
  const matchTextoAno = s.match(/^([a-zçãé]+)[\s/._-]*(\d{2,4})?/)
  if (matchTextoAno) {
    const nomeMes = matchTextoAno[1]
    const anoStr = matchTextoAno[2]
    const mesNum = MESES_ABREV[nomeMes]
    if (mesNum) {
      let ano = anoPadrao || 0
      if (anoStr) {
        if (anoStr.length === 2) {
          ano = 2000 + parseInt(anoStr, 10)
        } else if (anoStr.length === 4) {
          ano = parseInt(anoStr, 10)
        }
      }
      return { ano, mes: mesNum }
    }
  }

  // Caso 2: Ano antes e Mês depois (ex: "2023 Jan", "2024/Fev", "2025-Mar")
  const matchAnoTexto = s.match(/^(\d{2,4})[\s/._-]+([a-zçãé]+)/)
  if (matchAnoTexto) {
    const anoStr = matchAnoTexto[1]
    const nomeMes = matchAnoTexto[2]
    const mesNum = MESES_ABREV[nomeMes]
    if (mesNum) {
      let ano = anoPadrao || 0
      if (anoStr.length === 2) {
        ano = 2000 + parseInt(anoStr, 10)
      } else if (anoStr.length === 4) {
        ano = parseInt(anoStr, 10)
      }
      return { ano, mes: mesNum }
    }
  }

  // Apenas número 1 a 12
  const num = parseInt(s, 10)
  if (!isNaN(num) && num >= 1 && num <= 12 && /^\d{1,2}$/.test(s)) {
    if (anoPadrao && anoPadrao >= 2000) {
      return { ano: anoPadrao, mes: num }
    }
    return { ano: 0, mes: num }
  }

  return null
}

/**
 * Reconcilia o nome de uma aba do Excel com a lista de Lojas do sistema
 * Suporta L1..L12, L01..L12, Loja 1, Loja 01, nomes de shopping ou marcas
 */
export function reconciliarAbaComLoja(nomeAba: string, lojas: Loja[]): Loja | undefined {
  if (!nomeAba || !lojas || lojas.length === 0) return undefined

  const norm = nomeAba
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

  // 1. Abas a ignorar com certeza (resumos, consolidados, parametros)
  if (
    norm.includes('resumo') ||
    norm.includes('consolid') ||
    norm.includes('param') ||
    norm.includes('total') ||
    norm.includes('grafic') ||
    norm.includes('dashboard') ||
    norm.includes('indice') ||
    norm.includes('instruco')
  ) {
    return undefined
  }

  // 2. Extrair código direto tipo L1, L01, L10, L12 ou Loja 1, Loja 01
  const matchCodigoAba = norm.match(/^(?:l|loja)\s*0*([1-9]|1[0-2])(?:\b|_|-|\s|$)/i)
  if (matchCodigoAba) {
    const numLoja = parseInt(matchCodigoAba[1], 10)
    const porNum = lojas.find((l) => {
      const dig = (l.codigo || '').replace(/\D/g, '')
      return dig && parseInt(dig, 10) === numLoja
    })
    if (porNum) return porNum
  }

  // 3. Match por número contido em qualquer parte da aba se começar com L ou LOJA
  const matchEmQualquerParte = norm.match(/\b(?:l|loja)\s*0*([1-9]|1[0-2])\b/i)
  if (matchEmQualquerParte) {
    const numLoja = parseInt(matchEmQualquerParte[1], 10)
    const porNum = lojas.find((l) => {
      const dig = (l.codigo || '').replace(/\D/g, '')
      return dig && parseInt(dig, 10) === numLoja
    })
    if (porNum) return porNum
  }

  // 4. Match por código da loja exato (ex: "Loja 01", "RET")
  const porCodigoExato = lojas.find((l) => {
    const c = (l.codigo || '').toLowerCase().trim()
    return c === norm
  })
  if (porCodigoExato) return porCodigoExato

  // 5. Match seguro por nome da loja com restrição de segmento/marca (proibir contaminação cruzada)
  const abaTemCacau = norm.includes('cacau')
  const abaTemHavaianas = norm.includes('havaianas') || norm.includes('hav')
  const abaTemPingo = norm.includes('pingo')
  const abaTemUnder = norm.includes('under')

  const candidatos = lojas.filter((l) => {
    const seg = (l.segmento || '').toLowerCase()
    const n = (l.nome || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()

    // Regra rígida de marca/segmento
    if (abaTemCacau && !seg.includes('cacau') && !n.includes('cacau')) return false
    if (abaTemHavaianas && !seg.includes('havaianas') && !n.includes('havaianas')) return false
    if (abaTemPingo && !seg.includes('doceria') && !n.includes('pingo')) return false
    if (abaTemUnder && !seg.includes('multimarcas') && !n.includes('under')) return false

    return Boolean(n && norm.includes(n))
  })

  if (candidatos.length === 1) return candidatos[0]

  return undefined
}

/**
 * Lê o arquivo ArrayBuffer usando SheetJS com detecção inteligente de cabeçalho
 * Suporta planilhas onde o cabeçalho não está na linha 0 (ex.: título na linha 1 ou 2)
 */
/**
 * Detecta se uma linha da matriz é um cabeçalho de colunas (mês, metas, realizado, tickets, etc.)
 */
function ehLinhaCabecalho(row: any[]): boolean {
  if (!Array.isArray(row)) return false
  const rowStr = row.map((cell) =>
    String(cell || '')
      .trim()
      .toLowerCase(),
  )

  // 1. Linha com mês ou competência explícita
  const temMes = rowStr.some(
    (c) =>
      /^(mês|mes|competencia|competência|periodo|período|data|mes\/ano)$/i.test(c) ||
      /^(mês|mes|competência|competencia)\b/i.test(c),
  )

  // 2. Linha com termos de cabeçalho (metas, realizados, fat, tickets, pm, pa, volume, pin, etc.)
  const temMetaOuFat = rowStr.some(
    (c) =>
      /\bmeta\b|\bmetas\b/i.test(c) ||
      /\brealizado\b|\breal\b/i.test(c) ||
      /\bfaturamento\b|\bfat\b/i.test(c) ||
      /\bticket\b|\btickets\b|\btm\b/i.test(c) ||
      /\bvolume\b|\bpin\b|\bpeças\b|\bpecas\b/i.test(c) ||
      /\bpm\b|\bp\/a\b|\bpa\b/i.test(c) ||
      /\bdesconto\b|\bdesc\b/i.test(c),
  )

  // Linha indicativa de título de ano isolado (com poucos elementos e sem cabeçalhos de colunas tipo mês) NÃO deve ser tratada como cabeçalho de colunas de dados
  const ehTituloAnoIsolado =
    rowStr.some((c) => extrairAnoDeTextoOuCelula(c) !== null) &&
    rowStr.filter((c) => c.length > 0).length <= 4 &&
    !temMes

  if (ehTituloAnoIsolado) return false

  return temMes || (temMetaOuFat && rowStr.filter((c) => c.length > 0).length >= 2)
}

/**
 * Normaliza os nomes de colunas mesclando a linha de subcabeçalho com linha pai ou tratando nomes duplicados
 */
function comporNomesColunas(linhaSuperior: any[] | null, linhaCabecalho: any[]): string[] {
  const colunas: string[] = []
  const contagemNomes: Record<string, number> = {}

  // Forward-fill na linha superior para propagar valores de células mescladas
  // Ex: B1="Metas", C1="", D1="", E1="", F1="Realizado", G1="", H1=""
  // Resulta em: B1="Metas", C1="Metas", D1="Metas", E1="Metas", F1="Realizado", G1="Realizado", H1="Realizado"
  const linhaSuperiorPreenchida: string[] = []
  if (linhaSuperior && Array.isArray(linhaSuperior)) {
    let ultimoPrefixo = ''
    for (let c = 0; c < linhaCabecalho.length; c++) {
      const celSup = String(linhaSuperior[c] || '').trim()
      // Se for ano isolado (ex: "2022", "Metas 2025"), não propaga como prefixo de subcolunas
      if (celSup && !/^(?:metas?\s*)?202[0-9]$/i.test(celSup)) {
        ultimoPrefixo = celSup
      } else if (celSup && /^(?:metas?\s*)?202[0-9]$/i.test(celSup)) {
        ultimoPrefixo = ''
      }
      linhaSuperiorPreenchida.push(celSup || ultimoPrefixo)
    }
  }

  for (let c = 0; c < linhaCabecalho.length; c++) {
    const celulaCab = String(linhaCabecalho[c] || '').trim()
    const celulaSup = linhaSuperiorPreenchida[c] ? String(linhaSuperiorPreenchida[c]).trim() : ''

    let nome = celulaCab
    // Se a célula superior tem informação relevante que não é o ano (ex: "Realizado", "Meta", "Metas", "Volume") e a inferior é genérica
    if (celulaSup && celulaSup !== celulaCab && !/^\d{4}$/.test(celulaSup)) {
      if (!celulaCab) {
        nome = celulaSup
      } else if (
        !celulaCab.toLowerCase().includes(celulaSup.toLowerCase()) &&
        !celulaSup.toLowerCase().includes(celulaCab.toLowerCase())
      ) {
        nome = `${celulaSup} ${celulaCab}`
      }
    }

    if (!nome) {
      nome = `__COLUNA_${c}__`
    }

    // Desambiguação de nomes de coluna duplicados (ex: dois "Volume", dois "R$")
    if (contagemNomes[nome] !== undefined) {
      contagemNomes[nome]++
      nome = `${nome}_${contagemNomes[nome]}`
    } else {
      contagemNomes[nome] = 0
    }

    colunas.push(nome)
  }

  return colunas
}

/**
 * Lê o arquivo ArrayBuffer usando SheetJS com detecção inteligente de cabeçalhos
 * e suporte nativo a BLOCOS ANUAIS EMPILHADOS VERTICALMENTE (2022 a 2026) e células mescladas
 */
export function lerWorkbookMetas(buffer: ArrayBuffer, lojas: Loja[] = []): AbaPlanilhaMeta[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const abas: AbaPlanilhaMeta[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws || !ws['!ref']) continue

    // Converte a folha como matriz bidimensional 2D (linhas x colunas)
    const matriz = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
    if (!matriz || matriz.length === 0) continue

    // 1. Identificar todas as linhas que contêm ano isolado, cabeçalho de colunas ou divisor de ano
    // Na planilha real, podemos ter:
    // - Linha 0: "2022" ou "METAS 2022"
    // - Linha 1: "Mês", "Meta 1", "Meta 2", "Fat Realizado"...
    // - Linhas 2-13: Janeiro a Dezembro
    // - Linha 14: "Total"
    // - Linha 15: "2023" ou vazia
    // - Linha 16: "Mês", "Meta 1"... ou direto os meses de 2023 se o cabeçalho não for repetido!

    // Mapeamos posições onde um novo ano começa
    const marcosSecao: { rowIndex: number; ano: number | null; ehCabecalho: boolean }[] = []

    for (let i = 0; i < matriz.length; i++) {
      const row = matriz[i]
      if (!Array.isArray(row)) continue

      const rowStr = row.map((cell) => String(cell || '').trim())
      const cNaoVazias = rowStr.filter((c) => c.length > 0)
      if (cNaoVazias.length === 0) continue

      // Verificar se a linha contém um ano de 2020 a 2035 isolado (ex: célula A1 = 2022 ou "Metas 2022")
      let anoLinha: number | null = null
      for (const cell of row) {
        const a = extrairAnoDeTextoOuCelula(cell)
        if (a) {
          anoLinha = a
          break
        }
      }

      const ehCab = ehLinhaCabecalho(row)

      // Se é cabeçalho de colunas ou se tem poucos elementos e um deles é ano isolado
      if (ehCab || (anoLinha && cNaoVazias.length <= 4)) {
        marcosSecao.push({
          rowIndex: i,
          ano: anoLinha,
          ehCabecalho: ehCab,
        })
      }
    }

    // Se nenhum marco foi detectado, usa a primeira linha não vazia
    if (marcosSecao.length === 0) {
      for (let i = 0; i < matriz.length; i++) {
        const row = matriz[i]
        if (Array.isArray(row) && row.some((c) => String(c).trim() !== '')) {
          marcosSecao.push({ rowIndex: i, ano: null, ehCabecalho: true })
          break
        }
      }
    }

    if (marcosSecao.length === 0) continue

    // 2. Agrupar os marcos em blocos anuais
    // Um bloco anual começa ou por uma linha de título com ano ou por uma linha de cabeçalho
    const blocos: BlocoAnualPlanilhaMeta[] = []
    const todasLinhasBrutasDaAba: Record<string, any>[] = []
    let colunasGerais: string[] = []
    let colunasAtuaisCache: string[] = []

    // Varredura linear inteligente linha por linha da folha
    let anoAtual: number | null = null
    let linhaCabecalhoAtual: any[] | null = null
    let linhaSuperiorAtual: any[] | null = null
    let colunasBlocoAtual: string[] = []
    let linhasBlocoAtual: Record<string, any>[] = []
    let headerRowIndexAtual = 0

    const fecharBlocoAtual = () => {
      if (linhasBlocoAtual.length > 0) {
        blocos.push({
          anoDetectado: anoAtual || undefined,
          headerRowIndex: headerRowIndexAtual,
          colunas: colunasBlocoAtual.filter((c) => !c.startsWith('__COLUNA_')),
          linhasBrutas: [...linhasBlocoAtual],
        })
        linhasBlocoAtual = []
      }
    }

    for (let r = 0; r < matriz.length; r++) {
      const row = matriz[r]
      if (!Array.isArray(row)) continue
      const cNaoVazias = row.map((c) => String(c || '').trim()).filter((c) => c.length > 0)
      if (cNaoVazias.length === 0) continue

      // Verificar se esta linha é um título de ano isolado (ex: "2022", "Metas 2023", "Ano 2024")
      let anoNaLinha: number | null = null
      for (const cell of row) {
        const a = extrairAnoDeTextoOuCelula(cell)
        if (a) {
          anoNaLinha = a
          break
        }
      }

      // Linha indicativa de ano/bloco (ex: "2022", "Realizado 2022", "Faturamento 2023", "Histórico 2024", "Metas 2025")
      // Removemos o veto a faturamento/realizado/ticket para não descartar blocos históricos
      const ehCab = ehLinhaCabecalho(row)
      const ehApenasAno = Boolean(anoNaLinha && cNaoVazias.length <= 4 && !ehCab)

      if (ehApenasAno) {
        // Novo ano começando! Fecha o bloco anterior se tiver linhas
        fecharBlocoAtual()
        anoAtual = anoNaLinha
        linhaSuperiorAtual = row
        continue
      }

      if (ehCab) {
        // Nova linha de cabeçalho
        // Se ela trouxer um ano nela mesma ou na linha anterior
        if (anoNaLinha && !anoAtual) {
          anoAtual = anoNaLinha
        } else if (r > 0 && !anoAtual) {
          const rowAnt = matriz[r - 1]
          if (Array.isArray(rowAnt)) {
            for (const c of rowAnt) {
              const a = extrairAnoDeTextoOuCelula(c)
              if (a) {
                anoAtual = a
                break
              }
            }
          }
        }

        // Se o cabeçalho mudou ou se já tínhamos um bloco rodando com outro cabeçalho
        if (linhasBlocoAtual.length > 0) {
          fecharBlocoAtual()
        }

        headerRowIndexAtual = r
        linhaCabecalhoAtual = row
        linhaSuperiorAtual = r > 0 ? matriz[r - 1] : null
        colunasBlocoAtual = comporNomesColunas(linhaSuperiorAtual, linhaCabecalhoAtual)
        colunasAtuaisCache = colunasBlocoAtual

        if (colunasGerais.length === 0) {
          colunasGerais = colunasBlocoAtual.filter((c) => !c.startsWith('__COLUNA_'))
        } else {
          colunasGerais = Array.from(
            new Set([
              ...colunasGerais,
              ...colunasBlocoAtual.filter((c) => !c.startsWith('__COLUNA_')),
            ]),
          )
        }
        continue
      }

      // Se chegamos aqui, é uma linha de DADOS
      // Se ainda não temos cabeçalho definido para este bloco, tenta usar o último cache de colunas ou compor um padrão
      if (colunasBlocoAtual.length === 0) {
        if (colunasAtuaisCache.length > 0) {
          colunasBlocoAtual = colunasAtuaisCache
        } else {
          colunasBlocoAtual = comporNomesColunas(null, row)
        }
      }

      // Verificar se a primeira célula é um mês ou uma competência ou número de 1 a 12
      const primeiraCel = String(row[0] || '')
        .trim()
        .toLowerCase()
      const ehTotalLinha = row.some((c) => {
        const s = String(c || '')
          .trim()
          .toLowerCase()
        return (
          s === 'total' ||
          s === 'total geral' ||
          s === 'soma' ||
          s === 'média' ||
          s === 'media' ||
          s.startsWith('total ')
        )
      })

      if (ehTotalLinha) {
        // Linhas de total marcam o encerramento do ano/bloco corrente
        fecharBlocoAtual()
        // Resetamos o anoAtual para forçar a detecção do próximo ano no próximo bloco
        anoAtual = null
        continue
      }

      // Verificar se na própria linha de dados há indicação de competência com ano (ex: "Jan/22", "2022-01")
      for (const cell of row) {
        const a = extrairAnoDeTextoOuCelula(cell)
        if (a) {
          // Se ainda não tínhamos ano do bloco ou se este ano é divergente
          if (!anoAtual) {
            anoAtual = a
          }
          break
        }
      }

      const obj: Record<string, any> = {}
      colunasBlocoAtual.forEach((colName, colIdx) => {
        if (!colName.startsWith('__COLUNA_')) {
          obj[colName] = row[colIdx] !== undefined ? row[colIdx] : ''
        }
      })

      if (anoAtual) {
        obj.__ANO_BLOCO__ = anoAtual
      }

      linhasBlocoAtual.push(obj)
      todasLinhasBrutasDaAba.push(obj)
    }

    // Fecha o último bloco pendente
    fecharBlocoAtual()

    if (todasLinhasBrutasDaAba.length === 0) continue

    const lojaDetectada = reconciliarAbaComLoja(sheetName, lojas)

    abas.push({
      nome: sheetName,
      colunas: colunasGerais,
      linhasBrutas: todasLinhasBrutasDaAba,
      lojaDetectada,
      headerRowIndex: marcosSecao[0]?.rowIndex ?? 0,
      blocos,
    })
  }

  return abas
}

/**
 * Mapeamento sugerido inteligente de colunas da planilha para campos de MetaMensal
 * IMPORTANTE: Nunca mapeia colunas de "%" vs ano anterior ou variações para campos de valor absoluto!
 */
export function autoMapearColunas(
  colunas: string[],
  modeloCodigo: CodigoModeloOperacao | string,
): Record<string, string> {
  const mapeamento: Record<string, string> = {}

  for (const col of colunas) {
    const c = col.trim().toLowerCase()

    // Regra de segurança: Se for coluna de variação/crescimento vs ano anterior ou atingimento %, NÃO mapear para metas ou realizados
    const ehPercentualVariacao =
      c.includes('%') &&
      (c.includes('ano') ||
        c.includes('ant') ||
        c.includes('cresc') ||
        c.includes('ating') ||
        c.includes('var') ||
        c.includes('evol'))

    if (ehPercentualVariacao) {
      continue
    }

    // 1. Competência / Mês / Ano
    if (/^(mês|mes|competencia|competência|periodo|período|data|mes\/ano)/i.test(c)) {
      if (!mapeamento.competencia) mapeamento.competencia = col
    } else if (/^(ano)/i.test(c) && !c.includes('anterior')) {
      if (!mapeamento.ano) mapeamento.ano = col
    }
    // 2. Metas (M1, M2, M3, MEC, Cacau)
    // ATENÇÃO: Diferenciar rigidamente Meta 3 de Realizado! Meta 3 NÃO pode ser mapeada para realizado
    // Na Under Down e Havaianas os cabeçalhos podem ser mesclados como:
    // "Meta 1", "Meta1", "M1", "Meta R$ 1", "Meta (1)", "Meta 01", "Meta Fat 1", "Planejado 1", "M 1", "M 2", "M 3"
    // Ou nas Havaianas: "Meta", "M1 (R$)", "Objetivo", "Faturamento Meta", etc.
    else if (
      /(meta\s*(?:r\$|fat)?\s*0?1\b|\bm1\b|\bm\s*1\b|meta_1|planejado\s*1|meta\s*i\b)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('realiz') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('pin') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa')
    ) {
      if (!mapeamento.meta_1) mapeamento.meta_1 = col
    } else if (
      /(meta\s*(?:r\$|fat)?\s*0?2\b|\bm2\b|\bm\s*2\b|meta_2|planejado\s*2|meta\s*ii\b)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('realiz') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('pin') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa')
    ) {
      if (!mapeamento.meta_2) mapeamento.meta_2 = col
    } else if (
      /(meta\s*(?:r\$|fat)?\s*0?3\b|\bm3\b|\bm\s*3\b|meta_3|planejado\s*3|meta\s*iii\b)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('realiz') &&
      !c.includes('fat.*real') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('pin') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa')
    ) {
      if (!mapeamento.meta_3) mapeamento.meta_3 = col
    } else if (
      /^(meta|planejado|previs[aã]o|or[cç]ado|meta\s*faturamento|meta\s*total|meta\s*faturam|objetivo)$/i.test(
        c,
      ) &&
      !c.includes('%') &&
      !c.includes('realiz') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('pin') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa')
    ) {
      if (!mapeamento.meta_1) mapeamento.meta_1 = col
    } else if (
      // Para Havaianas / marcas específicas: se a coluna contiver "meta" e indicador de moeda/faturamento ("meta r$", "metas r$", "meta fat", "meta faturamento")
      // ou apenas "meta" / "metas" sem ser ticket/pm/pa/pin/volume
      (/\bmetas?\s*(?:r\$|fat)/i.test(c) || /\bmeta\b/i.test(c)) &&
      !c.includes('%') &&
      !c.includes('realiz') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('pin') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa') &&
      !c.includes('desconto') &&
      !c.includes('desc')
    ) {
      if (!mapeamento.meta_1) mapeamento.meta_1 = col
    } else if (/(meta\s*mec|\bmec\b)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.meta_mec) mapeamento.meta_mec = col
    } else if (/(meta\s*cacau|\bcacau\b)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.meta_cacau) mapeamento.meta_cacau = col
    }
    // 3. Faturamento Realizado / Venda Realizada / Realizado
    // ATENÇÃO: NUNCA classificar como realizado_faturamento se o cabeçalho contiver "meta" (ex: "Meta Fat 1", "Meta R$")
    else if (
      !c.includes('meta') &&
      !c.includes('planejado') &&
      !c.includes('previs') &&
      !c.includes('objetivo') &&
      !c.includes('m1') &&
      !c.includes('m2') &&
      !c.includes('m3') &&
      !c.includes('%') &&
      !c.includes('anterior') &&
      !c.includes('ant') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('desc') &&
      !c.includes('pec') &&
      !c.includes('peç') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa') &&
      !c.includes('pin') &&
      (/(realizado.*fat|fat.*realizado|fat.*liq|faturamento.*real|venda\s*realizada|fat\s*r\$|venda\s*bruta|fat\s*bruto|\brealizado\b|\breal\b)/i.test(
        c,
      ) ||
        /(faturamento|fat\b|venda\b)/i.test(c))
    ) {
      if (!mapeamento.realizado_faturamento) mapeamento.realizado_faturamento = col
    }
    // 4. Tickets
    else if (/(meta.*ticket|meta.*tiquete)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.meta_tickets) mapeamento.meta_tickets = col
    } else if (
      /(qtd.*ticket|quantidade.*ticket|tíquetes|tickets|ticket\s*total)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('médio') &&
      !c.includes('medio')
    ) {
      if (!mapeamento.realizado_tickets) mapeamento.realizado_tickets = col
    }
    // 5. Descontos (% e Valor R$) - Testar antes de TM para evitar falsos positivos
    // Suporta: % Desconto, Desconto %, % Desc, Perc Desc, Desconto R$, Desc R$, etc.
    // Também se a coluna for em fração decimal na planilha (0.012 -> 1.2%)
    else if (
      /(desconto.*%|%\s*desconto|perc.*desc|desc.*%|%\s*desc)/i.test(c) ||
      (c.includes('%') && (c.includes('desc') || c.includes('desconto')))
    ) {
      if (!mapeamento.realizado_desconto_percentual) mapeamento.realizado_desconto_percentual = col
    } else if (/(desconto|desc)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.realizado_desconto_valor) mapeamento.realizado_desconto_valor = col
    }
    // 6. Ticket Médio (TM)
    // Na Under Down e outras abas, TM Realizado pode vir como: TM, TM Real, Ticket Medio, Ticket Médio, TM (R$)
    else if (
      /(ticket\s*m[eé]dio|ticket\s*medio|\btm\b)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('desc')
    ) {
      if (c.includes('meta')) {
        if (!mapeamento.meta_tm) mapeamento.meta_tm = col
      } else {
        if (!mapeamento.realizado_tm) mapeamento.realizado_tm = col
      }
    }
    // 7. Volume de Peças (Havaianas / Under Down / Geral)
    // Suporta 'pin', 'volume pin', 'vol pin', 'volume', 'peças', 'pares', 'qtd peças', 'pin realizado', 'meta pin', 'meta volume', etc.
    else if (
      /(volume|pin\b|peças|pecas|pares|qtd\s*(pe[cç]as|pares))/i.test(c) &&
      !c.includes('%') &&
      !c.includes('pm') &&
      !c.includes('pa')
    ) {
      if (c.includes('meta') || c.includes('plan') || c.includes('objetivo')) {
        if (!mapeamento.meta_volume) mapeamento.meta_volume = col
      } else {
        // Se já tiver mapeamento de volume mas a nova for explicitamente 'pin' (específica Havaianas)
        if (!mapeamento.realizado_volume || c.includes('pin')) {
          mapeamento.realizado_volume = col
        }
      }
    }
    // 8. Preço Médio (PM) (Havaianas)
    else if (/(pm\b|pre[cç]o\s*m[eé]dio|preco\s*medio)/i.test(c) && !c.includes('%')) {
      if (c.includes('meta') || c.includes('plan') || c.includes('objetivo')) {
        if (!mapeamento.meta_pm) mapeamento.meta_pm = col
      } else {
        if (!mapeamento.realizado_pm) mapeamento.realizado_pm = col
      }
    }
    // 9. P/A - Peças por Atendimento (Havaianas)
    else if (/(p\/a|\bpa\b|pe[cç]as\s*por\s*atendimento)/i.test(c) && !c.includes('%')) {
      if (c.includes('meta') || c.includes('plan') || c.includes('objetivo')) {
        if (!mapeamento.meta_pa) mapeamento.meta_pa = col
      } else {
        if (!mapeamento.realizado_pa) mapeamento.realizado_pa = col
      }
    }
  }

  return mapeamento
}

/**
 * Processa as linhas brutas mapeando para o formato LinhaMetaImportada com validação resiliente
 */
export function processarLinhasMapeadas(
  linhasBrutas: Record<string, any>[],
  mapeamento: Record<string, string>,
  anoPadrao: number,
  loja?: Loja,
  abaOrigem = '',
): LinhaMetaImportada[] {
  const resultado: LinhaMetaImportada[] = []

  let index = 0
  for (const raw of linhasBrutas) {
    index++
    const erros: string[] = []
    const avisos: string[] = []

    // 1. Descobrir ano e mês
    // Prioridade de Ano:
    // A) Ano detectado no bloco (__ANO_BLOCO__)
    // B) Ano explícito na coluna de ano mapeada ou presente na linha
    // C) Ano extraído da string da competência (ex: "2023 Jan", "Jan/24", "2024-05")
    // D) Ano padrão passado (apenas se nenhum bloco/ano for detectado)
    let ano = raw.__ANO_BLOCO__ ? Number(raw.__ANO_BLOCO__) : 0
    let mes = 0

    const campoComp = mapeamento.competencia ? raw[mapeamento.competencia] : null
    let campoAno = mapeamento.ano ? raw[mapeamento.ano] : null

    // Se não há mapeamento explícito de coluna 'ano', verificar se existe alguma coluna chamada 'ano' no objeto
    if ((campoAno === null || campoAno === undefined || campoAno === '') && raw) {
      const chaveAno = Object.keys(raw).find(
        (k) => /^ano\b/i.test(k.trim()) && !/ant/i.test(k) && k !== '__ANO_BLOCO__',
      )
      if (chaveAno) {
        campoAno = raw[chaveAno]
      }
    }

    if (campoAno !== null && campoAno !== undefined && campoAno !== '') {
      const a = parseInt(String(campoAno).trim(), 10)
      if (!isNaN(a) && a >= 2000 && a <= 2100) ano = a
    }

    // Verificar se qualquer coluna da linha contém menção a Total, Soma, Média, Acumulado
    const valoresLinhaStr = Object.values(raw).map((v) =>
      String(v || '')
        .trim()
        .toLowerCase(),
    )
    const ehLinhaTotal = valoresLinhaStr.some(
      (v) =>
        v === 'total' ||
        v === 'total geral' ||
        v === 'soma' ||
        v === 'média' ||
        v === 'media' ||
        v.startsWith('total ') ||
        v.startsWith('soma ') ||
        v.startsWith('acumulad') ||
        v.includes('subtotal') ||
        v === 'geral',
    )

    if (ehLinhaTotal) {
      continue
    }

    // Se a linha já trouxe um __ANO_BLOCO__ explicitamente identificado na leitura do bloco da planilha,
    // usamos prioritariamente como base. NUNCA assumir anoPadrao aqui para não contaminar blocos não detectados!
    const anoBase = (raw as any).__ANO_BLOCO__ || ano || null

    if (campoComp !== null && campoComp !== undefined && campoComp !== '') {
      const sComp = String(campoComp).trim().toLowerCase()
      // Se a competência for linha de total, ignorar silenciosamente sem gerar linha inválida de erro
      if (
        sComp.includes('total') ||
        sComp.includes('soma') ||
        sComp.includes('média') ||
        sComp.includes('media') ||
        sComp.includes('acumulad')
      ) {
        continue
      }

      const parsedMesAno = parseMesAno(campoComp, anoBase)
      if (parsedMesAno) {
        // Se a competência trouxe um ano real e explícito no próprio texto da célula (ex: Jan/22, 2023-01),
        // ele é soberano!
        // IMPORTANTE: Se o texto da célula for apenas o nome do mês (ex: "Janeiro", "Jan") sem ano e parsedMesAno.ano for igual ao anoBase,
        // mas anoBase for válido, mantém anoBase.
        ano = parsedMesAno.ano || 0
        mes = parsedMesAno.mes
      }
    } else if (index >= 1 && index <= 12) {
      // Se não tem coluna explícita, pode ser a ordem natural 1..12
      mes = index
      ano = anoBase || 0
    }

    // Se após todas as tentativas o ano ainda não for identificável:
    // REGRA RÍGIDA: Nunca rotular silenciosamente como ano padrão/vigente (ex: 2026)!
    // Marcar como "ano indefinido" com erro visível ao usuário na pré-visualização.
    const anoNaoDetectavel = !ano || ano < 2000
    if (anoNaoDetectavel) {
      ano = 0
      erros.push('Ano indefinido: bloco anual ou competência não identificados na planilha')
    }

    // Se não conseguiu identificar o mês, verificar se os valores de faturamento são zerados (linha em branco no fim da planilha)
    const getVal = (chave: string) => {
      const col = mapeamento[chave]
      return col ? parseNumeroBR(raw[col]) : 0
    }

    const meta_1 = arredondarPrecisao(getVal('meta_1'), 2)
    const meta_2 = arredondarPrecisao(getVal('meta_2'), 2)
    const meta_3 = arredondarPrecisao(getVal('meta_3'), 2)
    const meta_mec = arredondarPrecisao(getVal('meta_mec'), 2)
    const meta_cacau = arredondarPrecisao(getVal('meta_cacau'), 2)
    const meta_tickets = arredondarPrecisao(getVal('meta_tickets'), 0)
    const meta_tm = arredondarPrecisao(getVal('meta_tm'), 2)
    const meta_volume = arredondarPrecisao(getVal('meta_volume'), 0)
    const meta_pm = arredondarPrecisao(getVal('meta_pm'), 2)
    const meta_pa = arredondarPrecisao(getVal('meta_pa'), 2)

    const realizado_faturamento = arredondarPrecisao(getVal('realizado_faturamento'), 2)
    const realizado_tickets = arredondarPrecisao(getVal('realizado_tickets'), 0)
    let realizado_tm = arredondarPrecisao(getVal('realizado_tm'), 2)

    // Se TM veio zerado na coluna mas temos faturamento e tickets
    if (!realizado_tm && realizado_faturamento > 0 && realizado_tickets > 0) {
      realizado_tm = arredondarPrecisao(realizado_faturamento / realizado_tickets, 2)
    }

    const realizado_desconto_valor = arredondarPrecisao(getVal('realizado_desconto_valor'), 2)
    let rawDescPerc = getVal('realizado_desconto_percentual')

    // Se o desconto percentual veio como fração (ex.: 0.024 para 2.4% ou 0.05 para 5%), converter para porcentagem cheia
    if (rawDescPerc > 0 && rawDescPerc < 1) {
      rawDescPerc = rawDescPerc * 100
    }
    let realizado_desconto_percentual = arredondarPrecisao(rawDescPerc, 2)

    if (
      !realizado_desconto_percentual &&
      realizado_desconto_valor > 0 &&
      realizado_faturamento > 0
    ) {
      realizado_desconto_percentual = arredondarPrecisao(
        (realizado_desconto_valor / (realizado_faturamento + realizado_desconto_valor)) * 100,
        2,
      )
    }

    const realizado_volume = arredondarPrecisao(getVal('realizado_volume'), 0)
    let realizado_pm = arredondarPrecisao(getVal('realizado_pm'), 2)
    if (!realizado_pm && realizado_faturamento > 0 && realizado_volume > 0) {
      realizado_pm = arredondarPrecisao(realizado_faturamento / realizado_volume, 2)
    }

    let realizado_pa = arredondarPrecisao(getVal('realizado_pa'), 2)
    if (!realizado_pa && realizado_volume > 0 && realizado_tickets > 0) {
      realizado_pa = arredondarPrecisao(realizado_volume / realizado_tickets, 2)
    }

    const temAlgumDado =
      meta_1 > 0 ||
      meta_2 > 0 ||
      meta_3 > 0 ||
      meta_mec > 0 ||
      meta_cacau > 0 ||
      realizado_faturamento > 0 ||
      realizado_tickets > 0 ||
      realizado_volume > 0

    // Se for uma linha sem mês e sem dado nenhum, apenas pula
    if ((mes < 1 || mes > 12) && !temAlgumDado) {
      continue
    }

    if (mes < 1 || mes > 12) {
      erros.push(`Mês inválido ou não identificado na linha ${index}`)
    }

    // Se ano for menor que 2020 ou maior que 2035, alerta de validação
    if (ano < 2020 || ano > 2035) {
      erros.push(`Ano ${ano} fora do intervalo válido de histórico (2020-2035)`)
    }

    if (!temAlgumDado) {
      avisos.push('Mês com valores zerados (planejamento/realizado vazio)')
    }

    const competencia =
      ano > 0 && mes > 0
        ? `${ano}-${String(mes).padStart(2, '0')}`
        : `ano_indefinido-${String(mes).padStart(2, '0')}`
    const mesNome = mes >= 1 && mes <= 12 ? MESES_NOMES[mes - 1] : `Mês ${mes}`

    resultado.push({
      idTemp: `import_${abaOrigem}_${ano}_${mes}_${Math.random().toString(36).substring(2, 6)}`,
      lojaId: loja?.id,
      lojaCodigo: loja?.codigo,
      lojaNome: loja?.nome,
      abaOrigem,
      ano,
      mes,
      competencia,
      mesNome,
      meta_1,
      meta_2,
      meta_3,
      meta_mec,
      meta_cacau,
      meta_tickets,
      meta_tm,
      meta_volume,
      meta_pm,
      meta_pa,
      realizado_faturamento,
      realizado_tickets,
      realizado_tm,
      realizado_desconto_valor,
      realizado_desconto_percentual,
      realizado_volume,
      realizado_pm,
      realizado_pa,
      statusValido: erros.length === 0,
      erros,
      avisos,
      valoresOriginais: raw,
    })
  }

  return resultado
}

/**
 * Processa TODAS as abas do workbook mapeando automaticamente cada loja detectada
 * Permite a importação global/consolidada em uma única operação
 */
export function processarTodasAbasLojas(
  abas: AbaPlanilhaMeta[],
  lojas: Loja[],
  modelos: MetaModeloOperacao[],
  anoPadrao: number,
): ResultadoParsePlanilhaMetas {
  const consolidadoLojas: ConsolidadoPorLoja[] = []
  const abasSemLoja: string[] = []
  const todasLinhasMapeadas: LinhaMetaImportada[] = []
  let colunasDetectadasGeral: string[] = []

  for (const aba of abas) {
    const loja = aba.lojaDetectada || reconciliarAbaComLoja(aba.nome, lojas)
    if (!loja) {
      abasSemLoja.push(aba.nome)
      continue
    }

    // Descobre o modelo padrão para a loja
    const cod = (loja.codigo || '').toUpperCase()
    const seg = (loja.segmento || '').toLowerCase()
    let codModelo: CodigoModeloOperacao = 'cacau_pingo'
    if (cod.includes('03') || cod.includes('UNDER') || seg.includes('multimarcas')) {
      codModelo = 'under_down'
    } else if (
      cod.includes('04') ||
      cod.includes('09') ||
      cod.includes('10') ||
      seg.includes('havaianas')
    ) {
      codModelo = 'havaianas'
    }

    // Se a aba foi dividida em blocos com cabeçalhos/colunas próprios, processamos bloco a bloco
    // para garantir o mapeamento perfeito e o ano exato de cada bloco!
    let linhas: LinhaMetaImportada[] = []

    if (aba.blocos && aba.blocos.length > 0) {
      for (const bloco of aba.blocos) {
        const mapBloco = autoMapearColunas(bloco.colunas, codModelo)
        const anoBloco = bloco.anoDetectado || 0
        const linhasBloco = processarLinhasMapeadas(
          bloco.linhasBrutas,
          mapBloco,
          anoBloco,
          loja,
          aba.nome,
        )
        linhas.push(...linhasBloco)
      }
    } else {
      const mapeamento = autoMapearColunas(aba.colunas, codModelo)
      // Se não há blocos segmentados, não forçamos anoPadrao como verdade absoluta:
      // passa 0 para que qualquer linha sem ano detectável seja marcada como "ano indefinido"
      linhas = processarLinhasMapeadas(aba.linhasBrutas, mapeamento, 0, loja, aba.nome)
    }

    // DESDUPLICAÇÃO / CONSOLIDAÇÃO DE COMPETÊNCIAS DA MESMA ABA:
    // Em planilhas onde o ano de 2025/2026 tem colunas separadas para Metas e Realizado,
    // ou se dois blocos reportam a mesma competência (ex: um bloco traz realizado histórico e outro bloco traz as metas planejadas),
    // fundimos os dados na mesma competência para não sobrescrever nem gerar linhas com meta zerada!
    const linhasPorComp = new Map<string, LinhaMetaImportada>()
    for (const lin of linhas) {
      const chaveComp = lin.competencia
      if (!linhasPorComp.has(chaveComp)) {
        linhasPorComp.set(chaveComp, { ...lin })
      } else {
        const existente = linhasPorComp.get(chaveComp)!
        // Mesclar campos preenchendo valores não zerados
        if ((!existente.meta_1 || existente.meta_1 === 0) && lin.meta_1 > 0)
          existente.meta_1 = lin.meta_1
        if ((!existente.meta_2 || existente.meta_2 === 0) && lin.meta_2 > 0)
          existente.meta_2 = lin.meta_2
        if ((!existente.meta_3 || existente.meta_3 === 0) && lin.meta_3 > 0)
          existente.meta_3 = lin.meta_3
        if ((!existente.meta_mec || existente.meta_mec === 0) && lin.meta_mec > 0)
          existente.meta_mec = lin.meta_mec
        if ((!existente.meta_cacau || existente.meta_cacau === 0) && lin.meta_cacau > 0)
          existente.meta_cacau = lin.meta_cacau
        if ((!existente.meta_tickets || existente.meta_tickets === 0) && lin.meta_tickets > 0)
          existente.meta_tickets = lin.meta_tickets
        if ((!existente.meta_tm || existente.meta_tm === 0) && lin.meta_tm > 0)
          existente.meta_tm = lin.meta_tm
        if ((!existente.meta_volume || existente.meta_volume === 0) && lin.meta_volume > 0)
          existente.meta_volume = lin.meta_volume
        if ((!existente.meta_pm || existente.meta_pm === 0) && lin.meta_pm > 0)
          existente.meta_pm = lin.meta_pm
        if ((!existente.meta_pa || existente.meta_pa === 0) && lin.meta_pa > 0)
          existente.meta_pa = lin.meta_pa

        if (
          (!existente.realizado_faturamento || existente.realizado_faturamento === 0) &&
          lin.realizado_faturamento > 0
        ) {
          existente.realizado_faturamento = lin.realizado_faturamento
        }
        if (
          (!existente.realizado_tickets || existente.realizado_tickets === 0) &&
          lin.realizado_tickets > 0
        ) {
          existente.realizado_tickets = lin.realizado_tickets
        }
        if (
          (!existente.realizado_volume || existente.realizado_volume === 0) &&
          lin.realizado_volume > 0
        ) {
          existente.realizado_volume = lin.realizado_volume
        }
        if ((!existente.realizado_tm || existente.realizado_tm === 0) && lin.realizado_tm > 0) {
          existente.realizado_tm = lin.realizado_tm
        }
        if ((!existente.realizado_pm || existente.realizado_pm === 0) && lin.realizado_pm > 0) {
          existente.realizado_pm = lin.realizado_pm
        }
        if ((!existente.realizado_pa || existente.realizado_pa === 0) && lin.realizado_pa > 0) {
          existente.realizado_pa = lin.realizado_pa
        }
        if (
          (!existente.realizado_desconto_valor || existente.realizado_desconto_valor === 0) &&
          lin.realizado_desconto_valor > 0
        ) {
          existente.realizado_desconto_valor = lin.realizado_desconto_valor
        }
        if (
          (!existente.realizado_desconto_percentual ||
            existente.realizado_desconto_percentual === 0) &&
          lin.realizado_desconto_percentual > 0
        ) {
          existente.realizado_desconto_percentual = lin.realizado_desconto_percentual
        }

        // Se uma tinha erro e a outra era válida, statusValido pode ser recalculado
        if (lin.statusValido && !existente.statusValido) {
          existente.statusValido = true
          existente.erros = []
        }
      }
    }
    linhas = Array.from(linhasPorComp.values())

    if (linhas.length > 0) {
      colunasDetectadasGeral = Array.from(new Set([...colunasDetectadasGeral, ...aba.colunas]))

      const validas = linhas.filter((l) => l.statusValido)
      const erros = linhas.filter((l) => !l.statusValido)
      const anos = Array.from(new Set(linhas.map((l) => l.ano))).sort()
      const comps = Array.from(new Set(linhas.map((l) => l.competencia))).sort()

      const totalFat = validas.reduce((acc, l) => acc + (l.realizado_faturamento || 0), 0)
      const totalM1 = validas.reduce((acc, l) => acc + (l.meta_1 || 0), 0)

      // Detecção de Outliers e Anomalias (ex.: linha de total/trimestre lida como mês normal)
      const outliers: { competencia: string; motivo: string; valor: number }[] = []
      const mediaM1 = validas.length > 0 ? totalM1 / validas.length : 0

      for (const lin of validas) {
        // Se a meta_1 for > 3.2x a média dos meses da loja e houver pelo menos 4 meses no ano
        if (validas.length >= 4 && mediaM1 > 0 && (lin.meta_1 || 0) > mediaM1 * 3.2) {
          const motivo = `Valor muito acima da média (R$ ${Math.round(lin.meta_1 || 0).toLocaleString('pt-BR')} vs média R$ ${Math.round(mediaM1).toLocaleString('pt-BR')}) - provável linha de total/soma anual`
          lin.avisos.push(`Alerta de anomalia/outlier: ${motivo}`)
          outliers.push({
            competencia: lin.competencia,
            motivo,
            valor: lin.meta_1 || 0,
          })
        }
      }

      consolidadoLojas.push({
        loja,
        abaNome: aba.nome,
        linhas,
        linhasValidasCount: validas.length,
        linhasComErroCount: erros.length,
        competencias: comps,
        anosDetectados: anos,
        totalFaturamentoRealizado: totalFat,
        totalMeta1: totalM1,
        modeloOperacao: codModelo,
        outliersDetectados: outliers,
      })

      todasLinhasMapeadas.push(...linhas)
    }
  }

  const linhasValidasCount = todasLinhasMapeadas.filter((l) => l.statusValido).length
  const linhasComErroCount = todasLinhasMapeadas.filter((l) => !l.statusValido).length

  return {
    abas,
    linhasMapeadas: todasLinhasMapeadas,
    colunasDetectadas: colunasDetectadasGeral,
    linhasValidasCount,
    linhasComErroCount,
    consolidadoLojas,
    abasSemLoja,
  }
}
