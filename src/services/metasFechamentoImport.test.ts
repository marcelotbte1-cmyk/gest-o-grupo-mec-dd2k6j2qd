import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as XLSX from 'xlsx'
import {
  extrairMetadadosNomeArquivo,
  identificarLayoutLoja,
  parseNumeroMoedaFechamento,
  normalizarRotuloLinha,
  parseFechamentoWorkbook,
  salvarLoteFechamentosRetroativos,
  type ArquivoFechamentoParsed,
} from './metasFechamentoImport'
import type { Loja } from '@/types'
import pb from '@/lib/pocketbase/client'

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
    it('deve normalizar acentos, caixa alta e colapsar espaços e hífens', () => {
      expect(normalizarRotuloLinha('TOTAL DIA')).toBe('TOTAL DIA')
      expect(normalizarRotuloLinha('TOTAL   LOJA')).toBe('TOTAL LOJA')
      expect(normalizarRotuloLinha('TOTAL-LOJA')).toBe('TOTAL LOJA')
      expect(normalizarRotuloLinha('TIKET MÉDIO')).toBe('TIKET MEDIO')
      expect(normalizarRotuloLinha('% META MEC')).toBe('% META MEC')
      expect(normalizarRotuloLinha('% META 1')).toBe('% META 1')
      expect(normalizarRotuloLinha('% META 2')).toBe('% META 2')
    })
  })

  describe('parseFechamentoWorkbook - Tolerâncias de Layout e Mapeamento Cacau', () => {
    const lojasMock: Loja[] = [
      {
        id: 'loja_7_id',
        codigo: 'L7',
        nome: 'Cacau Show Taubaté Centro II',
        apelidos: ['L7', 'L07'],
      } as any,
      {
        id: 'loja_8_id',
        codigo: 'L8',
        nome: 'Cacau Show Taubaté Dutra',
        apelidos: ['L8', 'L08'],
      } as any,
    ]

    function criarWorkbookBuffer(linhas: any[][]): ArrayBuffer {
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Planilha1')
      const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
      return buf
    }

    it('Caso L7: deve aceitar TOTAL LOJA, ignorar % META 1 / % META 2 e mapear META 1/META 2 -> MEC/CACAU', () => {
      // FECHAMENTO DE CAIXA.L7.MAI.26.xlsx -> Maio/2026 (31 dias)
      const cabecalho = ['DIA', 'DATA']
      for (let d = 1; d <= 31; d++) cabecalho.push(String(d))
      cabecalho.push('TOTAL')

      const linhaTotalLoja: any[] = ['TOTAL LOJA', '2026-05-01']
      for (let d = 1; d <= 31; d++) linhaTotalLoja.push(1000)
      linhaTotalLoja.push(31000)

      const linhaPercent1: any[] = ['% META 1', '']
      for (let d = 1; d <= 31; d++) linhaPercent1.push('100%')
      linhaPercent1.push('100%')

      const linhaPercent2: any[] = ['% META 2', '']
      for (let d = 1; d <= 31; d++) linhaPercent2.push('80%')
      linhaPercent2.push('80%')

      const linhaMeta1: any[] = ['META 1', '']
      for (let d = 1; d <= 31; d++) linhaMeta1.push(900)
      linhaMeta1.push(27900)

      const linhaMeta2: any[] = ['META 2', '']
      for (let d = 1; d <= 31; d++) linhaMeta2.push(1100)
      linhaMeta2.push(34100)

      const buffer = criarWorkbookBuffer([
        cabecalho,
        linhaTotalLoja,
        linhaPercent1,
        linhaPercent2,
        linhaMeta1,
        linhaMeta2,
      ])

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L7.MAI.26.xlsx',
        lojasMock,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.lojaCodigoOriginal).toBe('L7')
      expect(parsed.layout).toBe('LAYOUT_A')
      expect(parsed.diasComVenda).toBe(31)
      expect(parsed.totalMesLido).toBe(31000)

      // Mapeamento nas lojas da Cacau: META 1 -> META MEC, META 2 -> META CACAU
      expect(parsed.totaisMetasMes.metaMec).toBe(27900)
      expect(parsed.totaisMetasMes.metaCacau).toBe(34100)
      expect(parsed.totaisMetasMes.meta1).toBe(27900)
      expect(parsed.totaisMetasMes.meta2).toBe(34100)

      // Itens diários mapeados
      expect(parsed.dias[0].metaMec).toBe(900)
      expect(parsed.dias[0].metaCacau).toBe(1100)
      expect(parsed.dias[0].meta1).toBe(900)
      expect(parsed.dias[0].meta2).toBe(1100)
      expect(parsed.dias[0].totalDia).toBe(1000)
      expect(parsed.dias[0].aberto).toBe(true)
    })

    it('Caso L8: mês de 30 dias (ABR.26) com 31 colunas de dia (coluna excedente)', () => {
      // FECHAMENTO DE CAIXA.L8.ABR.26.xlsx -> Abril/2026 (30 dias)
      // Traz 31 colunas de dia + TOTAL (coluna 31 é anotações/excedente)
      const cabecalho = ['DIA', 'DATA']
      for (let d = 1; d <= 31; d++) cabecalho.push(String(d))
      cabecalho.push('TOTAL')

      const linhaTotalDia: any[] = ['TOTAL DIA', '2026-04-01']
      for (let d = 1; d <= 30; d++) linhaTotalDia.push(1200)
      linhaTotalDia.push(9999) // coluna 31 excedente
      linhaTotalDia.push(36000) // TOTAL do mês (30 * 1200)

      const linhaMetaMec: any[] = ['META MEC', '']
      for (let d = 1; d <= 30; d++) linhaMetaMec.push(1000)
      linhaMetaMec.push(0)
      linhaMetaMec.push(30000)

      const linhaMetaCacau: any[] = ['META CACAU', '']
      for (let d = 1; d <= 30; d++) linhaMetaCacau.push(1500)
      linhaMetaCacau.push(0)
      linhaMetaCacau.push(45000)

      const buffer = criarWorkbookBuffer([cabecalho, linhaTotalDia, linhaMetaMec, linhaMetaCacau])

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L8.ABR.26.xlsx',
        lojasMock,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.lojaCodigoOriginal).toBe('L8')
      expect(parsed.layout).toBe('LAYOUT_A')
      // Deve ler exatamente 30 dias de Abril
      expect(parsed.dias.length).toBe(30)
      expect(parsed.diasComVenda).toBe(30)
      expect(parsed.totalMesLido).toBe(36000)
      expect(parsed.totaisMetasMes.metaMec).toBe(30000)
      expect(parsed.totaisMetasMes.metaCacau).toBe(45000)

      // Deve registrar aviso sobre a coluna excedente sem descartar silenciosamente
      const avisoExcedente = parsed.avisos.find((a) => a.includes('excedente'))
      expect(avisoExcedente).toBeDefined()
    })
  })

  describe('salvarLoteFechamentosRetroativos - Regra de NÃO gravar metas_mensais', () => {
    beforeEach(() => {
      vi.restoreAllMocks()
    })

    it('NÃO deve chamar a coleção metas_mensais no fallback cliente, gravando apenas metas_distribuicao_diaria', async () => {
      // Mock do pb.send para forçar fallback cliente
      vi.spyOn(pb, 'send').mockRejectedValue(new Error('Endpoint backend indisponível'))

      const updateDistrMock = vi.fn().mockResolvedValue({ id: 'rec_distr_1' })
      const createDistrMock = vi.fn().mockResolvedValue({ id: 'rec_distr_2' })
      const getFullListDistrMock = vi
        .fn()
        .mockResolvedValue([{ id: 'rec_existente', data: '2026-08-01 00:00:00.000Z' }])

      const collectionMock = vi.fn((colName: string) => {
        if (colName === 'metas_mensais') {
          throw new Error(
            'VIOLAÇÃO CRÍTICA: metas_mensais JAMAIS deve ser acessada pela importação retroativa!',
          )
        }
        if (colName === 'metas_distribuicao_diaria') {
          return {
            getFullList: getFullListDistrMock,
            update: updateDistrMock,
            create: createDistrMock,
          }
        }
        if (colName === 'auditoria') {
          return {
            create: vi.fn().mockResolvedValue({ id: 'audit_1' }),
          }
        }
        return {} as any
      })

      vi.spyOn(pb, 'collection').mockImplementation(collectionMock as any)

      const arquivoMock: ArquivoFechamentoParsed = {
        nomeArquivo: 'FECHAMENTO DE CAIXA.L1.AGO.26.xlsx',
        lojaCodigoOriginal: 'L1',
        lojaId: 'loja_1_id',
        lojaEncontrada: {
          id: 'loja_1_id',
          codigo: 'L1',
          nome: 'Cacau Show Taubaté',
        } as any,
        mes: 8,
        ano: 2026,
        competencia: '2026-08',
        layout: 'LAYOUT_A',
        linhasReconhecidas: ['TOTAL DIA', 'META MEC', 'META CACAU'],
        diasComVenda: 1,
        totalMesLido: 1500,
        totaisMetasMes: {
          metaMec: 45000,
          metaCacau: 50000,
        },
        dias: [
          {
            dia: 1,
            dataStr: '2026-08-01',
            aberto: true,
            totalDia: 1500,
            metaMec: 1400,
            metaCacau: 1600,
          },
          {
            dia: 2,
            dataStr: '2026-08-02',
            aberto: false,
            totalDia: 0,
            metaMec: 1400,
            metaCacau: 1600,
          },
        ],
        avisos: [],
        statusValido: true,
      }

      const res = await salvarLoteFechamentosRetroativos([arquivoMock], 'user_1')

      expect(res.sucesso).toBe(true)
      expect(res.arquivosComSucesso).toBe(1)
      expect(res.relatorios[0].diasComVenda).toBe(1)
      expect(res.relatorios[0].diasFechados).toBe(1)
      expect(res.relatorios[0].somaDiasLidos).toBe(1500)
      expect(res.relatorios[0].diasGravados).toBe(2)

      // Garantir que metas_mensais NUNCA foi chamada
      expect(collectionMock).not.toHaveBeenCalledWith('metas_mensais')
      // Garantir que metas_distribuicao_diaria foi chamada
      expect(collectionMock).toHaveBeenCalledWith('metas_distribuicao_diaria')
      // O dia 1 já existia -> update
      expect(updateDistrMock).toHaveBeenCalledTimes(1)
      // O dia 2 não existia -> create
      expect(createDistrMock).toHaveBeenCalledTimes(1)
    })

    it('deve lidar corretamente com Layout B (L3/L4/L9/L10) e Layout C (L6/L11) salvando apenas distribuicao diaria', async () => {
      vi.spyOn(pb, 'send').mockRejectedValue(new Error('Endpoint backend indisponível'))

      const updateDistrMock = vi.fn().mockResolvedValue({ id: 'rec_distr_b' })
      const createDistrMock = vi.fn().mockResolvedValue({ id: 'rec_distr_b2' })
      const getFullListDistrMock = vi.fn().mockResolvedValue([])

      const collectionMock = vi.fn((colName: string) => {
        if (colName === 'metas_mensais') {
          throw new Error('VIOLAÇÃO CRÍTICA: metas_mensais JAMAIS deve ser acessada!')
        }
        if (colName === 'metas_distribuicao_diaria') {
          return {
            getFullList: getFullListDistrMock,
            update: updateDistrMock,
            create: createDistrMock,
          }
        }
        if (colName === 'auditoria') {
          return {
            create: vi.fn().mockResolvedValue({ id: 'audit_b' }),
          }
        }
        return {} as any
      })

      vi.spyOn(pb, 'collection').mockImplementation(collectionMock as any)

      const arquivoLayoutB: ArquivoFechamentoParsed = {
        nomeArquivo: 'FECHAMENTO DE CAIXA.L3.OUT.25.xlsx',
        lojaCodigoOriginal: 'L3',
        lojaId: 'loja_3_id',
        lojaEncontrada: {
          id: 'loja_3_id',
          codigo: 'L3',
          nome: 'Under Down',
        } as any,
        mes: 10,
        ano: 2025,
        competencia: '2025-10',
        layout: 'LAYOUT_B',
        linhasReconhecidas: ['TOTAL DIA', 'META 1', 'META 2', 'META 3'],
        diasComVenda: 1,
        totalMesLido: 2000,
        totaisMetasMes: {
          meta1: 60000,
          meta2: 70000,
          meta3: 80000,
        },
        dias: [
          {
            dia: 1,
            dataStr: '2025-10-01',
            aberto: true,
            totalDia: 2000,
            meta1: 1900,
            meta2: 2200,
            meta3: 2500,
          },
        ],
        avisos: [],
        statusValido: true,
      }

      const res = await salvarLoteFechamentosRetroativos([arquivoLayoutB])
      expect(res.sucesso).toBe(true)
      expect(collectionMock).not.toHaveBeenCalledWith('metas_mensais')
      expect(createDistrMock).toHaveBeenCalledWith(
        expect.objectContaining({
          meta_1_dia: 1900,
          meta_2_dia: 2200,
          meta_3_dia: 2500,
          meta_pe_dia: 1805, // 95% de 1900
        }),
      )
    })
  })
})
