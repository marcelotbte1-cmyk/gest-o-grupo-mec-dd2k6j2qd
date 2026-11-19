import React, { useMemo, useState } from 'react'
import { ComprasPedido, ComprasPedidoItem, normalizarCodigoLojaCompras } from '@/services/compras'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Search, CheckCircle2, XCircle, Clock, Pencil, Trash2, X } from 'lucide-react'

interface AbaHistoricoPedidosProps {
  pedidosHistorico: ComprasPedido[]
  itensHistoricoPorPedido: Record<string, ComprasPedidoItem[]>
  carregando: boolean
  /** Somente o perfil Administrador recebe as ações de editar/excluir (migração 0231). */
  isAdmin?: boolean
  onEditar?: (
    pedido: ComprasPedido,
    dados: { status: ComprasPedido['status']; quantidades: Record<string, number> },
  ) => void | Promise<void>
  onExcluir?: (pedido: ComprasPedido) => void | Promise<void>
}

export const AbaHistoricoPedidos: React.FC<AbaHistoricoPedidosProps> = ({
  pedidosHistorico,
  itensHistoricoPorPedido,
  carregando,
  isAdmin = false,
  onEditar,
  onExcluir,
}) => {
  const [busca, setBusca] = useState('')
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [competenciaFiltro, setCompetenciaFiltro] = useState<string>('todas')
  const [pedidoExpandidoId, setPedidoExpandidoId] = useState<string | null>(null)

  // Edição administrativa: pedido em edição, status escolhido e quantidades por item
  const [pedidoEdicaoId, setPedidoEdicaoId] = useState<string | null>(null)
  const [statusEdicao, setStatusEdicao] = useState<ComprasPedido['status']>('Aberto')
  const [quantidadesEdicao, setQuantidadesEdicao] = useState<Record<string, number>>({})

  const exibirAcoes = isAdmin && (!!onEditar || !!onExcluir)

  // Competências únicas nos pedidos
  const competencias = useMemo(() => {
    const setComps = new Set<string>()
    pedidosHistorico.forEach((p) => {
      if (p.competencia) setComps.add(p.competencia)
    })
    return Array.from(setComps).sort((a, b) => b.localeCompare(a))
  }, [pedidosHistorico])

  // Pedidos filtrados
  const pedidosFiltrados = useMemo(() => {
    return pedidosHistorico.filter((p) => {
      // O codigo cru do banco pode vir como 'Loja 01' — normalizar para casar com o filtro ('L01')
      const codLoja = normalizarCodigoLojaCompras(p.expand?.loja_id?.codigo || '')
      if (lojaFiltro !== 'todas' && codLoja !== lojaFiltro) return false
      if (competenciaFiltro !== 'todas' && p.competencia !== competenciaFiltro) return false
      return true
    })
  }, [pedidosHistorico, lojaFiltro, competenciaFiltro])

  const iniciarEdicao = (ped: ComprasPedido, itens: ComprasPedidoItem[]) => {
    setPedidoEdicaoId(ped.id)
    setStatusEdicao(ped.status)
    const qtds: Record<string, number> = {}
    for (const it of itens) qtds[it.id] = it.quantidade_solicitada
    setQuantidadesEdicao(qtds)
  }

  const cancelarEdicao = () => {
    setPedidoEdicaoId(null)
    setQuantidadesEdicao({})
  }

  const salvarEdicao = async (ped: ComprasPedido) => {
    if (!onEditar) return
    await onEditar(ped, { status: statusEdicao, quantidades: quantidadesEdicao })
    cancelarEdicao()
  }

  const confirmarExclusao = async (ped: ComprasPedido, codLoja: string) => {
    if (!onExcluir) return
    const msg = `Excluir o pedido de ${codLoja} da Semana ${ped.competencia} e TODOS os seus itens? Esta ação não pode ser desfeita.`
    if (window.confirm(msg)) {
      await onExcluir(ped)
      if (pedidoExpandidoId === ped.id) setPedidoExpandidoId(null)
      if (pedidoEdicaoId === ped.id) cancelarEdicao()
    }
  }

  return (
    <div className="space-y-4">
      {/* Filtros do Histórico */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar por item nos pedidos arquivados..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>

        <select
          value={lojaFiltro}
          onChange={(e) => setLojaFiltro(e.target.value)}
          aria-label="Filtrar por Loja"
          className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
        >
          <option value="todas">Todas as Lojas</option>
          <option value="L01">L01</option>
          <option value="L06">L06</option>
          <option value="L11">L11</option>
          <option value="COZ">COZ — Cozinha</option>
        </select>

        <select
          value={competenciaFiltro}
          onChange={(e) => setCompetenciaFiltro(e.target.value)}
          aria-label="Filtrar por Semana"
          className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
        >
          <option value="todas">Todas as Semanas</option>
          {competencias.map((comp) => (
            <option key={comp} value={comp}>
              Semana {comp}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Pedidos do Histórico */}
      <div className="space-y-3">
        {carregando ? (
          <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded bg-white">
            Carregando histórico de pedidos arquivados...
          </div>
        ) : pedidosFiltrados.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded bg-white">
            Nenhum pedido encontrado no histórico para os filtros selecionados.
          </div>
        ) : (
          pedidosFiltrados.map((ped) => {
            const itens = itensHistoricoPorPedido[ped.id] || []
            const itensFiltrados = itens.filter((it) => {
              if (!busca) return true
              const termo = busca.toLowerCase()
              const nome = it.expand?.catalogo_item_id?.item?.toLowerCase() || ''
              const cat = it.expand?.catalogo_item_id?.categoria?.toLowerCase() || ''
              return nome.includes(termo) || cat.includes(termo)
            })

            const total = itens.length
            const entregues = itens.filter((it) => it.situacao === 'Entregue').length
            const faltantes = itens.filter((it) => it.situacao === 'Faltante').length
            const estaExpandido = pedidoExpandidoId === ped.id
            const estaEditando = pedidoEdicaoId === ped.id

            const codLoja = normalizarCodigoLojaCompras(ped.expand?.loja_id?.codigo || '') || 'Loja'
            const nomeLoja = ped.expand?.loja_id?.nome || 'Loja'

            return (
              <div
                key={ped.id}
                className="border border-slate-200 rounded bg-white overflow-hidden text-xs"
              >
                <div
                  onClick={() => setPedidoExpandidoId(estaExpandido ? null : ped.id)}
                  className="bg-slate-50/70 hover:bg-slate-100/70 cursor-pointer p-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900">
                      {codLoja} — {nomeLoja} • Semana {ped.competencia}
                    </p>
                    <p className="text-slate-500 text-[11px]">
                      Status: <strong className="text-slate-700">{ped.status}</strong> •
                      Solicitados: {total} itens ({entregues} entregues, {faltantes} faltantes)
                    </p>
                  </div>

                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {exibirAcoes && !estaEditando && (
                      <>
                        {!!onEditar && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 text-[11px] px-2"
                            onClick={(e) => {
                              e.stopPropagation()
                              setPedidoExpandidoId(ped.id)
                              iniciarEdicao(ped, itens)
                            }}
                          >
                            <Pencil className="w-3 h-3 mr-1" />
                            Editar
                          </Button>
                        )}
                        {!!onExcluir && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 text-[11px] px-2 text-rose-700 border-rose-200 hover:bg-rose-50"
                            onClick={(e) => {
                              e.stopPropagation()
                              confirmarExclusao(ped, codLoja)
                            }}
                          >
                            <Trash2 className="w-3 h-3 mr-1" />
                            Excluir
                          </Button>
                        )}
                      </>
                    )}
                    {estaEditando && (
                      <>
                        <select
                          value={statusEdicao}
                          onChange={(e) =>
                            setStatusEdicao(e.target.value as ComprasPedido['status'])
                          }
                          aria-label="Status do pedido"
                          className="h-6 text-[11px] border border-slate-200 rounded px-1.5 bg-white text-slate-800 font-medium"
                        >
                          <option value="Aberto">Aberto</option>
                          <option value="Enviado">Enviado</option>
                          <option value="Concluído">Concluído</option>
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          onClick={(e) => {
                            e.stopPropagation()
                            salvarEdicao(ped)
                          }}
                        >
                          Salvar
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          onClick={(e) => {
                            e.stopPropagation()
                            cancelarEdicao()
                          }}
                        >
                          <X className="w-3 h-3 mr-1" />
                          Cancelar
                        </Button>
                      </>
                    )}
                    <span className="text-[11px] font-medium text-slate-500">
                      {estaExpandido ? 'Ocultar itens ▲' : 'Ver itens do pedido ▼'}
                    </span>
                  </div>
                </div>

                {estaExpandido && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs divide-y divide-slate-100">
                      <thead className="bg-slate-100/50 text-[11px] font-bold text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-1.5">CATEGORIA</th>
                          <th className="px-3 py-1.5">ITEM / MATERIAL</th>
                          <th className="px-3 py-1.5 text-right">
                            {estaEditando ? 'SOLICITADO (EDITÁVEL)' : 'SOLICITADO'}
                          </th>
                          <th className="px-3 py-1.5">SITUAÇÃO</th>
                          <th className="px-3 py-1.5 text-right">ENTREGUE</th>
                          <th className="px-3 py-1.5">DATA ENTREGA</th>
                          <th className="px-3 py-1.5">OBSERVAÇÃO</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {itensFiltrados.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-3 py-4 text-center text-slate-400">
                              Nenhum item encontrado.
                            </td>
                          </tr>
                        ) : (
                          itensFiltrados.map((it) => {
                            const catItem = it.expand?.catalogo_item_id
                            const nome = catItem?.item || 'Item'
                            const cat = catItem?.categoria || 'Geral'
                            const un = catItem?.unidade || 'UN'

                            return (
                              <tr key={it.id}>
                                <td className="px-3 py-1.5 text-slate-500">{cat}</td>
                                <td className="px-3 py-1.5 font-medium text-slate-900">{nome}</td>
                                <td className="px-3 py-1.5 text-right">
                                  {estaEditando ? (
                                    <Input
                                      type="number"
                                      min={0}
                                      value={quantidadesEdicao[it.id] ?? it.quantidade_solicitada}
                                      onChange={(e) =>
                                        setQuantidadesEdicao((prev) => ({
                                          ...prev,
                                          [it.id]: Number(e.target.value) || 0,
                                        }))
                                      }
                                      className="h-6 w-20 text-xs text-right ml-auto"
                                    />
                                  ) : (
                                    `${it.quantidade_solicitada} ${un}`
                                  )}
                                </td>
                                <td className="px-3 py-1.5">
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
                                <td className="px-3 py-1.5 text-right">
                                  {it.situacao === 'Entregue'
                                    ? `${it.quantidade_entregue ?? it.quantidade_solicitada} ${un}`
                                    : '—'}
                                </td>
                                <td className="px-3 py-1.5 text-slate-500">
                                  {it.data_entrega
                                    ? it.data_entrega.slice(0, 10).split('-').reverse().join('/')
                                    : '—'}
                                </td>
                                <td className="px-3 py-1.5 text-slate-500 max-w-xs truncate">
                                  {it.observacao || '—'}
                                </td>
                              </tr>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export default AbaHistoricoPedidos
