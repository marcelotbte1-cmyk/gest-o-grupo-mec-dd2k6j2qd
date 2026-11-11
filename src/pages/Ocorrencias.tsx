import React, { useEffect, useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import type { Ocorrencia } from '@/types'
import { AlertTriangle, Plus, CheckCircle2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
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
import { formatarDataBR } from '@/lib/formatters'

export const Ocorrencias: React.FC = () => {
  const [searchParams] = useSearchParams()
  const { lojaAtiva, setLojaAtiva, lojasAutorizadas, canAccessAllStores, user, can, isAdmin } =
    useAuth()
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'ocorrencias',
    'loja',
    canAccessAllStores ? 'all' : lojaAtiva?.id || '',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva && lojaSelecionadaId === 'all') {
      setLojaSelecionadaId(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, lojaSelecionadaId, setLojaSelecionadaId])

  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([])
  const [loading, setLoading] = useState(true)

  type ColunaOcorrencia = 'data' | 'loja' | 'tipo' | 'descricao' | 'valor' | 'prioridade' | 'status'
  const [ordOcorrencia, setOrdOcorrencia] = useState<EstadoOrdenacao<ColunaOcorrencia> | null>({
    campo: 'data',
    direcao: 'desc',
  })

  const ocorrenciasOrdenadas = useMemo(() => {
    return ordenarLista(ocorrencias, ordOcorrencia, (item, campo) => {
      switch (campo) {
        case 'data':
          return item.created || ''
        case 'loja':
          return item.expand?.loja_id?.codigo || lojaAtiva?.codigo || ''
        case 'tipo':
          return item.tipo || ''
        case 'descricao':
          return item.descricao || ''
        case 'valor':
          return item.valor ?? -1
        case 'prioridade':
          return item.prioridade || ''
        case 'status':
          return item.status || ''
        default:
          return ''
      }
    })
  }, [ocorrencias, ordOcorrencia, lojaAtiva])
  const [statusFiltro, setStatusFiltro] = useFiltroPersistente<string>(
    'ocorrencias',
    'status',
    'todos',
  )
  const [modalOpen, setModalOpen] = useState(false)
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false)
  const [ocorrenciaParaExcluir, setOcorrenciaParaExcluir] = useState<Ocorrencia | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  // Form
  const [tipo, setTipo] = useState<Ocorrencia['tipo']>('Falta de caixa')
  const [categoria, setCategoria] = useState<Ocorrencia['categoria']>('Caixa')
  const [prioridade, setPrioridade] = useState<Ocorrencia['prioridade']>('Alta')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState<number>(0)
  const [justificativa, setJustificativa] = useState('')
  const [lojaParamId, setLojaParamId] = useState<string>('')
  const [fechamentoParamId, setFechamentoParamId] = useState<string>('')
  const [saving, setSaving] = useState(false)

  const { toast } = useToast()

  // Efeito para capturar parâmetros de URL pré-preenchidos (ex: via /ocorrencias?tipo=...&loja_id=...&valor=...)
  useEffect(() => {
    const pTipo = searchParams.get('tipo')
    const pValor = searchParams.get('valor')
    const pDescricao = searchParams.get('descricao')
    const pLojaId = searchParams.get('loja_id')
    const pFechamentoId = searchParams.get('fechamento_id')
    const pAbrir = searchParams.get('novo')

    if (pTipo) setTipo(pTipo as any)
    if (pValor) {
      const parsed = parseFloat(pValor.replace(',', '.'))
      if (!isNaN(parsed)) setValor(parsed)
    }
    if (pDescricao) setDescricao(pDescricao)
    if (pLojaId) setLojaParamId(pLojaId)
    if (pFechamentoId) setFechamentoParamId(pFechamentoId)
    if (pAbrir === '1' || pTipo || pDescricao) {
      setModalOpen(true)
    }
  }, [searchParams])

  const carregarOcorrencias = async () => {
    try {
      setLoading(true)
      const filters: string[] = []
      const isTodas = lojaSelecionadaId === 'all'

      if (!isTodas) {
        const idAlvo = lojaSelecionadaId || lojaAtiva?.id
        if (idAlvo) {
          filters.push(`loja_id = '${idAlvo}'`)
        }
      } else if (!canAccessAllStores && lojasAutorizadas.length > 0) {
        const cond = lojasAutorizadas.map((l) => `loja_id = '${l.id}'`).join(' || ')
        filters.push(`(${cond})`)
      }

      if (statusFiltro !== 'todos') {
        filters.push(`status = '${statusFiltro}'`)
      }

      const res = await pb.collection('ocorrencias').getFullList<Ocorrencia>({
        filter: filters.join(' && ') || undefined,
        expand: 'loja_id,responsavel_id',
        sort: '-created',
      })
      setOcorrencias(res)
    } catch (err) {
      console.error('Erro ao carregar ocorrências:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarOcorrencias()
  }, [lojaSelecionadaId, lojaAtiva, statusFiltro])

  const handleSalvarManual = async (e: React.FormEvent) => {
    e.preventDefault()
    const lojaDestinoId = lojaParamId || lojaAtiva?.id
    if (!lojaDestinoId || !descricao) return

    try {
      setSaving(true)
      await pb.collection('ocorrencias').create({
        loja_id: lojaDestinoId,
        tipo,
        categoria,
        prioridade,
        origem: 'Manual',
        valor: valor || undefined,
        descricao,
        justificativa: justificativa || undefined,
        fechamento_id: fechamentoParamId || undefined,
        status: 'Aberta',
        responsavel_id: user?.id,
      })

      toast({
        title: 'Ocorrência registrada!',
        description: 'Divergência encaminhada para a fila de tratamento.',
      })

      setModalOpen(false)
      setDescricao('')
      setValor(0)
      setJustificativa('')
      await carregarOcorrencias()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const podeExcluirOcorrencia = (oc: Ocorrencia): boolean => {
    if (isAdmin) return true
    if (can('ocorrencias', 'excluir')) {
      return oc.responsavel_id === user?.id
    }
    // Em fase de testes, o autor da ocorrência também pode excluí-la
    return Boolean(user?.id && oc.responsavel_id === user?.id)
  }

  const handleExcluirOcorrencia = async () => {
    if (!ocorrenciaParaExcluir) return

    try {
      setExcluindo(true)
      await pb.collection('ocorrencias').delete(ocorrenciaParaExcluir.id)
      toast({
        title: 'Ocorrência excluída',
        description: 'Registro removido com sucesso.',
      })
      setModalExcluirAberto(false)
      setOcorrenciaParaExcluir(null)
      await carregarOcorrencias()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir ocorrência',
        description: err.message || 'Falha na exclusão.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  const handleResolver = async (oc: Ocorrencia) => {
    const just = window.prompt(
      'Informe a justificativa/ação tomada para resolver esta ocorrência:',
      oc.justificativa || '',
    )
    if (just === null) return

    try {
      await pb.collection('ocorrencias').update(oc.id, {
        status: 'Resolvida',
        justificativa: just,
      })
      toast({
        title: 'Ocorrência resolvida com sucesso!',
      })
      await carregarOcorrencias()
    } catch (err: any) {
      toast({
        title: 'Erro ao resolver ocorrência',
        description: err.message,
        variant: 'destructive',
      })
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const getPriorityBadge = (p: string) => {
    switch (p) {
      case 'Crítica':
      case 'Alta':
        return <Badge className="bg-red-600 text-white text-[10px]">Alta</Badge>
      case 'Média':
        return <Badge className="bg-amber-600 text-white text-[10px]">Média</Badge>
      default:
        return (
          <Badge variant="secondary" className="text-[10px]">
            Baixa
          </Badge>
        )
    }
  }

  const temPermissaoOcorrencias = isAdmin || can('ocorrencias', 'visualizar')

  if (!temPermissaoOcorrencias) {
    return (
      <div className="p-8 text-center text-slate-500">
        Você não possui permissão para visualizar ocorrências.
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-red-600" />
            Fila de Ocorrências e Divergências
          </h1>
          <p className="text-xs text-slate-500">
            Divergências de caixa, PDV, adquirentes e controle operacional com justificativas
            obrigatórias
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setModalOpen(true)}
            className="bg-red-600 hover:bg-red-700 text-white text-xs h-9 shadow-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Registrar Ocorrência
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <Card className="border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Loja:</span>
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
                className="h-8 px-2 rounded border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                {canAccessAllStores && <option value="all">Todas as Lojas</option>}
                {lojasAutorizadas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} — {l.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-600">Status:</span>
              <select
                value={statusFiltro}
                onChange={(e) => setStatusFiltro(e.target.value)}
                className="h-8 px-2 rounded border border-slate-200 bg-white"
              >
                <option value="todos">Todas as Ocorrências</option>
                <option value="Aberta">Abertas</option>
                <option value="Em análise">Em análise</option>
                <option value="Resolvida">Resolvidas</option>
              </select>
            </div>
          </div>
          <span className="text-slate-400 font-medium">Total listado: {ocorrencias.length}</span>
        </div>
      </Card>

      {/* Lista de Ocorrências */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <CabecalhoOrdenavel
                  campo="data"
                  label="Data"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="loja"
                  label="Loja"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="tipo"
                  label="Tipo / Categoria"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="descricao"
                  label="Descrição"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="p-3"
                />
                <CabecalhoOrdenavel
                  campo="valor"
                  label="Valor"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-3 text-right"
                />
                <CabecalhoOrdenavel
                  campo="prioridade"
                  label="Prioridade"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  alinhamento="center"
                  className="p-3 text-center"
                />
                <CabecalhoOrdenavel
                  campo="status"
                  label="Status"
                  ordenacao={ordOcorrencia}
                  onOrdenar={(c) => setOrdOcorrencia((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  alinhamento="center"
                  className="p-3 text-center"
                />
                <th className="p-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Carregando fila de ocorrências...
                  </td>
                </tr>
              ) : ocorrenciasOrdenadas.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Nenhuma ocorrência encontrada para este filtro.
                  </td>
                </tr>
              ) : (
                ocorrenciasOrdenadas.map((oc) => {
                  const podeExcluir = podeExcluirOcorrencia(oc)

                  return (
                    <tr key={oc.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 whitespace-nowrap text-slate-600">
                        {formatarDataBR(oc.created)}
                      </td>
                      <td className="p-3 whitespace-nowrap font-medium text-slate-800">
                        {oc.expand?.loja_id?.codigo || lojaAtiva?.codigo}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-slate-900">{oc.tipo}</span>
                          <span className="text-[10px] text-slate-400">
                            {oc.categoria} ({oc.origem})
                          </span>
                        </div>
                      </td>
                      <td className="p-3 text-slate-700 max-w-xs">
                        <p className="truncate">{oc.descricao}</p>
                        {oc.justificativa && (
                          <p className="text-[11px] text-slate-500 italic truncate mt-0.5">
                            Justificativa: "{oc.justificativa}"
                          </p>
                        )}
                      </td>
                      <td className="p-3 text-right font-bold text-slate-900">
                        {oc.valor != null ? formatBRL(oc.valor) : '-'}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        {getPriorityBadge(oc.prioridade)}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <Badge
                          className={
                            oc.status === 'Resolvida'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-red-600 text-white'
                          }
                        >
                          {oc.status}
                        </Badge>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {oc.status !== 'Resolvida' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleResolver(oc)}
                              className="h-7 text-[11px] text-emerald-700 hover:bg-emerald-50 border-emerald-300"
                            >
                              Resolver
                            </Button>
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          )}
                          {podeExcluir && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setOcorrenciaParaExcluir(oc)
                                setModalExcluirAberto(true)
                              }}
                              className="h-7 px-2 text-[11px] text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                              title="Excluir ocorrência"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* Modal Registrar Ocorrência Manual */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Registrar Nova Ocorrência
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarManual} className="space-y-3.5 pt-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">Tipo de Divergência</label>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as any)}
                  className="w-full text-xs h-8 px-2 rounded border border-slate-200 bg-white"
                >
                  <option value="Falta de caixa">Falta de caixa</option>
                  <option value="Sobra de caixa">Sobra de caixa</option>
                  <option value="Divergência PDV">Divergência PDV</option>
                  <option value="Divergência Cielo">Divergência Cielo</option>
                  <option value="Divergência Rede">Divergência Rede</option>
                  <option value="Divergência Itaú">Divergência Itaú</option>
                  <option value="PIX">PIX</option>
                  <option value="Voucher">Voucher</option>
                  <option value="iFood">iFood</option>
                  <option value="Temperatura irregular">Temperatura irregular</option>
                  <option value="Depósito/Envelope divergente">Depósito/Envelope divergente</option>
                  <option value="Outros">Outros</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">Prioridade</label>
                <select
                  value={prioridade}
                  onChange={(e) => setPrioridade(e.target.value as any)}
                  className="w-full text-xs h-8 px-2 rounded border border-slate-200 bg-white"
                >
                  <option value="Alta">Alta</option>
                  <option value="Média">Média</option>
                  <option value="Baixa">Baixa</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">Descrição Detalhada</label>
              <Input
                placeholder="Descreva o que ocorreu..."
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                className="text-xs h-8"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                Valor Envolvido (R$ - opcional)
              </label>
              <Input
                type="number"
                step="0.01"
                placeholder="0,00"
                value={valor || ''}
                onChange={(e) => setValor(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                Justificativa Inicial / Providência
              </label>
              <Input
                placeholder="Informações fornecidas pelo operador ou gerente..."
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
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
                className="bg-red-600 hover:bg-red-700 text-white text-xs"
              >
                {saving ? 'Registrando...' : 'Criar Ocorrência'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Confirmação de Exclusão */}
      <Dialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Confirmar Exclusão de Ocorrência
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O sistema está em fase de testes. Esta ação removerá a ocorrência definitivamente.
            </DialogDescription>
          </DialogHeader>

          {ocorrenciaParaExcluir && (
            <div className="space-y-2 py-2 text-slate-700">
              <p>Deseja realmente excluir esta ocorrência?</p>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
                <div>
                  <strong>Tipo:</strong> {ocorrenciaParaExcluir.tipo} (
                  {ocorrenciaParaExcluir.categoria})
                </div>
                <div>
                  <strong>Descrição:</strong> {ocorrenciaParaExcluir.descricao}
                </div>
                {ocorrenciaParaExcluir.valor != null && (
                  <div>
                    <strong>Valor:</strong> {formatBRL(ocorrenciaParaExcluir.valor)}
                  </div>
                )}
                <div>
                  <strong>Status:</strong> {ocorrenciaParaExcluir.status}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={excluindo}
              onClick={() => setModalExcluirAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={excluindo}
              onClick={handleExcluirOcorrencia}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {excluindo ? 'Excluindo...' : 'Sim, Excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default Ocorrencias
