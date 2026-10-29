import { describe, it, expect } from 'vitest'
import {
  gerarParcelasAutomaticas,
  somarDataVencimento,
  calcularReprecificacaoParcelasPendentes,
  calcularDeltaDias,
  somarDiasISO,
} from './despesas'
import type { DespesaParcela } from '@/types'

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

  it('deve reprecificar parcela única pendente com o novo valor exato', () => {
    // Caso real: FGTS de 131,92 / 133,92 alterado para 141,42
    const parcelasPendentes: DespesaParcela[] = [
      {
        id: 'parc-1',
        lancamento_id: 'lanc-1',
        loja_id: 'lj-1',
        numero_parcela: 1,
        total_parcelas: 1,
        identificador_parcela: '1/1',
        valor: 131.92,
        data_vencimento: '2026-10-06',
        status: 'Pendente',
      },
    ]

    const reprec = calcularReprecificacaoParcelasPendentes(parcelasPendentes, 141.42)
    expect(reprec).toHaveLength(1)
    expect(reprec[0].id).toBe('parc-1')
    expect(reprec[0].valorNovo).toBe(141.42)
    expect(reprec[0].valorAnterior).toBe(131.92)
  })

  it('deve reprecificar múltiplas parcelas pendentes distribuindo igualmente com ajuste na última', () => {
    // 3 parcelas pendentes com novo total de 100,00 -> 33,33, 33,33 e 33,34
    const parcelasPendentes: DespesaParcela[] = [
      {
        id: 'p1',
        lancamento_id: 'l1',
        loja_id: 'lj-1',
        numero_parcela: 1,
        total_parcelas: 3,
        identificador_parcela: '1/3',
        valor: 30,
        data_vencimento: '2026-10-10',
        status: 'Pendente',
      },
      {
        id: 'p2',
        lancamento_id: 'l1',
        loja_id: 'lj-1',
        numero_parcela: 2,
        total_parcelas: 3,
        identificador_parcela: '2/3',
        valor: 30,
        data_vencimento: '2026-11-10',
        status: 'Pendente',
      },
      {
        id: 'p3',
        lancamento_id: 'l1',
        loja_id: 'lj-1',
        numero_parcela: 3,
        total_parcelas: 3,
        identificador_parcela: '3/3',
        valor: 30,
        data_vencimento: '2026-12-10',
        status: 'Pendente',
      },
    ]

    const reprec = calcularReprecificacaoParcelasPendentes(parcelasPendentes, 100)
    expect(reprec).toHaveLength(3)
    expect(reprec[0].valorNovo).toBe(33.33)
    expect(reprec[1].valorNovo).toBe(33.33)
    expect(reprec[2].valorNovo).toBe(33.34)
    const soma = reprec.reduce((acc, r) => acc + r.valorNovo, 0)
    expect(Math.round(soma * 100) / 100).toBe(100.0)
  })

  it('deve retornar array vazio se não houver parcelas pendentes', () => {
    const reprec = calcularReprecificacaoParcelasPendentes([], 500)
    expect(reprec).toEqual([])
  })

  it('deve calcular deltaDias corretamente entre datas de meses diferentes (ex: novembro antecipado para outubro)', () => {
    // Caso de uso aceitação: lançamento em novembro (2026-11-20) antecipado para outubro (2026-10-20)
    const delta = calcularDeltaDias('2026-10-20', '2026-11-20')
    expect(delta).toBe(-31)

    // Deslocando o vencimento de uma parcela de 2026-11-20 em -31 dias -> 2026-10-20
    const novoVenc = somarDiasISO('2026-11-20', delta)
    expect(novoVenc).toBe('2026-10-20')
  })

  it('deve preservar o espaçamento de multi-parcelas ao deslocar a data do lançamento', () => {
    // Lançamento original em 2026-11-05 com parcelas em 2026-11-05 e 2026-12-05 (30 dias depois)
    // Antecipado para 2026-10-05 (delta = -31 dias)
    const delta = calcularDeltaDias('2026-10-05', '2026-11-05')
    expect(delta).toBe(-31)

    const vencParc1 = somarDiasISO('2026-11-05', delta)
    const vencParc2 = somarDiasISO('2026-12-05', delta)

    expect(vencParc1).toBe('2026-10-05')
    expect(vencParc2).toBe('2026-11-04') // 30 dias após 2026-10-05
  })

  it('não deve alterar data se deltaDias for 0', () => {
    expect(somarDiasISO('2026-10-15', 0)).toBe('2026-10-15')
    expect(calcularDeltaDias('2026-10-15', '2026-10-15')).toBe(0)
  })
})
