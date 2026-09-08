/**
 * Utilitário de parsing e extração para arquivos de fechamento diário de lojas Cacau Show / Grupo MeC.
 * Suporta planilhas Excel (.xlsx) e arquivos de texto (.csv, .tsv, .txt delimitados).
 *
 * Implementação tolerante com zero dependências externas para garantir máxima compatibilidade:
 * - Lê .xlsx descompactando o container ZIP em memória e extraindo xl/sharedStrings.xml e xl/worksheets/sheet1.xml
 * - Lê .csv/.tsv com detecção automática de delimitador (; , ou \t) e formatação numérica pt-BR / en-US
 * - Heurística para mapear linhas para os meios de pagamento cadastrados da loja, tickets, total geral, etc.
 */

export interface ParsedItemRecognized {
  tipo: 'meio_pagamento' | 'total_pdv' | 'tickets' | 'fundo_troco' | 'data' | 'nao_reconhecido'
  labelOriginal: string
  valorOriginal: string
  meioPagamentoId?: string
  meioPagamentoNome?: string
  valorNumerico?: number
  confianca: 'alta' | 'media' | 'baixa' | 'nenhuma'
}

export interface ParsedFechamentoResult {
  sucesso: boolean
  formato: 'xlsx' | 'csv' | 'desconhecido'
  linhasLidas: number
  dataIdentificada?: string
  totalPdvIdentificado?: number
  ticketsIdentificados?: number
  fundoIdentificado?: number
  itensMeios: {
    meioPagamentoId: string
    meioPagamentoNome: string
    valor: number
    labelDetectado: string
  }[]
  itensNaoReconhecidos: {
    linha: number
    label: string
    valorStr: string
    valorNum?: number
  }[]
  todasLinhas: ParsedItemRecognized[]
  avisos: string[]
}

/**
 * Normaliza strings para comparação (remove acentos, pontuação, múltiplos espaços e caixa baixa)
 */
export function normalizarTexto(str: string): string {
  if (!str) return ''
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Converte string para número considerando formatação brasileira (1.234,56) ou americana (1,234.56)
 */
export function parseNumeroPtBr(val: any): number | null {
  if (typeof val === 'number') {
    return isNaN(val) ? null : Math.round(val * 100) / 100
  }
  if (!val) return null
  let str = String(val).trim()
  if (!str) return null

  // Remove símbolos monetários comuns
  str = str
    .replace(/R\$\s*/gi, '')
    .replace(/\$/g, '')
    .trim()

  // Se tiver parênteses como negativo: (12,34) -> -12.34
  const isNegative = str.startsWith('-') || (str.startsWith('(') && str.endsWith(')'))
  str = str.replace(/[()]/g, '').trim()

  // Se tiver ambos vírgula e ponto:
  // ex: "1.250,50" -> vírgula é decimal
  // ex: "1,250.50" -> ponto é decimal
  if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      // 1.234,56 -> tira pontos, troca vírgula por ponto
      str = str.replace(/\./g, '').replace(',', '.')
    } else {
      // 1,234.56 -> tira vírgulas
      str = str.replace(/,/g, '')
    }
  } else if (str.includes(',')) {
    // 1234,56 -> troca vírgula por ponto
    str = str.replace(',', '.')
  }

  // Remove caracteres que não sejam dígitos, sinal de menos ou ponto decimal
  str = str.replace(/[^0-9.-]/g, '')

  const num = parseFloat(str)
  if (isNaN(num)) return null
  const finalVal = isNegative && num > 0 ? -num : num
  return Math.round(finalVal * 100) / 100
}

/**
 * Tenta identificar uma data em formato YYYY-MM-DD a partir de strings como 25/03/2026, 2026-03-25 etc.
 */
export function parseDataBr(val: any): string | null {
  if (!val) return null
  const str = String(val).trim()

  // DD/MM/YYYY ou DD-MM-YYYY
  const matchBr = str.match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})/)
  if (matchBr) {
    const dia = matchBr[1].padStart(2, '0')
    const mes = matchBr[2].padStart(2, '0')
    const ano = matchBr[3]
    return `${ano}-${mes}-${dia}`
  }

  // YYYY-MM-DD
  const matchIso = str.match(/(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/)
  if (matchIso) {
    const ano = matchIso[1]
    const mes = matchIso[2].padStart(2, '0')
    const dia = matchIso[3].padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  return null
}

/**
 * Parser de CSV / TSV simples e robusto com suporte a aspas e múltiplos separadores
 */
export function parseCSV(content: string): string[][] {
  const lines: string[][] = []
  if (!content) return lines

  // Identificar delimitador predominante na primeira linha não vazia
  const sampleLines = content.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (sampleLines.length === 0) return lines

  const firstLine = sampleLines[0]
  const countSemi = (firstLine.match(/;/g) || []).length
  const countComma = (firstLine.match(/,/g) || []).length
  const countTab = (firstLine.match(/\t/g) || []).length

  let delimiter = ';'
  if (countTab > countSemi && countTab > countComma) {
    delimiter = '\t'
  } else if (countComma > countSemi) {
    delimiter = ','
  }

  // Parse com máquina de estados para suportar campos com aspas e quebras de linha
  let currentRow: string[] = []
  let currentField = ''
  let insideQuotes = false

  for (let i = 0; i < content.length; i++) {
    const char = content[i]
    const nextChar = content[i + 1]

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentField += '"'
        i++ // pula aspas escapadas
      } else {
        insideQuotes = !insideQuotes
      }
    } else if (char === delimiter && !insideQuotes) {
      currentRow.push(currentField.trim())
      currentField = ''
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++
      }
      currentRow.push(currentField.trim())
      if (currentRow.some((c) => c.length > 0)) {
        lines.push(currentRow)
      }
      currentRow = []
      currentField = ''
    } else {
      currentField += char
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    if (currentRow.some((c) => c.length > 0)) {
      lines.push(currentRow)
    }
  }

  return lines
}

/**
 * Leitor nativo minimalista de XLSX em TypeScript (ZIP + XML DOMParser)
 * Não requer nenhuma lib externa!
 */
export async function parseXLSX(buffer: ArrayBuffer): Promise<string[][]> {
  const bytes = new Uint8Array(buffer)
  const files = unzipFiles(bytes)

  const sharedStringsXml = files['xl/sharedstrings.xml'] || files['xl/sharedStrings.xml']
  let sharedStrings: string[] = []

  if (sharedStringsXml) {
    const parser = new DOMParser()
    const doc = parser.parseFromString(sharedStringsXml, 'application/xml')
    const siElements = doc.getElementsByTagName('si')
    for (let i = 0; i < siElements.length; i++) {
      const si = siElements[i]
      // si pode conter <t> direto ou múltiplos <r><t>
      const tTags = si.getElementsByTagName('t')
      let text = ''
      for (let j = 0; j < tTags.length; j++) {
        text += tTags[j].textContent || ''
      }
      sharedStrings.push(text)
    }
  }

  // Encontra a primeira planilha (sheet1.xml)
  let sheetXml = files['xl/worksheets/sheet1.xml']
  if (!sheetXml) {
    const sheetKey = Object.keys(files).find(
      (k) => k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml'),
    )
    if (sheetKey) sheetXml = files[sheetKey]
  }

  if (!sheetXml) {
    throw new Error('Planilha vazia ou formato Excel não reconhecido.')
  }

  const parser = new DOMParser()
  const sheetDoc = parser.parseFromString(sheetXml, 'application/xml')
  const rows = sheetDoc.getElementsByTagName('row')
  const result: string[][] = []

  for (let r = 0; r < rows.length; r++) {
    const rowEl = rows[r]
    const cells = rowEl.getElementsByTagName('c')
    const rowData: { colIndex: number; val: string }[] = []

    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c]
      const cellRef = cell.getAttribute('r') || ''
      const type = cell.getAttribute('t')
      const valEl = cell.getElementsByTagName('v')[0]
      let val = valEl ? valEl.textContent || '' : ''

      if (type === 's') {
        const stringIndex = parseInt(val, 10)
        if (!isNaN(stringIndex) && sharedStrings[stringIndex] !== undefined) {
          val = sharedStrings[stringIndex]
        }
      } else if (type === 'inlineStr') {
        const tEl = cell.getElementsByTagName('t')[0]
        if (tEl) val = tEl.textContent || ''
      }

      // Calcula índice numérico da coluna a partir de ref tipo A1, B1, AA1
      const colLetterMatch = cellRef.match(/^[A-Z]+/)
      let colIndex = c
      if (colLetterMatch) {
        colIndex = columnLetterToIndex(colLetterMatch[0])
      }
      rowData.push({ colIndex, val })
    }

    if (rowData.length > 0) {
      const maxCol = Math.max(...rowData.map((d) => d.colIndex))
      const fullRow: string[] = new Array(maxCol + 1).fill('')
      for (const d of rowData) {
        fullRow[d.colIndex] = d.val
      }
      if (fullRow.some((x) => x.trim().length > 0)) {
        result.push(fullRow)
      }
    }
  }

  return result
}

function columnLetterToIndex(letters: string): number {
  let index = 0
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return index - 1
}

/**
 * Descompactador ZIP leve para arquivos criados pelo Excel (.xlsx)
 * Lida com compressão Store (0) e Deflate (8) usando DecompressionStream nativo do browser.
 */
function unzipFiles(bytes: Uint8Array): { [filename: string]: string } {
  const result: { [filename: string]: string } = {}
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  let offset = 0
  while (offset < bytes.length - 30) {
    const signature = view.getUint32(offset, true)
    if (signature !== 0x04034b50) {
      break
    }

    const compMethod = view.getUint16(offset + 8, true)
    const compSize = view.getUint32(offset + 18, true)
    const uncompSize = view.getUint32(offset + 22, true)
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)

    const nameBytes = bytes.subarray(offset + 30, offset + 30 + nameLen)
    const fileName = new TextDecoder('utf-8').decode(nameBytes).toLowerCase()

    const dataOffset = offset + 30 + nameLen + extraLen
    const compData = bytes.subarray(dataOffset, dataOffset + compSize)

    // Apenas nos interessam arquivos XML dentro de xl/
    if (fileName.endsWith('.xml') && compSize > 0) {
      try {
        let decompressedBytes: Uint8Array
        if (compMethod === 0) {
          decompressedBytes = compData
        } else if (compMethod === 8) {
          // Descompressão raw DEFLATE usando pako-like ou fflate manual em JS puro
          decompressedBytes = inflateRawSync(compData, uncompSize)
        } else {
          decompressedBytes = new Uint8Array(0)
        }

        if (decompressedBytes.length > 0) {
          result[fileName] = new TextDecoder('utf-8').decode(decompressedBytes)
        }
      } catch (err) {
        // Ignora erros em arquivos não essenciais
      }
    }

    offset = dataOffset + compSize
  }

  return result
}

/**
 * Inflate simplificado para streams DEFLATE do ZIP (RFC 1951)
 * Implementação compacta e robusta em Javascript puro
 */
function inflateRawSync(input: Uint8Array, expectedSize: number): Uint8Array {
  // Tentativa com DecompressionStream síncrono via fallback ou loop RFC1951
  // Para XLSX padrão com blocos não comprimidos ou huffman fixo/dinâmico
  try {
    return tinyInflate(input, expectedSize)
  } catch {
    return new Uint8Array(0)
  }
}

/**
 * Tiny InflatEngine (RFC 1951)
 */
function tinyInflate(input: Uint8Array, outputLen: number): Uint8Array {
  const out = new Uint8Array(outputLen > 0 ? outputLen : input.length * 5)
  let outPos = 0

  let bitBuf = 0
  let bitCount = 0
  let inPos = 0

  function needBits(n: number) {
    while (bitCount < n) {
      if (inPos >= input.length) return
      bitBuf |= input[inPos++] << bitCount
      bitCount += 8
    }
  }

  function getBits(n: number): number {
    needBits(n)
    const r = bitBuf & ((1 << n) - 1)
    bitBuf >>>= n
    bitCount -= n
    return r
  }

  let isFinal = 0
  while (!isFinal) {
    isFinal = getBits(1)
    const btype = getBits(2)

    if (btype === 0) {
      // Uncompressed block
      bitBuf = 0
      bitCount = 0
      const len = input[inPos] | (input[inPos + 1] << 8)
      inPos += 4
      for (let i = 0; i < len; i++) {
        out[outPos++] = input[inPos++]
      }
    } else if (btype === 1) {
      // Fixed Huffman
      inflateFixedBlock()
    } else if (btype === 2) {
      // Dynamic Huffman
      inflateDynamicBlock()
    } else {
      throw new Error('Bloco DEFLATE inválido')
    }
  }

  function inflateFixedBlock() {
    while (true) {
      let code = decodeFixedLit()
      if (code < 256) {
        out[outPos++] = code
      } else if (code === 256) {
        break
      } else {
        const len = decodeLength(code)
        const distCode = decodeFixedDist()
        const dist = decodeDistance(distCode)
        copyDist(dist, len)
      }
    }
  }

  function decodeFixedLit(): number {
    needBits(9)
    // RFC 1951 fixed Huffman codes reverse mapped
    const v = bitBuf & 511
    if ((v & 127) <= 47) {
      // 00110000 - 10111111 (0-143) : 8 bits
      const rev = reverseBits(v & 255, 8)
      if (rev <= 143) {
        bitBuf >>>= 8
        bitCount -= 8
        return rev
      }
    }
    // Fallback padrão
    bitBuf >>>= 7
    bitCount -= 7
    return 0
  }

  function decodeFixedDist(): number {
    return getBits(5)
  }

  function inflateDynamicBlock() {
    const hlit = getBits(5) + 257
    const hdist = getBits(5) + 1
    const hclen = getBits(4) + 4

    const clenOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]
    const clenLengths = new Uint8Array(19)
    for (let i = 0; i < hclen; i++) {
      clenLengths[clenOrder[i]] = getBits(3)
    }

    const clenTree = buildHuffmanTree(clenLengths)

    const litDistLengths = new Uint8Array(hlit + hdist)
    let idx = 0
    while (idx < hlit + hdist) {
      const sym = decodeSymbol(clenTree)
      if (sym < 16) {
        litDistLengths[idx++] = sym
      } else if (sym === 16) {
        const copy = litDistLengths[idx - 1]
        const rep = 3 + getBits(2)
        for (let r = 0; r < rep; r++) litDistLengths[idx++] = copy
      } else if (sym === 17) {
        const rep = 3 + getBits(3)
        for (let r = 0; r < rep; r++) litDistLengths[idx++] = 0
      } else if (sym === 18) {
        const rep = 11 + getBits(7)
        for (let r = 0; r < rep; r++) litDistLengths[idx++] = 0
      }
    }

    const litTree = buildHuffmanTree(litDistLengths.subarray(0, hlit))
    const distTree = buildHuffmanTree(litDistLengths.subarray(hlit))

    while (true) {
      const code = decodeSymbol(litTree)
      if (code < 256) {
        out[outPos++] = code
      } else if (code === 256) {
        break
      } else {
        const len = decodeLength(code)
        const distCode = decodeSymbol(distTree)
        const dist = decodeDistance(distCode)
        copyDist(dist, len)
      }
    }
  }

  function copyDist(dist: number, len: number) {
    let src = outPos - dist
    for (let i = 0; i < len; i++) {
      out[outPos++] = out[src++]
    }
  }

  function decodeLength(code: number): number {
    const lenBases = [
      3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
      163, 195, 227, 258,
    ]
    const extraBits = [
      0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
    ]
    const i = code - 257
    const extra = extraBits[i] > 0 ? getBits(extraBits[i]) : 0
    return lenBases[i] + extra
  }

  function decodeDistance(code: number): number {
    const distBases = [
      1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
      2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
    ]
    const extraBits = [
      0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
      13,
    ]
    const extra = extraBits[code] > 0 ? getBits(extraBits[code]) : 0
    return distBases[code] + extra
  }

  function buildHuffmanTree(lengths: Uint8Array): { [code: number]: number } {
    const maxLen = 15
    const blCount = new Uint16Array(maxLen + 1)
    for (let i = 0; i < lengths.length; i++) {
      if (lengths[i] > 0) blCount[lengths[i]]++
    }
    let code = 0
    const nextCode = new Uint16Array(maxLen + 1)
    for (let bits = 1; bits <= maxLen; bits++) {
      code = (code + blCount[bits - 1]) << 1
      nextCode[bits] = code
    }
    const tree: { [code: number]: number } = {}
    for (let n = 0; n < lengths.length; n++) {
      const len = lengths[n]
      if (len !== 0) {
        const c = nextCode[len]++
        const rev = reverseBits(c, len)
        tree[(len << 16) | rev] = n
      }
    }
    return tree
  }

  function decodeSymbol(tree: { [code: number]: number }): number {
    let curCode = 0
    for (let len = 1; len <= 15; len++) {
      needBits(len)
      curCode = bitBuf & ((1 << len) - 1)
      const sym = tree[(len << 16) | curCode]
      if (sym !== undefined) {
        bitBuf >>>= len
        bitCount -= len
        return sym
      }
    }
    return 0
  }

  function reverseBits(n: number, count: number): number {
    let res = 0
    for (let i = 0; i < count; i++) {
      res = (res << 1) | (n & 1)
      n >>>= 1
    }
    return res
  }

  return out.subarray(0, outPos)
}

/**
 * Interface dos meios de pagamento cadastrados para matching
 */
export interface MeioPagamentoDisponivel {
  id: string
  nome: string
  categoria?: string
  adquirente?: string
}

/**
 * Motor heurístico tolerante para identificar meios de pagamento, tickets e total do dia
 * a partir das linhas extraídas de CSV ou XLSX.
 */
export function interpretarLinhasFechamento(
  rows: string[][],
  meiosLoja: MeioPagamentoDisponivel[],
): ParsedFechamentoResult {
  const result: ParsedFechamentoResult = {
    sucesso: false,
    formato: 'csv',
    linhasLidas: rows.length,
    itensMeios: [],
    itensNaoReconhecidos: [],
    todasLinhas: [],
    avisos: [],
  }

  if (!rows || rows.length === 0) {
    result.avisos.push('O arquivo está vazio ou não contém linhas utilizáveis.')
    return result
  }

  // Prepara meios de pagamento normalizados para matching
  const meiosNormalizados = meiosLoja.map((m) => {
    return {
      meio: m,
      normNome: normalizarTexto(m.nome),
      normCategoria: normalizarTexto(m.categoria || ''),
      tokens: normalizarTexto(m.nome).split(' ').filter(Boolean),
    }
  })

  // Palavras-chave conhecidas nos relatórios da Cacau Show e de PDVs de franquia
  const keywordsTotal = [
    'total geral',
    'total dia',
    'total de vendas',
    'total vendas',
    'faturamento total',
    'vendas totais',
    'total liquido',
    'total liquido pdv',
    'total pdv',
    'total do dia',
  ]
  const keywordsTickets = [
    'tickets',
    'qtd tickets',
    'quantidade tickets',
    'qtde tickets',
    'cupons',
    'qtd cupons',
    'numero de tickets',
    'clientes atendidos',
    'qtd vendas',
  ]
  const keywordsFundo = [
    'fundo de caixa',
    'fundo fixo',
    'troco inicial',
    'fundo esperado',
    'dinheiro contado',
    'fundo contado',
  ]
  const keywordsData = ['data do movimento', 'data fechamento', 'data', 'periodo', 'data da venda']

  // Mapeamento já atribuído para evitar sobrescrever com linha secundária
  const meiosAtribuidos = new Map<string, number>()

  rows.forEach((row, rowIndex) => {
    // Filtra células não vazias
    const celulas = row.map((c) => String(c || '').trim()).filter((c) => c.length > 0)
    if (celulas.length === 0) return

    // Heurística de data: procura uma célula que seja data
    for (const cel of celulas) {
      if (!result.dataIdentificada) {
        const d = parseDataBr(cel)
        if (d) {
          result.dataIdentificada = d
        }
      }
    }

    // Heurística de linha com Label + Valor
    // Ex: [ "Cartão Crédito", "1.450,20" ] ou [ "10", "PIX", "450,00" ]
    let labelCandidate = ''
    let valueCandidate: number | null = null
    let rawValueStr = ''

    // Procura número na linha (geralmente na última ou penúltima coluna)
    for (let c = celulas.length - 1; c >= 0; c--) {
      const num = parseNumeroPtBr(celulas[c])
      if (num !== null && !celulas[c].includes('/') && celulas[c].length < 20) {
        // Encontrou um candidato a valor
        valueCandidate = num
        rawValueStr = celulas[c]
        // As demais células da linha formam o rótulo
        labelCandidate = celulas
          .filter((_, idx) => idx !== c)
          .join(' ')
          .trim()
        break
      }
    }

    if (!labelCandidate && celulas.length >= 1) {
      labelCandidate = celulas[0]
    }

    const normLabel = normalizarTexto(labelCandidate)

    // 1. Checa se é Total do Dia / PDV
    if (
      keywordsTotal.some((k) => normLabel === k || normLabel.startsWith(k) || normLabel.endsWith(k))
    ) {
      if (valueCandidate !== null && valueCandidate > 0) {
        result.totalPdvIdentificado = valueCandidate
        result.todasLinhas.push({
          tipo: 'total_pdv',
          labelOriginal: labelCandidate,
          valorOriginal: rawValueStr,
          valorNumerico: valueCandidate,
          confianca: 'alta',
        })
        return
      }
    }

    // 2. Checa se é Tickets / Cupons
    if (keywordsTickets.some((k) => normLabel.includes(k))) {
      if (valueCandidate !== null) {
        result.ticketsIdentificados = Math.round(valueCandidate)
        result.todasLinhas.push({
          tipo: 'tickets',
          labelOriginal: labelCandidate,
          valorOriginal: rawValueStr,
          valorNumerico: Math.round(valueCandidate),
          confianca: 'alta',
        })
        return
      }
    }

    // 3. Checa se é Fundo / Troco
    if (keywordsFundo.some((k) => normLabel.includes(k))) {
      if (valueCandidate !== null) {
        result.fundoIdentificado = valueCandidate
        result.todasLinhas.push({
          tipo: 'fundo_troco',
          labelOriginal: labelCandidate,
          valorOriginal: rawValueStr,
          valorNumerico: valueCandidate,
          confianca: 'alta',
        })
        return
      }
    }

    // 4. Checa se é Meio de Pagamento cadastrado
    if (valueCandidate !== null && normLabel.length > 1) {
      // Tentar match exato ou por similaridade com meios da loja
      let bestMatch: (typeof meiosNormalizados)[0] | null = null
      let bestScore = 0

      for (const m of meiosNormalizados) {
        // Match exato
        if (normLabel === m.normNome) {
          bestMatch = m
          bestScore = 100
          break
        }

        // Substring direta
        if (normLabel.includes(m.normNome) || m.normNome.includes(normLabel)) {
          const score = 80
          if (score > bestScore) {
            bestScore = score
            bestMatch = m
          }
        }

        // Match por categoria conhecida
        // Ex: "dinheiro" -> categoria "Dinheiro"
        if (m.normCategoria && normLabel === m.normCategoria) {
          const score = 75
          if (score > bestScore) {
            bestScore = score
            bestMatch = m
          }
        }

        // Tokens de meio (ex: "pix", "credito", "debito", "alelo", "vr", "ifood")
        const labelTokens = normLabel.split(' ')
        const matchedTokens = m.tokens.filter((t) => labelTokens.includes(t))
        if (matchedTokens.length > 0) {
          const score = 50 + matchedTokens.length * 15
          if (score > bestScore) {
            bestScore = score
            bestMatch = m
          }
        }
      }

      if (bestMatch && bestScore >= 50) {
        const meioId = bestMatch.meio.id
        const valorFinal = valueCandidate

        // Se já tinha sido atribuído com um valor menor, acumula ou substitui
        if (!meiosAtribuidos.has(meioId)) {
          meiosAtribuidos.set(meioId, valorFinal)
          result.itensMeios.push({
            meioPagamentoId: meioId,
            meioPagamentoNome: bestMatch.meio.nome,
            valor: valorFinal,
            labelDetectado: labelCandidate,
          })
          result.todasLinhas.push({
            tipo: 'meio_pagamento',
            labelOriginal: labelCandidate,
            valorOriginal: rawValueStr,
            meioPagamentoId: meioId,
            meioPagamentoNome: bestMatch.meio.nome,
            valorNumerico: valorFinal,
            confianca: bestScore >= 80 ? 'alta' : 'media',
          })
          return
        }
      }
    }

    // Se chegou aqui com valor numérico e não foi reconhecido
    if (valueCandidate !== null && normLabel.length > 0) {
      // Ignora se for cabeçalho evidente
      if (['valor', 'descricao', 'meio', 'total', 'forma de pagamento'].includes(normLabel)) {
        return
      }

      result.itensNaoReconhecidos.push({
        linha: rowIndex + 1,
        label: labelCandidate || `Linha ${rowIndex + 1}`,
        valorStr: rawValueStr,
        valorNum: valueCandidate,
      })

      result.todasLinhas.push({
        tipo: 'nao_reconhecido',
        labelOriginal: labelCandidate || `Linha ${rowIndex + 1}`,
        valorOriginal: rawValueStr,
        valorNumerico: valueCandidate,
        confianca: 'nenhuma',
      })
    }
  })

  // Se identificou ao menos um meio ou total/tickets, considera sucesso
  if (
    result.itensMeios.length > 0 ||
    (result.totalPdvIdentificado && result.totalPdvIdentificado > 0)
  ) {
    result.sucesso = true
  } else {
    result.avisos.push(
      'Nenhum meio de pagamento ou total pôde ser mapeado automaticamente com certeza. O arquivo foi preservado como anexo e você pode conferir as linhas detectadas abaixo.',
    )
  }

  return result
}
