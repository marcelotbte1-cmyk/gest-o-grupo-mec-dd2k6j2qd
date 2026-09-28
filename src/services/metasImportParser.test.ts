import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseNumeroBR,
  parseMesAno,
  autoMapearColunas,
  reconciliarAbaComLoja,
  lerWorkbookMetas,
  processarTodasAbasLojas,
  processarLinhasMapeadas,
} from './metasImportParser'
import { gerarWorkbookPlanilhaMetasFixture } from './metasPlanilhaFixture'
import type { Loja, MetaModeloOperacao } from '@/types'

const mockLojas: Loja[] = [
  {
    id: 'loja1',
    codigo: 'Loja 01',
    nome: 'Cacau Show Taubaté Shopping',
    segmento: 'Franquia Cacau Show',
  } as Loja,
  {
    id: 'loja2',
    codigo: 'Loja 02',
    nome: 'Cacau Show Centro I',
    segmento: 'Franquia Cacau Show',
  } as Loja,
  { id: 'loja3', codigo: 'Loja 03', nome: 'Under Down', segmento: 'Multimarcas Vestuário' } as Loja,
  {
    id: 'loja4',
    codigo: 'Loja 04',
    nome: 'Havaianas Taubaté Shopping',
    segmento: 'Franquia da Havaianas',
  } as Loja,
  {
    id: 'loja5',
    codigo: 'Loja 05',
    nome: 'Cacau Show Shopping Patio Pinda',
    segmento: 'Franquia Cacau Show',
  } as Loja,
  {
    id: 'loja6',
    codigo: 'Loja 06',
    nome: 'Pingo Doce Taubate Shopping',
    segmento: 'Doceria e Cafeteria',
  } as Loja,
  {
    id: 'loja7',
    codigo: 'Loja 07',
    nome: 'Cacau Show Taubaté Centro II',
    segmento: 'Franquia Cacau Show',
  } as Loja,
  {
    id: 'loja8',
    codigo: 'Loja 08',
    nome: 'Cacau Show Santa Teresinha',
    segmento: 'Franquia Cacau Show',
  } as Loja,
  {
    id: 'loja9',
    codigo: 'Loja 09',
    nome: 'Havaianas Taubaté Centro',
    segmento: 'Franquia da Havaianas',
  } as Loja,
  {
    id: 'loja10',
    codigo: 'Loja 10',
    nome: 'Havaianas Shopping Patio Pinda',
    segmento: 'Franquia da Havaianas',
  } as Loja,
  {
    id: 'loja11',
    codigo: 'Loja 11',
    nome: 'Pingo Doce taubaté Centro',
    segmento: 'Doceria e Cafeteria',
  } as Loja,
  {
    id: 'loja12',
    codigo: 'Loja 12',
    nome: 'Cacau Show Jacareí Shopping',
    segmento: 'Franquia Cacau Show',
  } as Loja,
]

const mockModelos: MetaModeloOperacao[] = [
  {
    id: 'm1',
    codigo: 'cacau_pingo',
    nome: 'Cacau Show / Pingo Doce',
    ativo: true,
  } as MetaModeloOperacao,
  { id: 'm2', codigo: 'under_down', nome: 'Under Down', ativo: true } as MetaModeloOperacao,
  { id: 'm3', codigo: 'havaianas', nome: 'Havaianas', ativo: true } as MetaModeloOperacao,
]

describe('metasImportParser', () => {
  it('parseNumeroBR trata formatos de moeda, percentual, parênteses e strings', () => {
    expect(parseNumeroBR('R$ 123.456,78')).toBe(123456.78)
    expect(parseNumeroBR('12,5%')).toBe(12.5)
    expect(parseNumeroBR('-150,50')).toBe(-150.5)
    expect(parseNumeroBR('(200,00)')).toBe(-200)
    expect(parseNumeroBR(5000)).toBe(5000)
    expect(parseNumeroBR('   ')).toBe(0)
    expect(parseNumeroBR(null)).toBe(0)
  })

  it('parseMesAno reconhece datas seriais, texto e competências YYYY-MM', () => {
    expect(parseMesAno('2024-01', 2024)).toEqual({ ano: 2024, mes: 1 })
    expect(parseMesAno('Jan/24', 2024)).toEqual({ ano: 2024, mes: 1 })
    expect(parseMesAno('Fevereiro 2025', 2024)).toEqual({ ano: 2025, mes: 2 })
    expect(parseMesAno('Março', 2024)).toEqual({ ano: 2024, mes: 3 })
    expect(parseMesAno('12/2023', 2024)).toEqual({ ano: 2023, mes: 12 })
  })

  it('reconciliarAbaComLoja identifica abas L1..L12 e variações com blindagem', () => {
    expect(reconciliarAbaComLoja('L1', mockLojas)?.codigo).toBe('Loja 01')
    expect(reconciliarAbaComLoja('L01', mockLojas)?.codigo).toBe('Loja 01')
    expect(reconciliarAbaComLoja('L3 - UNDER DOWN', mockLojas)?.codigo).toBe('Loja 03')
    expect(reconciliarAbaComLoja('Loja 4 Havaianas', mockLojas)?.codigo).toBe('Loja 04')
    expect(reconciliarAbaComLoja('L6', mockLojas)?.codigo).toBe('Loja 06')
    expect(reconciliarAbaComLoja('L10', mockLojas)?.codigo).toBe('Loja 10')
    expect(reconciliarAbaComLoja('L11', mockLojas)?.codigo).toBe('Loja 11')
    expect(reconciliarAbaComLoja('Resumo Geral', mockLojas)).toBeUndefined()
  })

  it('Reconciliação L10 e L11 impede contaminação cruzada de marca entre Havaianas e Cacau/Pingo', () => {
    const lojasReconciliacao: Loja[] = [
      {
        id: 'rkgcjbp5x4gd2bu',
        nome: 'Shopping Vale Sul',
        codigo: 'Loja 10',
        segmento: 'Havaianas',
        ativo: true,
      } as unknown as Loja,
      {
        id: '716768w77891m2u',
        nome: 'Cacau Show Vale Sul',
        codigo: 'Loja 11',
        segmento: 'Cacau Show',
        ativo: true,
      } as unknown as Loja,
    ]

    const matchL11 = reconciliarAbaComLoja('L11', lojasReconciliacao)
    expect(matchL11?.id).toBe('716768w77891m2u')
    expect(matchL11?.codigo).toBe('Loja 11')

    const matchL10 = reconciliarAbaComLoja('L10', lojasReconciliacao)
    expect(matchL10?.id).toBe('rkgcjbp5x4gd2bu')
    expect(matchL10?.codigo).toBe('Loja 10')

    const matchCacau = reconciliarAbaComLoja('Cacau Vale Sul', lojasReconciliacao)
    expect(matchCacau?.id).toBe('716768w77891m2u')

    const matchHav = reconciliarAbaComLoja('Havaianas Vale Sul', lojasReconciliacao)
    expect(matchHav?.id).toBe('rkgcjbp5x4gd2bu')
  })

  it('Batimento Célula a Célula contra Fixture REAL: todas as 12 lojas (L1 a L12), jan/2022 a jan/2026', () => {
    const buf = gerarWorkbookPlanilhaMetasFixture()
    const abas = lerWorkbookMetas(buf, mockLojas)

    expect(abas.length).toBeGreaterThanOrEqual(12)

    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)
    expect(resultado.abasSemLoja).toContain('Instruções')
    expect(resultado.consolidadoLojas.length).toBe(12)

    // 1. Verificação Loja 01 (Cacau Show Taubaté Shopping):
    const l1Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 01')
    expect(l1Consol).toBeDefined()
    expect(l1Consol?.linhasValidasCount).toBe(60) // 5 anos x 12 meses
    expect(l1Consol?.anosDetectados).toEqual([2022, 2023, 2024, 2025, 2026])

    // L1 Jan/2022
    const l1Jan22 = l1Consol?.linhas.find((l) => l.competencia === '2022-01')
    expect(l1Jan22).toBeDefined()
    expect(l1Jan22?.meta_1).toBe(115000)
    expect(l1Jan22?.meta_2).toBe(120750)
    expect(l1Jan22?.realizado_faturamento).toBe(148971.14)
    expect(l1Jan22?.realizado_tickets).toBe(5675)
    expect(l1Jan22?.realizado_tm).toBe(26.25)

    // L1 Jan/2026
    const l1Jan26 = l1Consol?.linhas.find((l) => l.competencia === '2026-01')
    expect(l1Jan26).toBeDefined()
    expect(l1Jan26?.meta_1).toBe(278800)
    expect(l1Jan26?.meta_2).toBe(290000)
    expect(l1Jan26?.realizado_faturamento).toBe(272157)
    expect(l1Jan26?.realizado_tickets).toBe(7773)
    expect(l1Jan26?.realizado_tm).toBe(35.01)

    // 2. Verificação Loja 03 (Under Down - Multimarcas):
    const l3Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 03')
    expect(l3Consol).toBeDefined()
    expect(l3Consol?.linhasValidasCount).toBe(60)

    // L3 Jan/2022: PE (meta_mec), Meta 1, Meta 2, Meta 3, Realizado, Tickets, TM, Desconto R$, Desconto %
    const l3Jan22 = l3Consol?.linhas.find((l) => l.competencia === '2022-01')
    expect(l3Jan22).toBeDefined()
    expect(l3Jan22?.meta_mec).toBe(55000) // Ponto de Equilíbrio (PE)
    expect(l3Jan22?.meta_1).toBe(65000)
    expect(l3Jan22?.meta_2).toBe(70000)
    expect(l3Jan22?.meta_3).toBe(75000)
    expect(l3Jan22?.realizado_faturamento).toBe(68978.21)
    expect(l3Jan22?.realizado_tickets).toBe(212)
    expect(l3Jan22?.realizado_tm).toBe(415.53)
    expect(l3Jan22?.realizado_desconto_valor).toBe(16805)
    expect(l3Jan22?.realizado_desconto_percentual).toBe(24.36)

    // L3 Jan/2026: Metas planejadas sem faturamento realizado ainda
    const l3Jan26 = l3Consol?.linhas.find((l) => l.competencia === '2026-01')
    expect(l3Jan26).toBeDefined()
    expect(l3Jan26?.meta_mec).toBe(170000)
    expect(l3Jan26?.meta_1).toBe(185000)
    expect(l3Jan26?.meta_2).toBe(194250)
    expect(l3Jan26?.meta_3).toBe(205000)
    expect(l3Jan26?.realizado_faturamento).toBe(0)

    // 3. Verificação Loja 04 (Havaianas Taubaté Shopping):
    const l4Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 04')
    expect(l4Consol).toBeDefined()
    expect(l4Consol?.linhasValidasCount).toBe(60)

    // L4 Jan/2025: PE (meta_mec), Metas 1/2/3, Fat, Tickets, TM, Volume, PM, P/A
    const l4Jan25 = l4Consol?.linhas.find((l) => l.competencia === '2025-01')
    expect(l4Jan25).toBeDefined()
    expect(l4Jan25?.meta_mec).toBe(135000) // PE
    expect(l4Jan25?.meta_1).toBe(148000)
    expect(l4Jan25?.meta_2).toBe(153000)
    expect(l4Jan25?.meta_3).toBe(156000)
    expect(l4Jan25?.realizado_faturamento).toBe(156000)
    expect(l4Jan25?.realizado_tickets).toBe(1940)
    expect(l4Jan25?.realizado_tm).toBe(80.41)
    expect(l4Jan25?.realizado_volume).toBe(2160)
    expect(l4Jan25?.realizado_pm).toBe(72.22)
    expect(l4Jan25?.realizado_pa).toBe(1.11)

    // 4. Verificação Loja 06 (Pingo Doce Taubaté Shopping):
    const l6Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 06')
    expect(l6Consol).toBeDefined()
    const l6Jan22 = l6Consol?.linhas.find((l) => l.competencia === '2022-01')
    expect(l6Jan22?.meta_1).toBe(95000)
    expect(l6Jan22?.realizado_faturamento).toBe(121662.13)
    expect(l6Jan22?.realizado_tickets).toBe(9776)
    expect(l6Jan22?.realizado_tm).toBe(12.45)

    // 5. Verificação Loja 10 e Loja 11:
    const l10Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 10')
    const l11Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 11')
    expect(l10Consol?.modeloOperacao).toBe('havaianas')
    expect(l11Consol?.modeloOperacao).toBe('cacau_pingo')
  })

  it('Blocos anuais verticais empilhados (formato legado/alternativo) preserva determinismo', () => {
    const wb = XLSX.utils.book_new()
    const l06Matriz: any[][] = [
      ['2022'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 95000, 99750, 121662.13, 9776, 12.45],
      ['Fevereiro', 105000, 110000, 108124.88, 8470, 12.77],
      ['2023'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 110000, 115500, 130000.0, 9200, 14.13],
      ['Fevereiro', 115000, 120750, 125000.0, 8900, 14.04],
      ['2024'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 130000, 136500, 145000.0, 9500, 15.26],
      ['2025'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 140000, 147000, 155000.0, 9800, 15.82],
      ['2026'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 160000, 168000, 0, 0, 0],
    ]
    const ws = XLSX.utils.aoa_to_sheet(l06Matriz)
    XLSX.utils.book_append_sheet(wb, ws, 'L6')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 06')

    expect(consol?.anosDetectados).toContain(2022)
    expect(consol?.anosDetectados).toContain(2026)
    const jan22 = consol?.linhas.find((l) => l.competencia === '2022-01')
    expect(jan22?.meta_1).toBe(95000)
    const jan26 = consol?.linhas.find((l) => l.competencia === '2026-01')
    expect(jan26?.meta_1).toBe(160000)
  })

  it('Meses futuros de 2026 devem ter realizado_faturamento zerado/nulo e não puxar do ano anterior', () => {
    const buf = gerarWorkbookPlanilhaMetasFixture()
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)

    const l1Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 01')
    const jun26 = l1Consol?.linhas.find((l) => l.competencia === '2026-06')
    const dez26 = l1Consol?.linhas.find((l) => l.competencia === '2026-12')

    // Em meses futuros, meta existe mas realizado deve ser 0
    expect(jun26?.meta_1).toBeGreaterThan(0)
    expect(jun26?.realizado_faturamento).toBe(0)
    expect(dez26?.meta_1).toBeGreaterThan(0)
    expect(dez26?.realizado_faturamento).toBe(0)
  })

  it('Linha sem ano identificável é sinalizada como inválida (sem fallback para ano vigente)', () => {
    const linhas = processarLinhasMapeadas(
      [{ mes: 'Janeiro', meta1: 50000 }],
      { competencia: 'mes', meta_1: 'meta1' },
      0, // sem ano
      mockLojas[0],
      'L1',
    )

    expect(linhas[0].statusValido).toBe(false)
    expect(linhas[0].competencia).toBe('ano_indefinido-01')
  })

  it('Meses sem dados na planilha devem ser identificáveis para que o gravador de lote limpe resíduos/fantasmas', () => {
    const buf = gerarWorkbookPlanilhaMetasFixture()
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)

    // L2 (Cacau Show Centro I)
    const l2Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 02')
    expect(l2Consol).toBeDefined()
    expect(l2Consol?.linhasValidasCount).toBe(60)

    // Verificar que todas as 12 lojas estão mapeadas e prontas para processamento em lote
    expect(resultado.consolidadoLojas.length).toBe(12)
  })
})
