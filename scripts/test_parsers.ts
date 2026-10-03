import fs from 'fs'
import path from 'path'
import * as XLSX from 'xlsx'
import {
  parseCieloWorkbook,
  parseAleloWorkbook,
  parseIfoodConciliacaoWorkbook,
} from './src/services/conciliacaoOperadorasParser'

const cieloPath = path.resolve(
  'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
)
const aleloPath = path.resolve(
  'src/assets/vendasparceiroshistoricodetalhe-20260901-20260930-1-1-xlsx-a7856.xlsx',
)
const ifoodPath = path.resolve(
  'src/assets/relatorio-pedidos45b6e9ce17bd994b2ff891ef3399900c5e88bcbedd7d137814aa2f85541ac1a02026-09-01-2026-09-30-18900.xlsx',
)

function inspecionarRaw(filePath: string, nome: string) {
  console.log(`\n=================== INSPECIONANDO ${nome} ===================`)
  const buf = fs.readFileSync(filePath)
  const wb = XLSX.read(buf, { type: 'buffer' })
  console.log('SheetNames:', wb.SheetNames)
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
  console.log(`Total rows: ${rows.length}`)
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    console.log(`Linha ${i}:`, JSON.stringify(rows[i].slice(0, 15)))
  }
}

try {
  inspecionarRaw(cieloPath, 'CIELO')
  const cieloBuf = fs.readFileSync(cieloPath)
  const cieloRes = parseCieloWorkbook(
    cieloBuf.buffer.slice(cieloBuf.byteOffset, cieloBuf.byteOffset + cieloBuf.byteLength),
  )
  console.log('CIELO RESULTADO:', {
    fonte: cieloRes.fonte,
    diasTotal: cieloRes.periodo.diasTotal,
    periodo: cieloRes.periodo,
    totais: cieloRes.totais,
    primeiros3Dias: cieloRes.dias.slice(0, 3),
  })
} catch (e: any) {
  console.error('ERRO CIELO:', e)
}

try {
  inspecionarRaw(aleloPath, 'ALELO')
  const aleloBuf = fs.readFileSync(aleloPath)
  const aleloRes = parseAleloWorkbook(
    aleloBuf.buffer.slice(aleloBuf.byteOffset, aleloBuf.byteOffset + aleloBuf.byteLength),
  )
  console.log('ALELO RESULTADO:', {
    fonte: aleloRes.fonte,
    diasTotal: aleloRes.periodo.diasTotal,
    periodo: aleloRes.periodo,
    totais: aleloRes.totais,
    primeiros3Dias: aleloRes.dias.slice(0, 3),
  })
} catch (e: any) {
  console.error('ERRO ALELO:', e)
}

try {
  const ifoodBuf = fs.readFileSync(ifoodPath)
  const ifoodRes = parseIfoodConciliacaoWorkbook(
    ifoodBuf.buffer.slice(ifoodBuf.byteOffset, ifoodBuf.byteOffset + ifoodBuf.byteLength),
  )
  console.log('IFOOD RESULTADO:', {
    fonte: ifoodRes.fonte,
    diasTotal: ifoodRes.periodo.diasTotal,
    totais: ifoodRes.totais,
  })
} catch (e: any) {
  console.error('ERRO IFOOD:', e)
}
