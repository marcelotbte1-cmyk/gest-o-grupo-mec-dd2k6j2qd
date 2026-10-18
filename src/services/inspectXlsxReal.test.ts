import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspecionar abas e coluna C', () => {
  it('inspeciona todas as abas de boletos', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    console.log('SHEETS:', wb.SheetNames)

    for (const name of wb.SheetNames) {
      if (!name.toLowerCase().includes('boleto')) continue
      const sheet = wb.Sheets[name]
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null,
        raw: false,
      }) as any[][]
      const rawRows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null,
        raw: true,
      }) as any[][]

      console.log(
        `\n================ ABA BOLETO: ${name} (total ${rows.length} rows) ================`,
      )
      for (let r = 0; r < Math.min(rows.length, 12); r++) {
        const rowFmt = rows[r] || []
        const rowRaw = rawRows[r] || []
        // Inspeciona também a célula real do sheet
        const cellA = sheet[XLSX.utils.encode_cell({ r, c: 0 })]
        const cellB = sheet[XLSX.utils.encode_cell({ r, c: 1 })]
        const cellC = sheet[XLSX.utils.encode_cell({ r, c: 2 })]
        const cellD = sheet[XLSX.utils.encode_cell({ r, c: 3 })]
        console.log(`Row ${r}:
  Formatted: A="${rowFmt[0]}" | B="${rowFmt[1]}" | C="${rowFmt[2]}" | D="${rowFmt[3]}"
  Raw:       A=${JSON.stringify(rowRaw[0])} | B=${JSON.stringify(rowRaw[1])} | C=${JSON.stringify(rowRaw[2])} | D=${JSON.stringify(rowRaw[3])}
  Cell C obj: t=${cellC?.t}, v=${cellC?.v}, w=${cellC?.w}, z=${cellC?.z}`)
      }
    }
  }, 120000)
})
