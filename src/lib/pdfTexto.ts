/**
 * Gerador de PDF a partir de texto simples (pdf-lib via CDN) e carimbo de rubrica.
 * Usado pelo pacote de assinatura conjunta de documentos RH.
 */
import { obterPDFLib } from './pdfLibLoader'

const MARGEM = 60
const LARGURA_PAGINA = 595.28
const ALTURA_PAGINA = 841.89
const TAM_FONTE = 11
const ENTRELINHA = 15

/**
 * Substitui caracteres que a fonte padrão (WinAnsi) não consegue codificar,
 * evitando erro de encode ao desenhar o texto.
 */
function sanitizarParaWinAnsi(font: any, texto: string): string {
  let saida = ''
  for (const ch of texto) {
    if (ch === '\t') {
      saida += '    '
      continue
    }
    try {
      font.encodeText(ch)
      saida += ch
    } catch {
      saida += '?'
    }
  }
  return saida
}

function quebrarLinha(linha: string, larguraMax: number, font: any, tamanho: number): string[] {
  const palavras = linha.split(/\s+/).filter(Boolean)
  const linhas: string[] = []
  let atual = ''
  for (const p of palavras) {
    const candidato = atual ? `${atual} ${p}` : p
    if (font.widthOfTextAtSize(candidato, tamanho) <= larguraMax || !atual) {
      atual = candidato
    } else {
      linhas.push(atual)
      atual = p
    }
  }
  if (atual) linhas.push(atual)
  return linhas.length ? linhas : ['']
}

/**
 * Gera um PDF (Blob) com o título centralizado e o texto do documento paginado.
 */
export async function gerarPdfDeTexto(texto: string, titulo: string): Promise<Blob> {
  const PDFLib = await obterPDFLib()
  const { PDFDocument, StandardFonts, rgb } = PDFLib
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  const fontBold = await doc.embedFont(StandardFonts.TimesRomanBold)

  const tituloLimpo = sanitizarParaWinAnsi(fontBold, (titulo || 'Documento').toUpperCase())
  const larguraUtil = LARGURA_PAGINA - MARGEM * 2

  let page = doc.addPage([LARGURA_PAGINA, ALTURA_PAGINA])
  let y = ALTURA_PAGINA - MARGEM

  // Título centralizado na primeira página
  page.drawText(tituloLimpo, {
    x: (LARGURA_PAGINA - fontBold.widthOfTextAtSize(tituloLimpo, 13)) / 2,
    y: y - 13,
    size: 13,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  })
  y -= 36

  const linhasBody = (texto || '').split('\n')
  for (const bruta of linhasBody) {
    const linhaSanitizada = sanitizarParaWinAnsi(font, bruta)
    const linhas = quebrarLinha(linhaSanitizada, larguraUtil, font, TAM_FONTE)
    for (const l of linhas) {
      if (y < MARGEM) {
        page = doc.addPage([LARGURA_PAGINA, ALTURA_PAGINA])
        y = ALTURA_PAGINA - MARGEM
      }
      page.drawText(l, { x: MARGEM, y, size: TAM_FONTE, font, color: rgb(0.1, 0.1, 0.1) })
      y -= ENTRELINHA
    }
  }

  const bytes = await doc.save()
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
}

/**
 * Aplica a rubrica (PNG data URL) em todas as páginas do PDF e, na última,
 * escreve as linhas de identificação (nome, CPF, data).
 */
export async function carimbarRubricaEmPdf(
  pdfBytes: ArrayBuffer | Uint8Array,
  rubricaDataUrl: string,
  linhas: string[],
): Promise<Uint8Array> {
  const PDFLib = await obterPDFLib()
  const { PDFDocument, StandardFonts, rgb } = PDFLib
  const doc = await PDFDocument.load(pdfBytes)
  const png = await doc.embedPng(rubricaDataUrl)
  const font = await doc.embedFont(StandardFonts.Helvetica)

  const paginas = doc.getPages()
  const escala = 0.28
  const w = png.width * escala
  const h = png.height * escala

  const linhasSanitizadas = linhas.filter(Boolean).map((l) => sanitizarParaWinAnsi(font, l))

  paginas.forEach((p, i) => {
    p.drawImage(png, {
      x: p.getWidth() - w - 40,
      y: 30,
      width: w,
      height: h,
      opacity: 0.95,
    })
    if (i === paginas.length - 1 && linhasSanitizadas.length) {
      let ty = 30 + h + 10
      for (const linha of linhasSanitizadas) {
        p.drawText(linha, { x: 40, y: ty, size: 7.5, font, color: rgb(0.25, 0.25, 0.25) })
        ty -= 10
      }
    }
  })

  return doc.save()
}

/**
 * Converte bytes em base64 (chunks para não estourar a pilha com spread).
 */
export function bytesParaBase64(bytes: Uint8Array): string {
  let bin = ''
  const CHUNCK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNCK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNCK))
  }
  return btoa(bin)
}
