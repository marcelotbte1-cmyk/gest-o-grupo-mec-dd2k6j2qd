import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Envelope } from '@/types'
import { Mail, Plus, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { formatarDataBR, paraDataInput } from '@/lib/formatters'

export const Envelopes: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, isAdmin } = useAuth()
  const [envelopes, setEnvelopes] = useState<Envelope[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)

  // Form novo envelope
  const [dataEnvelope, setDataEnvelope] = useState(() => paraDataInput(new Date()))
  const [valor, setValor] = useState<number>(0)
  const [protocolo, setProtocolo] = useState('')
  const [formaDestinacao, setFormaDestinacao] = useState<
    'Entregue via protocolo' | 'Depósito banco'
  >('Depósito banco')
  const [observacoes, setObservacoes] = useState('')
  const [saving, setSaving] = useState(false)

  // Sugestão de excedente em dinheiro baseado no fechamento/auditoria do dia
  const [sugestaoExcedente, setSugestaoExcedente] = useState<{
    valor: number
    origem: 'auditado' | 'bruto'
    detalhe: string
  } | null>(null)
  const [buscandoSugestao, setBuscandoSugestao] = useState(false)

  // Atualização rápida de destinação
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null)

  const { toast } = useToast()

  const isFluxoMarcelo = lojaAtiva && ['Loja 03', 'Loja 06', 'Loja 11'].includes(lojaAtiva.codigo)

  const carregarEnvelopes = async () => {
    if (!lojaAtiva) return
    try {
      setLoading(true)
      const res = await pb.collection('envelopes').getFullList<Envelope>({
        filter: canAccessAllStores ? undefined : `loja_id = '${lojaAtiva.id}'`,
        expand: 'loja_id',
        sort: '-data',
      })
      setEnvelopes(res)
    } catch (err) {
      console.error('Erro ao carregar envelopes:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarEnvelopes()
  }, [lojaAtiva])

  // Busca sugestão de excedente de dinheiro do fechamento/auditoria da data selecionada
  useEffect(() => {
    if (!lojaAtiva || !dataEnvelope || !modalOpen) {
      setSugestaoExcedente(null)
      return
    }

    let cancelado = false
    const buscarSugestaoDia = async () => {
      try {
        setBuscandoSugestao(true)
        const dateStr = dataEnvelope.substring(0, 10)
        const fechamentos = await pb.collection('fechamentos').getFullList<any>({
          filter: `loja_id = '${lojaAtiva.id}' && data >= '${dateStr} 00:00:00.000Z' && data <= '${dateStr} 23:59:59.999Z'`,
          limit: 1,
        })

        if (cancelado) return

        if (fechamentos.length > 0) {
          const f = fechamentos[0]
          const ehAuditado = !!(f.auditado && (f.valor_final_auditado || 0) > 0)

          // Se tiver valor de envelope informado ou dinheiro apurado
          let valorSugerido = 0
          if (f.total_envelope && f.total_envelope > 0) {
            valorSugerido = f.total_envelope
          } else if (f.total_dinheiro && f.total_dinheiro > 0) {
            valorSugerido = f.total_dinheiro
          }

          if (valorSugerido > 0) {
            setSugestaoExcedente({
              valor: Math.round(valorSugerido * 100) / 100,
              origem: ehAuditado ? 'auditado' : 'bruto',
              detalhe: ehAuditado
                ? `Base auditada oficial (fechamento R$ ${(f.valor_final_auditado || 0).toLocaleString('pt-BR')})`
                : `Base bruta do fechamento da loja (pendente de auditoria)`,
            })
          } else {
            setSugestaoExcedente(null)
          }
        } else {
          setSugestaoExcedente(null)
        }
      } catch (err) {
        if (!cancelado) setSugestaoExcedente(null)
      } finally {
        if (!cancelado) setBuscandoSugestao(false)
      }
    }

    buscarSugestaoDia()
    return () => {
      cancelado = true
    }
  }, [lojaAtiva, dataEnvelope, modalOpen])

  const handleSalvarEnvelope = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lojaAtiva || !valor) {
      toast({
        title: 'Valor obrigatório',
        description: 'Informe o valor do recolhimento do envelope.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      await pb.collection('envelopes').create({
        loja_id: lojaAtiva.id,
        data: `${dataEnvelope} 00:00:00.000Z`,
        valor,
        protocolo,
        forma_destinacao: formaDestinacao,
        status: 'Aberto',
        observacoes,
      })

      toast({
        title: 'Envelope gerado com sucesso!',
        description: `Envelope de R$ ${valor.toFixed(2)} cadastrado para recolhimento.`,
      })

      setModalOpen(false)
      setValor(0)
      setProtocolo('')
      setObservacoes('')
      setFormaDestinacao('Depósito banco')
      await carregarEnvelopes()
    } catch (err: any) {
      toast({
        title: 'Erro ao criar envelope',
        description: err.message || 'Falha ao salvar.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleAlterarDestinacao = async (
    envelope: Envelope,
    novaDestinacao: 'Entregue via protocolo' | 'Depósito banco',
  ) => {
    try {
      setAtualizandoId(envelope.id)
      await pb.collection('envelopes').update(envelope.id, {
        forma_destinacao: novaDestinacao,
      })
      setEnvelopes((prev) =>
        prev.map((e) => (e.id === envelope.id ? { ...e, forma_destinacao: novaDestinacao } : e)),
      )
      toast({
        title: 'Destinação atualizada',
        description: `Forma de destinação definida como: ${novaDestinacao}`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar destinação',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setAtualizandoId(null)
    }
  }

  const handleAvancarStatus = async (
    envelope: Envelope,
    proximoStatus: 'Recolhido' | 'Entregue' | 'Depositado' | 'Conciliado',
  ) => {
    try {
      await pb.collection('envelopes').update(envelope.id, {
        status: proximoStatus,
      })
      toast({
        title: 'Envelope atualizado',
        description: `Status alterado para: ${proximoStatus}`,
      })
      await carregarEnvelopes()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const getStatusTexto = (status: string) => {
    switch (status) {
      case 'Conciliado':
        return <span className="font-semibold text-emerald-700">Conciliado</span>
      case 'Depositado':
        return <span className="font-semibold text-blue-700">Depositado</span>
      case 'Entregue':
        return <span className="font-semibold text-purple-700">Entregue via protocolo</span>
      case 'Recolhido':
        return <span className="font-semibold text-amber-700">Recolhido</span>
      default:
        return <span className="text-slate-600">{status}</span>
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-6 h-6 text-blue-600" />
            Controle de Envelopes e Depósitos
          </h1>
          <p className="text-xs text-slate-500">
            {lojaAtiva?.codigo} • {lojaAtiva?.nome} —{' '}
            {isFluxoMarcelo
              ? 'Fluxo: Entrega semanal com protocolo ao Marcelo (E03, E06, E11)'
              : 'Fluxo: Depósito bancário semanal Itaú (E01, E02, E04, E05, E07-E10)'}
          </p>
        </div>

        <Button
          onClick={() => setModalOpen(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-9 shadow-sm"
        >
          <Plus className="w-4 h-4 mr-1.5" /> Gerar Envelope
        </Button>
      </div>

      {/* Regra de Negócio E01-E11 */}
      <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 text-xs flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
        <div>
          <strong>Fluxo do Envelope (R014 / E01-E11):</strong> Criar envelope identificado, exigir
          protocolo e controlar entrega/depósito até a conciliação final com o extrato do Itaú.
        </div>
      </div>

      {/* Tabela de Envelopes */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Envelopes Gerados ({envelopes.length})
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Loja</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3">Protocolo</th>
                <th className="p-3">Destinação</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Carregando envelopes...
                  </td>
                </tr>
              ) : envelopes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Nenhum envelope registrado até o momento.
                  </td>
                </tr>
              ) : (
                envelopes.map((env) => {
                  const destinacaoAtual =
                    env.forma_destinacao ||
                    (isFluxoMarcelo ? 'Entregue via protocolo' : 'Depósito banco')

                  return (
                    <tr key={env.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 whitespace-nowrap text-slate-800 font-medium">
                        <div>{formatarDataBR(env.data)}</div>
                        {env.observacoes && env.observacoes.includes('Auditoria') && (
                          <div className="text-[10px] text-emerald-700 font-normal">
                            base: auditoria
                          </div>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap text-slate-600">
                        {env.expand?.loja_id?.codigo || lojaAtiva?.codigo}
                      </td>
                      <td className="p-3 text-right font-bold text-slate-900 text-sm">
                        <div>{formatBRL(env.valor)}</div>
                        <div className="text-[10px] text-slate-500 font-normal">
                          {env.observacoes?.includes('Auditoria')
                            ? 'origem: auditoria'
                            : 'origem: declaração loja'}
                        </div>
                      </td>
                      <td className="p-3 text-slate-700 font-mono text-xs">
                        {env.protocolo || <span className="text-slate-400 italic">Pendente</span>}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <select
                          aria-label={`Destinação do envelope ${env.protocolo || env.id}`}
                          value={destinacaoAtual}
                          disabled={atualizandoId === env.id}
                          onChange={(e) =>
                            handleAlterarDestinacao(
                              env,
                              e.target.value as 'Entregue via protocolo' | 'Depósito banco',
                            )
                          }
                          className="h-7 px-2 text-xs rounded border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400"
                        >
                          <option value="Entregue via protocolo">Entregue via protocolo</option>
                          <option value="Depósito banco">Depósito banco</option>
                        </select>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {getStatusTexto(env.status)}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {env.status === 'Aberto' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleAvancarStatus(env, 'Recolhido')}
                              className="h-7 text-[11px] text-amber-700 hover:bg-amber-50"
                            >
                              Recolher
                            </Button>
                          )}
                          {env.status === 'Recolhido' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleAvancarStatus(
                                  env,
                                  destinacaoAtual === 'Entregue via protocolo'
                                    ? 'Entregue'
                                    : 'Depositado',
                                )
                              }
                              className="h-7 text-[11px] text-blue-700 hover:bg-blue-50"
                            >
                              {destinacaoAtual === 'Entregue via protocolo'
                                ? 'Confirmar Entrega'
                                : 'Confirmar Depósito'}
                            </Button>
                          )}
                          {(env.status === 'Entregue' || env.status === 'Depositado') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleAvancarStatus(env, 'Conciliado')}
                              className="h-7 text-[11px] text-emerald-700 hover:bg-emerald-50"
                            >
                              Conciliar
                            </Button>
                          )}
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

      {/* Modal Novo Envelope */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Novo Envelope para Recolhimento
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarEnvelope} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Data</label>
              <Input
                type="date"
                value={dataEnvelope}
                onChange={(e) => setDataEnvelope(e.target.value)}
                className="text-xs h-8"
                required
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">Valor do Envelope (R$)</label>
                {sugestaoExcedente && (
                  <button
                    type="button"
                    onClick={() => {
                      setValor(sugestaoExcedente.valor)
                      if (!observacoes) {
                        setObservacoes(
                          `Excedente em dinheiro calculado via ${
                            sugestaoExcedente.origem === 'auditado'
                              ? 'auditoria oficial'
                              : 'fechamento bruto'
                          }.`,
                        )
                      }
                    }}
                    className="text-[10px] text-blue-600 hover:underline"
                  >
                    Usar sugerido: R$ {sugestaoExcedente.valor.toFixed(2)}
                  </button>
                )}
              </div>
              <Input
                type="number"
                step="0.01"
                placeholder="0,00"
                value={valor || ''}
                onChange={(e) => setValor(parseFloat(e.target.value) || 0)}
                className="text-xs h-8 font-semibold"
                required
              />
              {buscandoSugestao && (
                <p className="text-[10px] text-slate-400">Verificando fechamento do dia...</p>
              )}
              {sugestaoExcedente && !buscandoSugestao && (
                <div
                  className={`text-[10px] rounded p-1.5 border ${
                    sugestaoExcedente.origem === 'auditado'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  origem da base:{' '}
                  {sugestaoExcedente.origem === 'auditado'
                    ? 'auditoria oficial'
                    : 'bruto — pendente de auditoria'}{' '}
                  • {sugestaoExcedente.detalhe}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                Número do Protocolo / Lacre
              </label>
              <Input
                placeholder="Ex: PROT-2025-001"
                value={protocolo}
                onChange={(e) => setProtocolo(e.target.value)}
                className="text-xs h-8 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Forma de Destinação</label>
              <select
                aria-label="Forma de Destinação"
                value={formaDestinacao}
                onChange={(e) =>
                  setFormaDestinacao(e.target.value as 'Entregue via protocolo' | 'Depósito banco')
                }
                className="w-full text-xs h-8 px-2 rounded border border-slate-200 bg-white text-slate-800"
              >
                <option value="Entregue via protocolo">Entregue via protocolo</option>
                <option value="Depósito banco">Depósito banco</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Observações</label>
              <Input
                placeholder="Detalhes sobre a entrega..."
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                className="text-xs h-8"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
              >
                {saving ? 'Gerando...' : 'Confirmar Envelope'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default Envelopes
