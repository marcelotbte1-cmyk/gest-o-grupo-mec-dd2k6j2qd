import * as XLSX from 'xlsx'
import type { CodigoModeloOperacao, Loja, MetaModeloOperacao } from '@/types'
import {
  buscarMapaFixoPorAba,
  type BlocoAnualFixo,
  type MapaAbaLojaFixa,
  type MapeamentoColunaFixa,
  COLUNAS_TABELA_CONTINUA_CACAU,
  COLUNAS_TABELA_CONTINUA_UNDER_DOWN,
  COLUNAS_TABELA_CONTINUA_HAVAIANAS,
  COLUNAS_FIXAS_CACAU_PINGO,
  COLUNAS_FIXAS_UNDER_DOWN,
  COLUNAS_FIXAS_HAVAIANAS,
} from './metasMapaFixo'

export interface LinhaMetaImportada {
  idTemp: string
  lojaId?: string
  lojaCodigo?: string
  lojaNome?: string
  abaOrigem: string
  ano: number
  mes: number
  competencia: string // 'YYYY-MM' ou 'ano_indefinido-MM'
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
  mapaFixo?: MapaAbaLojaFixa
}

export interface ConsolidadoPorLoja {
  loja: Loja
  abaNome: string
  linhas: LinhaMetaImportada[]
  linhasValidasCount: number
  linhasComErroCount: number
  competencias: string[]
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
 * Arredonda números para eliminar artefatos de ponto flutuante do JS / IEEE 754
 * Ex.: 184999.99997 -> 185000, 194249.9999685 -> 194250, 200000.00002 -> 200000
 */
export function arredondarPrecisao(valor: number, casasDecimais: number = 2): number {
  if (!valor || isNaN(valor)) return 0

  const maisProximo = Math.round(valor)
  if (Math.abs(valor - maisProximo) < 0.0005) {
    return maisProximo
  }

  const fator = Math.pow(10, casasDecimais)
  return Math.round((valor + Number.EPSILON) * fator) / fator
}

/**
 * Converte valor numérico em moeda/número pt-BR para number
 * Trata R$, %, pontos de milhar, vírgulas, parênteses negativos (123)
 */
export function parseNumeroBR(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : arredondarPrecisao(val, 4)
  }

  const s = String(val).trim()
  if (!s || s === '-' || s === '—' || s === 'N/A' || s === 'n/a') return 0

  const isParenthesesNegative = /^\((.*)\)$/.test(s)
  let clean = isParenthesesNegative ? s.replace(/^\((.*)\)$/, '$1').trim() : s

  if (/^-?\d+(\.\d+)?$/.test(clean)) {
    const n = parseFloat(clean)
    const valFinal = isParenthesesNegative ? -Math.abs(n) : n
    return arredondarPrecisao(valFinal, 4)
  }

  let limpo = clean.replace(/[R$\s%]/g, '')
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
 * Converte texto ou valor serial para número de ano (2020 a 2035)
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

  const m4 = s.match(/(?:^|[^\d])(202[0-9]|203[0-5])(?:[^\d]|$)/)
  if (m4) {
    const a = parseInt(m4[1], 10)
    if (a >= 2020 && a <= 2035) return a
  }

  const mAnoMes = s.match(/^(202[0-9]|203[0-5])[\s/._-]+[a-zçãé]+/i)
  if (mAnoMes) {
    const a = parseInt(mAnoMes[1], 10)
    if (a >= 2020 && a <= 2035) return a
  }

  const mMesAno2 = s.match(/^[a-zçãé]+[\s/._-]+(2[0-9]|3[0-5])$/i)
  if (mMesAno2) {
    return 2000 + parseInt(mMesAno2[1], 10)
  }

  const m2Dig = s.match(/^(2[0-9]|3[0-5])$/)
  if (m2Dig) {
    return 2000 + parseInt(m2Dig[1], 10)
  }

  return null
}

/**
 * Converte texto ou valor serial para objeto { ano, mes }
 */
export function parseMesAno(
  val: any,
  anoPadrao?: number | null,
): { ano: number; mes: number } | null {
  if (val === null || val === undefined || val === '') return null

  if (val instanceof Date && !isNaN(val.getTime())) {
    return { ano: val.getUTCFullYear(), mes: val.getUTCMonth() + 1 }
  }

  if (typeof val === 'number') {
    if (val >= 1 && val <= 12 && Number.isInteger(val)) {
      return { ano: anoPadrao && anoPadrao >= 2000 ? anoPadrao : 0, mes: val }
    }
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

  const matchIso = s.match(/^(\d{4})[-/](\d{1,2})/)
  if (matchIso) {
    const a = parseInt(matchIso[1], 10)
    const m = parseInt(matchIso[2], 10)
    if (a >= 2000 && a <= 2100 && m >= 1 && m <= 12) {
      return { ano: a, mes: m }
    }
  }

  const matchMmYyyy = s.match(/^(\d{1,2})[-/](\d{4})/)
  if (matchMmYyyy) {
    const m = parseInt(matchMmYyyy[1], 10)
    const a = parseInt(matchMmYyyy[2], 10)
    if (a >= 2000 && a <= 2100 && m >= 1 && m <= 12) {
      return { ano: a, mes: m }
    }
  }

  const matchMmYy = s.match(/^(\d{1,2})[-/](\d{2})$/)
  if (matchMmYy) {
    const m = parseInt(matchMmYy[1], 10)
    const yy = parseInt(matchMmYy[2], 10)
    if (m >= 1 && m <= 12) {
      return { ano: 2000 + yy, mes: m }
    }
  }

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

  const matchAnoTexto = s.match(/^(\d{2,4})[\s/._-]+([a-zçãé]+)/)
  if (matchAnoTexto) {
    const anoStr = matchAnoTexto[1]
    const nomeMes = matchAnoTexto[2]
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
 * Blindagem estrita de marca: L10 é Havaianas Vale Sul / Pátio Pinda, L11 é Pingo Doce / Cacau
 */
export function reconciliarAbaComLoja(nomeAba: string, lojas: Loja[]): Loja | undefined {
  if (!nomeAba || !lojas || lojas.length === 0) return undefined

  // 1. Checagem direta via mapa fixo
  const mapaFixo = buscarMapaFixoPorAba(nomeAba)
  if (mapaFixo) {
    const lojaPeloMapa = lojas.find((l) => l.codigo === mapaFixo.lojaCodigo)
    if (lojaPeloMapa) return lojaPeloMapa
  }

  const norm = nomeAba
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

  if (
    norm.includes('resumo') ||
    norm.includes('consolid') ||
    norm.includes('param') ||
    norm.includes('total') ||
    norm.includes('grafic') ||
    norm.includes('dashboard') ||
    norm.includes('indice') ||
    norm.includes('instruco') ||
    norm.includes('distr metas')
  ) {
    return undefined
  }

  // Extrair código direto tipo L1..L12
  const matchCodigoAba = norm.match(/^(?:l|loja)\s*0*([1-9]|1[0-2])(?:\b|_|-|\s|$)/i)
  if (matchCodigoAba) {
    const numLoja = parseInt(matchCodigoAba[1], 10)
    const porNum = lojas.find((l) => {
      const dig = (l.codigo || '').replace(/\D/g, '')
      return dig && parseInt(dig, 10) === numLoja
    })
    if (porNum) return porNum
  }

  // Reconhecimento da pseudo-loja CANAIS
  if (norm.includes('canais') || norm.includes('corporativ')) {
    const lojaCanais = lojas.find(
      (l) =>
        (l.codigo || '').toUpperCase() === 'CANAIS' ||
        (l.nome || '').toUpperCase().includes('CANAIS'),
    )
    if (lojaCanais) return lojaCanais
  }

  // Blindagem de marca para match textual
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
 * Extrai valor numérico de uma coluna definida no mapeamento fixo
 */
function extrairValorColuna(
  row: any[],
  colunas: MapeamentoColunaFixa[],
  campo: MapeamentoColunaFixa['campo'],
): number {
  const def = colunas.find((c) => c.campo === campo)
  if (!def || def.colIndex >= row.length) return 0
  const raw = row[def.colIndex]
  const num = parseNumeroBR(raw)
  if (def.tipo === 'inteiro') {
    return Math.round(num)
  }
  if (def.tipo === 'percentual') {
    if (num > 0 && num < 1) return arredondarPrecisao(num * 100, 2)
    return arredondarPrecisao(num, 2)
  }
  return arredondarPrecisao(num, 2)
}

/**
 * PARSER DETERMINÍSTICO DE UMA ABA COM MAPA FIXO
 * Suporta deterministicamente tanto:
 * A) Formato real contínuo (coluna de Mês + coluna de Ano)
 * B) Formato de blocos anuais empilhados (2022 a 2026)
 */
export function processarAbaComMapaFixo(
  matriz: any[][],
  mapa: MapaAbaLojaFixa,
  loja?: Loja,
  abaOrigem = '',
): LinhaMetaImportada[] {
  const linhas: LinhaMetaImportada[] = []

  // 1. Verificar se a primeira linha com dados possui coluna "Ano" (formato tabela contínua)
  let linhaCabecalhoIdx = -1
  for (let r = 0; r < Math.min(matriz.length, 5); r++) {
    const row = matriz[r]
    if (
      Array.isArray(row) &&
      row.some((c) =>
        String(c || '')
          .toLowerCase()
          .includes('ano'),
      )
    ) {
      linhaCabecalhoIdx = r
      break
    }
  }

  const ehTabelaContinua = linhaCabecalhoIdx >= 0

  if (ehTabelaContinua) {
    const colunas =
      mapa.modelo === 'under_down'
        ? COLUNAS_TABELA_CONTINUA_UNDER_DOWN
        : mapa.modelo === 'havaianas'
          ? COLUNAS_TABELA_CONTINUA_HAVAIANAS
          : COLUNAS_TABELA_CONTINUA_CACAU

    for (let r = linhaCabecalhoIdx + 1; r < matriz.length; r++) {
      const row = matriz[r]
      if (!Array.isArray(row)) continue

      const celulaMes = row[0]
      const celulaAno = row[1]
      if (celulaMes === undefined || celulaMes === null || celulaMes === '') continue

      const sMes = String(celulaMes).trim().toLowerCase()
      if (sMes.startsWith('total') || sMes.startsWith('soma') || sMes === 'média') continue

      const ano = extrairAnoDeTextoOuCelula(celulaAno) || 0
      const mesObj = parseMesAno(celulaMes, ano)
      const mes = mesObj?.mes || 0

      const erros: string[] = []
      const avisos: string[] = []

      if (!ano || ano < 2020 || ano > 2035) {
        erros.push(`Ano ${ano || 'indefinido'} fora do intervalo esperado (2020-2035)`)
      }
      if (!mes || mes < 1 || mes > 12) {
        erros.push(`Mês ${mes || 'indefinido'} inválido`)
      }

      const meta_mec = extrairValorColuna(row, colunas, 'meta_mec')
      const meta_1 = extrairValorColuna(row, colunas, 'meta_1')
      const meta_2 = extrairValorColuna(row, colunas, 'meta_2')
      const meta_3 = extrairValorColuna(row, colunas, 'meta_3')
      const realizado_faturamento = extrairValorColuna(row, colunas, 'realizado_faturamento')
      const realizado_tickets = extrairValorColuna(row, colunas, 'realizado_tickets')
      let realizado_tm = extrairValorColuna(row, colunas, 'realizado_tm')
      // Cálculo de TM somente se a coluna não foi informada ou veio zerada com fat e tickets presentes
      if (!realizado_tm && realizado_faturamento > 0 && realizado_tickets > 0) {
        realizado_tm = arredondarPrecisao(realizado_faturamento / realizado_tickets, 2)
      }

      const realizado_desconto_valor = extrairValorColuna(row, colunas, 'realizado_desconto_valor')
      let realizado_desconto_percentual = extrairValorColuna(
        row,
        colunas,
        'realizado_desconto_percentual',
      )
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

      const realizado_volume = extrairValorColuna(row, colunas, 'realizado_volume')
      let realizado_pm = extrairValorColuna(row, colunas, 'realizado_pm')
      // Cálculo de PM somente se não veio preenchido
      if (!realizado_pm && realizado_faturamento > 0 && realizado_volume > 0) {
        realizado_pm = arredondarPrecisao(realizado_faturamento / realizado_volume, 2)
      }

      let realizado_pa = extrairValorColuna(row, colunas, 'realizado_pa')
      // Cálculo de P/A somente se não veio preenchido
      if (!realizado_pa && realizado_volume > 0 && realizado_tickets > 0) {
        realizado_pa = arredondarPrecisao(realizado_volume / realizado_tickets, 2)
      }
      const temAlgumDado =
        meta_mec > 0 ||
        meta_1 > 0 ||
        meta_2 > 0 ||
        meta_3 > 0 ||
        realizado_faturamento > 0 ||
        realizado_tickets > 0 ||
        realizado_volume > 0

      if (!temAlgumDado) {
        avisos.push('Mês com valores zerados')
      }

      const mesStr = mes > 0 ? String(mes).padStart(2, '0') : '00'
      const competencia = ano > 0 && mes > 0 ? `${ano}-${mesStr}` : `ano_indefinido-${mesStr}`
      const mesNome = mes >= 1 && mes <= 12 ? MESES_NOMES[mes - 1] : `Mês ${mes}`

      linhas.push({
        idTemp: `determ_${abaOrigem}_${ano}_${mes}_${r}`,
        lojaId: loja?.id,
        lojaCodigo: loja?.codigo || mapa.lojaCodigo,
        lojaNome: loja?.nome,
        abaOrigem,
        ano,
        mes,
        competencia,
        mesNome,
        meta_1,
        meta_2,
        meta_3,
        meta_mec: meta_mec > 0 ? meta_mec : undefined,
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
        valoresOriginais: { linhaExcel: r + 1, dados: row },
      })
    }
    return linhas
  }

  // 2. Formato em Blocos Anuais Empilhados (ou blocos detectados no workbook)
  const blocos = mapa.blocos || []
  for (const bloco of blocos) {
    const ano = bloco.ano
    let mesContador = 1

    for (let r = bloco.linhaInicioMeses; r <= bloco.linhaFimMeses && r < matriz.length; r++) {
      const row = matriz[r]
      if (!Array.isArray(row)) continue

      const valoresStr = row.map((c) =>
        String(c || '')
          .trim()
          .toLowerCase(),
      )
      const ehTotalLinha = valoresStr.some(
        (v) =>
          v === 'total' ||
          v === 'total geral' ||
          v === 'soma' ||
          v === 'média' ||
          v === 'media' ||
          v.startsWith('total ') ||
          v.startsWith('soma '),
      )

      if (ehTotalLinha) {
        continue
      }

      let mes = mesContador
      const colMes = bloco.colunas.find((c) => c.campo === 'mes')
      if (colMes && row[colMes.colIndex] !== undefined && row[colMes.colIndex] !== '') {
        const celulaMes = row[colMes.colIndex]
        const parsed = parseMesAno(celulaMes, ano)
        if (parsed && parsed.mes >= 1 && parsed.mes <= 12) {
          mes = parsed.mes
        }
      }

      const erros: string[] = []
      const avisos: string[] = []

      if (!ano || ano < 2020 || ano > 2035) {
        erros.push(`Ano ${ano} fora do intervalo histórico esperado`)
      }
      if (mes < 1 || mes > 12) {
        erros.push(`Mês ${mes} inválido`)
      }

      const meta_mec = extrairValorColuna(row, bloco.colunas, 'meta_mec')
      const meta_1 = extrairValorColuna(row, bloco.colunas, 'meta_1')
      const meta_2 = extrairValorColuna(row, bloco.colunas, 'meta_2')
      const meta_3 = extrairValorColuna(row, bloco.colunas, 'meta_3')
      const realizado_faturamento = extrairValorColuna(row, bloco.colunas, 'realizado_faturamento')
      const realizado_tickets = extrairValorColuna(row, bloco.colunas, 'realizado_tickets')
      let realizado_tm = extrairValorColuna(row, bloco.colunas, 'realizado_tm')
      // Cálculo de TM somente se o valor da planilha for 0
      if (!realizado_tm && realizado_faturamento > 0 && realizado_tickets > 0) {
        realizado_tm = arredondarPrecisao(realizado_faturamento / realizado_tickets, 2)
      }

      const realizado_desconto_valor = extrairValorColuna(
        row,
        bloco.colunas,
        'realizado_desconto_valor',
      )
      let realizado_desconto_percentual = extrairValorColuna(
        row,
        bloco.colunas,
        'realizado_desconto_percentual',
      )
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

      const realizado_volume = extrairValorColuna(row, bloco.colunas, 'realizado_volume')
      let realizado_pm = extrairValorColuna(row, bloco.colunas, 'realizado_pm')
      // Cálculo de PM somente se o valor da planilha for 0
      if (!realizado_pm && realizado_faturamento > 0 && realizado_volume > 0) {
        realizado_pm = arredondarPrecisao(realizado_faturamento / realizado_volume, 2)
      }

      let realizado_pa = extrairValorColuna(row, bloco.colunas, 'realizado_pa')
      // Cálculo de P/A somente se o valor da planilha for 0
      if (!realizado_pa && realizado_volume > 0 && realizado_tickets > 0) {
        realizado_pa = arredondarPrecisao(realizado_volume / realizado_tickets, 2)
      }

      const temAlgumDado =
        meta_mec > 0 ||
        meta_1 > 0 ||
        meta_2 > 0 ||
        meta_3 > 0 ||
        realizado_faturamento > 0 ||
        realizado_tickets > 0 ||
        realizado_volume > 0

      if (!temAlgumDado && mesContador > 12) {
        continue
      }

      if (!temAlgumDado) {
        avisos.push('Mês com valores zerados')
      }

      const mesStr = String(mes).padStart(2, '0')
      const competencia = ano > 0 ? `${ano}-${mesStr}` : `ano_indefinido-${mesStr}`
      const mesNome = mes >= 1 && mes <= 12 ? MESES_NOMES[mes - 1] : `Mês ${mes}`

      linhas.push({
        idTemp: `determ_${abaOrigem}_${ano}_${mes}_${r}`,
        lojaId: loja?.id,
        lojaCodigo: loja?.codigo || mapa.lojaCodigo,
        lojaNome: loja?.nome,
        abaOrigem,
        ano,
        mes,
        competencia,
        mesNome,
        meta_1,
        meta_2,
        meta_3,
        meta_mec: meta_mec > 0 ? meta_mec : undefined,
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
        valoresOriginais: { linhaExcel: r + 1, dados: row },
      })

      mesContador++
    }
  }
  return linhas
}

/**
 * Lê o arquivo ArrayBuffer usando SheetJS retornando as abas e matrizes
 * Mapeia rigorosamente abas L1..L12
 */
export function lerWorkbookMetas(buffer: ArrayBuffer, lojas: Loja[] = []): AbaPlanilhaMeta[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const abas: AbaPlanilhaMeta[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws || !ws['!ref']) continue

    const matriz = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
    if (!matriz || matriz.length === 0) continue

    const mapaFixo = buscarMapaFixoPorAba(sheetName)
    const lojaDetectada = reconciliarAbaComLoja(sheetName, lojas)

    let blocosAjustados: BlocoAnualFixo[] | undefined = undefined
    let blocosDetectados: BlocoAnualPlanilhaMeta[] | undefined = undefined

    // Se a aba contém seções de anos empilhados (onde não há coluna de "Ano" ao lado do mês),
    // localiza as posições exatas dos anos 2022 a 2026
    const temColunaAnoAoLadoDoMes = matriz.some(
      (r, rIdx) =>
        rIdx < 5 &&
        Array.isArray(r) &&
        r[0] &&
        /^(mês|mes)/i.test(String(r[0]).trim()) &&
        r[1] &&
        /^(ano)/i.test(String(r[1]).trim()),
    )

    if (mapaFixo && !temColunaAnoAoLadoDoMes) {
      const posicoesAnos: { ano: number; linha: number }[] = []
      for (let r = 0; r < matriz.length; r++) {
        const row = matriz[r]
        if (!Array.isArray(row)) continue
        for (const cell of row) {
          const a = extrairAnoDeTextoOuCelula(cell)
          if (a && a >= 2022 && a <= 2026 && !posicoesAnos.some((p) => p.ano === a)) {
            posicoesAnos.push({ ano: a, linha: r })
            break
          }
        }
      }

      if (posicoesAnos.length >= 2) {
        posicoesAnos.sort((a, b) => a.ano - b.ano)
        const colPadrao =
          mapaFixo.modelo === 'under_down'
            ? COLUNAS_FIXAS_UNDER_DOWN
            : mapaFixo.modelo === 'havaianas'
              ? COLUNAS_FIXAS_HAVAIANAS
              : COLUNAS_FIXAS_CACAU_PINGO

        blocosAjustados = posicoesAnos.map((p) => {
          let linhaInicio = p.linha + 1
          if (
            linhaInicio < matriz.length &&
            matriz[linhaInicio].some((c) => /^(mês|mes|competência|meta)/i.test(String(c || '')))
          ) {
            linhaInicio = linhaInicio + 1
          }

          return {
            ano: p.ano,
            linhaInicioMeses: linhaInicio,
            linhaFimMeses: linhaInicio + 11,
            linhaCabecalho: linhaInicio - 1,
            colunas: colPadrao,
          }
        })

        blocosDetectados = posicoesAnos.map((p) => {
          let linhaInicio = p.linha + 1
          let headerRow = p.linha
          if (
            linhaInicio < matriz.length &&
            matriz[linhaInicio].some((c) => /^(mês|mes|competência|meta)/i.test(String(c || '')))
          ) {
            headerRow = linhaInicio
            linhaInicio = linhaInicio + 1
          }
          const colunasBloco = (matriz[headerRow] || []).map((c: any) => String(c || ''))
          const linhasDoBloco: Record<string, any>[] = []
          for (let lr = linhaInicio; lr <= linhaInicio + 11 && lr < matriz.length; lr++) {
            const rData = matriz[lr]
            if (Array.isArray(rData)) {
              const obj: Record<string, any> = { __ANO_BLOCO__: p.ano }
              colunasBloco.forEach((colName, cIdx) => {
                obj[colName || `Col_${cIdx}`] = rData[cIdx]
              })
              linhasDoBloco.push(obj)
            }
          }
          return {
            anoDetectado: p.ano,
            headerRowIndex: headerRow,
            colunas: colunasBloco,
            linhasBrutas: linhasDoBloco,
          }
        })
      }
    }

    const colunasGerais: string[] = []
    const primeiraLinha = matriz[0] || []
    for (let c = 0; c < primeiraLinha.length; c++) {
      colunasGerais.push(String(primeiraLinha[c] || `Coluna_${c + 1}`))
    }

    const mapaFinal: MapaAbaLojaFixa | undefined = mapaFixo
      ? {
          ...mapaFixo,
          blocos: blocosAjustados || mapaFixo.blocos,
        }
      : undefined

    abas.push({
      nome: sheetName,
      colunas: colunasGerais,
      linhasBrutas: matriz.map((row) => ({ ...row })),
      lojaDetectada,
      headerRowIndex: 0,
      blocos: blocosDetectados,
      mapaFixo: mapaFinal,
    })
  }

  return abas
}

/**
 * Processa TODAS as abas do workbook consumindo o mapa determinístico fixo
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

  for (const aba of abas) {
    const loja = aba.lojaDetectada || reconciliarAbaComLoja(aba.nome, lojas)
    if (!loja) {
      abasSemLoja.push(aba.nome)
      continue
    }

    let linhas: LinhaMetaImportada[] = []

    // Prioridade total: Processamento Determinístico com Mapa Fixo
    const mapaFixo = aba.mapaFixo || buscarMapaFixoPorAba(aba.nome)
    if (mapaFixo && Array.isArray(aba.linhasBrutas) && aba.linhasBrutas.length > 0) {
      const matriz: any[][] = aba.linhasBrutas.map((item) => {
        if (Array.isArray(item)) return item
        return Object.values(item)
      })

      linhas = processarAbaComMapaFixo(matriz, mapaFixo, loja, aba.nome)
    }

    // Se o mapa fixo não gerou linhas, sinaliza ano indefinido / erro na pré-visualização
    if (linhas.length === 0) {
      linhas = [
        {
          idTemp: `erro_${aba.nome}_1`,
          lojaId: loja.id,
          lojaCodigo: loja.codigo,
          lojaNome: loja.nome,
          abaOrigem: aba.nome,
          ano: 0,
          mes: 1,
          competencia: 'ano_indefinido-01',
          mesNome: 'Janeiro',
          statusValido: false,
          erros: ['Aba fora do mapa fixo determinístico ou dados sem ano detectável'],
          avisos: [],
          valoresOriginais: {},
        },
      ]
    }

    const codModelo = mapaFixo?.modelo || 'cacau_pingo'
    const validas = linhas.filter((l) => l.statusValido)
    const erros = linhas.filter((l) => !l.statusValido)
    const anos = Array.from(new Set(linhas.map((l) => l.ano))).sort()
    const comps = Array.from(new Set(linhas.map((l) => l.competencia))).sort()

    const totalFat = validas.reduce((acc, l) => acc + (l.realizado_faturamento || 0), 0)
    const totalM1 = validas.reduce((acc, l) => acc + (l.meta_1 || 0), 0)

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
    })

    todasLinhasMapeadas.push(...linhas)
  }

  const linhasValidasCount = todasLinhasMapeadas.filter((l) => l.statusValido).length
  const linhasComErroCount = todasLinhasMapeadas.filter((l) => !l.statusValido).length

  return {
    abas,
    linhasMapeadas: todasLinhasMapeadas,
    colunasDetectadas: [],
    linhasValidasCount,
    linhasComErroCount,
    consolidadoLojas,
    abasSemLoja,
  }
}

/**
 * Funções mantidas para compatibilidade com a UI e testes
 */
export function autoMapearColunas(
  colunas: string[],
  modeloCodigo: CodigoModeloOperacao | string,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const col of colunas) {
    const c = col.trim().toLowerCase()
    // Ignora qualquer coluna percentual de comparativo / atingimento
    if (
      c.includes('%') ||
      c.includes('ating') ||
      c.includes('cresc') ||
      c.includes('2025/2024') ||
      c.includes('26/25') ||
      c.includes('aa/at')
    ) {
      if (/(desconto.*%|%\s*desconto|% desc)/i.test(c)) {
        if (!map.realizado_desconto_percentual) map.realizado_desconto_percentual = col
      }
      continue
    }
    if (/^(mês|mes|competencia|competência|periodo)/i.test(c)) {
      if (!map.competencia) map.competencia = col
    } else if (/^ano\b/i.test(c)) {
      if (!map.ano) map.ano = col
    } else if (/(meta\s*1\b|\bm1\b|meta_1)/i.test(c)) {
      if (!map.meta_1) map.meta_1 = col
    } else if (/(meta\s*2\b|\bm2\b|meta_2)/i.test(c)) {
      if (!map.meta_2) map.meta_2 = col
    } else if (/(meta\s*3\b|\bm3\b|meta_3)/i.test(c)) {
      if (!map.meta_3) map.meta_3 = col
    } else if (
      /(realizado|fat.*real|fat.*liq|faturamento liquido|real)/i.test(c) &&
      !c.includes('meta')
    ) {
      if (!map.realizado_faturamento) map.realizado_faturamento = col
    } else if (
      /(tíquetes|tiquetes|qtde.*ticket|tickets|ticket)/i.test(c) &&
      !c.includes('médio') &&
      !c.includes('medio')
    ) {
      if (!map.realizado_tickets) map.realizado_tickets = col
    } else if (/(tm|ticket\s*médio|ticket\s*medio)/i.test(c)) {
      if (!map.realizado_tm) map.realizado_tm = col
    } else if (/desc/i.test(c)) {
      if (!map.realizado_desconto_valor) map.realizado_desconto_valor = col
    } else if (/(volume|pin\b)/i.test(c)) {
      if (!map.realizado_volume) map.realizado_volume = col
    } else if (/\bpm\b/i.test(c)) {
      if (!map.realizado_pm) map.realizado_pm = col
    } else if (/(p\/a|\bpa\b)/i.test(c)) {
      if (!map.realizado_pa) map.realizado_pa = col
    }
  }
  return map
}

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

    let ano = raw.__ANO_BLOCO__ ? Number(raw.__ANO_BLOCO__) : 0
    let mes = 0

    const campoComp = mapeamento.competencia ? raw[mapeamento.competencia] : null
    let campoAno = mapeamento.ano ? raw[mapeamento.ano] : null

    if (campoAno !== null && campoAno !== undefined && campoAno !== '') {
      const a = extrairAnoDeTextoOuCelula(campoAno)
      if (a && a >= 2000 && a <= 2100) ano = a
    }

    if (campoComp !== null && campoComp !== undefined && campoComp !== '') {
      const parsed = parseMesAno(campoComp, ano || anoPadrao || 0)
      if (parsed) {
        ano = parsed.ano || ano || 0
        mes = parsed.mes
      }
    } else if (index >= 1 && index <= 12) {
      mes = index
      ano = ano || anoPadrao || 0
    }

    if (!ano || ano < 2000) {
      ano = 0
      erros.push('Ano não identificado: bloco anual ou competência não identificados na planilha')
    }

    const getVal = (chave: string) => {
      const col = mapeamento[chave]
      return col ? parseNumeroBR(raw[col]) : 0
    }

    const meta_1 = arredondarPrecisao(getVal('meta_1'), 2)
    const meta_2 = arredondarPrecisao(getVal('meta_2'), 2)
    const meta_3 = arredondarPrecisao(getVal('meta_3'), 2)
    const realizado_faturamento = arredondarPrecisao(getVal('realizado_faturamento'), 2)
    const realizado_tickets = arredondarPrecisao(getVal('realizado_tickets'), 0)
    let realizado_tm = arredondarPrecisao(getVal('realizado_tm'), 2)
    if (!realizado_tm && realizado_faturamento > 0 && realizado_tickets > 0) {
      realizado_tm = arredondarPrecisao(realizado_faturamento / realizado_tickets, 2)
    }

    const realizado_desconto_valor = arredondarPrecisao(getVal('realizado_desconto_valor'), 2)
    let rawDescPerc = getVal('realizado_desconto_percentual')
    if (rawDescPerc > 0 && rawDescPerc < 1) rawDescPerc = rawDescPerc * 100
    const realizado_desconto_percentual = arredondarPrecisao(rawDescPerc, 2)

    const realizado_volume = arredondarPrecisao(getVal('realizado_volume'), 0)
    const realizado_pm = arredondarPrecisao(getVal('realizado_pm'), 2)
    const realizado_pa = arredondarPrecisao(getVal('realizado_pa'), 2)

    const mesStr = mes > 0 ? String(mes).padStart(2, '0') : '00'
    const competencia = ano > 0 && mes > 0 ? `${ano}-${mesStr}` : `ano_indefinido-${mesStr}`
    const mesNome = mes >= 1 && mes <= 12 ? MESES_NOMES[mes - 1] : `Mês ${mes}`

    resultado.push({
      idTemp: `linha_${abaOrigem}_${ano}_${mes}_${index}`,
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
