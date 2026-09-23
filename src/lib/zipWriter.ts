/**
 * Gerador simples e puro de arquivos ZIP (.zip) no navegador
 * sem dependências externas adicionais, usando Uint8Array e formato PKWARE Standard.
 * Suporta arquivos sem compressão (Store / método 0) e texto UTF-8.
 */

// Tabela de CRC32
const crcTable: Uint32Array = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c
  }
  return table
})()

function calcularCRC32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

export interface ZipFileInput {
  nome: string
  conteudo: string | Uint8Array
}

export function criarArquivoZip(arquivos: ZipFileInput[]): Uint8Array {
  const encoder = new TextEncoder()
  const entradasProcessadas = arquivos.map((arq) => {
    const nomeBytes = encoder.encode(arq.nome)
    const dadosBytes =
      typeof arq.conteudo === 'string' ? encoder.encode(arq.conteudo) : arq.conteudo
    const crc = calcularCRC32(dadosBytes)
    return {
      nome: arq.nome,
      nomeBytes,
      dadosBytes,
      crc,
      tamanho: dadosBytes.length,
      offset: 0,
    }
  })

  // Calcular tamanho total para alocar buffer
  let tamanhoTotal = 0
  for (const ent of entradasProcessadas) {
    // Local File Header: 30 bytes + nome + dados
    tamanhoTotal += 30 + ent.nomeBytes.length + ent.tamanho
  }

  let centralDirSize = 0
  for (const ent of entradasProcessadas) {
    // Central Directory Header: 46 bytes + nome
    centralDirSize += 46 + ent.nomeBytes.length
  }

  // End of Central Directory: 22 bytes
  tamanhoTotal += centralDirSize + 22

  const out = new Uint8Array(tamanhoTotal)
  const view = new DataView(out.buffer)
  let pos = 0

  // Escrever Local File Headers + Dados
  for (const ent of entradasProcessadas) {
    ent.offset = pos

    // Assinatura: 0x04034b50 (PK\x03\x04)
    view.setUint32(pos, 0x04034b50, true)
    view.setUint16(pos + 4, 20, true) // versão necessária (2.0)
    view.setUint16(pos + 6, 0x0800, true) // flags: UTF-8 ativado
    view.setUint16(pos + 8, 0, true) // método de compressão: 0 (Store)
    view.setUint16(pos + 10, 0, true) // hora dos (0)
    view.setUint16(pos + 12, 0, true) // data dos (0)
    view.setUint32(pos + 14, ent.crc, true) // crc32
    view.setUint32(pos + 18, ent.tamanho, true) // tamanho comprimido
    view.setUint32(pos + 22, ent.tamanho, true) // tamanho original
    view.setUint16(pos + 26, ent.nomeBytes.length, true) // comp. nome
    view.setUint16(pos + 28, 0, true) // extra field length
    pos += 30

    out.set(ent.nomeBytes, pos)
    pos += ent.nomeBytes.length

    out.set(ent.dadosBytes, pos)
    pos += ent.tamanho
  }

  const centralDirStartOffset = pos

  // Escrever Central Directory Headers
  for (const ent of entradasProcessadas) {
    // Assinatura: 0x02014b50 (PK\x01\x02)
    view.setUint32(pos, 0x02014b50, true)
    view.setUint16(pos + 4, 20, true) // versão feita por
    view.setUint16(pos + 6, 20, true) // versão necessária
    view.setUint16(pos + 8, 0x0800, true) // flags: UTF-8
    view.setUint16(pos + 10, 0, true) // método compressão: 0 (Store)
    view.setUint16(pos + 12, 0, true) // hora dos
    view.setUint16(pos + 14, 0, true) // data dos
    view.setUint32(pos + 16, ent.crc, true) // crc32
    view.setUint32(pos + 20, ent.tamanho, true) // tamanho comp
    view.setUint32(pos + 24, ent.tamanho, true) // tamanho uncomp
    view.setUint16(pos + 28, ent.nomeBytes.length, true) // comp. nome
    view.setUint16(pos + 30, 0, true) // extra len
    view.setUint16(pos + 32, 0, true) // comment len
    view.setUint16(pos + 34, 0, true) // disk number
    view.setUint16(pos + 36, 0, true) // internal attrs
    view.setUint32(pos + 38, 0, true) // external attrs
    view.setUint32(pos + 42, ent.offset, true) // offset do local header
    pos += 46

    out.set(ent.nomeBytes, pos)
    pos += ent.nomeBytes.length
  }

  // Escrever End of Central Directory Record (EOCD)
  // Assinatura: 0x06054b50 (PK\x05\x06)
  view.setUint32(pos, 0x06054b50, true)
  view.setUint16(pos + 4, 0, true) // num disco
  view.setUint16(pos + 6, 0, true) // disco central dir
  view.setUint16(pos + 8, entradasProcessadas.length, true) // entradas neste disco
  view.setUint16(pos + 10, entradasProcessadas.length, true) // total de entradas
  view.setUint32(pos + 12, centralDirSize, true) // tamanho do central dir
  view.setUint32(pos + 16, centralDirStartOffset, true) // offset do central dir
  view.setUint16(pos + 20, 0, true) // zip comment len

  return out
}

/**
 * Dispara o download de um arquivo ZIP no navegador
 */
export function dispararDownloadZip(nomeArquivo: string, arquivos: ZipFileInput[]): void {
  const bytes = criarArquivoZip(arquivos)
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo.endsWith('.zip') ? nomeArquivo : `${nomeArquivo}.zip`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
