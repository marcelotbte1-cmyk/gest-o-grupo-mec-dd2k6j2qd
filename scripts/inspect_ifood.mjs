import * as XLSX from 'xlsx'
import * as fs from 'fs'

const ifoodPath =
  'src/assets/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx'
const buf = fs.readFileSync(ifoodPath)
const wb = XLSX.read(buf, { type: 'buffer' })

console.log('--- IFOOD WORKBOOK ---')
console.log('Sheets:', wb.SheetNames)

for (const name of wb.SheetNames) {
  const ws = wb.Sheets[name]
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
  console.log(`Sheet: ${name}, Total rows: ${rows.length}`)

  // Find header row (usually first non-empty row)
  let headerIdx = -1
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if (rows[i].filter((c) => c !== '').length > 3) {
      headerIdx = i
      break
    }
  }

  if (headerIdx >= 0) {
    const headers = rows[headerIdx]
    console.log(`Header row index: ${headerIdx}`)
    console.log('Headers (count=' + headers.length + '):')
    headers.forEach((h, idx) => {
      if (h !== '') console.log(`  [col ${idx}] "${h}"`)
    })

    console.log('\nSample row 1 (data):')
    const r1 = rows[headerIdx + 1]
    if (r1) {
      headers.forEach((h, idx) => {
        if (h !== '' || r1[idx] !== '')
          console.log(`  ${h || 'col_' + idx}: ${JSON.stringify(r1[idx])}`)
      })
    }

    console.log('\nSample row 2 (data):')
    const r2 = rows[headerIdx + 2]
    if (r2) {
      headers.forEach((h, idx) => {
        if (h !== '' || r2[idx] !== '')
          console.log(`  ${h || 'col_' + idx}: ${JSON.stringify(r2[idx])}`)
      })
    }

    // Inspect distinct values of store / merchant / restaurant identifiers, dates, payment types, status
    console.log('\nScanning data rows...')
    const dates = new Set()
    const stores = new Set()
    const paymentMethods = new Set()
    const statuses = new Set()

    // Find index of relevant columns
    const findCol = (kw) => headers.findIndex((h) => String(h).toLowerCase().includes(kw))

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const row = rows[i]
      if (!row || row.every((c) => c === '')) continue
      // collect sample values
    }
  }
}
