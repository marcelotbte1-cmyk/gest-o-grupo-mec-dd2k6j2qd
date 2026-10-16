import { describe, it, expect } from 'vitest'
import { gerarParcelasAutomaticas, somarDataVencimento } from './despesas'

describe('Parcelamento de Despesas e Fornecedores', () => {
  it('deve gerar 1 parcela à vista sem alteração de valor', () => {
    const parcelas = gerarParcelasAutomaticas({
      valorTotal: 100,
      qtdParcelas: 1,
      dataPrimeiroVencimento: '2025-05-10',
      periodicidade: 'mensal',
    })

    expect(parcelas).toHaveLength(1)
    expect(parcelas[0].numero).toBe(1)
    expect(parcelas[0].totalParcelas).toBe(1)
    expect(parcelas[0].identificador).toBe('1/1')
    expect(parcelas[0].valor).toBe(100)
    expect(parcelas[0].dataVencimento).toBe('2025-05-10')
    expect(parcelas[0].status).toBe('Pendente')
  })

  it('deve dividir R$ 100 em 3 parcelas ajustando o centavo na última parcela', () => {
    // 100 / 3 = 33.3333... => 33.33 + 33.33 + 33.34 = 100.00
    const parcelas = gerarParcelasAutomaticas({
      valorTotal: 100,
      qtdParcelas: 3,
      dataPrimeiroVencimento: '2025-01-15',
      periodicidade: 'mensal',
    })

    expect(parcelas).toHaveLength(3)
    expect(parcelas[0].valor).toBe(33.33)
    expect(parcelas[0].identificador).toBe('1/3')
    expect(parcelas[0].dataVencimento).toBe('2025-01-15')

    expect(parcelas[1].valor).toBe(33.33)
    expect(parcelas[1].identificador).toBe('2/3')
    expect(parcelas[1].dataVencimento).toBe('2025-02-15')

    expect(parcelas[2].valor).toBe(33.34)
    expect(parcelas[2].identificador).toBe('3/3')
    expect(parcelas[2].dataVencimento).toBe('2025-03-15')

    const soma = parcelas.reduce((acc, p) => acc + p.valor, 0)
    expect(Math.round(soma * 100) / 100).toBe(100.0)
  })

  it('deve dividir em 5 parcelas com periodicidade personalizada em dias', () => {
    const parcelas = gerarParcelasAutomaticas({
      valorTotal: 500,
      qtdParcelas: 5,
      dataPrimeiroVencimento: '2025-01-01',
      periodicidade: 'personalizado_dias',
      intervaloDias: 15,
    })

    expect(parcelas).toHaveLength(5)
    expect(parcelas[0].valor).toBe(100)
    expect(parcelas[0].dataVencimento).toBe('2025-01-01')
    expect(parcelas[1].dataVencimento).toBe('2025-01-16')
    expect(parcelas[2].dataVencimento).toBe('2025-01-31')
  })

  it('deve limitar a quantidade de parcelas entre 1 e 5', () => {
    const parcelasAcima = gerarParcelasAutomaticas({
      valorTotal: 600,
      qtdParcelas: 10,
      dataPrimeiroVencimento: '2025-02-01',
      periodicidade: 'mensal',
    })
    expect(parcelasAcima).toHaveLength(5)

    const parcelasAbaixo = gerarParcelasAutomaticas({
      valorTotal: 600,
      qtdParcelas: 0,
      dataPrimeiroVencimento: '2025-02-01',
      periodicidade: 'mensal',
    })
    expect(parcelasAbaixo).toHaveLength(1)
  })

  it('deve tratar virada de mês com dias 31 em meses de 30 ou 28 dias', () => {
    // 31 de janeiro somado de 1 mês deve cair em 28 de fevereiro (em ano não bissexto 2025)
    const vencFev = somarDataVencimento('2025-01-31', 1, 'mensal')
    expect(vencFev).toBe('2025-02-28')

    // 31 de janeiro somado de 3 meses deve cair em 30 de abril
    const vencAbr = somarDataVencimento('2025-01-31', 3, 'mensal')
    expect(vencAbr).toBe('2025-04-30')
  })
})
