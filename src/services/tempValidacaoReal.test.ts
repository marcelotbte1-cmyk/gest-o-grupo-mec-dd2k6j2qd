import { describe, it } from 'vitest'
declare const require: any
const fs = require('node:fs')
const path = require('node:path')
import * as XLSX from 'xlsx'

describe('inspecao direta cielo', () => {
  it('inspeciona cabecalho e linhas cielo', () => {
    const filePath = path.resolve(
      'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
    )
    const buf = fs.readFileSync(filePath)
    const wb = XLSX.read(buf, { type: 'buffer' })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })

    let headerIdx = -1
    for (let i = 0; i < 20; i++) {
      const line = (rows[i] || []).join(' ')
      if (line.includes('Forma de pagamento') || line.includes('Valor bruto')) {
        headerIdx = i
        break
      }
    }
    const header = rows[headerIdx] || []

    const formas = new Map<string, number>()
    const parcelas = new Map<string, number>()
    const tiposLancamento = new Map<string, number>()
    const canais = new Map<string, number>()
    const terminais = new Map<string, number>()
    const statusMap = new Map<string, number>()

    const idxForma = header.findIndex((h: string) => h.includes('Forma de pagamento'))
    const idxParc = header.findIndex((h: string) => h.includes('parcelas') || h === 'Parcela')
    const idxTotalParc = header.findIndex((h: string) => h.includes('Quantidade total de parcelas'))
    const idxTipoLanc = header.findIndex((h: string) => h.includes('Tipo de lançamento'))
    const idxCanal = header.findIndex((h: string) => h.includes('Canal'))
    const idxTerm = header.findIndex((h: string) => h.includes('terminal') || h.includes('máquina'))
    const idxStatus = header.findIndex((h: string) => h.includes('Status'))
    const idxBruto = header.findIndex((h: string) => h.includes('Valor bruto'))
    const idxTaxa = header.findIndex((h: string) => h.includes('Taxa/tarifa') || h.includes('Taxa'))

    const samples: any[] = []

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r]
      if (!row || row.length === 0) continue
      const forma = String(row[idxForma] || '')
      const parc = String(row[idxParc] || '')
      const totalParc = String(row[idxTotalParc] || '')
      const tipoLanc = String(row[idxTipoLanc] || '')
      const canal = String(row[idxCanal] || '')
      const term = String(row[idxTerm] || '')
      const st = String(row[idxStatus] || '')

      formas.set(forma, (formas.get(forma) || 0) + 1)
      parcelas.set(
        `${parc} / tot:${totalParc}`,
        (parcelas.get(`${parc} / tot:${totalParc}`) || 0) + 1,
      )
      tiposLancamento.set(tipoLanc, (tiposLancamento.get(tipoLanc) || 0) + 1)
      canais.set(canal, (canais.get(canal) || 0) + 1)
      terminais.set(term, (terminais.get(term) || 0) + 1)
      statusMap.set(st, (statusMap.get(st) || 0) + 1)

      if (samples.length < 5) {
        samples.push({
          rowIdx: r,
          forma,
          parc,
          totalParc,
          tipoLanc,
          canal,
          term,
          st,
          bruto: row[idxBruto],
          taxa: row[idxTaxa],
        })
      }
    }

    // Coleta total bruto somando por forma
    const brutoPorForma: Record<string, number> = {}
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r]
      const st = String(row[idxStatus] || '').toLowerCase()
      if (st.includes('não aprovad') || st.includes('cancelad') || st.includes('rejeitad')) continue
      const forma = String(row[idxForma] || '')
      const val =
        typeof row[idxBruto] === 'number'
          ? row[idxBruto]
          : parseFloat(String(row[idxBruto]).replace(',', '.'))
      brutoPorForma[forma] = (brutoPorForma[forma] || 0) + (isNaN(val) ? 0 : val)
    }

    const resultObj = {
      headerIdx,
      header: header.map((h: string, i: number) => `${i}: ${h}`),
      formas: Object.fromEntries(formas),
      parcelas: Object.fromEntries(parcelas),
      tiposLancamento: Object.fromEntries(tiposLancamento),
      canais: Object.fromEntries(canais),
      terminais: Object.fromEntries(terminais),
      statusMap: Object.fromEntries(statusMap),
      brutoPorForma,
      samples,
    }
    // Lança como erro para ser exibido pelo vitest no QA
    throw new Error(`INSPECTION_RESULT: ${JSON.stringify(resultObj, null, 2)}`)
  })
})
