import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { carregarWorkbookReal } from './metasInspecaoReal'

describe('Inspeção Estrutural da Planilha Real 12.METAS', () => {
  it('carrega e detalha as abas L1 a L12', async () => {
    const wb = await carregarWorkbookReal()
    expect(wb.SheetNames.length).toBeGreaterThan(0)

    const resultadoAba: Record<string, any> = {}

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName]
      const matriz = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
      
      const linhasComTexto = []
      for (let r = 0; r < matriz.length; r++) {
        const row = matriz[r]
        if (row && row.some((c) => c !== '')) {
          linhasComTexto.push({
            r: r + 1, // linha Excel 1-based
            idx: r, // 0-based
            row: row.slice(0, 15),
          })
        }
      }

      resultadoAba[sheetName] = {
        totalLinhas: matriz.length,
        linhasComTexto: linhasComTexto.slice(0, 75), // primeiras 75 linhas com dados
      }
    }

    // Lança detalhes no erro para vermos a saída exata no relatório de testes do QA
    const resumoL1 = resultadoAba['L1']?.linhasComTexto?.slice(0, 20)
    const resumoL3 = resultadoAba['L3']?.linhasComTexto?.slice(0, 20)
    const resumoL4 = resultadoAba['L4']?.linhasComTexto?.slice(0, 20)
    const resumoL10 = resultadoAba['L10']?.linhasComTexto?.slice(0, 20)

    const snapshot = {
      sheets: wb.SheetNames,
      L1_inicio: resumoL1,
      L3_inicio: resumoL3,
      L4_inicio: resumoL4,
      L10_inicio: resumoL10,
    }

    // Falhamos de propósito neste turno para ler a matriz exata no output de QA
    expect(JSON.stringify(snapshot, null, 2)).toBe('INSPECIONAR')
  })
})
