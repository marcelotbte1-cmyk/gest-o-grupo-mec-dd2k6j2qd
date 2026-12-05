import { describe, it, expect } from 'vitest'
import { round2, calcularPagamento, lerMes } from './salariosImportParser'

describe('Mês pagto: serial Excel, Date e texto', () => {
  it('46204 (serial do Excel) = dezembro de 2026', () => {
    expect(lerMes(46204)).toBe('2026-12')
  })

  it('serial como texto "46204" = dezembro de 2026', () => {
    expect(lerMes('46204')).toBe('2026-12')
  })

  it('Date de dezembro/2026 = 2026-12', () => {
    expect(lerMes(new Date(Date.UTC(2026, 11, 15)))).toBe('2026-12')
  })

  it('"12/2026" e "dez/2026" e "dezembro de 2026" = 2026-12', () => {
    expect(lerMes('12/2026')).toBe('2026-12')
    expect(lerMes('dez/2026')).toBe('2026-12')
    expect(lerMes('Dezembro de 2026')).toBe('2026-12')
  })

  it('dia pequeno (5) não é serial', () => {
    expect(lerMes(5)).toBeNull()
  })

  it('inválido volta nulo', () => {
    expect(lerMes('abc')).toBeNull()
  })

  it('dd/mm/yyyy usa o mês como competência', () => {
    expect(lerMes('15/12/2026')).toBe('2026-12')
  })
})

describe('valores com vírgula decimal', () => {
  it('round2 arredonda centavos', () => {
    expect(round2(1234.565)).toBeCloseTo(1234.57, 2)
  })

  it('calcularPagamento soma líquido + por fora + comissões − vales', () => {
    expect(
      calcularPagamento({
        salario_liquido: 1500.5,
        por_fora: 200,
        comissoes: 100.25,
        vales: 50.75,
      }),
    ).toBeCloseTo(1750, 2)
  })
})
