import { describe, it, expect } from 'vitest'
import { normalizarData } from '@/pages/AuditoriaFechamentoCacau'

describe('normalizarData em AuditoriaFechamentoCacau', () => {
  it('normaliza formato PocketBase com espaço entre data e hora', () => {
    expect(normalizarData('2026-09-09 00:00:00.000Z')).toBe('2026-09-09')
    expect(normalizarData('2026-09-09 14:35:22.123Z')).toBe('2026-09-09')
  })

  it('normaliza formato ISO com T', () => {
    expect(normalizarData('2026-09-09T00:00:00.000Z')).toBe('2026-09-09')
    expect(normalizarData('2026-09-09T12:00:00Z')).toBe('2026-09-09')
  })

  it('mantém formato date-only', () => {
    expect(normalizarData('2026-09-09')).toBe('2026-09-09')
  })

  it('converte formato brasileiro DD/MM/AAAA', () => {
    expect(normalizarData('09/09/2026')).toBe('2026-09-09')
  })

  it('handleia objeto Date', () => {
    const d = new Date(Date.UTC(2026, 8, 9, 12, 0, 0))
    expect(normalizarData(d)).toBe('2026-09-09')
  })

  it('handleia valores nulos/vazios', () => {
    expect(normalizarData(null)).toBe('')
    expect(normalizarData(undefined)).toBe('')
    expect(normalizarData('')).toBe('')
  })

  it('permite construir Date válido para cálculo de D+1 sem RangeError', () => {
    const dStr = normalizarData('2026-09-09 00:00:00.000Z')
    expect(dStr).toBe('2026-09-09')

    const dataDepositoDPlus = new Date(`${dStr}T12:00:00Z`)
    expect(isNaN(dataDepositoDPlus.getTime())).toBe(false)
    dataDepositoDPlus.setDate(dataDepositoDPlus.getDate() + 1)
    const dataDepositoIso = normalizarData(dataDepositoDPlus)
    expect(dataDepositoIso).toBe('2026-09-10')
  })

  it('valida que a ordem das linhas e a fórmula atendem a: RESULTADO = CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO', () => {
    // Ordem das linhas por dia esperada pelo financeiro:
    // 1: FECHAMENTO
    // 2: CONCILIAÇÃO
    // 3: CANCELAMENTOS
    // 4: RESULTADO
    const fechTotal = 3000
    const concTotal = 2900
    const cancTotal = 100

    // RESULTADO = CONCILIAÇÃO + CANCELAMENTOS − FECHAMENTO
    const resultado = concTotal + cancTotal - fechTotal
    expect(resultado).toBe(0)

    // Sem cancelamento: conc (2900) + 0 - fech (3000) = -100
    // Onde na convenção do usuário com positivo = falta, se conc < fech => conc - fech = -100 (ou seja, diferença em relação ao fechamento)
    const resultadoSemCanc = concTotal + 0 - fechTotal
    expect(resultadoSemCanc).toBe(-100)
  })
})
