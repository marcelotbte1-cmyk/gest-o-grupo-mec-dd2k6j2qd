import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
// @ts-expect-error node fs import
import { readFileSync, existsSync, writeFileSync } from 'fs'

const files = {
  ifood:
    'src/assets/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx',
  cielo: 'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
  alelo: 'src/assets/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx',
}

describe('Inspecao profunda conciliacao', () => {
  it('inspeciona os 3 arquivos detalhadamente', () => {
    const report: any = {}

    for (const [key, path] of Object.entries(files)) {
      if (!existsSync(path)) {
        report[key] = { error: `Arquivo não existe: ${path}` }
        continue
      }
      const buf = readFileSync(path)
      const wb = XLSX.read(buf, { type: 'buffer' })
      const sheetsInfo: any = {}

      for (const sName of wb.SheetNames) {
        const ws = wb.Sheets[sName]
        const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })

        // Localiza linha de cabeçalho
        let headerIdx = -1
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
          const filled = rows[i].filter((c) => c !== '' && c !== null && c !== undefined)
          if (filled.length >= 3) {
            headerIdx = i
            break
          }
        }

        const headers = headerIdx >= 0 ? rows[headerIdx] : []
        const dataRows = headerIdx >= 0 ? rows.slice(headerIdx + 1) : []

        // Metadados das linhas anteriores ao cabeçalho (se houver títulos, filtros, CNPJ)
        const metaRows = headerIdx > 0 ? rows.slice(0, headerIdx) : []

        // Amostragem de linhas
        const sampleRows = dataRows.slice(0, 3)

        // Resumo de colunas e valores distintos
        const colSummary: any = {}
        headers.forEach((h, colIdx) => {
          if (!h) return
          const values = dataRows
            .map((r) => r[colIdx])
            .filter((v) => v !== '' && v !== null && v !== undefined)
          const distinctValues = Array.from(new Set(values))
          colSummary[`col_${colIdx}_${h}`] = {
            totalNonEmpty: values.length,
            distinctCount: distinctValues.length,
            sampleValues: distinctValues.slice(0, 8),
            types: Array.from(new Set(values.map((v) => typeof v))),
          }
        })

        sheetsInfo[sName] = {
          totalRows: rows.length,
          headerRowIdx: headerIdx,
          metaRows: metaRows.filter((r) => r.some((c) => c !== '')),
          headersCount: headers.filter((h) => h !== '').length,
          headers: headers.map((h, i) => `[${i}] ${h}`).filter((h) => !h.endsWith(' ')),
          sampleRows,
          colSummary,
        }
      }

      report[key] = {
        sheetNames: wb.SheetNames,
        sheetsInfo,
      }
    }

    writeFileSync('scripts/vitest_inspect_output.json', JSON.stringify(report, null, 2))
    console.log('Salvo em scripts/vitest_inspect_output.json')
    // Read inspect_result.json if exists or write it directly
    const runInspectionMjsOutput: any = {}
    for (const [key, filePath] of Object.entries(files)) {
      if (!existsSync(filePath)) {
        runInspectionMjsOutput[key] = { error: 'Arquivo nao encontrado' }
        continue
      }
      const buf = readFileSync(filePath)
      const wb = XLSX.read(buf, { type: 'buffer' })
      const sheets: any = {}

      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName]
        const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })

        let headerIdx = -1
        for (let i = 0; i < Math.min(rows.length, 25); i++) {
          const nonEmpties = rows[i].filter((c) => c !== '' && c !== null && c !== undefined)
          if (nonEmpties.length >= 4) {
            headerIdx = i
            break
          }
        }

        if (headerIdx === -1) {
          for (let i = 0; i < Math.min(rows.length, 15); i++) {
            const nonEmpties = rows[i].filter((c) => c !== '' && c !== null && c !== undefined)
            if (nonEmpties.length >= 2) {
              headerIdx = i
              break
            }
          }
        }

        const rawHeaders = headerIdx >= 0 ? rows[headerIdx] : []
        const headers = rawHeaders.map((h, i) =>
          h !== undefined && h !== null && String(h).trim() !== '' ? String(h).trim() : `COL_${i}`,
        )
        const dataRows =
          headerIdx >= 0
            ? rows
                .slice(headerIdx + 1)
                .filter((r) => r.some((c) => c !== '' && c !== null && c !== undefined))
            : []

        const colStats: any = {}
        headers.forEach((h, colIdx) => {
          const colValues = dataRows
            .map((r) => r[colIdx])
            .filter((v) => v !== '' && v !== null && v !== undefined)
          const distinct = Array.from(new Set(colValues))
          colStats[h] = {
            colIndex: colIdx,
            count: colValues.length,
            distinctCount: distinct.length,
            samples: distinct.slice(0, 15),
          }
        })

        const dateCols: string[] = []
        const storeCols: string[] = []
        const modalityCols: string[] = []
        const valueCols: string[] = []

        headers.forEach((h) => {
          const hLower = h.toLowerCase()
          if (
            hLower.includes('data') ||
            hLower.includes('periodo') ||
            hLower.includes('dt') ||
            hLower.includes('venda')
          )
            dateCols.push(h)
          if (
            hLower.includes('loja') ||
            hLower.includes('estabelecimento') ||
            hLower.includes('cnpj') ||
            hLower.includes('filial') ||
            hLower.includes('restaurante')
          )
            storeCols.push(h)
          if (
            hLower.includes('forma') ||
            hLower.includes('pagamento') ||
            hLower.includes('modalidade') ||
            hLower.includes('produto') ||
            hLower.includes('bandeira') ||
            hLower.includes('canal') ||
            hLower.includes('cartao') ||
            hLower.includes('tipo')
          )
            modalityCols.push(h)
          if (
            hLower.includes('valor') ||
            hLower.includes('taxa') ||
            hLower.includes('total') ||
            hLower.includes('liquido') ||
            hLower.includes('bruto') ||
            hLower.includes('desconto') ||
            hLower.includes('comissao') ||
            hLower.includes('mdr')
          )
            valueCols.push(h)
        })

        sheets[sheetName] = {
          totalRows: rows.length,
          headerRowIdx: headerIdx,
          metaRows: rows.slice(0, Math.max(0, headerIdx)),
          headers,
          dataRowCount: dataRows.length,
          sampleRows: dataRows.slice(0, 5),
          colStats,
          detectedColumns: {
            dateCols,
            storeCols,
            modalityCols,
            valueCols,
          },
        }
      }

      runInspectionMjsOutput[key] = {
        sheetNames: wb.SheetNames,
        sheets,
      }
    }

    writeFileSync(
      'src/services/temp_inspect_output.ts',
      `export const INSPECT_OUTPUT = ${JSON.stringify(runInspectionMjsOutput, null, 2)};\n`,
    )
    expect(existsSync(files.ifood)).toBe(true)
    expect(existsSync(files.cielo)).toBe(true)
    expect(existsSync(files.alelo)).toBe(true)
    // Força falha com erro contendo o resumo ou grava
    expect(Object.keys(runInspectionMjsOutput)).toEqual(['ifood', 'cielo', 'alelo'])
    throw new Error('DEBUG_OUTPUT: ' + JSON.stringify(Object.keys(runInspectionMjsOutput)))
  })
})
