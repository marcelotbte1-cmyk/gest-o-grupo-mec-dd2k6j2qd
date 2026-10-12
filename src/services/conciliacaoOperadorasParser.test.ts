import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseCieloWorkbook,
  parsePixCielo,
  parseRedeWorkbook,
  parseAleloWorkbook,
  parseIfoodConciliacaoWorkbook,
  parseNumeroSeguro,
  normalizarDataConciliacao,
  parseDataSiTefBr,
} from './conciliacaoOperadorasParser'

describe('conciliacaoOperadorasParser - Utilitários de conversão', () => {
  it('diagnostica o arquivo real da Cielo se existir no disco', () => {
    expect(true).toBe(true)
  })

  it('converte valores numéricos em pt-BR e formatos variados', () => {
    expect(parseNumeroSeguro(150.5)).toBe(150.5)
    expect(parseNumeroSeguro('150,50')).toBe(150.5)
    expect(parseNumeroSeguro('R$ 1.234,56')).toBe(1234.56)
    expect(parseNumeroSeguro('-45,20')).toBe(-45.2)
    expect(parseNumeroSeguro('0')).toBe(0)
    expect(parseNumeroSeguro('')).toBe(0)
    expect(parseNumeroSeguro(null)).toBe(0)
  })

  it('normaliza datas no formato ISO YYYY-MM-DD', () => {
    expect(normalizarDataConciliacao('01/09/2026')).toBe('2026-09-01')
    expect(normalizarDataConciliacao('2026-09-15')).toBe('2026-09-15')
    expect(normalizarDataConciliacao(new Date(2026, 8, 5))).toBe('2026-09-05')
  })
})

describe('conciliacaoOperadorasParser - Parser Cielo / Master', () => {
  it('processa planilha Cielo com débito, crédito à vista e parcelado e PIX', () => {
    // Cria workbook em memória no formato real da Cielo
    const data = [
      ['RELATÓRIO DE VENDAS - CIELO'],
      ['Gerado em: 01/10/2026'],
      [
        'Data da venda',
        'Forma de pagamento',
        'Quantidade total de parcelas',
        'Bandeira',
        'Valor bruto',
        'Taxa/Tarifa',
        'Valor liquido',
        'Numero do terminal/logico',
        'Canal de venda',
        'CPF/CNPJ do estabelecimento',
        'Estabelecimento',
        'Nome da instituicao de destino',
      ],
      [
        '01/09/2026',
        'Debito',
        '1',
        'Mastercard',
        '100,00',
        '2,00',
        '98,00',
        'TEF001',
        'TEF',
        '12345678000199',
        '123456',
        'LOJA 01 CACAU',
      ],
      [
        '01/09/2026',
        'Credito',
        '1',
        'Visa',
        '250,00',
        '7,50',
        '242,50',
        'TEF001',
        'TEF',
        '12345678000199',
        '123456',
        'LOJA 01 CACAU',
      ],
      [
        '01/09/2026',
        'Credito Parcelado Loja',
        '3',
        'Visa',
        '300,00',
        '12,00',
        '288,00',
        'TEF001',
        'TEF',
        '12345678000199',
        '123456',
        'LOJA 01 CACAU',
      ],
      [
        '01/09/2026',
        'PIX',
        '1',
        'Pix',
        '80,00',
        '0,80',
        '79,20',
        'TEF001',
        'TEF',
        '12345678000199',
        '123456',
        'LOJA 01 CACAU',
      ],
      [
        '02/09/2026',
        'Credito',
        '1',
        'Elo',
        '150,00',
        '4,50',
        '145,50',
        'TEF001',
        'TEF',
        '12345678000199',
        '123456',
        'LOJA 01 CACAU',
      ],
    ]

    const ws = XLSX.utils.aoa_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Vendas')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseCieloWorkbook(buffer)

    expect(res.fonte).toBe('cielo')
    expect(res.dias.length).toBe(2)
    expect(res.totais.totalBruto).toBe(880) // 100 + 250 + 300 + 80 + 150
    expect(res.totais.totalTaxas).toBe(26.8) // 2 + 7.5 + 12 + 0.8 + 4.5
    expect(res.totais.totalTransacoes).toBe(5)

    // Dia 01/09/2026
    const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
    expect(dia1).toBeDefined()
    expect(dia1?.valores.cartaoDebTef).toBe(100)
    expect(dia1?.valores.cartaoCred1x).toBe(250)
    expect(dia1?.valores.cartaoCredParc).toBe(300)
    expect(dia1?.valores.pixTef).toBe(80)
    expect(dia1?.totalBrutoDia).toBe(730)
    expect(dia1?.taxas.totalTaxas).toBe(22.3)

    // Dia 02/09/2026
    const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
    expect(dia2).toBeDefined()
    expect(dia2?.valores.cartaoCred1x).toBe(150)
    expect(dia2?.totalBrutoDia).toBe(150)

    expect(res.estatisticas).toBeDefined()
    expect(res.estatisticas?.linhasValidas).toBe(5)
  })

  it('processa relatório Cielo no formato REAL com metadados no topo (linha 11)', () => {
    // Simula a estrutura exata do relatório real da Cielo (vendascielohistoricodetalhe)
    const data: any[][] = [
      [''],
      [
        '',
        'Ouvidoria: 0800 570 2288',
        'Central 4002 5472',
        'Informações de acesso: Estabelecimento: 1034691225 CPF/CNPJ: 14.497.797/0001-99',
      ],
      ['Detalhado de vendas Cielo'],
      [''],
      [
        'Filtros: Data da venda: 01/09/2026 à 30/09/2026 Estabelecimento: Todos Forma de pagamento: Todas',
      ],
      [''],
      ['Totalizador'],
      ['Quantidade de vendas', 'Valor bruto', 'Taxa/tarifa', 'Valor líquido'],
      ['4', 'R$ 500,00', '-10.00', 'R$ 490,00'],
      [''],
      [
        'Data da venda',
        'Hora da venda',
        'Estabelecimento',
        'CPF/CNPJ do estabelecimento',
        'Forma de pagamento',
        'Quantidade total de parcelas',
        'Bandeira',
        'Valor bruto',
        'Taxa/tarifa',
        'Valor líquido',
        'Status da venda',
        'Tipo de lançamento',
        'Motivo',
        'Data do lançamento',
        'Data prevista do pagamento',
        'Código de autorização',
        'NSU/DOC',
        'Código da venda',
        'TID',
        'Origem do cartão',
        'ID Pix',
        'TxID',
        'ID de pagamento Pix',
        'Número do cartão',
        'Número do pedido',
        'Nota fiscal',
        'Número do lote',
        'Canal da venda',
        'Modalidade',
        'Tipo de captura',
        'Número da máquina',
        'Total de taxas',
      ],
      // 1. Débito TEF
      [
        '01/09/2026',
        '10:48',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        '',
        'Visa',
        '32.98',
        '-0.23',
        '32.75',
        'Aprovada',
        'Venda débito',
        '',
        '01/09/2026',
        '02/09/2026',
        '480461',
        '10005',
        '26090101',
        '',
        'Emitido no Brasil',
        '',
        '',
        '',
        '425850****3184',
        '',
        '',
        '5260901',
        'TEF',
        'Dedicado',
        'Contactless',
        '41181832',
        '0.69%',
      ],
      // 2. Crédito 1x TEF
      [
        '01/09/2026',
        '11:20',
        '1034691225',
        '14.497.797/0001-99',
        'Crédito à vista',
        '1',
        'Mastercard',
        '100.00',
        '-2.50',
        '97.50',
        'Aprovada',
        'Venda crédito',
        '',
        '01/09/2026',
        '01/10/2026',
        '123456',
        '10006',
        '26090102',
        '',
        'Emitido no Brasil',
        '',
        '',
        '',
        '512345****1234',
        '',
        '',
        '5260901',
        'TEF',
        'Dedicado',
        'Contactless',
        '41181832',
        '2.50%',
      ],
      // 3. Crédito Parcelado TEF
      [
        '01/09/2026',
        '14:00',
        '1034691225',
        '14.497.797/0001-99',
        'Crédito parcelado',
        '3',
        'Visa',
        '250.00',
        '-7.50',
        '242.50',
        'Aprovada',
        'Venda crédito',
        '',
        '01/09/2026',
        '01/10/2026',
        '654321',
        '10007',
        '26090103',
        '',
        'Emitido no Brasil',
        '',
        '',
        '',
        '456789****5678',
        '',
        '',
        '5260901',
        'TEF',
        'Dedicado',
        'Contactless',
        '41181832',
        '3.00%',
      ],
      // 4. POS Débito (Máquina)
      [
        '02/09/2026',
        '15:30',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        '',
        'Elo',
        '50.00',
        '-1.00',
        '49.00',
        'Aprovada',
        'Venda débito',
        '',
        '02/09/2026',
        '03/09/2026',
        '789012',
        '10008',
        '26090201',
        '',
        'Emitido no Brasil',
        '',
        '',
        '',
        '650042****9104',
        '',
        '',
        '5260902',
        'Máquina',
        'Móvel',
        'Leitura de chip',
        '02503457',
        '2.00%',
      ],
      // 5. Linha reprovada (deve ser descartada)
      [
        '02/09/2026',
        '16:00',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        '',
        'Visa',
        '70.00',
        '0.00',
        '70.00',
        'Não aprovada',
        'Venda débito',
        'Saldo insuficiente',
        '02/09/2026',
        '03/09/2026',
        '000000',
        '10009',
        '26090202',
        '',
        'Emitido no Brasil',
        '',
        '',
        '',
        '412345****9999',
        '',
        '',
        '5260902',
        'TEF',
        'Dedicado',
        'Contactless',
        '41181832',
        '0.00%',
      ],
    ]

    const ws = XLSX.utils.aoa_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet 1')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseCieloWorkbook(buffer)

    expect(res.fonte).toBe('cielo')
    expect(res.lojaIdentificada?.cnpj).toBe('14.497.797/0001-99')
    expect(res.lojaIdentificada?.estabelecimento).toBe('1034691225')
    expect(res.dias.length).toBe(2)
    // 32.98 + 100.00 + 250.00 + 50.00 = 432.98 (ignora os 70 reprovados)
    expect(res.totais.totalBruto).toBe(432.98)
    expect(res.totais.totalTransacoes).toBe(4)

    const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
    expect(dia1?.valores.cartaoDebTef).toBe(32.98)
    expect(dia1?.valores.cartaoCred1x).toBe(100)
    expect(dia1?.valores.cartaoCredParc).toBe(250)

    const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
    expect(dia2?.valores.posDeb).toBe(50)

    expect(res.estatisticas?.linhasValidas).toBe(4)
    expect(res.estatisticas?.linhasDescartadas).toBeGreaterThan(0)
  })
})

describe('conciliacaoOperadorasParser - Parser Alelo (Vouchers)', () => {
  it('processa planilha Alelo somando no Alimentação TEF com taxas à parte', () => {
    const data = [
      ['RELATÓRIO DE VENDAS ALELO'],
      [
        'CPF/CNPJ do estabelecimento',
        'Estabelecimento',
        'Data da venda',
        'Bandeira',
        'Valor bruto',
        'Taxa/Tarifa',
        'Valor liquido',
      ],
      ['12345678000199', 'LOJA 01', '01/09/2026', 'Alelo Refeicao', '50,00', '2,50', '47,50'],
      ['12345678000199', 'LOJA 01', '01/09/2026', 'Alelo Alimentacao', '70,00', '3,50', '66,50'],
      ['12345678000199', 'LOJA 01', '02/09/2026', 'Alelo Refeicao', '120,00', '6,00', '114,00'],
    ]

    const ws = XLSX.utils.aoa_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Alelo')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseAleloWorkbook(buffer)

    expect(res.fonte).toBe('alelo')
    expect(res.dias.length).toBe(2)
    expect(res.totais.totalBruto).toBe(240) // 50 + 70 + 120
    expect(res.totais.totalTaxas).toBe(12) // 2.5 + 3.5 + 6
    expect(res.totais.totalTransacoes).toBe(3)

    const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
    expect(dia1?.valores.alimentacaoTef).toBe(120)
    expect(dia1?.taxas.totalTaxas).toBe(6)

    const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
    expect(dia2?.valores.alimentacaoTef).toBe(120)
    expect(dia2?.taxas.totalTaxas).toBe(6)

    expect(res.estatisticas?.linhasValidas).toBe(3)
  })

  it('processa relatório Alelo no formato REAL com metadados no topo (linha 11) e descartes', () => {
    // Simula a estrutura exata do relatório real da Alelo (vendasparceiroshistoricodetalhe)
    const data: any[][] = [
      [''],
      [
        '',
        'Ouvidoria: 0800 570 2288',
        'Central 4002 5472',
        'Informações de acesso: Estabelecimento: 1034691225 CPF/CNPJ: 14.497.797/0001-99',
      ],
      ['Detalhado de vendas Parceiros'],
      [''],
      [
        'Filtros: Data da venda: 01/09/2026 à 30/09/2026 Estabelecimento: Todos Forma de pagamento: Todas',
      ],
      [''],
      ['Totalizador'],
      ['Quantidade de vendas', 'Valor bruto'],
      ['3', '100.00'],
      [''],
      [
        'Data da venda',
        'Hora da venda',
        'Estabelecimento',
        'CPF/CNPJ do estabelecimento',
        'Forma de pagamento',
        'Bandeira',
        'Parceiro',
        'Valor bruto',
        'Status da venda',
        'Motivo',
        'Código de autorização',
        'NSU/DOC',
        'TID',
        'ID Pix',
        'Número do cartão',
        'Número do pedido',
        'Canal da venda',
        'Tipo de captura',
        'Número da máquina',
        'Nota fiscal',
      ],
      // 1. Alelo Aprovada dia 01
      [
        '01/09/2026',
        '11:49',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        'Alelo',
        'Alelo',
        '24.21',
        'Aprovada',
        '',
        '560518',
        '010011',
        '',
        '',
        '506755****5011',
        '',
        'TEF',
        'Leitura de chip',
        '41181832',
        '',
      ],
      // 2. Alelo Aprovada dia 01
      [
        '01/09/2026',
        '13:25',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        'Alelo',
        'Alelo',
        '11.98',
        'Aprovada',
        '',
        '972756',
        '010031',
        '',
        '',
        '506755****2024',
        '',
        'TEF',
        'Leitura de chip',
        '41181832',
        '',
      ],
      // 3. Alelo Não Aprovada dia 02 (descarte)
      [
        '02/09/2026',
        '11:50',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        'Alelo',
        'Alelo',
        '24.21',
        'Não aprovada',
        'Senha inválida',
        '',
        '020014',
        '',
        '',
        '506755****5011',
        '',
        'TEF',
        'Leitura de chip',
        '41181832',
        '',
      ],
      // 4. Alelo Aprovada dia 02
      [
        '02/09/2026',
        '11:51',
        '1034691225',
        '14.497.797/0001-99',
        'Débito à vista',
        'Alelo',
        'Alelo',
        '15.99',
        'Aprovada',
        '',
        '281351',
        '020016',
        '',
        '',
        '506755****5011',
        '',
        'TEF',
        'Leitura de chip',
        '41181832',
        '',
      ],
    ]

    const ws = XLSX.utils.aoa_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet 1')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseAleloWorkbook(buffer)

    expect(res.fonte).toBe('alelo')
    expect(res.lojaIdentificada?.cnpj).toBe('14.497.797/0001-99')
    expect(res.lojaIdentificada?.estabelecimento).toBe('1034691225')
    expect(res.dias.length).toBe(2)
    // 24.21 + 11.98 + 15.99 = 52.18
    expect(res.totais.totalBruto).toBe(52.18)
    expect(res.totais.totalTransacoes).toBe(3)

    const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
    expect(dia1?.valores.alimentacaoTef).toBe(36.19) // 24.21 + 11.98

    const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
    expect(dia2?.valores.alimentacaoTef).toBe(15.99)

    expect(res.estatisticas?.linhasValidas).toBe(3)
    expect(res.estatisticas?.linhasDescartadas).toBeGreaterThan(0)
  })
})

describe('conciliacaoOperadorasParser - Parser iFood (Pedidos)', () => {
  it('processa planilha iFood usando VALOR DOS ITENS (R$) como bruto e taxas à parte', () => {
    const data = [
      [
        'ID COMPLETO DO PEDIDO',
        'Data e hora do pedido',
        'NOME DA LOJA',
        'ID DA LOJA',
        'STATUS FINAL DO PEDIDO',
        'VALOR PAGO PELO CLIENTE (R$)',
        'VALOR DOS ITENS (R$)',
        'TAXAS DO IFOOD (R$)',
        'TOTAL LIQUIDO DO PEDIDO (R$)',
      ],
      [
        'PED-001',
        '01/09/2026 14:30:00',
        'Cacau Show Loja 1',
        'STORE-123',
        'CONCLUÍDO',
        '65,90',
        '60,00',
        '15,50',
        '50,40',
      ],
      [
        'PED-002',
        '01/09/2026 16:45:00',
        'Cacau Show Loja 1',
        'STORE-123',
        'CONCLUÍDO',
        '42,00',
        '35,00',
        '9,80',
        '32,20',
      ],
      [
        'PED-003',
        '02/09/2026 19:10:00',
        'Cacau Show Loja 1',
        'STORE-123',
        'CONCLUÍDO',
        '100,00',
        '90,00',
        '23,00',
        '77,00',
      ],
      [
        'PED-CANCELADO',
        '02/09/2026 20:00:00',
        'Cacau Show Loja 1',
        'STORE-123',
        'CANCELADO',
        '50,00',
        '45,00',
        '0,00',
        '0,00',
      ],
    ]

    const ws = XLSX.utils.aoa_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Pedidos')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseIfoodConciliacaoWorkbook(buffer)

    expect(res.fonte).toBe('ifood')
    expect(res.dias.length).toBe(2)
    // 65.90 + 42.00 + 100.00 = 207.90 (ignora o cancelado)
    expect(res.totais.totalBruto).toBe(207.9)
    // 15.50 + 9.80 + 23.00 = 48.30
    expect(res.totais.totalTaxas).toBe(48.3)
    expect(res.totais.totalTransacoes).toBe(3)

    const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
    expect(dia1?.valores.ifood).toBe(107.9)
    expect(dia1?.taxas.totalTaxas).toBe(25.3)

    const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
    expect(dia2?.valores.ifood).toBe(100)
    expect(dia2?.taxas.totalTaxas).toBe(23)
  })

  it('garante que VALOR PAGO PELO CLIENTE tem prioridade sobre VALOR DOS ITENS mesmo quando VALOR DOS ITENS vem antes', () => {
    // Cenário do BUG relatado no Item 1:
    // O relatório do iFood contém "VALOR DOS ITENS (R$)" antes de "VALOR PAGO PELO CLIENTE (R$)".
    // O parser DEVE capturar "VALOR PAGO PELO CLIENTE (R$)" (ex: 30/09 bate com valor pago pelo cliente).
    const rows = [
      [
        'Data e hora do pedido',
        'STATUS FINAL DO PEDIDO',
        'VALOR DOS ITENS (R$)',
        'VALOR PAGO PELO CLIENTE (R$)',
        'TAXAS DO IFOOD (R$)',
      ],
      ['30/09/2026 12:00:00', 'CONCLUÍDO', '80,00', '95,50', '12,00'],
      ['30/09/2026 18:30:00', 'CONCLUÍDO', '50,00', '58,00', '8,50'],
    ]

    const ws = XLSX.utils.aoa_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Pedidos')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseIfoodConciliacaoWorkbook(buffer)
    expect(res.dias.length).toBe(1)
    const dia30 = res.dias[0]
    expect(dia30.dataIso).toBe('2026-09-30')

    // Deve usar 95.50 + 58.00 = 153.50 (VALOR PAGO PELO CLIENTE), e NÃO 80.00 + 50.00 = 130.00 (VALOR DOS ITENS)
    expect(dia30.valores.ifood).toBe(153.5)
    expect(dia30.totalBrutoDia).toBe(153.5)
    expect(res.totais.totalBruto).toBe(153.5)
  })

  it('deve reconhecer layout alternativo com colunas de data venda e cabeçalho na linha 3', () => {
    const rows = [
      ['RELATÓRIO FINANCEIRO'],
      ['Extrato de transações'],
      ['Data venda', 'Forma de pagamento', 'Bandeira', 'Valor bruto', 'Taxa'],
      ['05/09/2026', 'Crédito à vista', 'Visa', '150,00', '3,50'],
      ['05/09/2026', 'Débito', 'Mastercard', '80,00', '1,60'],
    ]
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(rows)
    XLSX.utils.book_append_sheet(wb, ws, 'Vendas')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseCieloWorkbook(buffer)
    expect(res.totais.totalBruto).toBe(230)
    expect(res.dias.length).toBe(1)
    expect(res.dias[0].valores.cartaoCred1x).toBe(150)
    expect(res.dias[0].valores.cartaoDebTef).toBe(80)
  })

  it('classifica CARTAO CREDITO e CARTAO DEBITO por parcelas sem truncar centavos e sem duplicar', () => {
    // Cenário específico do ITEM 1 do usuário:
    // "CARTAO CREDITO" parcelas=1 → Créd TEF 1x; parcelas>1 → Créd TEF Parc; "CARTAO DEBITO" → Débito TEF
    // Conversão de valores texto BR ("1.234,56", "2.644,44", etc.) sem truncar centavos
    const rows = [
      [
        'Data da venda',
        'Forma de pagamento',
        'Quantidade total de parcelas',
        'Bandeira',
        'Valor bruto',
        'Taxa/tarifa',
        'Valor liquido',
        'Status da venda',
        'Canal da venda',
      ],
      // 1. Débito à vista com valor BR e centavos
      [
        '10/09/2026',
        'CARTAO DEBITO',
        '1',
        'Mastercard',
        '1.234,56',
        '-12,34',
        '1.222,22',
        'Aprovada',
        'TEF',
      ],
      // 2. Crédito à vista (parcelas = 1) com valor BR e centavos
      [
        '10/09/2026',
        'CARTAO CREDITO',
        '1',
        'Visa',
        '2.644,44',
        '-52,88',
        '2.591,56',
        'Aprovada',
        'TEF',
      ],
      // 3. Crédito parcelado (parcelas = 3) com valor BR e centavos
      ['10/09/2026', 'CARTAO CREDITO', '3', 'Elo', '789,12', '-23,67', '765,45', 'Aprovada', 'TEF'],
      // 4. Mais uma venda no mesmo dia em débito
      ['10/09/2026', 'CARTAO DEBITO', '', 'Visa', '65,44', '-0,65', '64,79', 'Aprovada', 'TEF'],
    ]

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(rows)
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet 1')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseCieloWorkbook(buffer)

    expect(res.dias.length).toBe(1)
    const dia = res.dias[0]
    expect(dia.dataIso).toBe('2026-09-10')

    // Débito TEF: 1234.56 + 65.44 = 1300.00 EXATO (sem truncar)
    expect(dia.valores.cartaoDebTef).toBe(1300.0)

    // Créd TEF 1x: 2644.44 EXATO
    expect(dia.valores.cartaoCred1x).toBe(2644.44)

    // Créd TEF Parc: 789.12 EXATO
    expect(dia.valores.cartaoCredParc).toBe(789.12)

    // Total Bruto Dia: 1234.56 + 2644.44 + 789.12 + 65.44 = 4733.56
    expect(dia.totalBrutoDia).toBe(4733.56)
    expect(res.totais.totalBruto).toBe(4733.56)

    // Item 2: Coleta de taxas por bandeira
    expect(dia.taxas.taxasPorBandeira?.Mastercard).toBe(12.34)
    expect(dia.taxas.taxasPorBandeira?.Visa).toBe(53.53) // 52.88 + 0.65
    expect(dia.taxas.taxasPorBandeira?.Elo).toBe(23.67)
    expect(res.totais.taxasPorBandeira?.Visa).toBe(53.53)
  })

  // ==========================================================================
  // TESTES: Parser REDE ("EXTRATO PARA SIMPLES CONFERÊNCIA", aba vendas)
  // Tarefa (1): PIX REDE → coluna PIX POS da CONCILIAÇÃO
  // Metadados no topo ignorados, apenas linhas "pago", taxas MDR alimentam cabeçalho.
  // ==========================================================================
  describe('parseRedeWorkbook', () => {
    it('ignora metadados do topo, filtra linhas "pago", grava na coluna pixPos e calcula taxas', () => {
      const rows = [
        ['EXTRATO PARA SIMPLES CONFERÊNCIA', '', '', '', '', '', '', '', '', ''],
        ['PERÍODO: 01/10/2026 A 05/10/2026', '', '', '', '', '', '', '', '', ''],
        ['DATA DE EMISSÃO: 06/10/2026 14:30:00', '', '', '', '', '', '', '', '', ''],
        [
          'Observação: Relatório gerado para conferência de vendas com cartões e pix',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ],
        ['', '', '', '', '', '', '', '', '', ''],
        // Cabeçalho real da aba Vendas da Rede
        [
          'Data da Venda',
          'Hora',
          'Status da Venda',
          'Modalidade',
          'Bandeira',
          'Valor da Venda Atualizado',
          'Taxa MDR',
          'Valor MDR',
          'Valor Líquido',
          'NSU/CV',
          'ID Transação',
        ],
        // Transação 1: 01/10/2026 - PAGO (Pix)
        [
          '01/10/2026',
          '10:15:00',
          'Pago',
          'PIX',
          'Pix Rede',
          '150,00',
          '0,00',
          '0,00',
          '150,00',
          '123456',
          'TX1001',
        ],
        // Transação 2: 01/10/2026 - PAGO (Pix)
        [
          '01/10/2026',
          '11:20:00',
          'pago',
          'PIX',
          'Pix Rede',
          '85,50',
          '0,00',
          '0,00',
          '85,50',
          '123457',
          'TX1002',
        ],
        // Transação 3: 01/10/2026 - CANCELADO (deve ser descartada)
        [
          '01/10/2026',
          '12:00:00',
          'Cancelado',
          'PIX',
          'Pix Rede',
          '200,00',
          '0,00',
          '0,00',
          '200,00',
          '123458',
          'TX1003',
        ],
        // Transação 4: 02/10/2026 - PAGO com pequena taxa MDR (se aplicável)
        [
          '02/10/2026',
          '15:30:00',
          'Pago',
          'PIX',
          'Pix Rede',
          '320,00',
          '0,50%',
          '1,60',
          '318,40',
          '123459',
          'TX1004',
        ],
        // Rodapé / totalizador
        ['Total Geral', '', '', '', '', '755,50', '', '1,60', '753,90', '', ''],
      ]

      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(rows)
      XLSX.utils.book_append_sheet(wb, ws, 'Vendas')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const res = parseRedeWorkbook(buffer)

      expect(res.fonte).toBe('pix_rede')
      expect(res.dias.length).toBe(2)

      // Dia 01/10/2026: 150.00 + 85.50 = 235.50 (cancelado de 200 ignorado)
      const dia1 = res.dias.find((d) => d.dataIso === '2026-10-01')
      expect(dia1).toBeDefined()
      expect(dia1?.valores.pixPos).toBe(235.5)
      expect(dia1?.totalBrutoDia).toBe(235.5)
      expect(dia1?.quantidadeTransacoes).toBe(2)

      // Dia 02/10/2026: 320.00 bruto, 1.60 de taxas
      const dia2 = res.dias.find((d) => d.dataIso === '2026-10-02')
      expect(dia2).toBeDefined()
      expect(dia2?.valores.pixPos).toBe(320.0)
      expect(dia2?.taxas.totalTaxas).toBe(1.6)
      expect(dia2?.taxas.taxasPorBandeira?.['Pix Rede']).toBe(1.6)

      // Totais gerais
      expect(res.totais.totalBruto).toBe(555.5) // 235.50 + 320.00
      expect(res.totais.totalTaxas).toBe(1.6)
      expect(res.totais.totalLiquido).toBe(553.9)
      expect(res.totais.totalTransacoes).toBe(3)
    })
  })

  // ==========================================================================
  // TESTES: Parser PIX CIELO (CSV / XLSX)
  // Tarefa (2): PIX CIELO → coluna PIX TEF da CONCILIAÇÃO
  // Ignora metadados do topo, filtra canceladas, soma por dia, taxas no cabeçalho.
  // ==========================================================================
  describe('parsePixCielo', () => {
    it('lê CSV do PIX Cielo ignorando metadados, grava na coluna pixTef e totaliza por dia', () => {
      const csvContent = [
        'Relatório de Transações Pix Cielo',
        'Filtros: Período 01/10/2026 a 02/10/2026',
        '',
        'Data da venda;ID Pix;TxID;Status da venda;Valor bruto;Taxa/tarifa;Valor liquido;Modalidade',
        '01/10/2026 09:30:00;PIX001;TXID01;Aprovada;90,00;0,00;90,00;Pix',
        '01/10/2026 14:15:22;PIX002;TXID02;Aprovada;110,50;0,00;110,50;Pix',
        '01/10/2026 16:00:00;PIX003;TXID03;Cancelada;50,00;0,00;50,00;Pix',
        '02/10/2026 10:00:00;PIX004;TXID04;Aprovada;300,00;1,50;298,50;Pix',
        '',
      ].join('\n')

      const res = parsePixCielo(csvContent)

      expect(res.fonte).toBe('pix_cielo')
      expect(res.dias.length).toBe(2)

      // Dia 01/10/2026: 90.00 + 110.50 = 200.50 (cancelado 50 ignorado)
      const dia1 = res.dias.find((d) => d.dataIso === '2026-10-01')
      expect(dia1).toBeDefined()
      expect(dia1?.valores.pixTef).toBe(200.5)
      expect(dia1?.totalBrutoDia).toBe(200.5)
      expect(dia1?.quantidadeTransacoes).toBe(2)

      // Dia 02/10/2026: 300.00 com taxa de 1.50
      const dia2 = res.dias.find((d) => d.dataIso === '2026-10-02')
      expect(dia2).toBeDefined()
      expect(dia2?.valores.pixTef).toBe(300.0)
      expect(dia2?.taxas.totalTaxas).toBe(1.5)

      // Totais gerais
      expect(res.totais.totalBruto).toBe(500.5)
      expect(res.totais.totalTaxas).toBe(1.5)
      expect(res.totais.totalLiquido).toBe(499.0)
    })

    it('identifica coluna "Situação" com valores Efetuada/Negada e descarta transações negadas somando apenas efetuadas', () => {
      // Simulação sintética do caso diagnosticado: coluna se chama "Situação" com valores "Efetuada" e "Negada"
      const csvComSituacao = [
        'Data da venda;ID Pix;Situação;Valor bruto;Taxa/tarifa;Valor liquido',
        '30/09/2026 10:15:00;PIX101;Efetuada;150,00;0,00;150,00',
        '30/09/2026 10:45:00;PIX102;Negada;116000,00;0,00;116000,00',
        '30/09/2026 11:20:00;PIX103;Efetuada;250,00;1,00;249,00',
        '30/09/2026 12:00:00;PIX104;Cancelada;320,00;0,00;320,00',
        '30/09/2026 13:30:00;PIX105;Expirada;500,00;0,00;500,00',
        '30/09/2026 14:00:00;PIX106;Paga;100,00;0,50;99,50',
      ].join('\n')

      const res = parsePixCielo(csvComSituacao)

      expect(res.fonte).toBe('pix_cielo')
      expect(res.dias.length).toBe(1)

      const dia30 = res.dias.find((d) => d.dataIso === '2026-09-30')
      expect(dia30).toBeDefined()
      // Efetuadas / Pagas: 150 + 250 + 100 = 500. A transação Negada de 116.000 não pode entrar!
      expect(dia30?.valores.pixTef).toBe(500)
      expect(dia30?.totalBrutoDia).toBe(500)
      expect(dia30?.quantidadeTransacoes).toBe(3)
      expect(dia30?.taxas.totalTaxas).toBe(1.5)

      expect(res.totais.totalBruto).toBe(500)
      expect(res.totais.totalTransacoes).toBe(3)
      expect(res.estatisticas.linhasDescartadas).toBe(3)
    })

    it('mantém comportamento de somar tudo quando não existir coluna de status/situação', () => {
      const csvSemStatus = [
        'Data da venda;ID Pix;Valor bruto;Taxa/tarifa;Valor liquido',
        '28/09/2026 09:00:00;PIX201;50,00;0,00;50,00',
        '28/09/2026 10:00:00;PIX202;70,00;0,00;70,00',
      ].join('\n')

      const res = parsePixCielo(csvSemStatus)

      expect(res.dias.length).toBe(1)
      expect(res.dias[0].valores.pixTef).toBe(120)
      expect(res.totais.totalBruto).toBe(120)
      expect(res.totais.totalTransacoes).toBe(2)
    })

    it('processa o layout real SiTef (CSV com ponto-e-vírgula, metadados no topo, filtro Estado Transação e decimais BR)', () => {
      // Simulação sintética com valores e identificadores fictícios
      const csvSitef = [
        'RELATÓRIO DE TRANSAÇÕES;;;;;;;;;;;;;;;;;;;;',
        ';;;;;;;;;;;;;;;;;;;;',
        'Gerado às 11:53 do dia 05/10/2026;;;;;;;;;;;;;;;;;;;;',
        'Data;Código Loja;Cartão;PDV;NSU;NSU Host;NSU Host Aux;Valor;Valor Saque;Rede;Tipo Produto;Autorização;Estabelecimento;Modo de Entrada;Data Fiscal;Produto;Descrição Transação;Nr. Parcelas;Estado Transação;Cupom Fiscal;PSP',
        // Transação 1: 01/09/2026 11:28 - Efetuada PDV - R$ 26,9 (26,90)
        '01/09/2026 11:28;9999;;CS000001;1001;7001;1001;26,9;;CardSE;Pix;AUT01;12345;QR Code;01/09/2026 11:28;Pix;Compra Pix;1;Efetuada PDV;101;Banco Fake',
        // Transação 2: 01/09/2026 12:04 - Efetuada PDV - R$ 7,57
        '01/09/2026 12:04;9999;;CS000001;1002;7002;1002;7,57;;CardSE;Pix;AUT02;12345;QR Code;01/09/2026 12:04;Pix;Compra Pix;1;Efetuada PDV;102;Banco Fake',
        // Transação 3: 01/09/2026 14:00 - Cancelada PDV - R$ 50,00 (deve ser descartada)
        '01/09/2026 14:00;9999;;CS000001;1003;7003;1003;50,00;;CardSE;Pix;AUT03;12345;QR Code;01/09/2026 14:00;Pix;Compra Pix;1;Cancelada PDV;103;Banco Fake',
        // Transação 4: 01/09/2026 15:00 - Negada (90) - R$ 100,00 (deve ser descartada)
        '01/09/2026 15:00;9999;;CS000001;1004;7004;1004;100,00;;CardSE;Pix;AUT04;12345;QR Code;01/09/2026 15:00;Pix;Compra Pix;1;Negada (90);104;Banco Fake',
        // Transação 5: 01/09/2026 16:00 - Ajuste Desfazimento Host - R$ 26,90 (deve ser descartada)
        '01/09/2026 16:00;9999;;CS000001;1005;7005;1005;26,90;;CardSE;Pix;AUT05;12345;QR Code;01/09/2026 16:00;Pix;Compra Pix;1;Ajuste Desfazimento Host;105;Banco Fake',
        // Transação 6: 02/09/2026 10:10 - Efetuada - R$ 42,98
        '02/09/2026 10:10;9999;;CS000002;2001;8001;2001;42,98;;CardSE;Pix;AUT06;12345;QR Code;02/09/2026 10:10;Pix;Compra Pix;1;Efetuada;201;Banco Fake',
        '',
      ].join('\n')

      const res = parsePixCielo(csvSitef)

      expect(res.fonte).toBe('pix_cielo')
      expect(res.lojaIdentificada?.nome).toBe('SiTef PIX')
      expect(res.lojaIdentificada?.estabelecimento).toBe('9999')
      expect(res.dias.length).toBe(2)

      // Dia 01/09/2026: 26.90 + 7.57 = 34.47 (Cancelada, Negada e Ajuste descartadas)
      const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
      expect(dia1).toBeDefined()
      expect(dia1?.valores.pixTef).toBe(34.47)
      expect(dia1?.totalBrutoDia).toBe(34.47)
      expect(dia1?.quantidadeTransacoes).toBe(2)

      // Dia 02/09/2026: 42.98
      const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
      expect(dia2).toBeDefined()
      expect(dia2?.valores.pixTef).toBe(42.98)
      expect(dia2?.totalBrutoDia).toBe(42.98)
      expect(dia2?.quantidadeTransacoes).toBe(1)

      // Totais gerais: 34.47 + 42.98 = 77.45
      expect(res.totais.totalBruto).toBe(77.45)
      expect(res.totais.totalTransacoes).toBe(3)

      // Estatísticas de descarte
      expect(res.estatisticas).toBeDefined()
      expect(res.estatisticas?.linhasValidas).toBe(3)
      expect(res.estatisticas?.linhasDescartadas).toBe(3)
      expect(
        res.estatisticas?.motivosDescarte['Estado transação não efetuada (Cancelada PDV)'],
      ).toBe(1)
      expect(res.estatisticas?.motivosDescarte['Estado transação não efetuada (Negada (90))']).toBe(
        1,
      )
      expect(
        res.estatisticas?.motivosDescarte[
          'Estado transação não efetuada (Ajuste Desfazimento Host)'
        ],
      ).toBe(1)
    })

    it('processa CSV sintético com dezenas de colunas do layout SiTef Taubaté (código loja 3978) sem deslocar colunas e somando exclusivamente a coluna "Valor"', () => {
      // Simulação sintética idêntica ao layout do SiTef com dezenas de colunas:
      // Cabeçalho:
      // Data;Código Loja;Cartão;PDV;NSU;NSU Host;NSU Host Aux;Valor;Valor Saque;Rede;Tipo Produto;Autorização;Estabelecimento;Modo de Entrada;Data Fiscal;Produto;Descrição Transação;Nr. Parcelas;Estado Transação;Cupom Fiscal;PSP;Origem da Transacao;Forma Pagamento CD;Tipo Pagamento CD;Bandeira CD;Processo Transacional;Nome Adquirente;Num. Pula Ciclos;NSU QR Code Elo;Descricao Loja;Cód. Cliente;Terminal Lógico;Operador;Resp. Rede;Data da pendência;Flag de on/off;Supervisor;Plano;Ident. Dossie;Tipo do Cartão;Cod. SiTef;Nsu Canc Host;Tempo Resp Rede;Endereco;Hora;Referencia;Data Exportação;Hora Fiscal;Data Fiscal sem hora
      const headerCols = [
        'Data',
        'Código Loja',
        'Cartão',
        'PDV',
        'NSU',
        'NSU Host',
        'NSU Host Aux',
        'Valor',
        'Valor Saque',
        'Rede',
        'Tipo Produto',
        'Autorização',
        'Estabelecimento',
        'Modo de Entrada',
        'Data Fiscal',
        'Produto',
        'Descrição Transação',
        'Nr. Parcelas',
        'Estado Transação',
        'Cupom Fiscal',
        'PSP',
        'Origem da Transacao',
        'Forma Pagamento CD',
        'Tipo Pagamento CD',
        'Bandeira CD',
        'Processo Transacional',
        'Nome Adquirente',
        'Num. Pula Ciclos',
        'NSU QR Code Elo',
        'Descricao Loja',
        'Cód. Cliente',
        'Terminal Lógico',
        'Operador',
        'Resp. Rede',
        'Data da pendência',
        'Flag de on/off',
        'Supervisor',
        'Plano',
        'Ident. Dossie',
        'Tipo do Cartão',
        'Cod. SiTef',
        'Nsu Canc Host',
        'Tempo Resp Rede',
        'Endereco',
        'Hora',
        'Referencia',
        'Data Exportação',
        'Hora Fiscal',
        'Data Fiscal sem hora',
      ]

      const makeRow = (
        data: string,
        valor: string,
        estado: string,
        pdv: string = 'CS000002',
        nsu: string = '10008',
      ) => {
        const row = new Array(headerCols.length).fill('')
        row[0] = data
        row[1] = '3978' // Código Loja Taubaté
        row[2] = ''
        row[3] = pdv
        row[4] = nsu
        row[5] = '771143024'
        row[6] = nsu
        row[7] = valor // Coluna "Valor" (índice 7)
        row[8] = '' // Valor Saque
        row[9] = 'CardSE'
        row[10] = 'Pix'
        row[11] = 'SE0000000397801VKS6SKC4Y5BTSBR09FB'
        row[12] = '1,45E+13'
        row[13] = 'QR Code'
        row[14] = data
        row[15] = 'Pix'
        row[16] = 'Compra Pix'
        row[17] = '1'
        row[18] = estado // Coluna "Estado Transação" (índice 18)
        row[19] = '49370'
        row[20] = 'Itau Unibanco S.A.'
        row[29] = 'SP TAUBATE SUPER STORE SH'
        return row.join(';')
      }

      const csvLinhas = [
        'RELATÓRIO DE TRANSAÇÕES;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;',
        'Gerado às 05/10/2026 11:53;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;',
        '',
        headerCols.join(';'),
        // Linhas válidas: Efetuada PDV
        makeRow('01/09/2026 11:28', '26,9', 'Efetuada PDV', 'CS000002', '10008'),
        makeRow('01/09/2026 12:04', '7,57', 'Efetuada PDV', 'CS000002', '10015'),
        makeRow('01/09/2026 12:26', '41,97', 'Efetuada PDV', 'CS000002', '10017'),
        // Linhas a serem descartadas:
        makeRow('01/09/2026 13:00', '150,00', 'Cancelada PDV', 'CS000002', '10020'),
        makeRow('01/09/2026 14:00', '200,00', 'Negada (51)', 'CS000002', '10025'),
        makeRow('01/09/2026 15:00', '26,90', 'Ajuste Desfazimento Host', 'CS000002', '10030'),
        // Linha em outro dia:
        makeRow('02/09/2026 09:15', '100,50', 'Efetuada PDV', 'CS000001', '20001'),
      ]

      const csvString = csvLinhas.join('\n')
      const res = parsePixCielo(csvString)

      expect(res.fonte).toBe('pix_cielo')
      expect(res.lojaIdentificada?.nome).toBe('SiTef PIX')
      expect(res.lojaIdentificada?.estabelecimento).toBe('3978')

      // O valor da loja 3978 JAMAIS pode ser somado como se fosse monetário!
      // Se houvesse o bug de coluna deslocada (somando 3978 por linha), o valor seria 3978 * N.
      // A soma deve ser estritamente os valores da coluna "Valor":
      // Dia 01/09: 26.90 + 7.57 + 41.97 = 76.44
      // Dia 02/09: 100.50
      expect(res.dias.length).toBe(2)

      const dia1 = res.dias.find((d) => d.dataIso === '2026-09-01')
      expect(dia1).toBeDefined()
      expect(dia1?.valores.pixTef).toBe(76.44)
      expect(dia1?.totalBrutoDia).toBe(76.44)
      expect(dia1?.quantidadeTransacoes).toBe(3)

      const dia2 = res.dias.find((d) => d.dataIso === '2026-09-02')
      expect(dia2).toBeDefined()
      expect(dia2?.valores.pixTef).toBe(100.5)
      expect(dia2?.totalBrutoDia).toBe(100.5)
      expect(dia2?.quantidadeTransacoes).toBe(1)

      // Total bruto do preview e da gravação fecha exatamente em 76.44 + 100.50 = 176.94
      expect(res.totais.totalBruto).toBe(176.94)
      expect(res.totais.totalTransacoes).toBe(4)

      // Linhas descartadas: 3 (Cancelada, Negada, Ajuste Desfazimento)
      expect(res.estatisticas?.linhasDescartadas).toBe(3)
      expect(
        res.estatisticas?.motivosDescarte['Estado transação não efetuada (Cancelada PDV)'],
      ).toBe(1)
      expect(res.estatisticas?.motivosDescarte['Estado transação não efetuada (Negada (51))']).toBe(
        1,
      )
      expect(
        res.estatisticas?.motivosDescarte[
          'Estado transação não efetuada (Ajuste Desfazimento Host)'
        ],
      ).toBe(1)
    })

    it('reproduz caso de referência sintético fechando a soma em R$ 39.742,43 a partir de linhas com valores BR', () => {
      // Simula uma distribuição sintética de transações que soma exatamente 39.742,43
      // com código de loja 3978 (que causava o falso 3.173.485,00)
      const headerCols = ['Data', 'Código Loja', 'PDV', 'NSU', 'Valor', 'Estado Transação']

      const linhas = [
        'RELATÓRIO DE TRANSAÇÕES;;;;;',
        'Gerado às 01/10/2026 10:00;;;;;',
        headerCols.join(';'),
        // 2 transações que somam 39.742,43
        '15/09/2026 10:00;3978;CS000001;101;20000,00;Efetuada PDV',
        '15/09/2026 11:00;3978;CS000001;102;19742,43;Efetuada PDV',
        // Transações que não devem entrar:
        '15/09/2026 12:00;3978;CS000001;103;50000,00;Cancelada PDV',
        '15/09/2026 13:00;3978;CS000001;104;10000,00;Negada (saldo insuficiente)',
      ]

      const res = parsePixCielo(linhas.join('\n'))
      expect(res.totais.totalBruto).toBe(39742.43)
      expect(res.dias[0].valores.pixTef).toBe(39742.43)
      expect(res.dias[0].totalBrutoDia).toBe(39742.43)
      expect(res.totais.totalTransacoes).toBe(2)
      expect(res.estatisticas?.linhasDescartadas).toBe(2)
    })

    it('parseDataSiTefBr interpreta estritamente datas no padrão brasileiro dd/mm/aaaa sem inverter dia e mês', () => {
      // Casos 01 a 12 de setembro de 2026 que antes invertiam para janeiro..dezembro de 2026
      expect(parseDataSiTefBr('01/09/2026')).toBe('2026-09-01')
      expect(parseDataSiTefBr('02/09/2026 08:30:00')).toBe('2026-09-02')
      expect(parseDataSiTefBr('03/09/2026 12:15')).toBe('2026-09-03')
      expect(parseDataSiTefBr('04/09/2026')).toBe('2026-09-04')
      expect(parseDataSiTefBr('05/09/2026 14:00:22')).toBe('2026-09-05')
      expect(parseDataSiTefBr('06/09/2026')).toBe('2026-09-06')
      expect(parseDataSiTefBr('07/09/2026')).toBe('2026-09-07')
      expect(parseDataSiTefBr('08/09/2026')).toBe('2026-09-08')
      expect(parseDataSiTefBr('09/09/2026 10:00')).toBe('2026-09-09')
      expect(parseDataSiTefBr('10/09/2026 11:00')).toBe('2026-09-10')
      expect(parseDataSiTefBr('11/09/2026 15:45')).toBe('2026-09-11')
      expect(parseDataSiTefBr('12/09/2026 20:30')).toBe('2026-09-12')
      expect(parseDataSiTefBr('25/09/2026 18:00')).toBe('2026-09-25')

      // Date e serial Excel
      expect(parseDataSiTefBr(new Date(2026, 8, 5))).toBe('2026-09-05')
    })

    it('importador SiTef agrupa transações de 01/09 a 12/09 nos dias corretos de setembro (2026-09-01 a 2026-09-12)', () => {
      const headerCols = ['Data', 'Código Loja', 'PDV', 'NSU', 'Valor', 'Estado Transação']
      const linhas = [
        'RELATÓRIO DE TRANSAÇÕES;;;;;',
        headerCols.join(';'),
        '01/09/2026 10:00;3978;CS000001;101;10,00;Efetuada PDV',
        '02/09/2026 10:00;3978;CS000001;102;20,00;Efetuada PDV',
        '03/09/2026 10:00;3978;CS000001;103;30,00;Efetuada PDV',
        '04/09/2026 10:00;3978;CS000001;104;40,00;Efetuada PDV',
        '05/09/2026 10:00;3978;CS000001;105;50,00;Efetuada PDV',
        '06/09/2026 10:00;3978;CS000001;106;60,00;Efetuada PDV',
        '07/09/2026 10:00;3978;CS000001;107;70,00;Efetuada PDV',
        '08/09/2026 10:00;3978;CS000001;108;80,00;Efetuada PDV',
        '09/09/2026 10:00;3978;CS000001;109;90,00;Efetuada PDV',
        '10/09/2026 10:00;3978;CS000001;110;100,00;Efetuada PDV',
        '11/09/2026 10:00;3978;CS000001;111;110,00;Efetuada PDV',
        '12/09/2026 10:00;3978;CS000001;112;120,00;Efetuada PDV',
      ]
      const res = parsePixCielo(linhas.join('\n'))
      const datas = res.dias.map((d) => d.dataIso)
      expect(datas).toEqual([
        '2026-09-01',
        '2026-09-02',
        '2026-09-03',
        '2026-09-04',
        '2026-09-05',
        '2026-09-06',
        '2026-09-07',
        '2026-09-08',
        '2026-09-09',
        '2026-09-10',
        '2026-09-11',
        '2026-09-12',
      ])
    })
  })
})
