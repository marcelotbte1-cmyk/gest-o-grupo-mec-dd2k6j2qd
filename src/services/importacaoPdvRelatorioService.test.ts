import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseRelatorioPdvXlsx,
  converterTextoMoedaParaNumero,
  extrairDataISO,
} from './importacaoPdvRelatorioService'
import { LINHAS_FIXAS_CONFIG } from '@/types/fechamentoRecebimentos'

describe('Importação do Relatório do PDV (Master Retail XLSX)', () => {
  it('deve converter valores monetários em texto para número corretamente', () => {
    expect(converterTextoMoedaParaNumero('R$ 1.234,56')).toBe(1234.56)
    expect(converterTextoMoedaParaNumero('R$ 0,00')).toBe(0)
    expect(converterTextoMoedaParaNumero('500,00')).toBe(500)
    expect(converterTextoMoedaParaNumero('-10,50')).toBe(-10.5)
    expect(converterTextoMoedaParaNumero('(15,20)')).toBe(-15.2)
    expect(converterTextoMoedaParaNumero(100.5)).toBe(100.5)
    expect(converterTextoMoedaParaNumero('')).toBe(0)
    expect(converterTextoMoedaParaNumero(null)).toBe(0)
  })

  it('deve extrair data ISO em múltiplos formatos', () => {
    expect(extrairDataISO('22/03/2026 08:30:00')).toBe('2026-03-22')
    expect(extrairDataISO('22-03-2026')).toBe('2026-03-22')
    expect(extrairDataISO('2026-03-22')).toBe('2026-03-22')
    expect(extrairDataISO('')).toBeNull()
  })

  it('deve ler e preencher as 3 abas ("movimentos", "recebimentos", "ocorrências") localizando cabeçalho pelo nome', () => {
    const wb = XLSX.utils.book_new()

    // 1. Aba Movimentos
    const rowsMov = [
      [
        'Loja',
        'PDV',
        'Turno',
        'Operador',
        'Situação',
        'Abertura',
        'Fechamento',
        'Op. Abertura',
        'Op. Fechamento',
      ],
      [
        'Loja 01 - Shopping',
        '01',
        'Manhã',
        'Maria Operadora',
        'Fechado',
        '22/03/2026 08:00:00',
        '22/03/2026 16:00:00',
        'Maria',
        'Maria',
      ],
      [
        'Loja 01 - Shopping',
        '02',
        'Tarde',
        'Joana Operadora',
        'Fechado',
        '22/03/2026 16:00:00',
        '22/03/2026 22:00:00',
        'Joana',
        'Joana',
      ],
    ]
    const wsMov = XLSX.utils.aoa_to_sheet(rowsMov)
    XLSX.utils.book_append_sheet(wb, wsMov, 'movimentos')

    // 2. Aba Ocorrências
    const rowsOc = [
      ['Ocorrências', 'Total', 'Quantidade'],
      ['Reforço', '200,00', '1'],
      ['Sangria', '150,00', '1'],
      [
        '',
        'PDV 01',
        'Manhã',
        '22/03/2026',
        '14:00',
        '150,00',
        'sangria para caixinha',
        'Supervisor X',
      ],
      ['Cancelamento de cupom', '35,00', '1'],
      ['Cancelamento de item', '10,00', '1'],
    ]
    const wsOc = XLSX.utils.aoa_to_sheet(rowsOc)
    XLSX.utils.book_append_sheet(wb, wsOc, 'ocorrências')

    // 3. Aba Recebimentos (com linha de cabeçalho fora da linha 0 e colunas pelo nome)
    const rowsRec = [
      ['Título Relatório Master Retail PDV', '', '', '', '', '', '', '', ''],
      ['Gerado em: 22/03/2026 22:30', '', '', '', '', '', '', '', ''],
      [
        'Tp. Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Valor Bruto',
        'Taxa',
        'Valor Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '3425,66', '2400,00', '465,70', '5359,96', '', '5359,96', '5362,88', '2,92'],
      ['Cheque', '99,80', '0,00', '0,00', '99,80', '', '99,80', '99,80', '0,00'],
      [
        'CARTAO CREDITO-TEF Credito-Rotativo',
        '5739,81',
        '0,00',
        '0,00',
        '5739,81',
        '',
        '5739,81',
        '5739,81',
        '0,00',
      ],
      ['', 'Descrição', 'Valor liquido', '', '', '', '', '', ''],
      ['', 'Elo', 'R$ 739,81', '', '', '', '', '', ''],
      ['', 'Mastercard', 'R$ 2.500,00', '', '', '', '', '', ''],
      ['', 'Visa', 'R$ 2.500,00', '', '', '', '', '', ''],
      [
        'CARTAO CREDITO-TEF Credito-Parc. 2x',
        '558,30',
        '0,00',
        '0,00',
        '558,30',
        '',
        '558,30',
        '558,30',
        '0,00',
      ],
      ['', 'Mastercard', 'R$ 300,00', '', '', '', '', '', ''],
      ['', 'Visa', 'R$ 258,30', '', '', '', '', '', ''],
      [
        'CARTAO DEBITO-TEF Debito-Rotativo',
        '7907,53',
        '0,00',
        '0,00',
        '7907,53',
        '',
        '7907,53',
        '7907,53',
        '0,00',
      ],
      ['', 'Elo', 'R$ 907,53', '', '', '', '', '', ''],
      ['', 'Maestro', 'R$ 3.000,00', '', '', '', '', '', ''],
      ['', 'Visa Electron', 'R$ 4.000,00', '', '', '', '', '', ''],
      ['PIX', '2980,77', '0,00', '0,00', '2980,77', '', '2980,77', '2980,77', '0,00'],
      ['iFood', '441,31', '0,00', '0,00', '441,31', '', '441,31', '441,31', '0,00'],
      [
        'Totais >',
        '21153,18',
        '2400,00',
        '465,70',
        '23087,48',
        '0,00',
        '23087,48',
        '23090,40',
        '2,92',
      ],
    ]
    const wsRec = XLSX.utils.aoa_to_sheet(rowsRec)
    XLSX.utils.book_append_sheet(wb, wsRec, 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 2400.0)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.erros).toHaveLength(0)

    // Metadados da aba Movimentos
    expect(resultado.lojaArquivo).toBe('Loja 01 - Shopping')
    expect(resultado.datasEncontradas).toContain('2026-03-22')
    expect(resultado.movimentos).toHaveLength(2)

    // Metadados da aba Ocorrências
    expect(resultado.ocorrencias.reforcoTotal).toBe(200)
    expect(resultado.ocorrencias.sangriaTotal).toBe(150)
    expect(resultado.ocorrencias.sangriaCaixinhaTotal).toBe(150)
    expect(resultado.ocorrencias.cancelamentosCuponsTotal).toBe(35)
    expect(resultado.ocorrencias.cancelamentosItensTotal).toBe(10)

    // Linhas preenchidas na aba Recebimentos
    const linhaDinheiro = resultado.linhas.find((l) => l.id === 'dinheiro')
    expect(linhaDinheiro).toBeDefined()
    expect(linhaDinheiro?.valor).toBe(3425.66)
    expect(linhaDinheiro?.deposito).toBe(2400)
    expect(linhaDinheiro?.sangria).toBe(465.7)
    expect(linhaDinheiro?.valorBruto).toBe(5359.96)
    expect(linhaDinheiro?.taxa).toBe(0) // coluna taxa vazia
    expect(linhaDinheiro?.valorLiquido).toBe(5359.96)
    expect(linhaDinheiro?.real).toBe(5362.88)
    expect(linhaDinheiro?.diferenca).toBe(2.92)

    // Sub-linhas por bandeira: Cartão Crédito Rotativo
    const linhaCredRot = resultado.linhas.find((l) => l.id === 'tef_cred_rot')
    expect(linhaCredRot).toBeDefined()
    expect(linhaCredRot?.valor).toBe(5739.81)
    expect(linhaCredRot?.subLinhas).toBeDefined()
    const subElo = linhaCredRot?.subLinhas?.find((sb) => sb.descricao.toLowerCase() === 'elo')
    const subMaster = linhaCredRot?.subLinhas?.find((sb) =>
      sb.descricao.toLowerCase().includes('master'),
    )
    const subVisa = linhaCredRot?.subLinhas?.find((sb) =>
      sb.descricao.toLowerCase().includes('visa'),
    )
    expect(subElo?.valorLiquido).toBe(739.81)
    expect(subMaster?.valorLiquido).toBe(2500)
    expect(subVisa?.valorLiquido).toBe(2500)

    // Sub-linhas por bandeira: Cartão Débito Rotativo
    const linhaDebRot = resultado.linhas.find((l) => l.id === 'tef_deb_rot')
    expect(linhaDebRot).toBeDefined()
    const subMaestro = linhaDebRot?.subLinhas?.find((sb) =>
      sb.descricao.toLowerCase().includes('maestro'),
    )
    const subElectron = linhaDebRot?.subLinhas?.find((sb) =>
      sb.descricao.toLowerCase().includes('electron'),
    )
    expect(subMaestro?.valorLiquido).toBe(3000)
    expect(subElectron?.valorLiquido).toBe(4000)

    // Validação de Totais: sem divergência pois somas batem com a linha Totais >
    expect(resultado.totaisRelatorio).toBeDefined()
    expect(resultado.divergencias).toHaveLength(0)
  })

  it('deve gerar aviso claro se a soma importada divergir da linha Totais do relatório', () => {
    const wb = XLSX.utils.book_new()

    // Aba recebimentos com total divergente na linha Totais >
    const rowsRec = [
      [
        'Tp. Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Valor Bruto',
        'Taxa',
        'Valor Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '1000,00', '200,00', '0,00', '1200,00', '', '1200,00', '1200,00', '0,00'],
      ['PIX', '500,00', '0,00', '0,00', '500,00', '', '500,00', '500,00', '0,00'],
      // Linha Totais com Valor de 2000 em vez de 1500 (divergência simulada)
      ['Totais >', '2000,00', '200,00', '0,00', '2200,00', '0,00', '2200,00', '2200,00', '0,00'],
    ]
    const wsRec = XLSX.utils.aoa_to_sheet(rowsRec)
    XLSX.utils.book_append_sheet(wb, wsRec, 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 200)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.divergencias.length).toBeGreaterThan(0)
    expect(resultado.avisos.some((a) => a.includes('divergência'))).toBe(true)
    const divValor = resultado.divergencias.find((d) => d.campo === 'valor')
    expect(divValor).toBeDefined()
    expect(divValor?.valorImportado).toBe(1500)
    expect(divValor?.valorRelatorio).toBe(2000)
  })

  it('deve retornar erro claro se a aba recebimentos ou cabeçalho não existirem', () => {
    const wb = XLSX.utils.book_new()
    const wsVazio = XLSX.utils.aoa_to_sheet([['Apenas', 'uma', 'aba']])
    XLSX.utils.book_append_sheet(wb, wsVazio, 'Planilha1')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 0)

    expect(resultado.sucesso).toBe(false)
    expect(resultado.erros.some((e) => e.includes('recebimentos'))).toBe(true)
  })

  it('deve extrair a loja "SP TAUBATE CENTRO" da aba movimentos quando presente no relatório do PDV', () => {
    const wb = XLSX.utils.book_new()
    const rowsMov = [
      ['Loja', 'PDV', 'Turno', 'Operador', 'Situação', 'Abertura', 'Fechamento'],
      [
        'SP TAUBATE CENTRO',
        '01',
        'Tarde',
        'Operador Centro',
        'Fechado',
        '14/10/2026 12:00:00',
        '14/10/2026 20:00:00',
      ],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsMov), 'movimentos')

    const rowsRec = [
      [
        'Tp. Recebimento',
        'Valor',
        'Depósito',
        'Sangria',
        'Valor Bruto',
        'Taxa',
        'Valor Líquido',
        'Real',
        'Diferença',
      ],
      ['Dinheiro', '500,00', '700,00', '0,00', '500,00', '', '500,00', '500,00', '0,00'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 700)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.lojaArquivo).toBe('SP TAUBATE CENTRO')
    expect(resultado.datasEncontradas).toContain('2026-10-14')
  })
})
