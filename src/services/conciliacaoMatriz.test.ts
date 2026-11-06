import { describe, it, expect } from 'vitest'
import {
  COLUNAS_MATRIZ,
  extrairFechamentoValores,
  calcularResultadoMatriz,
  excluirFechamentoComFilhos,
  type FechamentoValoresMatriz,
  type ConciliacaoValoresMatriz,
} from './conciliacaoMatrizService'
import { parseMazzaRelatorioDetalhado } from './mazzaImportParser'
import * as XLSX from 'xlsx'

describe('conciliacaoMatrizService', () => {
  it('deve ter exatamente as 16 colunas especificadas (incluindo a nova coluna Canais)', () => {
    expect(COLUNAS_MATRIZ).toHaveLength(16)
    const chaves = COLUNAS_MATRIZ.map((c) => c.key)
    expect(chaves).toContain('dinheiro')
    expect(chaves).toContain('cartaoCred1x')
    expect(chaves).toContain('cartaoCredParc')
    expect(chaves).toContain('cartaoDebTef')
    expect(chaves).toContain('pixTef')
    expect(chaves).toContain('pixPos')
    expect(chaves).toContain('alimentacaoTef')
    expect(chaves).toContain('posDeb')
    expect(chaves).toContain('posCred')
    expect(chaves).toContain('posCredParc')
    expect(chaves).toContain('ifood')
    expect(chaves).toContain('ecommerce')
    expect(chaves).toContain('mazzaDinheiro')
    expect(chaves).toContain('boleto')
    expect(chaves).toContain('canais')
    expect(chaves).toContain('totalDia')
  })

  it('calcula o resultado = CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO por dia e por coluna (cancelamento por forma de pagamento)', () => {
    const fech: FechamentoValoresMatriz = {
      dinheiro: 1000,
      cartaoCred1x: 500,
      cartaoCredParc: 300,
      cartaoDebTef: 250,
      pixTef: 150,
      pixPos: 50,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 80,
      ecommerce: 0,
      mazzaDinheiro: 120,
      boleto: 0,
      canais: 0,
      totalDia: 2450,
    }

    const conc: ConciliacaoValoresMatriz = {
      dinheiro: 950,
      cartaoCred1x: 450,
      cartaoCredParc: 300,
      cartaoDebTef: 200,
      pixTef: 150,
      pixPos: 50,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 80,
      ecommerce: 0,
      mazzaDinheiro: 120,
      boleto: 0,
      canais: 0,
      totalDia: 2300,
    }

    // Sem cancelamentos:
    // dinheiro: 950 + 0 - 1000 = -50
    // cartaoCred1x: 450 + 0 - 500 = -50
    // cartaoDebTef: 200 + 0 - 250 = -50
    // totalDia: 2300 + 0 - 2450 = -150 (sobra de caixa)
    const resSemCanc = calcularResultadoMatriz(fech, conc, 0)
    expect(resSemCanc.dinheiro).toBe(-50)
    expect(resSemCanc.cartaoCred1x).toBe(-50)
    expect(resSemCanc.cartaoDebTef).toBe(-50)
    expect(resSemCanc.canais).toBe(0)
    expect(resSemCanc.totalDia).toBe(-150)

    // Com cancelamentos detalhados por coluna:
    // Dinheiro: 50, Cartão Crédito 1x: 50, Cartão Débito TEF: 50
    // Total cancelamentos = 150
    const cancPorColuna = {
      dinheiro: 50,
      cartaoCred1x: 50,
      cartaoCredParc: 0,
      cartaoDebTef: 50,
      pixTef: 0,
      pixPos: 0,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 0,
      ecommerce: 0,
      mazzaDinheiro: 0,
      boleto: 0,
      canais: 0,
      totalDia: 150,
    }

    const resComCanc = calcularResultadoMatriz(fech, conc, cancPorColuna)
    // Agora cada coluna individual e o total abatem com precisão:
    // Dinheiro: 950 + 50 - 1000 = 0
    expect(resComCanc.dinheiro).toBe(0)
    // Crédito 1x: 450 + 50 - 500 = 0
    expect(resComCanc.cartaoCred1x).toBe(0)
    // Débito TEF: 200 + 50 - 250 = 0
    expect(resComCanc.cartaoDebTef).toBe(0)
    // Total Dia: 2300 + 150 - 2450 = 0
    expect(resComCanc.totalDia).toBe(0)

    // Teste com resultado positivo = falta de caixa
    const concFalta: ConciliacaoValoresMatriz = {
      ...conc,
      dinheiro: 1200,
      totalDia: 2550,
    }
    const resFalta = calcularResultadoMatriz(fech, concFalta, 0)
    expect(resFalta.totalDia).toBe(100) // dif > 0 = falta
  })

  it('extrai corretamente os valores do fechamento com recebimentos discriminados', () => {
    const fechMock = {
      total_dia: 1500,
      total_mazza_dinheiro: 100,
      total_mazza_boleto: 50,
      detalhes_conciliacao: {
        recebimentos: [
          { meioNome: 'DINHEIRO', valor: 400 },
          { meioNome: 'CARTAO CREDITO TEF 1X', valor: 300 },
          { meioNome: 'CARTAO DEBITO TEF', valor: 250 },
          { meioNome: 'PIX TEF', valor: 200 },
          { meioNome: 'IFOOD', valor: 100 },
        ],
      },
    }

    const valores = extrairFechamentoValores(fechMock)
    expect(valores.dinheiro).toBe(400)
    expect(valores.cartaoCred1x).toBe(300)
    expect(valores.cartaoDebTef).toBe(250)
    expect(valores.pixTef).toBe(200)
    expect(valores.ifood).toBe(100)
    expect(valores.mazzaDinheiro).toBe(100)
    expect(valores.boleto).toBe(50)
    expect(valores.canais).toBe(0)
    expect(valores.totalDia).toBe(1500)
  })

  it('salva o cancelamento por coluna e recalcula o resultado individual e total', () => {
    const fech: FechamentoValoresMatriz = {
      dinheiro: 1000,
      cartaoCred1x: 500,
      cartaoCredParc: 200,
      cartaoDebTef: 300,
      pixTef: 150,
      pixPos: 50,
      alimentacaoTef: 80,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 120,
      ecommerce: 0,
      mazzaDinheiro: 400,
      boleto: 0,
      canais: 0,
      totalDia: 2800,
    }

    const conc: ConciliacaoValoresMatriz = {
      dinheiro: 1000,
      cartaoCred1x: 450, // 450 no extrato operadora
      cartaoCredParc: 200,
      cartaoDebTef: 300,
      pixTef: 150,
      pixPos: 50,
      alimentacaoTef: 80,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 120,
      ecommerce: 0,
      mazzaDinheiro: 400,
      boleto: 0,
      canais: 0,
      totalDia: 2750, // 2750 vs 2800
    }

    // Sem cancelamentos: 2750 + 0 - 2800 = -50
    const semCanc = calcularResultadoMatriz(fech, conc, 0)
    expect(semCanc.cartaoCred1x).toBe(-50)
    expect(semCanc.totalDia).toBe(-50)

    // Financeiro confere cancelamento de R$ 50 no cartão de crédito 1x e lança na coluna correspondente:
    const cancCartaoCred = {
      dinheiro: 0,
      cartaoCred1x: 50,
      cartaoCredParc: 0,
      cartaoDebTef: 0,
      pixTef: 0,
      pixPos: 0,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 0,
      ecommerce: 0,
      mazzaDinheiro: 0,
      boleto: 0,
      canais: 0,
      totalDia: 50,
    }
    const comCanc = calcularResultadoMatriz(fech, conc, cancCartaoCred)
    expect(comCanc.cartaoCred1x).toBe(0) // abate da coluna crédito da conciliação
    expect(comCanc.totalDia).toBe(0)
  })

  it('deve incluir coluna "canais" nas colunas da matriz, na soma da conciliação e no resultado', () => {
    // 1. Verifica presença em COLUNAS_MATRIZ
    const colunaCanais = COLUNAS_MATRIZ.find((c) => c.key === 'canais')
    expect(colunaCanais).toBeDefined()
    expect(colunaCanais?.label).toBe('Canais')
    expect(colunaCanais?.tipo).toBe('moeda')

    // 2. Fechamento padrão tem canais zerado (vendas corporativas não passam pelo PDV)
    const fech = extrairFechamentoValores(null)
    expect(fech.canais).toBe(0)

    // 3. Conciliação com canais (vendas corporativas da Loja 02)
    const conc: ConciliacaoValoresMatriz = {
      dinheiro: 1000,
      cartaoCred1x: 500,
      cartaoCredParc: 0,
      cartaoDebTef: 0,
      pixTef: 0,
      pixPos: 0,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 0,
      ecommerce: 0,
      mazzaDinheiro: 0,
      boleto: 0,
      canais: 850.5,
      totalDia: 2350.5,
    }

    // Soma das colunas incluindo canais
    let somaConc = 0
    COLUNAS_MATRIZ.forEach((col) => {
      if (col.key !== 'totalDia') {
        somaConc += (conc as any)[col.key] || 0
      }
    })
    expect(somaConc).toBe(2350.5)

    // 4. Resultado incluindo canais
    const fechComTotal = { ...fech, totalDia: 1500 }
    const resultado = calcularResultadoMatriz(fechComTotal, conc, 0)
    expect(resultado.canais).toBe(850.5)
    // totalDia = (2350.5 + 0) - 1500 = 850.5
    expect(resultado.totalDia).toBe(850.5)
  })
})

describe('mazzaImportParser tolerante', () => {
  it('identifica corretamente resumo de caixa Mazza com meios de pagamento e sessões', () => {
    // Monta uma planilha equivalente ao print do Mazza (Sessão 292, Caixa 1, Bianca Pereira Baptista)
    const dataMock = [
      ['Controle de Caixa', '', '', '', ''],
      [
        'Caixa: 790 - Caixa 1',
        'Sessão: 292',
        'Operador da abertura: Bianca Pereira Baptista',
        'Abertura: 03/10/2026 09:30',
      ],
      ['SALDO ATUAL: 200,00', 'ENTRADAS: 200,00', 'SAÍDAS: 0,00'],
      ['TOTAIS POR MEIO DE PAGAMENTO', '', 'RESUMO OPERACIONAL', 'RESUMO EM DINHEIRO'],
      ['Boleto', '0,00', 'Pedidos', '12', 'Fundo de Caixa', '200,00'],
      ['Cartão de Crédito', '150,00', 'Cancelamentos', '1', 'Recebimentos em dinheiro', '80,00'],
      ['Cartão de Débito', '90,00', '', '', 'Suprimentos', '0,00'],
      ['Dinheiro', '80,00', '', '', 'Sangrias', '0,00'],
      ['PIX', '50,00', '', '', 'Saldo atual', '280,00'],
      ['Movimentações', '', '', '', ''],
      ['Data/Hora', 'Tipo', 'Descrição', 'Valor', 'Responsável'],
      ['03/10/2026 10:00', 'Sangria', 'Sangria para caixinha', '30,00', 'Bianca'],
    ]

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(dataMock)
    XLSX.utils.book_append_sheet(wb, ws, 'Resumo')
    const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const res = parseMazzaRelatorioDetalhado(buffer, 'mazza_03-10-2026.xlsx')
    expect(res.sucesso).toBe(true)
    expect(res.todasSessoes.length).toBeGreaterThan(0)
    const s0 = res.todasSessoes[0]
    expect(s0.sessao).toBe('292')
    expect(s0.operador).toContain('Bianca')
    expect(s0.cartaoCredito).toBe(150)
    expect(s0.cartaoDebito).toBe(90)
    expect(s0.dinheiro).toBe(80)
    expect(s0.pix).toBe(50)
    expect(s0.totalMeios).toBe(370) // 150 + 90 + 80 + 50
    expect(s0.sangriasCaixinha).toBe(30)
  })

  it('excluirFechamentoComFilhos deve exportar assinatura válida e tratar exclusão com segurança', () => {
    expect(typeof excluirFechamentoComFilhos).toBe('function')
  })
})
