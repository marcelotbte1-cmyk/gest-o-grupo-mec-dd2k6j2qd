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
    detalhesTaxas?: Record<string, number>
  }
  totalBrutoDia: number
  totalLiquidoDia: number
  quantidadeTransacoes: number
}

export interface ResultadoParseConciliacaoOperadora {
  fonte: 'cielo' | 'alelo' | 'ifood'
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
  }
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

  // Padrão brasileiro tipo "1.234,56" ou "- 1.234,56" ou "R$ 1.234,56"
  const limpo = str
    .replace(/[R$\s]/g, '')
    .replace(/\./g, '')
    .replace(',', '.')
  const parsed = parseFloat(limpo)
  return isNaN(parsed) ? 0 : parsed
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

  // YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`

  // DD/MM/AAAA
  const brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (brMatch) {
    const d = brMatch[1].padStart(2, '0')
    const m = brMatch[2].padStart(2, '0')
    const y = brMatch[3]
    return `${y}-${m}-${d}`
  }

  return ''
}

/**
 * Encontra índice de cabeçalho por correspondência parcial ou exata (case insensitive)
 */
function encontrarIndiceCabecalho(cabecalho: string[], ...termos: string[]): number {
  const normTermos = termos.map((t) =>
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim(),
  )
  return cabecalho.findIndex((col) => {
    const colNorm = String(col || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    return normTermos.some((t) => colNorm === t || colNorm.includes(t))
  })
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

  // Localiza a linha do cabeçalho procurando "Data da venda" ou combinações comuns da Cielo
  let idxHeader = -1
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const rowStr = rows[r].map((c) => String(c).toLowerCase()).join(' ')
    if (
      rowStr.includes('data da venda') ||
      rowStr.includes('data venda') ||
      (rowStr.includes('forma de pagamento') &&
        (rowStr.includes('valor bruto') || rowStr.includes('bruto') || rowStr.includes('valor'))) ||
      (rowStr.includes('bandeira') && rowStr.includes('valor'))
    ) {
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
  const idxData = encontrarIndiceCabecalho(header, 'data da venda', 'data venda')
  const idxFormaPgto = encontrarIndiceCabecalho(header, 'forma de pagamento', 'forma pgto')
  const idxParcelas = encontrarIndiceCabecalho(
    header,
    'quantidade total de parcelas',
    'qtd parcelas',
    'parcelas',
  )
  const idxBandeira = encontrarIndiceCabecalho(header, 'bandeira')
  const idxValorBruto = encontrarIndiceCabecalho(header, 'valor bruto')
  const idxTaxa = encontrarIndiceCabecalho(
    header,
    'taxa/tarifa',
    'taxa',
    'tarifa',
    'valor taxa de administracao',
  )
  const idxValorLiquido = encontrarIndiceCabecalho(header, 'valor liquido')
  const idxTerminal = encontrarIndiceCabecalho(
    header,
    'numero do terminal/logico',
    'terminal',
    'logico',
  )
  const idxCanal = encontrarIndiceCabecalho(header, 'canal de venda')
  const idxEstab = encontrarIndiceCabecalho(header, 'estabelecimento')
  const idxCnpj = encontrarIndiceCabecalho(header, 'cpf/cnpj do estabelecimento', 'cnpj')
  const idxNomeDestino = encontrarIndiceCabecalho(
    header,
    'nome da instituicao de destino',
    'instituicao de destino',
  )

  let cnpjDetectado = ''
  let estabDetectado = ''
  let nomeDestinoDetectado = ''

  const diasMap = new Map<
    string,
    {
      valores: Partial<Record<ColunaMatrizKey, number>>
      taxasPorColuna: Partial<Record<ColunaMatrizKey, number>>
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
  const linhasComErro: string[] = []

  for (let r = idxHeader + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) continue // Linha de rodapé ou vazia

    if (!cnpjDetectado && idxCnpj >= 0 && row[idxCnpj]) cnpjDetectado = String(row[idxCnpj]).trim()
    if (!estabDetectado && idxEstab >= 0 && row[idxEstab])
      estabDetectado = String(row[idxEstab]).trim()
    if (!nomeDestinoDetectado && idxNomeDestino >= 0 && row[idxNomeDestino])
      nomeDestinoDetectado = String(row[idxNomeDestino]).trim()

    const formaPgto = (idxFormaPgto >= 0 ? String(row[idxFormaPgto] || '') : '').toLowerCase()
    const bandeira = (idxBandeira >= 0 ? String(row[idxBandeira] || '') : '').toLowerCase()
    const canal = (idxCanal >= 0 ? String(row[idxCanal] || '') : '').toLowerCase()
    const terminal = (idxTerminal >= 0 ? String(row[idxTerminal] || '') : '').toLowerCase()
    const parcelasNum = idxParcelas >= 0 ? parseInt(String(row[idxParcelas] || '1'), 10) || 1 : 1

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) continue

    // Identificação de POS vs TEF:
    // Terminais POS comuns começam com 'pos' ou canal 'pos' ou maquininha sem fio
    const isPos =
      canal.includes('pos') ||
      terminal.includes('pos') ||
      terminal.startsWith('9') ||
      terminal.startsWith('8')

    // Mapeamento exato de ColunaMatrizKey
    let colKey: ColunaMatrizKey = 'cartaoCred1x'

    if (formaPgto.includes('pix') || bandeira.includes('pix')) {
      colKey = isPos ? 'pixPos' : 'pixTef'
    } else if (
      formaPgto.includes('voucher') ||
      formaPgto.includes('refeicao') ||
      formaPgto.includes('alimentacao') ||
      bandeira.includes('alelo') ||
      bandeira.includes('ticket') ||
      bandeira.includes('sodexo')
    ) {
      colKey = 'alimentacaoTef'
    } else if (formaPgto.includes('deb') || formaPgto.includes('debito')) {
      colKey = isPos ? 'posDeb' : 'cartaoDebTef'
    } else if (formaPgto.includes('cred') || formaPgto.includes('credito')) {
      if (parcelasNum > 1 || formaPgto.includes('parc') || formaPgto.includes('parcelado')) {
        colKey = isPos ? 'posCredParc' : 'cartaoCredParc'
      } else {
        colKey = isPos ? 'posCred' : 'cartaoCred1x'
      }
    } else {
      // Fallback padrão se não discriminado
      colKey = parcelasNum > 1 ? 'cartaoCredParc' : 'cartaoCred1x'
    }

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, {
        valores: {},
        taxasPorColuna: {},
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
    diaRec.totalTaxas = Math.round((diaRec.totalTaxas + taxa) * 100) / 100
    diaRec.totalBruto = Math.round((diaRec.totalBruto + bruto) * 100) / 100
    diaRec.totalLiquido = Math.round((diaRec.totalLiquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
  }

  const diasOrdenados: ResumoConciliacaoDia[] = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: info.valores,
      taxas: {
        totalTaxas: info.totalTaxas,
        taxasPorColuna: info.taxasPorColuna,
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
  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const rowStr = rows[r].map((c) => String(c).toLowerCase()).join(' ')
    if (
      rowStr.includes('data da venda') ||
      rowStr.includes('data venda') ||
      (rowStr.includes('bandeira') &&
        (rowStr.includes('valor bruto') || rowStr.includes('bruto') || rowStr.includes('valor'))) ||
      (rowStr.includes('parceiro') && rowStr.includes('valor'))
    ) {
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
  const idxData = encontrarIndiceCabecalho(header, 'data da venda', 'data venda')
  const idxValorBruto = encontrarIndiceCabecalho(header, 'valor bruto')
  const idxTaxa = encontrarIndiceCabecalho(header, 'taxa/tarifa', 'taxa', 'tarifa')
  const idxValorLiquido = encontrarIndiceCabecalho(header, 'valor liquido')
  const idxCnpj = encontrarIndiceCabecalho(header, 'cpf/cnpj do estabelecimento', 'cnpj')
  const idxEstab = encontrarIndiceCabecalho(header, 'estabelecimento')

  let cnpjDetectado = ''
  let estabDetectado = ''

  const diasMap = new Map<
    string,
    {
      bruto: number
      taxas: number
      liquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0

  for (let r = idxHeader + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) continue

    if (!cnpjDetectado && idxCnpj >= 0 && row[idxCnpj]) cnpjDetectado = String(row[idxCnpj]).trim()
    if (!estabDetectado && idxEstab >= 0 && row[idxEstab])
      estabDetectado = String(row[idxEstab]).trim()

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) continue

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, liquido: 0, transacoes: 0 })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.bruto = Math.round((diaRec.bruto + bruto) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxa) * 100) / 100
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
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
  const idxValorItens = encontrarIndiceCabecalho(
    header,
    'valor dos itens (r$)',
    'valor dos itens',
    'total pago pelo cliente (r$)',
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
      liquido: number
      transacoes: number
    }
  >()

  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0

  for (let r = idxHeader + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue

    const dataRaw = idxData >= 0 ? row[idxData] : ''
    const dataIso = normalizarDataConciliacao(dataRaw)
    if (!dataIso) continue

    if (!nomeLojaDetectada && idxNomeLoja >= 0 && row[idxNomeLoja])
      nomeLojaDetectada = String(row[idxNomeLoja]).trim()
    if (!idLojaDetectado && idxIdLoja >= 0 && row[idxIdLoja])
      idLojaDetectado = String(row[idxIdLoja]).trim()

    const status = (idxStatus >= 0 ? String(row[idxStatus] || '') : '').toLowerCase()
    // Se cancelado explicitamente sem valor, pode ser ignorado
    if (status.includes('cancelad') && !status.includes('concl')) {
      // Pedidos cancelados no iFood
      continue
    }

    const valorItens = idxValorItens >= 0 ? parseNumeroSeguro(row[idxValorItens]) : 0
    const taxas = idxTaxasIfood >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxasIfood])) : 0
    const liquido = idxLiquido >= 0 ? parseNumeroSeguro(row[idxLiquido]) : valorItens - taxas

    if (valorItens === 0 && taxas === 0) continue

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, liquido: 0, transacoes: 0 })
    }

    const diaRec = diasMap.get(dataIso)!
    diaRec.bruto = Math.round((diaRec.bruto + valorItens) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxas) * 100) / 100
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += valorItens
    totalTaxasGeral += taxas
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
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
export const COLUNAS_POR_FONTE: Record<'cielo' | 'alelo' | 'ifood', ColunaMatrizKey[]> = {
  cielo: [
    'cartaoCred1x',
    'cartaoCredParc',
    'cartaoDebTef',
    'pixTef',
    'pixPos',
    'posDeb',
    'posCred',
    'posCredParc',
  ],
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

      // 2. Registra taxas à parte sob a chave da operadora
      taxasExistentes[resultado.fonte] = {
        totalTaxas: dia.taxas.totalTaxas,
        taxasPorColuna: dia.taxas.taxasPorColuna || {},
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
