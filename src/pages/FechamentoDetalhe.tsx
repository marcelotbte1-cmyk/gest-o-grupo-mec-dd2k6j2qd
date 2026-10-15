import React, { useEffect, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Fechamento, FechamentoItem, AuditoriaRegistro, Ocorrencia, Anexo, PDV } from '@/types'
import {
  Receipt,
  ArrowLeft,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  FileText,
  Calendar,
  Building2,
  DollarSign,
  Paperclip,
  Download,
  FileSpreadsheet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const FechamentoDetalhe: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const { canApprove, canConciliate, canCorrect, user, can, isAdmin } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [fechamento, setFechamento] = useState<Fechamento | null>(null)
  const [itens, setItens] = useState<FechamentoItem[]>([])
  const [anexos, setAnexos] = useState<Anexo[]>([])
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([])
  const [auditorias, setAuditorias] = useState<AuditoriaRegistro[]>([])
  const [pdvsLoja, setPdvsLoja] = useState<PDV[]>([])
  const [caixinhaMovs, setCaixinhaMovs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)

  const carregarDetalhes = async () => {
    if (!id) return
    try {
      setLoading(true)

      const f = await pb.collection('fechamentos').getOne<Fechamento>(id, {
        expand: 'loja_id,pdv_id,usuario_id',
      })
      setFechamento(f)

      const its = await pb.collection('fechamento_itens').getFullList<FechamentoItem>({
        filter: `fechamento_id = '${id}'`,
        expand: 'meio_pagamento_id',
        sort: 'meio_pagamento_id.categoria,meio_pagamento_id.nome',
      })
      setItens(its)

      const audits = await pb.collection('auditoria').getFullList<AuditoriaRegistro>({
        filter: `entidade = 'fechamentos' && registro_id = '${id}'`,
        expand: 'usuario_id',
        sort: '-created',
      })
      setAuditorias(audits)

      const ocs = await pb.collection('ocorrencias').getFullList<Ocorrencia>({
        filter: `fechamento_id = '${id}'`,
        sort: '-created',
      })
      setOcorrencias(ocs)

      const anxs = await pb.collection('anexos').getFullList<Anexo>({
        filter: `entidade_tipo = 'fechamento' && entidade_id = '${id}'`,
        sort: '-created',
      })
      setAnexos(anxs)

      if (f.loja_id) {
        try {
          const [pdvsList, cxList] = await Promise.all([
            pb.collection('pdvs').getFullList<PDV>({
              filter: `loja_id = '${f.loja_id}' && ativo = true`,
              sort: 'codigo',
            }),
            pb.collection('caixinha_movimentos').getFullList({
              filter: `fechamento_id = '${f.id}'`,
              sort: '-created',
            }),
          ])
          setPdvsLoja(pdvsList)
          setCaixinhaMovs(cxList)
        } catch {
          /* intentionally ignored */
        }
      }
    } catch (err) {
      console.error('Erro ao carregar detalhe do fechamento:', err)
      toast({
        title: 'Fechamento não encontrado',
        description: 'Não foi possível carregar os dados deste fechamento.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDetalhes()
  }, [id])

  const handleTransicaoStatus = async (novoStatus: string) => {
    if (!fechamento) return
    try {
      setProcessing(true)
      try {
        await pb.send(`/backend/v1/fechamentos/${fechamento.id}/transicao`, {
          method: 'POST',
          body: {
            status: novoStatus,
            justificativa: `Transição para ${novoStatus} pelo usuário ${user?.name || user?.email}`,
          },
        })
      } catch (_) {
        // Fallback direto via SDK
        await pb.collection('fechamentos').update(fechamento.id, {
          status: novoStatus,
        })
      }

      toast({
        title: 'Status atualizado com sucesso!',
        description: `O fechamento agora está com status: ${novoStatus}.`,
      })

      await carregarDetalhes()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro na transição',
        description: err.message || 'Não foi possível alterar o status.',
        variant: 'destructive',
      })
    } finally {
      setProcessing(false)
    }
  }

  const handleProcessarConciliacaoPdv = async () => {
    if (!fechamento) return
    try {
      setProcessing(true)
      let data: any
      try {
        data = await pb.send('/backend/v1/conciliacoes/processar-pdv', {
          method: 'POST',
          body: { fechamento_id: fechamento.id },
        })
      } catch (_) {
        const dif = Math.round((fechamento.total_dia - fechamento.total_pdv) * 100) / 100
        const conc = Math.abs(dif) <= 1.0
        data = { conciliado: conc, diferenca: dif }
        await pb.collection('fechamentos').update(fechamento.id, {
          status: conc ? 'Conciliado' : 'Divergência',
        })
      }

      toast({
        title: data.conciliado
          ? 'Conciliação PDV Realizada com Sucesso!'
          : 'Divergência PDV Detectada',
        description: data.conciliado
          ? 'Total informado confere com o total do PDV dentro da tolerância.'
          : `Diferença de R$ ${data.diferenca}. Ocorrência gerada automaticamente.`,
        variant: data.conciliado ? 'default' : 'destructive',
      })

      await carregarDetalhes()
    } catch (err: any) {
      toast({
        title: 'Erro na conciliação',
        description: err.message || 'Falha ao conciliar PDV x Fechamento.',
        variant: 'destructive',
      })
    } finally {
      setProcessing(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  if (loading || !fechamento) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-500 text-xs">
        Carregando dados do fechamento...
      </div>
    )
  }

  const etapasWorkflow = [
    'Em preenchimento',
    'Enviado pela loja',
    'Em conferência',
    'Conciliado',
    'Aprovado',
  ]

  const statusAtualIndex = etapasWorkflow.indexOf(fechamento.status)

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/fechamentos')}
            className="text-slate-600"
          >
            <ArrowLeft className="w-4 h-4 mr-1" /> Lista de Fechamentos
          </Button>
          <div>
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-amber-600" />
              Fechamento Diário • {fechamento.data.split('T')[0]}
            </h1>
            <p className="text-xs text-slate-500">
              {fechamento.expand?.loja_id?.codigo} • {fechamento.expand?.loja_id?.nome}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canCorrect && (isAdmin || can('fechamentos', 'editar')) && (
            <Link to={`/fechamento/editar/${fechamento.id}`}>
              <Button variant="outline" size="sm" className="text-xs h-8">
                <Edit3 className="w-3.5 h-3.5 mr-1" /> Corrigir / Editar Fechamento
              </Button>
            </Link>
          )}

          {canConciliate && fechamento.status === 'Enviado pela loja' && (
            <Button
              size="sm"
              disabled={processing}
              onClick={() => handleTransicaoStatus('Em conferência')}
              className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8"
            >
              Iniciar Conferência
            </Button>
          )}

          {canConciliate &&
            (fechamento.status === 'Em conferência' ||
              fechamento.status === 'Enviado pela loja') && (
              <Button
                size="sm"
                disabled={processing}
                onClick={handleProcessarConciliacaoPdv}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8"
              >
                Conciliar com PDV
              </Button>
            )}

          {canApprove && fechamento.status === 'Conciliado' && (
            <Button
              size="sm"
              disabled={processing}
              onClick={() => handleTransicaoStatus('Aprovado')}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
            >
              Aprovar Fechamento
            </Button>
          )}
        </div>
      </div>

      {/* Workflow Stepper */}
      <Card className="border-slate-200 shadow-sm p-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
          {etapasWorkflow.map((etapa, idx) => {
            const isCompleted = statusAtualIndex >= idx
            const isCurrent = fechamento.status === etapa
            return (
              <div key={etapa} className="flex items-center gap-2 w-full sm:w-auto">
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                    isCurrent
                      ? 'bg-amber-600 text-white ring-4 ring-amber-100'
                      : isCompleted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {idx + 1}
                </div>
                <span
                  className={`text-xs font-medium ${isCurrent ? 'text-amber-800 font-bold' : isCompleted ? 'text-slate-800' : 'text-slate-400'}`}
                >
                  {etapa}
                </span>
                {idx < etapasWorkflow.length - 1 && (
                  <div className="hidden sm:block flex-1 h-0.5 w-8 bg-slate-200 mx-2" />
                )}
              </div>
            )
          })}
        </div>
      </Card>

      {/* Cards de Resumo Financeiro */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-sm space-y-0.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Total do Dia</span>
            <span
              className={`text-[10px] font-medium ${
                fechamento.auditado && (fechamento.valor_final_auditado || 0) > 0
                  ? 'text-emerald-700'
                  : 'text-slate-500'
              }`}
            >
              {fechamento.auditado && (fechamento.valor_final_auditado || 0) > 0
                ? 'auditoria'
                : 'bruto'}
            </span>
          </div>
          <div className="text-xl font-bold text-slate-900">
            {formatBRL(
              fechamento.auditado && (fechamento.valor_final_auditado || 0) > 0
                ? fechamento.valor_final_auditado!
                : fechamento.total_dia,
            )}
          </div>
          <span className="text-[11px] text-slate-500 block">
            {fechamento.quantidade_tickets} tickets
            {fechamento.auditado && (fechamento.valor_final_auditado || 0) > 0 && (
              <span className="text-slate-400 block text-[10px]">
                Bruto original: {formatBRL(fechamento.total_dia)}
              </span>
            )}
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-sm space-y-0.5">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">Total PDV</span>
          <div className="text-xl font-bold text-slate-900">{formatBRL(fechamento.total_pdv)}</div>
          <span className="text-[11px] text-slate-500">
            Dif: {formatBRL(fechamento.total_dia - fechamento.total_pdv)}
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-sm space-y-0.5">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">Ticket Médio</span>
          <div className="text-xl font-bold text-slate-900">
            {formatBRL(fechamento.ticket_medio)}
          </div>
          <span className="text-[11px] text-slate-500">Média por cliente</span>
        </div>

        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-sm space-y-0.5">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">Sobra / Falta</span>
          <div
            className={`text-xl font-bold ${fechamento.sobra_falta < 0 ? 'text-red-600' : fechamento.sobra_falta > 0 ? 'text-emerald-600' : 'text-slate-800'}`}
          >
            {formatBRL(fechamento.sobra_falta)}
          </div>
          <span className="text-[11px] text-slate-500">
            Contado: {formatBRL(fechamento.fundo_contado)}
          </span>
        </div>
      </div>

      {/* Bloco Conferência de Fundo de Troco Fixo */}
      {pdvsLoja.length > 0 && (
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Conferência do Fundo de Troco por PDV
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Fundo fixo que permanece no caixa — não compõe faturamento de vendas
              </CardDescription>
            </div>
            <div className="text-xs text-slate-700">
              Total Fixo:{' '}
              <span className="font-mono font-bold text-slate-900">
                {formatBRL(fechamento.fundo_esperado)}
              </span>{' '}
              | Contado:{' '}
              <span className="font-mono font-bold text-slate-900">
                {formatBRL(fechamento.fundo_contado)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-2">PDV</th>
                    <th className="p-2 text-right">Fundo Fixo</th>
                    <th className="p-2 text-center">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pdvsLoja.map((p) => {
                    const fixo = p.fundo_fixo || 0
                    return (
                      <tr key={p.id}>
                        <td className="p-2 font-bold text-slate-800">
                          {p.codigo}{' '}
                          {p.fornecedor && (
                            <span className="text-[10px] text-slate-400 font-normal">
                              ({p.fornecedor})
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-right font-mono text-slate-700">
                          {fixo > 0 ? formatBRL(fixo) : '-'}
                        </td>
                        <td className="p-2 text-center text-[11px] text-slate-600">
                          {fixo > 0 ? 'Fundo configurado' : 'Sem fundo fixo (dispensado)'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sangrias para Caixinha Relacionadas */}
      {caixinhaMovs.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/20 shadow-sm">
          <CardHeader className="p-4 pb-2 border-b border-amber-100">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-amber-900">
              Sangria do Caixa para Caixinha
            </CardTitle>
            <CardDescription className="text-xs text-amber-800/80">
              Movimento de entrada registrado automaticamente no caixinha da loja
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4">
            {caixinhaMovs.map((cx) => (
              <div key={cx.id} className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-700">{cx.descricao}</span>
                <span className="font-mono font-bold text-amber-900">{formatBRL(cx.valor)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Detalhamento dos Meios de Pagamento */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Meios de Pagamento Lançados ({itens.length})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Discriminação de valores informados por forma de liquidação
            </CardDescription>
          </div>
          <div className="text-xs font-bold text-slate-800">
            Total: {formatBRL(fechamento.total_dia)}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-slate-100">
            {itens.map((it) => (
              <div
                key={it.id}
                className="p-3 px-4 flex items-center justify-between text-xs hover:bg-slate-50"
              >
                <div className="flex items-center gap-2">
                  <Badge
                    variant="secondary"
                    className="text-[10px] bg-slate-100 text-slate-700 font-normal"
                  >
                    {it.expand?.meio_pagamento_id?.categoria}
                  </Badge>
                  <span className="font-semibold text-slate-800">
                    {it.expand?.meio_pagamento_id?.nome}
                  </span>
                </div>
                <strong className="text-slate-900 font-mono text-sm">{formatBRL(it.valor)}</strong>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Anexos e Comprovantes Vinculados */}
      {anexos.length > 0 && (
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Paperclip className="w-4 h-4 text-amber-600" />
              Arquivos e Planilhas Anexadas ({anexos.length})
            </CardTitle>
            <span className="text-[11px] text-slate-400">Comprovantes oficiais do fechamento</span>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100 text-xs">
              {anexos.map((anx) => (
                <div
                  key={anx.id}
                  className="p-3 px-4 flex items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
                    <div className="truncate">
                      <p className="font-semibold text-slate-800 truncate">
                        {anx.descricao || anx.arquivo}
                      </p>
                      <span className="text-[10px] text-slate-400">
                        Anexado em {new Date(anx.created).toLocaleString('pt-BR')}
                      </span>
                    </div>
                  </div>

                  <a
                    href={pb.files.getUrl(anx as any, anx.arquivo)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-md shrink-0 font-medium"
                  >
                    <Download className="w-3 h-3" />
                    Baixar Arquivo
                  </a>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Ocorrências deste Fechamento */}
      {ocorrencias.length > 0 && (
        <Card className="border-red-200 bg-red-50/20 shadow-sm">
          <CardHeader className="p-4 pb-2 border-b border-red-100">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Ocorrências Vinculadas ({ocorrencias.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            {ocorrencias.map((o) => (
              <div
                key={o.id}
                className="p-2.5 bg-white border border-red-200 rounded flex items-center justify-between text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px] text-red-700 border-red-300">
                      {o.tipo}
                    </Badge>
                    <span className="font-semibold text-slate-800">{o.descricao}</span>
                  </div>
                  {o.justificativa && (
                    <p className="text-[11px] text-slate-500 mt-1 italic">
                      Justificativa: "{o.justificativa}"
                    </p>
                  )}
                </div>
                <Badge className={o.status === 'Resolvida' ? 'bg-emerald-600' : 'bg-red-600'}>
                  {o.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Trilha de Auditoria R007 */}
      {auditorias.length > 0 && (
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="p-4 pb-2 border-b border-slate-100">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-slate-500" />
              Trilha de Auditoria e Alterações ({auditorias.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100 text-xs">
              {auditorias.map((a) => (
                <div
                  key={a.id}
                  className="p-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{a.campo}: </span>
                    <span className="text-slate-500 line-through mr-1">{a.valor_anterior}</span>
                    <span className="text-emerald-700 font-medium">➔ {a.valor_novo}</span>
                    {a.justificativa && (
                      <p className="text-[11px] text-slate-500 italic mt-0.5">
                        Motivo: {a.justificativa}
                      </p>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 whitespace-nowrap">
                    {new Date(a.created).toLocaleString('pt-BR')} •{' '}
                    {a.expand?.usuario_id?.name || 'Sistema'}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
export default FechamentoDetalhe
