import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { processarPlanilhaCatalogoXlsx, normalizarCategoriaCompras } from '@/services/compras'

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

  it('reconhece aba conjunta L6_L11 mapeando L06 e L11, itens em caps como NUTELLA 500G e seções por categoria', () => {
    // Cria workbook em memória simulando a planilha do usuário com aba L6_L11
    const wb = XLSX.utils.book_new()
    const dadosL6L11 = [
      ['DOCES'], // Seção / Categoria
      ['NUTELLA 500G', 'UN'],
      ['LEITE CONDENSADO MOÇA 395G', 'UN'],
      ['BEBIDAS'], // Nova Seção
      ['SUCO DE LARANJA 1L', 'UN'],
      ['DESCARTÁVEIS'], // Nova Seção
      ['COPO 180ML', 'PCT'],
    ]

    const ws = XLSX.utils.aoa_to_sheet(dadosL6L11)
    XLSX.utils.book_append_sheet(wb, ws, 'L6_L11')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const linhas = processarPlanilhaCatalogoXlsx(buf)

    expect(linhas.length).toBe(4)

    // Nutella 500G não pode ser descartada
    const nutella = linhas.find((l) => l.item.toLowerCase().includes('nutella'))
    expect(nutella).toBeDefined()
    expect(nutella?.categoria).toBe('Doces')
    expect(nutella?.lojas_codigos).toContain('L06')
    expect(nutella?.lojas_codigos).toContain('L11')

    const leite = linhas.find((l) => l.item.toLowerCase().includes('leite condensado'))
    expect(leite).toBeDefined()
    expect(leite?.categoria).toBe('Doces')
    expect(leite?.lojas_codigos).toContain('L06')
    expect(leite?.lojas_codigos).toContain('L11')

    const suco = linhas.find((l) => l.item.toLowerCase().includes('suco'))
    expect(suco).toBeDefined()
    expect(suco?.categoria).toBe('Bebidas')

    const copo = linhas.find((l) => l.item.toLowerCase().includes('copo'))
    expect(copo).toBeDefined()
    expect(copo?.categoria).toBe('Descartável')
  })

  it('reconhece colunas de loja marcadas com X', () => {
    const wb = XLSX.utils.book_new()
    const dados = [
      ['ITEM', 'UNIDADE', 'L01', 'L06', 'L11'],
      ['CAFÉ EM GRÃOS 1KG', 'KG', 'X', '', 'X'],
    ]
    const ws = XLSX.utils.aoa_to_sheet(dados)
    XLSX.utils.book_append_sheet(wb, ws, 'Catálogo Geral')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const linhas = processarPlanilhaCatalogoXlsx(buf)

    expect(linhas.length).toBe(1)
    expect(linhas[0].lojas_codigos).toEqual(['L01', 'L11'])
  })
})
