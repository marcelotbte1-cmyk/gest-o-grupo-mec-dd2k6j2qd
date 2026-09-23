import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Clock,
  Plus,
  Calendar,
  Building2,
  User,
  Filter,
  CheckCircle2,
  Clock4,
  AlertTriangle,
  ChevronRight,
  Settings,
  Sparkles,
  CalendarRange,
  Search,
  FileCheck2,
} from 'lucide-react'
import { ModalFechamentoMensal } from '@/components/ModalFechamentoMensal'
import { formatarDataDDMMAA } from '@/lib/formatters'

import { Button } from '@/components/ui/button'

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import pb from '@/lib/pocketbase/client'
import type { Loja, PontoFolha, Colaborador, TipoJornadaPonto } from '@/types'
import {
  listarFolhasPontoPorLoja,
  listarColaboradoresElegiveisPonto,
  criarFolhaPonto,
  excluirFolhaPonto,
} from '@/services/ponto'
import { minutosParaHora, formatarTituloFolha } from '@/lib/pontoCalculos'

export function FolhasPontoLista() {
  const navigate = useNavigate()
  const { lojaAtiva, canAccessAllStores, user, can, isAdmin, perfil } = useAuth()
  const isFuncionario = perfil === 'Funcionário'
  const isGerente = perfil === 'Gerente de Loja'
  const [colaboradorLogadoId, setColaboradorLogadoId] = useState<string | null>(null)
  const [carregandoColab, setCarregandoColab] = useState<boolean>(isFuncionario)

  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>('')
  const [competenciaAno, setCompetenciaAno] = useState<number>(2026)
  const [competenciaMes, setCompetenciaMes] = useState<number>(10)
  const [busca, setBusca] = useState<string>('')

  const [folhas, setFolhas] = useState<PontoFolha[]>([])
  const [carregando, setCarregando] = useState<boolean>(true)

  // Modal de Criação de Folha
  const [modalNovoAberto, setModalNovoAberto] = useState<boolean>(false)
  const [colaboradoresElegiveis, setColaboradoresElegiveis] = useState<Colaborador[]>([])
  const [novoColaboradorId, setNovoColaboradorId] = useState<string>('')
  const [novoTipoJornada, setNovoTipoJornada] = useState<TipoJornadaPonto>('8h')
  const [novoAno, setNovoAno] = useState<number>(2026)
  const [novoMes, setNovoMes] = useState<number>(10)
  const [criando, setCriando] = useState<boolean>(false)

  // Modal de Fechamento Mensal
  const [folhaFechando, setFolhaFechando] = useState<PontoFolha | null>(null)
  const [modalFechamentoAberto, setModalFechamentoAberto] = useState<boolean>(false)

  // Carrega lista de lojas (respeitando canAccessAllStores para gerentes/usuários de loja única)
  useEffect(() => {
    async function carregarLojas() {
      try {
        const registros = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
        if ((!canAccessAllStores || isGerente) && lojaAtiva) {
          setLojas(registros.filter((l) => l.id === lojaAtiva.id))
          setLojaSelecionadaId(lojaAtiva.id)
        } else {
          setLojas(registros)
          if (lojaAtiva) {
            setLojaSelecionadaId(lojaAtiva.id)
          } else if (registros.length > 0) {
            setLojaSelecionadaId('todas')
          }
        }
      } catch (err) {
        console.error('Erro ao buscar lojas:', err)
      }
    }
    if (!isFuncionario) {
      carregarLojas()
    }
  }, [lojaAtiva, isFuncionario, canAccessAllStores, isGerente])
  // Se for funcionário, identifica o ID do colaborador correspondente
  useEffect(() => {
    async function identificarColab() {
      if (isFuncionario) {
        setCarregandoColab(true)
        if (user) {
          try {
            const colab = await pb
              .collection('colaboradores')
              .getFirstListItem<Colaborador>(`email = '${user.email?.toLowerCase().trim()}'`)
              .catch(async () => {
                if (user.name) {
                  return await pb
                    .collection('colaboradores')
                    .getFirstListItem<Colaborador>(`nome_completo ~ '${user.name.trim()}'`)
                    .catch(() => null)
                }
                return null
              })
            if (colab) {
              setColaboradorLogadoId(colab.id)
            }
          } catch (e) {
            console.warn('Não foi possível identificar colaborador do funcionário logado:', e)
          }
        }
        setCarregandoColab(false)
      }
    }
    identificarColab()
  }, [isFuncionario, user])

  // Carrega folhas do filtro
  const carregarFolhas = useCallback(async () => {
    if (isFuncionario && carregandoColab) {
      return
    }
    setCarregando(true)
    try {
      const colabFiltroId = isFuncionario ? colaboradorLogadoId || 'nenhum' : undefined
      let lojaFiltro: string | undefined = undefined
      if (!isFuncionario) {
        if (isGerente && lojaAtiva) {
          lojaFiltro = lojaAtiva.id
        } else if (lojaSelecionadaId && lojaSelecionadaId !== 'todas') {
          lojaFiltro = lojaSelecionadaId
        }
      }

      const dados = await listarFolhasPontoPorLoja(
        lojaFiltro,
        competenciaAno,
        competenciaMes,
        colabFiltroId,
      )
      setFolhas(dados)
    } catch (err) {
      console.error('Erro ao listar folhas de ponto:', err)
      toast.error('Erro ao carregar folhas de ponto.')
    } finally {
      setCarregando(false)
    }
  }, [
    lojaSelecionadaId,
    competenciaAno,
    competenciaMes,
    isFuncionario,
    isGerente,
    lojaAtiva,
    colaboradorLogadoId,
    carregandoColab,
  ])

  useEffect(() => {
    carregarFolhas()
  }, [carregarFolhas])

  // Abrir modal de criação
  const handleAbrirNovaFolha = async () => {
    setNovoAno(competenciaAno)
    setNovoMes(competenciaMes)
    setNovoColaboradorId('')
    setNovoTipoJornada('8h')

    try {
      const colabs = await listarColaboradoresElegiveisPonto(lojaSelecionadaId || undefined)
      setColaboradoresElegiveis(colabs)
      if (colabs.length > 0) {
        setNovoColaboradorId(colabs[0].id)
      }
      setModalNovoAberto(true)
    } catch (err) {
      console.error('Erro ao carregar colaboradores:', err)
      toast.error('Erro ao buscar colaboradores elegíveis.')
    }
  }

  // Submeter criação
  const handleSalvarNovaFolha = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!novoColaboradorId) {
      toast.error('Selecione um funcionário.')
      return
    }

    setCriando(true)
    try {
      const novaFolha = await criarFolhaPonto({
        colaboradorId: novoColaboradorId,
        competenciaAno: novoAno,
        competenciaMes: novoMes,
        tipoJornada: novoTipoJornada,
      })

      toast.success('Folha de ponto gerada com sucesso!')
      setModalNovoAberto(false)
      await carregarFolhas()
      navigate(`/rh/folhas-ponto/${novaFolha.id}`)
    } catch (err: any) {
      console.error('Erro ao criar folha:', err)
      toast.error(err.message || 'Erro ao gerar folha de ponto.')
    } finally {
      setCriando(false)
    }
  }

  // Filtragem local por texto
  const folhasFiltradas = useMemo(() => {
    return folhas.filter((f) => {
      const nomeColab = f.expand?.colaborador_id?.nome_completo?.toLowerCase() || ''
      const cargo = f.expand?.colaborador_id?.expand?.cargo_id?.nome?.toLowerCase() || ''
      const lojaNome = f.expand?.loja_atuante_id?.nome?.toLowerCase() || ''
      const lojaCod = f.expand?.loja_atuante_id?.codigo?.toLowerCase() || ''
      const term = busca.toLowerCase().trim()
      if (!term) return true
      return (
        nomeColab.includes(term) ||
        cargo.includes(term) ||
        lojaNome.includes(term) ||
        lojaCod.includes(term)
      )
    })
  }, [folhas, busca])

  // Métricas agregadas
  const totais = useMemo(() => {
    let conferidas = 0
    let fechadas = 0
    let emPreenchimento = 0
    let saldoNormalTotal = 0
    let saldoFeriadoTotal = 0

    for (const f of folhasFiltradas) {
      if (f.status === 'Fechada') fechadas++
      else if (f.status === 'Conferida') conferidas++
      else emPreenchimento++
      saldoNormalTotal += f.saldo_normal_minutos || 0
      saldoFeriadoTotal += f.saldo_feriado_minutos || 0
    }

    return {
      total: folhasFiltradas.length,
      conferidas,
      fechadas,
      emPreenchimento,
      saldoNormalTotal,
      saldoFeriadoTotal,
    }
  }, [folhasFiltradas])

  const podeCriar =
    !isFuncionario && (can('ponto', 'criar') || can('colaboradores', 'criar') || isAdmin)

  const podeFechar =
    !isFuncionario &&
    !isGerente &&
    (isAdmin || can('ponto', 'editar') || can('colaboradores', 'editar'))

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-100 text-amber-800 rounded-lg">
              <Clock className="w-5 h-5 text-amber-600" />
            </span>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                Folhas de Ponto Mensais
              </h1>
              <p className="text-xs md:text-sm text-slate-500">
                Controle de jornadas, grade 26→25, saldos de horas normais e de domingos/feriados
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/admin/cadastros?tab=horarios_ponto')}
            className="text-xs border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
          >
            <Settings className="w-4 h-4 text-slate-500" />
            <span>Configurar Horários e Campanhas</span>
          </Button>

          {podeCriar && (
            <Button
              onClick={handleAbrirNovaFolha}
              size="sm"
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Folha</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filtros de Loja e Período */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {!isFuncionario && (
            <div>
              <Label className="text-xs font-semibold text-slate-600 mb-1 block">
                Loja Atuante
              </Label>
              <Select value={lojaSelecionadaId} onValueChange={(val) => setLojaSelecionadaId(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  {canAccessAllStores && <SelectItem value="todas">Todas as Lojas</SelectItem>}
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <Label className="text-xs font-semibold text-slate-600 mb-1 block">
              Competência (Mês Fechamento)
            </Label>
            <Select
              value={String(competenciaMes)}
              onValueChange={(val) => setCompetenciaMes(Number(val))}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Janeiro (26/12 a 25/01)</SelectItem>
                <SelectItem value="2">Fevereiro (26/01 a 25/02)</SelectItem>
                <SelectItem value="3">Março (26/02 a 25/03)</SelectItem>
                <SelectItem value="4">Abril (26/03 a 25/04)</SelectItem>
                <SelectItem value="5">Maio (26/04 a 25/05)</SelectItem>
                <SelectItem value="6">Junho (26/05 a 25/06)</SelectItem>
                <SelectItem value="7">Julho (26/06 a 25/07)</SelectItem>
                <SelectItem value="8">Agosto (26/07 a 25/08)</SelectItem>
                <SelectItem value="9">Setembro (26/08 a 25/09)</SelectItem>
                <SelectItem value="10">Outubro (26/09 a 25/10)</SelectItem>
                <SelectItem value="11">Novembro (26/10 a 25/11)</SelectItem>
                <SelectItem value="12">Dezembro (26/11 a 25/12)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs font-semibold text-slate-600 mb-1 block">Ano</Label>
            <Select
              value={String(competenciaAno)}
              onValueChange={(val) => setCompetenciaAno(Number(val))}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2025">2025</SelectItem>
                <SelectItem value="2026">2026</SelectItem>
                <SelectItem value="2027">2027</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs font-semibold text-slate-600 mb-1 block">
              Buscar Funcionário
            </Label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                type="text"
                placeholder="Nome do colaborador..."
                className="h-9 text-xs pl-8"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Resumo de Indicadores da Competência */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Total de Folhas</div>
            <div className="text-xl font-bold text-slate-900 mt-0.5">{totais.total}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {totais.fechadas} fechadas • {totais.conferidas} conferidas • {totais.emPreenchimento}{' '}
              abertas
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">
              Período Referência
            </div>
            <div className="text-sm font-semibold text-amber-700 mt-1 flex items-center gap-1">
              <CalendarRange className="w-3.5 h-3.5" />
              <span>{formatarTituloFolha(competenciaAno, competenciaMes)}</span>
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Ciclo 26 a 25</div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">
              Saldo Acumulado (Normal)
            </div>
            <div
              className={`text-xl font-bold mt-0.5 ${
                totais.saldoNormalTotal > 0
                  ? 'text-emerald-600'
                  : totais.saldoNormalTotal < 0
                    ? 'text-red-600'
                    : 'text-slate-700'
              }`}
            >
              {minutosParaHora(totais.saldoNormalTotal, true)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Banco de horas regular</div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">
              Saldo Acumulado (Feriados/Dom)
            </div>
            <div
              className={`text-xl font-bold mt-0.5 ${
                totais.saldoFeriadoTotal > 0
                  ? 'text-indigo-600'
                  : totais.saldoFeriadoTotal < 0
                    ? 'text-red-600'
                    : 'text-slate-700'
              }`}
            >
              {minutosParaHora(totais.saldoFeriadoTotal, true)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">Banco diferenciado 100%</div>
          </CardContent>
        </Card>
      </div>

      {/* Tabela de Listagem */}
      <Card className="border-slate-200 bg-white shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-800">
              Folhas de Ponto do Período ({folhasFiltradas.length})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Clique na folha para visualizar ou preencher a grade diária
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {carregando ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <Clock className="w-6 h-6 text-amber-500 animate-spin mx-auto mb-2" />
              Carregando folhas de ponto...
            </div>
          ) : folhasFiltradas.length === 0 ? (
            <div className="p-12 text-center">
              <Clock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">
                Nenhuma folha encontrada para este filtro
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Gere uma nova folha mensal para os funcionários desta loja atuante.
              </p>
              {podeCriar && (
                <Button
                  onClick={handleAbrirNovaFolha}
                  size="sm"
                  className="mt-4 bg-amber-600 hover:bg-amber-700 text-white text-xs"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Gerar Folha de Ponto
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-semibold">Funcionário</th>
                    <th className="py-2.5 px-3 font-semibold">Loja Atuante</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Jornada</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Horas Trabalhadas</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Saldo Normal</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Saldo Dom/Fer</th>
                    <th className="py-2.5 px-3 text-center font-semibold">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {folhasFiltradas.map((folha) => {
                    const colab = folha.expand?.colaborador_id
                    const loja = folha.expand?.loja_atuante_id
                    const saldoNormal = folha.saldo_normal_minutos || 0
                    const saldoFeriado = folha.saldo_feriado_minutos || 0
                    const horasTrab = folha.total_horas_trabalhadas_minutos || 0

                    return (
                      <tr
                        key={folha.id}
                        onClick={() => navigate(`/rh/folhas-ponto/${folha.id}`)}
                        className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">
                            {colab?.nome_completo || 'Colaborador não identificado'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {colab?.expand?.cargo_id?.nome || 'Cargo não definido'}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-800">
                            {loja ? `${loja.codigo} - ${loja.nome}` : '-'}
                          </div>
                          <div className="text-[10px] text-slate-400">{loja?.local_tipo}</div>
                        </td>

                        <td className="py-3 px-3 text-center">
                          <span className="text-xs text-slate-700 font-medium">
                            {folha.tipo_jornada === '8h' ? '8h (44h sem)' : '6h (36h sem)'}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center">
                          {folha.status === 'Fechada' ? (
                            <span className="text-xs font-semibold text-indigo-700 inline-flex items-center gap-1">
                              <FileCheck2 className="w-3.5 h-3.5 text-indigo-600" />
                              Fechada
                            </span>
                          ) : folha.status === 'Conferida' ? (
                            <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              Conferida
                            </span>
                          ) : (
                            <span className="text-xs text-slate-600 inline-flex items-center gap-1">
                              <Clock4 className="w-3.5 h-3.5 text-slate-400" />
                              Em preenchimento
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono font-medium text-slate-800">
                          {minutosParaHora(horasTrab)}
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-mono font-bold ${
                            saldoNormal > 0
                              ? 'text-emerald-600'
                              : saldoNormal < 0
                                ? 'text-red-600'
                                : 'text-slate-600'
                          }`}
                        >
                          {minutosParaHora(saldoNormal, true)}
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-mono font-bold ${
                            saldoFeriado > 0
                              ? 'text-indigo-600'
                              : saldoFeriado < 0
                                ? 'text-red-600'
                                : 'text-slate-600'
                          }`}
                        >
                          {minutosParaHora(saldoFeriado, true)}
                        </td>

                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {podeFechar && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-[11px] px-2 text-indigo-700 hover:bg-indigo-50 border-indigo-200"
                                title="Passo 2 - Fechamento Mensal e Destinação de Saldos"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setFolhaFechando(folha)
                                  setModalFechamentoAberto(true)
                                }}
                              >
                                <FileCheck2 className="w-3 h-3 mr-1" />
                                <span>{folha.status === 'Fechada' ? 'Fechamento' : 'Fechar'}</span>
                              </Button>
                            )}

                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-amber-700 hover:text-amber-800 hover:bg-amber-100/60"
                              onClick={(e) => {
                                e.stopPropagation()
                                navigate(`/rh/folhas-ponto/${folha.id}`)
                              }}
                            >
                              <span>Grade</span>
                              <ChevronRight className="w-3.5 h-3.5 ml-1" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Nova Folha de Ponto */}
      <Dialog open={modalNovoAberto} onOpenChange={setModalNovoAberto}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSalvarNovaFolha}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                Criar Nova Folha de Ponto
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                A folha será individual e associada à <strong>loja atuante</strong> do funcionário
                no período de 26 a 25.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4 text-xs">
              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Funcionário (Gerentes não têm folha) *
                </Label>
                <Select
                  value={novoColaboradorId}
                  onValueChange={(val) => {
                    setNovoColaboradorId(val)
                  }}
                >
                  <SelectTrigger className="text-xs h-9">
                    <SelectValue placeholder="Selecione o colaborador" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {colaboradoresElegiveis.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nome_completo} ({c.expand?.cargo_id?.nome || 'Sem cargo'})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Carga Horária Contratual *
                  </Label>
                  <Select
                    value={novoTipoJornada}
                    onValueChange={(val) => setNovoTipoJornada(val as TipoJornadaPonto)}
                  >
                    <SelectTrigger className="text-xs h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="8h">8h (44h/sem - 1h almoço)</SelectItem>
                      <SelectItem value="6h">6h (36h/sem - 30min lanche)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Competência / Mês *
                  </Label>
                  <Select value={String(novoMes)} onValueChange={(val) => setNovoMes(Number(val))}>
                    <SelectTrigger className="text-xs h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">Jan (26/12 a 25/01)</SelectItem>
                      <SelectItem value="2">Fev (26/01 a 25/02)</SelectItem>
                      <SelectItem value="3">Mar (26/02 a 25/03)</SelectItem>
                      <SelectItem value="4">Abr (26/03 a 25/04)</SelectItem>
                      <SelectItem value="5">Mai (26/04 a 25/05)</SelectItem>
                      <SelectItem value="6">Jun (26/05 a 25/06)</SelectItem>
                      <SelectItem value="7">Jul (26/06 a 25/07)</SelectItem>
                      <SelectItem value="8">Ago (26/07 a 25/08)</SelectItem>
                      <SelectItem value="9">Set (26/08 a 25/09)</SelectItem>
                      <SelectItem value="10">Out (26/09 a 25/10)</SelectItem>
                      <SelectItem value="11">Nov (26/10 a 25/11)</SelectItem>
                      <SelectItem value="12">Dez (26/11 a 25/12)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Ano de Fechamento *
                </Label>
                <Select value={String(novoAno)} onValueChange={(val) => setNovoAno(Number(val))}>
                  <SelectTrigger className="text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2025">2025</SelectItem>
                    <SelectItem value="2026">2026</SelectItem>
                    <SelectItem value="2027">2027</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="bg-amber-50 p-3 rounded-lg border border-amber-200 text-amber-900 text-[11px] space-y-1">
                <p className="font-semibold flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  Grade gerada automaticamente:
                </p>
                <p>
                  O título será:{' '}
                  <span className="font-mono font-semibold">
                    {formatarTituloFolha(novoAno, novoMes)}
                  </span>
                </p>
                <p>Serão criados todos os dias do ciclo de 26 a 25 com cálculo em tempo real.</p>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalNovoAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={criando || !novoColaboradorId}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                {criando ? 'Gerando...' : 'Criar Folha de Ponto'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Fechamento Mensal */}
      <ModalFechamentoMensal
        aberto={modalFechamentoAberto}
        onOpenChange={setModalFechamentoAberto}
        folha={folhaFechando}
        usuarioId={user?.id}
        usuarioNome={user?.name || user?.email}
        onSucesso={() => {
          carregarFolhas()
        }}
      />
    </div>
  )
}
