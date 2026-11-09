import { describe, it, expect } from 'vitest'
import {
  calcularIndiceCrescimentoAnoAnterior,
  calcularMetaDiaTmTickets,
  aplicarMetasTmTicketsNaDistribuicao,
} from './metasDistribuicaoTmTicketsService'

describe('metasDistribuicaoTmTicketsService', () => {
  describe('calcularIndiceCrescimentoAnoAnterior', () => {
    it('calcula índice corretamente quando meta e realizado são válidos', () => {
      // Ex: Meta 110.000 vs Realizado ano anterior 100.000 = 1,10 (crescimento de 10%)
      const indice = calcularIndiceCrescimentoAnoAnterior(110000, 100000)
      expect(indice).toBe(1.1)
    })

    it('calcula índice de decrescimento corretamente', () => {
      // Ex: Meta 90.000 vs Realizado ano anterior 100.000 = 0,90 (-10%)
      const indice = calcularIndiceCrescimentoAnoAnterior(90000, 100000)
      expect(indice).toBe(0.9)
    })

    it('retorna null se meta ou realizado for zero ou negativo', () => {
      expect(calcularIndiceCrescimentoAnoAnterior(0, 100000)).toBeNull()
      expect(calcularIndiceCrescimentoAnoAnterior(100000, 0)).toBeNull()
      expect(calcularIndiceCrescimentoAnoAnterior(-5000, 100000)).toBeNull()
    })
  })

  describe('calcularMetaDiaTmTickets', () => {
    it('aplica índice sobre TM histórico mensal e deriva tickets pelo faturamento do dia', () => {
      // Exemplo real da L01 nov/2026:
      // TM histórico nov/2025 = 42,15. Realizado nov/2025 = 374.008,61. Meta nov/2026 = 415.000.
      // Índice = 415000 / 374008.61 = 1,10959...
      // TM meta do mês = 42.15 * 1.10959 = ~46.77
      // Dia com meta R$ 12.981: tickets = 12981 / 46.77 = ~277 tickets (casa das centenas, nunca 1-2!)
      const indice = 415000 / 374008.61
      const res = calcularMetaDiaTmTickets({
        dia: 1,
        tmHistoricoMensal: 42.15,
        indice,
        metaFaturamentoDia: 12981,
        anoHistorico: 2025,
      })

      expect(res.temHistorico).toBe(true)
      expect(res.origem).toBe('automatico_ano_anterior')
      expect(res.metaTmDia).toBeCloseTo(46.77, 1)
      expect(res.metaTicketsDia).toBeGreaterThanOrEqual(270)
      expect(res.metaTicketsDia).toBeLessThanOrEqual(285)
      // Coerência matemática: TM * tickets ≈ faturamento
      expect(Math.abs(res.metaTmDia * res.metaTicketsDia - 12981)).toBeLessThan(50)
    })

    it('retorna campos vazios/zerados com texto de apoio quando dia não tem histórico', () => {
      const res = calcularMetaDiaTmTickets({
        dia: 15,
        tmHistoricoMensal: 0,
        indice: 1.1,
        metaFaturamentoDia: 2500,
        anoHistorico: 2025,
      })

      expect(res.temHistorico).toBe(false)
      expect(res.origem).toBe('sem_historico')
      expect(res.metaTmDia).toBe(0)
      expect(res.metaTicketsDia).toBe(0)
      expect(res.textoApoio).toBe('sem histórico 2025')
    })
  })

  describe('aplicarMetasTmTicketsNaDistribuicao', () => {
    it('preserva valores manuais previamente editados', () => {
      const dist = [
        {
          dia_mes: 1,
          meta_faturamento_dia: 1000,
          meta_tm_dia: 80.0, // manual
          meta_tickets_dia: 12, // manual
        },
        {
          dia_mes: 2,
          meta_faturamento_dia: 1100,
          meta_tm_dia: 0, // zerado
          meta_tickets_dia: 0,
        },
      ]

      const histMap = new Map([
        [1, { ticketMedio: 50.0, quantidadeTickets: 20 }],
        [2, { ticketMedio: 50.0, quantidadeTickets: 20 }],
      ])

      const res = aplicarMetasTmTicketsNaDistribuicao(dist, histMap, 1.1)

      // Dia 1 preservou manual
      expect(res[0].meta_tm_dia).toBe(80.0)
      expect(res[0].meta_tickets_dia).toBe(12)

      // Dia 2 preencheu automático: TM = 50 * 1.1 = 55, tickets = 1100 / 55 = 20
      expect(res[1].meta_tickets_dia).toBe(20)
      expect(res[1].meta_tm_dia).toBe(55.0)
    })

    it('marca textoApoioTmTickets quando sem histórico', () => {
      const dist = [
        {
          dia_mes: 1,
          meta_faturamento_dia: 1000,
          meta_tm_dia: 0,
          meta_tickets_dia: 0,
        },
      ]

      const histMap = new Map() // vazio

      const res = aplicarMetasTmTicketsNaDistribuicao(dist, histMap, 1.1)
      expect(res[0].temHistoricoTmTickets).toBe(false)
      expect(res[0].textoApoioTmTickets).toBe('sem histórico 2025')
      expect(res[0].meta_tm_dia).toBe(0)
      expect(res[0].meta_tickets_dia).toBe(0)
    })
  })
})
