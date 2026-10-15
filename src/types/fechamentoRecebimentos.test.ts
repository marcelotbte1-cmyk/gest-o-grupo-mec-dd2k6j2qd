import { describe, it, expect } from 'vitest'
import {
  calcularLinhaRecebimento,
  calcularTotaisRecebimentos,
  gerarLinhasIniciais,
  LINHAS_FIXAS_CONFIG,
  LinhaRecebimentoForm,
} from './fechamentoRecebimentos'

describe('Regras de Negócio e Cálculos do Master Retail (Digitação Manual)', () => {
  it('deve conter as 13 formas de pagamento fixas com sublinhas configuradas', () => {
    const tipos = LINHAS_FIXAS_CONFIG.map((l) => l.tipoRecebimento)
    expect(tipos).toContain('Dinheiro')
    expect(tipos).toContain('Cheque')
    expect(tipos).toContain('CARTAO CREDITO-TEF Credito-Rotativo')
    expect(tipos).toContain('CARTAO CREDITO-TEF Credito-Parc. 2x')
    expect(tipos).toContain('CARTAO CREDITO-TEF Credito-Parc. 3x')
    expect(tipos).toContain('CARTAO DEBITO-TEF Debito-Rotativo')
    expect(tipos).toContain('CARTAO DEBITO-TEF Debito-À vista')
    expect(tipos).toContain('POS CREDITO-Pos Credito-Rotativo')
    expect(tipos).toContain('POS DEBITO-Pos Debito-À vista')
    expect(tipos).toContain('E-COMMERCE')
    expect(tipos).toContain('iFood')
    expect(tipos).toContain('PIX')
    expect(tipos).toContain('PIX POS')

    // Verifica sub-linhas das bandeiras
    const credRot = LINHAS_FIXAS_CONFIG.find((l) => l.id === 'tef_cred_rot')
    expect(credRot?.subLinhasPadrao).toEqual(['Amex', 'Elo', 'Mastercard', 'Visa'])

    const cred2x = LINHAS_FIXAS_CONFIG.find((l) => l.id === 'tef_cred_parc_2x')
    expect(cred2x?.subLinhasPadrao).toEqual(['Mastercard', 'Visa'])

    const debRot = LINHAS_FIXAS_CONFIG.find((l) => l.id === 'tef_deb_rot')
    expect(debRot?.subLinhasPadrao).toEqual(['Elo', 'Maestro', 'Visa Electron'])
  })

  it('deve calcular corretamente a linha: Valor Bruto = Valor + Depósito - Sangria; Líquido = Bruto - Taxa; Diferença = Real - Líquido', () => {
    // Linha de Dinheiro do anexo:
    // Valor: 3425.66, Depósito: 2400.00, Sangria: 465.70
    // Valor Bruto = 3425.66 + 2400.00 - 465.70 = 5359.96
    // Taxa = 0 => Líquido = 5359.96
    // Real = 5362.88 => Diferença = 5362.88 - 5359.96 = 2.92
    const linhaDinheiro = calcularLinhaRecebimento({
      id: 'dinheiro',
      tipoRecebimento: 'Dinheiro',
      valor: 3425.66,
      deposito: 2400.0,
      sangria: 465.7,
      taxa: 0,
      real: 5362.88,
      moedas: 50.0,
    })

    expect(linhaDinheiro.valorBruto).toBe(5359.96)
    expect(linhaDinheiro.valorLiquido).toBe(5359.96)
    expect(linhaDinheiro.diferenca).toBe(2.92)
  })

  it('deve calcular os totais espelhando os valores exatos da imagem de referência', () => {
    const linhas: LinhaRecebimentoForm[] = [
      calcularLinhaRecebimento({
        id: 'dinheiro',
        tipoRecebimento: 'Dinheiro',
        valor: 3425.66,
        deposito: 2400.0,
        sangria: 465.7,
        taxa: 0,
        real: 5362.88,
        moedas: 0,
      }),
      calcularLinhaRecebimento({
        id: 'cheque',
        tipoRecebimento: 'Cheque',
        valor: 99.8,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 99.8,
      }),
      calcularLinhaRecebimento({
        id: 'tef_cred_rot',
        tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Rotativo',
        valor: 5739.81,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 5739.81,
      }),
      calcularLinhaRecebimento({
        id: 'tef_cred_parc_2x',
        tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Parc. 2x',
        valor: 558.3,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 558.3,
      }),
      calcularLinhaRecebimento({
        id: 'tef_cred_parc_3x',
        tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Parc. 3x',
        valor: 244.96,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 244.96,
      }),
      calcularLinhaRecebimento({
        id: 'tef_deb_rot',
        tipoRecebimento: 'CARTAO DEBITO-TEF Debito-Rotativo',
        valor: 7907.53,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 7907.53,
      }),
      calcularLinhaRecebimento({
        id: 'pos_cred_rot',
        tipoRecebimento: 'POS CREDITO-Pos Credito-Rotativo',
        valor: 119.34,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 119.34,
      }),
      calcularLinhaRecebimento({
        id: 'pos_deb_vista',
        tipoRecebimento: 'POS DEBITO-Pos Debito-À vista',
        valor: 509.23,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 509.23,
      }),
      calcularLinhaRecebimento({
        id: 'ecommerce',
        tipoRecebimento: 'E-COMMERCE',
        valor: 19.99,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 19.99,
      }),
      calcularLinhaRecebimento({
        id: 'ifood',
        tipoRecebimento: 'iFood',
        valor: 441.31,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 441.31,
      }),
      calcularLinhaRecebimento({
        id: 'pix',
        tipoRecebimento: 'PIX',
        valor: 2980.77,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 2980.77,
      }),
      calcularLinhaRecebimento({
        id: 'pix_pos',
        tipoRecebimento: 'PIX POS',
        valor: 188.86,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 188.86,
      }),
    ]

    const totais = calcularTotaisRecebimentos(linhas)

    expect(totais.valor).toBe(22226.6)
    expect(totais.deposito).toBe(2400.0)
    expect(totais.sangria).toBe(465.7)
    expect(totais.valorBruto).toBe(24160.9)
    expect(totais.taxa).toBe(0)
    expect(totais.valorLiquido).toBe(24160.9)
    expect(totais.real).toBe(24163.82)
    expect(totais.diferenca).toBe(2.92)

    // Venda líquida do dia: Fundo de caixa (2400) excluído, sangria (465.70) incluída
    // 24160.90 - 2400.00 + 465.70 = 22226.60
    expect(totais.vendaLiquidaDia).toBe(22226.6)

    // Envelope em dinheiro: Contado (5362.88) - Fundo (2400.00) - Sangria (465.70) - Moedas (0)
    // = 2497.18
    expect(totais.envelopeDinheiro).toBe(2497.18)
  })

  it('deve abater moedas e sangrias do envelope e destinar ao caixinha', () => {
    const linhas = gerarLinhasIniciais(200.0)
    const idxDinheiro = linhas.findIndex((l) => l.id === 'dinheiro')
    linhas[idxDinheiro] = calcularLinhaRecebimento({
      ...linhas[idxDinheiro],
      valor: 1000.0,
      deposito: 200.0,
      sangria: 150.0,
      real: 1050.0, // contado
      moedas: 50.0,
    })

    const totais = calcularTotaisRecebimentos(linhas)
    expect(totais.moedasCaixinha).toBe(50.0)
    expect(totais.sangriaCaixinha).toBe(150.0)
    // Envelope = 1050 - 200 (fundo) - 150 (sangria) - 50 (moedas) = 650.00
    expect(totais.envelopeDinheiro).toBe(650.0)
  })
})
