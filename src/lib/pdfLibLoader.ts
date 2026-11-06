/**
 * Utilitário para carregar sob demanda bibliotecas de PDF no navegador via CDN seguro:
 * - PDFLib (pdf-lib 1.17.1) para manipular, fatiar e carimbar PDFs
 * - pdfjsLib (pdfjs-dist 3.11.174) para extrair texto de cada página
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
    script.crossOrigin = 'anonymous'
    script.onload = () => {
      script.dataset.loaded = 'true'
      resolve()
    }
    script.onerror = (err) => reject(new Error(`Falha ao carregar script externo: ${src} (${err})`))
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
    })()
  }

  return pdfLibPromise
}

/**
 * Obtém a instância global do pdfjsLib
 */
export async function obterPdfJs(): Promise<any> {
  if (typeof window === 'undefined') {
    throw new Error('pdfjsLib só está disponível no ambiente do navegador.')
  }
  if (window.pdfjsLib) return window.pdfjsLib

  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const versao = '3.11.174'
      try {
        await carregarScript(`https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${versao}/pdf.min.js`)
      } catch {
        await carregarScript(`https://unpkg.com/pdfjs-dist@${versao}/build/pdf.min.js`)
      }

      if (!window.pdfjsLib) {
        throw new Error('Biblioteca pdfjs-dist não encontrada após carregamento.')
      }

      // Configurar worker do pdf.js
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${versao}/pdf.worker.min.js`
      } catch {
        // Se falhar o cdnjs worker, usa unpkg
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${versao}/build/pdf.worker.min.js`
      }

      return window.pdfjsLib
    })()
  }

  return pdfjsPromise
}
