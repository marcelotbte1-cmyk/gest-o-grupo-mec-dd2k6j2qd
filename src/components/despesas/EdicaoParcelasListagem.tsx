import type { DespesaParcela } from '@/types'
import { formatarDataIsoParaBr as formatarDataBR } from '@/lib/datasBr'

interface EdicaoParcelasListagemProps {
  parcelas: DespesaParcela[]
  formatBRL: (v: number) => string
}

/**
 * Bloco de detalhamento das parcelas reais (despesas_parcelas) exibido no modal
 * de edição quando o lançamento tem parcelamento. Renderizado mesmo quando o
 * cabeçalho do lançamento está com qtd_parcelas zerado — a fonte da verdade são
 * as parcelas, não o cabeçalho.
 */
export function EdicaoParcelasListagem({ parcelas, formatBRL }: EdicaoParcelasListagemProps) {
  if (parcelas.length === 0) return null

  const ordenadas = [...parcelas].sort((a, b) => (a.numero_parcela || 0) - (b.numero_parcela || 0))

  return (
    <div className="p-2.5 border border-slate-200 rounded bg-slate-50">
      <p className="text-[11px] font-bold text-slate-900">
        Parcelamento do lançamento ({ordenadas.length}x)
      </p>
      <p className="text-[10px] text-slate-600 mt-0.5">
        Parcelas reais gravadas em despesas_parcelas. Valores, datas e status de parcelas Pagas são
        imutáveis.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="border-b border-slate-300 text-slate-700">
              <th className="text-left py-1 pr-2 font-semibold">Parcela</th>
              <th className="text-left py-1 pr-2 font-semibold">Vencimento</th>
              <th className="text-right py-1 pr-2 font-semibold">Valor</th>
              <th className="text-left py-1 pr-2 font-semibold">Status</th>
              <th className="text-left py-1 font-semibold">Data de Pagamento</th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((p) => {
              const paga = p.status === 'Paga'
              return (
                <tr key={p.id} className="border-b border-slate-200 last:border-0">
                  <td className="py-1 pr-2 font-mono">
                    {p.numero_parcela}/{p.total_parcelas || ordenadas.length}
                  </td>
                  <td className="py-1 pr-2">{formatarDataBR(p.data_vencimento)}</td>
                  <td className="py-1 pr-2 text-right font-mono">{formatBRL(p.valor || 0)}</td>
                  <td
                    className={`py-1 pr-2 font-semibold ${paga ? 'text-emerald-700' : 'text-slate-700'}`}
                  >
                    {p.status || 'Pendente'}
                  </td>
                  <td className="py-1">
                    {paga && p.data_pagamento ? formatarDataBR(p.data_pagamento) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
