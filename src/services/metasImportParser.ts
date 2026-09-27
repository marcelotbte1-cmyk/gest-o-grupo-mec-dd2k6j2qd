import * as XLSX from 'xlsx'
import type { MetaMensal, CodigoModeloOperacao } from '@/types'

export interface LinhaMetaImportada {
  idTemp: string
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
  valoresOriginais: Record<string, any>
}

export interface AbaPlanilhaMeta {
  nome: string
  colunas: string[]
  linhasBrutas: Record<string, any>[]
}

export interface ResultadoParsePlanilhaMetas {
  abas: AbaPlanilhaMeta[]
  linhasMapeadas: LinhaMetaImportada[]
  colunasDetectadas: string[]
  linhasValidasCount: number
  linhasComErroCount: number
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

export function parseNumeroBR(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') return isNaN(val) ? 0 : val

  const s = String(val).trim()
  if (!s) return 0

  // Se já for formato puro '1234.56'
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    return parseFloat(s)
  }

  // Se for moeda BR tipo 'R$ 1.250,50' ou '12,5%'
  let limpo = s.replace(/[R$\s%]/g, '')
  // Troca ponto separador de milhar por nada, e vírgula por ponto
  if (limpo.includes(',') && limpo.includes('.')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.')
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.')
  }

  const num = parseFloat(limpo)
  return isNaN(num) ? 0 : num
}

export function parseMesAno(val: any, anoPadrao: number): { ano: number; mes: number } | null {
  if (val === null || val === undefined || val === '') return null

  // Se for número serial de data do Excel
  if (typeof val === 'number') {
    const dataJs = new Date(Math.round((val - 25569) * 86400 * 1000))
    if (!isNaN(dataJs.getTime())) {
      return { ano: dataJs.getUTCFullYear(), mes: dataJs.getUTCMonth() + 1 }
    }
  }

  const s = String(val).trim().toLowerCase()

  // Formato ISO YYYY-MM ou YYYY-MM-DD
  const matchIso = s.match(/^(\d{4})[-/](\d{1,2})/)
  if (matchIso) {
    return { ano: parseInt(matchIso[1], 10), mes: parseInt(matchIso[2], 10) }
  }

  // Formato MM/YYYY ou MM-YYYY
  const matchMmYyyy = s.match(/^(\d{1,2})[-/](\d{4})/)
  if (matchMmYyyy) {
    return { ano: parseInt(matchMmYyyy[2], 10), mes: parseInt(matchMmYyyy[1], 10) }
  }

  // Formato texto "Jan/2024" ou "Janeiro 2024" ou "Jan/24"
  const matchTextoAno = s.match(/^([a-zçãé]+)[\s/-]*(\d{2,4})?/)
  if (matchTextoAno) {
    const nomeMes = matchTextoAno[1]
    const anoStr = matchTextoAno[2]
    const mesNum = MESES_ABREV[nomeMes]
    if (mesNum) {
      let ano = anoPadrao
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

  // Apenas número 1 a 12
  const num = parseInt(s, 10)
  if (!isNaN(num) && num >= 1 && num <= 12) {
    return { ano: anoPadrao, mes: num }
  }

  return null
}

/**
 * Lê o arquivo ArrayBuffer usando SheetJS
 */
export function lerWorkbookMetas(buffer: ArrayBuffer): AbaPlanilhaMeta[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const abas: AbaPlanilhaMeta[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' })
    if (rows.length === 0) continue

    const colunas = Object.keys(rows[0] || {})
    abas.push({
      nome: sheetName,
      colunas,
      linhasBrutas: rows,
    })
  }

  return abas
}

/**
 * Mapeamento sugerido inteligente de colunas da planilha para campos de MetaMensal
 */
export function autoMapearColunas(
  colunas: string[],
  modeloCodigo: CodigoModeloOperacao | string,
): Record<string, string> {
  const mapeamento: Record<string, string> = {}

  for (const col of colunas) {
    const c = col.trim().toLowerCase()

    if (/^(mês|mes|competencia|periodo|data|mes\/ano)/i.test(c)) {
      mapeamento.competencia = col
    } else if (/^(ano)/i.test(c)) {
      mapeamento.ano = col
    } else if (/(meta\s*1|m1(\s|$)|meta\s*m1)/i.test(c)) {
      mapeamento.meta_1 = col
    } else if (/(meta\s*2|m2(\s|$)|meta\s*m2)/i.test(c)) {
      mapeamento.meta_2 = col
    } else if (/(meta\s*3|m3(\s|$)|meta\s*m3)/i.test(c)) {
      mapeamento.meta_3 = col
    } else if (/(meta\s*mec)/i.test(c)) {
      mapeamento.meta_mec = col
    } else if (/(meta\s*cacau)/i.test(c)) {
      mapeamento.meta_cacau = col
    } else if (/(realizado.*fat|fat.*liq|faturamento|venda\s*realizada)/i.test(c)) {
      mapeamento.realizado_faturamento = col
    } else if (/(meta.*ticket|meta.*tiquete)/i.test(c)) {
      mapeamento.meta_tickets = col
    } else if (/(qtd.*ticket|quantidade.*ticket|tíquetes|tickets|ticket\s*total)/i.test(c)) {
      mapeamento.realizado_tickets = col
    } else if (/(tm|ticket\s*m[eé]dio|ticket\s*medio)/i.test(c)) {
      if (c.includes('meta')) {
        mapeamento.meta_tm = col
      } else {
        mapeamento.realizado_tm = col
      }
    } else if (/(desconto.*%|%\s*desconto)/i.test(c)) {
      mapeamento.realizado_desconto_percentual = col
    } else if (/(desconto|desc)/i.test(c)) {
      mapeamento.realizado_desconto_valor = col
    } else if (/(volume|peças|pecas|qtd\s*pe[cç]as)/i.test(c)) {
      if (c.includes('meta')) {
        mapeamento.meta_volume = col
      } else {
        mapeamento.realizado_volume = col
      }
    } else if (/(pm|pre[cç]o\s*m[eé]dio|preco\s*medio)/i.test(c)) {
      if (c.includes('meta')) {
        mapeamento.meta_pm = col
      } else {
        mapeamento.realizado_pm = col
      }
    } else if (/(p\/a|pe[cç]as\s*por\s*atendimento|pa)/i.test(c)) {
      if (c.includes('meta')) {
        mapeamento.meta_pa = col
      } else {
        mapeamento.realizado_pa = col
      }
    }
  }

  return mapeamento
}

/**
 * Processa as linhas brutas mapeando para o formato LinhaMetaImportada com validação
 */
export function processarLinhasMapeadas(
  linhasBrutas: Record<string, any>[],
  mapeamento: Record<string, string>,
  anoPadrao: number,
): LinhaMetaImportada[] {
  const resultado: LinhaMetaImportada[] = []

  let index = 0
  for (const raw of linhasBrutas) {
    index++
    const erros: string[] = []

    // Descobrir ano e mês
    let ano = anoPadrao
    let mes = 0

    const campoComp = mapeamento.competencia ? raw[mapeamento.competencia] : null
    const campoAno = mapeamento.ano ? raw[mapeamento.ano] : null

    if (campoAno) {
      const a = parseInt(String(campoAno).trim(), 10)
      if (!isNaN(a) && a >= 2000 && a <= 2100) ano = a
    }

    if (campoComp !== null && campoComp !== undefined && campoComp !== '') {
      const parsedMesAno = parseMesAno(campoComp, ano)
      if (parsedMesAno) {
        ano = parsedMesAno.ano
        mes = parsedMesAno.mes
      }
    } else if (index >= 1 && index <= 12) {
      // Se não tem coluna explícita, pode ser a ordem natural 1..12
      mes = index
    }

    if (mes < 1 || mes > 12) {
      erros.push(`Mês inválido (${mes})`)
    }

    const competencia = `${ano}-${String(mes).padStart(2, '0')}`
    const mesNome = mes >= 1 && mes <= 12 ? MESES_NOMES[mes - 1] : `Mês ${mes}`

    const getVal = (chave: string) => {
      const col = mapeamento[chave]
      return col ? parseNumeroBR(raw[col]) : 0
    }

    const meta_1 = getVal('meta_1')
    const meta_2 = getVal('meta_2')
    const meta_3 = getVal('meta_3')
    const meta_mec = getVal('meta_mec')
    const meta_cacau = getVal('meta_cacau')
    const meta_tickets = getVal('meta_tickets')
    const meta_tm = getVal('meta_tm')
    const meta_volume = getVal('meta_volume')
    const meta_pm = getVal('meta_pm')
    const meta_pa = getVal('meta_pa')

    const realizado_faturamento = getVal('realizado_faturamento')
    const realizado_tickets = getVal('realizado_tickets')
    let realizado_tm = getVal('realizado_tm')
    if (!realizado_tm && realizado_faturamento > 0 && realizado_tickets > 0) {
      realizado_tm = Math.round((realizado_faturamento / realizado_tickets) * 100) / 100
    }

    const realizado_desconto_valor = getVal('realizado_desconto_valor')
    let realizado_desconto_percentual = getVal('realizado_desconto_percentual')
    if (
      !realizado_desconto_percentual &&
      realizado_desconto_valor > 0 &&
      realizado_faturamento > 0
    ) {
      realizado_desconto_percentual =
        Math.round(
          (realizado_desconto_valor / (realizado_faturamento + realizado_desconto_valor)) * 10000,
        ) / 100
    }

    const realizado_volume = getVal('realizado_volume')
    let realizado_pm = getVal('realizado_pm')
    if (!realizado_pm && realizado_faturamento > 0 && realizado_volume > 0) {
      realizado_pm = Math.round((realizado_faturamento / realizado_volume) * 100) / 100
    }

    let realizado_pa = getVal('realizado_pa')
    if (!realizado_pa && realizado_volume > 0 && realizado_tickets > 0) {
      realizado_pa = Math.round((realizado_volume / realizado_tickets) * 100) / 100
    }

    // Se a linha for totalmente zerada em tudo, descartar ou marcar erro
    const temAlgumDado =
      meta_1 > 0 ||
      meta_2 > 0 ||
      meta_3 > 0 ||
      meta_mec > 0 ||
      meta_cacau > 0 ||
      realizado_faturamento > 0 ||
      realizado_tickets > 0

    if (!temAlgumDado) {
      erros.push('Nenhum valor numérico preenchido na linha')
    }

    resultado.push({
      idTemp: `import_${ano}_${mes}_${Math.random().toString(36).substring(2, 6)}`,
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
      valoresOriginais: raw,
    })
  }

  return resultado
}
