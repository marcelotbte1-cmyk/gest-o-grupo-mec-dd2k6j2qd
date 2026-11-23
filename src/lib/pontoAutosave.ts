import type { PontoLancamentoDiario } from '@/types'

/**
 * Autosave da folha de ponto — utilitários de debounce/coalescing e retry 429.
 *
 * Contexto: com a folha aberta em várias máquinas ao mesmo tempo, o autosave
 * antigo gravava TODOS os registros da grade a cada disparo e estourava o rate
 * limit do PocketBase (429 Too Many Requests), recusando gravações sem feedback
 * ("preenchi e não salvou"). Aqui ficam:
 * - a detecção de registros REALMENTE alterados desde a última gravação
 *   (coalescing por registro: muitas digitações viram um único update);
 * - o retry automático com backoff (1s, 3s, 8s) quando o servidor responde 429.
 */

/** Campos que disparam gravação do registro (os derivados são recalculados deles). */
const CAMPOS_COMPARAVEIS: (keyof PontoLancamentoDiario)[] = [
  'tipo_dia',
  'tipo_atestado',
  'atestado_dias',
  'atestado_referencia',
  'horas_justificadas_minutos',
  'horas_compensar_minutos',
  'eh_feriado',
  'nome_feriado',
  'eh_folga',
  'entrada',
  'intervalo1_saida',
  'intervalo1_retorno',
  'intervalo2_saida',
  'intervalo2_retorno',
  'saida',
]

const igual = (a: unknown, b: unknown) => {
  const va = a === undefined || a === null ? '' : a
  const vb = b === undefined || b === null ? '' : b
  return va === vb
}

/**
 * Ids dos lançamentos cujo conteúdo difere do snapshot da última gravação
 * bem-sucedida. Registros sem id (ainda não criados) são ignorados — o fluxo
 * atual sempre cria a grade completa ao abrir a folha.
 */
export function idsLancamentosAlterados(
  atuais: PontoLancamentoDiario[],
  base: PontoLancamentoDiario[],
): string[] {
  const mapaBase = new Map<string, PontoLancamentoDiario>()
  for (const b of base) {
    if (b?.id) mapaBase.set(b.id, b)
  }
  const ids: string[] = []
  for (const item of atuais) {
    if (!item?.id) continue
    const ref = mapaBase.get(item.id)
    if (!ref) {
      ids.push(item.id)
      continue
    }
    const mudou = CAMPOS_COMPARAVEIS.some((campo) => !igual(item[campo], ref[campo]))
    if (mudou) ids.push(item.id)
  }
  return ids
}

/** Atrasos entre tentativas quando o servidor recusa com 429 (rate limit). */
export const ATRASOS_RETRY_429_MS = [1000, 3000, 8000]

export function ehErro429(erro: unknown): boolean {
  const e = erro as any
  const status = Number(e?.status || e?.response?.status || 0)
  if (status === 429) return true
  return /\b429\b|too many requests/i.test(String(e?.message || e?.response?.message || ''))
}

export function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Executa a operação repetindo em 1s, 3s e 8s enquanto o erro for 429.
 * Outros erros (400 Dia trancado, validações CLT, rede fora etc.) NÃO são
 * retentados — sobem imediatamente para o tratamento existente.
 */
export async function comRetry429<T>(
  fn: () => Promise<T>,
  aoRetentar?: (tentativa: number) => void,
): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await fn()
    } catch (erro) {
      if (tentativa >= ATRASOS_RETRY_429_MS.length || !ehErro429(erro)) throw erro
      aoRetentar?.(tentativa + 1)
      await esperar(ATRASOS_RETRY_429_MS[tentativa])
    }
  }
}
