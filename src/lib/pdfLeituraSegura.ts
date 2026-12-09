// Helpers compartilhados de leitura SEGURA de PDF (tela /salarios e modal RH):
// o worker do pdf.js pode morrer e getPage/getTextContent ficam NUNCA resolvem
// — sem timeout, 65 páginas esperariam 15s cada (~16 min de 'processando').
// Tudo aqui é puro (não importa pdf.js): os testes mockam quem fornece o PDF.

// Tempo máximo de leitura de UMA página.
export const TIMEOUT_PADRAO_PAGINA_MS = 15000
// Tempo máximo de abertura do documento (getDocument().promise).
export const TIMEOUT_ABERTURA_MS = 30000
// Timeouts consecutivos antes de abortar com erro claro (worker morto).
export const LIMITE_TIMEOUTS_CONSECUTIVOS = 5

/** Leitura de uma página que não resolveu/rejeitou no tempo dado. */
export class ErroTimeoutPagina extends Error {
  constructor(ms: number) {
    super(`Leitura da página excedeu ${ms}ms`)
    this.name = 'ErroTimeoutPagina'
  }
}

/** Worker do PDF indisponível: aborta a importação em vez de varrer o resto. */
export class ErroWorkerPdf extends Error {
  constructor(mensagem: string) {
    super(mensagem)
    this.name = 'ErroWorkerPdf'
  }
}

// Promise.race com timer: se a promessa não resolver/rejeitar em ms, rejeita.
export function comTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new ErroTimeoutPagina(ms)), ms)
    p.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

// Cede a thread entre páginas: a UI não congela e o progresso aparece.
export function cederThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** Destrói o documento pdf.js (libera o worker morto). Best-effort. */
export async function destruirPdf(pdf: any): Promise<void> {
  try {
    await pdf?.destroy?.()
  } catch {
    /* documento já morto: segue */
  }
}
