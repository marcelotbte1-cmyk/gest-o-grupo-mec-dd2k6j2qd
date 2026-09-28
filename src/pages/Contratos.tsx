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
  Check,
  AlertCircle,
  Loader2,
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
  salvarContratoLocacao,
  calcularDerivadosContrato,
  type ContratoLocacaoCalculado,
} from '@/services/contratosLocacao'
import type { ContratoLocacao, Loja, SituacaoContratoLocacao } from '@/types'
import { ModalEditarContrato } from '@/components/contratos/ModalEditarContrato'
import { formatarDataBR, toInputDate } from '@/lib/formatters'

type FiltroSituacao = 'todos' | 'vencidos' | 'em_renovacao' | 'iniciar_renovatoria' | 'vigente'

export const Contratos: React.FC = () => {
  const { isAdmin, perfil } = useAuth()
  const { toast } = useToast()

  const podeEditar = isAdmin || perfil === 'Financeiro' || perfil === 'Administrador'

  const [carregando, setCarregando] = useState(true)
  const [calculados, setCalculados] = useState<ContratoLocacaoCalculado[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])

  // Filtros alinhados à nova régua de Situação
  const [filtroSituacao, setFiltroSituacao] = useState<FiltroSituacao>('todos')
  const [filtroLoja, setFiltroLoja] = useState<string>('todas')
  const [buscaTexto, setBuscaTexto] = useState<string>('')

  // Modal de edição completa
  const [modalEditarAberto, setModalEditarAberto] = useState(false)
  const [contratoEditando, setContratoEditando] = useState<ContratoLocacao | null>(null)
  const [lojaEditando, setLojaEditando] = useState<Loja | null>(null)

  // Estado de feedback por linha para edição inline na grade
  // Chave: lojaId
  const [statusSalvamento, setStatusSalvamento] = useState<
    Record<string, { status: 'salvando' | 'sucesso' | 'erro'; mensagem?: string }>
  >({})

  // Valores temporários em edição para as células da grade (lojaId -> campo -> valor)
  const [edicoesLocais, setEdicoesLocais] = useState<Record<string, Partial<ContratoLocacao>>>({})

  const carregarDados = useCallback(async () => {
    try {
      setCarregando(true)
      const res = await carregarGradeContratosCompleta()
      setLojas(res.lojas)
      setCalculados(res.calculados)
      setEdicoesLocais({})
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

  // Trata alteração local de valor numa célula de data ou reajuste
  const handleEdicaoLocal = (lojaId: string, campo: keyof ContratoLocacao, valor: any) => {
    setEdicoesLocais((prev) => ({
      ...prev,
      [lojaId]: {
        ...(prev[lojaId] || {}),
        [campo]: valor,
      },
    }))
  }

  // Gravação determinística de célula ao perder o foco (blur) ou Enter
  const salvarEdicaoLinha = async (
    item: ContratoLocacaoCalculado,
    campoAlterado: keyof ContratoLocacao,
    novoValorStr: string,
  ) => {
    const lojaId = item.loja?.id
    if (!lojaId || !podeEditar) return

    // Valor atual gravado no contrato
    const valorOriginal = item.contrato[campoAlterado]
    const valorOriginalFormatado =
      campoAlterado === 'data_vencimento' ||
      campoAlterado === 'data_negociacao_renovatoria' ||
      campoAlterado === 'data_inicio'
        ? toInputDate(valorOriginal as string)
        : String(valorOriginal ?? '')

    const valorNormalizado = (novoValorStr ?? '').trim()

    // Se o valor não mudou, não dispara requisição
    if (valorOriginalFormatado === valorNormalizado) {
      return
    }

    try {
      // Feedback visual na linha
      setStatusSalvamento((prev) => ({
        ...prev,
        [lojaId]: { status: 'salvando' },
      }))

      const payload: Partial<ContratoLocacao> & { loja_id: string } = {
        loja_id: lojaId,
        id: item.contrato.id || undefined,
        [campoAlterado]: valorNormalizado ? valorNormalizado : null,
      }

      // Salva no banco PocketBase
      const recordSalvo = await salvarContratoLocacao(payload)

      // Atualiza o estado calculados imediatamente com o registro real vindo do banco
      const contratoMesclado: ContratoLocacao = {
        ...item.contrato,
        ...recordSalvo,
      }
      const recalculaItem = calcularDerivadosContrato(contratoMesclado, item.loja)

      setCalculados((prev) => prev.map((c) => (c.loja?.id === lojaId ? recalculaItem : c)))

      // Limpa a edição local pendente deste campo
      setEdicoesLocais((prev) => {
        const copia = { ...(prev[lojaId] || {}) }
        delete copia[campoAlterado]
        return { ...prev, [lojaId]: copia }
      })

      // Feedback visual de sucesso
      setStatusSalvamento((prev) => ({
        ...prev,
        [lojaId]: { status: 'sucesso', mensagem: 'Salvo com sucesso' },
      }))

      setTimeout(() => {
        setStatusSalvamento((prev) => {
          const copia = { ...prev }
          if (copia[lojaId]?.status === 'sucesso') {
            delete copia[lojaId]
          }
          return copia
        })
      }, 3000)
    } catch (err: any) {
      console.error(`Erro ao salvar campo ${String(campoAlterado)} para loja ${lojaId}:`, err)
      setStatusSalvamento((prev) => ({
        ...prev,
        [lojaId]: { status: 'erro', mensagem: err.message || 'Erro ao persistir no banco' },
      }))
      toast({
        title: 'Erro ao salvar alteração',
        description:
          err.message || `Não foi possível persistir a alteração para ${item.loja?.codigo}.`,
        variant: 'destructive',
      })
    }
  }

  // Métricas para os cartões de alerta no topo alinhadas à régua definida pelo usuário:
  // "Vigente", "Iniciar renovatória", "Em renovação", "Vencido"
  const metricas = useMemo(() => {
    let totalLocacaoMensal = 0
    let countVencidos = 0
    let countEmRenovacao = 0
    let countIniciarRenovatoria = 0
    let countVigente = 0

    let maisUrgente: {
      lojaNome: string
      lojaCodigo: string
      diasRestantes: number
      vencimentoStr: string
    } | null = null

    for (const item of calculados) {
      totalLocacaoMensal += item.aluguelAtual || 0

      switch (item.situacaoTipo) {
        case 'vencido':
          countVencidos++
          break
        case 'em_renovacao':
          countEmRenovacao++
          break
        case 'iniciar_renovatoria':
          countIniciarRenovatoria++
          break
        case 'vigente':
          countVigente++
          break
        default:
          break
      }

      const dias = item.diasAteVencimento
      // Mais urgente não-vencido
      if (dias !== null && dias >= 0) {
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

    return {
      totalLocacaoMensal,
      countVencidos,
      countEmRenovacao,
      countIniciarRenovatoria,
      countVigente,
      maisUrgente,
    }
  }, [calculados])

  // Filtragem da grade baseada na nova régua de situações
  const linhasFiltradas = useMemo(() => {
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

      // Filtro por Situação da régua
      if (filtroSituacao === 'vencidos') {
        return item.situacaoTipo === 'vencido'
      }
      if (filtroSituacao === 'em_renovacao') {
        return item.situacaoTipo === 'em_renovacao'
      }
      if (filtroSituacao === 'iniciar_renovatoria') {
        return item.situacaoTipo === 'iniciar_renovatoria'
      }
      if (filtroSituacao === 'vigente') {
        return item.situacaoTipo === 'vigente'
      }

      return true
    })
  }, [calculados, filtroSituacao, filtroLoja, buscaTexto])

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
   * Regra do usuário: SEM balões/badges coloridos — apenas texto linear simples com peso/cor discreta
   * Exibe legenda + contador de dias calculado em situacaoTexto:
   * - "Vencido — há {X} dias do término"
   * - "Em renovação — restam {X} dias até o término"
   * - "Iniciar renovatória — término em {X} dias (iniciar até {data limite, 180d antes})"
   * - "Vigente — término em {X} dias"
   * - "Sem data de vencimento"
   * - quando X=0, "término hoje"
   */
  const renderSituacaoLinear = (item: ContratoLocacaoCalculado) => {
    switch (item.situacaoTipo) {
      case 'vencido':
        return <span className="font-semibold text-red-600">{item.situacaoTexto}</span>
      case 'em_renovacao':
        return <span className="font-semibold text-amber-700">{item.situacaoTexto}</span>
      case 'iniciar_renovatoria':
        return <span className="font-medium text-amber-900">{item.situacaoTexto}</span>
      case 'vigente':
        return <span className="text-slate-700">{item.situacaoTexto}</span>
      default:
        return <span className="text-slate-400">{item.situacaoTexto || 'Sem data informada'}</span>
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
            Régua determinística: Vigente (&gt;240d) → Iniciar renovatória (≤240d) → Em renovação
            (≤180d ou iniciada) → Vencido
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

      {/* CARTÕES DE ALERTA NO TOPO ALINHADOS À NOVA RÉGUA */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Em Renovação (≤ 180 dias ou com data_negociacao preenchida) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Em Renovação
            </CardTitle>
            <Clock className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            <div className="text-2xl font-bold text-slate-900">
              {metricas.countEmRenovacao}{' '}
              <span className="text-xs font-normal text-slate-500">
                contrato{metricas.countEmRenovacao === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              A 180 dias ou menos do término ou com negociação iniciada
            </p>
          </CardContent>
        </Card>

        {/* Card 2: Iniciar renovatória (janela 240d sem negociação) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Iniciar Renovatória
            </CardTitle>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            <div className="text-2xl font-bold text-slate-900">
              {metricas.countIniciarRenovatoria}{' '}
              <span className="text-xs font-normal text-slate-500">
                contrato{metricas.countIniciarRenovatoria === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Entre 181 e 240 dias do vencimento (janela preventiva)
            </p>
          </CardContent>
        </Card>

        {/* Card 3: Vencidos */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-1 pt-3.5 px-4 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Vencidos / Vigentes
            </CardTitle>
            <Calendar className="w-4 h-4 text-slate-500" />
          </CardHeader>
          <CardContent className="px-4 pb-3.5 pt-1">
            <div className="text-2xl font-bold text-slate-900">
              <span className="text-red-600">{metricas.countVencidos}</span>{' '}
              <span className="text-xs font-normal text-slate-500">
                vencido{metricas.countVencidos === 1 ? '' : 's'}
              </span>
              {' • '}
              <span className="text-lg font-semibold text-slate-700">
                {metricas.countVigente}
              </span>{' '}
              <span className="text-xs font-normal text-slate-500">vigentes</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {metricas.maisUrgente
                ? `Próx. vencimento: ${metricas.maisUrgente.lojaCodigo} (${metricas.maisUrgente.diasRestantes}d)`
                : 'Nenhum contrato ativo'}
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

      {/* FILTROS E PESQUISA ALINHADOS À NOVA RÉGUA */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3.5">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Seletor de Situação */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 shrink-0">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                Situação:
              </span>

              <div className="flex items-center gap-1 flex-wrap">
                <Button
                  variant={filtroSituacao === 'todos' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroSituacao('todos')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroSituacao === 'todos'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Todos ({calculados.length})
                </Button>
                <Button
                  variant={filtroSituacao === 'em_renovacao' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroSituacao('em_renovacao')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroSituacao === 'em_renovacao'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Em renovação ({metricas.countEmRenovacao})
                </Button>
                <Button
                  variant={filtroSituacao === 'iniciar_renovatoria' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroSituacao('iniciar_renovatoria')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroSituacao === 'iniciar_renovatoria'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Iniciar renovatória ({metricas.countIniciarRenovatoria})
                </Button>
                <Button
                  variant={filtroSituacao === 'vigente' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroSituacao('vigente')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroSituacao === 'vigente'
                      ? 'bg-amber-600 hover:bg-amber-700 text-white font-medium'
                      : 'text-slate-700'
                  }`}
                >
                  Vigente ({metricas.countVigente})
                </Button>
                <Button
                  variant={filtroSituacao === 'vencidos' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setFiltroSituacao('vencidos')}
                  className={`text-xs h-7 px-2.5 ${
                    filtroSituacao === 'vencidos'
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

      {/* GRADE EDITÁVEL DE CONTRATOS COM PERSISTÊNCIA DIRETA E FEEDBACK VISUAL */}
      <Card className="border-slate-200 shadow-sm overflow-hidden bg-white">
        <div className="p-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>
            Edição direta habilitada para datas de vencimento, renovatória e início. A situação
            atualiza automaticamente conforme a nova régua.
          </span>
          <span className="text-[11px] text-slate-400">
            Pressione Tab ou clique fora do campo para salvar imediatamente
          </span>
        </div>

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
                <th className="py-2.5 px-3 font-semibold text-center min-w-[130px]">Início</th>
                <th className="py-2.5 px-3 font-semibold text-center min-w-[135px] bg-amber-50/50">
                  Vencimento *
                </th>
                <th className="py-2.5 px-3 font-semibold text-center min-w-[135px] bg-amber-50/50">
                  Neg. Renovatória
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[280px]">Situação (Derivada)</th>
                <th className="py-2.5 px-3 font-semibold text-right bg-amber-50/50">
                  Aluguel Atual
                </th>
                <th className="py-2.5 px-3 font-semibold text-right">1º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">2º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">3º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">4º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-right">5º Reajuste</th>
                <th className="py-2.5 px-3 font-semibold text-center">Ações / Status</th>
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
                  const lojaId = l?.id || ''
                  const stLinha = statusSalvamento[lojaId]

                  // Valores de edição local ou valor salvo no banco
                  const valInicioLocal =
                    edicoesLocais[lojaId]?.data_inicio !== undefined
                      ? (edicoesLocais[lojaId]?.data_inicio as string)
                      : toInputDate(c.data_inicio)

                  const valVencLocal =
                    edicoesLocais[lojaId]?.data_vencimento !== undefined
                      ? (edicoesLocais[lojaId]?.data_vencimento as string)
                      : toInputDate(c.data_vencimento)

                  const valNegLocal =
                    edicoesLocais[lojaId]?.data_negociacao_renovatoria !== undefined
                      ? (edicoesLocais[lojaId]?.data_negociacao_renovatoria as string)
                      : toInputDate(c.data_negociacao_renovatoria)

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
                      className={`hover:bg-slate-50/80 transition-colors whitespace-nowrap ${
                        stLinha?.status === 'sucesso' ? 'bg-emerald-50/40' : ''
                      } ${stLinha?.status === 'erro' ? 'bg-red-50/40' : ''}`}
                    >
                      {/* Loja (Sticky) */}
                      <td className="py-2 px-3 sticky left-0 bg-white group-hover:bg-slate-50 z-10 border-r border-slate-200 font-medium text-slate-900">
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900">{l?.codigo || '—'}</span>
                          <span className="text-[11px] text-slate-500 font-normal truncate max-w-[150px]">
                            {l?.nome || '—'}
                          </span>
                        </div>
                      </td>

                      {/* Metragem */}
                      <td className="py-2 px-3 text-center text-slate-700">
                        {c.metragem ? `${formatNumero(c.metragem, 2)} m²` : '—'}
                      </td>

                      {/* Reajuste */}
                      <td className="py-2 px-3 text-slate-700 font-medium">{reajusteTexto}</td>

                      {/* Mês Base */}
                      <td className="py-2 px-3 text-slate-600">{c.mes_base_reajuste || '—'}</td>

                      {/* Aluguel Mínimo Inicial */}
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
                        {formatMoeda(c.aluguel_minimo)}
                      </td>

                      {/* Aluguel / m² Inicial */}
                      <td className="py-2 px-3 text-right font-mono text-slate-600">
                        {c.aluguel_m2_inicial ? formatMoeda(c.aluguel_m2_inicial) : '—'}
                      </td>

                      {/* Data Início (Editável na grade) */}
                      <td className="py-1.5 px-2 text-center">
                        {podeEditar ? (
                          <input
                            type="date"
                            value={valInicioLocal}
                            onChange={(e) =>
                              handleEdicaoLocal(lojaId, 'data_inicio', e.target.value)
                            }
                            onBlur={(e) => salvarEdicaoLinha(item, 'data_inicio', e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                ;(e.target as HTMLInputElement).blur()
                              }
                            }}
                            className="h-7 w-28 px-1.5 py-0.5 text-[11px] font-mono rounded border border-slate-300 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 bg-white"
                            title="Editar data de início do contrato"
                          />
                        ) : (
                          <span className="font-mono text-[11px] text-slate-600">
                            {formatarDataBR(c.data_inicio || '')}
                          </span>
                        )}
                      </td>

                      {/* Data Vencimento (Editável na grade) */}
                      <td className="py-1.5 px-2 text-center bg-amber-50/30">
                        {podeEditar ? (
                          <input
                            type="date"
                            value={valVencLocal}
                            onChange={(e) =>
                              handleEdicaoLocal(lojaId, 'data_vencimento', e.target.value)
                            }
                            onBlur={(e) =>
                              salvarEdicaoLinha(item, 'data_vencimento', e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                ;(e.target as HTMLInputElement).blur()
                              }
                            }}
                            className="h-7 w-28 px-1.5 py-0.5 text-[11px] font-mono font-medium rounded border border-amber-300 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 bg-white"
                            title="Editar data de vencimento do contrato"
                          />
                        ) : (
                          <span className="font-mono text-[11px] font-semibold text-slate-800">
                            {formatarDataBR(c.data_vencimento || '')}
                          </span>
                        )}
                      </td>

                      {/* Negociação Renovatória (Editável na grade) */}
                      <td className="py-1.5 px-2 text-center bg-amber-50/30">
                        {podeEditar ? (
                          <input
                            type="date"
                            value={valNegLocal}
                            onChange={(e) =>
                              handleEdicaoLocal(
                                lojaId,
                                'data_negociacao_renovatoria',
                                e.target.value,
                              )
                            }
                            onBlur={(e) =>
                              salvarEdicaoLinha(item, 'data_negociacao_renovatoria', e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                ;(e.target as HTMLInputElement).blur()
                              }
                            }}
                            className="h-7 w-28 px-1.5 py-0.5 text-[11px] font-mono rounded border border-amber-300 focus:border-amber-600 focus:ring-1 focus:ring-amber-600 bg-white"
                            title="Editar data de início da negociação renovatória"
                          />
                        ) : (
                          <span className="font-mono text-[11px] text-slate-600">
                            {formatarDataBR(c.data_negociacao_renovatoria || '')}
                          </span>
                        )}
                      </td>

                      {/* Situação (Texto Linear Simples — DERIVADA AUTOMATICAMENTE DAS DATAS) */}
                      <td className="py-2 px-3">{renderSituacaoLinear(item)}</td>

                      {/* Aluguel Atual (Derivado) */}
                      <td className="py-2 px-3 text-right font-mono font-bold text-amber-900 bg-amber-50/40">
                        {formatMoeda(item.aluguelAtual)}
                      </td>

                      {/* 1º Reajuste com variação */}
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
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
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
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
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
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
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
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
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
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

                      {/* Botão de Edição Completa / Indicador de Status */}
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          {stLinha?.status === 'salvando' && (
                            <span
                              className="inline-flex items-center text-[10px] text-amber-600 gap-0.5"
                              title="Gravando no banco PocketBase..."
                            >
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Salvando
                            </span>
                          )}
                          {stLinha?.status === 'sucesso' && (
                            <span
                              className="inline-flex items-center text-[10px] text-emerald-600 font-medium gap-0.5"
                              title="Salvo com sucesso"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Salvo
                            </span>
                          )}
                          {stLinha?.status === 'erro' && (
                            <span
                              className="inline-flex items-center text-[10px] text-red-600 font-medium gap-0.5"
                              title={stLinha.mensagem || 'Erro ao salvar'}
                            >
                              <AlertCircle className="w-3.5 h-3.5" />
                              Erro
                            </span>
                          )}
                          {podeEditar && !stLinha?.status && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => abrirModalEdicao(item)}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                              title="Edição detalhada do contrato"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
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

      {/* Modal de Edição Detalhada */}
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
