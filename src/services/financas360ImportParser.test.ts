import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseFinancas360Workbook,
  classificarModalidadeFinancas360,
  parseDataHoraFinancas360,
  converterFinancas360ParaMasterRetail,
} from './financas360ImportParser'
import { extrairFechamentoValores } from './conciliacaoMatrizService'

describe('financas360ImportParser', () => {
  describe('classificarModalidadeFinancas360', () => {
    it('deve mapear corretamente cada uma das modalidades da matriz', () => {
      // CARTAO DEBITO -> Débito TEF
      expect(classificarModalidadeFinancas360('CARTAO DEBITO', 'TEF Debito', '')).toEqual({
        chave: 'cartaoDebTef',
        label: 'Débito TEF',
        naoMapeada: false,
      })

      // CARTAO CREDITO À vista -> Créd TEF 1x
      expect(classificarModalidadeFinancas360('CARTAO CREDITO', 'TEF Credito', 'À vista')).toEqual({
        chave: 'cartaoCred1x',
        label: 'Créd TEF 1x',
        naoMapeada: false,
      })

      // CARTAO CREDITO Rotativo / Parcelado -> Créd TEF Parc
      expect(classificarModalidadeFinancas360('CARTAO CREDITO', 'TEF Credito', 'Rotativo')).toEqual(
        {
          chave: 'cartaoCredParc',
          label: 'Créd TEF Parc',
          naoMapeada: false,
        },
      )

      // Dinheiro -> Dinheiro
      expect(classificarModalidadeFinancas360('Dinheiro', '', '')).toEqual({
        chave: 'dinheiro',
        label: 'Dinheiro',
        naoMapeada: false,
      })

      // PIX -> PIX TEF
      expect(classificarModalidadeFinancas360('PIX', '', '')).toEqual({
        chave: 'pixTef',
        label: 'PIX TEF',
        naoMapeada: false,
      })

      // PIX POS -> PIX POS
      expect(classificarModalidadeFinancas360('PIX POS', '', '')).toEqual({
        chave: 'pixPos',
        label: 'PIX POS',
        naoMapeada: false,
      })

      // CARTAO ALIMENT -> Alimentação TEF
      expect(classificarModalidadeFinancas360('CARTAO ALIMENT', 'TEF Refeicao', '')).toEqual({
        chave: 'alimentacaoTef',
        label: 'Alimentação TEF',
        naoMapeada: false,
      })

      // POS DEBITO -> POS Débito
      expect(classificarModalidadeFinancas360('POS DEBITO', 'Pos Debito', '')).toEqual({
        chave: 'posDeb',
        label: 'POS Débito',
        naoMapeada: false,
      })

      // POS CREDITO -> POS Créd
      expect(classificarModalidadeFinancas360('POS CREDITO', 'Pos Credito', '')).toEqual({
        chave: 'posCred',
        label: 'POS Créd',
        naoMapeada: false,
      })

      // iFood -> iFood
      expect(classificarModalidadeFinancas360('iFood', '', '')).toEqual({
        chave: 'ifood',
        label: 'iFood',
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
    it('deve processar planilha transacional multi-dia agrupando por dia e somando modalidades', () => {
      // Monta workbook simulando o layout descrito em ANALISE_FINANCAS360.md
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
        ['', '', '', '', '', '', '', '', '', ''], // linha 1 de título/vazia opcional
        headerRow, // linha 2
        // Dia 01/09/2026
        [
          '3978',
          'SP TAUBATE SH',
          '101',
          '01',
          '01/09/2026 09:00:00',
          '100,00',
          'CARTAO DEBITO',
          'TEF Debito',
          '',
          '111',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '102',
          '02',
          '01/09/2026 10:00:00',
          '200,00',
          'CARTAO CREDITO',
          'TEF Credito',
          'À vista',
          '112',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '103',
          '03',
          '01/09/2026 11:00:00',
          '300,00',
          'CARTAO CREDITO',
          'TEF Credito',
          'Rotativo',
          '113',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '104',
          '01',
          '01/09/2026 12:00:00',
          '50,00',
          'Dinheiro',
          '',
          '',
          '',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '105',
          '02',
          '01/09/2026 13:00:00',
          '80,00',
          'PIX',
          '',
          '',
          'PIX123',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '106',
          '03',
          '01/09/2026 14:00:00',
          '40,00',
          'iFood',
          '',
          '',
          'IF123',
        ],

        // Dia 02/09/2026
        [
          '3978',
          'SP TAUBATE SH',
          '201',
          '01',
          '02/09/2026 09:30:00',
          '150,00',
          'CARTAO DEBITO',
          'TEF Debito',
          '',
          '211',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '202',
          '02',
          '02/09/2026 11:30:00',
          '25,00',
          'PIX POS',
          'Pos Debito',
          '',
          '212',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '203',
          '05',
          '02/09/2026 15:00:00',
          '60,00',
          'CARTAO ALIMENT',
          'TEF Refeicao',
          '',
          '213',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '204',
          '01',
          '02/09/2026 17:00:00',
          '70,00',
          'POS DEBITO',
          'Pos Debito',
          '',
          '214',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '205',
          '02',
          '02/09/2026 18:00:00',
          '90,00',
          'POS CREDITO',
          'Pos Credito',
          '',
          '215',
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
      expect(res.lojaSugeridaCodigo).toBe('Loja 01') // Mapeado automaticamente para L01
      expect(res.dias).toHaveLength(2)
      expect(res.totalTransacoes).toBe(11)

      // Total dia 01/09: 100 + 200 + 300 + 50 + 80 + 40 = 770,00
      const d1 = res.dias.find((d) => d.dataIso === '2026-09-01')
      expect(d1).toBeDefined()
      expect(d1?.totalDia).toBe(770)
      expect(d1?.quantidadeTransacoes).toBe(6)
      expect(d1?.pdvs).toEqual(['01', '02', '03'])
      expect(d1?.valoresPorChave.cartaoDebTef).toBe(100)
      expect(d1?.valoresPorChave.cartaoCred1x).toBe(200)
      expect(d1?.valoresPorChave.cartaoCredParc).toBe(300)
      expect(d1?.valoresPorChave.dinheiro).toBe(50)
      expect(d1?.valoresPorChave.pixTef).toBe(80)
      expect(d1?.valoresPorChave.ifood).toBe(40)

      // Total dia 02/09: 150 + 25 + 60 + 70 + 90 = 395,00
      const d2 = res.dias.find((d) => d.dataIso === '2026-09-02')
      expect(d2).toBeDefined()
      expect(d2?.totalDia).toBe(395)
      expect(d2?.valoresPorChave.cartaoDebTef).toBe(150)
      expect(d2?.valoresPorChave.pixPos).toBe(25)
      expect(d2?.valoresPorChave.alimentacaoTef).toBe(60)
      expect(d2?.valoresPorChave.posDeb).toBe(70)
      expect(d2?.valoresPorChave.posCred).toBe(90)

      // Total Consolidado = 770 + 395 = 1165,00
      expect(res.totalConsolidado).toBe(1165)
    })

    it('deve converter para fechamento compatível com a matriz de conciliação (/fechamento-auditoria)', () => {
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
          '100,00',
          'Dinheiro',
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
          'CARTAO CREDITO',
          'TEF Credito',
          'À vista',
          '1',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '3',
          '01',
          '01/09/2026 12:00:00',
          '350,00',
          'CARTAO CREDITO',
          'TEF Credito',
          'Rotativo',
          '2',
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '4',
          '01',
          '01/09/2026 13:00:00',
          '180,00',
          'CARTAO DEBITO',
          'TEF Debito',
          '',
          '3',
        ],
        ['3978', 'SP TAUBATE SH', '5', '01', '01/09/2026 14:00:00', '90,00', 'PIX', '', '', '4'],
        ['3978', 'SP TAUBATE SH', '6', '01', '01/09/2026 15:00:00', '30,00', 'iFood', '', '', '5'],
      ]

      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Dados')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const parsed = parseFinancas360Workbook(buffer, 'financas_teste.xlsx')
      expect(parsed.sucesso).toBe(true)

      const dia0 = parsed.dias[0]
      const mrObj = converterFinancas360ParaMasterRetail(dia0, 200)

      // Simula o registro gravado em 'fechamentos'
      const mockFechamentoDb = {
        total_dia: mrObj.totalFaturamentoGeral,
        total_dinheiro: mrObj.totalDinheiro,
        total_cartao: mrObj.totalCartao,
        total_pix: mrObj.totalPix,
        total_ifood: mrObj.totalIfood,
        detalhes_conciliacao: {
          recebimentos: mrObj.recebimentos,
        },
      }

      // Chama a função da matriz de conciliação oficial!
      const valoresMatriz = extrairFechamentoValores(mockFechamentoDb)

      expect(valoresMatriz.dinheiro).toBe(100)
      expect(valoresMatriz.cartaoCred1x).toBe(200)
      expect(valoresMatriz.cartaoCredParc).toBe(350)
      expect(valoresMatriz.cartaoDebTef).toBe(180)
      expect(valoresMatriz.pixTef).toBe(90)
      expect(valoresMatriz.ifood).toBe(30)
      expect(valoresMatriz.totalDia).toBe(950) // 100+200+350+180+90+30
    })

    it('deve sinalizar modalidades não mapeadas sem descartá-las silenciosamente', () => {
      const linhas = [
        [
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
        ],
        [
          '3978',
          'SP TAUBATE SH',
          '1',
          '01',
          '01/09/2026 10:00:00',
          '100,00',
          'Dinheiro',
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
          '55,00',
          'MOEDA DESCONHECIDA',
          'EXTERNA',
          'X',
          '999',
        ],
      ]

      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Financas')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const res = parseFinancas360Workbook(buffer, 'desconhecido.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.modalidadesNaoMapeadasUnicas.length).toBeGreaterThan(0)
      expect(res.modalidadesNaoMapeadasUnicas[0]).toContain('MOEDA DESCONHECIDA')
      expect(res.dias[0].valoresPorChave.outros).toBe(55)
      expect(res.totalConsolidado).toBe(155)
    })
  })
})
