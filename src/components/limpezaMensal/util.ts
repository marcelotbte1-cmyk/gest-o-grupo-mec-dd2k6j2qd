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

export type CicloItemLimpeza = 'Comprado' | 'Não comprado' | 'Entregue' | 'Faltante'

/**
 * Ciclo do item no mês, consolidado entre as lojas (precedência Faltante > Entregue
 * > marcação explícita do comprador):
 * - Faltante: qualquer loja marcou faltante
 * - Entregue: todas as lojas marcaram entregue
 * - Comprado: TODAS as ocorrências do item foram marcadas explicitamente como compradas
 * - Não comprado: enviado, mas a compra ainda não foi confirmada pelo comprador
 *
 * Enviado NÃO é comprado: a compra real acontece na 1ª semana do mês seguinte.
 * Item sem o campo novo (ou sem dados) é tratado como Não comprado — nada é
 * marcado em massa automaticamente.
 */
export function cicloDoItem(
  itens: LimpezaPedidoItem[],
  compradoDe?: (item: LimpezaPedidoItem) => boolean | undefined,
): CicloItemLimpeza {
  if (itens.length === 0) return 'Não comprado'
  const situacoes = itens.map((i) => i.situacao)
  if (situacoes.includes('Faltante')) return 'Faltante'
  if (situacoes.length > 0 && situacoes.every((s) => s === 'Entregue')) return 'Entregue'
  const valorComprado = (i: LimpezaPedidoItem) =>
    compradoDe ? compradoDe(i) === true : i.comprado === true
  const todosComprados = itens.every(valorComprado)
  return todosComprados ? 'Comprado' : 'Não comprado'
}
