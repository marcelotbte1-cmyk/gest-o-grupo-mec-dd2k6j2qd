import React, { useMemo, useState } from 'react'
import { Search, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { LimpezaPedido, LimpezaPedidoItem } from '@/services/limpezaMensalPedidosService'
import { normalizarCodigoLojaLimpeza, rotuloCompetenciaMensal } from '@/services/limpezaMensalTipos'

interface AbaHistoricoPedidosProps {
  pedidos: LimpezaPedido[]
  itensPorPedido: Record<string, LimpezaPedidoItem[]>
  carregando: boolean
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
}) => {
  const [busca, setBusca] = useState('')
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [competenciaFiltro, setCompetenciaFiltro] = useState<string>('todas')
  const [pedidoDetalhe, setPedidoDetalhe] = useState<LimpezaPedido | null>(null)
  const [modalAberto, setModalAberto] = useState(false)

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

  const abrirDetalhe = (p: LimpezaPedido) => {
    setPedidoDetalhe(p)
    setModalAberto(true)
  }

  const itensDetalhe = pedidoDetalhe ? itensPorPedido[pedidoDetalhe.id] || [] : []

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
                <th className="px-3 py-2">Loja</th>
                <th className="px-3 py-2">Competência</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-center">Itens</th>
                <th className="px-3 py-2">Criado por</th>
                <th className="px-3 py-2">Enviado em</th>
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
              ) : pedidosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Nenhum pedido encontrado no histórico.
                  </td>
                </tr>
              ) : (
                pedidosFiltrados.map((p) => {
                  const itens = itensPorPedido[p.id] || []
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
                        <button
                          type="button"
                          onClick={() => abrirDetalhe(p)}
                          className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50"
                          title="Ver detalhes do pedido"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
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
                {itensDetalhe.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                      Nenhum item neste pedido.
                    </td>
                  </tr>
                ) : (
                  itensDetalhe.map((it) => (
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
