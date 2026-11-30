import React, { useCallback, useEffect, useState, useMemo, useRef } from 'react'
import * as XLSX from 'xlsx'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  aplicarMascaraDataBr,
  normalizarEntradaDataBr,
  validarDataBr,
  converterDataBrParaIso,
  formatarDataIsoParaBr,
  extrairParteDataIso,
} from '@/lib/datasBr'
import {
  CartaoEmpresaCompetencia,
  CartaoEmpresaLancamento,
  CartaoEmpresaFornecedor,
  listarCompetenciasCartao,
  listarLancamentosCartao,
  listarFornecedoresCartao,
  criarFornecedorCartao,
  obterOuCriarFornecedorPorNome,
  importarFornecedoresCartaoXlsx,
  obterOuCriarCompetenciaCartao,
  criarLancamentoCartao,
  atualizarLancamentoCartao,
  excluirLancamentoCartao,
  enquadrarLancamentoCartao,
  fecharCompetenciaCartao,
  atualizarFornecedorCartao,
  excluirFornecedorCartao,
  sincronizarFornecedoresDosLancamentos,
  backfillDespesasAuditadasCompetencia,
  isFornecedorCombustivel,
  obterResumoZeramentoFornecedores,
  zerarFornecedoresSemLancamento,
  TipoEnquadramentoCartao,
  ClassificacaoEnquadramentoCartao,
} from '@/services/cartaoEmpresaService'
import {
  listarDespesasGrupos,
  listarDespesasDescricoes,
  listarDespesasFornecedores,
} from '@/services/despesas'
import { mesmoNomeFornecedor } from '@/services/cartaoEmpresaService'
import type { DespesaGrupo, DespesaDescricao, DespesaFornecedor, Loja } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Calendar as CalendarPicker } from '@/components/ui/calendar'
import { ptBR } from 'date-fns/locale'
import { Checkbox } from '@/components/ui/checkbox'
import {
  CreditCard,
  Plus,
  FileText,
  Paperclip,
  CheckCircle,
  Lock,
  Calendar,
  Building,
  DollarSign,
  AlertCircle,
  Download,
  Trash2,
  Edit,
  ShieldCheck,
  Search,
  Upload,
  Users,
  CalendarIcon,
} from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { normalizarDestinoAuditoria } from '@/services/destinoAuditoria'

type OrdenacaoCampoCartao = 'data' | 'fornecedor' | 'valor'
interface OrdenacaoCartaoGrade {
  campo: OrdenacaoCampoCartao
  direcao: 'asc' | 'desc'
}

// Cabeçalho de coluna com ordenação clicável (texto linear, indicador discreto de seta)
function CabecalhoOrdenavelCartao({
  campo,
  label,
  ordenacao,
  onOrdenar,
  className,
}: {
  campo: OrdenacaoCampoCartao
  label: string
  ordenacao: OrdenacaoCartaoGrade | null
  onOrdenar: (campo: OrdenacaoCampoCartao) => void
  className?: string
}) {
  const ativo = ordenacao?.campo === campo
  const direcao = ativo ? ordenacao!.direcao : null
  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onOrdenar(campo)}
        className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-slate-900 transition-colors"
        title="Clique para ordenar (alterna crescente/descendente)"
      >
        {label}
        <span className="text-[9px] font-normal not-italic text-slate-400" aria-hidden="true">
          {ativo ? (direcao === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  )
}

// Gera opções de competência para o seletor: últimos 24 meses + 6 meses futuros (cruzando ano), ordem cronológica
function gerarCompetenciasRecentes(): string[] {
  const comps: string[] = []
  const hoje = new Date()
  for (let i = 6; i >= -23; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    comps.push(`${yyyy}-${mm}`)
  }
  return comps
}

const formatarMoeda = (val?: number) => {
  if (val === undefined || val === null || isNaN(val)) return 'R$ 0,00'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
}

export default function CartaoEmpresa() {
  const { user, can, isAdmin, perfil } = useAuth()

  // Usuários de loja NÃO acessam este módulo
  const isFinanceiro = isAdmin || perfil === 'Financeiro' || perfil === 'Auxiliar Financeiro'
  const isCompras = perfil === 'Responsável pelas Compras' || perfil === 'Compras'
  const podeLancar = isCompras || isFinanceiro || can('cartao_empresa', 'criar')
  const podeAuditar = isFinanceiro || can('cartao_empresa', 'editar')
  const podeFechar = isFinanceiro || isAdmin

  // Competência selecionada (padrão mês atual)
  const [competenciaSelecionada, setCompetenciaSelecionada] = useState<string>(() => {
    const hoje = new Date()
    return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
  })

  const [competenciaInfo, setCompetenciaInfo] = useState<CartaoEmpresaCompetencia | null>(null)
  const [lancamentos, setLancamentos] = useState<CartaoEmpresaLancamento[]>([])
  const [carregando, setCarregando] = useState<boolean>(true)

  // Dados auxiliares de apoio
  const [lojas, setLojas] = useState<Loja[]>([])
  const [fornecedoresCartao, setFornecedoresCartao] = useState<CartaoEmpresaFornecedor[]>([])
  const [grupos, setGrupos] = useState<DespesaGrupo[]>([])
  const [descricoes, setDescricoes] = useState<DespesaDescricao[]>([])

  // Filtros de busca na lista
  const [filtroTexto, setFiltroTexto] = useState<string>('')
  const [filtroStatus, setFiltroStatus] = useState<string>('todos')

  // Ordenação clicável do cabeçalho da grade (apenas visual, não muda o banco)
  const [ordenacaoGrade, setOrdenacaoGrade] = useState<OrdenacaoCartaoGrade | null>(null)

  // Modais de Criação / Edição de Lançamento
  const [modalLancamentoAberto, setModalLancamentoAberto] = useState<boolean>(false)
  const [lancamentoEdicao, setLancamentoEdicao] = useState<CartaoEmpresaLancamento | null>(null)

  // Formulário de Lançamento
  const [formLancData, setFormLancData] = useState<string>('')
  const [formLancFornecedorId, setFormLancFornecedorId] = useState<string>('')
  const [formLancFornecedorNome, setFormLancFornecedorNome] = useState<string>('')
  const [formLancValor, setFormLancValor] = useState<string>('')
  const [formLancKm, setFormLancKm] = useState<string>('')
  const [formLancNfNumero, setFormLancNfNumero] = useState<string>('')
  const [formLancNfArquivo, setFormLancNfArquivo] = useState<File | null>(null)
  const [formLancDescricao, setFormLancDescricao] = useState<string>('')
  const [formLancLojasMarcadas, setFormLancLojasMarcadas] = useState<Record<string, boolean>>({})
  const [salvandoLancamento, setSalvandoLancamento] = useState<boolean>(false)
  // Data digitada no formato visível dd/mm/aaaa (converte para ISO apenas ao salvar)
  const [formLancDataBr, setFormLancDataBr] = useState<string>('')
  const [formLancDataErro, setFormLancDataErro] = useState<string>('')
  // Popover do calendário do campo Data da Compra
  const [calendarioAberto, setCalendarioAberto] = useState<boolean>(false)
  const dataCalendario = useMemo(() => {
    if (!formLancData) return undefined
    const [ano, mes, dia] = formLancData.split('-').map(Number)
    if (!ano || !mes || !dia) return undefined
    return new Date(ano, mes - 1, dia)
  }, [formLancData])

  // Modal de Auditoria e Enquadramento (Financeiro)
  const [modalAuditoriaAberto, setModalAuditoriaAberto] = useState<boolean>(false)
  const [lancamentoParaAuditar, setLancamentoParaAuditar] =
    useState<CartaoEmpresaLancamento | null>(null)
  const [auditClassificacao, setAuditClassificacao] =
    useState<ClassificacaoEnquadramentoCartao>('Despesa')
  const [auditTipo, setAuditTipo] = useState<TipoEnquadramentoCartao>('despesa')
  const [auditGrupoId, setAuditGrupoId] = useState<string>('')
  const [auditDescricaoId, setAuditDescricaoId] = useState<string>('')
  const [auditLojasMarcadas, setAuditLojasMarcadas] = useState<Record<string, boolean>>({})
  const [auditObservacoes, setAuditObservacoes] = useState<string>('')
  const [salvandoAuditoria, setSalvandoAuditoria] = useState<boolean>(false)
  // Fornecedor de CMV (DRE) escolhido no modal de auditoria: '' = automático
  const [auditFornecedorCmvId, setAuditFornecedorCmvId] = useState<string>('')
  const [fornecedoresDre, setFornecedoresDre] = useState<DespesaFornecedor[]>([])

  // Modal de Gerenciamento / Importação de Fornecedores do Cartão
  const [modalFornecedoresAberto, setModalFornecedoresAberto] = useState<boolean>(false)
  const [novoFornNome, setNovoFornNome] = useState<string>('')
  const [novoFornCnpj, setNovoFornCnpj] = useState<string>('')
  const [salvandoFornManual, setSalvandoFornManual] = useState<boolean>(false)
  const [importandoXlsx, setImportandoXlsx] = useState<boolean>(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Estado para exclusão individual de fornecedor do cartão
  const [fornParaExcluir, setFornParaExcluir] = useState<CartaoEmpresaFornecedor | null>(null)
  const [modalExcluirFornAberto, setModalExcluirFornAberto] = useState<boolean>(false)
  const [excluindoForn, setExcluindoForn] = useState<boolean>(false)

  // Estado para edição de fornecedor do cartão (renomear/desativar, com confirmação)
  const [fornParaEditar, setFornParaEditar] = useState<CartaoEmpresaFornecedor | null>(null)
  const [modalEditarFornAberto, setModalEditarFornAberto] = useState<boolean>(false)
  const [editFornNome, setEditFornNome] = useState<string>('')
  const [editFornAtivo, setEditFornAtivo] = useState<boolean>(true)
  const [salvandoEdicaoForn, setSalvandoEdicaoForn] = useState<boolean>(false)

  // Estado para zeramento da lista de fornecedores do cartão (Admin / Financeiro)
  const [modalZerarFornAberto, setModalZerarFornAberto] = useState<boolean>(false)
  const [zerandoForn, setZerandoForn] = useState<boolean>(false)
  const [carregandoResumoZerar, setCarregandoResumoZerar] = useState<boolean>(false)
  const [resumoZerar, setResumoZerar] = useState<{
    total: number
    excluirQtd: number
    preservarQtd: number
  } | null>(null)
  // Progresso da fila de exclusão em lote do zeramento (anti-429)
  const [progressoZerarAberto, setProgressoZerarAberto] = useState<boolean>(false)
  const [progressoZerarFeitos, setProgressoZerarFeitos] = useState<number>(0)
  const [progressoZerarFalhas, setProgressoZerarFalhas] = useState<number>(0)
  const [progressoZerarTotal, setProgressoZerarTotal] = useState<number>(0)

  // Sincronização retroativa de fornecedores digitados em lançamentos
  const [sincronizandoFornecedores, setSincronizandoFornecedores] = useState<boolean>(false)
  const [resumoSincronizacao, setResumoSincronizacao] = useState<{
    cadastrosCriados: number
    lancamentosVinculados: number
  } | null>(null)

  // Modal de Confirmação de Fechamento da Competência
  const [modalConfirmarFechamento, setModalConfirmarFechamento] = useState<boolean>(false)
  const [fechandoCompetencia, setFechandoCompetencia] = useState<boolean>(false)

  // Modal de Exclusão
  const [modalExcluirAberto, setModalExcluirAberto] = useState<boolean>(false)
  const [idExclusao, setIdExclusao] = useState<string | null>(null)

  // Carrega lojas, fornecedores próprios do cartão, grupos e descrições na montagem
  const carregarFornecedoresCartao = async () => {
    try {
      const lista = await listarFornecedoresCartao()
      setFornecedoresCartao(lista)
    } catch (err) {
      console.error('Erro ao carregar fornecedores do cartão:', err)
    }
  }

  useEffect(() => {
    async function carregarAuxiliares() {
      try {
        const [lojasRes, fornCartaoRes, gruposRes, descRes, fornDreRes] = await Promise.all([
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
          listarFornecedoresCartao(),
          listarDespesasGrupos().catch(() => []),
          listarDespesasDescricoes().catch(() => []),
          // Ativos + inativos: o inativo que já está no lançamento não pode perder o vínculo
          listarDespesasFornecedores(false).catch(() => [] as DespesaFornecedor[]),
        ])
        setLojas(lojasRes)
        setFornecedoresCartao(fornCartaoRes)
        setGrupos(gruposRes)
        setDescricoes(descRes)
        setFornecedoresDre(fornDreRes)
      } catch (err) {
        console.error('Erro ao carregar dados auxiliares:', err)
      }
    }
    carregarAuxiliares()
  }, [])

  // Sincronização retroativa: cria cadastros para fornecedores digitados em lançamentos antigos
  // e preenche fornecedor_cartao_id nos lançamentos. Idempotente (no-op se nada a fazer).
  const rodarSincronizacaoFornecedores = async (silencioso: boolean) => {
    if (sincronizandoFornecedores) return
    setSincronizandoFornecedores(true)
    try {
      const resumo = await sincronizarFornecedoresDosLancamentos({
        usuario_id: user?.id,
        usuario_nome: user?.name,
      })
      if (resumo.cadastrosCriados > 0 || resumo.lancamentosVinculados > 0) {
        setResumoSincronizacao(resumo)
        await carregarFornecedoresCartao()
        await carregarDadosCompetencia(competenciaSelecionada)
        if (!silencioso) {
          toast({
            title: 'Sincronização concluída',
            description: `${resumo.cadastrosCriados} cadastro(s) criado(s) e ${resumo.lancamentosVinculados} lançamento(s) vinculado(s).`,
          })
        }
      } else if (!silencioso) {
        setResumoSincronizacao(null)
        toast({
          title: 'Nada a sincronizar',
          description:
            'Todos os fornecedores digitados em lançamentos já estão cadastrados e vinculados.',
        })
      }
    } catch (err) {
      console.error('Erro na sincronização de fornecedores dos lançamentos:', err)
      if (!silencioso) {
        toast({
          title: 'Erro na sincronização',
          description: 'Falha ao sincronizar fornecedores dos lançamentos.',
          variant: 'destructive',
        })
      }
    } finally {
      setSincronizandoFornecedores(false)
    }
  }

  // Roda uma vez automaticamente ao carregar a página (silencioso, idempotente)
  useEffect(() => {
    rodarSincronizacaoFornecedores(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // BACKFILL idempotente ao carregar a tela: lançamentos Auditados com despesas_geradas_ids
  // vazio e lojas_ids preenchido ganham as despesas/CMV rateadas que ficaram faltando
  // (falha silenciosa antiga do fornecedor do cartão). Sem alterar parcela Paga nem fechamento.
  const rodarBackfillDespesas = useCallback(
    async (competencia: string, silencioso: boolean) => {
      try {
        const resumo = await backfillDespesasAuditadasCompetencia({
          competencia,
          usuario_id: user?.id,
          usuario_nome: user?.name,
        })
        if (resumo.despesasCriadas > 0 || resumo.falhas.length > 0) {
          await carregarDadosCompetencia(competencia)
          if (resumo.despesasCriadas > 0) {
            toast({
              title: 'Despesas recuperadas',
              description: `${resumo.despesasCriadas} despesa(s) rateada(s) faltante(s) foram geradas na DRE (competência ${competencia}).`,
            })
          }
          if (resumo.falhas.length > 0 && !silencioso) {
            toast({
              title: 'Despesa não gerada na DRE',
              description: resumo.falhas.map((f) => f.mensagem).join(' | '),
              variant: 'destructive',
            })
          }
        }
      } catch (err) {
        console.error('Erro no backfill de despesas auditadas:', err)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.name],
  )

  useEffect(() => {
    if (competenciaSelecionada) {
      rodarBackfillDespesas(competenciaSelecionada, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competenciaSelecionada])

  // Carrega a competência atual e seus lançamentos
  const carregarDadosCompetencia = async (comp: string) => {
    setCarregando(true)
    try {
      const compInfo = await obterOuCriarCompetenciaCartao(comp)
      setCompetenciaInfo(compInfo)
      const lancs = await listarLancamentosCartao(comp)
      setLancamentos(lancs)
    } catch (err) {
      console.error('Erro ao carregar competência do cartão:', err)
      toast({
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar os lançamentos do cartão para a competência.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    if (competenciaSelecionada) {
      carregarDadosCompetencia(competenciaSelecionada)
    }
  }, [competenciaSelecionada])

  const competenciaEstaFechada = competenciaInfo?.status === 'Fechada'

  // Abrir Modal de Novo Lançamento
  const abrirNovoLancamento = () => {
    setLancamentoEdicao(null)
    const hojeStr = new Date().toISOString().slice(0, 10)
    // Se a competência selecionada for diferente do mês atual, usa o primeiro dia da competência
    const [anoComp, mesComp] = competenciaSelecionada.split('-')
    const dataInicial = hojeStr.startsWith(competenciaSelecionada)
      ? hojeStr
      : `${anoComp}-${mesComp}-01`

    setFormLancData(dataInicial)
    setFormLancDataBr(formatarDataIsoParaBr(dataInicial))
    setFormLancDataErro('')
    setFormLancFornecedorId('')
    setFormLancFornecedorNome('')
    setFormLancValor('')
    setFormLancKm('')
    setFormLancNfNumero('')
    setFormLancNfArquivo(null)
    setFormLancDescricao('')
    // Inicia todas as lojas desmarcadas
    const checks: Record<string, boolean> = {}
    lojas.forEach((l) => {
      checks[l.id] = false
    })
    setFormLancLojasMarcadas(checks)
    setModalLancamentoAberto(true)
  }

  // Abrir Modal de Edição de Lançamento
  const abrirEdicaoLancamento = (lanc: CartaoEmpresaLancamento) => {
    if (competenciaEstaFechada) {
      toast({
        title: 'Competência fechada',
        description: 'Lançamentos de competência fechada não podem mais ser editados.',
        variant: 'destructive',
      })
      return
    }
    setLancamentoEdicao(lanc)
    setFormLancData(extrairParteDataIso(lanc.data))
    setFormLancDataBr(formatarDataIsoParaBr(lanc.data))
    setFormLancDataErro('')
    // Pré-preenche o select com o fornecedor do CARTÃO (cartao_empresa_fornecedores),
    // nunca com fornecedor_id (relation de despesas_fornecedores)
    setFormLancFornecedorId(lanc.fornecedor_cartao_id || '')
    setFormLancFornecedorNome(lanc.fornecedor_nome || '')
    setFormLancValor(String(lanc.valor || ''))
    setFormLancKm(
      lanc.quilometragem !== undefined && lanc.quilometragem !== null
        ? String(lanc.quilometragem)
        : '',
    )
    setFormLancNfNumero(lanc.nf_numero || '')
    setFormLancNfArquivo(null)
    setFormLancDescricao(lanc.descricao || '')
    const checks: Record<string, boolean> = {}
    lojas.forEach((l) => {
      checks[l.id] = (lanc.lojas_ids || []).includes(l.id)
    })
    setFormLancLojasMarcadas(checks)
    setModalLancamentoAberto(true)
  }

  // Toggle de todas as lojas
  const marcarTodasLojas = (marcar: boolean) => {
    const checks: Record<string, boolean> = {}
    lojas.forEach((l) => {
      checks[l.id] = marcar
    })
    setFormLancLojasMarcadas(checks)
  }

  // Salvar Lançamento (Criar ou Atualizar)
  const salvarLancamento = async (e: React.FormEvent) => {
    e.preventDefault()
    // Valida a data digitada no formato brasileiro dd/mm/aaaa (rejeita 31/02, campos incompletos etc.)
    if (!validarDataBr(formLancDataBr)) {
      setFormLancDataErro(
        formLancDataBr.trim() ? 'Data inválida — confira dia, mês e ano (formato dd/mm/aaaa).' : '',
      )
      if (formLancDataBr.trim()) {
        toast({
          title: 'Data inválida',
          description: `A data "${formLancDataBr.trim()}" não é uma data real. Informe no formato dd/mm/aaaa (ex: 15/01/2026).`,
          variant: 'destructive',
        })
        return
      }
    } else {
      setFormLancDataErro('')
    }
    if (!formLancData) {
      toast({
        title: 'Campo obrigatório',
        description: 'Informe a data da compra.',
        variant: 'destructive',
      })
      return
    }
    const valorNum = parseFloat(formLancValor.replace(',', '.'))
    if (isNaN(valorNum) || valorNum <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor numérico válido.',
        variant: 'destructive',
      })
      return
    }
    if (!formLancFornecedorNome && !formLancFornecedorId) {
      toast({
        title: 'Fornecedor obrigatório',
        description: 'Selecione ou informe o fornecedor.',
        variant: 'destructive',
      })
      return
    }
    // Converte a data visível dd/mm/aaaa para ISO aaaa-mm-dd (formato gravado no banco)
    const dataIso = converterDataBrParaIso(formLancDataBr)
    if (!dataIso) {
      toast({
        title: 'Data inválida',
        description: 'Informe uma data real no formato dd/mm/aaaa.',
        variant: 'destructive',
      })
      return
    }

    const lojasSelecionadasIds = Object.keys(formLancLojasMarcadas).filter(
      (id) => formLancLojasMarcadas[id],
    )
    if (lojasSelecionadasIds.length === 0) {
      toast({
        title: 'Destinação por loja obrigatória',
        description: 'Selecione ao menos 1 loja de destinação para este gasto.',
        variant: 'destructive',
      })
      return
    }

    const lojasSelecionadasNomes = lojasSelecionadasIds
      .map((id) => lojas.find((l) => l.id === id)?.codigo || '')
      .filter(Boolean)

    // Title Case padronizado apenas no submit (nunca no onChange, para não engolir
    // espaços/hífens/barras enquanto o usuário digita)
    const nomePadronizado = capitalizarTitulo(formLancFornecedorNome.trim())
    const kmNum = formLancKm.trim() !== '' ? parseFloat(formLancKm.replace(',', '.')) : null
    const quilometragem = kmNum !== null && !isNaN(kmNum) && kmNum > 0 ? kmNum : null

    setSalvandoLancamento(true)
    try {
      if (lancamentoEdicao) {
        await atualizarLancamentoCartao({
          id: lancamentoEdicao.id,
          data: dataIso,
          fornecedor_cartao_id: formLancFornecedorId || null,
          fornecedor_nome: nomePadronizado,
          valor: valorNum,
          quilometragem,
          nf_numero: formLancNfNumero,
          nf_anexo: formLancNfArquivo,
          descricao: formLancDescricao,
          lojas_ids: lojasSelecionadasIds,
          lojas_nomes: lojasSelecionadasNomes,
          usuario_id: user?.id,
          usuario_nome: user?.name,
        })
        toast({
          title: 'Lançamento atualizado',
          description: 'Gasto no cartão atualizado com sucesso.',
        })
      } else {
        // Fornecedor digitado livremente (sem seleção do select) vira cadastro automático:
        // cria (ou reutiliza) o registro em cartao_empresa_fornecedores e vincula ao lançamento
        let fornecedorIdFinal = formLancFornecedorId
        if (!fornecedorIdFinal && nomePadronizado) {
          const fornecedorAuto = await obterOuCriarFornecedorPorNome(nomePadronizado)
          if (fornecedorAuto) {
            fornecedorIdFinal = fornecedorAuto.id
            await carregarFornecedoresCartao()
          }
        }
        await criarLancamentoCartao({
          competencia: competenciaSelecionada,
          data: dataIso,
          fornecedor_cartao_id: fornecedorIdFinal || null,
          fornecedor_nome: nomePadronizado,
          valor: valorNum,
          quilometragem,
          nf_numero: formLancNfNumero,
          nf_anexo: formLancNfArquivo,
          descricao: formLancDescricao,
          lojas_ids: lojasSelecionadasIds,
          lojas_nomes: lojasSelecionadasNomes,
          usuario_id: user?.id,
          usuario_nome: user?.name,
        })
        toast({
          title: 'Lançamento registrado',
          description: 'Compra no cartão salva com sucesso.',
        })
      }
      setModalLancamentoAberto(false)
      await carregarDadosCompetencia(competenciaSelecionada)
    } catch (err: any) {
      console.error('Erro ao salvar lançamento:', err)
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Falha ao gravar lançamento do cartão.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLancamento(false)
    }
  }

  // Fornecedores de CMV para o select da auditoria: ativos primeiro, ordenados por nome;
  // inativos ficam no fim (o inativo já vinculado ao lançamento continua selecionável).
  const fornecedoresDreOrdenados = useMemo(() => {
    const porNome = (a: { nome_padronizado?: string }, b: { nome_padronizado?: string }) =>
      (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR')
    return [...fornecedoresDre].sort((a, b) => {
      if (a.ativo !== b.ativo) return a.ativo ? -1 : 1
      return porNome(a, b)
    })
  }, [fornecedoresDre])

  // Abrir Modal de Auditoria/Enquadramento pelo Financeiro
  const abrirAuditoria = (lanc: CartaoEmpresaLancamento) => {
    if (competenciaEstaFechada) {
      toast({
        title: 'Competência fechada',
        description: 'Lançamentos de competência fechada não podem mais ser auditados.',
        variant: 'destructive',
      })
      return
    }
    setLancamentoParaAuditar(lanc)
    const classifAtual = lanc.classificacao || 'Despesa'
    setAuditClassificacao(classifAtual)
    setAuditTipo(classifAtual === 'CMV' ? 'fornecedor' : 'despesa')
    setAuditGrupoId(lanc.grupo_id || '')
    setAuditDescricaoId(lanc.descricao_id || '')

    // Fornecedor de CMV: pré-seleciona o fornecedor resolvido do lançamento —
    // fornecedor_id quando aponta para a DRE (despesas_fornecedores), senão o
    // cadastro da DRE de mesmo nome normalizado; '' = automático (auto-cadastro).
    const idValidoDre = (lanc.fornecedor_id || '').trim()
    if (idValidoDre && fornecedoresDre.some((f) => f.id === idValidoDre)) {
      setAuditFornecedorCmvId(idValidoDre)
    } else {
      const porNome = fornecedoresDre.find((f) =>
        mesmoNomeFornecedor(f.nome_padronizado || '', lanc.fornecedor_nome || ''),
      )
      setAuditFornecedorCmvId(porNome?.id || '')
    }

    // Inicializa as lojas marcadas conforme a destinação atual do lançamento
    const checks: Record<string, boolean> = {}
    lojas.forEach((l) => {
      checks[l.id] = (lanc.lojas_ids || []).includes(l.id)
    })
    setAuditLojasMarcadas(checks)
    setAuditObservacoes((lanc as any).destino_auditoria || '')
    setModalAuditoriaAberto(true)
  }

  // Toggle de todas as lojas na auditoria
  const marcarTodasLojasAuditoria = (marcar: boolean) => {
    const checks: Record<string, boolean> = {}
    lojas.forEach((l) => {
      checks[l.id] = marcar
    })
    setAuditLojasMarcadas(checks)
  }

  // Salvar Auditoria/Enquadramento e Destinação por loja
  const salvarAuditoria = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lancamentoParaAuditar) return

    if (auditClassificacao === 'Despesa' && !auditGrupoId) {
      toast({
        title: 'Grupo obrigatório',
        description: 'Para enquadramento como Despesa, selecione o grupo de despesas.',
        variant: 'destructive',
      })
      return
    }

    const lojasSelecionadasIds = Object.keys(auditLojasMarcadas).filter(
      (id) => auditLojasMarcadas[id],
    )
    if (lojasSelecionadasIds.length === 0) {
      toast({
        title: 'Destinação por loja obrigatória',
        description: 'Selecione ao menos 1 loja de destinação para este lançamento.',
        variant: 'destructive',
      })
      return
    }

    const lojasSelecionadasNomes = lojasSelecionadasIds
      .map((id) => lojas.find((l) => l.id === id)?.codigo || '')
      .filter(Boolean)

    setSalvandoAuditoria(true)
    try {
      const resAuditoria = await enquadrarLancamentoCartao({
        id: lancamentoParaAuditar.id,
        classificacao: auditClassificacao,
        tipo_enquadramento: auditClassificacao === 'CMV' ? 'fornecedor' : 'despesa',
        grupo_id: auditClassificacao === 'Despesa' ? auditGrupoId : null,
        descricao_id: auditClassificacao === 'Despesa' ? auditDescricaoId : null,
        lojas_ids: lojasSelecionadasIds,
        lojas_nomes: lojasSelecionadasNomes,
        destino_auditoria: auditObservacoes.trim() || null,
        fornecedor_id: auditClassificacao === 'CMV' ? auditFornecedorCmvId || null : null,
        usuario_id: user?.id,
        usuario_nome: user?.name,
      })
      toast({
        title: 'Auditoria concluída',
        description: `Lançamento enquadrado com sucesso como ${auditClassificacao} com destinação atualizada.`,
      })
      if (resAuditoria?.aviso_despesa_nao_gerada) {
        toast({
          title: 'Despesa não gerada na DRE',
          description: `Despesa não gerada na DRE: ${resAuditoria.aviso_despesa_nao_gerada}`,
          variant: 'destructive',
        })
      }
      setModalAuditoriaAberto(false)
      await carregarDadosCompetencia(competenciaSelecionada)
    } catch (err: any) {
      console.error('Erro ao auditar lançamento:', err)
      toast({
        title: 'Erro ao auditar',
        description: err.message || 'Falha ao salvar auditoria do lançamento.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoAuditoria(false)
    }
  }

  // Abrir modal de confirmação de exclusão individual de fornecedor
  const abrirExclusaoFornecedor = (forn: CartaoEmpresaFornecedor) => {
    setFornParaExcluir(forn)
    setModalExcluirFornAberto(true)
  }

  // Executar exclusão individual com regra de proteção de vínculo
  const confirmarExclusaoFornecedor = async () => {
    if (!fornParaExcluir) return
    setExcluindoForn(true)
    try {
      // Admin/Financeiro: exclusão forçada mesmo com lançamentos vinculados
      // (os lançamentos permanecem apenas com o nome em texto, sem vínculo)
      const res = await excluirFornecedorCartao(fornParaExcluir.id, fornParaExcluir.nome, {
        forcar: isFinanceiro,
        usuario_id: user?.id,
        usuario_nome: user?.name,
      })
      toast({
        title: 'Fornecedor excluído',
        description:
          res.lancamentosVinculados && res.lancamentosVinculados > 0
            ? `Fornecedor '${fornParaExcluir.nome}' removido. ${res.lancamentosVinculados} lançamento(s) continuam com o nome em texto, sem vínculo.`
            : `Fornecedor '${fornParaExcluir.nome}' removido com sucesso.`,
      })
      setModalExcluirFornAberto(false)
      setFornParaExcluir(null)
      await carregarFornecedoresCartao()
    } catch (err: any) {
      console.error('Erro ao excluir fornecedor:', err)
      toast({
        title: 'Exclusão bloqueada',
        description:
          err.message ||
          'Este fornecedor possui lançamentos no Cartão da Empresa e não pode ser excluído.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoForn(false)
    }
  }

  // Abrir modal de confirmação do zeramento da lista
  const abrirModalZerarFornecedores = async () => {
    setCarregandoResumoZerar(true)
    setModalZerarFornAberto(true)
    try {
      const resumo = await obterResumoZeramentoFornecedores()
      setResumoZerar({
        total: resumo.total,
        excluirQtd: resumo.excluirQtd,
        preservarQtd: resumo.preservarQtd,
      })
    } catch (err: any) {
      console.error('Erro ao obter resumo do zeramento:', err)
      toast({
        title: 'Erro ao analisar fornecedores',
        description: err.message || 'Falha ao verificar lançamentos vinculados.',
        variant: 'destructive',
      })
      setModalZerarFornAberto(false)
    } finally {
      setCarregandoResumoZerar(false)
    }
  }

  // Executar o zeramento: padrão preserva fornecedores com lançamentos;
  // Admin/Financeiro pode "Zerar tudo" (forcar), inclusive com lançamentos vinculados
  const confirmarZerarFornecedores = async (forcar: boolean) => {
    setZerandoForn(true)
    setProgressoZerarAberto(true)
    setProgressoZerarFeitos(0)
    setProgressoZerarFalhas(0)
    setProgressoZerarTotal(0)
    try {
      const resultado = await zerarFornecedoresSemLancamento({
        forcar,
        usuario_id: user?.id,
        usuario_nome: user?.name,
        onProgresso: (feitos, total, falhas) => {
          setProgressoZerarTotal(total)
          setProgressoZerarFeitos(feitos)
          setProgressoZerarFalhas(falhas)
        },
      })
      const textoFalhas =
        resultado.totalFalhas > 0
          ? ` ATENÇÃO: ${resultado.totalFalhas} item(ns) não puderam ser excluídos após novas tentativas — aguarde alguns instantes e repita o zeramento para concluir.`
          : ''
      toast({
        title: 'Lista de fornecedores zerada',
        description: forcar
          ? `${resultado.totalExcluidos} fornecedor(es) excluído(s) no zeramento total (inclusive com lançamentos vinculados).${textoFalhas}`
          : `${resultado.totalExcluidos} fornecedor(es) excluído(s). ${resultado.totalPreservados} fornecedor(es) com lançamentos vinculados foram preservados.${textoFalhas}`,
      })
      setModalZerarFornAberto(false)
      setResumoZerar(null)
      await carregarFornecedoresCartao()
    } catch (err: any) {
      console.error('Erro ao zerar fornecedores:', err)
      toast({
        title: 'Erro ao zerar lista',
        description: err.message || 'Falha ao remover fornecedores sem lançamentos.',
        variant: 'destructive',
      })
    } finally {
      setZerandoForn(false)
    }
  }

  // Abrir modal de edição de fornecedor (renomear/desativar)
  const abrirEdicaoFornecedor = (f: CartaoEmpresaFornecedor) => {
    setFornParaEditar(f)
    setEditFornNome(f.nome)
    setEditFornAtivo(f.ativo !== false)
    setModalEditarFornAberto(true)
  }

  // Salvar edição do fornecedor: renomeia e/ou desativa/reativa (com auditoria)
  const confirmarEdicaoFornecedor = async () => {
    if (!fornParaEditar) return
    const nomeLimpo = capitalizarTitulo(editFornNome.trim())
    if (!nomeLimpo) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome do fornecedor.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoEdicaoForn(true)
    try {
      await atualizarFornecedorCartao({
        id: fornParaEditar.id,
        nome: nomeLimpo,
        ativo: editFornAtivo,
        usuario_id: user?.id,
        usuario_nome: user?.name,
      })
      toast({
        title: 'Fornecedor atualizado',
        description: `Fornecedor salvo como '${nomeLimpo}'${
          editFornAtivo ? '' : ' (desativado — deixa de aparecer na seleção de lançamentos)'
        }.`,
      })
      setModalEditarFornAberto(false)
      setFornParaEditar(null)
      // Recarrega a lista de fornecedores e os lançamentos da competência,
      // para que o nome novo reflita imediatamente na grade
      await carregarFornecedoresCartao()
      await carregarDadosCompetencia(competenciaSelecionada)
    } catch (err: any) {
      console.error('Erro ao editar fornecedor:', err)
      toast({
        title: 'Erro ao salvar edição',
        description: err.message || 'Falha ao atualizar o fornecedor.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoEdicaoForn(false)
    }
  }

  // Cadastro Manual de Fornecedor no painel próprio
  const handleCadastrarFornecedorManual = async (e: React.FormEvent) => {
    e.preventDefault()
    const nomeLimpo = capitalizarTitulo(novoFornNome.trim())
    if (!nomeLimpo) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome do fornecedor.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoFornManual(true)
    try {
      await criarFornecedorCartao({
        nome: nomeLimpo,
        cnpj: novoFornCnpj.trim() || undefined,
      })
      toast({
        title: 'Fornecedor salvo',
        description: `Fornecedor '${nomeLimpo}' cadastrado com sucesso na lista do Cartão.`,
      })
      setNovoFornNome('')
      setNovoFornCnpj('')
      await carregarFornecedoresCartao()
    } catch (err: any) {
      console.error('Erro ao cadastrar fornecedor:', err)
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Falha ao cadastrar fornecedor.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoFornManual(false)
    }
  }

  // Importação de Fornecedores via Planilha XLSX (Coluna B)
  const handleImportarXlsxFornecedores = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setImportandoXlsx(true)
    try {
      const buffer = await file.arrayBuffer()
      const resultado = await importarFornecedoresCartaoXlsx(buffer)
      toast({
        title: 'Importação de Fornecedores Concluída',
        description:
          `${resultado.novosCriados} novo(s) fornecedor(es) cadastrado(s) da Coluna B (${resultado.jaExistentes} já existiam). ` +
          (resultado.ignoradosNumericos > 0
            ? `${resultado.ignoradosNumericos} linha(s) com valores numéricos foram ignoradas.`
            : ''),
      })
      await carregarFornecedoresCartao()
    } catch (err: any) {
      console.error('Erro ao importar XLSX:', err)
      toast({
        title: 'Erro na importação',
        description: err.message || 'Falha ao processar a planilha XLSX.',
        variant: 'destructive',
      })
    } finally {
      setImportandoXlsx(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  // Confirmar e Executar Fechamento da Competência
  const executarFechamentoCompetencia = async () => {
    setFechandoCompetencia(true)
    try {
      const res = await fecharCompetenciaCartao({
        competencia: competenciaSelecionada,
        usuario_id: user?.id,
        usuario_nome: user?.name,
        lojasCadastradas: lojas,
      })
      toast({
        title: 'Competência Fechada com Sucesso!',
        description:
          `${res.totalProcessados} lançamento(s) processado(s) e ${res.totalDespesasCriadas} despesa(s) gerada(s) por loja na DRE.` +
          (res.falhasGeracao > 0
            ? ` ATENÇÃO: ${res.falhasGeracao} despesa(s) não puderam ser geradas na DRE (verificar na tela de Despesas).`
            : ''),
      })
      if (res.falhasGeracao > 0) {
        toast({
          title: 'Despesa não gerada na DRE',
          description: `${res.falhasGeracao} geração(ões) de despesa falharam durante o fechamento. Verifique os lançamentos afetados na DRE da competência.`,
          variant: 'destructive',
        })
      }
      setModalConfirmarFechamento(false)
      await rodarBackfillDespesas(competenciaSelecionada, true)
      await carregarDadosCompetencia(competenciaSelecionada)
    } catch (err: any) {
      console.error('Erro ao fechar competência:', err)
      toast({
        title: 'Falha no fechamento',
        description: err.message || 'Erro ao fechar competência do cartão.',
        variant: 'destructive',
      })
    } finally {
      setFechandoCompetencia(false)
    }
  }

  // Confirmar Exclusão
  const confirmarExclusao = async () => {
    if (!idExclusao) return
    try {
      await excluirLancamentoCartao(idExclusao)
      toast({ title: 'Lançamento excluído', description: 'Registro removido com sucesso.' })
      setModalExcluirAberto(false)
      setIdExclusao(null)
      await carregarDadosCompetencia(competenciaSelecionada)
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir',
        description: err.message || 'Não foi possível excluir o lançamento.',
        variant: 'destructive',
      })
    }
  }

  // Filtro dos lançamentos exibidos na grade
  const lancamentosFiltrados = useMemo(() => {
    return lancamentos.filter((lanc) => {
      if (filtroStatus !== 'todos' && lanc.status !== filtroStatus) {
        return false
      }
      if (filtroTexto.trim()) {
        const termo = filtroTexto.toLowerCase()
        const forn = (lanc.fornecedor_nome || '').toLowerCase()
        const desc = (lanc.descricao || '').toLowerCase()
        const nf = (lanc.nf_numero || '').toLowerCase()
        const dataBr = formatarDataIsoParaBr(lanc.data).toLowerCase()
        if (
          !forn.includes(termo) &&
          !desc.includes(termo) &&
          !nf.includes(termo) &&
          !dataBr.includes(termo)
        ) {
          return false
        }
      }
      return true
    })
  }, [lancamentos, filtroStatus, filtroTexto])

  // Aplica a ordenação escolhida no cabeçalho sobre a lista já filtrada.
  // Sem ordenação clicada, mantém a padrão por data (mais recente primeiro).
  const lancamentosOrdenados = useMemo(() => {
    const lista = [...lancamentosFiltrados]
    if (!ordenacaoGrade) {
      lista.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
      return lista
    }
    const { campo, direcao } = ordenacaoGrade
    const fator = direcao === 'asc' ? 1 : -1
    lista.sort((a, b) => {
      if (campo === 'data') {
        return a.data < b.data ? -fator : a.data > b.data ? fator : 0
      }
      if (campo === 'valor') {
        return ((a.valor || 0) - (b.valor || 0)) * fator
      }
      const nomeA = (a.fornecedor_nome || '').toLocaleLowerCase('pt-BR')
      const nomeB = (b.fornecedor_nome || '').toLocaleLowerCase('pt-BR')
      return nomeA.localeCompare(nomeB, 'pt-BR') * fator
    })
    return lista
  }, [lancamentosFiltrados, ordenacaoGrade])

  // Alterna a direção da ordenação ao clicar no cabeçalho (asc na 1ª vez, desc depois)
  const alternarOrdenacao = (campo: OrdenacaoCampoCartao) => {
    setOrdenacaoGrade((atual) => {
      if (!atual || atual.campo !== campo) {
        const inicial = campo === 'data' ? 'desc' : 'asc'
        return { campo, direcao: inicial }
      }
      if (atual.direcao === 'asc') {
        return { campo, direcao: 'desc' }
      }
      return { campo, direcao: 'asc' }
    })
  }

  // Cálculos consolidados da competência
  const totalCompetencia = useMemo(() => {
    return lancamentos.reduce((acc, cur) => acc + (cur.valor || 0), 0)
  }, [lancamentos])

  const totalAuditados = useMemo(() => {
    return lancamentos.filter((l) => l.status === 'Auditado').length
  }, [lancamentos])

  const descricoesFiltradasPorGrupo = useMemo(() => {
    if (!auditGrupoId) return descricoes
    return descricoes.filter((d) => d.grupo_id === auditGrupoId)
  }, [descricoes, auditGrupoId])

  // Consumo mensal de combustível: total gasto, total de km e consumo R$/km
  // dos lançamentos de fornecedor de combustível com km preenchida na competência.
  // Lançamentos sem km ficam fora da conta e entram no aviso (semKm).
  const resumoCombustivel = useMemo(() => {
    const abastecimentos = lancamentos.filter(
      (l) => isFornecedorCombustivel(l.fornecedor_nome) && (l.valor || 0) > 0,
    )
    const comKm = abastecimentos.filter(
      (l) => l.quilometragem !== undefined && l.quilometragem !== null && l.quilometragem > 0,
    )
    const totalGasto = comKm.reduce((acc, cur) => acc + (cur.valor || 0), 0)
    const totalKm = comKm.reduce((acc, cur) => acc + (cur.quilometragem || 0), 0)
    const consumoPorKm = totalKm > 0 ? totalGasto / totalKm : null
    return {
      qtdComKm: comKm.length,
      totalGasto,
      totalKm,
      consumoPorKm,
      semKm: abastecimentos.length - comKm.length,
    }
  }, [lancamentos])

  // Exportação XLSX da competência selecionada (mesmo padrão das abas de compras/pagos)
  const exportarExcelCompetencia = () => {
    const nomeDescricaoEnquadramento = (id?: string | null) => {
      if (!id) return '—'
      const d = descricoes.find((x) => x.id === id)
      return d?.descricao_padronizada || '—'
    }

    const dados = lancamentosOrdenados.map((lanc) => ({
      Data: formatarDataIsoParaBr(lanc.data),
      Fornecedor: lanc.fornecedor_nome || '—',
      Descrição: lanc.descricao || '—',
      NF: lanc.nf_numero ? `NF ${lanc.nf_numero}` : 'S/N',
      Valor: lanc.valor || 0,
      Classificação: lanc.classificacao || 'Pendente',
      'Tipo de enquadramento': lanc.tipo_enquadramento
        ? lanc.tipo_enquadramento === 'fornecedor'
          ? 'Fornecedor'
          : 'Despesa'
        : 'Pendente',
      Grupo: lanc.expand?.grupo_id?.nome || '—',
      'Descrição do enquadramento': nomeDescricaoEnquadramento(lanc.descricao_id),
      Destinação: (lanc.lojas_nomes || []).join(', ') || `${(lanc.lojas_ids || []).length} loja(s)`,
      Status: lanc.status as string,
      'Auditado por': lanc.auditado_por_nome || '—',
      'Auditado em': lanc.auditado_em
        ? new Date(lanc.auditado_em).toLocaleString('pt-BR', {
            dateStyle: 'short',
            timeStyle: 'short',
          })
        : '—',
    }))

    // Linhas de totais: quantidade e valor geral e por classificação
    const totalDespesa = lancamentos.filter((l) => l.classificacao === 'Despesa')
    const totalCmv = lancamentos.filter((l) => l.classificacao === 'CMV')
    const linhaTotal = (
      rotulo: string,
      itens: CartaoEmpresaLancamento[],
    ): (typeof dados)[number] => ({
      Data: rotulo,
      Fornecedor: `${itens.length} lançamento(s)`,
      Descrição: '',
      NF: '',
      Valor: itens.reduce((acc, cur) => acc + (cur.valor || 0), 0),
      Classificação: '',
      'Tipo de enquadramento': '',
      Grupo: '',
      'Descrição do enquadramento': '',
      Destinação: '',
      Status: '',
      'Auditado por': '',
      'Auditado em': '',
    })
    dados.push(linhaTotal('TOTAL GERAL', lancamentos))
    dados.push(linhaTotal('TOTAL DESPESA', totalDespesa))
    dados.push(linhaTotal('TOTAL CMV', totalCmv))

    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.json_to_sheet(dados, {
      skipHeader: false,
    })

    // Formatar a coluna Valor (índice 4) com formato monetário nativo
    const colValorIndex = 4
    for (let r = 1; r < dados.length; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colValorIndex })
      const cell = ws[cellRef]
      if (cell && typeof cell.v === 'number') {
        cell.z = 'R$ #,##0.00'
      }
    }

    ws['!cols'] = [
      { wch: 12 }, // Data
      { wch: 28 }, // Fornecedor
      { wch: 34 }, // Descrição
      { wch: 14 }, // NF
      { wch: 14 }, // Valor
      { wch: 13 }, // Classificação
      { wch: 20 }, // Tipo de enquadramento
      { wch: 26 }, // Grupo
      { wch: 30 }, // Descrição do enquadramento
      { wch: 30 }, // Destinação
      { wch: 14 }, // Status
      { wch: 18 }, // Auditado por
      { wch: 18 }, // Auditado em
    ]

    XLSX.utils.book_append_sheet(wb, ws, 'Cartão Empresa')
    XLSX.writeFile(wb, `CartaoEmpresa_${competenciaSelecionada}.xlsx`)
    toast({
      title: 'Excel exportado',
      description: `CartaoEmpresa_${competenciaSelecionada}.xlsx gerado com ${lancamentos.length} lançamento(s).`,
    })
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho do Módulo */}
      <div className="border-b pb-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-slate-700" />
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
              Cartão da Empresa
            </h1>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            Comprovação mensal de compras com cartão de crédito corporativo, auditoria financeira e
            rateio automático na DRE por loja.
          </p>
        </div>

        {/* Seletor de Competência e Ações */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-700">Competência:</span>
            <Select
              value={competenciaSelecionada}
              onValueChange={(val) => setCompetenciaSelecionada(val)}
            >
              <SelectTrigger className="w-36 h-9 text-xs font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {gerarCompetenciasRecentes().map((c) => (
                  <SelectItem key={c} value={c} className="text-xs">
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Exportar Excel da competência */}
          <Button
            onClick={exportarExcelCompetencia}
            size="sm"
            variant="outline"
            disabled={lancamentos.length === 0}
            className="h-9 gap-1.5 text-xs text-slate-700 hover:bg-slate-100"
            title="Exportar lançamentos da competência para Excel"
          >
            <Download className="w-4 h-4" />
            Exportar Excel
          </Button>

          {/* Gerenciar Fornecedores do Cartão */}
          <Button
            onClick={() => setModalFornecedoresAberto(true)}
            size="sm"
            variant="outline"
            className="h-9 gap-1.5 text-xs text-slate-700 hover:bg-slate-100"
          >
            <Users className="w-4 h-4" />
            Fornecedores ({fornecedoresCartao.length})
          </Button>

          {podeLancar && !competenciaEstaFechada && (
            <Button
              onClick={abrirNovoLancamento}
              size="sm"
              className="h-9 gap-1.5 text-xs bg-slate-900 text-white hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" />
              Novo Lançamento
            </Button>
          )}

          {podeFechar && !competenciaEstaFechada && lancamentos.length > 0 && (
            <Button
              onClick={() => setModalConfirmarFechamento(true)}
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 text-xs border-emerald-600 text-emerald-700 hover:bg-emerald-50"
            >
              <Lock className="w-4 h-4" />
              Fechar Competência
            </Button>
          )}
        </div>
      </div>

      {/* Régua Linear de Status e Resumo (Texto linear, sem badges) */}
      <div className="bg-white border rounded-lg p-4 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs text-slate-700">
        <div>
          <span className="font-semibold text-slate-500 block">Status da Competência</span>
          <span className="text-sm font-bold text-slate-900 mt-0.5 block">
            {competenciaEstaFechada ? 'Fechada (Imutável)' : competenciaInfo?.status || 'Aberta'}
          </span>
          {competenciaEstaFechada && competenciaInfo?.fechado_por_nome && (
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Fechado por {competenciaInfo.fechado_por_nome}
            </span>
          )}
        </div>

        <div>
          <span className="font-semibold text-slate-500 block">Total de Compras</span>
          <span className="text-sm font-bold text-slate-900 mt-0.5 block">
            {formatarMoeda(totalCompetencia)}
          </span>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {lancamentos.length} compra(s) registrada(s)
          </span>
        </div>

        <div>
          <span className="font-semibold text-slate-500 block">Progresso da Auditoria</span>
          <span className="text-sm font-bold text-slate-900 mt-0.5 block">
            {totalAuditados} de {lancamentos.length} auditados
          </span>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {lancamentos.length - totalAuditados === 0
              ? 'Todos os itens auditados'
              : `${lancamentos.length - totalAuditados} pendente(s) de enquadramento`}
          </span>
        </div>

        <div>
          <span className="font-semibold text-slate-500 block">Consumo de Combustível</span>
          {resumoCombustivel.qtdComKm > 0 ? (
            <span className="text-sm font-bold text-slate-900 mt-0.5 block">
              {formatarMoeda(resumoCombustivel.consumoPorKm ?? 0)}/km
            </span>
          ) : (
            <span className="text-sm font-bold text-slate-400 mt-0.5 block">—</span>
          )}
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {resumoCombustivel.qtdComKm > 0
              ? `${formatarMoeda(resumoCombustivel.totalGasto)} em ${resumoCombustivel.totalKm.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km`
              : 'Nenhum abastecimento com km informada'}
          </span>
          {resumoCombustivel.semKm > 0 && (
            <span className="text-[11px] text-amber-700 block mt-0.5">
              {resumoCombustivel.semKm} lançamento(s) de combustível sem km informada
            </span>
          )}
        </div>
      </div>
      {/* Linha extra de resumo detalhado quando há combustível com km */}
      {resumoCombustivel.qtdComKm > 0 && (
        <div className="bg-white border rounded-lg p-4 text-xs text-slate-700 flex flex-col md:flex-row md:items-center gap-4">
          <span>
            Total gasto em combustível:{' '}
            <strong className="text-slate-900">
              {formatarMoeda(resumoCombustivel.totalGasto)}
            </strong>
          </span>
          <span>
            Total de quilometragem:{' '}
            <strong className="text-slate-900">
              {resumoCombustivel.totalKm.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km
            </strong>
          </span>
          <span>
            Consumo médio (R$ por km):{' '}
            <strong className="text-slate-900">
              {formatarMoeda(resumoCombustivel.consumoPorKm ?? 0)}/km
            </strong>
          </span>
          {resumoCombustivel.semKm > 0 && (
            <span className="text-amber-700">
              {resumoCombustivel.semKm} abastecimento(s) sem km ficaram fora da conta
            </span>
          )}
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
          <Input
            value={filtroTexto}
            onChange={(e) => setFiltroTexto(e.target.value)}
            placeholder="Buscar por fornecedor, NF ou descrição..."
            className="pl-8 h-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end">
          <span className="text-slate-600 font-medium">Status do lançamento:</span>
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger className="w-40 h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos" className="text-xs">
                Todos ({lancamentos.length})
              </SelectItem>
              <SelectItem value="Lancado" className="text-xs">
                Lançado ({lancamentos.filter((l) => l.status === 'Lancado').length})
              </SelectItem>
              <SelectItem value="Em auditoria" className="text-xs">
                Em auditoria ({lancamentos.filter((l) => l.status === 'Em auditoria').length})
              </SelectItem>
              <SelectItem value="Auditado" className="text-xs">
                Auditado ({lancamentos.filter((l) => l.status === 'Auditado').length})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Grade de Lançamentos */}
      <div className="bg-white border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b text-slate-700 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <CabecalhoOrdenavelCartao
                  campo="data"
                  label="Data"
                  ordenacao={ordenacaoGrade}
                  onOrdenar={alternarOrdenacao}
                  className="py-2.5 px-3"
                />
                <CabecalhoOrdenavelCartao
                  campo="fornecedor"
                  label="Fornecedor"
                  ordenacao={ordenacaoGrade}
                  onOrdenar={alternarOrdenacao}
                  className="py-2.5 px-3"
                />
                <th className="py-2.5 px-3">Descrição Livre</th>
                <th className="py-2.5 px-3">NF / Anexo</th>
                <th className="py-2.5 px-3">Km</th>
                <CabecalhoOrdenavelCartao
                  campo="valor"
                  label="Valor Total"
                  ordenacao={ordenacaoGrade}
                  onOrdenar={alternarOrdenacao}
                  className="py-2.5 px-3 text-right"
                />
                <th className="py-2.5 px-3">Destinação Lojas</th>
                <th className="py-2.5 px-3">Enquadramento</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {carregando ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    Carregando lançamentos da competência...
                  </td>
                </tr>
              ) : lancamentosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    Nenhum lançamento registrado nesta competência.
                  </td>
                </tr>
              ) : (
                lancamentosOrdenados.map((lanc) => {
                  const temAnexo = Boolean(lanc.nf_anexo)
                  const urlAnexo = temAnexo ? pb.files.getUrl(lanc, lanc.nf_anexo!) : null
                  const qtdLojas = (lanc.lojas_ids || []).length
                  const rateioUnitario = qtdLojas > 0 ? lanc.valor / qtdLojas : lanc.valor

                  return (
                    <tr key={lanc.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Data */}
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-900">
                        {formatarDataIsoParaBr(lanc.data)}
                      </td>

                      {/* Fornecedor */}
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {lanc.fornecedor_nome}
                      </td>

                      {/* Descrição livre */}
                      <td className="py-2.5 px-3 max-w-xs truncate" title={lanc.descricao}>
                        {lanc.descricao || '—'}
                      </td>

                      {/* NF / Anexo */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{lanc.nf_numero ? `NF ${lanc.nf_numero}` : 'S/N'}</span>
                          {urlAnexo && (
                            <a
                              href={urlAnexo}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-600 hover:text-slate-900 inline-flex items-center"
                              title="Visualizar nota fiscal anexada"
                            >
                              <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                            </a>
                          )}
                        </div>
                      </td>

                      {/* Kilometragem (abastecimentos) */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                        {lanc.quilometragem !== undefined && lanc.quilometragem !== null
                          ? `${lanc.quilometragem.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`
                          : '—'}
                      </td>

                      {/* Valor Total */}
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                        {formatarMoeda(lanc.valor)}
                      </td>

                      {/* Destinação Lojas */}
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col text-[11px]">
                          <span className="font-medium text-slate-900">
                            {qtdLojas === lojas.length
                              ? 'Todas as lojas'
                              : (lanc.lojas_nomes || []).join(', ') || `${qtdLojas} loja(s)`}
                          </span>
                          {qtdLojas > 1 && (
                            <span className="text-slate-500">
                              {qtdLojas} parcelas de {formatarMoeda(rateioUnitario)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Enquadramento (Despesa x CMV) */}
                      <td className="py-2.5 px-3">
                        {lanc.classificacao ? (
                          <div className="flex flex-col text-[11px]">
                            <span className="font-semibold text-slate-900">
                              {lanc.classificacao === 'CMV'
                                ? 'CMV (Fornecedor)'
                                : `Despesa: ${lanc.expand?.grupo_id?.nome || 'Grupo Definido'}`}
                            </span>
                            {lanc.auditado_por_nome && (
                              <span className="text-slate-500 text-[10px]">
                                Auditado por {lanc.auditado_por_nome}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Pendente de auditoria</span>
                        )}
                      </td>

                      {/* Status linear, sem badges */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[11px]">
                        {lanc.status === 'Auditado' && (
                          <span className="text-emerald-700 font-semibold">Auditado</span>
                        )}
                        {lanc.status === 'Em auditoria' && (
                          <span className="text-amber-700 font-semibold">Em auditoria</span>
                        )}
                        {lanc.status === 'Lancado' && (
                          <span className="text-slate-600 font-semibold">Lançado</span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          {/* Auditoria pelo Financeiro */}
                          {podeAuditar && !competenciaEstaFechada && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs text-blue-700 hover:text-blue-900 hover:bg-blue-50"
                              onClick={() => abrirAuditoria(lanc)}
                              title="Auditar e enquadrar gasto"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                              Auditar
                            </Button>
                          )}

                          {/* Editar pelo Compras / Financeiro */}
                          {podeLancar && !competenciaEstaFechada && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-slate-900"
                              onClick={() => abrirEdicaoLancamento(lanc)}
                              title="Editar lançamento"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>
                          )}

                          {/* Excluir */}
                          {podeLancar && !competenciaEstaFechada && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-red-600 hover:text-red-800"
                              onClick={() => {
                                setIdExclusao(lanc.id)
                                setModalExcluirAberto(true)
                              }}
                              title="Excluir lançamento"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}

                          {competenciaEstaFechada && (
                            <span className="text-[10px] text-slate-400 italic">Fechado</span>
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
      </div>

      {/* Modal de Lançamento / Edição */}
      <Dialog open={modalLancamentoAberto} onOpenChange={setModalLancamentoAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {lancamentoEdicao
                ? 'Editar Lançamento do Cartão'
                : 'Novo Lançamento — Cartão da Empresa'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Competência: <strong className="text-slate-900">{competenciaSelecionada}</strong>.
              Registre os dados da nota e marque as lojas de destino.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={salvarLancamento} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Data */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">Data da Compra *</Label>
                <div className="flex gap-1.5 mt-1">
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={formLancDataBr}
                    onChange={(e) => {
                      setFormLancDataBr(aplicarMascaraDataBr(e.target.value))
                      setFormLancDataErro('')
                    }}
                    onBlur={() => {
                      if (formLancDataBr.trim()) {
                        const normalizado = normalizarEntradaDataBr(formLancDataBr)
                        setFormLancDataBr(normalizado)
                        setFormLancDataErro(
                          normalizado && !validarDataBr(normalizado)
                            ? 'Data inválida — informe uma data real no formato dd/mm/aaaa.'
                            : '',
                        )
                      }
                    }}
                    onPaste={(e) => {
                      const textoColado = e.clipboardData.getData('text')
                      if (textoColado) {
                        e.preventDefault()
                        setFormLancDataBr(normalizarEntradaDataBr(textoColado))
                        setFormLancDataErro('')
                      }
                    }}
                    placeholder="dd/mm/aaaa"
                    maxLength={10}
                    required
                    className="h-8 text-xs flex-1"
                  />
                  <Popover open={calendarioAberto} onOpenChange={setCalendarioAberto}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 w-9 p-0 shrink-0"
                        title="Abrir calendário"
                      >
                        <CalendarIcon className="w-4 h-4" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <CalendarPicker
                        mode="single"
                        selected={dataCalendario}
                        defaultMonth={dataCalendario || undefined}
                        locale={ptBR}
                        onSelect={(dia) => {
                          if (dia) {
                            const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, '0')}-${String(dia.getDate()).padStart(2, '0')}`
                            setFormLancData(iso)
                            setFormLancDataBr(formatarDataIsoParaBr(iso))
                            setFormLancDataErro('')
                          }
                          setCalendarioAberto(false)
                        }}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                {formLancDataErro ? (
                  <span className="text-[11px] text-red-600 block mt-0.5">{formLancDataErro}</span>
                ) : (
                  <span className="text-[11px] text-slate-500 block mt-0.5">
                    Formato dia/mês/ano (ex: 15/01/2026)
                  </span>
                )}
              </div>

              {/* Fornecedor Próprio do Cartão da Empresa */}
              <div className="md:col-span-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Fornecedor do Cartão *
                  </Label>
                  <button
                    type="button"
                    onClick={() => setModalFornecedoresAberto(true)}
                    className="text-[11px] text-blue-600 hover:text-blue-800 underline"
                  >
                    Gerenciar / Importar XLSX
                  </button>
                </div>
                <div className="flex gap-1.5 mt-1">
                  <Select
                    value={formLancFornecedorId}
                    onValueChange={(val) => {
                      setFormLancFornecedorId(val)
                      const f = fornecedoresCartao.find((item) => item.id === val)
                      if (f) setFormLancFornecedorNome(f.nome)
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs flex-1">
                      <SelectValue
                        placeholder={
                          fornecedoresCartao.length > 0
                            ? 'Selecione o fornecedor do cartão'
                            : 'Nenhum fornecedor cadastrado ainda'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {fornecedoresCartao.map((f) => (
                        <SelectItem key={f.id} value={f.id} className="text-xs">
                          {f.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* Campo de nome livre: digitação livre; Title Case padronizado
                    apenas ao sair do campo (onBlur) e no submit */}
                <Input
                  value={formLancFornecedorNome}
                  onChange={(e) => setFormLancFornecedorNome(e.target.value)}
                  onFocus={() => setFormLancFornecedorId('')}
                  onBlur={(e) =>
                    setFormLancFornecedorNome(capitalizarTitulo(e.target.value.trim()))
                  }
                  placeholder="Ou digite o nome do fornecedor..."
                  className="h-8 text-xs mt-1.5"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Valor Total */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">Valor Total (R$) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={formLancValor}
                  onChange={(e) => setFormLancValor(e.target.value)}
                  placeholder="0,00"
                  required
                  className="h-8 text-xs mt-1"
                />
              </div>

              {/* Kilometragem (abastecimentos de combustível) */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Kilometragem (km, opcional)
                </Label>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={formLancKm}
                  onChange={(e) => setFormLancKm(e.target.value)}
                  placeholder="Ex: 350"
                  className="h-8 text-xs mt-1"
                />
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  Para abastecimentos: alimenta o consumo mensal (R$ por km).
                </span>
              </div>

              {/* Número da NF */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">Número da NF</Label>
                <Input
                  value={formLancNfNumero}
                  onChange={(e) => setFormLancNfNumero(e.target.value)}
                  placeholder="Ex: 12345"
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            {/* Anexo de Arquivo da NF */}
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Anexo da Nota Fiscal (PDF, Imagem)
              </Label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setFormLancNfArquivo(e.target.files?.[0] || null)}
                className="h-9 text-xs mt-1 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-slate-100"
              />
              {lancamentoEdicao?.nf_anexo && !formLancNfArquivo && (
                <span className="text-[11px] text-slate-500 block mt-1">
                  Arquivo atual: {lancamentoEdicao.nf_anexo}
                </span>
              )}
            </div>

            {/* Descrição Livre */}
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Descrição Livre do Gasto
              </Label>
              <Textarea
                value={formLancDescricao}
                onChange={(e) => setFormLancDescricao(e.target.value)}
                placeholder="Detalhes sobre a compra realizada (ex: compra emergencial de lâmpadas LED, materiais de escritório...)"
                rows={2}
                className="text-xs mt-1"
              />
            </div>

            {/* Destinação por Loja via Checkboxes */}
            <div className="border rounded-md p-3 bg-slate-50/60">
              <div className="flex items-center justify-between pb-2 border-b mb-2">
                <Label className="text-xs font-bold text-slate-800">
                  Destinação por Loja (Rateio Proporcional) *
                </Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[11px] px-1.5"
                    onClick={() => marcarTodasLojas(true)}
                  >
                    Marcar Todas
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[11px] px-1.5"
                    onClick={() => marcarTodasLojas(false)}
                  >
                    Desmarcar
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                {lojas.map((l) => (
                  <label
                    key={l.id}
                    className="flex items-center gap-2 p-1.5 rounded hover:bg-white text-slate-800 cursor-pointer border border-transparent hover:border-slate-200"
                  >
                    <Checkbox
                      checked={Boolean(formLancLojasMarcadas[l.id])}
                      onCheckedChange={(checked) => {
                        setFormLancLojasMarcadas((prev) => ({
                          ...prev,
                          [l.id]: Boolean(checked),
                        }))
                      }}
                    />
                    <span className="text-xs truncate font-medium">
                      {l.codigo} - {l.nome}
                    </span>
                  </label>
                ))}
              </div>

              <div className="mt-2 text-[11px] text-slate-600">
                Lojas selecionadas:{' '}
                <strong>
                  {Object.values(formLancLojasMarcadas).filter(Boolean).length} de {lojas.length}
                </strong>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalLancamentoAberto(false)}
                disabled={salvandoLancamento}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoLancamento}
                className="bg-slate-900 text-white hover:bg-slate-800"
              >
                {salvandoLancamento ? 'Salvando...' : 'Salvar Lançamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Auditoria e Enquadramento (Financeiro) */}
      <Dialog open={modalAuditoriaAberto} onOpenChange={setModalAuditoriaAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Auditoria Financeira — Enquadramento de Gasto
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Defina se este gasto entra como Despesa operacional (com grupo) ou como CMV (custo de
              mercadoria/fornecedor).
            </DialogDescription>
          </DialogHeader>

          {lancamentoParaAuditar && (
            <form onSubmit={salvarAuditoria} className="space-y-4 text-xs">
              {/* Resumo do lançamento */}
              <div className="bg-slate-50 p-3 rounded border space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Fornecedor:</span>
                  <strong className="text-slate-900">
                    {lancamentoParaAuditar.fornecedor_nome}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Valor Total:</span>
                  <strong className="text-slate-900">
                    {formatarMoeda(lancamentoParaAuditar.valor)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Nota Fiscal:</span>
                  <span className="text-slate-900">
                    {lancamentoParaAuditar.nf_numero
                      ? `NF ${lancamentoParaAuditar.nf_numero}`
                      : 'S/N'}
                  </span>
                </div>
                {lancamentoParaAuditar.descricao && (
                  <div className="flex justify-between pt-1 border-t mt-1">
                    <span className="text-slate-500">Descrição:</span>
                    <span className="text-slate-800 text-right">
                      {lancamentoParaAuditar.descricao}
                    </span>
                  </div>
                )}
              </div>

              {/* Tipo de Enquadramento */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Enquadramento Contábil *
                </Label>
                <div className="grid grid-cols-2 gap-3 mt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAuditClassificacao('Despesa')
                      setAuditTipo('despesa')
                    }}
                    className={`p-3 rounded border text-left transition-all ${
                      auditClassificacao === 'Despesa'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span className="font-bold text-xs block">Despesa Operacional</span>
                    <span className="text-[11px] opacity-80 block mt-0.5">
                      Alimenta grupo de despesa na DRE
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAuditClassificacao('CMV')
                      setAuditTipo('fornecedor')
                      setAuditGrupoId('')
                      setAuditDescricaoId('')
                    }}
                    className={`p-3 rounded border text-left transition-all ${
                      auditClassificacao === 'CMV'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span className="font-bold text-xs block">CMV (Fornecedor)</span>
                    <span className="text-[11px] opacity-80 block mt-0.5">
                      Custo de mercadoria do fornecedor
                    </span>
                  </button>
                </div>
              </div>

              {/* Fornecedor de CMV (se CMV) — lista da DRE com inativos que já estão no lançamento */}
              {auditClassificacao === 'CMV' && (
                <div>
                  <Label
                    htmlFor="audit-fornecedor-cmv"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Fornecedor de CMV
                  </Label>
                  <Select value={auditFornecedorCmvId} onValueChange={setAuditFornecedorCmvId}>
                    <SelectTrigger id="audit-fornecedor-cmv" className="h-8 text-xs mt-1">
                      <SelectValue placeholder="Selecione o fornecedor de CMV..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      <SelectItem value="" className="text-xs">
                        (automático — enquadrar pelo nome/auto-cadastro)
                      </SelectItem>
                      {fornecedoresDreOrdenados.map((f) => (
                        <SelectItem key={f.id} value={f.id} className="text-xs">
                          {f.nome_padronizado}
                          {f.ativo === false ? ' (inativo)' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {auditFornecedorCmvId
                      ? 'A despesa de CMV na DRE sairá com este fornecedor.'
                      : '(automático — enquadrar pelo nome/auto-cadastro)'}
                  </p>
                </div>
              )}

              {/* Seleção de Grupo e Descrição (se Despesa) */}
              {auditClassificacao === 'Despesa' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Grupo de Despesa *
                    </Label>
                    <Select value={auditGrupoId} onValueChange={setAuditGrupoId}>
                      <SelectTrigger className="h-8 text-xs mt-1">
                        <SelectValue placeholder="Selecione o grupo na DRE..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {grupos.map((g) => (
                          <SelectItem key={g.id} value={g.id} className="text-xs">
                            {g.nome} ({g.marca})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-slate-700">
                      Classificação / Descrição Padronizada (Opcional)
                    </Label>
                    <Select value={auditDescricaoId} onValueChange={setAuditDescricaoId}>
                      <SelectTrigger className="h-8 text-xs mt-1">
                        <SelectValue placeholder="Selecione a descrição se houver..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {descricoesFiltradasPorGrupo.map((d) => (
                          <SelectItem key={d.id} value={d.id} className="text-xs">
                            {d.descricao_padronizada}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {/* ITEM 4 (0.0.770): Observações — texto livre gravado no campo
                  destino_auditoria (mesmo campo, sem migração; textos antigos
                  CANAIS/COZINHA preservados e seguem alimentando o rateio fixo
                  da DRE em gerarDespesasDoLancamento). */}
              <div>
                <Label htmlFor="audit-observacoes" className="text-xs font-semibold text-slate-700">
                  Observações
                </Label>
                <Textarea
                  id="audit-observacoes"
                  value={auditObservacoes}
                  onChange={(e) => setAuditObservacoes(e.target.value)}
                  placeholder="Anotações livres desta auditoria (opcional)"
                  rows={2}
                  maxLength={500}
                  className="h-16 text-xs mt-1 resize-y"
                  autoComplete="off"
                />
              </div>

              {/* ITEM 4 (0.0.770): rateio por lojas SEMPRE visível na auditoria */}
              <div className="border rounded-md p-3 bg-slate-50/60 mt-3">
                <div className="flex items-center justify-between pb-2 border-b mb-2">
                  <Label className="text-xs font-bold text-slate-800">
                    Destinação por Loja (Rateio no Fechamento) *
                  </Label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-[11px] px-1.5"
                      onClick={() => marcarTodasLojasAuditoria(true)}
                    >
                      Marcar Todas
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-[11px] px-1.5"
                      onClick={() => marcarTodasLojasAuditoria(false)}
                    >
                      Desmarcar
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                  {lojas.map((l) => (
                    <label
                      key={l.id}
                      className="flex items-center gap-2 p-1.5 rounded hover:bg-white text-slate-800 cursor-pointer border border-transparent hover:border-slate-200"
                    >
                      <Checkbox
                        checked={Boolean(auditLojasMarcadas[l.id])}
                        onCheckedChange={(checked) => {
                          setAuditLojasMarcadas((prev) => ({
                            ...prev,
                            [l.id]: Boolean(checked),
                          }))
                        }}
                      />
                      <span className="text-xs truncate font-medium">
                        {l.codigo} - {l.nome}
                      </span>
                    </label>
                  ))}
                </div>

                <div className="mt-2 text-[11px] text-slate-600 flex justify-between items-center">
                  <span>
                    Lojas selecionadas:{' '}
                    <strong>
                      {Object.values(auditLojasMarcadas).filter(Boolean).length} de {lojas.length}
                    </strong>
                  </span>
                  {Object.values(auditLojasMarcadas).filter(Boolean).length > 0 && (
                    <span className="text-slate-500">
                      {Object.values(auditLojasMarcadas).filter(Boolean).length} parcelas de{' '}
                      {formatarMoeda(
                        lancamentoParaAuditar.valor /
                          Object.values(auditLojasMarcadas).filter(Boolean).length,
                      )}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                O valor é dividido igualmente entre as lojas marcadas acima.
              </p>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setModalAuditoriaAberto(false)}
                  disabled={salvandoAuditoria}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={salvandoAuditoria}
                  className="bg-slate-900 text-white hover:bg-slate-800"
                >
                  {salvandoAuditoria ? 'Gravando...' : 'Confirmar Enquadramento'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação de Fechamento da Competência */}
      <AlertDialog open={modalConfirmarFechamento} onOpenChange={setModalConfirmarFechamento}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Confirmar Fechamento da Competência {competenciaSelecionada}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              <p>
                Esta ação é <strong>explícita e definitiva</strong>. Ao fechar a competência:
              </p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  O valor de cada lançamento será <strong>dividido igualmente</strong> entre as
                  lojas marcadas.
                </li>
                <li>
                  Cada parcela será inserida automaticamente como despesa por loja no módulo de
                  Despesas existente (alimentando a DRE).
                </li>
                <li>
                  Todos os lançamentos desta competência ficarão{' '}
                  <strong>bloqueados para novas edições</strong>.
                </li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={fechandoCompetencia} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={executarFechamentoCompetencia}
              disabled={fechandoCompetencia}
              className="bg-emerald-700 text-white hover:bg-emerald-800 text-xs"
            >
              {fechandoCompetencia ? 'Fechando e Rateando...' : 'Confirmar e Fechar Competência'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de Confirmação de Exclusão */}
      <AlertDialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Excluir Lançamento?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Tem certeza que deseja remover este lançamento do Cartão da Empresa? Esta ação não
              pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmarExclusao}
              className="bg-red-600 text-white hover:bg-red-700 text-xs"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de Fornecedores do Cartão da Empresa (Upload XLSX + Cadastro Manual) */}
      <Dialog open={modalFornecedoresAberto} onOpenChange={setModalFornecedoresAberto}>
        <DialogContent className="max-w-xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Fornecedores — Cartão da Empresa
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Lista própria exclusiva do módulo Cartão da Empresa. Importe os fornecedores da coluna
              B da planilha de gastos ou cadastre manualmente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs overflow-y-auto pr-1">
            {/* Importação via Planilha XLSX */}
            <div className="bg-slate-50 border rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900 text-xs">
                    Importar Planilha XLSX (Coluna B)
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Lê os fornecedores da coluna B com Title Case padronizado. Reimportações são
                    idempotentes (não duplicam registros). Nenhuma despesa ou valor da planilha é
                    lançado.
                  </p>
                </div>
              </div>

              <div className="pt-1 flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={handleImportarXlsxFornecedores}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={importandoXlsx}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 gap-1.5 text-xs text-slate-800"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-600" />
                  {importandoXlsx ? 'Importando Planilha...' : 'Selecionar Arquivo XLSX'}
                </Button>
                <span className="text-[11px] text-slate-500">
                  Planilha modelo: CAIXINHA CARTÃO DE CRÉDITO
                </span>
              </div>
            </div>

            {/* Cadastro Manual */}
            <div className="border rounded-lg p-3.5 space-y-2">
              <h3 className="font-semibold text-slate-900 text-xs">Cadastrar Fornecedor Avulso</h3>
              <form
                onSubmit={handleCadastrarFornecedorManual}
                className="grid grid-cols-1 md:grid-cols-3 gap-2 items-end pt-1"
              >
                <div className="md:col-span-2">
                  <Label className="text-xs text-slate-700">Nome do Fornecedor *</Label>
                  {/* Digitação livre; Title Case padronizado apenas no onBlur/submit */}
                  <Input
                    value={novoFornNome}
                    onChange={(e) => setNovoFornNome(e.target.value)}
                    onBlur={(e) => setNovoFornNome(capitalizarTitulo(e.target.value.trim()))}
                    placeholder="Ex: Kalunga Comércio, Posto Shell..."
                    required
                    className="h-8 text-xs mt-1"
                  />
                </div>
                <div>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={salvandoFornManual || !novoFornNome.trim()}
                    className="h-8 w-full text-xs bg-slate-900 text-white hover:bg-slate-800"
                  >
                    {salvandoFornManual ? 'Salvando...' : 'Adicionar'}
                  </Button>
                </div>
              </form>
            </div>

            {/* Lista dos Fornecedores Cadastrados com Ações */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-semibold text-slate-700 text-xs">
                  Fornecedores Cadastrados ({fornecedoresCartao.length})
                </span>
                <div className="flex items-center gap-1.5">
                  {/* Sincronização retroativa: cria cadastros para fornecedores digitados
                      em lançamentos antigos e vincula os lançamentos (Admin/Financeiro) */}
                  {isFinanceiro && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={sincronizandoFornecedores}
                      onClick={() => rodarSincronizacaoFornecedores(false)}
                      className="h-7 text-[11px] border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-800 gap-1"
                      title="Cadastra fornecedores digitados em lançamentos e vincula os lançamentos antigos"
                    >
                      <Users className="w-3 h-3" />
                      {sincronizandoFornecedores
                        ? 'Sincronizando...'
                        : 'Sincronizar fornecedores dos lançamentos'}
                    </Button>
                  )}
                  {/* Botão Zerar lista visível somente para perfis Administrador e Financeiro */}
                  {isFinanceiro && fornecedoresCartao.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={abrirModalZerarFornecedores}
                      className="h-7 text-[11px] border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      Zerar lista
                    </Button>
                  )}
                </div>
              </div>
              {resumoSincronizacao && (
                <div className="mb-1.5 bg-slate-50 border rounded p-2 text-[11px] text-slate-700">
                  Última sincronização: {resumoSincronizacao.cadastrosCriados} cadastro(s) criado(s)
                  e {resumoSincronizacao.lancamentosVinculados} lançamento(s) vinculado(s) a
                  fornecedores do cadastro.
                </div>
              )}
              <div className="border rounded-md max-h-56 overflow-y-auto divide-y divide-slate-100 bg-white">
                {fornecedoresCartao.length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-xs">
                    Nenhum fornecedor cadastrado na lista própria do Cartão. Use o botão acima para
                    subir a planilha XLSX ou cadastre manualmente.
                  </div>
                ) : (
                  fornecedoresCartao.map((f) => (
                    <div
                      key={f.id}
                      className="p-2 flex items-center justify-between text-xs hover:bg-slate-50 gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-800 truncate">{f.nome}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {f.origem === 'importacao_xlsx' ? 'XLSX' : 'Manual'}
                        </span>
                      </div>
                      <div className="flex items-center shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => abrirEdicaoFornecedor(f)}
                          className="h-6 px-2 text-[11px] text-slate-600 hover:text-slate-800 hover:bg-slate-100 gap-1"
                          title="Editar fornecedor (renomear ou desativar)"
                        >
                          <Edit className="w-3 h-3" />
                          Editar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => abrirExclusaoFornecedor(f)}
                          className="h-6 px-2 text-[11px] text-red-600 hover:text-red-700 hover:bg-red-50 gap-1"
                          title="Excluir fornecedor da lista"
                        >
                          <Trash2 className="w-3 h-3" />
                          Excluir
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setModalFornecedoresAberto(false)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AlertDialog de Confirmação de Exclusão de Fornecedor Individual */}
      <AlertDialog open={modalExcluirFornAberto} onOpenChange={setModalExcluirFornAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Excluir fornecedor?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-1">
              <span>Esta ação não pode ser desfeita.</span>
              {fornParaExcluir && (
                <span className="block font-medium text-slate-800 mt-1">
                  Fornecedor: {fornParaExcluir.nome}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindoForn} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmarExclusaoFornecedor}
              disabled={excluindoForn}
              className="bg-red-600 text-white hover:bg-red-700 text-xs"
            >
              {excluindoForn ? 'Excluindo...' : 'Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog de Edição de Fornecedor do Cartão (renomear/desativar, com confirmação) */}
      <Dialog open={modalEditarFornAberto} onOpenChange={setModalEditarFornAberto}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Editar Fornecedor
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Renomeie o fornecedor ou desative-o da lista de seleção. Se ele possuir lançamentos, o
              nome novo passa a valer para eles.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-1">
            <div className="space-y-1">
              <Label className="text-xs text-slate-700">Nome do Fornecedor *</Label>
              {/* Title Case padronizado apenas no onBlur (mesma regra do cadastro manual) */}
              <Input
                value={editFornNome}
                onChange={(e) => setEditFornNome(e.target.value)}
                onBlur={(e) => setEditFornNome(capitalizarTitulo(e.target.value.trim()))}
                placeholder="Nome do fornecedor"
                required
                className="h-8 text-xs mt-1"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 select-none">
              <Checkbox
                checked={editFornAtivo}
                onCheckedChange={(v) => setEditFornAtivo(v === true)}
              />
              Fornecedor ativo (aparece na seleção de lançamentos)
            </label>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={salvandoEdicaoForn}
              onClick={() => setModalEditarFornAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={salvandoEdicaoForn || !editFornNome.trim()}
              onClick={confirmarEdicaoFornecedor}
              className="h-8 text-xs bg-slate-900 text-white hover:bg-slate-800"
            >
              {salvandoEdicaoForn ? 'Salvando...' : 'Salvar Alterações'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AlertDialog de Confirmação de Zeramento da Lista de Fornecedores */}
      <AlertDialog open={modalZerarFornAberto} onOpenChange={setModalZerarFornAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Zerar lista de fornecedores?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              {carregandoResumoZerar ? (
                <span>Analisando lançamentos vinculados aos fornecedores...</span>
              ) : resumoZerar ? (
                <div className="space-y-1.5">
                  <p>Esta ação irá excluir todos os fornecedores sem lançamentos vinculados.</p>
                  <div className="bg-slate-50 border rounded p-2.5 space-y-1 text-slate-700">
                    <div>
                      Fornecedores a excluir:{' '}
                      <strong className="text-red-600">{resumoZerar.excluirQtd}</strong>
                    </div>
                    <div>
                      Fornecedores a preservar (possuem lançamentos):{' '}
                      <strong className="text-slate-900">{resumoZerar.preservarQtd}</strong>
                    </div>
                  </div>
                  {resumoZerar.excluirQtd === 0 && (
                    <p className="text-amber-700">
                      Todos os fornecedores cadastrados possuem lançamentos vinculados e não podem
                      ser excluídos.
                    </p>
                  )}
                </div>
              ) : (
                <span>Deseja zerar a lista de fornecedores sem lançamento vinculado?</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={zerandoForn} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmarZerarFornecedores(false)}
              disabled={
                zerandoForn || carregandoResumoZerar || (resumoZerar?.excluirQtd ?? 0) === 0
              }
              className="bg-red-600 text-white hover:bg-red-700 text-xs"
            >
              {zerandoForn ? 'Excluindo...' : 'Confirmar e Zerar'}
            </AlertDialogAction>
            {/* Admin/Financeiro: zerar TUDO, inclusive fornecedores com lançamentos vinculados */}
            {isFinanceiro && (resumoZerar?.preservarQtd ?? 0) > 0 && (
              <AlertDialogAction
                onClick={() => confirmarZerarFornecedores(true)}
                disabled={zerandoForn || carregandoResumoZerar || (resumoZerar?.total ?? 0) === 0}
                className="bg-slate-900 text-white hover:bg-slate-800 text-xs"
              >
                {zerandoForn ? 'Excluindo...' : 'Zerar tudo (inclusive com lançamentos)'}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AlertDialog de progresso do zeramento (fila de exclusões em lote) */}
      <AlertDialog
        open={progressoZerarAberto}
        onOpenChange={(aberto) => {
          if (!aberto && !zerandoForn) setProgressoZerarAberto(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              {zerandoForn ? 'Excluindo fornecedores...' : 'Zeramento concluído'}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              {zerandoForn ? (
                <div className="space-y-2">
                  <span>
                    Excluindo em fila com pausa entre lotes para evitar bloqueio do servidor (429).
                    Não feche esta janela.
                  </span>
                  <div className="w-full bg-slate-100 rounded h-2 overflow-hidden">
                    <div
                      className="bg-red-600 h-2 transition-all"
                      style={{
                        width:
                          progressoZerarTotal > 0
                            ? `${Math.round((progressoZerarFeitos / progressoZerarTotal) * 100)}%`
                            : '0%',
                      }}
                    />
                  </div>
                  <span>
                    {progressoZerarFeitos} de {progressoZerarTotal} excluídos
                    {progressoZerarFalhas > 0
                      ? ` — ${progressoZerarFalhas} falha(s) até agora (serão tentados novamente)`
                      : ''}
                  </span>
                </div>
              ) : (
                <div className="space-y-1">
                  <span>
                    Zeramento concluído: {progressoZerarFeitos} excluído(s)
                    {progressoZerarFalhas > 0
                      ? `, ${progressoZerarFalhas} falha(s) remanescente(s) — algumas exclusões podem não ter sido concluídas por bloqueio temporário do servidor. Aguarde alguns instantes e repita o zeramento para concluir os itens restantes.`
                      : '.'}
                  </span>
                  <span className="block">
                    Fornecedores restantes na lista:{' '}
                    <strong className="text-slate-900">{fornecedoresCartao.length}</strong>
                  </span>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">
              {zerandoForn ? 'Aguarde...' : 'Fechar'}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
