import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { processarPlanilhaCatalogoXlsx, normalizarCategoriaCompras } from '@/services/compras'

/** Gera um buffer XLSX em memória a partir de matrizes por aba. */
function workbookBuffer(abas: Array<{ nome: string; dados: any[][] }>): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  for (const aba of abas) {
    const ws = XLSX.utils.aoa_to_sheet(aba.dados)
    XLSX.utils.book_append_sheet(wb, ws, aba.nome)
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

describe('Parser de Catálogo XLSX de Compras Semanais', () => {
  it('normaliza categorias desconhecidas para Mercado em Geral e preserva as 4 oficiais', () => {
    expect(normalizarCategoriaCompras('Bebidas')).toBe('Bebidas')
    expect(normalizarCategoriaCompras('DOCES')).toBe('Doces')
    expect(normalizarCategoriaCompras('Descartável')).toBe('Descartável')
    expect(normalizarCategoriaCompras('Descartáveis')).toBe('Descartável')
    expect(normalizarCategoriaCompras('Limpeza e Higiene')).toBe('Mercado em Geral')
    expect(normalizarCategoriaCompras('Qualquer Coisa')).toBe('Mercado em Geral')
    expect(normalizarCategoriaCompras('')).toBe('Mercado em Geral')
  })

  it('aba Mercado L6 e L11 (nome com espaço duplo): blocos lado a lado, itens L06+L11 e categoria por bloco', () => {
    const buf = workbookBuffer([
      {
        // Simula o layout real: blocos lado a lado [categoria][L6][L11]
        nome: 'Mercado L6 e L11', // espaço duplo intencional: 'Mercado  L6  e  L11'
        dados: [
          [
            'BEBIDA L6/L11',
            '',
            'L6',
            'L11',
            '',
            'DOCES L6/L11',
            '',
            'L6',
            'L11',
            '',
            'MERCADO EM GERAL L6/L11',
            '',
            'L6',
            'L11',
          ],
          [
            'SUCO DE LARANJA 1L',
            '',
            5,
            '',
            '',
            'NUTELLA 500G',
            '',
            3,
            2,
            '',
            'ARROZ 5KG',
            '',
            10,
            '',
          ],
          [
            '',
            '',
            '',
            '',
            '',
            'LEITE CONDENSADO MOÇA 395G',
            '',
            '',
            '',
            '',
            'FEIJÃO CARIOCA 1KG',
            '',
            '',
            4,
          ],
          ['', '', 2, '', '', '', '', '', '', '', '', '', '', ''],
          [
            'CAFÉ TORRADO E MOÍDO 500G',
            '',
            '',
            6,
            '',
            'BISCOITO RECHEADO 130G',
            '',
            8,
            '',
            '',
            'ÓLEO DE SOJA 900ML',
            '',
            6,
            '',
          ],
        ],
      },
    ])

    const linhas = processarPlanilhaCatalogoXlsx(buf)

    // 6 itens distintos (a linha 3 não tem nome de item novo — só quantidade repetida do bloco?)
    const nutella = linhas.find((l) => l.item.toLowerCase().includes('nutella'))
    expect(nutella).toBeDefined()
    expect(nutella?.categoria).toBe('Doces')
    expect(nutella?.lojas_codigos).toContain('L06')
    expect(nutella?.lojas_codigos).toContain('L11')

    const suco = linhas.find((l) => l.item.toLowerCase().includes('suco'))
    expect(suco).toBeDefined()
    expect(suco?.categoria).toBe('Bebidas')
    expect(suco?.lojas_codigos).toEqual(expect.arrayContaining(['L06', 'L11']))

    const arroz = linhas.find((l) => l.item.toLowerCase().includes('arroz'))
    expect(arroz).toBeDefined()
    expect(arroz?.categoria).toBe('Mercado em Geral')

    // Item que só aparece na linha posterior do bloco Bebidas
    const cafe = linhas.find((l) => l.item.toLowerCase().includes('café'))
    expect(cafe).toBeDefined()
    expect(cafe?.categoria).toBe('Bebidas')

    // Nenhum nome de categoria virou item
    expect(linhas.some((l) => /bebida|doce(s)?|mercado em geral/i.test(l.item))).toBe(false)
  })

  it('aba Mercado L1: pares categoria|QTDE, seção no meio do bloco, dedup do par duplicado e lixo ignorado', () => {
    const buf = workbookBuffer([
      {
        nome: 'Mercado L1',
        dados: [
          ['Bebidas', 'QTDE', '', 'Mercado em Geral', 'QTDE', '', 'Bebidas', 'QTDE'],
          ['SUCO DE UVA 1L', 4, '', 'MACARRÃO 500G', 2, '', 'SUCO DE UVA 1L', 4],
          ['...', '', '', '...', '', '', 'ÁGUA MINERAL 500ML', 6],
          ['DESCARTÁVEIS', '', '', '', '', '', '', ''],
          ['COPO 300ML', 10, '', 'SALGADINHO 150G', 5, '', '', ''],
        ],
      },
    ])

    const linhas = processarPlanilhaCatalogoXlsx(buf)

    const suco = linhas.find((l) => l.item.toLowerCase().includes('suco de uva'))
    expect(suco).toBeDefined()
    expect(suco?.lojas_codigos).toEqual(['L01'])
    expect(suco?.categoria).toBe('Bebidas')

    const macarrao = linhas.find((l) => l.item.toLowerCase().includes('macarrão'))
    expect(macarrao).toBeDefined()
    expect(macarrao?.categoria).toBe('Mercado em Geral')
    expect(macarrao?.lojas_codigos).toEqual(['L01'])

    // Seção DESCARTÁVEIS no meio do bloco troca a seção, nunca vira item
    expect(linhas.some((l) => l.item.toLowerCase().includes('descart'))).toBe(false)

    // Célula só com pontos não é item
    expect(linhas.some((l) => l.item === '...' || l.item === '. . .')).toBe(false)

    // Terceiro par duplicado: mesmos itens, sem duplicar
    const qtdSucos = linhas.filter((l) => l.item.toLowerCase().includes('suco de uva')).length
    expect(qtdSucos).toBe(1)
  })

  it('linha com quantidade preenchida e nome em branco é ignorada; itens entram mesmo sem quantidade', () => {
    const buf = workbookBuffer([
      {
        nome: 'Mercado L6 e L11',
        dados: [
          ['DOCES', '', 'L6', 'L11'],
          [12, '', 12, ''], // quantidade sem nome de item: ignorar
          ['PAÇOCA 200G', '', '', ''], // sem quantidade: entra no catálogo
          ['.', '', '', ''], // lixo de pontos: ignorar
        ],
      },
    ])

    const linhas = processarPlanilhaCatalogoXlsx(buf)

    expect(linhas.some((l) => l.item === '12')).toBe(false)
    const pacoca = linhas.find((l) => l.item.toLowerCase().includes('paçoca'))
    expect(pacoca).toBeDefined()
    expect(pacoca?.lojas_codigos).toEqual(expect.arrayContaining(['L06', 'L11']))
    expect(linhas.some((l) => l.item === '.')).toBe(false)
  })

  it('cabeçalho com loja grudada ("BEBIDA L6/L11") sem colunas L6/L11 ao lado: lojas vêm do texto', () => {
    const buf = workbookBuffer([
      {
        nome: 'Mercado L6 e L11',
        dados: [
          ['BEBIDA L6/L11', 'DOCES L6/L11', 'MERCADO L6/L11'],
          ['SUCO DE LARANJA 1L', 'NUTELLA 500G', 'ARROZ 5KG'],
          ['-2922.2.1,', 'DESCARTÁVEIS', ''],
          ['1', '', ''],
        ],
      },
    ])

    const linhas = processarPlanilhaCatalogoXlsx(buf)

    const suco = linhas.find((l) => l.item.toLowerCase().includes('suco'))
    expect(suco?.categoria).toBe('Bebidas')
    expect(suco?.lojas_codigos).toEqual(['L06', 'L11'])

    const nutella = linhas.find((l) => l.item.toLowerCase().includes('nutella'))
    expect(nutella?.categoria).toBe('Doces')

    const arroz = linhas.find((l) => l.item.toLowerCase().includes('arroz'))
    expect(arroz?.categoria).toBe('Mercado em Geral')

    // Corrupto (sem 2 letras) e nomes de seção nunca viram item
    expect(linhas.some((l) => l.item.includes('2922'))).toBe(false)
    expect(linhas.some((l) => /descart/i.test(l.item))).toBe(false)
    expect(linhas.some((l) => l.item === '1')).toBe(false)
  })

  it('abas sem loja reconhecida são ignoradas; aba com colunas L01/L06/L11 com X ainda funciona', () => {
    const buf = workbookBuffer([
      {
        nome: 'Catálogo Geral',
        dados: [
          ['ITEM', 'UNIDADE', 'L01', 'L06', 'L11'],
          ['CAFÉ EM GRÃOS 1KG', 'KG', 'X', '', 'X'],
        ],
      },
      {
        nome: 'Planilha Sem Loja',
        dados: [['ITEM'], ['ARROZ INTEGRAL 1KG']],
      },
    ])

    const linhas = processarPlanilhaCatalogoXlsx(buf)

    const cafe = linhas.find((l) => l.item.toLowerCase().includes('café'))
    expect(cafe).toBeDefined()
    expect(cafe?.lojas_codigos).toEqual(['L01', 'L11'])
    expect(linhas.some((l) => l.item.toLowerCase().includes('arroz'))).toBe(false)
  })
})
