import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  parseWorkbookDespesasFornecedores,
  separarLista,
  normalizarNomeMarca,
} from './despesasImportParser'

describe('despesasImportParser', () => {
  it('normaliza marcas corretamente', () => {
    expect(normalizarNomeMarca('Cacau Show')).toBe('Cacau Show')
    expect(normalizarNomeMarca('Havaianas')).toBe('Havaianas')
    expect(normalizarNomeMarca('Pingo Doce')).toBe('Pingo Doce')
    expect(normalizarNomeMarca('Under Down')).toBe('Under Down')
    expect(normalizarNomeMarca('Outra')).toBe('Todas')
  })

  it('separa lista com múltiplos delimitadores', () => {
    expect(separarLista('L1, L2; L5\nL7')).toEqual(['L1', 'L2', 'L5', 'L7'])
    expect(separarLista('')).toEqual([])
    expect(separarLista(null)).toEqual([])
  })

  it('localiza cabeçalhos por nome, ignora números puros e linhas de total', () => {
    // Monta workbook simulando planilha real com colunas deslocadas em cabeçalho não na linha 0
    const wb = XLSX.utils.book_new()

    // Aba Despesas unificadas
    const dadosDespesas = [
      ['RELATÓRIO DE DESPESAS', '', '', '', ''],
      ['Subtítulo informativo', '', '', '', ''],
      // Linha de cabeçalho (idx 2)
      [
        'Descrição padronizada',
        'Grupo de despesas',
        'Marcas',
        'Lojas',
        'Códigos originais',
        'Variações encontradas',
      ],
      // Linha válida
      [
        'Aluguel fixo Loja',
        'Custo de ocupação',
        'Cacau Show, Havaianas',
        'L1, L2',
        '600',
        'Aluguel fixo; Aluguel min',
      ],
      // Linha espúria/numérica que o parser anterior gravava errada ("100", "200", "COD.")
      ['100', 'GRUPO DE DESPESAS', '2', 'Salários fixos', '', ''],
      ['COD.', 'Grupo', '12', 'Lojas', '', ''],
      // Linha válida 2
      ['Energia elétrica', 'Utilidades e consumo', 'Todas', 'Todas', '601', 'Luz; Enel'],
      // Linha de total que deve ser ignorada
      ['Total geral', '15000', '', '', '', ''],
    ]

    const wsDespesas = XLSX.utils.aoa_to_sheet(dadosDespesas)
    XLSX.utils.book_append_sheet(wb, wsDespesas, 'Despesas unificadas')

    // Aba Fornecedores unificados
    const dadosFornecedores = [
      ['FORNECEDORES CADASTRADOS', '', ''],
      // Cabeçalho (idx 1)
      ['Fornecedor padronizado', 'Marcas', 'Lojas', 'Variações encontradas'],
      ['NOBELPACK EMBALAGENS', 'Cacau Show', 'L1, L2, L5', 'NOBEL PACK; NOBELPACK EMBALAGENS LTDA'],
      ['Total', '', '', ''],
    ]

    const wsForn = XLSX.utils.aoa_to_sheet(dadosFornecedores)
    XLSX.utils.book_append_sheet(wb, wsForn, 'Fornecedores unificados')

    const res = parseWorkbookDespesasFornecedores(wb)

    expect(res.sucesso).toBe(true)
    expect(res.despesas.length).toBe(2)
    expect(res.despesas[0].descricaoPadronizada).toBe('Aluguel fixo Loja')
    expect(res.despesas[0].grupos).toContain('Custo de ocupação')
    expect(res.despesas[0].marcas).toEqual(['Cacau Show', 'Havaianas'])
    expect(res.despesas[1].descricaoPadronizada).toBe('Energia elétrica')

    // Verifica se ignorou '100' e 'COD.'
    const encontrouNumero = res.despesas.some(
      (d) => d.descricaoPadronizada === '100' || d.descricaoPadronizada === 'COD.',
    )
    expect(encontrouNumero).toBe(false)

    // Verifica fornecedores
    expect(res.fornecedores.length).toBe(1)
    expect(res.fornecedores[0].fornecedorPadronizado).toBe('NOBELPACK EMBALAGENS')
    expect(res.fornecedores[0].marcas).toEqual(['Cacau Show'])
  })
})
