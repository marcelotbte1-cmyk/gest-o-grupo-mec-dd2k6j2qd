// @ts-nocheck
import { describe, it } from 'vitest'
import * as XLSX from 'xlsx'

describe('Análise estrutural temporária do arquivo de referência', () => {
  it('baixa da URL e inspeciona estrutura do arquivo', async () => {
    const URL_ARQUIVO =
      'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/jjj-f8fe2.xlsx'
    console.log('Iniciando fetch...');
    const res = await fetch(URL_ARQUIVO)
    console.log('Fetch status:', res.status)
    const buf = await res.arrayBuffer()
    console.log('Buffer bytes:', buf.byteLength)
    const wb = XLSX.read(buf, { type: 'array' })

    const relatorio: any = {
      sheetNames: wb.SheetNames,
      sheetsInfo: {},
    }

    for (const name of wb.SheetNames) {
      const ws = wb.Sheets[name]
      const range = ws['!ref']
      const merges = ws['!merges'] || []
      const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })

      const totalLinhas = rows.length
      const headerRows = rows.slice(0, 15)

      let linhasPreenchidas = 0
      for (const r of rows) {
        if (r && r.some((c: any) => c !== '' && c !== null && c !== undefined)) {
          linhasPreenchidas++
        }
      }

      relatorio.sheetsInfo[name] = {
        range,
        totalLinhasRaw: totalLinhas,
        linhasPreenchidas,
        numMerges: merges.length,
        mergesSample: merges.slice(0, 20),
        first15Rows: headerRows.map((r) => r.map((c) => (typeof c === 'string' ? c.trim() : c))),
      }
    }

    console.error('=== RESULTADO ESTRUTURA GERAL ===')
    console.error('DUMP_START:' + JSON.stringify(relatorio) + ':DUMP_END')
    throw new Error('DUMP_FAIL_INTENTIONAL')
  }, 60000)
})
