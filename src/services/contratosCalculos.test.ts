import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  lerWorkbookContratosLocacao,
  normalizarDataXlsx,
  parseNumero,
  extrairMesBaseEIndice,
} from './contratosImportParser'
import {
  calcularDerivadosContrato,
  obterAluguelAtual,
  calcularVariacaoPercentual,
} from './contratosLocacao'
import type { ContratoLocacao } from '@/types'

describe('Parser Determinístico de Contratos de Locação', () => {
  it('converte datas do Excel (serial, ISO e objeto Date) corretamente', () => {
    // 2024-07-01 serial
    expect(normalizarDataXlsx('2024-07-01')).toBe('2024-07-01')
    expect(normalizarDataXlsx('01/07/2024')).toBe('2024-07-01')
    const d = new Date(Date.UTC(2025, 9, 1))
    expect(normalizarDataXlsx(d)).toBe('2025-10-01')
  })

  it('faz parse de números monetários e percentuais', () => {
    expect(parseNumero('9577')).toBe(9577)
    expect(parseNumero('9.577,50')).toBe(9577.5)
    expect(parseNumero(0.04)).toBe(0.04)
    expect(parseNumero('-')).toBeUndefined()
  })

  it('extrai mês base e índice de texto livre', () => {
    const res1 = extrairMesBaseEIndice('Jul/24 IGP-DI')
    expect(res1.indiceDetectado).toBe('IGP-DI')
    expect(res1.mesBase).toBe('Jul/24')

    const res2 = extrairMesBaseEIndice('fev-23 IPCA')
    expect(res2.indiceDetectado).toBe('IPCA')
    expect(res2.mesBase).toBe('fev-23')
  })

  it('lê workbook sintético com 14 colunas fixas perfeitamente', () => {
    const headers = [
      'Loja',
      'Metragem',
      'Reajuste',
      'Aluguel minimo',
      'Alug/m2 Inicial',
      'Inicio',
      'Vencimento',
      'Negociação Renovatória',
      'Mês base IGP-M',
      '1º Reajuste',
      '2º reajuste',
      '3º Reajuste',
      '4º Reajuste',
      '5º Reajuste',
    ]

    const rows = [
      headers,
      [
        'L1',
        95.77,
        0.04,
        9577,
        100,
        '2024-07-01',
        '2029-06-30',
        '2028-11-02',
        'Jul/24 IGP-DI',
        9945.15,
        null,
        null,
        null,
        null,
      ],
      [
        'L2',
        null,
        'IPCA',
        5675,
        5675,
        '2023-02-01',
        '2028-02-01',
        '2027-06-06',
        'fev-23 IPCA',
        5947,
        6200,
        null,
        null,
        null,
      ],
    ]

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(rows)
    XLSX.utils.book_append_sheet(wb, ws, 'Plan1')

    const resultado = lerWorkbookContratosLocacao(wb)
    expect(resultado.sucesso).toBe(true)
    expect(resultado.totalLojas).toBe(2)

    const l1 = resultado.itens[0]
    expect(l1.lojaCodigo).toBe('L1')
    expect(l1.metragem).toBe(95.77)
    expect(l1.tipo_reajuste).toBe('percentual_fixo')
    expect(l1.percentual_reajuste).toBe(0.04)
    expect(l1.aluguel_minimo).toBe(9577)
    expect(l1.reajuste_1).toBe(9945.15)
    expect(l1.data_inicio).toBe('2024-07-01')
    expect(l1.data_vencimento).toBe('2029-06-30')

    const l2 = resultado.itens[1]
    expect(l2.lojaCodigo).toBe('L2')
    expect(l2.tipo_reajuste).toBe('indice')
    expect(l2.indice_reajuste).toBe('IPCA')
    expect(l2.aluguel_minimo).toBe(5675)
    expect(l2.reajuste_1).toBe(5947)
    expect(l2.reajuste_2).toBe(6200)
  })
})

describe('Cálculos Determinísticos de Contratos de Locação', () => {
  it('determina o aluguel atual a partir do último reajuste preenchido', () => {
    const contrato1: Partial<ContratoLocacao> = {
      aluguel_minimo: 5000,
      reajuste_1: 5200,
      reajuste_2: 5500,
      reajuste_3: 6000,
    }
    expect(obterAluguelAtual(contrato1)).toBe(6000)

    const contrato2: Partial<ContratoLocacao> = {
      aluguel_minimo: 7000,
    }
    expect(obterAluguelAtual(contrato2)).toBe(7000)
  })

  it('calcula variações percentuais consecutivas', () => {
    expect(calcularVariacaoPercentual(5000, 5500)).toBe(10)
    expect(calcularVariacaoPercentual(100, 105)).toBe(5)
  })

  it('aplica a nova régua de situação linear definida pelo usuário', () => {
    const hoje = new Date(2026, 5, 1) // 2026-06-01

    // Cenário 1: 300d → Vigente; legenda "Vigente — término em 300 dias"
    const em300Dias = new Date(hoje.getTime() + 300 * 24 * 60 * 60 * 1000)
    const ano300 = em300Dias.getFullYear()
    const mes300 = String(em300Dias.getMonth() + 1).padStart(2, '0')
    const dia300 = String(em300Dias.getDate()).padStart(2, '0')
    const vigente300: ContratoLocacao = {
      id: '1',
      loja_id: 'l1',
      data_vencimento: `${ano300}-${mes300}-${dia300}`,
    }
    const c1 = calcularDerivadosContrato(vigente300, undefined, hoje)
    expect(c1.situacaoTipo).toBe('vigente')
    expect(c1.situacaoTexto).toBe('Vigente — término em 300 dias')

    // Cenário 2: 200d → Renovatória; legenda "Renovatória — término em 200 dias"
    const em200Dias = new Date(hoje.getTime() + 200 * 24 * 60 * 60 * 1000)
    const ano200 = em200Dias.getFullYear()
    const mes200 = String(em200Dias.getMonth() + 1).padStart(2, '0')
    const dia200 = String(em200Dias.getDate()).padStart(2, '0')
    const renovatoria200: ContratoLocacao = {
      id: '2',
      loja_id: 'l2',
      data_vencimento: `${ano200}-${mes200}-${dia200}`,
    }
    const c2 = calcularDerivadosContrato(renovatoria200, undefined, hoje)
    expect(c2.situacaoTipo).toBe('renovatoria')
    expect(c2.situacaoTexto).toBe('Renovatória — término em 200 dias')

    // Cenário 3: 200d com data de negociação → Renovatória com "negociação iniciada em {DD/MM/AAAA}"
    const renovatoria200ComNeg: ContratoLocacao = {
      id: '3',
      loja_id: 'l3',
      data_vencimento: `${ano200}-${mes200}-${dia200}`,
      data_negociacao_renovatoria: '2026-05-15',
    }
    const c3 = calcularDerivadosContrato(renovatoria200ComNeg, undefined, hoje)
    expect(c3.situacaoTipo).toBe('renovatoria')
    expect(c3.situacaoTexto).toBe(
      'Renovatória — término em 200 dias — negociação iniciada em 15/05/2026',
    )

    // Cenário 4: Passada → Vencido; legenda "Vencido — há {X} dias do término"
    const vencido31Dias: ContratoLocacao = {
      id: '4',
      loja_id: 'l4',
      data_vencimento: '2026-05-01',
    }
    const c4 = calcularDerivadosContrato(vencido31Dias, undefined, hoje)
    expect(c4.situacaoTipo).toBe('vencido')
    expect(c4.situacaoTexto).toBe('Vencido — há 31 dias do término')

    // Cenário 5: 0d → término hoje; legenda "Renovatória — término hoje"
    const terminoHoje: ContratoLocacao = {
      id: '5',
      loja_id: 'l5',
      data_vencimento: '2026-06-01',
    }
    const c5 = calcularDerivadosContrato(terminoHoje, undefined, hoje)
    expect(c5.situacaoTipo).toBe('renovatoria')
    expect(c5.situacaoTexto).toBe('Renovatória — término hoje')

    // Cenário 5b: 0d com data de negociação
    const terminoHojeComNeg: ContratoLocacao = {
      id: '5b',
      loja_id: 'l5b',
      data_vencimento: '2026-06-01',
      data_negociacao_renovatoria: '2026-05-20',
    }
    const c5b = calcularDerivadosContrato(terminoHojeComNeg, undefined, hoje)
    expect(c5b.situacaoTipo).toBe('renovatoria')
    expect(c5b.situacaoTexto).toBe('Renovatória — término hoje — negociação iniciada em 20/05/2026')

    // Cenário 6: Sem data de vencimento
    const semData: ContratoLocacao = {
      id: '6',
      loja_id: 'l6',
    }
    const c6 = calcularDerivadosContrato(semData, undefined, hoje)
    expect(c6.situacaoTipo).toBe('sem_data')
    expect(c6.situacaoTexto).toBe('Sem data de vencimento')

    // Cenário 7: Limite exato de 240 dias
    const em240Dias = new Date(hoje.getTime() + 240 * 24 * 60 * 60 * 1000)
    const ano240 = em240Dias.getFullYear()
    const mes240 = String(em240Dias.getMonth() + 1).padStart(2, '0')
    const dia240 = String(em240Dias.getDate()).padStart(2, '0')
    const limite240: ContratoLocacao = {
      id: '7',
      loja_id: 'l7',
      data_vencimento: `${ano240}-${mes240}-${dia240}`,
    }
    const c7 = calcularDerivadosContrato(limite240, undefined, hoje)
    expect(c7.situacaoTipo).toBe('renovatoria')
    expect(c7.situacaoTexto).toBe('Renovatória — término em 240 dias')

    // Cenário 8: 241 dias (> 240 dias) → Vigente
    const em241Dias = new Date(hoje.getTime() + 241 * 24 * 60 * 60 * 1000)
    const ano241 = em241Dias.getFullYear()
    const mes241 = String(em241Dias.getMonth() + 1).padStart(2, '0')
    const dia241 = String(em241Dias.getDate()).padStart(2, '0')
    const vigente241: ContratoLocacao = {
      id: '8',
      loja_id: 'l8',
      data_vencimento: `${ano241}-${mes241}-${dia241}`,
    }
    const c8 = calcularDerivadosContrato(vigente241, undefined, hoje)
    expect(c8.situacaoTipo).toBe('vigente')
    expect(c8.situacaoTexto).toBe('Vigente — término em 241 dias')
  })
})
