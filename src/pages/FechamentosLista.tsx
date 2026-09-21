import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Fechamento } from '@/types'
import { Receipt, Calendar, Plus, Filter, Eye, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const FechamentosLista: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, lojasAutorizadas, can, isAdmin } = useAuth()
  const [fechamentos, setFechamentos] = useState<Fechamento[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [dataInicio, setDataInicio] = useState<string>('')
  const [dataFim, setDataFim] = useState<string>('')
  const [lojaFiltro, setLojaFiltro] = useState<string>('')

  const carregarFechamentos = async () => {
    try {
      setLoading(true)
      const filters: string[] = []

      if (!canAccessAllStores && lojaAtiva) {
        filters.push(`loja_id = '${lojaAtiva.id}'`)
      } else if (lojaFiltro) {
        filters.push(`loja_id = '${lojaFiltro}'`)
      }

      if (statusFiltro !== 'todos') {
        filters.push(`status = '${statusFiltro}'`)
      }

      if (dataInicio) {
        filters.push(`data >= '${dataInicio}'`)
      }
      if (dataFim) {
        filters.push(`data <= '${dataFim}'`)
      }

      const filterStr = filters.join(' && ')

      const res = await pb.collection('fechamentos').getList<Fechamento>(1, 50, {
        filter: filterStr || undefined,
        expand: 'loja_id,pdv_id',
        sort: '-data',
      })
      setFechamentos(res.items)
    } catch (err) {
      console.error('Erro ao carregar fechamentos:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarFechamentos()
  }, [lojaAtiva, statusFiltro, dataInicio, dataFim, lojaFiltro])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Aprovado':
        return <Badge className="bg-emerald-600 text-white text-[10px]">Aprovado</Badge>
      case 'Conciliado':
        return <Badge className="bg-blue-600 text-white text-[10px]">Conciliado</Badge>
      case 'Divergência':
        return <Badge className="bg-red-600 text-white text-[10px]">Divergência</Badge>
      case 'Enviado pela loja':
        return <Badge className="bg-amber-600 text-white text-[10px]">Enviado</Badge>
      case 'Em conferência':
        return <Badge className="bg-purple-600 text-white text-[10px]">Em conferência</Badge>
      default:
        return (
          <Badge variant="secondary" className="text-[10px]">
            {status}
          </Badge>
        )
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-6 h-6 text-amber-600" />
            Histórico de Fechamentos
          </h1>
          <p className="text-xs text-slate-500">
            Registro unificado de fechamentos diários, totais, tickets e situação de conferência
          </p>
        </div>

        {(isAdmin || can('fechamentos', 'criar')) && (
          <Link to="/fechamento/novo">
            <Button className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm">
              <Plus className="w-4 h-4 mr-1.5" /> Novo Fechamento
            </Button>
          </Link>
        )}
      </div>

      {/* Barra de Filtros */}
      <Card className="border-slate-200 shadow-sm p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          {canAccessAllStores && (
            <div className="space-y-1">
              <label className="text-slate-600 font-medium">Filtrar por Loja</label>
              <select
                value={lojaFiltro}
                onChange={(e) => setLojaFiltro(e.target.value)}
                className="w-full h-8 px-2 rounded border border-slate-200 bg-white"
              >
                <option value="">Todas as 11 Lojas</option>
                {lojasAutorizadas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} - {l.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Status</label>
            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white"
            >
              <option value="todos">Todos os Status</option>
              <option value="Em preenchimento">Em preenchimento</option>
              <option value="Enviado pela loja">Enviado pela loja</option>
              <option value="Em conferência">Em conferência</option>
              <option value="Conciliado">Conciliado</option>
              <option value="Divergência">Divergência</option>
              <option value="Aprovado">Aprovado</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Inicial</label>
            <Input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Final</label>
            <Input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>
        </div>
      </Card>

      {/* Tabela de Fechamentos */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Loja</th>
                <th className="p-3">PDV</th>
                <th className="p-3 text-right">Total do Dia</th>
                <th className="p-3 text-right">Total PDV</th>
                <th className="p-3 text-center">Tickets</th>
                <th className="p-3 text-right">Ticket Médio</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    Carregando histórico...
                  </td>
                </tr>
              ) : fechamentos.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    Nenhum fechamento encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                fechamentos.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-medium text-slate-900 whitespace-nowrap">
                      {f.data.split('T')[0]}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-800">
                        {f.expand?.loja_id?.codigo}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {f.expand?.loja_id?.nome}
                      </span>
                    </td>
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {f.expand?.pdv_id?.codigo || 'PDV01'}
                    </td>
                    <td className="p-3 text-right font-bold text-slate-900">
                      {formatBRL(f.total_dia)}
                    </td>
                    <td className="p-3 text-right font-medium text-slate-600">
                      {formatBRL(f.total_pdv)}
                    </td>
                    <td className="p-3 text-center text-slate-700">{f.quantidade_tickets}</td>
                    <td className="p-3 text-right text-slate-700 font-mono">
                      {formatBRL(f.ticket_medio)}
                    </td>
                    <td className="p-3 text-center">{getStatusBadge(f.status)}</td>
                    <td className="p-3 text-center">
                      <Link to={`/fechamento/${f.id}`}>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-slate-600 hover:text-amber-700"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" /> Ver
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
export default FechamentosLista
