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
})
