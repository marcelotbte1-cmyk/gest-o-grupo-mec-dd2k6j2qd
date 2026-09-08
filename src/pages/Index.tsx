import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Fechamento, Ocorrencia, Meta } from '@/types'
import {
  Receipt,
  DollarSign,
  Target,
  AlertTriangle,
  Calendar,
  ArrowRight,
  Store,
  Clock,
  CheckCircle2,
  TrendingUp,
  Wallet,
  Mail,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'

export const Index: React.FC = () => {
  const { user, lojaAtiva, perfil, canAccessAllStores } = useAuth()
  const [hojeFechamento, setHojeFechamento] = useState<Fechamento | null>(null)
  const [ocorrenciasAbertas, setOcorrenciasAbertas] = useState<Ocorrencia[]>([])
  const [metasMes, setMetasMes] = useState<Meta[]>([])
  const [loading, setLoading] = useState(true)

  const hoje = new Date().toISOString().split('T')[0]
  const mesAtual = hoje.substring(0, 7)

  useEffect(() => {
    if (!lojaAtiva) return

    const carregarDadosInicio = async () => {
      try {
        setLoading(true)

        // 1. Fechamento de hoje
        try {
          const fech = await pb
            .collection('fechamentos')
            .getFirstListItem<Fechamento>(`loja_id = '${lojaAtiva.id}' && data ~ '${hoje}'`)
          setHojeFechamento(fech)
        } catch (_) {
          setHojeFechamento(null)
        }

        // 2. Ocorrências abertas
        const ocorrs = await pb.collection('ocorrencias').getList<Ocorrencia>(1, 10, {
          filter: `loja_id = '${lojaAtiva.id}' && status != 'Resolvida'`,
          sort: '-created',
        })
        setOcorrenciasAbertas(ocorrs.items)

        // 3. Metas do mês
        const metas = await pb.collection('metas').getFullList<Meta>({
          filter: `loja_id = '${lojaAtiva.id}' && periodo = '${mesAtual}' && status = 'Ativa'`,
          sort: 'nome',
        })
        setMetasMes(metas)
      } catch (err) {
        console.error('Erro ao carregar Meu Dia:', err)
      } finally {
        setLoading(false)
      }
    }

    carregarDadosInicio()
  }, [lojaAtiva, hoje, mesAtual])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const getStatusBadge = (status?: string) => {
    if (!status)
      return (
        <Badge variant="outline" className="text-slate-500">
          Não iniciado
        </Badge>
      )
    switch (status) {
      case 'Aprovado':
        return <Badge className="bg-emerald-600 text-white">Aprovado</Badge>
      case 'Conciliado':
        return <Badge className="bg-blue-600 text-white">Conciliado</Badge>
      case 'Divergência':
        return <Badge className="bg-red-600 text-white">Divergência</Badge>
      case 'Enviado pela loja':
        return <Badge className="bg-amber-600 text-white">Enviado</Badge>
      case 'Em conferência':
        return <Badge className="bg-purple-600 text-white">Em conferência</Badge>
      default:
        return <Badge className="bg-slate-500 text-white">{status}</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">Olá, {user?.name || 'Operador'}!</h1>
            <Badge
              variant="secondary"
              className="text-xs font-semibold bg-amber-100 text-amber-900 border-amber-200"
            >
              {perfil}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Painel Operacional —{' '}
            <strong className="text-slate-800">
              {lojaAtiva?.codigo}: {lojaAtiva?.nome}
            </strong>{' '}
            ({lojaAtiva?.segmento})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/fechamento/novo">
            <Button className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm">
              <Receipt className="w-4 h-4 mr-1.5" />
              {hojeFechamento ? 'Continuar Fechamento de Hoje' : 'Iniciar Fechamento de Hoje'}
            </Button>
          </Link>
        </div>
      </div>

      {/* 4 Cards Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Status Fechamento */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <span className="text-xs font-medium text-slate-500">Fechamento do Dia</span>
            <Calendar className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent className="p-4 pt-0 space-y-1">
            <div className="text-lg font-bold text-slate-800">
              {hojeFechamento ? formatBRL(hojeFechamento.total_dia) : 'R$ 0,00'}
            </div>
            <div className="flex items-center gap-2">
              {getStatusBadge(hojeFechamento?.status)}
              <span className="text-[11px] text-slate-400">{hoje}</span>
            </div>
          </CardContent>
        </Card>

        {/* Tickets e Ticket Médio */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <span className="text-xs font-medium text-slate-500">Ticket Médio (Hoje)</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </CardHeader>
          <CardContent className="p-4 pt-0 space-y-1">
            <div className="text-lg font-bold text-slate-800">
              {hojeFechamento ? formatBRL(hojeFechamento.ticket_medio) : 'R$ 0,00'}
            </div>
            <p className="text-[11px] text-slate-500">
              Tickets registrados: <strong>{hojeFechamento?.quantidade_tickets || 0}</strong>
            </p>
          </CardContent>
        </Card>

        {/* Metas Ativas */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <span className="text-xs font-medium text-slate-500">Metas do Mês</span>
            <Target className="w-4 h-4 text-blue-600" />
          </CardHeader>
          <CardContent className="p-4 pt-0 space-y-1">
            <div className="text-lg font-bold text-slate-800">
              {metasMes.length > 0 ? `${metasMes.length} cadastradas` : 'Em definição'}
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {metasMes[0]?.nome
                ? `${metasMes[0].nome}: ${formatBRL(metasMes[0].valor_meta)}`
                : 'Consulte o módulo de metas'}
            </p>
          </CardContent>
        </Card>

        {/* Divergências e Ocorrências */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <span className="text-xs font-medium text-slate-500">Ocorrências Abertas</span>
            <AlertTriangle
              className={`w-4 h-4 ${ocorrenciasAbertas.length > 0 ? 'text-red-600' : 'text-slate-400'}`}
            />
          </CardHeader>
          <CardContent className="p-4 pt-0 space-y-1">
            <div
              className={`text-lg font-bold ${ocorrenciasAbertas.length > 0 ? 'text-red-600' : 'text-slate-800'}`}
            >
              {ocorrenciasAbertas.length} pendente(s)
            </div>
            <p className="text-[11px] text-slate-500">
              {ocorrenciasAbertas.length > 0
                ? 'Exige atenção da gerência/financeiro'
                : 'Nenhuma pendência na loja'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Seção Operacional Rápida */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Card Destaque Fechamento */}
        <Card className="lg:col-span-2 border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-amber-600" />
                Status do Fechamento de Hoje ({hoje})
              </CardTitle>
              {getStatusBadge(hojeFechamento?.status)}
            </div>
            <CardDescription className="text-xs text-slate-500">
              Controle do caixa diário, meios de pagamento e validações operacionais
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 space-y-4">
            {hojeFechamento ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-100">
                    <span className="text-slate-400 block text-[10px]">TOTAL DO DIA</span>
                    <strong className="text-sm text-slate-800">
                      {formatBRL(hojeFechamento.total_dia)}
                    </strong>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-100">
                    <span className="text-slate-400 block text-[10px]">TOTAL PDV</span>
                    <strong className="text-sm text-slate-800">
                      {formatBRL(hojeFechamento.total_pdv)}
                    </strong>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-100">
                    <span className="text-slate-400 block text-[10px]">SOBRA / FALTA</span>
                    <strong
                      className={`text-sm ${hojeFechamento.sobra_falta < 0 ? 'text-red-600' : 'text-slate-800'}`}
                    >
                      {formatBRL(hojeFechamento.sobra_falta || 0)}
                    </strong>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-100">
                    <span className="text-slate-400 block text-[10px]">GIS (70%)</span>
                    <strong className="text-sm text-slate-800">
                      {formatBRL(hojeFechamento.valor_gis || 0)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-slate-500">
                    Última atualização:{' '}
                    {new Date(hojeFechamento.updated).toLocaleTimeString('pt-BR')}
                  </span>
                  <Link to={`/fechamento/${hojeFechamento.id}`}>
                    <Button variant="outline" size="sm" className="text-xs h-8">
                      Ver Detalhes do Fechamento <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="text-center py-6 space-y-3">
                <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                  <Clock className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    O fechamento de hoje ainda não foi iniciado
                  </p>
                  <p className="text-xs text-slate-500">
                    Lance as vendas, contagem de dinheiro e comprovantes para submeter à conferência
                  </p>
                </div>
                <Link to="/fechamento/novo">
                  <Button className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9">
                    Abrir Formulário de Fechamento
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ações Rápidas Operacionais */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-bold text-slate-800">Rotinas Rápidas</CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Atalhos para operações diárias da loja
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            <Link to="/caixinha" className="block">
              <div className="p-2.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-colors flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Wallet className="w-4 h-4 text-amber-600" />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 block">
                      Livro Caixinha
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Entradas, saídas e comprovantes
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </Link>

            <Link to="/envelopes" className="block">
              <div className="p-2.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-colors flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-blue-600" />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 block">
                      Envelopes e Depósitos
                    </span>
                    <span className="text-[10px] text-slate-500">Protocolo e envio semanal</span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </Link>

            <Link to="/ocorrencias" className="block">
              <div className="p-2.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-colors flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 block">
                      Fila de Ocorrências
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {ocorrenciasAbertas.length} itens pendentes
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </Link>

            <Link to="/dashboard-loja" className="block">
              <div className="p-2.5 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-colors flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 block">
                      Dashboard da Loja
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Evolução de faturamento e tickets
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Fila de Ocorrências Abertas na Loja */}
      {ocorrenciasAbertas.length > 0 && (
        <Card className="border-red-200 bg-red-50/20 shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-xs font-bold text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Divergências e Ocorrências que requerem justificativa ou resolução
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="divide-y divide-red-100">
              {ocorrenciasAbertas.map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className="text-[10px] text-red-700 border-red-300 bg-red-50"
                      >
                        {o.tipo}
                      </Badge>
                      <span className="font-semibold text-slate-800">{o.descricao}</span>
                    </div>
                    {o.valor != null && (
                      <span className="text-[11px] text-slate-500">
                        Valor envolvido: {formatBRL(o.valor)}
                      </span>
                    )}
                  </div>
                  <Link to="/ocorrencias">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs text-red-700 hover:bg-red-100 h-7"
                    >
                      Tratar
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
export default Index
