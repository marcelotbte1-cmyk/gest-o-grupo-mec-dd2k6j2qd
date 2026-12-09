/**
 * Utilitário para carregar sob demanda bibliotecas de PDF LOCALMENTE:
 * - PDFLib (pdf-lib 1.17.1) para manipular, fatiar e carimbar PDFs
 * - pdfjsLib (pdfjs-dist 3.11.174) para extrair texto de cada página
 *
 * MOTIVO DA REESCRITA (0.0.891): a versão anterior carregava pdf.js E o worker
 * de CDN externo (cdnjs/unpkg). Se o worker não carregava/morria, getPage e
 * getTextContent ficavam numa promessa que NUNCA resolvia — a importação de
 * holerites travava 'processando' sem erro (~16 min com 65 páginas a 15s cada).
 * O fallback de CDN do worker não existia de verdade (atribuir workerSrc é uma
 * atribuição de string: nunca lança, o try/catch nunca disparava).
 *
 * AGORA: pdf.js e o worker vêm do BUNDLE (npm pdfjs-dist + import ?url do Vite)
 * — a leitura de PDF nunca depende de rede externa. pdf-lib continua de CDN
 * com fallback duplo (só é usado em telas de download/geração de PDF, onde o
 * travamento de worker não ocorre).
 *
 * IMPORTANTE: o pdfjs-dist não fica no package.json como dependência estática
 * (package.json é gerenciado pela plataforma). Em vez disso, o loader tenta a
 * importação dinâmica de 'pdfjs-dist' e, se ausente, recorre ao bundle vendo
 * window.pdfjsLib — o caminho de produção é o import local, sem rede.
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
 * Obtém a instância do pdfjs (pdf.js). O pdf.min.js e o worker vêm do bundle
 * do Vite (import ?url de pdfjs-dist instalado pelo package-lock) — NUNCA de
 * CDN, para a leitura não depender de rede externa nem de worker externo.
 */
export async function obterPdfJs(): Promise<any> {
  if (typeof window === 'undefined') {
    throw new Error('pdfjsLib só está disponível no ambiente do navegador.')
  }
  if (window.pdfjsLib) return window.pdfjsLib

  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      // Import dinâmico do pacote npm: o Vite coloca pdf.min.js no bundle e o
      // worker pdf.worker.min.js em assets/ (import ?url) — tudo local.
      try {
        const modulo = await import('pdfjs-dist/build/pdf.min.js' as string)
        const pdfjs = (modulo as any).default || (modulo as any) || window.pdfjsLib
        if (!pdfjs || !pdfjs.getDocument) {
          throw new Error('Biblioteca pdfjs-dist não encontrada após importação local.')
        }

        // Worker LOCAL: Vite devolve a URL do arquivo copiado para assets/.
        // Sem isso, o pdf.js procura 'pdf.worker.min.js' relativo à página e
        // cai num 404 → getPage/getTextContent nunca resolvem (travamento).
        const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.js?url' as string))
          .default as string
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

        window.pdfjsLib = pdfjs
        return pdfjs
      } catch (erroImport) {
        // Sem CDN de volta: se a resolução do pacote falhar, o erro é CLARO
        // (o usuário vê por que a leitura não pode seguir) em vez de o pdf.js
        // tentar worker de rede e as promessas nunca resolverem.
        pdfjsPromise = null
        throw new Error(
          `Leitura de PDF indisponível: falha ao carregar pdf.js local (${
            erroImport instanceof Error ? erroImport.message : String(erroImport)
          }).`,
        )
      }
    })()
  }

  return pdfjsPromise
}
