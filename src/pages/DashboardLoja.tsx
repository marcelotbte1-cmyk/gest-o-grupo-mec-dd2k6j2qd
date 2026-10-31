import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Fechamento, Meta, Ocorrencia } from '@/types'
import {
  LayoutDashboard,
  TrendingUp,
  DollarSign,
  Target,
  Receipt,
  AlertTriangle,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'

export const DashboardLoja: React.FC = () => {
  const { lojaAtiva } = useAuth()
  const [fechamentos, setFechamentos] = useState<Fechamento[]>([])
  const [metas, setMetas] = useState<Meta[]>([])
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([])
  const [loading, setLoading] = useState(true)

  const hoje = new Date().toISOString().split('T')[0]
  const mesAtual = hoje.substring(0, 7)

  useEffect(() => {
    if (!lojaAtiva) return
    const carregarDashboard = async () => {
      try {
        setLoading(true)

        const fechs = await pb.collection('fechamentos').getFullList<Fechamento>({
          filter: `loja_id = '${lojaAtiva.id}' && data >= '${mesAtual}-01'`,
          sort: '-data',
        })
        setFechamentos(fechs)

        const ms = await pb.collection('metas').getFullList<Meta>({
          filter: `loja_id = '${lojaAtiva.id}' && periodo = '${mesAtual}' && status = 'Ativa'`,
        })
        setMetas(ms)

        const ocs = await pb.collection('ocorrencias').getFullList<Ocorrencia>({
          filter: `loja_id = '${lojaAtiva.id}' && status != 'Resolvida'`,
        })
        setOcorrencias(ocs)
      } catch (err) {
        console.error('Erro dashboard loja:', err)
      } finally {
        setLoading(false)
      }
    }
    carregarDashboard()
  }, [lojaAtiva, mesAtual])

  const faturamentoMes = fechamentos.reduce((acc, f) => acc + (f.total_dia || 0), 0)
  const totalTicketsMes = fechamentos.reduce((acc, f) => acc + (f.quantidade_tickets || 0), 0)
  const ticketMedioMes = totalTicketsMes > 0 ? faturamentoMes / totalTicketsMes : 0
  const fechamentoHoje = fechamentos.find((f) => f.data.startsWith(hoje))

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <LayoutDashboard className="w-6 h-6 text-amber-600" />
            Dashboard da Loja — {lojaAtiva?.codigo}
          </h1>
          <p className="text-xs text-slate-500">
            {lojaAtiva?.nome} ({lojaAtiva?.segmento}) • Mês de Referência: {mesAtual}
          </p>
        </div>
        <Badge variant="outline" className="text-xs text-amber-800 bg-amber-50 border-amber-200">
          Operação Diária e Metas
        </Badge>
      </div>

      {/* Grid Indicadores Principais */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card
          className="shadow-sm p-4 transition-colors border"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
          }}
        >
          <span className="text-[10px] text-slate-500 uppercase font-semibold">
            Faturamento (Hoje)
          </span>
          <div className="text-xl font-bold text-slate-900">
            {formatBRL(fechamentoHoje?.total_dia || 0)}
          </div>
          <span className="text-[11px] text-slate-500">
            {fechamentoHoje?.quantidade_tickets || 0} tickets hoje
          </span>
        </Card>

        <Card
          className="shadow-sm p-4 transition-colors border"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
          }}
        >
          <span className="text-[10px] text-slate-500 uppercase font-semibold">
            Faturamento Acumulado
          </span>
          <div className="text-xl font-bold text-emerald-600">{formatBRL(faturamentoMes)}</div>
          <span className="text-[11px] text-slate-500">Total do mês corrente</span>
        </Card>

        <Card
          className="shadow-sm p-4 transition-colors border"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
          }}
        >
          <span className="text-[10px] text-slate-500 uppercase font-semibold">
            Ticket Médio (Mês)
          </span>
          <div className="text-xl font-bold text-slate-900">{formatBRL(ticketMedioMes)}</div>
          <span className="text-[11px] text-slate-500">{totalTicketsMes} tickets totais</span>
        </Card>

        <Card
          className="shadow-sm p-4 transition-colors border"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
          }}
        >
          <span className="text-[10px] text-slate-500 uppercase font-semibold">
            Divergências Abertas
          </span>
          <div
            className={`text-xl font-bold ${ocorrencias.length > 0 ? 'text-red-600' : 'text-slate-800'}`}
          >
            {ocorrencias.length} pendência(s)
          </div>
          <span className="text-[11px] text-slate-500">Ocorrências na loja</span>
        </Card>
      </div>

      {/* Metas e Atingimento */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader
          className="p-3.5 pb-2.5 border-b flex flex-row items-center justify-between transition-colors"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #f1f5f9)',
          }}
        >
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <Target className="w-4 h-4 text-amber-600" />
            Atingimento das Metas do Mês
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-3 space-y-4">
          {metas.length === 0 ? (
            <p className="text-xs text-slate-400 italic">Nenhuma meta configurada para este mês.</p>
          ) : (
            metas.map((m) => {
              const ating = m.valor_meta > 0 ? (faturamentoMes / m.valor_meta) * 100 : 0
              return (
                <div key={m.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {m.nome}: {formatBRL(m.valor_meta)}
                    </span>
                    <span className="font-bold text-amber-700">{Math.round(ating)}%</span>
                  </div>
                  <Progress value={Math.min(ating, 100)} className="h-2" />
                </div>
              )
            })
          )}
        </CardContent>
      </Card>

      {/* Histórico dos últimos 7 dias na Loja */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader
          className="p-4 pb-2.5 border-b transition-colors"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #f1f5f9)',
          }}
        >
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Evolução Recente de Fechamentos
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] uppercase">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3 text-right">Total Fechamento</th>
                <th className="p-3 text-right">Total PDV</th>
                <th className="p-3 text-center">Tickets</th>
                <th className="p-3 text-right">Ticket Médio</th>
                <th className="p-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fechamentos.slice(0, 7).map((f) => (
                <tr key={f.id} className="hover:bg-slate-50">
                  <td className="p-3 font-medium text-slate-900">{f.data.split('T')[0]}</td>
                  <td className="p-3 text-right font-bold text-slate-900">
                    {formatBRL(f.total_dia)}
                  </td>
                  <td className="p-3 text-right text-slate-600">{formatBRL(f.total_pdv)}</td>
                  <td className="p-3 text-center text-slate-700">{f.quantidade_tickets}</td>
                  <td className="p-3 text-right font-mono text-slate-700">
                    {formatBRL(f.ticket_medio)}
                  </td>
                  <td className="p-3 text-center">
                    <Badge variant="outline" className="text-[10px]">
                      {f.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
export default DashboardLoja
