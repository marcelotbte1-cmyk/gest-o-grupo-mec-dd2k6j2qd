import * as XLSX from 'xlsx'
import * as fs from 'fs'
import * as path from 'path'

const files = {
  ifood:
    'src/assets/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx',
  cielo: 'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
  alelo: 'src/assets/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx',
}

for (const [key, filePath] of Object.entries(files)) {
  console.log(`\n======================================================`)
  console.log(`ARQUIVO: ${key} -> ${filePath}`)
  console.log(`======================================================`)
  if (!fs.existsSync(filePath)) {
    console.error(`Arquivo não existe: ${filePath}`)
    continue
  }
  const buf = fs.readFileSync(filePath)
  const wb = XLSX.read(buf, { type: 'buffer' })
  console.log('SheetNames:', wb.SheetNames)

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    console.log(`\n--- Sheet [${sheetName}] - Total de linhas: ${rows.length} ---`)
    // primeiras 15 linhas
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const r = rows[i]
      if (r.some((c) => c !== '')) {
        console.log(`[L${i + 1}]`, JSON.stringify(r))
      }
    }
  }
}
