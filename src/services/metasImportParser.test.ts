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

  it('reconciliarAbaComLoja identifica abas L1..L11 e variações', () => {
    expect(reconciliarAbaComLoja('L1', mockLojas)?.codigo).toBe('Loja 01')
    expect(reconciliarAbaComLoja('L01', mockLojas)?.codigo).toBe('Loja 01')
    expect(reconciliarAbaComLoja('L3 - UNDER DOWN', mockLojas)?.codigo).toBe('Loja 03')
    expect(reconciliarAbaComLoja('Loja 4 Havaianas', mockLojas)?.codigo).toBe('Loja 04')
    expect(reconciliarAbaComLoja('L6', mockLojas)?.codigo).toBe('Loja 06')
    expect(reconciliarAbaComLoja('L10', mockLojas)?.codigo).toBe('Loja 10')
    expect(reconciliarAbaComLoja('Resumo Geral', mockLojas)).toBeUndefined()
  })

  it('autoMapearColunas mapeia colunas padrão sem pegar % vs ano anterior por engano', () => {
    const colunas = [
      'Mês',
      'Meta 1',
      'Meta 2',
      'Fat Realizado',
      '% vs Ano Anterior',
      'Tickets',
      'TM',
      '% Crescimento TM',
    ]
    const map = autoMapearColunas(colunas, 'cacau_pingo')
    expect(map.competencia).toBe('Mês')
    expect(map.meta_1).toBe('Meta 1')
    expect(map.meta_2).toBe('Meta 2')
    expect(map.realizado_faturamento).toBe('Fat Realizado')
    expect(map.realizado_tickets).toBe('Tickets')
    expect(map.realizado_tm).toBe('TM')
    // Não deve mapear '% vs Ano Anterior' para meta nem realizado
    expect(Object.values(map)).not.toContain('% vs Ano Anterior')
  })

  it('lerWorkbookMetas e processarTodasAbasLojas processa multi-abas L1 a L3', () => {
    const wb = XLSX.utils.book_new()

    // Aba L1: cabeçalho na linha 1
    const l1Data = [
      ['RELATORIO METAS CACAU SHOW - LOJA 1'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', '% vs Ano Ant', 'Tickets', 'TM'],
      ['Janeiro/2024', 100000, 110000, 105000, '5%', 1500, 70],
      ['Fevereiro/2024', 120000, 130000, 115000, '-4%', 1600, 71.88],
      ['Total', 220000, 240000, 220000, '0%', 3100, 70.96],
    ]
    const ws1 = XLSX.utils.aoa_to_sheet(l1Data)
    XLSX.utils.book_append_sheet(wb, ws1, 'L1')

    // Aba L3: Under Down
    const l3Data = [
      ['Competência', 'Meta 1', 'Meta 2', 'Meta 3', 'Faturamento', 'Desconto R$', '% Desconto'],
      ['2024-01', 80000, 90000, 100000, 85000, 1500, '1.7%'],
      ['2024-02', 85000, 95000, 105000, 82000, 1200, '1.4%'],
    ]
    const ws3 = XLSX.utils.aoa_to_sheet(l3Data)
    XLSX.utils.book_append_sheet(wb, ws3, 'L3')

    // Aba de Instruções (deve ser ignorada)
    const wsInst = XLSX.utils.aoa_to_sheet([['Instruções de preenchimento']])
    XLSX.utils.book_append_sheet(wb, wsInst, 'Instruções')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abasLidas = lerWorkbookMetas(buf, mockLojas)

    expect(abasLidas.length).toBeGreaterThanOrEqual(2)
    const resultado = processarTodasAbasLojas(abasLidas, mockLojas, mockModelos, 2024)

    expect(resultado.consolidadoLojas.length).toBe(2)
    expect(resultado.abasSemLoja).toContain('Instruções')

    const loja1Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 01')
    expect(loja1Consol).toBeDefined()
    expect(loja1Consol?.linhasValidasCount).toBe(2) // Janeiro e Fevereiro (Total ignorado)
    expect(loja1Consol?.totalFaturamentoRealizado).toBe(220000)

    const loja3Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 03')
    expect(loja3Consol).toBeDefined()
    expect(loja3Consol?.linhasValidasCount).toBe(2)
  })
})
