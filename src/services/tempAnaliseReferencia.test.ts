// @ts-nocheck
import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'
import * as fs from 'fs'
import * as path from 'path'

describe('Análise Finanças 360', () => {
  it('lê e analisa detalhadamente a aba Finanças 360', () => {
    const filePath = path.resolve(process.cwd(), 'src/assets/jjj-e0287.xlsx')
    console.log('[TEST] Arquivo existe?', fs.existsSync(filePath))
    if (!fs.existsSync(filePath)) {
      throw new Error(`Arquivo não encontrado em: ${filePath}`)
    }

    const buf = fs.readFileSync(filePath)
    const wb = XLSX.read(buf, { type: 'buffer' })
    console.log('[TEST] SheetNames:', wb.SheetNames)

    // Procurar aba Finanças 360
    const targetSheetName =
      wb.SheetNames.find(
        (s) => s.trim().toLowerCase().includes('finan') || s.trim().toLowerCase().includes('360'),
      ) || wb.SheetNames[0]

    console.log('[TEST] Target sheet:', targetSheetName)
    const ws = wb.Sheets[targetSheetName]

    // Obter todas as linhas como array de arrays
    const rawRows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    console.log('[TEST] Total rawRows:', rawRows.length)

    // Pegar as primeiras 20 linhas para inspecionar onde está o cabeçalho
    const first20 = rawRows.slice(0, 20)

    // Identificar a linha de cabeçalho mais provável (a linha com maior número de strings preenchidas não numéricas)
    let headerRowIdx = 0
    let maxCols = 0
    for (let i = 0; i < Math.min(20, rawRows.length); i++) {
      const row = rawRows[i]
      const filledTextCols = row.filter((c) => typeof c === 'string' && c.trim().length > 0).length
      if (filledTextCols > maxCols) {
        maxCols = filledTextCols
        headerRowIdx = i
      }
    }

    const headers = rawRows[headerRowIdx]
    console.log('[TEST] Linha de cabeçalho detectada idx:', headerRowIdx, 'headers:', headers)

    // Ler dados a partir da linha após o cabeçalho
    const dataRows = rawRows.slice(headerRowIdx + 1).filter((r) => r.some((c) => c !== ''))

    // Mapear tipos de cada coluna e valores distintos
    const colStats = headers.map((colName, colIdx) => {
      const values = dataRows
        .map((r) => r[colIdx])
        .filter((v) => v !== '' && v !== undefined && v !== null)
      const distinct = Array.from(new Set(values.map((v) => String(v).trim())))
      const types = Array.from(new Set(values.map((v) => typeof v)))
      return {
        colIdx,
        colName: String(colName).trim(),
        totalFilled: values.length,
        distinctCount: distinct.length,
        sampleDistinct: distinct.slice(0, 25),
        types,
      }
    })

    // Analisar coluna de datas
    // Encontrar possíveis colunas de data
    const dateCols = colStats.filter((c) => {
      const name = c.colName.toLowerCase()
      return (
        name.includes('data') ||
        name.includes('dt') ||
        name.includes('dia') ||
        name.includes('periodo') ||
        name.includes('emissao') ||
        name.includes('venda')
      )
    })

    const result = {
      targetSheetName,
      allSheetNames: wb.SheetNames,
      totalRawRows: rawRows.length,
      headerRowIdx,
      headers,
      first15Rows: rawRows.slice(0, 15),
      colStats,
      dateCols,
      sample5Rows: dataRows.slice(0, 5),
    }

    fs.writeFileSync(
      path.resolve(process.cwd(), 'src/services/temp_analise_financas_raw.json'),
      JSON.stringify(result, null, 2),
    )
    console.log('[TEST] Análise concluída e salva com sucesso!')
    expect(result.totalRawRows).toBe(-1) // forçar falha para vermos o console e output no runner se falhar
  })
})
