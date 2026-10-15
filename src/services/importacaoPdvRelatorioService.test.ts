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

  it('deve extrair o fundo do relatório a partir da coluna Depósito da linha Dinheiro e NÃO de reforço na aba ocorrências', () => {
    const wb = XLSX.utils.book_new()

    // 1. Aba Ocorrências com Reforço de R$ 17.500,00 (NUNCA deve contar como fundo fixo)
    const rowsOc = [
      ['Ocorrências', 'Total', 'Quantidade'],
      ['Reforço', '17.500,00', '1'],
      ['', 'PDV 01', 'Turno 1', '22/03/2026', '10:00', '17.500,00', 'Reforço de troco feriado'],
      ['Sangria', '0,00', '0'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsOc), 'ocorrências')

    // 2. Aba Recebimentos onde a linha Dinheiro possui Depósito = 400.00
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
      ['Dinheiro', '1000,00', '400,00', '0,00', '1400,00', '', '1400,00', '1400,00', '0,00'],
      ['Totais =>', '1000,00', '400,00', '0,00', '1400,00', '', '1400,00', '1400,00', '0,00'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 0)

    expect(resultado.sucesso).toBe(true)
    // Reforço lido na aba ocorrências é 17.500
    expect(resultado.ocorrencias.reforcoTotal).toBe(17500)
    // MAS o fundo do relatório é EXATAMENTE 400.00 vindo da linha Dinheiro, NUNCA somado ao reforço
    expect(resultado.fundoRelatorioTotal).toBe(400)
    const lDinheiro = resultado.linhas.find((l) => l.id === 'dinheiro')
    expect(lDinheiro?.deposito).toBe(400)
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

  it('deve somar formas repetidas (ex: 2 linhas de CARTAO CREDITO-TEF Credito-Rotativo) batendo a zero com a linha Totais', () => {
    // Reprodução fiel das linhas do arquivo 16.9-ebc1b.xlsx
    const wb = XLSX.utils.book_new()

    const rowsMov = [
      ['Loja', 'PDV', 'Turno', 'Operador', 'Situação', 'Abertura', 'Fechamento'],
      [
        'SP TAUBATE CENTRO',
        '2',
        '1',
        'ABERTURA CAIXA L2',
        'Fechado',
        '2026-09-17 08:37:59',
        '2026-09-17 17:45:48',
      ],
      [
        'SP TAUBATE CENTRO',
        '1',
        '1',
        'ABERTURA CAIXA L2',
        'Fechado',
        '2026-09-17 08:44:59',
        '2026-09-17 18:34:09',
      ],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsMov), 'movimentos')

    const rowsRec = [
      ['Recebimentos'],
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
      ['Dinheiro', '452.99', '400.00', '0.00', '852.99', '0', '852.99', '854.45', '1.46'],
      [
        'CARTAO CREDITO-TEF Credito-Rotativo',
        '1,547.10',
        '0.00',
        '0.00',
        '1,547.10',
        '0',
        '1,547.10',
        '1,547.10',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Elo', 'R$ 25,95'],
      ['', 'Mastercard', 'R$ 837,22'],
      ['', 'Visa', 'R$ 683,93'],
      [
        'CARTAO CREDITO-TEF Credito-Rotativo',
        '71.40',
        '0.00',
        '0.00',
        '71.40',
        '0',
        '71.40',
        '71.40',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Mastercard', 'R$ 71,40'],
      [
        'CARTAO DEBITO-TEF Debito-Rotativo',
        '930.46',
        '0.00',
        '0.00',
        '930.46',
        '0',
        '930.46',
        '930.46',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Elo', 'R$ 33,29'],
      ['', 'Maestro', 'R$ 615,94'],
      ['', 'Visa Electron', 'R$ 281,23'],
      [
        'CARTAO DEBITO-TEF Debito-À vista',
        '8.78',
        '0.00',
        '0.00',
        '8.78',
        '0',
        '8.78',
        '8.78',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Maestro', 'R$ 8,78'],
      [
        'POS CREDITO-Pos Credito-Rotativo',
        '57.96',
        '0.00',
        '0.00',
        '57.96',
        '0',
        '57.96',
        '57.96',
        '0.00',
      ],
      ['E-COMMERCE', '36.99', '0.00', '0.00', '36.99', '0', '36.99', '36.99', '0.00'],
      ['iFood', '191.75', '0.00', '0.00', '191.75', '0', '191.75', '191.75', '0.00'],
      ['PIX', '668.79', '0.00', '0.00', '668.79', '0', '668.79', '668.79', '0.00'],
      ['Totais =>', '3,966.22', '400.00', '0.00', '4,366.22', '', '4,366.22', '4,367.68', '1.46'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 400.0)

    expect(resultado.sucesso).toBe(true)
    // Data identificada com precisão
    expect(resultado.datasEncontradas).toContain('2026-09-17')
    expect(resultado.dataRelatorioSugerida).toBe('2026-09-17')

    // Cartão Crédito Rotativo: 1547.10 + 71.40 = 1618.50
    const lCredRot = resultado.linhas.find((l) => l.id === 'tef_cred_rot')
    expect(lCredRot?.valor).toBe(1618.5)
    expect(lCredRot?.real).toBe(1618.5)

    // Sub-linhas por bandeira somadas
    const subMaster = lCredRot?.subLinhas?.find((sb) => sb.descricao === 'Mastercard')
    expect(subMaster?.valorLiquido).toBe(837.22 + 71.4) // 908.62

    // Meta (1): Depósito importado é exatamente R$ 400,00 e NUNCA dobra com fundo fixo da loja
    const lDinheiro = resultado.linhas.find((l) => l.id === 'dinheiro')
    expect(lDinheiro?.deposito).toBe(400.0)
    expect(resultado.totaisRelatorio?.deposito).toBe(400.0)

    // Meta: importação bate a zero com a linha Totais (R$ 3.966,22 / R$ 4.367,68) sem divergências
    expect(resultado.divergencias).toHaveLength(0)
    expect(resultado.totaisRelatorio?.valor).toBe(3966.22)
    expect(resultado.totaisRelatorio?.real).toBe(4367.68)

    // Meta (2): Sobra em dinheiro de R$ 1,46 mapeada e apurada a partir da linha Dinheiro
    expect(lDinheiro?.diferenca).toBe(1.46)
    expect(resultado.sobraDinheiro.valor).toBe(1.46)
    expect(resultado.sobraDinheiro.tipo).toBe('sobra')
    expect(resultado.sobraDinheiro.real).toBe(854.45)
    expect(resultado.sobraDinheiro.valorLiquido).toBe(852.99)

    // Sem formas não-mapeadas neste arquivo
    expect(resultado.formasNaoMapeadas).toHaveLength(0)
  })

  it('deve simular o fluxo de UMA rodada de importação com data divergente preservando os valores', () => {
    // Simula o arquivo 16.9-ebc1b (data do arquivo 17/09/2026) sendo importado com a tela em 18/09/2026
    const dataInicialTela = '2026-09-18'

    const wb = XLSX.utils.book_new()
    const rowsMov = [
      ['Loja', 'PDV', 'Turno', 'Operador', 'Situação', 'Abertura', 'Fechamento'],
      [
        'SP TAUBATE CENTRO',
        '2',
        '1',
        'ABERTURA CAIXA L2',
        'Fechado',
        '2026-09-17 08:37:59',
        '2026-09-17 17:45:48',
      ],
      [
        'SP TAUBATE CENTRO',
        '1',
        '1',
        'ABERTURA CAIXA L2',
        'Fechado',
        '2026-09-17 08:44:59',
        '2026-09-17 18:34:09',
      ],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsMov), 'movimentos')

    const rowsRec = [
      ['Recebimentos'],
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
      ['Dinheiro', '452.99', '400.00', '0.00', '852.99', '0', '852.99', '854.45', '1.46'],
      [
        'CARTAO CREDITO-TEF Credito-Rotativo',
        '1,547.10',
        '0.00',
        '0.00',
        '1,547.10',
        '0',
        '1,547.10',
        '1,547.10',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Elo', 'R$ 25,95'],
      ['', 'Mastercard', 'R$ 837,22'],
      ['', 'Visa', 'R$ 683,93'],
      [
        'CARTAO CREDITO-TEF Credito-Rotativo',
        '71.40',
        '0.00',
        '0.00',
        '71.40',
        '0',
        '71.40',
        '71.40',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Mastercard', 'R$ 71,40'],
      [
        'CARTAO DEBITO-TEF Debito-Rotativo',
        '930.46',
        '0.00',
        '0.00',
        '930.46',
        '0',
        '930.46',
        '930.46',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Elo', 'R$ 33,29'],
      ['', 'Maestro', 'R$ 615,94'],
      ['', 'Visa Electron', 'R$ 281,23'],
      [
        'CARTAO DEBITO-TEF Debito-À vista',
        '8.78',
        '0.00',
        '0.00',
        '8.78',
        '0',
        '8.78',
        '8.78',
        '0.00',
      ],
      ['', 'Descrição', 'Valor liquido'],
      ['', 'Maestro', 'R$ 8,78'],
      [
        'POS CREDITO-Pos Credito-Rotativo',
        '57.96',
        '0.00',
        '0.00',
        '57.96',
        '0',
        '57.96',
        '57.96',
        '0.00',
      ],
      ['E-COMMERCE', '36.99', '0.00', '0.00', '36.99', '0', '36.99', '36.99', '0.00'],
      ['iFood', '191.75', '0.00', '0.00', '191.75', '0', '191.75', '191.75', '0.00'],
      ['PIX', '668.79', '0.00', '0.00', '668.79', '0', '668.79', '668.79', '0.00'],
      ['Totais =>', '3,966.22', '400.00', '0.00', '4,366.22', '', '4,366.22', '4,367.68', '1.46'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const parse = parseRelatorioPdvXlsx(buffer, 400.0)

    expect(parse.sucesso).toBe(true)
    expect(parse.dataRelatorioSugerida).toBe('2026-09-17')
    expect(parse.dataRelatorioSugerida).not.toBe(dataInicialTela)

    // Simula a lógica corrigida de onConfirmarImportacao + linhasImportadasRef:
    let dataTela = dataInicialTela
    let linhasTela = parse.linhas
    let linhasImportadasRef: { dataIso: string; linhas: typeof parse.linhas } | null = null

    // 1. Confirma importação
    const dataFinal = parse.dataRelatorioSugerida || dataTela
    linhasImportadasRef = {
      dataIso: dataFinal,
      linhas: parse.linhas,
    }
    linhasTela = parse.linhas
    if (parse.dataRelatorioSugerida && parse.dataRelatorioSugerida !== dataTela) {
      dataTela = parse.dataRelatorioSugerida
    }

    // 2. Disparo do useEffect provocado pela alteração de dataTela
    // Se o fechamento for novo (sem record no banco), linhasImportadasRef protege contra o reset
    if (linhasImportadasRef && linhasImportadasRef.dataIso === dataTela) {
      linhasTela = linhasImportadasRef.linhas
    } else {
      linhasTela = [] // seria o reset antigo
    }

    // A data foi ajustada para 17/09 e os valores foram mantidos na mesma e única tentativa
    expect(dataTela).toBe('2026-09-17')
    expect(linhasTela.length).toBeGreaterThan(0)
    const lDinheiro = linhasTela.find((l) => l.id === 'dinheiro')
    expect(lDinheiro?.deposito).toBe(400.0)
    expect(lDinheiro?.diferenca).toBe(1.46)
    expect(parse.totaisRelatorio?.valor).toBe(3966.22)
    expect(parse.totaisRelatorio?.real).toBe(4367.68)
  })

  it('deve garantir que o Depósito não seja somado ao fundo configurado mesmo quando fundoFixoPadrao > 0', () => {
    const wb = XLSX.utils.book_new()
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
      ['Dinheiro', '452.99', '400.00', '0.00', '852.99', '0', '852.99', '854.45', '1.46'],
      ['Totais =>', '452.99', '400.00', '0.00', '852.99', '', '852.99', '854.45', '1.46'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    // Passa fundo configurado de 400.0 (simulando a loja L02 com 2 caixas de 200 = 400)
    const resultado = parseRelatorioPdvXlsx(buffer, 400.0)

    expect(resultado.sucesso).toBe(true)
    const lDinheiro = resultado.linhas.find((l) => l.id === 'dinheiro')
    // DEVE SER 400.00 e NÃO 800.00!
    expect(lDinheiro?.deposito).toBe(400.0)
    expect(resultado.divergencias).toHaveLength(0)
  })

  it('deve validar e ajustar quando a linha Dinheiro for duplicada e exceder a linha Totais', () => {
    const wb = XLSX.utils.book_new()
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
      ['Dinheiro', '200.00', '400.00', '0.00', '600.00', '0', '600.00', '600.00', '0.00'],
      ['Dinheiro', '252.99', '400.00', '0.00', '652.99', '0', '652.99', '654.45', '1.46'],
      ['Totais =>', '452.99', '400.00', '0.00', '852.99', '', '852.99', '854.45', '1.46'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 0)

    expect(resultado.sucesso).toBe(true)
    const lDinheiro = resultado.linhas.find((l) => l.id === 'dinheiro')
    // Depósito ajustado ao total do relatório (400.00) e aviso gerado
    expect(lDinheiro?.deposito).toBe(400.0)
    expect(resultado.avisos.some((a) => a.includes('excedeu o total de Depósito'))).toBe(true)
    // Valores somados corretamente: 200 + 252.99 = 452.99
    expect(lDinheiro?.valor).toBe(452.99)
  })

  it('deve listar formas não mapeadas quando presentes no relatório', () => {
    const wb = XLSX.utils.book_new()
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
      ['Dinheiro', '100,00', '0,00', '0,00', '100,00', '', '100,00', '100,00', '0,00'],
      [
        'Voucher Sodexo Desconhecido',
        '55,50',
        '0,00',
        '0,00',
        '55,50',
        '',
        '55,50',
        '55,50',
        '0,00',
      ],
      ['Totais =>', '155,50', '0,00', '0,00', '155,50', '', '155,50', '155,50', '0,00'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const resultado = parseRelatorioPdvXlsx(buffer, 0)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.formasNaoMapeadas).toHaveLength(1)
    expect(resultado.formasNaoMapeadas[0].nome).toBe('Voucher Sodexo Desconhecido')
    expect(resultado.formasNaoMapeadas[0].valor).toBe(55.5)
    // Acusa divergência pois a forma não foi para o somatório
    expect(resultado.divergencias.length).toBeGreaterThan(0)
    expect(
      resultado.avisos.some((a) => a.includes('não-mapeadas') || a.includes('não mapeada')),
    ).toBe(true)
  })

  it('(ITEM 3) Deve mapear forma de pagamento adicional configurada para a loja ("POS CREDITO-Pos Credito-Parc. 2x") e zerar divergências', () => {
    const wb = XLSX.utils.book_new()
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
      ['Dinheiro', '1.498,90', '1.000,00', '0,00', '2.498,90', '', '2.498,90', '2.499,85', '0,95'],
      [
        'TEF DEBITO-Mastercard Maestro',
        '1.356,16',
        '0,00',
        '0,00',
        '1.356,16',
        '',
        '1.356,16',
        '1.356,16',
        '0,00',
      ],
      [
        'TEF CREDITO-Mastercard Rotativo',
        '984,36',
        '0,00',
        '0,00',
        '984,36',
        '',
        '984,36',
        '984,36',
        '0,00',
      ],
      [
        'TEF CREDITO-Visa Rotativo',
        '885,79',
        '0,00',
        '0,00',
        '885,79',
        '',
        '885,79',
        '885,79',
        '0,00',
      ],
      [
        'TEF DEBITO-Visa Electron',
        '707,79',
        '0,00',
        '0,00',
        '707,79',
        '',
        '707,79',
        '707,79',
        '0,00',
      ],
      [
        'TEF CREDITO-Elo Rotativo',
        '124,91',
        '0,00',
        '0,00',
        '124,91',
        '',
        '124,91',
        '124,91',
        '0,00',
      ],
      ['TEF CREDITO-Elo Parc. 2x', '47,92', '0,00', '0,00', '47,92', '', '47,92', '47,92', '0,00'],
      [
        'TEF CREDITO-Visa Parc. 2x',
        '132,38',
        '0,00',
        '0,00',
        '132,38',
        '',
        '132,38',
        '132,38',
        '0,00',
      ],
      ['TEF DEBITO-Maestro', '0,86', '0,00', '0,00', '0,86', '', '0,86', '0,86', '0,00'],
      [
        'POS CREDITO-Pos Credito-Parc. 2x',
        '101,24',
        '0,00',
        '0,00',
        '101,24',
        '',
        '101,24',
        '101,24',
        '0,00',
      ],
      ['Totais =>', '5.840,31', '1.000,00', '0,00', '6.840,31', '', '6.840,31', '6.841,26', '0,95'],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsRec), 'recebimentos')

    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    // 1. Sem a forma adicional cadastrada: acusa 1 forma não mapeada
    const resSemForma = parseRelatorioPdvXlsx(buffer, 0, [])
    expect(resSemForma.formasNaoMapeadas).toHaveLength(1)
    expect(resSemForma.formasNaoMapeadas[0].nome).toBe('POS CREDITO-Pos Credito-Parc. 2x')
    expect(resSemForma.formasNaoMapeadas[0].valor).toBe(101.24)
    expect(resSemForma.divergencias.some((d) => Math.abs(d.diferenca) === 101.24)).toBe(true)

    // 2. Com a forma adicional cadastrada na loja (L05): entra normalmente na tabela e não há forma não mapeada
    const formasAdicionaisL05 = [
      {
        id: 'fa_l05_pos_cred_2x',
        nome_relatorio: 'POS CREDITO-Pos Credito-Parc. 2x',
        tipo: 'cartao' as const,
        conta_faturamento: true,
        bandeiras: ['Mastercard', 'Visa'],
      },
    ]

    const resComForma = parseRelatorioPdvXlsx(buffer, 0, formasAdicionaisL05)
    expect(resComForma.formasNaoMapeadas).toHaveLength(0)
    const linhaPos = resComForma.linhas.find(
      (l) => l.tipoRecebimento === 'POS CREDITO-Pos Credito-Parc. 2x',
    )
    expect(linhaPos).toBeDefined()
    expect(linhaPos?.valor).toBe(101.24)
    expect(linhaPos?.real).toBe(101.24)
    expect(linhaPos?.ehAdicional).toBe(true)
    // Divergência de Valor e Real foi a ZERO
    const divValor = resComForma.divergencias.find((d) => d.campo === 'Valor')
    const divReal = resComForma.divergencias.find((d) => d.campo === 'Real')
    expect(divValor).toBeUndefined()
    expect(divReal).toBeUndefined()
  })
})
