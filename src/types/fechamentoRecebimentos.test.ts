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

    // Envelope em dinheiro nova fórmula corrigida: Contado (5362.88) - Fundo (2400.00) - Moedas (0)
    // = 2962.88 (a sangria já foi retirada do dinheiro físico antes da contagem)
    expect(totais.envelopeDinheiro).toBe(2962.88)
  })

  it('deve abater moedas do envelope sem dupla subtração da sangria em dinheiro', () => {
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
    expect(totais.sangriaDinheiro).toBe(150.0)
    expect(totais.sangriaCaixinha).toBe(150.0)
    // Envelope = Contado (1050) - Fundo (200) - Moedas (50) = 800.00 (não subtrai sangria 150 duas vezes)
    expect(totais.envelopeDinheiro).toBe(800.0)
  })

  it('validação dos dados reais da L02 (16.9-ebc1b.xlsx): Envelope R$ 389,40, Caixinha R$ 204,50, Diferença R$ 0,00', () => {
    // Linha Dinheiro validada:
    // Valor 593,90 / Depósito 1000,00 / Sangria 204,50 / Valor Bruto 1389,40 / Taxa 0 / Valor Líquido 1389,40 / Real 1389,40
    // Total das demais formas: Valor 4436,84 / Depósito 0 / Sangria 0 / Real 4436,84
    // Soma Valor total = 5030,74
    const linhas: LinhaRecebimentoForm[] = [
      calcularLinhaRecebimento({
        id: 'dinheiro',
        tipoRecebimento: 'Dinheiro',
        valor: 593.9,
        deposito: 1000.0,
        sangria: 204.5,
        taxa: 0,
        real: 1389.4,
        moedas: 0,
      }),
      calcularLinhaRecebimento({
        id: 'tef_deb_rot',
        tipoRecebimento: 'CARTAO DEBITO-TEF Debito-Rotativo',
        valor: 2069.78,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 2069.78,
      }),
      calcularLinhaRecebimento({
        id: 'tef_cred_rot',
        tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Rotativo',
        valor: 1013.88,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 1013.88,
      }),
      calcularLinhaRecebimento({
        id: 'pos_deb_vista',
        tipoRecebimento: 'POS DEBITO-Pos Debito-À vista',
        valor: 437.95,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 437.95,
      }),
      calcularLinhaRecebimento({
        id: 'pix',
        tipoRecebimento: 'PIX',
        valor: 385.73,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 385.73,
      }),
      calcularLinhaRecebimento({
        id: 'pos_cred_rot',
        tipoRecebimento: 'POS CREDITO-Pos Credito-Rotativo',
        valor: 274.08,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 274.08,
      }),
      calcularLinhaRecebimento({
        id: 'ifood',
        tipoRecebimento: 'iFood',
        valor: 162.28,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 162.28,
      }),
      calcularLinhaRecebimento({
        id: 'pix_pos',
        tipoRecebimento: 'PIX POS',
        valor: 93.14,
        deposito: 0,
        sangria: 0,
        taxa: 0,
        real: 93.14,
      }),
    ]

    const totais = calcularTotaisRecebimentos(linhas)

    expect(totais.valor).toBe(5030.74)
    expect(totais.deposito).toBe(1000.0)
    expect(totais.sangria).toBe(204.5)
    expect(totais.real).toBe(5826.24)
    expect(totais.valorLiquido).toBe(5826.24)
    expect(totais.diferenca).toBe(0.0)

    // Destinação caixinha: Sangria dinheiro (204.50) + Moedas (0) = 204.50
    expect(totais.sangriaDinheiro).toBe(204.5)
    expect(totais.sangriaCaixinha).toBe(204.5)

    // Envelope em dinheiro: Contado (1389.40) - Fundo (1000.00) - Moedas (0) = R$ 389,40
    expect(totais.envelopeDinheiro).toBe(389.4)

    // Venda líquida do dia: 5030.74 (sangria em dinheiro não deduz faturamento)
    expect(totais.vendaLiquidaDia).toBe(5030.74)
    expect(totais.sangriaCancelamentos).toBe(0)
  })

  it('deve separar sangria em dinheiro de cancelamentos em outras formas (TEF/POS/PIX)', () => {
    const linhas: LinhaRecebimentoForm[] = [
      calcularLinhaRecebimento({
        id: 'dinheiro',
        tipoRecebimento: 'Dinheiro',
        valor: 1000.0,
        deposito: 500.0,
        sangria: 100.0, // sangria em dinheiro -> vai para o caixinha, não deduz faturamento
        taxa: 0,
        real: 1400.0, // gaveta física após sangria: fundo 500 + 900
        moedas: 20.0,
      }),
      calcularLinhaRecebimento({
        id: 'tef_cred_rot',
        tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Rotativo',
        valor: 2000.0,
        deposito: 0,
        sangria: 150.0, // sangria em TEF -> cancelamento de venda! deduz faturamento líquido
        taxa: 50.0,
        real: 1800.0,
      }),
      calcularLinhaRecebimento({
        id: 'pix',
        tipoRecebimento: 'PIX',
        valor: 500.0,
        deposito: 0,
        sangria: 30.0, // sangria em PIX -> cancelamento / estorno! deduz faturamento
        taxa: 0,
        real: 470.0,
      }),
    ]

    const totais = calcularTotaisRecebimentos(linhas)

    // Totais de sangria:
    // Dinheiro = 100.00 (vai para caixinha)
    expect(totais.sangriaDinheiro).toBe(100.0)
    expect(totais.sangriaCaixinha).toBe(100.0)

    // Cancelamentos / estornos (TEF 150 + PIX 30) = 180.00 (NÃO vai para caixinha)
    expect(totais.sangriaCancelamentos).toBe(180.0)
    expect(totais.cancelamentosPorForma).toEqual([
      { formaId: 'tef_cred_rot', formaNome: 'CARTAO CREDITO-TEF Credito-Rotativo', valor: 150.0 },
      { formaId: 'pix', formaNome: 'PIX', valor: 30.0 },
    ])

    // Venda líquida do dia = Valor total (1000 + 2000 + 500 = 3500) - Taxas (50) - Cancelamentos (180)
    // = 3500 - 50 - 180 = 3270.00
    expect(totais.vendaLiquidaDia).toBe(3270.0)

    // Envelope em dinheiro: Contado (1400) - Fundo (500) - Moedas (20) = 880.00
    expect(totais.envelopeDinheiro).toBe(880.0)
  })
})
