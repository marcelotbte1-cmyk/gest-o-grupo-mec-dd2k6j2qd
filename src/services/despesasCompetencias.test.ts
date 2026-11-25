import { describe, it, expect, vi, afterEach } from 'vitest'
import { gerarMesesDisponiveisDesde2026, MESES_ABREV_PT } from './despesas'

afterEach(() => {
  vi.useRealTimers()
})

describe('Filtro de Competências Múltiplas a partir de Jan/2026', () => {
  it('deve gerar meses a partir de 2026-01 em ordem cronológica', () => {
    vi.setSystemTime(new Date('2026-11-25T12:00:00'))
    const meses = gerarMesesDisponiveisDesde2026()
    expect(meses.length).toBeGreaterThanOrEqual(12)

    // Primeiro item deve ser Jan/2026
    expect(meses[0].chave).toBe('2026-01')
    expect(meses[0].label).toBe('Jan/26')
    expect(meses[0].ano).toBe(2026)
    expect(meses[0].mes).toBe(1)

    // Segundo item Fev/2026
    expect(meses[1].chave).toBe('2026-02')
    expect(meses[1].label).toBe('Fev/26')

    // Último item de 2026 deve ser Dez/2026
    const dez26 = meses.find((m) => m.chave === '2026-12')
    expect(dez26).toBeDefined()
    expect(dez26?.label).toBe('Dez/26')

    // Ano seguinte INTEIRO (2027) disponível para competências futuras
    const jan27 = meses.find((m) => m.chave === '2027-01')
    expect(jan27).toBeDefined()
    expect(jan27?.label).toBe('Jan/27')
    const dez27 = meses.find((m) => m.chave === '2027-12')
    expect(dez27).toBeDefined()
    expect(dez27?.label).toBe('Dez/27')
    for (let mes = 1; mes <= 12; mes++) {
      expect(meses.some((m) => m.chave === `2027-${String(mes).padStart(2, '0')}`)).toBe(true)
    }

    // Deve estar em ordem estritamente crescente
    for (let i = 1; i < meses.length; i++) {
      expect(meses[i].chave > meses[i - 1].chave).toBe(true)
    }
  })

  it('deve conter as 12 abreviações em português sem badges', () => {
    expect(MESES_ABREV_PT).toEqual([
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ])
  })

  it('deve permitir seleção de todos os meses ou subconjunto de meses', () => {
    const meses = gerarMesesDisponiveisDesde2026()
    const todos = meses.map((m) => m.chave)
    expect(todos).toContain('2026-01')
    expect(todos).toContain('2026-06')
    expect(todos).toContain('2026-12')

    // Seleção parcial
    const subconjunto = ['2026-01', '2026-02', '2026-03']
    const filtrados = meses.filter((m) => subconjunto.includes(m.chave))
    expect(filtrados.map((m) => m.chave)).toEqual(subconjunto)
  })
})
