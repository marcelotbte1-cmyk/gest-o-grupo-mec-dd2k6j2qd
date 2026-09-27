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
      ['Janeiro/2024', 100000.00002, 110000, 105000, '5%', 1500, 70],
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
    // Verifica arredondamento de float 100000.00002 -> 100000
    expect(loja1Consol?.linhas[0].meta_1).toBe(100000)

    const loja3Consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 03')
    expect(loja3Consol).toBeDefined()
    expect(loja3Consol?.linhasValidasCount).toBe(2)
  })

  it('Havaianas: mapeamento distingue rigidamente Meta 3 de Realizado Faturamento', () => {
    const colunasHavaianas = [
      'Mês',
      'Meta 1',
      'Meta 2',
      'Meta 3',
      'Fat Realizado',
      'Tickets',
      'TM',
      'Volume',
      'PM',
      'P/A',
    ]
    const map = autoMapearColunas(colunasHavaianas, 'havaianas')
    expect(map.meta_1).toBe('Meta 1')
    expect(map.meta_2).toBe('Meta 2')
    expect(map.meta_3).toBe('Meta 3')
    expect(map.realizado_faturamento).toBe('Fat Realizado')
    expect(map.meta_3).not.toBe(map.realizado_faturamento)

    const linhas = processarLinhasMapeadas(
      [
        {
          Mês: '01/2026',
          'Meta 1': '100.000',
          'Meta 2': '110.000',
          'Meta 3': '120.000',
          'Fat Realizado': '115.000',
          Tickets: 1200,
          TM: 95.83,
          Volume: 1500,
          PM: 76.67,
          'P/A': 1.25,
        },
      ],
      map,
      2026,
    )

    expect(linhas[0].meta_3).toBe(120000)
    expect(linhas[0].realizado_faturamento).toBe(115000)
  })

  it('Under Down: mapeamento correto de TM, % Desconto e Desconto R$', () => {
    const colunasUnderDown = [
      'Mês',
      'Meta 1',
      'Meta 2',
      'Meta 3',
      'Faturamento Realizado',
      'Tickets',
      'TM',
      'Desconto R$',
      '% Desconto',
    ]
    const map = autoMapearColunas(colunasUnderDown, 'under_down')
    expect(map.realizado_tm).toBe('TM')
    expect(map.realizado_desconto_valor).toBe('Desconto R$')
    expect(map.realizado_desconto_percentual).toBe('% Desconto')

    const linhas = processarLinhasMapeadas(
      [
        {
          Mês: '01/2026',
          'Meta 1': '200000',
          'Meta 2': '210000',
          'Meta 3': '220000',
          'Faturamento Realizado': '210000',
          Tickets: '300',
          TM: '700',
          'Desconto R$': '15000',
          '% Desconto': '6.67%',
        },
        {
          Mês: '02/2026',
          'Meta 1': '200000',
          'Meta 2': '210000',
          'Meta 3': '220000',
          'Faturamento Realizado': '210000',
          Tickets: '300',
          TM: '700',
          'Desconto R$': '10000',
          '% Desconto': 0.045, // Como fração do Excel
        },
      ],
      map,
      2026,
    )

    expect(linhas[0].realizado_tm).toBe(700)
    expect(linhas[0].realizado_desconto_percentual).toBe(6.67)
    expect(linhas[0].realizado_desconto_valor).toBe(15000)

    expect(linhas[1].realizado_desconto_percentual).toBe(4.5)
  })

  it('Ignora linhas com Total/Soma deslocadas ou em colunas adjacentes', () => {
    const colunas = ['Mês', 'Meta 1', 'Meta 2', 'Realizado']
    const map = autoMapearColunas(colunas, 'cacau_pingo')

    const linhas = processarLinhasMapeadas(
      [
        { Mês: 'Abril/2026', 'Meta 1': '150000', 'Meta 2': '160000', Realizado: '155000' },
        { Mês: 'Total Geral', 'Meta 1': '680000', 'Meta 2': '720000', Realizado: '650000' },
        { Mês: '', 'Meta 1': 'Total 2026', 'Meta 2': '720000', Realizado: '650000' },
      ],
      map,
      2026,
    )

    expect(linhas.length).toBe(1)
    expect(linhas[0].mes).toBe(4)
    expect(linhas[0].meta_1).toBe(150000)
  })

  it('Histórico multianual (2023, 2024, 2025 e 2026): lê competências com anos anteriores e diferentes formatos', () => {
    const colunas = ['Competência', 'Meta 1', 'Meta 2', 'Realizado Faturamento', 'Tickets', 'TM']
    const map = autoMapearColunas(colunas, 'cacau_pingo')

    const linhasBrutas = [
      // 2023: formato YYYY-MM
      {
        Competência: '2023-01',
        'Meta 1': '80000',
        'Meta 2': '85000',
        'Realizado Faturamento': '82000',
        Tickets: '1000',
        TM: '82',
      },
      {
        Competência: '2023-12',
        'Meta 1': '150000',
        'Meta 2': '160000',
        'Realizado Faturamento': '158000',
        Tickets: '2000',
        TM: '79',
      },
      // 2024: formato MM/YYYY
      {
        Competência: '06/2024',
        'Meta 1': '95000',
        'Meta 2': '100000',
        'Realizado Faturamento': '97000',
        Tickets: '1200',
        TM: '80.83',
      },
      // 2024: formato Jan/24
      {
        Competência: 'Out/24',
        'Meta 1': '90000',
        'Meta 2': '95000',
        'Realizado Faturamento': '92000',
        Tickets: '1100',
        TM: '83.64',
      },
      // 2025: formato Texto "Janeiro 2025"
      {
        Competência: 'Janeiro 2025',
        'Meta 1': '110000',
        'Meta 2': '120000',
        'Realizado Faturamento': '115000',
        Tickets: '1400',
        TM: '82.14',
      },
      // 2025: formato "2025/Dez"
      {
        Competência: '2025/Dez',
        'Meta 1': '180000',
        'Meta 2': '190000',
        'Realizado Faturamento': '185000',
        Tickets: '2200',
        TM: '84.09',
      },
      // 2026: formato mês puro (assume ano padrão 2026)
      {
        Competência: 'Fevereiro',
        'Meta 1': '120000',
        'Meta 2': '130000',
        'Realizado Faturamento': '125000',
        Tickets: '1500',
        TM: '83.33',
      },
    ]

    const linhas = processarLinhasMapeadas(linhasBrutas, map, 2026)
    expect(linhas.length).toBe(7)
    expect(linhas.every((l) => l.statusValido)).toBe(true)

    // Verificar anos
    const anos = linhas.map((l) => l.ano)
    expect(anos).toContain(2023)
    expect(anos).toContain(2024)
    expect(anos).toContain(2025)
    expect(anos).toContain(2026)

    // Verificar competências geradas
    const comps = linhas.map((l) => l.competencia)
    expect(comps).toEqual([
      '2023-01',
      '2023-12',
      '2024-06',
      '2024-10',
      '2025-01',
      '2025-12',
      '2026-02',
    ])

    // Verificar valores numéricos gravados
    expect(linhas[0].realizado_faturamento).toBe(82000)
    expect(linhas[1].realizado_faturamento).toBe(158000)
    expect(linhas[4].meta_1).toBe(110000)
    expect(linhas[5].meta_1).toBe(180000)
  })

  it('Suporta coluna "Ano" e coluna "Mês" separadas na mesma planilha', () => {
    const colunas = ['Ano', 'Mês', 'Meta 1', 'Faturamento Realizado']
    const map = autoMapearColunas(colunas, 'under_down')
    expect(map.ano).toBe('Ano')
    expect(map.competencia).toBe('Mês')

    const linhasBrutas = [
      { Ano: '2023', Mês: 'Janeiro', 'Meta 1': '50000', 'Faturamento Realizado': '48000' },
      { Ano: '2024', Mês: '2', 'Meta 1': '55000', 'Faturamento Realizado': '53000' },
      { Ano: '2025', Mês: 'Dezembro', 'Meta 1': '90000', 'Faturamento Realizado': '92000' },
    ]

    const linhas = processarLinhasMapeadas(linhasBrutas, map, 2026)
    expect(linhas.length).toBe(3)
    expect(linhas[0].competencia).toBe('2023-01')
    expect(linhas[1].competencia).toBe('2024-02')
    expect(linhas[2].competencia).toBe('2025-12')
  })
})
