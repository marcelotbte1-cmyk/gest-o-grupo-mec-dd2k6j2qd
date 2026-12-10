import React, { useMemo, useState } from 'react'
import { Search, Eye, Pencil, Trash2, X, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  LimpezaPedido,
  LimpezaPedidoItem,
  StatusPedidoLimpeza,
} from '@/services/limpezaMensalPedidosService'
import { normalizarCodigoLojaLimpeza, rotuloCompetenciaMensal } from '@/services/limpezaMensalTipos'

interface AbaHistoricoPedidosProps {
  pedidos: LimpezaPedido[]
  itensPorPedido: Record<string, LimpezaPedidoItem[]>
  carregando: boolean
  /** Somente o perfil Administrador recebe as ações de editar/excluir (migração 0231). */
  isAdmin?: boolean
  onEditar?: (
    pedido: LimpezaPedido,
    dados: { status: StatusPedidoLimpeza; quantidades: Record<string, number> },
  ) => void | Promise<void>
  onExcluir?: (pedido: LimpezaPedido) => void | Promise<void>
}

const corStatus: Record<string, string> = {
  Aberto: 'text-amber-700',
  Enviado: 'text-blue-700',
  Concluído: 'text-emerald-700',
}

export const AbaHistoricoPedidos: React.FC<AbaHistoricoPedidosProps> = ({
  pedidos,
  itensPorPedido,
  carregando,
  isAdmin = false,
  onEditar,
  onExcluir,
}) => {
  type CampoOrdenacaoHistorico =
    | 'loja'
    | 'competencia'
    | 'status'
    | 'itens'
    | 'criado_por'
    | 'enviado_em'

  const [busca, setBusca] = useState('')
  const [colunaOrdenacao, setColunaOrdenacao] = useState<CampoOrdenacaoHistorico | null>(null)
  const [direcaoOrdenacao, setDirecaoOrdenacao] = useState<'asc' | 'desc'>('asc')

  const alternarOrdenacao = (campo: CampoOrdenacaoHistorico) => {
    if (colunaOrdenacao === campo) {
      setDirecaoOrdenacao((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setColunaOrdenacao(campo)
      setDirecaoOrdenacao('asc')
    }
  }
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [competenciaFiltro, setCompetenciaFiltro] = useState<string>('todas')
  const [pedidoDetalhe, setPedidoDetalhe] = useState<LimpezaPedido | null>(null)
  const [modalAberto, setModalAberto] = useState(false)

  // Edição administrativa: pedido em edição, status escolhido e quantidades por item
  const [pedidoEdicaoId, setPedidoEdicaoId] = useState<string | null>(null)
  const [statusEdicao, setStatusEdicao] = useState<StatusPedidoLimpeza>('Aberto')
  const [quantidadesEdicao, setQuantidadesEdicao] = useState<Record<string, number>>({})

  const exibirAcoes = isAdmin && (!!onEditar || !!onExcluir)

  const competenciasDisponiveis = useMemo(() => {
    const set = new Set<string>()
    for (const p of pedidos) if (p.competencia) set.add(p.competencia)
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [pedidos])

  const pedidosFiltrados = useMemo(() => {
    return pedidos.filter((p) => {
      if (statusFiltro !== 'todos' && p.status !== statusFiltro) return false
      if (competenciaFiltro !== 'todas' && p.competencia !== competenciaFiltro) return false
      if (busca) {
        const t = busca.toLowerCase()
        const nomeLoja = (p.expand?.loja_id?.nome || '').toLowerCase()
        // Normaliza o codigo cru do banco ('Loja 01' => 'l01') para a busca casar
        const codigoLoja = normalizarCodigoLojaLimpeza(
          p.expand?.loja_id?.codigo || '',
        ).toLowerCase()
        const usuario = (p.expand?.criado_por_id?.name || '').toLowerCase()
        if (!nomeLoja.includes(t) && !codigoLoja.includes(t) && !usuario.includes(t)) return false
      }
      return true
    })
  }, [pedidos, busca, statusFiltro, competenciaFiltro])

  const pedidosOrdenados = useMemo(() => {
    if (!colunaOrdenacao) return pedidosFiltrados
    const lista = [...pedidosFiltrados]
    lista.sort((a, b) => {
      let cmp = 0
      switch (colunaOrdenacao) {
        case 'loja': {
          const codA = normalizarCodigoLojaLimpeza(a.expand?.loja_id?.codigo || '')
          const codB = normalizarCodigoLojaLimpeza(b.expand?.loja_id?.codigo || '')
          cmp = codA.localeCompare(codB)
          break
        }
        case 'competencia':
          cmp = (a.competencia || '').localeCompare(b.competencia || '')
          break
        case 'status':
          cmp = (a.status || '').localeCompare(b.status || '')
          break
        case 'itens': {
          const itensA = (itensPorPedido[a.id] || []).length
          const itensB = (itensPorPedido[b.id] || []).length
          cmp = itensA - itensB
          break
        }
        case 'criado_por':
          cmp = (a.expand?.criado_por_id?.name || '').localeCompare(
            b.expand?.criado_por_id?.name || '',
          )
          break
        case 'enviado_em':
          cmp = (a.enviado_em || '').localeCompare(b.enviado_em || '')
          break
      }
      return direcaoOrdenacao === 'asc' ? cmp : -cmp
    })
    return lista
  }, [pedidosFiltrados, colunaOrdenacao, direcaoOrdenacao, itensPorPedido])

  const renderIconeOrdenacao = (campo: CampoOrdenacaoHistorico) => {
    if (colunaOrdenacao !== campo) {
      return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-60 ml-1 inline" />
    }
    return direcaoOrdenacao === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-amber-700 ml-1 inline" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-700 ml-1 inline" />
    )
  }

  const abrirDetalhe = (p: LimpezaPedido) => {
    setPedidoDetalhe(p)
    setModalAberto(true)
  }

  const iniciarEdicao = (p: LimpezaPedido) => {
    const itens = itensPorPedido[p.id] || []
    const qtds: Record<string, number> = {}
    for (const it of itens) qtds[it.id] = it.quantidade_solicitada
    setQuantidadesEdicao(qtds)
    setStatusEdicao(p.status)
    setPedidoEdicaoId(p.id)
  }

  const cancelarEdicao = () => {
    setPedidoEdicaoId(null)
    setQuantidadesEdicao({})
  }

  const salvarEdicao = async (p: LimpezaPedido) => {
    if (!onEditar) return
    await onEditar(p, { status: statusEdicao, quantidades: quantidadesEdicao })
    cancelarEdicao()
  }

  const confirmarExclusao = async (p: LimpezaPedido) => {
    if (!onExcluir) return
    const cod = normalizarCodigoLojaLimpeza(p.expand?.loja_id?.codigo || '') || 'Loja'
    const msg = `Excluir o pedido de ${cod} de ${rotuloCompetenciaMensal(p.competencia)} e TODOS os seus itens? Esta ação não pode ser desfeita.`
    if (window.confirm(msg)) {
      await onExcluir(p)
      if (pedidoEdicaoId === p.id) cancelarEdicao()
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar loja ou usuário..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select
          value={statusFiltro}
          onChange={(e) => setStatusFiltro(e.target.value)}
          aria-label="Filtrar por status"
          className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700 font-medium"
        >
          <option value="todos">Todos os Status</option>
          <option value="Aberto">Aberto</option>
          <option value="Enviado">Enviado</option>
          <option value="Concluído">Concluído</option>
        </select>
        <select
          value={competenciaFiltro}
          onChange={(e) => setCompetenciaFiltro(e.target.value)}
          aria-label="Filtrar por competência"
          className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700 font-medium"
        >
          <option value="todas">Todas as Competências</option>
          {competenciasDisponiveis.map((c) => (
            <option key={c} value={c}>
              {rotuloCompetenciaMensal(c)}
            </option>
          ))}
        </select>
      </div>

      <div className="border border-slate-200 rounded bg-white overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-slate-200">
            <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
              <tr>
                <th
                  className="px-3 py-2 cursor-pointer hover:bg-slate-200/70 select-none whitespace-nowrap"
                  onClick={() => alternarOrdenacao('loja')}
                >
                  Loja {renderIconeOrdenacao('loja')}
                </th>
                <th
                  className="px-3 py-2 cursor-pointer hover:bg-slate-200/70 select-none whitespace-nowrap"
                  onClick={() => alternarOrdenacao('competencia')}
                >
                  Competência {renderIconeOrdenacao('competencia')}
                </th>
                <th
                  className="px-3 py-2 text-center cursor-pointer hover:bg-slate-200/70 select-none whitespace-nowrap"
                  onClick={() => alternarOrdenacao('status')}
                >
                  Status {renderIconeOrdenacao('status')}
                </th>
                <th
                  className="px-3 py-2 text-center cursor-pointer hover:bg-slate-200/70 select-none whitespace-nowrap"
                  onClick={() => alternarOrdenacao('itens')}
                >
                  Itens {renderIconeOrdenacao('itens')}
                </th>
                <th
                  className="px-3 py-2 cursor-pointer hover:bg-slate-200/70 select-none whitespace-nowrap"
                  onClick={() => alternarOrdenacao('criado_por')}
                >
                  Criado por {renderIconeOrdenacao('criado_por')}
                </th>
                <th
                  className="px-3 py-2 cursor-pointer hover:bg-slate-200/70 select-none whitespace-nowrap"
                  onClick={() => alternarOrdenacao('enviado_em')}
                >
                  Enviado em {renderIconeOrdenacao('enviado_em')}
                </th>
                <th className="px-2 py-2 text-center w-16">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {carregando ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Carregando histórico...
                  </td>
                </tr>
              ) : pedidosOrdenados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Nenhum pedido encontrado no histórico.
                  </td>
                </tr>
              ) : (
                pedidosOrdenados.map((p) => {
                  const itens = itensPorPedido[p.id] || []
                  const estaEditando = pedidoEdicaoId === p.id
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3 py-1.5 font-medium text-slate-900">
                        {p.expand?.loja_id?.codigo || '—'} — {p.expand?.loja_id?.nome || '—'}
                      </td>
                      <td className="px-3 py-1.5">{rotuloCompetenciaMensal(p.competencia)}</td>
                      <td
                        className={`px-3 py-1.5 text-center font-semibold ${corStatus[p.status] || ''}`}
                      >
                        {p.status}
                      </td>
                      <td className="px-3 py-1.5 text-center">{itens.length}</td>
                      <td className="px-3 py-1.5 text-slate-600">
                        {p.expand?.criado_por_id?.name || '—'}
                      </td>
                      <td className="px-3 py-1.5 text-slate-600">
                        {p.enviado_em ? new Date(p.enviado_em).toLocaleDateString('pt-BR') : '—'}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          {estaEditando ? (
                            <>
                              <select
                                value={statusEdicao}
                                onChange={(e) =>
                                  setStatusEdicao(e.target.value as StatusPedidoLimpeza)
                                }
                                aria-label="Status do pedido"
                                className="h-6 text-[11px] border border-slate-200 rounded px-1 bg-white text-slate-800 font-medium"
                              >
                                <option value="Aberto">Aberto</option>
                                <option value="Enviado">Enviado</option>
                                <option value="Concluído">Concluído</option>
                              </select>
                              <Button
                                type="button"
                                size="sm"
                                className="h-6 text-[11px] px-1.5"
                                onClick={() => salvarEdicao(p)}
                              >
                                Salvar
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-6 text-[11px] px-1.5"
                                onClick={cancelarEdicao}
                              >
                                <X className="w-3 h-3" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => abrirDetalhe(p)}
                                className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50"
                                title="Ver detalhes do pedido"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {exibirAcoes && !!onEditar && (
                                <button
                                  type="button"
                                  onClick={() => iniciarEdicao(p)}
                                  className="p-1 rounded text-slate-400 hover:text-amber-700 hover:bg-amber-50"
                                  title="Editar pedido (status e quantidades)"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {exibirAcoes && !!onExcluir && (
                                <button
                                  type="button"
                                  onClick={() => confirmarExclusao(p)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                                  title="Excluir pedido e seus itens"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Pedido {pedidoDetalhe?.expand?.loja_id?.codigo || ''} —{' '}
              {pedidoDetalhe ? rotuloCompetenciaMensal(pedidoDetalhe.competencia) : ''}
            </DialogTitle>
            <DialogDescription>
              Status: {pedidoDetalhe?.status || ''} • Itens solicitados no mês
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto border border-slate-200 rounded">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase sticky top-0">
                <tr>
                  <th className="px-3 py-1.5">Item</th>
                  <th className="px-3 py-1.5">Fornecedor</th>
                  <th className="px-2 py-1.5 text-center">Qtd</th>
                  <th className="px-2 py-1.5 text-center">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(pedidoDetalhe ? itensPorPedido[pedidoDetalhe.id] || [] : []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                      Nenhum item neste pedido.
                    </td>
                  </tr>
                ) : (
                  (pedidoDetalhe ? itensPorPedido[pedidoDetalhe.id] || [] : []).map((it) => (
                    <tr key={it.id}>
                      <td className="px-3 py-1.5 font-medium">
                        {it.expand?.catalogo_item_id?.item || '—'}
                      </td>
                      <td className="px-3 py-1.5 text-slate-600">
                        {it.expand?.catalogo_item_id?.fornecedor || '—'}
                      </td>
                      <td className="px-2 py-1.5 text-center font-semibold">
                        {it.quantidade_solicitada}
                      </td>
                      <td className="px-2 py-1.5 text-center">{it.situacao}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AbaHistoricoPedidos
