import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Palmtree,
  Plus,
  Search,
  Filter,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Calendar,
  Building,
  User,
  ArrowRight,
  Trash2,
  Edit3,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import type { Colaborador, FeriasEvento, FeriasPeriodo, Loja, SituacaoFeriasPeriodo } from '@/types'
import {
  listAllFeriasPeriodos,
  listColaboradores,
  listFeriasEventos,
  createFeriasPeriodo,
  updateFeriasPeriodo,
  deleteFeriasPeriodo,
  derivarSituacaoFeriasPeriodo,
  getParametrosRh,
} from '@/services/rh'
import { paraDataInput } from '@/lib/formatters'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import { recalcularFolhasAposMudancaFerias } from '@/services/pontoSincroniaFerias'
import type { PontoFolha } from '@/types'

export const FeriasPeriodos: React.FC = () => {
  const { toast } = useToast()
  const { lojaAtiva, canAccessAllStores, lojasAutorizadas, can, isAdmin } = useAuth()

  const [periodos, setPeriodos] = useState<FeriasPeriodo[]>([])
  const [eventos, setEventos] = useState<FeriasEvento[]>([])
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [params, setParams] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  // Filtros
  const [filtroLoja, setFiltroLoja] = useFiltroPersistente<string>(
    'rh_ferias_periodos',
    'loja',
    canAccessAllStores ? 'all' : lojaAtiva?.id || 'all',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva && filtroLoja === 'all') {
      setFiltroLoja(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, filtroLoja, setFiltroLoja])
  const [filtroSituacao, setFiltroSituacao] = useFiltroPersistente<string>(
    'rh_ferias_periodos',
    'situacao',
    'all',
  )
  const [filtroBusca, setFiltroBusca] = useFiltroPersistente<string>(
    'rh_ferias_periodos',
    'busca',
    '',
  )

  // Colaboradores ativos sem nenhum período aquisitivo cadastrado
  const colaboradoresSemPeriodo = colaboradores.filter((c) => {
    const temPeriodo = periodos.some((p) => p.colaborador_id === c.id)
    if (temPeriodo) return false

    if (filtroLoja !== 'all' && c.loja_atuante_id !== filtroLoja) {
      return false
    }
    if (filtroBusca.trim()) {
      const b = filtroBusca.toLowerCase()
      if (!c.nome_completo?.toLowerCase().includes(b)) {
        return false
      }
    }
    // Se filtrar por situação de período específico, não exibe quem não tem período (a menos que seja "all")
    if (filtroSituacao !== 'all') {
      return false
    }
    return true
  })

  // Modal Novo Período
  const [modalPeriodoAberto, setModalPeriodoAberto] = useState(false)
  const [modalEditarPeriodoAberto, setModalEditarPeriodoAberto] = useState(false)
  const [periodoEmEdicao, setPeriodoEmEdicao] = useState<FeriasPeriodo | null>(null)
  const [periodoParaExcluir, setPeriodoParaExcluir] = useState<FeriasPeriodo | null>(null)
  const [excluindoPeriodo, setExcluindoPeriodo] = useState(false)
  const [periodoForm, setPeriodoForm] = useState<Partial<FeriasPeriodo>>({
    colaborador_id: '',
    dias_direito: 30,
    situacao: 'Dentro do prazo',
  })
  const [edicaoForm, setEdicaoForm] = useState<Partial<FeriasPeriodo>>({})

  // SINCRONIA REVERSA DE FÉRIAS: após remover/editar/salvar um período, as folhas
  // 'Em preenchimento' afetadas são recalculadas em segundo plano (fire-and-forget)
  // — dias 'ferias' fora de todo período vigente voltam a 'trabalho' (regra 0.0.780
  // reversa), dias dentro de período viram 'ferias' e os saldos são regravados.
  // Folhas fechadas/assinadas não são tocadas; erro é não-bloqueante.
  const sincronizarFolhasAposMudanca = (
    colaboradorId?: string,
    janelas?: Array<{ inicio: string; fim: string }>,
  ) => {
    if (!colaboradorId) return
    recalcularFolhasAposMudancaFerias({ colaboradorId, janelasAfetadas: janelas })
      .then((res) => {
        if (res.folhasRecalculadas > 0) {
          const diasTxt =
            res.diasRevertidos > 0 ? ` (${res.diasRevertidos} dia(s) revertido(s))` : ''
          toast({
            title: 'Folhas recalculadas',
            description: `${res.folhasRecalculadas} folha(s) 'Em preenchimento' sincronizada(s) com os períodos de férias vigentes${diasTxt}.`,
          })
        }
        if (res.erros.length > 0) {
          toast({
            title: 'Aviso: falha ao recalcular algumas folhas',
            description: res.erros.slice(0, 3).join(' | '),
            variant: 'destructive',
          })
        }
      })
      .catch((err) => {
        console.warn('Falha na sincronia de folhas após mudança de férias:', err)
      })
  }

  const carregarDados = async () => {
    try {
      setLoading(true)
      const [allPeriodos, allEventos, colabs, listaLojas, parametros] = await Promise.all([
        listAllFeriasPeriodos(),
        listFeriasEventos(),
        listColaboradores({ situacao: 'Ativo' }),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        getParametrosRh(),
      ])
      setPeriodos(allPeriodos)
      setEventos(allEventos)
      setColaboradores(colabs)
      setLojas(listaLojas)
      setParams(parametros)
    } catch (err: any) {
      console.error('Erro ao carregar férias:', err)
      toast({
        title: 'Erro ao carregar períodos de férias',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [])

  const diasAlerta = parseInt(params.ferias_alerta_dias_limite || '60')

  // Mapear situações dinâmicas
  const periodosComStatus = periodos.map((p) => {
    const situacaoDerivada = derivarSituacaoFeriasPeriodo(p, eventos, diasAlerta)
    return {
      ...p,
      situacaoDerivada,
    }
  })

  // Filtros
  const periodosFiltrados = periodosComStatus.filter((p) => {
    const colab = p.expand?.colaborador_id
    if (filtroLoja !== 'all' && colab?.loja_atuante_id !== filtroLoja) {
      return false
    }
    if (filtroSituacao !== 'all' && p.situacaoDerivada !== filtroSituacao) {
      return false
    }
    if (filtroBusca.trim()) {
      const b = filtroBusca.toLowerCase()
      if (!colab?.nome_completo?.toLowerCase().includes(b)) {
        return false
      }
    }
    return true
  })

  // Contadores
  const qtdVencidos = periodosComStatus.filter((p) => p.situacaoDerivada === 'Vencido').length
  const qtdAVencer = periodosComStatus.filter((p) => p.situacaoDerivada === 'A vencer').length
  const qtdProgramados = periodosComStatus.filter((p) => p.situacaoDerivada === 'Programado').length
  const qtdUsufruidos = periodosComStatus.filter((p) => p.situacaoDerivada === 'Usufruído').length

  const handleSalvarPeriodo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !periodoForm.colaborador_id ||
      !periodoForm.inicio_aquisitivo ||
      !periodoForm.fim_aquisitivo
    ) {
      toast({ title: 'Preencha todos os campos obrigatórios', variant: 'destructive' })
      return
    }

    try {
      await createFeriasPeriodo(periodoForm)
      toast({ title: 'Período aquisitivo cadastrado com sucesso' })
      setModalPeriodoAberto(false)
      // Janelas dos períodos gravados (1/2/3) — para sincronizar folhas existentes
      const novasJanelas = (
        [
          [periodoForm.periodo1_inicio, periodoForm.periodo1_fim],
          [periodoForm.periodo2_inicio, periodoForm.periodo2_fim],
          [periodoForm.periodo3_inicio, periodoForm.periodo3_fim],
        ] as Array<[string | undefined, string | undefined]>
      )
        .filter(([i, f]) => i && f)
        .map(([i, f]) => ({ inicio: String(i).split('T')[0], fim: String(f).split('T')[0] }))
      sincronizarFolhasAposMudanca(periodoForm.colaborador_id, novasJanelas)
      setPeriodoForm({ colaborador_id: '', dias_direito: 30, situacao: 'Dentro do prazo' })
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao cadastrar período',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const formatarData = (d?: string) => {
    if (!d) return '-'
    try {
      const soData = d.split('T')[0].split(' ')[0]
      const [ano, mes, dia] = soData.split('-')
      if (ano && mes && dia) return `${dia}/${mes}/${ano}`
      return new Date(d).toLocaleDateString('pt-BR')
    } catch (_) {
      return d
    }
  }

  const calcularDiasPeriodo = (inicio?: string, fim?: string): number => {
    if (!inicio || !fim) return 0
    const d1 = new Date(inicio + 'T00:00:00')
    const d2 = new Date(fim + 'T00:00:00')
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0
    const diff = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1
    return diff > 0 ? diff : 0
  }

  const handleAbrirEditar = (p: FeriasPeriodo) => {
    setPeriodoEmEdicao(p)
    setEdicaoForm({
      ...p,
      periodo1_inicio: paraDataInput(p.periodo1_inicio),
      periodo1_fim: paraDataInput(p.periodo1_fim),
      periodo2_inicio: paraDataInput(p.periodo2_inicio),
      periodo2_fim: paraDataInput(p.periodo2_fim),
      periodo3_inicio: paraDataInput(p.periodo3_inicio),
      periodo3_fim: paraDataInput(p.periodo3_fim),
      abono_pecuniario_data: paraDataInput(p.abono_pecuniario_data),
    })
    setModalEditarPeriodoAberto(true)
  }

  const handleConfirmarExclusaoPeriodo = async () => {
    if (!periodoParaExcluir) return
    try {
      setExcluindoPeriodo(true)
      // Janela do período REMOVIDO (antes da exclusão) — as folhas que cobrem
      // essas datas são as candidatas à reversão dos dias 'ferias'.
      const janelasRemovidas = (
        [
          [periodoParaExcluir.periodo1_inicio, periodoParaExcluir.periodo1_fim],
          [periodoParaExcluir.periodo2_inicio, periodoParaExcluir.periodo2_fim],
          [periodoParaExcluir.periodo3_inicio, periodoParaExcluir.periodo3_fim],
        ] as Array<[string | undefined, string | undefined]>
      )
        .filter(([i, f]) => i && f)
        .map(([i, f]) => ({ inicio: String(i).split('T')[0], fim: String(f).split('T')[0] }))
      const colabIdExcluido = periodoParaExcluir.colaborador_id
      await deleteFeriasPeriodo(periodoParaExcluir.id)
      toast({
        title: 'Período de férias excluído',
        description: 'O período aquisitivo de férias foi removido com sucesso.',
      })
      sincronizarFolhasAposMudanca(
        colabIdExcluido,
        janelasRemovidas.length > 0 ? janelasRemovidas : undefined,
      )
      setPeriodoParaExcluir(null)
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir período de férias',
        description: err?.message || 'Falha ao remover o registro de férias.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoPeriodo(false)
    }
  }

  const handleSalvarEdicaoPeriodo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!periodoEmEdicao) return

    const direito = periodoEmEdicao.dias_direito || 30
    const p1 = Number(edicaoForm.periodo1_dias) || 0
    const p2 = Number(edicaoForm.periodo2_dias) || 0
    const p3 = Number(edicaoForm.periodo3_dias) || 0
    const ab = Number(edicaoForm.abono_pecuniario_dias) || 0
    const total = p1 + p2 + p3 + ab
    const saldo = direito - total

    if (total > direito) {
      toast({
        title: 'Limite de dias excedido!',
        description: `Soma de períodos + abono (${total} dias) excede os ${direito} dias de direito.`,
        variant: 'destructive',
      })
      return
    }

    if (ab > 30) {
      toast({
        title: 'Limite de abono excedido!',
        description: 'A quantidade máxima de dias de abono/venda é de 30 dias.',
        variant: 'destructive',
      })
      return
    }

    try {
      await updateFeriasPeriodo(periodoEmEdicao.id, {
        periodo1_inicio: edicaoForm.periodo1_inicio
          ? paraDataInput(edicaoForm.periodo1_inicio)
          : undefined,
        periodo1_fim: edicaoForm.periodo1_fim ? paraDataInput(edicaoForm.periodo1_fim) : undefined,
        periodo1_dias: p1,
        periodo2_inicio: edicaoForm.periodo2_inicio
          ? paraDataInput(edicaoForm.periodo2_inicio)
          : undefined,
        periodo2_fim: edicaoForm.periodo2_fim ? paraDataInput(edicaoForm.periodo2_fim) : undefined,
        periodo2_dias: p2,
        periodo3_inicio: edicaoForm.periodo3_inicio
          ? paraDataInput(edicaoForm.periodo3_inicio)
          : undefined,
        periodo3_fim: edicaoForm.periodo3_fim ? paraDataInput(edicaoForm.periodo3_fim) : undefined,
        periodo3_dias: p3,
        abono_pecuniario_dias: ab,
        abono_pecuniario_data: edicaoForm.abono_pecuniario_data
          ? paraDataInput(edicaoForm.abono_pecuniario_data)
          : undefined,
        abono_pecuniario_obs: edicaoForm.abono_pecuniario_obs || '',
        saldo_restante: saldo,
      })
      toast({ title: 'Período atualizado com sucesso!' })
      // Janelas afetadas: as NOVAS datas gravadas + as ANTIGAS (antes da edição),
      // para cobrir tanto os dias que viram férias quanto os que deixam de ser.
      const janelasNovas = (
        [
          [edicaoForm.periodo1_inicio, edicaoForm.periodo1_fim],
          [edicaoForm.periodo2_inicio, edicaoForm.periodo2_fim],
          [edicaoForm.periodo3_inicio, edicaoForm.periodo3_fim],
        ] as Array<[string | undefined, string | undefined]>
      )
        .filter(([i, f]) => i && f)
        .map(([i, f]) => ({ inicio: String(i).split('T')[0], fim: String(f).split('T')[0] }))
      const janelasAntigas = (
        [
          [periodoEmEdicao.periodo1_inicio, periodoEmEdicao.periodo1_fim],
          [periodoEmEdicao.periodo2_inicio, periodoEmEdicao.periodo2_fim],
          [periodoEmEdicao.periodo3_inicio, periodoEmEdicao.periodo3_fim],
        ] as Array<[string | undefined, string | undefined]>
      )
        .filter(([i, f]) => i && f)
        .map(([i, f]) => ({ inicio: String(i).split('T')[0], fim: String(f).split('T')[0] }))
      const janelas = janelasNovas.concat(
        janelasAntigas.filter(
          (a) => !janelasNovas.some((n) => n.inicio === a.inicio && n.fim === a.fim),
        ),
      )
      sincronizarFolhasAposMudanca(periodoEmEdicao.colaborador_id, janelas)
      setModalEditarPeriodoAberto(false)
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar períodos',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Palmtree className="w-6 h-6 text-amber-600" />
            Gestão de Férias e Períodos Concessivos
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitoramento legal de períodos aquisitivos e concessivos com alertas automáticos de
            vencimento e dobro legal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/rh/mapa-ferias">
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-9 border-amber-300 text-amber-800 hover:bg-amber-50"
            >
              Ver Mapa Anual / Calendário
            </Button>
          </Link>

          <Button
            size="sm"
            onClick={() => {
              setPeriodoForm({
                colaborador_id: '',
                dias_direito: 30,
                situacao: 'Dentro do prazo',
              })
              setModalPeriodoAberto(true)
            }}
            className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Novo Período
          </Button>
        </div>
      </div>

      {/* KPI Cards de Férias */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Card className="border-red-200 shadow-sm bg-red-50/50 border-l-4 border-l-red-600">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-red-900 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-red-600" /> Vencidos (Passou do Prazo)
            </span>
            <span className="text-2xl font-bold text-red-700 font-mono">{qtdVencidos}</span>
          </CardContent>
        </Card>

        <Card className="border-amber-200 shadow-sm bg-amber-50/50 border-l-4 border-l-amber-500">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-amber-900 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-600" /> A Vencer (&lt; {diasAlerta} dias)
            </span>
            <span className="text-2xl font-bold text-amber-700 font-mono">{qtdAVencer}</span>
          </CardContent>
        </Card>

        <Card className="border-blue-200 shadow-sm bg-blue-50/50 border-l-4 border-l-blue-500">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-blue-900 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-blue-600" /> Programadas / Agendadas
            </span>
            <span className="text-2xl font-bold text-blue-700 font-mono">{qtdProgramados}</span>
          </CardContent>
        </Card>

        <Card className="border-emerald-200 shadow-sm bg-emerald-50/50 border-l-4 border-l-emerald-600">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-emerald-900 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Usufruídas / Concluídas
            </span>
            <span className="text-2xl font-bold text-emerald-700 font-mono">{qtdUsufruidos}</span>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  placeholder="Nome do colaborador..."
                  value={filtroBusca}
                  onChange={(e) => setFiltroBusca(e.target.value)}
                  className="pl-8 text-xs h-8"
                />
              </div>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Loja</Label>
              <Select value={filtroLoja} onValueChange={setFiltroLoja}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  {canAccessAllStores && <SelectItem value="all">Todas as Lojas</SelectItem>}
                  {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Situação Legal</Label>
              <Select value={filtroSituacao} onValueChange={setFiltroSituacao}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as Situações" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="Vencido">Vencido</SelectItem>
                  <SelectItem value="A vencer">A vencer</SelectItem>
                  <SelectItem value="Programado">Programado</SelectItem>
                  <SelectItem value="Dentro do prazo">Dentro do prazo</SelectItem>
                  <SelectItem value="Usufruído">Usufruído</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Períodos */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <Palmtree className="w-4 h-4 text-amber-600" />
            Períodos Aquisitivos Cadastrados ({periodosFiltrados.length})
          </CardTitle>
          <span className="text-[11px] text-slate-500">
            Regra CLT: 12 meses aquisitivo + 12 meses concessivo (30 dias de direito)
          </span>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Colaborador</th>
                <th className="p-3">Loja</th>
                <th className="p-3">Período Aquisitivo</th>
                <th className="p-3">Limite Legal Concessão</th>
                <th className="p-3 text-center">Direito / Saldo</th>
                <th className="p-3">Períodos Agendados (P1, P2, P3)</th>
                <th className="p-3 text-center">Situação</th>
                <th className="p-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Carregando períodos de férias...
                  </td>
                </tr>
              ) : periodosFiltrados.length === 0 && colaboradoresSemPeriodo.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Nenhum período de férias encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                <>
                  {periodosFiltrados.map((p) => {
                    const colab = p.expand?.colaborador_id
                    const direito = p.dias_direito || 30
                    const p1 = Number(p.periodo1_dias) || 0
                    const p2 = Number(p.periodo2_dias) || 0
                    const p3 = Number(p.periodo3_dias) || 0
                    const ab = Number(p.abono_pecuniario_dias) || 0
                    const saldo = direito - (p1 + p2 + p3 + ab)

                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="p-3 font-semibold text-slate-900">
                          <Link
                            to={`/rh/colaboradores/${colab?.id}`}
                            className="hover:text-amber-600 hover:underline block"
                          >
                            {colab?.nome_completo || 'Colaborador não identificado'}
                          </Link>
                          {p.necessita_revisao_manual && (
                            <span className="text-[10px] text-red-600 block mt-0.5">
                              (necessita revisão manual)
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-slate-600">
                          {colab?.expand?.loja_atuante_id?.codigo || '-'}
                        </td>
                        <td className="p-3 font-mono text-slate-700">
                          {formatarData(p.inicio_aquisitivo)} até {formatarData(p.fim_aquisitivo)}
                        </td>
                        <td className="p-3 font-mono font-semibold">
                          {(() => {
                            let diasRestantes: number | null = null
                            if (p.limite_concessao) {
                              try {
                                const hoje = new Date()
                                hoje.setHours(0, 0, 0, 0)
                                const dLimite = new Date(
                                  p.limite_concessao.split('T')[0] + 'T00:00:00',
                                )
                                if (!isNaN(dLimite.getTime())) {
                                  const diffMs = dLimite.getTime() - hoje.getTime()
                                  diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
                                }
                              } catch (_) {
                                // fallback
                              }
                            }

                            // Alerta visual: se <= 90 dias restantes (ou já vencido), fonte laranja/alerta
                            const isAlerta90Dias = diasRestantes !== null && diasRestantes <= 90

                            return (
                              <span
                                className={
                                  p.situacaoDerivada === 'Vencido'
                                    ? 'text-red-600 font-bold'
                                    : isAlerta90Dias
                                      ? 'text-orange-500 font-bold'
                                      : 'text-slate-800'
                                }
                                title={
                                  diasRestantes !== null
                                    ? diasRestantes < 0
                                      ? `Vencido há ${Math.abs(diasRestantes)} dias`
                                      : `${diasRestantes} dias restantes para o limite legal`
                                    : undefined
                                }
                              >
                                {formatarData(p.limite_concessao)}
                              </span>
                            )
                          })()}
                        </td>
                        <td className="p-3 text-center font-mono">
                          <div className="font-bold text-slate-800">{direito}d</div>
                          <div
                            className={`text-[10px] ${saldo < 0 ? 'text-red-600 font-bold' : saldo === 0 ? 'text-emerald-700' : 'text-amber-700'}`}
                          >
                            Saldo: {saldo}d
                          </div>
                        </td>
                        <td className="p-3 text-[11px] font-mono text-slate-600 space-y-0.5">
                          {p.periodo1_inicio && (
                            <div>
                              P1: {formatarData(p.periodo1_inicio)} a {formatarData(p.periodo1_fim)}{' '}
                              ({p.periodo1_dias}d)
                            </div>
                          )}
                          {p.periodo2_inicio && (
                            <div>
                              P2: {formatarData(p.periodo2_inicio)} a {formatarData(p.periodo2_fim)}{' '}
                              ({p.periodo2_dias}d)
                            </div>
                          )}
                          {p.periodo3_inicio && (
                            <div>
                              P3: {formatarData(p.periodo3_inicio)} a {formatarData(p.periodo3_fim)}{' '}
                              ({p.periodo3_dias}d)
                            </div>
                          )}
                          {ab > 0 && (
                            <div className="text-purple-700 font-semibold">Abono: {ab}d</div>
                          )}
                          {!p.periodo1_inicio &&
                            !p.periodo2_inicio &&
                            !p.periodo3_inicio &&
                            ab === 0 && (
                              <span className="text-slate-400 italic">Sem períodos definidos</span>
                            )}
                        </td>
                        <td className="p-3 text-center text-xs text-slate-700">
                          {p.situacaoDerivada}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleAbrirEditar(p)}
                              className="h-7 text-xs text-amber-700 border-amber-300 hover:bg-amber-50"
                            >
                              <Edit3 className="w-3 h-3 mr-1" /> Editar Períodos
                            </Button>
                            {(isAdmin || can('ferias', 'excluir')) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setPeriodoParaExcluir(p)}
                                className="h-7 text-xs border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
                                title="Excluir período de férias"
                              >
                                <Trash2 className="w-3 h-3 mr-1" /> Excluir
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}

                  {/* Colaboradores ativos SEM período aquisitivo cadastrado */}
                  {colaboradoresSemPeriodo.map((colab) => {
                    const dataAdm = colab.data_admissao ? formatarData(colab.data_admissao) : '-'
                    let data12Meses = '-'
                    if (colab.data_admissao) {
                      try {
                        const dIni = new Date(colab.data_admissao.split('T')[0] + 'T00:00:00')
                        if (!isNaN(dIni.getTime())) {
                          const dComp = new Date(dIni)
                          dComp.setFullYear(dComp.getFullYear() + 1)
                          dComp.setDate(dComp.getDate() - 1)
                          data12Meses = formatarData(dComp.toISOString().split('T')[0])
                        }
                      } catch {
                        /* intentionally ignored */
                      }
                    }

                    return (
                      <tr
                        key={`sem-periodo-${colab.id}`}
                        className="hover:bg-slate-50/80 bg-slate-50/30"
                      >
                        <td className="p-3 font-semibold text-slate-900">
                          <Link
                            to={`/rh/colaboradores/${colab.id}`}
                            className="hover:text-amber-600 hover:underline block"
                          >
                            {colab.nome_completo}
                          </Link>
                          <span className="text-[11px] text-slate-500 font-normal block mt-0.5">
                            Sem período aquisitivo gerado (admissão {dataAdm}) — complete 12 meses
                            em {data12Meses}
                          </span>
                        </td>
                        <td className="p-3 text-slate-600">
                          {colab.expand?.loja_atuante_id?.codigo || '-'}
                        </td>
                        <td className="p-3 text-slate-400 italic">Não iniciado</td>
                        <td className="p-3 text-slate-400">-</td>
                        <td className="p-3 text-center text-slate-400">-</td>
                        <td className="p-3 text-slate-400 italic">-</td>
                        <td className="p-3 text-center text-xs text-slate-500">Sem período</td>
                        <td className="p-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              let dataIni = ''
                              if (colab.data_admissao) {
                                dataIni = colab.data_admissao.split('T')[0]
                              }
                              let dFimStr = ''
                              let dLimStr = ''
                              if (dataIni) {
                                const dIni = new Date(dataIni + 'T00:00:00')
                                const dFim = new Date(dIni)
                                dFim.setFullYear(dFim.getFullYear() + 1)
                                dFim.setDate(dFim.getDate() - 1)
                                const dLim = new Date(dFim)
                                dLim.setFullYear(dLim.getFullYear() + 1)
                                dFimStr = dFim.toISOString().split('T')[0]
                                dLimStr = dLim.toISOString().split('T')[0]
                              }
                              setPeriodoForm({
                                colaborador_id: colab.id,
                                inicio_aquisitivo: dataIni,
                                fim_aquisitivo: dFimStr,
                                limite_concessao: dLimStr,
                                dias_direito: 30,
                                situacao: 'Dentro do prazo',
                              })
                              setModalPeriodoAberto(true)
                            }}
                            className="h-7 text-xs text-amber-700 border-amber-300 hover:bg-amber-50"
                          >
                            <Plus className="w-3 h-3 mr-1" /> Gerar Período
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Novo Período Aquisitivo */}
      <Dialog open={modalPeriodoAberto} onOpenChange={setModalPeriodoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Novo Período Aquisitivo</DialogTitle>
            <DialogDescription className="text-xs">
              Informe a data de início; o sistema calcula automaticamente 12 meses aquisitivo e 12
              meses concessivo.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarPeriodo} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Colaborador *</Label>
              <Select
                value={periodoForm.colaborador_id || ''}
                onValueChange={(v) => {
                  const selColab = colaboradores.find((c) => c.id === v)
                  let dataIni = ''
                  if (selColab?.data_admissao) {
                    dataIni = selColab.data_admissao.split('T')[0]
                  }
                  if (dataIni) {
                    const dIni = new Date(dataIni)
                    const dFim = new Date(dIni)
                    dFim.setFullYear(dFim.getFullYear() + 1)
                    dFim.setDate(dFim.getDate() - 1)
                    const dLim = new Date(dFim)
                    dLim.setFullYear(dLim.getFullYear() + 1)

                    setPeriodoForm({
                      ...periodoForm,
                      colaborador_id: v,
                      inicio_aquisitivo: dataIni,
                      fim_aquisitivo: dFim.toISOString().split('T')[0],
                      limite_concessao: dLim.toISOString().split('T')[0],
                    })
                  } else {
                    setPeriodoForm({ ...periodoForm, colaborador_id: v })
                  }
                }}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {colaboradores.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_completo} ({c.expand?.loja_atuante_id?.codigo || 'Geral'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium">Início Aquisitivo *</Label>
              <Input
                type="date"
                required
                value={paraDataInput(periodoForm.inicio_aquisitivo)}
                onChange={(e) => {
                  const ini = e.target.value
                  const dIni = new Date(ini + 'T00:00:00')
                  if (!isNaN(dIni.getTime())) {
                    const dFim = new Date(dIni)
                    dFim.setFullYear(dFim.getFullYear() + 1)
                    dFim.setDate(dFim.getDate() - 1)
                    const dLim = new Date(dFim)
                    dLim.setFullYear(dLim.getFullYear() + 1)

                    const formatISO = (d: Date) => {
                      const yr = d.getFullYear()
                      const mo = String(d.getMonth() + 1).padStart(2, '0')
                      const dy = String(d.getDate()).padStart(2, '0')
                      return `${yr}-${mo}-${dy}`
                    }

                    setPeriodoForm({
                      ...periodoForm,
                      inicio_aquisitivo: ini,
                      fim_aquisitivo: formatISO(dFim),
                      limite_concessao: formatISO(dLim),
                    })
                  } else {
                    setPeriodoForm({ ...periodoForm, inicio_aquisitivo: ini })
                  }
                }}
                className="text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium">Fim Aquisitivo *</Label>
                <Input
                  type="date"
                  required
                  value={paraDataInput(periodoForm.fim_aquisitivo)}
                  onChange={(e) =>
                    setPeriodoForm({ ...periodoForm, fim_aquisitivo: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Limite Concessão *</Label>
                <Input
                  type="date"
                  required
                  value={paraDataInput(periodoForm.limite_concessao)}
                  onChange={(e) =>
                    setPeriodoForm({ ...periodoForm, limite_concessao: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-medium">Dias de Direito</Label>
              <Input
                type="number"
                value={periodoForm.dias_direito || 30}
                onChange={(e) =>
                  setPeriodoForm({ ...periodoForm, dias_direito: parseInt(e.target.value) || 30 })
                }
                className="text-xs mt-1 font-mono"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalPeriodoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Cadastrar Período
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmação de exclusão de período de férias */}
      <AlertDialog
        open={!!periodoParaExcluir}
        onOpenChange={(aberto) => {
          if (!aberto) setPeriodoParaExcluir(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-bold text-red-600 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" /> Excluir Período de Férias
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              <p>Tem certeza de que deseja excluir este período aquisitivo de férias?</p>
              {periodoParaExcluir && (
                <div className="bg-slate-50 p-2.5 rounded border border-slate-200 font-mono text-slate-800 text-[11px]">
                  <div>
                    Colaborador:{' '}
                    {periodoParaExcluir.expand?.colaborador_id?.nome_completo || 'Colaborador'}
                  </div>
                  <div>
                    Período: {formatarData(periodoParaExcluir.inicio_aquisitivo)} a{' '}
                    {formatarData(periodoParaExcluir.fim_aquisitivo)}
                  </div>
                  <div>Limite Concessão: {formatarData(periodoParaExcluir.limite_concessao)}</div>
                  <div>Direito: {periodoParaExcluir.dias_direito || 30} dias</div>
                </div>
              )}
              <p className="text-slate-500">
                Esta ação removerá permanentemente o período e não poderá ser desfeita.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindoPeriodo} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={excluindoPeriodo}
              onClick={handleConfirmarExclusaoPeriodo}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {excluindoPeriodo ? 'Excluindo...' : 'Confirmar exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal Editar Períodos (3 Períodos + Abono) */}
      <Dialog open={modalEditarPeriodoAberto} onOpenChange={setModalEditarPeriodoAberto}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              Editar Períodos de Férias & Abono
            </DialogTitle>
            <DialogDescription className="text-xs">
              Até 3 períodos de gozo por período aquisitivo com cálculo automático de saldo e dias
              de direito.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEdicaoPeriodo} className="space-y-3 py-2">
            {/* Resumo dinâmico de saldo */}
            {(() => {
              const direito = periodoEmEdicao?.dias_direito || 30
              const p1 = Number(edicaoForm.periodo1_dias) || 0
              const p2 = Number(edicaoForm.periodo2_dias) || 0
              const p3 = Number(edicaoForm.periodo3_dias) || 0
              const ab = Number(edicaoForm.abono_pecuniario_dias) || 0
              const total = p1 + p2 + p3 + ab
              const saldo = direito - total
              const excesso = total > direito

              return (
                <div
                  className={`p-2.5 rounded border text-xs grid grid-cols-4 gap-2 ${
                    excesso
                      ? 'bg-red-50 border-red-300 text-red-900'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Direito
                    </span>
                    <strong className="font-mono">{direito}d</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Utilizados
                    </span>
                    <strong className="font-mono text-blue-700">{p1 + p2 + p3}d</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Venda
                    </span>
                    <strong className="font-mono text-purple-700">{ab}d</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Saldo
                    </span>
                    <strong
                      className={`font-mono ${excesso ? 'text-red-600' : 'text-emerald-700'}`}
                    >
                      {saldo}d
                    </strong>
                  </div>
                </div>
              )
            })()}

            {/* Período 1 */}
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1.5">
              <span className="text-xs font-bold text-slate-800 uppercase block">1º Período</span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Início</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.periodo1_inicio)}
                    onChange={(e) => {
                      const ini = e.target.value
                      const fim = edicaoForm.periodo1_fim
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : edicaoForm.periodo1_dias
                      setEdicaoForm({
                        ...edicaoForm,
                        periodo1_inicio: ini,
                        periodo1_dias: diasCalc,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Fim</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.periodo1_fim)}
                    onChange={(e) => {
                      const fim = e.target.value
                      const ini = edicaoForm.periodo1_inicio
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : edicaoForm.periodo1_dias
                      setEdicaoForm({ ...edicaoForm, periodo1_fim: fim, periodo1_dias: diasCalc })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Dias</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={edicaoForm.periodo1_dias ?? 0}
                    onChange={(e) =>
                      setEdicaoForm({ ...edicaoForm, periodo1_dias: parseInt(e.target.value) || 0 })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Período 2 */}
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1.5">
              <span className="text-xs font-bold text-slate-800 uppercase block">2º Período</span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Início</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.periodo2_inicio)}
                    onChange={(e) => {
                      const ini = e.target.value
                      const fim = edicaoForm.periodo2_fim
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : edicaoForm.periodo2_dias
                      setEdicaoForm({
                        ...edicaoForm,
                        periodo2_inicio: ini,
                        periodo2_dias: diasCalc,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Fim</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.periodo2_fim)}
                    onChange={(e) => {
                      const fim = e.target.value
                      const ini = edicaoForm.periodo2_inicio
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : edicaoForm.periodo2_dias
                      setEdicaoForm({ ...edicaoForm, periodo2_fim: fim, periodo2_dias: diasCalc })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Dias</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={edicaoForm.periodo2_dias ?? 0}
                    onChange={(e) =>
                      setEdicaoForm({ ...edicaoForm, periodo2_dias: parseInt(e.target.value) || 0 })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Período 3 */}
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1.5">
              <span className="text-xs font-bold text-slate-800 uppercase block">3º Período</span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Início</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.periodo3_inicio)}
                    onChange={(e) => {
                      const ini = e.target.value
                      const fim = edicaoForm.periodo3_fim
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : edicaoForm.periodo3_dias
                      setEdicaoForm({
                        ...edicaoForm,
                        periodo3_inicio: ini,
                        periodo3_dias: diasCalc,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Fim</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.periodo3_fim)}
                    onChange={(e) => {
                      const fim = e.target.value
                      const ini = edicaoForm.periodo3_inicio
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : edicaoForm.periodo3_dias
                      setEdicaoForm({ ...edicaoForm, periodo3_fim: fim, periodo3_dias: diasCalc })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Dias</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={edicaoForm.periodo3_dias ?? 0}
                    onChange={(e) =>
                      setEdicaoForm({ ...edicaoForm, periodo3_dias: parseInt(e.target.value) || 0 })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Abono Pecuniário */}
            <div className="p-2.5 bg-purple-50 rounded border border-purple-200 space-y-1.5">
              <span className="text-xs font-bold text-purple-900 uppercase block">
                Abono Pecuniário
              </span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Dias Vendidos (Máx 30)</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={edicaoForm.abono_pecuniario_dias ?? 0}
                    onChange={(e) =>
                      setEdicaoForm({
                        ...edicaoForm,
                        abono_pecuniario_dias: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Data</Label>
                  <Input
                    type="date"
                    value={paraDataInput(edicaoForm.abono_pecuniario_data)}
                    onChange={(e) =>
                      setEdicaoForm({ ...edicaoForm, abono_pecuniario_data: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Obs</Label>
                  <Input
                    placeholder="Obs do abono"
                    value={edicaoForm.abono_pecuniario_obs || ''}
                    onChange={(e) =>
                      setEdicaoForm({ ...edicaoForm, abono_pecuniario_obs: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEditarPeriodoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Alterações
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default FeriasPeriodos
