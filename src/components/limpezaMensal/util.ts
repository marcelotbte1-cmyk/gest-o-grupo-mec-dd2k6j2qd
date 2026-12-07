import { LimpezaPedidoItem } from '@/services/limpezaMensalPedidosService'

// O campo lojas_codigos é gravado como JSON pela service; no retorno do PocketBase
// pode chegar como array ou como string — normaliza para string[].
export function lojasDeItem(item: { lojas_codigos?: unknown }): string[] {
  const bruto = item.lojas_codigos
  if (Array.isArray(bruto)) return bruto.map(String)
  if (typeof bruto === 'string' && bruto.trim()) {
    try {
      const parsed = JSON.parse(bruto)
      if (Array.isArray(parsed)) return parsed.map(String)
    } catch {
      return []
    }
  }
  return []
}

export type CicloItemLimpeza = 'Comprado' | 'Entregue' | 'Faltante'

/**
 * Ciclo do item no mês, consolidado entre as lojas:
 * - Faltante: qualquer loja marcou faltante
 * - Entregue: todas as lojas marcaram entregue
 * - Comprado: pedido enviado, aguardando entrega (pendente)
 *
 * A grade do gestor só recebe itens de pedidos Enviado/Concluído
 * (listarTodosItensDaCompetenciaLimpeza), então 'Comprado' só existe
 * após o envio — item vazio ou sem dados não é tratado como Comprado.
 */
export function cicloDoItem(itens: LimpezaPedidoItem[]): CicloItemLimpeza {
  if (itens.length === 0) return 'Comprado'
  const situacoes = itens.map((i) => i.situacao)
  if (situacoes.includes('Faltante')) return 'Faltante'
  if (situacoes.length > 0 && situacoes.every((s) => s === 'Entregue')) return 'Entregue'
  return 'Comprado'
}
