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
    it('aplica índice de 1,10 sobre TM e tickets com coerência matemática TM × tickets ≈ faturamento', () => {
      // Histórico 2025: TM = 50,00, Tickets = 20 (Faturamento histórico = 1.000)
      // Índice = 1,10 (+10%)
      // Meta de faturamento do dia = 1.100,00
      const res = calcularMetaDiaTmTickets({
        dia: 1,
        tmHistorico: 50.0,
        ticketsHistorico: 20,
        indice: 1.1,
        metaFaturamentoDia: 1100.0,
        anoHistorico: 2025,
      })

      expect(res.temHistorico).toBe(true)
      expect(res.origem).toBe('automatico_ano_anterior')
      // Tickets = 20 * 1.1 = 22
      expect(res.metaTicketsDia).toBe(22)
      // TM = 1100 / 22 = 50.00 (ou próximo de 50 * 1.1)
      expect(res.metaTmDia).toBe(50.0)
      // Coerência matemática
      expect(Math.round(res.metaTmDia * res.metaTicketsDia)).toBe(1100)
    })

    it('retorna campos vazios/zerados com texto de apoio quando dia não tem histórico', () => {
      const res = calcularMetaDiaTmTickets({
        dia: 15,
        tmHistorico: 0,
        ticketsHistorico: 0,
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

    it('calcula quando apenas TM histórico existe', () => {
      const res = calcularMetaDiaTmTickets({
        dia: 5,
        tmHistorico: 60.0,
        ticketsHistorico: 0,
        indice: 1.1,
        metaFaturamentoDia: 1320.0,
      })

      expect(res.temHistorico).toBe(true)
      // TM com índice = 66,00
      expect(res.metaTmDia).toBe(66.0)
      // Tickets derivados de 1320 / 66 = 20
      expect(res.metaTicketsDia).toBe(20)
    })

    it('calcula quando apenas Tickets histórico existe', () => {
      const res = calcularMetaDiaTmTickets({
        dia: 8,
        tmHistorico: 0,
        ticketsHistorico: 25,
        indice: 1.2,
        metaFaturamentoDia: 1500.0,
      })

      expect(res.temHistorico).toBe(true)
      // Tickets com índice = 25 * 1.2 = 30
      expect(res.metaTicketsDia).toBe(30)
      // TM derivado de 1500 / 30 = 50.00
      expect(res.metaTmDia).toBe(50.0)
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

      // Dia 2 preencheu automático
      expect(res[1].meta_tickets_dia).toBe(22)
      expect(res[1].meta_tm_dia).toBe(50.0)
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
