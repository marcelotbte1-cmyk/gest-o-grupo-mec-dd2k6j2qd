import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  FileText,
  AlertTriangle,
  Building2,
  Calendar,
  Clock,
  Edit2,
  Filter,
  RefreshCw,
  Search,
  UploadCloud,
  ChevronRight,
  TrendingUp,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import {
  carregarGradeContratosCompleta,
  type ContratoLocacaoCalculado,
} from '@/services/contratosLocacao'
import type { ContratoLocacao, Loja } from '@/types'
import { ModalEditarContrato } from '@/components/contratos/ModalEditarContrato'
import { formatarDataBR } from '@/lib/formatters'

type FiltroHorizonte = 'todos' | 'janela_240' | 'urgente_180' | 'vencidos' | 'vencendo_ano'

export const Contratos: React.FC = () => {
  const { isAdmin, perfil } = useAuth()
  const { toast } = useToast()

  const podeEditar = isAdmin || perfil === 'Financeiro' || perfil === 'Administrador'

  const [carregando, setCarregando] = useState(true)
  const [calculados, setCalculados] = useState<ContratoLocacaoCalculado[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])

  // Filtros
  const [filtroHorizonte, setFiltroHorizonte] = useState<FiltroHorizonte>('todos')
  const [filtroLoja, setFiltroLoja] = useState<string>('todas')
  const [buscaTexto, setBuscaTexto] = useState<string>('')

  // Modal de edição
  const [modalEditarAberto, setModalEditarAberto] = useState(false)
  const [contratoEditando, setContratoEditando] = useState<ContratoLocacao | null>(null)
  const [lojaEditando, setLojaEditando] = useState<Loja | null>(null)

  const carregarDados = useCallback(async () => {
    try {
      setCarregando(true)
      const res = await carregarGradeContratosCompleta()
      setLojas(res.lojas)
      setCalculados(res.calculados)
    } catch (err: any) {
      console.error('Erro ao carregar contratos de locação:', err)
      toast({
        title: 'Erro ao carregar contratos',
        description: err.message || 'Não foi possível carregar os dados de locação.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }, [toast])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  // Métricas para os cartões de alerta no topo
  const metricas = useMemo(() => {
    const anoAtual = new Date().getFullYear()

    let totalLocacaoMensal = 0
    let countJanela240 = 0
    let countVencidos = 0
    let countVencendoNoAno = 0
    let maisUrgente: {
      lojaNome: string
      lojaCodigo: string
      diasRestantes: number
      vencimentoStr: string
    } | null = null

    for (const item of calculados) {
      totalLocacaoMensal += item.aluguelAtual || 0

      const dias = item.diasAteVencimento

      if (dias !== null) {
        if (dias < 0) {
          countVencidos++
        } else if (dias <= 240) {
          countJanela240++
        }

        // Vencendo no ano atual
        if (item.contrato.data_vencimento) {
          const anoVenc = parseInt(item.contrato.data_vencimento.slice(0, 4), 10)
          if (anoVenc === anoAtual) {
            countVencendoNoAno++
          }
        }

        // Mais urgente não-vencido
        if (dias >= 0) {
          if (!maisUrgente || dias < maisUrgente.diasRestantes) {
            maisUrgente = {
              lojaNome: item.loja?.nome || '',
              lojaCodigo: item.loja?.codigo || '',
              diasRestantes: dias,
              vencimentoStr: item.contrato.data_vencimento || '',
            }
          }
        }
      }
    }

    return {
      totalLocacaoMensal,
      countJanela240,
      countVencidos,
      countVencendoNoAno,
      maisUrgente,
    }
  }, [calculados])

  // Filtragem da grade
  const linhasFiltradas = useMemo(() => {
    const anoAtual = new Date().getFullYear()

    return calculados.filter((item) => {
      // Filtro por Loja
      if (filtroLoja !== 'todas') {
        if (item.loja?.id !== filtroLoja && item.loja?.codigo !== filtroLoja) {
          return false
        }
      }

      // Filtro de Busca por texto (código, nome, cidade, índice)
      if (buscaTexto.trim()) {
        const termo = buscaTexto.trim().toLowerCase()
        const textoLoja =
          `${item.loja?.codigo || ''} ${item.loja?.nome || ''} ${item.loja?.cidade || ''}`.toLowerCase()
        const textoIndice =
          `${item.contrato.indice_reajuste || ''} ${item.contrato.mes_base_reajuste || ''}`.toLowerCase()
        if (!textoLoja.includes(termo) && !textoIndice.includes(termo)) {
          return false
        }
      }

      // Filtro por Horizonte
      const dias = item.diasAteVencimento
      if (filtroHorizonte === 'janela_240') {
        return dias !== null && dias >= 0 && dias <= 240
      }
      if (filtroHorizonte === 'urgente_180') {
        return dias !== null && dias >= 0 && dias <= 180
      }
      if (filtroHorizonte === 'vencidos') {
        return dias !== null && dias < 0
      }
      if (filtroHorizonte === 'vencendo_ano') {
        if (!item.contrato.data_vencimento) return false
        const anoVenc = parseInt(item.contrato.data_vencimento.slice(0, 4), 10)
        return anoVenc === anoAtual
      }

      return true
    })
  }, [calculados, filtroHorizonte, filtroLoja, buscaTexto])

  const abrirModalEdicao = (item: ContratoLocacaoCalculado) => {
    setContratoEditando(item.contrato)
    setLojaEditando(item.loja || null)
    setModalEditarAberto(true)
  }

  const formatMoeda = (val?: number | null) => {
    if (val === undefined || val === null || isNaN(val)) return '—'
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(val)
  }

  const formatNumero = (val?: number | null, decimais = 2) => {
    if (val === undefined || val === null || isNaN(val)) return '—'
    return val.toLocaleString('pt-BR', {
      minimumFractionDigits: decimais,
      maximumFractionDigits: decimais,
    })
  }

  /**
   * Renderização do texto linear discreto de situação
   * Regra do usuário: SEM balões/badges chamativos — apenas texto linear simples com peso/cor discreta
   */
  const renderSituacaoLinear = (item: ContratoLocacaoCalculado) => {
    switch (item.situacaoTipo) {
      case 'vencido':
        return <span className="font-semibold text-red-600">VENCIDO</span>
      case 'iniciada':
        return <span className="font-medium text-slate-700">Negociação iniciada</span>
      case 'alerta_urgente':
        return <span className="font-medium text-red-700">{item.situacaoTexto}</span>
      case 'alerta_janela':
        return <span className="font-medium text-amber-800">{item.situacaoTexto}</span>
      case 'vigente':
        return <span className="text-slate-600">Vigente</span>
      default:
        return <span className="text-slate-400">Sem data informada</span>
    }
  }

  return (
    <div className="space-y-5 max-w-[1550px] mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-600" />
              Contratos de Locação
            </h1>
            <span className="text-xs text-slate-500 font-normal">
              • Gestão imobiliária das lojas do Grupo MeC
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Controle de reajustes, vigências, aluguel por m² e alerta de negociação renovatória (240
            dias / limite 180 dias)
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={carregarDados}
            disabled={carregando}
            className="text-xs h-8 text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${carregando ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>

          <Link to="/importacoes">
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-8 border-amber-300 text-amber-900 hover:bg-amber-50"
            >
              <UploadCloud className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
              Importar Planilha
            </Button>
          </Link>
        </div>
      </div>

      {/* CARTÕES DE ALERTA NO TOPO (Item 2a da especificação) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Janela de Antecipação 240 dias */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Janela Renovatória (240d)
            </CardTitle>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            <div className="text-2xl font-bold text-slate-900">
              {metricas.countJanela240}{' '}
              <span className="text-xs font-normal text-slate-500">
                contrato{metricas.countJanela240 === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Exigem início de negociação até 180 dias do término
            </p>
          </CardContent>
        </Card>

        {/* Card 2: Contrato Mais Urgente */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Mais Urgente
            </CardTitle>
            <Clock className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            {metricas.maisUrgente ? (
              <>
                <div className="text-sm font-bold text-slate-900 truncate">
                  {metricas.maisUrgente.lojaCodigo} • {metricas.maisUrgente.lojaNome}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Restam{' '}
                  <strong className="text-amber-800">
                    {metricas.maisUrgente.diasRestantes} dias
                  </strong>{' '}
                  para o vencimento ({formatarDataBR(metricas.maisUrgente.vencimentoStr)})
                </p>
              </>
            ) : (
              <>
                <div className="text-sm font-medium text-slate-500">Nenhum contrato ativo</div>
                <p className="text-[11px] text-slate-400 mt-0.5">Sem pendências imediatas</p>
              </>
            )}
          </CardContent>
        </Card>

        {/* Card 3: Vencidos / Vencendo no Ano */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Vencidos / No Ano
            </CardTitle>
            <Calendar className="w-4 h-4 text-slate-500" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            <div className="text-2xl font-bold text-slate-900">
              {metricas.countVencidos}{' '}
              <span className="text-xs font-normal text-slate-500">vencidos</span>
              {' • '}
              <span className="text-lg font-semibold text-slate-700">
                {metricas.countVencendoNoAno}
              </span>{' '}
              <span className="text-xs font-normal text-slate-500">no ano</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Ano corrente ({new Date().getFullYear()})
            </p>
          </CardContent>
        </Card>

        {/* Card 4: Total da Locação Mensal Somada */}
        <Card className="border-slate-200 shadow-sm bg-slate-900 text-white">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Total Locação Mensal
            </CardTitle>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            <div className="text-xl font-bold text-amber-400 font-mono">
              {formatMoeda(metricas.totalLocacaoMensal)}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Soma do aluguel vigente de todas as lojas
            </p>
          </CardContent>
        </Card>
      </div>

      {/* FILTROS E PESQUISA (Item 2d da especificação) */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3.5">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Seletor de Horizonte de Vencimento */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 shrink-0">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                Horizonte:
              </span>

              <div className="flex items-center gap-1 flex-wrap">
                <Button
                  variant={filtroHorizonte === 'todos' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroHorizonte('todos')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroHorizonte === 'todos'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Todos ({calculados.length})
                </Button>
                <Button
                  variant={filtroHorizonte === 'janela_240' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroHorizonte('janela_240')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroHorizonte === 'janela_240'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Próximos 240 dias ({metricas.countJanela240})
                </Button>
                <Button
                  variant={filtroHorizonte === 'urgente_180' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroHorizonte('urgente_180')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroHorizonte === 'urgente_180'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Próximos 180 dias
                </Button>
                <Button
                  variant={filtroHorizonte === 'vencendo_ano' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroHorizonte('vencendo_ano')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroHorizonte === 'vencendo_ano'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Vencendo no ano ({metricas.countVencendoNoAno})
                </Button>
                <Button
                  variant={filtroHorizonte === 'vencidos' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroHorizonte('vencidos')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroHorizonte === 'vencidos'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Vencidos ({metricas.countVencidos})
                </Button>
              </div>
            </div>

            {/* Filtros secundários: Loja e Busca por texto */}
            <div className="flex items-center gap-2">
              <Select value={filtroLoja} onValueChange={setFiltroLoja}>
                <SelectTrigger className="w-44 text-xs h-7 bg-white">
                  <SelectValue placeholder="Todas as lojas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as lojas</SelectItem>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="relative w-48">
                <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Buscar loja ou índice..."
                  value={buscaTexto}
                  onChange={(e) => setBuscaTexto(e.target.value)}
                  className="pl-7 text-xs h-7"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* GRADE EDITÁVEL DE CONTRATOS (Item 2b, 2c e 2e da especificação) */}
      <Card className="border-slate-200 shadow-sm overflow-hidden bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 select-none whitespace-nowrap">
                <th className="py-2.5 px-3 font-semibold sticky left-0 bg-slate-100 z-10 border-r border-slate-200">
                  Loja
                </th>
                <th className="py-2.5 px-3 font-semibold text-center">Metragem (m²)</th>
                <th className="py-2.5 px-3 font-semibold">Reajuste</th>
                <th className="py-2.5 px-3 font-semibold">Mês Base</th>
                <th className="py-2.5 px-3 font-semibold text-right">Aluguel Mín.</th>
                <th className="py-2.5 px-3 font-semibold text-right">Alug./m² Inicial</th>
                <th className="py-2.5 px-3 font-semibold text-center">Início</th>
                <th className="py-2.5 px-3 font-semibold text-center">Vencimento</th>
                <th className="py-2.5 px-3 font-semibold text-center">Neg. Renovatória</th>
                <th className="py-2.5 px-3 font-semibold">Situação (Texto Linear)</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-amber-50/50">
                  Aluguel Atual
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">1º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">2º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">3º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">4º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">5º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {carregando ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 mx-auto mb-2 animate-spin text-amber-600" />
                    Carregando contratos de locação...
                  </td>
                </tr>
              ) : linhasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={17} className="py-12 text-center text-slate-400">
                    Nenhum contrato encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                linhasFiltradas.map((item) => {
                  const c = item.contrato
                  const l = item.loja

                  // Formatação de reajuste (ex: 4% ou IPCA)
                  let reajusteTexto = '—'
                  if (
                    c.tipo_reajuste === 'percentual_fixo' &&
                    c.percentual_reajuste !== undefined
                  ) {
                    reajusteTexto = `${(c.percentual_reajuste * 100).toFixed(1).replace('.0', '')}%`
                  } else if (c.indice_reajuste) {
                    reajusteTexto = c.indice_reajuste
                  }

                  return (
                    <tr
                      key={l?.id || c.id || Math.random()}
                      className="hover:bg-slate-50/80 transition-colors whitespace-nowrap"
                    >
                      {/* Loja (Sticky) */}
                      <td className="py-2.5 px-3 sticky left-0 bg-white group-hover:bg-slate-50 z-10 border-r border-slate-200 font-medium text-slate-900">
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900">{l?.codigo || '—'}</span>
                          <span className="text-[11px] text-slate-500 font-normal truncate max-w-[150px]">
                            {l?.nome || '—'}
                          </span>
                        </div>
                      </td>

                      {/* Metragem */}
                      <td className="py-2.5 px-3 text-center text-slate-700">
                        {c.metragem ? `${formatNumero(c.metragem, 2)} m²` : '—'}
                      </td>

                      {/* Reajuste */}
                      <td className="py-2.5 px-3 text-slate-700 font-medium">{reajusteTexto}</td>

                      {/* Mês Base */}
                      <td className="py-2.5 px-3 text-slate-600">{c.mes_base_reajuste || '—'}</td>

                      {/* Aluguel Mínimo Inicial */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {formatMoeda(c.aluguel_minimo)}
                      </td>

                      {/* Aluguel / m² Inicial */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        {c.aluguel_m2_inicial ? formatMoeda(c.aluguel_m2_inicial) : '—'}
                      </td>

                      {/* Data Início */}
                      <td className="py-2.5 px-3 text-center text-slate-600 font-mono text-[11px]">
                        {formatarDataBR(c.data_inicio || '')}
                      </td>

                      {/* Data Vencimento */}
                      <td className="py-2.5 px-3 text-center text-slate-800 font-mono text-[11px] font-semibold">
                        {formatarDataBR(c.data_vencimento || '')}
                      </td>

                      {/* Negociação Renovatória */}
                      <td className="py-2.5 px-3 text-center text-slate-600 font-mono text-[11px]">
                        {formatarDataBR(c.data_negociacao_renovatoria || '')}
                      </td>

                      {/* Situação (Texto Linear Simples — Preferência Expressa do Usuário) */}
                      <td className="py-2.5 px-3">{renderSituacaoLinear(item)}</td>

                      {/* Aluguel Atual (Derivado) */}
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-900 bg-amber-50/40">
                        {formatMoeda(item.aluguelAtual)}
                      </td>

                      {/* 1º Reajuste com variação */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {c.reajuste_1 ? (
                          <div>
                            <span>{formatMoeda(c.reajuste_1)}</span>
                            {item.variacaoReajustes.deMinimoParaR1 !== undefined && (
                              <span className="text-[10px] text-slate-400 block font-sans">
                                +{item.variacaoReajustes.deMinimoParaR1}%
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* 2º Reajuste com variação */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {c.reajuste_2 ? (
                          <div>
                            <span>{formatMoeda(c.reajuste_2)}</span>
                            {item.variacaoReajustes.deR1ParaR2 !== undefined && (
                              <span className="text-[10px] text-slate-400 block font-sans">
                                +{item.variacaoReajustes.deR1ParaR2}%
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* 3º Reajuste com variação */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {c.reajuste_3 ? (
                          <div>
                            <span>{formatMoeda(c.reajuste_3)}</span>
                            {item.variacaoReajustes.deR2ParaR3 !== undefined && (
                              <span className="text-[10px] text-slate-400 block font-sans">
                                +{item.variacaoReajustes.deR2ParaR3}%
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* 4º Reajuste com variação */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {c.reajuste_4 ? (
                          <div>
                            <span>{formatMoeda(c.reajuste_4)}</span>
                            {item.variacaoReajustes.deR3ParaR4 !== undefined && (
                              <span className="text-[10px] text-slate-400 block font-sans">
                                +{item.variacaoReajustes.deR3ParaR4}%
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* 5º Reajuste com variação */}
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {c.reajuste_5 ? (
                          <div>
                            <span>{formatMoeda(c.reajuste_5)}</span>
                            {item.variacaoReajustes.deR4ParaR5 !== undefined && (
                              <span className="text-[10px] text-slate-400 block font-sans">
                                +{item.variacaoReajustes.deR4ParaR5}%
                              </span>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* Botão de Edição */}
                      <td className="py-2.5 px-3 text-center">
                        {podeEditar && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => abrirModalEdicao(item)}
                            className="h-7 w-7 p-0 text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                            title="Editar contrato de locação"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal de Edição */}
      <ModalEditarContrato
        open={modalEditarAberto}
        onOpenChange={setModalEditarAberto}
        contrato={contratoEditando}
        loja={lojaEditando}
        onSalvo={carregarDados}
      />
    </div>
  )
}

export default Contratos
