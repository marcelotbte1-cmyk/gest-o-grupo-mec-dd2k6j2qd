import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import { parseNumeroPtBr, normalizarTexto } from '@/lib/fechamentoParser'
import type {
  DiaMasterRetailParsed,
  DetalhePdvFechamento,
} from '@/services/masterRetailImportParser'

/**
 * Mapeamento fixo de códigos de franquia conhecidos para os códigos de cadastro do sistema
 * Exemplo documentado em ANALISE_FINANCAS360.md: 3978 = SP Taubaté Shopping = Loja 01
 */
export const MAPA_CODIGOS_FRANQUIA_PADRAO: Record<string, string> = {
  '3978': 'Loja 01', // Cacau Show Taubaté Shopping (L01)
}

/**
 * Chaves da matriz de conciliação / fechamento
 */
export type ModalidadeFinancas360Key =
  | 'dinheiro'
  | 'cartaoCred1x'
  | 'cartaoCredParc'
  | 'cartaoDebTef'
  | 'pixTef'
  | 'pixPos'
  | 'alimentacaoTef'
  | 'posDeb'
  | 'posCred'
  | 'posCredParc'
  | 'ifood'
  | 'ecommerce'
  | 'mazzaDinheiro'
  | 'boleto'
  | 'outros'

export interface TransacaoFinancas360 {
  codLoja: string
  nomeLoja: string
  codVenda: string
  pdv: string
  dataVendaRaw: string
  dataIso: string // YYYY-MM-DD
  hora: string // HH:mm:ss
  valorVenda: number
  taxa?: number
  bandeira?: string
  tipoRecebimento: string
  subtipoRecebimento: string
  parcelamentoRecebimento: string
  nsu: string
  modalidade: ModalidadeFinancas360Key
  modalidadeLabel: string
  naoMapeada?: boolean
}

export interface ModalidadeDiaResumo {
  chave: ModalidadeFinancas360Key
  label: string
  valor: number
  quantidade: number
}

export interface DiaFinancas360Agrupado {
  dataIso: string // YYYY-MM-DD
  codLoja: string
  nomeLoja: string
  lojaSugeridaCodigo?: string
  totalDia: number
  quantidadeTransacoes: number
  pdvs: string[]
  modalidades: ModalidadeDiaResumo[]
  valoresPorChave: Record<ModalidadeFinancas360Key, number>
  taxasPorBandeira: Record<string, number>
  totalTaxasDia: number
  transacoes: TransacaoFinancas360[]
  modalidadesNaoMapeadas: string[]
}

export interface ResultadoParseFinancas360 {
  sucesso: boolean
  codLojaIdentificado: string
  nomeLojaIdentificado: string
  lojaSugeridaCodigo?: string
  dias: DiaFinancas360Agrupado[]
  totalConsolidado: number
  totalTransacoes: number
  pdvsEncontrados: string[]
  modalidadesPresentes: {
    chave: ModalidadeFinancas360Key
    label: string
    valorTotal: number
    transacoesQtd: number
  }[]
  taxasConsolidadasPorBandeira: Record<string, number>
  totalTaxasConsolidado: number
  modalidadesNaoMapeadasUnicas: string[]
  avisos: string[]
  erros: string[]
}

/**
 * Converte data e hora no formato DD/MM/AAAA HH:mm:ss ou número serial do Excel
 * para { dataIso: 'YYYY-MM-DD', hora: 'HH:mm:ss' }
 */
export function parseDataHoraFinancas360(val: any): { dataIso: string; hora: string } | null {
  if (!val) return null

  // Se for number (serial do Excel)
  if (typeof val === 'number') {
    // 25569 = diferença de dias entre epoch Excel (1899-12-30) e epoch Unix (1970-01-01)
    const ms = Math.round((val - 25569) * 86400 * 1000)
    const d = new Date(ms)
    if (!isNaN(d.getTime())) {
      const ano = d.getUTCFullYear()
      const mes = String(d.getUTCMonth() + 1).padStart(2, '0')
      const dia = String(d.getUTCDate()).padStart(2, '0')
      const h = String(d.getUTCHours()).padStart(2, '0')
      const m = String(d.getUTCMinutes()).padStart(2, '0')
      const s = String(d.getUTCSeconds()).padStart(2, '0')
      return { dataIso: `${ano}-${mes}-${dia}`, hora: `${h}:${m}:${s}` }
    }
  }

  const str = String(val).trim()
  if (!str) return null

  // Regex para DD/MM/AAAA [HH:mm:ss]
  const match = str.match(
    /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/,
  )
  if (match) {
    const dia = match[1].padStart(2, '0')
    const mes = match[2].padStart(2, '0')
    const ano = match[3]
    const h = (match[4] || '00').padStart(2, '0')
    const m = (match[5] || '00').padStart(2, '0')
    const s = (match[6] || '00').padStart(2, '0')
    return { dataIso: `${ano}-${mes}-${dia}`, hora: `${h}:${m}:${s}` }
  }

  // Regex para YYYY-MM-DD [HH:mm:ss]
  const matchIso = str.match(
    /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/,
  )
  if (matchIso) {
    const ano = matchIso[1]
    const mes = matchIso[2].padStart(2, '0')
    const dia = matchIso[3].padStart(2, '0')
    const h = (matchIso[4] || '00').padStart(2, '0')
    const m = (matchIso[5] || '00').padStart(2, '0')
    const s = (matchIso[6] || '00').padStart(2, '0')
    return { dataIso: `${ano}-${mes}-${dia}`, hora: `${h}:${m}:${s}` }
  }

  return null
}

/**
 * Mapeamento dos 14 tipos exatos de recebimento do relatório Finanças 360 → colunas do FECHAMENTO
 * Conforme especificação da tarefa:
 * - dinheiro = Dinheiro
 * - cartao cred tef 1x = Créd TEF 1x
 * - cartão credito parc.2x, parc.3x, parc.4x = Créd TEF Parc
 * - cartao debito = Débito TEF
 * - pix = PIX TEF
 * - pix pos = PIX POS
 * - cartao alimentação = Alimentação TEF
 * - pos debito = PÓS Débito
 * - pos credito = PÓS Crédito
 * - pos cred parc2x, parc3x, parc4x = PÓS Créd Parc
 * - ifood = IFOOD
 * - ecommerce = E-commerce
 * - mazza = Mazza (revenda — soma no faturamento/meta)
 * - boleto = Boleto
 */
export function classificarModalidadeFinancas360(
  tipoRaw: string,
  subtipoRaw = '',
  parcRaw = '',
): { chave: ModalidadeFinancas360Key; label: string; naoMapeada: boolean } {
  const tipo = normalizarTexto(tipoRaw || '')
  const subtipo = normalizarTexto(subtipoRaw || '')
  const parc = normalizarTexto(parcRaw || '')

  const conjunto = `${tipo} ${subtipo} ${parc}`.trim()

  // 1. Dinheiro
  if (tipo.includes('dinheiro') || subtipo.includes('dinheiro') || conjunto.includes('dinheiro')) {
    return { chave: 'dinheiro', label: 'Dinheiro', naoMapeada: false }
  }

  // 2. Mazza (revenda — soma no faturamento/meta)
  if (tipo.includes('mazza') || subtipo.includes('mazza') || conjunto.includes('mazza')) {
    return { chave: 'mazzaDinheiro', label: 'Mazza', naoMapeada: false }
  }

  // 3. Boleto
  if (tipo.includes('boleto') || subtipo.includes('boleto') || conjunto.includes('boleto')) {
    return { chave: 'boleto', label: 'Boleto', naoMapeada: false }
  }

  // 4. E-commerce / ecommerce
  if (
    tipo.includes('ecommerce') ||
    tipo.includes('e commerce') ||
    subtipo.includes('ecommerce') ||
    subtipo.includes('e commerce') ||
    conjunto.includes('ecommerce') ||
    conjunto.includes('e commerce')
  ) {
    return { chave: 'ecommerce', label: 'E-commerce', naoMapeada: false }
  }

  // 5. iFood
  if (tipo.includes('ifood') || subtipo.includes('ifood') || conjunto.includes('ifood')) {
    return { chave: 'ifood', label: 'IFOOD', naoMapeada: false }
  }

  // 6. PIX POS
  if (
    tipo === 'pix pos' ||
    subtipo === 'pix pos' ||
    (tipo.includes('pix') && (tipo.includes('pos') || subtipo.includes('pos'))) ||
    conjunto.includes('pix pos')
  ) {
    return { chave: 'pixPos', label: 'PIX POS', naoMapeada: false }
  }

  // 7. PIX (PIX TEF)
  if (tipo.includes('pix') || subtipo.includes('pix') || conjunto.includes('pix')) {
    return { chave: 'pixTef', label: 'PIX TEF', naoMapeada: false }
  }

  // 8. Cartão Alimentação / Refeição (Alimentação TEF)
  if (
    tipo.includes('aliment') ||
    tipo.includes('refeic') ||
    tipo.includes('voucher') ||
    tipo.includes('sodexo') ||
    tipo.includes('alelo') ||
    subtipo.includes('refeic') ||
    subtipo.includes('aliment') ||
    conjunto.includes('alimentacao') ||
    conjunto.includes('refeicao')
  ) {
    return { chave: 'alimentacaoTef', label: 'Alimentação TEF', naoMapeada: false }
  }

  // 9. POS Débito
  if (
    tipo === 'pos debito' ||
    (tipo.includes('pos') && tipo.includes('deb')) ||
    (subtipo.includes('pos') && subtipo.includes('deb')) ||
    conjunto.includes('pos debito')
  ) {
    return { chave: 'posDeb', label: 'PÓS Débito', naoMapeada: false }
  }

  // 10 e 11. POS Crédito (1x / à vista vs Parcelado)
  // Regra do usuário:
  // - 'rotativo', 'a vista', parcelamento '1' ou '1x' -> PÓS Crédito (à vista)
  // - apenas 'parc' + numeração (2x..12x) e 'parcelado' -> PÓS Créd Parc
  if (
    tipo === 'pos credito' ||
    (tipo.includes('pos') && tipo.includes('cred')) ||
    (subtipo.includes('pos') && subtipo.includes('cred')) ||
    conjunto.includes('pos credito') ||
    conjunto.includes('pos cred')
  ) {
    const isExplicitamente1x =
      parc === '1' ||
      parc === '1x' ||
      conjunto.includes('rotativo') ||
      conjunto.includes('a vista') ||
      conjunto.includes('1x') ||
      conjunto.includes('1 x') ||
      conjunto.includes('parc 1x') ||
      conjunto.includes('parc.1x')

    const isParcelado =
      !isExplicitamente1x &&
      (conjunto.includes('parcelado') ||
        /\b(?:parc\.?|parcela(?:mento)?|p)?\s*(?:[2-9]|1[0-2])x\b/i.test(conjunto) ||
        /\b(?:2x|3x|4x|5x|6x|7x|8x|9x|10x|11x|12x)\b/i.test(conjunto) ||
        conjunto.includes('pos cred parc') ||
        conjunto.includes('pos credito parc') ||
        conjunto.includes('credito parc') ||
        conjunto.includes('cred parc'))

    if (isParcelado) {
      return { chave: 'posCredParc', label: 'PÓS Créd Parc', naoMapeada: false }
    }
    return { chave: 'posCred', label: 'PÓS Crédito', naoMapeada: false }
  }

  // 12. Cartão Débito (Débito TEF)
  if (
    tipo.includes('cartao debito') ||
    tipo === 'debito' ||
    subtipo.includes('tef debito') ||
    conjunto.includes('debito tef') ||
    conjunto.includes('cartao deb')
  ) {
    return { chave: 'cartaoDebTef', label: 'Débito TEF', naoMapeada: false }
  }

  // 13 e 14. Cartão Crédito TEF (1x vs Parcelado)
  // Regra do usuário:
  // - 'rotativo', 'a vista', parcelamento '1' ou '1x' -> Créd TEF 1x
  // - apenas 'parc' + numeração (2x..12x) e 'parcelado' -> Créd TEF Parc
  if (
    tipo.includes('cartao cred') ||
    tipo === 'credito' ||
    subtipo.includes('tef cred') ||
    conjunto.includes('cred tef') ||
    conjunto.includes('cartao credito')
  ) {
    const isExplicitamente1x =
      parc === '1' ||
      parc === '1x' ||
      conjunto.includes('rotativo') ||
      conjunto.includes('a vista') ||
      conjunto.includes('1x') ||
      conjunto.includes('1 x') ||
      conjunto.includes('parc 1x') ||
      conjunto.includes('parc.1x')

    const isParcelado =
      !isExplicitamente1x &&
      (conjunto.includes('parcelado') ||
        /\b(?:parc\.?|parcela(?:mento)?|p)?\s*(?:[2-9]|1[0-2])x\b/i.test(conjunto) ||
        /\b(?:2x|3x|4x|5x|6x|7x|8x|9x|10x|11x|12x)\b/i.test(conjunto) ||
        conjunto.includes('cartao credito parc') ||
        conjunto.includes('credito parc') ||
        conjunto.includes('cred parc'))

    if (isParcelado) {
      return { chave: 'cartaoCredParc', label: 'Créd TEF Parc', naoMapeada: false }
    }
    return { chave: 'cartaoCred1x', label: 'Créd TEF 1x', naoMapeada: false }
  }

  // Se não foi reconhecida com precisão
  const descNaoMapeada =
    [tipoRaw, subtipoRaw, parcRaw].filter(Boolean).join(' / ') || 'Não identificado'
  return { chave: 'outros', label: `Não mapeado (${descNaoMapeada})`, naoMapeada: true }
}

/**
 * Parser do relatório Finanças 360 (.xlsx)
 * Lê a aba contendo transações individuais (Cód Loja, Nome Loja, Cód Venda, PDV, Data Venda, Valor Venda, ...)
 * Agrupa por dia e por modalidade.
 */
export function parseFinancas360Workbook(
  fileBuffer: ArrayBuffer,
  _nomeArquivo?: string,
): ResultadoParseFinancas360 {
  const wb = XLSX.read(fileBuffer, { type: 'array' })
  const sheetNames = wb.SheetNames

  const resultado: ResultadoParseFinancas360 = {
    sucesso: false,
    codLojaIdentificado: '',
    nomeLojaIdentificado: '',
    dias: [],
    totalConsolidado: 0,
    totalTransacoes: 0,
    pdvsEncontrados: [],
    modalidadesPresentes: [],
    taxasConsolidadasPorBandeira: {},
    totalTaxasConsolidado: 0,
    modalidadesNaoMapeadasUnicas: [],
    avisos: [],
    erros: [],
  }

  // Encontra a aba adequada: prefere "Finanças 360" ou primeira que tenha cabeçalhos característicos
  let targetSheetName = sheetNames[0]
  for (const sName of sheetNames) {
    const norm = normalizarTexto(sName)
    if (norm.includes('financa') || norm.includes('360')) {
      targetSheetName = sName
      break
    }
  }

  const ws = wb.Sheets[targetSheetName]
  if (!ws) {
    resultado.erros.push('Não foi possível localizar aba com dados no arquivo.')
    return resultado
  }

  const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
  if (rows.length < 2) {
    resultado.erros.push('Planilha vazia ou sem linhas de registros.')
    return resultado
  }

  // 1. Localizar linha de cabeçalho (procura colunas: Cód Loja, Nome Loja, Data Venda, Valor Venda)
  let headerRowIndex = -1
  let colCodLoja = -1
  let colNomeLoja = -1
  let colCodVenda = -1
  let colPdv = -1
  let colDataVenda = -1
  let colValorVenda = -1
  let colTipoRec = -1
  let colSubtipoRec = -1
  let colParc = -1
  let colNsu = -1
  let colTaxa = -1
  let colBandeira = -1

  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r] || []
    const rowNorm = row.map((cell) => normalizarTexto(String(cell || '')))

    const idxData = rowNorm.findIndex((c) => c.includes('data venda') || c === 'data')
    const idxValor = rowNorm.findIndex((c) => c.includes('valor venda') || c.includes('valor'))
    const idxCodLoja = rowNorm.findIndex((c) => c.includes('cod loja') || c.includes('codigo loja'))

    if (idxData !== -1 && idxValor !== -1) {
      headerRowIndex = r
      colDataVenda = idxData
      colValorVenda = idxValor
      colCodLoja = idxCodLoja !== -1 ? idxCodLoja : 0
      colNomeLoja = rowNorm.findIndex((c) => c.includes('nome loja') || c === 'loja')
      colCodVenda = rowNorm.findIndex(
        (c) => c.includes('cod venda') || c.includes('cupom') || c.includes('venda'),
      )
      colPdv = rowNorm.findIndex(
        (c) => c === 'pdv' || c.includes('caixa') || c.includes('terminal'),
      )
      colTipoRec = rowNorm.findIndex(
        (c) => c.includes('tipo recebimento') || c.includes('forma') || c.includes('meio'),
      )
      colSubtipoRec = rowNorm.findIndex(
        (c) => c.includes('subtipo recebimento') || c.includes('subtipo'),
      )
      colParc = rowNorm.findIndex((c) => c.includes('parcelamento') || c.includes('plano'))
      colNsu = rowNorm.findIndex(
        (c) => c === 'nsu' || c.includes('autorizacao') || c.includes('transacao'),
      )
      colTaxa = rowNorm.findIndex(
        (c) => c.includes('taxa') || c.includes('tarifa') || c.includes('mdr'),
      )
      colBandeira = rowNorm.findIndex(
        (c) => c.includes('bandeira') || c.includes('rede') || c.includes('adquirente'),
      )
      break
    }
  }

  // Se não localizou por nomes, usa índices default de ANALISE_FINANCAS360.md:
  // 0: Cód Loja, 1: Nome Loja, 2: Cód Venda, 3: PDV, 4: Data Venda, 5: Valor Venda,
  // 6: Tipo Recebimento, 7: Subtipo Recebimento, 8: Parcelamento Recebimento, 9: NSU
  if (headerRowIndex === -1) {
    headerRowIndex = 1 // Linha 2 do Excel (index 1)
    colCodLoja = 0
    colNomeLoja = 1
    colCodVenda = 2
    colPdv = 3
    colDataVenda = 4
    colValorVenda = 5
    colTipoRec = 6
    colSubtipoRec = 7
    colParc = 8
    colNsu = 9
  }

  // 2. Iterar linhas e processar transações
  const transacoesPorDia = new Map<string, TransacaoFinancas360[]>()
  const pdvsSet = new Set<string>()
  const modalidadesNaoMapeadasSet = new Set<string>()
  let lojaCodDetectado = ''
  let lojaNomeDetectado = ''

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row || row.length === 0) continue

    const dataRaw = row[colDataVenda]
    const valorRaw = row[colValorVenda]

    // Se a linha não tiver valor nem data, pula
    if (dataRaw === undefined || dataRaw === '' || valorRaw === undefined || valorRaw === '') {
      continue
    }

    const valor = parseNumeroPtBr(valorRaw)
    if (valor === null || isNaN(valor)) {
      continue
    }

    const parsedData = parseDataHoraFinancas360(dataRaw)
    if (!parsedData) {
      continue
    }

    const codLoja = String(row[colCodLoja] !== undefined ? row[colCodLoja] : '').trim()
    const nomeLoja = String(row[colNomeLoja] !== undefined ? row[colNomeLoja] : '').trim()
    const codVenda = String(row[colCodVenda] !== undefined ? row[colCodVenda] : '').trim()
    const pdvRaw = String(row[colPdv] !== undefined ? row[colPdv] : '').trim()
    const pdv = pdvRaw ? pdvRaw.padStart(2, '0') : '01'
    const tipoRec = String(row[colTipoRec] !== undefined ? row[colTipoRec] : '').trim()
    const subtipoRec = String(row[colSubtipoRec] !== undefined ? row[colSubtipoRec] : '').trim()
    const parcRec = String(row[colParc] !== undefined ? row[colParc] : '').trim()
    const nsu = String(row[colNsu] !== undefined ? row[colNsu] : '').trim()

    // Taxa / Tarifa opcional trazida pelo relatório
    let taxaVal = 0
    if (colTaxa !== -1 && row[colTaxa] !== undefined && row[colTaxa] !== '') {
      const parsedTaxa = parseNumeroPtBr(row[colTaxa])
      if (parsedTaxa !== null && !isNaN(parsedTaxa) && parsedTaxa > 0) {
        taxaVal = parsedTaxa
      }
    }

    let bandeiraNome = ''
    if (colBandeira !== -1 && row[colBandeira] !== undefined && row[colBandeira] !== '') {
      bandeiraNome = String(row[colBandeira]).trim()
    }

    if (!lojaCodDetectado && codLoja) lojaCodDetectado = codLoja
    if (!lojaNomeDetectado && nomeLoja) lojaNomeDetectado = nomeLoja

    if (pdv) pdvsSet.add(pdv)

    const classif = classificarModalidadeFinancas360(tipoRec, subtipoRec, parcRec)

    if (classif.naoMapeada) {
      const rotuloDesc = [tipoRec, subtipoRec, parcRec].filter(Boolean).join(' | ')
      modalidadesNaoMapeadasSet.add(rotuloDesc || 'Não identificado')
    }

    const transacao: TransacaoFinancas360 = {
      codLoja,
      nomeLoja,
      codVenda,
      pdv,
      dataVendaRaw: String(dataRaw),
      dataIso: parsedData.dataIso,
      hora: parsedData.hora,
      valorVenda: valor,
      taxa: taxaVal,
      bandeira: bandeiraNome,
      tipoRecebimento: tipoRec,
      subtipoRecebimento: subtipoRec,
      parcelamentoRecebimento: parcRec,
      nsu,
      modalidade: classif.chave,
      modalidadeLabel: classif.label,
      naoMapeada: classif.naoMapeada,
    }

    if (!transacoesPorDia.has(parsedData.dataIso)) {
      transacoesPorDia.set(parsedData.dataIso, [])
    }
    transacoesPorDia.get(parsedData.dataIso)!.push(transacao)
  }

  if (transacoesPorDia.size === 0) {
    resultado.erros.push(
      'Nenhuma transação com data e valor válidos foi identificada no arquivo Finanças 360.',
    )
    return resultado
  }

  // 3. Montar dias agrupados
  const diasOrdenados = Array.from(transacoesPorDia.keys()).sort()
  const totaisAcumuladosPorModalidade = new Map<
    ModalidadeFinancas360Key,
    { label: string; valorTotal: number; transacoesQtd: number }
  >()

  let totalGeral = 0
  let totalTransacoesGeral = 0

  const diasAgrupados: DiaFinancas360Agrupado[] = diasOrdenados.map((dataIso) => {
    const txs = transacoesPorDia.get(dataIso)!
    let totalDia = 0
    const pdvsDiaSet = new Set<string>()
    const modMap = new Map<
      ModalidadeFinancas360Key,
      { label: string; valor: number; qtd: number }
    >()
    const naoMapeadasDia = new Set<string>()

    const valoresPorChave: Record<ModalidadeFinancas360Key, number> = {
      dinheiro: 0,
      cartaoCred1x: 0,
      cartaoCredParc: 0,
      cartaoDebTef: 0,
      pixTef: 0,
      pixPos: 0,
      alimentacaoTef: 0,
      posDeb: 0,
      posCred: 0,
      posCredParc: 0,
      ifood: 0,
      ecommerce: 0,
      mazzaDinheiro: 0,
      boleto: 0,
      outros: 0,
    }

    const taxasDiaPorBandeira: Record<string, number> = {}
    let totalTaxasDia = 0

    for (const tx of txs) {
      totalDia += tx.valorVenda
      pdvsDiaSet.add(tx.pdv)

      valoresPorChave[tx.modalidade] =
        Math.round(((valoresPorChave[tx.modalidade] || 0) + tx.valorVenda) * 100) / 100

      if (tx.naoMapeada) {
        naoMapeadasDia.add(`${tx.tipoRecebimento} / ${tx.subtipoRecebimento}`)
      }

      if (tx.taxa && tx.taxa > 0) {
        totalTaxasDia = Math.round((totalTaxasDia + tx.taxa) * 100) / 100
        const bandKey = tx.bandeira || tx.modalidadeLabel
        taxasDiaPorBandeira[bandKey] =
          Math.round(((taxasDiaPorBandeira[bandKey] || 0) + tx.taxa) * 100) / 100
      }

      const atual = modMap.get(tx.modalidade) || {
        label: tx.modalidadeLabel,
        valor: 0,
        qtd: 0,
      }
      atual.valor = Math.round((atual.valor + tx.valorVenda) * 100) / 100
      atual.qtd += 1
      modMap.set(tx.modalidade, atual)

      // Acumulador geral
      const atualGeral = totaisAcumuladosPorModalidade.get(tx.modalidade) || {
        label: tx.modalidadeLabel,
        valorTotal: 0,
        transacoesQtd: 0,
      }
      atualGeral.valorTotal = Math.round((atualGeral.valorTotal + tx.valorVenda) * 100) / 100
      atualGeral.transacoesQtd += 1
      totaisAcumuladosPorModalidade.set(tx.modalidade, atualGeral)
    }

    totalDia = Math.round(totalDia * 100) / 100
    totalGeral = Math.round((totalGeral + totalDia) * 100) / 100
    totalTransacoesGeral += txs.length

    const modalidadesDia: ModalidadeDiaResumo[] = Array.from(modMap.entries()).map(
      ([chave, m]) => ({
        chave,
        label: m.label,
        valor: m.valor,
        quantidade: m.qtd,
      }),
    )

    return {
      dataIso,
      codLoja: lojaCodDetectado,
      nomeLoja: lojaNomeDetectado,
      lojaSugeridaCodigo: MAPA_CODIGOS_FRANQUIA_PADRAO[lojaCodDetectado],
      totalDia,
      quantidadeTransacoes: txs.length,
      pdvs: Array.from(pdvsDiaSet).sort(),
      modalidades: modalidadesDia,
      valoresPorChave,
      taxasPorBandeira: taxasDiaPorBandeira,
      totalTaxasDia,
      transacoes: txs,
      modalidadesNaoMapeadas: Array.from(naoMapeadasDia),
    }
  })

  // Consolidação de taxas por bandeira
  const taxasGeraisPorBandeira: Record<string, number> = {}
  let totalTaxasGeral = 0
  for (const d of diasAgrupados) {
    totalTaxasGeral = Math.round((totalTaxasGeral + d.totalTaxasDia) * 100) / 100
    for (const [band, val] of Object.entries(d.taxasPorBandeira)) {
      taxasGeraisPorBandeira[band] =
        Math.round(((taxasGeraisPorBandeira[band] || 0) + val) * 100) / 100
    }
  }

  resultado.sucesso = true
  resultado.codLojaIdentificado = lojaCodDetectado
  resultado.nomeLojaIdentificado = lojaNomeDetectado
  resultado.lojaSugeridaCodigo = MAPA_CODIGOS_FRANQUIA_PADRAO[lojaCodDetectado]
  resultado.dias = diasAgrupados
  resultado.totalConsolidado = totalGeral
  resultado.totalTransacoes = totalTransacoesGeral
  resultado.pdvsEncontrados = Array.from(pdvsSet).sort()
  resultado.modalidadesNaoMapeadasUnicas = Array.from(modalidadesNaoMapeadasSet)
  resultado.taxasConsolidadasPorBandeira = taxasGeraisPorBandeira
  resultado.totalTaxasConsolidado = totalTaxasGeral

  resultado.modalidadesPresentes = Array.from(totaisAcumuladosPorModalidade.entries()).map(
    ([chave, v]) => ({
      chave,
      label: v.label,
      valorTotal: v.valorTotal,
      transacoesQtd: v.transacoesQtd,
    }),
  )

  if (resultado.modalidadesNaoMapeadasUnicas.length > 0) {
    resultado.avisos.push(
      `${resultado.modalidadesNaoMapeadasUnicas.length} modalidade(s) não reconhecida(s) no arquivo: verifique o detalhamento no preview.`,
    )
  }

  return resultado
}

/**
 * Converte um DiaFinancas360Agrupado para a estrutura padrão DiaMasterRetailParsed
 * que alimenta a gravação e a matriz de conciliação (/fechamento-auditoria)
 */
export function converterFinancas360ParaMasterRetail(
  dia: DiaFinancas360Agrupado,
  fundoFixoAplicado = 0,
): DiaMasterRetailParsed {
  const v = dia.valoresPorChave

  // Constrói lista de recebimentos detalhados para detalhes_conciliacao.recebimentos
  // A matriz de conciliação em conciliacaoMatrizService.extrairFechamentoValores lê isso diretamente!
  const recebimentos = [
    {
      tipo: 'Dinheiro',
      meioNome: 'DINHEIRO',
      valor: v.dinheiro,
      deposito: fundoFixoAplicado,
      sangria: 0,
      valorBruto: v.dinheiro,
      taxa: 0,
      valorLiquido: v.dinheiro,
      real: v.dinheiro,
      diferenca: 0,
    },
    {
      tipo: 'Cartão Crédito TEF 1x',
      meioNome: 'CARTAO CREDITO TEF 1X',
      valor: v.cartaoCred1x,
      deposito: 0,
      sangria: 0,
      valorBruto: v.cartaoCred1x,
      taxa: 0,
      valorLiquido: v.cartaoCred1x,
      real: v.cartaoCred1x,
      diferenca: 0,
    },
    {
      tipo: 'Cartão Crédito TEF Parc',
      meioNome: 'CARTAO CREDITO TEF PARC',
      valor: v.cartaoCredParc,
      deposito: 0,
      sangria: 0,
      valorBruto: v.cartaoCredParc,
      taxa: 0,
      valorLiquido: v.cartaoCredParc,
      real: v.cartaoCredParc,
      diferenca: 0,
    },
    {
      tipo: 'Cartão Débito TEF',
      meioNome: 'CARTAO DEBITO TEF',
      valor: v.cartaoDebTef,
      deposito: 0,
      sangria: 0,
      valorBruto: v.cartaoDebTef,
      taxa: 0,
      valorLiquido: v.cartaoDebTef,
      real: v.cartaoDebTef,
      diferenca: 0,
    },
    {
      tipo: 'PIX TEF',
      meioNome: 'PIX TEF',
      valor: v.pixTef,
      deposito: 0,
      sangria: 0,
      valorBruto: v.pixTef,
      taxa: 0,
      valorLiquido: v.pixTef,
      real: v.pixTef,
      diferenca: 0,
    },
    {
      tipo: 'PIX POS',
      meioNome: 'PIX POS',
      valor: v.pixPos,
      deposito: 0,
      sangria: 0,
      valorBruto: v.pixPos,
      taxa: 0,
      valorLiquido: v.pixPos,
      real: v.pixPos,
      diferenca: 0,
    },
    {
      tipo: 'Alimentação TEF',
      meioNome: 'ALIMENTACAO TEF',
      valor: v.alimentacaoTef,
      deposito: 0,
      sangria: 0,
      valorBruto: v.alimentacaoTef,
      taxa: 0,
      valorLiquido: v.alimentacaoTef,
      real: v.alimentacaoTef,
      diferenca: 0,
    },
    {
      tipo: 'POS Débito',
      meioNome: 'POS DEBITO',
      valor: v.posDeb,
      deposito: 0,
      sangria: 0,
      valorBruto: v.posDeb,
      taxa: 0,
      valorLiquido: v.posDeb,
      real: v.posDeb,
      diferenca: 0,
    },
    {
      tipo: 'POS Crédito',
      meioNome: 'POS CREDITO',
      valor: v.posCred,
      deposito: 0,
      sangria: 0,
      valorBruto: v.posCred,
      taxa: 0,
      valorLiquido: v.posCred,
      real: v.posCred,
      diferenca: 0,
    },
    {
      tipo: 'POS Créd Parc',
      meioNome: 'POS CRED PARC',
      valor: v.posCredParc,
      deposito: 0,
      sangria: 0,
      valorBruto: v.posCredParc,
      taxa: 0,
      valorLiquido: v.posCredParc,
      real: v.posCredParc,
      diferenca: 0,
    },
    {
      tipo: 'iFood',
      meioNome: 'IFOOD',
      valor: v.ifood,
      deposito: 0,
      sangria: 0,
      valorBruto: v.ifood,
      taxa: 0,
      valorLiquido: v.ifood,
      real: v.ifood,
      diferenca: 0,
    },
    {
      tipo: 'E-commerce',
      meioNome: 'ECOMMERCE',
      valor: v.ecommerce,
      deposito: 0,
      sangria: 0,
      valorBruto: v.ecommerce,
      taxa: 0,
      valorLiquido: v.ecommerce,
      real: v.ecommerce,
      diferenca: 0,
    },
    {
      tipo: 'Mazza Dinheiro',
      meioNome: 'MAZZA DINHEIRO',
      valor: v.mazzaDinheiro,
      deposito: 0,
      sangria: 0,
      valorBruto: v.mazzaDinheiro,
      taxa: 0,
      valorLiquido: v.mazzaDinheiro,
      real: v.mazzaDinheiro,
      diferenca: 0,
    },
    {
      tipo: 'Boleto',
      meioNome: 'BOLETO',
      valor: v.boleto,
      deposito: 0,
      sangria: 0,
      valorBruto: v.boleto,
      taxa: 0,
      valorLiquido: v.boleto,
      real: v.boleto,
      diferenca: 0,
    },
  ]

  if (v.outros > 0) {
    recebimentos.push({
      tipo: 'Outros / Não mapeado',
      meioNome: 'OUTROS NAO MAPEADOS',
      valor: v.outros,
      deposito: 0,
      sangria: 0,
      valorBruto: v.outros,
      taxa: 0,
      valorLiquido: v.outros,
      real: v.outros,
      diferenca: 0,
    })
  }

  // Filtrar apenas recebimentos com valor > 0
  const recebimentosAtivos = recebimentos.filter((r) => r.valor > 0)

  // Totais agregados
  const totalCartao =
    Math.round(
      (v.cartaoCred1x +
        v.cartaoCredParc +
        v.cartaoDebTef +
        v.alimentacaoTef +
        v.posDeb +
        v.posCred +
        v.posCredParc) *
        100,
    ) / 100
  const totalPix = Math.round((v.pixTef + v.pixPos) * 100) / 100

  // Mazza é revenda — soma no faturamento/meta geral
  const totalMazza = v.mazzaDinheiro
  const totalLojaSemMazza = Math.round((dia.totalDia - totalMazza) * 100) / 100

  const pdvsDetalhe: DetalhePdvFechamento[] = dia.pdvs.map((pdv) => ({
    pdv,
    turno: 'Geral',
    operador: 'Operador Finanças 360',
    situacao: 'Fechado',
    abertura: `${dia.dataIso} 00:00:00`,
    fechamento: `${dia.dataIso} 23:59:59`,
  }))

  return {
    data: dia.dataIso,
    lojaCodigoOuNome: dia.nomeLoja || dia.codLoja,
    pdvs: pdvsDetalhe,
    recebimentos: recebimentosAtivos,
    ocorrencias: {
      reforcoTotal: 0,
      reforcoQtd: 0,
      sangriaTotal: 0,
      sangriaQtd: 0,
      sangriaCaixinhaTotal: 0,
      cancelamentoCuponsTotal: 0,
      cancelamentoCuponsQtd: 0,
      cancelamentoItensTotal: 0,
      cancelamentoItensQtd: 0,
      detalhesCancelamentos: [],
    },
    totais: {
      valor: dia.totalDia,
      deposito: fundoFixoAplicado,
      sangria: 0,
      valorBruto: dia.totalDia,
      taxa: dia.totalTaxasDia || 0,
      valorLiquido: Math.round((dia.totalDia - (dia.totalTaxasDia || 0)) * 100) / 100,
      real: dia.totalDia,
      diferenca: 0,
    },
    totalDinheiro: v.dinheiro,
    totalCartao,
    totalPix,
    totalIfood: v.ifood,
    totalMoedas: 0,
    totalEcommerce: v.ecommerce,
    totalCorpComNf: 0,
    totalCorpSemNf: 0,
    totalGremeros: 0,
    totalGremios: 0,
    totalMazza,
    totalLojaSemMazza,
    totalFaturamentoGeral: dia.totalDia,
  } as any
}

/**
 * Salva os fechamentos do Finanças 360 com deduplicação loja + data
 * Reusa o padrão consagrado de salvarFechamentosMasterRetailLote
 */
export async function salvarFechamentosFinancas360Lote(
  lojaId: string,
  dias: DiaFinancas360Agrupado[],
  origemArquivo: string,
  usuarioId: string,
): Promise<{ gravados: number; atualizados: number; erros: string[] }> {
  let gravados = 0
  let atualizados = 0
  const erros: string[] = []

  // Carrega PDVs da loja para vincular ao primeiro PDV ativo se existir
  let pdvId: string | null = null
  try {
    const pdvs = await pb.collection('pdvs').getFullList({
      filter: `loja_id = '${lojaId}' && ativo = true`,
      sort: 'codigo',
    })
    if (pdvs.length > 0) pdvId = pdvs[0].id
  } catch {
    /* intentionally ignored */
  }

  // Carrega fundo fixo configurado da loja
  let fundoFixoTotal = 0
  try {
    const cfg = await pb.collection('configuracoes_loja').getFullList({
      filter: `loja_id = '${lojaId}' && chave = 'fundo_fixo_total'`,
    })
    if (cfg.length > 0 && cfg[0].valor) {
      fundoFixoTotal = parseFloat(cfg[0].valor) || 0
    }
  } catch {
    /* intentionally ignored */
  }

  for (const dia of dias) {
    try {
      const dataIso = dia.dataIso
      const dataFormatadaPb = `${dataIso} 00:00:00.000Z`
      const diaMR = converterFinancas360ParaMasterRetail(dia, fundoFixoTotal)

      // 1. Procura se já existe fechamento registrado para este loja_id e data
      const existentes = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
        limit: 1,
      })

      const envelopeEsperado = Math.max(
        0,
        Math.round((diaMR.totalDinheiro - fundoFixoTotal) * 100) / 100,
      )

      const payload: Record<string, any> = {
        loja_id: lojaId,
        data: dataFormatadaPb,
        usuario_id: usuarioId,
        status: 'Conciliado',
        total_dia: diaMR.totalFaturamentoGeral,
        total_pdv: diaMR.totalFaturamentoGeral,
        quantidade_tickets: dia.quantidadeTransacoes,
        ticket_medio:
          dia.quantidadeTransacoes > 0
            ? Math.round((diaMR.totalFaturamentoGeral / dia.quantidadeTransacoes) * 100) / 100
            : 0,
        fundo_esperado: fundoFixoTotal,
        fundo_contado: fundoFixoTotal,
        sobra_falta: 0,
        total_loja: diaMR.totalLojaSemMazza,
        total_mazza: diaMR.totalMazza || 0,
        total_mazza_dinheiro: dia.valoresPorChave.mazzaDinheiro || 0,
        total_mazza_boleto: dia.valoresPorChave.boleto || 0,
        total_dinheiro: diaMR.totalDinheiro,
        total_cartao: diaMR.totalCartao,
        total_pix: diaMR.totalPix,
        total_ifood: diaMR.totalIfood,
        total_moedas: 0,
        total_sangria: 0,
        total_sangria_caixinha: 0,
        total_reforco: 0,
        total_envelope: envelopeEsperado,
        detalhes_conciliacao: {
          origem_arquivo: origemArquivo,
          totais_planilha: diaMR.totais,
          recebimentos: diaMR.recebimentos,
          ocorrencias: diaMR.ocorrencias,
          financas360_transacoes_qtd: dia.quantidadeTransacoes,
          financas360_pdvs: dia.pdvs,
          financas360_modalidades: dia.modalidades,
          financas360_taxas_dia: dia.taxasPorBandeira,
          financas360_total_taxas: dia.totalTaxasDia,
        },
        detalhes_pdvs: diaMR.pdvs,
        status_conciliacao_texto: `Conciliado via Finanças 360 (${dia.quantidadeTransacoes} transações)`,
      }
      if (pdvId) payload.pdv_id = pdvId

      if (existentes.length > 0) {
        const fechExistente = existentes[0]

        // Preserva valores operacionais da loja se existirem
        if (fechExistente.responsavel_nome) {
          payload.responsavel_nome = fechExistente.responsavel_nome
        }
        if (fechExistente.temperatura_loja) {
          payload.temperatura_loja = fechExistente.temperatura_loja
        }
        if (fechExistente.temperatura_estoque) {
          payload.temperatura_estoque = fechExistente.temperatura_estoque
        }
        // Preserva mazza já importado se houver
        if (fechExistente.total_mazza && fechExistente.total_mazza > 0) {
          payload.total_mazza = fechExistente.total_mazza
          payload.total_mazza_dinheiro = fechExistente.total_mazza_dinheiro || 0
          payload.total_mazza_cartao_cred = fechExistente.total_mazza_cartao_cred || 0
          payload.total_mazza_cartao_deb = fechExistente.total_mazza_cartao_deb || 0
          payload.total_mazza_pix = fechExistente.total_mazza_pix || 0
          payload.total_mazza_boleto = fechExistente.total_mazza_boleto || 0
          payload.total_dia =
            Math.round((diaMR.totalLojaSemMazza + fechExistente.total_mazza) * 100) / 100
        }

        await pb.collection('fechamentos').update(fechExistente.id, payload)
        atualizados++
      } else {
        await pb.collection('fechamentos').create(payload)
        gravados++
      }

      // Se o relatório trouxer taxas/tarifas por bandeira, alimentar o cabeçalho de taxas em conciliacao_lancamentos
      if (dia.totalTaxasDia > 0 || Object.keys(dia.taxasPorBandeira).length > 0) {
        try {
          const chaveDedup = `${lojaId}_${dataIso}`
          const concExistente = await pb.collection('conciliacao_lancamentos').getFullList({
            filter: `chave_dedup = '${chaveDedup}'`,
            limit: 1,
          })

          const taxasExistentes =
            concExistente.length > 0 && concExistente[0].taxas_operadoras
              ? { ...concExistente[0].taxas_operadoras }
              : {}

          taxasExistentes['financas_360'] = {
            totalTaxas: dia.totalTaxasDia,
            taxasPorBandeira: dia.taxasPorBandeira,
            atualizadoEm: new Date().toISOString(),
          }

          if (concExistente.length > 0) {
            await pb.collection('conciliacao_lancamentos').update(concExistente[0].id, {
              taxas_operadoras: taxasExistentes,
            })
          } else {
            await pb.collection('conciliacao_lancamentos').create({
              loja_id: lojaId,
              data: dataFormatadaPb,
              chave_dedup: chaveDedup,
              valores: { totalDia: 0 },
              taxas_operadoras: taxasExistentes,
              ultima_fonte_importada: 'financas_360',
            })
          }
        } catch (errTaxa) {
          console.warn(`Aviso ao registrar taxas Finanças 360 no dia ${dataIso}:`, errTaxa)
        }
      }

      // 2. Grava ou atualiza registro correspondente em vendas_pdv
      try {
        const hashDedup = `financas360_${lojaId}_${dataIso}`
        const vPdvExistente = await pb.collection('vendas_pdv').getFullList({
          filter: `loja_id = '${lojaId}' && data ~ '${dataIso}'`,
          limit: 1,
        })

        const vPdvPayload = {
          loja_id: lojaId,
          pdv_id: pdvId || (existentes[0]?.pdv_id ?? null),
          data: dataFormatadaPb,
          total: payload.total_dia,
          tickets: dia.quantidadeTransacoes,
          origem_arquivo: origemArquivo,
          arquivo_hash: hashDedup,
        }

        if (vPdvExistente.length > 0) {
          await pb.collection('vendas_pdv').update(vPdvExistente[0].id, vPdvPayload)
        } else if (pdvId) {
          await pb.collection('vendas_pdv').create(vPdvPayload)
        }
      } catch (errPdv) {
        console.warn('Aviso ao sincronizar vendas_pdv Finanças 360:', errPdv)
      }
    } catch (err: any) {
      console.error(`Erro ao gravar dia Finanças 360 ${dia.dataIso}:`, err)
      erros.push(`Dia ${dia.dataIso}: ${err.message || String(err)}`)
    }
  }

  return { gravados, atualizados, erros }
}
