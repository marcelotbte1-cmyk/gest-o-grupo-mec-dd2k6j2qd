// @ts-nocheck
import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'
import * as fs from 'fs'
import * as path from 'path'

describe('Análise estrutural do arquivo local jjj-e0287.xlsx', () => {
  it('inspeciona a estrutura das abas e colunas', () => {
    const filePath = path.resolve(process.cwd(), 'src/assets/jjj-e0287.xlsx')
    console.log('Verificando existência do arquivo:', fs.existsSync(filePath))
    if (!fs.existsSync(filePath)) {
      throw new Error(`Arquivo não encontrado em: ${filePath}`)
    }

    const fileBuffer = fs.readFileSync(filePath)
    console.log('Tamanho em bytes:', fileBuffer.byteLength)

    const wb = XLSX.read(fileBuffer, { type: 'buffer' })
    console.log('Nomes das abas:', wb.SheetNames)

    const report: any = {
      sheetNames: wb.SheetNames,
      sheets: {},
    }

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName]
      const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      console.log(`Aba: ${sheetName}, total de linhas lidas: ${rows.length}`)

      // Amostra das primeiras 25 linhas
      const first25 = rows.slice(0, 25)
      // Procurar linhas não vazias
      const nonEmpty = rows.filter(
        (r) => r && r.some((c) => c !== '' && c !== null && c !== undefined),
      )

      // Coletar cabeçalhos ou possíveis colunas
      report.sheets[sheetName] = {
        totalRows: rows.length,
        nonEmptyRows: nonEmpty.length,
        ref: ws['!ref'],
        first25Rows: first25,
      }
    }

    fs.writeFileSync(
      path.resolve(process.cwd(), 'src/services/temp_analise_output.json'),
      JSON.stringify(report, null, 2),
    )
    expect(report.sheetNames.length).toBe(99999)
  })
})
