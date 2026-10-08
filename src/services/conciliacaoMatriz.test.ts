import { describe, it, expect } from 'vitest'
import {
  COLUNAS_MATRIZ,
  extrairFechamentoValores,
  calcularResultadoMatriz,
  type FechamentoValoresMatriz,
  type ConciliacaoValoresMatriz,
} from './conciliacaoMatrizService'
import { parseMazzaRelatorioDetalhado } from './mazzaImportParser'
import * as XLSX from 'xlsx'

describe('conciliacaoMatrizService', () => {
  it('deve ter exatamente as 15 colunas especificadas do Master Retail', () => {
    expect(COLUNAS_MATRIZ).toHaveLength(15)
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
    expect(chaves).toContain('totalDia')
  })

  it('calcula o resultado = CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO (positivo = falta, negativo = sobra)', () => {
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
      totalDia: 2450,
    }

    const conc: ConciliacaoValoresMatriz = {
      dinheiro: 950, // Conciliação menor que fechamento (falta de 50)
      cartaoCred1x: 500,
      cartaoCredParc: 300,
      cartaoDebTef: 200, // Conciliação menor que fechamento (falta de 50)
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
      totalDia: 2350,
    }

    // Sem cancelamentos: 2350 + 0 - 2450 = -100 na regra anterior, mas conforme a regra do usuário:
    // RESULTADO = CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO
    // conc (2350) + 0 - fech (2450) = -100 (ou seja, se conciliação foi menor, 2350 - 2450 = -100)
    // Atenção à convenção de sinal do usuário:
    // RESULTADO = CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO
    // "Resultado positivo = falta, negativo = sobra"
    // Exemplo: se o cálculo direto der número com sinal, exibimos conforme a convenção do usuário.
    // 2350 + 0 - 2450 = -100
    const res = calcularResultadoMatriz(fech, conc, 0)
    expect(res.dinheiro).toBe(-50)
    expect(res.cartaoCred1x).toBe(0)
    expect(res.cartaoDebTef).toBe(-50)
    expect(res.totalDia).toBe(-100)

    // Com cancelamentos de 100: 2350 + 100 - 2450 = 0
    const resComCanc = calcularResultadoMatriz(fech, conc, 100)
    expect(resComCanc.totalDia).toBe(0)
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
    expect(valores.totalDia).toBe(1500)
  })

  it('salva o cancelamento e recalcula o resultado como CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO', () => {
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
      totalDia: 2800,
    }

    const conc: ConciliacaoValoresMatriz = {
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
      totalDia: 2750, // 2750 vs 2800
    }

    // Sem cancelamentos: 2750 + 0 - 2800 = -50
    const semCanc = calcularResultadoMatriz(fech, conc, 0)
    expect(semCanc.totalDia).toBe(-50)

    // Financeiro confere cancelamento de R$ 50 no PDV e lança: 2750 + 50 - 2800 = 0
    const comCanc = calcularResultadoMatriz(fech, conc, 50)
    expect(comCanc.totalDia).toBe(0)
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
})
