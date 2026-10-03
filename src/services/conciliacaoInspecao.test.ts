import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
// @ts-expect-error
import { readFileSync } from 'node:fs'

describe('Inspecao conciliacao real', () => {
  it('inspeciona ifood pontual', () => {
    const p =
      'src/assets/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx'
    const buf = readFileSync(p)
    const wb = XLSX.read(buf, { type: 'buffer' })
    const sheetName = wb.SheetNames[0]
    const ws = wb.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })

    // Mostra as 3 primeiras linhas e primeiras 20 colunas
    const info = {
      sheets: wb.SheetNames,
      totalRows: rows.length,
      row0: rows[0]?.slice(0, 30),
      row1: rows[1]?.slice(0, 30),
      row2: rows[2]?.slice(0, 30),
      row3: rows[3]?.slice(0, 30),
    }
    expect(info).toEqual({})
  })
})
