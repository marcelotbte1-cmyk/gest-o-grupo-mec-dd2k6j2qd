/**
 * Destino de auditoria com rateio fixo (Cartão da Empresa, PIX Fornecedor e
 * Fornecedor). Só o Financeiro/Admin escolhe o destino; sem destino, vale o
 * comportamento atual (lojas marcadas em partes iguais / loja atuante).
 *
 * Regra fixa:
 * - CANAIS: 100% do valor na Loja 02.
 * - COZINHA: 70% na Loja 06 e 30% na Loja 11 (ajuste de centavos na última parte).
 */
import pb from '@/lib/pocketbase/client'

export type DestinoAuditoria = 'CANAIS' | 'COZINHA'

export const DESTINOS_AUDITORIA: readonly DestinoAuditoria[] = ['CANAIS', 'COZINHA'] as const

export const LABELS_DESTINO_AUDITORIA: Record<DestinoAuditoria, string> = {
  CANAIS: 'CANAIS',
  COZINHA: 'COZINHA',
}

export const ROTULO_DESTINO_AUDITORIA: Record<DestinoAuditoria, string> = {
  CANAIS: 'CANAIS — 100% na Loja 02',
  COZINHA: 'COZINHA — 70% na Loja 06 e 30% na Loja 11',
}

const PARTES_DESTINO: Record<DestinoAuditoria, Array<{ codigo: string; percentual: number }>> = {
  CANAIS: [{ codigo: 'Loja 02', percentual: 100 }],
  COZINHA: [
    { codigo: 'Loja 06', percentual: 70 },
    { codigo: 'Loja 11', percentual: 30 },
  ],
}

export interface LojaDestino {
  id: string
  codigo?: string
}

export interface ParteDestino {
  lojaId: string
  codigo: string
  percentual: number
  valor: number
}

/** Normaliza o valor gravado: só CANAIS/COZINHA são destinos válidos; o resto é null. */
export function normalizarDestinoAuditoria(valor: unknown): DestinoAuditoria | null {
  return valor === 'CANAIS' || valor === 'COZINHA' ? valor : null
}

/**
 * Rateio fixo do destino em centavos. A última parte recebe o ajuste de centavos.
 * Lança erro se alguma loja do destino não estiver cadastrada.
 */
export function calcularRateioDestino(
  valor: number,
  destino: DestinoAuditoria,
  lojas: LojaDestino[],
): ParteDestino[] {
  const partes = PARTES_DESTINO[destino]
  const totalCentavos = Math.round((Number(valor) || 0) * 100)
  const resultado: ParteDestino[] = []
  let restante = totalCentavos
  partes.forEach((p, i) => {
    const loja = lojas.find((l) => l.codigo === p.codigo)
    if (!loja) throw new Error(`Loja ${p.codigo} não cadastrada (destino ${destino})`)
    const centavos =
      i === partes.length - 1 ? restante : Math.round((totalCentavos * p.percentual) / 100)
    restante -= centavos
    resultado.push({
      lojaId: loja.id,
      codigo: p.codigo,
      percentual: p.percentual,
      valor: centavos / 100,
    })
  })
  return resultado
}

/** Lojas cadastradas (id + código) usadas para resolver o destino. */
export async function carregarLojasDestino(): Promise<LojaDestino[]> {
  try {
    return await pb.collection('lojas').getFullList<LojaDestino>({ sort: 'codigo' })
  } catch {
    return []
  }
}
