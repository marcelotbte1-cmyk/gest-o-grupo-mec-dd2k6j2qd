import type { DespesaLancamento, DespesaParcela } from '@/types'

/**
 * Condição de pagamento derivada das PARCELAS REAIS (despesas_parcelas), nunca do
 * qtd_parcelas do cabeçalho (que pode estar zerado/defasado — caso NF 453359).
 *
 * - 2+ parcelas → "Parcelado (Nx)", com a periodicidade do cabeçalho quando presente.
 * - 1 ou nenhuma parcela → "À vista (1x)".
 *
 * `parcelas` é a lista já carregada em memória (parcelasAgenda) filtrada para o
 * lançamento — não faz query nova por linha.
 */
export function condicaoPagamentoTexto(
  lanc: DespesaLancamento,
  parcelas: DespesaParcela[] | undefined,
): string {
  const qtd = Math.max(
    parcelas?.length || 0,
    ...((parcelas || []).map((p) => p.total_parcelas) as number[]),
    0,
  )
  if (qtd > 1) {
    const per = lanc.periodicidade || 'mensal'
    return `Parcelado (${qtd}x${per ? ` — ${per}` : ''})`
  }
  return 'À vista (1x)'
}

/**
 * Quantidade de parcelas real do lançamento, para filtros e ordenação: máxima
 * entre a contagem de parcelas reais e o total_parcelas gravado nelas. Cai para
 * o cabeçalho somente quando não há parcelas carregadas.
 */
export function qtdParcelasReais(
  lanc: DespesaLancamento,
  parcelas: DespesaParcela[] | undefined,
): number {
  const qtd = Math.max(
    parcelas?.length || 0,
    ...((parcelas || []).map((p) => p.total_parcelas) as number[]),
    0,
  )
  if (qtd > 0) return qtd
  return lanc.qtd_parcelas || 1
}
