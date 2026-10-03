import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseMasterRetailWorkbook,
  parseMasterRetailStandardSheets,
  extrairDataDeTexto,
} from './masterRetailImportParser'

describe('masterRetailImportParser - Multi-Dia e Período Explodido', () => {
  it('extrairDataDeTexto deve identificar datas em vários formatos e ignorar textos inválidos', () => {
    expect(extrairDataDeTexto('01/09/2026')).toBe('2026-09-01')
    expect(extrairDataDeTexto('15/09/2026 10:30:00')).toBe('2026-09-15')
    expect(extrairDataDeTexto('Recebimentos: 02/09/2026')).toBe('2026-09-02')
    expect(extrairDataDeTexto('2026-09-30')).toBe('2026-09-30')
    expect(extrairDataDeTexto('Texto sem data alguma')).toBeNull()
    expect(extrairDataDeTexto('')).toBeNull()
  })

  it('deve explodir um período de múltiplos dias com base na repetição de cabeçalhos de recebimento e movimentos', () => {
    // Simula um arquivo com abas "movimentos", "recebimentos", "ocorrencias" cobrindo 3 dias (01/09, 02/09 e 03/09)
    const wb = XLSX.utils.book_new()

    // Aba Movimentos com PDVs para cada dia
    const dataMovimentos = [
      ['Loja', 'PDV', 'Turno', 'Operador', 'Situacao', 'Abertura', 'Fechamento'],
      ['Loja 01', '01', 'Manhã', 'Operador A', 'Fechado', '01/09/2026 08:00', '01/09/2026 16:00'],
      ['Loja 01', '02', 'Tarde', 'Operador B', 'Fechado', '01/09/2026 16:00', '01/09/2026 22:00'],
      ['Loja 01', '01', 'Manhã', 'Operador C', 'Fechado', '02/09/2026 08:00', '02/09/2026 16:00'],
      ['Loja 01', '02', 'Tarde', 'Operador D', 'Fechado', '02/09/2026 16:00', '02/09/2026 22:00'],
      ['Loja 01', '01', 'Manhã', 'Operador E', 'Fechado', '03/09/2026 08:00', '03/09/2026 16:00'],
      ['Loja 01', '02', 'Tarde', 'Operador F', 'Fechado', '03/09/2026 16:00', '03/09/2026 22:00'],
    ]
    const wsMov = XLSX.utils.aoa_to_sheet(dataMovimentos)
    XLSX.utils.book_append_sheet(wb, wsMov, 'Movimentos')

    // Aba Recebimentos com seções delimitadas por data
    const dataRecebimentos = [
      // Dia 01/09/2026
      ['Recebimentos: 01/09/2026', '', '', '', '', '', '', '', ''],
      [
        'Tp Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Bruto',
        'Taxa',
        'Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '500,00', '200,00', '0,00', '500,00', '0,00', '500,00', '500,00', '0,00'],
      [
        'Cartão Crédito',
        '1.000,00',
        '0,00',
        '0,00',
        '1.000,00',
        '20,00',
        '980,00',
        '1.000,00',
        '0,00',
      ],
      ['PIX', '300,00', '0,00', '0,00', '300,00', '0,00', '300,00', '300,00', '0,00'],
      ['Totais', '1.800,00', '200,00', '0,00', '1.800,00', '20,00', '1.780,00', '1.800,00', '0,00'],

      // Dia 02/09/2026
      ['Recebimentos: 02/09/2026', '', '', '', '', '', '', '', ''],
      [
        'Tp Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Bruto',
        'Taxa',
        'Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '600,00', '200,00', '0,00', '600,00', '0,00', '600,00', '600,00', '0,00'],
      ['Cartão Débito', '800,00', '0,00', '0,00', '800,00', '10,00', '790,00', '800,00', '0,00'],
      ['PIX', '400,00', '0,00', '0,00', '400,00', '0,00', '400,00', '400,00', '0,00'],
      ['Totais', '1.800,00', '200,00', '0,00', '1.800,00', '10,00', '1.790,00', '1.800,00', '0,00'],

      // Dia 03/09/2026
      ['Recebimentos: 03/09/2026', '', '', '', '', '', '', '', ''],
      [
        'Tp Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Bruto',
        'Taxa',
        'Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '450,00', '200,00', '0,00', '450,00', '0,00', '450,00', '440,00', '-10,00'],
      [
        'Cartão Crédito',
        '1.200,00',
        '0,00',
        '0,00',
        '1.200,00',
        '25,00',
        '1.175,00',
        '1.200,00',
        '0,00',
      ],
      [
        'Totais',
        '1.650,00',
        '200,00',
        '0,00',
        '1.650,00',
        '25,00',
        '1.625,00',
        '1.640,00',
        '-10,00',
      ],
    ]
    const wsRec = XLSX.utils.aoa_to_sheet(dataRecebimentos)
    XLSX.utils.book_append_sheet(wb, wsRec, 'Recebimentos')

    // Aba Ocorrências com sangria para caixinha e cancelamentos
    const dataOcorrencias = [
      ['Ocorrências: 01/09/2026', '', '', '', '', '', '', '', ''],
      ['Reforço', '0,00', '0'],
      ['Sangria', '50,00', '1'],
      ['', 'PDV 01', '1', '01/09/2026', '14:00', '50,00', 'sangria para caixinha', '', ''],
      ['Ocorrências: 02/09/2026', '', '', '', '', '', '', '', ''],
      ['Sangria', '35,00', '1'],
      ['', 'PDV 01', '1', '02/09/2026', '15:00', '35,00', 'sangria para caixinha', '', ''],
      ['Ocorrências: 03/09/2026', '', '', '', '', '', '', '', ''],
      ['Sangria', '0,00', '0'],
    ]
    const wsOc = XLSX.utils.aoa_to_sheet(dataOcorrencias)
    XLSX.utils.book_append_sheet(wb, wsOc, 'Ocorrências')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseMasterRetailWorkbook(buffer, 'fechamento_setembro_periodo.xlsx')

    expect(resultado.sucesso).toBe(true)
    expect(resultado.dias).toHaveLength(3)

    // Dia 1
    const d1 = resultado.dias.find((d) => d.data === '2026-09-01')
    expect(d1).toBeDefined()
    expect(d1?.totalDinheiro).toBe(500)
    expect(d1?.totalCartao).toBe(1000)
    expect(d1?.totalPix).toBe(300)
    expect(d1?.ocorrencias.sangriaCaixinhaTotal).toBe(50)
    expect(d1?.pdvs).toHaveLength(2)

    // Dia 2
    const d2 = resultado.dias.find((d) => d.data === '2026-09-02')
    expect(d2).toBeDefined()
    expect(d2?.totalDinheiro).toBe(600)
    expect(d2?.totalCartao).toBe(800)
    expect(d2?.totalPix).toBe(400)
    expect(d2?.ocorrencias.sangriaCaixinhaTotal).toBe(35)
    expect(d2?.pdvs).toHaveLength(2)

    // Dia 3
    const d3 = resultado.dias.find((d) => d.data === '2026-09-03')
    expect(d3).toBeDefined()
    expect(d3?.totalDinheiro).toBe(450)
    expect(d3?.totalCartao).toBe(1200)
    expect(d3?.totais.diferenca).toBe(-10)
    expect(d3?.pdvs).toHaveLength(2)

    // Total consolidado
    expect(resultado.totalConsolidado).toBe(1800 + 1800 + 1650)
  })

  it('deve emitir alerta explícito de datas não identificadas se nenhuma data for encontrada', () => {
    const wb = XLSX.utils.book_new()
    const dataMov = [
      ['Loja', 'PDV', 'Turno', 'Operador', 'Situacao', 'Abertura', 'Fechamento'],
      ['Loja 01', '01', 'Geral', 'Operador', 'Fechado', '', ''],
    ]
    const wsMov = XLSX.utils.aoa_to_sheet(dataMov)
    XLSX.utils.book_append_sheet(wb, wsMov, 'Movimentos')

    const dataRec = [
      [
        'Tp Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Bruto',
        'Taxa',
        'Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '100,00', '0,00', '0,00', '100,00', '0,00', '100,00', '100,00', '0,00'],
      ['Totais', '100,00', '0,00', '0,00', '100,00', '0,00', '100,00', '100,00', '0,00'],
    ]
    const wsRec = XLSX.utils.aoa_to_sheet(dataRec)
    XLSX.utils.book_append_sheet(wb, wsRec, 'Recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseMasterRetailWorkbook(buffer, 'arquivo_sem_data.xlsx')

    expect(resultado.sucesso).toBe(true)
    expect(resultado.datasNaoIdentificadas).toBe(true)
    expect(resultado.avisos.some((a) => a.includes('Datas não identificadas'))).toBe(true)
  })

  it('deve interpretar 30 dias de movimentos de 01/09 a 30/09 dividindo corretamente em 30 fechamentos', () => {
    const wb = XLSX.utils.book_new()

    // Gera 30 dias de movimentos
    const rowsMov: any[][] = [
      ['Loja', 'PDV', 'Turno', 'Operador', 'Situacao', 'Abertura', 'Fechamento'],
    ]
    const rowsRec: any[][] = []

    for (let dia = 1; dia <= 30; dia++) {
      const dd = String(dia).padStart(2, '0')
      const dataStr = `${dd}/09/2026`
      rowsMov.push([
        'Loja 01',
        '01',
        'Manhã',
        `Operador ${dia}`,
        'Fechado',
        `${dataStr} 08:00:00`,
        `${dataStr} 22:00:00`,
      ])

      rowsRec.push([`Recebimentos: ${dataStr}`, '', '', '', '', '', '', '', ''])
      rowsRec.push([
        'Tp Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Bruto',
        'Taxa',
        'Líquido',
        'Real',
        'Diferença',
      ])
      rowsRec.push([
        'Dinheiro',
        `${100 * dia},00`,
        '200,00',
        '0,00',
        `${100 * dia},00`,
        '0,00',
        `${100 * dia},00`,
        `${100 * dia},00`,
        '0,00',
      ])
      rowsRec.push([
        'Totais',
        `${100 * dia},00`,
        '200,00',
        '0,00',
        `${100 * dia},00`,
        '0,00',
        `${100 * dia},00`,
        `${100 * dia},00`,
        '0,00',
      ])
    }

    const wsMov = XLSX.utils.aoa_to_sheet(rowsMov)
    XLSX.utils.book_append_sheet(wb, wsMov, 'Movimentos')

    const wsRec = XLSX.utils.aoa_to_sheet(rowsRec)
    XLSX.utils.book_append_sheet(wb, wsRec, 'Recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseMasterRetailWorkbook(buffer, 'fechamento_setembro_completo.xlsx')

    expect(resultado.sucesso).toBe(true)
    expect(resultado.dias).toHaveLength(30)
    expect(resultado.dias[0].data).toBe('2026-09-01')
    expect(resultado.dias[29].data).toBe('2026-09-30')
    expect(resultado.dias[0].totalDinheiro).toBe(100)
    expect(resultado.dias[29].totalDinheiro).toBe(3000)
  })
})
