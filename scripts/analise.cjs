const fs = require('fs')
const path = require('path')
const XLSX = require('xlsx')

console.log('--- EXEC SCRIPT ANALISE.CJS ---')
const filePath = path.resolve(process.cwd(), 'src/assets/jjj-e0287.xlsx')
console.log('Existe jjj-e0287.xlsx:', fs.existsSync(filePath))

if (fs.existsSync(filePath)) {
  const buf = fs.readFileSync(filePath)
  const wb = XLSX.read(buf, { type: 'buffer' })
  console.log('Nomes das abas:', wb.SheetNames)

  const relatorio = {
    sheets: wb.SheetNames,
    details: {},
  }

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    relatorio.details[sheetName] = {
      totalRows: rows.length,
      first30: rows.slice(0, 30),
      // sample from row 30 to 50
      rows30to50: rows.slice(30, 50),
    }
  }

  const targetSheetName = wb.SheetNames[0]
  const ws = wb.Sheets[targetSheetName]
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })

  // Analisar linha de cabeçalho
  const headerIdx = 1 // Row 2 tem os nomes das colunas
  const headers = rows[headerIdx]
  const dataRows = rows.slice(headerIdx + 1).filter((r) => r.some((c) => c !== ''))

  console.log('Headers:', headers)
  console.log('Total data rows:', dataRows.length)

  // Extrair estatísticas
  const lojasMap = new Map() // codLoja -> { nomeLoja, count }
  const datasMap = new Map() // data YYYY-MM-DD -> count
  const pdvsMap = new Map() // pdv -> count
  const tipoRecebimentoMap = new Map() // tipo -> count, valorTotal
  const subtipoRecebimentoMap = new Map()
  let valorTotalGeral = 0

  function parseVal(v) {
    if (typeof v === 'number') return v
    if (typeof v === 'string') {
      const clean = v.replace('R$', '').replace(/\./g, '').replace(',', '.').trim()
      const n = parseFloat(clean)
      return isNaN(n) ? 0 : n
    }
    return 0
  }

  for (const r of dataRows) {
    const codLoja = String(r[0]).trim()
    const nomeLoja = String(r[1]).trim()
    const codVenda = String(r[2]).trim()
    const pdv = String(r[3]).trim()
    const dataVendaRaw = String(r[4]).trim()
    const valorVendaRaw = r[5]
    const valor = parseVal(valorVendaRaw)
    const tipo = String(r[6]).trim()
    const subtipo = String(r[7]).trim()
    const parcelamento = String(r[8]).trim()
    const nsu = String(r[9]).trim()

    valorTotalGeral += valor

    // Loja
    const lojaKey = `${codLoja} - ${nomeLoja}`
    lojasMap.set(lojaKey, (lojasMap.get(lojaKey) || 0) + 1)

    // Data (formato DD/MM/AAAA HH:mm:ss ou serial Excel)
    let dataIso = ''
    if (dataVendaRaw.includes('/')) {
      const parts = dataVendaRaw.split(' ')[0].split('/')
      if (parts.length === 3) {
        dataIso = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
      }
    } else if (typeof r[4] === 'number') {
      // excel serial
      const d = XLSX.SSF.parse_date_code(r[4])
      if (d) {
        dataIso = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`
      }
    }
    if (dataIso) {
      datasMap.set(dataIso, (datasMap.get(dataIso) || 0) + 1)
    }

    // PDV
    if (pdv) pdvsMap.set(pdv, (pdvsMap.get(pdv) || 0) + 1)

    // Tipo recebimento
    const curTipo = tipoRecebimentoMap.get(tipo) || { count: 0, total: 0 }
    curTipo.count += 1
    curTipo.total += valor
    tipoRecebimentoMap.set(tipo, curTipo)

    // Subtipo
    const curSub = subtipoRecebimentoMap.get(subtipo || '(em branco)') || { count: 0, total: 0 }
    curSub.count += 1
    curSub.total += valor
    subtipoRecebimentoMap.set(subtipo || '(em branco)', curSub)
  }

  // Agrupar datas por mês/ano e ver range
  const sortedDates = Array.from(datasMap.keys()).sort()
  const minDate = sortedDates[0]
  const maxDate = sortedDates[sortedDates.length - 1]

  // Agrupamento por loja e data (para saber se tem múltiplos dias por loja)
  const lojaDataMap = new Map() // loja -> Set de datas
  for (const r of dataRows) {
    const lojaKey = `${String(r[0]).trim()} - ${String(r[1]).trim()}`
    let dataIso = ''
    const dataVendaRaw = String(r[4]).trim()
    if (dataVendaRaw.includes('/')) {
      const parts = dataVendaRaw.split(' ')[0].split('/')
      if (parts.length === 3) {
        dataIso = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
      }
    }
    if (!lojaDataMap.has(lojaKey)) {
      lojaDataMap.set(lojaKey, new Set())
    }
    if (dataIso) {
      lojaDataMap.get(lojaKey).add(dataIso)
    }
  }

  const lojaDataResumo = {}
  for (const [loja, setDates] of lojaDataMap.entries()) {
    lojaDataResumo[loja] = {
      diasDistintos: setDates.size,
      amostraDias: Array.from(setDates).sort().slice(0, 10),
      minData: Array.from(setDates).sort()[0],
      maxData: Array.from(setDates).sort()[setDates.size - 1],
    }
  }

  const tiposArr = []
  for (const [tipo, st] of tipoRecebimentoMap.entries()) {
    tiposArr.push({ tipo, count: st.count, total: Math.round(st.total * 100) / 100 })
  }

  const subtiposArr = []
  for (const [subtipo, st] of subtipoRecebimentoMap.entries()) {
    subtiposArr.push({ subtipo, count: st.count, total: Math.round(st.total * 100) / 100 })
  }

  const output = {
    totalLinhasPlanilha: rows.length,
    totalLinhasDados: dataRows.length,
    headers,
    lojas: Array.from(lojasMap.entries()).map(([k, v]) => ({ loja: k, registros: v })),
    lojaDataResumo,
    periodo: {
      totalDiasDistintos: sortedDates.length,
      minDate,
      maxDate,
      amostraDias: sortedDates.slice(0, 15),
    },
    pdvs: Array.from(pdvsMap.entries()).map(([k, v]) => ({ pdv: k, registros: v })),
    tiposRecebimento: tiposArr,
    subtiposRecebimento: subtiposArr,
    valorTotalGeral: Math.round(valorTotalGeral * 100) / 100,
    amostraLinhas: dataRows.slice(0, 5),
  }

  fs.writeFileSync(
    path.resolve(process.cwd(), 'src/services/temp_analise_financas_completa.json'),
    JSON.stringify(output, null, 2),
  )
  console.log('Análise completa salva!')
}
