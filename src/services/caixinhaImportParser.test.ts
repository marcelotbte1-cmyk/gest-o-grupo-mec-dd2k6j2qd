import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { parseNumeroMoeda, parseDataCaixinha, parseCaixinhaWorkbook } from './caixinhaImportParser'

describe('caixinhaImportParser - Funções utilitárias', () => {
  it('parseNumeroMoeda deve converter números, strings com R$ e formatações variadas', () => {
    expect(parseNumeroMoeda(44.25)).toBe(44.25)
    expect(parseNumeroMoeda('R$ 44,25')).toBe(44.25)
    expect(parseNumeroMoeda('R$ 1.250,50')).toBe(1250.5)
    expect(parseNumeroMoeda('21,00')).toBe(21)
    expect(parseNumeroMoeda('10.4')).toBe(10.4)
    expect(parseNumeroMoeda(null)).toBe(0)
    expect(parseNumeroMoeda('')).toBe(0)
    expect(parseNumeroMoeda(undefined)).toBe(0)
  })

  it('parseDataCaixinha deve tratar datas em formato DD/MM/AA, DD/MM/AAAA, ISO e serial Excel', () => {
    expect(parseDataCaixinha('19/02/21')).toBe('2021-02-19')
    expect(parseDataCaixinha('19/02/2021')).toBe('2021-02-19')
    expect(parseDataCaixinha('2021-02-19')).toBe('2021-02-19')
    // Data objeto
    const d = new Date(2021, 1, 19)
    expect(parseDataCaixinha(d)).toBe('2021-02-19')
    expect(parseDataCaixinha('')).toBe('')
    expect(parseDataCaixinha(null)).toBe('')
  })
})

describe('caixinhaImportParser - parseCaixinhaWorkbook sintético', () => {
  it('deve processar uma planilha sintética gerada em memória sem referenciar arquivos reais', () => {
    // Monta workbook sintético usando xlsx
    const wsData = [
      ['CAIXINHA'],
      ['MÊS REF', 'DATA', 'DESCRIÇÃO', 'CREDITO', 'DEBITO', 'Nº RECIBO DEBITO', 'SALDO'],
      ['fev.-21', '19/02/21', 'SALDO CAIXINHA', 'R$ 44,25', '', '', 'R$ 44,25'],
      ['mar.-21', '21/02/21', 'VR Domingo / Feriado', '', 'R$ 21,00', '1', 'R$ 23,25'],
      ['mar.-21', '21/02/21', 'ENTRADA CX L3', 'R$ 169,00', '', '', 'R$ 192,25'],
    ]

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(wsData)
    XLSX.utils.book_append_sheet(wb, ws, 'CAIXINHA')

    // Adiciona aba sintética de consolidados
    const wsConsolidadosData = [
      ['LOJA', 'SALDO FINAL', 'OBSERVAÇÕES'],
      ['L01', 500.5, 'OK'],
      ['L03', 192.25, 'Conferido'],
    ]
    const wsCons = XLSX.utils.aoa_to_sheet(wsConsolidadosData)
    XLSX.utils.book_append_sheet(wb, wsCons, 'VALORES CONSOLIDADOS')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseCaixinhaWorkbook(buf)

    expect(resultado.saldoInicialDetectado).toBe(44.25)
    expect(resultado.linhasValidas).toBe(3)
    expect(resultado.totalCreditos).toBe(213.25) // 44.25 + 169.00
    expect(resultado.totalDebitos).toBe(21.0)
    expect(resultado.saldoFinalCalculado).toBe(192.25)
    expect(resultado.abaConsolidados).toHaveLength(2)
    expect(resultado.abaConsolidados?.[0].lojaIdentificador).toBe('L01')
    expect(resultado.abaConsolidados?.[0].saldoFinal).toBe(500.5)

    // Verifica linha de saldo inicial
    const l0 = resultado.linhas[0]
    expect(l0.tipo).toBe('Saldo Inicial')
    expect(l0.credito).toBe(44.25)
    expect(l0.saldoCorrente).toBe(44.25)

    // Verifica segunda linha (débito)
    const l1 = resultado.linhas[1]
    expect(l1.tipo).toBe('Saída')
    expect(l1.debito).toBe(21.0)
    expect(l1.numeroReciboDebito).toBe('1')
    expect(l1.saldoCorrente).toBe(23.25)

    // Verifica terceira linha (crédito)
    const l2 = resultado.linhas[2]
    expect(l2.tipo).toBe('Entrada')
    expect(l2.credito).toBe(169.0)
    expect(l2.saldoCorrente).toBe(192.25)
  })

  it('deve lançar erro descritivo quando cabeçalho não for encontrado', () => {
    const wsData = [['Aba vazia ou formato incompatível'], ['Dado 1', 'Dado 2']]
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(wsData)
    XLSX.utils.book_append_sheet(wb, ws, 'CAIXINHA')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    expect(() => parseCaixinhaWorkbook(buf)).toThrow(
      /Cabeçalho da planilha Caixinha não identificado/i,
    )
  })
})
