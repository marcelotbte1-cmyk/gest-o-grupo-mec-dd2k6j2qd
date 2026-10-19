import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

const url =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/1.despesas-e-boletos-2-ab815.xlsx'

describe('Análise profunda das abas do arquivo real', () => {
  it('inspeciona cores, subtotais e layouts', async () => {
    const res = await fetch(url)
    const buf = await res.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array', cellStyles: true })

    console.log('SheetNames:', wb.SheetNames)

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName]
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as any[][]
      console.log(`\n=================== ${sheetName} (${rows.length} linhas) ===================`)

      // se for BOLETOS ou DESPESAS
      if (
        sheetName.includes('DESPESAS - L3') ||
        sheetName.includes('DESPESAS - L6') ||
        sheetName.includes('DESPESAS - L11')
      ) {
        // Encontrar cabeçalho de competência
        let headerRow = -1
        let colJan26 = -1
        for (let r = 0; r < Math.min(rows.length, 10); r++) {
          const row = rows[r] || []
          for (let c = 0; c < row.length; c++) {
            const v = String(row[c] || '')
            if (v.includes('2026-01') || v.includes('jan/26') || v.includes('01/2026')) {
              headerRow = r
              colJan26 = c
              break
            }
          }
          if (headerRow >= 0) break
        }
        console.log(`[${sheetName}] headerRow=${headerRow}, colJan26=${colJan26}`)

        // Listar linhas com texto na col 0
        for (let r = headerRow >= 0 ? headerRow : 0; r < rows.length; r++) {
          const row = rows[r] || []
          const txt = row[0]
          const valJan26 = colJan26 >= 0 ? row[colJan26] : null

          // Estilo da celula r, 0 e r, colJan26
          const cellRef0 = XLSX.utils.encode_cell({ r, c: 0 })
          const cell0 = sheet[cellRef0]
          const s0 = cell0?.s
          // vamos ver como vem o estilo
          const fill = s0?.fill
          const fgColor = fill?.fgColor
          const bgColor = fill?.bgColor
          const patternType = fill?.patternType

          if (txt != null || valJan26 != null) {
            console.log(
              `r${r}: txt="${txt}" | jan26=${valJan26} | fill=${JSON.stringify(fill)} | s=${JSON.stringify(s0)}`,
            )
          }
        }
      } else if (
        sheetName.includes('BOLETOS - L6') ||
        sheetName.includes('BOLETOS - L11') ||
        sheetName.includes('BOLETOS - L3') ||
        sheetName.includes('BOLETOS - L1')
      ) {
        console.log(`--- Amostra das primeiras 25 linhas de ${sheetName} ---`)
        for (let r = 0; r < Math.min(rows.length, 25); r++) {
          console.log(`r${r}:`, JSON.stringify(rows[r]))
        }
      }
    }
  }, 120000)
})
