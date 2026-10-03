const fs = require('fs')
const path = require('path')
const XLSX = require('xlsx')

function parseNumeroSeguro(val) {
  if (typeof val === 'number') return isNaN(val) ? 0 : val
  if (!val) return 0
  const str = String(val).trim()
  if (!str) return 0
  if (/^-?\d+(\.\d+)?$/.test(str)) {
    const num = parseFloat(str)
    return isNaN(num) ? 0 : num
  }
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
  tratada = tratada.replace(/[R$\s\u00A0]/g, '')
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(tratada)) {
    tratada = tratada.replace(/,/g, '')
  } else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(tratada)) {
    tratada = tratada.replace(/\./g, '').replace(',', '.')
  } else if (tratada.includes(',') && !tratada.includes('.')) {
    tratada = tratada.replace(',', '.')
  }
  const parsed = parseFloat(tratada)
  if (isNaN(parsed)) return 0
  return isNegativo ? -Math.abs(parsed) : parsed
}

function normalizarDataConciliacao(val) {
  if (!val) return ''
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return ''
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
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
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`
  }
  const brMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/)
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2].padStart(2, '0')}-${brMatch[1].padStart(2, '0')}`
  }
  const brMatch2 = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/)
  if (brMatch2) {
    const y = parseInt(brMatch2[3], 10) > 50 ? `19${brMatch2[3]}` : `20${brMatch2[3]}`
    return `${y}-${brMatch2[2].padStart(2, '0')}-${brMatch2[1].padStart(2, '0')}`
  }
  return ''
}

function encontrarIndiceCabecalho(cabecalho, ...termos) {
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

function parseCieloWorkbookRaw(wb) {
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  if (rows.length === 0) throw new Error('Arquivo Cielo está vazio.')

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
    if (rowStr.includes('filtros:') || rowStr.includes('totalizador')) continue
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
  if (idxHeader === -1) throw new Error('Cabeçalho Cielo não encontrado')

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxData = encontrarIndiceCabecalho(header, 'data da venda', 'data de venda', 'data venda')
  const idxFormaPgto = encontrarIndiceCabecalho(header, 'forma de pagamento', 'forma pgto')
  const idxParcelas = encontrarIndiceCabecalho(
    header,
    'quantidade total de parcelas',
    'total de parcelas',
    'qtd parcelas',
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

  const diasMap = new Map()
  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0

  for (let r = idxHeader + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) continue
    const dataIso = normalizarDataConciliacao(row[idxData])
    if (!dataIso) continue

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
        continue
      }
    }

    const formaPgto = (idxFormaPgto >= 0 ? String(row[idxFormaPgto] || '') : '').toLowerCase()
    const bandeira = (idxBandeira >= 0 ? String(row[idxBandeira] || '') : '').toLowerCase()
    const canal = (idxCanal >= 0 ? String(row[idxCanal] || '') : '').toLowerCase()
    const terminal = (idxTerminal >= 0 ? String(row[idxTerminal] || '') : '').toLowerCase()
    const parcelasNum = idxParcelas >= 0 ? parseInt(String(row[idxParcelas] || '1'), 10) || 1 : 1

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) continue

    const isPos =
      canal.includes('pos') ||
      canal.includes('maquina') ||
      terminal.includes('pos') ||
      terminal.startsWith('9') ||
      terminal.startsWith('8')

    let colKey = 'cartaoCred1x'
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
      colKey = parcelasNum > 1 ? 'cartaoCredParc' : 'cartaoCred1x'
    }

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, {
        valores: {},
        totalTaxas: 0,
        totalBruto: 0,
        totalLiquido: 0,
        transacoes: 0,
      })
    }
    const diaRec = diasMap.get(dataIso)
    diaRec.valores[colKey] = Math.round(((diaRec.valores[colKey] || 0) + bruto) * 100) / 100
    diaRec.totalTaxas = Math.round((diaRec.totalTaxas + taxa) * 100) / 100
    diaRec.totalBruto = Math.round((diaRec.totalBruto + bruto) * 100) / 100
    diaRec.totalLiquido = Math.round((diaRec.totalLiquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
  }

  const dias = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: info.valores,
      totalBrutoDia: info.totalBruto,
      totalLiquidoDia: info.totalLiquido,
      transacoes: info.transacoes,
    }))

  return {
    diasTotal: dias.length,
    dataInicio: dias[0] ? dias[0].dataIso : '',
    dataFim: dias[dias.length - 1] ? dias[dias.length - 1].dataIso : '',
    totalBruto: Math.round(totalBrutoGeral * 100) / 100,
    totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
    totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
    totalTransacoes: totalTransacoesGeral,
    dias,
  }
}

function parseAleloWorkbookRaw(wb) {
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  if (rows.length === 0) throw new Error('Arquivo Alelo está vazio.')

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
    if (rowStr.includes('filtros:') || rowStr.includes('totalizador')) continue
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
  if (idxHeader === -1) throw new Error('Cabeçalho Alelo não encontrado')

  const header = rows[idxHeader].map((c) => String(c).trim())
  const idxData = encontrarIndiceCabecalho(header, 'data da venda', 'data de venda', 'data venda')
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

  const diasMap = new Map()
  let totalBrutoGeral = 0
  let totalTaxasGeral = 0
  let totalLiquidoGeral = 0
  let totalTransacoesGeral = 0

  for (let r = idxHeader + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0 || row.every((c) => String(c || '').trim() === '')) continue
    const dataIso = normalizarDataConciliacao(row[idxData])
    if (!dataIso) continue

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
        continue
      }
    }

    const bruto = idxValorBruto >= 0 ? parseNumeroSeguro(row[idxValorBruto]) : 0
    const taxa = idxTaxa >= 0 ? Math.abs(parseNumeroSeguro(row[idxTaxa])) : 0
    const liquido = idxValorLiquido >= 0 ? parseNumeroSeguro(row[idxValorLiquido]) : bruto - taxa

    if (bruto === 0 && taxa === 0) continue

    if (!diasMap.has(dataIso)) {
      diasMap.set(dataIso, { bruto: 0, taxas: 0, liquido: 0, transacoes: 0 })
    }
    const diaRec = diasMap.get(dataIso)
    diaRec.bruto = Math.round((diaRec.bruto + bruto) * 100) / 100
    diaRec.taxas = Math.round((diaRec.taxas + taxa) * 100) / 100
    diaRec.liquido = Math.round((diaRec.liquido + liquido) * 100) / 100
    diaRec.transacoes++

    totalBrutoGeral += bruto
    totalTaxasGeral += taxa
    totalLiquidoGeral += liquido
    totalTransacoesGeral++
  }

  const dias = Array.from(diasMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dataIso, info]) => ({
      dataIso,
      valores: { alimentacaoTef: info.bruto },
      totalBrutoDia: info.bruto,
      totalLiquidoDia: info.liquido,
      transacoes: info.transacoes,
    }))

  return {
    diasTotal: dias.length,
    dataInicio: dias[0] ? dias[0].dataIso : '',
    dataFim: dias[dias.length - 1] ? dias[dias.length - 1].dataIso : '',
    totalBruto: Math.round(totalBrutoGeral * 100) / 100,
    totalTaxas: Math.round(totalTaxasGeral * 100) / 100,
    totalLiquido: Math.round(totalLiquidoGeral * 100) / 100,
    totalTransacoes: totalTransacoesGeral,
    dias,
  }
}

const cieloPath = path.resolve(
  'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
)
const aleloPath = path.resolve(
  'src/assets/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx',
)

const cieloBuf = fs.readFileSync(cieloPath)
const cieloWb = XLSX.read(cieloBuf)
const cieloRes = parseCieloWorkbookRaw(cieloWb)

const aleloBuf = fs.readFileSync(aleloPath)
const aleloWb = XLSX.read(aleloBuf)
const aleloRes = parseAleloWorkbookRaw(aleloWb)

// Modalidades detectadas na Cielo:
const modalidadesCielo = new Set()
for (const d of cieloRes.dias) {
  for (const k of Object.keys(d.valores)) modalidadesCielo.add(k)
}

const relatorio = {
  cielo: {
    diasTotal: cieloRes.diasTotal,
    periodo: `${cieloRes.dataInicio} ate ${cieloRes.dataFim}`,
    totalBruto: cieloRes.totalBruto,
    totalTaxas: cieloRes.totalTaxas,
    totalTransacoes: cieloRes.totalTransacoes,
    modalidades: Array.from(modalidadesCielo),
    primeiros3Dias: cieloRes.dias.slice(0, 3),
    ultimos2Dias: cieloRes.dias.slice(-2),
  },
  alelo: {
    diasTotal: aleloRes.diasTotal,
    periodo: `${aleloRes.dataInicio} ate ${aleloRes.dataFim}`,
    totalBruto: aleloRes.totalBruto,
    totalTaxas: aleloRes.totalTaxas,
    totalTransacoes: aleloRes.totalTransacoes,
    primeiros3Dias: aleloRes.dias.slice(0, 3),
    ultimos2Dias: aleloRes.dias.slice(-2),
  },
}

fs.writeFileSync('scripts/resultado_validacao.json', JSON.stringify(relatorio, null, 2), 'utf-8')
console.log(
  'VALIDACAO EXECUTADA COM SUCESSO! Resultado gravado em scripts/resultado_validacao.json',
)
