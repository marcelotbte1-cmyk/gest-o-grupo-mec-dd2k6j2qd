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

    it('deve extrair mês+ano colados no nome: FECHAMENTO DE CAIXA.L3.OUT26.xlsx', () => {
      const res = extrairMetadadosNomeArquivo('FECHAMENTO DE CAIXA.L3.OUT26.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L3')
      expect(res.mes).toBe(10)
      expect(res.ano).toBe(2026)
      expect(res.competencia).toBe('2026-10')
      expect(identificarLayoutLoja(res.lojaCodigo)).toBe('LAYOUT_B')
    })

    it('deve extrair mês+ano colados com hash sufixo: FECHAMENTO DE CAIXA.L3.OUT26-14a8f.xlsx', () => {
      const res = extrairMetadadosNomeArquivo('FECHAMENTO DE CAIXA.L3.OUT26-14a8f.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L3')
      expect(res.mes).toBe(10)
      expect(res.ano).toBe(2026)
      expect(res.competencia).toBe('2026-10')
      expect(identificarLayoutLoja(res.lojaCodigo)).toBe('LAYOUT_B')
    })

    it('deve continuar funcionando com separador entre mês e ano (SET.26)', () => {
      const res = extrairMetadadosNomeArquivo('FECHAMENTO DE CAIXA.L11.SET.26.xlsx')
      expect(res.sucesso).toBe(true)
      expect(res.lojaCodigo).toBe('L11')
      expect(res.mes).toBe(9)
      expect(res.ano).toBe(2026)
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

  describe('Resiliência de Abas e Layout Não Identificado', () => {
    const lojasMockL10: Loja[] = [
      {
        id: 'loja_10_id',
        codigo: 'L10',
        nome: 'Havaianas Shopping Patio Pinda',
        apelidos: ['L10', 'LOJA 10'],
      } as any,
    ]

    function criarWorkbookComAbas(abas: Record<string, any[][]>): ArrayBuffer {
      const wb = XLSX.utils.book_new()
      for (const [nomeAba, dados] of Object.entries(abas)) {
        const ws = XLSX.utils.aoa_to_sheet(dados)
        XLSX.utils.book_append_sheet(wb, ws, nomeAba)
      }
      return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    }

    it('quando extração do nome falha, parseFechamentoWorkbook retorna layout "NAO_IDENTIFICADO" em vez de "LAYOUT_A"', () => {
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet([['DADOS']])
      XLSX.utils.book_append_sheet(wb, ws, 'Planilha1')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const parsed = parseFechamentoWorkbook(buffer, 'nome_aleatorio_invalido.xlsx', lojasMockL10)
      expect(parsed.statusValido).toBe(false)
      expect(parsed.layout).toBe('NAO_IDENTIFICADO')
      expect(parsed.layout).not.toBe('LAYOUT_A')
    })

    it('arquivo com dados na aba "Página2" deve ser lido com aviso e vendas reconhecidas', () => {
      const cabecalho = ['DIA', 'DATA']
      for (let d = 1; d <= 30; d++) cabecalho.push(String(d))
      cabecalho.push('TOTAL')

      const linhaTotalDia: any[] = ['TOTAL DIA', '2026-04-01']
      for (let d = 1; d <= 30; d++) linhaTotalDia.push(1000)
      linhaTotalDia.push(30000)

      const linhaMeta1: any[] = ['META 1', '']
      for (let d = 1; d <= 30; d++) linhaMeta1.push(900)
      linhaMeta1.push(27000)

      const buffer = criarWorkbookComAbas({
        Página2: [cabecalho, linhaTotalDia, linhaMeta1],
      })

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L10.ABR.26.xlsx',
        lojasMockL10,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.lojaCodigoOriginal).toBe('L10')
      expect(parsed.layout).toBe('LAYOUT_B')
      expect(parsed.diasComVenda).toBe(30)
      expect(parsed.totalMesLido).toBe(30000)
      const avisoAba = parsed.avisos.find((a) => a.includes('Dados lidos da aba Página2'))
      expect(avisoAba).toBeDefined()
    })

    it('arquivo com abas ["BAZAR", "Página2"] deve ler Página2 e registrar aviso', () => {
      const cabecalho = ['DIA', 'DATA']
      for (let d = 1; d <= 30; d++) cabecalho.push(String(d))
      cabecalho.push('TOTAL')

      const linhaTotalDia: any[] = ['TOTAL DIA', '2026-04-01']
      for (let d = 1; d <= 30; d++) linhaTotalDia.push(1500)
      linhaTotalDia.push(45000)

      const buffer = criarWorkbookComAbas({
        BAZAR: [['Aba secundária sem dados relevantes']],
        Página2: [cabecalho, linhaTotalDia],
      })

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L10.ABR.26.xlsx',
        lojasMockL10,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.diasComVenda).toBe(30)
      expect(parsed.totalMesLido).toBe(45000)
      expect(parsed.avisos.some((a) => a.includes('Dados lidos da aba Página2'))).toBe(true)
      expect(parsed.avisos.some((a) => a.includes('Abas secundárias ignoradas'))).toBe(true)
    })

    it('arquivo com abas ["Planilha1", "BAZAR"] continua priorizando Planilha1', () => {
      const cabecalho = ['DIA', 'DATA']
      for (let d = 1; d <= 30; d++) cabecalho.push(String(d))
      cabecalho.push('TOTAL')

      const linhaTotalDiaP1: any[] = ['TOTAL DIA', '2026-04-01']
      for (let d = 1; d <= 30; d++) linhaTotalDiaP1.push(2000)
      linhaTotalDiaP1.push(60000)

      const buffer = criarWorkbookComAbas({
        Planilha1: [cabecalho, linhaTotalDiaP1],
        BAZAR: [['Conteúdo BAZAR']],
      })

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L10.ABR.26.xlsx',
        lojasMockL10,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.totalMesLido).toBe(60000)
      // Como foi Planilha1 (a prioritária padrão), não gera aviso de "Dados lidos da aba..."
      expect(parsed.avisos.some((a) => a.includes('Dados lidos da aba'))).toBe(false)
      expect(parsed.avisos.some((a) => a.includes('BAZAR'))).toBe(true)
    })

    it('se não encontrar linhas DIA/TOTAL DIA, erro lista as abas encontradas', () => {
      const buffer = criarWorkbookComAbas({
        AbaSemDados: [['Vazio']],
        OutraAba: [['Tambem vazio']],
      })

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L10.ABR.26.xlsx',
        lojasMockL10,
      )

      expect(parsed.statusValido).toBe(false)
      expect(parsed.erroFatal).toContain('AbaSemDados')
      expect(parsed.erroFatal).toContain('OutraAba')
    })
  })

  describe('Alinhamento de dias por dia da semana e validação de total', () => {
    const lojasMockL4: Loja[] = [
      {
        id: 'loja_4_id',
        codigo: 'L4',
        nome: 'Havaianas Taubaté Shopping',
        apelidos: ['L04', 'L4'],
      } as any,
    ]

    function criarWorkbookBuffer(linhas: any[][]): ArrayBuffer {
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(linhas)
      XLSX.utils.book_append_sheet(wb, ws, 'Planilha1')
      return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    }

    it('Caso L04 abr/26: cabeçalho com dias da semana alinha os 30 dias corretamente (dia 1 = Quarta, dia 30 = Quinta) ignorando linha de números defasada', () => {
      // Para Abril/2026 (30 dias):
      // 01/04 = Quarta-feira
      // 30/04 = Quinta-feira
      // Simular cabeçalho real onde a linha de números está defasada (ex: 29, 30, 31, 25, 26...)
      // mas a linha de dias da semana tem QUA, QUI, SEX, SAB, DOM, SEG, TER...
      const diasSemanaNomes = ['QUA', 'QUI', 'SEX', 'SAB', 'DOM', 'SEG', 'TER']
      const linhaDiasSemana: any[] = ['DIA DA SEMANA', '']
      for (let d = 1; d <= 30; d++) {
        const idxSemana = (d - 1) % 7 // 0=QUA, 1=QUI, 2=SEX, 3=SAB, 4=DOM, 5=SEG, 6=TER
        linhaDiasSemana.push(diasSemanaNomes[idxSemana])
      }
      linhaDiasSemana.push('TOTAL')

      // Linha de números deliberadamente defasada
      const linhaNumerosDefasada: any[] = ['DIA', '']
      for (let d = 1; d <= 30; d++) {
        linhaNumerosDefasada.push(((d + 15) % 31) + 1)
      }
      linhaNumerosDefasada.push('')

      const linhaTotalDia: any[] = ['TOTAL DIA', '2026-04-01']
      let somaTotal = 0
      for (let d = 1; d <= 30; d++) {
        // Todo dia tem valor positivo, inclusive dia 30/04
        const valDia = 3000 + d * 50
        linhaTotalDia.push(valDia)
        somaTotal += valDia
      }
      linhaTotalDia.push(somaTotal)

      const linhaMeta1: any[] = ['META 1', '']
      for (let d = 1; d <= 30; d++) linhaMeta1.push(2800)
      linhaMeta1.push(2800 * 30)

      const buffer = criarWorkbookBuffer([
        linhaDiasSemana,
        linhaNumerosDefasada,
        linhaTotalDia,
        linhaMeta1,
      ])

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L4.ABR.26-75401.xlsx',
        lojasMockL4,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.lojaCodigoOriginal).toBe('L4')
      expect(parsed.layout).toBe('LAYOUT_B')
      expect(parsed.dias.length).toBe(30)
      expect(parsed.diasComVenda).toBe(30)

      // Dia 30/04/2026 deve ser aberto e ter o valor do dia 30 (3000 + 30*50 = 4500)
      const dia30 = parsed.dias.find((d) => d.dia === 30)
      expect(dia30).toBeDefined()
      expect(dia30?.aberto).toBe(true)
      expect(dia30?.totalDia).toBe(4500)

      // Total deve bater exatamente com a soma dos dias
      expect(parsed.totalMesLido).toBe(somaTotal)
    })

    it('Validação de divergência: se a coluna TOTAL divergir da soma dos dias diários, registra aviso com o valor da diferença sem quebrar a importação', () => {
      const diasSemanaNomes = ['QUA', 'QUI', 'SEX', 'SAB', 'DOM', 'SEG', 'TER']
      const linhaDiasSemana: any[] = ['DIA DA SEMANA', '']
      for (let d = 1; d <= 30; d++) {
        linhaDiasSemana.push(diasSemanaNomes[(d - 1) % 7])
      }
      linhaDiasSemana.push('TOTAL')

      const linhaTotalDia: any[] = ['TOTAL DIA', '2026-04-01']
      let somaReal = 0
      for (let d = 1; d <= 30; d++) {
        linhaTotalDia.push(1000)
        somaReal += 1000 // 30.000,00
      }
      // Coluna TOTAL com divergência interna da planilha de R$ 104,36
      linhaTotalDia.push(30104.36)

      const buffer = criarWorkbookBuffer([linhaDiasSemana, linhaTotalDia])

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L4.ABR.26.xlsx',
        lojasMockL4,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.dias.length).toBe(30)
      // Deve ter gerado o aviso de divergência
      const avisoDivergencia = parsed.avisos.find((a) =>
        a.includes('Divergência entre somatório diário'),
      )
      expect(avisoDivergencia).toBeDefined()
      expect(avisoDivergencia).toContain('104,36')
    })
  })

  describe('salvarLoteFechamentosRetroativos - Reconciliação de metas_mensais', () => {
    beforeEach(() => {
      vi.restoreAllMocks()
    })

    it('deve recalcular e atualizar metas_mensais com a soma da distribuicao diaria e origem_dados correta', async () => {
      vi.spyOn(pb, 'send').mockRejectedValue(new Error('Endpoint backend indisponível'))

      const updateDistrMock = vi.fn().mockResolvedValue({ id: 'rec_distr_1' })
      const createDistrMock = vi.fn().mockResolvedValue({ id: 'rec_distr_2' })
      const getFullListDistrMock = vi.fn().mockImplementation(({ filter }: any) => {
        // Primeira chamada busca existentes para comparar dias
        // Segunda chamada busca todos da competência para somar
        return Promise.resolve([
          {
            id: 'rec_1',
            data: '2026-04-01 00:00:00.000Z',
            realizado_faturamento_dia: 1500,
            realizado_tickets_dia: 20,
            realizado_volume_dia: 30,
          },
          {
            id: 'rec_2',
            data: '2026-04-02 00:00:00.000Z',
            realizado_faturamento_dia: 2500,
            realizado_tickets_dia: 30,
            realizado_volume_dia: 40,
          },
        ])
      })

      const updateMetasMensaisMock = vi.fn().mockResolvedValue({ id: 'mensal_1' })
      const getFullListMetasMensaisMock = vi.fn().mockResolvedValue([
        {
          id: 'mensal_1',
          realizado_faturamento: 3000,
          realizado_tickets: 50,
          realizado_volume: 70,
        },
      ])

      const collectionMock = vi.fn((colName: string) => {
        if (colName === 'metas_mensais') {
          return {
            getFullList: getFullListMetasMensaisMock,
            update: updateMetasMensaisMock,
          }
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
        nomeArquivo: 'FECHAMENTO DE CAIXA.L4.ABR.26.xlsx',
        lojaCodigoOriginal: 'L4',
        lojaId: 'loja_4_id',
        lojaEncontrada: {
          id: 'loja_4_id',
          codigo: 'L4',
          nome: 'Havaianas Taubaté Shopping',
        } as any,
        mes: 4,
        ano: 2026,
        competencia: '2026-04',
        layout: 'LAYOUT_B',
        linhasReconhecidas: ['TOTAL DIA', 'META 1', 'META 2', 'META 3'],
        diasComVenda: 2,
        totalMesLido: 4000,
        totaisMetasMes: {
          meta1: 90000,
          meta2: 92000,
          meta3: 94000,
        },
        dias: [
          {
            dia: 1,
            dataStr: '2026-04-01',
            aberto: true,
            totalDia: 1500,
            meta1: 1400,
          },
          {
            dia: 2,
            dataStr: '2026-04-02',
            aberto: true,
            totalDia: 2500,
            meta1: 2000,
          },
        ],
        avisos: [],
        statusValido: true,
      }

      const res = await salvarLoteFechamentosRetroativos([arquivoMock], 'user_1')

      expect(res.sucesso).toBe(true)
      expect(collectionMock).toHaveBeenCalledWith('metas_mensais')
      expect(updateMetasMensaisMock).toHaveBeenCalledWith(
        'mensal_1',
        expect.objectContaining({
          realizado_faturamento: 4000,
          origem_dados: 'soma da distribuição diária',
        }),
      )
    })

    it('Caso L1 NOV/25: planilha com cabeçalho repetido por linha e data na coluna 1 alinha corretamente por dia da semana', () => {
      // Simulação do formato da planilha L1 NOV/25:
      // Cabeçalho de dias da semana (SAB, DOM, SEG, TER, QUA, QUI, SEX)
      // Cada linha traz data na coluna 1 e valores alinhados pelo rótulo do dia da semana
      // 01/11/2025 = Sábado -> coluna SAB tem 18.808,12
      // 02/11/2025 = Domingo -> coluna DOM tem 14.828,53
      // 03/11/2025 = Segunda -> dia fechado (coluna SEG tem 0 ou vazio)
      const lojasMockL1: Loja[] = [
        {
          id: 'loja_1_id',
          codigo: 'L1',
          nome: 'Cacau Show Shopping Taubaté',
          apelidos: ['L1', 'L01'],
        } as any,
      ]

      const wb = XLSX.utils.book_new()
      const cabecalho1 = ['DIA', 'DATA', 'SAB', 'DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'TOTAL']
      const linhaDia1 = ['TOTAL DIA', '2025-11-01', 18808.12, '', '', '', '', '', '', 18808.12]
      const linhaDia2 = ['TOTAL DIA', '2025-11-02', '', 14828.53, '', '', '', '', '', 14828.53]
      const linhaDia3 = ['TOTAL DIA', '2025-11-03', '', '', 0, '', '', '', '', 0]
      const linhaTotalMes = ['TOTAL DO MES', '', '', '', '', '', '', '', '', 33636.65]

      const ws = XLSX.utils.aoa_to_sheet([
        cabecalho1,
        linhaDia1,
        linhaDia2,
        linhaDia3,
        linhaTotalMes,
      ])
      XLSX.utils.book_append_sheet(wb, ws, 'Planilha1')
      const buffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

      const parsed = parseFechamentoWorkbook(
        buffer,
        'FECHAMENTO DE CAIXA.L1.NOV.25.xlsx',
        lojasMockL1,
      )

      expect(parsed.statusValido).toBe(true)
      expect(parsed.competencia).toBe('2025-11')
      expect(parsed.mes).toBe(11)
      expect(parsed.ano).toBe(2025)

      // Verificar 01/11 (Sáb), 02/11 (Dom) e 03/11 (Seg)
      const dia1 = parsed.dias.find((d) => d.dia === 1)
      const dia2 = parsed.dias.find((d) => d.dia === 2)
      const dia3 = parsed.dias.find((d) => d.dia === 3)

      expect(dia1).toBeDefined()
      expect(dia1?.totalDia).toBe(18808.12)
      expect(dia1?.aberto).toBe(true)

      expect(dia2).toBeDefined()
      expect(dia2?.totalDia).toBe(14828.53)
      expect(dia2?.aberto).toBe(true)

      expect(dia3).toBeDefined()
      expect(dia3?.totalDia).toBe(0)
      expect(dia3?.aberto).toBe(false)

      // Total lido bate com o total da planilha (33636.65)
      expect(parsed.totalMesLido).toBe(33636.65)
    })
  })
})
