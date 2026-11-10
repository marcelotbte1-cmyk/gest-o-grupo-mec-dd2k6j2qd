/**
 * Fila de exclusão com controle de concorrência e retry para HTTP 429 (Too Many Requests).
 *
 * Motivação: exclusões em rajada (zeramento de fornecedores do Cartão da Empresa,
 * exclusão forçada de fornecedor com dezenas de lançamentos vinculados etc.) disparam
 * dezenas de DELETE seguidos e o backend recusa com 429, interrompendo a operação no meio.
 *
 * Estratégia:
 * - Exclui em pequenos lotes (concurrency padrão: 3 por vez)
 * - Pausa entre lotes (delayMs padrão: 200ms)
 * - Helper de retry com backoff para 429 (3 tentativas: 500ms / 1s / 2s)
 */

const RETRY_429_TENTATIVAS = 3
const RETRY_429_ESPERAS_MS = [500, 1000, 2000]

export interface ResultadoExclusaoItem<T> {
  item: T
  sucesso: boolean
  /** HTTP 404: o registro já não existia (tratado como sucesso idempotente por padrão) */
  naoExistia?: boolean
  erro?: string
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function extrairStatus(err: any): number | undefined {
  return err?.status ?? err?.response?.status ?? undefined
}

function mensagemErro(err: any): string {
  return err?.message || String(err || 'Erro desconhecido')
}

/**
 * Executa uma operação (ex.: DELETE) com retry em caso de 429 Too Many Requests.
 * Outros erros (400, 403, 404...) são propagados imediatamente.
 */
export async function comRetry429<T>(operacao: () => Promise<T>): Promise<T> {
  let ultimoErro: any
  for (let tentativa = 0; tentativa <= RETRY_429_TENTATIVAS; tentativa++) {
    try {
      return await operacao()
    } catch (err: any) {
      ultimoErro = err
      const status = extrairStatus(err)
      if (status !== 429 || tentativa >= RETRY_429_TENTATIVAS) {
        throw err
      }
      await esperar(RETRY_429_ESPERAS_MS[Math.min(tentativa, RETRY_429_ESPERAS_MS.length - 1)])
    }
  }
  throw ultimoErro
}

export interface OpcoesFilaExclusao {
  /** Quantas exclusões rodam em paralelo dentro de cada lote (padrão: 3) */
  concurrency?: number
  /** Pausa entre lotes, em ms (padrão: 200) */
  delayMs?: number
  /**
   * Chamado após cada item concluído (sucesso ou falha definitiva) —
   * usado para atualizar progresso na UI.
   */
  onProgresso?: (concluidos: number, total: number, falhas: number) => void
  /** Sinal para cancelar o processamento dos itens restantes */
  shouldCancel?: () => boolean
}

/**
 * Processa exclusões em fila com controle de concorrência:
 * - lotes de `concurrency` itens em paralelo
 * - pausa de `delayMs` entre lotes
 * - retry com backoff para 429 em cada exclusão
 * - 404 é tratado como sucesso idempotente (registro já não existia)
 *
 * Nunca lança: retorna o resultado item a item para a UI montar o resumo
 * (excluídos, falhas remanescentes) sem interromper o fluxo.
 */
export async function executarFilaExclusoes<T>(
  itens: T[],
  excluir: (item: T) => Promise<unknown>,
  opts?: OpcoesFilaExclusao,
): Promise<ResultadoExclusaoItem<T>[]> {
  const concurrency = Math.max(1, opts?.concurrency ?? 3)
  const delayMs = Math.max(0, opts?.delayMs ?? 200)
  const resultados: ResultadoExclusaoItem<T>[] = []
  let concluidos = 0

  for (let i = 0; i < itens.length; i += concurrency) {
    if (opts?.shouldCancel?.()) break

    const lote = itens.slice(i, i + concurrency)
    const resultadosLote = await Promise.all(
      lote.map(async (item): Promise<ResultadoExclusaoItem<T>> => {
        try {
          await comRetry429(() => excluir(item))
          return { item, sucesso: true }
        } catch (err: any) {
          if (extrairStatus(err) === 404) {
            return { item, sucesso: true, naoExistia: true }
          }
          return { item, sucesso: false, erro: mensagemErro(err) }
        }
      }),
    )

    resultados.push(...resultadosLote)
    concluidos += resultadosLote.length
    const falhas = resultados.filter((r) => !r.sucesso).length
    opts?.onProgresso?.(concluidos, itens.length, falhas)

    if (i + concurrency < itens.length && delayMs > 0) {
      await esperar(delayMs)
    }
  }

  return resultados
}

/**
 * Formata o resumo final de uma exclusão em lote (texto linear, sem badges),
 * destacando falhas remanescentes com sugestão de repetir.
 */
export function resumoExclusaoEmLote(
  resultados: ResultadoExclusaoItem<any>[],
  labels: { unidade: string; total?: number },
): string {
  const total = labels.total ?? resultados.length
  const ok = resultados.filter((r) => r.sucesso).length
  const falhas = resultados.filter((r) => !r.sucesso)

  let texto = `${ok} de ${total} ${labels.unidade} excluído(s) com sucesso.`
  if (falhas.length > 0) {
    texto += ` ATENÇÃO: ${falhas.length} ${labels.unidade} não puderam ser excluído(s) (${falhas[0].erro || 'erro desconhecido'}). Tente repetir a operação em alguns instantes.`
  }
  return texto
}
