import React, { useMemo, useState } from 'react'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { DespesaParcela, Loja } from '@/types'
import { formatarDataBR } from '@/lib/formatters'

export interface AgendaProximosPagamentosProps {
  parcelas: DespesaParcela[]
  lojas: Loja[]
  carregando: boolean
  podeGerenciar: boolean
  onMarcarComoPaga: (parcela: DespesaParcela, dataPagamento: string) => Promise<void>
  onRecarregar: () => void
  formatBRL: (val: number) => string
}

export type GrupoPeriodoKey = 'vencidas' | 'esta_semana' | 'proxima_semana' | 'futuras'

interface ItemParcelaAgrupada extends DespesaParcela {
  diasAtraso?: number
  diasAteVencimento?: number
}

interface GrupoPeriodo {
  chave: GrupoPeriodoKey
  titulo: string
  subtitulo: string
  parcelas: ItemParcelaAgrupada[]
  totalValor: number
  corDestaque: string
}

export const AgendaProximosPagamentos: React.FC<AgendaProximosPagamentosProps> = ({
  parcelas,
  lojas,
  carregando,
  podeGerenciar,
  onMarcarComoPaga,
  onRecarregar,
  formatBRL,
}) => {
  const [lojaFiltroId, setLojaFiltroId] = useState<string>('todas')
  // (2)(b) Seções por situação de vencimento começam RETRAÍDAS por padrão.
  // Estado de expansão mantido ao trocar de filtro (loja), mas ao abrir o módulo tudo começa retraído.
  const [gruposColapsados, setGruposColapsados] = useState<Record<string, boolean>>(() => ({
    vencidas: true,
    esta_semana: true,
    proxima_semana: true,
    futuras: true,
  }))

  // Modal de confirmação de baixa manual
  const [modalBaixaOpen, setModalBaixaOpen] = useState<boolean>(false)
  const [parcelaSelecionada, setParcelaSelecionada] = useState<DespesaParcela | null>(null)
  const [dataPagamentoInput, setDataPagamentoInput] = useState<string>(
    new Date().toISOString().slice(0, 10),
  )
  const [salvandoBaixa, setSalvandoBaixa] = useState<boolean>(false)

  const toggleGrupo = (chave: string) => {
    setGruposColapsados((prev) => ({ ...prev, [chave]: !prev[chave] }))
  }

  // Filtra parcelas pendentes e por loja
  const parcelasPendentes = useMemo(() => {
    return parcelas.filter((p) => {
      if (p.status !== 'Pendente') return false
      if (lojaFiltroId !== 'todas' && p.loja_id !== lojaFiltroId) return false
      return true
    })
  }, [parcelas, lojaFiltroId])

  // Agrupamento temporal: Vencidas (com dias de atraso), Esta semana, Próxima semana, Demais (semanas/meses futuros)
  const grupos = useMemo(() => {
    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)
    const hojeTime = hoje.getTime()

    // Dia da semana de hoje (0 = domingo, 1 = segunda, ..., 6 = sábado)
    const diaSemanaHoje = hoje.getDay()
    // Início da semana atual (segunda-feira ou domingo; vamos usar segunda-feira padrão brasileiro)
    const diffParaSegunda = (diaSemanaHoje + 6) % 7
    const inicioEstaSemana = new Date(hoje)
    inicioEstaSemana.setDate(hoje.getDate() - diffParaSegunda)
    inicioEstaSemana.setHours(0, 0, 0, 0)

    const fimEstaSemana = new Date(inicioEstaSemana)
    fimEstaSemana.setDate(inicioEstaSemana.getDate() + 6)
    fimEstaSemana.setHours(23, 59, 59, 999)

    const inicioProxSemana = new Date(fimEstaSemana)
    inicioProxSemana.setDate(fimEstaSemana.getDate() + 1)
    inicioProxSemana.setHours(0, 0, 0, 0)

    const fimProxSemana = new Date(inicioProxSemana)
    fimProxSemana.setDate(inicioProxSemana.getDate() + 6)
    fimProxSemana.setHours(23, 59, 59, 999)

    const vencidas: ItemParcelaAgrupada[] = []
    const estaSemana: ItemParcelaAgrupada[] = []
    const proximaSemana: ItemParcelaAgrupada[] = []
    const futuras: ItemParcelaAgrupada[] = []

    for (const p of parcelasPendentes) {
      const dataIso = (p.data_vencimento || '').slice(0, 10)
      if (!dataIso) continue

      const [ano, mes, dia] = dataIso.split('-').map(Number)
      const dataVenc = new Date(ano, mes - 1, dia)
      dataVenc.setHours(0, 0, 0, 0)
      const vencTime = dataVenc.getTime()

      const diffDias = Math.round((hojeTime - vencTime) / (1000 * 60 * 60 * 24))

      const item: ItemParcelaAgrupada = {
        ...p,
        diasAtraso: diffDias > 0 ? diffDias : 0,
        diasAteVencimento: diffDias <= 0 ? Math.abs(diffDias) : 0,
      }

      if (vencTime < hojeTime) {
        vencidas.push(item)
      } else if (vencTime <= fimEstaSemana.getTime()) {
        estaSemana.push(item)
      } else if (vencTime <= fimProxSemana.getTime()) {
        proximaSemana.push(item)
      } else {
        futuras.push(item)
      }
    }

    // Ordenação interna por data_vencimento crescente
    const ordenarPorVenc = (a: ItemParcelaAgrupada, b: ItemParcelaAgrupada) =>
      a.data_vencimento.localeCompare(b.data_vencimento)

    vencidas.sort(ordenarPorVenc)
    estaSemana.sort(ordenarPorVenc)
    proximaSemana.sort(ordenarPorVenc)
    futuras.sort(ordenarPorVenc)

    const listaGrupos: GrupoPeriodo[] = [
      {
        chave: 'vencidas',
        titulo: 'Vencidas',
        subtitulo: 'Parcelas em atraso com necessidade de regularização imediata',
        parcelas: vencidas,
        totalValor: vencidas.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-rose-700',
      },
      {
        chave: 'esta_semana',
        titulo: 'Esta Semana',
        subtitulo: 'Vencimentos até o encerramento da semana corrente',
        parcelas: estaSemana,
        totalValor: estaSemana.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-amber-700',
      },
      {
        chave: 'proxima_semana',
        titulo: 'Próxima Semana',
        subtitulo: 'Compromissos programados para a próxima semana',
        parcelas: proximaSemana,
        totalValor: proximaSemana.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-blue-700',
      },
      {
        chave: 'futuras',
        titulo: 'Demais Semanas e Meses Futuros',
        subtitulo: 'Parcelas a vencer nos períodos subsequentes',
        parcelas: futuras,
        totalValor: futuras.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-slate-700',
      },
    ]

    return listaGrupos
  }, [parcelasPendentes])

  // Total geral em aberto
  const totalGeralEmAberto = useMemo(() => {
    return parcelasPendentes.reduce((acc, p) => acc + (p.valor || 0), 0)
  }, [parcelasPendentes])

  const abrirConfirmacaoBaixa = (parcela: DespesaParcela) => {
    setParcelaSelecionada(parcela)
    setDataPagamentoInput(new Date().toISOString().slice(0, 10))
    setModalBaixaOpen(true)
  }

  const confirmarBaixa = async () => {
    if (!parcelaSelecionada) return
    setSalvandoBaixa(true)
    try {
      await onMarcarComoPaga(parcelaSelecionada, dataPagamentoInput)
      setModalBaixaOpen(false)
      setParcelaSelecionada(null)
    } finally {
      setSalvandoBaixa(false)
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
      {/* Cabeçalho da Agenda */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Próximos Vencimentos — Agenda de Pagamentos
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Parcelas e despesas pendentes ordenadas por vencimento e agrupadas por período.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filtro por loja */}
          <div className="flex items-center gap-1.5 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-600 font-medium">Filtrar por loja:</span>
            <Select value={lojaFiltroId} onValueChange={setLojaFiltroId}>
              <SelectTrigger className="h-8 text-xs w-44 bg-white">
                <SelectValue placeholder="Todas as Lojas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas" className="text-xs">
                  Todas as Lojas
                </SelectItem>
                {lojas.map((l) => (
                  <SelectItem key={l.id} value={l.id} className="text-xs">
                    {l.codigo} — {l.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onRecarregar}
            className="h-8 text-xs gap-1 text-slate-600"
            title="Atualizar agenda"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar
          </Button>

          {/* Card Totalizador Geral em Aberto */}
          <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded text-right">
            <span className="text-[10px] text-slate-500 uppercase font-semibold block leading-tight">
              Total Geral em Aberto
            </span>
            <span className="text-sm font-bold font-mono text-slate-900 leading-tight">
              {formatBRL(totalGeralEmAberto)}
            </span>
            <span className="text-[10px] text-slate-500 block leading-tight">
              {parcelasPendentes.length} parcela(s)
            </span>
          </div>
        </div>
      </div>

      {/* Grupos de Período */}
      {carregando ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Carregando agenda de próximos vencimentos...
        </div>
      ) : parcelasPendentes.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
          Nenhuma parcela em aberto no momento
          {lojaFiltroId !== 'todas' ? ' para a loja selecionada' : ''}. Todas as obrigações estão em
          dia.
        </div>
      ) : (
        <div className="space-y-3">
          {grupos.map((grupo) => {
            const isColapsado = Boolean(gruposColapsados[grupo.chave])
            const temItens = grupo.parcelas.length > 0

            return (
              <div
                key={grupo.chave}
                className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-xs"
              >
                {/* Cabeçalho do Grupo */}
                <div
                  onClick={() => toggleGrupo(grupo.chave)}
                  className="p-3 bg-slate-50 hover:bg-slate-100/80 cursor-pointer transition-colors flex items-center justify-between border-b border-slate-200"
                >
                  <div className="flex items-center gap-2">
                    <button type="button" className="text-slate-500">
                      {isColapsado ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold uppercase tracking-wide ${grupo.corDestaque}`}
                        >
                          {grupo.titulo}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          ({grupo.parcelas.length} {grupo.parcelas.length === 1 ? 'item' : 'itens'})
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500">{grupo.subtitulo}</p>
                    </div>
                  </div>

                  <div className="text-right font-mono">
                    <span className="text-[10px] text-slate-500 mr-1">Subtotal do Grupo:</span>
                    <span className="text-xs font-bold text-slate-900">
                      {formatBRL(grupo.totalValor)}
                    </span>
                  </div>
                </div>

                {/* Tabela do Grupo */}
                {!isColapsado && (
                  <div className="overflow-x-auto">
                    {!temItens ? (
                      <div className="p-3 text-center text-[11px] text-slate-400">
                        Nenhum vencimento neste período.
                      </div>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100/70 text-slate-700 border-b border-slate-200 text-[10px] uppercase">
                            <th className="p-2.5 font-semibold">Vencimento</th>
                            <th className="p-2.5 font-semibold">Fornecedor / Descrição</th>
                            <th className="p-2.5 font-semibold">Loja</th>
                            <th className="p-2.5 font-semibold text-center">Parcela</th>
                            <th className="p-2.5 font-semibold text-right">Valor (R$)</th>
                            <th className="p-2.5 font-semibold">Situação / Atraso</th>
                            {podeGerenciar && (
                              <th className="p-2.5 font-semibold text-center">Ação</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {grupo.parcelas.map((parc) => {
                            const dataFmt = formatarDataBR(parc.data_vencimento)
                            const rawNome =
                              parc.fornecedor_nome ||
                              parc.expand?.fornecedor_id?.nome_padronizado ||
                              parc.descricao ||
                              'Despesa / Conta'
                            const nomeFornecedorOuDesc = capitalizarTitulo(rawNome)
                            const siglaLoja =
                              parc.expand?.loja_id?.codigo ||
                              lojas.find((l) => l.id === parc.loja_id)?.codigo ||
                              '—'

                            return (
                              <tr
                                key={parc.id}
                                className={
                                  parc.diasAtraso && parc.diasAtraso > 0
                                    ? 'bg-rose-50/40 hover:bg-rose-50/70 font-medium'
                                    : 'hover:bg-slate-50'
                                }
                              >
                                <td className="p-2.5 font-mono text-slate-900 whitespace-nowrap">
                                  {dataFmt}
                                </td>
                                <td className="p-2.5 font-medium text-slate-800">
                                  <div>
                                    <span className="font-semibold text-slate-900">
                                      {nomeFornecedorOuDesc}
                                    </span>
                                    {parc.observacao && (
                                      <p className="text-[10px] text-slate-500 truncate max-w-sm">
                                        {parc.observacao}
                                      </p>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5 text-slate-700 whitespace-nowrap">
                                  {siglaLoja}
                                </td>
                                <td className="p-2.5 font-mono font-bold text-center text-slate-800 whitespace-nowrap">
                                  {parc.identificador_parcela ||
                                    `${parc.numero_parcela}/${parc.total_parcelas}`}
                                </td>
                                <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {formatBRL(parc.valor)}
                                </td>
                                <td className="p-2.5 text-slate-600 whitespace-nowrap text-[11px]">
                                  {parc.diasAtraso && parc.diasAtraso > 0 ? (
                                    <span className="text-rose-700 font-semibold">
                                      Atrasada ({parc.diasAtraso}{' '}
                                      {parc.diasAtraso === 1 ? 'dia' : 'dias'})
                                    </span>
                                  ) : parc.diasAteVencimento === 0 ? (
                                    <span className="text-amber-700 font-semibold">Vence hoje</span>
                                  ) : (
                                    <span className="text-slate-600">
                                      Pendente (em {parc.diasAteVencimento} dias)
                                    </span>
                                  )}
                                </td>
                                {podeGerenciar && (
                                  <td className="p-2.5 text-center whitespace-nowrap">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => abrirConfirmacaoBaixa(parc)}
                                      className="h-7 text-[11px] gap-1 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border-emerald-300 font-semibold"
                                      title="Dar baixa manual nesta parcela individual"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Pagar
                                    </Button>
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t border-slate-200 text-xs">
                          <tr>
                            <td colSpan={4} className="p-2 font-semibold text-slate-700">
                              Subtotal {grupo.titulo}:
                            </td>
                            <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              {formatBRL(grupo.totalValor)}
                            </td>
                            <td
                              colSpan={podeGerenciar ? 2 : 1}
                              className="p-2 text-[10px] text-slate-500 font-mono"
                            >
                              {grupo.parcelas.length} parcela(s)
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de confirmação de baixa manual */}
      <Dialog open={modalBaixaOpen} onOpenChange={setModalBaixaOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Confirmar Pagamento de Parcela
            </DialogTitle>
          </DialogHeader>

          {parcelaSelecionada && (
            <div className="space-y-3 py-2">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Fornecedor / Descrição:</span>
                  <span className="font-semibold text-slate-900">
                    {parcelaSelecionada.fornecedor_nome ||
                      parcelaSelecionada.expand?.fornecedor_id?.nome_padronizado ||
                      parcelaSelecionada.descricao ||
                      'Conta'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Parcela:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {parcelaSelecionada.identificador_parcela ||
                      `${parcelaSelecionada.numero_parcela}/${parcelaSelecionada.total_parcelas}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Vencimento Original:</span>
                  <span className="font-mono text-slate-800">
                    {formatarDataBR(parcelaSelecionada.data_vencimento)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="font-semibold text-slate-800">Valor a Liquidar:</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {formatBRL(parcelaSelecionada.valor)}
                  </span>
                </div>
              </div>

              <div>
                <Label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-emerald-600" />
                  Data da Baixa / Pagamento Efetivo *
                </Label>
                <Input
                  type="date"
                  value={dataPagamentoInput}
                  onChange={(e) => setDataPagamentoInput(e.target.value)}
                  className="h-8 text-xs font-mono mt-1 bg-white"
                  required
                />
                <span className="text-[10px] text-slate-500 block mt-1">
                  Data registrada como a efetiva liquidação financeira desta parcela.
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalBaixaOpen(false)}
              className="text-xs h-8"
              disabled={salvandoBaixa}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={confirmarBaixa}
              disabled={salvandoBaixa}
              className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {salvandoBaixa ? 'Registrando...' : 'Confirmar Baixa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
