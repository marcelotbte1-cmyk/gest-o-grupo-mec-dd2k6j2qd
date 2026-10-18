import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'
import { casarLojaPorCodigo } from './despesasImportParser'
import type { Loja } from '@/types'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Inspecionar layouts e regras das abas reais', () => {
  it('inspeciona e calcula números cravados direto da planilha', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array', cellStyles: true })

    console.log('SHEETS:', wb.SheetNames)
    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name]
      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: null,
        raw: false,
      }) as any[][]

      // Verificação de DESPESAS - L1
      if (name.includes('DESPESAS') && name.includes('L1')) {
        console.log(`\n--- INSPEÇÃO DETALHADA: ${name} ---`)
        for (let r = 0; r < Math.min(rows.length, 10); r++) {
          console.log(`R${r}:`, (rows[r] || []).slice(0, 10))
        }
      }

      // Verificação de BOLETOS - L1
      if (name.includes('BOLETOS') && name.includes('L1')) {
        console.log(`\n--- INSPEÇÃO DETALHADA: ${name} ---`)
        for (let r = 0; r < Math.min(rows.length, 15); r++) {
          console.log(`R${r}:`, (rows[r] || []).slice(0, 10))
        }
      }

      // Verificação de L6 e L11
      if (name.includes('L6') || name.includes('L11')) {
        console.log(`\n--- INSPEÇÃO DETALHADA: ${name} ---`)
        for (let r = 0; r < Math.min(rows.length, 12); r++) {
          console.log(`R${r}:`, (rows[r] || []).slice(0, 10))
        }
      }
    }
  }, 120000)
})
