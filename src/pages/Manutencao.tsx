import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import {
  listarManutencaoPreventiva,
  criarManutencaoPreventiva,
  atualizarManutencaoPreventiva,
  registrarExecucaoPreventiva,
  excluirManutencaoPreventiva,
  listarManutencaoCorretiva,
  criarManutencaoCorretiva,
  atualizarManutencaoCorretiva,
  resolverManutencaoCorretiva,
  excluirManutencaoCorretiva,
  importarManutencaoXlsx,
  classificarPrazoPreventiva,
  calcularProximaData,
  extrairCompetenciaMmAa,
  formatarDataIso,
  parseDataLocal,
  ResultadoImportacaoGeral,
} from '@/services/manutencaoService'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import type {
  ManutencaoPreventiva,
  ManutencaoCorretiva,
  PeriodicidadeManutencao,
  SituacaoManutencaoCorretiva,
  PrioridadeManutencaoCorretiva,
  Loja,
} from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Wrench,
  Calendar,
  AlertCircle,
  Clock,
  CheckCircle2,
  Plus,
  UploadCloud,
  Search,
  Filter,
  Trash2,
  Edit2,
  History,
  FileSpreadsheet,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'

export default function ManutencaoPage() {
  const {
    user,
    lojaAtiva,
    lojasAutorizadas,
    canAccessAllStores,
    podeTrocarEntreVinculos,
    isAdmin,
  } = useAuth()
  const [abaAtiva, setAbaAtiva] = useState<'preventiva' | 'corretiva'>('preventiva')

  // Pode selecionar loja: multiloja de escritório (canAccessAllStores — grupo inteiro)
  // OU perfil PERSONALIZADO com mais de 1 vínculo ativo (podeTrocarEntreVinculos —
  // troca somente ENTRE AS SUAS lojas autorizadas, ex.: manutencao@ 'Compras/Mnt').
  const podeSelecionarLoja = canAccessAllStores || podeTrocarEntreVinculos

  // Filtro de Loja: se não tiver permissão multiloja, fica travado na loja do usuário
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>(
    lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? ''),
  )

  useEffect(() => {
    if (lojaAtiva?.id && !podeSelecionarLoja) {
      setLojaSelecionadaId(lojaAtiva.id)
    } else if (lojaAtiva?.id && !lojaSelecionadaId) {
      setLojaSelecionadaId(lojaAtiva.id)
    }
  }, [lojaAtiva, podeSelecionarLoja, lojaSelecionadaId])

  // ========================================================
  // ESTADO: PREVENTIVA
  // ========================================================
  const [itensPreventiva, setItensPreventiva] = useState<ManutencaoPreventiva[]>([])
  const [carregandoPreventiva, setCarregandoPreventiva] = useState(false)
  const [buscaPreventiva, setBuscaPreventiva] = useState('')
  const [filtroPrazoPreventiva, setFiltroPrazoPreventiva] = useState<
    'todas' | 'vencidas' | 'a_vencer' | 'em_dia'
  >('todas')
  const [competenciaPreventiva, setCompetenciaPreventiva] = useState<string>(() => {
    const d = new Date()
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`
  })

  // Modais Preventiva
  const [modalNovaPreventiva, setModalNovaPreventiva] = useState(false)
  const [itemEdicaoPreventiva, setItemEdicaoPreventiva] = useState<ManutencaoPreventiva | null>(
    null,
  )
  const [itemExecucaoPreventiva, setItemExecucaoPreventiva] = useState<ManutencaoPreventiva | null>(
    null,
  )
  const [dataExecucao, setDataExecucao] = useState(formatarDataIso(new Date()))
  const [obsExecucao, setObsExecucao] = useState('')
  const [itemHistorico, setItemHistorico] = useState<ManutencaoPreventiva | null>(null)

  // Formulário Nova/Edição Preventiva
  const [formPrevLojaId, setFormPrevLojaId] = useState('')
  const [formPrevNumero, setFormPrevNumero] = useState('')
  const [formPrevAtividade, setFormPrevAtividade] = useState('')
  const [formPrevPeriodicidade, setFormPrevPeriodicidade] =
    useState<PeriodicidadeManutencao>('Mensal')
  const [formPrevDataRealizacao, setFormPrevDataRealizacao] = useState('')
  const [formPrevDataASerFeita, setFormPrevDataASerFeita] = useState('')
  const [formPrevObservacao, setFormPrevObservacao] = useState('')

  // Upload XLSX
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [modalImportacao, setModalImportacao] = useState(false)
  const [importando, setImportando] = useState(false)
  const [resultadoImport, setResultadoImport] = useState<ResultadoImportacaoGeral | null>(null)

  // ========================================================
  // ESTADO: CORRETIVA
  // ========================================================
  const [itensCorretiva, setItensCorretiva] = useState<ManutencaoCorretiva[]>([])
  const [carregandoCorretiva, setCarregandoCorretiva] = useState(false)
  const [buscaCorretiva, setBuscaCorretiva] = useState('')
  const [filtroSituacaoCorretiva, setFiltroSituacaoCorretiva] = useState<string>('todas')
  const [filtroPrioridadeCorretiva, setFiltroPrioridadeCorretiva] = useState<string>('todas')
  const [competenciaCorretiva, setCompetenciaCorretiva] = useState<string>(() => {
    const d = new Date()
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`
  })

  // Modais Corretiva
  const [modalNovaCorretiva, setModalNovaCorretiva] = useState(false)
  const [itemEdicaoCorretiva, setItemEdicaoCorretiva] = useState<ManutencaoCorretiva | null>(null)
  const [itemResolverCorretiva, setItemResolverCorretiva] = useState<ManutencaoCorretiva | null>(
    null,
  )
  const [dataResolucao, setDataResolucao] = useState(formatarDataIso(new Date()))
  const [obsResolucao, setObsResolucao] = useState('')

  // Formulário Nova/Edição Corretiva
  const [formCorrLojaId, setFormCorrLojaId] = useState('')
  const [formCorrData, setFormCorrData] = useState(formatarDataIso(new Date()))
  const [formCorrAtividade, setFormCorrAtividade] = useState('')
  const [formCorrSituacao, setFormCorrSituacao] = useState<SituacaoManutencaoCorretiva>('Pendente')
  const [formCorrPrioridade, setFormCorrPrioridade] =
    useState<PrioridadeManutencaoCorretiva>('Média')
  const [formCorrLocal, setFormCorrLocal] = useState('Taubaté Centro')
  const [formCorrSemanaData, setFormCorrSemanaData] = useState('')
  const [formCorrObservacao, setFormCorrObservacao] = useState('')

  // Ordenação visual das grades
  type ColunaPreventiva =
    | 'numero'
    | 'loja'
    | 'atividade'
    | 'periodicidade'
    | 'competencia'
    | 'data_realizacao'
    | 'data_a_ser_feita'
    | 'observacao'
  const [ordPreventiva, setOrdPreventiva] = useState<EstadoOrdenacao<ColunaPreventiva> | null>({
    campo: 'data_a_ser_feita',
    direcao: 'asc',
  })

  type ColunaCorretiva =
    | 'competencia'
    | 'data'
    | 'loja'
    | 'atividade_servico'
    | 'prioridade'
    | 'situacao'
    | 'local'
    | 'observacao'
  const [ordCorretiva, setOrdCorretiva] = useState<EstadoOrdenacao<ColunaCorretiva> | null>({
    campo: 'data',
    direcao: 'desc',
  })

  // ========================================================
  // CARREGAMENTO DE DADOS
  // ========================================================
  const carregarPreventiva = async () => {
    try {
      setCarregandoPreventiva(true)
      const lojaFiltro = podeSelecionarLoja
        ? lojaSelecionadaId === 'todas'
          ? undefined
          : lojaSelecionadaId
        : lojaSelecionadaId || lojaAtiva?.id

      const dados = await listarManutencaoPreventiva(lojaFiltro)
      setItensPreventiva(dados)
    } catch (err: any) {
      toast.error('Erro ao carregar manutenções preventivas: ' + (err.message || ''))
    } finally {
      setCarregandoPreventiva(false)
    }
  }

  const carregarCorretiva = async () => {
    try {
      setCarregandoCorretiva(true)
      const lojaFiltro = podeSelecionarLoja
        ? lojaSelecionadaId === 'todas'
          ? undefined
          : lojaSelecionadaId
        : lojaSelecionadaId || lojaAtiva?.id

      const sitFiltro =
        filtroSituacaoCorretiva !== 'todas'
          ? (filtroSituacaoCorretiva as SituacaoManutencaoCorretiva)
          : undefined
      const prioFiltro =
        filtroPrioridadeCorretiva !== 'todas'
          ? (filtroPrioridadeCorretiva as PrioridadeManutencaoCorretiva)
          : undefined

      const dados = await listarManutencaoCorretiva({
        lojaId: lojaFiltro,
        situacao: sitFiltro,
        prioridade: prioFiltro,
      })
      setItensCorretiva(dados)
    } catch (err: any) {
      toast.error('Erro ao carregar manutenções corretivas: ' + (err.message || ''))
    } finally {
      setCarregandoCorretiva(false)
    }
  }

  useEffect(() => {
    if (abaAtiva === 'preventiva') {
      carregarPreventiva()
    } else {
      carregarCorretiva()
    }
  }, [abaAtiva, lojaSelecionadaId, filtroSituacaoCorretiva, filtroPrioridadeCorretiva])

  // ========================================================
  // AÇÕES: PREVENTIVA
  // ========================================================
  const abrirModalNovaPreventiva = () => {
    setItemEdicaoPreventiva(null)
    setFormPrevLojaId(
      lojaSelecionadaId !== 'todas'
        ? lojaSelecionadaId
        : lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? ''),
    )
    setFormPrevNumero('')
    setFormPrevAtividade('')
    setFormPrevPeriodicidade('Mensal')
    setFormPrevDataRealizacao('')
    setFormPrevDataASerFeita('')
    setFormPrevObservacao('')
    setModalNovaPreventiva(true)
  }

  const abrirModalEditarPreventiva = (item: ManutencaoPreventiva) => {
    setItemEdicaoPreventiva(item)
    setFormPrevLojaId(item.loja_id)
    setFormPrevNumero(item.numero ? String(item.numero) : '')
    setFormPrevAtividade(item.atividade)
    setFormPrevPeriodicidade(item.periodicidade)
    setFormPrevDataRealizacao(item.data_realizacao ? item.data_realizacao.slice(0, 10) : '')
    setFormPrevDataASerFeita(item.data_a_ser_feita ? item.data_a_ser_feita.slice(0, 10) : '')
    setFormPrevObservacao(item.observacao || '')
    setModalNovaPreventiva(true)
  }

  const salvarPreventiva = async () => {
    if (!formPrevLojaId) {
      toast.error('Selecione a loja')
      return
    }
    if (!formPrevAtividade.trim()) {
      toast.error('Informe a atividade de manutenção')
      return
    }

    try {
      const numParsed = formPrevNumero ? parseInt(formPrevNumero, 10) : undefined

      if (itemEdicaoPreventiva) {
        await atualizarManutencaoPreventiva(itemEdicaoPreventiva.id, {
          loja_id: formPrevLojaId,
          numero: numParsed,
          atividade: formPrevAtividade,
          periodicidade: formPrevPeriodicidade,
          data_realizacao: formPrevDataRealizacao || undefined,
          data_a_ser_feita: formPrevDataASerFeita || undefined,
          observacao: formPrevObservacao,
        })
        toast.success('Atividade preventiva atualizada com sucesso')
      } else {
        await criarManutencaoPreventiva({
          loja_id: formPrevLojaId,
          numero: numParsed,
          atividade: formPrevAtividade,
          periodicidade: formPrevPeriodicidade,
          data_realizacao: formPrevDataRealizacao || undefined,
          data_a_ser_feita: formPrevDataASerFeita || undefined,
          observacao: formPrevObservacao,
        })
        toast.success('Atividade preventiva cadastrada com sucesso')
      }

      setModalNovaPreventiva(false)
      carregarPreventiva()
    } catch (err: any) {
      toast.error('Erro ao salvar atividade: ' + (err.message || ''))
    }
  }

  const confirmarExecucaoPreventiva = async () => {
    if (!itemExecucaoPreventiva) return
    if (!dataExecucao) {
      toast.error('Informe a data em que o serviço foi realizado')
      return
    }

    try {
      await registrarExecucaoPreventiva(
        itemExecucaoPreventiva,
        dataExecucao,
        obsExecucao,
        user?.name || user?.email || 'Usuário',
      )
      toast.success('Execução registrada! Nova data a ser feita calculada automaticamente.')
      setItemExecucaoPreventiva(null)
      setDataExecucao(formatarDataIso(new Date()))
      setObsExecucao('')
      carregarPreventiva()
    } catch (err: any) {
      toast.error('Erro ao registrar execução: ' + (err.message || ''))
    }
  }

  const handleExcluirPreventiva = async (item: ManutencaoPreventiva) => {
    if (!window.confirm(`Deseja realmente excluir a atividade "${item.atividade}"?`)) return
    try {
      await excluirManutencaoPreventiva(item.id)
      toast.success('Atividade excluída')
      carregarPreventiva()
    } catch (err: any) {
      toast.error('Erro ao excluir: ' + (err.message || ''))
    }
  }

  // Upload XLSX
  const handleUploadXlsx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setImportando(true)
      const buffer = await file.arrayBuffer()
      const lojaPadrao =
        lojaSelecionadaId !== 'todas'
          ? lojaSelecionadaId
          : lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? '')
      const resultado = await importarManutencaoXlsx(buffer, lojaPadrao)
      setResultadoImport(resultado)
      setModalImportacao(true)
      carregarPreventiva()
      carregarCorretiva()
      toast.success(
        `Importação concluída: ${resultado.criados} criados, ${resultado.atualizados} atualizados.`,
      )
    } catch (err: any) {
      toast.error('Erro na importação XLSX: ' + (err.message || ''))
    } finally {
      setImportando(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // ========================================================
  // AÇÕES: CORRETIVA
  // ========================================================
  const abrirModalNovaCorretiva = () => {
    setItemEdicaoCorretiva(null)
    setFormCorrLojaId(
      lojaSelecionadaId !== 'todas'
        ? lojaSelecionadaId
        : lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? ''),
    )
    setFormCorrData(formatarDataIso(new Date()))
    setFormCorrAtividade('')
    setFormCorrSituacao('Pendente')
    setFormCorrPrioridade('Média')
    setFormCorrLocal('Taubaté Centro')
    setFormCorrSemanaData('')
    setFormCorrObservacao('')
    setModalNovaCorretiva(true)
  }

  const abrirModalEditarCorretiva = (item: ManutencaoCorretiva) => {
    setItemEdicaoCorretiva(item)
    setFormCorrLojaId(item.loja_id)
    setFormCorrData(item.data ? item.data.slice(0, 10) : formatarDataIso(new Date()))
    setFormCorrAtividade(item.atividade_servico)
    setFormCorrSituacao(item.situacao)
    setFormCorrPrioridade(item.prioridade)
    setFormCorrLocal(item.local || 'Taubaté Centro')
    setFormCorrSemanaData(item.semana_data || '')
    setFormCorrObservacao(item.observacao || '')
    setModalNovaCorretiva(true)
  }

  const salvarCorretiva = async () => {
    if (!formCorrLojaId) {
      toast.error('Selecione a loja')
      return
    }
    if (!formCorrAtividade.trim()) {
      toast.error('Informe a atividade ou serviço')
      return
    }

    try {
      if (itemEdicaoCorretiva) {
        await atualizarManutencaoCorretiva(itemEdicaoCorretiva.id, {
          loja_id: formCorrLojaId,
          data: formCorrData,
          atividade_servico: formCorrAtividade,
          situacao: formCorrSituacao,
          prioridade: formCorrPrioridade,
          local: formCorrLocal,
          semana_data: formCorrSemanaData,
          observacao: formCorrObservacao,
        })
        toast.success('Manutenção corretiva atualizada')
      } else {
        await criarManutencaoCorretiva({
          loja_id: formCorrLojaId,
          data: formCorrData,
          atividade_servico: formCorrAtividade,
          situacao: formCorrSituacao,
          prioridade: formCorrPrioridade,
          local: formCorrLocal,
          semana_data: formCorrSemanaData,
          observacao: formCorrObservacao,
        })
        toast.success('Manutenção corretiva registrada')
      }

      setModalNovaCorretiva(false)
      carregarCorretiva()
    } catch (err: any) {
      toast.error('Erro ao salvar corretiva: ' + (err.message || ''))
    }
  }

  const confirmarResolucaoCorretiva = async () => {
    if (!itemResolverCorretiva) return
    if (!dataResolucao) {
      toast.error('Informe a data de resolução')
      return
    }

    try {
      await resolverManutencaoCorretiva(
        itemResolverCorretiva.id,
        dataResolucao,
        user?.id,
        obsResolucao || itemResolverCorretiva.observacao,
      )
      toast.success('Serviço marcado como Resolvido')
      setItemResolverCorretiva(null)
      setDataResolucao(formatarDataIso(new Date()))
      setObsResolucao('')
      carregarCorretiva()
    } catch (err: any) {
      toast.error('Erro ao resolver manutenção: ' + (err.message || ''))
    }
  }

  const handleExcluirCorretiva = async (item: ManutencaoCorretiva) => {
    if (!window.confirm(`Deseja realmente excluir a manutenção "${item.atividade_servico}"?`))
      return
    try {
      await excluirManutencaoCorretiva(item.id)
      toast.success('Manutenção excluída')
      carregarCorretiva()
    } catch (err: any) {
      toast.error('Erro ao excluir: ' + (err.message || ''))
    }
  }

  // ========================================================
  // FILTRAGEM E CONTAGENS
  // ========================================================
  const hojeStr = useMemo(() => formatarDataIso(new Date()), [])

  // Lista de competências disponíveis em Preventiva
  const competenciasPreventivaDisponiveis = useMemo(() => {
    const setComp = new Set<string>()
    itensPreventiva.forEach((i) => {
      const comp = extrairCompetenciaMmAa(i.data_a_ser_feita)
      if (comp) setComp.add(comp)
    })
    const d = new Date()
    const compAtual = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`
    setComp.add(compAtual)

    return Array.from(setComp).sort((a, b) => {
      const [mA, aA] = a.split('/').map(Number)
      const [mB, aB] = b.split('/').map(Number)
      const anoA = 2000 + (aA || 0)
      const anoB = 2000 + (aB || 0)
      if (anoA !== anoB) return anoB - anoA
      return (mB || 0) - (mA || 0)
    })
  }, [itensPreventiva])

  const itensPreventivaFiltrados = useMemo(() => {
    const filtrados = itensPreventiva.filter((item) => {
      if (buscaPreventiva) {
        const termo = buscaPreventiva.toLowerCase()
        const ativMatch = item.atividade.toLowerCase().includes(termo)
        const obsMatch = (item.observacao || '').toLowerCase().includes(termo)
        const nrMatch = item.numero ? String(item.numero).includes(termo) : false
        if (!ativMatch && !obsMatch && !nrMatch) return false
      }

      if (competenciaPreventiva && competenciaPreventiva !== 'todas') {
        const compItem = extrairCompetenciaMmAa(item.data_a_ser_feita)
        if (compItem !== competenciaPreventiva) return false
      }

      const status = classificarPrazoPreventiva(item.data_a_ser_feita, hojeStr)
      if (filtroPrazoPreventiva === 'vencidas' && status !== 'vencida') return false
      if (filtroPrazoPreventiva === 'a_vencer' && status !== 'a_vencer') return false
      if (filtroPrazoPreventiva === 'em_dia' && status !== 'em_dia') return false

      return true
    })

    return ordenarLista(filtrados, ordPreventiva, (item, campo) => {
      switch (campo) {
        case 'numero':
          return item.numero ?? 0
        case 'loja':
          return item.expand?.loja_id?.codigo || ''
        case 'atividade':
          return item.atividade || ''
        case 'periodicidade':
          return item.periodicidade || ''
        case 'competencia':
          return extrairCompetenciaMmAa(item.data_a_ser_feita)
        case 'data_realizacao':
          return item.data_realizacao || ''
        case 'data_a_ser_feita':
          return item.data_a_ser_feita || ''
        case 'observacao':
          return item.observacao || ''
        default:
          return ''
      }
    })
  }, [
    itensPreventiva,
    buscaPreventiva,
    competenciaPreventiva,
    filtroPrazoPreventiva,
    hojeStr,
    ordPreventiva,
  ])

  const contagemPreventiva = useMemo(() => {
    let vencidas = 0
    let aVencer = 0
    let emDia = 0
    itensPreventiva.forEach((i) => {
      const st = classificarPrazoPreventiva(i.data_a_ser_feita, hojeStr)
      if (st === 'vencida') vencidas++
      else if (st === 'a_vencer') aVencer++
      else if (st === 'em_dia') emDia++
    })
    return { vencidas, aVencer, emDia, total: itensPreventiva.length }
  }, [itensPreventiva, hojeStr])

  // Lista de competências disponíveis em Corretiva
  const competenciasCorretivaDisponiveis = useMemo(() => {
    const setComp = new Set<string>()
    itensCorretiva.forEach((i) => {
      const comp = extrairCompetenciaMmAa(i.data)
      if (comp) setComp.add(comp)
    })
    const d = new Date()
    const compAtual = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`
    setComp.add(compAtual)

    return Array.from(setComp).sort((a, b) => {
      const [mA, aA] = a.split('/').map(Number)
      const [mB, aB] = b.split('/').map(Number)
      const anoA = 2000 + (aA || 0)
      const anoB = 2000 + (aB || 0)
      if (anoA !== anoB) return anoB - anoA
      return (mB || 0) - (mA || 0)
    })
  }, [itensCorretiva])

  const itensCorretivaFiltrados = useMemo(() => {
    const filtrados = itensCorretiva.filter((item) => {
      if (buscaCorretiva) {
        const termo = buscaCorretiva.toLowerCase()
        const ativMatch = item.atividade_servico.toLowerCase().includes(termo)
        const localMatch = (item.local || '').toLowerCase().includes(termo)
        const obsMatch = (item.observacao || '').toLowerCase().includes(termo)
        if (!ativMatch && !localMatch && !obsMatch) return false
      }
      if (competenciaCorretiva && competenciaCorretiva !== 'todas') {
        const compItem = extrairCompetenciaMmAa(item.data)
        if (compItem !== competenciaCorretiva) return false
      }
      if (filtroSituacaoCorretiva !== 'todas' && item.situacao !== filtroSituacaoCorretiva) {
        return false
      }
      if (filtroPrioridadeCorretiva !== 'todas' && item.prioridade !== filtroPrioridadeCorretiva) {
        return false
      }
      return true
    })

    return ordenarLista(filtrados, ordCorretiva, (item, campo) => {
      switch (campo) {
        case 'competencia':
          return extrairCompetenciaMmAa(item.data)
        case 'data':
          return item.data || ''
        case 'loja':
          return item.expand?.loja_id?.codigo || ''
        case 'atividade_servico':
          return item.atividade_servico || ''
        case 'prioridade':
          return item.prioridade || ''
        case 'situacao':
          return item.situacao || ''
        case 'local':
          return item.local || ''
        case 'observacao':
          return item.observacao || ''
        default:
          return ''
      }
    })
  }, [
    itensCorretiva,
    buscaCorretiva,
    competenciaCorretiva,
    filtroSituacaoCorretiva,
    filtroPrioridadeCorretiva,
    ordCorretiva,
  ])

  const contagemCorretiva = useMemo(() => {
    let pendentes = 0
    let resolvidas = 0
    let altas = 0
    itensCorretiva.forEach((i) => {
      if (i.situacao === 'Pendente') pendentes++
      if (i.situacao === 'Resolvido') resolvidas++
      if (i.prioridade === 'Alta' && i.situacao === 'Pendente') altas++
    })
    return { pendentes, resolvidas, altas, total: itensCorretiva.length }
  }, [itensCorretiva])

  // Formatação de data BR linear
  const formatarDataBRLocal = (dataIso?: string) => {
    if (!dataIso) return '-'
    const d = parseDataLocal(dataIso)
    if (!d) return dataIso
    const dia = String(d.getDate()).padStart(2, '0')
    const mes = String(d.getMonth() + 1).padStart(2, '0')
    const ano = d.getFullYear()
    return `${dia}/${mes}/${ano}`
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Cabeçalho da Página */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Wrench className="w-6 h-6 text-primary" />
            Manutenção Predial e Equipamentos
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Gestão integrada de manutenções preventivas e corretivas com cálculo automático de
            vencimentos
          </p>
        </div>

        {/* Seletor de Loja (se multiloja ou personalizado multi-vínculo) ou indicação de loja fixa */}
        <div className="flex items-center gap-2">
          {podeSelecionarLoja && lojasAutorizadas.length > 1 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Loja:</span>
              <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
                <SelectTrigger className="w-[200px] h-8 text-xs">
                  <SelectValue placeholder="Selecione a loja" />
                </SelectTrigger>
                <SelectContent>
                  {canAccessAllStores && <SelectItem value="todas">Todas as Lojas</SelectItem>}
                  {lojasAutorizadas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="text-xs font-medium px-3 py-1.5 rounded bg-muted/60 text-foreground border">
              Loja: {lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : 'Loja vinculada'}
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => (abaAtiva === 'preventiva' ? carregarPreventiva() : carregarCorretiva())}
            title="Recarregar dados"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar</span>
          </Button>
        </div>
      </div>

      {/* Navegação entre Abas (Preventiva / Corretiva) */}
      <div className="flex items-center justify-between border-b gap-2 pb-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAbaAtiva('preventiva')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              abaAtiva === 'preventiva'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Preventiva</span>
            <span className="ml-1 text-[11px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
              {contagemPreventiva.total}
            </span>
            {contagemPreventiva.vencidas > 0 && (
              <span className="text-[11px] font-semibold text-rose-600">
                ({contagemPreventiva.vencidas} vencidas)
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('corretiva')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              abaAtiva === 'corretiva'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Corretiva</span>
            <span className="ml-1 text-[11px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
              {contagemCorretiva.total}
            </span>
            {contagemCorretiva.pendentes > 0 && (
              <span className="text-[11px] font-semibold text-amber-600">
                ({contagemCorretiva.pendentes} pendentes)
              </span>
            )}
          </button>
        </div>

        {/* Ações da Aba Ativa */}
        <div className="flex items-center gap-2 pb-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx, .xls"
            className="hidden"
            onChange={handleUploadXlsx}
          />
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            disabled={importando}
            onClick={() => fileInputRef.current?.click()}
            title="Importar planilha XLSX (abas Preventiva e Corretiva)"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>{importando ? 'Importando...' : 'Importar XLSX'}</span>
          </Button>

          {abaAtiva === 'preventiva' ? (
            <Button size="sm" className="h-8 text-xs gap-1.5" onClick={abrirModalNovaPreventiva}>
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Atividade</span>
            </Button>
          ) : (
            <Button size="sm" className="h-8 text-xs gap-1.5" onClick={abrirModalNovaCorretiva}>
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Manutenção Corretiva</span>
            </Button>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* ABA: PREVENTIVA */}
      {/* ======================================================== */}
      {abaAtiva === 'preventiva' && (
        <div className="space-y-4">
          {/* Indicadores / Régua de Vencimentos */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroPrazoPreventiva === 'todas' ? 'bg-primary/5 border-primary/40' : 'bg-card'
              }`}
              onClick={() => setFiltroPrazoPreventiva('todas')}
            >
              <div className="text-[11px] text-muted-foreground uppercase tracking-wide">
                Total de Atividades
              </div>
              <div className="text-xl font-bold mt-0.5 text-foreground">
                {contagemPreventiva.total}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">cadastradas no plano</div>
            </div>

            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroPrazoPreventiva === 'vencidas'
                  ? 'bg-rose-50 border-rose-400 dark:bg-rose-950/20'
                  : 'bg-card'
              }`}
              onClick={() => setFiltroPrazoPreventiva('vencidas')}
            >
              <div className="text-[11px] text-rose-700 font-semibold uppercase tracking-wide flex items-center justify-between">
                <span>Vencidas</span>
                <AlertCircle className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-bold mt-0.5 text-rose-700">
                {contagemPreventiva.vencidas}
              </div>
              <div className="text-[11px] text-rose-600/80 mt-0.5">
                necessitam realização urgente
              </div>
            </div>

            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroPrazoPreventiva === 'a_vencer'
                  ? 'bg-amber-50 border-amber-400 dark:bg-amber-950/20'
                  : 'bg-card'
              }`}
              onClick={() => setFiltroPrazoPreventiva('a_vencer')}
            >
              <div className="text-[11px] text-amber-700 font-semibold uppercase tracking-wide flex items-center justify-between">
                <span>A Vencer (30 dias)</span>
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-bold mt-0.5 text-amber-700">
                {contagemPreventiva.aVencer}
              </div>
              <div className="text-[11px] text-amber-600/80 mt-0.5">planejar execução no mês</div>
            </div>

            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroPrazoPreventiva === 'em_dia'
                  ? 'bg-emerald-50 border-emerald-400 dark:bg-emerald-950/20'
                  : 'bg-card'
              }`}
              onClick={() => setFiltroPrazoPreventiva('em_dia')}
            >
              <div className="text-[11px] text-emerald-700 font-semibold uppercase tracking-wide flex items-center justify-between">
                <span>Em Dia</span>
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-bold mt-0.5 text-emerald-700">
                {contagemPreventiva.emDia}
              </div>
              <div className="text-[11px] text-emerald-600/80 mt-0.5">prazo superior a 30 dias</div>
            </div>
          </div>

          {/* Barra de Filtro e Busca */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-muted/20 p-2.5 rounded-md border">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Buscar por atividade, nr ou observação..."
                value={buscaPreventiva}
                onChange={(e) => setBuscaPreventiva(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Competência:</span>
                <Select
                  value={competenciaPreventiva}
                  onValueChange={(v) => setCompetenciaPreventiva(v)}
                >
                  <SelectTrigger className="w-[130px] h-8 text-xs">
                    <SelectValue placeholder="Competência" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas</SelectItem>
                    {competenciasPreventivaDisponiveis.map((comp) => (
                      <SelectItem key={comp} value={comp}>
                        {comp}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Prazo:</span>
                <Select
                  value={filtroPrazoPreventiva}
                  onValueChange={(v: any) => setFiltroPrazoPreventiva(v)}
                >
                  <SelectTrigger className="w-[155px] h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todos os prazos</SelectItem>
                    <SelectItem value="vencidas">Somente vencidas</SelectItem>
                    <SelectItem value="a_vencer">A vencer (30 dias)</SelectItem>
                    <SelectItem value="em_dia">Em dia (&gt; 30 dias)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Grade de Manutenção Preventiva */}
          <div className="border rounded-md overflow-hidden bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/70 text-muted-foreground font-semibold border-b">
                  <tr>
                    <CabecalhoOrdenavel
                      campo="numero"
                      label="NR"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-12"
                    />
                    <CabecalhoOrdenavel
                      campo="loja"
                      label="LOJA"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="atividade"
                      label="ATIVIDADE DE MANUTENÇÃO"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px]"
                    />
                    <CabecalhoOrdenavel
                      campo="periodicidade"
                      label="PRAZO"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="competencia"
                      label="COMPETÊNCIA"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="data_realizacao"
                      label="DATA REALIZAÇÃO"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="data_a_ser_feita"
                      label="DATA A SER FEITA"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-32"
                    />
                    <CabecalhoOrdenavel
                      campo="observacao"
                      label="OBSERVAÇÃO"
                      ordenacao={ordPreventiva}
                      onOrdenar={(c) =>
                        setOrdPreventiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px]"
                    />
                    <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] text-right w-44">
                      AÇÕES
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {carregandoPreventiva ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-muted-foreground">
                        Carregando atividades preventivas...
                      </td>
                    </tr>
                  ) : itensPreventivaFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-muted-foreground">
                        Nenhuma atividade preventiva encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    itensPreventivaFiltrados.map((item) => {
                      const prazoStatus = classificarPrazoPreventiva(item.data_a_ser_feita, hojeStr)
                      const isVencida = prazoStatus === 'vencida'
                      const isAVencer = prazoStatus === 'a_vencer'

                      let linhaCls = 'hover:bg-muted/30 transition-colors'
                      if (isVencida) {
                        linhaCls = 'bg-rose-50/70 hover:bg-rose-100/70 dark:bg-rose-950/20'
                      } else if (isAVencer) {
                        linhaCls = 'bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/20'
                      }

                      return (
                        <tr key={item.id} className={linhaCls}>
                          <td className="py-2.5 px-3 font-mono text-muted-foreground">
                            {item.numero ?? '-'}
                          </td>
                          <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                            {item.expand?.loja_id?.codigo || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-foreground">
                            <div className="flex items-center gap-1.5">
                              {isVencida && (
                                <span
                                  className="w-2 h-2 rounded-full bg-rose-600 shrink-0"
                                  title="Atividade Vencida"
                                />
                              )}
                              {isAVencer && (
                                <span
                                  className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                                  title="A Vencer nos próximos 30 dias"
                                />
                              )}
                              <span>{item.atividade}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                            {item.periodicidade}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-medium text-foreground">
                            {extrairCompetenciaMmAa(item.data_a_ser_feita) || '-'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {formatarDataBRLocal(item.data_realizacao)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                            <span
                              className={
                                isVencida
                                  ? 'text-rose-700 font-semibold'
                                  : isAVencer
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-foreground'
                              }
                            >
                              {formatarDataBRLocal(item.data_a_ser_feita)}
                            </span>
                            {isVencida && (
                              <span className="block text-[10px] text-rose-600 uppercase font-bold">
                                Vencida
                              </span>
                            )}
                            {isAVencer && (
                              <span className="block text-[10px] text-amber-600 font-semibold">
                                A vencer
                              </span>
                            )}
                          </td>
                          <td
                            className="py-2.5 px-3 text-muted-foreground max-w-md break-words"
                            title={item.observacao || undefined}
                          >
                            {item.observacao || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              {/* Botão A Realizar (vermelho) / Realizado (verde) */}
                              {isVencida || isAVencer ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] px-2 gap-1 text-rose-600 border-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                  onClick={() => {
                                    setItemExecucaoPreventiva(item)
                                    setDataExecucao(formatarDataIso(new Date()))
                                    setObsExecucao('')
                                  }}
                                  title="Registrar execução e avançar próxima data"
                                >
                                  <Clock className="w-3.5 h-3.5 text-rose-600" />
                                  <span>A Realizar</span>
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] px-2 gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                  onClick={() => {
                                    setItemExecucaoPreventiva(item)
                                    setDataExecucao(formatarDataIso(new Date()))
                                    setObsExecucao('')
                                  }}
                                  title="Registrar execução e avançar próxima data"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Realizado</span>
                                </Button>
                              )}

                              {item.historico_execucoes && item.historico_execucoes.length > 0 && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-muted-foreground"
                                  onClick={() => setItemHistorico(item)}
                                  title="Ver histórico de execuções"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </Button>
                              )}

                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-muted-foreground"
                                onClick={() => abrirModalEditarPreventiva(item)}
                                title="Editar atividade"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>

                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                onClick={() => handleExcluirPreventiva(item)}
                                title="Excluir atividade"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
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
        </div>
      )}

      {/* ======================================================== */}
      {/* ABA: CORRETIVA */}
      {/* ======================================================== */}
      {abaAtiva === 'corretiva' && (
        <div className="space-y-4">
          {/* Indicadores Corretiva */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroSituacaoCorretiva === 'todas' ? 'bg-primary/5 border-primary/40' : 'bg-card'
              }`}
              onClick={() => setFiltroSituacaoCorretiva('todas')}
            >
              <div className="text-[11px] text-muted-foreground uppercase tracking-wide">
                Total de Serviços
              </div>
              <div className="text-xl font-bold mt-0.5 text-foreground">
                {contagemCorretiva.total}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">registros corretivos</div>
            </div>

            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroSituacaoCorretiva === 'Pendente'
                  ? 'bg-rose-50 border-rose-400 dark:bg-rose-950/20'
                  : 'bg-card'
              }`}
              onClick={() => setFiltroSituacaoCorretiva('Pendente')}
            >
              <div className="text-[11px] text-rose-700 font-semibold uppercase tracking-wide flex items-center justify-between">
                <span>A Realizar (Pendentes)</span>
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-bold mt-0.5 text-rose-700">
                {contagemCorretiva.pendentes}
              </div>
              <div className="text-[11px] text-rose-600/80 mt-0.5">aguardando realização</div>
            </div>

            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroPrioridadeCorretiva === 'Alta'
                  ? 'bg-amber-50 border-amber-400 dark:bg-amber-950/20'
                  : 'bg-card'
              }`}
              onClick={() => {
                setFiltroPrioridadeCorretiva('Alta')
                setFiltroSituacaoCorretiva('Pendente')
              }}
            >
              <div className="text-[11px] text-amber-700 font-semibold uppercase tracking-wide flex items-center justify-between">
                <span>Alta Prioridade</span>
                <AlertTriangle className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-bold mt-0.5 text-amber-700">
                {contagemCorretiva.altas}
              </div>
              <div className="text-[11px] text-amber-600/80 mt-0.5">pendentes críticas</div>
            </div>

            <div
              className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                filtroSituacaoCorretiva === 'Resolvido'
                  ? 'bg-emerald-50 border-emerald-400 dark:bg-emerald-950/20'
                  : 'bg-card'
              }`}
              onClick={() => setFiltroSituacaoCorretiva('Resolvido')}
            >
              <div className="text-[11px] text-emerald-700 font-semibold uppercase tracking-wide flex items-center justify-between">
                <span>Realizados (Resolvidos)</span>
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
              <div className="text-xl font-bold mt-0.5 text-emerald-700">
                {contagemCorretiva.resolvidas}
              </div>
              <div className="text-[11px] text-emerald-600/80 mt-0.5">serviços concluídos</div>
            </div>
          </div>

          {/* Filtros e Busca */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-muted/20 p-2.5 rounded-md border">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Buscar por serviço, responsável, local..."
                value={buscaCorretiva}
                onChange={(e) => setBuscaCorretiva(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Competência:</span>
                <Select
                  value={competenciaCorretiva}
                  onValueChange={(v) => setCompetenciaCorretiva(v)}
                >
                  <SelectTrigger className="w-[130px] h-8 text-xs">
                    <SelectValue placeholder="Competência" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas</SelectItem>
                    {competenciasCorretivaDisponiveis.map((comp) => (
                      <SelectItem key={comp} value={comp}>
                        {comp}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Situação:</span>
                <Select value={filtroSituacaoCorretiva} onValueChange={setFiltroSituacaoCorretiva}>
                  <SelectTrigger className="w-[145px] h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas as situações</SelectItem>
                    <SelectItem value="Pendente">A Realizar (Pendente)</SelectItem>
                    <SelectItem value="Resolvido">Realizado (Resolvido)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Prioridade:</span>
                <Select
                  value={filtroPrioridadeCorretiva}
                  onValueChange={setFiltroPrioridadeCorretiva}
                >
                  <SelectTrigger className="w-[120px] h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas</SelectItem>
                    <SelectItem value="Alta">Alta</SelectItem>
                    <SelectItem value="Média">Média</SelectItem>
                    <SelectItem value="Baixa">Baixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Grade de Manutenção Corretiva */}
          <div className="border rounded-md overflow-hidden bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/70 text-muted-foreground font-semibold border-b">
                  <tr>
                    <CabecalhoOrdenavel
                      campo="competencia"
                      label="COMPETÊNCIA"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="data"
                      label="DATA"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-24"
                    />
                    <CabecalhoOrdenavel
                      campo="loja"
                      label="LOJA"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="atividade_servico"
                      label="ATIVIDADE / SERVIÇO"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px]"
                    />
                    <CabecalhoOrdenavel
                      campo="prioridade"
                      label="PRIORIDADE"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-24"
                    />
                    <CabecalhoOrdenavel
                      campo="situacao"
                      label="SITUAÇÃO"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-28"
                    />
                    <CabecalhoOrdenavel
                      campo="local"
                      label="LOCAL"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px] w-36"
                    />
                    <CabecalhoOrdenavel
                      campo="observacao"
                      label="OBSERVAÇÃO"
                      ordenacao={ordCorretiva}
                      onOrdenar={(c) =>
                        setOrdCorretiva((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 text-[11px]"
                    />
                    <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] text-right w-36">
                      AÇÕES
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {carregandoCorretiva ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-muted-foreground">
                        Carregando manutenções corretivas...
                      </td>
                    </tr>
                  ) : itensCorretivaFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-8 text-muted-foreground">
                        Nenhuma manutenção corretiva encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    itensCorretivaFiltrados.map((item) => {
                      const isPendente = item.situacao === 'Pendente'
                      const isAlta = item.prioridade === 'Alta'

                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-muted/30 transition-colors ${
                            isPendente && isAlta ? 'bg-rose-50/50 dark:bg-rose-950/10' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 whitespace-nowrap font-medium text-foreground">
                            {extrairCompetenciaMmAa(item.data) || '-'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-mono text-muted-foreground">
                            {formatarDataBRLocal(item.data)}
                          </td>
                          <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                            {item.expand?.loja_id?.codigo || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-foreground">
                            {item.atividade_servico}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold ${
                                item.prioridade === 'Alta'
                                  ? 'text-rose-700'
                                  : item.prioridade === 'Média'
                                    ? 'text-amber-700'
                                    : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {item.prioridade}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold ${
                                item.situacao === 'Resolvido' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {item.situacao === 'Resolvido' ? 'Realizado' : 'A Realizar'}
                            </span>
                            {item.data_resolucao && (
                              <span className="block text-[10px] text-muted-foreground">
                                {formatarDataBRLocal(item.data_resolucao)}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                            {item.local || '-'}
                          </td>
                          <td
                            className="py-2.5 px-3 text-muted-foreground break-words min-w-[200px]"
                            title={item.observacao}
                          >
                            {item.observacao || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              {/* Botão A Realizar / Realizado para Corretiva */}
                              {item.situacao === 'Pendente' ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] px-2 gap-1 text-rose-600 border-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                  onClick={() => {
                                    setItemResolverCorretiva(item)
                                    setDataResolucao(formatarDataIso(new Date()))
                                    setObsResolucao(item.observacao || '')
                                  }}
                                  title="Registrar realização e marcar como resolvido"
                                >
                                  <Clock className="w-3.5 h-3.5 text-rose-600" />
                                  <span>A Realizar</span>
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] px-2 gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                  onClick={() => {
                                    setItemResolverCorretiva(item)
                                    setDataResolucao(
                                      item.data_resolucao
                                        ? item.data_resolucao.slice(0, 10)
                                        : formatarDataIso(new Date()),
                                    )
                                    setObsResolucao(item.observacao || '')
                                  }}
                                  title="Serviço realizado (clique para atualizar realização)"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Realizado</span>
                                </Button>
                              )}

                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-muted-foreground"
                                onClick={() => abrirModalEditarCorretiva(item)}
                                title="Editar"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>

                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                onClick={() => handleExcluirCorretiva(item)}
                                title="Excluir"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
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
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: NOVA / EDITAR ATIVIDADE PREVENTIVA */}
      {/* ======================================================== */}
      <Dialog open={modalNovaPreventiva} onOpenChange={setModalNovaPreventiva}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {itemEdicaoPreventiva ? 'Editar Atividade Preventiva' : 'Nova Atividade Preventiva'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Loja *</Label>
                <Select
                  value={formPrevLojaId}
                  onValueChange={setFormPrevLojaId}
                  disabled={!podeSelecionarLoja && lojasAutorizadas.length <= 1}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojasAutorizadas.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.codigo} - {l.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Número (Nr)</Label>
                <Input
                  type="number"
                  placeholder="Ex: 1, 2, 3..."
                  value={formPrevNumero}
                  onChange={(e) => setFormPrevNumero(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Atividade de Manutenção *</Label>
              <Input
                placeholder="Ex: Manutenção do Ar Condicionado..."
                value={formPrevAtividade}
                onChange={(e) => setFormPrevAtividade(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Prazo / Periodicidade *</Label>
                <Select
                  value={formPrevPeriodicidade}
                  onValueChange={(v: PeriodicidadeManutencao) => {
                    setFormPrevPeriodicidade(v)
                    if (formPrevDataRealizacao) {
                      setFormPrevDataASerFeita(calcularProximaData(formPrevDataRealizacao, v))
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Anual">Anual (12 meses)</SelectItem>
                    <SelectItem value="Semestral">Semestral (6 meses)</SelectItem>
                    <SelectItem value="Trimestral">Trimestral (3 meses)</SelectItem>
                    <SelectItem value="Bimestral">Bimestral (2 meses)</SelectItem>
                    <SelectItem value="Mensal">Mensal (1 mês)</SelectItem>
                    <SelectItem value="Quinzenal">Quinzenal (15 dias)</SelectItem>
                    <SelectItem value="Semanal">Semanal (7 dias)</SelectItem>
                    <SelectItem value="Livre">Livre / Avulso</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Data da Última Realização</Label>
                <Input
                  type="date"
                  value={formPrevDataRealizacao}
                  onChange={(e) => {
                    const dt = e.target.value
                    setFormPrevDataRealizacao(dt)
                    if (dt) {
                      setFormPrevDataASerFeita(calcularProximaData(dt, formPrevPeriodicidade))
                    }
                  }}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Data a Ser Feita (Próxima)</Label>
              <Input
                type="date"
                value={formPrevDataASerFeita}
                onChange={(e) => setFormPrevDataASerFeita(e.target.value)}
                className="h-8 text-xs mt-1"
              />
              <span className="text-[10px] text-muted-foreground">
                Calculada automaticamente pela periodicidade
              </span>
            </div>

            <div>
              <Label className="text-xs">Observação</Label>
              <Textarea
                placeholder="Detalhes sobre a execução, fornecedor credenciado, especificações..."
                value={formPrevObservacao}
                onChange={(e) => setFormPrevObservacao(e.target.value)}
                className="text-xs mt-1 min-h-[70px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setModalNovaPreventiva(false)}
            >
              Cancelar
            </Button>
            <Button size="sm" className="text-xs" onClick={salvarPreventiva}>
              Salvar Atividade
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: REGISTRAR EXECUÇÃO PREVENTIVA */}
      {/* ======================================================== */}
      <Dialog
        open={!!itemExecucaoPreventiva}
        onOpenChange={(op) => !op && setItemExecucaoPreventiva(null)}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>Registrar Execução</span>
            </DialogTitle>
          </DialogHeader>

          {itemExecucaoPreventiva && (
            <div className="space-y-4 py-2">
              <div className="p-3 rounded bg-muted/40 border text-xs space-y-1">
                <div className="font-semibold text-foreground">
                  {itemExecucaoPreventiva.atividade}
                </div>
                <div className="text-muted-foreground">
                  Loja: {itemExecucaoPreventiva.expand?.loja_id?.codigo} | Prazo:{' '}
                  {itemExecucaoPreventiva.periodicidade}
                </div>
                {itemExecucaoPreventiva.data_a_ser_feita && (
                  <div className="text-muted-foreground">
                    Data prevista anterior:{' '}
                    {formatarDataBRLocal(itemExecucaoPreventiva.data_a_ser_feita)}
                  </div>
                )}
              </div>

              <div>
                <Label className="text-xs">Data da Realização do Serviço *</Label>
                <Input
                  type="date"
                  value={dataExecucao}
                  onChange={(e) => setDataExecucao(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs">Observação / Comprovante da Execução</Label>
                <Textarea
                  placeholder="Ex: Realizado troca de filtros pelo técnico João; tudo em perfeito funcionamento..."
                  value={obsExecucao}
                  onChange={(e) => setObsExecucao(e.target.value)}
                  className="text-xs mt-1 min-h-[70px]"
                />
              </div>

              {dataExecucao && (
                <div className="text-xs text-emerald-700 bg-emerald-50 dark:bg-emerald-950/20 p-2.5 rounded border border-emerald-200">
                  <span className="font-semibold">Nova data a ser feita prevista: </span>
                  {formatarDataBRLocal(
                    calcularProximaData(dataExecucao, itemExecucaoPreventiva.periodicidade),
                  )}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setItemExecucaoPreventiva(null)}
            >
              Cancelar
            </Button>
            <Button size="sm" className="text-xs" onClick={confirmarExecucaoPreventiva}>
              Confirmar e Avançar Data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: HISTÓRICO DE EXECUÇÕES */}
      {/* ======================================================== */}
      <Dialog open={!!itemHistorico} onOpenChange={(op) => !op && setItemHistorico(null)}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <History className="w-5 h-5 text-primary" />
              <span>Histórico de Execuções</span>
            </DialogTitle>
          </DialogHeader>

          {itemHistorico && (
            <div className="space-y-3 py-2">
              <div className="text-xs font-semibold">{itemHistorico.atividade}</div>

              <div className="max-h-[300px] overflow-y-auto divide-y border rounded">
                {!itemHistorico.historico_execucoes ||
                itemHistorico.historico_execucoes.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    Nenhum registro histórico armazenado.
                  </div>
                ) : (
                  itemHistorico.historico_execucoes
                    .slice()
                    .reverse()
                    .map((h, idx) => (
                      <div key={idx} className="p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between font-medium">
                          <span className="text-emerald-700">
                            Realizado em: {formatarDataBRLocal(h.data_realizacao)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {h.registrado_por_nome || 'Usuário'}
                          </span>
                        </div>
                        {h.observacao && (
                          <div className="text-muted-foreground">{h.observacao}</div>
                        )}
                      </div>
                    ))
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setItemHistorico(null)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: NOVA / EDITAR MANUTENÇÃO CORRETIVA */}
      {/* ======================================================== */}
      <Dialog open={modalNovaCorretiva} onOpenChange={setModalNovaCorretiva}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {itemEdicaoCorretiva ? 'Editar Manutenção Corretiva' : 'Nova Manutenção Corretiva'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Loja *</Label>
                <Select
                  value={formCorrLojaId}
                  onValueChange={setFormCorrLojaId}
                  disabled={!podeSelecionarLoja && lojasAutorizadas.length <= 1}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojasAutorizadas.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.codigo} - {l.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Data da Solicitação / Ocorrência *</Label>
                <Input
                  type="date"
                  value={formCorrData}
                  onChange={(e) => setFormCorrData(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Atividade / Serviço *</Label>
              <Input
                placeholder="Ex: Troca de disjuntor do quadro elétrico..."
                value={formCorrAtividade}
                onChange={(e) => setFormCorrAtividade(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Prioridade *</Label>
                <Select
                  value={formCorrPrioridade}
                  onValueChange={(v: PrioridadeManutencaoCorretiva) => setFormCorrPrioridade(v)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Alta">Alta</SelectItem>
                    <SelectItem value="Média">Média</SelectItem>
                    <SelectItem value="Baixa">Baixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Situação *</Label>
                <Select
                  value={formCorrSituacao}
                  onValueChange={(v: SituacaoManutencaoCorretiva) => setFormCorrSituacao(v)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pendente">Pendente</SelectItem>
                    <SelectItem value="Resolvido">Resolvido</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Local</Label>
                <Select value={formCorrLocal} onValueChange={setFormCorrLocal}>
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Selecione o local" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Taubaté Centro">Taubaté Centro</SelectItem>
                    <SelectItem value="Taubaté Shopping">Taubaté Shopping</SelectItem>
                    <SelectItem value="Shopping Patio Pinda">Shopping Patio Pinda</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Semana / Data Prevista</Label>
                <Input
                  placeholder="Ex: Semana 3 / 22/04..."
                  value={formCorrSemanaData}
                  onChange={(e) => setFormCorrSemanaData(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Observação</Label>
              <Textarea
                placeholder="Observações adicionais..."
                value={formCorrObservacao}
                onChange={(e) => setFormCorrObservacao(e.target.value)}
                className="text-xs mt-1 min-h-[60px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setModalNovaCorretiva(false)}
            >
              Cancelar
            </Button>
            <Button size="sm" className="text-xs" onClick={salvarCorretiva}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: RESOLVER MANUTENÇÃO CORRETIVA */}
      {/* ======================================================== */}
      <Dialog
        open={!!itemResolverCorretiva}
        onOpenChange={(op) => !op && setItemResolverCorretiva(null)}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>Registrar Realização / Resolução Corretiva</span>
            </DialogTitle>
          </DialogHeader>

          {itemResolverCorretiva && (
            <div className="space-y-4 py-2">
              <div className="p-3 rounded bg-muted/40 border text-xs space-y-1">
                <div className="font-semibold text-foreground">
                  {itemResolverCorretiva.atividade_servico}
                </div>
                <div className="text-muted-foreground">
                  Loja: {itemResolverCorretiva.expand?.loja_id?.codigo} | Prioridade:{' '}
                  {itemResolverCorretiva.prioridade}
                </div>
              </div>

              <div>
                <Label className="text-xs">Data da Resolução *</Label>
                <Input
                  type="date"
                  value={dataResolucao}
                  onChange={(e) => setDataResolucao(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs">Observação / Como foi solucionado</Label>
                <Textarea
                  placeholder="Ex: Trocado disjuntor com sucesso, teste realizado com carga total..."
                  value={obsResolucao}
                  onChange={(e) => setObsResolucao(e.target.value)}
                  className="text-xs mt-1 min-h-[70px]"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setItemResolverCorretiva(null)}
            >
              Cancelar
            </Button>
            <Button size="sm" className="text-xs" onClick={confirmarResolucaoCorretiva}>
              Registrar Realização
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: RESULTADO IMPORTAÇÃO XLSX */}
      {/* ======================================================== */}
      <Dialog open={modalImportacao} onOpenChange={setModalImportacao}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              <span>Resultado da Carga XLSX</span>
            </DialogTitle>
          </DialogHeader>

          {resultadoImport && (
            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-2.5 rounded bg-muted/40 border">
                  <div className="text-muted-foreground text-[11px]">Total Lido</div>
                  <div className="text-base font-bold text-foreground">
                    {resultadoImport.totalLido}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200">
                  <div className="text-emerald-700 text-[11px]">Criados</div>
                  <div className="text-base font-bold text-emerald-700">
                    {resultadoImport.criados}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-blue-50 dark:bg-blue-950/20 border border-blue-200">
                  <div className="text-blue-700 text-[11px]">Atualizados (Idempotência)</div>
                  <div className="text-base font-bold text-blue-700">
                    {resultadoImport.atualizados}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-amber-50 dark:bg-amber-950/20 border border-amber-200">
                  <div className="text-amber-700 text-[11px]">Ignorados</div>
                  <div className="text-base font-bold text-amber-700">
                    {resultadoImport.ignorados}
                  </div>
                </div>
              </div>

              {/* Detalhamento por aba */}
              <div className="p-2.5 rounded bg-muted/30 border space-y-1 text-[11px]">
                <div className="flex justify-between items-center text-muted-foreground">
                  <span className="font-semibold text-foreground">Aba Preventiva:</span>
                  <span>
                    {resultadoImport.preventiva.totalLido} lidos (
                    {resultadoImport.preventiva.criados} criados,{' '}
                    {resultadoImport.preventiva.atualizados} atualizados,{' '}
                    {resultadoImport.preventiva.ignorados} ignorados)
                  </span>
                </div>
                <div className="flex justify-between items-center text-muted-foreground">
                  <span className="font-semibold text-foreground">Aba Corretiva:</span>
                  <span>
                    {resultadoImport.corretiva.totalLido} lidos ({resultadoImport.corretiva.criados}{' '}
                    criados, {resultadoImport.corretiva.atualizados} atualizados,{' '}
                    {resultadoImport.corretiva.ignorados} ignorados)
                  </span>
                </div>
              </div>

              {resultadoImport.erros.length > 0 && (
                <div className="mt-3">
                  <div className="font-semibold text-rose-700 mb-1">Alertas / Erros:</div>
                  <div className="max-h-36 overflow-y-auto p-2 bg-rose-50 dark:bg-rose-950/20 rounded border border-rose-200 text-[11px] text-rose-800 space-y-1">
                    {resultadoImport.erros.map((err, idx) => (
                      <div key={idx}>• {err}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              size="sm"
              className="text-xs"
              onClick={() => {
                setModalImportacao(false)
                setResultadoImport(null)
              }}
            >
              Concluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
