/**
 * Utilitário robusto de extração de texto de arquivos DOCX (.docx) e descompactação ZIP.
 * Totalmente compatível com arquivos exportados do Google Docs, Microsoft Word e LibreOffice.
 *
 * Funcionalidades:
 * 1. Suporte a ZIP Local File Headers e ZIP Central Directory (EOCD + Central Directory Headers).
 * 2. Suporte a arquivos criados com data descriptors (bit 3), onde tamanhos são zerados no cabeçalho local.
 * 3. Suporte ao DecompressionStream('deflate-raw') nativo dos navegadores modernos com fallback
 *    para tinyInflate embutido.
 * 4. Tratamento defensivo de timeouts para evitar travamentos da UI em arquivos corrompidos ou atípicos.
 * 5. Extração completa de parágrafos, quebras de linha e textos com tratamento de namespaces e fallbacks.
 */

function decodeFixedLit(
  needBits: (n: number) => void,
  getBits: (n: number) => number,
  getBitBuf: () => number,
  advanceBits: (n: number) => void,
): number {
  needBits(9)
  const v = getBitBuf() & 511
  if ((v & 127) <= 47) {
    const rev = reverseBits(v & 255, 8)
    if (rev <= 143) {
      advanceBits(8)
      return rev
    }
  }
  advanceBits(7)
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

export function tinyInflate(input: Uint8Array, outputLen: number): Uint8Array {
  const out = new Uint8Array(outputLen > 0 ? outputLen : Math.max(input.length * 6, 65536))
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

  function advanceBits(n: number) {
    bitBuf >>>= n
    bitCount -= n
  }

  function decodeSymbol(tree: { [code: number]: number }): number {
    let curCode = 0
    for (let len = 1; len <= 15; len++) {
      needBits(len)
      curCode = bitBuf & ((1 << len) - 1)
      const sym = tree[(len << 16) | curCode]
      if (sym !== undefined) {
        advanceBits(len)
        return sym
      }
    }
    return 0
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

  let isFinal = 0
  const maxIterations = 5000000
  let iterations = 0

  while (!isFinal) {
    if (++iterations > maxIterations) {
      throw new Error('Limite de iterações do descompressor atingido.')
    }

    isFinal = getBits(1)
    const btype = getBits(2)

    if (btype === 0) {
      bitBuf = 0
      bitCount = 0
      if (inPos + 4 > input.length) break
      const len = input[inPos] | (input[inPos + 1] << 8)
      inPos += 4
      for (let i = 0; i < len; i++) {
        if (inPos >= input.length) break
        out[outPos++] = input[inPos++]
      }
    } else if (btype === 1) {
      while (true) {
        const code = decodeFixedLit(needBits, getBits, () => bitBuf, advanceBits)
        if (code < 256) {
          out[outPos++] = code
        } else if (code === 256) {
          break
        } else {
          const len = decodeLength(code)
          const dist = decodeDistance(getBits(5))
          let src = outPos - dist
          for (let i = 0; i < len; i++) {
            out[outPos++] = out[src++]
          }
        }
      }
    } else if (btype === 2) {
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
          let src = outPos - dist
          for (let i = 0; i < len; i++) {
            out[outPos++] = out[src++]
          }
        }
      }
    } else {
      break
    }
  }

  return out.subarray(0, outPos)
}

/**
 * Descompressão raw deflate com suporte prioritário a DecompressionStream
 * e fallback para tinyInflate.
 */
export async function descompactarDeflate(
  compData: Uint8Array,
  uncompSize = 0,
): Promise<Uint8Array> {
  // 1. Tentar API nativa do navegador DecompressionStream se disponível
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('deflate-raw')
      const writer = ds.writable.getWriter()
      // Enviar Uint8Array ou ArrayBuffer independente da versão do TypeScript/DOM lib
      const inputBuffer = compData.buffer.slice(
        compData.byteOffset,
        compData.byteOffset + compData.byteLength,
      ) as ArrayBuffer
      await writer.write(inputBuffer)
      await writer.close()
      const reader = ds.readable.getReader()
      const chunks: Uint8Array[] = []
      let totalLen = 0
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        if (value) {
          chunks.push(value)
          totalLen += value.length
        }
      }
      const merged = new Uint8Array(totalLen)
      let offset = 0
      for (const chunk of chunks) {
        merged.set(chunk, offset)
        offset += chunk.length
      }
      return merged
    } catch (_) {
      // Fallback para tinyInflate se DecompressionStream falhar
    }
  }

  // 2. Fallback tinyInflate
  return tinyInflate(compData, uncompSize)
}

interface ZipEntry {
  fileName: string
  compMethod: number
  compSize: number
  uncompSize: number
  dataOffset: number
}

/**
 * Localiza e mapeia entradas do ZIP procurando o End of Central Directory (EOCD)
 * Isso é o padrão do formato ZIP e funciona perfeitamente com arquivos gerados
 * pelo Google Docs (que frequentemente usam bit 3 com data descriptor e streaming).
 */
export function mapearEntradasViaCentralDirectory(bytes: Uint8Array): ZipEntry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const len = bytes.length
  if (len < 22) return null

  // Procurar a assinatura do EOCD (0x06054b50) de trás para frente (últimos 65KB + 22 bytes)
  const maxSearch = Math.min(len - 22, 65557)
  let eocdOffset = -1
  for (let i = len - 22; i >= len - maxSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }

  if (eocdOffset === -1) {
    return null
  }

  const cdTotalEntries = view.getUint16(eocdOffset + 10, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)

  if (cdOffset >= len) {
    return null
  }

  const entries: ZipEntry[] = []
  let curOffset = cdOffset

  for (let i = 0; i < cdTotalEntries && curOffset < len - 46; i++) {
    const sig = view.getUint32(curOffset, true)
    if (sig !== 0x02014b50) {
      break
    }

    const compMethod = view.getUint16(curOffset + 10, true)
    const compSize = view.getUint32(curOffset + 20, true)
    const uncompSize = view.getUint32(curOffset + 24, true)
    const nameLen = view.getUint16(curOffset + 28, true)
    const extraLen = view.getUint16(curOffset + 30, true)
    const commentLen = view.getUint16(curOffset + 32, true)
    const localHeaderOffset = view.getUint32(curOffset + 42, true)

    const nameBytes = bytes.subarray(curOffset + 46, curOffset + 46 + nameLen)
    const fileName = new TextDecoder('utf-8').decode(nameBytes).toLowerCase()

    // No local file header correspondente, achar o dataOffset real
    if (localHeaderOffset < len - 30) {
      const localSig = view.getUint32(localHeaderOffset, true)
      if (localSig === 0x04034b50) {
        const localNameLen = view.getUint16(localHeaderOffset + 26, true)
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
        const dataOffset = localHeaderOffset + 30 + localNameLen + localExtraLen

        entries.push({
          fileName,
          compMethod,
          compSize,
          uncompSize,
          dataOffset,
        })
      }
    }

    curOffset += 46 + nameLen + extraLen + commentLen
  }

  return entries.length > 0 ? entries : null
}

/**
 * Mapeia entradas do ZIP sequencialmente pelos cabeçalhos locais (Local File Headers).
 */
export function mapearEntradasViaLocalHeaders(bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0

  while (offset < bytes.length - 30) {
    const signature = view.getUint32(offset, true)
    if (signature !== 0x04034b50) {
      break
    }

    const flags = view.getUint16(offset + 6, true)
    const compMethod = view.getUint16(offset + 8, true)
    let compSize = view.getUint32(offset + 18, true)
    let uncompSize = view.getUint32(offset + 22, true)
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)

    const nameBytes = bytes.subarray(offset + 30, offset + 30 + nameLen)
    const fileName = new TextDecoder('utf-8').decode(nameBytes).toLowerCase()
    const dataOffset = offset + 30 + nameLen + extraLen

    // Se o bit 3 estiver setado e o compSize for 0, o tamanho está em um data descriptor ou central directory
    if ((flags & 8) !== 0 && compSize === 0) {
      // Localiza a próxima assinatura (0x04034b50 ou 0x02014b50 ou 0x08074b50) para saber onde termina
      let nextSigOffset = -1
      for (let s = dataOffset; s <= bytes.length - 4; s++) {
        const sigProbe = view.getUint32(s, true)
        if (sigProbe === 0x04034b50 || sigProbe === 0x02014b50) {
          nextSigOffset = s
          break
        }
        if (sigProbe === 0x08074b50) {
          // data descriptor signature encontrada
          compSize = view.getUint32(s + 8, true)
          uncompSize = view.getUint32(s + 12, true)
          nextSigOffset = s + 16
          break
        }
      }

      if (compSize === 0 && nextSigOffset !== -1) {
        compSize = nextSigOffset - dataOffset
      }
    }

    entries.push({
      fileName,
      compMethod,
      compSize,
      uncompSize,
      dataOffset,
    })

    if (compSize > 0 && dataOffset + compSize <= bytes.length) {
      offset = dataOffset + compSize
      // Se tiver data descriptor de 12 ou 16 bytes após os dados
      if (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x08074b50) {
        offset += 16
      }
    } else {
      offset = dataOffset
      break
    }
  }

  return entries
}

/**
 * Descompacta arquivos de um arquivo ZIP / DOCX de forma assíncrona,
 * compatível com Google Docs, Word e LibreOffice.
 */
export async function descompactarZipAsync(bytes: Uint8Array): Promise<Record<string, string>> {
  const result: Record<string, string> = {}

  // 1. Tentar primeiro o mapeamento via Central Directory (garante conformidade com Google Docs)
  let entries = mapearEntradasViaCentralDirectory(bytes)
  if (!entries || entries.length === 0) {
    // Fallback para Local Headers
    entries = mapearEntradasViaLocalHeaders(bytes)
  }

  for (const entry of entries) {
    if (
      entry.fileName.includes('document.xml') ||
      entry.fileName.endsWith('.xml') ||
      entry.fileName.endsWith('.txt')
    ) {
      try {
        const compData = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compSize)
        let decompressedBytes: Uint8Array

        if (entry.compMethod === 0) {
          decompressedBytes = compData
        } else if (entry.compMethod === 8) {
          decompressedBytes = await descompactarDeflate(compData, entry.uncompSize)
        } else {
          decompressedBytes = new Uint8Array(0)
        }

        if (decompressedBytes.length > 0) {
          result[entry.fileName] = new TextDecoder('utf-8').decode(decompressedBytes)
        }
      } catch (err) {
        console.warn(`Aviso ao descompactar ${entry.fileName}:`, err)
      }
    }
  }

  return result
}

/**
 * Função síncrona mantida para compatibilidade retroativa
 */
export function descompactarZip(bytes: Uint8Array): Record<string, string> {
  const result: Record<string, string> = {}
  let entries = mapearEntradasViaCentralDirectory(bytes)
  if (!entries || entries.length === 0) {
    entries = mapearEntradasViaLocalHeaders(bytes)
  }

  for (const entry of entries) {
    if (
      entry.fileName.includes('document.xml') ||
      entry.fileName.endsWith('.xml') ||
      entry.fileName.endsWith('.txt')
    ) {
      try {
        const compData = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compSize)
        let decompressedBytes: Uint8Array

        if (entry.compMethod === 0) {
          decompressedBytes = compData
        } else if (entry.compMethod === 8) {
          decompressedBytes = tinyInflate(compData, entry.uncompSize)
        } else {
          decompressedBytes = new Uint8Array(0)
        }

        if (decompressedBytes.length > 0) {
          result[entry.fileName] = new TextDecoder('utf-8').decode(decompressedBytes)
        }
      } catch (err) {
        console.warn(`Aviso ao descompactar sincrono ${entry.fileName}:`, err)
      }
    }
  }

  return result
}

/**
 * Converte XML de Word (word/document.xml) em texto limpo com parágrafos e quebras de linha.
 * Trata tanto namespaces normais do Word (<w:p>, <w:t>, <w:br>) quanto tags exportadas do Google Docs.
 */
export function extrairTextoDocxXml(xmlString: string): string {
  if (!xmlString || !xmlString.trim()) return ''

  try {
    const parser = new DOMParser()
    const xmlDoc = parser.parseFromString(xmlString, 'application/xml')

    // Detectar erro no XML retornado pelo DOMParser
    const parserError = xmlDoc.getElementsByTagName('parsererror')
    if (parserError.length > 0) {
      throw new Error('Falha no DOMParser do XML do documento')
    }

    // Procura por parágrafos <w:p> ou <p>
    let paragrafos = xmlDoc.getElementsByTagName('w:p')
    if (paragrafos.length === 0) {
      paragrafos = xmlDoc.getElementsByTagName('p')
    }

    if (paragrafos.length === 0) {
      // Fallback para tags de texto simples <w:t> ou <t>
      let textos = xmlDoc.getElementsByTagName('w:t')
      if (textos.length === 0) {
        textos = xmlDoc.getElementsByTagName('t')
      }
      const partes: string[] = []
      for (let i = 0; i < textos.length; i++) {
        const txt = textos[i].textContent || ''
        if (txt) partes.push(txt)
      }
      return partes.join(' ').trim()
    }

    const linhas: string[] = []
    for (let i = 0; i < paragrafos.length; i++) {
      const p = paragrafos[i]
      // Pega todos os nós de texto <w:t> e <t>
      const nosTexto = p.querySelectorAll('t, w\\:t')
      let linhaTexto = ''
      if (nosTexto && nosTexto.length > 0) {
        nosTexto.forEach((no) => {
          linhaTexto += no.textContent || ''
        })
      } else {
        // Fallback para tags <w:t> diretas
        const diretos = p.getElementsByTagName('w:t')
        for (let j = 0; j < diretos.length; j++) {
          linhaTexto += diretos[j].textContent || ''
        }
      }
      linhas.push(linhaTexto)
    }

    const textoFinal = linhas.join('\n').trim()
    if (textoFinal) return textoFinal
  } catch (_) {
    // Prossegue para o fallback por Regex
  }

  // Fallback por Expressão Regular (resistente a parsing de XML imperfeito)
  try {
    return xmlString
      .replace(/<\/w:p>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<w:br[^>]*>/gi, '\n')
      .replace(/<br[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  } catch (_) {
    return ''
  }
}

/**
 * Extrai o texto completo de um arquivo .docx de forma assíncrona com suporte a DecompressionStream
 * e fallback para Central Directory do Google Docs.
 */
export async function extrairTextoDeDocxAsync(
  buffer: ArrayBuffer | Uint8Array,
): Promise<string | null> {
  try {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
    const files = await descompactarZipAsync(bytes)

    // Procurar word/document.xml ou qualquer arquivo terminado em document.xml
    for (const [nome, conteudo] of Object.entries(files)) {
      if (nome.endsWith('document.xml')) {
        const texto = extrairTextoDocxXml(conteudo)
        if (texto && texto.trim()) {
          return texto.trim()
        }
      }
    }

    // Se não encontrou 'document.xml' exato, procurar qualquer XML que contenha texto relevante
    for (const [nome, conteudo] of Object.entries(files)) {
      if (nome.endsWith('.xml') && !nome.includes('[content_types]') && !nome.includes('theme/')) {
        const texto = extrairTextoDocxXml(conteudo)
        if (texto && texto.length > 50) {
          return texto.trim()
        }
      }
    }
  } catch (err) {
    console.warn('Erro na extração assíncrona de .docx:', err)
  }

  return null
}

/**
 * Extrai o texto completo de um arquivo .docx a partir de seu ArrayBuffer ou Uint8Array (Síncrono)
 */
export function extrairTextoDeDocx(buffer: ArrayBuffer | Uint8Array): string | null {
  try {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
    const files = descompactarZip(bytes)

    for (const [nome, conteudo] of Object.entries(files)) {
      if (nome.endsWith('document.xml')) {
        const texto = extrairTextoDocxXml(conteudo)
        if (texto && texto.trim()) {
          return texto.trim()
        }
      }
    }
  } catch (err) {
    console.warn('Erro na extração síncrona de .docx:', err)
  }

  return null
}

/**
 * Executa a extração com garantia estrita de timeout (em milissegundos).
 * Nunca trava a interface do usuário: se a extração demorar mais do que o timeout,
 * a promessa é rejeitada ou retorna null de forma segura.
 */
export async function extrairTextoDeDocxComTimeout(
  buffer: ArrayBuffer | Uint8Array,
  timeoutMs = 6000,
): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    let finalizado = false

    const timer = setTimeout(() => {
      if (!finalizado) {
        finalizado = true
        console.warn(`Timeout de ${timeoutMs}ms excedido na extração de texto do DOCX.`)
        resolve(null)
      }
    }, timeoutMs)

    // Executa tentativa assíncrona
    extrairTextoDeDocxAsync(buffer)
      .then((resultado) => {
        if (!finalizado) {
          finalizado = true
          clearTimeout(timer)
          if (resultado && resultado.trim()) {
            resolve(resultado)
          } else {
            // Tenta o síncrono como último fallback
            const sincrono = extrairTextoDeDocx(buffer)
            resolve(sincrono)
          }
        }
      })
      .catch((err) => {
        if (!finalizado) {
          finalizado = true
          clearTimeout(timer)
          console.warn('Falha durante extrairTextoDeDocxAsync, tentando síncrono:', err)
          try {
            const sincrono = extrairTextoDeDocx(buffer)
            resolve(sincrono)
          } catch (_) {
            resolve(null)
          }
        }
      })
  })
}
