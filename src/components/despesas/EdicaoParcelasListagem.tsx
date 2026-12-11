import { useState } from 'react'
import type { DespesaParcela } from '@/types'
import { formatarDataIsoParaBr as formatarDataBR } from '@/lib/datasBr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface EdicaoParcelasListagemProps {
  parcelas: DespesaParcela[]
  formatBRL: (v: number) => string
  /** Permite editar a DATA DE PAGAMENTO de parcelas Pagas (só a data muda; valor e status são imutáveis). */
  onAlterarDataPagamento?: (parcelaId: string, novaData: string) => Promise<void> | void
}

/**
 * Bloco de detalhamento das parcelas reais (despesas_parcelas) exibido no modal
 * de edição quando o lançamento tem parcelamento. Renderizado mesmo quando o
 * cabeçalho do lançamento está com qtd_parcelas zerado — a fonte da verdade são
 * as parcelas, não o cabeçalho.
 *
 * Regra do usuário (autorização explícita): a data de pagamento de uma parcela
 * Paga é EDITÁVEL — alterá-la reposiciona a linha na Grade Dia a Dia (regime de
 * caixa). Valor, datas de vencimento e status de parcela Paga permanecem imutáveis.
 */
export function EdicaoParcelasListagem({
  parcelas,
  formatBRL,
  onAlterarDataPagamento,
}: EdicaoParcelasListagemProps) {
  const [rascunhosData, setRascunhosData] = useState<Record<string, string>>({})
  const [salvandoDataId, setSalvandoDataId] = useState<string>('')

  if (parcelas.length === 0) return null

  const ordenadas = [...parcelas].sort((a, b) => (a.numero_parcela || 0) - (b.numero_parcela || 0))

  const salvarDataPagamento = async (p: DespesaParcela) => {
    const novaData = (rascunhosData[p.id] || '').trim()
    if (!novaData || !/^\d{4}-\d{2}-\d{2}$/.test(novaData)) return
    if (novaData === (p.data_pagamento || '').slice(0, 10)) {
      setRascunhosData((prev) => ({ ...prev, [p.id]: '' }))
      return
    }
    if (!onAlterarDataPagamento) return
    setSalvandoDataId(p.id)
    try {
      await onAlterarDataPagamento(p.id, novaData)
      setRascunhosData((prev) => ({ ...prev, [p.id]: '' }))
    } finally {
      setSalvandoDataId('')
    }
  }

  return (
    <div className="p-2.5 border border-slate-200 rounded bg-slate-50">
      <p className="text-[11px] font-bold text-slate-900">
        Parcelamento do lançamento ({ordenadas.length}x)
      </p>
      <p className="text-[10px] text-slate-600 mt-0.5">
        Parcelas reais gravadas em despesas_parcelas. Valor e status de parcelas Pagas são
        imutáveis; a data de pagamento pode ser alterada e reposiciona a despesa na Grade Dia a Dia.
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
              const dataPagamentoIso = (p.data_pagamento || '').slice(0, 10)
              const rascunho = rascunhosData[p.id] || ''
              const rascunhoDifere = rascunho !== '' && rascunho !== dataPagamentoIso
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
                    {!paga || !p.data_pagamento ? (
                      '—'
                    ) : onAlterarDataPagamento ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="date"
                          value={rascunho || dataPagamentoIso}
                          onChange={(e) =>
                            setRascunhosData((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="h-6 w-[130px] text-[11px] font-mono bg-white"
                          aria-label={`Alterar data de pagamento da parcela ${p.numero_parcela}`}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!rascunhoDifere || salvandoDataId === p.id}
                          onClick={() => salvarDataPagamento(p)}
                          className="h-6 px-2 text-[10px] font-semibold"
                          aria-label={`Salvar data de pagamento da parcela ${p.numero_parcela}`}
                        >
                          {salvandoDataId === p.id ? '...' : 'Salvar'}
                        </Button>
                      </div>
                    ) : (
                      formatarDataBR(p.data_pagamento)
                    )}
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
