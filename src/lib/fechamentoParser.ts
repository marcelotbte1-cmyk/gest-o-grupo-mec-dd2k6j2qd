/**
 * Utilitário de parsing e extração para arquivos de fechamento diário de lojas Cacau Show / Grupo MeC.
 * Suporta planilhas Excel (.xlsx) multi-abas (sistema PDV Software Show e layouts padrões)
 * e arquivos de texto (.csv, .tsv, .txt delimitados).
 *
 * Zero dependências externas para garantir máxima compatibilidade:
 * - Lê container ZIP em memória e extrai todas as planilhas (worksheets) e seus nomes no workbook.xml
 * - Processa formato multi-aba PDV Software Show: "movimentos", "recebimentos", "ocorrencias"
 * - Processa detalhe de bandeiras associadas ao meio anterior (Elo, Mastercard, Visa, Alelo, etc.)
 * - Trata reforços e sangrias mapeando para fundo de caixa / sangria
 * - Extrai resumo informativo de cancelamentos e conferência de Totais vs Real / Diferença
 * - Mapeia com inteligência para os meios de pagamento cadastrados da loja ativa
 */

export interface ParsedBandeiraDetalhe {
  bandeira: string
  valorLiquido: number
  valorLiquidoStr: string
}

export interface ParsedItemMeioPagamento {
  meioPagamentoId: string
  meioPagamentoNome: string
  labelDetectado: string
  valor: number // Valor informado / bruto
  deposito?: number
  sangria?: number
  valorBruto?: number
  taxa?: number
  valorLiquido?: number
  real?: number
  diferenca?: number
  bandeiras?: ParsedBandeiraDetalhe[]
}

export interface ParsedPdvTurno {
  loja?: string
  pdv: string
  turno?: string
  operador?: string
  situacao?: string
  abertura?: string
  fechamento?: string
}

export interface ParsedCancelamentoItem {
  pdv?: string
  turno?: string
  data?: string
  hora?: string
  valor: number
  observacoes?: string
}

export interface ParsedCancelamentosResumo {
  totalCupons: number
  qtdCupons: number
  totalItens: number
  qtdItens: number
  detalhes?: ParsedCancelamentoItem[]
}

export interface ParsedOcorrenciasResumo {
  reforcoTotal: number
  reforcoQtd: number
  sangriaTotal: number
  sangriaQtd: number
  sangriaCaixinhaTotal?: number
  cancelamentos: ParsedCancelamentosResumo
}

export interface ParsedTotaisPlanilha {
  valor: number
  deposito: number
  sangria: number
  valorBruto: number
  taxa: number
  valorLiquido: number
  real: number
  diferenca: number
}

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
  formato: 'xlsx_multiaba' | 'xlsx' | 'csv' | 'desconhecido'
  formatoDetectadoNome?: string
  linhasLidas: number
  dataIdentificada?: string
  lojaIdentificada?: string
  totalPdvIdentificado?: number
  ticketsIdentificados?: number
  fundoIdentificado?: number
  sangriaIdentificada?: number
  sangriaCaixinhaIdentificada?: number
  reforcoIdentificado?: number
  pdvsTurnos?: ParsedPdvTurno[]
  ocorrencias?: ParsedOcorrenciasResumo
  totaisPlanilha?: ParsedTotaisPlanilha
  itensMeios: ParsedItemMeioPagamento[]
  itensNaoReconhecidos: {
    linha: number
    label: string
    valorStr: string
    valorNum?: number
  }[]
  todasLinhas: ParsedItemRecognized[]
  avisos: string[]
}

export interface MeioPagamentoDisponivel {
  id: string
  nome: string
  categoria?: string
  adquirente?: string
}

export interface XlsxWorkbookData {
  sheets: { [sheetName: string]: string[][] }
  sheetNames: string[]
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
 * Converte string ou número para float considerando formatação brasileira (1.234,56)
 * ou formato com ponto decimal simples (1234.56).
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
 * Tenta identificar uma data em formato YYYY-MM-DD a partir de strings como:
 * - 07/09/2026, 07-09-2026
 * - 2026-09-07
 * - Mon Sep 07 2026 12:36:05 GMT+0000
 * - Nome de arquivo como "07.09-exemplo.xlsx" (usando ano corrente ou inferido)
 */
export function parseDataBr(val: any, anoReferencia?: number): string | null {
  if (!val) return null
  const str = String(val).trim()

  // Se for representação de Date do JS: Mon Sep 07 2026 ...
  if (str.includes('GMT') || str.match(/^[A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d+/)) {
    const parsed = new Date(str)
    if (!isNaN(parsed.getTime())) {
      const ano = parsed.getUTCFullYear()
      const mes = String(parsed.getUTCMonth() + 1).padStart(2, '0')
      const dia = String(parsed.getUTCDate()).padStart(2, '0')
      return `${ano}-${mes}-${dia}`
    }
  }

  // DD/MM/YYYY ou DD-MM-YYYY ou DD.MM.YYYY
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

  // Padrão DD.MM no nome do arquivo (ex.: 07.09-fechamento.xlsx)
  const matchNomeArquivo = str.match(/(?:^|[^\d])(\d{2})\.(\d{2})(?:[^\d]|$)/)
  if (matchNomeArquivo) {
    const dia = matchNomeArquivo[1]
    const mes = matchNomeArquivo[2]
    const diaNum = parseInt(dia, 10)
    const mesNum = parseInt(mes, 10)
    if (diaNum >= 1 && diaNum <= 31 && mesNum >= 1 && mesNum <= 12) {
      const ano = anoReferencia || new Date().getFullYear()
      return `${ano}-${mes}-${dia}`
    }
  }

  return null
}

/**
 * Parser de CSV / TSV simples e robusto com suporte a aspas e múltiplos separadores
 */
export function parseCSV(content: string): string[][] {
  const lines: string[][] = []
  if (!content) return lines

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

  let currentRow: string[] = []
  let currentField = ''
  let insideQuotes = false

  for (let i = 0; i < content.length; i++) {
    const char = content[i]
    const nextChar = content[i + 1]

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentField += '"'
        i++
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
 * Leitor nativo completo de XLSX em TypeScript (ZIP + XML DOMParser)
 * Suporta TODAS as abas (worksheets) com seus respectivos nomes declarados em xl/workbook.xml
 */
export async function parseXLSXWorkbook(buffer: ArrayBuffer): Promise<XlsxWorkbookData> {
  const bytes = new Uint8Array(buffer)
  const files = unzipFiles(bytes)

  // 1. Shared Strings
  const sharedStringsXml = files['xl/sharedstrings.xml'] || files['xl/sharedStrings.xml']
  const sharedStrings: string[] = []

  if (sharedStringsXml) {
    const parser = new DOMParser()
    const doc = parser.parseFromString(sharedStringsXml, 'application/xml')
    const siElements = doc.getElementsByTagName('si')
    for (let i = 0; i < siElements.length; i++) {
      const si = siElements[i]
      const tTags = si.getElementsByTagName('t')
      let text = ''
      for (let j = 0; j < tTags.length; j++) {
        text += tTags[j].textContent || ''
      }
      sharedStrings.push(text)
    }
  }

  // 2. Mapeamento de nomes de abas a partir de xl/workbook.xml e xl/_rels/workbook.xml.rels
  const sheetNameToFile: {
    [sheetNameLower: string]: { originalName: string; targetFile: string }
  } = {}
  const sheetNamesOrdered: string[] = []

  const workbookXml = files['xl/workbook.xml']
  const workbookRelsXml = files['xl/_rels/workbook.xml.rels']

  const rIdToTarget: { [rId: string]: string } = {}
  if (workbookRelsXml) {
    try {
      const parser = new DOMParser()
      const doc = parser.parseFromString(workbookRelsXml, 'application/xml')
      const rels = doc.getElementsByTagName('Relationship')
      for (let i = 0; i < rels.length; i++) {
        const id = rels[i].getAttribute('Id') || ''
        let target = rels[i].getAttribute('Target') || ''
        // Se target for relativo a worksheets/sheet1.xml -> xl/worksheets/sheet1.xml
        if (!target.startsWith('xl/')) {
          if (target.startsWith('/')) {
            target = target.slice(1)
          } else {
            target = 'xl/' + target
          }
        }
        rIdToTarget[id] = target.toLowerCase()
      }
    } catch {
      /* ignore */
    }
  }

  if (workbookXml) {
    try {
      const parser = new DOMParser()
      const doc = parser.parseFromString(workbookXml, 'application/xml')
      const sheetsEl = doc.getElementsByTagName('sheet')
      for (let i = 0; i < sheetsEl.length; i++) {
        const name = sheetsEl[i].getAttribute('name') || `Planilha${i + 1}`
        const rId =
          sheetsEl[i].getAttribute('r:id') ||
          sheetsEl[i].getAttribute('id') ||
          sheetsEl[i].getAttributeNS(
            'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
            'id',
          ) ||
          ''
        let targetFile = rId ? rIdToTarget[rId] : ''
        if (!targetFile) {
          targetFile = `xl/worksheets/sheet${i + 1}.xml`
        }
        sheetNamesOrdered.push(name)
        sheetNameToFile[name.toLowerCase()] = { originalName: name, targetFile }
      }
    } catch {
      /* ignore */
    }
  }

  // Se workbook.xml não definiu as abas, faz fallback procurando arquivos xl/worksheets/sheet*.xml
  if (sheetNamesOrdered.length === 0) {
    const sheetFiles = Object.keys(files).filter(
      (k) => k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml'),
    )
    sheetFiles.sort()
    sheetFiles.forEach((fileKey, idx) => {
      const fallbackName = `Planilha${idx + 1}`
      sheetNamesOrdered.push(fallbackName)
      sheetNameToFile[fallbackName.toLowerCase()] = {
        originalName: fallbackName,
        targetFile: fileKey,
      }
    })
  }

  // 3. Lê o conteúdo tabular de cada aba
  const sheets: { [sheetName: string]: string[][] } = {}

  for (const nameLower of Object.keys(sheetNameToFile)) {
    const info = sheetNameToFile[nameLower]
    let xmlContent = files[info.targetFile]
    if (!xmlContent) {
      // Tenta achar com case-insensitive ou variação
      const foundKey = Object.keys(files).find(
        (k) => k.toLowerCase() === info.targetFile.toLowerCase(),
      )
      if (foundKey) xmlContent = files[foundKey]
    }

    if (xmlContent) {
      const rows = parseSheetXml(xmlContent, sharedStrings)
      sheets[nameLower] = rows
      // Guarda também com o nome original
      sheets[info.originalName] = rows
    }
  }

  return {
    sheets,
    sheetNames: sheetNamesOrdered,
  }
}

/**
 * Lê uma única worksheet XML convertendo para matriz de strings[][]
 */
function parseSheetXml(sheetXml: string, sharedStrings: string[]): string[][] {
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

/**
 * Compatibilidade com o leitor antigo (retorna a primeira aba disponível)
 */
export async function parseXLSX(buffer: ArrayBuffer): Promise<string[][]> {
  const wb = await parseXLSXWorkbook(buffer)
  if (wb.sheetNames.length > 0) {
    const firstSheet = wb.sheets[wb.sheetNames[0]] || wb.sheets[wb.sheetNames[0].toLowerCase()]
    if (firstSheet) return firstSheet
  }
  const firstAvailable = Object.values(wb.sheets)[0]
  if (firstAvailable) return firstAvailable
  throw new Error('Planilha vazia ou formato Excel não reconhecido.')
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
 * Lida com compressão Store (0) e Deflate (8)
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
    if (fileName.endsWith('.xml') || fileName.endsWith('.rels')) {
      try {
        let decompressedBytes: Uint8Array
        if (compMethod === 0) {
          decompressedBytes = compData
        } else if (compMethod === 8) {
          decompressedBytes = inflateRawSync(compData, uncompSize)
        } else {
          decompressedBytes = new Uint8Array(0)
        }

        if (decompressedBytes.length > 0) {
          result[fileName] = new TextDecoder('utf-8').decode(decompressedBytes)
        }
      } catch {
        // Ignora erros em arquivos não essenciais
      }
    }

    offset = dataOffset + compSize
  }

  return result
}

function inflateRawSync(input: Uint8Array, expectedSize: number): Uint8Array {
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
      bitBuf = 0
      bitCount = 0
      const len = input[inPos] | (input[inPos + 1] << 8)
      inPos += 4
      for (let i = 0; i < len; i++) {
        out[outPos++] = input[inPos++]
      }
    } else if (btype === 1) {
      inflateFixedBlock()
    } else if (btype === 2) {
      inflateDynamicBlock()
    } else {
      throw new Error('Bloco DEFLATE inválido')
    }
  }

  function inflateFixedBlock() {
    while (true) {
      const code = decodeFixedLit()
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
    const v = bitBuf & 511
    if ((v & 127) <= 47) {
      const rev = reverseBits(v & 255, 8)
      if (rev <= 143) {
        bitBuf >>>= 8
        bitCount -= 8
        return rev
      }
    }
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
 * Remove prefixos de seções frequentes como "Recebimentos: ", "Movimentos: ", "Ocorrências: "
 */
export function limparPrefixoRotulo(str: string): string {
  if (!str) return ''
  return str.replace(/^(recebimentos|movimentos|ocorrencias|ocorrências)\s*:\s*/i, '').trim()
}

/**
 * Encontra o melhor match de um nome de meio extraído da planilha para a lista de meios da loja.
 * Mapeamentos inteligentes:
 * - "Dinheiro" -> dinheiro
 * - "PIX" -> PIX
 * - Nomes com "CREDITO" ou "Crédito" -> cartão de crédito da loja
 * - Nomes com "DEBITO", "Débito", "POS DEBITO" -> débito da loja
 * - Nomes com "ALIMENT", "Refeicao", "Refeição", "Alelo", "VR", "Ticket", "Sodexo" -> voucher/refeição
 */
export function mapearMeioParaLoja(
  rawName: string,
  meiosLoja: MeioPagamentoDisponivel[],
): { meio: MeioPagamentoDisponivel; score: number } | null {
  const normRaw = normalizarTexto(limparPrefixoRotulo(rawName))
  if (!normRaw) return null

  // 1. Procura match exato por nome do meio da loja
  for (const m of meiosLoja) {
    const normLoja = normalizarTexto(m.nome)
    if (normRaw === normLoja) {
      return { meio: m, score: 100 }
    }
  }

  // 2. Se for Dinheiro
  if (normRaw.includes('dinheiro')) {
    const meioDinheiro = meiosLoja.find(
      (m) =>
        normalizarTexto(m.nome).includes('dinheiro') ||
        normalizarTexto(m.categoria || '').includes('dinheiro'),
    )
    if (meioDinheiro) return { meio: meioDinheiro, score: 95 }
  }

  // 3. Se for PIX
  if (normRaw.includes('pix')) {
    const meioPix = meiosLoja.find(
      (m) =>
        normalizarTexto(m.nome).includes('pix') ||
        normalizarTexto(m.categoria || '').includes('pix'),
    )
    if (meioPix) return { meio: meioPix, score: 95 }
  }

  // 4. Se for Vouchers / Alimentação / Refeição
  const isVoucher =
    normRaw.includes('aliment') ||
    normRaw.includes('refeicao') ||
    normRaw.includes('refeicoes') ||
    normRaw.includes('voucher') ||
    normRaw.includes('ticket') ||
    normRaw.includes('sodexo') ||
    normRaw.includes('pluxee') ||
    normRaw.includes('ben')
  if (isVoucher) {
    const meioVoucher = meiosLoja.find((m) => {
      const n = normalizarTexto(m.nome)
      const c = normalizarTexto(m.categoria || '')
      return (
        n.includes('voucher') ||
        n.includes('aliment') ||
        n.includes('refeicao') ||
        n.includes('alelo') ||
        c.includes('voucher') ||
        c.includes('aliment') ||
        c.includes('refeicao')
      )
    })
    if (meioVoucher) return { meio: meioVoucher, score: 90 }
  }

  // 5. Se for Débito (TEF ou POS)
  const isDebito = normRaw.includes('debito')
  if (isDebito) {
    const meioDebito = meiosLoja.find((m) => {
      const n = normalizarTexto(m.nome)
      const c = normalizarTexto(m.categoria || '')
      return (
        (n.includes('debito') || c.includes('debito')) &&
        !n.includes('credito') &&
        !c.includes('credito')
      )
    })
    if (meioDebito) return { meio: meioDebito, score: 85 }
  }

  // 6. Se for Crédito (TEF ou POS)
  const isCredito = normRaw.includes('credito')
  if (isCredito) {
    const meioCredito = meiosLoja.find((m) => {
      const n = normalizarTexto(m.nome)
      const c = normalizarTexto(m.categoria || '')
      return n.includes('credito') || c.includes('credito')
    })
    if (meioCredito) return { meio: meioCredito, score: 85 }
  }

  // 7. Substring ou tokens por semelhança
  let best: MeioPagamentoDisponivel | null = null
  let bestScore = 0

  for (const m of meiosLoja) {
    const normM = normalizarTexto(m.nome)
    if (normRaw.includes(normM) || normM.includes(normRaw)) {
      if (80 > bestScore) {
        bestScore = 80
        best = m
      }
    }

    const tokensRaw = normRaw.split(' ').filter((t) => t.length > 2)
    const tokensM = normM.split(' ').filter((t) => t.length > 2)
    const matches = tokensRaw.filter((t) => tokensM.includes(t))
    if (matches.length > 0) {
      const sc = 50 + matches.length * 15
      if (sc > bestScore) {
        bestScore = sc
        best = m
      }
    }
  }

  if (best && bestScore >= 50) {
    return { meio: best, score: bestScore }
  }

  return null
}

/**
 * Detecta se a matriz ou workbook corresponde à estrutura multi-aba da Cacau Show / Software Show:
 * - Aba "movimentos" com cabeçalho "Movimentos: Loja | PDV | Turno ..."
 * - Aba "recebimentos" com "Recebimentos: Tp. Recebimento | Valor | ..."
 * - Aba "ocorrencias" com "Ocorrências: Ocorrências | Total | Quantidade..."
 */
export function isSoftwareShowMultiAba(wb: XlsxWorkbookData): boolean {
  const sheetNamesNorm = wb.sheetNames.map((s) => normalizarTexto(s))
  const temRecebimentos = sheetNamesNorm.some((s) => s.includes('recebimento'))
  const temMovimentos = sheetNamesNorm.some((s) => s.includes('movimento'))
  const temOcorrencias = sheetNamesNorm.some((s) => s.includes('ocorrencia'))

  if (temRecebimentos || (temMovimentos && temOcorrencias)) {
    return true
  }

  // Checa no conteúdo das planilhas se há células que começam com "Recebimentos:" ou "Movimentos:"
  for (const name of Object.keys(wb.sheets)) {
    const rows = wb.sheets[name]
    for (let i = 0; i < Math.min(rows.length, 5); i++) {
      const c0 = (rows[i][0] || '').toLowerCase()
      if (
        c0.includes('recebimentos:') ||
        c0.includes('movimentos:') ||
        c0.includes('ocorrências:')
      ) {
        return true
      }
    }
  }

  return false
}

/**
 * Interpreta o formato multi-aba do PDV Software Show (movimentos + recebimentos + ocorrencias)
 */
export function interpretarSoftwareShow(
  wb: XlsxWorkbookData,
  meiosLoja: MeioPagamentoDisponivel[],
  nomeArquivo?: string,
): ParsedFechamentoResult {
  const result: ParsedFechamentoResult = {
    sucesso: false,
    formato: 'xlsx_multiaba',
    formatoDetectadoNome: 'PDV Software Show (Multi-aba Cacau Show)',
    linhasLidas: 0,
    itensMeios: [],
    itensNaoReconhecidos: [],
    todasLinhas: [],
    avisos: [],
    pdvsTurnos: [],
    ocorrencias: {
      reforcoTotal: 0,
      reforcoQtd: 0,
      sangriaTotal: 0,
      sangriaQtd: 0,
      sangriaCaixinhaTotal: 0,
      cancelamentos: {
        totalCupons: 0,
        qtdCupons: 0,
        totalItens: 0,
        qtdItens: 0,
        detalhes: [],
      },
    },
  }

  // Busca as abas por correspondência flexível
  const getSheet = (keyword: string): string[][] | null => {
    for (const key of Object.keys(wb.sheets)) {
      if (normalizarTexto(key).includes(keyword)) {
        return wb.sheets[key]
      }
    }
    return null
  }

  const sheetMovimentos = getSheet('movimento')
  const sheetRecebimentos = getSheet('recebimento')
  const sheetOcorrencias = getSheet('ocorrencia')

  let totalLinhas = 0
  if (sheetMovimentos) totalLinhas += sheetMovimentos.length
  if (sheetRecebimentos) totalLinhas += sheetRecebimentos.length
  if (sheetOcorrencias) totalLinhas += sheetOcorrencias.length
  result.linhasLidas = totalLinhas

  // 1. Processar aba "movimentos"
  // Cabeçalho: Movimentos: Loja | PDV | Turno | Operador | Situação | Abertura | Fechamento | Op. Abertura | Op. Fechamento
  if (sheetMovimentos && sheetMovimentos.length > 0) {
    for (let r = 0; r < sheetMovimentos.length; r++) {
      const row = sheetMovimentos[r]
      const col0 = limparPrefixoRotulo(row[0] || '')
      const col1 = row[1] || ''

      // Se for linha de cabeçalho, pula
      if (
        normalizarTexto(col0).includes('loja') ||
        normalizarTexto(col1).includes('pdv') ||
        (r === 0 && normalizarTexto(row.join(' ')).includes('movimentos'))
      ) {
        continue
      }

      if (col0 && !result.lojaIdentificada) {
        result.lojaIdentificada = col0
      }

      const pdv = col1 || ''
      const turno = row[2] || ''
      const operador = row[3] || ''
      const situacao = row[4] || ''
      const abertura = row[5] || ''
      const fechamento = row[6] || ''

      if (pdv || col0) {
        result.pdvsTurnos?.push({
          loja: col0 || result.lojaIdentificada,
          pdv: String(pdv).trim(),
          turno: String(turno).trim(),
          operador: String(operador).trim(),
          situacao: String(situacao).trim(),
          abertura: String(abertura).trim(),
          fechamento: String(fechamento).trim(),
        })

        // Tenta extrair a data a partir de abertura/fechamento
        if (!result.dataIdentificada) {
          const d1 = parseDataBr(abertura)
          const d2 = parseDataBr(fechamento)
          if (d1) result.dataIdentificada = d1
          else if (d2) result.dataIdentificada = d2
        }
      }
    }
  }

  // 2. Processar aba "ocorrencias"
  // Cabeçalho: Ocorrências: Ocorrências | Total | Quantidade de Ocorrências
  // Blocos: Reforço, Sangria, Cancelamento de Cupom, Cancelamento de Item
  if (sheetOcorrencias && sheetOcorrencias.length > 0) {
    let currentBlock = ''

    for (let r = 0; r < sheetOcorrencias.length; r++) {
      const row = sheetOcorrencias[r]
      const col0Raw = row[0] || ''
      const col0 = limparPrefixoRotulo(col0Raw)
      const col1 = row[1] || ''
      const col2 = row[2] || ''

      const normCol0 = normalizarTexto(col0)

      if (normCol0.includes('reforco')) {
        currentBlock = 'reforco'
        const val = parseNumeroPtBr(col1)
        const qtd = parseInt(col2, 10) || 0
        if (val !== null && result.ocorrencias) {
          result.ocorrencias.reforcoTotal = val
          result.ocorrencias.reforcoQtd = qtd
          result.reforcoIdentificado = val
          result.fundoIdentificado = val // Sugestão para fundo de caixa
        }
        continue
      } else if (normCol0.includes('sangria')) {
        currentBlock = 'sangria'
        const val = parseNumeroPtBr(col1)
        const qtd = parseInt(col2, 10) || 0
        if (val !== null && result.ocorrencias) {
          result.ocorrencias.sangriaTotal = val
          result.ocorrencias.sangriaQtd = qtd
          result.sangriaIdentificada = val
        }
        continue
      } else if (
        normCol0.includes('cancelamento de cupom') ||
        normCol0.includes('cancelamento cupom')
      ) {
        currentBlock = 'cancelamento_cupom'
        const val = parseNumeroPtBr(col1)
        const qtd = parseInt(col2, 10) || 0
        if (val !== null && result.ocorrencias) {
          result.ocorrencias.cancelamentos.totalCupons = val
          result.ocorrencias.cancelamentos.qtdCupons = qtd
        }
        continue
      } else if (
        normCol0.includes('cancelamento de item') ||
        normCol0.includes('cancelamento item')
      ) {
        currentBlock = 'cancelamento_item'
        const val = parseNumeroPtBr(col1)
        const qtd = parseInt(col2, 10) || 0
        if (val !== null && result.ocorrencias) {
          result.ocorrencias.cancelamentos.totalItens = val
          result.ocorrencias.cancelamentos.qtdItens = qtd
        }
        continue
      }

      // Detalhes das ocorrências: PDV | Turno | Data | Hora | Recebimento | Valor | Supervisor | Observações
      // Colunas: col1=PDV, col2=Turno, col3=Data, col4=Hora, col5=Recebimento, col6=Valor, col7=Supervisor, col8=Observações
      if (currentBlock === 'sangria' && row.length >= 6) {
        if (normalizarTexto(row[1] || '').includes('pdv')) continue
        const valDet = parseNumeroPtBr(row[5]) || parseNumeroPtBr(row[6])
        const obs = row.slice(6).join(' ').toLowerCase()
        if (valDet && obs.includes('sangria para caixinha')) {
          if (!result.sangriaCaixinhaIdentificada) result.sangriaCaixinhaIdentificada = 0
          result.sangriaCaixinhaIdentificada += valDet
          if (result.ocorrencias) {
            result.ocorrencias.sangriaCaixinhaTotal =
              (result.ocorrencias.sangriaCaixinhaTotal || 0) + valDet
          }
        }
      }

      if (
        (currentBlock === 'cancelamento_cupom' || currentBlock === 'cancelamento_item') &&
        row.length >= 7
      ) {
        // Se for sub-cabeçalho, pula
        if (normalizarTexto(row[1] || '').includes('pdv')) continue

        const valDet = parseNumeroPtBr(row[6])
        if (valDet !== null) {
          const dataDet = parseDataBr(row[3])
          if (!result.dataIdentificada && dataDet) {
            result.dataIdentificada = dataDet
          }
          result.ocorrencias?.cancelamentos.detalhes?.push({
            pdv: row[1],
            turno: row[2],
            data: dataDet || row[3],
            hora: row[4],
            valor: valDet,
            observacoes: row[8] || (row[5] ? `Recebimento: ${row[5]}` : undefined),
          })
        }
      }
    }
  }

  // 3. Processar aba "recebimentos" (a principal!)
  // Cabeçalho: Recebimentos: Tp. Recebimento | Valor | Depósito | Sangria | Valor Bruto | Taxa | Valor Líquido | Real | Diferença
  // Sub-bloco de bandeiras: "Descrição | Valor liquido" seguido de bandeiras (Elo, Mastercard, Visa, Alelo, Maestro...)
  // Linha final: "Recebimentos: Totais =>"
  if (sheetRecebimentos && sheetRecebimentos.length > 0) {
    // Mapa acumulado por meioPagamentoId para somar ocorrências múltiplas (ex: débito rotativo + débito à vista)
    const meiosMap = new Map<string, ParsedItemMeioPagamento>()
    let meioAtual: ParsedItemMeioPagamento | null = null
    let insideBandeirasSubBlock = false

    for (let r = 0; r < sheetRecebimentos.length; r++) {
      const row = sheetRecebimentos[r]
      const col0Raw = row[0] || ''
      const col0Limpo = limparPrefixoRotulo(col0Raw)
      const col1Raw = row[1] || ''
      const col2Raw = row[2] || ''

      const normCol0 = normalizarTexto(col0Limpo)
      const normCol1 = normalizarTexto(col1Raw)

      // Pula linha de cabeçalho da aba recebimentos
      if (
        r === 0 ||
        normCol0.includes('tp recebimento') ||
        (normCol0 === '' && normCol1.includes('descricao'))
      ) {
        if (normCol1.includes('descricao')) {
          insideBandeirasSubBlock = true
        }
        continue
      }

      // Linha de Totais da Planilha: "Recebimentos: Totais =>" ou "Totais =>"
      if (
        normCol0.includes('totais') ||
        normCol0.includes('total =') ||
        normCol0.includes('totais =')
      ) {
        insideBandeirasSubBlock = false
        const valorTotal = parseNumeroPtBr(row[1]) || 0
        const deposito = parseNumeroPtBr(row[2]) || 0
        const sangria = parseNumeroPtBr(row[3]) || 0
        const valorBruto = parseNumeroPtBr(row[4]) || 0
        const taxa = parseNumeroPtBr(row[5]) || 0
        const valorLiquido = parseNumeroPtBr(row[6]) || 0
        const real = parseNumeroPtBr(row[7]) || 0
        const diferenca = parseNumeroPtBr(row[8]) || 0

        result.totaisPlanilha = {
          valor: valorTotal,
          deposito,
          sangria,
          valorBruto,
          taxa,
          valorLiquido,
          real,
          diferenca,
        }

        // Sugere o Total PDV da planilha (usa valorBruto se > 0, senão valorTotal)
        // REGRA CRÍTICA: O reforço de caixa (ex: R$ 17.500) é fundo de troco fixo nos PDVs,
        // NUNCA faturamento. Deduz o reforço de totalPdvIdentificado.
        const valorBrutoOuTotal = valorBruto > 0 ? valorBruto : valorTotal
        const reforcoDeduzir = result.reforcoIdentificado || result.ocorrencias?.reforcoTotal || 0
        const totalPdvLiquidoReforco = Math.max(
          0,
          Math.round((valorBrutoOuTotal - reforcoDeduzir) * 100) / 100,
        )

        if (!result.totalPdvIdentificado) {
          result.totalPdvIdentificado = totalPdvLiquidoReforco
        }

        result.todasLinhas.push({
          tipo: 'total_pdv',
          labelOriginal: col0Raw || 'Totais da Planilha',
          valorOriginal: String(row[4] || row[1] || ''),
          valorNumerico: totalPdvLiquidoReforco,
          confianca: 'alta',
        })
        continue
      }

      // Sub-cabeçalho de bandeiras: "Descrição | Valor liquido"
      if (normCol1 === 'descricao' || (normCol1.includes('descricao') && normCol0 === '')) {
        insideBandeirasSubBlock = true
        continue
      }

      // Se a primeira coluna estiver vazia ou com apenas prefixo "Recebimentos:",
      // mas a coluna 1 tiver uma bandeira (Elo, Mastercard, Visa, Alelo, Maestro...)
      if ((normCol0 === '' || normCol0 === 'recebimentos') && col1Raw.trim().length > 0) {
        const bandeiraNome = col1Raw.trim()
        const bandeiraValorNum = parseNumeroPtBr(col2Raw)

        if (bandeiraValorNum !== null && bandeiraValorNum >= 0 && meioAtual) {
          if (!meioAtual.bandeiras) {
            meioAtual.bandeiras = []
          }
          meioAtual.bandeiras.push({
            bandeira: bandeiraNome,
            valorLiquido: bandeiraValorNum,
            valorLiquidoStr: col2Raw.trim(),
          })
          continue
        }
      }

      // Linha de Meio de Pagamento: primeira coluna tem nome do meio (ex: "Dinheiro", "CARTAO CREDITO-TEF...")
      if (col0Limpo.length > 0) {
        const normCol0SemEspaco = normalizarTexto(col0Limpo)
        // Regra do Reforço de Caixa: NUNCA compõe faturamento / faturamento do dia
        const isReforco =
          normCol0SemEspaco.includes('reforco') ||
          normCol0SemEspaco.includes('fundo de troco') ||
          normCol0SemEspaco.includes('abertura de caixa')
        insideBandeirasSubBlock = false
        const valorNum = parseNumeroPtBr(row[1])

        // Se não tiver valor na coluna 1, pode ser outra coisa
        if (valorNum === null) {
          continue
        }

        const depositoNum = parseNumeroPtBr(row[2]) || 0
        const sangriaNum = parseNumeroPtBr(row[3]) || 0
        const valorBrutoNum = parseNumeroPtBr(row[4]) || valorNum
        const taxaNum = parseNumeroPtBr(row[5]) || 0
        const valorLiquidoNum = parseNumeroPtBr(row[6]) || valorNum
        const realNum = parseNumeroPtBr(row[7]) || 0
        const diferencaNum = parseNumeroPtBr(row[8]) || 0

        // Se for reforço de caixa, NUNCA entra em meios de pagamento que compõem venda/faturamento
        if (isReforco) {
          result.reforcoIdentificado = (result.reforcoIdentificado || 0) + valorBrutoNum
          result.fundoIdentificado = result.reforcoIdentificado
          if (result.ocorrencias) {
            result.ocorrencias.reforcoTotal = result.reforcoIdentificado
          }
          result.todasLinhas.push({
            tipo: 'fundo_troco',
            labelOriginal: col0Limpo,
            valorOriginal: String(row[1]),
            valorNumerico: valorBrutoNum,
            confianca: 'alta',
          })
          continue
        }

        // Tenta mapear para um meio cadastrado na loja
        const mapped = mapearMeioParaLoja(col0Limpo, meiosLoja)

        if (mapped) {
          const meioId = mapped.meio.id
          const valorEfetivo = valorBrutoNum // O valor informado no fechamento diário é a venda bruta do meio

          if (meiosMap.has(meioId)) {
            // Já existe este meio (ex: múltiplos tipos de débito ou crédito na planilha) -> acumula!
            const existente = meiosMap.get(meioId)!
            existente.valor = Math.round((existente.valor + valorEfetivo) * 100) / 100
            existente.deposito = Math.round(((existente.deposito || 0) + depositoNum) * 100) / 100
            existente.sangria = Math.round(((existente.sangria || 0) + sangriaNum) * 100) / 100
            existente.valorBruto =
              Math.round(((existente.valorBruto || 0) + valorBrutoNum) * 100) / 100
            existente.taxa = Math.round(((existente.taxa || 0) + taxaNum) * 100) / 100
            existente.valorLiquido =
              Math.round(((existente.valorLiquido || 0) + valorLiquidoNum) * 100) / 100
            existente.real = Math.round(((existente.real || 0) + realNum) * 100) / 100
            existente.diferenca =
              Math.round(((existente.diferenca || 0) + diferencaNum) * 100) / 100
            existente.labelDetectado = `${existente.labelDetectado} + ${col0Limpo}`
            meioAtual = existente
          } else {
            const novoItem: ParsedItemMeioPagamento = {
              meioPagamentoId: meioId,
              meioPagamentoNome: mapped.meio.nome,
              labelDetectado: col0Limpo,
              valor: valorEfetivo,
              deposito: depositoNum,
              sangria: sangriaNum,
              valorBruto: valorBrutoNum,
              taxa: taxaNum,
              valorLiquido: valorLiquidoNum,
              real: realNum,
              diferenca: diferencaNum,
              bandeiras: [],
            }
            meiosMap.set(meioId, novoItem)
            meioAtual = novoItem
          }

          result.todasLinhas.push({
            tipo: 'meio_pagamento',
            labelOriginal: col0Limpo,
            valorOriginal: String(row[1]),
            meioPagamentoId: meioId,
            meioPagamentoNome: mapped.meio.nome,
            valorNumerico: valorEfetivo,
            confianca: mapped.score >= 80 ? 'alta' : 'media',
          })
        } else {
          // Meio não mapeado automaticamente para os meios cadastrados da loja
          const unrec: ParsedItemMeioPagamento = {
            meioPagamentoId: '',
            meioPagamentoNome: col0Limpo,
            labelDetectado: col0Limpo,
            valor: valorBrutoNum,
            deposito: depositoNum,
            sangria: sangriaNum,
            valorBruto: valorBrutoNum,
            taxa: taxaNum,
            valorLiquido: valorLiquidoNum,
            real: realNum,
            diferenca: diferencaNum,
            bandeiras: [],
          }
          meioAtual = unrec

          result.itensNaoReconhecidos.push({
            linha: r + 1,
            label: col0Limpo,
            valorStr: String(row[4] || row[1]),
            valorNum: valorBrutoNum,
          })

          result.todasLinhas.push({
            tipo: 'nao_reconhecido',
            labelOriginal: col0Limpo,
            valorOriginal: String(row[4] || row[1]),
            valorNumerico: valorBrutoNum,
            confianca: 'nenhuma',
          })
        }
      }
    }

    result.itensMeios = Array.from(meiosMap.values())
  }

  // REGRA DE PROTEÇÃO: Garantir que se houver reforço identificado após ou durante a leitura,
  // totalPdvIdentificado nunca contenha o reforço
  if (result.totalPdvIdentificado !== undefined && (result.reforcoIdentificado || 0) > 0) {
    const reforcoVal = result.reforcoIdentificado || 0
    if (result.totaisPlanilha) {
      const brutoOuTotal =
        result.totaisPlanilha.valorBruto > 0
          ? result.totaisPlanilha.valorBruto
          : result.totaisPlanilha.valor
      // Se totalPdvIdentificado ainda for o bruto que inclui o reforço, deduz
      if (Math.abs(result.totalPdvIdentificado - brutoOuTotal) < 0.05) {
        result.totalPdvIdentificado = Math.max(
          0,
          Math.round((brutoOuTotal - reforcoVal) * 100) / 100,
        )
      }
    }
  }

  // Se a data ainda não foi identificada, tenta inferir pelo nome do arquivo
  // Ex: "07.09-fechamento.xlsx" -> dia 07, mês 09
  if (!result.dataIdentificada && nomeArquivo) {
    const dataDoArquivo = parseDataBr(nomeArquivo)
    if (dataDoArquivo) {
      result.dataIdentificada = dataDoArquivo
    }
  }

  // Se identificou meios ou total PDV, considera sucesso
  if (result.itensMeios.length > 0 || (result.totaisPlanilha && result.totaisPlanilha.valor > 0)) {
    result.sucesso = true
  } else {
    result.avisos.push(
      'Não foi possível mapear automaticamente as linhas da planilha multi-aba com os meios de pagamento da loja ativa.',
    )
  }

  return result
}

/**
 * Motor heurístico tolerante para identificar meios de pagamento, tickets e total do dia
 * a partir das linhas extraídas de CSV ou XLSX simples (uma aba só).
 */
export function interpretarLinhasFechamento(
  rows: string[][],
  meiosLoja: MeioPagamentoDisponivel[],
  nomeArquivo?: string,
): ParsedFechamentoResult {
  const result: ParsedFechamentoResult = {
    sucesso: false,
    formato: 'csv',
    formatoDetectadoNome: 'Planilha / CSV Simples (Uma Aba)',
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

  // Tenta data pelo nome do arquivo se fornecido
  if (nomeArquivo) {
    const dArq = parseDataBr(nomeArquivo)
    if (dArq) result.dataIdentificada = dArq
  }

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
    'totais =>',
    'totais',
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
    'reforco',
  ]

  const meiosAtribuidos = new Map<string, number>()

  rows.forEach((row, rowIndex) => {
    const celulas = row.map((c) => String(c || '').trim()).filter((c) => c.length > 0)
    if (celulas.length === 0) return

    // Heurística de data
    for (const cel of celulas) {
      if (!result.dataIdentificada) {
        const d = parseDataBr(cel)
        if (d) {
          result.dataIdentificada = d
        }
      }
    }

    let labelCandidate = ''
    let valueCandidate: number | null = null
    let rawValueStr = ''

    for (let c = celulas.length - 1; c >= 0; c--) {
      const num = parseNumeroPtBr(celulas[c])
      if (num !== null && !celulas[c].includes('/') && celulas[c].length < 20) {
        valueCandidate = num
        rawValueStr = celulas[c]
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

    labelCandidate = limparPrefixoRotulo(labelCandidate)
    const normLabel = normalizarTexto(labelCandidate)

    // 1. Checa se é Total do Dia / PDV
    if (
      keywordsTotal.some((k) => normLabel === k || normLabel.startsWith(k) || normLabel.endsWith(k))
    ) {
      if (valueCandidate !== null && valueCandidate > 0) {
        const refDeduzir = result.reforcoIdentificado || 0
        const valLiquido = Math.max(0, Math.round((valueCandidate - refDeduzir) * 100) / 100)
        result.totalPdvIdentificado = valLiquido
        result.todasLinhas.push({
          tipo: 'total_pdv',
          labelOriginal: labelCandidate,
          valorOriginal: rawValueStr,
          valorNumerico: valLiquido,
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

    // 3. Checa se é Fundo / Troco / Reforço
    if (
      keywordsFundo.some((k) => normLabel.includes(k)) ||
      normLabel.includes('reforco') ||
      normLabel.includes('fundo de troco') ||
      normLabel.includes('abertura de caixa')
    ) {
      if (valueCandidate !== null) {
        result.fundoIdentificado = valueCandidate
        result.reforcoIdentificado = valueCandidate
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
      const mapped = mapearMeioParaLoja(labelCandidate, meiosLoja)

      if (mapped && mapped.score >= 50) {
        const meioId = mapped.meio.id
        const valorFinal = valueCandidate

        if (!meiosAtribuidos.has(meioId)) {
          meiosAtribuidos.set(meioId, valorFinal)
          result.itensMeios.push({
            meioPagamentoId: meioId,
            meioPagamentoNome: mapped.meio.nome,
            valor: valorFinal,
            labelDetectado: labelCandidate,
          })
          result.todasLinhas.push({
            tipo: 'meio_pagamento',
            labelOriginal: labelCandidate,
            valorOriginal: rawValueStr,
            meioPagamentoId: meioId,
            meioPagamentoNome: mapped.meio.nome,
            valorNumerico: valorFinal,
            confianca: mapped.score >= 80 ? 'alta' : 'media',
          })
          return
        }
      }
    }

    // Se chegou aqui com valor numérico e não foi reconhecido
    if (valueCandidate !== null && normLabel.length > 0) {
      if (
        [
          'valor',
          'descricao',
          'meio',
          'total',
          'forma de pagamento',
          'deposito',
          'sangria',
        ].includes(normLabel)
      ) {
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

/**
 * Função de entrada principal que decide de forma transparente se o arquivo deve ser processado
 * como XLSX multi-aba (Software Show) ou arquivo simples.
 */
export async function interpretarArquivoFechamento(
  file: File,
  meiosLoja: MeioPagamentoDisponivel[],
): Promise<ParsedFechamentoResult> {
  const fileNameLower = file.name.toLowerCase()

  if (fileNameLower.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer()
    try {
      const wb = await parseXLSXWorkbook(buffer)
      if (isSoftwareShowMultiAba(wb)) {
        return interpretarSoftwareShow(wb, meiosLoja, file.name)
      } else {
        // XLSX simples
        const rows = await parseXLSX(buffer)
        const res = interpretarLinhasFechamento(rows, meiosLoja, file.name)
        res.formato = 'xlsx'
        return res
      }
    } catch (err) {
      console.warn('Falha no leitor nativo de XLSX, tentando fallback CSV:', err)
      const text = await file.text()
      const rows = parseCSV(text)
      return interpretarLinhasFechamento(rows, meiosLoja, file.name)
    }
  } else {
    // CSV, TSV, TXT
    const text = await file.text()
    const rows = parseCSV(text)
    return interpretarLinhasFechamento(rows, meiosLoja, file.name)
  }
}
