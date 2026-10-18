import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

describe('Inspect xlsx online', () => {
  it('downloads and inspects sheets', async () => {
    const url =
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-d2764.xlsx'
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    console.log('Sheet names:', wb.SheetNames)
    for (const name of wb.SheetNames) {
      if (name.includes('BOLETO')) {
        const ws = wb.Sheets[name]
        const data = XLSX.utils.sheet_to_json(ws, { header: 1 })
        console.log(`=== Sheet ${name} (rows: ${data.length}) ===`)
        console.log('First 10 rows:', JSON.stringify(data.slice(0, 10)))
      } else if (
        name.includes('DESPESAS') &&
        (name.includes('L1') || name.includes('L3') || name.includes('L11'))
      ) {
        const ws = wb.Sheets[name]
        const data = XLSX.utils.sheet_to_json(ws, { header: 1 })
        console.log(`=== Sheet ${name} (rows: ${data.length}) ===`)
        console.log('First 8 rows:', JSON.stringify(data.slice(0, 8)))
      }
    }
  })
})
