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

    const lojasMap = new Map()
    const datasMap = new Map()
    const pdvsMap = new Map()
    const tipoRecebimentoMap = new Map()
    const subtipoRecebimentoMap = new Map()
    let valorTotalGeral = 0

    function parseVal(v) {
      if (typeof v === 'number') return v
      if (typeof v === 'string') {
        // Ex: "R$ 5.29" -> o ponto é decimal! Se fosse 1.000,50 teria vírgula.
        // Se só tem ponto e 2 casas depois do ponto, é decimal americano!
        let clean = v.replace('R$', '').trim()
        if (clean.includes(',') && clean.includes('.')) {
          // ex: 1.234,56
          clean = clean.replace(/\./g, '').replace(',', '.')
        } else if (clean.includes(',')) {
          // ex: 5,29
          clean = clean.replace(',', '.')
        } else if (clean.includes('.')) {
          // ex: 5.29 -> já é decimal com ponto
        }
        const n = parseFloat(clean)
        return isNaN(n) ? 0 : n
      }
      return 0
    }

    const lojaDataMap = new Map()

    for (const r of dataRows) {
      const codLoja = String(r[0]).trim()
      const nomeLoja = String(r[1]).trim()
      const pdv = String(r[3]).trim()
      const dataVendaRaw = String(r[4]).trim()
      const valor = parseVal(r[5])
      const tipo = String(r[6]).trim()
      const subtipo = String(r[7]).trim()

      valorTotalGeral += valor
      const lojaKey = `${codLoja} - ${nomeLoja}`
      lojasMap.set(lojaKey, (lojasMap.get(lojaKey) || 0) + 1)

      let dataIso = ''
      if (dataVendaRaw.includes('/')) {
        const parts = dataVendaRaw.split(' ')[0].split('/')
        if (parts.length === 3) {
          dataIso = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
        }
      }
      if (dataIso) {
        datasMap.set(dataIso, (datasMap.get(dataIso) || 0) + 1)
      }
      if (pdv) pdvsMap.set(pdv, (pdvsMap.get(pdv) || 0) + 1)

      const curTipo = tipoRecebimentoMap.get(tipo) || { count: 0, total: 0 }
      curTipo.count += 1
      curTipo.total += valor
      tipoRecebimentoMap.set(tipo, curTipo)

      const curSub = subtipoRecebimentoMap.get(subtipo || '(em branco)') || { count: 0, total: 0 }
      curSub.count += 1
      curSub.total += valor
      subtipoRecebimentoMap.set(subtipo || '(em branco)', curSub)

      if (!lojaDataMap.has(lojaKey)) {
        lojaDataMap.set(lojaKey, new Set())
      }
      if (dataIso) {
        lojaDataMap.get(lojaKey).add(dataIso)
      }
    }

    const sortedDates = Array.from(datasMap.keys()).sort()
    const lojaDataResumo = {}
    for (const [loja, setDates] of lojaDataMap.entries()) {
      const arr = Array.from(setDates).sort()
      lojaDataResumo[loja] = {
        diasDistintos: setDates.size,
        minData: arr[0],
        maxData: arr[arr.length - 1],
        amostraDias: arr.slice(0, 10),
      }
    }

    const output = {
      totalLinhasPlanilha: rawRows.length,
      totalLinhasDados: dataRows.length,
      headers,
      lojas: Array.from(lojasMap.entries()).map(([k, v]) => ({ loja: k, registros: v })),
      lojaDataResumo,
      periodo: {
        totalDiasDistintos: sortedDates.length,
        minDate: sortedDates[0],
        maxDate: sortedDates[sortedDates.length - 1],
        amostraDias: sortedDates.slice(0, 15),
      },
      pdvs: Array.from(pdvsMap.entries()).map(([k, v]) => ({ pdv: k, registros: v })),
      tiposRecebimento: Array.from(tipoRecebimentoMap.entries()).map(([k, v]) => ({
        tipo: k,
        count: v.count,
        total: Math.round(v.total * 100) / 100,
      })),
      subtiposRecebimento: Array.from(subtipoRecebimentoMap.entries()).map(([k, v]) => ({
        subtipo: k,
        count: v.count,
        total: Math.round(v.total * 100) / 100,
      })),
      valorTotalGeral: Math.round(valorTotalGeral * 100) / 100,
      amostraLinhas: dataRows.slice(0, 10),
    }

    fs.writeFileSync(
      path.resolve(process.cwd(), 'src/services/temp_analise_financas_completa_v2.json'),
      JSON.stringify(output, null, 2),
    )
    expect(output.valorTotalGeral).toBeGreaterThan(0)
  })
})
