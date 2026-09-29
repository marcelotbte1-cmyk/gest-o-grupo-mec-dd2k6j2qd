import React, { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Ocorrencia } from '@/types'
import {
  AlertTriangle,
  Plus,
  CheckCircle2,
  Filter,
  AlertCircle,
  FileText,
  ArrowRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

export const Ocorrencias: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, user, can, isAdmin } = useAuth()
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFiltro, setStatusFiltro] = useState<string>('todos')
  const [modalOpen, setModalOpen] = useState(false)

  // Form
  const [tipo, setTipo] = useState<Ocorrencia['tipo']>('Falta de caixa')
  const [categoria, setCategoria] = useState<Ocorrencia['categoria']>('Caixa')
  const [prioridade, setPrioridade] = useState<Ocorrencia['prioridade']>('Alta')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState<number>(0)
  const [justificativa, setJustificativa] = useState('')
  const [saving, setSaving] = useState(false)

  const { toast } = useToast()

  const carregarOcorrencias = async () => {
    try {
      setLoading(true)
      const filters: string[] = []
      if (!canAccessAllStores && lojaAtiva) {
        filters.push(`loja_id = '${lojaAtiva.id}'`)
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
  }, [lojaAtiva, statusFiltro])

  const handleSalvarManual = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lojaAtiva || !descricao) return

    try {
      setSaving(true)
      await pb.collection('ocorrencias').create({
        loja_id: lojaAtiva.id,
        tipo,
        categoria,
        prioridade,
        origem: 'Manual',
        valor: valor || undefined,
        descricao,
        justificativa: justificativa || undefined,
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
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-600">Filtrar por Status:</span>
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
          <span className="text-slate-400 font-medium">Total listado: {ocorrencias.length}</span>
        </div>
      </Card>

      {/* Lista de Ocorrências */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Loja</th>
                <th className="p-3">Tipo / Categoria</th>
                <th className="p-3">Descrição</th>
                <th className="p-3 text-right">Valor</th>
                <th className="p-3 text-center">Prioridade</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-center">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Carregando fila de ocorrências...
                  </td>
                </tr>
              ) : ocorrencias.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    Nenhuma ocorrência encontrada para este filtro.
                  </td>
                </tr>
              ) : (
                ocorrencias.map((oc) => (
                  <tr key={oc.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3 whitespace-nowrap text-slate-600">
                      {new Date(oc.created).toLocaleDateString('pt-BR')}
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
                    <td className="p-3 text-center">{getPriorityBadge(oc.prioridade)}</td>
                    <td className="p-3 text-center">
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
                    <td className="p-3 text-center">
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
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto" />
                      )}
                    </td>
                  </tr>
                ))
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
    </div>
  )
}
export default Ocorrencias
