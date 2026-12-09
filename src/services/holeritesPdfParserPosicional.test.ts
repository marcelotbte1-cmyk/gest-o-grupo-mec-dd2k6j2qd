// Testes da leitura POSICIONAL contra a PÁGINA REAL do PDF do usuário
// (página 56 — recibo do Abraão, MCTAU), reconstruída em fixtures/. Valida o
// bug real: alimentação/combustível lidos com o valor do TROCO e líquido 0.
import { describe, it, expect } from 'vitest'
import { extrairReciboDeItens, linhasPosicionaisDeItens } from './holeritesPdfParserPosicional'
import { ITENS_PAGINA_ABRAAO } from './fixtures/holeritesCacaus2026_11'

describe('holeritesPdfParserPosicional — página real do PDF CACAUS 11/2026', () => {
  it('linhas são reconstruídas sem misturar as duas cópias lado a lado', () => {
    const linhas = linhasPosicionaisDeItens(ITENS_PAGINA_ABRAAO)
    const troco = linhas.find((l) => /troco do mes/i.test(l.texto))
    expect(troco).toBeTruthy()
    // a linha do troco não contém célula da cópia espelhada (x coerente)
    const xs = troco!.celulas.map((c) => c.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(300)
  })

  it('Abraão: alimentação 530,80 / combustível 400,00 / adiantamento 791,20 / líquido 2.654,00', () => {
    const r = extrairReciboDeItens(ITENS_PAGINA_ABRAAO, 56)
    expect(r).not.toBeNull()
    expect(r!.meta.nomeFuncionario).toBe('ABRAAO SILVA DE JESUS')
    expect(r!.meta.codigoFuncionario).toBe('241')
    expect(r!.meta.cnpj).toBe('39780915000100')
    expect(r!.valores.alimentacao).toBe(530.8)
    expect(r!.valores.combustivel).toBe(400)
    expect(r!.valores.adiantamento).toBe(791.2)
    expect(r!.valores.salario_liquido).toBe(2654)
    expect(r!.valores.vale_transporte).toBeUndefined() // não há 294 no recibo
  })
})
