import React, { useMemo, useState } from 'react'
import {
  ComprasPedido,
  ComprasPedidoItem,
  concluirPedidoSemana,
  reabrirPedidoSemana,
} from '@/services/compras'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CheckCircle2, XCircle, Clock, Check, RotateCcw, Search, Filter } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { ModalConferirItem } from './ModalConferirItem'

interface AbaPedidosSemanaProps {
  pedidos: ComprasPedido[]
  itensPorPedido: Record<string, ComprasPedidoItem[]>
  competencia: string
  carregando: boolean
  onRecarregar: () => void
}

export const AbaPedidosSemana: React.FC<AbaPedidosSemanaProps> = ({
  pedidos,
  itensPorPedido,
  competencia,
  carregando,
  onRecarregar,
}) => {
  const { toast } = useToast()
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [busca, setBusca] = useState('')
  const [itemSelecionadoParaConferir, setItemSelecionadoParaConferir] =
    useState<ComprasPedidoItem | null>(null)
  const [modalConferirAberto, setModalConferirAberto] = useState(false)
  const [concluindoId, setConcluindoId] = useState<string | null>(null)
  const [reabrindoId, setReabrindoId] = useState<string | null>(null)

  // Pedidos filtrados por loja
  const pedidosFiltrados = useMemo(() => {
    return pedidos.filter((p) => {
      const codLoja = p.expand?.loja_id?.codigo || ''
      if (lojaFiltro !== 'todas' && codLoja !== lojaFiltro) return false
      return true
    })
  }, [pedidos, lojaFiltro])

  const handleConcluir = async (pedidoId: string) => {
    try {
      setConcluindoId(pedidoId)
      await concluirPedidoSemana(pedidoId)
      toast({
        title: 'Pedido concluído',
        description: 'O status do pedido semanal foi marcado como Concluído.',
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao concluir pedido',
        description: err.message || 'Falha ao concluir o pedido.',
        variant: 'destructive',
      })
    } finally {
      setConcluindoId(null)
    }
  }

  const handleReabrir = async (pedidoId: string) => {
    try {
      setReabrindoId(pedidoId)
      await reabrirPedidoSemana(pedidoId)
      toast({
        title: 'Pedido reaberto',
        description: 'O status voltou para Aberto para ajustes.',
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao reabrir pedido',
        description: err.message || 'Falha na reabertura do pedido.',
        variant: 'destructive',
      })
    } finally {
      setReabrindoId(null)
    }
  }

  const abrirModalConferir = (item: ComprasPedidoItem) => {
    setItemSelecionadoParaConferir(item)
    setModalConferirAberto(true)
  }

  return (
    <div className="space-y-4">
      {/* Filtros da visão consolidada */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar item ou observação nos pedidos..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={lojaFiltro}
              onChange={(e) => setLojaFiltro(e.target.value)}
              aria-label="Filtrar por Loja"
              className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
            >
              <option value="todas">Todas as Lojas (L01, L06, L11)</option>
              <option value="L01">L01 — Loja 01</option>
              <option value="L06">L06 — Loja 06</option>
              <option value="L11">L11 — Loja 11</option>
            </select>
          </div>
        </div>

        <p className="text-slate-500 text-xs shrink-0">
          Competência de entrega: <strong className="text-slate-800">{competencia}</strong>
        </p>
      </div>

      {/* Lista de Pedidos Consolidados */}
      <div className="space-y-4">
        {carregando ? (
          <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded bg-white">
            Carregando pedidos consolidados da semana...
          </div>
        ) : pedidosFiltrados.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded bg-white">
            Nenhum pedido encontrado para a semana {competencia} com o filtro selecionado.
          </div>
        ) : (
          pedidosFiltrados.map((ped) => {
            const itens = itensPorPedido[ped.id] || []
            const itensFiltrados = itens.filter((it) => {
              if (!busca) return true
              const termo = busca.toLowerCase()
              const nome = it.expand?.catalogo_item_id?.item?.toLowerCase() || ''
              const cat = it.expand?.catalogo_item_id?.categoria?.toLowerCase() || ''
              const obs = it.observacao?.toLowerCase() || ''
              return nome.includes(termo) || cat.includes(termo) || obs.includes(termo)
            })

            const totalSolicitados = itens.length
            const entregues = itens.filter((it) => it.situacao === 'Entregue').length
            const faltantes = itens.filter((it) => it.situacao === 'Faltante').length
            const pendentes = itens.filter((it) => it.situacao === 'Pendente').length

            const codLoja = ped.expand?.loja_id?.codigo || 'Loja'
            const nomeLoja = ped.expand?.loja_id?.nome || 'Loja'

            return (
              <div
                key={ped.id}
                className="border border-slate-200 rounded bg-white overflow-hidden shadow-xs"
              >
                {/* Cabeçalho do Pedido da Loja */}
                <div className="bg-slate-50 border-b border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900 text-sm">
                      {codLoja} — {nomeLoja}
                    </p>
                    <p className="text-slate-500 text-[11px]">
                      Status:{' '}
                      <span
                        className={`font-semibold ${
                          ped.status === 'Concluído'
                            ? 'text-emerald-700'
                            : ped.status === 'Enviado'
                              ? 'text-blue-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {ped.status}
                      </span>{' '}
                      • Resumo: {totalSolicitados} itens solicitados ({entregues} entregues,{' '}
                      {faltantes} faltantes, {pendentes} pendentes)
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {ped.status !== 'Concluído' ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={concluindoId === ped.id}
                        onClick={() => handleConcluir(ped.id)}
                        className="h-8 text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                      >
                        <Check className="w-3.5 h-3.5 mr-1" />
                        {concluindoId === ped.id ? 'Concluindo...' : 'Concluir Pedido'}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reabrindoId === ped.id}
                        onClick={() => handleReabrir(ped.id)}
                        className="h-8 text-xs text-amber-700 border-amber-300 hover:bg-amber-50 font-medium"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1" />
                        {reabrindoId === ped.id ? 'Reabrindo...' : 'Reabrir Pedido'}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Grade de Itens do Pedido */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs divide-y divide-slate-100">
                    <thead className="bg-slate-100/60 text-[11px] font-bold text-slate-700 uppercase">
                      <tr>
                        <th className="px-3 py-2">CATEGORIA</th>
                        <th className="px-3 py-2">ITEM / MATERIAL</th>
                        <th className="px-3 py-2 text-right">SOLICITADO</th>
                        <th className="px-3 py-2">SITUAÇÃO</th>
                        <th className="px-3 py-2 text-right">ENTREGUE</th>
                        <th className="px-3 py-2">DATA ENTREGA</th>
                        <th className="px-3 py-2">OBSERVAÇÃO</th>
                        <th className="px-3 py-2 text-center">AÇÕES</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {itensFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                            {itens.length === 0
                              ? 'Nenhum item solicitado neste pedido.'
                              : 'Nenhum item corresponde ao termo pesquisado.'}
                          </td>
                        </tr>
                      ) : (
                        itensFiltrados.map((it) => {
                          const catItem = it.expand?.catalogo_item_id
                          const nomeItem = catItem?.item || 'Item'
                          const categoria = catItem?.categoria || 'Geral'
                          const unidade = catItem?.unidade || 'UN'

                          return (
                            <tr key={it.id} className="hover:bg-slate-50/50">
                              <td className="px-3 py-2 text-slate-500">{categoria}</td>
                              <td className="px-3 py-2 font-medium text-slate-900">{nomeItem}</td>
                              <td className="px-3 py-2 text-right font-semibold">
                                {it.quantidade_solicitada} {unidade}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex items-center gap-1 font-semibold ${
                                    it.situacao === 'Entregue'
                                      ? 'text-emerald-700'
                                      : it.situacao === 'Faltante'
                                        ? 'text-rose-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {it.situacao === 'Entregue' && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                  )}
                                  {it.situacao === 'Faltante' && (
                                    <XCircle className="w-3.5 h-3.5 text-rose-600" />
                                  )}
                                  {it.situacao === 'Pendente' && (
                                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  )}
                                  {it.situacao}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {it.situacao === 'Entregue'
                                  ? `${it.quantidade_entregue ?? it.quantidade_solicitada} ${unidade}`
                                  : '—'}
                              </td>
                              <td className="px-3 py-2 text-slate-500">
                                {it.data_entrega
                                  ? it.data_entrega.slice(0, 10).split('-').reverse().join('/')
                                  : '—'}
                              </td>
                              <td className="px-3 py-2 text-slate-500 max-w-xs truncate">
                                {it.observacao || '—'}
                              </td>
                              <td className="px-3 py-2 text-center">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => abrirModalConferir(it)}
                                  className="h-7 text-[11px] px-2"
                                >
                                  Conferir
                                </Button>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Modal de conferência de entrega do item */}
      <ModalConferirItem
        aberto={modalConferirAberto}
        onOpenChange={setModalConferirAberto}
        item={itemSelecionadoParaConferir}
        onSucesso={() => {
          onRecarregar()
        }}
      />
    </div>
  )
}

export default AbaPedidosSemana
