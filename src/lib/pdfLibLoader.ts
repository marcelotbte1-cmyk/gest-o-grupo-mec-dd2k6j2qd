/**
 * Utilitário para carregar sob demanda bibliotecas de PDF:
 * - PDFLib (pdf-lib 1.17.1) para manipular, fatiar e carimbar PDFs
 * - pdfjsLib (pdf.js 3.11.174) para extrair texto de cada página
 *
 * HISTÓRICO: a 0.0.891 tentou importar 'pdfjs-dist' do npm, mas o pacote não
 * existe nas dependências (package.json é protected/preventAI) e o Rolldown
 * falhou ao resolver 'pdfjs-dist/build/pdf.min.js' — build quebrado.
 * TENTATIVA DE VENDOR (0.0.892): baixar pdf.min.js e pdf.worker.min.js da
 * 3.11.174 e commitá-los em public/pdfjs/ FALHOU — a única via de download
 * disponível nesta sessão (fetch de página) devolve o arquivo TRUNCADO
 * (o conteúdo minificado de ~350 KB corta antes do fim), e um pdf.min.js
 * truncado não pode ser commitado. MOTIVO EXATO registrado aqui.
 *
 * COMPORTAMENTO ATUAL (build verde, sem import npm):
 * 1º tenta os arquivos LOCAIS /pdfjs/pdf.min.js + /pdfjs/pdf.worker.min.js —
 *    bastando copiá-los para public/pdfjs/ (sem npm) para a leitura deixar de
 *    depender de rede externa;
 * 2º (fallback) carrega o pdf.min.js de CDN (cdnjs → unpkg), como na 0.0.890,
 *    com worker de CDN — comportamento anterior preservado.
 * O caminho de erro é CLARO: se nada carregar, obterPdfJs lança
 * 'Leitura de PDF indisponível...' e a importação aborta (sem ficar presa em
 * 'processando'); o LeitorPdfSeguro (pdfLeituraSegura.ts) cobre o resto.
 */

declare global {
  interface Window {
    PDFLib?: any
    pdfjsLib?: any
  }
}

let pdfLibPromise: Promise<any> | null = null
let pdfjsPromise: Promise<any> | null = null

function carregarScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Se script já existe no DOM
    const existente = document.querySelector(`script[src="${src}"]`)
    if (existente) {
      if ((existente as any).dataset.loaded === 'true') {
        resolve()
        return
      }
      existente.addEventListener('load', () => resolve())
      existente.addEventListener('error', (err) => reject(err))
      return
    }

    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => {
      script.dataset.loaded = 'true'
      resolve()
    }
    script.onerror = () => reject(new Error(`Falha ao carregar script: ${src}`))
    document.head.appendChild(script)
  })
}

/**
 * Obtém a instância global do PDFLib (pdf-lib)
 */
export async function obterPDFLib(): Promise<any> {
  if (typeof window === 'undefined') {
    throw new Error('PDFLib só está disponível no ambiente do navegador.')
  }
  if (window.PDFLib) return window.PDFLib

  if (!pdfLibPromise) {
    pdfLibPromise = (async () => {
      // Tentar CDN primário cdnjs, fallback unpkg
      try {
        await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js')
      } catch {
        await carregarScript('https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js')
      }

      if (!window.PDFLib) {
        throw new Error('Biblioteca pdf-lib não encontrada após carregamento.')
      }
      return window.PDFLib
    })().catch((e) => {
      pdfLibPromise = null
      throw e
    })
  }

  return pdfLibPromise
}

/**
 * Obtém a instância do pdf.js (pdfjsLib).
 * 1º LOCAL: /pdfjs/pdf.min.js + /pdfjs/pdf.worker.min.js (copiar para
 * public/pdfjs/ — sem npm, sem CDN; o worker roda de mesma origem).
 * 2º CDN: pdf.min.js + worker de cdnjs, fallback unpkg (0.0.890).
 * Em ambos os casos workerSrc recebe uma URL REAL: workerSrc vazio faz o pdf.js
 * 3.11 tentar carregar uma URL vazia e getPage/getTextContent NUNCA resolvem
 * (era o travamento 'processando' sem erro).
 */
export async function obterPdfJs(): Promise<any> {
  if (typeof window === 'undefined') {
    throw new Error('pdfjsLib só está disponível no ambiente do navegador.')
  }
  if (window.pdfjsLib) return window.pdfjsLib

  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      // 1º caminho: arquivos VENDOR locais em public/pdfjs/
      try {
        await carregarScript('/pdfjs/pdf.min.js')
        if (window.pdfjsLib?.getDocument) {
          // Worker local de mesma origem (os DOIS arquivos devem estar juntos;
          // se o worker faltar, o pdf.js cai no fake worker da própria lib).
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js'
          return window.pdfjsLib
        }
      } catch {
        /* sem vendor local: segue para o CDN */
      }

      // 2º caminho: CDN (comportamento 0.0.890 — cdnjs, fallback unpkg)
      await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js')
      if (!window.pdfjsLib?.getDocument) {
        try {
          await carregarScript('https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js')
        } catch {
          /* cai na verificação abaixo */
        }
      }
      if (!window.pdfjsLib?.getDocument) {
        throw new Error(
          'Leitura de PDF indisponível: falha ao carregar pdf.js (local /pdfjs/ e CDN).',
        )
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
      return window.pdfjsLib
    })().catch((e) => {
      pdfjsPromise = null
      throw e instanceof Error
        ? e
        : new Error(`Leitura de PDF indisponível: falha ao carregar pdf.js (${String(e)}).`)
    })
  }

  return pdfjsPromise
}
