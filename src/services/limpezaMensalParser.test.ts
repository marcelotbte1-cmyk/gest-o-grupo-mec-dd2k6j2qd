import * as XLSX from 'xlsx'
import { describe, expect, it } from 'vitest'
import {
  capitalizarItemLimpeza,
  detectarSecaoCategoria,
  ehCelulaLixa,
  ehLinhaTotal,
  processarPlanilhaLimpeza,
  resolverColunaLoja,
} from './limpezaMensalParser'
import { normalizarChaveItem, normalizarCodigoLojaLimpeza } from './limpezaMensalTipos'

// Estrutura simulada do layout real da planilha "1 - PEDIDO":
// colunas de loja L1..L11 lado a lado + TOTAL e VALOR/UN a ignorar,
// seção inline LIMPEZA/DESCARTÁVEL em célula única, linha TOTAL não é item.

function montarWorkbookSimulado(grade: string[][]): XLSX.WorkBook {
  const sheet: any = {}
  const cols = Math.max(...grade.map((l) => l.length))
  const letraCol = (n: number): string => {
    let s = ''
    let x = n
    while (x >= 0) {
      s = String.fromCharCode((x % 26) + 65) + s
      x = Math.floor(x / 26) - 1
    }
    return s
  }
  sheet['!ref'] = `A1:${letraCol(cols - 1)}${grade.length}`
  grade.forEach((linha, r) => {
    linha.forEach((valor, c) => {
      if (valor !== '') {
        sheet[`${letraCol(c)}${r + 1}`] = { v: valor, t: 's' }
      }
    })
  })
  return { SheetNames: ['PEDIDO'], Sheets: { PEDIDO: sheet } }
}

describe('limpezaMensalParser — estrutura simulada dos blocos', () => {
  it('normaliza código de loja L1..L11 para L01..L11', () => {
    expect(normalizarCodigoLojaLimpeza('L1')).toBe('L01')
    expect(normalizarCodigoLojaLimpeza('l11')).toBe('L11')
    expect(normalizarCodigoLojaLimpeza('L06')).toBe('L06')
    expect(normalizarCodigoLojaLimpeza('abc')).toBe('')
  })

  it('resolve colunas de loja pelo cabeçalho', () => {
    expect(resolverColunaLoja('L1')).toBe('L01')
    expect(resolverColunaLoja('L11')).toBe('L11')
    expect(resolverColunaLoja('TOTAL')).toBeNull()
    expect(resolverColunaLoja('VALOR/UN')).toBeNull()
    expect(resolverColunaLoja('LOCAL')).toBeNull()
  })

  it('detecta seção inline LIMPEZA / DESCARTÁVEL em célula única', () => {
    expect(detectarSecaoCategoria('LIMPEZA')).toBe('Limpeza')
    expect(detectarSecaoCategoria('DESCARTÁVEL')).toBe('Descartável')
    expect(detectarSecaoCategoria('ÁGUA SANITÁRIA 2L')).toBeNull()
    expect(detectarSecaoCategoria('MATERIAIS DE LIMPEZA')).toBe('Limpeza')
  })

  it('linha TOTAL nunca é item', () => {
    expect(ehLinhaTotal('TOTAL')).toBe(true)
    expect(ehLinhaTotal('Total Geral')).toBe(true)
    expect(ehLinhaTotal('ÁGUA SANITÁRIA')).toBe(false)
  })

  it('célula só com pontos/espaços/travessões é lixo', () => {
    expect(ehCelulaLixa('. . .')).toBe(true)
    expect(ehCelulaLixa('—')).toBe(true)
    expect(ehCelulaLixa('  ')).toBe(true)
    expect(ehCelulaLixa('3')).toBe(false)
    expect(ehCelulaLixa('')).toBe(true)
  })

  it('capitaliza itens em Title Case com conectivos em minúsculas', () => {
    expect(capitalizarItemLimpeza('ÁGUA SANITÁRIA 2L')).toBe('Água Sanitária 2L')
    expect(capitalizarItemLimpeza('PAPEL TOALHA BOBINA DE 200M')).toBe(
      'Papel Toalha Bobina de 200m',
    )
    expect(capitalizarItemLimpeza('SACO DE LIXO 100L')).toBe('Saco de Lixo 100L')
  })

  it('dedup por nome normalizado ignora acentos, caixa e pontuação', () => {
    expect(normalizarChaveItem('Copos Plásticos 300ml')).toBe(
      normalizarChaveItem('COPOS PLASTICOS 300ML'),
    )
    expect(normalizarChaveItem('Saco de Lixo')).not.toBe(normalizarChaveItem('Saco de Papel'))
  })

  it('processarPlanilhaLimpeza extrai itens, troca categoria na seção inline e ignora TOTAL/lixo', () => {
    // grade simulada: [item, L1, L2, L3, TOTAL, VALOR/UN, LOCAL]
    const grade = [
      ['ITEM', 'L1', 'L2', 'L3', 'TOTAL', 'VALOR/UN', 'LOCAL'],
      ['LIMPEZA', '', '', '', '', '', ''],
      ['ÁGUA SANITÁRIA 2L', '3', '.', '', '3', '7,89', 'Atacadão'],
      ['DETERGENTE NEUTRO 500ML', '', '2', '', '2', '2,49', ''],
      ['TOTAL', '3', '2', '', '5', '', ''],
      ['DESCARTÁVEL', '', '', '', '', '', ''],
      ['COPO PLÁSTICO 300ML (PCT)', '5', '', '4', '9', '9,90', 'Distribuidora Central'],
      ['...', '', '', '', '', '', ''],
      ['A', '', '', '', '', '', ''],
      ['SACO DE LIXO 100L', '', '10', '', '10', '24,90', ''],
    ]
    const wb = montarWorkbookSimulado(grade)
    const { itens, contagens, ignorados } = processarPlanilhaLimpeza(wb)

    // ÁGUA SANITÁRIA + DETERGENTE (Limpeza) + COPO + SACO (Descartável); '...' e 'A' fora
    expect(itens.length).toBe(4)
    expect(ignorados).toBe(2)

    const porChave = new Map(itens.map((i) => [normalizarChaveItem(i.item), i]))
    const agua = porChave.get(normalizarChaveItem('Água Sanitária 2L'))
    expect(agua).toBeDefined()
    expect(agua!.categoria).toBe('Limpeza')
    expect(agua!.lojas.has('L01')).toBe(true)
    expect(agua!.lojas.has('L03')).toBe(false)
    expect(agua!.fornecedor).toBe('Atacadão')

    const detergente = porChave.get(normalizarChaveItem('Detergente Neutro 500ml'))
    expect(detergente!.categoria).toBe('Limpeza')
    expect(detergente!.lojas.has('L02')).toBe(true)

    const copo = porChave.get(normalizarChaveItem('Copo Plástico 300ml (Pct)'))
    expect(copo!.categoria).toBe('Descartável')
    expect(copo!.lojas.has('L01')).toBe(true)
    expect(copo!.lojas.has('L03')).toBe(true)
    expect(copo!.fornecedor).toBe('Distribuidora Central')

    const saco = porChave.get(normalizarChaveItem('Saco de Lixo 100L'))
    expect(saco!.categoria).toBe('Descartável')

    expect(contagens.length).toBe(1)
    expect(contagens[0].aba).toBe('PEDIDO')
    expect(contagens[0].itensNoArquivo).toBe(4)
  })

  it('item duplicado em duas linhas faz união de lojas e não duplica', () => {
    const grade = [
      ['ITEM', 'L1', 'L2', 'LOCAL'],
      ['LIMPEZA', '', '', ''],
      ['ÁLCOOL 70% 1L', '2', '', 'Fornecedor A'],
      ['ÁLCOOL 70% 1L', '', '5', ''],
    ]
    const wb = montarWorkbookSimulado(grade)
    const { itens } = processarPlanilhaLimpeza(wb)
    expect(itens.length).toBe(1)
    expect(itens[0].lojas.has('L01')).toBe(true)
    expect(itens[0].lojas.has('L02')).toBe(true)
    expect(itens[0].fornecedor).toBe('Fornecedor A')
  })
})
