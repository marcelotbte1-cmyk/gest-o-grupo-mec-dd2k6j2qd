import React, { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { CalendarDays, RefreshCw, TrendingUp, Users } from 'lucide-react'
import type { Loja } from '@/types'
import {
  proporPesosComBase2025,
  salvarPesosDiarios2025,
  contarLojasComDado2025,
  formatarFatorCrescimento,
  type ResultadoProposta2025,
} from '@/services/metasPesos2025'
import { useAuth } from '@/contexts/AuthContext'

interface ModalProporPesos2025Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  competencia: string // 'YYYY-MM' do mês vigente
  podeAplicarTodas: boolean
  todasAsLojas: Loja[]
  onSucesso: () => void
}

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const fmtData = (s: string | null) => {
  if (!s) return '—'
  const [a, m, d] = s.split('-')
  return `${d}/${m}/${a}`
}

const fmtValor = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const ModalProporPesos2025: React.FC<ModalProporPesos2025Props> = ({
  open,
  onOpenChange,
  loja,
  competencia,
  podeAplicarTodas,
  todasAsLojas,
  onSucesso,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()
  const [carregando, setCarregando] = useState(false)
  const [aplicando, setAplicando] = useState(false)
  const [proposta, setProposta] = useState<ResultadoProposta2025 | null>(null)

  const [anoStr, mesStr] = competencia.split('-')
  const mes = parseInt(mesStr, 10)
  const rotuloMes = `${MESES_PT[mes - 1] || mes}/${anoStr}`

  useEffect(() => {
    if (!open || !loja?.id) return
    let cancelado = false
    setCarregando(true)
    setProposta(null)
    proporPesosComBase2025(loja.id, competencia)
      .then((res) => {
        if (!cancelado) setProposta(res)
      })
      .catch((err) => {
        console.error('Erro ao propor pesos com base em 2025:', err)
        if (!cancelado)
          toast({
            title: 'Erro ao calcular a proposta de pesos',
            description: err?.message || 'Tente novamente.',
            variant: 'destructive',
          })
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loja?.id, competencia])

  const aplicarLoja = async (lojaId: string, propostaAlvo: ResultadoProposta2025) => {
    await salvarPesosDiarios2025(lojaId, propostaAlvo, user?.id)
  }

  const handleAplicar = async () => {
    if (!proposta) return
    try {
      setAplicando(true)
      await aplicarLoja(loja.id, proposta)
      toast({
        title: 'Pesos propostos aplicados',
        description: `Pesos diários de ${rotuloMes} gravados na configuração da loja ${loja.codigo}. Regere a Distribuição Diária para refletir.`,
      })
      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao aplicar pesos propostos',
        description: err?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setAplicando(false)
    }
  }

  const handleAplicarTodas = async () => {
    try {
      setAplicando(true)
      const contagem = await contarLojasComDado2025(todasAsLojas, competencia)
      let atualizadas = 0
      let semDado = 0
      for (const l of todasAsLojas) {
        try {
          const p = await proporPesosComBase2025(l.id, competencia)
          if (p.semDadoDiario2025) {
            semDado++
            continue // mantém os pesos atuais (fallback mensal) — não sobrescreve
          }
          await aplicarLoja(l.id, p)
          atualizadas++
        } catch (errL) {
          console.error(`Erro ao propor pesos da loja ${l.codigo}:`, errL)
          semDado++
        }
      }
      toast({
        title: 'Aplicação em todas as lojas concluída',
        description: `${atualizadas} loja(s) atualizada(s) com dado de 2025; ${semDado} loja(s) sem dado de 2025 (${contagem.semDado} sem dado diário) — pesos mantidos.`,
      })
      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao aplicar em todas as lojas',
        description: err?.message || 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setAplicando(false)
    }
  }

  // Somatórios para conferência
  const somaPesos = proposta ? proposta.dias.reduce((s, d) => s + d.peso, 0) : 0
  const somaMetasPropostas = proposta
    ? proposta.dias.reduce((s, d) => s + d.peso * proposta.fator, 0)
    : 0
  const percentuaisSomados =
    proposta && somaPesos > 0
      ? proposta.dias.reduce((s, d) => s + (somaPesos > 0 ? (d.peso / somaPesos) * 100 : 0), 0)
      : 0
  const somaTickets2025 = proposta ? proposta.dias.reduce((s, d) => s + (d.tickets2025 || 0), 0) : 0
  const somaTicketsPropostos = proposta
    ? proposta.dias.reduce((s, d) => s + (d.ticketsPropostos || 0), 0)
    : 0
  const tmGlobalProposta = somaTicketsPropostos > 0 ? somaMetasPropostas / somaTicketsPropostos : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto text-xs">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-slate-700" />
            Propor pesos com base em 2025 — {loja.codigo} — {rotuloMes}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Alinhamento posicional: 1ª segunda ↔ 1ª segunda de 2025, 2ª sexta ↔ 2ª sexta, e assim
            por diante, independentemente do número do dia.
          </DialogDescription>
        </DialogHeader>

        {carregando ? (
          <div className="py-10 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            Calculando pesos com base no realizado de 2025...
          </div>
        ) : !proposta ? (
          <div className="py-10 text-center text-slate-400 text-xs">
            Não foi possível calcular a proposta para esta loja.
          </div>
        ) : (
          <div className="space-y-3 py-2">
            {proposta.semDadoDiario2025 && (
              <div className="p-2 border border-amber-200 bg-amber-50 rounded-md text-[11px] text-amber-800">
                Sem venda diária de 2025 para este mês — pesos mantidos. Realizado mensal de 2025
                usado como referência para o fator de crescimento.
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                Fator de crescimento: {formatarFatorCrescimento(proposta.fator)}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <span>
                  Venda 2025: <strong>{fmtValor(proposta.total2025)}</strong>
                </span>
                <span>
                  • Meta mensal: <strong>{fmtValor(proposta.metaMensal)}</strong>
                </span>
                {Boolean(proposta.metaTicketsMensal) && (
                  <span>
                    • Meta tickets: <strong>{proposta.metaTicketsMensal}</strong>
                  </span>
                )}
              </span>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="px-2 py-1.5 text-left font-semibold uppercase">Data</th>
                    <th className="px-2 py-1.5 text-left font-semibold uppercase">Dia da semana</th>
                    <th className="px-2 py-1.5 text-left font-semibold uppercase">
                      Data equivalente 2025
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold uppercase">Venda 2025</th>
                    <th className="px-2 py-1.5 text-right font-semibold uppercase">Peso</th>
                    <th className="px-2 py-1.5 text-right font-semibold uppercase">
                      Meta diária proposta
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold uppercase">Tickets 2025</th>
                    <th className="px-2 py-1.5 text-right font-semibold uppercase">
                      Tickets propostos
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold uppercase">TM proposta</th>
                  </tr>
                </thead>
                <tbody>
                  {proposta.dias.map((d) => {
                    const pesoUniforme = somaPesos > 0 ? d.peso / somaPesos : 0
                    const corPeso =
                      d.fechado || d.peso <= 0
                        ? 'text-slate-400'
                        : d.origemPeso === 'media_anteriores'
                          ? 'text-indigo-700'
                          : 'text-slate-800'

                    const tks2025 = d.tickets2025 || 0
                    const tksProp = d.ticketsPropostos || 0
                    const corTickets =
                      d.fechado || tksProp <= 0
                        ? 'text-slate-400'
                        : tks2025 > 0
                          ? tksProp > tks2025
                            ? 'text-emerald-700'
                            : tksProp < tks2025
                              ? 'text-rose-700'
                              : 'text-slate-700'
                          : 'text-slate-700'

                    return (
                      <tr key={d.data} className="border-t border-slate-100">
                        <td className="px-2 py-1 font-mono text-slate-700">{fmtData(d.data)}</td>
                        <td className="px-2 py-1 text-slate-700">{d.diaSemana}</td>
                        <td className="px-2 py-1 font-mono text-slate-600">
                          {d.dataEquivalente2025 ? fmtData(d.dataEquivalente2025) : '—'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-700">
                          {d.venda2025 > 0 ? fmtValor(d.venda2025) : '—'}
                        </td>
                        <td className={`px-2 py-1 text-right font-mono ${corPeso}`}>
                          {d.fechado
                            ? `Fechado${d.motivoFechado ? ` — ${d.motivoFechado}` : ''}`
                            : d.peso > 0
                              ? `${((d.peso / somaPesos) * 100).toFixed(2).replace('.', ',')}%`
                              : 'Sem venda em 2025'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-800">
                          {d.peso > 0 ? fmtValor(d.peso * proposta.fator) : 'R$ 0,00'}
                          {d.peso > 0 && somaPesos > 0 && (
                            <span
                              className={`ml-1 ${
                                (d.peso * proposta.fator) / (somaMetasPropostas / somaPesos || 1) >
                                1
                                  ? 'text-emerald-700'
                                  : (d.peso * proposta.fator) /
                                        (somaMetasPropostas / somaPesos || 1) <
                                      1
                                    ? 'text-rose-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              (
                              {(((d.peso * proposta.fator) / somaMetasPropostas) * 100)
                                .toFixed(2)
                                .replace('.', ',')}
                              %)
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-600">
                          {d.fechado ? '—' : tks2025 > 0 ? tks2025 : '—'}
                        </td>
                        <td className={`px-2 py-1 text-right font-mono font-medium ${corTickets}`}>
                          {d.fechado ? '—' : tksProp > 0 ? tksProp : '0'}
                        </td>
                        <td className="px-2 py-1 text-right font-mono text-slate-800">
                          {d.fechado || !d.tmProposta || d.tmProposta <= 0
                            ? '—'
                            : fmtValor(d.tmProposta)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 border-t border-slate-200 font-semibold text-slate-800">
                    <td className="px-2 py-1.5" colSpan={3}>
                      Somatório
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtValor(somaPesos)}</td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {percentuaisSomados.toFixed(2).replace('.', ',')}%
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {fmtValor(somaMetasPropostas)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {somaTickets2025 > 0 ? somaTickets2025 : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {somaTicketsPropostos > 0 ? somaTicketsPropostos : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono">
                      {tmGlobalProposta > 0 ? fmtValor(tmGlobalProposta) : '—'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <p className="text-[11px] text-slate-500 leading-snug">
              Cada dia recebe a venda de 2025 do seu dia posicionalmente equivalente × fator, de
              forma que, se a meta do mês está 14% acima do realizado do mesmo mês de 2025, cada dia
              fica exatamente 14% acima do seu equivalente. Dias fechados continuam com peso zero.
              Distribuições já geradas não são alteradas automaticamente — regere a Distribuição
              Diária pelo modal para aplicar.
            </p>
          </div>
        )}

        <DialogFooter className="border-t border-slate-100 pt-3 flex-col sm:flex-row gap-2">
          {podeAplicarTodas && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleAplicarTodas}
              disabled={aplicando || !proposta}
              className="text-xs mr-auto"
            >
              <Users className="w-3.5 h-3.5 mr-1.5" />
              Aplicar para todas as lojas com dado de 2025
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            onClick={handleAplicar}
            disabled={aplicando || !proposta}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            {aplicando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                Aplicando...
              </>
            ) : (
              'Aplicar pesos propostos'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
