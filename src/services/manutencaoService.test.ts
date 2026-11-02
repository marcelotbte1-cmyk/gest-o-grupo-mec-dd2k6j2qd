import { describe, it, expect } from 'vitest'
import {
  calcularProximaData,
  classificarPrazoPreventiva,
  normalizarPeriodicidade,
  obterMesConclusao,
  formatarDataIso,
  parseDataLocal,
  formatarDataExcel,
} from '@/services/manutencaoService'

describe('manutencaoService - Cálculos e Normalizações', () => {
  it('normaliza corretamente strings de periodicidade', () => {
    expect(normalizarPeriodicidade('Anual')).toBe('Anual')
    expect(normalizarPeriodicidade('semestral')).toBe('Semestral')
    expect(normalizarPeriodicidade('Trimestral')).toBe('Trimestral')
    expect(normalizarPeriodicidade('Bimestral')).toBe('Bimestral')
    expect(normalizarPeriodicidade('Mensal')).toBe('Mensal')
    expect(normalizarPeriodicidade('Quinzenal')).toBe('Quinzenal')
    expect(normalizarPeriodicidade('Semanal')).toBe('Semanal')
    expect(normalizarPeriodicidade('Livre')).toBe('Livre')
    expect(normalizarPeriodicidade('Avulso')).toBe('Livre')
    expect(normalizarPeriodicidade('')).toBe('Mensal')
  })

  it('calcula próxima data a ser feita por periodicidade', () => {
    // Anual: +12 meses
    expect(calcularProximaData('2025-01-15', 'Anual')).toBe('2026-01-15')

    // Semestral: +6 meses
    expect(calcularProximaData('2025-01-15', 'Semestral')).toBe('2025-07-15')

    // Trimestral: +3 meses
    expect(calcularProximaData('2025-01-15', 'Trimestral')).toBe('2025-04-15')

    // Bimestral: +2 meses
    expect(calcularProximaData('2025-01-15', 'Bimestral')).toBe('2025-03-15')

    // Mensal: +1 mês
    expect(calcularProximaData('2025-01-15', 'Mensal')).toBe('2025-02-15')

    // Quinzenal: +15 dias
    expect(calcularProximaData('2025-01-01', 'Quinzenal')).toBe('2025-01-16')

    // Semanal: +7 dias
    expect(calcularProximaData('2025-01-01', 'Semanal')).toBe('2025-01-08')

    // Livre com dias personalizados
    expect(calcularProximaData('2025-01-01', 'Livre', 45)).toBe('2025-02-15')
  })

  it('classifica status de prazo (vencida, a vencer 30 dias, em dia)', () => {
    const hoje = '2025-05-10'

    // Data passada: vencida
    expect(classificarPrazoPreventiva('2025-05-09', hoje)).toBe('vencida')
    expect(classificarPrazoPreventiva('2025-04-10', hoje)).toBe('vencida')

    // Hoje até +30 dias: a vencer
    expect(classificarPrazoPreventiva('2025-05-10', hoje)).toBe('a_vencer')
    expect(classificarPrazoPreventiva('2025-05-25', hoje)).toBe('a_vencer')
    expect(classificarPrazoPreventiva('2025-06-09', hoje)).toBe('a_vencer')

    // Acima de 30 dias: em dia
    expect(classificarPrazoPreventiva('2025-06-15', hoje)).toBe('em_dia')
    expect(classificarPrazoPreventiva('2025-12-01', hoje)).toBe('em_dia')

    // Sem data
    expect(classificarPrazoPreventiva(undefined, hoje)).toBe('indefinida')
  })

  it('obtém mês de conclusão por extenso em português', () => {
    expect(obterMesConclusao('2025-01-15')).toBe('Janeiro')
    expect(obterMesConclusao('2025-06-20')).toBe('Junho')
    expect(obterMesConclusao('2025-12-31')).toBe('Dezembro')
  })

  it('formata datas vindas do Excel (serial number ou string)', () => {
    // 45658 = 2025-01-01 em serial date Excel aproximado
    expect(formatarDataExcel('15/03/2025')).toBe('2025-03-15')
    expect(formatarDataExcel('2025-03-15')).toBe('2025-03-15')
    expect(formatarDataExcel(undefined)).toBeUndefined()
  })
})
