import * as XLSX from 'xlsx'
import * as fs from 'fs'

export const files = {
  ifood:
    'src/assets/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx',
  cielo: 'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
  alelo: 'src/assets/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx',
}

export function executarInspecaoCompleta() {
  const summary = {}

  for (const [key, filePath] of Object.entries(files)) {
    if (!fs.existsSync(filePath)) {
      summary[key] = { error: 'Arquivo nao encontrado: ' + filePath }
      continue
    }
    const buf = fs.readFileSync(filePath)
    const wb = XLSX.read(buf, { type: 'buffer' })
    const sheets = {}

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName]
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })

      let headerIdx = -1
      for (let i = 0; i < Math.min(rows.length, 30); i++) {
        const nonEmpties = rows[i].filter((c) => c !== '' && c !== null && c !== undefined)
        const rowStr = rows[i].join(' ')
        if (rowStr.includes('Ouvidoria') || rowStr.includes('Filtros:')) {
          continue
        }
        if (
          nonEmpties.length >= 8 ||
          rowStr.includes('Data da venda') ||
          rowStr.includes('ID COMPLETO')
        ) {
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

      const colStats = {}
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

      const distinctDaysMap = {}
      headers.forEach((h, colIdx) => {
        const hLower = h.toLowerCase()
        if (
          hLower.includes('data') ||
          hLower.includes('dt') ||
          hLower.includes('período') ||
          hLower.includes('periodo')
        ) {
          const daySet = new Set()
          dataRows.forEach((r) => {
            const val = String(r[colIdx] || '').trim()
            if (val) {
              const part = val.split(' ')[0]
              if (part.includes('/') || part.includes('-')) {
                daySet.add(part)
              }
            }
          })
          distinctDaysMap[h] = {
            totalDistinctDays: daySet.size,
            days: Array.from(daySet).sort(),
          }
        }
      })

      const dateCols = []
      const storeCols = []
      const modalityCols = []
      const valueCols = []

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
        distinctDaysMap,
        detectedColumns: {
          dateCols,
          storeCols,
          modalityCols,
          valueCols,
        },
      }
    }

    summary[key] = {
      sheetNames: wb.SheetNames,
      sheets,
    }
  }

  return summary
}

const summary = executarInspecaoCompleta()
fs.writeFileSync('scripts/inspect_result.json', JSON.stringify(summary, null, 2))
console.log('Inspeção concluída com sucesso! Resultado salvo em scripts/inspect_result.json')
