import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { TransacaoAdquirente } from '@/types'
import { CreditCard, AlertCircle, CheckCircle2, RefreshCw, Calendar, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export const Recebiveis: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, can, isAdmin } = useAuth()
  const [transacoes, setTransacoes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const carregarRecebiveis = async () => {
    if (!lojaAtiva) return
    try {
      setLoading(true)
      const res = await pb.collection('transacoes_adquirente').getFullList({
        filter: canAccessAllStores ? undefined : `loja_id = '${lojaAtiva.id}'`,
        expand: 'loja_id',
        sort: '-data_transacao',
      })
      setTransacoes(res)
    } catch (err) {
      console.error('Erro ao carregar recebíveis:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarRecebiveis()
  }, [lojaAtiva])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const totalBruto = transacoes.reduce((acc, t) => acc + (t.valor_bruto || 0), 0)
  const totalLiquido = transacoes.reduce((acc, t) => acc + (t.valor_liquido || 0), 0)

  const temPermissaoRecebiveis = isAdmin || can('recebiveis', 'visualizar')

  if (!temPermissaoRecebiveis) {
    return (
      <div className="p-8 text-center text-slate-500">
        Você não possui permissão para visualizar recebíveis.
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-amber-600" />
            Agenda de Recebíveis e Conciliação Adquirentes (R012 / R013)
          </h1>
          <p className="text-xs text-slate-500">
            Controle de liquidação de vendas em cartões Cielo e Rede e previsão de crédito bancário
          </p>
        </div>

        <Button onClick={carregarRecebiveis} variant="outline" size="sm" className="text-xs h-8">
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Atualizar
        </Button>
      </div>

      {/* Cards de Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Total Bruto Adquirentes
          </span>
          <div className="text-2xl font-bold text-slate-900">{formatBRL(totalBruto)}</div>
          <span className="text-[11px] text-slate-500">Vendas Cielo e Rede</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Total Líquido Previsto (R012)
          </span>
          <div className="text-2xl font-bold text-emerald-600">{formatBRL(totalLiquido)}</div>
          <span className="text-[11px] text-slate-500">Descontadas as taxas contratuais</span>
        </Card>

        <Card className="border-slate-200 shadow-sm p-4 bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">
            Desconto Médio de Taxas
          </span>
          <div className="text-2xl font-bold text-amber-700">
            {totalBruto > 0
              ? `${(((totalBruto - totalLiquido) / totalBruto) * 100).toFixed(2)}%`
              : '0%'}
          </div>
          <span className="text-[11px] text-slate-500">MDR / Taxas de antecipação</span>
        </Card>
      </div>

      {/* Tabela de Transações e Recebíveis */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Transações e Previsão de Liquidação ({transacoes.length})
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data Venda</th>
                <th className="p-3">Adquirente</th>
                <th className="p-3">Bandeira</th>
                <th className="p-3 text-right">Valor Bruto</th>
                <th className="p-3 text-right">Taxa (MDR)</th>
                <th className="p-3 text-right">Valor Líquido</th>
                <th className="p-3">Previsão Depósito</th>
                <th className="p-3 text-center">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Carregando recebíveis...
                  </td>
                </tr>
              ) : transacoes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Nenhum recebível importado até o momento. As integrações eletrônicas com Cielo e
                    Rede processarão as transações automaticamente.
                  </td>
                </tr>
              ) : (
                transacoes.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 whitespace-nowrap text-slate-800">
                      {t.data_transacao.split('T')[0]}
                    </td>
                    <td className="p-3 font-semibold text-slate-900">{t.adquirente}</td>
                    <td className="p-3 text-slate-600">{t.bandeira || 'Visa/Master'}</td>
                    <td className="p-3 text-right font-medium text-slate-800">
                      {formatBRL(t.valor_bruto)}
                    </td>
                    <td className="p-3 text-right text-slate-500 font-mono">
                      {t.taxa ? `${t.taxa}%` : '-'}
                    </td>
                    <td className="p-3 text-right font-bold text-emerald-700">
                      {formatBRL(t.valor_liquido || t.valor_bruto)}
                    </td>
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {t.data_recebimento_prevista
                        ? t.data_recebimento_prevista.split('T')[0]
                        : 'Em análise'}
                    </td>
                    <td className="p-3 text-center">
                      <Badge
                        className={
                          t.status === 'Liquidado'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 text-white'
                        }
                      >
                        {t.status || 'Previsto'}
                      </Badge>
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
export default Recebiveis
