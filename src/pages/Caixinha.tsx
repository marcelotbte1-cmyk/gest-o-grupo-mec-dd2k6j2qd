import React, { useEffect, useState, useMemo, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import {
  Wallet,
  Plus,
  ArrowDownRight,
  ArrowUpRight,
  FileSpreadsheet,
  Upload,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Filter,
  Store,
  Pencil,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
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
import { useToast } from '@/hooks/use-toast'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import {
  LinhaCaixinhaItem as LinhaCaixinhaItemBase,
  ResultadoParseCaixinha,
  parseCaixinhaWorkbook,
  salvarLoteCaixinha,
} from '@/services/caixinhaImportParser'
import {
  listarFornecedoresCaixinha,
  registrarAuditoriaCaixinha,
  type FornecedorCaixinha,
} from '@/services/caixinhaFornecedores'
import {
  enquadrarMovimentoCaixinha,
  encerrarAuditoriaCaixinha,
  type MovimentoCaixinhaAuditoria,
  type ClassificacaoEnquadramentoCaixinha,
  type TipoEnquadramentoCaixinha,
} from '@/services/caixinhaAuditoria'
import { listarDespesasGrupos, listarDespesasDescricoes } from '@/services/despesas'
import type { DespesaGrupo, DespesaDescricao, Loja } from '@/types'
import { ModalFornecedoresCaixinha } from '@/components/caixinha/ModalFornecedoresCaixinha'
import {
  exportarPlanilhaCaixa,
  parteLojaNoArquivo,
  type LinhaExportacaoCaixa,
} from '@/lib/exportacaoCaixa'

export interface LinhaCaixinhaItem extends LinhaCaixinhaItemBase {
  loja_id?: string
  lojaCodigo?: string
  statusAuditoria?: string
  classificacao?: string
  grupoId?: string | null
  descricaoId?: string | null
  lojaDestinoId?: string | null
  auditoriaFechadaEm?: string | null
  despesasGeradasIds?: string[]
  observacao?: string
}

export const Caixinha: React.FC = () => {
  const { user, lojasAutorizadas, lojaAtiva, setLojaAtiva, canAccessAllStores, isAdmin, perfil } =
    useAuth()
  const { toast } = useToast()

  // Seleção de Loja
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'caixinha',
    'loja',
    canAccessAllStores ? 'all' : lojaAtiva?.id || '',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva && lojaSelecionadaId === 'all') {
      setLojaSelecionadaId(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, lojaSelecionadaId, setLojaSelecionadaId])

  // Lista de Movimentos da Loja Selecionada
  const [movimentos, setMovimentos] = useState<LinhaCaixinhaItem[]>([])
  const [loading, setLoading] = useState(true)

  // Filtro de Mês Ref
  const [filtroMesRef, setFiltroMesRef] = useFiltroPersistente<string>(
    'caixinha',
    'mesRef',
    'todos',
  )

  // Modais
  const [modalNovoAberto, setModalNovoAberto] = useState(false)
  const [modalImportarAberto, setModalImportarAberto] = useState(false)
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false)
  const [itemParaExcluir, setItemParaExcluir] = useState<LinhaCaixinhaItem | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  // Cadastro global de Fornecedores da Caixinha (pré-descrições) + modal de CRUD
  const [fornecedoresCaixinha, setFornecedoresCaixinha] = useState<FornecedorCaixinha[]>([])
  const [fornecedoresCarregando, setFornecedoresCarregando] = useState(true)
  const [modalFornecedoresAberto, setModalFornecedoresAberto] = useState(false)

  // Carrega lojas, grupos de despesa e descrições da DRE para o enquadramento
  useEffect(() => {
    let ativo = true
    async function carregarAuxiliaresAuditoria() {
      try {
        const [lojasRes, gruposRes, descRes] = await Promise.all([
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
          listarDespesasGrupos().catch(() => [] as DespesaGrupo[]),
          listarDespesasDescricoes().catch(() => [] as DespesaDescricao[]),
        ])
        if (!ativo) return
        setLojasTodas(lojasRes)
        setGruposDespesa(gruposRes)
        setDescricoesDespesa(descRes)
      } catch (err) {
        console.error('Erro ao carregar dados auxiliares da auditoria do caixinha:', err)
      }
    }
    carregarAuxiliaresAuditoria()
    return () => {
      ativo = false
    }
  }, [])

  // Edição de lançamento existente (mesmo formulário do novo, pré-preenchido)
  const [itemEditandoLancamento, setItemEditandoLancamento] = useState<LinhaCaixinhaItem | null>(
    null,
  )

  // Admin/Financeiro editam o cadastro de fornecedores (mesma regra dos demais cadastros)
  const podeEditarFornecedores =
    isAdmin || ['Financeiro', 'Auxiliar financeiro', 'Auxiliar Financeiro'].includes(perfil)

  // Auditoria financeira do caixinha (mesma mecânica do cartão empresa)
  const podeAuditar = isAdmin || ['Financeiro', 'Auxiliar Financeiro'].includes(perfil)
  const [lojasTodas, setLojasTodas] = useState<Loja[]>([])
  const [gruposDespesa, setGruposDespesa] = useState<DespesaGrupo[]>([])
  const [descricoesDespesa, setDescricoesDespesa] = useState<DespesaDescricao[]>([])

  // Modal de Auditoria / Enquadramento (Financeiro)
  const [modalAuditoriaAberto, setModalAuditoriaAberto] = useState(false)
  const [movimentoParaAuditar, setMovimentoParaAuditar] = useState<LinhaCaixinhaItem | null>(null)
  const [auditClassificacao, setAuditClassificacao] =
    useState<ClassificacaoEnquadramentoCaixinha>('Despesa')
  const [auditTipo, setAuditTipo] = useState<TipoEnquadramentoCaixinha>('despesa')
  const [auditGrupoId, setAuditGrupoId] = useState('')
  const [auditDescricaoId, setAuditDescricaoId] = useState('')
  const [auditLojaDestinoId, setAuditLojaDestinoId] = useState('')
  const [salvandoAuditoria, setSalvandoAuditoria] = useState(false)

  // Encerramento da auditoria (gera despesas por loja/grupo na DRE)
  const [modalEncerrarAberto, setModalEncerrarAberto] = useState(false)
  const [encerrando, setEncerrando] = useState(false)

  const carregarFornecedores = async () => {
    try {
      setFornecedoresCarregando(true)
      setFornecedoresCaixinha(await listarFornecedoresCaixinha())
    } catch (err: any) {
      console.error('Erro ao carregar fornecedores da caixinha:', err)
    } finally {
      setFornecedoresCarregando(false)
    }
  }

  useEffect(() => {
    carregarFornecedores()
  }, [])

  // Form Novo Lançamento Manual
  const [novoMesRef, setNovoMesRef] = useState(() => {
    const d = new Date()
    const mes = String(d.getMonth() + 1).padStart(2, '0')
    const ano = String(d.getFullYear()).substring(2)
    return `${mes}/${ano}`
  })
  const [novaData, setNovaData] = useState(() => new Date().toISOString().split('T')[0])
  const [novaDescricao, setNovaDescricao] = useState('')
  const [novoTipo, setNovoTipo] = useState<'debito' | 'credito'>('debito')
  const [novoValor, setNovoValor] = useState<string>('')
  const [novoRecibo, setNovoRecibo] = useState('')
  const [novaObservacao, setNovaObservacao] = useState('')
  const [salvandoManual, setSalvandoManual] = useState(false)

  // Origens pré-cadastradas FIXAS para lançamentos do tipo ENTRADA (seleção fechada,
  // sem digitação livre). Saídas continuam usando os fornecedores da caixinha.
  const ORIGENS_ENTRADA_CAIXINHA = ['Entrada do Caixa', 'Entrada de Moedas', 'Entrada de Sobra']

  // Descrições ativas vindas do cadastro global (coleção caixinha_fornecedores)
  const descricoesCadastradas = useMemo(
    () =>
      fornecedoresCaixinha
        .filter((f) => f.ativo)
        .map((f) => f.descricao.trim())
        .filter((d) => d.length > 0),
    [fornecedoresCaixinha],
  )

  // Lista unificada de descrições recorrentes (cadastro global ativo + histórico real de lançamentos)
  const sugestoesDescricao = useMemo(() => {
    const conjunto = new Set<string>(descricoesCadastradas)
    movimentos.forEach((m) => {
      const d = m.descricao?.trim()
      if (d && d.length > 2) {
        conjunto.add(d)
      }
    })
    return Array.from(conjunto).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [descricoesCadastradas, movimentos])

  // Estado de Importação de Arquivo XLSX
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [arquivoUpload, setArquivoUpload] = useState<File | null>(null)
  const [parseResultado, setParseResultado] = useState<ResultadoParseCaixinha | null>(null)
  const [processandoArquivo, setProcessandoArquivo] = useState(false)
  const [salvandoImportacao, setSalvandoImportacao] = useState(false)

  // Atualiza loja ativa inicial
  useEffect(() => {
    if (lojaAtiva && !lojaSelecionadaId) {
      setLojaSelecionadaId(lojaAtiva.id)
    } else if (lojasAutorizadas.length > 0 && !lojaSelecionadaId) {
      setLojaSelecionadaId(lojasAutorizadas[0].id)
    }
  }, [lojaAtiva, lojasAutorizadas, lojaSelecionadaId])

  // Busca loja atual: a selecionada no filtro ou, quando em 'all', a loja
  // ativa global (mesma régua dos cartões Saldo Inicial/Entradas/Saídas/Saldo
  // Final e da barra 'Livro de Caixinha — MM/AA').
  const lojaAtual = useMemo(() => {
    return (
      lojasAutorizadas.find((l) => l.id === lojaSelecionadaId) ||
      lojaAtiva ||
      lojasAutorizadas[0] ||
      null
    )
  }, [lojasAutorizadas, lojaSelecionadaId, lojaAtiva])

  // Carrega movimentações da loja selecionada do banco de dados
  const carregarMovimentos = async () => {
    if (!lojaSelecionadaId) return
    try {
      setLoading(true)

      const isTodas = lojaSelecionadaId === 'all'
      let filterPb: string | undefined = undefined

      if (!isTodas) {
        filterPb = `loja_id = '${lojaSelecionadaId}'`
      } else if (!canAccessAllStores && lojasAutorizadas.length > 0) {
        filterPb = lojasAutorizadas.map((l) => `loja_id = '${l.id}'`).join(' || ')
      }

      const records = await pb.collection('caixinha_movimentos').getFullList({
        filter: filterPb,
        expand: 'loja_id,grupo_id,loja_destino_id',
        sort: 'data,created',
      })

      // Se for loja única, recalcula saldo corrente acumulado linha a linha
      // Se for "all", recalcula saldo acumulado consolidado no tempo
      let saldoAcumulado = 0
      const itensMapeados: LinhaCaixinhaItem[] = records.map((r: any) => {
        const credito =
          typeof r.credito === 'number' ? r.credito : r.tipo === 'Entrada' ? r.valor : 0
        const debito = typeof r.debito === 'number' ? r.debito : r.tipo === 'Saída' ? r.valor : 0
        const dataIso = r.data ? r.data.split(/[T\s]/)[0] : ''

        saldoAcumulado = Math.round((saldoAcumulado + credito - debito) * 100) / 100

        const lojaExpand = r.expand?.loja_id
        const codigoLoja =
          lojaExpand?.codigo || lojasAutorizadas.find((l) => l.id === r.loja_id)?.codigo || ''

        return {
          id: r.id,
          loja_id: r.loja_id,
          mesRef: r.mes_ref || '',
          data: dataIso,
          descricao: r.descricao || '',
          credito,
          debito,
          numeroReciboDebito: r.numero_recibo_debito || '',
          saldoCorrente: saldoAcumulado,
          tipo: r.tipo,
          fechamentoId: r.fechamento_id,
          chaveDedup: r.chave_dedup,
          lojaCodigo: codigoLoja,
          statusAuditoria: r.status_auditoria || '',
          classificacao: r.classificacao || '',
          grupoId: r.grupo_id || null,
          descricaoId: r.descricao_id || null,
          lojaDestinoId: r.loja_destino_id || null,
          auditoriaFechadaEm: r.auditoria_fechada_em || null,
          despesasGeradasIds: Array.isArray(r.despesas_geradas_ids) ? r.despesas_geradas_ids : [],
          observacao: r.observacao || '',
        }
      })

      setMovimentos(itensMapeados)
    } catch (err: any) {
      console.error('Erro ao carregar caixinha:', err)
      toast({
        title: 'Erro ao carregar livro de caixinha',
        description: err.message || 'Falha na consulta ao banco.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarMovimentos()
  }, [lojaSelecionadaId])

  // Lista de meses de referência disponíveis para filtro
  const listaMesesRef = useMemo(() => {
    const s = new Set<string>()
    movimentos.forEach((m) => {
      if (m.mesRef) s.add(m.mesRef)
    })
    return Array.from(s).sort()
  }, [movimentos])

  type ColunaCaixinha =
    | 'loja'
    | 'mesRef'
    | 'data'
    | 'descricao'
    | 'credito'
    | 'debito'
    | 'recibo'
    | 'saldo'
  const [ordCaixinha, setOrdCaixinha] = useState<EstadoOrdenacao<ColunaCaixinha> | null>(null)

  // Movimentos filtrados
  const movimentosExibidos = useMemo(() => {
    const base =
      filtroMesRef === 'todos' ? movimentos : movimentos.filter((m) => m.mesRef === filtroMesRef)
    if (!ordCaixinha) return base
    return ordenarLista(base, ordCaixinha, (item, campo) => {
      switch (campo) {
        case 'loja':
          return item.lojaCodigo || ''
        case 'mesRef':
          return item.mesRef || ''
        case 'data':
          return item.data || ''
        case 'descricao':
          return item.descricao || ''
        case 'credito':
          return item.credito || 0
        case 'debito':
          return item.debito || 0
        case 'recibo':
          return item.numeroReciboDebito || ''
        case 'saldo':
          return item.saldoCorrente || 0
        default:
          return ''
      }
    })
  }, [movimentos, filtroMesRef, ordCaixinha])

  // Totais consolidados
  const totais = useMemo(() => {
    let totCred = 0
    let totDeb = 0
    movimentos.forEach((m) => {
      totCred += m.credito
      totDeb += m.debito
    })
    const saldoFinal = Math.round((totCred - totDeb) * 100) / 100
    return {
      totalCredito: Math.round(totCred * 100) / 100,
      totalDebito: Math.round(totDeb * 100) / 100,
      saldoFinal,
      totalLancamentos: movimentos.length,
    }
  }, [movimentos])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  // Descrições da DRE filtradas pelo grupo escolhido no enquadramento
  const descricoesFiltradasPorGrupo = useMemo(() => {
    if (!auditGrupoId) return descricoesDespesa
    return descricoesDespesa.filter((d) => {
      const gid = typeof d.grupo_id === 'string' ? d.grupo_id : (d.grupo_id as any)?.id
      return gid === auditGrupoId
    })
  }, [descricoesDespesa, auditGrupoId])

  // Régua de progresso: X de Y auditados (saídas com classificação gravada)
  const totalAuditados = useMemo(
    () => movimentos.filter((m) => m.statusAuditoria === 'Auditado').length,
    [movimentos],
  )

  // Competência exibida: o mês filtrado ou, em 'todos', o mês/ano atuais —
  // mesma régua da barra 'Livro de Caixinha — MM/AA' do topo da página.
  const competenciaExibida = useMemo(() => {
    if (filtroMesRef !== 'todos') return filtroMesRef
    const d = new Date()
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`
  }, [filtroMesRef])

  // Saldo inicial da competência exibida = saldo corrente do ÚLTIMO lançamento
  // da competência ANTERIOR da mesma loja (ordem 'data,created' da consulta),
  // mesma lógica de livro sem fim do Fornecedor (saldo final vira saldo inicial).
  // Com mês em 'todos' usa a competência do mês/ano atuais; com loja em 'all'
  // usa a loja ativa global (mesma régua do novo lançamento manual).
  const chaveMesRef = (ref: string): number => {
    const [m, a] = String(ref || '').split('/')
    const mm = Number(m)
    const aa = Number(a)
    return mm && aa ? aa * 12 + mm : NaN
  }

  const saldoInicialCompetencia = useMemo(() => {
    const lojaRef = lojaSelecionadaId === 'all' ? lojaAtiva?.id || '' : lojaSelecionadaId
    const chaveExibida = chaveMesRef(competenciaExibida)
    if (!lojaRef || !chaveExibida) return null
    // Livro sem fim: saldo inicial da competência exibida = acumulado de TODOS
    // os lançamentos ANTERIORES a ela da MESMA loja (com loja em 'all' usa a
    // loja ativa global — mesma régua do novo lançamento manual).
    let acumulado = 0
    let ultimaAnterior = ''
    movimentos.forEach((m) => {
      if (m.loja_id !== lojaRef) return
      const chave = chaveMesRef(m.mesRef)
      if (!chave || chave >= chaveExibida) return
      acumulado += (m.credito || 0) - (m.debito || 0)
      if (m.mesRef && (!ultimaAnterior || chave > chaveMesRef(ultimaAnterior))) {
        ultimaAnterior = m.mesRef
      }
    })
    return {
      competenciaAnterior: ultimaAnterior || competenciaExibida,
      saldo: Math.round(acumulado * 100) / 100,
    }
  }, [movimentos, competenciaExibida, lojaSelecionadaId, lojaAtiva?.id])

  // Entradas e saídas da competência EXIBIDA (cartões no formato Fornecedor:
  // Saldo Inicial + Entradas − Saídas = Saldo Final da competência).
  const totaisCompetencia = useMemo(() => {
    let cred = 0
    let deb = 0
    movimentos.forEach((m) => {
      if (m.mesRef !== competenciaExibida) return
      cred += m.credito || 0
      deb += m.debito || 0
    })
    return {
      entradas: Math.round(cred * 100) / 100,
      saidas: Math.round(deb * 100) / 100,
    }
  }, [movimentos, competenciaExibida])

  const saldoInicialValor = Math.round((saldoInicialCompetencia?.saldo ?? 0) * 100) / 100
  const saldoFinalCompetencia =
    Math.round((saldoInicialValor + totaisCompetencia.entradas - totaisCompetencia.saidas) * 100) /
    100

  // Abrir Modal de Auditoria/Enquadramento pelo Financeiro
  const abrirAuditoria = (m: LinhaCaixinhaItem) => {
    if (m.auditoriaFechadaEm) {
      toast({
        title: 'Auditoria encerrada',
        description: 'Este lançamento já foi processado no encerramento e não pode mais mudar.',
        variant: 'destructive',
      })
      return
    }
    setMovimentoParaAuditar(m)
    if (m.tipo === 'Entrada') {
      // ENTRADA: apenas auditada — sem classificação, grupo ou loja de destino
      setModalAuditoriaAberto(true)
      return
    }
    const classifAtual = (m.classificacao as ClassificacaoEnquadramentoCaixinha) || 'Despesa'
    setAuditClassificacao(classifAtual)
    setAuditTipo(classifAtual === 'CMV' ? 'fornecedor' : 'despesa')
    setAuditGrupoId(m.grupoId || '')
    setAuditDescricaoId(m.descricaoId || '')
    setAuditLojaDestinoId(m.lojaDestinoId || (m as any).loja_id || m.lojaCodigo || '')
    setModalAuditoriaAberto(true)
  }

  // Salvar Auditoria/Enquadramento do movimento do caixinha
  const salvarAuditoria = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!movimentoParaAuditar) return

    // ENTRADA: apenas auditada (quem/quando) — sem classificação, grupo ou loja de destino
    const isEntradaAuditoria = movimentoParaAuditar.tipo === 'Entrada'

    if (!isEntradaAuditoria && auditClassificacao === 'Despesa' && !auditGrupoId) {
      toast({
        title: 'Grupo obrigatório',
        description: 'Para enquadramento como Despesa, selecione o grupo de despesas.',
        variant: 'destructive',
      })
      return
    }

    if (!isEntradaAuditoria && !auditLojaDestinoId) {
      toast({
        title: 'Loja de destino obrigatória',
        description: 'Selecione a loja de destino deste gasto do caixinha.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoAuditoria(true)
    try {
      await enquadrarMovimentoCaixinha({
        id: movimentoParaAuditar.id,
        tipo: isEntradaAuditoria ? 'Entrada' : 'Saída',
        classificacao: auditClassificacao,
        tipo_enquadramento: auditTipo,
        grupo_id: auditClassificacao === 'Despesa' ? auditGrupoId : null,
        descricao_id: auditClassificacao === 'Despesa' ? auditDescricaoId || null : null,
        loja_destino_id: isEntradaAuditoria ? null : auditLojaDestinoId,
        usuario_id: user?.id,
        usuario_nome: user?.name,
      })
      toast({
        title: 'Auditoria concluída',
        description: isEntradaAuditoria
          ? 'Entrada marcada como auditada pelo Financeiro. Entradas não geram despesa.'
          : `Lançamento enquadrado como ${auditClassificacao} com loja de destino gravada.`,
      })
      setModalAuditoriaAberto(false)
      setMovimentoParaAuditar(null)
      await carregarMovimentos()
    } catch (err: any) {
      console.error('Erro ao auditar movimento do caixinha:', err)
      toast({
        title: 'Erro ao auditar',
        description: err.message || 'Falha ao salvar auditoria do lançamento.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoAuditoria(false)
    }
  }

  // Encerrar auditoria: gera despesas por loja/grupo na DRE (idempotente)
  const executarEncerramentoAuditoria = async () => {
    setEncerrando(true)
    try {
      const res = await encerrarAuditoriaCaixinha({
        movimentos: movimentos.map((m) => ({
          ...(m as unknown as MovimentoCaixinhaAuditoria),
          loja_id: (m as any).loja_id || lojaSelecionadaId,
        })),
        usuario_id: user?.id,
        usuario_nome: user?.name,
      })
      toast({
        title: 'Auditoria encerrada!',
        description: `${res.totalProcessados} lançamento(s) processado(s) e ${res.totalDespesasCriadas} despesa(s) gerada(s) por loja/grupo na DRE.`,
      })
      setModalEncerrarAberto(false)
      await carregarMovimentos()
    } catch (err: any) {
      console.error('Erro ao encerrar auditoria do caixinha:', err)
      toast({
        title: 'Falha no encerramento',
        description: err.message || 'Erro ao encerrar a auditoria do caixinha.',
        variant: 'destructive',
      })
    } finally {
      setEncerrando(false)
    }
  }

  // Handler de Novo Lançamento Manual (ou Edição de lançamento existente)
  const handleSalvarManual = async (e: React.FormEvent) => {
    e.preventDefault()
    const valorNum = parseFloat(novoValor.replace(',', '.'))
    if (isNaN(valorNum) || valorNum <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor maior que zero.',
        variant: 'destructive',
      })
      return
    }
    if (!novaDescricao.trim()) {
      toast({ title: 'Descrição obrigatória', variant: 'destructive' })
      return
    }
    // Entrada exige uma das origens pré-cadastradas (seleção fechada, sem digitação livre)
    if (novoTipo === 'credito' && !ORIGENS_ENTRADA_CAIXINHA.includes(novaDescricao.trim())) {
      toast({
        title: 'Origem de entrada inválida',
        description:
          'Selecione uma das origens pré-cadastradas: ' + ORIGENS_ENTRADA_CAIXINHA.join(', ') + '.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvandoManual(true)
      const credito = novoTipo === 'credito' ? valorNum : 0
      const debito = novoTipo === 'debito' ? valorNum : 0
      const dataPb = `${novaData} 00:00:00.000Z`

      if (itemEditandoLancamento?.id) {
        // EDIÇÃO: mantém loja, chave_dedup, fechamento_id e usuário originais
        await pb.collection('caixinha_movimentos').update(itemEditandoLancamento.id, {
          tipo: novoTipo === 'credito' ? 'Entrada' : 'Saída',
          mes_ref: novoMesRef.trim(),
          data: dataPb,
          descricao: novaDescricao.trim(),
          credito,
          debito,
          valor: valorNum,
          numero_recibo_debito: novoTipo === 'debito' ? novoRecibo.trim() : '',
          observacao: novaObservacao.trim(),
        })
        await registrarAuditoriaCaixinha({
          usuarioId: user?.id,
          entidade: 'caixinha_movimentos',
          registroId: itemEditandoLancamento.id,
          campo: 'lancamento',
          valorAnterior: `${itemEditandoLancamento.data} | ${itemEditandoLancamento.descricao} | ${
            itemEditandoLancamento.credito > 0
              ? `+ ${formatBRL(itemEditandoLancamento.credito)}`
              : `- ${formatBRL(itemEditandoLancamento.debito)}`
          }`,
          valorNovo: `${novaData} | ${novaDescricao.trim()} | ${
            novoTipo === 'credito' ? `+ ${formatBRL(valorNum)}` : `- ${formatBRL(valorNum)}`
          }`,
          justificativa: 'Edição de lançamento do livro de caixinha',
        })
        toast({
          title: 'Lançamento atualizado!',
          description: 'Registro alterado e saldo recalculado linha a linha.',
        })
      } else {
        const lojaDestinoId = lojaSelecionadaId === 'all' ? lojaAtiva?.id : lojaSelecionadaId
        if (!lojaDestinoId) {
          toast({ title: 'Selecione uma loja específica para lançar', variant: 'destructive' })
          return
        }
        const descLimpa = novaDescricao.trim().toLowerCase().replace(/\s+/g, '_').substring(0, 40)
        const chaveDedup = `cx_man_${lojaDestinoId}_${novaData}_${descLimpa}_${Date.now()}`

        await pb.collection('caixinha_movimentos').create({
          loja_id: lojaDestinoId,
          tipo: novoTipo === 'credito' ? 'Entrada' : 'Saída',
          mes_ref: novoMesRef.trim(),
          data: dataPb,
          descricao: novaDescricao.trim(),
          credito,
          debito,
          valor: valorNum,
          numero_recibo_debito: novoTipo === 'debito' ? novoRecibo.trim() : '',
          observacao: novaObservacao.trim(),
          usuario_id: user?.id,
          chave_dedup: chaveDedup,
        })

        toast({
          title: 'Lançamento salvo com sucesso!',
          description: `${novoTipo === 'credito' ? 'Crédito' : 'Débito'} de ${formatBRL(valorNum)} incluído no livro de caixinha.`,
        })
      }

      setModalNovoAberto(false)
      setItemEditandoLancamento(null)
      setNovaDescricao('')
      setNovoValor('')
      setNovoRecibo('')
      setNovaObservacao('')
      await carregarMovimentos()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar lançamento',
        description: err.message || 'Falha ao registrar.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoManual(false)
    }
  }

  // Abre o formulário pré-preenchido para editar um lançamento existente
  const abrirEdicaoLancamento = (m: LinhaCaixinhaItem) => {
    setItemEditandoLancamento(m)
    setNovoMesRef(m.mesRef || '')
    setNovaData(m.data || new Date().toISOString().split('T')[0])
    setNovaDescricao(m.descricao || '')
    setNovoTipo(m.credito > 0 ? 'credito' : 'debito')
    setNovoValor(String(m.credito > 0 ? m.credito : (m.debito ?? 0)))
    setNovoRecibo(m.numeroReciboDebito || '')
    setNovaObservacao(m.observacao || '')
    setModalNovoAberto(true)
  }

  // Abre o formulário em branco para novo lançamento
  const abrirNovoLancamento = () => {
    setItemEditandoLancamento(null)
    setNovaDescricao('')
    setNovoValor('')
    setNovoRecibo('')
    setNovaObservacao('')
    setNovoTipo('debito') // Saída por padrão (fornecedores); Entrada troca para seleção fechada
    setModalNovoAberto(true)
  }

  // Exportação XLSX — mesmos dados do filtro atual (mesRef/loja), 1 lançamento por linha
  const handleExportarPlanilha = () => {
    const linhas: LinhaExportacaoCaixa[] = movimentosExibidos.map((m) => ({
      data: m.data ? m.data.split('-').reverse().join('/') : '',
      descricao: m.observacao ? `${m.descricao} — ${m.observacao}` : m.descricao,
      entrada: m.credito > 0 ? m.credito : null,
      saida: m.debito > 0 ? m.debito : null,
      saldo: m.saldoCorrente || 0,
      pagamentoAuditoria: m.auditoriaFechadaEm
        ? 'Fechado'
        : m.statusAuditoria === 'Auditado'
          ? `Auditado${m.classificacao ? ` (${m.classificacao})` : ''}`
          : 'Pendente',
      extras: {
        'Mês Ref': m.mesRef || '',
        Loja: m.lojaCodigo || lojaAtual?.codigo || '',
        'Nº Recibo Débito': m.numeroReciboDebito || '',
      },
    }))
    // Totais do filtro atual (mesmo cálculo dos cartões do cabeçalho)
    const entradas = movimentosExibidos.reduce((s, m) => s + (m.credito || 0), 0)
    const saidas = movimentosExibidos.reduce((s, m) => s + (m.debito || 0), 0)
    const saldo =
      Math.round(movimentosExibidos.reduce((s, m) => s + (m.saldoCorrente || 0), 0) * 100) / 100
    exportarPlanilhaCaixa({
      tela: 'caixinha',
      nomeLoja: parteLojaNoArquivo(lojaAtual?.codigo),
      competencia: filtroMesRef,
      cabecalhos: [
        'Data',
        'Descrição/Fornecedor',
        'Entrada',
        'Saída',
        'Saldo',
        'Pagamento/Auditoria',
        'Mês Ref',
        'Loja',
        'Nº Recibo Débito',
      ],
      linhas,
      totais: {
        entradas: Math.round(entradas * 100) / 100,
        saidas: Math.round(saidas * 100) / 100,
        saldo,
      },
    })
  }

  // Handler de Exclusão de Lançamento Manual
  const handleExcluirLancamento = async () => {
    if (!itemParaExcluir?.id) return
    try {
      setExcluindo(true)
      await pb.collection('caixinha_movimentos').delete(itemParaExcluir.id)
      toast({
        title: 'Lançamento excluído',
        description: 'Item removido do livro de caixinha e saldo recalculado.',
      })
      setModalExcluirAberto(false)
      setItemParaExcluir(null)
      await carregarMovimentos()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir',
        description: err.message || 'Falha na exclusão.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  // Handler de Arquivo XLSX
  const handleSelecionarArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setProcessandoArquivo(true)
      setArquivoUpload(file)
      const buffer = await file.arrayBuffer()
      const resultado = parseCaixinhaWorkbook(buffer)
      setParseResultado(resultado)
      toast({
        title: 'Planilha lida com sucesso!',
        description: `${resultado.linhasValidas} lançamentos identificados. Saldo inicial: ${formatBRL(resultado.saldoInicialDetectado)}.`,
      })
    } catch (err: any) {
      console.error('Erro ao processar arquivo caixinha:', err)
      toast({
        title: 'Erro ao ler arquivo',
        description: err.message || 'Formato de planilha inválido.',
        variant: 'destructive',
      })
      setParseResultado(null)
    } finally {
      setProcessandoArquivo(false)
    }
  }

  // Handler de Confirmação da Importação
  const handleConfirmarImportacao = async () => {
    const lojaDestinoId = lojaSelecionadaId === 'all' ? lojaAtiva?.id : lojaSelecionadaId
    if (!parseResultado || !lojaDestinoId) {
      toast({
        title: 'Selecione uma loja específica para importar a planilha',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvandoImportacao(true)
      const res = await salvarLoteCaixinha({
        lojaId: lojaDestinoId,
        linhas: parseResultado.linhas,
        usuarioId: user?.id,
      })

      toast({
        title: 'Importação concluída!',
        description: `${res.inseridos} lançamentos inseridos e ${res.atualizados} atualizados por upsert para ${lojaAtual?.codigo}.`,
      })

      setModalImportarAberto(false)
      setArquivoUpload(null)
      setParseResultado(null)
      await carregarMovimentos()
    } catch (err: any) {
      toast({
        title: 'Erro ao gravar importação',
        description: err.message || 'Falha no upsert das linhas.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoImportacao(false)
    }
  }

  return (
    <div className="space-y-5 max-w-full mx-auto pb-20 px-2 sm:px-4">
      {/* Header Linear sem badges */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-amber-600" />
            Planilha de Caixinha — Débito e Crédito por Loja
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            MÊS REF • DATA • DESCRIÇÃO • CRÉDITO • DÉBITO • Nº RECIBO DÉBITO • SALDO (recalculado
            linha a linha)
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
            className="h-8 px-2.5 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-800"
          >
            {canAccessAllStores && <option value="all">Todas as Lojas</option>}
            {lojasAutorizadas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.codigo} — {l.nome}
              </option>
            ))}
          </select>

          <Button
            variant="outline"
            onClick={() => setModalFornecedoresAberto(true)}
            size="sm"
            className="h-8 text-xs text-slate-700 hover:bg-slate-100 font-semibold"
          >
            <Store className="w-3.5 h-3.5 mr-1.5" />
            Fornecedores da Caixinha
          </Button>

          <Button
            onClick={() => setModalImportarAberto(true)}
            size="sm"
            className="h-8 text-xs bg-slate-800 hover:bg-slate-900 text-white font-semibold"
          >
            <Upload className="w-3.5 h-3.5 mr-1.5" />
            Importar XLSX
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportarPlanilha}
            className="h-8 text-xs text-slate-700 hover:bg-slate-100 font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
            Exportar planilha
          </Button>

          <Button
            onClick={abrirNovoLancamento}
            size="sm"
            className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Novo Lançamento
          </Button>

          {podeAuditar && (
            <>
              <span className="text-xs text-slate-600 font-semibold whitespace-nowrap">
                {totalAuditados} de {movimentos.length} auditados
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalEncerrarAberto(true)}
                className="h-8 text-xs text-slate-700 hover:bg-slate-100 font-semibold"
              >
                <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                Encerrar auditoria
              </Button>
            </>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={carregarMovimentos}
            className="h-8 px-2 text-xs text-slate-700 hover:bg-slate-100"
            title="Recarregar"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Barra de competência no topo (mesmo padrão do Fornecedor) + filtro de mês */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50/80 px-3 py-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-amber-600" />
          {`Livro de Caixinha — ${competenciaExibida}`}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-500">Filtrar Mês:</span>
          <select
            value={filtroMesRef}
            onChange={(e) => setFiltroMesRef(e.target.value)}
            aria-label="Filtrar por mês de referência"
            className="text-[11px] h-6 px-1 rounded border border-slate-200 bg-white font-mono"
          >
            <option value="todos">Todos ({movimentos.length})</option>
            {listaMesesRef.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Barra de competência no topo (igual ao Fornecedor): 'Livro de Caixinha
          — MM/AA' acima dos cartões, competência exibida */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <FileSpreadsheet className="w-4 h-4 text-amber-600" />
        <span className="text-sm font-bold text-slate-900">
          Livro de Caixinha — {competenciaExibida}
        </span>
        {lojaAtual?.codigo && (
          <span className="text-xs font-semibold text-slate-500">({lojaAtual.codigo})</span>
        )}
      </div>

      {/* Cartões de resumo (formato Fornecedor): Saldo Inicial, Entradas, Saídas
          e Saldo Final da competência exibida (inicial + entradas − saídas) */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Saldo Inicial
          </span>
          <div
            className={`text-xl font-bold font-mono ${
              saldoInicialValor < 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatBRL(saldoInicialValor)}
          </div>
          <span className="text-[10px] text-slate-500 font-normal">
            Fechamento {saldoInicialCompetencia?.competenciaAnterior ?? '—'} da mesma loja
          </span>
        </Card>

        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Entradas</span>
          <div className="text-xl font-bold font-mono text-emerald-700">
            {formatBRL(totaisCompetencia.entradas)}
          </div>
          <span className="text-[10px] text-slate-500 font-normal">
            Sangrias do caixa, escritório e transf.
          </span>
        </Card>

        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Saídas</span>
          <div className="text-xl font-bold font-mono text-slate-800">
            {formatBRL(totaisCompetencia.saidas)}
          </div>
          <span className="text-[10px] text-slate-500 font-normal">
            Despesas, VR, material, transporte
          </span>
        </Card>

        <Card className="p-3 border-slate-200 shadow-sm bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">
            Saldo Final
          </span>
          <div
            className={`text-xl font-bold font-mono ${
              saldoFinalCompetencia < 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formatBRL(saldoFinalCompetencia)}
          </div>
          <span className="text-[10px] text-slate-500 font-normal">
            Vira o saldo inicial do mês seguinte
          </span>
        </Card>
      </div>

      {/* Regra de Negócio Linear sem badges */}
      <div className="p-2.5 bg-amber-50/60 border border-amber-200 rounded text-slate-700 text-xs">
        <span className="font-semibold text-amber-900">Alimentação Automática:</span> Sangria do
        caixa com observação "sangria para caixinha" entra automaticamente como crédito no livro da
        loja. Entradas por transferência (ex: ENTRADA CX L3) e escritório somam como crédito. Saídas
        manuais registram o número de recibo de débito com recálculo automático do saldo linha a
        linha.
      </div>

      {/* Tabela Oficial de Caixinha */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-3 border-b border-slate-200 bg-slate-50/80 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-amber-600" />
            {`Livro de Caixinha — ${
              filtroMesRef !== 'todos'
                ? filtroMesRef
                : (() => {
                    const d = new Date()
                    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`
                  })()
            }`}{' '}
            ({movimentosExibidos.length} linhas)
          </CardTitle>
          {filtroMesRef !== 'todos' && (
            <span className="text-xs text-slate-600 font-mono">
              Filtro ativo: <strong>{filtroMesRef}</strong>
            </span>
          )}
        </CardHeader>

        <div className="overflow-x-auto max-h-[650px]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100 text-slate-700 uppercase tracking-wider text-[10px] sticky top-0 z-10 border-b border-slate-200">
              <tr>
                {lojaSelecionadaId === 'all' && (
                  <CabecalhoOrdenavel
                    campo="loja"
                    label="LOJA"
                    ordenacao={ordCaixinha}
                    onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'asc'))}
                    alinhamento="center"
                    className="p-2.5 border-r border-slate-200 text-center w-20"
                  />
                )}
                <CabecalhoOrdenavel
                  campo="mesRef"
                  label="MÊS REF"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  alinhamento="center"
                  className="p-2.5 border-r border-slate-200 text-center w-24"
                />
                <CabecalhoOrdenavel
                  campo="data"
                  label="DATA"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="center"
                  className="p-2.5 border-r border-slate-200 text-center w-24"
                />
                <CabecalhoOrdenavel
                  campo="descricao"
                  label="DESCRIÇÃO"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="p-2.5 border-r border-slate-200"
                />
                <CabecalhoOrdenavel
                  campo="credito"
                  label="CRÉDITO"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-2.5 border-r border-slate-200 text-right w-28"
                />
                <CabecalhoOrdenavel
                  campo="debito"
                  label="DÉBITO"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-2.5 border-r border-slate-200 text-right w-28"
                />
                <CabecalhoOrdenavel
                  campo="recibo"
                  label="Nº RECIBO DÉBITO"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  alinhamento="center"
                  className="p-2.5 border-r border-slate-200 text-center w-32"
                />
                <CabecalhoOrdenavel
                  campo="saldo"
                  label="SALDO"
                  ordenacao={ordCaixinha}
                  onOrdenar={(c) => setOrdCaixinha((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-2.5 border-r border-slate-200 text-right w-32 bg-slate-200/70 font-bold"
                />
                {podeAuditar && <th className="p-2.5 text-center w-20">AUDITORIA</th>}
                <th className="p-2.5 text-center w-16">AÇÕES</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {loading ? (
                <tr>
                  <td
                    colSpan={(lojaSelecionadaId === 'all' ? 9 : 8) + (podeAuditar ? 1 : 0)}
                    className="p-8 text-center text-slate-400"
                  >
                    Carregando livro de caixinha...
                  </td>
                </tr>
              ) : movimentosExibidos.length === 0 ? (
                <tr>
                  <td
                    colSpan={(lojaSelecionadaId === 'all' ? 9 : 8) + (podeAuditar ? 1 : 0)}
                    className="p-8 text-center text-slate-400"
                  >
                    Nenhum lançamento no caixinha. Importe a planilha XLSX ou adicione um novo
                    lançamento.
                  </td>
                </tr>
              ) : (
                <>
                  {/* Linha do SALDO INICIAL da competência (vindo da anterior),
                      destacada antes das entradas — mesma lógica do Fornecedor */}
                  {saldoInicialCompetencia && (
                    <tr className="bg-amber-50/70 font-semibold">
                      {lojaSelecionadaId === 'all' && (
                        <td className="p-2 border-r border-slate-200 text-center font-sans font-semibold text-slate-700">
                          {lojaAtual?.codigo || '—'}
                        </td>
                      )}
                      <td
                        colSpan={1}
                        className="p-2 border-r border-slate-200 text-center text-slate-700 font-sans"
                      >
                        {saldoInicialCompetencia.competenciaAnterior}
                      </td>
                      <td
                        colSpan={3}
                        className="p-2 border-r border-slate-200 text-slate-900 font-sans font-medium"
                      >
                        SALDO INICIAL (fechamento {saldoInicialCompetencia.competenciaAnterior})
                      </td>
                      <td className="p-2 border-r border-slate-200" />
                      <td className="p-2 border-r border-slate-200" />
                      <td className="p-2 border-r border-slate-200" />
                      {podeAuditar && <td className="p-2 border-r border-slate-200" />}
                      <td
                        className={`p-2 border-r border-slate-200 text-right font-bold bg-slate-50/60 ${
                          saldoInicialCompetencia.saldo < 0 ? 'text-rose-600' : 'text-slate-900'
                        }`}
                      >
                        {formatBRL(saldoInicialCompetencia.saldo)}
                      </td>
                      <td className="p-1.5 text-center" />
                    </tr>
                  )}
                  {movimentosExibidos.map((m, idx) => {
                    const isSaldoInicial =
                      m.tipo === 'Saldo Inicial' ||
                      m.descricao.toUpperCase().includes('SALDO CAIXINHA')

                    return (
                      <tr
                        key={m.id || idx}
                        className={`hover:bg-slate-50 transition-colors ${
                          isSaldoInicial ? 'bg-amber-50/70 font-semibold' : ''
                        }`}
                      >
                        {/* LOJA (quando Todas as lojas selecionado) */}
                        {lojaSelecionadaId === 'all' && (
                          <td className="p-2 border-r border-slate-200 text-center font-sans font-semibold text-slate-700">
                            {m.lojaCodigo || '—'}
                          </td>
                        )}

                        {/* MÊS REF */}
                        <td className="p-2 border-r border-slate-200 text-center text-slate-700 font-sans">
                          {m.mesRef || '—'}
                        </td>

                        {/* DATA */}
                        <td className="p-2 border-r border-slate-200 text-center text-slate-800 whitespace-nowrap">
                          {m.data ? m.data.split('-').reverse().join('/') : '—'}
                        </td>

                        {/* DESCRIÇÃO */}
                        <td className="p-2 border-r border-slate-200 text-slate-900 font-sans font-medium">
                          {m.descricao}
                          {m.observacao ? (
                            <span className="block text-[10px] font-normal text-slate-500 italic">
                              {m.observacao}
                            </span>
                          ) : null}
                        </td>

                        {/* CREDITO */}
                        <td className="p-2 border-r border-slate-200 text-right text-emerald-700 font-bold">
                          {m.credito > 0 ? formatBRL(m.credito) : ''}
                        </td>

                        {/* DEBITO */}
                        <td className="p-2 border-r border-slate-200 text-right text-rose-600 font-semibold">
                          {m.debito > 0 ? formatBRL(m.debito) : ''}
                        </td>

                        {/* Nº RECIBO DEBITO */}
                        <td className="p-2 border-r border-slate-200 text-center text-slate-700">
                          {m.numeroReciboDebito || ''}
                        </td>
                        {podeAuditar && (
                          <td className="p-2 border-r border-slate-200 text-center">
                            {m.auditoriaFechadaEm ? (
                              <span
                                className="text-[10px] text-slate-400 italic"
                                title="Auditoria encerrada"
                              >
                                Fechado
                              </span>
                            ) : m.statusAuditoria === 'Auditado' ? (
                              <button
                                type="button"
                                onClick={() => abrirAuditoria(m)}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-800"
                                title={`Auditado${m.classificacao ? ` (${m.classificacao})` : ''}`}
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                {m.classificacao || 'Auditado'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => abrirAuditoria(m)}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 hover:text-blue-900"
                                title="Auditar e enquadrar gasto"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Auditar
                              </button>
                            )}
                          </td>
                        )}

                        {/* SALDO CORRENTE RECALCULADO */}
                        <td
                          className={`p-2 border-r border-slate-200 text-right font-bold bg-slate-50/60 ${
                            (m.saldoCorrente || 0) < 0 ? 'text-rose-600' : 'text-slate-900'
                          }`}
                        >
                          {formatBRL(m.saldoCorrente || 0)}
                        </td>

                        {/* AÇÕES */}
                        <td className="p-1.5 text-center">
                          {m.id && (
                            <span className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => abrirEdicaoLancamento(m)}
                                className="p-1 text-slate-400 hover:text-slate-700 transition-colors"
                                title="Editar lançamento"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setItemParaExcluir(m)
                                  setModalExcluirAberto(true)
                                }}
                                className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                                title="Excluir lançamento"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          )}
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

      {/* MODAL 1: NOVO LANÇAMENTO MANUAL */}
      <Dialog open={modalNovoAberto} onOpenChange={setModalNovoAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              {itemEditandoLancamento ? (
                <Pencil className="w-4 h-4 text-amber-600" />
              ) : (
                <Plus className="w-4 h-4 text-amber-600" />
              )}
              {itemEditandoLancamento
                ? `Editar Lançamento no Caixinha — ${itemEditandoLancamento.lojaCodigo || lojaAtual?.codigo}`
                : `Novo Lançamento no Caixinha — ${lojaAtual?.codigo}`}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {itemEditandoLancamento
                ? 'Altere mes ref, data, descrição, tipo, valor e nº recibo. O saldo é recalculado ao salvar.'
                : 'Lançamento manual de entrada (crédito) ou saída rápida (débito) com recálculo imediato do saldo.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarManual} className="space-y-3 py-2 text-slate-700">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Tipo de Movimento</label>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNovoTipo('debito')
                      // Descrição de Entrada não vale para Saída — limpa se era origem fixa
                      setNovaDescricao((d) => (ORIGENS_ENTRADA_CAIXINHA.includes(d) ? '' : d))
                    }}
                    className={`py-1.5 text-center rounded border font-semibold ${
                      novoTipo === 'debito'
                        ? 'border-rose-600 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    Débito (Saída)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNovoTipo('credito')
                      // Descrição de Saída não vale para Entrada — limpa se não for origem fixa
                      setNovaDescricao((d) => (ORIGENS_ENTRADA_CAIXINHA.includes(d) ? d : ''))
                    }}
                    className={`py-1.5 text-center rounded border font-semibold ${
                      novoTipo === 'credito'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    Crédito (Entrada)
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Mês Referência</label>
                <Input
                  type="text"
                  placeholder="Ex: mar.-21 ou 03/21"
                  value={novoMesRef}
                  onChange={(e) => setNovoMesRef(e.target.value)}
                  className="h-8 text-xs font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Data</label>
                <Input
                  type="date"
                  value={novaData}
                  onChange={(e) => setNovaData(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Valor (R$)</label>
                <Input
                  type="text"
                  placeholder="0,00"
                  value={novoValor}
                  onChange={(e) => setNovoValor(e.target.value)}
                  className="h-8 text-xs font-mono font-bold"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              {novoTipo === 'credito' ? (
                <>
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-700 block">Origem da Entrada</label>
                    <span className="text-[10px] text-slate-400">Seleção fechada</span>
                  </div>
                  <select
                    aria-label="Origem da entrada do caixinha"
                    value={novaDescricao}
                    onChange={(e) => setNovaDescricao(e.target.value)}
                    className="w-full h-8 text-xs px-2 rounded border border-slate-300 bg-white text-slate-700"
                    required
                  >
                    <option value="">-- Selecione a origem da entrada --</option>
                    {ORIGENS_ENTRADA_CAIXINHA.map((origem) => (
                      <option key={origem} value={origem}>
                        {origem}
                      </option>
                    ))}
                    {/* Origem legada (entrada antiga com outra descrição) exibida para não travar a edição */}
                    {novaDescricao.trim() &&
                      !ORIGENS_ENTRADA_CAIXINHA.includes(novaDescricao.trim()) && (
                        <option value={novaDescricao}>{novaDescricao} (origem antiga)</option>
                      )}
                  </select>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-700 block">Descrição</label>
                    <span className="text-[10px] text-slate-400">
                      Selecione ou digite livremente
                    </span>
                  </div>

                  {/* Seletor rápido de sugestões recorrentes (fornecedores da caixinha) */}
                  <select
                    aria-label="Sugestões de descrição recorrente"
                    value={sugestoesDescricao.includes(novaDescricao) ? novaDescricao : ''}
                    onChange={(e) => {
                      if (e.target.value) {
                        setNovaDescricao(e.target.value)
                      }
                    }}
                    className="w-full h-8 text-xs px-2 rounded border border-slate-300 bg-white text-slate-700"
                  >
                    <option value="">-- Seleção rápida de descrição recorrente --</option>
                    {sugestoesDescricao.map((sug) => (
                      <option key={sug} value={sug}>
                        {sug}
                      </option>
                    ))}
                  </select>

                  {/* Campo com datalist para digitação livre e autocomplete */}
                  <Input
                    type="text"
                    list="caixinha-descricoes-list"
                    placeholder="Ou digite livremente (ex: VR DOMINGO/FERIADO, UBER, MATERIAL...)"
                    value={novaDescricao}
                    onChange={(e) => setNovaDescricao(e.target.value)}
                    className="h-8 text-xs"
                    required
                  />
                  <datalist id="caixinha-descricoes-list">
                    {sugestoesDescricao.map((sug) => (
                      <option key={sug} value={sug} />
                    ))}
                  </datalist>
                </>
              )}
            </div>

            {novoTipo === 'debito' && (
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Nº Recibo Débito (Opcional)
                </label>
                <Input
                  type="text"
                  placeholder="Ex: 1, 2, 3..."
                  value={novoRecibo}
                  onChange={(e) => setNovoRecibo(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="caixinha-observacao" className="font-semibold text-slate-700 block">
                Observação (Opcional)
              </label>
              <Input
                id="caixinha-observacao"
                type="text"
                placeholder="Ex: pagamento adiantado, ajuste de saldo..."
                value={novaObservacao}
                onChange={(e) => setNovaObservacao(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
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
                disabled={salvandoManual}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {salvandoManual
                  ? 'Salvando...'
                  : itemEditandoLancamento
                    ? 'Salvar Alterações'
                    : 'Registrar Lançamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: IMPORTAÇÃO XLSX NA PRÓPRIA TELA */}
      <Dialog open={modalImportarAberto} onOpenChange={setModalImportarAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Importar Planilha XLSX de Caixinha — {lojaAtual?.codigo}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Lê as colunas MÊS REF, DATA, DESCRIÇÃO, CREDITO, DEBITO, Nº RECIBO DEBITO e SALDO. A
              primeira linha "SALDO CAIXINHA" define o saldo inicial. Os dados são persistidos via
              upsert.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Upload Input */}
            <div className="p-4 border-2 border-dashed border-slate-300 rounded-lg text-center bg-slate-50 hover:bg-slate-100 transition-colors">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx, .xls"
                onChange={handleSelecionarArquivo}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={processandoArquivo}
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold bg-white"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5" />
                {processandoArquivo
                  ? 'Lendo planilha...'
                  : arquivoUpload
                    ? arquivoUpload.name
                    : 'Selecionar Arquivo CAIXINHA.xlsx'}
              </Button>
              <p className="text-[11px] text-slate-500 mt-2">
                Suporta planilhas oficiais com abas CAIXINHA e VALORES CONSOLIDADOS.
              </p>
            </div>

            {/* Pré-visualização do Parse */}
            {parseResultado && (
              <div className="space-y-3">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg grid grid-cols-2 sm:grid-cols-4 gap-2 text-emerald-950 font-mono text-[11px]">
                  <div>
                    <span className="text-emerald-700 block font-sans text-[10px]">
                      Lançamentos
                    </span>
                    <strong>{parseResultado.linhasValidas} linhas</strong>
                  </div>
                  <div>
                    <span className="text-emerald-700 block font-sans text-[10px]">
                      Saldo Inicial
                    </span>
                    <strong>{formatBRL(parseResultado.saldoInicialDetectado)}</strong>
                  </div>
                  <div>
                    <span className="text-emerald-700 block font-sans text-[10px]">
                      Total Créditos
                    </span>
                    <strong>{formatBRL(parseResultado.totalCreditos)}</strong>
                  </div>
                  <div>
                    <span className="text-emerald-700 block font-sans text-[10px]">
                      Saldo Final
                    </span>
                    <strong>{formatBRL(parseResultado.saldoFinalCalculado)}</strong>
                  </div>
                </div>

                {/* Aba de Valores Consolidados para Conferência se existir */}
                {parseResultado.abaConsolidados && parseResultado.abaConsolidados.length > 0 && (
                  <div className="p-2.5 bg-slate-100 border border-slate-200 rounded text-slate-800 text-[11px]">
                    <span className="font-semibold block font-sans text-[10px] uppercase text-slate-600 mb-1">
                      Conferência — Aba Valores Consolidados (
                      {parseResultado.abaConsolidados.length} lojas):
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {parseResultado.abaConsolidados.slice(0, 10).map((c, idx) => (
                        <span
                          key={idx}
                          className="bg-white px-2 py-0.5 rounded border border-slate-200 font-mono"
                        >
                          {c.lojaIdentificador}: {formatBRL(c.saldoFinal)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Amostra das Primeiras Linhas */}
                <div className="border border-slate-200 rounded overflow-hidden max-h-56 overflow-y-auto">
                  <table className="w-full text-[11px] text-left border-collapse font-mono">
                    <thead className="bg-slate-100 text-slate-600 text-[9px] uppercase border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="p-1.5 border-r border-slate-200">Mês Ref</th>
                        <th className="p-1.5 border-r border-slate-200">Data</th>
                        <th className="p-1.5 border-r border-slate-200">Descrição</th>
                        <th className="p-1.5 border-r border-slate-200 text-right">Crédito</th>
                        <th className="p-1.5 border-r border-slate-200 text-right">Débito</th>
                        <th className="p-1.5 text-right bg-slate-200/60">Saldo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parseResultado.linhas.slice(0, 15).map((l, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-1.5 border-r border-slate-200">{l.mesRef}</td>
                          <td className="p-1.5 border-r border-slate-200">{l.data}</td>
                          <td className="p-1.5 border-r border-slate-200 truncate max-w-[150px]">
                            {l.descricao}
                          </td>
                          <td className="p-1.5 border-r border-slate-200 text-right text-emerald-700">
                            {l.credito > 0 ? formatBRL(l.credito) : ''}
                          </td>
                          <td className="p-1.5 border-r border-slate-200 text-right text-rose-600">
                            {l.debito > 0 ? formatBRL(l.debito) : ''}
                          </td>
                          <td className="p-1.5 text-right font-bold bg-slate-50/60">
                            {formatBRL(l.saldoCorrente || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {parseResultado.linhas.length > 15 && (
                  <p className="text-[10px] text-slate-400 italic text-right">
                    Exibindo 15 de {parseResultado.linhas.length} linhas lidas.
                  </p>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={salvandoImportacao}
              onClick={() => setModalImportarAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={!parseResultado || salvandoImportacao}
              onClick={handleConfirmarImportacao}
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              {salvandoImportacao
                ? 'Gravando no Banco...'
                : `Confirmar e Importar (${parseResultado?.linhasValidas || 0} lançamentos)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: EXCLUIR LANÇAMENTO */}
      <Dialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Confirmar Exclusão de Lançamento
            </DialogTitle>
          </DialogHeader>

          {itemParaExcluir && (
            <div className="space-y-2 py-2 text-slate-700">
              <p>Deseja remover este lançamento do livro de caixinha da {lojaAtual?.codigo}?</p>
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded font-mono space-y-1">
                <div>
                  Data: <strong>{itemParaExcluir.data}</strong>
                </div>
                <div>
                  Descrição: <strong>{itemParaExcluir.descricao}</strong>
                </div>
                <div>
                  Valor:{' '}
                  <strong>
                    {itemParaExcluir.credito > 0
                      ? `+ ${formatBRL(itemParaExcluir.credito)}`
                      : `- ${formatBRL(itemParaExcluir.debito)}`}
                  </strong>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                O saldo corrente das linhas subsequentes será recalculado automaticamente.
              </p>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={excluindo}
              onClick={() => setModalExcluirAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindo}
              onClick={handleExcluirLancamento}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {excluindo ? 'Excluindo...' : 'Sim, Excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: AUDITORIA / ENQUADRAMENTO DO GASTO (FINANCEIRO) */}
      <Dialog open={modalAuditoriaAberto} onOpenChange={setModalAuditoriaAberto}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-900" />
              Auditoria Financeira — Enquadramento do Gasto
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Defina se esta saída do caixinha entra como Despesa operacional (com grupo na DRE) ou
              como CMV (custo de mercadoria/fornecedor), e a loja de destino do valor integral.
            </DialogDescription>
          </DialogHeader>

          {movimentoParaAuditar && (
            <form onSubmit={salvarAuditoria} className="space-y-3 text-slate-700">
              {movimentoParaAuditar.tipo === 'Entrada' && (
                <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded text-[11px] text-slate-700">
                  <span className="font-semibold text-emerald-900">Entrada do caixinha:</span>{' '}
                  lançamentos de entrada são apenas <strong>auditados</strong> pelo Financeiro
                  (quem/quando gravados automaticamente) — não recebem grupo de despesas nem loja de
                  destino, e nunca geram despesa na DRE ao encerrar a auditoria.
                </div>
              )}

              {/* Resumo do lançamento */}
              <div className="bg-slate-50 p-2.5 rounded border border-slate-200 space-y-1 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500">Data:</span>
                  <strong className="text-slate-900">
                    {movimentoParaAuditar.data
                      ? movimentoParaAuditar.data.split('-').reverse().join('/')
                      : '—'}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Descrição:</span>
                  <span className="text-slate-900 text-right truncate max-w-[220px]">
                    {movimentoParaAuditar.descricao}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Valor:</span>
                  <strong className="text-rose-700">
                    {formatBRL(
                      movimentoParaAuditar.debito > 0
                        ? movimentoParaAuditar.debito
                        : movimentoParaAuditar.credito,
                    )}
                  </strong>
                </div>
              </div>

              {movimentoParaAuditar.tipo !== 'Entrada' && (
                <>
                  {/* Classificação */}
                  <div className="space-y-1">
                    <Label className="font-semibold text-slate-700">Enquadramento Contábil *</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAuditClassificacao('Despesa')
                          setAuditTipo('despesa')
                        }}
                        className={`py-1.5 text-center rounded border font-semibold ${
                          auditClassificacao === 'Despesa'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        Despesa Operacional
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuditClassificacao('CMV')
                          setAuditTipo('fornecedor')
                          setAuditGrupoId('')
                          setAuditDescricaoId('')
                        }}
                        className={`py-1.5 text-center rounded border font-semibold ${
                          auditClassificacao === 'CMV'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        CMV (Fornecedor)
                      </button>
                    </div>
                  </div>

                  {/* Grupo e Descrição padronizada da DRE (se Despesa) */}
                  {auditClassificacao === 'Despesa' && (
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <Label className="font-semibold text-slate-700">Grupo de Despesa *</Label>
                        <Select value={auditGrupoId} onValueChange={setAuditGrupoId}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Selecione o grupo na DRE..." />
                          </SelectTrigger>
                          <SelectContent className="max-h-60">
                            {gruposDespesa.map((g) => (
                              <SelectItem key={g.id} value={g.id} className="text-xs">
                                {g.nome}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="font-semibold text-slate-700">
                          Classificação / Descrição Padronizada (Opcional)
                        </Label>
                        <Select value={auditDescricaoId} onValueChange={setAuditDescricaoId}>
                          <SelectTrigger className="h-8 text-xs">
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

                  {/* Loja de destino do valor integral */}
                  <div className="space-y-1">
                    <Label className="font-semibold text-slate-700">Loja de Destino *</Label>
                    <Select value={auditLojaDestinoId} onValueChange={setAuditLojaDestinoId}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Selecione a loja que absorve o gasto..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {lojasTodas.map((l) => (
                          <SelectItem key={l.id} value={l.id} className="text-xs">
                            {l.codigo} — {l.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-slate-500">
                      O valor integral é gravado na loja de destino (enquadramento item a item, sem
                      rateio fracionado).
                    </p>
                  </div>
                </>
              )}

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setModalAuditoriaAberto(false)}
                  disabled={salvandoAuditoria}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={salvandoAuditoria}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  {salvandoAuditoria
                    ? 'Gravando...'
                    : movimentoParaAuditar.tipo === 'Entrada'
                      ? 'Confirmar Auditoria da Entrada'
                      : 'Confirmar Enquadramento'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 6: CONFIRMAÇÃO DO ENCERRAMENTO DA AUDITORIA */}
      <AlertDialog open={modalEncerrarAberto} onOpenChange={setModalEncerrarAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Encerrar a auditoria do caixinha?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              <p>
                Esta ação é <strong>explícita e definitiva</strong>. Ao encerrar:
              </p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  Cada saída auditada gera <strong>uma despesa por loja/grupo</strong> no módulo de
                  Despesas (alimentando a DRE), com o valor integral na loja de destino.
                </li>
                <li>
                  Os lançamentos processados ficam <strong>bloqueados para novas auditorias</strong>{' '}
                  (auditoria_fechada_em preenchido).
                </li>
                <li>
                  O encerramento é <strong>idempotente</strong>: lançamentos já processados são
                  ignorados em nova execução.
                </li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={encerrando} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={executarEncerramentoAuditoria}
              disabled={encerrando}
              className="bg-emerald-700 text-white hover:bg-emerald-800 text-xs"
            >
              {encerrando ? 'Encerrando e gerando despesas...' : 'Confirmar e Encerrar Auditoria'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* MODAL 4: FORNECEDORES DA CAIXINHA (CADASTRO GLOBAL DE PRÉ-DESCRIÇÕES) */}
      <ModalFornecedoresCaixinha
        aberto={modalFornecedoresAberto}
        onOpenChange={setModalFornecedoresAberto}
        fornecedores={fornecedoresCaixinha}
        carregando={fornecedoresCarregando}
        podeEditar={podeEditarFornecedores}
        usuarioId={user?.id}
        onAtualizado={carregarFornecedores}
      />
    </div>
  )
}

export default Caixinha
