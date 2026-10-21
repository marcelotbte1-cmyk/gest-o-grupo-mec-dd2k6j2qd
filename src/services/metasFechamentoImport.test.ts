import { describe, it, expect } from 'vitest'
import {
  extrairMetadadosNomeArquivo,
  identificarLayoutLoja,
  parseNumeroMoedaFechamento,
  normalizarRotuloLinha,
} from './metasFechamentoImport'

describe('metasFechamentoImport - Testes Unitários', () => {
  describe('extrairMetadadosNomeArquivo', () => {
    it('deve extrair corretamente L1, agosto/2026 do nome do Layout A', () => {
      const res = extrairMetadadosNomeArquivo('FECHAMENTO DE CAIXA.L1.AGO.26.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L1')
      expect(res.mes).toBe(8)
      expect(res.ano).toBe(2026)
      expect(res.competencia).toBe('2026-08')
    })

    it('deve extrair com sufixo ou hash (ex do storage supabase)', () => {
      const res = extrairMetadadosNomeArquivo('fechamento-de-caixa.l1.ago.26-b50f7.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L1')
      expect(res.mes).toBe(8)
      expect(res.ano).toBe(2026)
      expect(res.competencia).toBe('2026-08')
    })

    it('deve extrair corretamente L3, outubro/2025 do Layout B', () => {
      const res = extrairMetadadosNomeArquivo('fechamento-de-caixa.l3.out.25-7c812.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L3')
      expect(res.mes).toBe(10)
      expect(res.ano).toBe(2025)
      expect(res.competencia).toBe('2025-10')
    })

    it('deve extrair corretamente L6, maio/2026 do Layout C', () => {
      const res = extrairMetadadosNomeArquivo('fechamento-de-caixa.l6.mai.26-bafe3.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L6')
      expect(res.mes).toBe(5)
      expect(res.ano).toBe(2026)
      expect(res.competencia).toBe('2026-05')
    })

    it('deve extrair loja com 2 dígitos ex.: L11, L10, L04', () => {
      const res11 = extrairMetadadosNomeArquivo('FECHAMENTO DE CAIXA.L11.SET.26.xlsx')
      expect(res11.sucesso).toBe(true)
      expect(res11.lojaCodigo).toBe('L11')
      expect(res11.mes).toBe(9)
      expect(res11.ano).toBe(2026)

      const res04 = extrairMetadadosNomeArquivo('FECHAMENTO DE CAIXA.L04.DEZ.25.xlsx')
      expect(res04.sucesso).toBe(true)
      expect(res04.lojaCodigo).toBe('L4')
      expect(res04.mes).toBe(12)
      expect(res04.ano).toBe(2025)
    })

    it('deve falhar amigavelmente para arquivo fora do padrão', () => {
      const res = extrairMetadadosNomeArquivo('relatorio_vendas_geral.xlsx')
      expect(res.sucesso).toBe(false)
      expect(res.erro).toContain('Não foi possível extrair loja, mês e ano')
    })
  })

  describe('identificarLayoutLoja', () => {
    it('L1, L2, L5, L7, L8 devem ser Layout A', () => {
      expect(identificarLayoutLoja('L1')).toBe('LAYOUT_A')
      expect(identificarLayoutLoja('L2')).toBe('LAYOUT_A')
      expect(identificarLayoutLoja('L5')).toBe('LAYOUT_A')
      expect(identificarLayoutLoja('L7')).toBe('LAYOUT_A')
      expect(identificarLayoutLoja('L8')).toBe('LAYOUT_A')
      expect(identificarLayoutLoja('Loja 01')).toBe('LAYOUT_A')
    })

    it('L3, L4, L9, L10 devem ser Layout B', () => {
      expect(identificarLayoutLoja('L3')).toBe('LAYOUT_B')
      expect(identificarLayoutLoja('L4')).toBe('LAYOUT_B')
      expect(identificarLayoutLoja('L9')).toBe('LAYOUT_B')
      expect(identificarLayoutLoja('L10')).toBe('LAYOUT_B')
      expect(identificarLayoutLoja('Loja 03')).toBe('LAYOUT_B')
    })

    it('L6, L11 devem ser Layout C', () => {
      expect(identificarLayoutLoja('L6')).toBe('LAYOUT_C')
      expect(identificarLayoutLoja('L11')).toBe('LAYOUT_C')
      expect(identificarLayoutLoja('Loja 06')).toBe('LAYOUT_C')
    })
  })

  describe('parseNumeroMoedaFechamento', () => {
    it('deve converter valores brasileiros com R$ e decimais', () => {
      expect(parseNumeroMoedaFechamento('R$ 15,768.04')).toBe(15768.04)
      expect(parseNumeroMoedaFechamento('R$ 15.768,04')).toBe(15768.04)
      expect(parseNumeroMoedaFechamento('R$ 350,000.00')).toBe(350000)
      expect(parseNumeroMoedaFechamento('R$ 350.000,00')).toBe(350000)
      expect(parseNumeroMoedaFechamento(1234.56)).toBe(1234.56)
    })

    it('deve tolerar #DIV/0!, células vazias e traços retornando zero', () => {
      expect(parseNumeroMoedaFechamento('#DIV/0!')).toBe(0)
      expect(parseNumeroMoedaFechamento('')).toBe(0)
      expect(parseNumeroMoedaFechamento(null)).toBe(0)
      expect(parseNumeroMoedaFechamento(undefined)).toBe(0)
      expect(parseNumeroMoedaFechamento('R$ -')).toBe(0)
      expect(parseNumeroMoedaFechamento('-')).toBe(0)
    })
  })

  describe('normalizarRotuloLinha', () => {
    it('deve normalizar acentos e caixa alta', () => {
      expect(normalizarRotuloLinha('TOTAL DIA')).toBe('TOTAL DIA')
      expect(normalizarRotuloLinha('TIKET MÉDIO')).toBe('TIKET MEDIO')
      expect(normalizarRotuloLinha('% META MEC')).toBe('% META MEC')
    })
  })
})
