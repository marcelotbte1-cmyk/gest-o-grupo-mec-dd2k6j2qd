import React, { useState, useEffect } from 'react'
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
import { CalendarDays, RefreshCw, CheckCircle2, AlertCircle, Info, ArrowRight } from 'lucide-react'
import type { Loja, MetaMensal, MetaModeloOperacao } from '@/types'
import {
  prepararPreviaDistribuicaoHistorica,
  salvarDistribuicaoDiariaConfirmada,
  ResumoCalculoDistribuicao,
} from '@/services/metasDistribuicaoService'
import { formatarDataHoraGravacao } from '@/services/metasDistribuicaoFormat'
import { useAuth } from '@/contexts/AuthContext'

interface ModalDistribuicaoHistoricaProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  modelo?: MetaModeloOperacao | null
  competencia: string // 'YYYY-MM'
  metaMensal?: MetaMensal | null
  onSucesso: () => void
}

export const ModalDistribuicaoHistorica: React.FC<ModalDistribuicaoHistoricaProps> = ({
  open,
  onOpenChange,
  loja,
  competencia,
  metaMensal,
  onSucesso,
}) => {
  const { toast } = useToast()
  const { user } = useAuth()

  const [carregandoPrevia, setCarregandoPrevia] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [resumoPrevia, setResumoPrevia] = useState<ResumoCalculoDistribuicao | null>(null)
  const [erroPrevia, setErroPrevia] = useState<string | null>(null)
  const [filtroVisualizacao, setFiltroVisualizacao] = useState<'todos' | 'abertos' | 'fechados'>(
    'todos',
  )

  // Carrega a prévia sempre que o modal abre
  useEffect(() => {
    if (!open || !loja?.id || !competencia) {
      setResumoPrevia(null)
      setErroPrevia(null)
      return
    }

    let isMounted = true
    const carregar = async () => {
      setCarregandoPrevia(true)
      setErroPrevia(null)
      try {
        const previa = await prepararPreviaDistribuicaoHistorica(
          loja.id,
          competencia,
          metaMensal || null,
        )
        if (isMounted) {
          setResumoPrevia(previa)
        }
      } catch (err: any) {
        if (isMounted) {
          setErroPrevia(
            err?.message || 'Não foi possível preparar a prévia da distribuição diária.',
          )
          toast({
            title: 'Falha ao gerar a distribuição diária',
            description:
              err?.message || 'Não foi possível preparar a prévia da distribuição diária.',
            variant: 'destructive',
          })
        }
      } finally {
        if (isMounted) {
          setCarregandoPrevia(false)
        }
      }
    }

    carregar()
    return () => {
      isMounted = false
    }
  }, [open, loja?.id, competencia, metaMensal])

  const handleConfirmarGravacao = async () => {
    if (!resumoPrevia) return

    try {
      setSalvando(true)
      const res = await salvarDistribuicaoDiariaConfirmada(resumoPrevia, user?.id)

      if (res.sucesso) {
        toast({
          title: 'Distribuição diária gravada com sucesso!',
          description: `${res.diasSalvos} dias gravados para ${resumoPrevia.lojaCodigo} em ${resumoPrevia.competenciaFutura} (${res.diasAtualizados} atualizados, ${res.diasCriados} criados).`,
        })
        onSucesso()
        onOpenChange(false)
      } else {
        toast({
          title: 'Avisos durante a gravação',
          description: res.erros.join(' | '),
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao gravar distribuição',
        description: err?.message || 'Falha ao persistir metas diárias no banco.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const formatBRL = (val?: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const formatNum = (val?: number) => {
    return new Intl.NumberFormat('pt-BR').format(val || 0)
  }

  const diasExibidos = (resumoPrevia?.dias || []).filter((d) => {
    if (filtroVisualizacao === 'abertos') return d.aberto
    if (filtroVisualizacao === 'fechados') return !d.aberto
    return true
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        {/* CABEÇALHO */}
        <DialogHeader className="p-4 border-b border-slate-100 bg-white">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-indigo-600" />
              Gerar Distribuição Diária por Histórico
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-500 pt-1">
            Loja:{' '}
            <strong>
              {loja.codigo} — {loja.nome}
            </strong>{' '}
            • Competência futura: <strong>{competencia}</strong>
            {resumoPrevia && (
              <>
                {' '}
                • Base histórica: <strong>{resumoPrevia.competenciaHistorica}</strong> (
                {resumoPrevia.tipoLocal === 'rua' ? 'Loja de Rua' : 'Loja de Shopping'})
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {/* CORPO MODAL COM SCROLL */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1 bg-slate-50/50">
          {carregandoPrevia ? (
            <div className="p-12 text-center space-y-3 bg-white rounded-xl border border-slate-200">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-medium text-slate-700">
                Calculando pesos históricos e montando prévia da competência {competencia}...
              </p>
              <p className="text-[11px] text-slate-500">
                Consultando o mesmo mês do ano anterior (
                {competencia.split('-')[0] ? parseInt(competencia.split('-')[0], 10) - 1 : ''}-
                {competencia.split('-')[1]}) para a loja {loja.codigo}.
              </p>
            </div>
          ) : erroPrevia ? (
            <div className="p-6 bg-white rounded-xl border border-rose-200 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-rose-900">
                    Não foi possível gerar a distribuição diária
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed">{erroPrevia}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-rose-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  Certifique-se de que a meta mensal desta competência está cadastrada na grade
                  mensal.
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                  className="text-xs h-7"
                >
                  Fechar
                </Button>
              </div>
            </div>
          ) : resumoPrevia ? (
            <>
              {/* ALERTA CRÍTICO SE NÃO HOUVER BASE HISTÓRICA */}
              {!resumoPrevia.temBaseHistorica && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs space-y-1">
                  <div className="font-semibold text-amber-950 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                    Aviso: Histórico do ano anterior inexistente ou sem vendas
                  </div>
                  <p className="text-amber-900 leading-relaxed text-[11px]">
                    Não foram encontradas vendas registradas para esta loja na competência{' '}
                    <strong>{resumoPrevia.competenciaHistorica}</strong>. Foi aplicada a
                    distribuição uniforme padrão para os dias abertos da loja.
                  </p>
                </div>
              )}

              {/* CARD RESUMO EXECUTIVO (TEXTO LINEAR SEM BADGES) */}
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 text-xs space-y-2.5">
                <div className="font-semibold text-slate-800 pb-1.5 border-b border-slate-100 flex items-center justify-between">
                  <span>
                    {resumoPrevia.origemPesos === 'pesos_propostos_2025'
                      ? 'Resumo do Rateio — Pesos diários propostos com base em 2025'
                      : 'Resumo do Rateio — Regra de Equivalência de Dias da Semana'}
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    Fonte mensal: metas_mensais (inalterada)
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-700">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Base Histórica:</span>
                    <strong className="text-slate-900">{resumoPrevia.competenciaHistorica}</strong>
                    <span className="text-[11px] text-slate-500 block">
                      Vendas mês ant.: {formatBRL(resumoPrevia.totalVendasHistorico)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Dias na Competência:</span>
                    <strong className="text-slate-900">{resumoPrevia.totalDiasMes} dias</strong>
                    <span className="text-[11px] text-slate-500 block">
                      {resumoPrevia.diasAbertos} abertos • {resumoPrevia.diasFechados} fechados
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Meta Faturamento Mensal:
                    </span>
                    <strong className="text-indigo-900 font-semibold">
                      {formatBRL(resumoPrevia.totaisMetasCalculadas.metaFaturamento)}
                    </strong>
                    <span className="text-[11px] text-slate-500 block">
                      Layout: {resumoPrevia.layout} (
                      {resumoPrevia.tipoLocal === 'rua' ? 'Rua' : 'Shopping'})
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">
                      Metas por Tipo (Soma Dias):
                    </span>
                    {resumoPrevia.layout === 'LAYOUT_A' && (
                      <span className="text-[11px] text-slate-800 block">
                        MEC: {formatBRL(resumoPrevia.totaisMetasCalculadas.metaMec)} • Cacau:{' '}
                        {formatBRL(resumoPrevia.totaisMetasCalculadas.metaCacau)}
                      </span>
                    )}
                    {resumoPrevia.layout === 'LAYOUT_B' && (
                      <span className="text-[11px] text-slate-800 block">
                        M1: {formatBRL(resumoPrevia.totaisMetasCalculadas.meta1)} • PE:{' '}
                        {formatBRL(resumoPrevia.totaisMetasCalculadas.metaPe)} • M2:{' '}
                        {formatBRL(resumoPrevia.totaisMetasCalculadas.meta2)}
                      </span>
                    )}
                    {resumoPrevia.layout === 'LAYOUT_C' && (
                      <span className="text-[11px] text-slate-800 block">
                        M1: {formatBRL(resumoPrevia.totaisMetasCalculadas.meta1)} • M2:{' '}
                        {formatBRL(resumoPrevia.totaisMetasCalculadas.meta2)}
                      </span>
                    )}
                  </div>
                </div>

                {/* ORIGEM DOS PESOS QUANDO HÁ PROPOSTA GRAVADA PARA A COMPETÊNCIA */}
                {resumoPrevia.origemPesos === 'pesos_propostos_2025' && (
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-600 block leading-relaxed">
                      Origem dos pesos: <strong>Pesos diários propostos com base em 2025</strong>{' '}
                      (gravados em {formatarDataHoraGravacao(resumoPrevia.pesosPropostosGravadoEm)})
                      — fator aplicado:{' '}
                      <strong>
                        {(resumoPrevia.fatorPesosPropostos || 1) - 1 >= 0 ? '+' : ''}
                        {(((resumoPrevia.fatorPesosPropostos || 1) - 1) * 100)
                          .toFixed(1)
                          .replace('.', ',')}
                        % sobre 2025
                      </strong>
                      . Cada dia recebe a venda 2025 do dia posicionalmente equivalente (1ª segunda
                      ↔ 1ª segunda) multiplicada pelo fator, fechando o somatório com a meta mensal
                      no último dia com venda.
                    </span>
                  </div>
                )}

                {/* PESOS CALCULADOS POR DIA DA SEMANA HISTÓRICO */}
                {resumoPrevia.origemPesos !== 'pesos_propostos_2025' && (
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Pesos históricos por dia da semana (mesmo mês ano anterior):
                    </span>
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[11px]">
                      {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                        const itemSem = resumoPrevia.pesosPorDiaSemana[d]
                        const pesoPct = itemSem
                          ? (itemSem.pesoHistoricoBruto * 100).toFixed(1)
                          : '0.0'
                        return (
                          <div key={d} className="bg-slate-50 border border-slate-200 p-1 rounded">
                            <span className="text-slate-500 block font-medium">
                              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d]}
                            </span>
                            <strong className="text-slate-800 font-mono">{pesoPct}%</strong>
                            {itemSem?.semHistorico && (
                              <span className="text-[9px] text-amber-700 block leading-tight">
                                médio
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* AVISOS DO RATEIO (CASOS DE BORDA) */}
                {resumoPrevia.avisos.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                    <span className="font-semibold text-slate-700 block flex items-center gap-1">
                      <Info className="w-3.5 h-3.5 text-slate-500" />
                      Avisos de consistência do cálculo:
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                      {resumoPrevia.avisos.map((av, idx) => (
                        <li key={idx}>{av}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* FILTROS E TABELA DE PRÉVIA */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden text-xs">
                <div className="p-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                  <div className="font-semibold text-slate-800 text-xs">
                    Prévia Diária Calculada ({diasExibidos.length} de {resumoPrevia.totalDiasMes}{' '}
                    dias)
                  </div>
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-slate-500 mr-1">Filtrar:</span>
                    <button
                      type="button"
                      onClick={() => setFiltroVisualizacao('todos')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        filtroVisualizacao === 'todos'
                          ? 'bg-slate-800 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Todos ({resumoPrevia.totalDiasMes})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltroVisualizacao('abertos')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        filtroVisualizacao === 'abertos'
                          ? 'bg-slate-800 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Abertos ({resumoPrevia.diasAbertos})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltroVisualizacao('fechados')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        filtroVisualizacao === 'fechados'
                          ? 'bg-slate-800 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Fechados ({resumoPrevia.diasFechados})
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-[360px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100/90 text-slate-700 font-semibold sticky top-0 border-b border-slate-200 z-10">
                      <tr>
                        <th className="p-2 border-r border-slate-200 w-24">Data</th>
                        <th className="p-2 border-r border-slate-200 w-24">Dia Semana</th>
                        <th className="p-2 text-center border-r border-slate-200 w-16">Status</th>
                        <th className="p-2 text-center border-r border-slate-200 w-16">Peso %</th>

                        {/* Colunas conforme layout da loja */}
                        {resumoPrevia.layout === 'LAYOUT_A' && (
                          <>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-slate-800">
                              Meta MEC
                            </th>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-slate-800">
                              Meta Cacau
                            </th>
                          </>
                        )}

                        {resumoPrevia.layout === 'LAYOUT_B' && (
                          <>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-blue-900">
                              PE (95%)
                            </th>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-emerald-900">
                              Meta 1
                            </th>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-slate-800">
                              Meta 2
                            </th>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-slate-800">
                              Meta 3
                            </th>
                          </>
                        )}

                        {resumoPrevia.layout === 'LAYOUT_C' && (
                          <>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-slate-800">
                              Meta 1
                            </th>
                            <th className="p-2 text-right border-r border-slate-200 font-bold text-slate-800">
                              Meta 2
                            </th>
                          </>
                        )}

                        <th className="p-2 text-right border-r border-slate-200">Meta TM</th>
                        <th className="p-2 text-right border-r border-slate-200">Meta Tickets</th>
                        <th className="p-2 text-slate-600">Observações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {diasExibidos.map((d) => {
                        const dataFmt = d.dataStr.split('-').reverse().join('/')
                        const ehFimDeSemana = d.diaSemanaNum === 0 || d.diaSemanaNum === 6
                        return (
                          <tr
                            key={d.dia}
                            className={`hover:bg-slate-50/70 transition-colors ${
                              !d.aberto
                                ? 'bg-slate-100/50 text-slate-400'
                                : ehFimDeSemana
                                  ? 'bg-slate-50/40'
                                  : ''
                            }`}
                          >
                            <td className="p-2 font-medium text-slate-800 border-r border-slate-200">
                              {dataFmt}
                            </td>
                            <td
                              className={`p-2 border-r border-slate-200 ${
                                ehFimDeSemana ? 'font-medium text-indigo-900' : 'text-slate-600'
                              }`}
                            >
                              {d.diaSemanaNome}
                            </td>
                            <td className="p-2 text-center border-r border-slate-200">
                              {d.aberto ? (
                                <span className="text-emerald-700 font-medium text-[11px]">
                                  Aberto
                                </span>
                              ) : (
                                <span className="text-slate-500 font-medium text-[11px]">
                                  Fechado
                                </span>
                              )}
                            </td>
                            <td className="p-2 text-center border-r border-slate-200 font-mono text-slate-600">
                              {d.pesoFinalPct > 0 ? `${d.pesoFinalPct}%` : '0%'}
                            </td>

                            {/* Colunas por layout */}
                            {resumoPrevia.layout === 'LAYOUT_A' && (
                              <>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-800">
                                  {d.aberto ? formatBRL(d.metaMecDia) : '-'}
                                </td>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-800">
                                  {d.aberto ? formatBRL(d.metaCacauDia) : '-'}
                                </td>
                              </>
                            )}

                            {resumoPrevia.layout === 'LAYOUT_B' && (
                              <>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-blue-900">
                                  {d.aberto ? formatBRL(d.metaPeDia) : '-'}
                                </td>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-emerald-900">
                                  {d.aberto ? formatBRL(d.meta1Dia) : '-'}
                                </td>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-800">
                                  {d.aberto ? formatBRL(d.meta2Dia) : '-'}
                                </td>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-800">
                                  {d.aberto ? formatBRL(d.meta3Dia) : '-'}
                                </td>
                              </>
                            )}

                            {resumoPrevia.layout === 'LAYOUT_C' && (
                              <>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-800">
                                  {d.aberto ? formatBRL(d.meta1Dia) : '-'}
                                </td>
                                <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-800">
                                  {d.aberto ? formatBRL(d.meta2Dia) : '-'}
                                </td>
                              </>
                            )}

                            <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                              {d.aberto && d.metaTmDia > 0 ? formatBRL(d.metaTmDia) : '-'}
                            </td>
                            <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                              {d.aberto && d.metaTicketsDia > 0 ? formatNum(d.metaTicketsDia) : '-'}
                            </td>
                            <td
                              className="p-2 text-slate-500 text-[11px] truncate max-w-[200px]"
                              title={d.motivoFechado || d.aviso || ''}
                            >
                              {d.motivoFechado || d.aviso || '-'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot className="bg-slate-100/90 font-semibold text-slate-800 border-t border-slate-300">
                      <tr>
                        <td className="p-2 border-r border-slate-200" colSpan={3}>
                          TOTAL DO MÊS
                        </td>
                        <td className="p-2 text-center border-r border-slate-200 font-mono">
                          100.0%
                        </td>

                        {resumoPrevia.layout === 'LAYOUT_A' && (
                          <>
                            <td className="p-2 text-right border-r border-slate-200">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.metaMec)}
                            </td>
                            <td className="p-2 text-right border-r border-slate-200">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.metaCacau)}
                            </td>
                          </>
                        )}

                        {resumoPrevia.layout === 'LAYOUT_B' && (
                          <>
                            <td className="p-2 text-right border-r border-slate-200 text-blue-900">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.metaPe)}
                            </td>
                            <td className="p-2 text-right border-r border-slate-200 text-emerald-900">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.meta1)}
                            </td>
                            <td className="p-2 text-right border-r border-slate-200">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.meta2)}
                            </td>
                            <td className="p-2 text-right border-r border-slate-200">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.meta3)}
                            </td>
                          </>
                        )}

                        {resumoPrevia.layout === 'LAYOUT_C' && (
                          <>
                            <td className="p-2 text-right border-r border-slate-200">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.meta1)}
                            </td>
                            <td className="p-2 text-right border-r border-slate-200">
                              {formatBRL(resumoPrevia.totaisMetasCalculadas.meta2)}
                            </td>
                          </>
                        )}

                        <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                          -
                        </td>
                        <td className="p-2 text-right border-r border-slate-200">
                          {formatNum(resumoPrevia.totaisMetasCalculadas.metaTickets)}
                        </td>
                        <td className="p-2 text-slate-500 text-[11px]">-</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* RODAPÉ COM AÇÕES */}
        <DialogFooter className="p-3 border-t border-slate-100 bg-white flex items-center justify-between sm:justify-between">
          <div className="text-[11px] text-slate-500">
            {resumoPrevia && (
              <span>
                Gravação idempotente: substitui os dias da competência sem duplicar. Grade mensal
                (metas_mensais) nunca é alterada.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={salvando}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmarGravacao}
              disabled={salvando || carregandoPrevia || !resumoPrevia}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
            >
              {salvando ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Gravando no Banco...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirmar e Gravar Distribuição Diária
                  <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
