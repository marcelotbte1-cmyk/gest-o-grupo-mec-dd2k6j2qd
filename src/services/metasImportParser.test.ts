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
  it('FALHAR_TESTE', () => {
    expect(1).toBe(2)
  })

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

  it('Blocos anuais empilhados verticalmente (2022 a 2026): detecta ano de cada seção e não assume ano vigente', () => {
    // Simula uma aba L06 (Pingo Doce) com 5 blocos anuais de 2022 a 2026 empilhados
    const wb = XLSX.utils.book_new()
    const l06Matriz: any[][] = [
      // Bloco 2022
      ['2022'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 95000, 99750, 121662.13, 9776, 12.45],
      ['Fevereiro', 105000, 110000, 108124.88, 8470, 12.77],
      // Bloco 2023
      ['2023'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 110000, 115500, 130000.0, 9200, 14.13],
      ['Fevereiro', 115000, 120750, 125000.0, 8900, 14.04],
      // Bloco 2024
      ['2024'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 130000, 136500, 145000.0, 9500, 15.26],
      // Bloco 2025
      ['2025'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 140000, 147000, 155000.0, 9800, 15.82],
      // Bloco 2026
      ['2026'],
      ['Mês', 'Meta 1', 'Meta 2', 'Fat Realizado', 'Tickets', 'TM'],
      ['Janeiro', 160000, 168000, 0, 0, 0],
    ]
    const ws = XLSX.utils.aoa_to_sheet(l06Matriz)
    XLSX.utils.book_append_sheet(wb, ws, 'L6')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)

    expect(abas.length).toBe(1)
    const abaL6 = abas[0]
    expect(abaL6.blocos?.length).toBe(5)

    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 06')
    expect(consol).toBeDefined()

    // Todos os anos de 2022 a 2026 devem existir como registros distintos
    expect(consol?.anosDetectados).toContain(2022)
    expect(consol?.anosDetectados).toContain(2023)
    expect(consol?.anosDetectados).toContain(2024)
    expect(consol?.anosDetectados).toContain(2025)
    expect(consol?.anosDetectados).toContain(2026)

    // O registro de 2022-01 deve ter a meta de 2022 (95.000), e o de 2026-01 deve ter a de 2026 (160.000)
    const jan2022 = consol?.linhas.find((l) => l.competencia === '2022-01')
    expect(jan2022).toBeDefined()
    expect(jan2022?.meta_1).toBe(95000)
    expect(jan2022?.realizado_faturamento).toBe(121662.13)

    const jan2026 = consol?.linhas.find((l) => l.competencia === '2026-01')
    expect(jan2026).toBeDefined()
    expect(jan2026?.meta_1).toBe(160000) // Metas reais de 2026, NÃO as de 2022!
  })

  it('Havaianas (L04, L09, L10): lê cabeçalhos mesclados, PIN como volume e metas não zeradas', () => {
    // Simula layout real de Havaianas com PIN, colunas mescladas de faturamento e metas 1/2/3
    const wb = XLSX.utils.book_new()
    const l04Matriz: any[][] = [
      ['2024'],
      [
        'Mês',
        'Meta 1',
        'Meta 2',
        'Meta 3',
        'Fat Realizado',
        'Tickets',
        'TM',
        'Volume PIN',
        'PM',
        'P/A',
      ],
      ['Janeiro', 90000, 95000, 100000, 88473, 1350, 65.54, 1753, 50.47, 1.3],
      ['Fevereiro', 85000, 90000, 95000, 80627, 1087, 74.17, 1555, 51.85, 1.43],
      ['2025'],
      ['Mês', 'Meta 1', 'Meta 2', 'Meta 3', 'Fat Realizado', 'Tickets', 'TM', 'PIN', 'PM', 'P/A'],
      ['Janeiro', 100000, 105000, 110000, 95216, 1307, 72.85, 1882, 50.59, 1.44],
    ]
    const ws = XLSX.utils.aoa_to_sheet(l04Matriz)
    XLSX.utils.book_append_sheet(wb, ws, 'L4')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 04')
    expect(consol).toBeDefined()

    const linhas = consol?.linhas || []
    expect(linhas.length).toBe(3)

    // Metas NÃO podem ficar zeradas!
    for (const l of linhas) {
      expect(l.meta_1).toBeGreaterThan(0)
      expect(l.meta_2).toBeGreaterThan(0)
      expect(l.meta_3).toBeGreaterThan(0)
      expect(l.realizado_faturamento).toBeGreaterThan(0)
      expect(l.realizado_volume).toBeGreaterThan(0) // PIN lido como volume
      expect(l.realizado_pm).toBeGreaterThan(0)
      expect(l.realizado_pa).toBeGreaterThan(0)
    }

    expect(linhas[0].competencia).toBe('2024-01')
    expect(linhas[0].meta_1).toBe(90000)
    expect(linhas[0].meta_2).toBe(95000)
    expect(linhas[0].meta_3).toBe(100000)
    expect(linhas[0].realizado_volume).toBe(1753)

    expect(linhas[2].competencia).toBe('2025-01')
    expect(linhas[2].meta_1).toBe(100000)
    expect(linhas[2].realizado_volume).toBe(1882)
  })

  it('Under Down (L03): lê cabeçalhos mesclados, metas 1/2/3, TM e descontos sem zerar metas', () => {
    // Simula layout real de Under Down com cabeçalhos mesclados tipo "Meta Fat 1" ou linha dupla
    const wb = XLSX.utils.book_new()
    const l03Matriz: any[][] = [
      ['2023'],
      [
        'Mês',
        'Meta Fat 1',
        'Meta Fat 2',
        'Meta Fat 3',
        'Faturamento Realizado',
        'Tickets',
        'TM',
        'Desconto R$',
        '% Desconto',
      ],
      ['Janeiro', 75000, 80000, 85000, 68978.21, 212, 415.53, 16805, '24.36%'],
      ['2024'],
      ['Mês', 'Meta 1', 'Meta 2', 'Meta 3', 'Realizado', 'Tickets', 'TM', 'Desconto', '% Desc'],
      ['Janeiro', 90000, 95000, 100000, 85000, 240, 420.0, 12000, 0.12],
    ]
    const ws = XLSX.utils.aoa_to_sheet(l03Matriz)
    XLSX.utils.book_append_sheet(wb, ws, 'L3')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 2026)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 03')
    expect(consol).toBeDefined()

    const linhas = consol?.linhas || []
    expect(linhas.length).toBe(2)

    // Metas NÃO podem ficar zeradas na Under Down!
    expect(linhas[0].meta_1).toBe(75000)
    expect(linhas[0].meta_2).toBe(80000)
    expect(linhas[0].meta_3).toBe(85000)
    expect(linhas[0].realizado_faturamento).toBe(68978.21)
    expect(linhas[0].realizado_tickets).toBe(212)
    expect(linhas[0].realizado_tm).toBe(415.53)
    expect(linhas[0].realizado_desconto_valor).toBe(16805)
    expect(linhas[0].realizado_desconto_percentual).toBe(24.36)

    expect(linhas[1].competencia).toBe('2024-01')
    expect(linhas[1].meta_1).toBe(90000)
    expect(linhas[1].meta_2).toBe(95000)
    expect(linhas[1].meta_3).toBe(100000)
    expect(linhas[1].realizado_desconto_percentual).toBe(12)
  })

  it('Sinaliza erro quando ano não for detectável em vez de assumir cegamente o ano vigente', () => {
    // Linha sem nenhum ano no bloco, sem ano na competência e sem ano na linha
    const colunas = ['Mês', 'Meta 1', 'Realizado']
    const map = autoMapearColunas(colunas, 'cacau_pingo')

    const linhas = processarLinhasMapeadas(
      [{ Mês: 'Janeiro', 'Meta 1': '100000', Realizado: '105000' }],
      map,
      0, // sem ano padrão
    )

    expect(linhas[0].statusValido).toBe(false)
    expect(linhas[0].erros.some((e) => e.includes('Ano não identificado'))).toBe(true)
  })

  it('Não descarta títulos de blocos históricos com prefixos como "Realizado 2022" ou "Faturamento 2023"', () => {
    const wb = XLSX.utils.book_new()
    const matrizHistorica: any[][] = [
      ['Realizado 2022'],
      ['Mês', 'Meta 1', 'Realizado Fat', 'Tickets'],
      ['Janeiro', 50000, 48000, 800],
      ['Faturamento 2023'],
      ['Mês', 'Meta 1', 'Realizado Fat', 'Tickets'],
      ['Janeiro', 60000, 62000, 950],
      ['Histórico 2024'],
      ['Mês', 'Meta 1', 'Realizado Fat', 'Tickets'],
      ['Janeiro', 70000, 69000, 1100],
      ['Metas 2025'],
      ['Mês', 'Meta 1', 'Realizado Fat', 'Tickets'],
      ['Janeiro', 80000, 81000, 1200],
      ['2026'],
      ['Mês', 'Meta 1', 'Realizado Fat', 'Tickets'],
      ['Janeiro', 90000, 0, 0],
    ]
    const ws = XLSX.utils.aoa_to_sheet(matrizHistorica)
    XLSX.utils.book_append_sheet(wb, ws, 'L1')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 0)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 01')
    expect(consol).toBeDefined()

    const linhas = consol?.linhas || []
    expect(linhas.length).toBe(5)
    expect(linhas.map((l) => l.competencia)).toEqual([
      '2022-01',
      '2023-01',
      '2024-01',
      '2025-01',
      '2026-01',
    ])
    expect(linhas[0].meta_1).toBe(50000)
    expect(linhas[0].realizado_faturamento).toBe(48000)
    expect(linhas[1].meta_1).toBe(60000)
    expect(linhas[2].meta_1).toBe(70000)
    expect(linhas[3].meta_1).toBe(80000)
    expect(linhas[4].meta_1).toBe(90000)
  })

  it('Havaianas com cabeçalhos mesclados em duas linhas propaga Metas e Realizado para as subcolunas', () => {
    // Linha 1: [null, 'Metas', null, null, null, 'Realizado', null, null]
    // Linha 2: ['Mês', 'R$', 'Volume', 'PM', 'PA', 'R$', 'Volume', 'PM']
    const wb = XLSX.utils.book_new()
    const matrizHavaianasDuplaLinha: any[][] = [
      ['2025'],
      ['', 'Metas', '', '', '', 'Realizado', '', ''],
      ['Mês', 'R$', 'Volume', 'PM', 'PA', 'R$', 'Volume', 'PM'],
      ['Janeiro', 85000, 1500, 56.6, 1.45, 83200, 1480, 56.2],
    ]
    const ws = XLSX.utils.aoa_to_sheet(matrizHavaianasDuplaLinha)
    XLSX.utils.book_append_sheet(wb, ws, 'L9')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 0)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 09')
    expect(consol).toBeDefined()

    const linhas = consol?.linhas || []
    expect(linhas.length).toBe(1)
    expect(linhas[0].competencia).toBe('2025-01')
    expect(linhas[0].meta_1).toBe(85000)
    expect(linhas[0].meta_volume).toBe(1500)
    expect(linhas[0].meta_pm).toBe(56.6)
    expect(linhas[0].meta_pa).toBe(1.45)
    expect(linhas[0].realizado_faturamento).toBe(83200)
    expect(linhas[0].realizado_volume).toBe(1480)
    expect(linhas[0].realizado_pm).toBe(56.2)
  })

  it('Reconciliação L10 e L11 impede contaminação cruzada de marca entre Havaianas e Cacau', () => {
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

    // Aba "L11" deve casar estritamente com Loja 11
    const matchL11 = reconciliarAbaComLoja('L11', lojasReconciliacao)
    expect(matchL11?.id).toBe('716768w77891m2u')
    expect(matchL11?.codigo).toBe('Loja 11')

    // Aba "L10" deve casar estritamente com Loja 10
    const matchL10 = reconciliarAbaComLoja('L10', lojasReconciliacao)
    expect(matchL10?.id).toBe('rkgcjbp5x4gd2bu')
    expect(matchL10?.codigo).toBe('Loja 10')

    // Se vier aba nomeada "Cacau Vale Sul", NÃO pode casar com Loja 10
    const matchCacau = reconciliarAbaComLoja('Cacau Vale Sul', lojasReconciliacao)
    expect(matchCacau?.id).toBe('716768w77891m2u')

    // Se vier aba nomeada "Havaianas Vale Sul", NÃO pode casar com Loja 11
    const matchHav = reconciliarAbaComLoja('Havaianas Vale Sul', lojasReconciliacao)
    expect(matchHav?.id).toBe('rkgcjbp5x4gd2bu')
  })

  it('NUNCA assume ano 2026 silenciosamente se o bloco anual ou competência não tiver ano', () => {
    // Linha com mês apenas "Janeiro" e sem indicação de ano em lugar nenhum
    const linhas = processarLinhasMapeadas(
      [{ mes: 'Janeiro', meta1: 50000 }],
      { competencia: 'mes', meta_1: 'meta1' },
      0, // anoPadrao 0
      mockLojas[0],
      'L1',
    )

    expect(linhas.length).toBe(1)
    expect(linhas[0].ano).toBe(0)
    expect(linhas[0].statusValido).toBe(false)
    expect(linhas[0].competencia).toBe('ano_indefinido-01')
    expect(linhas[0].erros).toEqual(
      expect.arrayContaining([expect.stringContaining('Ano indefinido')]),
    )
  })

  it('Leitura de múltiplos blocos verticais 2022 a 2026 na mesma aba preserva todos os 5 anos', () => {
    const wb = XLSX.utils.book_new()
    const matriz5Anos: any[][] = [
      ['Realizado 2022'],
      ['Mês', 'Meta 1', 'Realizado Fat'],
      ['Janeiro', 45000, 44000],
      ['Fevereiro', 42000, 41000],
      ['Total 2022', 87000, 85000],
      ['Realizado 2023'],
      ['Mês', 'Meta 1', 'Realizado Fat'],
      ['Janeiro', 52000, 53000],
      ['Fevereiro', 49000, 50000],
      ['Total 2023', 101000, 103000],
      ['Faturamento 2024'],
      ['Mês', 'Meta 1', 'Realizado Fat'],
      ['Janeiro', 61000, 60000],
      ['Fevereiro', 58000, 59000],
      ['Total 2024', 119000, 119000],
      ['Metas 2025'],
      ['Mês', 'Meta 1', 'Realizado Fat'],
      ['Janeiro', 71000, 72000],
      ['Fevereiro', 68000, 67000],
      ['Total 2025', 139000, 139000],
      ['Metas 2026'],
      ['Mês', 'Meta 1', 'Realizado Fat'],
      ['Janeiro', 82000, 0],
      ['Fevereiro', 79000, 0],
      ['Total 2026', 161000, 0],
    ]
    const ws = XLSX.utils.aoa_to_sheet(matriz5Anos)
    XLSX.utils.book_append_sheet(wb, ws, 'L03 Under Down')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 0)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 03')
    expect(consol).toBeDefined()

    const linhas = consol?.linhas || []
    expect(linhas.length).toBe(10)
    expect(consol?.anosDetectados).toEqual([2022, 2023, 2024, 2025, 2026])

    // Valida valores específicos de cada ano
    const jan22 = linhas.find((l) => l.competencia === '2022-01')
    expect(jan22?.meta_1).toBe(45000)
    expect(jan22?.realizado_faturamento).toBe(44000)

    const jan25 = linhas.find((l) => l.competencia === '2025-01')
    expect(jan25?.meta_1).toBe(71000)
    expect(jan25?.realizado_faturamento).toBe(72000)

    const jan26 = linhas.find((l) => l.competencia === '2026-01')
    expect(jan26?.meta_1).toBe(82000)
    expect(jan26?.realizado_faturamento).toBe(0)
  })

  it('Fusão de blocos de metas e realizados separados para a mesma competência na mesma aba', () => {
    // Caso onde o bloco A tem as metas de 2025 e o bloco B tem os realizados de 2025
    const wb = XLSX.utils.book_new()
    const matrizBlocosSeparados: any[][] = [
      ['Metas 2025'],
      ['Mês', 'Meta 1', 'Meta 2', 'Meta 3'],
      ['Janeiro', 50000, 55000, 60000],
      ['Fevereiro', 48000, 52000, 57000],
      ['Total Metas', 98000, 107000, 117000],
      ['Realizado 2025'],
      ['Mês', 'Realizado Fat', 'Tickets'],
      ['Janeiro', 51200, 720],
      ['Fevereiro', 49100, 690],
      ['Total Realizado', 100300, 1410],
    ]
    const ws = XLSX.utils.aoa_to_sheet(matrizBlocosSeparados)
    XLSX.utils.book_append_sheet(wb, ws, 'L4')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const abas = lerWorkbookMetas(buf, mockLojas)
    const resultado = processarTodasAbasLojas(abas, mockLojas, mockModelos, 0)
    const consol = resultado.consolidadoLojas.find((c) => c.loja.codigo === 'Loja 04')
    expect(consol).toBeDefined()

    const linhas = consol?.linhas || []
    expect(linhas.length).toBe(2)

    const jan = linhas.find((l) => l.competencia === '2025-01')
    expect(jan).toBeDefined()
    expect(jan?.meta_1).toBe(50000)
    expect(jan?.meta_2).toBe(55000)
    expect(jan?.meta_3).toBe(60000)
    expect(jan?.realizado_faturamento).toBe(51200)
    expect(jan?.realizado_tickets).toBe(720)
  })
})
