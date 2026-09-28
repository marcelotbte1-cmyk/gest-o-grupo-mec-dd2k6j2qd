import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  lerWorkbookSimplesNacional,
  normalizarCompetencia,
  parseValorNumerico,
} from './impostosImportParser'

describe('impostosImportParser', () => {
  it('normaliza competências variadas corretamente', () => {
    expect(normalizarCompetencia('2025-01-01')?.comp).toBe('2025-01')
    expect(normalizarCompetencia('2026-07-26')?.comp).toBe('2026-07')
    expect(normalizarCompetencia('01/01/2025')?.comp).toBe('2025-01')
    expect(normalizarCompetencia('')).toBeNull()
  })

  it('converte valores numéricos no padrão BR e US', () => {
    expect(parseValorNumerico('R$ 1.234,56')).toBe(1234.56)
    expect(parseValorNumerico('1,234.56')).toBe(1234.56)
    expect(parseValorNumerico(450000)).toBe(450000)
    expect(parseValorNumerico('-')).toBe(0)
    expect(parseValorNumerico(null)).toBe(0)
  })

  it('lê workbook sintético mapeando colunas L1..L11 e abas FATURAMENTO e VALOR DA DAS', () => {
    // Monta workbook em memória simulando a planilha real
    const wb = XLSX.utils.book_new()

    // Aba FATURAMENTO
    const dataFat = [
      ['SÓCIOS:', 'CINTIA (99%)', 'MARCELO (99%)'],
      ['', 'L1', 'L2'],
      ['2025-01-01', 100000, 50000],
      ['2025-02-01', 120000, 60000],
      ['TOTAL GERAL', 220000, 110000],
      ['12 MESES', 1000000, 500000],
      ['META FISCAL 2026', 5400000, 2000000],
      ['TETO MÁXIMO', '4.800.000'],
    ]
    const sheetFat = XLSX.utils.aoa_to_sheet(dataFat)
    XLSX.utils.book_append_sheet(wb, sheetFat, 'FATURAMENTO')

    // Aba VALOR DA DAS
    const dataDas = [
      ['COMP', 'L1', 'L2'],
      ['2025-01-01', 8000, 4000],
      ['2025-02-01', 9600, 4800],
    ]
    const sheetDas = XLSX.utils.aoa_to_sheet(dataDas)
    XLSX.utils.book_append_sheet(wb, sheetDas, 'VALOR DA DAS')

    const resultado = lerWorkbookSimplesNacional(wb)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.totalLojas).toBe(2)
    expect(resultado.itensMes.length).toBe(4)

    // Verifica derivação da data de vencimento: dia 20 do mês seguinte
    const itemJanL1 = resultado.itensMes.find(
      (i) => i.lojaCodigo === 'Loja 01' && i.competencia === '2025-01',
    )
    expect(itemJanL1).toBeDefined()
    expect(itemJanL1?.faturamentoBase).toBe(100000)
    expect(itemJanL1?.valorImpostos).toBe(8000)
    expect(itemJanL1?.dataVencimento).toBe('2025-02-20')
    expect(itemJanL1?.mesPagamento).toBe('2025-02')

    // Verifica metas fiscais
    const mfL1 = resultado.metasFiscais.find((m) => m.lojaCodigo === 'Loja 01')
    expect(mfL1?.metaFiscal2026).toBe(5400000)
    expect(mfL1?.rbt12Planilha).toBe(1000000)
  })

  it('lê workbook completo com 11 lojas e 19 competências (jan/2025 a jul/2026)', () => {
    const wb = XLSX.utils.book_new()

    // Gera as 19 competências: jan/2025 a dez/2025 (12) + jan/2026 a jul/2026 (7)
    const comps = [
      '2025-01-01',
      '2025-02-01',
      '2025-03-01',
      '2025-04-01',
      '2025-05-25',
      '2025-06-25',
      '2025-07-25',
      '2025-08-26',
      '2025-09-26',
      '2025-10-01',
      '2025-11-01',
      '2025-12-01',
      '2026-01-26',
      '2026-02-26',
      '2026-03-26',
      '2026-04-26',
      '2026-05-26',
      '2026-06-26',
      '2026-07-26',
    ]

    const lojasHeader = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11']

    const dataFat: any[][] = [
      ['SÓCIOS:', ...lojasHeader.map((l) => `Sócio ${l}`)],
      ['', ...lojasHeader],
    ]
    for (const comp of comps) {
      dataFat.push([comp, ...lojasHeader.map((_, idx) => (idx + 1) * 10000)])
    }
    dataFat.push(['TOTAL GERAL', ...lojasHeader.map(() => 190000)])
    dataFat.push(['12 MESES', ...lojasHeader.map(() => 120000)])
    dataFat.push(['META FISCAL 2026', ...lojasHeader.map(() => 2000000)])

    const dataDas: any[][] = [['COMP', ...lojasHeader]]
    for (const comp of comps) {
      dataDas.push([comp, ...lojasHeader.map((_, idx) => (idx + 1) * 800)])
    }

    const sheetFat = XLSX.utils.aoa_to_sheet(dataFat)
    XLSX.utils.book_append_sheet(wb, sheetFat, 'FATURAMENTO')

    const sheetDas = XLSX.utils.aoa_to_sheet(dataDas)
    XLSX.utils.book_append_sheet(wb, sheetDas, 'VALOR DA DAS')

    const resultado = lerWorkbookSimplesNacional(wb)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.totalLojas).toBe(11)
    expect(resultado.itensMes.length).toBe(11 * 19) // 209 registros
    expect(resultado.metasFiscais.length).toBe(11)
  })
})
