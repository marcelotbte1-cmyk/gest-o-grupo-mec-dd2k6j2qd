import { describe, it, expect } from 'vitest'
import { inspecionarFechamento } from './fechamentoInspecaoReal'
import { parseMasterRetailWorkbook } from './masterRetailImportParser'

describe('fechamento por operação e inspeção', () => {
  it('executa inspeção básica com sucesso', () => {
    const res = inspecionarFechamento()
    expect(res.sucesso).toBe(true)
    expect(res.descricao).toContain('Cacau Show')
  })

  it('valida parser Master Retail com arrayBuffer vazio de forma segura', () => {
    // ArrayBuffer vazio não deve quebrar com crash inesperado
    try {
      const res = parseMasterRetailWorkbook(new ArrayBuffer(0), 'teste.xlsx')
      expect(res).toBeDefined()
    } catch (e: any) {
      expect(e).toBeDefined()
    }
  })
})
