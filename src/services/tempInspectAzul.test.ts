import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspeção detalhada de L03, L06, L11', () => {
  it('imprime estrutura de linhas de L3, L6, L11', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array', cellStyles: true })

    for (const name of [
      'DESPESAS - L3',
      'DESPESAS - L6',
      'DESPESAS - L11',
      'DESPESAS - L1',
      'BOLETOS - L1',
    ]) {
      const sheet = wb.Sheets[name]
      if (!sheet) {
        console.log(`Aba ${name} não encontrada`)
        continue
      }
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as any[][]
      console.log(`\n=================== ${name} (total ${rows.length} linhas) ===================`)

      // Mostra cabeçalho
      for (let r = 0; r < Math.min(rows.length, 6); r++) {
        console.log(`r${r}:`, JSON.stringify(rows[r]))
      }

      // Mostra todas as linhas com texto na coluna 0 ou 1
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r] || []
        const c0 = row[0]
        const c1 = row[1]
        const c2 = row[2]
        const c3 = row[3]
        const c4 = row[4]
        // Se tem texto
        if (c0 || c1 || c2) {
          // Checa estilo de cell0 e cell1
          const cellRef0 = XLSX.utils.encode_cell({ r, c: 0 })
          const cellRef1 = XLSX.utils.encode_cell({ r, c: 1 })
          const obj0 = sheet[cellRef0]
          const obj1 = sheet[cellRef1]
          const fill0 = obj0?.s?.fill?.fgColor?.rgb || obj0?.s?.fill?.bgColor?.rgb || ''
          const fill1 = obj1?.s?.fill?.fgColor?.rgb || obj1?.s?.fill?.bgColor?.rgb || ''
          console.log(
            `r${r} [c0=${JSON.stringify(c0)}, c1=${JSON.stringify(c1)}, c2=${JSON.stringify(c2)}, c3=${JSON.stringify(c3)}, c4=${JSON.stringify(c4)}] (fill0=${fill0}, fill1=${fill1})`,
          )
        }
      }
    }
  }, 120000)
})
