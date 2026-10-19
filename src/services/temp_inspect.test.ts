import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

describe('Inspeção XLSX Real', () => {
  it('Baixar e inspecionar abas', async () => {
    const url =
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'
    const resp = await fetch(url)
    const arrayBuffer = await resp.arrayBuffer()
    const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array', cellStyles: true })

    console.log('--- SHEET NAMES ---', wb.SheetNames)

    // A1: L6 Consumo
    const sheetL6 = wb.Sheets['DESPESAS - L6']
    if (sheetL6) {
      const rowsL6: any[][] = XLSX.utils.sheet_to_json(sheetL6, { header: 1, defval: null })
      console.log('--- L6 TOTAL ROWS ---', rowsL6.length)
      // Procurar linhas em volta de CONSUMO
      for (let r = 0; r < rowsL6.length; r++) {
        const row = rowsL6[r]
        const str = JSON.stringify(row)
        if (
          str &&
          (str.toLowerCase().includes('consumo') ||
            str.toLowerCase().includes('energia') ||
            str.toLowerCase().includes('6981') ||
            str.toLowerCase().includes('7181') ||
            str.toLowerCase().includes('200'))
        ) {
          console.log(`L6 Row ${r}:`, row.slice(0, 8))
        }
      }
    }

    // A2 e A3: L11 Divulgação
    const sheetL11 = wb.Sheets['DESPESAS - L11']
    if (sheetL11) {
      const rowsL11: any[][] = XLSX.utils.sheet_to_json(sheetL11, { header: 1, defval: null })
      console.log('--- L11 TOTAL ROWS ---', rowsL11.length)
      for (let r = 0; r < rowsL11.length; r++) {
        const row = rowsL11[r]
        const str = JSON.stringify(row)
        if (
          str &&
          (str.toLowerCase().includes('divulga') ||
            str.toLowerCase().includes('365') ||
            str.toLowerCase().includes('480') ||
            str.toLowerCase().includes('260') ||
            str.toLowerCase().includes('220'))
        ) {
          console.log(`L11 Row ${r}:`, row.slice(0, 15))
        }
      }
    }
  }, 120000)
})
