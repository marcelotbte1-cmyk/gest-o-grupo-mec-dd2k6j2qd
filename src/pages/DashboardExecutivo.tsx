import React, { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import type { Loja, Fechamento, Empresa } from '@/types'
import { BarChart3, Building2, TrendingUp, Store, Target, Users, Calendar } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export const DashboardExecutivo: React.FC = () => {
  const [lojas, setLojas] = useState<Loja[]>([])
  const [fechamentos, setFechamentos] = useState<Fechamento[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [loading, setLoading] = useState(true)
  const [periodo, setPeriodo] = useFiltroPersistente<string>(
    'dashboard_executivo',
    'periodo',
    new Date().toISOString().substring(0, 7),
  )

  useEffect(() => {
    const carregarExecutivo = async () => {
      try {
        setLoading(true)
        const ljs = await pb.collection('lojas').getFullList<Loja>({
          sort: 'codigo',
          expand: 'empresa_id',
        })
        setLojas(ljs)

        const emps = await pb.collection('empresas').getFullList<Empresa>({
          sort: 'cnpj',
        })
        setEmpresas(emps)

        const fechs = await pb.collection('fechamentos').getFullList<Fechamento>({
          filter: `data >= '${periodo}-01' && data <= '${periodo}-31'`,
        })
        setFechamentos(fechs)
      } catch (err) {
        console.error('Erro dashboard executivo:', err)
      } finally {
        setLoading(false)
      }
    }
    carregarExecutivo()
  }, [periodo])

  const faturamentoTotalGrupo = fechamentos.reduce((acc, f) => acc + (f.total_dia || 0), 0)
  const totalTicketsGrupo = fechamentos.reduce((acc, f) => acc + (f.quantidade_tickets || 0), 0)
  const ticketMedioGrupo = totalTicketsGrupo > 0 ? faturamentoTotalGrupo / totalTicketsGrupo : 0

  // Faturamento por loja e ranking
  const rankingLojas = lojas
    .map((l) => {
      const fechsLoja = fechamentos.filter((f) => f.loja_id === l.id)
      const fat = fechsLoja.reduce((acc, f) => acc + (f.total_dia || 0), 0)
      const tks = fechsLoja.reduce((acc, f) => acc + (f.quantidade_tickets || 0), 0)
      return {
        loja: l,
        faturamento: fat,
        tickets: tks,
        ticketMedio: tks > 0 ? fat / tks : 0,
      }
    })
    .sort((a, b) => b.faturamento - a.faturamento)

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-amber-600" />
            Dashboard Executivo — Visão Consolidada do Grupo MeC
          </h1>
          <p className="text-xs text-slate-500">
            Performance integrada das 11 Lojas e 11 CNPJs (Taubaté e Pindamonhangaba)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value)}
            className="text-xs h-9 px-2.5 rounded-md border border-slate-200 bg-white"
          />
        </div>
      </div>

      {/* KPI Cards Globais */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Faturamento Consolidado ({periodo})
          </span>
          <div className="text-2xl font-bold text-amber-700">
            {formatBRL(faturamentoTotalGrupo)}
          </div>
          <span className="text-[11px] text-slate-500">Total apurado no Grupo MeC</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Tickets Consolidados
          </span>
          <div className="text-2xl font-bold text-slate-900">
            {totalTicketsGrupo.toLocaleString('pt-BR')}
          </div>
          <span className="text-[11px] text-slate-500">Atendimentos no mês</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Ticket Médio do Grupo
          </span>
          <div className="text-2xl font-bold text-emerald-600">{formatBRL(ticketMedioGrupo)}</div>
          <span className="text-[11px] text-slate-500">Média geral das operações</span>
        </Card>
      </div>

      {/* Ranking de Faturamento por Loja */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Ranking de Lojas — Faturamento ({periodo})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Desempenho comparativo entre todas as 11 unidades do grupo
            </CardDescription>
          </div>
          <Badge variant="secondary" className="text-xs font-mono">
            {lojas.length} Lojas
          </Badge>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3 text-center">Posição</th>
                <th className="p-3">Loja / Nome</th>
                <th className="p-3">Segmento</th>
                <th className="p-3">Localidade</th>
                <th className="p-3 text-right">Faturamento</th>
                <th className="p-3 text-center">Tickets</th>
                <th className="p-3 text-right">Ticket Médio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Carregando ranking do grupo...
                  </td>
                </tr>
              ) : (
                rankingLojas.map((item, idx) => (
                  <tr key={item.loja.id} className="hover:bg-slate-50">
                    <td className="p-3 text-center font-bold text-slate-700">
                      {idx === 0
                        ? '🥇 1º'
                        : idx === 1
                          ? '🥈 2º'
                          : idx === 2
                            ? '🥉 3º'
                            : `${idx + 1}º`}
                    </td>
                    <td className="p-3 font-semibold text-slate-900 whitespace-nowrap">
                      {item.loja.codigo} - {item.loja.nome}
                    </td>
                    <td className="p-3 text-slate-600 whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {item.loja.segmento}
                      </Badge>
                    </td>
                    <td className="p-3 text-slate-500 whitespace-nowrap text-[11px]">
                      {item.loja.local_tipo} ({item.loja.cidade})
                    </td>
                    <td className="p-3 text-right font-bold text-slate-900 font-mono">
                      {formatBRL(item.faturamento)}
                    </td>
                    <td className="p-3 text-center text-slate-700">{item.tickets}</td>
                    <td className="p-3 text-right font-mono text-slate-700">
                      {formatBRL(item.ticketMedio)}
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
export default DashboardExecutivo
