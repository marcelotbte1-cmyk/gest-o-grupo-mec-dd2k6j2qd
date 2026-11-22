import React, { useMemo } from 'react'
import { Share2 } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import type { Loja } from '@/types'

export interface RateioLojaItem {
  loja_id: string
  valor: number // em reais (não centavos)
}

export interface SecaoRateioLojasProps {
  lojas: Loja[]
  lojaPrincipalId: string // loja selecionada no campo Loja — sempre incluída e bloqueada
  valorTotal: number
  rateioLojas: RateioLojaItem[] // lojas marcadas (exceto a principal, que é implícita)
  setRateioLojas: (itens: RateioLojaItem[]) => void
  formatBRL: (val: number) => string
  normalizarValorPtBR: (texto: string) => number
}

/**
 * Divide o valor total igualmente entre qtd lojas, com ajuste de centavos na última
 * para a soma ser exata. Ex: 1000 / 3 => 333.33, 333.33, 333.34
 */
export function dividirValorIgual(valorTotal: number, qtd: number): number[] {
  if (qtd <= 0) return []
  const centavosTotal = Math.round(valorTotal * 100)
  const centavosBase = Math.floor(centavosTotal / qtd)
  const partes: number[] = []
  const restante = centavosTotal - centavosBase * qtd
  for (let i = 0; i < qtd; i++) {
    const c = i === qtd - 1 ? centavosBase + restante : centavosBase
    partes.push(c / 100)
  }
  return partes
}

export const SecaoRateioLojas: React.FC<SecaoRateioLojasProps> = ({
  lojas,
  lojaPrincipalId,
  valorTotal,
  rateioLojas,
  setRateioLojas,
  formatBRL,
  normalizarValorPtBR,
}) => {
  const lojaPrincipal = lojas.find((l) => l.id === lojaPrincipalId)
  const lojasDisponiveis = useMemo(
    () => lojas.filter((l) => l.id !== lojaPrincipalId),
    [lojas, lojaPrincipalId],
  )

  const toggleLoja = (lojaId: string) => {
    const jaMarcada = rateioLojas.some((i) => i.loja_id === lojaId)
    if (jaMarcada) {
      setRateioLojas(rateioLojas.filter((i) => i.loja_id !== lojaId))
      return
    }
    const novasIds = [...rateioLojas.map((i) => i.loja_id), lojaId]
    // Distribui igualmente entre principal + marcadas, com ajuste de centavos na última
    const qtdTotal = novasIds.length + 1
    const partes = dividirValorIgual(valorTotal, qtdTotal)
    // partes[0] é da principal (implícita); as demais vão para as marcadas
    setRateioLojas(novasIds.map((id, idx) => ({ loja_id: id, valor: partes[idx + 1] })))
  }

  const atualizarValorManual = (lojaId: string, texto: string) => {
    const num = normalizarValorPtBR(texto)
    setRateioLojas(
      rateioLojas.map((i) =>
        i.loja_id === lojaId ? { ...i, valor: texto.trim() === '' || isNaN(num) ? 0 : num } : i,
      ),
    )
  }

  const somaMarcadas = rateioLojas.reduce((acc, i) => acc + (i.valor || 0), 0)
  const ativo = rateioLojas.length > 0
  const valorPrincipalEfetivo = ativo ? Math.round((valorTotal - somaMarcadas) * 100) / 100 : 0
  const somaGeral = Math.round((somaMarcadas + valorPrincipalEfetivo) * 100) / 100
  const diverge =
    ativo &&
    valorTotal > 0 &&
    (valorPrincipalEfetivo < 0 || Math.abs(somaGeral - valorTotal) > 0.001)

  return (
    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
      <Label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
        <Share2 className="w-3.5 h-3.5 text-slate-600" />
        Rateio entre Lojas (opcional)
      </Label>
      <p className="text-[10px] text-slate-500 mt-0.5">
        Marque as lojas para dividir o Valor Total entre elas. A loja selecionada no campo Loja
        {lojaPrincipal ? ` (${lojaPrincipal.codigo})` : ''} já está incluída e não pode ser
        removida. Os valores por loja podem ser ajustados manualmente.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 mt-2">
        {lojaPrincipal && (
          <label className="flex items-center gap-2 cursor-not-allowed select-none opacity-90">
            <input
              type="checkbox"
              checked={ativo}
              disabled
              className="rounded border-slate-300 text-amber-600 h-3.5 w-3.5"
            />
            <span className="text-[11px] font-semibold text-slate-900 truncate">
              {lojaPrincipal.codigo} — {lojaPrincipal.nome}
            </span>
          </label>
        )}

        {lojasDisponiveis.map((l) => {
          const item = rateioLojas.find((i) => i.loja_id === l.id)
          const marcada = !!item
          return (
            <div key={l.id} className="space-y-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={marcada}
                  onChange={() => toggleLoja(l.id)}
                  className="rounded border-slate-300 text-amber-600 h-3.5 w-3.5"
                />
                <span className="text-[11px] font-medium text-slate-700 truncate">
                  {l.codigo} — {l.nome}
                </span>
              </label>
              {marcada && (
                <Input
                  type="text"
                  inputMode="decimal"
                  value={item.valor ? String(item.valor).replace('.', ',') : ''}
                  placeholder="Valor da loja"
                  onChange={(e) => atualizarValorManual(l.id, e.target.value)}
                  className="h-6 text-[11px] font-mono bg-white ml-5 w-28"
                />
              )}
            </div>
          )
        })}
      </div>

      {ativo && (
        <div className="mt-2 pt-2 border-t border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-600 font-medium">
              Loja principal {lojaPrincipal?.codigo || ''} (resto para fechar o total):
            </span>
            <span className="font-mono font-bold text-slate-900">
              {formatBRL(valorPrincipalEfetivo)}
            </span>
          </div>
          {rateioLojas.map((i) => {
            const l = lojas.find((x) => x.id === i.loja_id)
            return (
              <div key={i.loja_id} className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600 font-medium">{l?.codigo || 'Loja'}:</span>
                <span className="font-mono text-slate-800">{formatBRL(i.valor)}</span>
              </div>
            )
          })}
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200">
            <span className="text-slate-700 font-bold">Soma das lojas do rateio:</span>
            <span
              className={
                diverge
                  ? 'font-mono font-bold text-rose-700'
                  : 'font-mono font-bold text-emerald-700'
              }
            >
              {formatBRL(somaGeral)}
            </span>
          </div>
          {diverge && (
            <p className="text-[10px] text-rose-700 font-semibold">
              A soma dos valores das lojas ({formatBRL(somaGeral)}) diverge do Valor Total (
              {formatBRL(valorTotal)}). Ajuste os valores antes de salvar.
            </p>
          )}
          <p className="text-[10px] text-slate-500">
            Ao salvar, será criado um lançamento por loja com o valor correspondente, todos com as
            mesmas data, competência, grupo, descrição e parcelamento, e anotados com a origem do
            rateio.
          </p>
        </div>
      )}
    </div>
  )
}
