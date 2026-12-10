import React from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { PeriodicidadeParcelamento, PreviewParcelaItem } from '@/types'

export interface SecaoParcelamentoLancamentoProps {
  valorTotal: number
  qtdParcelas: number
  setQtdParcelas: (n: number) => void
  dataPrimeiroVencimento: string
  setDataPrimeiroVencimento: (d: string) => void
  periodicidade: PeriodicidadeParcelamento
  setPeriodicidade: (p: PeriodicidadeParcelamento) => void
  intervaloDias: number
  setIntervaloDias: (d: number) => void
  parcelasPreview: PreviewParcelaItem[]
  onAtualizarParcelaPreview: (
    index: number,
    campo: 'dataVencimento' | 'valor',
    valor: string | number,
  ) => void
  onRestaurarDivisaoAutomatica: () => void
  formatBRL: (val: number) => string
}

export const SecaoParcelamentoLancamento: React.FC<SecaoParcelamentoLancamentoProps> = ({
  valorTotal,
  qtdParcelas,
  setQtdParcelas,
  dataPrimeiroVencimento,
  setDataPrimeiroVencimento,
  periodicidade,
  setPeriodicidade,
  intervaloDias,
  setIntervaloDias,
  parcelasPreview,
  onAtualizarParcelaPreview,
  onRestaurarDivisaoAutomatica,
  formatBRL,
}) => {
  const somaParcelas = parcelasPreview.reduce((acc, p) => acc + (p.valor || 0), 0)
  const diferencaCentavos = Math.round((valorTotal - somaParcelas) * 100) / 100
  const fechamentoExato = Math.abs(diferencaCentavos) < 0.009

  return (
    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
      <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
        <div>
          <span className="text-xs font-bold text-slate-800">Condição de Pagamento</span>
          <p className="text-[11px] text-slate-500">
            {qtdParcelas === 1
              ? 'Pagamento à vista (1 parcela)'
              : `Parcelado em ${qtdParcelas} vezes`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setQtdParcelas(n)}
              className={`h-6 w-7 text-xs font-semibold rounded border transition-colors ${
                qtdParcelas === n
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {n}x
            </button>
          ))}
        </div>
      </div>

      {/* Configuração de Vencimento e Periodicidade */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <Label className="text-[11px] font-semibold text-slate-700">1º Vencimento *</Label>
          <Input
            type="date"
            value={dataPrimeiroVencimento}
            onChange={(e) => setDataPrimeiroVencimento(e.target.value)}
            className="h-8 text-xs font-mono mt-1 bg-white"
            required
          />
        </div>

        <div>
          <Label className="text-[11px] font-semibold text-slate-700">Periodicidade</Label>
          <Select
            value={periodicidade}
            onValueChange={(v) => setPeriodicidade(v as PeriodicidadeParcelamento)}
            disabled={qtdParcelas <= 1}
          >
            <SelectTrigger className="h-8 text-xs mt-1 bg-white">
              <SelectValue placeholder="Periodicidade" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mensal" className="text-xs">
                Mensal (Padrão)
              </SelectItem>
              <SelectItem value="personalizado_dias" className="text-xs">
                Intervalo em dias
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {periodicidade === 'personalizado_dias' ? (
          <div>
            <Label className="text-[11px] font-semibold text-slate-700">Intervalo (dias)</Label>
            <Input
              type="number"
              min={1}
              max={365}
              value={intervaloDias || ''}
              onChange={(e) => setIntervaloDias(Math.max(1, parseInt(e.target.value, 10) || 30))}
              className="h-8 text-xs font-mono mt-1 bg-white"
              disabled={qtdParcelas <= 1}
            />
          </div>
        ) : (
          <div>
            <Label className="text-[11px] font-semibold text-slate-700">Nº de Parcelas</Label>
            <div className="h-8 mt-1 px-2.5 flex items-center bg-slate-100 border border-slate-200 rounded text-xs text-slate-700 font-mono">
              {qtdParcelas} {qtdParcelas === 1 ? 'parcela' : 'parcelas (até 6)'}
            </div>
          </div>
        )}
      </div>

      {/* Preview Linear das Parcelas */}
      {valorTotal > 0 && (
        <div className="pt-1">
          <div className="flex items-center justify-between pb-1">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
              Preview das Parcelas ({parcelasPreview.length})
            </span>
            {qtdParcelas > 1 && (
              <button
                type="button"
                onClick={onRestaurarDivisaoAutomatica}
                className="text-[10px] text-blue-700 hover:underline font-semibold"
                title="Recalcular divisão exata com ajuste de centavos na última parcela"
              >
                Recalcular divisão exata
              </button>
            )}
          </div>

          <div className="border border-slate-200 rounded bg-white overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 text-[10px] uppercase">
                  <th className="p-1.5 font-semibold">Nº</th>
                  <th className="p-1.5 font-semibold">Vencimento</th>
                  <th className="p-1.5 font-semibold text-right">Valor (R$)</th>
                  <th className="p-1.5 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parcelasPreview.map((parc, idx) => (
                  <tr key={parc.numero} className="hover:bg-slate-50">
                    <td className="p-1.5 font-mono text-slate-800 font-bold whitespace-nowrap">
                      {parc.identificador}
                    </td>
                    <td className="p-1.5">
                      <Input
                        type="date"
                        value={parc.dataVencimento}
                        onChange={(e) =>
                          onAtualizarParcelaPreview(idx, 'dataVencimento', e.target.value)
                        }
                        className="h-7 text-xs font-mono p-1 bg-transparent border-slate-200"
                      />
                    </td>
                    <td className="p-1.5 text-right font-mono">
                      <Input
                        type="number"
                        step="0.01"
                        value={parc.valor || ''}
                        onChange={(e) =>
                          onAtualizarParcelaPreview(idx, 'valor', parseFloat(e.target.value) || 0)
                        }
                        className="h-7 text-xs font-mono font-bold text-right p-1 bg-transparent border-slate-200"
                      />
                    </td>
                    <td className="p-1.5 text-center text-slate-600 font-medium whitespace-nowrap text-[11px]">
                      {parc.status}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 text-xs">
                <tr>
                  <td colSpan={2} className="p-1.5 font-semibold text-slate-700">
                    Soma das Parcelas:
                  </td>
                  <td className="p-1.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                    {formatBRL(somaParcelas)}
                  </td>
                  <td className="p-1.5 text-center text-[10px] font-mono">
                    {fechamentoExato ? (
                      <span className="text-emerald-700 font-semibold">Total fecha 100%</span>
                    ) : (
                      <span className="text-rose-700 font-semibold">
                        Dif: {formatBRL(diferencaCentavos)}
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {!fechamentoExato && (
            <p className="text-[10px] text-rose-600 mt-1">
              Aviso: a soma das parcelas ({formatBRL(somaParcelas)}) difere do valor total informado
              ({formatBRL(valorTotal)}). Ajuste o valor da última parcela para fechar o centavo.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
