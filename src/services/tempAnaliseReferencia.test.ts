import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'

const URL_ARQUIVO =
  'https://dagtlwojkqyivnjgveda.supabase.co/storage/v1/object/public/message-attachments/cdf0f117-ef43-4c6f-977e-58ef64c1862c/jjj-f8fe2.xlsx'

describe('Análise estrutural temporária do arquivo de referência', () => {
  it('chama hook backend para testar conexão com a URL', async () => {
    const pbUrl = 'https://gestao-operacional-grupo-mec-be3ab.shrd00.internal.goskip.dev'
    const resp = await fetch(`${pbUrl}/backend/v1/analise-jjj`)
    const data = await resp.json()
    console.log('RESPOSTA BACKEND:', data)
    expect(data.status).toBe(200)
  })

  it('baixa e inspeciona abas, cabeçalhos, colunas e granularidade', async () => {
    const resp = await fetch(URL_ARQUIVO)
    if (!resp.ok) {
      throw new Error(`Falha ao baixar arquivo: HTTP ${resp.status} ${resp.statusText}`)
    }
    const buf = await resp.arrayBuffer()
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
      const headerRows = rows.slice(0, 10)

      // Encontrar primeira linha com dados reais e linhas não vazias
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
        mergesSample: merges.slice(0, 10),
        first10Rows: headerRows.map((r) => r.map((c) => (typeof c === 'string' ? c.trim() : c))),
      }
    }

    console.log('=== RELATORIO ESTRUTURA GERAL ===')
    console.log(JSON.stringify(relatorio, null, 2))
    throw new Error('DUMP_ANALISE_1:\n' + JSON.stringify(relatorio, null, 2))
  }, 60000)
})
