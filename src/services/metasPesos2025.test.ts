import { describe, it, expect, vi, beforeEach } from 'vitest'
import { proporPesosComBase2025, formatarFatorCrescimento } from './metasPesos2025'

vi.mock('@/lib/pocketbase/client', () => {
  return {
    default: {
      collection: (nome: string) => colecoes[nome](),
    },
  }
})

vi.mock('@/lib/pontoCalculos', () => ({
  obterFeriado: (_data: string) => undefined,
}))

interface Reg {
  data: string
  realizado_faturamento_dia?: number
  loja_id?: string
  competencia?: string
}

const porLoja: Record<string, Reg[]> = {}
const metasMensaisPorLoja: Record<
  string,
  { competencia: string; realizado?: number; meta_1?: number; meta_mec?: number }[]
> = {}

const colecoes: Record<string, () => any> = {
  metas_distribuicao_diaria: () => ({
    getFullList: async ({ filter }: { filter: string }) => {
      const mLoja = filter.match(/loja_id = '([^']+)'/)?.[1] || ''
      const mComp = filter.match(/competencia = '([^']+)'/)?.[1] || ''
      return (porLoja[mLoja] || []).filter((r) => r.competencia === mComp)
    },
  }),
  metas_mensais: () => ({
    getFirstListItem: async (filter: string) => {
      const mLoja = filter.match(/loja_id = '([^']+)'/)?.[1] || ''
      const mComp = filter.match(/competencia = '([^']+)'/)?.[1] || ''
      const lista = metasMensaisPorLoja[mLoja] || []
      const achou = lista.find((m) => m.competencia === mComp)
      if (!achou) throw new Error('nao encontrado')
      return achou
    },
    getFullList: async ({ filter }: { filter: string }) => {
      const mLoja = filter.match(/loja_id = '([^']+)'/)?.[1] || ''
      const mComp = filter.match(/competencia = '([^']+)'/)?.[1] || ''
      return (metasMensaisPorLoja[mLoja] || []).filter((m) => m.competencia === mComp)
    },
  }),
  lojas: () => ({
    getOne: async () => ({ codigo: 'Loja 01', nome: 'Shopping Teste' }),
  }),
  ponto_campanhas: () => ({
    getFullList: async () => [],
  }),
  configuracoes_loja: () => ({}),
}

const registrarDias2025 = (lojaId: string, competencia: string, vendas: Record<number, number>) => {
  porLoja[lojaId] = Object.entries(vendas).map(([dia, v]) => ({
    data: `${competencia}-${String(dia).padStart(2, '0')}`,
    realizado_faturamento_dia: v,
    loja_id: lojaId,
    competencia,
  }))
}

describe('proporPesosComBase2025', () => {
  beforeEach(() => {
    for (const k of Object.keys(porLoja)) delete porLoja[k]
    for (const k of Object.keys(metasMensaisPorLoja)) delete metasMensaisPorLoja[k]
  })

  it('alinhamento posicional: 1ª segunda ↔ 1ª segunda de 2025 (não 1º dia do mês)', async () => {
    // Novembro 2026: 1ª segunda = 02/11. Novembro 2025: 1ª segunda = 03/11.
    registrarDias2025('loja-a', '2025-11', { 3: 1000, 10: 1200, 17: 1400, 24: 1600 })
    metasMensaisPorLoja['loja-a'] = [{ competencia: '2026-11', meta_1: 1000 * 1.14 * 4 + 0 }]

    const res = await proporPesosComBase2025('loja-a', '2026-11')
    const dia2 = res.dias.find((d) => d.dia === 2)!
    expect(dia2.diaSemana).toBe('Segunda')
    expect(dia2.dataEquivalente2025).toBe('2025-11-03')
    expect(dia2.venda2025).toBe(1000)
    expect(dia2.peso).toBe(1000)
    expect(dia2.origemPeso).toBe('posicional')
  })

  it('dia sem equivalente posicional recebe a média das ocorrências anteriores do mesmo dia da semana', async () => {
    // Novembro 2026 tem 5 segundas (2, 9, 16, 23, 30); novembro 2025 tem 4 (3, 10, 17, 24).
    registrarDias2025('loja-b', '2025-11', { 3: 1000, 10: 1200, 17: 1400, 24: 1600 })
    metasMensaisPorLoja['loja-b'] = [{ competencia: '2026-11', meta_1: 5220 }]

    const res = await proporPesosComBase2025('loja-b', '2026-11')
    const dia30 = res.dias.find((d) => d.dia === 30)!
    expect(dia30.diaSemana).toBe('Segunda')
    expect(dia30.dataEquivalente2025).toBeNull()
    // média de 1000, 1200, 1400, 1600 = 1300
    expect(dia30.peso).toBe(1300)
    expect(dia30.origemPeso).toBe('media_anteriores')
  })

  it('dia sem venda em 2025 = peso zero', async () => {
    registrarDias2025('loja-c', '2025-11', { 3: 1000, 4: 0 })
    metasMensaisPorLoja['loja-c'] = [{ competencia: '2026-11', meta_1: 1000 }]

    const res = await proporPesosComBase2025('loja-c', '2026-11')
    const dia4 = res.dias.find((d) => d.dia === 4)!
    // 04/11/2025 é terça; 1ª terça de 2025-11 ↔ 1ª terça de 2026-11 (04/11/2026)
    expect(dia4.venda2025).toBe(0)
    expect(dia4.peso).toBe(0)
    expect(dia4.origemPeso).toBe('zero_sem_venda')
  })

  it('dia fechado em 2026 (feriado/domingo) mantém peso 0 e meta 0, mas preenche dataEquivalente2025 e venda/tickets de 2025', async () => {
    // Simula L02 (loja de rua) onde 02/11/2026 é Finados (feriado -> fechado)
    // 02/11/2026 é 1ª segunda de nov/2026; equivalente 2025 é 03/11/2025 (1ª segunda de nov/2025)
    porLoja['loja-rua-feriado'] = [
      {
        data: '2025-11-03',
        realizado_faturamento_dia: 2853.51,
        loja_id: 'loja-rua-feriado',
        competencia: '2025-11',
      },
      {
        data: '2025-11-10',
        realizado_faturamento_dia: 3000,
        loja_id: 'loja-rua-feriado',
        competencia: '2025-11',
      },
    ]
    metasMensaisPorLoja['loja-rua-feriado'] = [{ competencia: '2026-11', meta_1: 5000 }]

    // Mock lojas para retornar loja de rua L02
    const originalLojas = colecoes.lojas
    colecoes.lojas = () => ({
      getOne: async () => ({ codigo: 'Loja 02', nome: 'Cacau Show Centro I' }),
    })

    // Mock obterFeriado para identificar 2026-11-02 como Finados
    const { obterFeriado } = await import('@/lib/pontoCalculos')
    vi.mocked(obterFeriado).mockImplementation((dt: string) => {
      if (dt === '2026-11-02') return 'Finados'
      return undefined
    })

    try {
      const res = await proporPesosComBase2025('loja-rua-feriado', '2026-11')
      const dia2 = res.dias.find((d) => d.dia === 2)!
      expect(dia2.diaSemana).toBe('Segunda')
      expect(dia2.fechado).toBe(true)
      expect(dia2.motivoFechado).toContain('Finados')
      // Referência de 2025 preservada e visível:
      expect(dia2.dataEquivalente2025).toBe('2025-11-03')
      expect(dia2.venda2025).toBe(2853.51)
      // Meta e peso zerados em dia fechado:
      expect(dia2.peso).toBe(0)
      expect(dia2.origemPeso).toBe('zero_fechado')
    } finally {
      colecoes.lojas = originalLojas
      vi.mocked(obterFeriado).mockReset()
    }
  })

  it('sem dado diário de 2025: usa realizado mensal como fallback e marca semDadoDiario2025', async () => {
    metasMensaisPorLoja['loja-d'] = [
      { competencia: '2025-11', realizado: 50000 },
      { competencia: '2026-11', meta_1: 57000 },
    ]

    const res = await proporPesosComBase2025('loja-d', '2026-11')
    expect(res.semDadoDiario2025).toBe(true)
    expect(res.total2025).toBe(50000)
    // fator = 57000 / 50000 = 1.14
    expect(res.fator).toBeCloseTo(1.14, 5)
  })

  it('fator = meta mensal vigente ÷ soma das vendas 2025 do mês', async () => {
    // soma 2025 = 1000 + 2000 = 3000; meta 2026 = 3420 → fator 1.14
    registrarDias2025('loja-e', '2025-11', { 3: 1000, 4: 2000 })
    metasMensaisPorLoja['loja-e'] = [{ competencia: '2026-11', meta_1: 3420 }]

    const res = await proporPesosComBase2025('loja-e', '2026-11')
    expect(res.fator).toBeCloseTo(1.14, 5)
    expect(res.total2025).toBe(3000)
  })

  it('Natal: 28/12/2026 mapeia para 29/12/2025 (semana pós-Natal, +1 dia do domingo de 2025)', async () => {
    // Posicional daria 22/12/2025 (4ª segunda); a regra Natal manda para a
    // semana pós-Natal: 28/12/2026 (seg) → 29/12/2025 (seg, pois 28/12/2025 é domingo).
    registrarDias2025('loja-natal-28', '2025-12', {
      22: 71010.04,
      23: 32000,
      29: 9984.2,
      30: 8000,
    })
    metasMensaisPorLoja['loja-natal-28'] = [{ competencia: '2026-12', meta_1: 1240100 }]

    const res = await proporPesosComBase2025('loja-natal-28', '2026-12')
    const dia28 = res.dias.find((d) => d.dia === 28)!
    expect(dia28.diaSemana).toBe('Segunda')
    expect(dia28.dataEquivalente2025).toBe('2025-12-29')
    expect(dia28.venda2025).toBe(9984.2)
    expect(dia28.origemPeso).toBe('posicional')
    // 22/12/2026 (terça) está DENTRO da janela do Natal (18-31): mapeia por
    // distância de 25/12 (−3 dias) para 22/12/2025 — pico pré-Natal preservado.
    const dia22 = res.dias.find((d) => d.dia === 22)!
    expect(dia22.diaSemana).toBe('Terça')
    expect(dia22.dataEquivalente2025).toBe('2025-12-22')
    expect(dia22.venda2025).toBe(71010.04)
  })

  it('Natal: 21/12/2026 mapeia para 22/12/2025 (pico pré-Natal, +1 dia do domingo de 2025)', async () => {
    // Posicional daria 15/12/2025 (3ª segunda); a regra Natal manda para
    // 22/12/2025 (seg) — 21/12/2025 é domingo e desloca +1. O dia 21/12/2025
    // precisa ter realizado na base para a checagem de abertura manter aberto.
    registrarDias2025('loja-natal-21', '2025-12', { 21: 60000, 22: 71010.04, 15: 40000 })
    metasMensaisPorLoja['loja-natal-21'] = [{ competencia: '2026-12', meta_1: 1240100 }]

    const res = await proporPesosComBase2025('loja-natal-21', '2026-12')
    const dia21 = res.dias.find((d) => d.dia === 21)!
    expect(dia21.diaSemana).toBe('Segunda')
    expect(dia21.dataEquivalente2025).toBe('2025-12-22')
    expect(dia21.venda2025).toBe(71010.04)
    expect(dia21.origemPeso).toBe('posicional')
  })

  it('Natal: 24/12/2026 mapeia para 24/12/2025 (véspera, mesma distância de 25/12)', async () => {
    // Posicional daria 25/12/2025 (4ª quinta) — o próprio Natal; a regra
    // distância manda para a véspera 24/12/2025.
    registrarDias2025('loja-natal-24', '2025-12', { 24: 50000, 25: 0 })
    metasMensaisPorLoja['loja-natal-24'] = [{ competencia: '2026-12', meta_1: 1240100 }]

    const res = await proporPesosComBase2025('loja-natal-24', '2026-12')
    const dia24 = res.dias.find((d) => d.dia === 24)!
    expect(dia24.diaSemana).toBe('Quinta')
    expect(dia24.dataEquivalente2025).toBe('2025-12-24')
    expect(dia24.venda2025).toBe(50000)
    expect(dia24.origemPeso).toBe('posicional')
    // 26/12/2026 (sábado) → 26/12/2025 (sábado, mesma distância pós-Natal)
    const dia26 = res.dias.find((d) => d.dia === 26)!
    expect(dia26.dataEquivalente2025).toBe('2025-12-26')
  })

  it('Natal: 25/12/2026 permanece fechado, sem data equivalente e peso 0', async () => {
    // Base 2025 sem movimento registrado no dia 25 (e sem meta) — mas com
    // outros dias para existir base diária.
    registrarDias2025('loja-natal-25', '2025-12', { 24: 50000, 26: 30000, 29: 9984.2 })
    metasMensaisPorLoja['loja-natal-25'] = [{ competencia: '2026-12', meta_1: 1240100 }]

    const res = await proporPesosComBase2025('loja-natal-25', '2026-12')
    const dia25 = res.dias.find((d) => d.dia === 25)!
    expect(dia25.dataEquivalente2025).toBeNull()
    expect(dia25.venda2025).toBe(0)
    expect(dia25.peso).toBe(0)
    expect(dia25.origemPeso).toBe('zero_fechado')
  })

  it('formatarFatorCrescimento formata com sinal e vírgula', () => {
    expect(formatarFatorCrescimento(1.14)).toBe('+14,0% sobre 2025')
    expect(formatarFatorCrescimento(1)).toBe('0,0% sobre 2025')
    expect(formatarFatorCrescimento(0.95)).toBe('-5,0% sobre 2025')
  })
})
