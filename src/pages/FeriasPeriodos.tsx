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
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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
  createFeriasEvento,
  derivarSituacaoFeriasPeriodo,
  getParametrosRh,
} from '@/services/rh'

export const FeriasPeriodos: React.FC = () => {
  const { toast } = useToast()

  const [periodos, setPeriodos] = useState<FeriasPeriodo[]>([])
  const [eventos, setEventos] = useState<FeriasEvento[]>([])
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [params, setParams] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  // Filtros
  const [filtroLoja, setFiltroLoja] = useState<string>('all')
  const [filtroSituacao, setFiltroSituacao] = useState<string>('all')
  const [filtroBusca, setFiltroBusca] = useState<string>('')

  // Modal Novo Período
  const [modalPeriodoAberto, setModalPeriodoAberto] = useState(false)
  const [modalEventoAberto, setModalEventoAberto] = useState(false)
  const [periodoForm, setPeriodoForm] = useState<Partial<FeriasPeriodo>>({
    colaborador_id: '',
    dias_direito: 30,
    situacao: 'Dentro do prazo',
  })
  const [eventoForm, setEventoForm] = useState<Partial<FeriasEvento>>({
    dias_planejados: 30,
    venda_abono_dias: 0,
  })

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

  const handleSalvarEvento = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!eventoForm.periodo_id) {
      toast({ title: 'Selecione o período aquisitivo', variant: 'destructive' })
      return
    }

    try {
      await createFeriasEvento(eventoForm)
      toast({ title: 'Agendamento de férias registrado' })
      setModalEventoAberto(false)
      setEventoForm({ dias_planejados: 30, venda_abono_dias: 0 })
      carregarDados()
    } catch (err: any) {
      toast({ title: 'Erro ao agendar férias', description: err?.message, variant: 'destructive' })
    }
  }

  const formatarData = (d?: string) => {
    if (!d) return '-'
    try {
      const [ano, mes, dia] = d.split('T')[0].split('-')
      if (ano && mes && dia) return `${dia}/${mes}/${ano}`
      return new Date(d).toLocaleDateString('pt-BR')
    } catch (_) {
      return d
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
                  <SelectItem value="all">Todas as Lojas</SelectItem>
                  {lojas.map((l) => (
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
                <th className="p-3 text-center">Dias Direito</th>
                <th className="p-3 text-center">Situação</th>
                <th className="p-3 text-right">Agendamento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    Carregando períodos de férias...
                  </td>
                </tr>
              ) : periodosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    Nenhum período de férias encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                periodosFiltrados.map((p) => {
                  const colab = p.expand?.colaborador_id
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-900">
                        <Link
                          to={`/rh/colaboradores/${colab?.id}`}
                          className="hover:text-amber-600 hover:underline"
                        >
                          {colab?.nome_completo || 'Colaborador não identificado'}
                        </Link>
                      </td>
                      <td className="p-3 text-slate-600">
                        {colab?.expand?.loja_atuante_id?.codigo || '-'}
                      </td>
                      <td className="p-3 font-mono text-slate-700">
                        {formatarData(p.inicio_aquisitivo)} até {formatarData(p.fim_aquisitivo)}
                      </td>
                      <td className="p-3 font-mono font-semibold">
                        <span
                          className={
                            p.situacaoDerivada === 'Vencido'
                              ? 'text-red-600 font-bold'
                              : p.situacaoDerivada === 'A vencer'
                                ? 'text-amber-600 font-bold'
                                : 'text-slate-800'
                          }
                        >
                          {formatarData(p.limite_concessao)}
                        </span>
                      </td>
                      <td className="p-3 text-center font-bold font-mono">
                        {p.dias_direito || 30} dias
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          className={
                            p.situacaoDerivada === 'Usufruído'
                              ? 'bg-emerald-600 text-white text-[10px]'
                              : p.situacaoDerivada === 'Programado'
                                ? 'bg-blue-600 text-white text-[10px]'
                                : p.situacaoDerivada === 'Vencido'
                                  ? 'bg-red-600 text-white text-[10px]'
                                  : p.situacaoDerivada === 'A vencer'
                                    ? 'bg-amber-600 text-white text-[10px]'
                                    : 'bg-slate-600 text-white text-[10px]'
                          }
                        >
                          {p.situacaoDerivada}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEventoForm({
                              periodo_id: p.id,
                              dias_planejados: 30,
                              venda_abono_dias: 0,
                            })
                            setModalEventoAberto(true)
                          }}
                          className="h-7 text-xs text-amber-700 border-amber-300"
                        >
                          + Agendar Gozo
                        </Button>
                      </td>
                    </tr>
                  )
                })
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
                value={periodoForm.inicio_aquisitivo || ''}
                onChange={(e) => {
                  const ini = e.target.value
                  const dIni = new Date(ini)
                  if (!isNaN(dIni.getTime())) {
                    const dFim = new Date(dIni)
                    dFim.setFullYear(dFim.getFullYear() + 1)
                    dFim.setDate(dFim.getDate() - 1)
                    const dLim = new Date(dFim)
                    dLim.setFullYear(dLim.getFullYear() + 1)

                    setPeriodoForm({
                      ...periodoForm,
                      inicio_aquisitivo: ini,
                      fim_aquisitivo: dFim.toISOString().split('T')[0],
                      limite_concessao: dLim.toISOString().split('T')[0],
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
                  value={periodoForm.fim_aquisitivo || ''}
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
                  value={periodoForm.limite_concessao || ''}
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

      {/* Modal Agendar Férias / Evento */}
      <Dialog open={modalEventoAberto} onOpenChange={setModalEventoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Agendar / Registrar Férias</DialogTitle>
            <DialogDescription className="text-xs">
              Informe as datas de gozo planejadas ou já realizadas.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEvento} className="space-y-3 py-2">
            <div className="bg-slate-50 p-2.5 rounded border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 block uppercase">
                1. Planejado / Agendado
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[11px]">Início Planejado</Label>
                  <Input
                    type="date"
                    value={eventoForm.inicio_planejado || ''}
                    onChange={(e) =>
                      setEventoForm({ ...eventoForm, inicio_planejado: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Fim Planejado</Label>
                  <Input
                    type="date"
                    value={eventoForm.fim_planejado || ''}
                    onChange={(e) =>
                      setEventoForm({ ...eventoForm, fim_planejado: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[11px]">Dias Planejados</Label>
                  <Input
                    type="number"
                    value={eventoForm.dias_planejados || 30}
                    onChange={(e) =>
                      setEventoForm({
                        ...eventoForm,
                        dias_planejados: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Abono / Venda (dias)</Label>
                  <Input
                    type="number"
                    value={eventoForm.venda_abono_dias || 0}
                    onChange={(e) =>
                      setEventoForm({
                        ...eventoForm,
                        venda_abono_dias: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="bg-slate-50 p-2.5 rounded border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 block uppercase">
                2. Efetivo / Realizado (se já gozado)
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[11px]">Início Realizado</Label>
                  <Input
                    type="date"
                    value={eventoForm.inicio_realizado || ''}
                    onChange={(e) =>
                      setEventoForm({ ...eventoForm, inicio_realizado: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Fim Realizado</Label>
                  <Input
                    type="date"
                    value={eventoForm.fim_realizado || ''}
                    onChange={(e) =>
                      setEventoForm({ ...eventoForm, fim_realizado: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
              </div>
              <div>
                <Label className="text-[11px]">Dias Realizados</Label>
                <Input
                  type="number"
                  value={eventoForm.dias_realizados || 0}
                  onChange={(e) =>
                    setEventoForm({ ...eventoForm, dias_realizados: parseInt(e.target.value) || 0 })
                  }
                  className="text-xs mt-1 font-mono"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEventoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Agendamento
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default FeriasPeriodos
