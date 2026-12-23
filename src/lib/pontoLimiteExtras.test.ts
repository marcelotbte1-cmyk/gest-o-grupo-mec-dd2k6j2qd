import { describe, it, expect } from 'vitest'
import { aplicarLimiteExtrasSaida } from './pontoLimiteExtras'
import { aplicarLimiteExtrasNoLote } from './pontoAutosave'
import type { PontoLancamentoDiario } from '@/types'

const dia = (extra: Partial<PontoLancamentoDiario>): PontoLancamentoDiario => ({
  id: 'd1',
  folha_id: 'f1',
  data: '2026-12-01',
  dia_semana: 'TER',
  dia_ordem: 1,
  ...extra,
})

describe('pontoLimiteExtras — 5x2 jornada 8h (prevista 504min)', () => {
  it('entrada 09:00, almoço 12:00–13:00, saída 21:00 → saída 19:24 (2h extras)', () => {
    const r = aplicarLimiteExtrasSaida(
      dia({
        entrada: '09:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
        saida: '21:00',
      }),
      504,
      12 * 60 - 60,
    )
    expect(r.truncado).toBe(true)
    expect(r.saida).toBe('19:24')
    expect(r.mensagem).toBe('Não é permitido mais de 2h extras diárias — saída ajustada para 19:24')
  })

  it('dia dentro do limite (2h extras exatas) não trunca', () => {
    // 09:00–19:24 com 1h de intervalo = 9h24 = prevista(8:24) + 2h extras
    const r = aplicarLimiteExtrasSaida(
      dia({
        entrada: '09:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
        saida: '19:24',
      }),
      504,
      564,
    )
    expect(r.truncado).toBe(false)
    expect(r.saida).toBe('19:24')
  })
})

describe('pontoLimiteExtras — 5x2 jornada 6h (prevista 432min)', () => {
  it('saída que daria 3h extras trunca para 18:12 (9:12 trabalhadas)', () => {
    // 10:00 entrada, 12:00–13:00 almoço: 3h extras ⇒ 10:00+432+60+120=18:12
    const r = aplicarLimiteExtrasSaida(
      dia({
        entrada: '10:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
        saida: '20:12',
      }),
      432,
      10 * 60 + 12 - 60,
    )
    expect(r.truncado).toBe(true)
    expect(r.saida).toBe('18:12')
  })
})

describe('aplicarLimiteExtrasNoLote (integração no autosave)', () => {
  it('trunca saída e recalcula totais do dia (jornada 8h)', () => {
    const { itens, avisos } = aplicarLimiteExtrasNoLote([
      dia({
        entrada: '09:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
        saida: '21:00',
        jornada_prevista_minutos: 504,
        horas_trabalhadas_minutos: 12 * 60 - 60,
      }),
    ])
    expect(avisos.size).toBe(1)
    const item = itens[0]
    expect(item.saida).toBe('19:24')
    // bruto 10h24 − 1h almoço = 9h24 trabalhadas (prevista 8h24 + 2h extras)
    expect(item.horas_trabalhadas_minutos).toBe(564)
    expect(item.credito_minutos).toBe(120)
    expect(item.debito_minutos).toBe(0)
    expect(item.saldo_dia_minutos).toBe(120)
  })

  it('não altera dia dentro do limite e não gera aviso', () => {
    const original = dia({
      entrada: '09:00',
      intervalo1_saida: '12:00',
      intervalo1_retorno: '13:00',
      saida: '18:24',
      jornada_prevista_minutos: 504,
      horas_trabalhadas_minutos: 504,
    })
    const { itens, avisos } = aplicarLimiteExtrasNoLote([original])
    expect(avisos.size).toBe(0)
    expect(itens[0]).toBe(original)
  })
})
