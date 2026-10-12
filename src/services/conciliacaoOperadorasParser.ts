import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import { ColunaMatrizKey, COLUNAS_MATRIZ } from './conciliacaoMatrizService'

/**
 * Interface do resumo agrupado por dia para a fonte importada
 */
export interface ResumoConciliacaoDia {
  dataIso: string // YYYY-MM-DD
  valores: Partial<Record<ColunaMatrizKey, number>>
  taxas: {
    totalTaxas: number
    taxasPorColuna?: Partial<Record<ColunaMatrizKey, number>>
    taxasPorBandeira?: Record<string, number>
    detalhesTaxas?: Record<string, number>
  }
  totalBrutoDia: number
  totalLiquidoDia: number
  quantidadeTransacoes: number
}

export interface EstatisticasLinhasParse {
  totalLinhasArquivo: number
  linhaCabecalhoIndex: number
  linhasLidas: number
  linhasValidas: number
  linhasDescartadas: number
  motivosDescarte: Record<string, number>
}

export type FonteConciliacaoOperadora = 'cielo' | 'pix_cielo' | 'pix_rede' | 'alelo' | 'ifood'

export interface ResultadoParseConciliacaoOperadora {
  fonte: FonteConciliacaoOperadora
  lojaIdentificada?: {
    cnpj?: string
    estabelecimento?: string
    nome?: string
    lojaIdSugerida?: string
  }
  periodo: {
    dataInicio: string
    dataFim: string
    diasTotal: number
  }
  dias: ResumoConciliacaoDia[]
  totais: {
    totalBruto: number
    totalTaxas: number
    totalLiquido: number
    totalTransacoes: number
    taxasPorBandeira?: Record<string, number>
  }
  estatisticas?: EstatisticasLinhasParse
  linhasComErro?: string[]
}

/**
 * Normaliza qualquer valor de célula em número ponto-flutuante seguro
 */
export function parseNumeroSeguro(val: any): number {
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : val
  }
  if (!val) return 0
  const str = String(val).trim()
  if (!str) return 0

  // Se já tem formato numérico JS tipo "-12.34" ou "12.34"
  if (/^-?\d+(\.\d+)?$/.test(str)) {
    const num = parseFloat(str)
    return isNaN(num) ? 0 : num
  }

  // Se tem sinal negativo na frente ou atrás (ex.: "2644.44-" ou "- 2644.44" ou "(123,45)")
  let isNegativo = false
  let tratada = str
  if (tratada.startsWith('(') && tratada.endsWith(')')) {
    isNegativo = true
    tratada = tratada.slice(1, -1)
  }
  if (tratada.includes('-')) {
    isNegativo = true
    tratada = tratada.replace(/-/g, '')
  }

  // Remove caracteres monetários, espaços não-quebráveis e símbolos
  tratada = tratada.replace(/[R$\s\u00A0]/g, '')

  // Formato com ambos separadores (, e .)
  if (tratada.includes(',') && tratada.includes('.')) {
    const lastComma = tratada.lastIndexOf(',')
    const lastDot = tratada.lastIndexOf('.')
    if (lastComma > lastDot) {
      // Padrão brasileiro tipo "1.234,56" ou "219.531,01"
      tratada = tratada.replace(/\./g, '').replace(',', '.')
    } else {
      // Padrão americano tipo "1,234.56"
      tratada = tratada.replace(/,/g, '')
    }
  } else if (tratada.includes(',') && !tratada.includes('.')) {
    // Apenas vírgula: "1234,56" ou "150,50" -> vírgula decimal
    tratada = tratada.replace(',', '.')
  } else if (tratada.includes('.') && !tratada.includes(',')) {
    // Apenas ponto: pode ser decimal "1234.56" ou milhar puro "1.234"
    // Se tiver múltiplos pontos (ex: "1.234.567"), são pontos de milhar
    const partes = tratada.split('.')
    if (partes.length > 2) {
      tratada = tratada.replace(/\./g, '')
    }
    // Se tiver exatamente um ponto e 3 dígitos após o ponto sem outra pista,
    // mas na Cielo os valores são decimais com 2 casas (ex: "32.98", "100.00").
    // O padrão float JS já trata adequadamente.
  }

  const parsed = parseFloat(tratada)
  if (isNaN(parsed)) return 0
  return isNegativo ? -Math.abs(parsed) : parsed
}

/**
 * Normaliza data DD/MM/AAAA ou serial Excel para YYYY-MM-DD
 */
export function normalizarDataConciliacao(val: any): string {
  if (!val) return ''
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return ''
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // Número serial Excel (ex.: 46266 = ~set/2026)
  if (typeof val === 'number') {
    const dataJs = new Date(Math.round((val - 25569) * 86400 * 1000))
    if (!isNaN(dataJs.getTime())) {
      const y = dataJs.getUTCFullYear()
      const m = String(dataJs.getUTCMonth() + 1).padStart(2, '0')
      const d = String(dataJs.getUTCDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    }
  }

  const str = String(val).trim()
  if (!str) return ''

  // YYYY-MM-DD ou YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (isoMatch) {
    const y = isoMatch[1]
    const m = isoMatch[2].padStart(2, '0')
    const d = isoMatch[3].padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // DD/MM/AAAA ou DD-MM-AAAA
  const brMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/)
  if (brMatch) {
    const d = brMatch[1].padStart(2, '0')
    const m = brMatch[2].padStart(2, '0')
    const y = brMatch[3]
    return `${y}-${m}-${d}`
  }

  // DD/MM/AA (ano com 2 dígitos)
  const brMatch2 = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/)
  if (brMatch2) {
    const d = brMatch2[1].padStart(2, '0')
    const m = brMatch2[2].padStart(2, '0')
    const y = parseInt(brMatch2[3], 10) > 50 ? `19${brMatch2[3]}` : `20${brMatch2[3]}`
    return `${y}-${m}-${d}`
  }

  return ''
}

/**
 * Encontra índice de cabeçalho por correspondência parcial ou exata (case insensitive)
 */
/**
 * Encontra índice de cabeçalho respeitando estritamente a PRIORIDADE DOS TERMOS:
 * Para cada termo na ordem fornecida, varre todas as colunas do cabeçalho
 * (primeiro correspondência exata, depois parcial). Só avança para o próximo termo
 * se nenhum casar. Garante que "VALOR PAGO PELO CLIENTE (R$)" tenha precedência
 * sobre "VALOR DOS ITENS (R$)", evitando captura de coluna errada independente da ordem das colunas.
 */
function normalizarTextoColuna(texto: any): string {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/**
 * Encontra índice de cabeçalho por correspondência EXATA por prioridade de termos.
 * NUNCA faz correspondência parcial por substring, evitando que "valor" case em "valor saque"
 * ou que "data" case em "data fiscal".
 */
function encontrarIndiceExatoCabecalho(cabecalho: string[], ...termos: string[]): number {
  const normCols = cabecalho.map(normalizarTextoColuna)
  for (const t of termos) {
    const normT = normalizarTextoColuna(t)
    if (!normT) continue
    const idx = normCols.findIndex((c) => c === normT)
    if (idx >= 0) return idx
  }
  return -1
}

function encontrarIndiceCabecalho(cabecalho: string[], ...termos: string[]): number {
  const normCols = cabecalho.map(normalizarTextoColuna)

  for (const t of termos) {
    const normT = normalizarTextoColuna(t)
    if (!normT) continue

    // 1ª tentativa para este termo: correspondência exata
    const idxExato = normCols.findIndex((c) => c === normT)
    if (idxExato >= 0) return idxExato

    // 2ª tentativa para este termo: coluna contém o termo ou termo contém a coluna
    const idxParcial = normCols.findIndex((c) => c.includes(normT))
    if (idxParcial >= 0) return idxParcial
  }

  return -1
}

// ============================================================================
// 1. PARSER CIELO / MASTER
// Conforme ANALISE_CONCILIACAO.md seção 3
// ============================================================================

export function parseCieloWorkbook(fileBuffer: ArrayBuffer): ResultadoParseConciliacaoOperadora {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  if (rows.length === 0) {
    throw new Error('Arquivo Cielo está vazio.')
  }

  // Localiza a linha do cabeçalho procurando "Data da venda" ou combinações comuns da Cielo.
  // Varre até 50 linhas para acomodar blocos de cabeçalho, ouvidoria, filtros e totalizadores no topo.
  let idxHeader = -1
  const limiteBusca = Math.min(rows.length, 50)
  for (let r = 0; r < limiteBusca; r++) {
    const rowStr = rows[r]
      .map((c) =>
        String(c)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, ''),
      )
      .join(' ')
    // Exclui a linha de resumo/filtros ("Filtros: Data da venda: ...")
    if (rowStr.includes('filtros:') || rowStr.includes('totalizador')) {
      continue
    }
    const temData =
      rowStr.includes('data da venda') ||
      rowStr.includes('data de venda') ||
      rowStr.includes('data venda')
    const temFormaOuValor =
      rowStr.includes('forma de pagamento') ||
      rowStr.includes('valor bruto') ||
      rowStr.includes('bandeira')
    if (temData && temFormaOuValor) {
      idxHeader = r
      break
    }
  }

  if (idxHeader === -1) {
    throw new Error(
      'Cabeçalho da Cielo não identificado. Esperado colunas como: "Data da venda", "Forma de pagamento", "Valor bruto".',
    )
  }

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxData = encontrarIndiceCabecalho(header, 'data da venda', 'data de venda', 'data venda')
  const idxFormaPgto = encontrarIndiceCabecalho(header, 'forma de pagamento', 'forma pgto')
  const idxParcelas = encontrarIndiceCabecalho(
    header,
    'quantidade total de parcelas',
    'quantidade de parcelas',
    'total de parcelas',
    'qtd parcelas',
    'total parcelas',
    'parcelas',
    'parcela',
  )
  const idxBandeira = encontrarIndiceCabecalho(header, 'bandeira')
  const idxValorBruto = encontrarIndiceCabecalho(header, 'valor bruto', 'vr bruto', 'vlr bruto')
  const idxTaxa = encontrarIndiceCabecalho(
    header,
    'taxa/tarifa',
    'total de taxas',
    'valor da taxa administrativa (mdr)',
    'taxa de administracao',
    'taxa',
    'tarifa',
  )
  const idxValorLiquido = encontrarIndiceCabecalho(
    header,
    'valor liquido',
    'vr liquido',
    'vlr liquido',
  )
  const idxTerminal = encontrarIndiceCabecalho(
    header,
    'numero da maquina',
    'numero do terminal/logico',
    'terminal',
    'logico',
  )
  const idxCanal = encontrarIndiceCabecalho(
    header,
    'canal da venda',
    'canal de venda',
    'tipo de captura',
    'modalidade',
  )
  const idxStatus = encontrarIndiceCabecalho(header, 'status da venda', 'status')
  const idxEstab = encontrarIndiceCabecalho(header, 'estabelecimento', 'codigo do estabelecimento')
  const idxCnpj = encontrarIndiceCabecalho(
    header,
    'cpf/cnpj do estabelecimento',
    'cpf/cnpj',
    'cnpj',
  )
  const idxNomeDestino = encontrarIndiceCabecalho(
    header,
    'instituicao de destino',
    'nome da instituicao de destino',
    'razao social',
  )

  let cnpjDetectado = ''
  let estabDetectado = ''
  let nomeDestinoDetectado = ''

  const diasMap = new Map<
    string,
    {
      valores: Partial<Record<ColunaMatrizKey, number>>
      taxasPorColuna: Partial<Record<ColunaMatrizKey, number>>
      taxasPorBandeira: Record<string, number>
      totalTaxas: number
      totalBruto: number
      totalLiquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0
  const taxasPorBandeiraGeral: Record<string, number> = {}
  const linhasComErro: string[] = []

  let linhasLidas = 0
  let linhasValidas = 0
  let linhasDescartadas = 0
  const motivosDescarte: Record<string, number> = {}

  const registrarDescarte = (motivo: string) => {
    linhasDescartadas++
    motivosDescarte[motivo] = (motivosDescarte[motivo] || 0) + 1
  }

  for (let r = idxHeader + 1; r < rows.length; r++) {
    linhasLidas++
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) {
      registrarDescarte('Linha vazia')
      continue
    }

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) {
      registrarDescarte('Data inválida ou ausente (rodapé/totalizador)')
      continue
    }

    if (!cnpjDetectado && idxCnpj >= 0 && row[idxCnpj]) cnpjDetectado = String(row[idxCnpj]).trim()
    if (!estabDetectado && idxEstab >= 0 && row[idxEstab])
      estabDetectado = String(row[idxEstab]).trim()
    if (!nomeDestinoDetectado && idxNomeDestino >= 0 && row[idxNomeDestino])
      nomeDestinoDetectado = String(row[idxNomeDestino]).trim()

    // Status da venda: se explicitamente reprovada/cancelada/não autorizada, descarta
    if (idxStatus >= 0) {
      const statusVenda = String(row[idxStatus] || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      if (
        statusVenda.includes('nao aprovad') ||
        statusVenda.includes('cancelad') ||
        statusVenda.includes('rejeitad') ||
        statusVenda.includes('negad') ||
        statusVenda.includes('desfeit')
      ) {
        registrarDescarte(`Venda não aprovada/cancelada (${row[idxStatus]})`)
        continue
      }
    }

    const formaPgto = (idxFormaPgto >= 0 ? String(row[idxFormaPgto] || '') : '').toLowerCase()
    const bandeira = (idxBandeira >= 0 ? String(row[idxBandeira] || '') : '').toLowerCase()
    const canal = (idxCanal >= 0 ? String(row[idxCanal] || '') : '').toLowerCase()
    const terminal = (idxTerminal >= 0 ? String(row[idxTerminal] || '') : '').toLowerCase()
    // Normalização sem acentos para classificação determinística
    const normForma = formaPgto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    const normBandeira = bandeira
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    const normCanal = canal
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    const normTerminal = terminal
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()

    // Extração segura do número de parcelas:
    // Se a coluna for "Parcela" (ex: "1/3"), extrai o denominador total ou o valor numérico
    let parcelasNum = 1
    if (idxParcelas >= 0 && row[idxParcelas] !== undefined && row[idxParcelas] !== '') {
      const strParc = String(row[idxParcelas]).trim()
      if (strParc.includes('/')) {
        const partes = strParc.split('/')
        const denom = parseInt(partes[1], 10)
        if (!isNaN(denom) && denom > 0) {
          parcelasNum = denom
        }
      } else {
        const pVal = parseInt(strParc, 10)
        if (!isNaN(pVal) && pVal > 0) {
          parcelasNum = pVal
        }
      }
    }

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) {
      registrarDescarte('Valor bruto zerado sem taxa')
      continue
    }

    // Identificação de POS vs TEF:
    // Na Cielo real: canal da venda = "TEF" ou "Máquina" / "POS"
    // Terminais POS comuns começam com 'pos' ou canal 'maquina' ou 'pos'
    const isPos =
      normCanal.includes('pos') ||
      normCanal.includes('maquina') ||
      normTerminal.includes('pos') ||
      normTerminal.startsWith('pos')

    // Mapeamento exato de ColunaMatrizKey:
    // "CARTAO CREDITO" parcelas=1 → Créd TEF 1x; parcelas>1 → Créd TEF Parc;
    // "CARTAO DEBITO" → Débito TEF
    let colKey: ColunaMatrizKey = 'cartaoCred1x'

    if (normForma.includes('pix') || normBandeira.includes('pix')) {
      // PIX Cielo mapeado para PIX TEF (conforme decisão do usuário)
      colKey = isPos ? 'pixPos' : 'pixTef'
    } else if (
      normForma.includes('voucher') ||
      normForma.includes('refeicao') ||
      normForma.includes('alimentacao') ||
      normBandeira.includes('alelo') ||
      normBandeira.includes('ticket') ||
      normBandeira.includes('sodexo')
    ) {
      colKey = 'alimentacaoTef'
    } else if (normForma.includes('debito') || normForma.includes('deb')) {
      // Regra do usuário: CARTAO CIELO grava em CARTÕES TEF (Débito TEF)
      colKey = isPos ? 'posDeb' : 'cartaoDebTef'
    } else if (normForma.includes('credito') || normForma.includes('cred')) {
      // Regra explícita do usuário:
      // "CARTAO CREDITO" parcelas=1 → Créd TEF 1x; parcelas>1 → Créd TEF Parc
      const isParcelado =
        parcelasNum > 1 || normForma.includes('parc') || normForma.includes('parcelad')
      if (isParcelado) {
        colKey = isPos ? 'posCredParc' : 'cartaoCredParc'
      } else {
        colKey = isPos ? 'posCred' : 'cartaoCred1x'
      }
    } else {
      // Fallback determinístico
      colKey = parcelasNum > 1 ? 'cartaoCredParc' : 'cartaoCred1x'
    }

    // Nome padronizado da bandeira para taxas por tipo/bandeira
    const nomeBandeira =
      (idxBandeira >= 0 && row[idxBandeira] ? String(row[idxBandeira]).trim() : '') || 'Outras'

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, {
        valores: {},
        taxasPorColuna: {},
        taxasPorBandeira: {},
        totalTaxas: 0,
        totalBruto: 0,
        totalLiquido: 0,
        transacoes: 0,
      })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.valores[colKey] = Math.round(((diaRec.valores[colKey] || 0) + bruto) * 100) / 100
    diaRec.taxasPorColuna[colKey] =
      Math.round(((diaRec.taxasPorColuna[colKey] || 0) + taxa) * 100) / 100
    if (taxa > 0) {
      diaRec.taxasPorBandeira[nomeBandeira] =
        Math.round(((diaRec.taxasPorBandeira[nomeBandeira] || 0) + taxa) * 100) / 100
      taxasPorBandeiraGeral[nomeBandeira] =
        Math.round(((taxasPorBandeiraGeral[nomeBandeira] || 0) + taxa) * 100) / 100
    }
    diaRec.totalTaxas = Math.round((diaRec.totalTaxas + taxa) * 100) / 100
    diaRec.totalBruto = Math.round((diaRec.totalBruto + bruto) * 100) / 100
    diaRec.totalLiquido = Math.round((diaRec.totalLiquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
    linhasValidas++
  }

  const diasOrdenados: ResumoConciliacaoDia[] = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: info.valores,
      taxas: {
        totalTaxas: info.totalTaxas,
        taxasPorColuna: info.taxasPorColuna,
        taxasPorBandeira: info.taxasPorBandeira,
      },
      totalBrutoDia: info.totalBruto,
      totalLiquidoDia: info.totalLiquido,
      quantidadeTransacoes: info.transacoes,
    }))

  const datas = diasOrdenados.map((d) => d.dataIso)

  return {
    fonte: 'cielo',
    lojaIdentificada: {
      cnpj: cnpjDetectado,
      estabelecimento: estabDetectado,
      nome: nomeDestinoDetectado,
    },
    periodo: {
      dataInicio: datas[0] || '',
      dataFim: datas[datas.length - 1] || '',
      diasTotal: diasOrdenados.length,
    },
    dias: diasOrdenados,
    totais: {
      totalBruto: Math.round(totalBrutoGeral * 100) / 100,
      totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
      totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
      totalTransacoes: totalTransacoesGeral,
      taxasPorBandeira: taxasPorBandeiraGeral,
    },
    estatisticas: {
      totalLinhasArquivo: rows.length,
      linhaCabecalhoIndex: idxHeader,
      linhasLidas,
      linhasValidas,
      linhasDescartadas,
      motivosDescarte,
    },
    linhasComErro,
  }
}

// ============================================================================
// 2. PARSER ALELO / PARCEIROS
// Conforme ANALISE_CONCILIACAO.md seção 4
// ============================================================================

export function parseAleloWorkbook(fileBuffer: ArrayBuffer): ResultadoParseConciliacaoOperadora {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  if (rows.length === 0) {
    throw new Error('Arquivo Alelo está vazio.')
  }

  let idxHeader = -1
  const limiteBusca = Math.min(rows.length, 50)
  for (let r = 0; r < limiteBusca; r++) {
    const rowStr = rows[r]
      .map((c) =>
        String(c)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, ''),
      )
      .join(' ')
    // Exclui filtros ou totalizadores
    if (rowStr.includes('filtros:') || rowStr.includes('totalizador')) {
      continue
    }
    const temData =
      rowStr.includes('data da venda') ||
      rowStr.includes('data de venda') ||
      rowStr.includes('data venda')
    const temParceiroOuValor =
      rowStr.includes('valor bruto') ||
      rowStr.includes('parceiro') ||
      rowStr.includes('bandeira') ||
      rowStr.includes('forma de pagamento')
    if (temData && temParceiroOuValor) {
      idxHeader = r
      break
    }
  }

  if (idxHeader === -1) {
    throw new Error(
      'Cabeçalho da Alelo não identificado. Esperado colunas como: "Data da venda", "Valor bruto", "Bandeira".',
    )
  }

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxData = encontrarIndiceCabecalho(header, 'data da venda', 'data de venda', 'data venda')
  const idxBandeira = encontrarIndiceCabecalho(header, 'bandeira', 'parceiro')
  const idxValorBruto = encontrarIndiceCabecalho(header, 'valor bruto', 'vr bruto', 'vlr bruto')
  const idxTaxa = encontrarIndiceCabecalho(
    header,
    'taxa/tarifa',
    'total de taxas',
    'valor da taxa administrativa (mdr)',
    'taxa de administracao',
    'taxa',
    'tarifa',
  )
  const idxValorLiquido = encontrarIndiceCabecalho(
    header,
    'valor liquido',
    'vr liquido',
    'vlr liquido',
  )
  const idxStatus = encontrarIndiceCabecalho(header, 'status da venda', 'status')
  const idxCnpj = encontrarIndiceCabecalho(
    header,
    'cpf/cnpj do estabelecimento',
    'cpf/cnpj',
    'cnpj',
  )
  const idxEstab = encontrarIndiceCabecalho(header, 'estabelecimento', 'codigo do estabelecimento')

  let cnpjDetectado = ''
  let estabDetectado = ''

  const diasMap = new Map<
    string,
    {
      bruto: number
      taxas: number
      taxasPorBandeira: Record<string, number>
      liquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0
  const taxasPorBandeiraGeral: Record<string, number> = {}

  let linhasLidas = 0
  let linhasValidas = 0
  let linhasDescartadas = 0
  const motivosDescarte: Record<string, number> = {}

  const registrarDescarte = (motivo: string) => {
    linhasDescartadas++
    motivosDescarte[motivo] = (motivosDescarte[motivo] || 0) + 1
  }

  for (let r = idxHeader + 1; r < rows.length; r++) {
    linhasLidas++
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) {
      registrarDescarte('Linha vazia')
      continue
    }

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) {
      registrarDescarte('Data inválida ou ausente (rodapé/totalizador)')
      continue
    }

    if (!cnpjDetectado && idxCnpj >= 0 && row[idxCnpj]) cnpjDetectado = String(row[idxCnpj]).trim()
    if (!estabDetectado && idxEstab >= 0 && row[idxEstab])
      estabDetectado = String(row[idxEstab]).trim()

    // Status da venda no relatório Alelo: "Aprovada" vs "Não aprovada"
    if (idxStatus >= 0) {
      const statusVenda = String(row[idxStatus] || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      if (
        statusVenda.includes('nao aprovad') ||
        statusVenda.includes('cancelad') ||
        statusVenda.includes('rejeitad') ||
        statusVenda.includes('negad') ||
        statusVenda.includes('desfeit')
      ) {
        registrarDescarte(`Venda não aprovada/cancelada (${row[idxStatus]})`)
        continue
      }
    }

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) {
      registrarDescarte('Valor bruto zerado sem taxa')
      continue
    }

    const nomeBandeira =
      (idxBandeira >= 0 && row[idxBandeira] ? String(row[idxBandeira]).trim() : '') || 'Alelo'

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, taxasPorBandeira: {}, liquido: 0, transacoes: 0 })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.bruto = Math.round((diaRec.bruto + bruto) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxa) * 100) / 100
    if (taxa > 0) {
      diaRec.taxasPorBandeira[nomeBandeira] =
        Math.round(((diaRec.taxasPorBandeira[nomeBandeira] || 0) + taxa) * 100) / 100
      taxasPorBandeiraGeral[nomeBandeira] =
        Math.round(((taxasPorBandeiraGeral[nomeBandeira] || 0) + taxa) * 100) / 100
    }
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
    linhasValidas++
  }

  const diasOrdenados: ResumoConciliacaoDia[] = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: {
        alimentacaoTef: info.bruto,
      },
      taxas: {
        totalTaxas: info.taxas,
        taxasPorColuna: {
          alimentacaoTef: info.taxas,
        },
        taxasPorBandeira: info.taxasPorBandeira,
      },
      totalBrutoDia: info.bruto,
      totalLiquidoDia: info.liquido,
      quantidadeTransacoes: info.transacoes,
    }))

  const datas = diasOrdenados.map((d) => d.dataIso)

  return {
    fonte: 'alelo',
    lojaIdentificada: {
      cnpj: cnpjDetectado,
      estabelecimento: estabDetectado,
    },
    periodo: {
      dataInicio: datas[0] || '',
      dataFim: datas[datas.length - 1] || '',
      diasTotal: diasOrdenados.length,
    },
    dias: diasOrdenados,
    totais: {
      totalBruto: Math.round(totalBrutoGeral * 100) / 100,
      totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
      totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
      totalTransacoes: totalTransacoesGeral,
      taxasPorBandeira: taxasPorBandeiraGeral,
    },
    estatisticas: {
      totalLinhasArquivo: rows.length,
      linhaCabecalhoIndex: idxHeader,
      linhasLidas,
      linhasValidas,
      linhasDescartadas,
      motivosDescarte,
    },
  }
}

// ============================================================================
// 3. PARSER IFOOD (RELATÓRIO DE PEDIDOS)
// Conforme ANALISE_CONCILIACAO.md seção 2
// Usa VALOR DOS ITENS (R$) como bruto da conciliação; taxas gravadas à parte
// ============================================================================

export function parseIfoodConciliacaoWorkbook(
  fileBuffer: ArrayBuffer,
): ResultadoParseConciliacaoOperadora {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  if (rows.length === 0) {
    throw new Error('Arquivo iFood está vazio.')
  }

  let idxHeader = -1
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const rowStr = rows[r].map((c) => String(c).toLowerCase()).join(' ')
    if (
      rowStr.includes('id completo do pedido') ||
      rowStr.includes('id do pedido') ||
      (rowStr.includes('valor dos itens') &&
        (rowStr.includes('taxa') || rowStr.includes('pedido'))) ||
      (rowStr.includes('status final') && rowStr.includes('total'))
    ) {
      idxHeader = r
      break
    }
  }

  if (idxHeader === -1) {
    throw new Error(
      'Cabeçalho do iFood não identificado. Esperado: "ID COMPLETO DO PEDIDO", "VALOR DOS ITENS (R$)", "TAXAS DO IFOOD (R$)".',
    )
  }

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxData = encontrarIndiceCabecalho(
    header,
    'data e hora do pedido',
    'data do pedido',
    'data',
  )
  const idxFormaPgto = encontrarIndiceCabecalho(
    header,
    'forma de pagamento',
    'forma pgto',
    'pagamento',
  )
  const idxValorItens = encontrarIndiceCabecalho(
    header,
    'valor pago pelo cliente (r$)',
    'total pago pelo cliente (r$)',
    'total pago pelo cliente',
    'valor pago pelo cliente',
    'valor dos itens (r$)',
    'valor dos itens',
    'total dos itens',
    'valor total dos itens',
    'valor pedido',
  )
  const idxTaxasIfood = encontrarIndiceCabecalho(
    header,
    'taxas do ifood (r$)',
    'taxas do ifood',
    'taxa ifood',
    'taxas e comissoes',
    'total de taxas',
    'taxa',
  )
  const idxLiquido = encontrarIndiceCabecalho(
    header,
    'total liquido do pedido (r$)',
    'total liquido',
    'valor liquido (r$)',
    'valor liquido',
  )
  const idxNomeLoja = encontrarIndiceCabecalho(header, 'nome da loja')
  const idxIdLoja = encontrarIndiceCabecalho(header, 'id da loja')
  const idxStatus = encontrarIndiceCabecalho(header, 'status final do pedido', 'status')

  let nomeLojaDetectada = ''
  let idLojaDetectado = ''

  const diasMap = new Map<
    string,
    {
      bruto: number
      taxas: number
      taxasPorBandeira: Record<string, number>
      liquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0
  const taxasPorBandeiraGeral: Record<string, number> = {}

  let linhasLidas = 0
  let linhasValidas = 0
  let linhasDescartadas = 0
  const motivosDescarte: Record<string, number> = {}

  const registrarDescarte = (motivo: string) => {
    linhasDescartadas++
    motivosDescarte[motivo] = (motivosDescarte[motivo] || 0) + 1
  }

  for (let r = idxHeader + 1; r < rows.length; r++) {
    linhasLidas++
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) {
      registrarDescarte('Linha vazia')
      continue
    }

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) {
      registrarDescarte('Data inválida ou ausente')
      continue
    }

    if (!nomeLojaDetectada && idxNomeLoja >= 0 && row[idxNomeLoja])
      nomeLojaDetectada = String(row[idxNomeLoja]).trim()
    if (!idLojaDetectado && idxIdLoja >= 0 && row[idxIdLoja])
      idLojaDetectado = String(row[idxIdLoja]).trim()

    const status = (idxStatus >= 0 ? String(row[idxStatus] || '') : '').toLowerCase()
    // Se cancelado explicitamente sem valor, pode ser ignorado
    if (status.includes('cancelad') && !status.includes('concl')) {
      registrarDescarte(`Pedido cancelado (${row[idxStatus]})`)
      continue
    }

    const valorItens = idxValorItens >= 0 ? parseNumeroSeguro(row[idxValorItens]) : 0
    const taxas = idxTaxasIfood >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxasIfood])) : 0
    const liquido = idxLiquido >= 0 ? parseNumeroSeguro(row[idxLiquido]) : valorItens - taxas

    if (valorItens === 0 && taxas === 0) {
      registrarDescarte('Valor dos itens zerado')
      continue
    }

    const formaPgtoStr =
      (idxFormaPgto >= 0 && row[idxFormaPgto] ? String(row[idxFormaPgto]).trim() : '') || 'iFood'

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, taxasPorBandeira: {}, liquido: 0, transacoes: 0 })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.bruto = Math.round((diaRec.bruto + valorItens) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxas) * 100) / 100
    if (taxas > 0) {
      diaRec.taxasPorBandeira[formaPgtoStr] =
        Math.round(((diaRec.taxasPorBandeira[formaPgtoStr] || 0) + taxas) * 100) / 100
      taxasPorBandeiraGeral[formaPgtoStr] =
        Math.round(((taxasPorBandeiraGeral[formaPgtoStr] || 0) + taxas) * 100) / 100
    }
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += valorItens
    totalTaxasGeral += taxas
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
    linhasValidas++
  }

  const diasOrdenados: ResumoConciliacaoDia[] = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: {
        ifood: info.bruto,
      },
      taxas: {
        totalTaxas: info.taxas,
        taxasPorColuna: {
          ifood: info.taxas,
        },
        taxasPorBandeira: info.taxasPorBandeira,
      },
      totalBrutoDia: info.bruto,
      totalLiquidoDia: info.liquido,
      quantidadeTransacoes: info.transacoes,
    }))

  const datas = diasOrdenados.map((d) => d.dataIso)

  return {
    fonte: 'ifood',
    lojaIdentificada: {
      nome: nomeLojaDetectada,
      estabelecimento: idLojaDetectado,
    },
    periodo: {
      dataInicio: datas[0] || '',
      dataFim: datas[datas.length - 1] || '',
      diasTotal: diasOrdenados.length,
    },
    dias: diasOrdenados,
    totais: {
      totalBruto: Math.round(totalBrutoGeral * 100) / 100,
      totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
      totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
      totalTransacoes: totalTransacoesGeral,
      taxasPorBandeira: taxasPorBandeiraGeral,
    },
    estatisticas: {
      totalLinhasArquivo: rows.length,
      linhaCabecalhoIndex: idxHeader,
      linhasLidas,
      linhasValidas,
      linhasDescartadas,
      motivosDescarte,
    },
  }
}

// ============================================================================
// 4. PARSER REDE ("EXTRATO PARA SIMPLES CONFERÊNCIA", aba vendas)
// Conforme Tarefa (1):
// Arquivo transacional linha a linha, com metadados no topo (período, data de emissão,
// observações) antes do cabeçalho real — ignorar os metadados e localizar o cabeçalho verdadeiro.
// Colunas observadas: data da venda, hora, status da venda (considerar apenas linhas "pago"),
// valor da venda atualizado, modalidade/tipo (pix), taxa MDR, valor MDR, valor líquido, NSU/CV, ID Transação.
// Somar por dia da loja o valor e gravar na coluna PIX POS da CONCILIAÇÃO;
// taxas MDR por bandeira/tipo alimentam o cabeçalho de taxas por bandeira (no Pix é 0).
// ============================================================================

export function parseRedeWorkbook(
  fileBuffer: ArrayBuffer | string,
): ResultadoParseConciliacaoOperadora {
  let wb: XLSX.WorkBook
  if (typeof fileBuffer === 'string') {
    wb = XLSX.read(fileBuffer, { type: 'string' })
  } else {
    wb = XLSX.read(fileBuffer, { type: 'array' })
  }

  // Tenta localizar a aba "vendas" (case insensitive) ou usa a primeira aba
  let sheetName = wb.SheetNames[0]
  const abaVendas = wb.SheetNames.find((s) => s.toLowerCase().includes('venda'))
  if (abaVendas) {
    sheetName = abaVendas
  }
  const sheet = wb.Sheets[sheetName]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

  if (rows.length === 0) {
    throw new Error('Arquivo Rede está vazio.')
  }

  // Localizar o cabeçalho real ignorando metadados no topo
  // ("EXTRATO PARA SIMPLES CONFERÊNCIA", "PERÍODO:", "DATA DE EMISSÃO:", "Observação:...")
  let idxHeader = -1
  const limiteBusca = Math.min(rows.length, 50)
  for (let r = 0; r < limiteBusca; r++) {
    const rowStr = rows[r]
      .map((c) =>
        String(c || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, ''),
      )
      .join(' ')

    // Ignora linhas de metadados
    if (
      rowStr.includes('extrato para simples') ||
      rowStr.includes('periodo:') ||
      rowStr.includes('data de emissao:') ||
      rowStr.includes('observacao:')
    ) {
      continue
    }

    const temDataVenda =
      rowStr.includes('data da venda') ||
      rowStr.includes('data de venda') ||
      rowStr.includes('data venda')
    const temStatusOuValor =
      rowStr.includes('status') ||
      rowStr.includes('valor da venda') ||
      rowStr.includes('modalidade') ||
      rowStr.includes('valor mdr') ||
      rowStr.includes('taxa mdr')

    if (temDataVenda && temStatusOuValor) {
      idxHeader = r
      break
    }
  }

  if (idxHeader === -1) {
    throw new Error(
      'Cabeçalho do relatório Rede não identificado. Esperado: "Data da venda", "Status da venda", "Valor da venda atualizado" ou "Modalidade".',
    )
  }

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxData = encontrarIndiceCabecalho(
    header,
    'data da venda',
    'data de venda',
    'data venda',
    'data',
  )
  const idxStatus = encontrarIndiceCabecalho(header, 'status da venda', 'status venda', 'status')
  const idxValorAtualizado = encontrarIndiceCabecalho(
    header,
    'valor da venda atualizado',
    'valor atualizado',
    'valor da venda original',
    'valor da venda',
    'valor bruto',
    'valor',
  )
  const idxModalidade = encontrarIndiceCabecalho(header, 'modalidade', 'tipo', 'forma de pagamento')
  const idxTaxaMdr = encontrarIndiceCabecalho(header, 'taxa mdr', 'taxa', 'taxa/tarifa')
  const idxValorMdr = encontrarIndiceCabecalho(
    header,
    'valor total das taxas descontadas',
    'valor mdr',
    'mdr',
    'total de taxas',
    'taxa mdr valor',
  )
  const idxValorLiquido = encontrarIndiceCabecalho(
    header,
    'valor liquido',
    'vr liquido',
    'vlr liquido',
  )
  const idxBandeira = encontrarIndiceCabecalho(header, 'bandeira')
  const idxEstab = encontrarIndiceCabecalho(
    header,
    'numero do estabelecimento',
    'estabelecimento',
    'pv',
  )
  const idxIdTransacao = encontrarIndiceCabecalho(
    header,
    'id transacao',
    'id da transacao',
    'tid',
    'nsu/cv',
  )

  let estabDetectado = ''

  const diasMap = new Map<
    string,
    {
      bruto: number
      taxas: number
      taxasPorBandeira: Record<string, number>
      liquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0
  const taxasPorBandeiraGeral: Record<string, number> = {}

  let linhasLidas = 0
  let linhasValidas = 0
  let linhasDescartadas = 0
  const motivosDescarte: Record<string, number> = {}

  const registrarDescarte = (motivo: string) => {
    linhasDescartadas++
    motivosDescarte[motivo] = (motivosDescarte[motivo] || 0) + 1
  }

  for (let r = idxHeader + 1; r < rows.length; r++) {
    linhasLidas++
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) {
      registrarDescarte('Linha vazia')
      continue
    }

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) {
      registrarDescarte('Data inválida ou ausente (rodapé/totalizador)')
      continue
    }

    if (!estabDetectado && idxEstab >= 0 && row[idxEstab]) {
      estabDetectado = String(row[idxEstab]).trim()
    }

    // Regra da Tarefa (1): "considerar apenas linhas 'pago'" (ou 'aprovada'/'liquidada')
    if (idxStatus >= 0) {
      const statusVenda = String(row[idxStatus] || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()

      const isValido =
        statusVenda.includes('pago') ||
        statusVenda.includes('paga') ||
        statusVenda.includes('aprovad') ||
        statusVenda.includes('liquid') ||
        statusVenda.includes('concl')

      if (!isValido) {
        registrarDescarte(`Status não aprovado/não pago (${row[idxStatus]})`)
        continue
      }
    }

    const bruto = idxValorAtualizado >= 0 ? parseNumeroSeguro(row[idxValorAtualizado]) : 0
    const taxa = idxValorMdr >= 0 ? Math.abs(parseNumeroSeguro(row[idxValorMdr])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) {
      registrarDescarte('Valor da venda zerado')
      continue
    }

    // Bandeira / modalidade para composição do cabeçalho de taxas
    let nomeBandeira = idxBandeira >= 0 && row[idxBandeira] ? String(row[idxBandeira]).trim() : ''
    if (!nomeBandeira && idxModalidade >= 0 && row[idxModalidade]) {
      nomeBandeira = String(row[idxModalidade]).trim()
    }
    if (!nomeBandeira) nomeBandeira = 'PIX Rede'

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, taxasPorBandeira: {}, liquido: 0, transacoes: 0 })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.bruto = Math.round((diaRec.bruto + bruto) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxa) * 100) / 100
    if (taxa > 0) {
      diaRec.taxasPorBandeira[nomeBandeira] =
        Math.round(((diaRec.taxasPorBandeira[nomeBandeira] || 0) + taxa) * 100) / 100
      taxasPorBandeiraGeral[nomeBandeira] =
        Math.round(((taxasPorBandeiraGeral[nomeBandeira] || 0) + taxa) * 100) / 100
    }
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
    linhasValidas++
  }

  // Regra da Tarefa (1): "Somar por dia da loja o valor e gravar na coluna PIX POS da CONCILIAÇÃO"
  const diasOrdenados: ResumoConciliacaoDia[] = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: {
        pixPos: info.bruto,
      },
      taxas: {
        totalTaxas: info.taxas,
        taxasPorColuna: {
          pixPos: info.taxas,
        },
        taxasPorBandeira: info.taxasPorBandeira,
      },
      totalBrutoDia: info.bruto,
      totalLiquidoDia: info.liquido,
      quantidadeTransacoes: info.transacoes,
    }))

  const datas = diasOrdenados.map((d) => d.dataIso)

  return {
    fonte: 'pix_rede',
    lojaIdentificada: {
      estabelecimento: estabDetectado,
      nome: 'Rede',
    },
    periodo: {
      dataInicio: datas[0] || '',
      dataFim: datas[datas.length - 1] || '',
      diasTotal: diasOrdenados.length,
    },
    dias: diasOrdenados,
    totais: {
      totalBruto: Math.round(totalBrutoGeral * 100) / 100,
      totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
      totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
      totalTransacoes: totalTransacoesGeral,
      taxasPorBandeira: taxasPorBandeiraGeral,
    },
    estatisticas: {
      totalLinhasArquivo: rows.length,
      linhaCabecalhoIndex: idxHeader,
      linhasLidas,
      linhasValidas,
      linhasDescartadas,
      motivosDescarte,
    },
  }
}

// ============================================================================
// 5. PARSER PIX CIELO (CSV / XLSX)
// Conforme Tarefa (2):
// Novo parser do relatório PIX CIELO para a coluna PIX TEF, mesmo padrão:
// ignorar metadados do topo, somar por dia, taxas por bandeira no cabeçalho.
// Suporta arquivos CSV e XLSX transparentemente.
// ============================================================================

/**
 * Extrai linhas de texto de um buffer ou string CSV, respeitando delimitadores
 * como ponto-e-vírgula (padrão Brasil/SiTef), vírgula ou tabulação.
 */
function extrairLinhasCsvTexto(texto: string): string[][] {
  const linhasCruas = texto.split(/\r?\n/)
  if (linhasCruas.length === 0) return []

  // Detecta o melhor delimitador na primeira linha com conteúdo
  const primeiraComConteudo = linhasCruas.find((l) => l.trim().length > 0) || ''
  const qtdPontoVirgula = (primeiraComConteudo.match(/;/g) || []).length
  const qtdTab = (primeiraComConteudo.match(/\t/g) || []).length
  const qtdVirgula = (primeiraComConteudo.match(/,/g) || []).length

  let delimitador = ';'
  if (qtdTab > qtdPontoVirgula && qtdTab > qtdVirgula) {
    delimitador = '\t'
  } else if (qtdVirgula > qtdPontoVirgula) {
    delimitador = ','
  }

  const resultado: string[][] = []
  let linhaAtual: string[] = []
  let campoAtual = ''
  let entreAspas = false

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    const prox = texto[i + 1]

    if (c === '"') {
      if (entreAspas && prox === '"') {
        campoAtual += '"'
        i++
      } else {
        entreAspas = !entreAspas
      }
    } else if (c === delimitador && !entreAspas) {
      linhaAtual.push(campoAtual.trim())
      campoAtual = ''
    } else if ((c === '\r' || c === '\n') && !entreAspas) {
      if (c === '\r' && prox === '\n') {
        i++
      }
      linhaAtual.push(campoAtual.trim())
      if (linhaAtual.some((x) => x.length > 0)) {
        resultado.push(linhaAtual)
      }
      linhaAtual = []
      campoAtual = ''
    } else {
      campoAtual += c
    }
  }

  if (campoAtual.length > 0 || linhaAtual.length > 0) {
    linhaAtual.push(campoAtual.trim())
    if (linhaAtual.some((x) => x.length > 0)) {
      resultado.push(linhaAtual)
    }
  }

  return resultado
}

/**
 * Interpreta a data do SiTef estritamente como dd/mm/aaaa brasileira.
 * Aceita:
 * - string "dd/mm/aaaa" ou "dd/mm/aaaa hh:mm:ss" (split por "/" ou "-") -> YYYY-MM-DD
 * - número serial Excel ou objeto Date convertido explicitamente para dd/mês brasileiro.
 */
export function parseDataSiTefBr(val: any): string {
  if (val === null || val === undefined) return ''

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return ''
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // Número serial do Excel (ex: 46266)
  if (typeof val === 'number') {
    if (isNaN(val)) return ''
    const dataJs = new Date(Math.round((val - 25569) * 86400 * 1000))
    if (!isNaN(dataJs.getTime())) {
      const y = dataJs.getUTCFullYear()
      const m = String(dataJs.getUTCMonth() + 1).padStart(2, '0')
      const d = String(dataJs.getUTCDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    }
    return ''
  }

  const str = String(val).trim()
  if (!str) return ''

  // Isola apenas a porção de data antes de espaço ou "T" (ex: "01/09/2026 11:28" -> "01/09/2026")
  const dataParte = str.split(/[T\s]/)[0]
  if (!dataParte) return ''

  // Separa por "/" ou "-"
  const sep = dataParte.includes('/') ? '/' : dataParte.includes('-') ? '-' : null

  if (sep) {
    const partes = dataParte.split(sep)
    if (partes.length === 3) {
      // Caso 1: dd/mm/aaaa ou d/m/aaaa (primeira parte com 1-2 dígitos e terceira com 4 dígitos)
      if (partes[2].length === 4) {
        const dia = partes[0].padStart(2, '0')
        const mes = partes[1].padStart(2, '0')
        const ano = partes[2]
        return `${ano}-${mes}-${dia}`
      }
      // Caso 2: aaaa/mm/dd (se já veio com ano primeiro)
      if (partes[0].length === 4) {
        const ano = partes[0]
        const mes = partes[1].padStart(2, '0')
        const dia = partes[2].padStart(2, '0')
        return `${ano}-${mes}-${dia}`
      }
      // Caso 3: dd/mm/aa (ano com 2 dígitos)
      if (partes[2].length === 2) {
        const dia = partes[0].padStart(2, '0')
        const mes = partes[1].padStart(2, '0')
        const ano = parseInt(partes[2], 10) > 50 ? `19${partes[2]}` : `20${partes[2]}`
        return `${ano}-${mes}-${dia}`
      }
    }
  }

  // Fallback genérico caso formato não tenha casado os anteriores
  return normalizarDataConciliacao(val)
}

export function parsePixCielo(
  fileBuffer: ArrayBuffer | string,
): ResultadoParseConciliacaoOperadora {
  let rows: any[][] = []

  // Decodificação robusta: se for string ou CSV em buffer de texto (ou XLSX)
  if (typeof fileBuffer === 'string') {
    // Tenta primeiro parse CSV nativo com ponto-e-vírgula/vírgula
    rows = extrairLinhasCsvTexto(fileBuffer)
    if (rows.length === 0) {
      const wb = XLSX.read(fileBuffer, { type: 'string', cellDates: false, raw: true })
      const sheetName = wb.SheetNames[0]
      rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' })
    }
  } else {
    // ArrayBuffer: tenta primeiro XLSX. Se for arquivo CSV em buffer, XLSX.read também lê,
    // mas se for CSV com ';' puro podemos decodificar como texto UTF-8/Latin1 se falhar
    let conseguiuXlsx = false
    try {
      // Inspeciona os primeiros bytes: arquivos ZIP/XLSX começam com "PK" (0x50, 0x4B)
      const u8 = new Uint8Array(fileBuffer)
      const ehZipOuXlsx = u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4b

      if (!ehZipOuXlsx) {
        // Tenta decodificar como texto UTF-8 ou Latin-1 (comum em exports SiTef)
        let textoDecodificado = ''
        try {
          textoDecodificado = new TextDecoder('utf-8', { fatal: true }).decode(u8)
        } catch {
          textoDecodificado = new TextDecoder('iso-8859-1').decode(u8)
        }

        if (
          textoDecodificado.includes(';') ||
          textoDecodificado.toLowerCase().includes('relatorio de transacoes') ||
          textoDecodificado.toLowerCase().includes('codigo loja') ||
          textoDecodificado.toLowerCase().includes('data da venda')
        ) {
          rows = extrairLinhasCsvTexto(textoDecodificado)
          conseguiuXlsx = rows.length > 0
        }
      }

      if (!conseguiuXlsx) {
        const wb = XLSX.read(fileBuffer, { type: 'array', cellDates: false, raw: true })
        const sheetName = wb.SheetNames[0]
        rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' })
      }
    } catch {
      // Fallback decodificador de texto
      const u8 = new Uint8Array(fileBuffer)
      let texto = ''
      try {
        texto = new TextDecoder('utf-8').decode(u8)
      } catch {
        texto = new TextDecoder('iso-8859-1').decode(u8)
      }
      rows = extrairLinhasCsvTexto(texto)
    }
  }

  if (rows.length === 0) {
    throw new Error('Arquivo PIX TEF (SiTef ou Cielo) está vazio.')
  }

  // Localiza a linha do cabeçalho procurando os nomes chave.
  // Varre até 50 linhas para acomodar blocos de cabeçalho, ouvidoria, filtros e totalizadores no topo.
  // Detecta se é o layout SiTef ou Cielo pelo cabeçalho
  let idxHeader = -1
  let isSitefLayout = false
  const limiteBusca = Math.min(rows.length, 50)

  // 1ª passada: procura linha de cabeçalho do SiTef
  // Na linha de cabeçalho do SiTef existem colunas como "Data", "Código Loja", "Valor", "Estado Transação", "PDV", "NSU"
  for (let r = 0; r < limiteBusca; r++) {
    const rowRaw = rows[r] || []
    const rowNorm = rowRaw.map(normalizarTextoColuna)

    // Se é linha de título ou metadados de geração do SiTef, ignora
    const rowJoined = rowNorm.join(' ')
    if (
      rowJoined.includes('relatorio de transacoes') ||
      rowJoined.includes('gerado as') ||
      rowJoined.includes('filtros:') ||
      rowJoined.includes('totalizador')
    ) {
      continue
    }

    const temDataExata = rowNorm.some((c) => c === 'data' || c === 'data fiscal')
    const temCodigoLoja = rowNorm.some(
      (c) => c === 'codigo loja' || c === 'cod loja' || c === 'cod. loja',
    )
    const temEstadoTransacao = rowNorm.some(
      (c) => c === 'estado transacao' || c === 'estado da transacao',
    )
    const temValorExato = rowNorm.some((c) => c === 'valor')
    const temPdv = rowNorm.some((c) => c === 'pdv')
    const temNsu = rowNorm.some((c) => c === 'nsu')

    // Ancoragem forte do SiTef: deve ter "data" + ("codigo loja" OU "estado transacao" OU "pdv" OU "nsu")
    if (
      temDataExata &&
      (temCodigoLoja || (temEstadoTransacao && (temPdv || temValorExato || temNsu)))
    ) {
      idxHeader = r
      isSitefLayout = true
      break
    }
  }

  // 2ª passada: se não achou SiTef, busca padrão Cielo tradicional
  if (idxHeader === -1) {
    for (let r = 0; r < limiteBusca; r++) {
      const rowNorm = (rows[r] || []).map(normalizarTextoColuna)
      const rowStr = rowNorm.join(' ')

      if (rowStr.includes('filtros:') || rowStr.includes('totalizador')) {
        continue
      }

      const temData =
        rowStr.includes('data da venda') ||
        rowStr.includes('data de venda') ||
        rowStr.includes('data venda') ||
        rowStr.includes('data do lancamento') ||
        rowStr.includes('data')
      const temPixOuValor =
        rowStr.includes('id pix') ||
        rowStr.includes('txid') ||
        rowStr.includes('valor bruto') ||
        rowStr.includes('forma de pagamento') ||
        rowStr.includes('valor') ||
        rowStr.includes('pix')

      if (temData && temPixOuValor) {
        idxHeader = r
        isSitefLayout = false
        break
      }
    }
  }

  if (idxHeader === -1) {
    throw new Error(
      'Cabeçalho do relatório PIX TEF (SiTef ou Cielo) não identificado. Esperado colunas como: "Data;Código Loja;...;Valor;...;Estado Transação" (SiTef) ou "Data da venda;Valor bruto;ID Pix" (Cielo).',
    )
  }

  const header = rows[idxHeader].map((c) => String(c || '').trim())

  // Mapeamento de colunas dependendo do layout detectado:
  // (1) Ancorar pelos NOMES das colunas: resolver índices por nome EXATO, nunca por posição fixa
  //     e nunca por correspondência parcial descuidada (para "valor" não casar com "valor saque"
  //     ou "codigo loja" ser confundido com valor).
  const idxData = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'data', 'data fiscal', 'data da venda')
    : encontrarIndiceCabecalho(
        header,
        'data da venda',
        'data de venda',
        'data venda',
        'data do lancamento',
        'data lancamento',
        'data',
      )

  const idxEstadoTransacao = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'estado transacao', 'estado da transacao')
    : -1

  const idxStatusCielo = !isSitefLayout
    ? encontrarIndiceExatoCabecalho(
        header,
        'situacao da venda',
        'situacao',
        'status da venda',
        'status venda',
        'status',
      )
    : -1

  // (2) Somar EXCLUSIVAMENTE a coluna "Valor": correspondência estrita
  const idxValorBruto = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'valor', 'valor bruto', 'vr bruto', 'vlr bruto')
    : encontrarIndiceExatoCabecalho(
        header,
        'valor bruto',
        'vr bruto',
        'vlr bruto',
        'valor da venda',
        'valor',
      )

  const idxPdv = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'pdv', 'terminal logico', 'terminal')
    : -1

  const idxNsu = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'nsu', 'nsu host', 'nsu host aux')
    : -1

  const idxProduto = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'produto', 'descricao transacao')
    : -1

  const idxTaxa = encontrarIndiceExatoCabecalho(
    header,
    'taxa/tarifa',
    'total de taxas',
    'valor da taxa administrativa (mdr)',
    'taxa de administracao',
    'tarifa',
    'taxa',
  )

  const idxValorLiquido = encontrarIndiceExatoCabecalho(
    header,
    'valor liquido',
    'vr liquido',
    'vlr liquido',
  )

  const idxEstab = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'codigo loja', 'cod loja', 'estabelecimento', 'loja')
    : encontrarIndiceCabecalho(header, 'estabelecimento', 'codigo do estabelecimento')

  const idxCnpj = encontrarIndiceCabecalho(
    header,
    'cpf/cnpj do estabelecimento',
    'cpf/cnpj',
    'cnpj',
  )

  const idxBandeira = isSitefLayout
    ? encontrarIndiceExatoCabecalho(header, 'rede', 'psp', 'produto', 'descricao transacao')
    : encontrarIndiceCabecalho(header, 'bandeira', 'forma de pagamento', 'modalidade')

  let cnpjDetectado = ''
  let estabDetectado = ''

  const diasMap = new Map<
    string,
    {
      bruto: number
      taxas: number
      taxasPorBandeira: Record<string, number>
      liquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0
  const taxasPorBandeiraGeral: Record<string, number> = {}

  let linhasLidas = 0
  let linhasValidas = 0
  let linhasDescartadas = 0
  const motivosDescarte: Record<string, number> = {}

  const registrarDescarte = (motivo: string) => {
    linhasDescartadas++
    motivosDescarte[motivo] = (motivosDescarte[motivo] || 0) + 1
  }

  for (let r = idxHeader + 1; r < rows.length; r++) {
    linhasLidas++
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) {
      registrarDescarte('Linha vazia')
      continue
    }

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = isSitefLayout ? parseDataSiTefBr(dataRaw) : normalizarDataConciliacao(dataRaw)
    if (!dataIso) {
      registrarDescarte('Data inválida ou ausente (rodapé/totalizador)')
      continue
    }

    if (!cnpjDetectado && idxCnpj >= 0 && row[idxCnpj]) cnpjDetectado = String(row[idxCnpj]).trim()
    if (!estabDetectado && idxEstab >= 0 && row[idxEstab])
      estabDetectado = String(row[idxEstab]).trim()

    // Validação de estado / situação da transação conforme layout:
    // 1. Layout SiTef (coluna "Estado Transação"):
    //    Valores válidos APENAS os que começam com "Efetuada" (ex.: "Efetuada PDV").
    //    Descartar e registrar em motivosDescarte: "Cancelada PDV", "Negada (...)", "Ajuste Desfazimento Host", etc.
    if (idxEstadoTransacao >= 0) {
      const estadoRaw = String(row[idxEstadoTransacao] || '').trim()
      const estadoNorm = estadoRaw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')

      if (!estadoNorm.startsWith('efetuada')) {
        registrarDescarte(`Estado transação não efetuada (${estadoRaw || 'vazio'})`)
        continue
      }
    }

    // 2. Layout Cielo tradicional (coluna "Status da venda" / "Situação"):
    //    Aceita apenas "efetuada", "efetivada", "aprovada", "concluida", "paga"
    if (idxStatusCielo >= 0) {
      const statusRaw = String(row[idxStatusCielo] || '').trim()
      const statusVenda = statusRaw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')

      const statusValidos = ['efetuada', 'efetivada', 'aprovada', 'concluida', 'paga']
      const statusEhValido = statusValidos.some(
        (valido) => statusVenda === valido || statusVenda.startsWith(valido),
      )

      if (!statusEhValido) {
        registrarDescarte(`Venda descartada por status (${statusRaw || 'vazio'})`)
        continue
      }
    }

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) {
      registrarDescarte('Valor bruto zerado sem taxa')
      continue
    }

    const nomeBandeira =
      (idxBandeira >= 0 && row[idxBandeira] ? String(row[idxBandeira]).trim() : '') || 'PIX Cielo'

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, taxasPorBandeira: {}, liquido: 0, transacoes: 0 })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.bruto = Math.round((diaRec.bruto + bruto) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxa) * 100) / 100
    if (taxa > 0) {
      diaRec.taxasPorBandeira[nomeBandeira] =
        Math.round(((diaRec.taxasPorBandeira[nomeBandeira] || 0) + taxa) * 100) / 100
      taxasPorBandeiraGeral[nomeBandeira] =
        Math.round(((taxasPorBandeiraGeral[nomeBandeira] || 0) + taxa) * 100) / 100
    }
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
    linhasValidas++
  }

  // Regra da Tarefa (2): PIX TEF / SiTef / Cielo grava na coluna PIX TEF da CONCILIAÇÃO
  const diasOrdenados: ResumoConciliacaoDia[] = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => {
      const brutoArredondado = Math.round(info.bruto * 100) / 100
      const taxasArredondadas = Math.round(info.taxas * 100) / 100
      const liquidoArredondado = Math.round(info.liquido * 100) / 100
      return {
        dataIso,
        valores: {
          pixTef: brutoArredondado,
        },
        taxas: {
          totalTaxas: taxasArredondadas,
          taxasPorColuna: {
            pixTef: taxasArredondadas,
          },
          taxasPorBandeira: info.taxasPorBandeira,
        },
        totalBrutoDia: brutoArredondado,
        totalLiquidoDia: liquidoArredondado,
        quantidadeTransacoes: info.transacoes,
      }
    })

  const datas = diasOrdenados.map((d) => d.dataIso)

  return {
    fonte: 'pix_cielo',
    lojaIdentificada: {
      cnpj: cnpjDetectado,
      estabelecimento: estabDetectado,
      nome: isSitefLayout ? 'SiTef PIX' : 'Cielo PIX',
    },
    periodo: {
      dataInicio: datas[0] || '',
      dataFim: datas[datas.length - 1] || '',
      diasTotal: diasOrdenados.length,
    },
    dias: diasOrdenados,
    totais: {
      totalBruto: Math.round(totalBrutoGeral * 100) / 100,
      totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
      totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
      totalTransacoes: totalTransacoesGeral,
      taxasPorBandeira: taxasPorBandeiraGeral,
    },
    estatisticas: {
      totalLinhasArquivo: rows.length,
      linhaCabecalhoIndex: idxHeader,
      linhasLidas,
      linhasValidas,
      linhasDescartadas,
      motivosDescarte,
    },
  }
}

// ============================================================================
// PERSISTÊNCIA DEDUP: Gravação na linha CONCILIAÇÃO com deduplicação por fonte
// ============================================================================

/**
 * Mapeamento das colunas pertencentes a cada fonte para permitir
 * substituição/deduplicação determinística da mesma fonte no mesmo período
 */
export const COLUNAS_POR_FONTE: Record<FonteConciliacaoOperadora, ColunaMatrizKey[]> = {
  cielo: ['cartaoCred1x', 'cartaoCredParc', 'cartaoDebTef', 'posDeb', 'posCred', 'posCredParc'],
  pix_cielo: ['pixTef'],
  pix_rede: ['pixPos'],
  alelo: ['alimentacaoTef'],
  ifood: ['ifood'],
}

/**
 * Salva o lote de conciliação no PocketBase (coleção `conciliacao_lancamentos`),
 * substituindo os valores apenas das colunas pertencentes àquela fonte no período
 * e registrando as taxas na estrutura `taxas_operadoras` sem misturar no valor bruto.
 */
export async function salvarConciliacaoOperadoraLote(
  lojaId: string,
  resultado: ResultadoParseConciliacaoOperadora,
  usuarioId?: string,
): Promise<{ diasAtualizados: number; erros: string[] }> {
  let diasAtualizados = 0
  const erros: string[] = []
  const colunasFonte = COLUNAS_POR_FONTE[resultado.fonte] || []

  for (const dia of resultado.dias) {
    const chaveDedup = `${lojaId}_${dia.dataIso}`
    const dataPb = `${dia.dataIso} 00:00:00.000Z`

    try {
      let idRegistro = ''
      let valores: Record<string, number> = {}
      let taxasExistentes: Record<string, any> = {}

      try {
        const existentes = await pb.collection('conciliacao_lancamentos').getFullList({
          filter: `chave_dedup = '${chaveDedup}'`,
          limit: 1,
        })
        if (existentes.length > 0) {
          idRegistro = existentes[0].id
          valores = existentes[0].valores ? { ...existentes[0].valores } : {}
          taxasExistentes = existentes[0].taxas_operadoras
            ? { ...existentes[0].taxas_operadoras }
            : {}
        }
      } catch (findErr) {
        console.warn(`Aviso na busca por chave_dedup ${chaveDedup}:`, findErr)
      }

      // 1. Zera/substitui apenas as colunas sob responsabilidade desta fonte para garantir deduplicação
      for (const col of colunasFonte) {
        if (dia.valores[col] !== undefined) {
          valores[col] = dia.valores[col] || 0
        } else {
          // Se na nova importação da mesma fonte essa coluna não teve valor no dia, zera
          valores[col] = 0
        }
      }

      // 2. Registra taxas à parte sob a chave da operadora com detalhamento por tipo/bandeira
      taxasExistentes[resultado.fonte] = {
        totalTaxas: dia.taxas.totalTaxas,
        taxasPorColuna: dia.taxas.taxasPorColuna || {},
        taxasPorBandeira: dia.taxas.taxasPorBandeira || {},
        atualizadoEm: new Date().toISOString(),
      }

      // 3. Recalcula o totalDia da conciliação
      let totalConc = 0
      COLUNAS_MATRIZ.forEach((c) => {
        if (c.key !== 'totalDia') {
          totalConc += valores[c.key] || 0
        }
      })
      valores['totalDia'] = Math.round(totalConc * 100) / 100

      const payload: any = {
        loja_id: lojaId,
        data: dataPb,
        chave_dedup: chaveDedup,
        valores,
        taxas_operadoras: taxasExistentes,
        ultima_fonte_importada: resultado.fonte,
      }
      if (usuarioId) payload.atualizado_por_id = usuarioId

      if (idRegistro) {
        await pb.collection('conciliacao_lancamentos').update(idRegistro, payload)
      } else {
        await pb.collection('conciliacao_lancamentos').create(payload)
      }

      diasAtualizados++
    } catch (err: any) {
      console.error(`Erro ao salvar conciliação para ${chaveDedup}:`, err)
      // Captura detalhe exato do 400 do PocketBase (err.response.data ou err.data)
      const dataDetails = err.response?.data || err.data?.data || err.data
      let detalheValidacao = ''
      if (dataDetails && typeof dataDetails === 'object') {
        detalheValidacao = Object.entries(dataDetails)
          .map(([k, v]: [string, any]) => `${k}: ${v?.message || JSON.stringify(v)}`)
          .join('; ')
      }
      const msg =
        detalheValidacao ||
        err.response?.message ||
        err.data?.message ||
        err.message ||
        JSON.stringify(err)
      erros.push(`Dia ${dia.dataIso}: ${msg}`)
    }
  }

  return { diasAtualizados, erros }
}
