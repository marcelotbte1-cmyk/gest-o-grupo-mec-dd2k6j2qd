import { describe, expect, it } from 'vitest'
import {
  LOJAS_PDF_DEFINICAO,
  associarLojaAoNumero,
  calcularMetasLinha,
  formatarValorMoedaPtBr,
} from './metasPdfService'
import type { Loja, MetaMensal } from '@/types'

describe('metasPdfService', () => {
  it('deve possuir exatamente 11 lojas na ordem canônica L1 a L11 com os nomes literais', () => {
    expect(LOJAS_PDF_DEFINICAO).toHaveLength(11)
    expect(LOJAS_PDF_DEFINICAO.map((l) => l.codigoRotulo)).toEqual([
      'L1',
      'L2',
      'L3',
      'L4',
      'L5',
      'L6',
      'L7',
      'L8',
      'L9',
      'L10',
      'L11',
    ])
    expect(LOJAS_PDF_DEFINICAO[0].nomeExibicao).toBe('CACAU SHOW TAUBATÉ SHOPPING')
    expect(LOJAS_PDF_DEFINICAO[1].nomeExibicao).toBe('CACAU SHOW CENTRO I')
    expect(LOJAS_PDF_DEFINICAO[2].nomeExibicao).toBe('UNDER DOWN')
    expect(LOJAS_PDF_DEFINICAO[3].nomeExibicao).toBe('HAVAIANAS TAUBATÉ SHOPPING')
    expect(LOJAS_PDF_DEFINICAO[4].nomeExibicao).toBe('CACAU SHOW PATIO PINDA')
    expect(LOJAS_PDF_DEFINICAO[5].nomeExibicao).toBe('PINFO DOCE TAUBATE SHOPPING')
    expect(LOJAS_PDF_DEFINICAO[6].nomeExibicao).toBe('CACAU SHOW CENTRO II')
    expect(LOJAS_PDF_DEFINICAO[7].nomeExibicao).toBe('CACAU SHOW SANTA TERESINHA')
    expect(LOJAS_PDF_DEFINICAO[8].nomeExibicao).toBe('HAVAIANAS TAUBATE CENTRO')
    expect(LOJAS_PDF_DEFINICAO[9].nomeExibicao).toBe('HAVAIANAS PATIO PINDA')
    expect(LOJAS_PDF_DEFINICAO[10].nomeExibicao).toBe('PINDO DOCE TAUBATE CENTRO')
  })

  it('deve associar corretamente a loja pelo código e apelidos, ignorando Retaguarda e Canais', () => {
    const loja1: Loja = {
      id: 'l1',
      codigo: 'Loja 01',
      nome: 'Cacau Show Taubaté Shopping',
      apelidos: ['L01', 'L1'],
    } as Loja
    expect(associarLojaAoNumero(loja1)).toBe(1)

    const canais: Loja = {
      id: 'lc',
      codigo: 'CANAIS',
      nome: 'Canais (Vendas Corporativas)',
      apelidos: ['CANAIS'],
    } as Loja
    expect(associarLojaAoNumero(canais)).toBeNull()

    const retaguarda: Loja = {
      id: 'ret',
      codigo: 'RET',
      nome: 'Retaguarda',
    } as Loja
    expect(associarLojaAoNumero(retaguarda)).toBeNull()

    const loja11: Loja = {
      id: 'l11',
      codigo: 'Loja 11',
      nome: 'Pingo Doce Taubaté Centro',
    } as Loja
    expect(associarLojaAoNumero(loja11)).toBe(11)
  })

  it('deve aplicar regra da Cacau: M1 é a MENOR e M2 é a MAIOR entre Meta MeC e Meta Cacau', () => {
    const defCacau = LOJAS_PDF_DEFINICAO[0] // L1
    const meta: MetaMensal = {
      id: 'm1',
      loja_id: 'l1',
      ano: 2026,
      mes: 11,
      competencia: '2026-11',
      meta_mec: 420000,
      meta_cacau: 473500,
    }

    const res = calcularMetasLinha(defCacau, meta)
    expect(res.m1).toBe(420000)
    expect(res.m2).toBe(473500)
    expect(res.m3).toBeNull()
    expect(res.temRegistro).toBe(true)

    // Caso onde meta_mec seja MAIOR que meta_cacau: a menor deve continuar sendo M1
    const metaInvertida: MetaMensal = {
      id: 'm2',
      loja_id: 'l1',
      ano: 2026,
      mes: 11,
      competencia: '2026-11',
      meta_mec: 200000,
      meta_cacau: 174862,
    }
    const resInvertida = calcularMetasLinha(defCacau, metaInvertida)
    expect(resInvertida.m1).toBe(174862)
    expect(resInvertida.m2).toBe(200000)
  })

  it('deve aplicar regra de Havaianas: M1 = meta_1, M2 = meta_2, M3 = meta_3', () => {
    const defHav = LOJAS_PDF_DEFINICAO[3] // L4 Havaianas
    const metaHav: MetaMensal = {
      id: 'mHav',
      loja_id: 'l4',
      ano: 2026,
      mes: 11,
      competencia: '2026-11',
      meta_1: 220000,
      meta_2: 230000,
      meta_3: 235000,
      meta_mec: 209000,
      meta_cacau: 0,
    }

    const res = calcularMetasLinha(defHav, metaHav)
    expect(res.m1).toBe(220000)
    expect(res.m2).toBe(230000)
    expect(res.m3).toBe(235000)
  })

  it('deve retornar traços quando não houver registro para a competência', () => {
    const defL3 = LOJAS_PDF_DEFINICAO[2] // L3
    const res = calcularMetasLinha(defL3, null)
    expect(res.m1).toBeNull()
    expect(res.m2).toBeNull()
    expect(res.m3).toBeNull()
    expect(res.temRegistro).toBe(false)
    expect(formatarValorMoedaPtBr(res.m1)).toBe('-')
  })
})
