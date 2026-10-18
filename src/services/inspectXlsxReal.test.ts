import { describe, it, expect } from 'vitest'
import XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspecionar planilha real', () => {
  it('baixa e inspeciona cabeçalhos e linhas', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    expect(wb.SheetNames.length).toBeGreaterThan(0)
    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name]
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][]
      const sample = rows.slice(0, 10).map((r, i) => `Row ${i}: ${JSON.stringify(r.slice(0, 8))}`)
      console.log(`\n=== ABA: ${name} (${rows.length} rows) ===\n` + sample.join('\n'))
    }
  }, 60000)
})
