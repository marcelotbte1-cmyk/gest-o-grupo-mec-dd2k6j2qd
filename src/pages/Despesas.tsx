import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Wallet,
  Plus,
  Edit2,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  History,
  Calendar,
  Layers,
  Building2,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { Button } from '@/components/ui/button'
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
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import type {
  Loja,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  MarcaDespesa,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  TipoDespesaLancamento,
} from '@/types'
import {
  listarDespesasGrupos,
  criarDespesaGrupo,
  atualizarDespesaGrupo,
  excluirDespesaGrupo,
  listarDespesasDescricoes,
  criarDespesaDescricao,
  atualizarDespesaDescricao,
  excluirDespesaDescricao,
  listarDespesasFornecedores,
  criarDespesaFornecedor,
  atualizarDespesaFornecedor,
  excluirDespesaFornecedor,
  listarLancamentosDespesas,
  salvarLancamentoDespesa,
  excluirLancamentoDespesa,
  listarLancamentosPorRateioId,
  identificarMarcaLoja,
  filtrarItensParaLoja,
  normalizarArrayStrings,
  normalizarCodigoLojaParaSigla,
  gerarParcelasAutomaticas,
  escalarParcelasParaValorRateado,
  listarParcelasDespesas,
  listarParcelasPorLancamento,
  marcarParcelaComoPaga,
  marcarParcelasComoPagasEmBloco,
  alterarDataPagamentoParcela,
  obterTotaisEmAbertoPorFornecedor,
  obterOuCriarFornecedorDespesaPorNome,
} from '@/services/despesas'
import { obterLancamentoDespesaPorId as obterLancPorIdBase } from '@/services/despesas'
import { AgendaProximosPagamentos } from '@/components/despesas/AgendaProximosPagamentos'
import { SecaoParcelamentoLancamento } from '@/components/despesas/SecaoParcelamentoLancamento'
import { DreModuloTab } from '@/components/despesas/DreModuloTab'
import { FechamentoMesLojaTab } from '@/components/despesas/FechamentoMesLojaTab'
import { GradeDespesasGruposTab } from '@/components/despesas/GradeDespesasGruposTab'
import { GradeCmvFornecedoresTab } from '@/components/despesas/GradeCmvFornecedoresTab'
import { ModalImportarDespesasEBoletos } from '@/components/despesas/ModalImportarDespesasEBoletos'
import { AbaPagosDespesasCmvTab } from '@/components/despesas/AbaPagosDespesasCmvTab'
import { ModalTrocarLojaLancamento } from '@/components/despesas/ModalTrocarLojaLancamento'
import { ModalConfirmarExclusaoLancamento } from '@/components/despesas/ModalConfirmarExclusaoLancamento'
import { SecaoRateioLojas, type RateioLojaItem } from '@/components/despesas/SecaoRateioLojas'
import { obterLancamentoDespesaPorId } from '@/services/despesas'
import {
  carregarTodasParcelasUmaVez,
  carregarParcelasCaixaMes,
  invalidarCacheParcelasPagas,
  carregarDadosDreCompetencias,
  gerarMesesDisponiveisDesde2026,
  MESES_ABREV_PT,
  normalizarValorPtBR,
  type ParcelaCaixaGradeItem,
  type MesDisponivelItem,
  type CelulaDreIloGrade,
} from '@/services/despesas'
import { normalizarTexto } from '@/lib/fechamentoParser'
import { FiltroCompetenciasMultiplas } from '@/components/despesas/FiltroCompetenciasMultiplas'
import type { ClassificacaoDespesa, PeriodicidadeFiltroDespesa } from '@/types'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import { condicaoPagamentoTexto, qtdParcelasReais } from '@/lib/condicaoPagamento'
import { EdicaoParcelasListagem } from '@/components/despesas/EdicaoParcelasListagem'

export const Despesas: React.FC = () => {
  const { user, perfil } = useAuth()
  const { toast } = useToast()

  const podeGerenciar = perfil === 'Administrador' || perfil === 'Financeiro'

  // Abas principais
  const [abaAtiva, setAbaAtiva] = useState<
    | 'grade'
    | 'pagos'
    | 'grade_despesas'
    | 'grade_cmv'
    | 'fechamento'
    | 'dre'
    | 'agenda'
    | 'grupos'
    | 'descricoes'
    | 'fornecedores'
  >('grade')
  // Lista de meses disponíveis a partir de Jan/2026 (ordem cronológica)
  const mesesDisponiveis: MesDisponivelItem[] = useMemo(() => {
    return gerarMesesDisponiveisDesde2026()
  }, [])

  // Chave de persistência de filtros por usuário no localStorage (Item 2)(a)
  const filtroStorageKey = useMemo(() => {
    const uid = user?.id || 'anon'
    return `gestao_despesas_filtros_${uid}`
  }, [user?.id])

  // Leitura inicial dos filtros gravados no localStorage
  const filtrosIniciaisSalvos = useMemo(() => {
    try {
      const uid = user?.id || 'anon'
      const raw = localStorage.getItem(`gestao_despesas_filtros_${uid}`)
      if (raw) {
        return JSON.parse(raw)
      }
    } catch {
      /* intentionally ignored */
    }
    return null
  }, [user?.id])

  // Sub-filtro da Grade por Classificação (Todos / CMV / Despesa)
  const [filtroClassificacao, setFiltroClassificacao] = useState<'todas' | ClassificacaoDespesa>(
    () => {
      const v = filtrosIniciaisSalvos?.filtroClassificacao
      if (v === 'CMV' || v === 'Despesa' || v === 'todas') return v
      return 'todas'
    },
  )

  // Filtro de Periodicidade na listagem (à vista / parcelado / mensal / quinzenal / semanal / intervalo em dias)
  const [filtroPeriodicidade, setFiltroPeriodicidade] = useState<PeriodicidadeFiltroDespesa>(() => {
    return (filtrosIniciaisSalvos?.filtroPeriodicidade as PeriodicidadeFiltroDespesa) || 'todas'
  })

  // Sub-filtro legado tipo exibição (compatibilidade)
  const [filtroTipoExibicao, setFiltroTipoExibicao] = useState<
    'todos' | 'despesas' | 'fornecedores'
  >(() => {
    const v = filtrosIniciaisSalvos?.filtroTipoExibicao
    if (v === 'despesas' || v === 'fornecedores' || v === 'todos') return v
    return 'todos'
  })

  // Lojas
  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>(() => {
    return filtrosIniciaisSalvos?.lojaSelecionadaId || 'todas'
  })

  // FASE 1 (carregamento por competência única): ao abrir, carrega APENAS a competência
  // do mês vigente (todas as lojas que o usuário acessa). Ignora a seleção persistida —
  // trocar de mês no seletor do topo recarrega somente aquele mês (1 mês por consulta).
  const competenciaVigente = (() => {
    const hojeComp = new Date().toISOString().slice(0, 7)
    return hojeComp >= '2026-01' ? hojeComp : '2026-01'
  })()
  const [competenciasSelecionadas, setCompetenciasSelecionadas] = useState<string[]>([
    competenciaVigente,
  ])

  // Competência primária ativa (usada como referência para novos lançamentos e compatibilidade)
  const competenciaPrimaria = useMemo(() => {
    if (competenciasSelecionadas.length > 0) {
      return competenciasSelecionadas[0]
    }
    const hojeComp = new Date().toISOString().slice(0, 7)
    return hojeComp >= '2026-01' ? hojeComp : '2026-01'
  }, [competenciasSelecionadas])

  const [anoRef, mesRef] = useMemo(() => {
    const [a, m] = competenciaPrimaria.split('-').map(Number)
    return [a || 2026, m || 1]
  }, [competenciaPrimaria])

  // Handlers do filtro de seleção múltipla de competências
  const handleToggleCompetencia = (chave: string) => {
    setCompetenciasSelecionadas((prev) => {
      if (prev.includes(chave)) {
        return prev.filter((c) => c !== chave)
      } else {
        // Mantém ordenado cronologicamente conforme mesesDisponiveis
        const novoSet = new Set([...prev, chave])
        return mesesDisponiveis.filter((m) => novoSet.has(m.chave)).map((m) => m.chave)
      }
    })
  }

  const handleSelecionarTodosMeses = () => {
    setCompetenciasSelecionadas(mesesDisponiveis.map((m) => m.chave))
  }

  const handleLimparTodosMeses = () => {
    setCompetenciasSelecionadas([])
  }

  // Resumo textual linear dos meses selecionados para cabeçalhos e rótulos
  const labelMesesSelecionados = useMemo(() => {
    if (competenciasSelecionadas.length === 0) return 'Nenhum mês selecionado'
    if (competenciasSelecionadas.length === mesesDisponiveis.length) {
      return `Todos (${mesesDisponiveis.length} meses)`
    }
    if (competenciasSelecionadas.length === 1) {
      const match = mesesDisponiveis.find((m) => m.chave === competenciasSelecionadas[0])
      return match ? `${match.label} (${match.chave})` : competenciasSelecionadas[0]
    }
    return `${competenciasSelecionadas.length} meses selecionados (${competenciasSelecionadas
      .map((c) => {
        const item = mesesDisponiveis.find((m) => m.chave === c)
        return item ? item.label : c
      })
      .join(', ')})`
  }, [competenciasSelecionadas, mesesDisponiveis])

  // Manter compatibilidade com referências a competenciaSelecionada
  const competenciaSelecionada = competenciaPrimaria

  // Dados mestres
  const [grupos, setGrupos] = useState<DespesaGrupo[]>([])
  const [descricoes, setDescricoes] = useState<DespesaDescricao[]>([])
  const [fornecedores, setFornecedores] = useState<DespesaFornecedor[]>([])
  const [lancamentos, setLancamentos] = useState<DespesaLancamento[]>([])
  const [parcelasAgenda, setParcelasAgenda] = useState<DespesaParcela[]>([])
  const [parcelasCaixaGrade, setParcelasCaixaGrade] = useState<ParcelaCaixaGradeItem[]>([])
  const [temAvisoFallbackGrade, setTemAvisoFallbackGrade] = useState<boolean>(false)
  const [qtdFallbackGrade, setQtdFallbackGrade] = useState<number>(0)
  const [carregandoAgenda, setCarregandoAgenda] = useState<boolean>(true)
  const [totaisFornecedorAberto, setTotaisFornecedorAberto] = useState<
    Map<string, { totalEmAberto: number; qtdParcelas: number }>
  >(new Map())
  const [resumoDrePorLoja, setResumoDrePorLoja] = useState<Map<string, CelulaDreIloGrade>>(
    new Map(),
  )
  const [totalConsolidadoDreGrade, setTotalConsolidadoDreGrade] = useState<CelulaDreIloGrade>({
    faturamento: 0,
    despesas: 0,
    cmv: 0,
    resultado: 0,
    temMargem: false,
  })
  const [carregandoDreCards, setCarregandoDreCards] = useState<boolean>(false)
  const [erroDreCards, setErroDreCards] = useState<string | null>(null)
  const [carregando, setCarregando] = useState<boolean>(true)

  // Filtros de busca na grade
  const [buscaTexto, setBuscaTexto] = useState<string>(() => {
    return filtrosIniciaisSalvos?.buscaTexto || ''
  })
  const [grupoFiltroId, setGrupoFiltroId] = useState<string>(() => {
    return filtrosIniciaisSalvos?.grupoFiltroId || 'todos'
  })

  // Efeito para sincronizar e gravar automaticamente no localStorage qualquer mudança nos filtros (Item 2)(a)
  useEffect(() => {
    try {
      const payload = {
        lojaSelecionadaId,
        filtroClassificacao,
        filtroPeriodicidade,
        filtroTipoExibicao,
        grupoFiltroId,
        buscaTexto,
        competenciasSelecionadas,
      }
      localStorage.setItem(filtroStorageKey, JSON.stringify(payload))
    } catch (e) {
      console.warn('Falha ao gravar filtros no localStorage:', e)
    }
  }, [
    lojaSelecionadaId,
    filtroClassificacao,
    filtroPeriodicidade,
    filtroTipoExibicao,
    grupoFiltroId,
    buscaTexto,
    competenciasSelecionadas,
    filtroStorageKey,
  ])

  // Ação explícita de "Limpar Filtros" — volta ao padrão de todos os filtros e apaga do localStorage (Item 2)(a)
  const handleLimparTodosFiltros = () => {
    try {
      localStorage.removeItem(filtroStorageKey)
    } catch (e) {
      console.warn('Falha ao limpar filtros do localStorage:', e)
    }
    setLojaSelecionadaId('todas')
    setFiltroClassificacao('todas')
    setFiltroPeriodicidade('todas')
    setFiltroTipoExibicao('todos')
    setGrupoFiltroId('todos')
    setBuscaTexto('')
    setCompetenciasSelecionadas(mesesDisponiveis.map((m) => m.chave))
    toast({
      title: 'Filtros redefinidos',
      description: 'Todos os filtros foram restaurados para o padrão.',
    })
  }

  // Modal Trocar Loja do Lançamento (ação linear disponível em edição/detalhe para todos os status)
  const [modalTrocarLojaOpen, setModalTrocarLojaOpen] = useState<boolean>(false)
  const [lancamentoParaTrocaLoja, setLancamentoParaTrocaLoja] = useState<DespesaLancamento | null>(
    null,
  )

  // Modal Excluir Lançamento (ação linear com confirmação obrigatória e sem badges)
  const [modalExcluirLancamentoOpen, setModalExcluirLancamentoOpen] = useState<boolean>(false)
  const [lancamentoParaExclusao, setLancamentoParaExclusao] = useState<DespesaLancamento | null>(
    null,
  )

  // Abertura com resolução do lançamento por id (a partir de parcelas pagas, vencidas, etc)
  const abrirTrocaLojaPorLancamentoId = async (lancamentoId: string) => {
    let lanc = lancamentos.find((l) => l.id === lancamentoId) || null
    if (!lanc) {
      lanc = await obterLancamentoDespesaPorId(lancamentoId)
    }
    if (!lanc) {
      toast({
        title: 'Lançamento não encontrado',
        description: 'Não foi possível carregar os dados do lançamento vinculado.',
        variant: 'destructive',
      })
      return
    }
    setLancamentoParaTrocaLoja(lanc)
    setModalTrocarLojaOpen(true)
  }

  const abrirExclusaoPorLancamentoId = async (lancamentoId: string) => {
    let lanc = lancamentos.find((l) => l.id === lancamentoId) || null
    if (!lanc) {
      lanc = await obterLancamentoDespesaPorId(lancamentoId)
    }
    if (!lanc) {
      toast({
        title: 'Lançamento não encontrado',
        description: 'Não foi possível carregar os dados do lançamento vinculado.',
        variant: 'destructive',
      })
      return
    }
    setLancamentoParaExclusao(lanc)
    setModalExcluirLancamentoOpen(true)
  }

  // Modal 1: Lançamento de Despesa (DRE) - com parcelamento e classificação
  const [modalLancDespesaOpen, setModalLancDespesaOpen] = useState<boolean>(false)
  const [lancDespesaEdicao, setLancDespesaEdicao] = useState<DespesaLancamento | null>(null)
  const [formDespLojaId, setFormDespLojaId] = useState<string>('')
  const [formDespData, setFormDespData] = useState<string>(new Date().toISOString().slice(0, 10))
  const [formDespClassificacao, setFormDespClassificacao] =
    useState<ClassificacaoDespesa>('Despesa')
  const [formDespGrupoId, setFormDespGrupoId] = useState<string>('')
  const [formDespDescricaoId, setFormDespDescricaoId] = useState<string>('')
  const [formDespValor, setFormDespValor] = useState<string>('')
  const [formDespObservacao, setFormDespObservacao] = useState<string>('')
  const [formDespMotivoAuditoria, setFormDespMotivoAuditoria] = useState<string>('')
  const [formDespQtdParcelas, setFormDespQtdParcelas] = useState<number>(1)
  const [formDespPrimeiroVenc, setFormDespPrimeiroVenc] = useState<string>(
    new Date().toISOString().slice(0, 10),
  )
  const [formDespPeriodicidade, setFormDespPeriodicidade] =
    useState<PeriodicidadeParcelamento>('mensal')
  const [formDespIntervaloDias, setFormDespIntervaloDias] = useState<number>(30)
  const [formDespParcelasPreview, setFormDespParcelasPreview] = useState<PreviewParcelaItem[]>([])
  const [salvandoDespesa, setSalvandoDespesa] = useState<boolean>(false)

  // Rateio entre Lojas (SOMENTE no modal de Despesa/DRE): lojas marcadas + valores por loja.
  // A loja do campo Loja é implícita (marcada e bloqueada no componente). Vazio = sem rateio.
  const [rateioLojas, setRateioLojas] = useState<RateioLojaItem[]>([])
  const [rateioIdEdicao, setRateioIdEdicao] = useState<string>('')
  const [carregandoRateioEdicao, setCarregandoRateioEdicao] = useState<boolean>(false)

  // Lojas elegíveis para o rateio: ativas, sem Retaguarda (RET)
  const lojasRateioElegiveis = useMemo(() => {
    return lojas.filter((l) => {
      const codigo = (l.codigo || '').trim().toUpperCase()
      return !(l as any).inativo && !codigo.includes('RET')
    })
  }, [lojas])

  // Modal 2: Lançamento de Fornecedor (CMV) - com opção de cadastrar fornecedor, parcelamento e classificação
  const [modalLancFornecedorOpen, setModalLancFornecedorOpen] = useState<boolean>(false)
  const [lancFornecedorEdicao, setLancFornecedorEdicao] = useState<DespesaLancamento | null>(null)
  const [formFornLancLojaId, setFormFornLancLojaId] = useState<string>('')
  const [formFornLancData, setFormFornLancData] = useState<string>(
    new Date().toISOString().slice(0, 10),
  )
  const [formFornLancClassificacao, setFormFornLancClassificacao] =
    useState<ClassificacaoDespesa>('CMV')
  const [formFornLancFornecedorId, setFormFornLancFornecedorId] = useState<string>('')
  const [formFornLancNomeLivre, setFormFornLancNomeLivre] = useState<string>('')
  const [formFornLancValor, setFormFornLancValor] = useState<string>('')
  const [formFornLancObservacao, setFormFornLancObservacao] = useState<string>('')
  const [formFornLancMotivoAuditoria, setFormFornLancMotivoAuditoria] = useState<string>('')
  const [formFornQtdParcelas, setFormFornQtdParcelas] = useState<number>(1)
  const [formFornPrimeiroVenc, setFormFornPrimeiroVenc] = useState<string>(
    new Date().toISOString().slice(0, 10),
  )
  const [formFornPeriodicidade, setFormFornPeriodicidade] =
    useState<PeriodicidadeParcelamento>('mensal')
  const [formFornIntervaloDias, setFormFornIntervaloDias] = useState<number>(30)
  const [formFornParcelasPreview, setFormFornParcelasPreview] = useState<PreviewParcelaItem[]>([])
  const [salvandoLancFornecedor, setSalvandoLancFornecedor] = useState<boolean>(false)

  // Sub-modal inline para cadastrar fornecedor rápido dentro do formulário de lançamento
  const [inlineNovoFornecedorOpen, setInlineNovoFornecedorOpen] = useState<boolean>(false)
  const [inlineFornNome, setInlineFornNome] = useState<string>('')
  const [inlineFornCnpj, setInlineFornCnpj] = useState<string>('')
  const [inlineFornContato, setInlineFornContato] = useState<string>('')
  const [salvandoInlineForn, setSalvandoInlineForn] = useState<boolean>(false)

  // Modal Histórico de Auditoria
  const [modalAuditoriaOpen, setModalAuditoriaOpen] = useState<boolean>(false)
  const [lancamentoAuditoria, setLancamentoAuditoria] = useState<DespesaLancamento | null>(null)

  // Modais CRUD Grupos
  const [modalGrupoOpen, setModalGrupoOpen] = useState<boolean>(false)
  const [grupoEdicao, setGrupoEdicao] = useState<DespesaGrupo | null>(null)
  const [formGrupoNome, setFormGrupoNome] = useState<string>('')
  const [formGrupoMarca, setFormGrupoMarca] = useState<MarcaDespesa>('Cacau Show')
  const [formGrupoObs, setFormGrupoObs] = useState<string>('')
  const [formGrupoExcluirDre, setFormGrupoExcluirDre] = useState<boolean>(false)

  // Modais CRUD Descrições
  const [modalDescricaoOpen, setModalDescricaoOpen] = useState<boolean>(false)
  const [descricaoEdicao, setDescricaoEdicao] = useState<DespesaDescricao | null>(null)
  const [formDescNome, setFormDescNome] = useState<string>('')
  const [formDescGrupoId, setFormDescGrupoId] = useState<string>('')
  const [formDescMarcas, setFormDescMarcas] = useState<string>('')
  const [formDescLojas, setFormDescLojas] = useState<string>('')
  const [formDescCodigos, setFormDescCodigos] = useState<string>('')
  const [formDescVariacoes, setFormDescVariacoes] = useState<string>('')

  // Modal de Importação de Planilha (1.DESPESAS E BOLETOS)
  const [modalImportarOpen, setModalImportarOpen] = useState<boolean>(false)

  // Filtro da Aba Fornecedores: "cmv" (somente com movimento de CMV) ou "todos" (exibe também despesa/outros)
  const [filtroAbaFornecedores, setFiltroAbaFornecedores] = useState<'cmv' | 'todos'>('cmv')

  // Modais CRUD Fornecedores
  const [modalFornecedorOpen, setModalFornecedorOpen] = useState<boolean>(false)
  const [fornecedorEdicao, setFornecedorEdicao] = useState<DespesaFornecedor | null>(null)
  const [formFornNome, setFormFornNome] = useState<string>('')
  const [formFornCnpj, setFormFornCnpj] = useState<string>('')
  const [formFornContato, setFormFornContato] = useState<string>('')
  const [formFornMarcas, setFormFornMarcas] = useState<string>('')
  const [formFornLojas, setFormFornLojas] = useState<string>('')
  const [formFornObservacoes, setFormFornObservacoes] = useState<string>('')
  const [formFornVariacoes, setFormFornVariacoes] = useState<string>('')
  const [salvandoFornecedor, setSalvandoFornecedor] = useState<boolean>(false)

  // 1. Carregar Lojas
  useEffect(() => {
    async function carregarLojas() {
      try {
        const res = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
        const ativas = res.filter((l) => l.codigo !== 'RET')
        setLojas(ativas)
        if (ativas.length > 0) {
          carregarDados(ativas)
        }
      } catch (err) {
        console.error('Erro ao carregar lojas:', err)
      }
    }
    carregarLojas()
  }, [])

  // Carregar Agenda de Vencimentos e Totais em Aberto de Fornecedores
  const carregarAgendaEFornecedoresAberto = async (parcelasPrecarregadas?: DespesaParcela[]) => {
    setCarregandoAgenda(true)
    try {
      const [parcs, totaisForn] = await Promise.all([
        listarParcelasDespesas(undefined, parcelasPrecarregadas),
        obterTotaisEmAbertoPorFornecedor(parcelasPrecarregadas),
      ])
      setParcelasAgenda(parcs)
      setTotaisFornecedorAberto(totaisForn)
    } catch (err) {
      console.error('Erro ao carregar agenda e totais de fornecedores:', err)
    } finally {
      setCarregandoAgenda(false)
    }
  }
  // Carregar parcelas para a grade em REGIME DE CAIXA (múltiplas competências selecionadas)
  const carregarParcelasCaixaDaGrade = async (parcelasPrecarregadas?: DespesaParcela[]) => {
    try {
      const resCaixa = await carregarParcelasCaixaMes(
        competenciasSelecionadas,
        undefined,
        parcelasPrecarregadas,
      )
      setParcelasCaixaGrade(resCaixa.parcelasCaixa)
      setTemAvisoFallbackGrade(resCaixa.temAvisoFallback)
      setQtdFallbackGrade(resCaixa.qtdFallback)
    } catch (err) {
      console.error('Erro ao carregar parcelas de caixa da grade:', err)
    }
  }

  // Versão de atualização da grade de fechamento mês × loja (ano inteiro)
  const [versaoGradeAno, setVersaoGradeAno] = useState<number>(0)

  // Carregar apuração de DRE/CMV/Faturamento/Resultado das competências filtradas para os cards
  const carregarResumoDreCards = async (
    lojasLista: Loja[],
    parcelasPrecarregadas?: DespesaParcela[],
  ) => {
    if (lojasLista.length === 0 || competenciasSelecionadas.length === 0) {
      setResumoDrePorLoja(new Map())
      setTotalConsolidadoDreGrade({
        faturamento: 0,
        despesas: 0,
        cmv: 0,
        resultado: 0,
        temMargem: false,
      })
      setErroDreCards(null)
      return
    }
    setCarregandoDreCards(true)
    setErroDreCards(null)
    try {
      const resDre = await carregarDadosDreCompetencias({
        competencias: competenciasSelecionadas,
        lojas: lojasLista,
        lojaId: lojaSelecionadaId,
        parcelasPrecarregadas,
      })
      setResumoDrePorLoja(resDre.mapaPorLojaId)
      setTotalConsolidadoDreGrade(resDre.totalConsolidado)
    } catch (err: any) {
      console.error('Erro ao carregar DRE consolidado para cards:', err)
      const compLabel = competenciasSelecionadas.join(', ')
      setErroDreCards(
        `Falha ao carregar faturamento de ${compLabel} — dados incompletos. Tente recarregar.`,
      )
    } finally {
      setCarregandoDreCards(false)
    }
  }

  // Recarrega APENAS a apuração DRE dos cards (Tentar de novo), reutilizando as parcelas
  // já carregadas no cliente — sem refetch completo da página.
  const tentarNovamenteDreCards = async () => {
    await carregarResumoDreCards(lojas, todasParcelasUmaVezRef.current)
  }

  // Parcelas completas da última carga bem-sucedida, para reuso no "Tentar de novo" dos cards
  const todasParcelasUmaVezRef = useRef<DespesaParcela[]>([])

  // 2. Carregar Cadastros Mestres e Lançamentos (múltiplas competências selecionadas)
  const carregarDados = async (lojasLista = lojas) => {
    setCarregando(true)
    try {
      const [grps, descs, forns, lancs, todasParcelas] = await Promise.all([
        listarDespesasGrupos(),
        listarDespesasDescricoes(),
        listarDespesasFornecedores(),
        listarLancamentosDespesas(competenciasSelecionadas),
        carregarTodasParcelasUmaVez(),
      ])
      // Ordenação alfabética pt-BR garantida na exibição/estado
      const grpsOrdenados = [...grps].sort((a, b) =>
        (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' }),
      )
      const descsOrdenadas = [...descs].sort((a, b) =>
        (a.descricao_padronizada || '').localeCompare(b.descricao_padronizada || '', 'pt-BR', {
          sensitivity: 'base',
        }),
      )
      const fornsOrdenados = [...forns].sort((a, b) =>
        (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR', {
          sensitivity: 'base',
        }),
      )
      setGrupos(grpsOrdenados)
      setDescricoes(descsOrdenadas)
      setFornecedores(fornsOrdenados)
      setLancamentos(lancs)
      todasParcelasUmaVezRef.current = todasParcelas || []
      await Promise.all([
        carregarAgendaEFornecedoresAberto(todasParcelas),
        carregarParcelasCaixaDaGrade(todasParcelas),
        carregarResumoDreCards(lojasLista, todasParcelas),
      ])
    } catch (err) {
      console.error('Erro ao carregar dados de despesas:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os cadastros de despesas.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }

  // Refetch completo somente quando as COMPETÊNCIAS mudam: trocar a loja no filtro apenas
  // refiltra em memória (lancamentosFiltrados e parcelasCaixaFiltradas já aplicam
  // lojaSelecionadaId), evitando nova rajada de requisições a cada troca de loja.
  useEffect(() => {
    if (lojas.length > 0) {
      carregarDados(lojas)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competenciasSelecionadas])

  // Recalculo automático de parcelas para DESPESA
  const recalcularParcelasDespesa = (
    qtd: number,
    valorStr: string,
    venc: string,
    per: PeriodicidadeParcelamento,
    dias?: number,
  ) => {
    const valorNum = normalizarValorPtBR(valorStr)
    const geradas = gerarParcelasAutomaticas({
      valorTotal: valorNum,
      qtdParcelas: qtd,
      dataPrimeiroVencimento: venc || new Date().toISOString().slice(0, 10),
      periodicidade: per,
      intervaloDias: dias || 30,
    })
    setFormDespParcelasPreview(geradas)
  }

  // Recalculo automático de parcelas para FORNECEDOR
  const recalcularParcelasFornecedor = (
    qtd: number,
    valorStr: string,
    venc: string,
    per: PeriodicidadeParcelamento,
    dias?: number,
  ) => {
    const valorNum = normalizarValorPtBR(valorStr)
    const geradas = gerarParcelasAutomaticas({
      valorTotal: valorNum,
      qtdParcelas: qtd,
      dataPrimeiroVencimento: venc || new Date().toISOString().slice(0, 10),
      periodicidade: per,
      intervaloDias: dias || 30,
    })
    setFormFornParcelasPreview(geradas)
  }

  // Baixa manual de parcela individual da Agenda de Pagamentos
  const handleMarcarParcelaComoPaga = async (parcela: DespesaParcela, dataPagamento: string) => {
    try {
      const parcelaAtualizada = await marcarParcelaComoPaga({
        parcelaId: parcela.id,
        dataPagamento,
        usuarioId: user?.id,
        usuarioNome: user?.name || user?.email || 'Usuário',
      })
      toast({
        title: 'Parcela liquidada',
        description: `Parcela ${parcela.identificador_parcela} de R$ ${parcela.valor.toFixed(2)} marcada como Paga em ${dataPagamento.split('-').reverse().join('/')}. Incluída automaticamente na Grade Dia a Dia.`,
      })

      try {
        const atualizadaCompleta: DespesaParcela = {
          ...parcela,
          ...parcelaAtualizada,
          expand: parcela.expand,
        }

        // 1. Atualização in-place na parcelasAgenda
        setParcelasAgenda((prev) =>
          prev.map((item) =>
            item.id === parcela.id ? { ...item, ...atualizadaCompleta, expand: item.expand } : item,
          ),
        )

        // 2. Atualização in-place na parcelasCaixaGrade
        const dataEfetiva = (atualizadaCompleta.data_pagamento || dataPagamento).slice(0, 10)
        const diaDoMes = parseInt(dataEfetiva.slice(8, 10), 10) || 1
        const lancExpand = atualizadaCompleta.expand?.lancamento_id
        const tipoFinal =
          atualizadaCompleta.tipo ||
          lancExpand?.tipo ||
          (atualizadaCompleta.fornecedor_id ? 'fornecedor' : 'despesa')
        const classFinal =
          atualizadaCompleta.classificacao ||
          lancExpand?.classificacao ||
          (tipoFinal === 'fornecedor' ? 'CMV' : 'Despesa')
        const fornNome =
          atualizadaCompleta.fornecedor_nome ||
          atualizadaCompleta.expand?.fornecedor_id?.nome_padronizado ||
          lancExpand?.fornecedor_nome ||
          lancExpand?.expand?.fornecedor_id?.nome_padronizado ||
          ''
        const descNome =
          atualizadaCompleta.descricao ||
          lancExpand?.observacao ||
          lancExpand?.expand?.descricao_id?.descricao_padronizada ||
          (classFinal === 'CMV' ? 'Compra / CMV' : 'Despesa')

        const itemCaixaNovo: ParcelaCaixaGradeItem = {
          id: atualizadaCompleta.id,
          lancamentoId: atualizadaCompleta.lancamento_id,
          lojaId: atualizadaCompleta.loja_id,
          tipo: tipoFinal,
          classificacao: classFinal,
          fornecedorNome: fornNome,
          descricao: descNome,
          valor: atualizadaCompleta.valor || 0,
          dataPosicionada: dataEfetiva,
          diaDoMes,
          usouFallbackVencimento: false,
          dataPagamento: atualizadaCompleta.data_pagamento,
          dataVencimento: atualizadaCompleta.data_vencimento,
          numeroParcela: atualizadaCompleta.numero_parcela,
          totalParcelas: atualizadaCompleta.total_parcelas,
          identificadorParcela:
            atualizadaCompleta.identificador_parcela ||
            `${atualizadaCompleta.numero_parcela}/${atualizadaCompleta.total_parcelas}`,
        }

        const caiNasCompetencias = competenciasSelecionadas.some((c) => dataEfetiva.startsWith(c))

        setParcelasCaixaGrade((prev) => {
          const index = prev.findIndex((p) => p.id === atualizadaCompleta.id)
          if (index >= 0) {
            if (caiNasCompetencias) {
              const copia = [...prev]
              copia[index] = itemCaixaNovo
              return copia
            } else {
              return prev.filter((p) => p.id !== atualizadaCompleta.id)
            }
          } else if (caiNasCompetencias) {
            return [...prev, itemCaixaNovo]
          }
          return prev
        })

        // 3. Abater localmente o saldo em aberto do fornecedor
        const fornId = atualizadaCompleta.fornecedor_id || lancExpand?.fornecedor_id
        if (fornId) {
          setTotaisFornecedorAberto((prev) => {
            const novoMapa = new Map(prev)
            const atual = novoMapa.get(fornId)
            if (atual) {
              novoMapa.set(fornId, {
                totalEmAberto: Math.max(0, atual.totalEmAberto - (atualizadaCompleta.valor || 0)),
                qtdParcelas: Math.max(0, atual.qtdParcelas - 1),
              })
            }
            return novoMapa
          })
        }
      } catch (errLocal) {
        console.warn(
          'Falha na atualização local de parcela, executando recarga de segurança:',
          errLocal,
        )
        invalidarCacheParcelasPagas()
        await Promise.all([carregarAgendaEFornecedoresAberto(), carregarParcelasCaixaDaGrade()])
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao liquidar parcela',
        description: err?.message || 'Falha ao gravar pagamento.',
        variant: 'destructive',
      })
    }
  }

  // (3) Pagamento em bloco da Agenda de Pagamentos (atualiza status Paga + data comum)
  const handleMarcarParcelasEmBloco = async (parcelaIds: string[], dataPagamento: string) => {
    try {
      const res = await marcarParcelasComoPagasEmBloco({
        parcelaIds,
        dataPagamento,
        usuarioId: user?.id,
        usuarioNome: user?.name || user?.email || 'Usuário',
      })
      if (res.sucesso) {
        toast({
          title: 'Pagamento em bloco concluído',
          description: `${res.total} parcela(s) marcada(s) como Paga(s) em ${dataPagamento.split('-').reverse().join('/')}. Totais do regime de caixa atualizados.`,
        })

        try {
          const mapaAtualizadas = new Map<string, DespesaParcela>()
          for (const at of res.atualizadas) {
            mapaAtualizadas.set(at.id, at)
          }

          // Monta lista mesclada com expand original preservado
          const listaAtualizadasComExpand: DespesaParcela[] = []
          setParcelasAgenda((prev) =>
            prev.map((item) => {
              const at = mapaAtualizadas.get(item.id)
              if (at) {
                const mesclada: DespesaParcela = { ...item, ...at, expand: item.expand }
                listaAtualizadasComExpand.push(mesclada)
                return mesclada
              }
              return item
            }),
          )

          // 2. Atualização in-place na parcelasCaixaGrade
          const novosItensCaixa: ParcelaCaixaGradeItem[] = []
          const mapaNovosItens = new Map<string, ParcelaCaixaGradeItem>()
          const dataEfetivaPadrao = dataPagamento.slice(0, 10)

          for (const at of listaAtualizadasComExpand) {
            const dataEfetiva = (at.data_pagamento || dataEfetivaPadrao).slice(0, 10)
            const cai = competenciasSelecionadas.some((c) => dataEfetiva.startsWith(c))
            if (cai) {
              const diaDoMes = parseInt(dataEfetiva.slice(8, 10), 10) || 1
              const lancExpand = at.expand?.lancamento_id
              const tipoFinal =
                at.tipo || lancExpand?.tipo || (at.fornecedor_id ? 'fornecedor' : 'despesa')
              const classFinal =
                at.classificacao ||
                lancExpand?.classificacao ||
                (tipoFinal === 'fornecedor' ? 'CMV' : 'Despesa')
              const fornNome =
                at.fornecedor_nome ||
                at.expand?.fornecedor_id?.nome_padronizado ||
                lancExpand?.fornecedor_nome ||
                lancExpand?.expand?.fornecedor_id?.nome_padronizado ||
                ''
              const descNome =
                at.descricao ||
                lancExpand?.observacao ||
                lancExpand?.expand?.descricao_id?.descricao_padronizada ||
                (classFinal === 'CMV' ? 'Compra / CMV' : 'Despesa')

              const itemCaixa: ParcelaCaixaGradeItem = {
                id: at.id,
                lancamentoId: at.lancamento_id,
                lojaId: at.loja_id,
                tipo: tipoFinal,
                classificacao: classFinal,
                fornecedorNome: fornNome,
                descricao: descNome,
                valor: at.valor || 0,
                dataPosicionada: dataEfetiva,
                diaDoMes,
                usouFallbackVencimento: false,
                dataPagamento: at.data_pagamento,
                dataVencimento: at.data_vencimento,
                numeroParcela: at.numero_parcela,
                totalParcelas: at.total_parcelas,
                identificadorParcela:
                  at.identificador_parcela || `${at.numero_parcela}/${at.total_parcelas}`,
              }
              mapaNovosItens.set(at.id, itemCaixa)
              novosItensCaixa.push(itemCaixa)
            }
          }

          setParcelasCaixaGrade((prev) => {
            const idsAfetados = new Set(mapaAtualizadas.keys())
            const restantes = prev.filter((p) => {
              if (!idsAfetados.has(p.id)) return true
              // Se foi afetado mas não cai nas competências selecionadas, remove
              return mapaNovosItens.has(p.id)
            })
            // Substitui os existentes com os novos itens mapeados
            const substituidos = restantes.map((p) => mapaNovosItens.get(p.id) || p)
            // Adiciona os que não estavam previamente na grade
            const idsJaNaGrade = new Set(substituidos.map((p) => p.id))
            for (const novo of novosItensCaixa) {
              if (!idsJaNaGrade.has(novo.id)) {
                substituidos.push(novo)
                idsJaNaGrade.add(novo.id)
              }
            }
            return substituidos
          })

          // 3. Abate localmente os saldos em aberto dos fornecedores
          setTotaisFornecedorAberto((prev) => {
            const novoMapa = new Map(prev)
            for (const at of listaAtualizadasComExpand) {
              const fornId = at.fornecedor_id || at.expand?.lancamento_id?.fornecedor_id
              if (fornId) {
                const atual = novoMapa.get(fornId)
                if (atual) {
                  novoMapa.set(fornId, {
                    totalEmAberto: Math.max(0, atual.totalEmAberto - (at.valor || 0)),
                    qtdParcelas: Math.max(0, atual.qtdParcelas - 1),
                  })
                }
              }
            }
            return novoMapa
          })
        } catch (errLocal) {
          console.warn(
            'Falha na atualização local de parcelas em bloco, executando recarga de segurança:',
            errLocal,
          )
          invalidarCacheParcelasPagas()
          await Promise.all([carregarAgendaEFornecedoresAberto(), carregarParcelasCaixaDaGrade()])
        }
      } else {
        toast({
          title: 'Erro no pagamento em bloco',
          description: 'Nenhuma parcela pôde ser atualizada.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro no pagamento em bloco',
        description: err?.message || 'Falha ao liquidar parcelas em lote.',
        variant: 'destructive',
      })
    }
  }

  // Helper para verificar se um lançamento é de fornecedor (CMV)
  const isLancamentoFornecedor = (lanc: DespesaLancamento) => {
    return (
      lanc.tipo === 'fornecedor' ||
      (!lanc.tipo &&
        (Boolean(lanc.fornecedor_id) || Boolean(lanc.fornecedor_nome)) &&
        !lanc.grupo_id)
    )
  }

  // Determina a classificação efetiva de um lançamento (CMV ou Despesa)
  const getClassificacaoLancamento = (lanc: DespesaLancamento): ClassificacaoDespesa => {
    if (lanc.classificacao) return lanc.classificacao
    return isLancamentoFornecedor(lanc) ? 'CMV' : 'Despesa'
  }

  // Situação do lançamento derivada das parcelas da agenda (coleção despesas_parcelas já
  // carregada em parcelasAgenda, vinculadas por lancamento_id). Recalculada em memo sempre
  // que uma baixa (individual ou em bloco) atualiza parcelasAgenda em-place, de modo que a
  // listagem detalhada reflita o pagamento imediatamente, sem recarregar a página.
  // Regras: todas as parcelas Paga → 'Pago'; nenhuma paga → 'A pagar'; parcial → 'Parcial (n/m pagas)';
  // lançamento sem parcela vinculada → 'A pagar'.
  const situacaoLancamentos = useMemo(() => {
    const mapa = new Map<
      string,
      { texto: string; ordenacao: number; pagas: number; total: number }
    >()
    for (const p of parcelasAgenda) {
      if (!p.lancamento_id) continue
      const atual = mapa.get(p.lancamento_id) || { texto: '', ordenacao: 0, pagas: 0, total: 0 }
      atual.total += 1
      if (p.status === 'Paga') atual.pagas += 1
      mapa.set(p.lancamento_id, atual)
    }
    const resultado = new Map<
      string,
      { texto: string; ordenacao: number; pagas: number; total: number }
    >()
    for (const [lancamentoId, cont] of mapa) {
      let texto: string
      let ordenacao: number
      if (cont.total > 0 && cont.pagas === cont.total) {
        texto = 'Pago'
        ordenacao = 0
      } else if (cont.pagas > 0) {
        texto = `Parcial (${cont.pagas}/${cont.total} pagas)`
        ordenacao = 1
      } else {
        texto = 'A pagar'
        ordenacao = 2
      }
      resultado.set(lancamentoId, { texto, ordenacao, pagas: cont.pagas, total: cont.total })
    }
    return resultado
  }, [parcelasAgenda])

  // Mapa lancamento_id → conjunto de competências (YYYY-MM) em que o lançamento tem parcela
  // PENDENTE (status diferente de 'Paga') vencendo, derivado de parcelasAgenda. Usado pelo
  // filtro de competências da Listagem Detalhada para incluir também os lançamentos cujas
  // parcelas a pagar vencem nas competências selecionadas, mesmo que a data do lançamento
  // pertença a outra competência (ex.: boleto importado em 2026-01 com parcela de 2026-12).
  const parcelasPendentesPorLancamento = useMemo(() => {
    const mapa = new Map<string, Set<string>>()
    for (const p of parcelasAgenda) {
      if (!p.lancamento_id || p.status === 'Paga') continue
      const comp = (p.data_vencimento || '').slice(0, 7)
      if (!comp) continue
      let conjunto = mapa.get(p.lancamento_id)
      if (!conjunto) {
        conjunto = new Set<string>()
        mapa.set(p.lancamento_id, conjunto)
      }
      conjunto.add(comp)
    }
    return mapa
  }, [parcelasAgenda])

  // Mapa lancamento_id → lista de parcelas PAGAS posicionadas no regime de caixa da grade
  // (parcelasCaixaGrade), derivado de carregarParcelasCaixaMes: parcela 'Paga' posicionada na
  // data da baixa (data_pagamento, com fallback para vencimento). Usado pela condição (c) do
  // filtro de competências da Listagem Detalhada, para alinhá-la ao Regime de Caixa da grade:
  // um lançamento entra também quando tem parcela paga dentro de alguma competência selecionada,
  // mesmo que a data/competência do lançamento seja de outro mês (ex.: pago em 01/07/26 com
  // competência jan/26). Guarda também a competência de caixa (YYYY-MM da data posicionada) e a
  // data da baixa para a etiqueta "comp. MM/AA, pago DD/MM/AA".
  const parcelasCaixaPorLancamento = useMemo(() => {
    const mapa = new Map<string, Array<{ compCaixa: string; dataBaixa: string }>>()
    for (const p of parcelasCaixaGrade) {
      if (!p.lancamentoId) continue
      const compCaixa = (p.dataPosicionada || p.dataPagamento || '').slice(0, 7)
      if (!compCaixa) continue
      const lista = mapa.get(p.lancamentoId)
      const entrada = { compCaixa, dataBaixa: p.dataPagamento || p.dataPosicionada || '' }
      if (lista) {
        lista.push(entrada)
      } else {
        mapa.set(p.lancamentoId, [entrada])
      }
    }
    return mapa
  }, [parcelasCaixaGrade])

  const getSituacaoLancamento = (lancamentoId: string) => {
    // Sem parcela vinculada → 'A pagar'
    return (
      situacaoLancamentos.get(lancamentoId) || {
        texto: 'A pagar',
        ordenacao: 2,
        pagas: 0,
        total: 0,
      }
    )
  }

  const corTextoSituacao = (ordenacao: number) => {
    return ordenacao === 0 ? 'text-emerald-700' : 'text-rose-700'
  }

  // Lista de fornecedores filtrados para exibição na Aba Fornecedores
  // Regra: listar somente fornecedores com movimento de CMV, com alternância "CMV / Todos" para exibir também os de despesa.
  const fornecedoresExibicaoAba = useMemo(() => {
    if (filtroAbaFornecedores === 'todos') {
      return fornecedores
    }

    // Coleta IDs e nomes normalizados de fornecedores que possuem lançamentos de CMV ou parcelas de CMV
    const setFornIdsComCmv = new Set<string>()
    const setFornNomesComCmv = new Set<string>()

    for (const l of lancamentos) {
      const ehForn = isLancamentoFornecedor(l)
      const classif = l.classificacao || (ehForn ? 'CMV' : 'Despesa')
      if (classif === 'CMV') {
        if (l.fornecedor_id) setFornIdsComCmv.add(l.fornecedor_id)
        const nm = (l.fornecedor_nome || l.expand?.fornecedor_id?.nome_padronizado || '')
          .trim()
          .toLowerCase()
        if (nm) setFornNomesComCmv.add(nm)
      }
    }

    for (const p of parcelasCaixaGrade) {
      if (p.classificacao === 'CMV') {
        const nm = (p.fornecedorNome || '').trim().toLowerCase()
        if (nm) setFornNomesComCmv.add(nm)
      }
    }

    for (const p of parcelasAgenda) {
      if (p.classificacao === 'CMV') {
        if (p.fornecedor_id) setFornIdsComCmv.add(p.fornecedor_id)
        const nm = (p.fornecedor_nome || '').trim().toLowerCase()
        if (nm) setFornNomesComCmv.add(nm)
      }
    }

    return fornecedores.filter((f) => {
      if (setFornIdsComCmv.has(f.id)) return true
      const fNomeNorm = (f.nome_padronizado || '').trim().toLowerCase()
      if (setFornNomesComCmv.has(fNomeNorm)) return true
      // Também verifica se tem saldo em aberto positivo de fornecedor
      const aberto = totaisFornecedorAberto.get(f.id)
      if (aberto && aberto.totalEmAberto > 0) return true
      return false
    })
  }, [
    fornecedores,
    filtroAbaFornecedores,
    lancamentos,
    parcelasCaixaGrade,
    parcelasAgenda,
    totaisFornecedorAberto,
  ])

  // Lojas selecionadas para formulários
  const lojaDespObj = useMemo(() => {
    return lojas.find((l) => l.id === formDespLojaId) || null
  }, [lojas, formDespLojaId])

  const lojaFornLancObj = useMemo(() => {
    return lojas.find((l) => l.id === formFornLancLojaId) || null
  }, [lojas, formFornLancLojaId])

  // Grupos válidos para a loja selecionada no formulário de despesa (ordenados alfabeticamente pt-BR)
  const gruposValidosParaLojaDesp = useMemo(() => {
    const base = !lojaDespObj
      ? grupos
      : grupos.filter((g) => {
          const marcaLoja = identificarMarcaLoja(lojaDespObj)
          return g.marca === marcaLoja || g.marca === 'Todas'
        })
    return [...base].sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' }),
    )
  }, [grupos, lojaDespObj])

  // Descrições válidas para a loja e grupo selecionados no formulário de despesa (ordenadas alfabeticamente pt-BR)
  const descricoesValidasParaLojaDesp = useMemo(() => {
    let filtradas = !lojaDespObj ? descricoes : filtrarItensParaLoja(descricoes, lojaDespObj)
    if (formDespGrupoId) {
      const grpObj = grupos.find((g) => g.id === formDespGrupoId)
      const nomeGrupoNorm = grpObj?.nome ? normalizarTexto(grpObj.nome) : ''
      filtradas = filtradas.filter((d) => {
        if (d.grupo_id === formDespGrupoId) return true
        if (grpObj && d.grupos_nomes) {
          const gns = normalizarArrayStrings(d.grupos_nomes)
          return gns.some((gn) => {
            const gnNorm = normalizarTexto(gn)
            return (
              gnNorm === nomeGrupoNorm ||
              (nomeGrupoNorm === 'consumo' && gnNorm.includes('consumo')) ||
              (nomeGrupoNorm === 'taxas e tarifas' && gnNorm.includes('taxa')) ||
              (nomeGrupoNorm === 'diversos' && gnNorm.includes('divers'))
            )
          })
        }
        return false
      })
    }
    return [...filtradas].sort((a, b) =>
      (a.descricao_padronizada || '').localeCompare(b.descricao_padronizada || '', 'pt-BR', {
        sensitivity: 'base',
      }),
    )
  }, [descricoes, lojaDespObj, formDespGrupoId, grupos])

  // Fornecedores válidos para a loja selecionada no formulário de lançamento de fornecedor (ordenados alfabeticamente pt-BR)
  const fornecedoresValidosParaLoja = useMemo(() => {
    const base = !lojaFornLancObj
      ? fornecedores
      : filtrarItensParaLoja(fornecedores, lojaFornLancObj)
    return [...base].sort((a, b) =>
      (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR', {
        sensitivity: 'base',
      }),
    )
  }, [fornecedores, lojaFornLancObj])

  // Digitação livre SOMENTE quando a loja não tem NENHUM fornecedor pré-cadastrado válido
  // (regra antiga de força Havaianas removida: com cadastro válido, o select aparece)
  const permiteDigitacaoLivreFornecedor = useMemo(() => {
    if (!lojaFornLancObj) return false
    return fornecedoresValidosParaLoja.length === 0
  }, [lojaFornLancObj, fornecedoresValidosParaLoja])

  // Ordenação da listagem detalhada de lançamentos
  type ColunaOrdenacaoLancamentos =
    | 'data'
    | 'classificacao'
    | 'fluxo'
    | 'loja'
    | 'grupo_fornecedor'
    | 'descricao'
    | 'valor'
    | 'parcelamento'
    | 'situacao'

  const [ordenacaoLancamentos, setOrdenacaoLancamentos] = useState<{
    key: ColunaOrdenacaoLancamentos
    dir: 'asc' | 'desc'
  }>({
    key: 'data',
    dir: 'desc',
  })

  const alternarOrdenacaoLancamentos = (key: ColunaOrdenacaoLancamentos) => {
    setOrdenacaoLancamentos((prev) => {
      if (prev.key === key) {
        return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      }
      return { key, dir: 'asc' }
    })
  }

  // Exportação XLSX da listagem detalhada de despesas/CMV (respeitando filtros e ordenação, sem Auditoria)
  const handleExportarXlsx = () => {
    if (!lancamentosFiltrados || lancamentosFiltrados.length === 0) {
      toast({
        title: 'Nenhum lançamento',
        description: 'Não há lançamentos para exportar com os filtros atuais.',
      })
      return
    }

    const linhasExportacao = lancamentosFiltrados.map((lanc) => {
      const ehForn = isLancamentoFornecedor(lanc)
      const classif = getClassificacaoLancamento(lanc)
      const lojaObj = lanc.expand?.loja_id
      const grupoObj = lanc.expand?.grupo_id
      const descObj = lanc.expand?.descricao_id
      const rawFornNome = lanc.fornecedor_nome || lanc.expand?.fornecedor_id?.nome_padronizado
      const fornNome = rawFornNome ? capitalizarTitulo(rawFornNome) : ''
      const rawGrupoNome = grupoObj?.nome
      const grupoNome = rawGrupoNome ? capitalizarTitulo(rawGrupoNome) : ''
      const rawDescNome = descObj?.descricao_padronizada
      const descNome = rawDescNome ? capitalizarTitulo(rawDescNome) : ''
      const dataFormatada = formatarDataBR(lanc.data || lanc.created?.slice(0, 10))
      // Regime de Caixa (condição c): quando o lançamento entra pela parcela paga posicionada
      // na baixa, a coluna Data (Dia) leva a data da baixa e a coluna Situação registra a
      // competência real + data do pagamento (ex.: "Paga — comp. jan/26, pago 01/07/26").
      const dataLancXlsx = lanc.data || lanc.created?.slice(0, 10) || ''
      const entradasCaixa = (parcelasCaixaPorLancamento.get(lanc.id) || []).filter((pc) =>
        competenciasSelecionadas.includes(pc.compCaixa),
      )
      const lancTemCompSelecionada = competenciasSelecionadas.some((c) =>
        dataLancXlsx.startsWith(c),
      )
      const veioPeloCaixa = entradasCaixa.length > 0 && !lancTemCompSelecionada
      const etiquetaCaixa = veioPeloCaixa
        ? entradasCaixa
            .map(
              (pc) =>
                `comp. ${formatarCompetenciaBR(pc.compCaixa)}${pc.dataBaixa ? `, pago ${formatarDataBR(pc.dataBaixa)}` : ''}`,
            )
            .join(' · ')
        : ''
      const dataOrdenacao = veioPeloCaixa
        ? entradasCaixa[0].dataBaixa || lanc.data || lanc.created?.slice(0, 10) || ''
        : lanc.data || lanc.created?.slice(0, 10) || ''
      const perTexto = condicaoPagamentoTexto(lanc, parcelasAgendaPorLancamento.get(lanc.id))

      return {
        'Data (Dia)': formatarDataBR(dataOrdenacao),
        Classificação: classif,
        Fluxo: ehForn ? 'Fornecedor' : 'Despesa',
        Loja: lojaObj?.codigo || '',
        'Grupo / Fornecedor': ehForn ? fornNome : grupoNome,
        'Descrição / Detalhe': ehForn ? lanc.observacao || 'Pagamento de Fornecedor' : descNome,
        Observação: lanc.observacao || '',
        'Valor (R$)': Number(lanc.valor || 0),
        Parcelamento: perTexto,
        Situação: etiquetaCaixa
          ? `${getSituacaoLancamento(lanc.id).texto} — ${etiquetaCaixa}`
          : getSituacaoLancamento(lanc.id).texto,
      }
    })

    const ws = XLSX.utils.json_to_sheet(linhasExportacao)

    // Formatar coluna 'Valor (R$)' com formato monetário nativo
    const colValorIndex = 7 // Coluna H (índice 7)
    for (let r = 1; r <= linhasExportacao.length; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colValorIndex })
      const cell = ws[cellRef]
      if (cell && typeof cell.v === 'number') {
        cell.z = 'R$ #,##0.00'
      }
    }

    // Largura automática das colunas
    ws['!cols'] = [
      { wch: 14 }, // Data (Dia)
      { wch: 16 }, // Classificação
      { wch: 14 }, // Fluxo
      { wch: 10 }, // Loja
      { wch: 32 }, // Grupo / Fornecedor
      { wch: 40 }, // Descrição / Detalhe
      { wch: 35 }, // Observação
      { wch: 16 }, // Valor (R$)
      { wch: 22 }, // Parcelamento
      { wch: 24 }, // Situação
    ]

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Lancamentos_Despesas_CMV')

    const lojaIdent =
      lojaSelecionadaId === 'todas'
        ? 'Todas_Lojas'
        : (lojas.find((l) => l.id === lojaSelecionadaId)?.codigo || 'Loja').replace(
            /[^a-zA-Z0-9]/g,
            '_',
          )

    const compIdent =
      competenciasSelecionadas.length === 1
        ? competenciasSelecionadas[0]
        : competenciasSelecionadas.length > 1
          ? `${competenciasSelecionadas[0]}_a_${competenciasSelecionadas[competenciasSelecionadas.length - 1]}`
          : 'Sem_Periodo'

    const nomeArquivo = `Despesas_CMV_${lojaIdent}_${compIdent}.xlsx`
    XLSX.writeFile(wb, nomeArquivo)

    toast({
      title: 'Exportação concluída',
      description: `Arquivo ${nomeArquivo} gerado com ${linhasExportacao.length} lançamento(s).`,
    })
  }

  // Lançamentos "extras" da listagem em regime de caixa: ids presentes na
  // parcelasCaixaGrade (parcelas pagas posicionadas na data da baixa dentro das competências
  // selecionadas) cujo lançamento NÃO veio na carga por competência
  // (listarLancamentosDespesas filtra no banco por competencia). Buscados por id e
  // mesclados em lancamentosExibidos para a listagem detalhada fechar idêntica à grade.
  const lancamentosExtrasCaixa = useMemo(() => {
    const faltandoIds: string[] = []
    const presentes = new Set(lancamentos.map((l) => l.id))
    for (const p of parcelasCaixaGrade) {
      if (
        p.lancamentoId &&
        !presentes.has(p.lancamentoId) &&
        !faltandoIds.includes(p.lancamentoId)
      ) {
        faltandoIds.push(p.lancamentoId)
      }
    }
    return faltandoIds
  }, [lancamentos, parcelasCaixaGrade])

  const [lancamentosExtraCarregados, setLancamentosExtraCarregados] = useState<DespesaLancamento[]>(
    [],
  )

  useEffect(() => {
    if (lancamentosExtrasCaixa.length === 0) {
      setLancamentosExtraCarregados((prev) => (prev.length === 0 ? prev : []))
      return
    }
    let cancelado = false
    Promise.all(lancamentosExtrasCaixa.map((id) => obterLancPorIdBase(id).catch(() => null))).then(
      (resultados) => {
        if (cancelado) return
        const validos = resultados.filter((r): r is DespesaLancamento => Boolean(r))
        setLancamentosExtraCarregados(validos)
      },
    )
    return () => {
      cancelado = true
    }
  }, [lancamentosExtrasCaixa])

  const lancamentosExibidos = useMemo(() => {
    if (lancamentosExtraCarregados.length === 0) return lancamentos
    const presentes = new Set(lancamentos.map((l) => l.id))
    const extras = lancamentosExtraCarregados.filter((l) => !presentes.has(l.id))
    return extras.length === 0 ? lancamentos : [...lancamentos, ...extras]
  }, [lancamentos, lancamentosExtraCarregados])

  // Parcelas reais (agenda completa já carregada) indexadas por lançamento — fonte da
  // verdade da condição de pagamento, mesmo com cabeçalho com qtd_parcelas zerado.
  const parcelasAgendaPorLancamento = useMemo(() => {
    const mapa = new Map<string, DespesaParcela[]>()
    for (const p of parcelasAgenda) {
      const lid = p.lancamento_id
      if (!lid) continue
      const lista = mapa.get(lid)
      if (lista) lista.push(p)
      else mapa.set(lid, [p])
    }
    return mapa
  }, [parcelasAgenda])

  // Lançamentos filtrados na tabela da grade
  const lancamentosFiltrados = useMemo(() => {
    const filtrados = lancamentosExibidos.filter((lanc) => {
      const ehForn = isLancamentoFornecedor(lanc)
      const classif = getClassificacaoLancamento(lanc)

      // Filtro por Loja Selecionada
      if (lojaSelecionadaId !== 'todas' && lanc.loja_id !== lojaSelecionadaId) {
        return false
      }

      // Filtro por Competências Selecionadas — passa se (a) a data do lançamento pertence a
      // alguma competência selecionada OU (b) o lançamento tem parcela pendente (status
      // diferente de 'Paga', da agenda já carregada em parcelasAgenda) cuja data de
      // vencimento caia em alguma competência selecionada OU (c) o lançamento tem parcela
      // PAGA posicionada no Regime de Caixa da grade (parcelasCaixaGrade, pela data da baixa)
      // dentro de alguma competência selecionada na MESMA loja do filtro — é o caso da baixa
      // efetuada no mês com competência anterior (ex.: pago em 01/07/26, competência jan/26).
      // Com (c), a listagem detalhada fecha idêntica à Grade Dia a Dia / resumo (Regime de
      // Caixa); a etiqueta "comp. MM/AA, pago DD/MM/AA" é montada na renderização e no XLSX.
      if (competenciasSelecionadas.length > 0) {
        const dataLanc = lanc.data || lanc.created?.slice(0, 10) || ''
        const pertenceAAlgumaCompetencia = competenciasSelecionadas.some((comp) =>
          dataLanc.startsWith(comp),
        )
        if (!pertenceAAlgumaCompetencia) {
          const competenciasPendentes = parcelasPendentesPorLancamento.get(lanc.id)
          const temParcelaPendenteNaCompetencia = competenciasSelecionadas.some((comp) =>
            competenciasPendentes?.has(comp),
          )
          if (!temParcelaPendenteNaCompetencia) {
            const parcelasCaixa = parcelasCaixaPorLancamento.get(lanc.id)
            const temParcelaPagaNaCompetenciaCaixa = (parcelasCaixa || []).some((pc) =>
              competenciasSelecionadas.includes(pc.compCaixa),
            )
            if (!temParcelaPagaNaCompetenciaCaixa) {
              return false
            }
          }
        }
      }

      // Filtro de Classificação (CMV × Despesa)
      if (filtroClassificacao !== 'todas' && classif !== filtroClassificacao) {
        return false
      }

      // Filtro de Periodicidade (Item C) — qtd derivada das parcelas reais (agenda)
      if (filtroPeriodicidade !== 'todas') {
        const qtdParc = qtdParcelasReais(lanc, parcelasAgendaPorLancamento.get(lanc.id))
        const per = (lanc.periodicidade || '').toLowerCase()
        const interv = lanc.intervalo_dias

        if (filtroPeriodicidade === 'a_vista' && qtdParc > 1) {
          return false
        }
        if (filtroPeriodicidade === 'parcelado' && qtdParc <= 1) {
          return false
        }
        if (filtroPeriodicidade === 'mensal' && per !== 'mensal') {
          return false
        }
        if (filtroPeriodicidade === 'quinzenal' && per !== 'quinzenal' && interv !== 15) {
          return false
        }
        if (filtroPeriodicidade === 'semanal' && per !== 'semanal' && interv !== 7) {
          return false
        }
        if (filtroPeriodicidade === 'intervalo_dias' && per !== 'personalizado_dias' && !interv) {
          return false
        }
      }

      // Filtro legado
      if (filtroTipoExibicao === 'despesas' && ehForn) return false
      if (filtroTipoExibicao === 'fornecedores' && !ehForn) return false

      if (grupoFiltroId !== 'todos' && lanc.grupo_id !== grupoFiltroId) {
        return false
      }
      if (buscaTexto.trim()) {
        const termo = buscaTexto.toLowerCase()
        const descNome = lanc.expand?.descricao_id?.descricao_padronizada?.toLowerCase() || ''
        const fornNome = (
          lanc.fornecedor_nome ||
          lanc.expand?.fornecedor_id?.nome_padronizado ||
          ''
        ).toLowerCase()
        const obs = (lanc.observacao || '').toLowerCase()
        const lojaNome = (lanc.expand?.loja_id?.nome || '').toLowerCase()
        const lojaCod = (lanc.expand?.loja_id?.codigo || '').toLowerCase()
        const dataLanc = (lanc.data || lanc.created?.slice(0, 10) || '').toLowerCase()
        const tipoStr = ehForn ? 'fornecedor cmv' : 'despesa dre'
        const classStr = classif.toLowerCase()
        if (
          !descNome.includes(termo) &&
          !fornNome.includes(termo) &&
          !obs.includes(termo) &&
          !lojaNome.includes(termo) &&
          !lojaCod.includes(termo) &&
          !dataLanc.includes(termo) &&
          !tipoStr.includes(termo) &&
          !classStr.includes(termo)
        ) {
          return false
        }
      }
      return true
    })

    // Ordenação do resultado filtrado
    const { key, dir } = ordenacaoLancamentos
    const mult = dir === 'asc' ? 1 : -1

    return filtrados.sort((a, b) => {
      if (key === 'data') {
        // Regime de Caixa (condição c): quando o lançamento só entra pela parcela paga
        // posicionada na data da baixa em competência selecionada (data/competência do
        // lançamento fora da seleção), ordena pela data da baixa; caso contrário, pela
        // data do lançamento (competência).
        const caixaA = (parcelasCaixaPorLancamento.get(a.id) || []).find((pc) =>
          competenciasSelecionadas.includes(pc.compCaixa),
        )
        const caixaB = (parcelasCaixaPorLancamento.get(b.id) || []).find((pc) =>
          competenciasSelecionadas.includes(pc.compCaixa),
        )
        const compA = a.data || a.created?.slice(0, 10) || ''
        const compB = b.data || b.created?.slice(0, 10) || ''
        const aTemComp = competenciasSelecionadas.some((c) => compA.startsWith(c))
        const bTemComp = competenciasSelecionadas.some((c) => compB.startsWith(c))
        const dataA = aTemComp ? compA : caixaA?.dataBaixa || compA
        const dataB = bTemComp ? compB : caixaB?.dataBaixa || compB
        return dataA.localeCompare(dataB) * mult
      }
      if (key === 'classificacao') {
        const ca = getClassificacaoLancamento(a)
        const cb = getClassificacaoLancamento(b)
        return ca.localeCompare(cb) * mult
      }
      if (key === 'fluxo') {
        const fa = isLancamentoFornecedor(a) ? 'Fornecedor' : 'Despesa'
        const fb = isLancamentoFornecedor(b) ? 'Fornecedor' : 'Despesa'
        return fa.localeCompare(fb) * mult
      }
      if (key === 'loja') {
        const la = a.expand?.loja_id?.codigo || ''
        const lb = b.expand?.loja_id?.codigo || ''
        return la.localeCompare(lb) * mult
      }
      if (key === 'grupo_fornecedor') {
        const ehFornA = isLancamentoFornecedor(a)
        const ehFornB = isLancamentoFornecedor(b)
        const na =
          (ehFornA
            ? a.fornecedor_nome || a.expand?.fornecedor_id?.nome_padronizado
            : a.expand?.grupo_id?.nome) || ''
        const nb =
          (ehFornB
            ? b.fornecedor_nome || b.expand?.fornecedor_id?.nome_padronizado
            : b.expand?.grupo_id?.nome) || ''
        return na.localeCompare(nb) * mult
      }
      if (key === 'descricao') {
        const ehFornA = isLancamentoFornecedor(a)
        const ehFornB = isLancamentoFornecedor(b)
        const da =
          (ehFornA
            ? a.observacao || 'Pagamento de Fornecedor'
            : a.expand?.descricao_id?.descricao_padronizada) || ''
        const db =
          (ehFornB
            ? b.observacao || 'Pagamento de Fornecedor'
            : b.expand?.descricao_id?.descricao_padronizada) || ''
        return da.localeCompare(db) * mult
      }
      if (key === 'valor') {
        const va = a.valor || 0
        const vb = b.valor || 0
        return (va - vb) * mult
      }
      if (key === 'parcelamento') {
        const pa = qtdParcelasReais(a, parcelasAgendaPorLancamento.get(a.id))
        const pb = qtdParcelasReais(b, parcelasAgendaPorLancamento.get(b.id))
        return (pa - pb) * mult
      }
      if (key === 'situacao') {
        const sa = getSituacaoLancamento(a.id)
        const sb = getSituacaoLancamento(b.id)
        return (sa.ordenacao - sb.ordenacao) * mult
      }
      return 0
    })
  }, [
    lancamentosExibidos,
    lojaSelecionadaId,
    competenciasSelecionadas,
    grupoFiltroId,
    buscaTexto,
    filtroTipoExibicao,
    filtroClassificacao,
    filtroPeriodicidade,
    ordenacaoLancamentos,
    situacaoLancamentos,
    parcelasPendentesPorLancamento,
    parcelasCaixaPorLancamento,
  ])
  // Somatório dos lançamentos filtrados
  const somatorioLancamentosFiltrados = useMemo(() => {
    let totGeral = 0
    let totDesp = 0
    let totForn = 0
    let qtdDesp = 0
    let qtdForn = 0

    for (const lanc of lancamentosFiltrados) {
      const val = Number(lanc.valor || 0)
      totGeral += val
      if (isLancamentoFornecedor(lanc)) {
        totForn += val
        qtdForn += 1
      } else {
        totDesp += val
        qtdDesp += 1
      }
    }

    return {
      totGeral,
      totDesp,
      totForn,
      qtdGeral: lancamentosFiltrados.length,
      qtdDesp,
      qtdForn,
    }
  }, [lancamentosFiltrados])

  // Resumo por Loja consolidado (mantendo DESPESAS = DRE e FORNECEDORES = CMV em seções separadas)
  const resumoPorLoja = useMemo(() => {
    const mapa = new Map<
      string,
      {
        loja: Loja
        totalGeral: number
        totalDespesas: number
        totalFornecedores: number
        qtdDespesas: number
        qtdFornecedores: number
      }
    >()
    for (const l of lojas) {
      mapa.set(l.id, {
        loja: l,
        totalGeral: 0,
        totalDespesas: 0,
        totalFornecedores: 0,
        qtdDespesas: 0,
        qtdFornecedores: 0,
      })
    }
    for (const lanc of lancamentos) {
      if (mapa.has(lanc.loja_id)) {
        const item = mapa.get(lanc.loja_id)!
        const val = lanc.valor || 0
        item.totalGeral += val
        if (isLancamentoFornecedor(lanc)) {
          item.totalFornecedores += val
          item.qtdFornecedores += 1
        } else {
          item.totalDespesas += val
          item.qtdDespesas += 1
        }
      }
    }
    return Array.from(mapa.values())
  }, [lojas, lancamentos])

  // Cache de IDs de grupos marcados como excluir_dre para separação no card Resumo de Caixa por Loja
  const setGruposExcluirDre = useMemo(() => {
    const setIds = new Set<string>()
    for (const g of grupos) {
      if (g.excluir_dre) {
        setIds.add(g.id)
      }
    }
    return setIds
  }, [grupos])

  // Parcelas de caixa filtradas pelos controles ativos (loja, tipo/classificação, grupo, busca)
  const parcelasCaixaFiltradas = useMemo(() => {
    return parcelasCaixaGrade.filter((p) => {
      // 1. Filtro de Loja
      if (lojaSelecionadaId !== 'todas' && p.lojaId !== lojaSelecionadaId) {
        return false
      }

      // 2. Filtro de Classificação (CMV vs Despesa)
      const classif: ClassificacaoDespesa = p.classificacao === 'CMV' ? 'CMV' : 'Despesa'
      if (filtroClassificacao !== 'todas' && classif !== filtroClassificacao) {
        return false
      }

      // 3. Filtro legado Tipo Exibição (despesas vs fornecedores)
      const ehForn = p.tipo === 'fornecedor' || classif === 'CMV'
      if (filtroTipoExibicao === 'despesas' && ehForn) return false
      if (filtroTipoExibicao === 'fornecedores' && !ehForn) return false

      // 4. Filtro de Grupo
      if (grupoFiltroId !== 'todos' && p.grupoId !== grupoFiltroId) {
        return false
      }

      // 5. Busca textual
      if (buscaTexto.trim()) {
        const termo = buscaTexto.toLowerCase()
        const lojaObj = p.lojaId ? lojas.find((l) => l.id === p.lojaId) : undefined
        const lojaNome = (lojaObj?.nome || '').toLowerCase()
        const lojaCod = (lojaObj?.codigo || '').toLowerCase()
        const descNome = (p.descricao || '').toLowerCase()
        const fornNome = (p.fornecedorNome || '').toLowerCase()
        const dataP = (p.dataPosicionada || p.dataPagamento || p.dataVencimento || '').toLowerCase()
        const tipoStr = ehForn ? 'fornecedor cmv' : 'despesa dre'
        const classStr = classif.toLowerCase()

        if (
          !descNome.includes(termo) &&
          !fornNome.includes(termo) &&
          !lojaNome.includes(termo) &&
          !lojaCod.includes(termo) &&
          !dataP.includes(termo) &&
          !tipoStr.includes(termo) &&
          !classStr.includes(termo)
        ) {
          return false
        }
      }

      return true
    })
  }, [
    parcelasCaixaGrade,
    lojaSelecionadaId,
    filtroClassificacao,
    filtroTipoExibicao,
    grupoFiltroId,
    buscaTexto,
    lojas,
  ])

  // Agregação de parcelas pagas de caixa por loja (respeitando filtros ativos)
  const parcelasCaixaPorLoja = useMemo(() => {
    const mapa = new Map<string, { despesas: number; cmv: number; foraDre: number }>()
    for (const p of parcelasCaixaFiltradas) {
      if (!p.lojaId) continue
      if (!mapa.has(p.lojaId)) {
        mapa.set(p.lojaId, { despesas: 0, cmv: 0, foraDre: 0 })
      }
      const item = mapa.get(p.lojaId)!
      const val = p.valor || 0
      if (p.classificacao === 'CMV') {
        item.cmv += val
      } else {
        const estaForaDre = Boolean(p.grupoId && setGruposExcluirDre.has(p.grupoId))
        if (estaForaDre) {
          item.foraDre += val
        } else {
          // Alinhamento Desp: exclui parcelas cujo lançamento seja tipo='fornecedor' (boletos ficam só no caixa/grade dia a dia)
          if (p.tipo !== 'fornecedor') {
            item.despesas += val
          }
        }
      }
    }
    return mapa
  }, [parcelasCaixaFiltradas, setGruposExcluirDre])

  // Total Fora do DRE das lojas filtradas no período
  const totalForaDreConsolidado = useMemo(() => {
    let tot = 0
    for (const val of parcelasCaixaPorLoja.values()) {
      tot += val.foraDre
    }
    return tot
  }, [parcelasCaixaPorLoja])

  // Totais consolidados de todas as lojas
  const totaisConsolidadosLojas = useMemo(() => {
    let totDesp = 0
    let totForn = 0
    let qtdDesp = 0
    let qtdForn = 0
    for (const r of resumoPorLoja) {
      totDesp += r.totalDespesas
      totForn += r.totalFornecedores
      qtdDesp += r.qtdDespesas
      qtdForn += r.qtdFornecedores
    }
    return {
      despesas: totDesp,
      fornecedores: totForn,
      geral: totDesp + totForn,
      qtdDespesas: qtdDesp,
      qtdFornecedores: qtdForn,
      qtdGeral: qtdDesp + qtdForn,
    }
  }, [resumoPorLoja])

  // Resumo dia a dia na GRADE: REGIME DE CAIXA (ITEM A)
  // Só despesas/parcelas PAGAS entram na grade, posicionadas na DATA DA BAIXA, respeitando os filtros ativos.
  // Quando 1 mês está selecionado: gera todos os dias 1..N daquele mês.
  // Quando múltiplos meses (ou todos) estão selecionados: gera os dias com movimentação (ou as datas dos meses).
  const resumoDiaADia = useMemo(() => {
    interface ResumoDiaItem {
      chave: string
      diaLabel: string
      dataIso: string
      totalDespesas: number
      totalFornecedores: number
      totalDia: number
      qtdDespesas: number
      qtdFornecedores: number
      qtdTotal: number
      qtdFallback: number
    }

    const mapa = new Map<string, ResumoDiaItem>()

    if (competenciasSelecionadas.length === 1) {
      // 1 mês: gera 1..diasNoMes
      const [anoComp, mesComp] = competenciasSelecionadas[0].split('-').map(Number)
      const maxDias = new Date(anoComp, mesComp, 0).getDate()
      for (let d = 1; d <= maxDias; d++) {
        const dataIso = `${anoComp}-${String(mesComp).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        mapa.set(dataIso, {
          chave: dataIso,
          diaLabel: `Dia ${String(d).padStart(2, '0')} (${String(d).padStart(2, '0')}/${String(mesComp).padStart(2, '0')}/${anoComp})`,
          dataIso,
          totalDespesas: 0,
          totalFornecedores: 0,
          totalDia: 0,
          qtdDespesas: 0,
          qtdFornecedores: 0,
          qtdTotal: 0,
          qtdFallback: 0,
        })
      }
    }

    // Aloca cada parcela paga filtrada na sua data efetiva de pagamento (ou fallback)
    for (const p of parcelasCaixaFiltradas) {
      const dataIso = p.dataPosicionada || ''
      if (!dataIso) continue

      if (!mapa.has(dataIso)) {
        const [a, m, d] = dataIso.split('-')
        mapa.set(dataIso, {
          chave: dataIso,
          diaLabel: `${d}/${m}/${a}`,
          dataIso,
          totalDespesas: 0,
          totalFornecedores: 0,
          totalDia: 0,
          qtdDespesas: 0,
          qtdFornecedores: 0,
          qtdTotal: 0,
          qtdFallback: 0,
        })
      }

      const itemDia = mapa.get(dataIso)!
      const val = p.valor || 0
      itemDia.totalDia += val
      itemDia.qtdTotal += 1

      if (p.usouFallbackVencimento) {
        itemDia.qtdFallback += 1
      }

      if (p.classificacao === 'CMV') {
        itemDia.totalFornecedores += val
        itemDia.qtdFornecedores += 1
      } else {
        itemDia.totalDespesas += val
        itemDia.qtdDespesas += 1
      }
    }

    // Ordena cronologicamente por dataIso
    const lista = Array.from(mapa.values())
    lista.sort((a, b) => a.dataIso.localeCompare(b.dataIso))
    return lista
  }, [parcelasCaixaFiltradas, competenciasSelecionadas])

  const totaisDiaADia = useMemo(() => {
    let sumDespesas = 0
    let sumFornecedores = 0
    let sumGeral = 0
    let sumQtdDesp = 0
    let sumQtdForn = 0
    let sumQtdTotal = 0
    for (const d of resumoDiaADia) {
      sumDespesas += d.totalDespesas
      sumFornecedores += d.totalFornecedores
      sumGeral += d.totalDia
      sumQtdDesp += d.qtdDespesas
      sumQtdForn += d.qtdFornecedores
      sumQtdTotal += d.qtdTotal
    }
    return {
      despesas: sumDespesas,
      fornecedores: sumFornecedores,
      geral: sumGeral,
      qtdDespesas: sumQtdDesp,
      qtdFornecedores: sumQtdForn,
      qtdTotal: sumQtdTotal,
    }
  }, [resumoDiaADia])

  // Fallback: se a agenda de parcelas ainda não estiver carregada (ou falhou) no momento
  // da abertura do lápis, busca as parcelas do lançamento pontualmente por lancamento_id.
  const [parcelasEdicaoFetch, setParcelasEdicaoFetch] = useState<Record<string, DespesaParcela[]>>(
    {},
  )
  const garantirParcelasEdicao = (lanc: DespesaLancamento) => {
    if (!lanc?.id) return
    if (parcelasAgendaPorLancamento.has(lanc.id) || parcelasEdicaoFetch[lanc.id]) return
    listarParcelasPorLancamento(lanc.id)
      .then((parcs) => setParcelasEdicaoFetch((prev) => ({ ...prev, [lanc.id]: parcs || [] })))
      .catch((err) => console.warn('Erro ao carregar parcelas do lançamento (edição):', err))
  }
  const parcelasEdicaoLanc = lancDespesaEdicao || lancFornecedorEdicao
  const parcelasEdicaoLista = useMemo(() => {
    if (!parcelasEdicaoLanc) return []
    return (
      parcelasAgendaPorLancamento.get(parcelasEdicaoLanc.id) ||
      parcelasEdicaoFetch[parcelasEdicaoLanc.id] ||
      []
    )
  }, [parcelasEdicaoLanc, parcelasAgendaPorLancamento, parcelasEdicaoFetch])

  // Helper reutilizado pelos dois modais: lista ordenada das parcelas do lançamento em edição
  const parcelasEdicaoModalAtual = parcelasEdicaoLista || []

  // Edição da DATA DE PAGAMENTO de parcela Paga (autorização explícita do usuário:
  // só a data muda — valor e status são imutáveis). Atualiza os estados locais em
  // in-place e recarrega a Grade Dia a Dia, que reposiciona a parcela no novo dia.
  const handleAlterarDataPagamentoParcela = async (parcelaId: string, novaData: string) => {
    try {
      const parcelaAtualizada = await alterarDataPagamentoParcela(
        parcelaId,
        novaData,
        user?.id,
        user?.name || user?.email || 'Usuário',
      )

      // 1. Atualiza in-place nos estados da agenda e do cache de edição
      setParcelasAgenda((prev) =>
        prev.map((item) =>
          item.id === parcelaAtualizada.id
            ? { ...item, ...parcelaAtualizada, expand: item.expand }
            : item,
        ),
      )
      setParcelasEdicaoFetch((prev) => {
        const lancId = parcelaAtualizada.lancamento_id
        const lista = prev[lancId]
        if (!lista) return prev
        return {
          ...prev,
          [lancId]: lista.map((item) =>
            item.id === parcelaAtualizada.id
              ? { ...item, ...parcelaAtualizada, expand: item.expand }
              : item,
          ),
        }
      })

      // 2. Atualiza in-place a Grade Dia a Dia (Regime de Caixa) e reposiciona a linha
      const dataEfetiva = (parcelaAtualizada.data_pagamento || novaData).slice(0, 10)
      setParcelasCaixaGrade((prev) =>
        prev.map((item) => {
          if (item.id !== parcelaAtualizada.id) return item
          const cai = competenciasSelecionadas.some((c) => dataEfetiva.startsWith(c))
          if (!cai) return item // fora das competências filtradas: recarga abaixo remove
          const diaDoMes = parseInt(dataEfetiva.slice(8, 10), 10) || 1
          return { ...item, dataPosicionada: dataEfetiva, diaDoMes, dataPagamento: dataEfetiva }
        }),
      )

      // 3. Recarga de segurança: reposiciona/remarca a parcela e o lançamento pai na grade
      invalidarCacheParcelasPagas()
      await Promise.all([
        carregarAgendaEFornecedoresAberto(),
        carregarParcelasCaixaDaGrade(),
      ]).catch((errRecarga) => {
        console.warn('Aviso ao recarregar dados após alterar data de pagamento:', errRecarga)
      })

      toast({
        title: 'Data de pagamento alterada',
        description: `Parcela ${parcelaAtualizada.numero_parcela}/${parcelaAtualizada.total_parcelas || 1} reposicionada para ${dataEfetiva.split('-').reverse().join('/')} na Grade Dia a Dia. Valor e status preservados.`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar data de pagamento',
        description: err?.message || 'Falha ao gravar a nova data.',
        variant: 'destructive',
      })
      throw err
    }
  }

  // Abertura do Modal "+ Despesa" (sem campo de fornecedor, com parcelamento até 6x e classificação)
  const abrirNovoLancamentoDespesa = () => {
    setLancDespesaEdicao(null)
    const lojaInicialId =
      lojaSelecionadaId !== 'todas' ? lojaSelecionadaId : lojas.length > 0 ? lojas[0].id : ''
    setFormDespLojaId(lojaInicialId)
    const hojeIso = new Date().toISOString().slice(0, 10)
    const mesFiltrado =
      competenciasSelecionadas.length > 0 ? competenciasSelecionadas[0] : competenciaSelecionada
    const dataInicial = hojeIso.startsWith(mesFiltrado) ? hojeIso : `${mesFiltrado}-01`
    setFormDespData(dataInicial)
    setFormDespPrimeiroVenc(dataInicial)
    setFormDespClassificacao('Despesa')
    setFormDespGrupoId('')
    setFormDespDescricaoId('')
    setFormDespValor('')
    setFormDespObservacao('')
    setFormDespMotivoAuditoria('')
    setFormDespQtdParcelas(1)
    setFormDespPeriodicidade('mensal')
    setFormDespIntervaloDias(30)
    setFormDespParcelasPreview([])
    setRateioLojas([])
    setRateioIdEdicao('')
    setModalLancDespesaOpen(true)
  }

  // Abertura do Modal "+ Fornecedor" (pagamento de fornecedor, alimentando CMV, com parcelamento até 6x e classificação)
  const abrirNovoLancamentoFornecedor = () => {
    setLancFornecedorEdicao(null)
    const lojaInicialId =
      lojaSelecionadaId !== 'todas' ? lojaSelecionadaId : lojas.length > 0 ? lojas[0].id : ''
    setFormFornLancLojaId(lojaInicialId)
    const hojeIso = new Date().toISOString().slice(0, 10)
    const mesFiltrado =
      competenciasSelecionadas.length > 0 ? competenciasSelecionadas[0] : competenciaSelecionada
    const dataInicial = hojeIso.startsWith(mesFiltrado) ? hojeIso : `${mesFiltrado}-01`
    setFormFornLancData(dataInicial)
    setFormFornPrimeiroVenc(dataInicial)
    setFormFornLancClassificacao('CMV')
    setFormFornLancFornecedorId('')
    setFormFornLancNomeLivre('')
    setFormFornLancValor('')
    setFormFornLancObservacao('')
    setFormFornLancMotivoAuditoria('')
    setFormFornQtdParcelas(1)
    setFormFornPeriodicidade('mensal')
    setFormFornIntervaloDias(30)
    setFormFornParcelasPreview([])
    setModalLancFornecedorOpen(true)
  }

  // Abertura do Modal "+ Cadastro de Despesas"
  const abrirCadastroDespesas = () => {
    setAbaAtiva('grupos')
    setGrupoEdicao(null)
    setFormGrupoNome('')
    setFormGrupoMarca('Cacau Show')
    setFormGrupoObs('')
    setModalGrupoOpen(true)
  }

  // Abertura do Modal "+ Cadastro de Fornecedor"
  const abrirCadastroFornecedor = () => {
    setFornecedorEdicao(null)
    setFormFornNome('')
    setFormFornCnpj('')
    setFormFornContato('')
    setFormFornMarcas('')
    setFormFornLojas('')
    setFormFornObservacoes('')
    setFormFornVariacoes('')
    setModalFornecedorOpen(true)
  }

  // Abrir edição do lançamento (direcionando para o modal correto)
  const abrirEdicaoLancamento = (lanc: DespesaLancamento) => {
    const ehForn = isLancamentoFornecedor(lanc)
    const classif = lanc.classificacao || (ehForn ? 'CMV' : 'Despesa')
    if (ehForn) {
      setLancFornecedorEdicao(lanc)
      setFormFornLancLojaId(lanc.loja_id)
      setFormFornLancData(lanc.data || lanc.created?.slice(0, 10) || `${competenciaSelecionada}-01`)
      setFormFornLancClassificacao(classif)
      setFormFornLancFornecedorId(lanc.fornecedor_id || '')
      setFormFornLancNomeLivre(lanc.fornecedor_id ? '' : lanc.fornecedor_nome || '')
      setFormFornLancValor(lanc.valor ? String(lanc.valor) : '')
      setFormFornLancObservacao(lanc.observacao || '')
      setFormFornLancMotivoAuditoria('')
      garantirParcelasEdicao(lanc)
      setModalLancFornecedorOpen(true)
    } else {
      setLancDespesaEdicao(lanc)
      setFormDespLojaId(lanc.loja_id)
      setFormDespData(lanc.data || lanc.created?.slice(0, 10) || `${competenciaSelecionada}-01`)
      setFormDespClassificacao(classif)
      setFormDespGrupoId(lanc.grupo_id || '')
      setFormDespDescricaoId(lanc.descricao_id || '')
      setFormDespValor(lanc.valor ? String(lanc.valor) : '')
      setFormDespObservacao(lanc.observacao || '')
      setFormDespMotivoAuditoria('')
      garantirParcelasEdicao(lanc)
      // Rateio: carrega o lote inteiro (irmãos com mesmo rateio_id) para pré-marcar as lojas
      // com os valores já distribuídos. O lançamento editado é a loja principal do rateio.
      const rid = (lanc.rateio_id || '').trim()
      setRateioIdEdicao(rid)
      setRateioLojas([])
      if (rid) {
        setCarregandoRateioEdicao(true)
        listarLancamentosPorRateioId(rid)
          .then((lote) => {
            setRateioLojas(
              lote
                .filter((l) => l.id !== lanc.id)
                .map((l) => ({ loja_id: l.loja_id, valor: l.valor || 0 })),
            )
          })
          .catch(() => setRateioLojas([]))
          .finally(() => setCarregandoRateioEdicao(false))
      }
      setModalLancDespesaOpen(true)
    }
  }

  // Salvar Lançamento de Despesa (DRE)
  const handleSalvarLancamentoDespesa = async () => {
    if (!formDespLojaId || !formDespGrupoId || !formDespDescricaoId) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Selecione a loja, o grupo e a descrição da despesa.',
        variant: 'destructive',
      })
      return
    }

    if (!formDespData || !/^\d{4}-\d{2}-\d{2}$/.test(formDespData)) {
      toast({
        title: 'Data obrigatória',
        description: 'Informe a data do lançamento (dia/mês/ano).',
        variant: 'destructive',
      })
      return
    }

    const valorNum = normalizarValorPtBR(formDespValor)
    if (isNaN(valorNum) || valorNum <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor maior que zero.',
        variant: 'destructive',
      })
      return
    }

    if (lancDespesaEdicao && !formDespMotivoAuditoria.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description: 'Para editar um lançamento existente, informe o motivo para a auditoria.',
        variant: 'destructive',
      })
      return
    }

    // RATEIO: validação de soma antes de qualquer gravação
    const lojasRateioMarcadas = rateioLojas.filter(
      (i) => (i.valor || 0) > 0 && i.loja_id !== formDespLojaId,
    )
    const rateioAtivo = lojasRateioMarcadas.length > 0
    const somaRateioMarcadas = Math.round(
      lojasRateioMarcadas.reduce((acc, i) => acc + (i.valor || 0), 0) * 100,
    )
    const valorPrincipalRateio = Math.round(valorNum * 100 - somaRateioMarcadas)
    if (rateioAtivo && valorPrincipalRateio < 0) {
      toast({
        title: 'Rateio inválido',
        description: `A soma dos valores das lojas do rateio (${(somaRateioMarcadas / 100).toFixed(2)}) é maior que o Valor Total (${valorNum.toFixed(2)}). Ajuste os valores antes de salvar.`,
        variant: 'destructive',
      })
      return
    }
    if (
      rateioAtivo &&
      Math.abs(somaRateioMarcadas + valorPrincipalRateio - Math.round(valorNum * 100)) > 0
    ) {
      toast({
        title: 'Rateio inválido',
        description:
          'A soma dos valores das lojas do rateio deve ser igual ao Valor Total da despesa.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoDespesa(true)
    try {
      const dataCompetencia = formDespData.slice(0, 7)
      const [anoData, mesData] = dataCompetencia.split('-').map(Number)

      // Atualiza o estado local com um lançamento salvo do rateio (novo ou editado)
      const processarSalvoRateio = (lancSalvo: DespesaLancamento, lojaId: string) => {
        const lojaObj = lojas.find((l) => l.id === lojaId)
        const grupoObj = grupos.find((g) => g.id === formDespGrupoId)
        const descObj = descricoes.find((d) => d.id === formDespDescricaoId)
        const salvoComExpand: DespesaLancamento = {
          ...lancSalvo,
          expand: {
            loja_id: lojaObj,
            grupo_id: grupoObj,
            descricao_id: descObj,
          },
        }
        setLancamentos((prev) => {
          if (lancDespesaEdicao?.id && lancSalvo.id === lancDespesaEdicao.id) {
            return prev.map((item) => (item.id === salvoComExpand.id ? salvoComExpand : item))
          }
          return [salvoComExpand, ...prev]
        })
        const parcelasRetorno = (lancSalvo as any).parcelasGeradas as DespesaParcela[] | undefined
        if (parcelasRetorno && parcelasRetorno.length > 0) {
          const enriquecidas = parcelasRetorno.map((p) => ({
            ...p,
            expand: {
              lancamento_id: salvoComExpand,
              loja_id: lojaObj,
            },
          }))
          setParcelasAgenda((prev) => {
            const mapaNovas = new Map(enriquecidas.map((p) => [p.id, p]))
            const atualizadas = prev.map((item) =>
              mapaNovas.has(item.id) ? { ...item, ...mapaNovas.get(item.id)! } : item,
            )
            const idsJaExistentes = new Set(prev.map((item) => item.id))
            const verdadeiramenteNovas = enriquecidas.filter((p) => !idsJaExistentes.has(p.id))
            return [...verdadeiramenteNovas, ...atualizadas]
          })
        }
      }

      // RATEIO ATIVO: gera um rateio_id (novo ou herdado da edição) e salva UM lançamento por loja
      if (rateioAtivo) {
        const rateioId = rateioIdEdicao || `rateio_${Date.now()}`
        const lojaObjPrincipal = lojas.find((l) => l.id === formDespLojaId)
        const rotuloLojaPrincipal = lojaObjPrincipal ? lojaObjPrincipal.codigo : formDespLojaId

        // Edição de lote existente: exclui irmãos antigos antes de regravar (o próprio é atualizado)
        if (lancDespesaEdicao?.id && rateioIdEdicao) {
          const loteAnterior = await listarLancamentosPorRateioId(rateioIdEdicao)
          for (const irmao of loteAnterior) {
            if (irmao.id === lancDespesaEdicao.id) continue
            await excluirLancamentoDespesa(
              irmao.id,
              user?.id,
              user?.name || user?.email || 'Usuário',
              'Regravação do lote de rateio na edição do lançamento',
            )
          }
        }

        // Base de parcelas do rateio: preview customizado ou gerado automático a partir do valor TOTAL
        const parcelasBaseRateio =
          formDespParcelasPreview.length > 0
            ? formDespParcelasPreview
            : gerarParcelasAutomaticas({
                valorTotal: valorNum,
                qtdParcelas: formDespQtdParcelas,
                dataPrimeiroVencimento: formDespData,
                periodicidade: formDespPeriodicidade,
                intervaloDias: formDespIntervaloDias || 30,
              })
        // Parcelas do lançamento principal escaladas para o valor rateado da loja principal
        const parcelasPrincipalRateio = escalarParcelasParaValorRateado(
          parcelasBaseRateio,
          valorPrincipalRateio / 100,
        )

        // Lançamento principal = a loja do campo Loja
        const salvo = await salvarLancamentoDespesa({
          id: lancDespesaEdicao?.id,
          tipo: 'despesa',
          classificacao: formDespClassificacao,
          loja_id: formDespLojaId,
          data: formDespData,
          competencia: dataCompetencia,
          grupo_id: formDespGrupoId,
          descricao_id: formDespDescricaoId,
          fornecedor_id: undefined,
          fornecedor_nome: undefined,
          valor: valorPrincipalRateio / 100,
          observacao: `Rateio — original lançado na Loja ${rotuloLojaPrincipal}`,
          qtd_parcelas: formDespQtdParcelas,
          periodicidade: formDespPeriodicidade,
          intervalo_dias: formDespIntervaloDias,
          parcelas_customizadas: parcelasPrincipalRateio,
          usuario_id: user?.id,
          usuario_nome: user?.name || user?.email || 'Usuário',
          motivo_auditoria: formDespMotivoAuditoria,
          rateio_id: rateioId,
        })
        await processarSalvoRateio(salvo, formDespLojaId)

        // Irmãos: um lançamento por loja marcada, mesmos dados base, valor do rateio.
        // As parcelas de cada loja devem somar o VALOR RATEADO da loja (mesmo do cabeçalho),
        // nunca o total do lançamento original — senão a agenda e os totais em aberto inflam.
        for (const item of lojasRateioMarcadas) {
          const salvoIrmao = await salvarLancamentoDespesa({
            tipo: 'despesa',
            classificacao: formDespClassificacao,
            loja_id: item.loja_id,
            data: formDespData,
            competencia: dataCompetencia,
            grupo_id: formDespGrupoId,
            descricao_id: formDespDescricaoId,
            fornecedor_id: undefined,
            fornecedor_nome: undefined,
            valor: item.valor,
            observacao: `Rateio — original lançado na Loja ${rotuloLojaPrincipal}`,
            qtd_parcelas: formDespQtdParcelas,
            periodicidade: formDespPeriodicidade,
            intervalo_dias: formDespIntervaloDias,
            parcelas_customizadas: escalarParcelasParaValorRateado(parcelasBaseRateio, item.valor),
            usuario_id: user?.id,
            usuario_nome: user?.name || user?.email || 'Usuário',
            rateio_id: rateioId,
          })
          await processarSalvoRateio(salvoIrmao, item.loja_id)
        }

        // Incrementa versão da grade mês × loja e garante competência visível
        setVersaoGradeAno((v) => v + 1)
        setCompetenciasSelecionadas((prev) => {
          if (!prev.includes(dataCompetencia)) {
            return [...prev, dataCompetencia].sort()
          }
          return prev
        })

        toast({
          title: lancDespesaEdicao ? 'Lote de rateio atualizado' : 'Despesa lançada com rateio',
          description: `Rateio da Loja ${rotuloLojaPrincipal} salvo em ${lojasRateioMarcadas.length + 1} lojas (competência ${dataCompetencia}).`,
        })

        setModalLancDespesaOpen(false)
        return
      }

      // Sem rateio: comportamento igual a hoje (1 lançamento único)
      const salvo = await salvarLancamentoDespesa({
        id: lancDespesaEdicao?.id,
        tipo: 'despesa',
        classificacao: formDespClassificacao,
        loja_id: formDespLojaId,
        data: formDespData,
        competencia: dataCompetencia,
        grupo_id: formDespGrupoId,
        descricao_id: formDespDescricaoId,
        fornecedor_id: undefined,
        fornecedor_nome: undefined,
        valor: valorNum,
        observacao: formDespObservacao,
        qtd_parcelas: formDespQtdParcelas,
        periodicidade: formDespPeriodicidade,
        intervalo_dias: formDespIntervaloDias,
        parcelas_customizadas:
          formDespParcelasPreview.length > 0 ? formDespParcelasPreview : undefined,
        usuario_id: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        motivo_auditoria: formDespMotivoAuditoria,
      })

      // Enriquecer expand localmente para manter exibição imediata e correta
      const lojaObj = lojas.find((l) => l.id === formDespLojaId)
      const grupoObj = grupos.find((g) => g.id === formDespGrupoId)
      const descObj = descricoes.find((d) => d.id === formDespDescricaoId)

      const salvoComExpand: DespesaLancamento = {
        ...salvo,
        expand: {
          loja_id: lojaObj,
          grupo_id: grupoObj,
          descricao_id: descObj,
        },
      }

      // Atualiza estado local de lançamentos sem recarregar tudo do zero
      setLancamentos((prev) => {
        if (lancDespesaEdicao?.id) {
          return prev.map((item) => (item.id === salvo.id ? salvoComExpand : item))
        }
        return [salvoComExpand, ...prev]
      })

      // Atualiza parcelas filhas na agenda e no regime de caixa da grade
      const parcelasRetorno = (salvo as any).parcelasGeradas as DespesaParcela[] | undefined
      if (parcelasRetorno && parcelasRetorno.length > 0) {
        const enriquecidas = parcelasRetorno.map((p) => ({
          ...p,
          expand: {
            lancamento_id: salvoComExpand,
            loja_id: lojaObj,
          },
        }))

        // Na edição, substitui as parcelas existentes ou adiciona se novas
        setParcelasAgenda((prev) => {
          const mapaNovas = new Map(enriquecidas.map((p) => [p.id, p]))
          const idsNovas = new Set(mapaNovas.keys())
          const atualizadas = prev.map((item) =>
            idsNovas.has(item.id) ? { ...item, ...mapaNovas.get(item.id) } : item,
          )
          const idsJaExistentes = new Set(prev.map((item) => item.id))
          const verdadeiramenteNovas = enriquecidas.filter((p) => !idsJaExistentes.has(p.id))
          return [...verdadeiramenteNovas, ...atualizadas]
        })
      }

      // Incrementa versão da grade mês × loja para invalidar cache da Grade Mensal
      setVersaoGradeAno((v) => v + 1)

      // Se a competência do lançamento não estiver selecionada, adiciona-a à seleção para o usuário vê-lo
      setCompetenciasSelecionadas((prev) => {
        if (!prev.includes(dataCompetencia)) {
          return [...prev, dataCompetencia].sort()
        }
        return prev
      })

      // Se for edição (com ou sem rateio), recarrega agenda e caixa da grade para garantir que qualquer
      // movimentação de vencimentos/datas e propagação de atribuição (incl. aba Pagos) reflita de imediato nas abas
      if (lancDespesaEdicao?.id) {
        invalidarCacheParcelasPagas()
        Promise.all([
          carregarAgendaEFornecedoresAberto(),
          carregarParcelasCaixaDaGrade(),
          carregarResumoDreCards(lojas),
        ]).catch((errRecarga) => {
          console.warn('Aviso ao recarregar agenda e caixa após edição de despesa:', errRecarga)
        })
      }

      toast({
        title: lancDespesaEdicao ? 'Despesa atualizada' : 'Despesa lançada',
        description: `Lançamento de DRE registrado para ${formDespData.split('-').reverse().join('/')} (competência ${dataCompetencia}).`,
      })

      setModalLancDespesaOpen(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Não foi possível gravar a despesa.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoDespesa(false)
    }
  }

  // Salvar Lançamento de Fornecedor (CMV)
  const handleSalvarLancamentoFornecedor = async () => {
    if (!formFornLancLojaId) {
      toast({
        title: 'Loja obrigatória',
        description: 'Selecione a loja.',
        variant: 'destructive',
      })
      return
    }

    if (
      !formFornLancFornecedorId &&
      (!permiteDigitacaoLivreFornecedor || !formFornLancNomeLivre.trim())
    ) {
      toast({
        title: 'Fornecedor obrigatório',
        description: permiteDigitacaoLivreFornecedor
          ? 'Informe o nome do fornecedor.'
          : 'Selecione o fornecedor pré-cadastrado.',
        variant: 'destructive',
      })
      return
    }

    if (!formFornLancData || !/^\d{4}-\d{2}-\d{2}$/.test(formFornLancData)) {
      toast({
        title: 'Data obrigatória',
        description: 'Informe a data do lançamento (dia/mês/ano).',
        variant: 'destructive',
      })
      return
    }

    const valorNum = normalizarValorPtBR(formFornLancValor)
    if (isNaN(valorNum) || valorNum <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor maior que zero.',
        variant: 'destructive',
      })
      return
    }

    if (lancFornecedorEdicao && !formFornLancMotivoAuditoria.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description: 'Para editar um lançamento existente, informe o motivo para a auditoria.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoLancFornecedor(true)
    try {
      let fornObj = fornecedores.find((f) => f.id === formFornLancFornecedorId)
      const dataCompetencia = formFornLancData.slice(0, 7)
      const [anoData, mesData] = dataCompetencia.split('-').map(Number)

      // AUTO-CADASTRO do nome digitado livremente (padrão do cartão da empresa):
      // grava em despesas_fornecedores com dedup, Title Case, marca e loja, e vincula o id
      if (!fornObj && formFornLancNomeLivre.trim()) {
        const ljForn = lojas.find((l) => l.id === formFornLancLojaId) || null
        const criado = await obterOuCriarFornecedorDespesaPorNome(
          formFornLancNomeLivre.trim(),
          ljForn,
        )
        if (criado) {
          fornObj = criado
          setFornecedores((prev) =>
            prev.some((f) => f.id === criado.id)
              ? prev.map((f) => (f.id === criado.id ? criado : f))
              : [...prev, criado].sort((a, b) =>
                  (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR', {
                    sensitivity: 'base',
                  }),
                ),
          )
        }
      }

      const nomeFinalFornecedor = fornObj?.nome_padronizado || undefined

      const salvo = await salvarLancamentoDespesa({
        id: lancFornecedorEdicao?.id,
        tipo: 'fornecedor',
        classificacao: formFornLancClassificacao,
        loja_id: formFornLancLojaId,
        data: formFornLancData,
        competencia: dataCompetencia,
        grupo_id: undefined,
        descricao_id: undefined,
        fornecedor_id: fornObj?.id || undefined,
        fornecedor_nome: nomeFinalFornecedor,
        valor: valorNum,
        observacao: formFornLancObservacao,
        qtd_parcelas: formFornQtdParcelas,
        periodicidade: formFornPeriodicidade,
        intervalo_dias: formFornIntervaloDias,
        parcelas_customizadas:
          formFornParcelasPreview.length > 0 ? formFornParcelasPreview : undefined,
        usuario_id: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        motivo_auditoria: formFornLancMotivoAuditoria,
      })

      // Enriquecer expand localmente para manter exibição imediata e correta
      const lojaObj = lojas.find((l) => l.id === formFornLancLojaId)

      const salvoComExpand: DespesaLancamento = {
        ...salvo,
        expand: {
          loja_id: lojaObj,
          fornecedor_id: fornObj,
        },
      }

      // Atualiza estado local de lançamentos sem recarregar tudo do zero
      setLancamentos((prev) => {
        if (lancFornecedorEdicao?.id) {
          return prev.map((item) => (item.id === salvo.id ? salvoComExpand : item))
        }
        return [salvoComExpand, ...prev]
      })

      // Atualiza parcelas filhas na agenda, regime de caixa e totais de fornecedor
      const parcelasRetornoForn = (salvo as any).parcelasGeradas as DespesaParcela[] | undefined
      if (parcelasRetornoForn && parcelasRetornoForn.length > 0) {
        const enriquecidas = parcelasRetornoForn.map((p) => ({
          ...p,
          expand: {
            lancamento_id: salvoComExpand,
            loja_id: lojaObj,
            fornecedor_id: fornObj,
          },
        }))

        setParcelasAgenda((prev) => {
          const mapaNovas = new Map(enriquecidas.map((p) => [p.id, p]))
          const idsNovas = new Set(mapaNovas.keys())
          const atualizadas = prev.map((item) =>
            idsNovas.has(item.id) ? { ...item, ...mapaNovas.get(item.id) } : item,
          )
          const idsJaExistentes = new Set(prev.map((item) => item.id))
          const verdadeiramenteNovas = enriquecidas.filter((p) => !idsJaExistentes.has(p.id))
          return [...verdadeiramenteNovas, ...atualizadas]
        })

        // Atualiza totais em aberto por fornecedor localmente
        const idFornEfetivo = fornObj?.id || ''
        if (idFornEfetivo) {
          setTotaisFornecedorAberto((prev) => {
            const novoMapa = new Map(prev)
            const pendentesNovas = parcelasRetornoForn.filter((p) => p.status === 'Pendente')
            const somaNovas = pendentesNovas.reduce((acc, p) => acc + (p.valor || 0), 0)
            const atual = novoMapa.get(idFornEfetivo) || {
              totalEmAberto: 0,
              qtdParcelas: 0,
            }
            novoMapa.set(idFornEfetivo, {
              totalEmAberto: lancFornecedorEdicao ? somaNovas : atual.totalEmAberto + somaNovas,
              qtdParcelas: lancFornecedorEdicao
                ? pendentesNovas.length
                : atual.qtdParcelas + pendentesNovas.length,
            })
            return novoMapa
          })
        }
      }

      // Incrementa versão da grade mês × loja para invalidar cache da Grade Mensal
      setVersaoGradeAno((v) => v + 1)

      // Se a competência do lançamento não estiver selecionada, adiciona-a à seleção para o usuário vê-lo
      setCompetenciasSelecionadas((prev) => {
        if (!prev.includes(dataCompetencia)) {
          return [...prev, dataCompetencia].sort()
        }
        return prev
      })

      // Se for edição, recarrega agenda e caixa da grade para garantir que qualquer
      // movimentação de vencimentos/datas e propagação de atribuição (incl. aba Pagos) reflita de imediato nas abas
      if (lancFornecedorEdicao?.id) {
        invalidarCacheParcelasPagas()
        Promise.all([
          carregarAgendaEFornecedoresAberto(),
          carregarParcelasCaixaDaGrade(),
          carregarResumoDreCards(lojas),
        ]).catch((errRecarga) => {
          console.warn('Aviso ao recarregar agenda e caixa após edição de CMV:', errRecarga)
        })
      }

      toast({
        title: lancFornecedorEdicao
          ? 'Lançamento atualizado'
          : 'Lançamento de fornecedor registrado',
        description: `Lançamento de CMV gravado para ${formFornLancData.split('-').reverse().join('/')} (${fornObj?.nome_padronizado || 'Fornecedor'}).`,
      })

      // Limpa o campo de digitação livre após salvar com sucesso
      setFormFornLancNomeLivre('')
      setModalLancFornecedorOpen(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar fornecedor',
        description: err?.message || 'Não foi possível gravar o lançamento de fornecedor.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLancFornecedor(false)
    }
  }

  // Cadastro rápido inline de fornecedor no fluxo de lançamento
  const handleCadastrarFornecedorInline = async () => {
    if (!inlineFornNome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome do fornecedor.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoInlineForn(true)
    try {
      const lj = lojas.find((l) => l.id === formFornLancLojaId)
      const marcaLoja = lj ? identificarMarcaLoja(lj) : 'Todas'
      const siglaLj = lj ? normalizarCodigoLojaParaSigla(lj.codigo) : ''

      const criado = await criarDespesaFornecedor({
        nome_padronizado: capitalizarTitulo(inlineFornNome.trim()),
        cnpj: inlineFornCnpj.trim(),
        contato: inlineFornContato.trim(),
        marcas: [marcaLoja],
        lojas_codigos: siglaLj ? [siglaLj] : [],
        ativo: true,
      })

      // Atualiza lista local com ordenação alfabética pt-BR
      setFornecedores((ant) =>
        [...ant, criado].sort((a, b) =>
          (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR', {
            sensitivity: 'base',
          }),
        ),
      )
      setFormFornLancFornecedorId(criado.id)
      setInlineNovoFornecedorOpen(false)
      setInlineFornNome('')
      setInlineFornCnpj('')
      setInlineFornContato('')

      toast({
        title: 'Fornecedor cadastrado',
        description: `${criado.nome_padronizado} cadastrado e selecionado no lançamento.`,
      })
    } catch (e: any) {
      toast({
        title: 'Erro ao cadastrar fornecedor',
        description: e?.message || 'Não foi possível cadastrar o fornecedor.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoInlineForn(false)
    }
  }

  // Salvar Fornecedor no CRUD de Fornecedores
  const handleSalvarFornecedor = async () => {
    if (!formFornNome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome padronizado ou razão social do fornecedor.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoFornecedor(true)
    try {
      const marcasArr = normalizarArrayStrings(formFornMarcas)
      const lojasArr = normalizarArrayStrings(formFornLojas)

      if (fornecedorEdicao) {
        await atualizarDespesaFornecedor(fornecedorEdicao.id, {
          nome_padronizado: formFornNome.trim(),
          cnpj: formFornCnpj.trim(),
          contato: formFornContato.trim(),
          marcas: marcasArr,
          lojas_codigos: lojasArr,
          observacoes: formFornObservacoes.trim(),
          variacoes_encontradas: formFornVariacoes.trim(),
        })
        toast({
          title: 'Fornecedor atualizado',
          description: `${formFornNome} atualizado com sucesso.`,
        })
      } else {
        await criarDespesaFornecedor({
          nome_padronizado: formFornNome.trim(),
          cnpj: formFornCnpj.trim(),
          contato: formFornContato.trim(),
          marcas: marcasArr,
          lojas_codigos: lojasArr,
          observacoes: formFornObservacoes.trim(),
          variacoes_encontradas: formFornVariacoes.trim(),
        })
        toast({
          title: 'Fornecedor cadastrado',
          description: `${formFornNome} registrado com sucesso.`,
        })
      }

      setModalFornecedorOpen(false)
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar fornecedor',
        description: err?.message || 'Não foi possível gravar o fornecedor.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoFornecedor(false)
    }
  }

  // Excluir Lançamento (Despesa ou Fornecedor) via modal com confirmação explícita
  const handleExcluirLancamento = (lanc: DespesaLancamento) => {
    setLancamentoParaExclusao(lanc)
    setModalExcluirLancamentoOpen(true)
  }

  // Pós-exclusão: sincroniza estado local da listagem, parcelas pagas, agenda e recarrega totais
  const handleExclusaoSucesso = async (lancExcluido: DespesaLancamento) => {
    // 1. Remove do estado local de lançamentos
    setLancamentos((prev) => prev.filter((l) => l.id !== lancExcluido.id))

    // 2. Remove da lista de parcelas da agenda
    setParcelasAgenda((prev) => prev.filter((p) => p.lancamento_id !== lancExcluido.id))

    // 3. Remove da lista de parcelas da grade/pagos
    setParcelasCaixaGrade((prev) => prev.filter((p) => p.lancamentoId !== lancExcluido.id))

    // 4. Invalida cache da grade ano e recarrega dados de caixa, fornecedores e DRE em paralelo
    setVersaoGradeAno((v) => v + 1)
    invalidarCacheParcelasPagas()
    await Promise.all([
      carregarAgendaEFornecedoresAberto(),
      carregarParcelasCaixaDaGrade(),
      carregarResumoDreCards(lojas),
    ]).catch((errRecarga) => {
      console.warn('Aviso ao recarregar dados após exclusão:', errRecarga)
    })
  }

  // Formatação em BRL
  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const formatarDataBR = (iso?: string) => {
    if (!iso) return '—'
    const clean = iso.slice(0, 10)
    const [y, m, d] = clean.split('-')
    if (!y || !m || !d) return clean
    return `${d}/${m}/${y}`
  }

  // "2026-07" -> "jul/26" (forma da etiqueta de regime de caixa: minúsculas, ex. 'comp. jan/26')
  const formatarCompetenciaBR = (comp?: string) => {
    if (!comp) return ''
    const [y, m] = comp.split('-')
    const idx = Number(m) - 1
    if (!y || isNaN(idx) || idx < 0 || idx > 11) return comp
    return `${MESES_ABREV_PT[idx].toLowerCase()}/${y.slice(-2)}`
  }

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto pb-12">
      {/* CABEÇALHO */}
      <div
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border shadow-sm transition-colors"
        style={{
          backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
          borderColor: 'var(--cor-cabecalho-borda, #d97706)',
          color: 'var(--cor-cabecalho-texto, #000000)',
        }}
      >
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5" style={{ color: 'var(--cor-cabecalho-texto, #000000)' }} />
            <h1
              className="text-lg font-bold"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            >
              Despesas e Fornecedores por Loja
            </h1>
          </div>
          <p
            className="text-xs font-medium mt-0.5"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.85 }}
          >
            Gestão operacional por dia de lançamento e competência mensal: Despesas alimentam DRE,
            pagamentos de Fornecedores alimentam CMV (texto linear sem badges).
          </p>
        </div>

        {/* Resumo linear dos meses selecionados no cabeçalho */}
        <div
          className="flex items-center gap-2 text-xs"
          style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
        >
          <span className="font-semibold">Competência(s):</span>
          <span
            className="font-mono font-bold px-2 py-1 rounded border"
            style={{
              backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
              borderColor: 'var(--cor-cabecalho-borda, #d97706)',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
          >
            {labelMesesSelecionados}
          </span>
        </div>
      </div>

      {/* (2) AGENDA DE PRÓXIMOS PAGAMENTOS (SEÇÃO FIXA NO TOPO DE /despesas) */}
      <AgendaProximosPagamentos
        parcelas={parcelasAgenda}
        lojas={lojas}
        carregando={carregandoAgenda}
        podeGerenciar={podeGerenciar}
        onMarcarComoPaga={handleMarcarParcelaComoPaga}
        onMarcarParcelasEmBloco={handleMarcarParcelasEmBloco}
        onRecarregar={carregarAgendaEFornecedoresAberto}
        formatBRL={formatBRL}
        onTrocarLoja={abrirTrocaLojaPorLancamentoId}
        onExcluirLancamento={abrirExclusaoPorLancamentoId}
      />

      {/* (1) NOVA BARRA DE AÇÃO NO TOPO DA PÁGINA COM BOTÕES BEM VISÍVEIS */}
      {podeGerenciar && (
        <div
          className="p-3 rounded-xl border shadow-xs flex flex-wrap items-center justify-between gap-2.5 transition-colors"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, rgba(245, 158, 11, 0.15))',
            borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(245, 158, 11, 0.4))',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            {/* Botão 1: + Despesa */}
            <Button
              onClick={abrirNovoLancamentoDespesa}
              className="text-xs h-9 font-semibold shadow-xs px-3.5 border hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              + Despesa
            </Button>

            {/* Botão 2: + Fornecedor */}
            <Button
              onClick={abrirNovoLancamentoFornecedor}
              className="text-xs h-9 font-semibold shadow-xs px-3.5 border hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              + Fornecedor
            </Button>

            {/* Botão 3: + Cadastro de Despesas */}
            <Button
              onClick={abrirCadastroDespesas}
              variant="outline"
              className="text-xs h-9 font-semibold px-3.5 border hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-input-bg, #fffbeb)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              + Cadastro de Despesas
            </Button>

            {/* Botão 4: + Cadastro de Fornecedor */}
            <Button
              onClick={abrirCadastroFornecedor}
              variant="outline"
              className="text-xs h-9 font-semibold px-3.5 border hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-input-bg, #fffbeb)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              + Cadastro de Fornecedor
            </Button>

            {/* Botão 5: Importar Planilha de Despesas e Boletos */}
            <Button
              onClick={() => setModalImportarOpen(true)}
              variant="outline"
              className="text-xs h-9 font-semibold px-3.5 flex items-center gap-1.5 border hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-destaque, rgba(245, 158, 11, 0.2))',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              Importar Planilha de Despesas e Boletos
            </Button>
          </div>

          <div
            className="text-[11px] font-medium hidden lg:block"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.8 }}
          >
            Despesas = DRE | Fornecedores = CMV (separados contabilmente)
          </div>
        </div>
      )}

      {/* NAVEGAÇÃO ENTRE ABAS — BARRA DINÂMICA CONFORME COR DA PALETA */}
      <div
        className="flex flex-wrap items-center p-1 rounded-lg border gap-1 text-xs transition-colors"
        style={{
          backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
          borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
        }}
      >
        <button
          type="button"
          onClick={() => setAbaAtiva('grade')}
          data-state={abaAtiva === 'grade' ? 'active' : 'inactive'}
          className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
          style={{
            backgroundColor:
              abaAtiva === 'grade'
                ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
            color: 'var(--cor-cabecalho-texto, #000000)',
            borderColor:
              abaAtiva === 'grade' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
          }}
        >
          Grade Mensal (Caixa:{' '}
          {competenciasSelecionadas.length === 1
            ? competenciasSelecionadas[0]
            : `${competenciasSelecionadas.length} meses`}
          )
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('pagos')}
          data-state={abaAtiva === 'pagos' ? 'active' : 'inactive'}
          className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
          style={{
            backgroundColor:
              abaAtiva === 'pagos'
                ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
            color: 'var(--cor-cabecalho-texto, #000000)',
            borderColor:
              abaAtiva === 'pagos' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
          }}
        >
          Pagos (Despesas e CMV)
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('grade_despesas')}
          data-state={abaAtiva === 'grade_despesas' ? 'active' : 'inactive'}
          className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
          style={{
            backgroundColor:
              abaAtiva === 'grade_despesas'
                ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
            color: 'var(--cor-cabecalho-texto, #000000)',
            borderColor:
              abaAtiva === 'grade_despesas' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
          }}
        >
          Grade Despesas (Grupos)
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('grade_cmv')}
          data-state={abaAtiva === 'grade_cmv' ? 'active' : 'inactive'}
          className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
          style={{
            backgroundColor:
              abaAtiva === 'grade_cmv'
                ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
            color: 'var(--cor-cabecalho-texto, #000000)',
            borderColor:
              abaAtiva === 'grade_cmv' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
          }}
        >
          Grade CMV (Fornecedores)
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('fechamento')}
          data-state={abaAtiva === 'fechamento' ? 'active' : 'inactive'}
          className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
          style={{
            backgroundColor:
              abaAtiva === 'fechamento'
                ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
            color: 'var(--cor-cabecalho-texto, #000000)',
            borderColor:
              abaAtiva === 'fechamento' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
          }}
        >
          Total por Mês × Loja
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('dre')}
          data-state={abaAtiva === 'dre' ? 'active' : 'inactive'}
          className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
          style={{
            backgroundColor:
              abaAtiva === 'dre'
                ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
            color: 'var(--cor-cabecalho-texto, #000000)',
            borderColor: abaAtiva === 'dre' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
          }}
        >
          DRE / ILO Mensal
        </button>

        {podeGerenciar && (
          <>
            <button
              type="button"
              onClick={() => setAbaAtiva('grupos')}
              data-state={abaAtiva === 'grupos' ? 'active' : 'inactive'}
              className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
              style={{
                backgroundColor:
                  abaAtiva === 'grupos'
                    ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                    : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
                color: 'var(--cor-cabecalho-texto, #000000)',
                borderColor:
                  abaAtiva === 'grupos' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
              }}
            >
              Grupos ({grupos.length})
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('descricoes')}
              data-state={abaAtiva === 'descricoes' ? 'active' : 'inactive'}
              className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
              style={{
                backgroundColor:
                  abaAtiva === 'descricoes'
                    ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                    : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
                color: 'var(--cor-cabecalho-texto, #000000)',
                borderColor:
                  abaAtiva === 'descricoes' ? 'var(--cor-cabecalho-borda, #d97706)' : 'transparent',
              }}
            >
              Descrições ({descricoes.length})
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('fornecedores')}
              data-state={abaAtiva === 'fornecedores' ? 'active' : 'inactive'}
              className="py-2 px-3 font-semibold rounded-md transition-all border shadow-xs"
              style={{
                backgroundColor:
                  abaAtiva === 'fornecedores'
                    ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                    : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.8))',
                color: 'var(--cor-cabecalho-texto, #000000)',
                borderColor:
                  abaAtiva === 'fornecedores'
                    ? 'var(--cor-cabecalho-borda, #d97706)'
                    : 'transparent',
              }}
            >
              Fornecedores ({fornecedores.length})
            </button>
          </>
        )}
      </div>

      {/* CONTEÚDO: ABA 1 - GRADE MENSAL DE LANÇAMENTOS */}
      {abaAtiva === 'grade' && (
        <div className="space-y-4">
          {/* AVISO LINEAR DE FALLBACK DE BAIXA (SE HOUVER) */}
          {temAvisoFallbackGrade && (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-center justify-between">
              <span>
                Aviso linear: {qtdFallbackGrade} parcela(s) paga(s) sem data de baixa registrada —
                usando vencimento como critério de alocação no mês de caixa.
              </span>
              <span className="font-mono text-[11px] text-amber-800">
                Critério: Regime de Caixa
              </span>
            </div>
          )}

          {/* AVISO LINEAR DE ERRO NO CARREGAMENTO DE FATURAMENTO / CMV (SEM BADGES) */}
          {erroDreCards && (
            <div className="p-3 bg-red-50/80 border border-red-200 rounded-lg text-red-900 text-xs flex items-center justify-between">
              <span>{erroDreCards}</span>
              <button
                type="button"
                onClick={tentarNovamenteDreCards}
                className="font-medium underline hover:text-red-950 ml-3"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {/* FILTRO DE SELEÇÃO MÚLTIPLA DE MESES (ACIMA DO RESUMO DE CAIXA POR LOJA) */}
          <FiltroCompetenciasMultiplas
            mesesDisponiveis={mesesDisponiveis}
            competenciasSelecionadas={competenciasSelecionadas}
            onToggleCompetencia={handleToggleCompetencia}
            onSelecionarTodos={handleSelecionarTodosMeses}
            onLimparTodos={handleLimparTodosMeses}
          />

          {/* FILTROS DA LISTA DE LANÇAMENTOS (BARRA DINÂMICA DE FILTROS) */}
          <div
            className="flex flex-wrap items-center gap-2 p-3 rounded-lg border shadow-xs text-xs transition-colors"
            style={{
              backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
              borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
              color: '#0f172a',
            }}
          >
            {/* Filtro Classificação (Item B): Todos / CMV / Despesa */}
            <div className="w-44">
              <Select
                value={filtroClassificacao}
                onValueChange={(v) => setFiltroClassificacao(v as 'todas' | ClassificacaoDespesa)}
              >
                <SelectTrigger
                  className="h-8 text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                    borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                    color: '#0f172a',
                  }}
                >
                  <SelectValue placeholder="Classificação" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas" className="text-xs">
                    Classificação: Todas
                  </SelectItem>
                  <SelectItem value="CMV" className="text-xs">
                    Apenas CMV
                  </SelectItem>
                  <SelectItem value="Despesa" className="text-xs">
                    Apenas Despesa
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Filtro Periodicidade (Item C): à vista / parcelado / mensal / quinzenal / semanal / intervalo em dias */}
            <div className="w-48">
              <Select
                value={filtroPeriodicidade}
                onValueChange={(v) => setFiltroPeriodicidade(v as PeriodicidadeFiltroDespesa)}
              >
                <SelectTrigger
                  className="h-8 text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                    borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                    color: '#0f172a',
                  }}
                >
                  <SelectValue placeholder="Periodicidade" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas" className="text-xs">
                    Periodicidade: Todas
                  </SelectItem>
                  <SelectItem value="a_vista" className="text-xs">
                    À vista (1 parcela)
                  </SelectItem>
                  <SelectItem value="parcelado" className="text-xs">
                    Parcelado (2x ou mais)
                  </SelectItem>
                  <SelectItem value="mensal" className="text-xs">
                    Mensal
                  </SelectItem>
                  <SelectItem value="quinzenal" className="text-xs">
                    Quinzenal (15 dias)
                  </SelectItem>
                  <SelectItem value="semanal" className="text-xs">
                    Semanal (7 dias)
                  </SelectItem>
                  <SelectItem value="intervalo_dias" className="text-xs">
                    Intervalo em dias
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Seletor Loja */}
            <div className="w-48">
              <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
                <SelectTrigger
                  className="h-8 text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                    borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                    color: '#0f172a',
                  }}
                >
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas" className="text-xs">
                    Todas as Lojas
                  </SelectItem>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs">
                      {l.codigo} — {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Seletor Grupo */}
            <div className="w-44">
              <Select value={grupoFiltroId} onValueChange={setGrupoFiltroId}>
                <SelectTrigger
                  className="h-8 text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                    borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                    color: '#0f172a',
                  }}
                >
                  <SelectValue placeholder="Todos os Grupos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos" className="text-xs">
                    Todos os Grupos
                  </SelectItem>
                  {grupos.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.nome} ({g.marca})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Busca textual */}
            <div className="flex-1 min-w-[200px] relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
              <Input
                type="text"
                placeholder="Buscar por data, descrição, fornecedor ou observação..."
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                className="h-8 pl-8 text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                  borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                  color: '#0f172a',
                }}
              />
            </div>

            {/* Botão explícito para Limpar Filtros (Item 2)(a) */}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLimparTodosFiltros}
                className="h-8 text-xs font-semibold border shadow-xs"
                style={{
                  backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
                  borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                  color: 'var(--cor-cabecalho-texto, #000000)',
                }}
                title="Redefinir filtros para o padrão e limpar preferências salvas"
              >
                Limpar Filtros
              </Button>
            </div>
          </div>

          {/* (4) SEPARAÇÃO NA EXIBIÇÃO: CARDS DE RESUMO POR LOJA EM SEÇÕES/COLUNAS SEPARADAS */}
          <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs">
            <div
              className="flex flex-col sm:flex-row sm:items-center justify-between p-3 mb-3 rounded-lg border gap-2 text-xs transition-colors"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              <div>
                <span
                  className="font-bold uppercase tracking-wide"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
                >
                  Resumo de Caixa por Loja — {labelMesesSelecionados}
                </span>
                <p
                  className="text-[11px] font-medium mt-0.5"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.85 }}
                >
                  Regime de Caixa: apenas valores efetivamente pagos no mês compõem os totais da
                  grade. Parcelas pendentes continuam monitoradas na agenda.
                </p>
              </div>
              <div
                className="flex flex-wrap items-center gap-3 font-mono text-xs"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
              >
                <div>
                  <span className="opacity-85 font-semibold mr-1">Total Despesas Caixa:</span>
                  <span className="font-bold">{formatBRL(totaisDiaADia.despesas)}</span>
                </div>
                <div>
                  <span className="opacity-85 font-semibold mr-1">Total CMV Caixa:</span>
                  <span className="font-bold">{formatBRL(totaisDiaADia.fornecedores)}</span>
                </div>
                <div>
                  <span className="opacity-85 font-semibold mr-1">Total Geral Pago:</span>
                  <span className="font-bold">{formatBRL(totaisDiaADia.geral)}</span>
                </div>
                <div>
                  <span className="opacity-85 font-semibold mr-1">Total Fora do DRE:</span>
                  <span className="font-bold">{formatBRL(totalForaDreConsolidado)}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 text-xs">
              {(resumoPorLoja || [])
                .filter((item) => {
                  if (!item?.loja?.id) return false
                  if (lojaSelecionadaId !== 'todas' && item.loja.id !== lojaSelecionadaId) {
                    return false
                  }
                  return true
                })
                .map((item) => {
                  const lojaId = item?.loja?.id
                  if (!lojaId) return null

                  // Carregando: nunca exibir R$ 0,00 como se fosse valor real da apuração
                  if (carregandoDreCards) {
                    return (
                      <div
                        key={lojaId}
                        aria-live="polite"
                        className="p-2.5 rounded border bg-slate-50 border-slate-200"
                      >
                        <div className="text-[11px] text-slate-700 truncate font-semibold">
                          {item.loja.codigo}
                        </div>
                        <div className="text-xs font-mono mt-1 flex items-center gap-2 text-slate-500">
                          <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none" />
                          <span>Calculando...</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-1">—</div>
                      </div>
                    )
                  }

                  const dadosDre = resumoDrePorLoja ? resumoDrePorLoja.get(lojaId) : undefined
                  const faturamento = dadosDre?.faturamento ?? 0
                  const dadosParcelas = parcelasCaixaPorLoja
                    ? parcelasCaixaPorLoja.get(lojaId)
                    : undefined
                  // Desp: parcelas PAGAS de classificação 'Despesa' (regime de caixa) excluindo fora_dre
                  const despesas = dadosParcelas?.despesas ?? 0
                  const foraDre = dadosParcelas?.foraDre ?? 0
                  // CMV: margem cadastrada (dre_margens_cmv da competência) × faturamento do mês (idêntico à matriz)
                  const cmv = dadosDre?.cmv ?? 0
                  // Resultado = Fat − Desp paga − CMV calculado, negativo em vermelho
                  const resultado = faturamento - despesas - cmv
                  const resultadoNegativo = resultado < 0

                  return (
                    <div
                      key={lojaId}
                      onClick={() =>
                        setLojaSelecionadaId(lojaSelecionadaId === lojaId ? 'todas' : lojaId)
                      }
                      className={`p-2.5 rounded border cursor-pointer transition-colors ${
                        lojaSelecionadaId === lojaId
                          ? 'bg-amber-50 border-amber-300 font-semibold'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-[11px] text-slate-700 truncate font-semibold">
                        {item.loja.codigo}
                      </div>
                      {/* Linha 1: Resultado (destaque, negativo em vermelho) */}
                      <div className="text-xs font-mono mt-0.5 flex items-center justify-between gap-1">
                        <span className="text-[10px] text-slate-500 font-normal">Resultado:</span>
                        <span
                          className={`font-bold ${
                            resultadoNegativo ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {formatBRL(resultado)}
                        </span>
                      </div>
                      {/* Linhas 2, 3, 4, 5: Desp, Fora DRE, CMV, Fat (texto pequeno, linear, monoespaçado, sem badges) */}
                      <div className="text-[10px] text-slate-600 font-mono mt-1 pt-1 border-t border-slate-200 flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-500">Desp:</span>
                          <span className="text-slate-800">{formatBRL(despesas)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-500">Fora DRE:</span>
                          <span className="text-slate-800">{formatBRL(foraDre)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-500">CMV:</span>
                          <span className="text-slate-800">{formatBRL(cmv)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-slate-500">Fat:</span>
                          <span className="text-slate-800">{formatBRL(faturamento)}</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>

          {/* (4) SEPARAÇÃO NA EXIBIÇÃO: GRADE MÊS × LOJA DIA A DIA COM COLUNAS SEPARADAS */}
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <div
              className="p-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              <div>
                <span
                  className="font-bold uppercase tracking-wide"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
                >
                  Grade Dia a Dia (Regime de Caixa) —{' '}
                  {lojaSelecionadaId === 'todas'
                    ? 'Todas as Lojas'
                    : lojas.find((l) => l.id === lojaSelecionadaId)?.codigo ||
                      'Loja Selecionada'}{' '}
                  ({labelMesesSelecionados})
                </span>
                <p
                  className="text-[11px] font-medium mt-0.5"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.85 }}
                >
                  Posicionamento pela DATA DA BAIXA do pagamento. Parcelas pendentes não entram na
                  grade.
                </p>
              </div>
              <div
                className="flex flex-wrap items-center gap-4 text-xs font-mono"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
              >
                <div>
                  <span className="opacity-85 font-semibold mr-1">Despesas Pagas:</span>
                  <span className="font-bold">{formatBRL(totaisDiaADia.despesas)}</span>
                </div>
                <div>
                  <span className="opacity-85 font-semibold mr-1">CMV Pago:</span>
                  <span className="font-bold">{formatBRL(totaisDiaADia.fornecedores)}</span>
                </div>
                <div>
                  <span className="opacity-85 font-semibold mr-1">Total Pago:</span>
                  <span className="font-bold">{formatBRL(totaisDiaADia.geral)}</span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200 shadow-xs z-10">
                  <tr>
                    <th className="p-2.5 font-semibold">Dia / Data</th>
                    <th className="p-2.5 font-semibold text-right">Despesas — DRE (R$)</th>
                    <th className="p-2.5 font-semibold text-right">Fornecedores — CMV (R$)</th>
                    <th className="p-2.5 font-semibold text-right">Total Geral do Dia (R$)</th>
                    <th className="p-2.5 font-semibold text-center">Itens (DRE / CMV)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(resumoDiaADia || []).map((diaItem) => {
                    const temValor = (diaItem.totalDia ?? 0) > 0
                    return (
                      <tr
                        key={diaItem.chave}
                        className={
                          temValor
                            ? 'bg-amber-50/40 hover:bg-amber-50/70 font-medium'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="p-2 text-slate-800 font-mono whitespace-nowrap">
                          {diaItem.diaLabel}
                        </td>
                        <td className="p-2 text-right font-mono text-slate-800 whitespace-nowrap">
                          {diaItem.totalDespesas > 0 ? formatBRL(diaItem.totalDespesas) : '—'}
                        </td>
                        <td className="p-2 text-right font-mono text-slate-800 whitespace-nowrap">
                          {diaItem.totalFornecedores > 0
                            ? formatBRL(diaItem.totalFornecedores)
                            : '—'}
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          {diaItem.totalDia > 0 ? formatBRL(diaItem.totalDia) : '—'}
                        </td>
                        <td className="p-2 text-center text-slate-500 whitespace-nowrap font-mono text-[11px]">
                          {diaItem.qtdTotal > 0
                            ? `${diaItem.qtdDespesas} DRE / ${diaItem.qtdFornecedores} CMV`
                            : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="sticky bottom-0 bg-slate-200 font-bold border-t-2 border-slate-300 text-slate-900">
                  <tr>
                    <td className="p-2 font-mono">TOTAL SELECIONADO</td>
                    <td className="p-2 text-right font-mono">
                      {formatBRL(totaisDiaADia.despesas)}
                    </td>
                    <td className="p-2 text-right font-mono">
                      {formatBRL(totaisDiaADia.fornecedores)}
                    </td>
                    <td className="p-2 text-right font-mono text-amber-950">
                      {formatBRL(totaisDiaADia.geral)}
                    </td>
                    <td className="p-2 text-center font-mono text-[11px]">
                      {totaisDiaADia.qtdDespesas} DRE / {totaisDiaADia.qtdFornecedores} CMV
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* TABELA DE LANÇAMENTOS (SEPARANDO DRE E CMV, LINEAR SEM BADGES) */}
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            {/* Cabeçalho da listagem detalhada com botão de exportar XLSX */}
            <div
              className="p-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              <div>
                <span
                  className="text-xs font-bold uppercase tracking-wide"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
                >
                  Listagem Detalhada de Lançamentos
                </span>
                <span
                  className="text-[11px] font-semibold ml-2"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.85 }}
                >
                  ({lancamentosFiltrados.length} lançamento
                  {lancamentosFiltrados.length === 1 ? '' : 's'})
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleExportarXlsx}
                disabled={lancamentosFiltrados.length === 0}
                className="h-8 text-xs font-semibold border gap-1.5 self-start sm:self-auto shadow-xs"
                style={{
                  backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
                  borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                  color: 'var(--cor-cabecalho-texto, #000000)',
                }}
                title="Exportar lançamentos filtrados para planilha Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Exportar XLSX</span>
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 select-none">
                    <CabecalhoOrdenavel
                      campo="data"
                      label="Data (Dia)"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="classificacao"
                      label="Classificação"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="fluxo"
                      label="Fluxo"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="loja"
                      label="Loja"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="grupo_fornecedor"
                      label="Grupo / Fornecedor"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="descricao"
                      label="Descrição / Detalhe"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="valor"
                      label="Valor (R$)"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      alinhamento="right"
                      className="p-2.5 font-semibold text-right"
                    />
                    <CabecalhoOrdenavel
                      campo="parcelamento"
                      label="Parcelamento"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="situacao"
                      label="Situação"
                      ordenacao={{
                        campo: ordenacaoLancamentos.key,
                        direcao: ordenacaoLancamentos.dir,
                      }}
                      onOrdenar={(c) =>
                        alternarOrdenacaoLancamentos(c as ColunaOrdenacaoLancamentos)
                      }
                      className="p-2.5 font-semibold"
                    />
                    <th className="p-2.5 font-semibold">Auditoria</th>
                    {podeGerenciar && <th className="p-2.5 font-semibold text-center">Ações</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {carregando ? (
                    <tr>
                      <td colSpan={11} className="p-6 text-center text-slate-500">
                        Carregando despesas e fornecedores da competência...
                      </td>
                    </tr>
                  ) : !lancamentosFiltrados || lancamentosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="p-6 text-center text-slate-500">
                        {competenciasSelecionadas.length === 0
                          ? 'Nenhum mês selecionado no filtro de competências.'
                          : `Nenhum lançamento registrado para os ${competenciasSelecionadas.length} mês(es) selecionados nos filtros.`}
                      </td>
                    </tr>
                  ) : (
                    lancamentosFiltrados.map((lanc) => {
                      if (!lanc) return null
                      const ehForn = isLancamentoFornecedor(lanc)
                      const classif = getClassificacaoLancamento(lanc)
                      const lojaObj = lanc.expand?.loja_id
                      const grupoObj = lanc.expand?.grupo_id
                      const descObj = lanc.expand?.descricao_id
                      const rawFornNome =
                        lanc.fornecedor_nome || lanc.expand?.fornecedor_id?.nome_padronizado
                      const fornNome = rawFornNome ? capitalizarTitulo(rawFornNome) : '—'
                      const rawGrupoNome = grupoObj?.nome
                      const grupoNome = rawGrupoNome ? capitalizarTitulo(rawGrupoNome) : '—'
                      const rawDescNome = descObj?.descricao_padronizada
                      const descNome = rawDescNome ? capitalizarTitulo(rawDescNome) : '—'
                      const qtdAuditoria = lanc.historico_auditoria?.length || 0
                      const dataFormatada = formatarDataBR(lanc.data || lanc.created?.slice(0, 10))
                      // Etiqueta de Regime de Caixa: quando o lançamento só entra na listagem
                      // pela parcela paga posicionada na baixa (condição c), mostra a competência
                      // real junto da data da baixa, ex.: "01/07/2026 (comp. jan/26, pago 01/07/26)".
                      const dataLancRender = lanc.data || lanc.created?.slice(0, 10) || ''
                      const entradasCaixa = (parcelasCaixaPorLancamento.get(lanc.id) || []).filter(
                        (pc) => competenciasSelecionadas.includes(pc.compCaixa),
                      )
                      const lancTemCompSelecionadaRender = competenciasSelecionadas.some((c) =>
                        dataLancRender.startsWith(c),
                      )
                      const veioPeloCaixa =
                        entradasCaixa.length > 0 && !lancTemCompSelecionadaRender
                      const etiquetaCaixa = veioPeloCaixa
                        ? entradasCaixa
                            .map(
                              (pc) =>
                                `comp. ${formatarCompetenciaBR(pc.compCaixa)}${pc.dataBaixa ? `, pago ${formatarDataBR(pc.dataBaixa)}` : ''}`,
                            )
                            .join(' · ')
                        : ''
                      // Na ordenação por data, itens que vieram pelo regime de caixa (condição c)
                      // posicionam pela data da baixa, não pela competência do lançamento.
                      const dataOrdenacao = veioPeloCaixa
                        ? entradasCaixa[0].dataBaixa ||
                          lanc.data ||
                          lanc.created?.slice(0, 10) ||
                          ''
                        : lanc.data || lanc.created?.slice(0, 10) || ''
                      const perTexto = condicaoPagamentoTexto(
                        lanc,
                        parcelasAgendaPorLancamento.get(lanc.id),
                      )

                      return (
                        <tr key={lanc.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-mono text-slate-900 whitespace-nowrap">
                            {formatarDataBR(dataOrdenacao)}
                            {etiquetaCaixa && (
                              <span className="block text-[10px] text-slate-500 font-sans">
                                {etiquetaCaixa}
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 font-bold whitespace-nowrap text-slate-900">
                            {classif}
                          </td>
                          <td className="p-2.5 font-medium whitespace-nowrap text-slate-700">
                            {ehForn ? 'Fornecedor' : 'Despesa'}
                          </td>
                          <td className="p-2.5 font-medium text-slate-900 whitespace-nowrap">
                            {lojaObj?.codigo || '—'}
                          </td>
                          <td className="p-2.5 text-slate-800 whitespace-nowrap">
                            {ehForn ? fornNome : grupoNome}
                          </td>
                          <td className="p-2.5 font-medium text-slate-900">
                            {ehForn ? lanc.observacao || 'Pagamento de Fornecedor' : descNome}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            {formatBRL(lanc.valor)}
                          </td>
                          <td className="p-2.5 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                            {perTexto}
                          </td>
                          <td
                            className={`p-2.5 whitespace-nowrap font-semibold text-[11px] ${corTextoSituacao(getSituacaoLancamento(lanc.id).ordenacao)}`}
                          >
                            {getSituacaoLancamento(lanc.id).texto}
                          </td>
                          <td className="p-2.5 text-slate-500 whitespace-nowrap">
                            {qtdAuditoria > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setLancamentoAuditoria(lanc)
                                  setModalAuditoriaOpen(true)
                                }}
                                className="text-[11px] text-blue-700 hover:underline flex items-center gap-1"
                              >
                                <History className="w-3 h-3" />
                                {qtdAuditoria} alteração(ões)
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Sem alterações</span>
                            )}
                          </td>
                          {podeGerenciar && (
                            <td className="p-2.5 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => abrirEdicaoLancamento(lanc)}
                                  className="h-7 w-7 text-slate-600 hover:text-slate-900"
                                  title={ehForn ? 'Editar lançamento fornecedor' : 'Editar despesa'}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleExcluirLancamento(lanc)}
                                  className="h-7 w-7 text-rose-600 hover:text-rose-800"
                                  title={
                                    ehForn ? 'Excluir lançamento fornecedor' : 'Excluir despesa'
                                  }
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })
                  )}
                </tbody>
                {lancamentosFiltrados.length > 0 && (
                  <tfoot className="bg-slate-200 font-bold border-t-2 border-slate-300 text-slate-900">
                    <tr>
                      <td colSpan={7} className="p-2.5 font-mono text-slate-900">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                          <span>
                            TOTAL DO FILTRO ({somatorioLancamentosFiltrados.qtdGeral} lançamento
                            {somatorioLancamentosFiltrados.qtdGeral === 1 ? '' : 's'})
                          </span>
                          <span className="text-[11px] font-normal text-slate-700">
                            {somatorioLancamentosFiltrados.qtdDesp > 0 &&
                              `Despesas: ${formatBRL(somatorioLancamentosFiltrados.totDesp)} (${somatorioLancamentosFiltrados.qtdDesp})`}
                            {somatorioLancamentosFiltrados.qtdDesp > 0 &&
                              somatorioLancamentosFiltrados.qtdForn > 0 &&
                              ' | '}
                            {somatorioLancamentosFiltrados.qtdForn > 0 &&
                              `Fornecedores: ${formatBRL(somatorioLancamentosFiltrados.totForn)} (${somatorioLancamentosFiltrados.qtdForn})`}
                          </span>
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatBRL(somatorioLancamentosFiltrados.totGeral)}
                      </td>
                      <td
                        colSpan={podeGerenciar ? 2 : 1}
                        className="p-2.5 text-slate-500 font-normal font-mono text-[11px]"
                      >
                        —
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* RODAPÉ LINEAR ESCLARECENDO CRITÉRIOS DE REGIME (SEM BADGES) */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Regime de Caixa vs. Regime de Pendência:</p>
            <p>
              • <strong>Grade Dia a Dia (Regime de Caixa):</strong> Apenas despesas e parcelas com
              baixa de pagamento confirmada entram na grade do mês, posicionadas na data da sua
              baixa efetiva. Parcelas pendentes não aparecem aqui.
            </p>
            <p>
              • <strong>Saldo de Fornecedores e Agenda (Regime de Pendência):</strong> O saldo em
              aberto dos fornecedores e a agenda de próximos vencimentos mantêm o acompanhamento de
              todas as parcelas pendentes para planejamento financeiro.
            </p>
          </div>
        </div>
      )}

      {/* CONTEÚDO: ABA NOVA - PAGOS (DESPESAS E CMV) — REGIME DE CAIXA */}
      {abaAtiva === 'pagos' && (
        <AbaPagosDespesasCmvTab
          parcelasCaixaBrutas={parcelasCaixaGrade}
          lojas={lojas}
          grupos={grupos}
          mesesDisponiveis={mesesDisponiveis}
          competenciasSelecionadas={competenciasSelecionadas}
          onToggleCompetencia={handleToggleCompetencia}
          onSelecionarTodosCompetencias={handleSelecionarTodosMeses}
          onLimparTodasCompetencias={handleLimparTodosMeses}
          lojaSelecionadaId={lojaSelecionadaId}
          setLojaSelecionadaId={setLojaSelecionadaId}
          grupoFiltroId={grupoFiltroId}
          setGrupoFiltroId={setGrupoFiltroId}
          filtroClassificacao={filtroClassificacao}
          setFiltroClassificacao={setFiltroClassificacao}
          buscaTexto={buscaTexto}
          setBuscaTexto={setBuscaTexto}
          onLimparTodosFiltros={handleLimparTodosFiltros}
          formatBRL={formatBRL}
          podeGerenciar={podeGerenciar}
          onTrocarLoja={abrirTrocaLojaPorLancamentoId}
          onExcluirLancamento={abrirExclusaoPorLancamentoId}
        />
      )}

      {/* CONTEÚDO: GRADE DE DESPESAS (GRUPOS × MESES) */}
      {abaAtiva === 'grade_despesas' && (
        <GradeDespesasGruposTab
          lojas={lojas}
          competenciasDisponiveis={mesesDisponiveis.map((m) => m.chave)}
          competenciaInicial={competenciaSelecionada}
        />
      )}

      {/* CONTEÚDO: GRADE DE CMV (FORNECEDORES × MESES) */}
      {abaAtiva === 'grade_cmv' && (
        <GradeCmvFornecedoresTab
          lojas={lojas}
          competenciasDisponiveis={mesesDisponiveis.map((m) => m.chave)}
          competenciaInicial={competenciaSelecionada}
        />
      )}

      {/* CONTEÚDO: ABA NOVO RESUMO - TOTAL POR MÊS × LOJA (ITEM 4) */}
      {abaAtiva === 'fechamento' && (
        <FechamentoMesLojaTab
          key={versaoGradeAno}
          lojas={lojas}
          formatBRL={formatBRL}
          usuarioId={user?.id || pb.authStore.record?.id || pb.authStore.model?.id}
          podeGerenciar={podeGerenciar}
          onLancamentoAlterado={async () => {
            setVersaoGradeAno((v) => v + 1)
            invalidarCacheParcelasPagas()
            await Promise.all([
              carregarAgendaEFornecedoresAberto(),
              carregarParcelasCaixaDaGrade(),
              carregarResumoDreCards(lojas),
            ]).catch((err) => {
              console.warn('Erro ao sincronizar após troca de loja na matriz:', err)
            })
          }}
        />
      )}

      {/* CONTEÚDO: ABA NOVA - DRE / ILO MENSAL (ITEM D) */}
      {abaAtiva === 'dre' && (
        <DreModuloTab
          competencia={competenciaSelecionada}
          ano={anoRef}
          mes={mesRef}
          lojas={lojas}
          lojaSelecionadaId={lojaSelecionadaId}
          setLojaSelecionadaId={setLojaSelecionadaId}
          onMudarCompetencia={(a, m) => {
            const compNova = `${a}-${String(m).padStart(2, '0')}`
            setCompetenciasSelecionadas([compNova])
          }}
          podeGerenciar={podeGerenciar}
          usuarioId={user?.id}
          usuarioNome={user?.name || user?.email}
          formatBRL={formatBRL}
          onMargensAlteradas={async () => {
            await carregarResumoDreCards(lojas)
          }}
          recarregarGradeAno={() => {
            setVersaoGradeAno((v) => v + 1)
          }}
        />
      )}

      {/* CONTEÚDO: ABA 2 - GRUPOS DE DESPESAS */}
      {abaAtiva === 'grupos' && podeGerenciar && (
        <div className="space-y-4">
          <div
            className="flex items-center justify-between p-3 rounded-lg border shadow-xs text-xs transition-colors"
            style={{
              backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
              borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
          >
            <span
              className="text-xs font-medium"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            >
              Grupos cadastrados vinculados a marcas específicas ou válidos para todas.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setGrupoEdicao(null)
                setFormGrupoNome('')
                setFormGrupoMarca('Cacau Show')
                setFormGrupoObs('')
                setFormGrupoExcluirDre(false)
                setModalGrupoOpen(true)
              }}
              className="text-xs h-8 gap-1 font-semibold border shadow-xs hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              <Plus
                className="w-3.5 h-3.5"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
              />
              Novo Grupo
            </Button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 font-semibold">Nome do Grupo</th>
                  <th className="p-2.5 font-semibold">Marca Vinculada</th>
                  <th className="p-2.5 font-semibold">Excluir DRE</th>
                  <th className="p-2.5 font-semibold">Observações</th>
                  <th className="p-2.5 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grupos.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-medium text-slate-900">{g.nome}</td>
                    <td className="p-2.5 text-slate-700">{g.marca}</td>
                    <td className="p-2.5 font-medium text-slate-700">
                      {g.excluir_dre ? 'Sim' : 'Não'}
                    </td>
                    <td className="p-2.5 text-slate-600">{g.observacoes || '—'}</td>
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setGrupoEdicao(g)
                            setFormGrupoNome(g.nome)
                            setFormGrupoMarca(g.marca)
                            setFormGrupoObs(g.observacoes || '')
                            setFormGrupoExcluirDre(Boolean(g.excluir_dre))
                            setModalGrupoOpen(true)
                          }}
                          className="h-7 w-7 text-slate-600 hover:text-slate-900"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            if (window.confirm(`Excluir o grupo ${g.nome}?`)) {
                              await excluirDespesaGrupo(g.id)
                              carregarDados()
                            }
                          }}
                          className="h-7 w-7 text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Legenda linear permanente */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600">
            Grupos marcados como Excluir do DRE saem do cálculo de despesas operacionais do DRE/ILO
            e continuam no fluxo de caixa, pagamentos e conciliação.
          </div>
        </div>
      )}

      {/* CONTEÚDO: ABA 3 - DESCRIÇÕES DE DESPESAS */}
      {abaAtiva === 'descricoes' && podeGerenciar && (
        <div className="space-y-4">
          <div
            className="flex items-center justify-between p-3 rounded-lg border shadow-xs text-xs transition-colors"
            style={{
              backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
              borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
          >
            <span
              className="text-xs font-medium"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            >
              Descrições padronizadas associadas a grupos, marcas e lojas aplicáveis.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setDescricaoEdicao(null)
                setFormDescNome('')
                setFormDescGrupoId(grupos[0]?.id || '')
                setFormDescMarcas('')
                setFormDescLojas('')
                setFormDescCodigos('')
                setFormDescVariacoes('')
                setModalDescricaoOpen(true)
              }}
              className="text-xs h-8 gap-1 font-semibold border shadow-xs hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              <Plus
                className="w-3.5 h-3.5"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
              />
              Nova Descrição
            </Button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 font-semibold">Descrição Padronizada</th>
                  <th className="p-2.5 font-semibold">Grupo(s)</th>
                  <th className="p-2.5 font-semibold">Marcas</th>
                  <th className="p-2.5 font-semibold">Lojas</th>
                  <th className="p-2.5 font-semibold">Cód. Original</th>
                  <th className="p-2.5 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {descricoes.map((d) => {
                  const grpNome = d.grupos_nomes?.join(', ') || d.expand?.grupo_id?.nome || '—'
                  const marcasNorm = normalizarArrayStrings(d.marcas)
                  const lojasNorm = normalizarArrayStrings(d.lojas_codigos)
                  const marcasStr = marcasNorm.length > 0 ? marcasNorm.join(', ') : 'Todas'
                  const lojasStr = lojasNorm.length > 0 ? lojasNorm.join(', ') : 'Todas'

                  return (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="p-2.5 font-medium text-slate-900">
                        {d.descricao_padronizada}
                      </td>
                      <td className="p-2.5 text-slate-700">{grpNome}</td>
                      <td className="p-2.5 text-slate-700">{marcasStr}</td>
                      <td className="p-2.5 text-slate-700">{lojasStr}</td>
                      <td className="p-2.5 text-slate-500 font-mono">
                        {d.codigos_originais || '—'}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setDescricaoEdicao(d)
                              setFormDescNome(d.descricao_padronizada)
                              setFormDescGrupoId(d.grupo_id || '')
                              setFormDescMarcas(normalizarArrayStrings(d.marcas).join(', '))
                              setFormDescLojas(normalizarArrayStrings(d.lojas_codigos).join(', '))
                              setFormDescCodigos(d.codigos_originais || '')
                              setFormDescVariacoes(d.variacoes_encontradas || '')
                              setModalDescricaoOpen(true)
                            }}
                            className="h-7 w-7 text-slate-600 hover:text-slate-900"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={async () => {
                              if (
                                window.confirm(`Excluir a descrição ${d.descricao_padronizada}?`)
                              ) {
                                await excluirDespesaDescricao(d.id)
                                carregarDados()
                              }
                            }}
                            className="h-7 w-7 text-rose-600 hover:text-rose-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTEÚDO: ABA 4 - FORNECEDORES */}
      {abaAtiva === 'fornecedores' && podeGerenciar && (
        <div className="space-y-4">
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border shadow-xs text-xs transition-colors"
            style={{
              backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
              borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
          >
            <div className="space-y-1">
              <span
                className="text-xs font-medium block"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
              >
                Fornecedores cadastrados e marcas/lojas vinculadas com saldo total em aberto
                atualizado.
              </span>
              <div className="flex items-center gap-2 text-xs">
                <span
                  className="font-semibold"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
                >
                  Exibir:
                </span>
                <button
                  type="button"
                  onClick={() => setFiltroAbaFornecedores('cmv')}
                  className="px-2.5 py-1 rounded text-xs font-semibold transition-all border shadow-xs"
                  style={{
                    backgroundColor:
                      filtroAbaFornecedores === 'cmv'
                        ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                        : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.7))',
                    color: 'var(--cor-cabecalho-texto, #000000)',
                    borderColor:
                      filtroAbaFornecedores === 'cmv'
                        ? 'var(--cor-cabecalho-borda, #d97706)'
                        : 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.5))',
                  }}
                >
                  CMV (
                  {
                    fornecedores.filter((f) => {
                      const aberto = totaisFornecedorAberto.get(f.id)
                      return (
                        (aberto && aberto.totalEmAberto > 0) ||
                        lancamentos.some(
                          (l) =>
                            l.fornecedor_id === f.id &&
                            (l.classificacao === 'CMV' || isLancamentoFornecedor(l)),
                        )
                      )
                    }).length
                  }
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroAbaFornecedores('todos')}
                  className="px-2.5 py-1 rounded text-xs font-semibold transition-all border shadow-xs"
                  style={{
                    backgroundColor:
                      filtroAbaFornecedores === 'todos'
                        ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                        : 'var(--cor-cabecalho-botao-inativo, rgba(251, 191, 36, 0.7))',
                    color: 'var(--cor-cabecalho-texto, #000000)',
                    borderColor:
                      filtroAbaFornecedores === 'todos'
                        ? 'var(--cor-cabecalho-borda, #d97706)'
                        : 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.5))',
                  }}
                >
                  Todos ({fornecedores.length})
                </button>
                <span
                  className="text-[11px] font-medium"
                  style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.75 }}
                >
                  {filtroAbaFornecedores === 'cmv'
                    ? 'Mostrando apenas fornecedores com movimento de CMV'
                    : 'Mostrando todos os fornecedores cadastrados'}
                </span>
              </div>
            </div>
            <Button
              size="sm"
              onClick={abrirCadastroFornecedor}
              className="text-xs h-8 gap-1 font-semibold border self-start sm:self-auto shadow-xs hover:opacity-90 transition-opacity"
              style={{
                backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: 'var(--cor-cabecalho-texto, #000000)',
              }}
            >
              <Plus
                className="w-3.5 h-3.5"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
              />
              Novo Fornecedor
            </Button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 font-semibold">Nome Padronizado</th>
                  <th className="p-2.5 font-semibold">CNPJ</th>
                  <th className="p-2.5 font-semibold text-right">Total em Aberto</th>
                  <th className="p-2.5 font-semibold">Contato</th>
                  <th className="p-2.5 font-semibold">Marcas</th>
                  <th className="p-2.5 font-semibold">Lojas</th>
                  <th className="p-2.5 font-semibold">Observações</th>
                  <th className="p-2.5 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fornecedoresExibicaoAba.map((f) => {
                  const dadosAberto = totaisFornecedorAberto.get(f.id)
                  const valorAberto = dadosAberto?.totalEmAberto || 0
                  const qtdParcAberto = dadosAberto?.qtdParcelas || 0

                  return (
                    <tr key={f.id} className="hover:bg-slate-50">
                      <td className="p-2.5 font-medium text-slate-900">{f.nome_padronizado}</td>
                      <td className="p-2.5 text-slate-600 font-mono">{f.cnpj || '—'}</td>
                      <td className="p-2.5 text-right font-mono whitespace-nowrap">
                        {valorAberto > 0 ? (
                          <div>
                            <span className="font-bold text-slate-900">
                              {formatBRL(valorAberto)}
                            </span>
                            <span className="text-[10px] text-slate-500 block leading-tight">
                              {qtdParcAberto} parc. pendente(s)
                            </span>
                          </div>
                        ) : (
                          <span className="text-emerald-700 font-medium">Em dia (R$ 0,00)</span>
                        )}
                      </td>
                      <td className="p-2.5 text-slate-600">{f.contato || '—'}</td>
                      <td className="p-2.5 text-slate-700">
                        {normalizarArrayStrings(f.marcas).length > 0
                          ? normalizarArrayStrings(f.marcas).join(', ')
                          : 'Todas'}
                      </td>
                      <td className="p-2.5 text-slate-700">
                        {normalizarArrayStrings(f.lojas_codigos).length > 0
                          ? normalizarArrayStrings(f.lojas_codigos).join(', ')
                          : 'Todas'}
                      </td>
                      <td className="p-2.5 text-slate-500 max-w-xs truncate" title={f.observacoes}>
                        {f.observacoes || '—'}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setFornecedorEdicao(f)
                              setFormFornNome(f.nome_padronizado)
                              setFormFornCnpj(f.cnpj || '')
                              setFormFornContato(f.contato || '')
                              setFormFornMarcas(normalizarArrayStrings(f.marcas).join(', '))
                              setFormFornLojas(normalizarArrayStrings(f.lojas_codigos).join(', '))
                              setFormFornObservacoes(f.observacoes || '')
                              setFormFornVariacoes(f.variacoes_encontradas || '')
                              setModalFornecedorOpen(true)
                            }}
                            className="h-7 w-7 text-slate-600 hover:text-slate-900"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={async () => {
                              if (window.confirm(`Excluir fornecedor ${f.nome_padronizado}?`)) {
                                await excluirDespesaFornecedor(f.id)
                                carregarDados()
                              }
                            }}
                            className="h-7 w-7 text-rose-600 hover:text-rose-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* (2) MODAL: LANÇAMENTO DE DESPESA (DRE) COM PARCELAMENTO EM ATÉ 6X */}
      <Dialog open={modalLancDespesaOpen} onOpenChange={setModalLancDespesaOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-600" />
              {lancDespesaEdicao ? 'Editar Despesa (DRE)' : 'Lançamento de Despesa (DRE)'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] font-semibold text-slate-700">Loja *</Label>
                <Select
                  value={formDespLojaId}
                  onValueChange={(val) => {
                    setFormDespLojaId(val)
                    setFormDespGrupoId('')
                    setFormDespDescricaoId('')
                  }}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojas.map((l) => (
                      <SelectItem key={l.id} value={l.id} className="text-xs">
                        {l.codigo} — {l.nome} ({identificarMarcaLoja(l)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-[11px] font-semibold text-slate-700">Classificação *</Label>
                <Select
                  value={formDespClassificacao}
                  onValueChange={(val) => setFormDespClassificacao(val as ClassificacaoDespesa)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Classificação" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Despesa" className="text-xs">
                      Despesa (DRE Operacional)
                    </SelectItem>
                    <SelectItem value="CMV" className="text-xs">
                      CMV
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* DATA DO LANÇAMENTO E DERIVAÇÃO DE COMPETÊNCIA */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-amber-600" />
                  Data do Lançamento *
                </Label>
                <Input
                  type="date"
                  value={formDespData}
                  onChange={(e) => {
                    const novaData = e.target.value
                    setFormDespData(novaData)
                    if (formDespQtdParcelas === 1) {
                      setFormDespPrimeiroVenc(novaData)
                      recalcularParcelasDespesa(
                        1,
                        formDespValor,
                        novaData,
                        formDespPeriodicidade,
                        formDespIntervaloDias,
                      )
                    }
                  }}
                  className="h-8 text-xs mt-1 font-mono"
                  required
                />
              </div>
              <div>
                <Label className="text-[11px] font-semibold text-slate-700">
                  Competência Derivada
                </Label>
                <div className="h-8 mt-1 px-2.5 flex items-center bg-slate-100 border border-slate-200 rounded text-xs font-mono font-bold text-slate-800">
                  {formDespData ? formDespData.slice(0, 7) : competenciaSelecionada}
                </div>
              </div>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Grupo da Despesa ({identificarMarcaLoja(lojaDespObj)}) *
              </Label>
              <Select
                value={formDespGrupoId}
                onValueChange={(val) => {
                  setFormDespGrupoId(val)
                  setFormDespDescricaoId('')
                }}
                disabled={!formDespLojaId}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione o grupo" />
                </SelectTrigger>
                <SelectContent>
                  {gruposValidosParaLojaDesp.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Descrição da Despesa *
              </Label>
              <Select
                value={formDespDescricaoId}
                onValueChange={setFormDespDescricaoId}
                disabled={!formDespLojaId || !formDespGrupoId}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione a descrição" />
                </SelectTrigger>
                <SelectContent>
                  {descricoesValidasParaLojaDesp.map((d) => (
                    <SelectItem key={d.id} value={d.id} className="text-xs">
                      {d.descricao_padronizada}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Valor Total da Despesa (R$) *
              </Label>
              <Input
                type="text"
                placeholder="Ex: 1.500,50"
                value={formDespValor}
                onChange={(e) => {
                  const val = e.target.value
                  setFormDespValor(val)
                  recalcularParcelasDespesa(
                    formDespQtdParcelas,
                    val,
                    formDespPrimeiroVenc,
                    formDespPeriodicidade,
                    formDespIntervaloDias,
                  )
                }}
                className="h-8 text-xs font-mono font-bold mt-1"
              />
            </div>

            {/* SEÇÃO DE PARCELAMENTO (ATÉ 6 PARCELAS). Na edição, mostra o detalhamento
                das parcelas reais gravadas (somente leitura) — mesmo com cabeçalho zerado. */}
            {lancDespesaEdicao ? (
              <EdicaoParcelasListagem
                parcelas={parcelasEdicaoModalAtual}
                formatBRL={formatBRL}
                onAlterarDataPagamento={handleAlterarDataPagamentoParcela}
              />
            ) : (
              <SecaoParcelamentoLancamento
                valorTotal={normalizarValorPtBR(formDespValor)}
                qtdParcelas={formDespQtdParcelas}
                setQtdParcelas={(n) => {
                  setFormDespQtdParcelas(n)
                  recalcularParcelasDespesa(
                    n,
                    formDespValor,
                    formDespPrimeiroVenc,
                    formDespPeriodicidade,
                    formDespIntervaloDias,
                  )
                }}
                dataPrimeiroVencimento={formDespPrimeiroVenc}
                setDataPrimeiroVencimento={(d) => {
                  setFormDespPrimeiroVenc(d)
                  recalcularParcelasDespesa(
                    formDespQtdParcelas,
                    formDespValor,
                    d,
                    formDespPeriodicidade,
                    formDespIntervaloDias,
                  )
                }}
                periodicidade={formDespPeriodicidade}
                setPeriodicidade={(p) => {
                  setFormDespPeriodicidade(p)
                  recalcularParcelasDespesa(
                    formDespQtdParcelas,
                    formDespValor,
                    formDespPrimeiroVenc,
                    p,
                    formDespIntervaloDias,
                  )
                }}
                intervaloDias={formDespIntervaloDias}
                setIntervaloDias={(d) => {
                  setFormDespIntervaloDias(d)
                  recalcularParcelasDespesa(
                    formDespQtdParcelas,
                    formDespValor,
                    formDespPrimeiroVenc,
                    formDespPeriodicidade,
                    d,
                  )
                }}
                parcelasPreview={formDespParcelasPreview}
                onAtualizarParcelaPreview={(idx, campo, val) => {
                  setFormDespParcelasPreview((prev) => {
                    const novo = [...prev]
                    novo[idx] = { ...novo[idx], [campo]: val }
                    return novo
                  })
                }}
                onRestaurarDivisaoAutomatica={() =>
                  recalcularParcelasDespesa(
                    formDespQtdParcelas,
                    formDespValor,
                    formDespPrimeiroVenc,
                    formDespPeriodicidade,
                    formDespIntervaloDias,
                  )
                }
                formatBRL={formatBRL}
              />
            )}

            {/* RATEIO ENTRE LOJAS — SOMENTE no modal de Despesa (DRE). O modal de
                Fornecedor (CMV) não recebe rateio e permanece intocado. */}
            {!lancDespesaEdicao?.rateio_id || carregandoRateioEdicao ? (
              <SecaoRateioLojas
                lojas={lojasRateioElegiveis}
                lojaPrincipalId={formDespLojaId}
                valorTotal={normalizarValorPtBR(formDespValor)}
                rateioLojas={rateioLojas}
                setRateioLojas={setRateioLojas}
                formatBRL={formatBRL}
                normalizarValorPtBR={normalizarValorPtBR}
              />
            ) : (
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600">
                Este lançamento faz parte de um lote de rateio entre lojas. Ajuste os valores das
                demais lojas acima para redistribuir — ao salvar, o lote inteiro é atualizado.
              </div>
            )}

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Observação</Label>
              <Input
                type="text"
                placeholder="Ex: Boleto de energia, taxa manutenção..."
                value={formDespObservacao}
                onChange={(e) => setFormDespObservacao(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            {lancDespesaEdicao && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-950">
                <Label className="text-[11px] font-bold text-amber-950 block">
                  Justificativa da Edição (Auditoria) *
                </Label>
                <Input
                  type="text"
                  placeholder="Informe o motivo da alteração de valor/dados..."
                  value={formDespMotivoAuditoria}
                  onChange={(e) => setFormDespMotivoAuditoria(e.target.value)}
                  className="h-8 text-xs bg-white mt-1 border-amber-300"
                />
                <span className="text-[10px] text-amber-800 block mt-1">
                  Valor anterior: R$ {lancDespesaEdicao.valor.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 flex-wrap sm:justify-between items-center">
            <div>
              {lancDespesaEdicao && podeGerenciar && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLancamentoParaTrocaLoja(lancDespesaEdicao)
                    setModalTrocarLojaOpen(true)
                  }}
                  className="text-xs h-8 text-slate-700 hover:text-slate-900 border-slate-300"
                >
                  Trocar loja
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalLancDespesaOpen(false)}
                className="text-xs h-8"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleSalvarLancamentoDespesa}
                disabled={salvandoDespesa}
                className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              >
                {salvandoDespesa ? 'Salvando...' : 'Salvar Despesa'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* (3) MODAL: LANÇAMENTO DE FORNECEDOR (CMV) COM PARCELAMENTO EM ATÉ 6X */}
      <Dialog open={modalLancFornecedorOpen} onOpenChange={setModalLancFornecedorOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-slate-800" />
              {lancFornecedorEdicao
                ? 'Editar Lançamento de Fornecedor (CMV)'
                : 'Lançamento de Fornecedor (CMV)'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] font-semibold text-slate-700">Loja *</Label>
                <Select
                  value={formFornLancLojaId}
                  onValueChange={(val) => {
                    setFormFornLancLojaId(val)
                    setFormFornLancFornecedorId('')
                  }}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojas.map((l) => (
                      <SelectItem key={l.id} value={l.id} className="text-xs">
                        {l.codigo} — {l.nome} ({identificarMarcaLoja(l)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-[11px] font-semibold text-slate-700">Classificação *</Label>
                <Select
                  value={formFornLancClassificacao}
                  onValueChange={(val) => setFormFornLancClassificacao(val as ClassificacaoDespesa)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Classificação" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CMV" className="text-xs">
                      CMV (Custo Mercadoria)
                    </SelectItem>
                    <SelectItem value="Despesa" className="text-xs">
                      Despesa
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* DATA DO LANÇAMENTO E DERIVAÇÃO DE COMPETÊNCIA */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-slate-700" />
                  Data do Lançamento *
                </Label>
                <Input
                  type="date"
                  value={formFornLancData}
                  onChange={(e) => {
                    const novaData = e.target.value
                    setFormFornLancData(novaData)
                    if (formFornQtdParcelas === 1) {
                      setFormFornPrimeiroVenc(novaData)
                      recalcularParcelasFornecedor(
                        1,
                        formFornLancValor,
                        novaData,
                        formFornPeriodicidade,
                        formFornIntervaloDias,
                      )
                    }
                  }}
                  className="h-8 text-xs mt-1 font-mono"
                  required
                />
              </div>
              <div>
                <Label className="text-[11px] font-semibold text-slate-700">
                  Competência Derivada
                </Label>
                <div className="h-8 mt-1 px-2.5 flex items-center bg-slate-100 border border-slate-200 rounded text-xs font-mono font-bold text-slate-800">
                  {formFornLancData ? formFornLancData.slice(0, 7) : competenciaSelecionada}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label className="text-[11px] font-semibold text-slate-700">
                  {permiteDigitacaoLivreFornecedor
                    ? `Fornecedor - digitar novo (${identificarMarcaLoja(lojaFornLancObj)}) *`
                    : `Fornecedor Pré-cadastrado (${identificarMarcaLoja(lojaFornLancObj)}) *`}
                </Label>
                {!permiteDigitacaoLivreFornecedor && (
                  <button
                    type="button"
                    onClick={() => setInlineNovoFornecedorOpen(true)}
                    className="text-[11px] text-blue-700 hover:underline font-semibold"
                  >
                    + Cadastrar Novo na Hora
                  </button>
                )}
              </div>
              {!permiteDigitacaoLivreFornecedor && fornecedoresValidosParaLoja.length > 0 && (
                <datalist id="datalist-fornecedores-loja">
                  {fornecedoresValidosParaLoja.map((f) => (
                    <option key={f.id} value={f.nome_padronizado} />
                  ))}
                </datalist>
              )}

              {permiteDigitacaoLivreFornecedor ? (
                <div className="space-y-1.5 mt-1">
                  <Input
                    type="text"
                    placeholder="Digite o nome do fornecedor livremente..."
                    value={formFornLancNomeLivre}
                    onChange={(e) => {
                      setFormFornLancNomeLivre(e.target.value)
                      setFormFornLancFornecedorId('')
                    }}
                    className="h-8 text-xs font-medium"
                    required
                  />
                  <span className="text-[10px] text-slate-500 block">
                    Loja sem fornecedores cadastrados: o nome digitado é cadastrado automaticamente
                    ao salvar.
                  </span>
                </div>
              ) : (
                <div className="space-y-1.5 mt-1">
                  <Select
                    value={formFornLancFornecedorId}
                    onValueChange={(v) => {
                      setFormFornLancFornecedorId(v)
                      setFormFornLancNomeLivre('')
                    }}
                    disabled={!formFornLancLojaId}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Selecione o fornecedor" />
                    </SelectTrigger>
                    <SelectContent>
                      {fornecedoresValidosParaLoja.map((f) => (
                        <SelectItem key={f.id} value={f.id} className="text-xs">
                          {f.nome_padronizado} {f.cnpj ? `(${f.cnpj})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="text"
                    placeholder="Ou digite um novo nome para cadastrar na hora..."
                    value={formFornLancNomeLivre}
                    onChange={(e) => {
                      setFormFornLancNomeLivre(e.target.value)
                      setFormFornLancFornecedorId('')
                    }}
                    list="datalist-fornecedores-loja"
                    className="h-8 text-xs font-medium"
                  />
                  <span className="text-[10px] text-slate-500 block">
                    Digite para buscar entre os cadastrados (sugestões abaixo do campo) — um nome
                    novo é cadastrado automaticamente ao salvar.
                  </span>
                </div>
              )}
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Valor Total do Pagamento / Fornecedor (R$) *
              </Label>
              <Input
                type="text"
                placeholder="Ex: 1.500,50"
                value={formFornLancValor}
                onChange={(e) => {
                  const val = e.target.value
                  setFormFornLancValor(val)
                  recalcularParcelasFornecedor(
                    formFornQtdParcelas,
                    val,
                    formFornPrimeiroVenc,
                    formFornPeriodicidade,
                    formFornIntervaloDias,
                  )
                }}
                className="h-8 text-xs font-mono font-bold mt-1"
              />
            </div>

            {/* SEÇÃO DE PARCELAMENTO FORNECEDOR (ATÉ 6 PARCELAS). Na edição, mostra o
                detalhamento das parcelas reais gravadas (somente leitura) — mesmo com
                cabeçalho com qtd_parcelas zerado. */}
            {lancFornecedorEdicao ? (
              <EdicaoParcelasListagem
                parcelas={parcelasEdicaoModalAtual}
                formatBRL={formatBRL}
                onAlterarDataPagamento={handleAlterarDataPagamentoParcela}
              />
            ) : (
              <SecaoParcelamentoLancamento
                valorTotal={normalizarValorPtBR(formFornLancValor)}
                qtdParcelas={formFornQtdParcelas}
                setQtdParcelas={(n) => {
                  setFormFornQtdParcelas(n)
                  recalcularParcelasFornecedor(
                    n,
                    formFornLancValor,
                    formFornPrimeiroVenc,
                    formFornPeriodicidade,
                    formFornIntervaloDias,
                  )
                }}
                dataPrimeiroVencimento={formFornPrimeiroVenc}
                setDataPrimeiroVencimento={(d) => {
                  setFormFornPrimeiroVenc(d)
                  recalcularParcelasFornecedor(
                    formFornQtdParcelas,
                    formFornLancValor,
                    d,
                    formFornPeriodicidade,
                    formFornIntervaloDias,
                  )
                }}
                periodicidade={formFornPeriodicidade}
                setPeriodicidade={(p) => {
                  setFormFornPeriodicidade(p)
                  recalcularParcelasFornecedor(
                    formFornQtdParcelas,
                    formFornLancValor,
                    formFornPrimeiroVenc,
                    p,
                    formFornIntervaloDias,
                  )
                }}
                intervaloDias={formFornIntervaloDias}
                setIntervaloDias={(d) => {
                  setFormFornIntervaloDias(d)
                  recalcularParcelasFornecedor(
                    formFornQtdParcelas,
                    formFornLancValor,
                    formFornPrimeiroVenc,
                    formFornPeriodicidade,
                    d,
                  )
                }}
                parcelasPreview={formFornParcelasPreview}
                onAtualizarParcelaPreview={(idx, campo, val) => {
                  setFormFornParcelasPreview((prev) => {
                    const novo = [...prev]
                    novo[idx] = { ...novo[idx], [campo]: val }
                    return novo
                  })
                }}
                onRestaurarDivisaoAutomatica={() =>
                  recalcularParcelasFornecedor(
                    formFornQtdParcelas,
                    formFornLancValor,
                    formFornPrimeiroVenc,
                    formFornPeriodicidade,
                    formFornIntervaloDias,
                  )
                }
                formatBRL={formatBRL}
              />
            )}

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Observação</Label>
              <Input
                type="text"
                placeholder="Ex: NF 9876, entrega de matéria-prima/mercadoria..."
                value={formFornLancObservacao}
                onChange={(e) => setFormFornLancObservacao(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            {lancFornecedorEdicao && (
              <div className="p-2.5 bg-slate-100 border border-slate-300 rounded text-slate-900">
                <Label className="text-[11px] font-bold text-slate-900 block">
                  Justificativa da Edição (Auditoria) *
                </Label>
                <Input
                  type="text"
                  placeholder="Informe o motivo da alteração no lançamento de fornecedor..."
                  value={formFornLancMotivoAuditoria}
                  onChange={(e) => setFormFornLancMotivoAuditoria(e.target.value)}
                  className="h-8 text-xs bg-white mt-1"
                />
                <span className="text-[10px] text-slate-600 block mt-1">
                  Valor anterior: R$ {lancFornecedorEdicao.valor.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 flex-wrap sm:justify-between items-center">
            <div>
              {lancFornecedorEdicao && podeGerenciar && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLancamentoParaTrocaLoja(lancFornecedorEdicao)
                    setModalTrocarLojaOpen(true)
                  }}
                  className="text-xs h-8 text-slate-700 hover:text-slate-900 border-slate-300"
                >
                  Trocar loja
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalLancFornecedorOpen(false)}
                className="text-xs h-8"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleSalvarLancamentoFornecedor}
                disabled={salvandoLancFornecedor}
                className="text-xs h-8 bg-slate-900 hover:bg-slate-800 text-white font-semibold"
              >
                {salvandoLancFornecedor ? 'Salvando...' : 'Salvar Fornecedor (CMV)'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SUB-MODAL INLINE: CADASTRAR NOVO FORNECEDOR NA HORA */}
      <Dialog open={inlineNovoFornecedorOpen} onOpenChange={setInlineNovoFornecedorOpen}>
        <DialogContent className="max-w-sm text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Cadastrar Novo Fornecedor na Hora
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Nome do Fornecedor *
              </Label>
              <Input
                type="text"
                placeholder="Ex: NOVO FORNECEDOR ALIMENTOS"
                value={inlineFornNome}
                onChange={(e) => setInlineFornNome(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">CNPJ (opcional)</Label>
              <Input
                type="text"
                placeholder="00.000.000/0000-00"
                value={inlineFornCnpj}
                onChange={(e) => setInlineFornCnpj(e.target.value)}
                className="h-8 text-xs mt-1 font-mono"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Contato / Telefone (opcional)
              </Label>
              <Input
                type="text"
                placeholder="(12) 99999-9999"
                value={inlineFornContato}
                onChange={(e) => setInlineFornContato(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setInlineNovoFornecedorOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleCadastrarFornecedorInline}
              disabled={salvandoInlineForn}
              className="text-xs h-8 bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              {salvandoInlineForn ? 'Salvando...' : 'Cadastrar e Selecionar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* (4) MODAL: CADASTRO/EDIÇÃO DE FORNECEDOR (CRUD GERAL) */}
      <Dialog open={modalFornecedorOpen} onOpenChange={setModalFornecedorOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {fornecedorEdicao ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Nome Padronizado / Razão Social *
              </Label>
              <Input
                type="text"
                placeholder="Ex: NOBELPACK EMBALAGENS"
                value={formFornNome}
                onChange={(e) => setFormFornNome(e.target.value)}
                className="h-8 text-xs mt-1"
                required
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">CNPJ</Label>
              <Input
                type="text"
                placeholder="00.000.000/0000-00"
                value={formFornCnpj}
                onChange={(e) => setFormFornCnpj(e.target.value)}
                className="h-8 text-xs mt-1 font-mono"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Contato / Telefone</Label>
              <Input
                type="text"
                placeholder="Ex: (12) 3600-0000 ou contato@fornecedor.com.br"
                value={formFornContato}
                onChange={(e) => setFormFornContato(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Marcas Aplicáveis (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: Cacau Show, Havaianas (ou deixe vazio para Todas)"
                value={formFornMarcas}
                onChange={(e) => setFormFornMarcas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Lojas Aplicáveis (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: L1, L2, L5 (ou deixe vazio para Todas)"
                value={formFornLojas}
                onChange={(e) => setFormFornLojas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Observações</Label>
              <Input
                type="text"
                placeholder="Ex: Chave PIX, conta bancária ou prazos acordados"
                value={formFornObservacoes}
                onChange={(e) => setFormFornObservacoes(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            {fornecedorEdicao && (
              <div>
                <Label className="text-[11px] font-semibold text-slate-700">
                  Variações Encontradas (Auditoria)
                </Label>
                <Input
                  type="text"
                  placeholder="Ex: NOBEL PACK; NOBELPACK EMBALAGENS LTDA"
                  value={formFornVariacoes}
                  onChange={(e) => setFormFornVariacoes(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalFornecedorOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleSalvarFornecedor}
              disabled={salvandoFornecedor}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              {salvandoFornecedor ? 'Salvando...' : 'Salvar Fornecedor'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: IMPORTAR PLANILHA DE DESPESAS E BOLETOS */}
      <ModalImportarDespesasEBoletos
        open={modalImportarOpen}
        onOpenChange={setModalImportarOpen}
        lojas={lojas}
        grupos={grupos}
        descricoes={descricoes}
        fornecedores={fornecedores}
        usuarioId={user?.id}
        usuarioNome={user?.name || user?.email || 'Usuário'}
        onImportadoSucesso={carregarDados}
      />

      {/* MODAL: TROCAR LOJA DO LANÇAMENTO (PROPAGAÇÃO COMPLETA PARA O BOLETO E TODAS AS PARCELAS) */}
      <ModalTrocarLojaLancamento
        open={modalTrocarLojaOpen}
        onOpenChange={setModalTrocarLojaOpen}
        lancamento={lancamentoParaTrocaLoja}
        lojas={lojas}
        usuarioId={user?.id || pb.authStore.record?.id || pb.authStore.model?.id}
        onSucesso={async (novaLoja, lancAtualizado) => {
          // 1. Atualiza estado local de lançamentos imediatamente
          setLancamentos((prev) =>
            prev.map((item) =>
              item.id === lancAtualizado.id
                ? {
                    ...item,
                    ...lancAtualizado,
                    loja_id: novaLoja.id,
                    expand: {
                      ...item.expand,
                      loja_id: novaLoja,
                    },
                  }
                : item,
            ),
          )

          // 2. Atualiza estado de parcelas na agenda imediatamente
          setParcelasAgenda((prev) =>
            prev.map((p) =>
              p.lancamento_id === lancAtualizado.id
                ? {
                    ...p,
                    loja_id: novaLoja.id,
                    expand: {
                      ...p.expand,
                      loja_id: novaLoja,
                    },
                  }
                : p,
            ),
          )

          // 2.1 Atualiza estado local da aba Pagos (parcelasCaixaGrade) imediatamente
          setParcelasCaixaGrade((prev) =>
            prev.map((item) =>
              item.lancamentoId === lancAtualizado.id
                ? {
                    ...item,
                    lojaId: novaLoja.id,
                  }
                : item,
            ),
          )

          // 3. Atualiza formulários de edição abertos, caso estejam em exibição
          if (lancDespesaEdicao && lancDespesaEdicao.id === lancAtualizado.id) {
            setFormDespLojaId(novaLoja.id)
            setLancDespesaEdicao((prev) =>
              prev
                ? {
                    ...prev,
                    loja_id: novaLoja.id,
                    expand: { ...prev.expand, loja_id: novaLoja },
                  }
                : null,
            )
            setModalLancDespesaOpen(false)
          }

          if (lancFornecedorEdicao && lancFornecedorEdicao.id === lancAtualizado.id) {
            setFormFornLancLojaId(novaLoja.id)
            setLancFornecedorEdicao((prev) =>
              prev
                ? {
                    ...prev,
                    loja_id: novaLoja.id,
                    expand: { ...prev.expand, loja_id: novaLoja },
                  }
                : null,
            )
            setModalLancFornecedorOpen(false)
          }

          // 4. Invalida cache da grade ano e recarrega dados de caixa/resumo em paralelo
          setVersaoGradeAno((v) => v + 1)
          invalidarCacheParcelasPagas()
          await Promise.all([
            carregarAgendaEFornecedoresAberto(),
            carregarParcelasCaixaDaGrade(),
            carregarResumoDreCards(lojas),
          ]).catch((errRecarga) => {
            console.warn('Aviso ao recarregar dados após troca de loja:', errRecarga)
          })
        }}
      />

      {/* MODAL: CONFIRMAR EXCLUSÃO DEFINITIVA DO LANÇAMENTO E DE SUAS PARCELAS */}
      <ModalConfirmarExclusaoLancamento
        open={modalExcluirLancamentoOpen}
        onOpenChange={setModalExcluirLancamentoOpen}
        lancamento={lancamentoParaExclusao}
        lojas={lojas}
        usuarioId={user?.id || pb.authStore.record?.id || pb.authStore.model?.id}
        usuarioNome={user?.name || user?.email || 'Usuário'}
        onSucesso={handleExclusaoSucesso}
      />

      {/* MODAL: HISTÓRICO DE AUDITORIA DO LANÇAMENTO */}
      <Dialog open={modalAuditoriaOpen} onOpenChange={setModalAuditoriaOpen}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              Trilha de Auditoria do Lançamento
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 py-2 max-h-72 overflow-y-auto">
            {lancamentoAuditoria?.historico_auditoria &&
            lancamentoAuditoria.historico_auditoria.length > 0 ? (
              lancamentoAuditoria.historico_auditoria.map((item, idx) => (
                <div
                  key={idx}
                  className="p-2.5 bg-slate-50 border border-slate-200 rounded space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {item.usuario_nome || 'Usuário'}
                    </span>
                    <span>{new Date(item.data).toLocaleString('pt-BR')}</span>
                  </div>
                  <div className="text-slate-700 text-xs">{item.detalhes}</div>
                  {item.valor_anterior !== undefined && (
                    <div className="text-[10px] text-slate-500 font-mono">
                      Valor anterior: R$ {item.valor_anterior.toFixed(2)} → Novo: R${' '}
                      {(item.valor_novo || 0).toFixed(2)}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="text-slate-500 text-center py-4">Nenhum evento registrado.</p>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalAuditoriaOpen(false)}
              className="text-xs h-8"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CRUD GRUPO */}
      <Dialog open={modalGrupoOpen} onOpenChange={setModalGrupoOpen}>
        <DialogContent className="max-w-sm text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {grupoEdicao ? 'Editar Grupo' : 'Novo Grupo de Despesas'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Nome do Grupo</Label>
              <Input
                type="text"
                placeholder="Ex: Custo de ocupação"
                value={formGrupoNome}
                onChange={(e) => setFormGrupoNome(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Marca Vinculada</Label>
              <Select
                value={formGrupoMarca}
                onValueChange={(v) => setFormGrupoMarca(v as MarcaDespesa)}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cacau Show" className="text-xs">
                    Cacau Show
                  </SelectItem>
                  <SelectItem value="Havaianas" className="text-xs">
                    Havaianas
                  </SelectItem>
                  <SelectItem value="Pingo Doce" className="text-xs">
                    Pingo Doce
                  </SelectItem>
                  <SelectItem value="Under Down" className="text-xs">
                    Under Down
                  </SelectItem>
                  <SelectItem value="Todas" className="text-xs">
                    Todas as Marcas
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Observações</Label>
              <Input
                type="text"
                value={formGrupoObs}
                onChange={(e) => setFormGrupoObs(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div className="pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-slate-800 select-none">
                <input
                  type="checkbox"
                  checked={formGrupoExcluirDre}
                  onChange={(e) => setFormGrupoExcluirDre(e.target.checked)}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 h-4 w-4"
                />
                <span className="text-xs font-semibold">Excluir do DRE</span>
              </label>
              <p className="text-[10px] text-slate-500 mt-1 pl-6">
                Despesas deste grupo saem do cômputo de despesas operacionais do DRE/ILO (ex.:
                saídas de sócios). Continuam no fluxo de caixa e pagamentos.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalGrupoOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!formGrupoNome.trim()) return
                if (grupoEdicao) {
                  await atualizarDespesaGrupo(grupoEdicao.id, {
                    nome: formGrupoNome,
                    marca: formGrupoMarca,
                    observacoes: formGrupoObs,
                    excluir_dre: formGrupoExcluirDre,
                  })
                } else {
                  await criarDespesaGrupo({
                    nome: formGrupoNome,
                    marca: formGrupoMarca,
                    observacoes: formGrupoObs,
                    excluir_dre: formGrupoExcluirDre,
                  })
                }
                setModalGrupoOpen(false)
                carregarDados()
              }}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CRUD DESCRIÇÃO */}
      <Dialog open={modalDescricaoOpen} onOpenChange={setModalDescricaoOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {descricaoEdicao ? 'Editar Descrição de Despesa' : 'Nova Descrição de Despesa'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Descrição Padronizada
              </Label>
              <Input
                type="text"
                placeholder="Ex: Aluguel fixo Loja"
                value={formDescNome}
                onChange={(e) => setFormDescNome(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Grupo Principal</Label>
              <Select value={formDescGrupoId} onValueChange={setFormDescGrupoId}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione o grupo" />
                </SelectTrigger>
                <SelectContent>
                  {grupos.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.nome} ({g.marca})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Marcas Aplicáveis (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: Cacau Show, Havaianas"
                value={formDescMarcas}
                onChange={(e) => setFormDescMarcas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Lojas Aplicáveis (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: L1, L2, L4, L5"
                value={formDescLojas}
                onChange={(e) => setFormDescLojas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Códigos Originais</Label>
              <Input
                type="text"
                placeholder="Ex: 600"
                value={formDescCodigos}
                onChange={(e) => setFormDescCodigos(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Variações Encontradas (Auditoria)
              </Label>
              <Input
                type="text"
                placeholder="Ex: Aluguel Fixo; Aluguel minimo"
                value={formDescVariacoes}
                onChange={(e) => setFormDescVariacoes(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalDescricaoOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!formDescNome.trim()) return
                const marcasArr = normalizarArrayStrings(formDescMarcas)
                const lojasArr = normalizarArrayStrings(formDescLojas)

                if (descricaoEdicao) {
                  await atualizarDespesaDescricao(descricaoEdicao.id, {
                    descricao_padronizada: formDescNome,
                    grupo_id: formDescGrupoId || null,
                    marcas: marcasArr,
                    lojas_codigos: lojasArr,
                    codigos_originais: formDescCodigos,
                    variacoes_encontradas: formDescVariacoes,
                  })
                } else {
                  await criarDespesaDescricao({
                    descricao_padronizada: formDescNome,
                    grupo_id: formDescGrupoId || null,
                    marcas: marcasArr,
                    lojas_codigos: lojasArr,
                    codigos_originais: formDescCodigos,
                    variacoes_encontradas: formDescVariacoes,
                  })
                }
                setModalDescricaoOpen(false)
                carregarDados()
              }}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Despesas
