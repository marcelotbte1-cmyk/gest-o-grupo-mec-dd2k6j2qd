import { describe, expect, it } from 'vitest'

/**
 * Teste unitário do cálculo de SALDO INICIAL da competência da Caixinha,
 * replicando a lógica de src/pages/Caixinha.tsx (saldoInicialCompetencia):
 *
 * - Cada movimento mapeado carrega loja_id (campo bruto do PocketBase);
 * - O acumulado soma crédito − débito de TODOS os lançamentos com
 *   chave de competência (ano*12+mês) ANTERIOR à competência exibida,
 *   da MESMA loja;
 * - Antes do fix, o item mapeado não tinha loja_id e o filtro
 *   `(m as any).loja_id !== lojaRef` descartava TODAS as linhas → saldo
 *   inicial sempre R$ 0,00 (bug real da Loja 04, livro 11/26 com saldo
 *   final R$ 1.318,92 que não carregava para 12/26).
 */

interface Linha {
  loja_id: string
  mesRef: string
  credito: number
  debito: number
}

const chaveMesRef = (ref: string): number => {
  const [m, a] = String(ref || '').split('/')
  const mm = Number(m)
  const aa = Number(a)
  return mm && aa ? aa * 12 + mm : NaN
}

const calcularSaldoInicial = (movimentos: Linha[], competenciaExibida: string, lojaRef: string) => {
  const chaveExibida = chaveMesRef(competenciaExibida)
  if (!lojaRef || !chaveExibida) return null
  let acumulado = 0
  let ultimaAnterior = ''
  movimentos.forEach((m) => {
    if (m.loja_id !== lojaRef) return
    const chave = chaveMesRef(m.mesRef)
    if (!chave || chave >= chaveExibida) return
    acumulado += (m.credito || 0) - (m.debito || 0)
    if (m.mesRef && (!ultimaAnterior || chave > chaveMesRef(ultimaAnterior))) {
      ultimaAnterior = m.mesRef
    }
  })
  return {
    competenciaAnterior: ultimaAnterior || competenciaExibida,
    saldo: Math.round(acumulado * 100) / 100,
  }
}

describe('Caixinha — saldo inicial da competência (livro sem fim)', () => {
  const movimentosL04: Linha[] = [
    { loja_id: 'nvc6720ejwqosa1', mesRef: '11/26', credito: 1500, debito: 181.08 },
    { loja_id: 'nvc6720ejwqosa1', mesRef: '11/26', credito: 0, debito: 0 },
    { loja_id: 'nvc6720ejwqosa1', mesRef: '12/26', credito: 100, debito: 40 },
  ]

  it('saldo inicial de 12/26 da Loja 04 = fechamento 11/26 (R$ 1.318,92)', () => {
    const r = calcularSaldoInicial(movimentosL04, '12/26', 'nvc6720ejwqosa1')
    expect(r).not.toBeNull()
    expect(r!.competenciaAnterior).toBe('11/26')
    expect(r!.saldo).toBeCloseTo(1318.92, 2)
  })

  it('descarta lançamentos de OUTRAS lojas no acumulado (filtro por loja_id)', () => {
    const movimentos: Linha[] = [
      { loja_id: 'nvc6720ejwqosa1', mesRef: '11/26', credito: 500, debito: 100 },
      { loja_id: 'outraloja', mesRef: '11/26', credito: 9999, debito: 0 },
    ]
    const r = calcularSaldoInicial(movimentos, '12/26', 'nvc6720ejwqosa1')
    expect(r!.saldo).toBeCloseTo(400, 2)
  })

  it('competência sem lançamentos anteriores → saldo 0 e própria competência', () => {
    const movimentos: Linha[] = [
      { loja_id: 'nvc6720ejwqosa1', mesRef: '12/26', credito: 300, debito: 50 },
    ]
    const r = calcularSaldoInicial(movimentos, '11/26', 'nvc6720ejwqosa1')
    expect(r!.saldo).toBe(0)
    expect(r!.competenciaAnterior).toBe('11/26')
  })

  it('lançamentos da competência exibida NÃO entram no acumulado', () => {
    const movimentos: Linha[] = [
      { loja_id: 'nvc6720ejwqosa1', mesRef: '10/26', credito: 200, debito: 0 },
      { loja_id: 'nvc6720ejwqosa1', mesRef: '11/26', credito: 500, debito: 100 },
    ]
    const r = calcularSaldoInicial(movimentos, '11/26', 'nvc6720ejwqosa1')
    expect(r!.saldo).toBeCloseTo(200, 2)
    expect(r!.competenciaAnterior).toBe('10/26')
  })

  it('mesma competência em anos diferentes não se confundem (11/25 vs 11/26)', () => {
    const movimentos: Linha[] = [
      { loja_id: 'nvc6720ejwqosa1', mesRef: '11/25', credito: 100, debito: 0 },
      { loja_id: 'nvc6720ejwqosa1', mesRef: '11/26', credito: 200, debito: 0 },
      { loja_id: 'nvc6720ejwqosa1', mesRef: '12/26', credito: 50, debito: 0 },
    ]
    const r = calcularSaldoInicial(movimentos, '12/26', 'nvc6720ejwqosa1')
    expect(r!.saldo).toBeCloseTo(300, 2)
    expect(r!.competenciaAnterior).toBe('11/26')
  })
})
