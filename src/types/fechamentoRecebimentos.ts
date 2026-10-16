export interface SubLinhaBandeira {
  id: string
  descricao: string
  valorLiquido: number
}

export interface LinhaRecebimentoForm {
  id: string
  tipoRecebimento: string
  valor: number
  deposito: number // Fundo de caixa fixo PDV (fixo por PDV, nunca varia, não compõe venda líquida)
  sangria: number // Sangria p/ caixinha (abate do envelope em dinheiro, compõe venda líquida)
  valorBruto: number // Valor + Deposito - Sangria
  taxa: number
  valorLiquido: number // Valor Bruto - Taxa
  real: number // Valor conferido / contado / máquina
  diferenca: number // Real - Valor Líquido
  // Moedas (apenas para a linha Dinheiro)
  moedas?: number
  // Sub-linhas por bandeira (para cartões TEF/POS ou formas adicionais)
  subLinhas?: SubLinhaBandeira[]
  // Identifica se é forma de pagamento adicional configurada da loja
  ehAdicional?: boolean
  tipoAdicional?: 'cartao' | 'dinheiro' | 'eletronico' | 'outro'
  categoria?: string
  contaFaturamento?: boolean
}

export const LINHAS_FIXAS_CONFIG: Array<{
  id: string
  tipoRecebimento: string
  temMoedas?: boolean
  subLinhasPadrao?: string[] // nomes das bandeiras
}> = [
  { id: 'dinheiro', tipoRecebimento: 'Dinheiro', temMoedas: true },
  { id: 'cheque', tipoRecebimento: 'Cheque' },
  {
    id: 'tef_cred_rot',
    tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Rotativo',
    subLinhasPadrao: ['Amex', 'Elo', 'Mastercard', 'Visa'],
  },
  {
    id: 'tef_cred_parc_2x',
    tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Parc. 2x',
    subLinhasPadrao: ['Mastercard', 'Visa'],
  },
  {
    id: 'tef_cred_parc_3x',
    tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Parc. 3x',
    subLinhasPadrao: ['Mastercard'],
  },
  {
    id: 'tef_deb_rot',
    tipoRecebimento: 'CARTAO DEBITO-TEF Debito-Rotativo',
    subLinhasPadrao: ['Elo', 'Maestro', 'Visa Electron'],
  },
  {
    id: 'tef_deb_vista',
    tipoRecebimento: 'CARTAO DEBITO-TEF Debito-À vista',
    subLinhasPadrao: ['Maestro', 'Visa Electron'],
  },
  {
    id: 'pos_cred_rot',
    tipoRecebimento: 'POS CREDITO-Pos Credito-Rotativo',
  },
  {
    id: 'pos_deb_vista',
    tipoRecebimento: 'POS DEBITO-Pos Debito-À vista',
  },
  { id: 'ecommerce', tipoRecebimento: 'E-COMMERCE' },
  { id: 'ifood', tipoRecebimento: 'iFood' },
  { id: 'pix', tipoRecebimento: 'PIX' },
  { id: 'pix_pos', tipoRecebimento: 'PIX POS' },
]

export function calcularLinhaRecebimento(
  linha: Omit<LinhaRecebimentoForm, 'valorBruto' | 'valorLiquido' | 'diferenca'>,
): LinhaRecebimentoForm {
  const valor = Number(linha.valor) || 0
  const deposito = Number(linha.deposito) || 0
  const sangria = Number(linha.sangria) || 0
  const taxa = Number(linha.taxa) || 0
  const real = Number(linha.real) || 0

  // Se tiver sub-linhas, a soma dos valores líquidos das bandeiras alimenta o valor ou real quando aplicável
  const valorBruto = Math.round((valor + deposito - sangria) * 100) / 100
  const valorLiquido = Math.round((valorBruto - taxa) * 100) / 100
  const diferenca = Math.round((real - valorLiquido) * 100) / 100

  return {
    ...linha,
    valor,
    deposito,
    sangria,
    valorBruto,
    taxa,
    valorLiquido,
    real,
    diferenca,
  }
}

export function gerarLinhasIniciais(
  depositoFundoFixo: number = 0,
  formasAdicionais: Array<{
    id?: string
    nome_relatorio: string
    tipo?: 'cartao' | 'dinheiro' | 'eletronico' | 'outro'
    conta_faturamento?: boolean
    bandeiras?: string[]
  }> = [],
): LinhaRecebimentoForm[] {
  const fixas = LINHAS_FIXAS_CONFIG.map((cfg) => {
    const isDinheiro = cfg.id === 'dinheiro'
    const subLinhas: SubLinhaBandeira[] | undefined = cfg.subLinhasPadrao
      ? cfg.subLinhasPadrao.map((nome, idx) => ({
          id: `${cfg.id}_band_${idx}`,
          descricao: nome,
          valorLiquido: 0,
        }))
      : undefined

    return calcularLinhaRecebimento({
      id: cfg.id,
      tipoRecebimento: cfg.tipoRecebimento,
      valor: 0,
      deposito: isDinheiro ? depositoFundoFixo : 0,
      sangria: 0,
      taxa: 0,
      real: 0,
      moedas: isDinheiro ? 0 : undefined,
      subLinhas,
      ehAdicional: false,
    })
  })

  const adicionais = (formasAdicionais || []).map((fa, idx) => {
    const id = fa.id || `adic_${idx}_${fa.nome_relatorio.toLowerCase().replace(/[^a-z0-9]/g, '_')}`
    const subLinhas: SubLinhaBandeira[] | undefined =
      Array.isArray(fa.bandeiras) && fa.bandeiras.length > 0
        ? fa.bandeiras.map((bNome, bIdx) => ({
            id: `${id}_band_${bIdx}`,
            descricao: bNome,
            valorLiquido: 0,
          }))
        : undefined

    return calcularLinhaRecebimento({
      id,
      tipoRecebimento: fa.nome_relatorio,
      valor: 0,
      deposito: 0,
      sangria: 0,
      taxa: 0,
      real: 0,
      subLinhas,
      ehAdicional: true,
      tipoAdicional: fa.tipo || 'cartao',
      contaFaturamento: fa.conta_faturamento !== false,
    })
  })

  return [...fixas, ...adicionais]
}

export interface ItemCancelamentoForma {
  formaId: string
  formaNome: string
  valor: number
}

export interface TotaisRecebimentosMasterRetail {
  valor: number
  deposito: number
  sangria: number
  valorBruto: number
  taxa: number
  valorLiquido: number
  real: number
  diferenca: number
  // Derivados de regra de negócio
  vendaLiquidaDia: number // Venda líquida do dia: (soma Valor) - Taxas - sangriaCancelamentos
  moedasCaixinha: number // Moedas do dinheiro
  sangriaDinheiro: number // Sangria em dinheiro (alimenta caixinha, não deduz faturamento)
  sangriaCaixinha: number // Alias de sangriaDinheiro p/ compatibilidade
  cancelamentoManual?: number // Campo único de cancelamento digitado no formulário
  cancelamentoFinal: number // Prevalece cancelamentoManual, fallback para sangriaCancelamentos
  sangriaCancelamentos: number // Sangria em outras formas (TEF/POS/PIX/etc): estornos/cancelamentos, deduzem faturamento liquido
  cancelamentosPorForma: ItemCancelamentoForma[] // Detalhamento das formas com cancelamento
  envelopeDinheiro: number // Dinheiro que vai para envelope: Contado (Real) - Fundo (Depósito) - Moedas
}

export function calcularTotaisRecebimentos(
  linhas: LinhaRecebimentoForm[],
  cancelamentoManual?: number,
): TotaisRecebimentosMasterRetail {
  let valor = 0
  let deposito = 0
  let sangria = 0
  let valorBruto = 0
  let taxa = 0
  let valorLiquido = 0
  let real = 0
  let diferenca = 0
  let moedasCaixinha = 0
  let sangriaDinheiro = 0
  let sangriaCancelamentos = 0
  const cancelamentosPorForma: ItemCancelamentoForma[] = []

  linhas.forEach((l) => {
    valor += l.valor || 0
    deposito += l.deposito || 0
    sangria += l.sangria || 0
    valorBruto += l.valorBruto || 0
    taxa += l.taxa || 0
    valorLiquido += l.valorLiquido || 0
    real += l.real || 0
    diferenca += l.diferenca || 0

    if (l.id === 'dinheiro') {
      moedasCaixinha += Number(l.moedas) || 0
      sangriaDinheiro += Number(l.sangria) || 0
    } else {
      const sangriaOutraForma = Number(l.sangria) || 0
      if (sangriaOutraForma > 0) {
        sangriaCancelamentos += sangriaOutraForma
        cancelamentosPorForma.push({
          formaId: l.id,
          formaNome: l.tipoRecebimento,
          valor: Math.round(sangriaOutraForma * 100) / 100,
        })
      }
    }
  })

  // Arredondamentos a 2 casas decimais
  valor = Math.round(valor * 100) / 100
  deposito = Math.round(deposito * 100) / 100
  sangria = Math.round(sangria * 100) / 100
  valorBruto = Math.round(valorBruto * 100) / 100
  taxa = Math.round(taxa * 100) / 100
  valorLiquido = Math.round(valorLiquido * 100) / 100
  real = Math.round(real * 100) / 100
  diferenca = Math.round((real - valorLiquido) * 100) / 100
  moedasCaixinha = Math.round(moedasCaixinha * 100) / 100
  sangriaDinheiro = Math.round(sangriaDinheiro * 100) / 100
  sangriaCancelamentos = Math.round(sangriaCancelamentos * 100) / 100

  // Regra de Negócio da Rotina de Sangria:
  // (a) Sangria em DINHEIRO (id 'dinheiro'): sempre entrada no caixinha e NÃO reduz o faturamento.
  // (b) Sangria em qualquer OUTRA forma (TEF, POS, PIX, etc.): cancelamento de vendas / estorno,
  //     NÃO vai para o caixinha e DEDUZ do faturamento líquido.
  // Campo único de cancelamento do dia prevalece sobre a soma de sangrias de outras formas (fallback)
  const temCancManual =
    cancelamentoManual !== undefined &&
    cancelamentoManual !== null &&
    !isNaN(Number(cancelamentoManual))
  const cancelamentoFinal = temCancManual
    ? Math.round((Number(cancelamentoManual) || 0) * 100) / 100
    : sangriaCancelamentos
  // Venda Líquida do Dia = (soma coluna Valor) - Taxas - cancelamentoFinal.
  const vendaLiquidaDia = Math.round((valor - taxa - cancelamentoFinal) * 100) / 100

  // Linha de Dinheiro - Fórmula do Envelope em Dinheiro:
  // A coluna Real do relatório Master Retail JÁ representa o dinheiro físico na gaveta
  // APÓS a saída da sangria (gaveta = fundo + excedente).
  // A fórmula Envelope = Contado (Real) - Fundo (Depósito) - Moedas
  // Contado: linhaDinheiro.real (fallback para valor)
  // Fundo: linhaDinheiro.deposito
  const linhaDinheiro = linhas.find((l) => l.id === 'dinheiro')
  const dinheiroContado = linhaDinheiro
    ? Number(linhaDinheiro.real) || Number(linhaDinheiro.valor) || 0
    : 0
  const fundoDinheiro = linhaDinheiro ? Number(linhaDinheiro.deposito) || 0 : deposito

  const envelopeDinheiro = Math.max(
    0,
    Math.round((dinheiroContado - fundoDinheiro - moedasCaixinha) * 100) / 100,
  )

  return {
    valor,
    deposito,
    sangria,
    valorBruto,
    taxa,
    valorLiquido,
    real,
    diferenca,
    vendaLiquidaDia: vendaLiquidaDia > 0 ? vendaLiquidaDia : Math.max(0, vendaLiquidaDia),
    moedasCaixinha,
    sangriaDinheiro,
    cancelamentoManual: temCancManual ? Number(cancelamentoManual) : undefined,
    cancelamentoFinal,
    sangriaCaixinha: sangriaDinheiro,
    sangriaCancelamentos,
    cancelamentosPorForma,
    envelopeDinheiro,
  }
}
