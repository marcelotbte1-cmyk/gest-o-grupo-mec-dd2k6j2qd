import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspecionar arquivo real', () => {
  it('inspeciona todas as abas e estruturas', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array', cellStyles: true })
    console.log('LISTA DE ABAS:', wb.SheetNames)

    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name]
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null,
        raw: false,
      }) as any[][]

      console.log(`\n================ ABA: ${name} (total ${rows.length} rows) ================`)
      for (let r = 0; r < Math.min(rows.length, 15); r++) {
        const rowFmt = rows[r] || []
        const rowSnippet = rowFmt
          .slice(0, 8)
          .map((v) => (v === null ? '' : String(v)))
          .join(' | ')
        console.log(`Row ${r}: ${rowSnippet}`)
      }
    }
  }, 120000)
})
