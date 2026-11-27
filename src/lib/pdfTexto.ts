/**
 * Gerador de PDF a partir de texto simples (pdf-lib via CDN) e carimbo de rubrica.
 * Usado pelo pacote de assinatura conjunta de documentos RH.
 */
import { obterPDFLib, obterPdfJs } from './pdfLibLoader'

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
  let indicePagina = 0
  // Âncora da linha de assinatura: última linha do texto com traço (8+ underscores)
  let ancoraAssinatura: { pagina: number; y: number; x1: number; x2: number } | null = null

  for (const bruta of linhasBody) {
    const linhaSanitizada = sanitizarParaWinAnsi(font, bruta)
    const linhas = quebrarLinha(linhaSanitizada, larguraUtil, font, TAM_FONTE)
    for (const l of linhas) {
      if (y < MARGEM) {
        page = doc.addPage([LARGURA_PAGINA, ALTURA_PAGINA])
        y = ALTURA_PAGINA - MARGEM
        indicePagina++
      }
      page.drawText(l, { x: MARGEM, y, size: TAM_FONTE, font, color: rgb(0.1, 0.1, 0.1) })

      // Detecção da linha de assinatura do documento (ex.: "____________________")
      const mAssinatura = l.match(/^([^_]*)(_{8,})\s*$/)
      if (mAssinatura) {
        const larguraLinha = font.widthOfTextAtSize(l, TAM_FONTE)
        const larguraPrefixo = font.widthOfTextAtSize(mAssinatura[1], TAM_FONTE)
        ancoraAssinatura = {
          pagina: indicePagina,
          y,
          x1: MARGEM + larguraPrefixo,
          x2: MARGEM + larguraLinha,
        }
      }

      y -= ENTRELINHA
    }
  }

  // Grava a âncora nos metadados do PDF para o carimbo da rubrica posicioná-la
  // SOBRE a linha de assinatura (lida por carimbarRubricaEmPdf via getKeywords).
  if (ancoraAssinatura) {
    const a = ancoraAssinatura
    try {
      doc.setKeywords([
        `MEC_ASS_LINHA p=${a.pagina} y=${a.y.toFixed(2)} x1=${a.x1.toFixed(2)} x2=${a.x2.toFixed(2)}`,
      ])
    } catch {
      // metadados são best-effort — sem eles o carimbo usa a posição fixa
    }
  }

  const bytes = await doc.save()
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
}

type Retangulo = { x: number; y: number; largura: number; altura: number }

function areaSobreposicao(a: Retangulo, b: Retangulo): number {
  const larguraInter = Math.max(0, Math.min(a.x + a.largura, b.x + b.largura) - Math.max(a.x, b.x))
  const alturaInter = Math.max(0, Math.min(a.y + a.altura, b.y + b.altura) - Math.max(a.y, b.y))
  return larguraInter * alturaInter
}

/**
 * Extrai, por página, os retângulos ocupados por texto do PDF (via pdf.js),
 * para que a rubrica e as linhas de identificação sejam desenhadas em área
 * livre, sem cobrir conteúdo existente do documento (ex.: o nome impresso
 * do colaborador próximo ao rodapé).
 */
async function extrairRetangulosTextoPdf(
  pdfBytes: ArrayBuffer | Uint8Array,
): Promise<Retangulo[][]> {
  const pdfjs = await obterPdfJs()
  // pdf.js transfere/detacha o buffer passado — trabalha sempre sobre uma cópia
  const copia = new Uint8Array(
    pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes),
  ).slice()
  const carregado = await pdfjs.getDocument({ data: copia }).promise
  const saida: Retangulo[][] = []
  try {
    for (let i = 1; i <= carregado.numPages; i++) {
      const page = await carregado.getPage(i)
      const viewport = page.getViewport({ scale: 1 })
      const conteudo = await page.getTextContent()
      const rets: Retangulo[] = []
      for (const item of conteudo.items as any[]) {
        if (!item || !item.str || !item.str.trim()) continue
        const tx = pdfjs.Util.transform(viewport.transform, item.transform)
        const alturaFonte = Math.max(6, Math.hypot(tx[2], tx[3]) || item.height || 10)
        const largura = item.width || alturaFonte * 0.6 * item.str.length
        // tx[5] é a linha de base medida a partir do TOPO (viewport scale 1)
        const yBase = viewport.height - tx[5]
        rets.push({
          x: tx[4] - 2,
          y: yBase - alturaFonte - 2,
          largura: largura + 4,
          altura: alturaFonte + 4,
        })
      }
      saida.push(rets)
      page.cleanup()
    }
  } finally {
    try {
      await carregado.destroy()
    } catch {
      // best-effort
    }
  }
  return saida
}

/**
 * Procura posição livre (sem sobrepor nenhum retângulo de texto) para uma caixa
 * de largura x altura na página. Varre a faixa do rodapé de baixo para cima;
 * se nenhum ponto estiver totalmente livre, devolve o de menor sobreposição.
 * `ordemX` define a preferência horizontal (rubrica à direita, bloco à esquerda).
 */
function encontrarPosicaoLivre(
  rets: Retangulo[],
  largura: number,
  altura: number,
  larguraPagina: number,
  alturaPagina: number,
  ordemX: 'direita' | 'esquerda' = 'direita',
): { x: number; y: number; sobreposicao: number } {
  const margemX = 30
  const margemY = 16
  const xsPreferidos =
    ordemX === 'direita'
      ? [larguraPagina - largura - margemX, margemX, (larguraPagina - largura) / 2]
      : [margemX, larguraPagina - largura - margemX, (larguraPagina - largura) / 2]
  const xs = xsPreferidos.filter((x) => x >= 0 && x + largura <= larguraPagina + 1)
  let melhor: { x: number; y: number; sobreposicao: number } | null = null
  for (const x of xs) {
    for (let y = margemY; y + altura <= alturaPagina - margemY + 1; y += 10) {
      const caixa: Retangulo = { x, y, largura, altura }
      let sobre = 0
      for (const r of rets) {
        sobre += areaSobreposicao(caixa, r)
        if (sobre > 0 && melhor && sobre >= melhor.sobreposicao) break
      }
      if (sobre === 0) return { x, y, sobreposicao: 0 }
      if (!melhor || sobre < melhor.sobreposicao) melhor = { x, y, sobreposicao: sobre }
    }
  }
  return (
    melhor || { x: Math.max(0, larguraPagina - largura - margemX), y: margemY, sobreposicao: 0 }
  )
}

/**
 * Aplica a rubrica (PNG data URL) em todas as páginas do PDF.
 * - PDF gerado pelo sistema (âncora MEC_ASS_LINHA nos metadados): a rubrica é
 *   desenhada SOBRE a linha de assinatura, junto ao nome/CPF — comportamento
 *   preservado.
 * - PDF sem âncora (modelos uploadados pelo RH): a posição é detectada por
 *   área livre — a rubrica e as linhas de identificação (nome, CPF, data/hora)
 *   são desenhadas sem sobrepor texto existente do documento, reduzindo a
 *   rubrica se necessário; sem texto mapeado, cai na área fixa do rodapé.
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

  // Âncora da linha de assinatura gravada por gerarPdfDeTexto
  let ancora: { pagina: number; y: number; x1: number; x2: number } | null = null
  try {
    const kw = doc.getKeywords() || ''
    const m = kw.match(/MEC_ASS_LINHA p=(\d+) y=([\d.]+) x1=([\d.]+) x2=([\d.]+)/)
    if (m) {
      ancora = {
        pagina: parseInt(m[1], 10),
        y: parseFloat(m[2]),
        x1: parseFloat(m[3]),
        x2: parseFloat(m[4]),
      }
    }
  } catch {
    ancora = null
  }

  // Âncora válida somente se a página indicada existir no PDF carregado
  const ancoraValida =
    ancora && ancora.pagina >= 0 && ancora.pagina < paginas.length ? ancora : null

  // Mapa de texto por página (só é necessário quando NÃO há âncora).
  // Se a extração falhar (CDN indisponível, PDF corrompido), cai no comportamento
  // antigo de posição fixa.
  let retangulosPorPagina: Retangulo[][] | null = null
  if (!ancoraValida) {
    try {
      retangulosPorPagina = await extrairRetangulosTextoPdf(pdfBytes)
    } catch {
      retangulosPorPagina = null
    }
  }

  paginas.forEach((p, i) => {
    // Rubrica sobre a linha de assinatura do documento (na página onde ela está)
    if (ancoraValida && i === ancoraValida.pagina) {
      const xAlvo = Math.max(
        ancoraValida.x1 + 10,
        Math.min(ancoraValida.x2 - 20, ancoraValida.x1 + 10),
      )
      p.drawImage(png, {
        x: xAlvo,
        y: ancoraValida.y + 4,
        width: w,
        height: h,
        opacity: 0.95,
      })
      return
    }

    // Sem âncora: procura área livre para a rubrica, tentando a escala cheia e
    // reduzindo (0.28 → 0.13) até não cobrir texto existente da página.
    const rets = (retangulosPorPagina && retangulosPorPagina[i]) || []
    const larguraPagina = p.getWidth()
    const alturaPagina = p.getHeight()
    let escolha: { x: number; y: number; escala: number; sobreposicao: number } | null = null
    for (const escalaTentativa of [0.28, 0.22, 0.17, 0.13]) {
      const wT = png.width * escalaTentativa
      const hT = png.height * escalaTentativa
      const pos = encontrarPosicaoLivre(rets, wT, hT, larguraPagina, alturaPagina, 'direita')
      if (!escolha || pos.sobreposicao < escolha.sobreposicao) {
        escolha = { ...pos, escala: escalaTentativa }
      }
      if (escolha.sobreposicao === 0) break
    }
    const escolhaFinal = escolha || { x: larguraPagina - w - 40, y: 30, escala, sobreposicao: 0 }
    const wFinal = png.width * escolhaFinal.escala
    const hFinal = png.height * escolhaFinal.escala
    p.drawImage(png, {
      x: escolhaFinal.x,
      y: escolhaFinal.y,
      width: wFinal,
      height: hFinal,
      opacity: 0.95,
    })
    // A rubrica passa a ocupar a área — o bloco de identificação não pode cobri-la
    rets.push({ x: escolhaFinal.x, y: escolhaFinal.y, largura: wFinal, altura: hFinal })

    // Última página sem linha detectada: linhas de identificação em área livre
    if (i === paginas.length - 1 && linhasSanitizadas.length) {
      const TAM = 7.5
      const PASSO = 10
      const larguraBloco = Math.min(
        Math.max(...linhasSanitizadas.map((l) => font.widthOfTextAtSize(l, TAM))),
        larguraPagina - 60,
      )
      const alturaBloco = linhasSanitizadas.length * PASSO
      const posBloco = encontrarPosicaoLivre(
        rets,
        larguraBloco,
        alturaBloco,
        larguraPagina,
        alturaPagina,
        'esquerda',
      )
      let ty = posBloco.y + alturaBloco - TAM
      for (const linha of linhasSanitizadas) {
        p.drawText(linha, { x: posBloco.x, y: ty, size: TAM, font, color: rgb(0.25, 0.25, 0.25) })
        ty -= PASSO
      }
    }
  })

  // Identificação (nome, CPF, data) logo abaixo da linha de assinatura —
  // junto ao nome/CPF do funcionário, onde a rubrica foi ancorada.
  if (ancoraValida && linhasSanitizadas.length) {
    const p = paginas[ancoraValida.pagina]
    let ty = ancoraValida.y - 12
    for (const linha of linhasSanitizadas) {
      p.drawText(linha, {
        x: ancoraValida.x1,
        y: ty,
        size: 8,
        font,
        color: rgb(0.25, 0.25, 0.25),
      })
      ty -= 10
    }
  }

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
