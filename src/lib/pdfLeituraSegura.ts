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

// Mensagem de aborto exibida no toast quando o worker falha repetidamente.
export const MENSAGEM_WORKER_FALHOU = 'leitura do PDF indisponível — worker falhou'

// Reabre o documento SEM worker (main thread): getDocument com disableWorker e
// cópia FRESCA do buffer (o ArrayBuffer fica destacado após a 1ª leitura).
export function abrirSemWorker(pdfjs: any, buffer: ArrayBuffer, timeoutMs: number): Promise<any> {
  return comTimeout(
    pdfjs.getDocument({
      data: buffer.slice(0),
      disableWorker: true,
      isEvalSupported: false,
    }).promise,
    timeoutMs,
  )
}

/**
 * Leitor de páginas com RECUPERAÇÃO (tela /salarios e modal RH usam o mesmo):
 * página que estoura o tempo DESTRÓI o documento, reabre SEM worker e repete a
 * página UMA vez; ao atingir `limiteTimeouts` (padrão 5) timeouts CONSECUTIVOS
 * lança ErroWorkerPdf — a importação aborta com erro claro em vez de deixar as
 * 65 páginas esperarem o timeout cada com o mesmo pdf morto (~16 min parados).
 * Página lida com sucesso zera o contador de timeouts consecutivos.
 */
export class LeitorPdfSeguro {
  private pdfAtual: any
  private timeoutsConsecutivos = 0

  constructor(
    pdfInicial: any,
    private readonly reabrirSemWorker: () => Promise<any>,
    private readonly destruir: (pdf: any) => Promise<void> = destruirPdf,
    private readonly limiteTimeouts: number = LIMITE_TIMEOUTS_CONSECUTIVOS,
  ) {
    this.pdfAtual = pdfInicial
  }

  get documento(): any {
    return this.pdfAtual
  }

  // `ler` faz a leitura da página (com o próprio comTimeout) e pode lançar
  // ErroTimeoutPagina. Timeout vira recuperação; os demais erros sobem direto.
  async ler<T>(pagina: number, ler: (pdf: any, pagina: number) => Promise<T>): Promise<T> {
    try {
      const resultado = await ler(this.pdfAtual, pagina)
      this.timeoutsConsecutivos = 0
      return resultado
    } catch (erro) {
      if (!(erro instanceof ErroTimeoutPagina)) throw erro
      this.timeoutsConsecutivos++
      await this.destruir(this.pdfAtual)
      if (this.timeoutsConsecutivos >= this.limiteTimeouts) {
        throw new ErroWorkerPdf(MENSAGEM_WORKER_FALHOU)
      }
      try {
        this.pdfAtual = await this.reabrirSemWorker()
      } catch {
        throw new ErroWorkerPdf(MENSAGEM_WORKER_FALHOU)
      }
      try {
        const resultado = await ler(this.pdfAtual, pagina)
        this.timeoutsConsecutivos = 0
        return resultado
      } catch (erroRepeticao) {
        if (erroRepeticao instanceof ErroTimeoutPagina) {
          this.timeoutsConsecutivos++
          if (this.timeoutsConsecutivos >= this.limiteTimeouts) {
            throw new ErroWorkerPdf(MENSAGEM_WORKER_FALHOU)
          }
        }
        throw erroRepeticao
      }
    }
  }
}
