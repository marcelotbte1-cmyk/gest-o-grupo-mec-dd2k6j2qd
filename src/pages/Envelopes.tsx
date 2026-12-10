import React, { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Envelope } from '@/types'
import { Mail, Plus, ShieldCheck, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import { formatarDataBR, paraDataInput } from '@/lib/formatters'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  type EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'

export const Envelopes: React.FC = () => {
  const { lojaAtiva, setLojaAtiva, lojasAutorizadas, canAccessAllStores, user, isAdmin } = useAuth()
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'envelopes',
    'loja',
    canAccessAllStores ? 'all' : lojaAtiva?.id || '',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva && lojaSelecionadaId === 'all') {
      setLojaSelecionadaId(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, lojaSelecionadaId, setLojaSelecionadaId])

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

  // Edição (Admin)
  const [modalEditarOpen, setModalEditarOpen] = useState(false)
  const [envelopeParaEditar, setEnvelopeParaEditar] = useState<Envelope | null>(null)
  const [editData, setEditData] = useState('')
  const [editValor, setEditValor] = useState<number>(0)
  const [editProtocolo, setEditProtocolo] = useState('')
  const [editDestinacao, setEditDestinacao] = useState<'Entregue via protocolo' | 'Depósito banco'>(
    'Depósito banco',
  )
  const [editStatus, setEditStatus] = useState<
    'Aberto' | 'Recolhido' | 'Entregue' | 'Depositado' | 'Conciliado'
  >('Aberto')
  const [editObservacoes, setEditObservacoes] = useState('')
  const [salvandoEdicao, setSalvandoEdicao] = useState(false)

  // Exclusão (Admin)
  const [modalExcluirOpen, setModalExcluirOpen] = useState(false)
  const [envelopeParaExcluir, setEnvelopeParaExcluir] = useState<Envelope | null>(null)
  const [justificativaExclusao, setJustificativaExclusao] = useState('')
  const [excluindo, setExcluindo] = useState(false)

  // Sugestão de excedente em dinheiro baseado no fechamento/auditoria do dia
  const [sugestaoExcedente, setSugestaoExcedente] = useState<{
    valor: number
    origem: 'auditado' | 'bruto'
    detalhe: string
  } | null>(null)
  const [buscandoSugestao, setBuscandoSugestao] = useState(false)

  // Atualização rápida de destinação
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null)

  const isFluxoMarcelo = lojaAtiva && ['Loja 03', 'Loja 06', 'Loja 11'].includes(lojaAtiva.codigo)

  // Ordenação da grade de envelopes (padrão CabecalhoOrdenavel)
  type CampoOrdenacaoEnvelopes = 'data' | 'loja' | 'valor' | 'protocolo' | 'destinacao' | 'status'
  const [ordenacaoEnvelopes, setOrdenacaoEnvelopes] =
    useState<EstadoOrdenacao<CampoOrdenacaoEnvelopes> | null>(null)

  const obterValorEnvelope = (env: Envelope, campo: CampoOrdenacaoEnvelopes): string | number => {
    switch (campo) {
      case 'data':
        return env.data || ''
      case 'loja':
        return env.expand?.loja_id?.codigo || lojaAtiva?.codigo || ''
      case 'valor':
        return env.valor || 0
      case 'protocolo':
        return env.protocolo || ''
      case 'destinacao':
        return (
          env.forma_destinacao || (isFluxoMarcelo ? 'Entregue via protocolo' : 'Depósito banco')
        )
      case 'status':
        return env.status || ''
    }
  }

  const envelopesOrdenadas = useMemo(
    () => ordenarLista(envelopes, ordenacaoEnvelopes, obterValorEnvelope),
    [envelopes, ordenacaoEnvelopes, lojaAtiva?.codigo, isFluxoMarcelo],
  )

  const { toast } = useToast()

  const carregarEnvelopes = async () => {
    try {
      setLoading(true)
      const isTodas = lojaSelecionadaId === 'all'
      let filterPb: string | undefined = undefined

      if (!isTodas) {
        const idAlvo = lojaSelecionadaId || lojaAtiva?.id
        if (idAlvo) filterPb = `loja_id = '${idAlvo}'`
      } else if (!canAccessAllStores && lojasAutorizadas.length > 0) {
        filterPb = lojasAutorizadas.map((l) => `loja_id = '${l.id}'`).join(' || ')
      }

      const res = await pb.collection('envelopes').getFullList<Envelope>({
        filter: filterPb,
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
  }, [lojaSelecionadaId, lojaAtiva])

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
    const lojaDestino =
      (lojaSelecionadaId !== 'all' && lojasAutorizadas.find((l) => l.id === lojaSelecionadaId)) ||
      lojaAtiva

    if (!lojaDestino || !valor) {
      toast({
        title: 'Valor obrigatório',
        description: 'Informe o valor do recolhimento do envelope e selecione uma loja.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      await pb.collection('envelopes').create({
        loja_id: lojaDestino.id,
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

  // Abertura do Modal de Edição (Admin)
  const handleAbrirEditar = (env: Envelope) => {
    setEnvelopeParaEditar(env)
    setEditData(env.data ? env.data.substring(0, 10) : paraDataInput(new Date()))
    setEditValor(env.valor || 0)
    setEditProtocolo(env.protocolo || '')
    setEditDestinacao(env.forma_destinacao || 'Depósito banco')
    setEditStatus((env.status as any) || 'Aberto')
    setEditObservacoes(env.observacoes || '')
    setModalEditarOpen(true)
  }

  // Salvar Edição com Trilha de Auditoria (Admin)
  const handleSalvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!envelopeParaEditar) return

    try {
      setSalvandoEdicao(true)
      const dataIso = `${editData} 00:00:00.000Z`
      const payload: Partial<Envelope> = {
        data: dataIso,
        valor: editValor,
        protocolo: editProtocolo,
        forma_destinacao: editDestinacao,
        status: editStatus,
        observacoes: editObservacoes,
      }

      await pb.collection('envelopes').update(envelopeParaEditar.id, payload)

      // Trilha de auditoria
      try {
        const usuarioId = user?.id || pb.authStore.model?.id
        if (usuarioId) {
          await pb.collection('auditoria').create({
            usuario_id: usuarioId,
            entidade: 'envelopes',
            registro_id: envelopeParaEditar.id,
            campo: 'EDITAR ENVELOPE',
            valor_anterior: JSON.stringify({
              data: envelopeParaEditar.data,
              valor: envelopeParaEditar.valor,
              protocolo: envelopeParaEditar.protocolo,
              forma_destinacao: envelopeParaEditar.forma_destinacao,
              status: envelopeParaEditar.status,
              observacoes: envelopeParaEditar.observacoes,
            }),
            valor_novo: JSON.stringify(payload),
            justificativa: `Edição administrativa por ${user?.name || 'Administrador'} (facilitação de testes)`,
          })
        }
      } catch (auditErr) {
        console.warn('Aviso ao registrar auditoria de edição de envelope:', auditErr)
      }

      toast({
        title: 'Envelope atualizado com sucesso!',
        description: `Envelope alterado pelo Administrador.`,
      })
      setModalEditarOpen(false)
      setEnvelopeParaEditar(null)
      await carregarEnvelopes()
    } catch (err: any) {
      toast({
        title: 'Erro ao editar envelope',
        description: err.message || 'Falha ao salvar alterações.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoEdicao(false)
    }
  }

  // Abertura do Modal de Exclusão (Admin)
  const handleAbrirExcluir = (env: Envelope) => {
    setEnvelopeParaExcluir(env)
    setJustificativaExclusao('')
    setModalExcluirOpen(true)
  }

  // Confirmar Exclusão com Confirmação e Trilha de Auditoria (Admin)
  const handleConfirmarExclusao = async () => {
    if (!envelopeParaExcluir) return

    try {
      setExcluindo(true)
      const idParaRemover = envelopeParaExcluir.id

      // Trilha de auditoria ANTES da exclusão física
      try {
        const usuarioId = user?.id || pb.authStore.model?.id
        if (usuarioId) {
          await pb.collection('auditoria').create({
            usuario_id: usuarioId,
            entidade: 'envelopes',
            registro_id: idParaRemover,
            campo: 'EXCLUIR ENVELOPE',
            valor_anterior: JSON.stringify({
              id: envelopeParaExcluir.id,
              loja_id: envelopeParaExcluir.loja_id,
              data: envelopeParaExcluir.data,
              valor: envelopeParaExcluir.valor,
              protocolo: envelopeParaExcluir.protocolo,
              forma_destinacao: envelopeParaExcluir.forma_destinacao,
              status: envelopeParaExcluir.status,
              observacoes: envelopeParaExcluir.observacoes,
            }),
            valor_novo: null,
            justificativa: justificativaExclusao.trim()
              ? `Exclusão administrativa: ${justificativaExclusao.trim()}`
              : `Exclusão pelo Administrador (${user?.name || 'Admin'}) para facilitação de testes`,
          })
        }
      } catch (auditErr) {
        console.warn('Aviso ao registrar auditoria de exclusão de envelope:', auditErr)
      }

      await pb.collection('envelopes').delete(idParaRemover)

      toast({
        title: 'Envelope excluído',
        description: `O envelope de R$ ${envelopeParaExcluir.valor.toFixed(2)} foi removido com sucesso.`,
      })
      setModalExcluirOpen(false)
      setEnvelopeParaExcluir(null)
      await carregarEnvelopes()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir envelope',
        description: err.message || 'Falha ao remover registro.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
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
            {lojaSelecionadaId === 'all'
              ? 'Todas as Lojas autorizadas — Visão Consolidada'
              : `${lojaAtiva?.codigo} • ${lojaAtiva?.nome} — ${
                  isFluxoMarcelo
                    ? 'Fluxo: Entrega semanal com protocolo ao Marcelo (E03, E06, E11)'
                    : 'Fluxo: Depósito bancário semanal Itaú (E01, E02, E04, E05, E07-E10)'
                }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Loja */}
          <select
            value={lojaSelecionadaId}
            aria-label="Selecionar Loja"
            onChange={(e) => {
              const val = e.target.value
              setLojaSelecionadaId(val)
              if (val !== 'all') {
                const lj = lojasAutorizadas.find((l) => l.id === val)
                if (lj) setLojaAtiva(lj)
              }
            }}
            className="h-9 px-2.5 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-800"
          >
            {canAccessAllStores && <option value="all">Todas as Lojas</option>}
            {lojasAutorizadas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.codigo} — {l.nome}
              </option>
            ))}
          </select>

          <Button
            onClick={() => setModalOpen(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-9 shadow-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Gerar Envelope
          </Button>
        </div>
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
                <CabecalhoOrdenavel
                  campo="data"
                  label="Data"
                  ordenacao={ordenacaoEnvelopes}
                  onOrdenar={(c) =>
                    setOrdenacaoEnvelopes((prev) => alternarOrdenacao(prev, c, 'desc'))
                  }
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="loja"
                  label="Loja"
                  ordenacao={ordenacaoEnvelopes}
                  onOrdenar={(c) =>
                    setOrdenacaoEnvelopes((prev) => alternarOrdenacao(prev, c, 'asc'))
                  }
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="valor"
                  label="Valor"
                  alinhamento="right"
                  ordenacao={ordenacaoEnvelopes}
                  onOrdenar={(c) =>
                    setOrdenacaoEnvelopes((prev) => alternarOrdenacao(prev, c, 'desc'))
                  }
                  className="p-3 text-right"
                />
                <CabecalhoOrdenavel
                  campo="protocolo"
                  label="Protocolo"
                  ordenacao={ordenacaoEnvelopes}
                  onOrdenar={(c) =>
                    setOrdenacaoEnvelopes((prev) => alternarOrdenacao(prev, c, 'asc'))
                  }
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="destinacao"
                  label="Destinação"
                  ordenacao={ordenacaoEnvelopes}
                  onOrdenar={(c) =>
                    setOrdenacaoEnvelopes((prev) => alternarOrdenacao(prev, c, 'asc'))
                  }
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="status"
                  label="Status"
                  alinhamento="center"
                  ordenacao={ordenacaoEnvelopes}
                  onOrdenar={(c) =>
                    setOrdenacaoEnvelopes((prev) => alternarOrdenacao(prev, c, 'asc'))
                  }
                  className="p-3 text-center"
                />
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
                envelopesOrdenadas.map((env) => {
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

                          {/* Botões Editar e Excluir visíveis exclusivamente para Administrador */}
                          {isAdmin && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleAbrirEditar(env)}
                                className="h-7 px-2 text-[11px] text-slate-700 hover:text-blue-700 hover:bg-blue-50"
                                title="Editar envelope (Admin)"
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                Editar
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleAbrirExcluir(env)}
                                className="h-7 px-2 text-[11px] text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                title="Excluir envelope (Admin)"
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                Excluir
                              </Button>
                            </>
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

      {/* Modal Editar Envelope (Admin) */}
      <Dialog open={modalEditarOpen} onOpenChange={setModalEditarOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Pencil className="w-4 h-4 text-blue-600" />
              Editar Envelope (Administrador)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Alteração disponível para facilitar testes. Todas as edições são registradas na trilha
              de auditoria.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSalvarEdicao} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Data</label>
              <Input
                type="date"
                value={editData}
                onChange={(e) => setEditData(e.target.value)}
                className="text-xs h-8"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Valor do Envelope (R$)</label>
              <Input
                type="number"
                step="0.01"
                placeholder="0,00"
                value={editValor || ''}
                onChange={(e) => setEditValor(parseFloat(e.target.value) || 0)}
                className="text-xs h-8 font-semibold"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                Número do Protocolo / Lacre
              </label>
              <Input
                placeholder="Ex: PROT-2025-001"
                value={editProtocolo}
                onChange={(e) => setEditProtocolo(e.target.value)}
                className="text-xs h-8 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">Forma de Destinação</label>
                <select
                  aria-label="Forma de Destinação"
                  value={editDestinacao}
                  onChange={(e) =>
                    setEditDestinacao(e.target.value as 'Entregue via protocolo' | 'Depósito banco')
                  }
                  className="w-full text-xs h-8 px-2 rounded border border-slate-200 bg-white text-slate-800"
                >
                  <option value="Entregue via protocolo">Entregue via protocolo</option>
                  <option value="Depósito banco">Depósito banco</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">Status</label>
                <select
                  aria-label="Status do Envelope"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full text-xs h-8 px-2 rounded border border-slate-200 bg-white text-slate-800"
                >
                  <option value="Aberto">Aberto</option>
                  <option value="Recolhido">Recolhido</option>
                  <option value="Entregue">Entregue</option>
                  <option value="Depositado">Depositado</option>
                  <option value="Conciliado">Conciliado</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Observações</label>
              <Input
                placeholder="Detalhes..."
                value={editObservacoes}
                onChange={(e) => setEditObservacoes(e.target.value)}
                className="text-xs h-8"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEditarOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={salvandoEdicao}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs"
              >
                {salvandoEdicao ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Excluir Envelope com Confirmação e Auditoria (Admin) */}
      <Dialog open={modalExcluirOpen} onOpenChange={setModalExcluirOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Confirmar Exclusão de Envelope
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Apenas Administradores podem excluir envelopes. Esta ação é irreversível e será
              gravada na trilha de auditoria.
            </DialogDescription>
          </DialogHeader>

          {envelopeParaExcluir && (
            <div className="space-y-3 py-2 text-xs text-slate-700">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-1">
                <div>
                  Data: <strong>{formatarDataBR(envelopeParaExcluir.data)}</strong>
                </div>
                <div>
                  Valor: <strong>{formatBRL(envelopeParaExcluir.valor)}</strong>
                </div>
                <div>
                  Protocolo: <strong>{envelopeParaExcluir.protocolo || 'Sem protocolo'}</strong>
                </div>
                <div>
                  Status: <strong>{envelopeParaExcluir.status}</strong>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Justificativa / Motivo da Exclusão (opcional)
                </label>
                <Input
                  placeholder="Ex: Teste cancelado, lançamento duplicado..."
                  value={justificativaExclusao}
                  onChange={(e) => setJustificativaExclusao(e.target.value)}
                  className="text-xs h-8"
                />
              </div>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={excluindo}
              onClick={() => setModalExcluirOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={excluindo}
              onClick={handleConfirmarExclusao}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {excluindo ? 'Excluindo...' : 'Sim, Excluir Envelope'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default Envelopes
