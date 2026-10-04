import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Fechamento, Ocorrencia, Loja } from '@/types'
import {
  TrendingUp,
  Clock,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Wallet,
  ArrowRight,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Link } from 'react-router-dom'

export const DashboardFinanceiro: React.FC = () => {
  const [fechamentosPendentes, setFechamentosPendentes] = useState<Fechamento[]>([])
  const [todasOcorrencias, setTodasOcorrencias] = useState<Ocorrencia[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const carregarFinanceiro = async () => {
      try {
        setLoading(true)

        const ljs = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
        setLojas(ljs)

        // Fechamentos aguardando conferência
        const pendentes = await pb.collection('fechamentos').getFullList<Fechamento>({
          filter: "status = 'Enviado pela loja' || status = 'Em conferência'",
          expand: 'loja_id',
          sort: '-data',
        })
        setFechamentosPendentes(pendentes)

        // Ocorrências abertas em todas as lojas
        const ocs = await pb.collection('ocorrencias').getFullList<Ocorrencia>({
          filter: "status != 'Resolvida'",
          expand: 'loja_id',
          sort: '-created',
        })
        setTodasOcorrencias(ocs)
      } catch (err) {
        console.error('Erro dashboard financeiro:', err)
      } finally {
        setLoading(false)
      }
    }

    carregarFinanceiro()
  }, [])

  const totalAConferir = fechamentosPendentes.reduce((acc, f) => acc + (f.total_dia || 0), 0)

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-6 h-6 text-purple-600" />
            Dashboard Financeiro Central
          </h1>
          <p className="text-xs text-slate-500">
            Fila de fechamentos enviados para conferência, controle de divergências e validações
          </p>
        </div>

        <Link to="/fechamento-auditoria">
          <Button className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-9 shadow-sm">
            Ir para Auditoria Financeira
          </Button>
        </Link>
      </div>

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Fechamentos Aguardando Conferência
          </span>
          <div className="text-2xl font-bold text-purple-700">{fechamentosPendentes.length}</div>
          <span className="text-[11px] text-slate-500">Submetidos pelas lojas</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Valores a Conferir
          </span>
          <div className="text-2xl font-bold text-slate-900">{formatBRL(totalAConferir)}</div>
          <span className="text-[11px] text-slate-500">
            Volume financeiro pendente de aprovação
          </span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Divergências Globais Abertas
          </span>
          <div className="text-2xl font-bold text-red-600">{todasOcorrencias.length}</div>
          <span className="text-[11px] text-slate-500">Ocorrências ativas nas 11 lojas</span>
        </Card>
      </div>

      {/* Fila de Fechamentos para Conferência */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Fechamentos para Conferência ({fechamentosPendentes.length})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Clique para analisar pagamentos, PDV e aprovar a conciliação
            </CardDescription>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Loja</th>
                <th className="p-3 text-right">Total Fechamento</th>
                <th className="p-3 text-right">Total PDV</th>
                <th className="p-3 text-right">Sobra/Falta</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">
                    Carregando fila de conferência...
                  </td>
                </tr>
              ) : fechamentosPendentes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">
                    Nenhum fechamento pendente de conferência no momento. Tudo em dia!
                  </td>
                </tr>
              ) : (
                fechamentosPendentes.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50">
                    <td className="p-3 whitespace-nowrap font-medium text-slate-900">
                      {f.data.split('T')[0]}
                    </td>
                    <td className="p-3 whitespace-nowrap text-slate-800 font-semibold">
                      {f.expand?.loja_id?.codigo} - {f.expand?.loja_id?.nome}
                    </td>
                    <td className="p-3 text-right font-bold text-slate-900">
                      {formatBRL(f.total_dia)}
                    </td>
                    <td className="p-3 text-right text-slate-700 font-medium">
                      {formatBRL(f.total_pdv)}
                    </td>
                    <td
                      className={`p-3 text-right font-bold ${f.sobra_falta < 0 ? 'text-red-600' : 'text-slate-800'}`}
                    >
                      {formatBRL(f.sobra_falta || 0)}
                    </td>
                    <td className="p-3 text-center">
                      <Badge className="bg-amber-600 text-white text-[10px]">{f.status}</Badge>
                    </td>
                    <td className="p-3 text-center">
                      <Link to={`/fechamento/${f.id}`}>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs text-purple-700 hover:bg-purple-50 border-purple-200"
                        >
                          Conferir <ArrowRight className="w-3.5 h-3.5 ml-1" />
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
export default DashboardFinanceiro
