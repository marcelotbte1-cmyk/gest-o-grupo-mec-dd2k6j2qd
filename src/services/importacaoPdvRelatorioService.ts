import * as XLSX from 'xlsx'
import {
  LinhaRecebimentoForm,
  SubLinhaBandeira,
  LINHAS_FIXAS_CONFIG,
  calcularLinhaRecebimento,
  gerarLinhasIniciais,
} from '@/types/fechamentoRecebimentos'

export interface DetalheMovimentoPDV {
  loja: string
  pdv: string
  turno: string
  operador: string
  situacao: string
  abertura: string
  fechamento: string
  opAbertura?: string
  opFechamento?: string
}

export interface FundoPdvRelatorioItem {
  pdv: string
  valor: number
}

export interface DetalheOcorrenciaPDV {
  tipo: string
  pdv?: string
  turno?: string
  data?: string
  hora?: string
  recebimento?: string
  valor: number
  supervisor?: string
  observacoes?: string
}

export interface TotaisRelatorioPDV {
  valor: number
  deposito: number
  sangria: number
  valorBruto: number
  taxa: number
  valorLiquido: number
  real: number
  diferenca: number
}

export interface DivergenciaTotais {
  campo: string
  rotulo: string
  valorImportado: number
  valorRelatorio: number
  diferenca: number
}

export interface DivergenciaFormaPagamento {
  forma: string
  valorRelatorio: number
  valorImportado: number
  diferencaValor: number
  realRelatorio: number
  realImportado: number
  diferencaReal: number
}

export interface FormaNaoMapeada {
  nome: string
  valor: number
  deposito: number
  sangria: number
  real: number
}

export interface ResultadoImportacaoPDV {
  sucesso: boolean
  linhas: LinhaRecebimentoForm[]
  // Metadados extraídos da aba movimentos
  lojaArquivo?: string
  datasEncontradas: string[] // YYYY-MM-DD
  dataRelatorioSugerida?: string // YYYY-MM-DD (primeira data válida encontrada no arquivo)
  movimentos: DetalheMovimentoPDV[]
  // Metadados extraídos da aba ocorrências
  ocorrencias: {
    reforcoTotal: number
    sangriaTotal: number
    sangriaCaixinhaTotal: number
    cancelamentosCuponsTotal: number
    cancelamentosItensTotal: number
    itens: DetalheOcorrenciaPDV[]
  }
  // Sobra / Falta em dinheiro apurada no relatório (Real − Valor Líquido na linha Dinheiro)
  sobraDinheiro: {
    valor: number // positivo = sobra, negativo = falta, 0 = exato
    tipo: 'sobra' | 'falta' | 'exato'
    real: number
    valorLiquido: number
  }
  // Totais lidos da linha "Totais >"
  totaisRelatorio?: TotaisRelatorioPDV
  // Divergências gerais de totais
  divergencias: DivergenciaTotais[]
  // Divergência detalhada por forma de pagamento (relatório × importado)
  divergenciasPorForma: DivergenciaFormaPagamento[]
  // Formas de pagamento do relatório que não tiveram correspondência no formulário
  formasNaoMapeadas: FormaNaoMapeada[]
  // Fundo de caixa (Depósito da linha Dinheiro) extraído do relatório
  fundoRelatorioTotal: number
  // Detalhamento de fundo por PDV se presente no relatório
  fundosPorPdv: FundoPdvRelatorioItem[]
  // Avisos de inconsistência ou divergência não-impeditivos
  avisos: string[]
  // Erros impeditivos (ex: faltam abas, cabeçalho não encontrado)
  erros: string[]
}

/**
 * Normaliza string para busca sem acentos e minúscula
 */
export function normalizarChave(str: any): string {
  if (str === null || str === undefined) return ''
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

/**
 * Converte valor numérico ou texto monetário "R$ 1.234,56", "1.234,56", "1234.56" para number
 */
export function converterTextoMoedaParaNumero(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') return isNaN(val) ? 0 : Math.round(val * 100) / 100

  let str = String(val).trim()
  if (!str) return 0

  // Remove "R$", espaços, símbolos não numéricos exceto vírgula, ponto e sinal de menos
  str = str.replace(/R\$\s*/gi, '').trim()

  // Se tiver parênteses como contábil "(100,00)"
  let negativo = false
  if (str.startsWith('(') && str.endsWith(')')) {
    negativo = true
    str = str.slice(1, -1).trim()
  } else if (str.startsWith('-')) {
    negativo = true
    str = str.substring(1).trim()
  }

  // Detecta se formato brasileiro: ex 1.234,56
  if (str.includes(',') && str.includes('.')) {
    // 1.234,56 -> remove ponto, troca vírgula por ponto
    str = str.replace(/\./g, '').replace(',', '.')
  } else if (str.includes(',')) {
    // 1234,56 -> troca vírgula por ponto
    str = str.replace(',', '.')
  }

  const num = parseFloat(str)
  if (isNaN(num)) return 0
  const resultado = negativo ? -num : num
  return Math.round(resultado * 100) / 100
}

/**
 * Extrai data no formato YYYY-MM-DD a partir de formatos diversos:
 * - Objeto Date
 * - Número serial do Excel (ex: 45552)
 * - String DD/MM/YYYY ou DD-MM-YYYY
 * - String YYYY-MM-DD HH:mm:ss ou YYYY-MM-DD
 * - Datetime genérico parseável
 */
export function extrairDataISO(val: any): string | null {
  if (val === null || val === undefined || val === '') return null

  // 1. Instância Date
  if (val instanceof Date && !isNaN(val.getTime())) {
    const ano = val.getFullYear()
    const mes = String(val.getMonth() + 1).padStart(2, '0')
    const dia = String(val.getDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  // 2. Número serial do Excel (ex: 45000 a 55000 para anos 2023-2050)
  if (typeof val === 'number') {
    try {
      const d = XLSX.SSF.parse_date_code(val)
      if (d && d.y && d.m && d.d) {
        const ano = String(d.y)
        const mes = String(d.m).padStart(2, '0')
        const dia = String(d.d).padStart(2, '0')
        return `${ano}-${mes}-${dia}`
      }
    } catch {
      /* ignore */
    }
  }

  const s = String(val).trim()
  if (!s) return null

  // 2b. Serial em formato string numérica (ex: "45552")
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const num = parseFloat(s)
    if (!isNaN(num)) {
      try {
        const d = XLSX.SSF.parse_date_code(num)
        if (d && d.y && d.m && d.d) {
          const ano = String(d.y)
          const mes = String(d.m).padStart(2, '0')
          const dia = String(d.d).padStart(2, '0')
          return `${ano}-${mes}-${dia}`
        }
      } catch {
        /* ignore */
      }
    }
  }

  // 3. Padrão YYYY-MM-DD (com ou sem hora: "2026-09-17 08:37:59", "2026-09-17T08:37:59")
  const mIso = s.match(/(?:^|[^\d])(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})(?:[^\d]|$)/)
  if (mIso) {
    const ano = mIso[1]
    const mes = mIso[2].padStart(2, '0')
    const dia = mIso[3].padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  // 4. Padrão DD/MM/YYYY ou DD-MM-YYYY (com ou sem hora)
  const mBr = s.match(/(?:^|[^\d])(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})(?:[^\d]|$)/)
  if (mBr) {
    const dia = mBr[1].padStart(2, '0')
    const mes = mBr[2].padStart(2, '0')
    const ano = mBr[3]
    return `${ano}-${mes}-${dia}`
  }

  // 5. Fallback Date.parse
  const parsed = new Date(s)
  if (!isNaN(parsed.getTime())) {
    const ano = parsed.getFullYear()
    const mes = String(parsed.getMonth() + 1).padStart(2, '0')
    const dia = String(parsed.getDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  return null
}

/**
 * Localiza a aba no workbook pelo nome flexível
 */
function obterAbaPorNome(wb: XLSX.WorkBook, nomeDesejado: string): XLSX.WorkSheet | null {
  const normDesejado = normalizarChave(nomeDesejado)
  for (const name of wb.SheetNames) {
    const norm = normalizarChave(name)
    if (norm === normDesejado || norm.includes(normDesejado)) {
      return wb.Sheets[name]
    }
  }
  return null
}

/**
 * Parser principal do relatório do PDV Master Retail XLSX
 */
export function parseRelatorioPdvXlsx(
  fileBuffer: ArrayBuffer,
  fundoFixoPadrao: number = 0,
  formasAdicionaisLoja: Array<{
    id?: string
    nome_relatorio: string
    tipo?: 'cartao' | 'dinheiro' | 'eletronico' | 'outro'
    conta_faturamento?: boolean
    bandeiras?: string[]
  }> = [],
): ResultadoImportacaoPDV {
  const resultado: ResultadoImportacaoPDV = {
    sucesso: false,
    linhas: gerarLinhasIniciais(0, formasAdicionaisLoja),
    datasEncontradas: [],
    movimentos: [],
    ocorrencias: {
      reforcoTotal: 0,
      sangriaTotal: 0,
      sangriaCaixinhaTotal: 0,
      cancelamentosCuponsTotal: 0,
      cancelamentosItensTotal: 0,
      itens: [],
    },
    sobraDinheiro: {
      valor: 0,
      tipo: 'exato',
      real: 0,
      valorLiquido: 0,
    },
    divergencias: [],
    divergenciasPorForma: [],
    formasNaoMapeadas: [],
    fundoRelatorioTotal: 0,
    fundosPorPdv: [],
    avisos: [],
    erros: [],
  }

  let wb: XLSX.WorkBook
  try {
    wb = XLSX.read(fileBuffer, { type: 'array' })
  } catch (err: any) {
    resultado.erros.push(`Falha ao ler o arquivo XLSX: ${err?.message || 'Arquivo inválido'}`)
    return resultado
  }

  const sheetMovimentos = obterAbaPorNome(wb, 'movimentos')
  const sheetRecebimentos = obterAbaPorNome(wb, 'recebimentos')
  const sheetOcorrencias = obterAbaPorNome(wb, 'ocorrencias') || obterAbaPorNome(wb, 'ocorrências')

  if (!sheetRecebimentos) {
    resultado.erros.push(
      'Aba "recebimentos" não foi encontrada na planilha. O relatório precisa conter as abas do PDV (movimentos, recebimentos, ocorrências).',
    )
    return resultado
  }

  // =========================================================================
  // 1. Processamento da Aba "movimentos" (se existir)
  // Colunas: Loja | PDV | Turno | Operador | Situação | Abertura | Fechamento | Op. Abertura | Op. Fechamento
  // =========================================================================
  if (sheetMovimentos) {
    const rowsMov: any[][] = XLSX.utils.sheet_to_json(sheetMovimentos, { header: 1, defval: '' })
    let idxLoja = 0
    let idxPdv = 1
    let idxTurno = 2
    let idxOperador = 3
    let idxSituacao = 4
    let idxAbertura = 5
    let idxFechamento = 6
    let idxOpAbertura = 7
    let idxOpFechamento = 8

    let encontrouCabecalhoMov = false

    for (let r = 0; r < rowsMov.length; r++) {
      const row = rowsMov[r]
      const rowNorm = row.map((cell) => normalizarChave(cell))

      // Procura cabeçalho da tabela de movimentos por nome
      const posLoja = rowNorm.findIndex((c) => c === 'loja' || c.startsWith('loja'))
      const posPdv = rowNorm.findIndex((c) => c === 'pdv')
      const posAbertura = rowNorm.findIndex((c) => c.includes('abertura') && !c.includes('op'))

      if (posLoja !== -1 && posPdv !== -1) {
        idxLoja = posLoja
        idxPdv = posPdv
        const posT = rowNorm.findIndex((c) => c === 'turno')
        if (posT !== -1) idxTurno = posT
        const posOp = rowNorm.findIndex((c) => c === 'operador')
        if (posOp !== -1) idxOperador = posOp
        const posSit = rowNorm.findIndex((c) => c.includes('situacao') || c.includes('situa'))
        if (posSit !== -1) idxSituacao = posSit
        if (posAbertura !== -1) idxAbertura = posAbertura
        const posF = rowNorm.findIndex((c) => c.includes('fechamento') && !c.includes('op'))
        if (posF !== -1) idxFechamento = posF
        const posOpAb = rowNorm.findIndex((c) => c.includes('op') && c.includes('abertura'))
        if (posOpAb !== -1) idxOpAbertura = posOpAb
        const posOpF = rowNorm.findIndex((c) => c.includes('op') && c.includes('fechamento'))
        if (posOpF !== -1) idxOpFechamento = posOpF

        encontrouCabecalhoMov = true
        continue
      }

      // Se já passou do cabeçalho, processa linhas de dados
      if (encontrouCabecalhoMov || r > 0) {
        const lojaVal = String(row[idxLoja] || '').trim()
        const pdvVal = String(row[idxPdv] || '').trim()
        const aberturaVal = row[idxAbertura]
        const fechamentoVal = row[idxFechamento]

        if (!lojaVal && !pdvVal) continue
        if (normalizarChave(lojaVal).includes('loja') && normalizarChave(pdvVal).includes('pdv')) {
          continue
        }

        if (!resultado.lojaArquivo && lojaVal) {
          resultado.lojaArquivo = lojaVal
        }

        // Extrai datas suportando Date, número serial, string ISO e DD/MM/YYYY
        const dtAb = extrairDataISO(aberturaVal)
        const dtFc = extrairDataISO(fechamentoVal)
        if (dtAb && !resultado.datasEncontradas.includes(dtAb)) {
          resultado.datasEncontradas.push(dtAb)
        }
        if (dtFc && !resultado.datasEncontradas.includes(dtFc)) {
          resultado.datasEncontradas.push(dtFc)
        }

        resultado.movimentos.push({
          loja: lojaVal,
          pdv: pdvVal,
          turno: String(row[idxTurno] || '').trim(),
          operador: String(row[idxOperador] || '').trim(),
          situacao: String(row[idxSituacao] || '').trim(),
          abertura: String(aberturaVal || '').trim(),
          fechamento: String(fechamentoVal || '').trim(),
          opAbertura: String(row[idxOpAbertura] || '').trim(),
          opFechamento: String(row[idxOpFechamento] || '').trim(),
        })
      }
    }

    if (resultado.datasEncontradas.length > 0) {
      resultado.dataRelatorioSugerida = resultado.datasEncontradas[0]
    }
  }

  // =========================================================================
  // 2. Processamento da Aba "ocorrencias" (apenas leitura e guarda para uso futuro)
  // =========================================================================
  if (sheetOcorrencias) {
    const rowsOc: any[][] = XLSX.utils.sheet_to_json(sheetOcorrencias, { header: 1, defval: '' })
    let blocoAtual = ''

    for (let r = 0; r < rowsOc.length; r++) {
      const row = rowsOc[r]
      const c0 = normalizarChave(row[0])
      const valCol1 = converterTextoMoedaParaNumero(row[1])

      if (c0.includes('reforco')) {
        blocoAtual = 'reforco'
        resultado.ocorrencias.reforcoTotal += valCol1
        continue
      } else if (c0.includes('sangria')) {
        blocoAtual = 'sangria'
        resultado.ocorrencias.sangriaTotal += valCol1
        continue
      } else if (c0.includes('cancelamento de cupom') || c0.includes('cancelamento cupom')) {
        blocoAtual = 'cancelamento_cupom'
        resultado.ocorrencias.cancelamentosCuponsTotal += valCol1
        continue
      } else if (c0.includes('cancelamento de item') || c0.includes('cancelamento item')) {
        blocoAtual = 'cancelamento_item'
        resultado.ocorrencias.cancelamentosItensTotal += valCol1
        continue
      }

      // Linhas detalhadas de ocorrência
      if (blocoAtual && row.length >= 6) {
        if (normalizarChave(row[1]).includes('pdv')) continue

        const valLinha =
          converterTextoMoedaParaNumero(row[5]) ||
          converterTextoMoedaParaNumero(row[6]) ||
          converterTextoMoedaParaNumero(row[4])
        const obs = row.join(' ')
        const obsNorm = normalizarChave(obs)

        if (obsNorm.includes('sangria para caixinha')) {
          resultado.ocorrencias.sangriaCaixinhaTotal += valLinha
        }

        resultado.ocorrencias.itens.push({
          tipo: blocoAtual,
          pdv: String(row[1] || '').trim(),
          turno: String(row[2] || '').trim(),
          data: extrairDataISO(row[3]) || String(row[3] || '').trim(),
          hora: String(row[4] || '').trim(),
          valor: valLinha,
          observacoes: obs.trim(),
        })
      }
    }
  }

  // =========================================================================
  // 3. Processamento da Aba "recebimentos"
  // Localizar pelo nome do cabeçalho:
  // "Tp. Recebimento | Valor | Depósito | Sangria | Valor Bruto | Taxa | Valor Líquido | Real | Diferença"
  // =========================================================================
  const rowsRec: any[][] = XLSX.utils.sheet_to_json(sheetRecebimentos, { header: 1, defval: '' })

  let linhaCabecalhoIdx = -1
  let colTpRecebimento = 0
  let colValor = 1
  let colDeposito = 2
  let colSangria = 3
  let colValorBruto = 4
  let colTaxa = 5
  let colValorLiquido = 6
  let colReal = 7
  let colDiferenca = 8
  let colPdvRec = -1

  for (let r = 0; r < rowsRec.length; r++) {
    const row = rowsRec[r]
    const rowNorm = row.map((cell) => normalizarChave(cell))

    // Localizar a linha de cabeçalho pelo nome das colunas
    const posTp = rowNorm.findIndex(
      (c) =>
        c.includes('tp. recebimento') ||
        c.includes('tp recebimento') ||
        c.includes('tipo recebimento'),
    )

    if (posTp !== -1) {
      linhaCabecalhoIdx = r
      colTpRecebimento = posTp

      // Mapeia colunas pelo nome exato/parcial
      rowNorm.forEach((c, idx) => {
        if (
          c === 'valor' ||
          (c.includes('valor') &&
            !c.includes('bruto') &&
            !c.includes('liquido') &&
            !c.includes('liq'))
        ) {
          colValor = idx
        } else if (c.includes('deposito') || c.includes('deposito (fundo)')) {
          colDeposito = idx
        } else if (c.includes('sangria')) {
          colSangria = idx
        } else if (c.includes('bruto') || c.includes('valor bruto')) {
          colValorBruto = idx
        } else if (c.includes('taxa')) {
          colTaxa = idx
        } else if (c.includes('liquido') || c.includes('valor liquido') || c.includes('liq')) {
          colValorLiquido = idx
        } else if (c === 'real' || c.includes('real')) {
          colReal = idx
        } else if (c.includes('diferenca') || c.includes('dif')) {
          colDiferenca = idx
        } else if (c === 'pdv' || c.includes('caixa')) {
          colPdvRec = idx
        }
      })
      // Se não encontrou coluna explícita de PDV no cabeçalho de recebimentos,
      // verifica se alguma coluna à esquerda possui o índice de PDV
      if (colPdvRec === -1) {
        rowNorm.forEach((c, idx) => {
          if (c === 'pdv') colPdvRec = idx
        })
      }
      break
    }
  }

  if (linhaCabecalhoIdx === -1) {
    resultado.erros.push(
      'Não foi encontrada a linha de cabeçalho de recebimentos ("Tp. Recebimento | Valor | Depósito | Sangria...") pelo nome na aba "recebimentos".',
    )
    return resultado
  }

  // Prepara as linhas do formulário com depósito zerado (0) para receber
  // EXCLUSIVAMENTE o que o relatório traz na coluna Depósito da linha Dinheiro,
  // incorporando as formas adicionais cadastradas para a loja.
  const linhasForm = gerarLinhasIniciais(0, formasAdicionaisLoja)
  const mapaLinhasPorNorm = new Map<string, LinhaRecebimentoForm>()

  // Função para normalizar nome da forma de pagamento para chave única
  const normalizarFormaPgto = (nome: string): string => {
    return normalizarChave(nome)
      .replace(/[^a-z0-9]/g, '')
      .replace(/rotativo/g, 'rot')
      .replace(/avista/g, 'vista')
      .replace(/parc/g, 'parc')
  }

  // Adiciona ao mapa cada forma de pagamento (fixa ou adicional) do formulário
  linhasForm.forEach((lf) => {
    mapaLinhasPorNorm.set(normalizarFormaPgto(lf.tipoRecebimento), lf)
    // Aliases para máxima compatibilidade
    if (lf.id === 'dinheiro') {
      mapaLinhasPorNorm.set('dinheiro', lf)
    } else if (lf.id === 'cheque') {
      mapaLinhasPorNorm.set('cheque', lf)
    } else if (lf.id === 'pix') {
      mapaLinhasPorNorm.set('pix', lf)
      mapaLinhasPorNorm.set('tefpix', lf)
      mapaLinhasPorNorm.set('pixtarget', lf)
    } else if (lf.id === 'pix_pos') {
      mapaLinhasPorNorm.set('pixpos', lf)
      mapaLinhasPorNorm.set('pospix', lf)
    } else if (lf.id === 'ifood') {
      mapaLinhasPorNorm.set('ifood', lf)
    } else if (lf.id === 'ecommerce') {
      mapaLinhasPorNorm.set('ecommerce', lf)
      mapaLinhasPorNorm.set('e commerce', lf)
    }
  })

  // Rastreador das formas lidas do relatório para montar divergência por forma
  const formasLidasRelatorioMap = new Map<
    string,
    {
      tipoOriginal: string
      linhaMapeadaId?: string
      valor: number
      deposito: number
      sangria: number
      real: number
    }
  >()

  // Mapa de depósitos de dinheiro detalhados por PDV se houver coluna ou subseção de PDV
  const fundosPorPdvMap = new Map<string, number>()
  let pdvContextoAtual: string = ''

  // Leitura das linhas de dados a partir da linha seguinte ao cabeçalho
  let linhaPaiAtual: LinhaRecebimentoForm | null = null
  let leuAoMenosUmaForma = false

  for (let r = linhaCabecalhoIdx + 1; r < rowsRec.length; r++) {
    const row = rowsRec[r]
    const celTp = String(row[colTpRecebimento] || '').trim()
    const normTp = normalizarChave(celTp)

    // Se toda a linha for em branco, ignora
    const rowText = row.map((c) => String(c || '').trim()).join('')
    if (!rowText) continue

    // Verifica se é a linha de "Totais >" / "Totais" / "Total"
    if (normTp.includes('totais') || normTp.includes('total')) {
      linhaPaiAtual = null
      resultado.totaisRelatorio = {
        valor: converterTextoMoedaParaNumero(row[colValor]),
        deposito: converterTextoMoedaParaNumero(row[colDeposito]),
        sangria: converterTextoMoedaParaNumero(row[colSangria]),
        valorBruto: converterTextoMoedaParaNumero(row[colValorBruto]),
        taxa: converterTextoMoedaParaNumero(row[colTaxa]),
        valorLiquido: converterTextoMoedaParaNumero(row[colValorLiquido]),
        real: converterTextoMoedaParaNumero(row[colReal]),
        diferenca: converterTextoMoedaParaNumero(row[colDiferenca]),
      }
      continue
    }

    // Sub-cabeçalho de bandeiras: "Descrição | Valor liquido"
    const celCol1 = normalizarChave(row[colValor] || row[1] || '')
    const celCol0VaziaOuRecebimento =
      !celTp || normTp === 'recebimentos' || normTp.startsWith('recebimentos:')

    if (celCol0VaziaOuRecebimento && (celCol1.includes('descricao') || celCol1 === 'descricao')) {
      // Cabeçalho da sub-tabela de bandeiras, avança
      continue
    }

    // Sub-linha por bandeira: celTp vazia e coluna 1 com nome de bandeira (ex: Elo, Mastercard, Visa, Maestro...)
    if (celCol0VaziaOuRecebimento && celCol1 && !celCol1.includes('descricao')) {
      const nomeBandeira = String(row[colValor] || row[1] || '').trim()
      const valorLiquidoBandeira =
        converterTextoMoedaParaNumero(row[colDeposito] || row[2]) ||
        converterTextoMoedaParaNumero(row[colValorLiquido] || row[6])

      if (linhaPaiAtual && nomeBandeira && valorLiquidoBandeira !== undefined) {
        // Inicializa ou atualiza sub-linha correspondente na linha pai
        if (!linhaPaiAtual.subLinhas) {
          linhaPaiAtual.subLinhas = []
        }

        const normBandeiraNova = normalizarChave(nomeBandeira)
        const subExistente = linhaPaiAtual.subLinhas.find(
          (sb) =>
            normalizarChave(sb.descricao) === normBandeiraNova ||
            normalizarChave(sb.descricao).includes(normBandeiraNova) ||
            normBandeiraNova.includes(normalizarChave(sb.descricao)),
        )

        if (subExistente) {
          // Se já existia uma ocorrência da mesma bandeira (ex: outro PDV), soma
          subExistente.valorLiquido =
            Math.round(((subExistente.valorLiquido || 0) + valorLiquidoBandeira) * 100) / 100
        } else {
          linhaPaiAtual.subLinhas.push({
            id: `${linhaPaiAtual.id}_band_${linhaPaiAtual.subLinhas.length}`,
            descricao: nomeBandeira,
            valorLiquido: valorLiquidoBandeira,
          })
        }
      }
      continue
    }

    // Detecta se a linha traz indicação de PDV em cabeçalho de seção (ex: "PDV 01", "PDV: 1")
    const matchPdvSecao = celTp.match(/^(?:pdv|caixa)\s*[:#-]?\s*(\d+|[a-z0-9_-]+)/i)
    if (matchPdvSecao) {
      pdvContextoAtual = matchPdvSecao[1].trim()
    }

    // Linha de Forma de Pagamento (Tp. Recebimento preenchido)
    if (celTp) {
      const chaveNorm = normalizarFormaPgto(celTp)
      let linhaEncontrada = mapaLinhasPorNorm.get(chaveNorm)

      // Se não encontrou por igualdade estrita, tenta por semelhança
      if (!linhaEncontrada) {
        for (const [k, lf] of mapaLinhasPorNorm.entries()) {
          if (chaveNorm.includes(k) || k.includes(chaveNorm)) {
            linhaEncontrada = lf
            break
          }
        }
      }

      const valLido = converterTextoMoedaParaNumero(row[colValor])
      const depLido = converterTextoMoedaParaNumero(row[colDeposito])
      const sangLido = converterTextoMoedaParaNumero(row[colSangria])
      const taxaLida = converterTextoMoedaParaNumero(row[colTaxa])
      const realLido = converterTextoMoedaParaNumero(row[colReal])

      if (linhaEncontrada) {
        linhaPaiAtual = linhaEncontrada
        leuAoMenosUmaForma = true

        // IMPORTANTE: Se o relatório tiver mais de uma linha para a mesma forma (ex: 2 PDVs com CARTAO CREDITO-TEF Rotativo),
        // SOMA as colunas Valor/Real/Sangria/Taxa.
        linhaEncontrada.valor = Math.round(((linhaEncontrada.valor || 0) + valLido) * 100) / 100
        linhaEncontrada.sangria =
          Math.round(((linhaEncontrada.sangria || 0) + sangLido) * 100) / 100
        linhaEncontrada.taxa =
          Math.round(((linhaEncontrada.taxa || 0) + (taxaLida || 0)) * 100) / 100
        linhaEncontrada.real = Math.round(((linhaEncontrada.real || 0) + realLido) * 100) / 100

        // Regra de Negócio: O Depósito importado vem EXCLUSIVAMENTE do que o relatório traz
        // na coluna Depósito da linha Dinheiro — substitui qualquer valor anterior e nunca soma
        // com o fundo configurado do sistema.
        linhaEncontrada.deposito =
          Math.round(((linhaEncontrada.deposito || 0) + depLido) * 100) / 100

        // Se for linha de Dinheiro e trouxer depósito > 0, registra detalhe por PDV caso disponível
        if (linhaEncontrada.id === 'dinheiro' && depLido > 0) {
          const pdvLinha =
            (colPdvRec !== -1 ? String(row[colPdvRec] || '').trim() : '') || pdvContextoAtual
          if (pdvLinha) {
            const anterior = fundosPorPdvMap.get(pdvLinha) || 0
            fundosPorPdvMap.set(pdvLinha, Math.round((anterior + depLido) * 100) / 100)
          }
        }

        // Recalcula campos automáticos (Valor Bruto, Valor Líquido, Diferença)
        const recalculada = calcularLinhaRecebimento(linhaEncontrada)
        Object.assign(linhaEncontrada, recalculada)

        // Registra para auditoria/conferência por forma
        const rItem = formasLidasRelatorioMap.get(linhaEncontrada.id) || {
          tipoOriginal: linhaEncontrada.tipoRecebimento,
          linhaMapeadaId: linhaEncontrada.id,
          valor: 0,
          deposito: 0,
          sangria: 0,
          real: 0,
        }
        rItem.valor = Math.round((rItem.valor + valLido) * 100) / 100
        rItem.deposito = Math.round((rItem.deposito + depLido) * 100) / 100
        rItem.sangria = Math.round((rItem.sangria + sangLido) * 100) / 100
        rItem.real = Math.round((rItem.real + realLido) * 100) / 100
        formasLidasRelatorioMap.set(linhaEncontrada.id, rItem)
      } else {
        // Linha não corresponde a nenhuma forma fixa do formulário:
        // NÃO PODE SER IGNORADA SILENCIOSAMENTE!
        linhaPaiAtual = null
        resultado.formasNaoMapeadas.push({
          nome: celTp,
          valor: valLido,
          deposito: depLido,
          sangria: sangLido,
          real: realLido,
        })
      }
    }
  }

  resultado.linhas = linhasForm

  // Se o relatório não trouxe nenhum depósito (> 0) em nenhuma forma,
  // apenas como fallback seguro aplica fundoFixoPadrao se ele estiver configurado
  const linhaDinheiroFinal = linhasForm.find((l) => l.id === 'dinheiro')
  if (
    linhaDinheiroFinal &&
    (!linhaDinheiroFinal.deposito || linhaDinheiroFinal.deposito === 0) &&
    fundoFixoPadrao > 0
  ) {
    linhaDinheiroFinal.deposito = fundoFixoPadrao
    Object.assign(linhaDinheiroFinal, calcularLinhaRecebimento(linhaDinheiroFinal))
  }

  // Se o relatório tiver linha Dinheiro duplicada e o depósito somado exceder o total da linha "Totais",
  // o depósito NÃO pode exceder o total da linha Totais do relatório.
  if (
    resultado.totaisRelatorio &&
    linhaDinheiroFinal &&
    resultado.totaisRelatorio.deposito > 0 &&
    linhaDinheiroFinal.deposito > resultado.totaisRelatorio.deposito
  ) {
    resultado.avisos.push(
      `Aviso: O somatório do depósito da linha Dinheiro (R$ ${linhaDinheiroFinal.deposito.toFixed(2)}) excedeu o total de Depósito da linha Totais do relatório (R$ ${resultado.totaisRelatorio.deposito.toFixed(2)}). O valor foi ajustado para R$ ${resultado.totaisRelatorio.deposito.toFixed(2)}.`,
    )
    linhaDinheiroFinal.deposito = resultado.totaisRelatorio.deposito
    Object.assign(linhaDinheiroFinal, calcularLinhaRecebimento(linhaDinheiroFinal))
  }

  // Preenche o fundo total extraído do relatório a partir da coluna Depósito da linha Dinheiro
  // (e nunca de reforço de caixa).
  resultado.fundoRelatorioTotal = linhaDinheiroFinal?.deposito || 0

  if (fundosPorPdvMap.size > 0) {
    resultado.fundosPorPdv = Array.from(fundosPorPdvMap.entries()).map(([pdv, valor]) => ({
      pdv,
      valor,
    }))
  }

  // Mapeia sobra / falta em dinheiro apurada no relatório a partir da linha Dinheiro
  // (Real − Valor Líquido da linha Dinheiro)
  if (linhaDinheiroFinal) {
    const difDinheiro = Math.round((linhaDinheiroFinal.diferenca || 0) * 100) / 100
    const tipoDif = Math.abs(difDinheiro) <= 0.05 ? 'exato' : difDinheiro > 0 ? 'sobra' : 'falta'

    resultado.sobraDinheiro = {
      valor: difDinheiro,
      tipo: tipoDif,
      real: linhaDinheiroFinal.real || 0,
      valorLiquido: linhaDinheiroFinal.valorLiquido || 0,
    }
  }

  // =========================================================================
  // 4. Validação dos Totais com a linha "Totais >" do Relatório
  // "usar os totais apenas para VALIDAÇÃO: se algum somatório importado não bater
  // com o total do relatório, exibir aviso claro da divergência"
  // =========================================================================
  if (resultado.totaisRelatorio) {
    let somaValor = 0
    let somaDeposito = 0
    let somaSangria = 0
    let somaReal = 0

    linhasForm.forEach((l) => {
      somaValor += l.valor || 0
      somaDeposito += l.deposito || 0
      somaSangria += l.sangria || 0
      somaReal += l.real || 0
    })

    somaValor = Math.round(somaValor * 100) / 100
    somaDeposito = Math.round(somaDeposito * 100) / 100
    somaSangria = Math.round(somaSangria * 100) / 100
    somaReal = Math.round(somaReal * 100) / 100

    const tRel = resultado.totaisRelatorio
    const checarDivergencia = (campo: string, rotulo: string, soma: number, esperado: number) => {
      const dif = Math.round((soma - esperado) * 100) / 100
      if (Math.abs(dif) > 0.05) {
        resultado.divergencias.push({
          campo,
          rotulo,
          valorImportado: soma,
          valorRelatorio: esperado,
          diferenca: dif,
        })
      }
    }

    checarDivergencia('valor', 'Valor', somaValor, tRel.valor)
    checarDivergencia('deposito', 'Depósito (Fundo)', somaDeposito, tRel.deposito)
    checarDivergencia('sangria', 'Sangria', somaSangria, tRel.sangria)
    checarDivergencia('real', 'Real (Conferido)', somaReal, tRel.real)

    if (resultado.divergencias.length > 0) {
      resultado.avisos.push(
        `Atenção: Houve divergência entre os somatórios das formas importadas e a linha Totais do relatório (${resultado.divergencias
          .map(
            (d) =>
              `${d.rotulo}: importado R$ ${d.valorImportado.toFixed(2)} vs relatório R$ ${d.valorRelatorio.toFixed(2)} (dif: R$ ${d.diferenca.toFixed(2)})`,
          )
          .join(', ')}).`,
      )
    }
  }

  // Monta divergências detalhadas por forma de pagamento
  // Lista todas as formas fixas que tiveram valor no relatório ou na linha
  linhasForm.forEach((lf) => {
    const lidoRel = formasLidasRelatorioMap.get(lf.id)
    const valRel = lidoRel ? lidoRel.valor : 0
    const realRel = lidoRel ? lidoRel.real : 0
    const valImp = lf.valor || 0
    const realImp = lf.real || 0

    const difVal = Math.round((valImp - valRel) * 100) / 100
    const difReal = Math.round((realImp - realRel) * 100) / 100

    if (valRel > 0 || valImp > 0 || realRel > 0 || realImp > 0) {
      resultado.divergenciasPorForma.push({
        forma: lf.tipoRecebimento,
        valorRelatorio: valRel,
        valorImportado: valImp,
        diferencaValor: difVal,
        realRelatorio: realRel,
        realImportado: realImp,
        diferencaReal: difReal,
      })
    }
  })

  // Se houver formas não mapeadas, inclui aviso e lista de não-mapeadas
  if (resultado.formasNaoMapeadas.length > 0) {
    const totalNaoMapeado = resultado.formasNaoMapeadas.reduce((acc, f) => acc + f.valor, 0)
    resultado.avisos.push(
      `Foram encontradas ${resultado.formasNaoMapeadas.length} forma(s) de pagamento no relatório sem correspondência no formulário (Total: R$ ${totalNaoMapeado.toFixed(2)}).`,
    )
  }

  if (leuAoMenosUmaForma) {
    resultado.sucesso = true
  } else {
    resultado.erros.push(
      'Nenhuma forma de pagamento correspondente foi encontrada na aba "recebimentos". Verifique o formato do relatório exportado.',
    )
  }

  return resultado
}
