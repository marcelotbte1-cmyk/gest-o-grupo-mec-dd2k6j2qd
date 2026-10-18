import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspeção minuciosa de abas', () => {
  it('inspeciona linhas de L1, L3, L6, L11', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })

    for (const name of ['DESPESAS - L1', 'DESPESAS - L3', 'DESPESAS - L6', 'DESPESAS - L11']) {
      const sheet = wb.Sheets[name]
      if (!sheet) {
        console.log(`Aba ${name} não encontrada`)
        continue
      }
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as any[][]
      console.log(`\n=================== ${name} (total ${rows.length} linhas) ===================`)

      // Procura cabeçalho
      for (let r = 0; r < Math.min(rows.length, 10); r++) {
        const row = rows[r] || []
        console.log(`r${r}:`, JSON.stringify(row.slice(0, 10)))
      }

      // Mostra as primeiras 40 linhas de dados
      console.log('--- Dados r4..r50 ---')
      for (let r = 4; r < Math.min(rows.length, 50); r++) {
        const row = rows[r] || []
        const col0 = row[0]
        const col1 = row[1]
        const col2 = row[2]
        const col3 = row[3]
        const col4 = row[4]
        // Verifica se tem algum valor
        const temTexto = col0 || col1 || col2
        if (temTexto) {
          console.log(
            `r${r}: [0]=${JSON.stringify(col0)}, [1]=${JSON.stringify(col1)}, [2]=${JSON.stringify(col2)}, [3]=${JSON.stringify(col3)}, [4]=${JSON.stringify(col4)}`,
          )
        }
      }
    }
  }, 120000)
})
