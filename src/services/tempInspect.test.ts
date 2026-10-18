import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspecionar planilha real', () => {
  it('inspeciona linhas e subtotais', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array', cellStyles: true })

    console.log('SHEETS:', wb.SheetNames)
    for (const name of [
      'DESPESAS - L1',
      'DESPESAS - L3',
      'DESPESAS - L6',
      'DESPESAS - L11',
      'BOLETOS - L1',
    ]) {
      const sheet = wb.Sheets[name]
      if (!sheet) {
        console.log(`Sheet ${name} NÃO encontrada`)
        continue
      }
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null,
        raw: false,
      }) as any[][]

      console.log(`\n=== ABA ${name} (${rows.length} linhas) ===`)
      for (let r = 0; r < Math.min(rows.length, 30); r++) {
        const row = rows[r]
        if (row && row.some((c) => c !== null && c !== '')) {
          console.log(`[${r}]`, JSON.stringify(row.slice(0, 8)))
        }
      }
    }
  }, 120000)
})
