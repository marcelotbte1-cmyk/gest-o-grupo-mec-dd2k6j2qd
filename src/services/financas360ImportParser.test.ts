import { describe, it, expect, vi } from 'vitest'
import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import {
  parseDataHoraFinancas360,
  classificarModalidadeFinancas360,
  parseFinancas360Workbook,
  converterFinancas360ParaMasterRetail,
  salvarFechamentosFinancas360Lote,
} from './financas360ImportParser'
import { extrairFechamentoValores } from './conciliacaoMatrizService'

describe('financas360ImportParser', () => {
  describe('classificarModalidadeFinancas360', () => {
    it('deve mapear com precisão os 14 tipos exatos conforme especificação e normalização', () => {
      // 1. dinheiro = Dinheiro
      expect(classificarModalidadeFinancas360('dinheiro')).toEqual({
        chave: 'dinheiro',
        label: 'Dinheiro',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('DINHEIRO', '', '')).toEqual({
        chave: 'dinheiro',
        label: 'Dinheiro',
        naoMapeada: false,
      })

      // 2. cartao cred tef 1x = Créd TEF 1x
      expect(classificarModalidadeFinancas360('cartao cred tef 1x')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('CARTAO CREDITO', 'TEF Credito', 'À vista')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })

      // 3. cartão credito parc.2x, parc.3x, parc.4x = Créd TEF Parc
      expect(classificarModalidadeFinancas360('cartão credito parc.2x')).toEqual({
        chave: 'cartaoCredParc',
        label: 'Créd TEF Parc',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('cartao credito parc.3x')).toEqual({
        chave: 'cartaoCredParc',
        label: 'Créd TEF Parc',
        naoMapeada: false,
      })
      // "cartao credito rotativo" é à vista e deve ser Créd TEF 1x
      expect(classificarModalidadeFinancas360('CARTAO CREDITO', 'TEF Credito', 'Rotativo')).toEqual(
        {
          chave: 'cartaoCred1x',
          label: 'Créd TEF 1x',
          naoMapeada: false,
        },
      )
      expect(classificarModalidadeFinancas360('cartao cred rotativo')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('cartao cred tef', '', '1x')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('cartao cred tef', '', '1')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('cartao credito', '', 'parc 1x')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })

      // 4. cartao debito = Débito TEF
      expect(classificarModalidadeFinancas360('cartao debito')).toEqual({
        chave: 'cartaoDebTef',
        label: 'Débito TEF',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('CARTAO DEBITO', 'TEF Debito', '')).toEqual({
        chave: 'cartaoDebTef',
        label: 'Débito TEF',
        naoMapeada: false,
      })

      // 5. pix = PIX TEF
      expect(classificarModalidadeFinancas360('pix')).toEqual({
        chave: 'pixTef',
        label: 'PIX TEF',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('PIX', '', '')).toEqual({
        chave: 'pixTef',
        label: 'PIX TEF',
        naoMapeada: false,
      })

      // 6. pix pos = PIX POS
      expect(classificarModalidadeFinancas360('pix pos')).toEqual({
        chave: 'pixPos',
        label: 'PIX POS',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('PIX POS', '', '')).toEqual({
        chave: 'pixPos',
        label: 'PIX POS',
        naoMapeada: false,
      })

      // 7. cartao alimentação = Alimentação TEF
      expect(classificarModalidadeFinancas360('cartao alimentação')).toEqual({
        chave: 'alimentacaoTef',
        label: 'Alimentação TEF',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('CARTAO ALIMENT', 'TEF Refeicao', '')).toEqual({
        chave: 'alimentacaoTef',
        label: 'Alimentação TEF',
        naoMapeada: false,
      })

      // 8. pos debito = PÓS Débito
      expect(classificarModalidadeFinancas360('pos debito')).toEqual({
        chave: 'posDeb',
        label: 'PÓS Débito',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('POS DEBITO', 'Pos Debito', '')).toEqual({
        chave: 'posDeb',
        label: 'PÓS Débito',
        naoMapeada: false,
      })

      // 9. pos credito = PÓS Crédito
      expect(classificarModalidadeFinancas360('pos credito')).toEqual({
        chave: 'posCred',
        label: 'PÓS Crédito',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('POS CREDITO', 'Pos Credito', '')).toEqual({
        chave: 'posCred',
        label: 'PÓS Crédito',
        naoMapeada: false,
      })

      // 10. pos cred parc2x, parc3x, parc4x = PÓS Créd Parc
      expect(classificarModalidadeFinancas360('pos cred parc2x')).toEqual({
        chave: 'posCredParc',
        label: 'PÓS Créd Parc',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('pos cred parc3x')).toEqual({
        chave: 'posCredParc',
        label: 'PÓS Créd Parc',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('pos cred parc4x')).toEqual({
        chave: 'posCredParc',
        label: 'PÓS Créd Parc',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('POS CREDITO', 'Pos Credito', '3x')).toEqual({
        chave: 'posCredParc',
        label: 'PÓS Créd Parc',
        naoMapeada: false,
      })
      // POS Crédito com rotativo ou 1x é PÓS Crédito (à vista)
      expect(classificarModalidadeFinancas360('POS CREDITO', 'Pos Credito', 'Rotativo')).toEqual({
        chave: 'posCred',
        label: 'PÓS Crédito',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('pos cred rotativo')).toEqual({
        chave: 'posCred',
        label: 'PÓS Crédito',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('pos cred', '', '1x')).toEqual({
        chave: 'posCred',
        label: 'PÓS Crédito',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('pos cred', '', '1')).toEqual({
        chave: 'posCred',
        label: 'PÓS Crédito',
        naoMapeada: false,
      })

      // 11. ifood = IFOOD
      expect(classificarModalidadeFinancas360('ifood')).toEqual({
        chave: 'ifood',
        label: 'IFOOD',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('IFOOD', '', '')).toEqual({
        chave: 'ifood',
        label: 'IFOOD',
        naoMapeada: false,
      })

      // 12. ecommerce = E-commerce
      expect(classificarModalidadeFinancas360('ecommerce')).toEqual({
        chave: 'ecommerce',
        label: 'E-commerce',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('E-COMMERCE', '', '')).toEqual({
        chave: 'ecommerce',
        label: 'E-commerce',
        naoMapeada: false,
      })

      // 13. mazza = Mazza (revenda — soma no faturamento/meta)
      expect(classificarModalidadeFinancas360('mazza')).toEqual({
        chave: 'mazzaDinheiro',
        label: 'Mazza',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('Mazza Revenda', '', '')).toEqual({
        chave: 'mazzaDinheiro',
        label: 'Mazza',
        naoMapeada: false,
      })

      // 14. boleto = Boleto
      expect(classificarModalidadeFinancas360('boleto')).toEqual({
        chave: 'boleto',
        label: 'Boleto',
        naoMapeada: false,
      })
      expect(classificarModalidadeFinancas360('BOLETO BANCARIO', '', '')).toEqual({
        chave: 'boleto',
        label: 'Boleto',
        naoMapeada: false,
      })

      // Modalidade desconhecida deve ser sinalizada como não mapeada
      const desconhecida = classificarModalidadeFinancas360('CRIPTO', 'BITCOIN', '1x')
      expect(desconhecida.naoMapeada).toBe(true)
      expect(desconhecida.chave).toBe('outros')
      expect(desconhecida.label).toContain('Não mapeado')
    })
  })

  describe('parseDataHoraFinancas360', () => {
    it('deve extrair data e hora corretamente de string DD/MM/AAAA HH:mm:ss', () => {
      const res = parseDataHoraFinancas360('01/09/2026 10:34:00')
      expect(res).toEqual({ dataIso: '2026-09-01', hora: '10:34:00' })
    })

    it('deve lidar com formato YYYY-MM-DD HH:mm:ss', () => {
      const res = parseDataHoraFinancas360('2026-09-30 22:15:00')
      expect(res).toEqual({ dataIso: '2026-09-30', hora: '22:15:00' })
    })
  })

  describe('parseFinancas360Workbook', () => {
    it('deve processar planilha transacional multi-dia preservando centavos BR ("1.234,56") e taxas por bandeira', () => {
      const headerRow = [
        'Cód Loja',
        'Nome Loja',
        'Cód Venda',
        'PDV',
        'Data Venda',
        'Valor Venda',
        'Tipo Recebimento',
        'Subtipo Recebimento',
        'Parcelamento Recebimento',
        'NSU',
        'Taxa',
        'Bandeira',
      ]

      const linhas = [
        headerRow,
        // Dia 01/09/2026 com valores texto BR "1.234,56"
        [
          '3978',
          'SP TAUBATE SH',
          '101',
          '01',
          '01/09/2026 09:00:00',
          '1.234,56',
          'cartao debito',
          '',
          '',
          '111',
          '24,69',
          'Mastercard Debito',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '102',
          '02',
          '01/09/2026 10:00:00',
          '2.345,67',
          'cartao cred tef 1x',
          '',
          '',
          '112',
          '70,37',
          'Visa Credito',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '103',
          '03',
          '01/09/2026 11:00:00',
          '500,50',
          'cartão credito parc.2x',
          '',
          '',
          '113',
          '20,00',
          'Elo Credito',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '104',
          '01',
          '01/09/2026 12:00:00',
          '150,25',
          'dinheiro',
          '',
          '',
          '',
          '0',
          '',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '105',
          '02',
          '01/09/2026 13:00:00',
          '80,00',
          'pix',
          '',
          '',
          'PIX1',
          '0,80',
          'PIX',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '106',
          '03',
          '01/09/2026 14:00:00',
          '40,00',
          'ifood',
          '',
          '',
          'IF1',
          '4,80',
          'iFood',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '107',
          '01',
          '01/09/2026 15:00:00',
          '300,00',
          'mazza',
          '',
          '',
          'MZ1',
          '0',
          '',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '108',
          '02',
          '01/09/2026 16:00:00',
          '200,00',
          'boleto',
          '',
          '',
          'BOL1',
          '2,50',
          'Boleto Santander',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '109',
          '05',
          '01/09/2026 17:00:00',
          '120,00',
          'ecommerce',
          '',
          '',
          'EC1',
          '3,60',
          'Site Cacau',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '110',
          '01',
          '01/09/2026 18:00:00',
          '95,00',
          'pos cred parc3x',
          '',
          '',
          'POS1',
          '4,00',
          'Cielo POS',
        ],
      ]

      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Finanças 360')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const res = parseFinancas360Workbook(buffer, 'financas_360_teste.xlsx')

      expect(res.sucesso).toBe(true)
      expect(res.codLojaIdentificado).toBe('3978')
      expect(res.nomeLojaIdentificado).toBe('SP TAUBATE SH')
      expect(res.lojaSugeridaCodigo).toBe('Loja 01')
      expect(res.dias).toHaveLength(1)

      const d1 = res.dias[0]
      expect(d1.dataIso).toBe('2026-09-01')
      // Verifica se preservou exatamente os centavos das strings BR
      expect(d1.valoresPorChave.cartaoDebTef).toBe(1234.56)
      expect(d1.valoresPorChave.cartaoCred1x).toBe(2345.67)
      expect(d1.valoresPorChave.cartaoCredParc).toBe(500.5)
      expect(d1.valoresPorChave.dinheiro).toBe(150.25)
      expect(d1.valoresPorChave.pixTef).toBe(80)
      expect(d1.valoresPorChave.ifood).toBe(40)
      expect(d1.valoresPorChave.mazzaDinheiro).toBe(300)
      expect(d1.valoresPorChave.boleto).toBe(200)
      expect(d1.valoresPorChave.ecommerce).toBe(120)
      expect(d1.valoresPorChave.posCredParc).toBe(95)

      // Soma total do dia: 1234.56 + 2345.67 + 500.5 + 150.25 + 80 + 40 + 300 + 200 + 120 + 95 = 5065.98
      expect(d1.totalDia).toBe(5065.98)

      // Taxas por bandeira
      expect(d1.taxasPorBandeira['Mastercard Debito']).toBe(24.69)
      expect(d1.taxasPorBandeira['Visa Credito']).toBe(70.37)
      expect(d1.totalTaxasDia).toBeGreaterThan(120)
      expect(res.totalTaxasConsolidado).toBe(d1.totalTaxasDia)
    })

    it('deve validar o caso de teste exato do usuário: Créd TEF Parc 409,73 e Créd TEF 1x 3.129,38', () => {
      // Simulação do conjunto de vendas onde o rotativo (3.129,38) compõe Créd TEF 1x
      // e o parcelado real (2x..12x) compõe Créd TEF Parc (409,73)
      const headerRow = [
        'Cód Loja',
        'Nome Loja',
        'Cód Venda',
        'PDV',
        'Data Venda',
        'Valor Venda',
        'Tipo Recebimento',
        'Subtipo Recebimento',
        'Parcelamento Recebimento',
        'NSU',
      ]

      const linhas = [
        headerRow,
        // Rotativo / 1x totalizando 3.129,38
        [
          '3978',
          'SP TAUBATE SH',
          'V01',
          '02',
          '15/09/2026 10:00:00',
          '2000,00',
          'CARTAO CREDITO',
          'TEF Credito',
          'Rotativo',
          'N01',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          'V02',
          '02',
          '15/09/2026 11:00:00',
          '1129,38',
          'CARTAO CREDITO',
          'TEF Credito',
          'Rotativo',
          'N02',
        ],
        // Parcelado totalizando 409,73
        [
          '3978',
          'SP TAUBATE SH',
          'V03',
          '03',
          '15/09/2026 12:00:00',
          '200,00',
          'CARTAO CREDITO',
          'TEF Credito',
          'parc.2x',
          'N03',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          'V04',
          '03',
          '15/09/2026 13:00:00',
          '209,73',
          'CARTAO CREDITO',
          'TEF Credito',
          'parc.3x',
          'N04',
        ],
      ]

      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Finanças 360')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const res = parseFinancas360Workbook(buffer, 'financas_360_caso_usuario.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.dias).toHaveLength(1)

      const dia = res.dias[0]
      expect(dia.valoresPorChave.cartaoCredParc).toBe(409.73)
      expect(dia.valoresPorChave.cartaoCred1x).toBe(3129.38)

      // Conversão para Fechamento e Matriz
      const mrObj = converterFinancas360ParaMasterRetail(dia)
      const mockFechamentoDb = {
        total_dia: mrObj.totalFaturamentoGeral,
        total_dinheiro: mrObj.totalDinheiro,
        total_cartao: mrObj.totalCartao,
        detalhes_conciliacao: {
          recebimentos: mrObj.recebimentos,
        },
      }
      const valoresMatriz = extrairFechamentoValores(mockFechamentoDb)
      expect(valoresMatriz.cartaoCredParc).toBe(409.73)
      expect(valoresMatriz.cartaoCred1x).toBe(3129.38)
    })

    it('deve converter para fechamento alimentando com precisão a linha FECHAMENTO da matriz', () => {
      const headerRow = [
        'Cód Loja',
        'Nome Loja',
        'Cód Venda',
        'PDV',
        'Data Venda',
        'Valor Venda',
        'Tipo Recebimento',
        'Subtipo Recebimento',
        'Parcelamento Recebimento',
        'NSU',
      ]

      const linhas = [
        headerRow,
        [
          '3978',
          'SP TAUBATE SH',
          '1',
          '01',
          '01/09/2026 10:00:00',
          '150,00',
          'dinheiro',
          '',
          '',
          '',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '2',
          '01',
          '01/09/2026 11:00:00',
          '200,00',
          'cartao cred tef 1x',
          '',
          '',
          '1',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '3',
          '01',
          '01/09/2026 12:00:00',
          '350,00',
          'cartão credito parc.3x',
          '',
          '',
          '2',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '4',
          '01',
          '01/09/2026 13:00:00',
          '180,00',
          'cartao debito',
          '',
          '',
          '3',
        ],
        ['3978', 'SP TAUBATE SH', '5', '01', '01/09/2026 14:00:00', '90,00', 'pix', '', '', '4'],
        ['3978', 'SP TAUBATE SH', '6', '01', '01/09/2026 15:00:00', '30,00', 'ifood', '', '', '5'],
        ['3978', 'SP TAUBATE SH', '7', '01', '01/09/2026 16:00:00', '500,00', 'mazza', '', '', '6'],
        [
          '3978',
          'SP TAUBATE SH',
          '8',
          '01',
          '01/09/2026 17:00:00',
          '120,00',
          'ecommerce',
          '',
          '',
          '7',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '9',
          '01',
          '01/09/2026 18:00:00',
          '70,00',
          'pos debito',
          '',
          '',
          '8',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '10',
          '01',
          '01/09/2026 19:00:00',
          '60,00',
          'pos credito',
          '',
          '',
          '9',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '11',
          '01',
          '01/09/2026 20:00:00',
          '80,00',
          'pos cred parc2x',
          '',
          '',
          '10',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '12',
          '01',
          '01/09/2026 21:00:00',
          '45,00',
          'cartao alimentação',
          '',
          '',
          '11',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '13',
          '01',
          '01/09/2026 22:00:00',
          '25,00',
          'pix pos',
          '',
          '',
          '12',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '14',
          '01',
          '01/09/2026 23:00:00',
          '100,00',
          'boleto',
          '',
          '',
          '13',
        ],
      ]

      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Dados')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const parsed = parseFinancas360Workbook(buffer, 'financas_14_modalidades.xlsx')
      expect(parsed.sucesso).toBe(true)
      expect(parsed.modalidadesNaoMapeadasUnicas).toHaveLength(0)

      const dia0 = parsed.dias[0]
      const mrObj = converterFinancas360ParaMasterRetail(dia0, 200)

      // Simula o registro gravado em 'fechamentos'
      const mockFechamentoDb = {
        total_dia: mrObj.totalFaturamentoGeral,
        total_dinheiro: mrObj.totalDinheiro,
        total_cartao: mrObj.totalCartao,
        total_pix: mrObj.totalPix,
        total_ifood: mrObj.totalIfood,
        total_ecommerce: mrObj.totalEcommerce,
        total_mazza: mrObj.totalMazza,
        total_mazza_dinheiro: dia0.valoresPorChave.mazzaDinheiro,
        total_mazza_boleto: dia0.valoresPorChave.boleto,
        detalhes_conciliacao: {
          recebimentos: mrObj.recebimentos,
        },
      }

      // Chama a extração oficial da matriz de conciliação
      const valoresMatriz = extrairFechamentoValores(mockFechamentoDb)

      expect(valoresMatriz.dinheiro).toBe(150)
      expect(valoresMatriz.cartaoCred1x).toBe(200)
      expect(valoresMatriz.cartaoCredParc).toBe(350)
      expect(valoresMatriz.cartaoDebTef).toBe(180)
      expect(valoresMatriz.pixTef).toBe(90)
      expect(valoresMatriz.pixPos).toBe(25)
      expect(valoresMatriz.alimentacaoTef).toBe(45)
      expect(valoresMatriz.posDeb).toBe(70)
      expect(valoresMatriz.posCred).toBe(60)
      expect(valoresMatriz.posCredParc).toBe(80)
      expect(valoresMatriz.ifood).toBe(30)
      expect(valoresMatriz.ecommerce).toBe(120)
      expect(valoresMatriz.mazzaDinheiro).toBe(500)
      expect(valoresMatriz.boleto).toBe(100)

      // Total dia: 150+200+350+180+90+25+45+70+60+80+30+120+500+100 = 2000
      expect(valoresMatriz.totalDia).toBe(2000)
    })

    it('persiste em conciliacao_lancamentos e NUNCA sobrescreve fechamentos da loja', async () => {
      const mockDia = {
        dataIso: '2026-09-01',
        codLoja: '3978',
        nomeLoja: 'SP TAUBATE SH',
        totalDia: 2000,
        quantidadeTransacoes: 14,
        pdvs: ['01'],
        modalidades: [],
        valoresPorChave: {
          dinheiro: 150,
          cartaoCred1x: 200,
          cartaoCredParc: 350,
          cartaoDebTef: 180,
          pixTef: 90,
          pixPos: 25,
          alimentacaoTef: 45,
          posDeb: 70,
          posCred: 60,
          posCredParc: 80,
          ifood: 30,
          ecommerce: 120,
          mazzaDinheiro: 500,
          boleto: 100,
          outros: 0,
        },
        taxasPorBandeira: { VISA: 12.5 },
        totalTaxasDia: 12.5,
        transacoes: [],
        modalidadesNaoMapeadas: [],
      }

      const getFullListConcMock = vi.fn().mockResolvedValue([])
      const createConcMock = vi.fn().mockResolvedValue({ id: 'rec_conc_1' })
      const updateConcMock = vi.fn().mockResolvedValue({ id: 'rec_conc_1' })

      const fechamentosCollectionMock = {
        getFullList: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      }

      const origCollection = pb.collection
      pb.collection = vi.fn((colName: string) => {
        if (colName === 'conciliacao_lancamentos') {
          return {
            getFullList: getFullListConcMock,
            create: createConcMock,
            update: updateConcMock,
          } as any
        }
        if (colName === 'fechamentos') {
          return fechamentosCollectionMock as any
        }
        return origCollection.call(pb, colName)
      }) as any

      try {
        const resultado = await salvarFechamentosFinancas360Lote(
          'loja_l01',
          [mockDia as any],
          'teste_360.xlsx',
          'user_123',
        )

        expect(resultado.gravados).toBe(1)
        expect(resultado.erros).toHaveLength(0)

        // Verificações cruciais:
        // 1) A coleção fechamentos NÃO pode ter sido chamada (nem create nem update)
        expect(fechamentosCollectionMock.create).not.toHaveBeenCalled()
        expect(fechamentosCollectionMock.update).not.toHaveBeenCalled()

        // 2) A coleção conciliacao_lancamentos recebeu o payload com as modalidades e chave_dedup
        expect(createConcMock).toHaveBeenCalledTimes(1)
        const payloadEnviado = createConcMock.mock.calls[0][0]
        expect(payloadEnviado.loja_id).toBe('loja_l01')
        expect(payloadEnviado.chave_dedup).toBe('loja_l01_2026-09-01')
        expect(payloadEnviado.ultima_fonte_importada).toBe('financas_360')
        expect(payloadEnviado.valores.dinheiro).toBe(150)
        expect(payloadEnviado.valores.cartaoCred1x).toBe(200)
        expect(payloadEnviado.valores.totalDia).toBe(2000)
        expect(payloadEnviado.taxas_operadoras.financas_360.totalTaxas).toBe(12.5)
      } finally {
        pb.collection = origCollection
      }
    })
  })
})
