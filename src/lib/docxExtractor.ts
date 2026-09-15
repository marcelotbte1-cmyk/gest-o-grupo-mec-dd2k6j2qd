/**
 * Utilitário leve de descompactação ZIP e extração de texto de arquivos DOCX (word/document.xml)
 * Não requer bibliotecas externas, operando 100% no navegador (Client-side).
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

function tinyInflate(input: Uint8Array, outputLen: number): Uint8Array {
  const out = new Uint8Array(outputLen > 0 ? outputLen : input.length * 6)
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
 * Descompacta arquivos de um arquivo ZIP / DOCX
 */
export function descompactarZip(bytes: Uint8Array): Record<string, string> {
  const result: Record<string, string> = {}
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

    // Nos interessa word/document.xml ou arquivos xml de texto
    if (
      fileName.includes('document.xml') ||
      fileName.endsWith('.xml') ||
      fileName.endsWith('.txt')
    ) {
      try {
        let decompressedBytes: Uint8Array
        if (compMethod === 0) {
          decompressedBytes = compData
        } else if (compMethod === 8) {
          decompressedBytes = tinyInflate(compData, uncompSize)
        } else {
          decompressedBytes = new Uint8Array(0)
        }

        if (decompressedBytes.length > 0) {
          result[fileName] = new TextDecoder('utf-8').decode(decompressedBytes)
        }
      } catch (_) {
        // Ignora erros em entradas corrompidas
      }
    }

    offset = dataOffset + compSize
  }

  return result
}

/**
 * Converte XML de Word (word/document.xml) em texto limpo com parágrafos e quebras de linha
 */
export function extrairTextoDocxXml(xmlString: string): string {
  try {
    const parser = new DOMParser()
    const xmlDoc = parser.parseFromString(xmlString, 'application/xml')

    // Procura por parágrafos <w:p>
    const paragrafos = xmlDoc.getElementsByTagName('w:p')
    if (paragrafos.length === 0) {
      // Fallback para tags de texto simples <w:t>
      const textos = xmlDoc.getElementsByTagName('w:t')
      const partes: string[] = []
      for (let i = 0; i < textos.length; i++) {
        partes.push(textos[i].textContent || '')
      }
      return partes.join(' ')
    }

    const linhas: string[] = []
    for (let i = 0; i < paragrafos.length; i++) {
      const p = paragrafos[i]
      const nosTexto = p.getElementsByTagName('w:t')
      let linhaTexto = ''
      for (let j = 0; j < nosTexto.length; j++) {
        linhaTexto += nosTexto[j].textContent || ''
      }
      linhas.push(linhaTexto)
    }

    return linhas.join('\n').trim()
  } catch (_) {
    // Fallback regex se DOMParser falhar
    return xmlString
      .replace(/<\/w:p>/gi, '\n')
      .replace(/<w:br[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .trim()
  }
}

/**
 * Extrai o texto completo de um arquivo .docx a partir de seu ArrayBuffer ou Uint8Array
 */
export function extrairTextoDeDocx(buffer: ArrayBuffer | Uint8Array): string | null {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const files = descompactarZip(bytes)

  for (const [nome, conteudo] of Object.entries(files)) {
    if (nome.endsWith('document.xml')) {
      const texto = extrairTextoDocxXml(conteudo)
      if (texto && texto.trim()) {
        return texto
      }
    }
  }

  return null
}
