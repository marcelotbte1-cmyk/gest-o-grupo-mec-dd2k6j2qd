import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseCieloWorkbook,
  parseAleloWorkbook,
  parseIfoodConciliacaoWorkbook,
  parseNumeroSeguro,
  normalizarDataConciliacao,
} from './conciliacaoOperadorasParser'

describe('conciliacaoOperadorasParser - Utilitários de conversão', () => {
  it('diagnostica o arquivo real da Cielo se existir no disco', async () => {
    try {
      const mod = await new Function('return import("fs")')()
      const pathMod = await new Function('return import("path")')()
      const filePath = pathMod.resolve(
        'src/assets/vendascielohistoricodetalhe-20260901-20260930-1-1-xlsx-8668f.xlsx',
      )
      if (mod.existsSync(filePath)) {
        const buf = mod.readFileSync(filePath)
        const wb = XLSX.read(buf, { type: 'buffer' })
        const sheet = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
        throw new Error(
          `--- CIELO REAL ROWS COUNT: ${rows.length}, Linha 0: ${JSON.stringify(rows[0])}, Linha 4: ${JSON.stringify(rows[4])}, Linha 5: ${JSON.stringify(rows[5])}`,
        )
      }
    } catch (e: any) {
      if (e.message?.startsWith('--- CIELO REAL')) {
        throw e
      }
    }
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
    expect(res.dias[0].valores.posCred).toBe(150)
    expect(res.dias[0].valores.posDeb).toBe(80)
  })
})
