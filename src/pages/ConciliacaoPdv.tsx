import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Fechamento, Conciliacao } from '@/types'
import { ArrowLeftRight, CheckCircle2, AlertTriangle, RefreshCw, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { Link } from 'react-router-dom'

export const ConciliacaoPdv: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, can, isAdmin } = useAuth()
  const [fechamentos, setFechamentos] = useState<Fechamento[]>([])
  const [loading, setLoading] = useState(true)
  const [processingId, setProcessingId] = useState<string | null>(null)

  const { toast } = useToast()

  const carregarFechamentosParaConciliacao = async () => {
    if (!lojaAtiva) return
    try {
      setLoading(true)
      const res = await pb.collection('fechamentos').getFullList<Fechamento>({
        filter: canAccessAllStores ? undefined : `loja_id = '${lojaAtiva.id}'`,
        expand: 'loja_id,pdv_id',
        sort: '-data',
      })
      setFechamentos(res)
    } catch (err) {
      console.error('Erro ao carregar conciliação:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarFechamentosParaConciliacao()
  }, [lojaAtiva])

  const handleConciliarLinha = async (fech: Fechamento) => {
    try {
      setProcessingId(fech.id)
      let data: any
      try {
        data = await pb.send('/backend/v1/conciliacoes/processar-pdv', {
          method: 'POST',
          body: { fechamento_id: fech.id },
        })
      } catch (_) {
        // Fallback para cálculo direto em client se o endpoint customizado não estiver ativo
        const dif = Math.round((fech.total_dia - fech.total_pdv) * 100) / 100
        const conciliado = Math.abs(dif) <= 1.0
        data = {
          conciliado,
          diferenca: dif,
        }
        await pb.collection('fechamentos').update(fech.id, {
          status: conciliado ? 'Conciliado' : 'Divergência',
        })
      }

      toast({
        title: data.conciliado ? 'Conciliação Concluída!' : 'Divergência Encontrada',
        description: data.conciliado
          ? `Data ${fech.data.split('T')[0]}: Valores conferem dentro da tolerância de R$ 1,00.`
          : `Data ${fech.data.split('T')[0]}: Diferença de R$ ${data.diferenca}. Ocorrência aberta.`,
        variant: data.conciliado ? 'default' : 'destructive',
      })

      await carregarFechamentosParaConciliacao()
    } catch (err: any) {
      toast({
        title: 'Erro na conciliação',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setProcessingId(null)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const temPermissaoConciliacao = isAdmin || can('conciliacao_pdv', 'visualizar')

  if (!temPermissaoConciliacao) {
    return (
      <div className="p-8 text-center text-slate-500">
        Você não possui permissão para visualizar conciliação PDV.
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ArrowLeftRight className="w-6 h-6 text-blue-600" />
            Conciliação Nível 1: PDV × Fechamento (R003)
          </h1>
          <p className="text-xs text-slate-500">
            Conferência cruzada entre faturamento apurado nos meios de pagamento e relatório bruto
            do PDV
          </p>
        </div>

        <Button
          onClick={carregarFechamentosParaConciliacao}
          variant="outline"
          size="sm"
          className="text-xs h-8"
        >
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Atualizar Lista
        </Button>
      </div>

      {/* Regra Explicativa R003 */}
      <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 text-xs">
        <strong>Lógica da Regra R003:</strong> Diferença = Total do Dia − Total do PDV. Tolerância
        configurável de R$ 1,00. Se a diferença estiver dentro da tolerância, o status é
        automaticamente validado como <strong>Conciliado</strong>. Caso exceda, gera automaticamente
        a ocorrência crítica <strong>Divergência PDV</strong>.
      </div>

      {/* Tabela de Conciliação */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Loja</th>
                <th className="p-3 text-right">Total Fechamento</th>
                <th className="p-3 text-right">Total PDV</th>
                <th className="p-3 text-right">Diferença (R$)</th>
                <th className="p-3 text-center">Tolerância</th>
                <th className="p-3 text-center">Situação</th>
                <th className="p-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Carregando dados de conciliação...
                  </td>
                </tr>
              ) : fechamentos.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Nenhum fechamento registrado para conciliação.
                  </td>
                </tr>
              ) : (
                fechamentos.map((f) => {
                  const dif = Math.round((f.total_dia - f.total_pdv) * 100) / 100
                  const dentroTol = Math.abs(dif) <= 1.0
                  const isConciliado =
                    f.status === 'Conciliado' || (dentroTol && f.status === 'Aprovado')

                  return (
                    <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 font-medium text-slate-800 whitespace-nowrap">
                        {f.data.split('T')[0]}
                      </td>
                      <td className="p-3 whitespace-nowrap text-slate-600">
                        {f.expand?.loja_id?.codigo || lojaAtiva?.codigo}
                      </td>
                      <td className="p-3 text-right font-bold text-slate-900">
                        {formatBRL(f.total_dia)}
                      </td>
                      <td className="p-3 text-right font-medium text-slate-700">
                        {formatBRL(f.total_pdv)}
                      </td>
                      <td
                        className={`p-3 text-right font-mono font-bold ${dentroTol ? 'text-slate-800' : 'text-red-600'}`}
                      >
                        {formatBRL(dif)}
                      </td>
                      <td className="p-3 text-center text-slate-400 font-mono text-[11px]">
                        ± R$ 1,00
                      </td>
                      <td className="p-3 text-center">
                        {isConciliado ? (
                          <Badge className="bg-emerald-600 text-white text-[10px]">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Conciliado
                          </Badge>
                        ) : (
                          <Badge className="bg-red-600 text-white text-[10px]">
                            <AlertTriangle className="w-3 h-3 mr-1" /> Divergência
                          </Badge>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={processingId === f.id}
                            onClick={() => handleConciliarLinha(f)}
                            className="h-7 text-[11px] text-blue-700 hover:bg-blue-50"
                          >
                            {processingId === f.id ? 'Processando...' : 'Reavaliar R003'}
                          </Button>
                          <Link to={`/fechamento/${f.id}`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-slate-500"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
export default ConciliacaoPdv
