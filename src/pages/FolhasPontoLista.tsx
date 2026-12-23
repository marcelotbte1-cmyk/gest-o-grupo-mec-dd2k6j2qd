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
  Send,
  Download,
  ShieldCheck,
  Share2,
  Copy,
  ExternalLink,
  Trash2,
  Edit,
  FileText,
  Printer,
  RefreshCw,
  AlertCircle,
  Calculator,
} from 'lucide-react'
import { ModalFechamentoMensal } from '@/components/ModalFechamentoMensal'
import { formatarDataDDMMAA } from '@/lib/formatters'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  type EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'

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
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import { toast } from 'sonner'
import pb from '@/lib/pocketbase/client'
import type { Loja, PontoFolha, Colaborador, TipoJornadaPonto } from '@/types'
import {
  listarFolhasPontoPorLoja,
  listarColaboradoresElegiveisPonto,
  criarFolhaPonto,
  gerarFolhasCiclo,
  excluirFolhaPonto,
  enviarFolhasParaAssinaturaEmLote,
  listarLancamentosFolha,
  excluirFolhaPontoComAuditoria,
  verificarDivergenciasLojaAtuante,
  alinharFolhasEmPreenchimentoColaborador,
  type DivergenciaLojaAtuanteFolha,
} from '@/services/ponto'
import { minutosParaHora, formatarTituloFolha } from '@/lib/pontoCalculos'
import { dispararDownloadZip, type ZipFileInput } from '@/lib/zipWriter'
import { gerarHtmlEspelhoPontoAssinado } from '@/lib/pontoEspelhoHtml'
import { ModalIdentificacaoColaboradorLoja } from '@/components/rh/ModalIdentificacaoColaboradorLoja'
import type { ColaboradorPinInfo } from '@/services/pontoPinService'
import { definirColaboradorPinSessao } from '@/services/pontoBloqueio'
import { recalcularFolhas5x2EmLote, type ResumoRecalculo5x2 } from '@/services/pontoRecalculo5x2'

// Período do ciclo de ponto de uma competência (26 do mês anterior a 25 do mês).
function periodoCicloFolha(ano: number, mes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const ini = new Date(ano, mes - 2, 26)
  const fim = new Date(ano, mes - 1, 25)
  return `${pad(ini.getDate())}/${pad(ini.getMonth() + 1)}/${ini.getFullYear()} a ${pad(fim.getDate())}/${pad(fim.getMonth() + 1)}/${fim.getFullYear()}`
}

export function FolhasPontoLista() {
  const navigate = useNavigate()
  const { lojaAtiva, canAccessAllStores, user, can, isAdmin, perfil } = useAuth()
  const isFuncionario = perfil === 'Funcionário'
  const isGerente = perfil === 'Gerente de Loja'
  const isLoja = perfil === 'Loja'
  // Paridade RH = Admin (exclusão com auditoria e fluxo Revisar/Fechar)
  const isRhOuAdmin = isAdmin || perfil === 'RH'
  const [colaboradorLogadoId, setColaboradorLogadoId] = useState<string | null>(null)
  const [carregandoColab, setCarregandoColab] = useState<boolean>(isFuncionario)

  // Estado do fluxo específico do Perfil 'Loja': Identificação pessoal obrigatória por CPF+PIN
  const [colaboradorLojaAutenticado, setColaboradorLojaAutenticado] =
    useState<ColaboradorPinInfo | null>(null)
  // Histórico completo de folhas do colaborador identificado por CPF+PIN (terminal Loja)
  const [historicoColabLoja, setHistoricoColabLoja] = useState<PontoFolha[] | null>(null)
  const [buscandoFolhaLoja, setBuscandoFolhaLoja] = useState<boolean>(false)

  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'rh_folhas_ponto',
    'loja',
    '',
  )
  const [competenciaAno, setCompetenciaAno] = useFiltroPersistente<number>(
    'rh_folhas_ponto',
    'ano',
    2026,
  )
  const [competenciaMes, setCompetenciaMes] = useFiltroPersistente<number>(
    'rh_folhas_ponto',
    'mes',
    10,
  )
  const [busca, setBusca] = useFiltroPersistente<string>('rh_folhas_ponto', 'busca', '')

  const [folhas, setFolhas] = useState<PontoFolha[]>([])
  const [carregando, setCarregando] = useState<boolean>(true)
  const [erroAoCarregar, setErroAoCarregar] = useState<string | null>(null)
  const [abaAtiva, setAbaAtiva] = useState<'aberto' | 'fechadas' | 'arquivadas'>('aberto')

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

  // Envio em Lote para Assinatura (Item 3b)
  const [enviandoLote, setEnviandoLote] = useState<boolean>(false)
  const [modalLinksAberto, setModalLinksAberto] = useState<boolean>(false)

  // Modal Relatório Resumo do Ciclo (Item 3)
  const [modalRelatorioCicloAberto, setModalRelatorioCicloAberto] = useState<boolean>(false)

  // Geração de ZIP (Item 3d)
  const [gerandoZip, setGerandoZip] = useState<boolean>(false)

  // Verificação e Tratamento de Alinhamento de Loja Atuante (Passo 1 e 2)
  const [verificandoAlinhamento, setVerificandoAlinhamento] = useState<boolean>(false)
  const [alinhandoLoja, setAlinhandoLoja] = useState<boolean>(false)
  const [modalAlinhamentoAberto, setModalAlinhamentoAberto] = useState<boolean>(false)
  const [divergenciasEncontradas, setDivergenciasEncontradas] = useState<
    DivergenciaLojaAtuanteFolha[]
  >([])
  const [divergenciasPersistentes, setDivergenciasPersistentes] = useState<
    DivergenciaLojaAtuanteFolha[]
  >([])

  // Exclusão de Folha pelo Admin (Item 2)
  const [folhaExcluindoAdmin, setFolhaExcluindoAdmin] = useState<PontoFolha | null>(null)
  const [justificativaExclusao, setJustificativaExclusao] = useState<string>('')
  const [excluindoAdmin, setExcluindoAdmin] = useState<boolean>(false)

  // Modal / Ação "Gerar folhas do ciclo" (Requisito 2)
  const [modalGerarCicloAberto, setModalGerarCicloAberto] = useState<boolean>(false)
  const [gerarCicloLojaId, setGerarCicloLojaId] = useState<string>('todas')
  const [gerarCicloMes, setGerarCicloMes] = useState<number>(10)
  const [gerarCicloAno, setGerarCicloAno] = useState<number>(2026)
  const [gerandoCiclo, setGerandoCiclo] = useState<boolean>(false)

  // RECALCULO EM LOTE 5x2 (v0.0.1010): estado do modal de confirmação/progresso/resumo
  const [modalRecalculo5x2Aberto, setModalRecalculo5x2Aberto] = useState<boolean>(false)
  const [recalculando5x2, setRecalculando5x2] = useState<boolean>(false)
  const [progressoRecalculo5x2, setProgressoRecalculo5x2] = useState<{
    processadas: number
    total: number
    atual: string
  }>({ processadas: 0, total: 0, atual: '' })
  const [resumoRecalculo5x2, setResumoRecalculo5x2] = useState<ResumoRecalculo5x2 | null>(null)

  // Unidades virtuais/sem colaboradores de folha de ponto que devem ser filtradas do seletor
  const UNIDADES_SEM_PONTO = useMemo(() => ['CANAIS', 'RET'], [])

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
          // Para usuários com canAccessAllStores, inicializa com 'todas' e não sobrescreve se já houver seleção
          setLojaSelecionadaId((prev) => (prev ? prev : 'todas'))
        }
      } catch (err) {
        console.error('Erro ao buscar lojas:', err)
      }
    }
    if (!isFuncionario) {
      carregarLojas()
    }
  }, [isFuncionario, canAccessAllStores, isGerente]) // Intencionalmente não depende de lojaAtiva para evitar sobrescrever a seleção da tela ao trocar no cabeçalho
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

  // Carrega folhas do filtro (demais perfis inalterados; perfil 'Loja' NUNCA carrega a lista)
  const carregarFolhas = useCallback(async () => {
    if (isLoja) {
      setCarregando(false)
      return
    }
    if (isFuncionario && carregandoColab) {
      return
    }
    setCarregando(true)
    setErroAoCarregar(null)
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
      setErroAoCarregar(null)
    } catch (err: any) {
      console.error('Erro ao listar folhas de ponto:', err)
      const msg = err?.message || 'Não foi possível carregar as folhas de ponto da competência.'
      setErroAoCarregar(msg)
      toast.error('Erro ao carregar folhas de ponto.')
    } finally {
      setCarregando(false)
    }
  }, [
    isLoja,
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

  // Processa colaborador autenticado com CPF+PIN no perfil 'Loja'
  const handleColaboradorLojaAutenticado = async (colabInfo: ColaboradorPinInfo) => {
    setColaboradorLojaAutenticado(colabInfo)
    definirColaboradorPinSessao(colabInfo)
    setBuscandoFolhaLoja(true)
    setHistoricoColabLoja(null)

    try {
      // Histórico COMPLETO de folhas do colaborador (mais recente primeiro). A leitura
      // já é autorizada pelo servidor (migrações 0289/0290).
      const todas = await pb.collection('ponto_folhas').getFullList<PontoFolha>({
        filter: `colaborador_id = '${colabInfo.id}'`,
        sort: '-competencia_ano,-competencia_mes,-created',
      })

      if (todas.length === 0) {
        toast.error(
          'Nenhuma folha de ponto encontrada para o seu cadastro. Solicite a geração ao Gerente ou RH.',
        )
        setColaboradorLojaAutenticado(null)
        definirColaboradorPinSessao(null)
      } else {
        setHistoricoColabLoja(todas)
      }
    } catch (err: any) {
      console.error('Erro ao buscar folha do colaborador da loja:', err)
      toast.error('Erro ao localizar sua folha de ponto. Tente novamente.')
      setColaboradorLojaAutenticado(null)
      definirColaboradorPinSessao(null)
    } finally {
      setBuscandoFolhaLoja(false)
    }
  }

  // Verificação automática em segundo plano para aviso sutil sem badges caso persista divergência
  useEffect(() => {
    let cancelado = false
    async function checarDivergenciasSutis() {
      if (isFuncionario) return
      try {
        const divs = await verificarDivergenciasLojaAtuante()
        if (!cancelado) {
          setDivergenciasPersistentes(divs)
        }
      } catch (e) {
        console.warn('Verificação em segundo plano de divergências:', e)
      }
    }
    checarDivergenciasSutis()
    return () => {
      cancelado = true
    }
  }, [folhas, isFuncionario])

  // Determina se a loja do colaborador selecionado aceita apenas 8h (L3, L4, L5)
  const colaboradorSelecionadoObj = colaboradoresElegiveis.find((c) => c.id === novoColaboradorId)
  const codigoLojaColaborador =
    colaboradorSelecionadoObj?.expand?.loja_atuante_id?.codigo ||
    lojas.find((l) => l.id === colaboradorSelecionadoObj?.loja_atuante_id)?.codigo ||
    (lojaSelecionadaId !== 'todas' ? lojas.find((l) => l.id === lojaSelecionadaId)?.codigo : '') ||
    ''
  const apenas8h = ['L03', 'L04', 'L05', 'L3', 'L4', 'L5'].includes(codigoLojaColaborador)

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
        const colabLojaCod =
          colabs[0].expand?.loja_atuante_id?.codigo ||
          lojas.find((l) => l.id === colabs[0].loja_atuante_id)?.codigo ||
          ''
        if (['L03', 'L04', 'L05', 'L3', 'L4', 'L5'].includes(colabLojaCod)) {
          setNovoTipoJornada('8h')
        }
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
  const folhasFiltradasPorBusca = useMemo(() => {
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

  // Divisão por situação/status para abas e filtros:
  // 1. "Em aberto": Em preenchimento, Conferida, Concluída pelo gerente, Em fechamento RH, Aguardando assinaturas
  //    (NÃO inclui Fechada nem Arquivada)
  // 2. "Fechadas/Assinadas": Fechada (concluídas com assinaturas e fechamento, prontas para arquivar pelo RH)
  // 3. "Arquivadas": Fechada/Arquivada, Arquivada (após arquivadas, somem de Em aberto e aparecem somente aqui)
  const folhasEmAberto = useMemo(() => {
    return folhasFiltradasPorBusca.filter(
      (f) => f.status !== 'Fechada' && f.status !== 'Fechada/Arquivada' && f.status !== 'Arquivada',
    )
  }, [folhasFiltradasPorBusca])

  const folhasFechadasAssinadas = useMemo(() => {
    return folhasFiltradasPorBusca.filter((f) => f.status === 'Fechada')
  }, [folhasFiltradasPorBusca])

  const folhasArquivadas = useMemo(() => {
    return folhasFiltradasPorBusca.filter(
      (f) => f.status === 'Fechada/Arquivada' || f.status === 'Arquivada',
    )
  }, [folhasFiltradasPorBusca])

  // Alias para relatórios e exportações que consideram folhas homologadas.
  // Guarda extra: folha com status aberto ('Em preenchimento'/'Conferência') com
  // fechamento congelado no banco NUNCA entra — nem os dados_fechamento dela
  // são exibidos, para que a destinação parta sempre da base recalculada.
  const folhasEncerradas = useMemo(() => {
    return folhasFiltradasPorBusca.filter((f) => {
      const status = String(f.status || '')
      if (status === 'Em preenchimento' || status === 'Conferência') return false
      return (
        status === 'Fechada' ||
        status === 'Fechada/Arquivada' ||
        status === 'Arquivada' ||
        Boolean(f.dados_fechamento) ||
        Boolean(f.fechado_em)
      )
    })
  }, [folhasFiltradasPorBusca])

  // Função para exportar CSV do Relatório Resumo do Ciclo (Item 3)
  const exportarCsvResumoCiclo = () => {
    const cabecalho = [
      'Colaborador',
      'Loja',
      'Competencia',
      'Saldo Normal Final',
      'Repassado Normal',
      'Pago Normal',
      'Descartado Normal',
      'Saldo Dom/Fer Final',
      'Repassado Dom/Fer',
      'Pago Dom/Fer',
      'Descartado Dom/Fer',
      'Assinatura Funcionario',
      'Assinatura Gerente',
      'Fechado Por',
      'Fechado Em',
    ]

    const linhas = folhasEncerradas.map((f) => {
      const colab = f.expand?.colaborador_id?.nome_completo || 'Colaborador'
      const loja = f.expand?.loja_atuante_id
        ? `${f.expand.loja_atuante_id.codigo} - ${f.expand.loja_atuante_id.nome}`
        : ''
      const comp = `${f.competencia_mes}/${f.competencia_ano}`

      // Mesmo TOTAL do card Banco de Horas: dias do mês + acumulado anterior
      // (saldo_inicial). Convenção 0255/ponto_batch: saldo_normal_minutos já
      // INCLUI o saldo_inicial — somá-lo de novo duplicaria o acumulado.
      const saldoNormalFinal =
        f.dados_fechamento?.saldo_final_normal_minutos !== undefined
          ? f.dados_fechamento.saldo_final_normal_minutos
          : f.saldo_normal_minutos || 0
      const repNormal =
        f.saldo_repassado_normal_minutos ?? f.dados_fechamento?.repassado_normal_minutos ?? 0
      const pagNormal = f.saldo_pago_normal_minutos ?? f.dados_fechamento?.pago_normal_minutos ?? 0
      const descNormal =
        f.dados_fechamento?.decisao_normal === 'zerar'
          ? Math.max(0, saldoNormalFinal - (repNormal + pagNormal))
          : 0

      const saldoFerFinal =
        f.dados_fechamento?.saldo_final_feriado_minutos !== undefined
          ? f.dados_fechamento.saldo_final_feriado_minutos
          : f.saldo_feriado_minutos || 0
      const repFer =
        f.saldo_repassado_feriado_minutos ?? f.dados_fechamento?.repassado_feriado_minutos ?? 0
      const pagFer = f.saldo_pago_feriado_minutos ?? f.dados_fechamento?.pago_feriado_minutos ?? 0
      const descFer =
        f.dados_fechamento?.decisao_feriado === 'zerar'
          ? Math.max(0, saldoFerFinal - (repFer + pagFer))
          : 0

      const assFunc = f.assinatura_funcionario_cpf
        ? `Assinado (${f.assinatura_funcionario_cpf})`
        : 'Pendente'
      const assGer = f.assinatura_gerente_cpf
        ? `Assinado (${f.assinatura_gerente_cpf})`
        : 'Pendente'
      const fechadoPor =
        f.dados_fechamento?.fechado_por_nome || f.expand?.fechado_por_id?.name || 'RH'
      const fechadoEm =
        f.dados_fechamento?.fechado_em || f.fechado_em
          ? new Date(f.dados_fechamento?.fechado_em || f.fechado_em || '').toLocaleString('pt-BR')
          : ''

      return [
        `"${colab.replace(/"/g, '""')}"`,
        `"${loja.replace(/"/g, '""')}"`,
        `"${comp}"`,
        `"${minutosParaHora(saldoNormalFinal, true)}"`,
        `"${minutosParaHora(repNormal)}"`,
        `"${minutosParaHora(pagNormal)}"`,
        `"${minutosParaHora(descNormal)}"`,
        `"${minutosParaHora(saldoFerFinal, true)}"`,
        `"${minutosParaHora(repFer)}"`,
        `"${minutosParaHora(pagFer)}"`,
        `"${minutosParaHora(descFer)}"`,
        `"${assFunc}"`,
        `"${assGer}"`,
        `"${fechadoPor.replace(/"/g, '""')}"`,
        `"${fechadoEm}"`,
      ].join(';')
    })

    const csvContent = '\uFEFF' + [cabecalho.join(';'), ...linhas].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `relatorio_resumo_ciclo_${competenciaMes}_${competenciaAno}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success('Relatório CSV exportado com sucesso!')
  }

  // Totais consolidados para o Relatório Resumo do Ciclo (Item 3)
  const totaisRelatorioCiclo = useMemo(() => {
    let totSaldoNormal = 0
    let totRepNormal = 0
    let totPagNormal = 0
    let totDescNormal = 0

    let totSaldoFer = 0
    let totRepFer = 0
    let totPagFer = 0
    let totDescFer = 0

    for (const f of folhasEncerradas) {
      // Convenção 0255/ponto_batch: saldo_normal_minutos já inclui saldo_inicial.
      const sNorm =
        f.dados_fechamento?.saldo_final_normal_minutos !== undefined
          ? f.dados_fechamento.saldo_final_normal_minutos
          : f.saldo_normal_minutos || 0
      const rNorm =
        f.saldo_repassado_normal_minutos ?? f.dados_fechamento?.repassado_normal_minutos ?? 0
      const pNorm = f.saldo_pago_normal_minutos ?? f.dados_fechamento?.pago_normal_minutos ?? 0
      const dNorm =
        f.dados_fechamento?.decisao_normal === 'zerar' ? Math.max(0, sNorm - (rNorm + pNorm)) : 0

      const sFer =
        f.dados_fechamento?.saldo_final_feriado_minutos !== undefined
          ? f.dados_fechamento.saldo_final_feriado_minutos
          : f.saldo_feriado_minutos || 0
      const rFer =
        f.saldo_repassado_feriado_minutos ?? f.dados_fechamento?.repassado_feriado_minutos ?? 0
      const pFer = f.saldo_pago_feriado_minutos ?? f.dados_fechamento?.pago_feriado_minutos ?? 0
      const dFer =
        f.dados_fechamento?.decisao_feriado === 'zerar' ? Math.max(0, sFer - (rFer + pFer)) : 0

      totSaldoNormal += sNorm
      totRepNormal += rNorm
      totPagNormal += pNorm
      totDescNormal += dNorm

      totSaldoFer += sFer
      totRepFer += rFer
      totPagFer += pFer
      totDescFer += dFer
    }

    return {
      totSaldoNormal,
      totRepNormal,
      totPagNormal,
      totDescNormal,
      totSaldoFer,
      totRepFer,
      totPagFer,
      totDescFer,
    }
  }, [folhasEncerradas])

  // Painel de Pendências (Item 3c): quem já assinou e quem falta (funcionário × gerente)
  const pendenciasAssinatura = useMemo(() => {
    let assinadasTotalmente = 0
    let faltaFuncionario = 0
    let faltaGerente = 0
    let aguardandoAssinaturaCount = 0

    for (const f of folhasFiltradasPorBusca) {
      const temFunc = Boolean(f.assinatura_funcionario_cpf)
      const temGer = Boolean(f.assinatura_gerente_cpf)

      if (temFunc && temGer) {
        assinadasTotalmente++
      } else {
        if (!temFunc) faltaFuncionario++
        if (!temGer) faltaGerente++
        if (f.status === 'Aguardando assinaturas') {
          aguardandoAssinaturaCount++
        }
      }
    }

    return {
      assinadasTotalmente,
      faltaFuncionario,
      faltaGerente,
      aguardandoAssinaturaCount,
    }
  }, [folhasFiltradasPorBusca])

  // Ordenação das grades de folhas (padrão CabecalhoOrdenavel)
  type CampoOrdenacaoFolhas =
    | 'funcionario'
    | 'loja'
    | 'jornada'
    | 'status'
    | 'assinaturas'
    | 'horas'
    | 'saldo_normal'
    | 'saldo_feriado'
    | 'destino'
  const [ordenacaoFolhas, setOrdenacaoFolhas] =
    useState<EstadoOrdenacao<CampoOrdenacaoFolhas> | null>(null)

  const obterValorFolha = (f: PontoFolha, campo: CampoOrdenacaoFolhas): string | number => {
    switch (campo) {
      case 'funcionario':
        return f.expand?.colaborador_id?.nome_completo || ''
      case 'loja':
        return f.expand?.loja_atuante_id?.codigo || ''
      case 'jornada':
        return f.tipo_jornada === '8h' ? 8 : 6
      case 'status': {
        // Mesma ordem de leitura dos rótulos exibidos na grade
        const s = String(f.status || '')
        if (s === 'Fechada' || s === 'Fechada/Arquivada' || s === 'Arquivada') return 4
        if (s === 'Aguardando assinaturas') return 1
        if (s === 'Concluída pelo gerente' || s === 'Conferida') return 2
        if (s === 'Em fechamento RH') return 3
        return 0
      }
      case 'assinaturas':
        return (f.assinatura_funcionario_cpf ? 2 : 0) + (f.assinatura_gerente_cpf ? 1 : 0)
      case 'horas':
        return f.total_horas_trabalhadas_minutos || 0
      case 'saldo_normal':
        return f.saldo_normal_minutos || 0
      case 'saldo_feriado':
        return f.saldo_feriado_minutos || 0
      case 'destino': {
        const repN = f.saldo_repassado_normal_minutos ?? 0
        const pagN = f.saldo_pago_normal_minutos ?? 0
        const repF = f.saldo_repassado_feriado_minutos ?? 0
        const pagF = f.saldo_pago_feriado_minutos ?? 0
        return Math.abs(repN) + Math.abs(pagN) + Math.abs(repF) + Math.abs(pagF)
      }
    }
  }

  // Folhas exibidas na aba ativa (com ordenação pelo cabeçalho)
  const folhasExibidas = useMemo(() => {
    const base =
      abaAtiva === 'aberto'
        ? folhasEmAberto
        : abaAtiva === 'fechadas'
          ? folhasFechadasAssinadas
          : folhasArquivadas
    return ordenarLista(base, ordenacaoFolhas, obterValorFolha)
  }, [abaAtiva, folhasEmAberto, folhasFechadasAssinadas, folhasArquivadas, ordenacaoFolhas])

  // Ordenação da tabela do Relatório Resumo do Ciclo (folhas encerradas)
  type CampoOrdenacaoRelatorio =
    | 'colaborador'
    | 'saldo_norm'
    | 'repasse_norm'
    | 'pago_norm'
    | 'desc_norm'
    | 'saldo_df'
    | 'repasse_df'
    | 'pago_df'
    | 'desc_df'
    | 'assinaturas'
    | 'fechamento'
  const [ordenacaoRelatorio, setOrdenacaoRelatorio] =
    useState<EstadoOrdenacao<CampoOrdenacaoRelatorio> | null>(null)

  const obterValorLinhaRelatorio = (
    f: PontoFolha,
    campo: CampoOrdenacaoRelatorio,
  ): string | number => {
    const sNorm =
      f.dados_fechamento?.saldo_final_normal_minutos !== undefined
        ? f.dados_fechamento.saldo_final_normal_minutos
        : f.saldo_normal_minutos || 0
    const rNorm =
      f.saldo_repassado_normal_minutos ?? f.dados_fechamento?.repassado_normal_minutos ?? 0
    const pNorm = f.saldo_pago_normal_minutos ?? f.dados_fechamento?.pago_normal_minutos ?? 0
    const sFer =
      f.dados_fechamento?.saldo_final_feriado_minutos !== undefined
        ? f.dados_fechamento.saldo_final_feriado_minutos
        : f.saldo_feriado_minutos || 0
    const rFer =
      f.saldo_repassado_feriado_minutos ?? f.dados_fechamento?.repassado_feriado_minutos ?? 0
    const pFer = f.saldo_pago_feriado_minutos ?? f.dados_fechamento?.pago_feriado_minutos ?? 0

    switch (campo) {
      case 'colaborador':
        return f.expand?.colaborador_id?.nome_completo || ''
      case 'saldo_norm':
        return sNorm
      case 'repasse_norm':
        return rNorm
      case 'pago_norm':
        return pNorm
      case 'desc_norm':
        return f.dados_fechamento?.decisao_normal === 'zerar'
          ? Math.max(0, sNorm - (rNorm + pNorm))
          : 0
      case 'saldo_df':
        return sFer
      case 'repasse_df':
        return rFer
      case 'pago_df':
        return pFer
      case 'desc_df':
        return f.dados_fechamento?.decisao_feriado === 'zerar'
          ? Math.max(0, sFer - (rFer + pFer))
          : 0
      case 'assinaturas':
        return (f.assinatura_funcionario_cpf ? 2 : 0) + (f.assinatura_gerente_cpf ? 1 : 0)
      case 'fechamento':
        return f.dados_fechamento?.fechado_em || f.fechado_em || ''
    }
  }

  const linhasRelatorioOrdenadas = useMemo(
    () => ordenarLista(folhasEncerradas, ordenacaoRelatorio, obterValorLinhaRelatorio),
    [folhasEncerradas, ordenacaoRelatorio],
  )

  // Métricas agregadas da aba ativa
  const totais = useMemo(() => {
    let conferidas = 0
    let fechadas = 0
    let emPreenchimento = 0
    let saldoNormalTotal = 0
    let saldoFeriadoTotal = 0
    let repassadoNormalTotal = 0
    let pagoNormalTotal = 0
    let repassadoFeriadoTotal = 0
    let pagoFeriadoTotal = 0

    for (const f of folhasExibidas) {
      if (f.status === 'Fechada') {
        fechadas++
      } else if (f.status === 'Conferida') {
        conferidas++
      } else {
        emPreenchimento++
      }
      saldoNormalTotal += f.saldo_normal_minutos || 0
      saldoFeriadoTotal += f.saldo_feriado_minutos || 0
      repassadoNormalTotal += f.saldo_repassado_normal_minutos || 0
      pagoNormalTotal += f.saldo_pago_normal_minutos || 0
      repassadoFeriadoTotal += f.saldo_repassado_feriado_minutos || 0
      pagoFeriadoTotal += f.saldo_pago_feriado_minutos || 0
    }

    return {
      total: folhasExibidas.length,
      conferidas,
      fechadas,
      emPreenchimento,
      saldoNormalTotal,
      saldoFeriadoTotal,
      repassadoNormalTotal,
      pagoNormalTotal,
      repassadoFeriadoTotal,
      pagoFeriadoTotal,
    }
  }, [folhasExibidas])

  const podeCriar =
    !isFuncionario && (can('ponto', 'criar') || can('colaboradores', 'criar') || isAdmin)

  const podeFechar =
    !isFuncionario &&
    !isGerente &&
    !isLoja &&
    (isRhOuAdmin || can('ponto', 'editar') || can('colaboradores', 'editar'))

  // PERFIL 'LOJA': NÃO mostrar a lista — identificar por CPF+PIN e abrir direto a folha
  if (isLoja) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4">
        {/* Modal de Identificação obrigatório por CPF+PIN */}
        <ModalIdentificacaoColaboradorLoja
          aberto={!colaboradorLojaAutenticado || buscandoFolhaLoja}
          lojaId={lojaAtiva?.id}
          lojaNome={lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : undefined}
          onColaboradorAutenticado={handleColaboradorLojaAutenticado}
        />

        {buscandoFolhaLoja && (
          <div className="text-center text-xs text-slate-600 space-y-2">
            <Clock className="w-8 h-8 text-amber-600 animate-spin mx-auto" />
            <p className="font-semibold text-slate-800">
              Localizando sua folha de ponto em preenchimento...
            </p>
          </div>
        )}

        {/* Histórico de TODAS as folhas do colaborador identificado (texto linear) */}
        {historicoColabLoja && colaboradorLojaAutenticado && !buscandoFolhaLoja && (
          <section
            aria-labelledby="titulo-historico-folhas-loja"
            className="w-full max-w-2xl space-y-3"
          >
            <div>
              <h1 id="titulo-historico-folhas-loja" className="text-lg font-bold text-slate-900">
                Minhas folhas de ponto
              </h1>
              <p className="text-xs text-slate-600">
                Olá, {colaboradorLojaAutenticado.nome_completo}! Selecione a folha que deseja abrir.
                Folhas que não estão em preenchimento abrem somente para leitura; dias liberados
                para correção aparecem editáveis e destacados.
              </p>
            </div>
            <ul className="space-y-2">
              {historicoColabLoja.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={async () => {
                      if (f.status === 'Em preenchimento' && !f.aberta_por_funcionario) {
                        await pb
                          .collection('ponto_folhas')
                          .update(f.id, {
                            aberta_por_funcionario: true,
                          })
                          .catch(() => null)
                      }
                      navigate(`/rh/folhas-ponto/${f.id}`)
                    }}
                    className="w-full text-left p-2.5 rounded border border-slate-200 hover:border-slate-400 hover:bg-slate-50 transition flex items-center justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
                  >
                    <div>
                      <div className="font-semibold text-xs text-slate-900">
                        {formatarTituloFolha(f.competencia_ano, f.competencia_mes)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Período: {periodoCicloFolha(f.competencia_ano, f.competencia_mes)} • Status:{' '}
                        {f.status} • Jornada {f.tipo_jornada}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setHistoricoColabLoja(null)
                setColaboradorLojaAutenticado(null)
                definirColaboradorPinSessao(null)
              }}
            >
              Trocar colaborador
            </Button>
          </section>
        )}
      </div>
    )
  }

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

        <div className="flex items-center gap-2 flex-wrap">
          {/* Botão Enviar para Assinatura em Lote (Item 3b) - Apenas RH / Admin */}
          {podeFechar && (
            <Button
              variant="outline"
              size="sm"
              disabled={enviandoLote}
              onClick={async () => {
                setEnviandoLote(true)
                try {
                  const resp = await enviarFolhasParaAssinaturaEmLote({
                    lojaId: lojaSelecionadaId,
                    competenciaAno,
                    competenciaMes,
                    usuarioId: user?.id || '',
                    usuarioNome: user?.name || user?.email || 'RH',
                  })
                  await carregarFolhas()
                  toast.success(
                    `Lote gerado! ${resp.totalEnviadas} folha(s) marcada(s) como 'Aguardando assinaturas' com links únicos.`,
                  )
                  setModalLinksAberto(true)
                } catch (e: any) {
                  toast.error(e.message || 'Falha ao enviar folhas para assinatura.')
                } finally {
                  setEnviandoLote(false)
                }
              }}
              className="text-xs border-indigo-300 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1.5"
              title="Gera links de assinatura simples para funcionário e gerente para todas as folhas fechadas do ciclo"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{enviandoLote ? 'Gerando links...' : 'Enviar para Assinatura (Lote)'}</span>
            </Button>
          )}

          {/* Botão Relatório Resumo do Ciclo (Item 3): Visão consolidada por folha com destino de saldos e assinaturas — oculto para funcionário */}
          {!isFuncionario && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalRelatorioCicloAberto(true)}
              className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1.5"
              title="Relatório consolidado do ciclo com destino de saldos, assinaturas e totais (imprimível e CSV)"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600" />
              <span>Relatório Resumo do Ciclo</span>
            </Button>
          )}

          {/* Botão Ver Links WhatsApp / Despacho Manual */}
          {podeFechar && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalLinksAberto(true)}
              className="text-xs border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Links de Assinatura</span>
            </Button>
          )}

          {/* Botão Download em Lote (ZIP) para Contabilidade (Item 3d) — oculto para funcionário */}
          {!isFuncionario && (
            <Button
              variant="outline"
              size="sm"
              disabled={gerandoZip}
              onClick={async () => {
                if (folhasFiltradasPorBusca.length === 0) {
                  toast.error('Nenhuma folha para exportar no filtro atual.')
                  return
                }
                setGerandoZip(true)
                toast.info('Gerando pacote ZIP das folhas de ponto para a contabilidade...')
                try {
                  const arquivosZip: ZipFileInput[] = []
                  for (const folha of folhasFiltradasPorBusca) {
                    const lancs = await listarLancamentosFolha(folha.id)
                    const html = gerarHtmlEspelhoPontoAssinado(folha, lancs)
                    const nomeColab = (folha.expand?.colaborador_id?.nome_completo || 'colaborador')
                      .toLowerCase()
                      .replace(/[^a-z0-9]/g, '_')
                    const nomeArquivo = `espelho_ponto_${nomeColab}_${folha.competencia_mes}_${folha.competencia_ano}.html`
                    arquivosZip.push({
                      nome: nomeArquivo,
                      conteudo: html,
                    })
                  }

                  const nomeLoja =
                    lojaSelecionadaId && lojaSelecionadaId !== 'todas'
                      ? lojas.find((l) => l.id === lojaSelecionadaId)?.codigo || 'loja'
                      : 'todas_lojas'
                  const nomeZip = `folhas_ponto_${nomeLoja}_${competenciaMes}_${competenciaAno}.zip`

                  dispararDownloadZip(nomeZip, arquivosZip)
                  toast.success(`Download do ZIP concluído com ${arquivosZip.length} espelhos!`)
                } catch (e: any) {
                  console.error('Erro ao gerar ZIP:', e)
                  toast.error('Erro ao gerar arquivo ZIP das folhas.')
                } finally {
                  setGerandoZip(false)
                }
              }}
              className="text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-50 flex items-center gap-1.5"
              title="Download de todos os espelhos assinados em formato ZIP para a contabilidade"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{gerandoZip ? 'Compactando...' : 'Download ZIP Contabilidade'}</span>
            </Button>
          )}

          {!isFuncionario && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/admin/cadastros?tab=horarios_ponto')}
              className="text-xs border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-1.5"
            >
              <Settings className="w-4 h-4 text-slate-500" />
              <span>Horários &amp; Campanhas</span>
            </Button>
          )}
          {podeCriar && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setGerarCicloLojaId(lojaSelecionadaId || 'todas')
                setGerarCicloMes(competenciaMes)
                setGerarCicloAno(competenciaAno)
                setModalGerarCicloAberto(true)
              }}
              className="text-xs border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center gap-1.5"
              title="Cria automaticamente apenas as folhas que faltarem no ciclo para os colaboradores elegíveis"
            >
              <CalendarRange className="w-3.5 h-3.5 text-amber-600" />
              <span>Gerar folhas do ciclo</span>
            </Button>
          )}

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

          {/* RECALCULO EM LOTE 5x2 (v0.0.1010) — visível SOMENTE para Administrador */}
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              disabled={recalculando5x2}
              onClick={() => {
                setResumoRecalculo5x2(null)
                setProgressoRecalculo5x2({ processadas: 0, total: 0, atual: '' })
                setModalRecalculo5x2Aberto(true)
              }}
              className="text-xs border-violet-300 text-violet-800 hover:bg-violet-50 flex items-center gap-1.5"
              title="Recalcula todas as folhas da escala 5x2 a partir das batidas gravadas, com a régua vigente por data (a partir de 14/12/2026: prevista 08:24/07:12 e 1h de almoço na 6h)"
            >
              <Calculator className="w-3.5 h-3.5 text-violet-600" />
              <span>Recalcular tudo (escala 5x2)</span>
            </Button>
          )}

          {(isAdmin || can('ponto', 'editar')) && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                setVerificandoAlinhamento(true)
                try {
                  const divs = await verificarDivergenciasLojaAtuante()
                  setDivergenciasEncontradas(divs)
                  setModalAlinhamentoAberto(true)
                  if (divs.length === 0) {
                    toast.success(
                      'Nenhuma divergência de loja atuante encontrada nas folhas em preenchimento.',
                    )
                  }
                } catch (err) {
                  console.error('Erro ao verificar divergências de loja:', err)
                  toast.error('Erro ao verificar divergências de loja atuante.')
                } finally {
                  setVerificandoAlinhamento(false)
                }
              }}
              disabled={verificandoAlinhamento}
              className="text-xs border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
              title="Compara a loja atuante do cadastro de colaboradores ativos com a loja das folhas em preenchimento"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-600 ${verificandoAlinhamento ? 'animate-spin' : ''}`}
              />
              <span>Verificar Lojas Atuantes</span>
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
                  {lojas
                    .filter(
                      (l) => !UNIDADES_SEM_PONTO.includes((l.codigo || '').trim().toUpperCase()),
                    )
                    .map((l) => (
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

      {/* Aviso sutil se persistir divergência de Loja Atuante (Texto linear simples, sem badges) */}
      {divergenciasPersistentes.length > 0 && (
        <div className="border border-amber-300/80 bg-amber-50/70 rounded-lg p-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="font-semibold text-amber-900">
              Aviso de Alinhamento: {divergenciasPersistentes.length} folha(s) em preenchimento com
              loja divergente do cadastro atual.
            </div>
            <div className="text-[11px] text-amber-800">
              {divergenciasPersistentes.slice(0, 3).map((d, i) => (
                <span key={i} className="mr-3 inline-block">
                  {d.colaboradorNome} ({d.competencia}): folha em {d.lojaAnteriorNome} → cadastro
                  atual em {d.lojaNovaNome}
                </span>
              ))}
              {divergenciasPersistentes.length > 3 && (
                <span>e mais {divergenciasPersistentes.length - 3} colaborador(es).</span>
              )}
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDivergenciasEncontradas(divergenciasPersistentes)
              setModalAlinhamentoAberto(true)
            }}
            className="text-xs h-7 border-amber-400 bg-white hover:bg-amber-100 text-amber-900 shrink-0 self-start sm:self-auto"
          >
            Revisar e alinhar
          </Button>
        </div>
      )}

      {/* PAINEL DE PENDÊNCIAS NO RH (Item 3c): Quem já assinou e quem falta por loja/competência */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5">
        <div className="font-bold text-slate-800 flex items-center justify-between">
          <span>Painel de Assinaturas & Pendências (Portaria 671/2021)</span>
          <span className="text-[11px] font-normal text-slate-500">
            Total no ciclo: {folhasFiltradasPorBusca.length} folhas
          </span>
        </div>
        <div className="text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px]">
          <div>
            Totalmente assinadas (ambas):{' '}
            <strong className="text-emerald-700 font-semibold">
              {pendenciasAssinatura.assinadasTotalmente}
            </strong>
          </div>
          <div>•</div>
          <div>
            Falta assinatura do Funcionário:{' '}
            <strong className="text-amber-700 font-semibold">
              {pendenciasAssinatura.faltaFuncionario}
            </strong>
          </div>
          <div>•</div>
          <div>
            Falta conferência do Gerente:{' '}
            <strong className="text-indigo-700 font-semibold">
              {pendenciasAssinatura.faltaGerente}
            </strong>
          </div>
          <div>•</div>
          <div>
            Aguardando assinaturas:{' '}
            <strong className="text-slate-800 font-semibold">
              {pendenciasAssinatura.aguardandoAssinaturaCount}
            </strong>
          </div>
        </div>
      </div>

      {/* Abas e Filtros por Situação: Em aberto, Fechadas/Assinadas e Arquivadas (Texto linear, sem badges) */}
      <div className="flex items-center gap-6 border-b border-slate-200 text-xs overflow-x-auto">
        <button
          type="button"
          onClick={() => setAbaAtiva('aberto')}
          className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5 shrink-0 ${
            abaAtiva === 'aberto'
              ? 'border-slate-900 text-slate-900 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Em aberto ({folhasEmAberto.length})</span>
          <span className="text-[10px] text-slate-400 font-normal">
            • Preenchimento, conferidas e aguardando assinaturas
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('fechadas')}
          className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5 shrink-0 ${
            abaAtiva === 'fechadas'
              ? 'border-slate-900 text-slate-900 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Fechadas / Assinadas ({folhasFechadasAssinadas.length})</span>
          <span className="text-[10px] text-slate-400 font-normal">
            • Prontas para arquivar pelo RH
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('arquivadas')}
          className={`pb-2.5 font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5 shrink-0 ${
            abaAtiva === 'arquivadas'
              ? 'border-slate-900 text-slate-900 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Arquivadas ({folhasArquivadas.length})</span>
          <span className="text-[10px] text-slate-400 font-normal">
            • Histórico arquivado (desarquivamento só Admin)
          </span>
        </button>
      </div>

      {/* Resumo de Indicadores da Competência (Adaptado à aba selecionada) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">
              {abaAtiva === 'aberto'
                ? 'Folhas Em Aberto'
                : abaAtiva === 'fechadas'
                  ? 'Fechadas / Assinadas'
                  : 'Folhas Arquivadas'}
            </div>
            <div className="text-xl font-bold text-slate-900 mt-0.5">{totais.total}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {abaAtiva === 'aberto'
                ? `${totais.emPreenchimento} em preenchimento • ${totais.conferidas} conferidas`
                : abaAtiva === 'fechadas'
                  ? `${totais.fechadas} aguardando arquivamento`
                  : `${folhasArquivadas.length} arquivadas`}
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
              {abaAtiva === 'aberto' ? 'Saldo Normal Parcial' : 'Saldo Normal Fechado'}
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
            <div className="text-[10px] text-slate-400 mt-0.5">
              {abaAtiva === 'aberto'
                ? 'Banco de horas regular'
                : `Repassado: ${minutosParaHora(totais.repassadoNormalTotal)} • Pago: ${minutosParaHora(totais.pagoNormalTotal)}`}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white">
          <CardContent className="p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">
              {abaAtiva === 'aberto' ? 'Saldo Dom/Fer Parcial' : 'Saldo Dom/Fer Fechado'}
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
            <div className="text-[10px] text-slate-400 mt-0.5">
              {abaAtiva === 'aberto'
                ? 'Banco diferenciado 100%'
                : `Repassado: ${minutosParaHora(totais.repassadoFeriadoTotal)} • Pago: ${minutosParaHora(totais.pagoFeriadoTotal)}`}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabela de Listagem */}
      <Card className="border-slate-200 bg-white shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-800">
              {abaAtiva === 'aberto'
                ? `Folhas Em Aberto (${folhasExibidas.length})`
                : abaAtiva === 'fechadas'
                  ? `Folhas Fechadas e Assinadas (${folhasExibidas.length})`
                  : `Folhas Arquivadas (${folhasExibidas.length})`}
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              {abaAtiva === 'aberto'
                ? 'Folhas em preenchimento, conferidas e em processo de assinatura'
                : abaAtiva === 'fechadas'
                  ? 'Folhas fechadas com assinaturas prontas para arquivamento pelo RH'
                  : 'Folhas arquivadas definitivamente — somente o Administrador pode desarquivar'}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {carregando ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <Clock className="w-6 h-6 text-amber-500 animate-spin mx-auto mb-2" />
              Carregando folhas de ponto...
            </div>
          ) : erroAoCarregar ? (
            <div className="p-12 text-center">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-800">
                Ocorreu um erro ao carregar as folhas de ponto
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{erroAoCarregar}</p>
              <div className="flex items-center justify-center gap-2 mt-4">
                <Button
                  onClick={() => carregarFolhas()}
                  size="sm"
                  variant="outline"
                  className="border-slate-300 text-slate-700 hover:bg-slate-50 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1 text-slate-600" />
                  Recarregar
                </Button>
              </div>
            </div>
          ) : folhasExibidas.length === 0 ? (
            <div className="p-12 text-center">
              <Clock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">
                {abaAtiva === 'aberto'
                  ? 'Nenhuma folha em aberto encontrada para este filtro'
                  : abaAtiva === 'fechadas'
                    ? 'Nenhuma folha fechada/assinada encontrada para este filtro'
                    : 'Nenhuma folha arquivada encontrada para este filtro'}
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                {abaAtiva === 'aberto'
                  ? 'Todas as folhas deste período foram fechadas/arquivadas ou ainda não foram geradas.'
                  : abaAtiva === 'fechadas'
                    ? 'As folhas fechadas prontas para arquivamento aparecerão nesta aba.'
                    : 'As folhas arquivadas pelo RH aparecerão nesta aba.'}
              </p>
              {podeCriar && abaAtiva === 'aberto' && (
                <div className="flex items-center justify-center gap-2 mt-4">
                  <Button
                    onClick={() => {
                      setGerarCicloLojaId(lojaSelecionadaId || 'todas')
                      setGerarCicloMes(competenciaMes)
                      setGerarCicloAno(competenciaAno)
                      setModalGerarCicloAberto(true)
                    }}
                    size="sm"
                    variant="outline"
                    className="border-amber-400 text-amber-800 hover:bg-amber-50 text-xs"
                  >
                    <CalendarRange className="w-3.5 h-3.5 mr-1 text-amber-600" />
                    Gerar folhas do ciclo
                  </Button>
                  <Button
                    onClick={handleAbrirNovaFolha}
                    size="sm"
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Nova Folha Individual
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-600 border-b border-slate-200">
                    <CabecalhoOrdenavel
                      campo="funcionario"
                      label="Funcionário"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="loja"
                      label="Loja Atuante"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 font-semibold"
                    />
                    <CabecalhoOrdenavel
                      campo="jornada"
                      label="Jornada"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 font-semibold text-center"
                    />
                    <CabecalhoOrdenavel
                      campo="status"
                      label="Status"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 font-semibold text-center"
                    />
                    <CabecalhoOrdenavel
                      campo="assinaturas"
                      label="Assinaturas"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'asc'))
                      }
                      className="py-2.5 px-3 font-semibold text-center"
                    />
                    <CabecalhoOrdenavel
                      campo="horas"
                      label="Horas Trab."
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 font-semibold text-right"
                    />
                    <CabecalhoOrdenavel
                      campo="saldo_normal"
                      label="Saldo Normal"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 font-semibold text-right"
                    />
                    <CabecalhoOrdenavel
                      campo="saldo_feriado"
                      label="Saldo Dom/Fer"
                      ordenacao={ordenacaoFolhas}
                      onOrdenar={(c) =>
                        setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'desc'))
                      }
                      className="py-2.5 px-3 font-semibold text-right"
                    />
                    {abaAtiva !== 'aberto' && (
                      <CabecalhoOrdenavel
                        campo="destino"
                        label="Destino do Saldo"
                        ordenacao={ordenacaoFolhas}
                        onOrdenar={(c) =>
                          setOrdenacaoFolhas((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="py-2.5 px-3 font-semibold"
                      />
                    )}
                    <th className="py-2.5 px-3 text-center font-semibold">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {folhasExibidas.map((folha) => {
                    const colab = folha.expand?.colaborador_id
                    const loja = folha.expand?.loja_atuante_id
                    // Mesmo critério do card "Banco de Horas" do cabeçalho da grade:
                    // dias do mês + acumulado anterior (saldo_inicial). Convenção
                    // 0255/ponto_batch: saldo_*_minutos JÁ inclui o saldo_inicial.
                    const saldoNormal = folha.saldo_normal_minutos || 0
                    const saldoFeriado = folha.saldo_feriado_minutos || 0
                    const horasTrab = folha.total_horas_trabalhadas_minutos || 0

                    const repNormal = folha.saldo_repassado_normal_minutos ?? 0
                    const pagNormal = folha.saldo_pago_normal_minutos ?? 0
                    const repFer = folha.saldo_repassado_feriado_minutos ?? 0
                    const pagFer = folha.saldo_pago_feriado_minutos ?? 0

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

                        {/* Status em texto linear simples sem balões coloridos */}
                        <td className="py-3 px-3 text-center">
                          {folha.status === 'Fechada' ||
                          folha.status === 'Fechada/Arquivada' ||
                          folha.status === 'Arquivada' ? (
                            <span className="text-xs font-semibold text-indigo-700">Encerrada</span>
                          ) : folha.status === 'Aguardando assinaturas' ? (
                            <span className="text-xs font-semibold text-amber-700">
                              Aguardando assinaturas
                            </span>
                          ) : folha.status === 'Concluída pelo gerente' ||
                            folha.status === 'Conferida' ? (
                            <span className="text-xs font-semibold text-emerald-700">
                              Conferida pelo gerente — aguardando fechamento RH
                            </span>
                          ) : folha.status === 'Em fechamento RH' ? (
                            <span className="text-xs font-semibold text-indigo-700">
                              Em fechamento RH
                            </span>
                          ) : (
                            <span className="text-xs text-slate-600">Em preenchimento</span>
                          )}
                        </td>

                        {/* Assinaturas (Item 3c) - Texto linear simples com rubricas */}
                        <td className="py-3 px-3 text-center text-[11px]">
                          <div className="space-y-1">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <span>
                                Func:{' '}
                                <strong
                                  className={
                                    folha.assinatura_funcionario_cpf
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }
                                >
                                  {folha.assinatura_funcionario_cpf ? 'Assinado' : 'Pendente'}
                                </strong>
                              </span>
                              {(folha.assinatura_funcionario_imagem_url ||
                                (folha.assinatura_funcionario_imagem && folha.id)) && (
                                <a
                                  href={
                                    folha.assinatura_funcionario_imagem_url ||
                                    pb.files.getUrl(folha, folha.assinatura_funcionario_imagem)
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  title="Ver rubrica do funcionário"
                                  className="inline-flex items-center text-[10px] text-indigo-600 hover:text-indigo-800 underline"
                                >
                                  [Rubrica]
                                </a>
                              )}
                            </div>
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <span>
                                Ger:{' '}
                                <strong
                                  className={
                                    folha.assinatura_gerente_cpf
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }
                                >
                                  {folha.assinatura_gerente_cpf ? 'Assinado' : 'Pendente'}
                                </strong>
                              </span>
                              {(folha.assinatura_gerente_imagem_url ||
                                (folha.assinatura_gerente_imagem && folha.id)) && (
                                <a
                                  href={
                                    folha.assinatura_gerente_imagem_url ||
                                    pb.files.getUrl(folha, folha.assinatura_gerente_imagem)
                                  }
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  title="Ver rubrica do gerente"
                                  className="inline-flex items-center text-[10px] text-indigo-600 hover:text-indigo-800 underline"
                                >
                                  [Rubrica]
                                </a>
                              )}
                            </div>
                          </div>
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

                        {/* Destino dos Saldos nas abas Fechadas e Arquivadas (Texto
                            linear simples) — repasse/pago sobre o TOTAL acumulado */}
                        {abaAtiva !== 'aberto' && (
                          <td className="py-3 px-3 text-[11px] text-slate-600">
                            <div className="space-y-0.5">
                              <div>
                                <span className="font-semibold text-slate-700">Normal: </span>
                                {repNormal > 0 && (
                                  <span>Repasse {minutosParaHora(repNormal)} </span>
                                )}
                                {pagNormal > 0 && <span>Pagar {minutosParaHora(pagNormal)} </span>}
                                {pagNormal < 0 && (
                                  <span>Descontado {minutosParaHora(-pagNormal)} </span>
                                )}
                                {repNormal === 0 && pagNormal === 0 && (
                                  <span>Zerado / Compensado</span>
                                )}
                                <span className="text-[10px] text-slate-400">
                                  {' '}
                                  (total {minutosParaHora(saldoNormal, true)})
                                </span>
                              </div>
                              <div>
                                <span className="font-semibold text-indigo-700">Dom/Fer: </span>
                                {repFer > 0 && <span>Repasse {minutosParaHora(repFer)} </span>}
                                {pagFer > 0 && <span>Pagar {minutosParaHora(pagFer)} </span>}
                                {pagFer < 0 && <span>Descontado {minutosParaHora(-pagFer)} </span>}
                                {repFer === 0 && pagFer === 0 && <span>Zerado</span>}
                                <span className="text-[10px] text-slate-400">
                                  {' '}
                                  (total {minutosParaHora(saldoFeriado, true)})
                                </span>
                              </div>
                            </div>
                          </td>
                        )}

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
                                <span>{folha.status === 'Fechada' ? 'Revisar' : 'Fechar'}</span>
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

                            {/* ITEM 2: Poder de Exclusão do Administrador e do RH mesmo se Fechada */}
                            {isRhOuAdmin && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setFolhaExcluindoAdmin(folha)
                                  setJustificativaExclusao('')
                                }}
                                className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                                title="Administrador: Excluir folha de ponto com auditoria"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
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
                    const cObj = colaboradoresElegiveis.find((c) => c.id === val)
                    const cod =
                      cObj?.expand?.loja_atuante_id?.codigo ||
                      lojas.find((l) => l.id === cObj?.loja_atuante_id)?.codigo ||
                      ''
                    if (['L03', 'L04', 'L05', 'L3', 'L4', 'L5'].includes(cod)) {
                      setNovoTipoJornada('8h')
                    }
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
                    value={apenas8h ? '8h' : novoTipoJornada}
                    disabled={apenas8h}
                    onValueChange={(val) => setNovoTipoJornada(val as TipoJornadaPonto)}
                  >
                    <SelectTrigger className="text-xs h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="8h">8h (44h/sem - 1h almoço)</SelectItem>
                      {!apenas8h && <SelectItem value="6h">6h (36h/sem - 30min lanche)</SelectItem>}
                    </SelectContent>
                  </Select>
                  {apenas8h && (
                    <span className="text-[10px] text-amber-700 block mt-0.5">
                      Loja {codigoLojaColaborador}: escala 2x1 aceita somente jornada de 8h.
                    </span>
                  )}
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
        isAdmin={isRhOuAdmin}
        onSucesso={() => {
          carregarFolhas()
        }}
      />

      {/* Modal Links de Assinatura Eletrônica & Mensagens para WhatsApp (Item 3b) */}
      <Dialog open={modalLinksAberto} onOpenChange={setModalLinksAberto}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-indigo-700" />
              <span>Links de Assinatura Eletrônica e Mensagens WhatsApp</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Copie o link seguro individual ou o texto pronto para envio pelo WhatsApp cadastrado
              do colaborador/gerente (sem necessidade de login).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-3 bg-indigo-50 border border-indigo-200 rounded text-indigo-950 text-[11px] leading-relaxed">
              <strong>Como funciona a Assinatura Eletrônica Simples (Portaria 671/2021):</strong> O
              link seguro abre o espelho da folha sem login. O signatário confere as horas e
              confirma com seu CPF e aceite do termo legal. Nome, CPF, IP e data/hora são gravados
              na auditoria e a folha migra para "Encerradas".
            </div>

            <div className="divide-y divide-slate-200">
              {folhasFiltradasPorBusca.map((f) => {
                const colab = f.expand?.colaborador_id
                const telColab = colab?.celular || ''
                const linkFunc = f.assinatura_funcionario_token
                  ? `${window.location.origin}/assinar-ponto/${f.assinatura_funcionario_token}`
                  : null
                const linkGer = f.assinatura_gerente_token
                  ? `${window.location.origin}/assinar-ponto/${f.assinatura_gerente_token}`
                  : null

                const msgWhatsAppFunc = `Olá, ${colab?.nome_completo || 'colaborador'}! Sua folha de ponto referente ao ciclo ${f.competencia_mes}/${f.competencia_ano} está pronta para conferência e assinatura eletrônica simples conforme a Portaria MTP nº 671/2021. Por favor, acesse o link seguro e confirme com seu CPF: ${linkFunc || '(Link ainda não gerado. Clique em Enviar para Assinatura)'}`

                return (
                  <div key={f.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-900">{colab?.nome_completo}</span>
                        <span className="text-slate-500 text-[11px] ml-2">
                          (CPF: {colab?.cpf || '---'} • Tel: {telColab || 'Sem telefone'})
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-600">
                        Status: <strong>{f.status}</strong>
                      </span>
                    </div>

                    {/* Bloco Funcionário */}
                    <div className="bg-slate-50 p-2.5 rounded border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">
                          1. Funcionário:{' '}
                          {f.assinatura_funcionario_cpf ? (
                            <span className="text-emerald-700 font-bold">Assinado</span>
                          ) : (
                            <span className="text-amber-700 font-medium">Pendente</span>
                          )}
                        </span>

                        {linkFunc && !f.assinatura_funcionario_cpf && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(linkFunc)
                                toast.success('Link seguro copiado!')
                              }}
                              className="text-indigo-700 hover:underline flex items-center gap-1 font-medium text-[11px]"
                            >
                              <Copy className="w-3 h-3" />
                              Copiar Link
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(msgWhatsAppFunc)
                                toast.success('Mensagem pronta para WhatsApp copiada!')
                              }}
                              className="text-emerald-700 hover:underline flex items-center gap-1 font-medium text-[11px]"
                            >
                              <Copy className="w-3 h-3" />
                              Copiar Msg WhatsApp
                            </button>
                            <a
                              href={linkFunc}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-500 hover:text-slate-800 flex items-center gap-1 text-[11px]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Abrir
                            </a>
                          </div>
                        )}
                      </div>

                      {linkFunc ? (
                        <div className="font-mono text-[10px] text-slate-500 truncate bg-white p-1 rounded border border-slate-200">
                          {linkFunc}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 italic">
                          Link não gerado ainda para esta folha.
                        </div>
                      )}

                      {f.assinatura_funcionario_cpf &&
                        (f.assinatura_funcionario_imagem_url ||
                          (f.assinatura_funcionario_imagem && f.id)) && (
                          <div className="pt-1 flex items-center gap-2">
                            <span className="text-[10px] text-slate-500 font-medium">Rubrica:</span>
                            <img
                              src={
                                f.assinatura_funcionario_imagem_url ||
                                pb.files.getUrl(f, f.assinatura_funcionario_imagem)
                              }
                              alt="Rubrica do Funcionário"
                              className="max-h-8 max-w-[120px] object-contain bg-white rounded border border-slate-200 p-0.5"
                            />
                            <a
                              href={
                                f.assinatura_funcionario_imagem_url ||
                                pb.files.getUrl(f, f.assinatura_funcionario_imagem)
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-indigo-600 hover:underline"
                            >
                              Ver em nova aba
                            </a>
                          </div>
                        )}
                    </div>

                    {/* Bloco Gerente */}
                    <div className="bg-slate-50 p-2.5 rounded border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">
                          2. Gerência:{' '}
                          {f.assinatura_gerente_cpf ? (
                            <span className="text-emerald-700 font-bold">Assinado</span>
                          ) : (
                            <span className="text-amber-700 font-medium">Pendente</span>
                          )}
                        </span>

                        {linkGer && !f.assinatura_gerente_cpf && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(linkGer)
                                toast.success('Link do gerente copiado!')
                              }}
                              className="text-indigo-700 hover:underline flex items-center gap-1 font-medium text-[11px]"
                            >
                              <Copy className="w-3 h-3" />
                              Copiar Link
                            </button>
                            <a
                              href={linkGer}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-500 hover:text-slate-800 flex items-center gap-1 text-[11px]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Abrir
                            </a>
                          </div>
                        )}
                      </div>

                      {linkGer ? (
                        <div className="font-mono text-[10px] text-slate-500 truncate bg-white p-1 rounded border border-slate-200">
                          {linkGer}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 italic">
                          Link não gerado ainda para esta folha.
                        </div>
                      )}

                      {f.assinatura_gerente_cpf &&
                        (f.assinatura_gerente_imagem_url ||
                          (f.assinatura_gerente_imagem && f.id)) && (
                          <div className="pt-1 flex items-center gap-2">
                            <span className="text-[10px] text-slate-500 font-medium">Rubrica:</span>
                            <img
                              src={
                                f.assinatura_gerente_imagem_url ||
                                pb.files.getUrl(f, f.assinatura_gerente_imagem)
                              }
                              alt="Rubrica do Gerente"
                              className="max-h-8 max-w-[120px] object-contain bg-white rounded border border-slate-200 p-0.5"
                            />
                            <a
                              href={
                                f.assinatura_gerente_imagem_url ||
                                pb.files.getUrl(f, f.assinatura_gerente_imagem)
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-indigo-600 hover:underline"
                            >
                              Ver em nova aba
                            </a>
                          </div>
                        )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalLinksAberto(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Relatório Resumo do Ciclo (Item 3) */}
      <Dialog open={modalRelatorioCicloAberto} onOpenChange={setModalRelatorioCicloAberto}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="print:hidden">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-700" />
                <span>Relatório Resumo do Ciclo — Folhas Encerradas</span>
              </DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={exportarCsvResumoCiclo}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    // Sem nome de arquivo no cabeçalho da impressão: zera o título
                    // da aba durante o print e restaura depois (beforeprint/afterprint).
                    const tituloAnterior = document.title
                    document.title = ''
                    const restaurar = () => {
                      document.title = tituloAnterior
                      window.removeEventListener('afterprint', restaurar)
                    }
                    window.addEventListener('afterprint', restaurar)
                    window.print()
                    setTimeout(restaurar, 1000)
                  }}
                  className="text-xs flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir Relatório</span>
                </Button>
              </div>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Visão consolidada por folha com saldos finais, repasses, pagamentos, descartes e
              assinaturas para {formatarTituloFolha(competenciaAno, competenciaMes)}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Cabeçalho do Relatório */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-800 space-y-1">
              <div className="flex justify-between items-center">
                <span className="font-bold uppercase tracking-wider text-[11px] text-indigo-900">
                  Grupo MeC • Resumo Consolidado do Fechamento
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  {formatarTituloFolha(competenciaAno, competenciaMes)}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">
                Loja:{' '}
                <strong>
                  {lojaSelecionadaId && lojaSelecionadaId !== 'todas'
                    ? lojas.find((l) => l.id === lojaSelecionadaId)?.nome || 'Loja'
                    : 'Todas as Lojas'}
                </strong>{' '}
                • Total de Folhas Encerradas: <strong>{folhasEncerradas.length}</strong>
              </div>
            </div>

            {/* Tabela do Relatório Resumo */}
            {folhasEncerradas.length === 0 ? (
              <div className="p-8 text-center text-slate-500 bg-slate-50 rounded border border-slate-200">
                Nenhuma folha encerrada encontrada para esta competência e loja.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <CabecalhoOrdenavel
                        campo="colaborador"
                        label="Colaborador"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'asc'))
                        }
                        className="p-2"
                      />
                      <CabecalhoOrdenavel
                        campo="saldo_norm"
                        label="Saldo Norm."
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="repasse_norm"
                        label="Repasse Norm."
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="pago_norm"
                        label="Pago Norm."
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="desc_norm"
                        label="Desc. Norm."
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="saldo_df"
                        label="Saldo D/F"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="repasse_df"
                        label="Repasse D/F"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="pago_df"
                        label="Pago D/F"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="desc_df"
                        label="Desc. D/F"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2 text-right"
                      />
                      <CabecalhoOrdenavel
                        campo="assinaturas"
                        label="Assinaturas"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'asc'))
                        }
                        className="p-2 text-center"
                      />
                      <CabecalhoOrdenavel
                        campo="fechamento"
                        label="Fechamento"
                        ordenacao={ordenacaoRelatorio}
                        onOrdenar={(c) =>
                          setOrdenacaoRelatorio((prev) => alternarOrdenacao(prev, c, 'desc'))
                        }
                        className="p-2"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {linhasRelatorioOrdenadas.map((f) => {
                      const colabNome = f.expand?.colaborador_id?.nome_completo || 'Colaborador'
                      // Mesmo TOTAL do card Banco de Horas: dias do mês + acumulado
                      // anterior (saldo_inicial) — paridade com o fechamento RH.
                      // Convenção 0255/ponto_batch: saldo_normal_minutos já INCLUI
                      // o saldo_inicial — somá-lo de novo duplicaria o acumulado.
                      const sNorm =
                        f.dados_fechamento?.saldo_final_normal_minutos !== undefined
                          ? f.dados_fechamento.saldo_final_normal_minutos
                          : f.saldo_normal_minutos || 0
                      const rNorm =
                        f.saldo_repassado_normal_minutos ??
                        f.dados_fechamento?.repassado_normal_minutos ??
                        0
                      const pNorm =
                        f.saldo_pago_normal_minutos ?? f.dados_fechamento?.pago_normal_minutos ?? 0
                      const dNorm =
                        f.dados_fechamento?.decisao_normal === 'zerar'
                          ? Math.max(0, sNorm - (rNorm + pNorm))
                          : 0

                      const sFer =
                        f.dados_fechamento?.saldo_final_feriado_minutos !== undefined
                          ? f.dados_fechamento.saldo_final_feriado_minutos
                          : f.saldo_feriado_minutos || 0
                      const rFer =
                        f.saldo_repassado_feriado_minutos ??
                        f.dados_fechamento?.repassado_feriado_minutos ??
                        0
                      const pFer =
                        f.saldo_pago_feriado_minutos ??
                        f.dados_fechamento?.pago_feriado_minutos ??
                        0
                      const dFer =
                        f.dados_fechamento?.decisao_feriado === 'zerar'
                          ? Math.max(0, sFer - (rFer + pFer))
                          : 0

                      const assFunc = Boolean(f.assinatura_funcionario_cpf)
                      const assGer = Boolean(f.assinatura_gerente_cpf)

                      const fechador =
                        f.dados_fechamento?.fechado_por_nome ||
                        f.expand?.fechado_por_id?.name ||
                        'RH'
                      const fechadoEm =
                        f.dados_fechamento?.fechado_em || f.fechado_em
                          ? new Date(
                              f.dados_fechamento?.fechado_em || f.fechado_em || '',
                            ).toLocaleDateString('pt-BR')
                          : '-'

                      return (
                        <tr key={f.id} className="hover:bg-slate-50">
                          <td className="p-2 font-sans font-medium text-slate-900">{colabNome}</td>
                          <td className="p-2 text-right">{minutosParaHora(sNorm, true)}</td>
                          <td className="p-2 text-right text-emerald-700">
                            {minutosParaHora(rNorm)}
                          </td>
                          <td className="p-2 text-right text-indigo-700">
                            {pNorm < 0 ? `-${minutosParaHora(-pNorm)}` : minutosParaHora(pNorm)}
                          </td>
                          <td className="p-2 text-right text-red-600">{minutosParaHora(dNorm)}</td>
                          <td className="p-2 text-right">{minutosParaHora(sFer, true)}</td>
                          <td className="p-2 text-right text-emerald-700">
                            {minutosParaHora(rFer)}
                          </td>
                          <td className="p-2 text-right text-indigo-700">
                            {pFer < 0 ? `-${minutosParaHora(-pFer)}` : minutosParaHora(pFer)}
                          </td>
                          <td className="p-2 text-right text-red-600">{minutosParaHora(dFer)}</td>
                          <td className="p-2 text-center font-sans text-[10px]">
                            <span className={assFunc ? 'text-emerald-700' : 'text-amber-700'}>
                              F: {assFunc ? 'OK' : 'Pend'}
                            </span>
                            {' • '}
                            <span className={assGer ? 'text-emerald-700' : 'text-amber-700'}>
                              G: {assGer ? 'OK' : 'Pend'}
                            </span>
                          </td>
                          <td className="p-2 font-sans text-[10px] text-slate-600">
                            {fechador} ({fechadoEm})
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  {/* Linha de Totais do Relatório */}
                  <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900 font-mono">
                    <tr>
                      <td className="p-2 font-sans">TOTAIS CONSOLIDADOS:</td>
                      <td className="p-2 text-right">
                        {minutosParaHora(totaisRelatorioCiclo.totSaldoNormal, true)}
                      </td>
                      <td className="p-2 text-right text-emerald-800">
                        {minutosParaHora(totaisRelatorioCiclo.totRepNormal)}
                      </td>
                      <td className="p-2 text-right text-indigo-800">
                        {minutosParaHora(totaisRelatorioCiclo.totPagNormal)}
                      </td>
                      <td className="p-2 text-right text-red-700">
                        {minutosParaHora(totaisRelatorioCiclo.totDescNormal)}
                      </td>
                      <td className="p-2 text-right">
                        {minutosParaHora(totaisRelatorioCiclo.totSaldoFer, true)}
                      </td>
                      <td className="p-2 text-right text-emerald-800">
                        {minutosParaHora(totaisRelatorioCiclo.totRepFer)}
                      </td>
                      <td className="p-2 text-right text-indigo-800">
                        {minutosParaHora(totaisRelatorioCiclo.totPagFer)}
                      </td>
                      <td className="p-2 text-right text-red-700">
                        {minutosParaHora(totaisRelatorioCiclo.totDescFer)}
                      </td>
                      <td
                        colSpan={2}
                        className="p-2 font-sans text-center text-[10px] text-slate-600"
                      >
                        {folhasEncerradas.length} colaboradores
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          <DialogFooter className="print:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalRelatorioCicloAberto(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal 'Gerar folhas do ciclo' (Requisito 2) */}
      <Dialog open={modalGerarCicloAberto} onOpenChange={setModalGerarCicloAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <CalendarRange className="w-4 h-4 text-amber-600" />
              <span>Gerar Folhas do Ciclo</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Gera automaticamente as folhas de ponto do ciclo (26 a 25) para os colaboradores
              elegíveis da loja selecionada (ou de todas as lojas),{' '}
              <strong>pulando quem já tem folha criada</strong>. Ideal para admitidos no meio do
              ciclo ou inicialização do período.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Loja Atuante
              </Label>
              <Select value={gerarCicloLojaId} onValueChange={setGerarCicloLojaId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as Lojas Ativas</SelectItem>
                  {lojas
                    .filter(
                      (l) => !UNIDADES_SEM_PONTO.includes((l.codigo || '').trim().toUpperCase()),
                    )
                    .map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.codigo} - {l.nome} ({l.local_tipo})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Competência (Mês Fechamento)
                </Label>
                <Select
                  value={String(gerarCicloMes)}
                  onValueChange={(val) => setGerarCicloMes(Number(val))}
                >
                  <SelectTrigger className="h-8 text-xs">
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
                <Label className="text-xs font-semibold text-slate-700 mb-1 block">Ano</Label>
                <Select
                  value={String(gerarCicloAno)}
                  onValueChange={(val) => setGerarCicloAno(Number(val))}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2025">2025</SelectItem>
                    <SelectItem value="2026">2026</SelectItem>
                    <SelectItem value="2027">2027</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] text-slate-600 space-y-1">
              <div className="font-semibold text-slate-700">Regras aplicadas na geração:</div>
              <div>• Grade completa do período 26 a 25 com feriados móveis/fixos calculados</div>
              <div>
                • Escala 5x2 (lojas de rua e shopping): só feriados vão a 100% — domingos são dias
                comuns
              </div>
              <div>• Escala 12/36 em loja de rua: domingos e feriados vão a 100%</div>
              <div>• Lojas L3, L4, L5 e L6: carga restrita a 8h; L01: 6h ou 8h</div>
              <div>• Cargos de liderança (gerentes) são excluídos (usam Controle de Folgas)</div>
              <div>• Folhas existentes são preservadas (não há duplicidade de registros)</div>
              <div>• Auditoria do lote e notificação ao RH gravadas automaticamente</div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={gerandoCiclo}
              onClick={() => setModalGerarCicloAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={gerandoCiclo}
              onClick={async () => {
                setGerandoCiclo(true)
                try {
                  const resultado = await gerarFolhasCiclo({
                    lojaId: gerarCicloLojaId === 'todas' ? undefined : gerarCicloLojaId,
                    competenciaAno: gerarCicloAno,
                    competenciaMes: gerarCicloMes,
                    usuarioId: user?.id || '',
                    usuarioNome: user?.name || user?.email || 'RH',
                  })

                  // Alinhar os filtros da tela para o mês gerado
                  setCompetenciaAno(gerarCicloAno)
                  setCompetenciaMes(gerarCicloMes)
                  if (gerarCicloLojaId !== 'todas') {
                    setLojaSelecionadaId(gerarCicloLojaId)
                  }

                  toast.success(
                    `Geração concluída! ${resultado.total_criadas} folha(s) criada(s), ${resultado.total_puladas} já existente(s) preservada(s).`,
                  )
                  setModalGerarCicloAberto(false)
                  await carregarFolhas()
                } catch (err: any) {
                  console.error('Erro ao gerar folhas do ciclo:', err)
                  toast.error(err.message || 'Erro ao gerar folhas do ciclo.')
                } finally {
                  setGerandoCiclo(false)
                }
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs flex items-center gap-1.5"
            >
              {gerandoCiclo ? (
                <>
                  <Clock className="w-3.5 h-3.5 animate-spin" />
                  <span>Gerando folhas...</span>
                </>
              ) : (
                <>
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Gerar Folhas Faltantes</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Verificação e Tratamento de Loja Atuante (Passo 1 e 2) */}
      <Dialog
        open={modalAlinhamentoAberto}
        onOpenChange={(aberto) => setModalAlinhamentoAberto(aberto)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <RefreshCw className="w-4 h-4 text-slate-700" />
              <span>Verificação de Lojas Atuantes em Folhas em Preenchimento</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Compara a loja atuante atual do cadastro de colaboradores ativos com a loja das folhas
              AINDA EM status &apos;Em preenchimento&apos;. Folhas já conferidas, aguardando
              assinaturas ou encerradas não são tocadas.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2 text-xs space-y-3">
            {divergenciasEncontradas.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded text-slate-700 text-center">
                <p className="font-semibold text-slate-800">Tudo em conformidade!</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Nenhuma divergência encontrada entre os colaboradores ativos e as folhas em
                  preenchimento.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900 text-xs">
                  Foram encontradas <strong>{divergenciasEncontradas.length}</strong>{' '}
                  divergência(s). Ao confirmar o alinhamento, as folhas serão atualizadas para a
                  loja atuante atual com auditoria gravada.
                </div>

                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100">
                  {divergenciasEncontradas.map((div, idx) => (
                    <div key={idx} className="p-2.5 text-xs flex flex-col gap-0.5">
                      <div className="font-semibold text-slate-900 flex justify-between">
                        <span>{div.colaboradorNome}</span>
                        <span className="text-slate-500 font-normal">Ciclo {div.competencia}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-1">
                        <span>
                          Loja na folha: <strong>{div.lojaAnteriorNome}</strong>
                        </span>
                        <span>→</span>
                        <span>
                          Loja atual no cadastro:{' '}
                          <strong className="text-emerald-700">{div.lojaNovaNome}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalAlinhamentoAberto(false)}
              className="text-xs"
            >
              Fechar
            </Button>
            {divergenciasEncontradas.length > 0 && (
              <Button
                size="sm"
                disabled={alinhandoLoja}
                onClick={async () => {
                  setAlinhandoLoja(true)
                  try {
                    let corrigidos = 0
                    for (const div of divergenciasEncontradas) {
                      const res = await alinharFolhasEmPreenchimentoColaborador({
                        colaboradorId: div.colaboradorId,
                        novaLojaId: div.lojaNovaId,
                        motivoAcao: 'Alinhamento em lote pelo painel RH',
                        usuarioId: user?.id,
                      })
                      corrigidos += res.totalAlinhadas
                    }
                    toast.success(
                      `${corrigidos} folha(s) alinhada(s) à nova loja com auditoria gravada!`,
                    )
                    setModalAlinhamentoAberto(false)
                    carregarFolhas()
                  } catch (err: any) {
                    toast.error(err.message || 'Erro ao alinhar folhas.')
                  } finally {
                    setAlinhandoLoja(false)
                  }
                }}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
              >
                {alinhandoLoja ? 'Alinhando...' : 'Alinhar Folhas à Loja Atual'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Exclusão do Administrador (Item 2) */}
      <Dialog
        open={Boolean(folhaExcluindoAdmin)}
        onOpenChange={(aberto) => {
          if (!aberto) setFolhaExcluindoAdmin(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-red-700 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4 text-red-600" />
              <span>Poder de Administrador: Excluir Folha</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Esta ação removerá permanentemente a folha e seus lançamentos, mesmo se já estiver
              Fechada/Encerrada, registrando auditoria.
            </DialogDescription>
          </DialogHeader>

          {folhaExcluindoAdmin && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-900 space-y-1">
                <div>
                  Folha: <strong>{folhaExcluindoAdmin.titulo}</strong>
                </div>
                <div>
                  Colaborador:{' '}
                  <strong>{folhaExcluindoAdmin.expand?.colaborador_id?.nome_completo}</strong>
                </div>
                <div>
                  Status atual: <strong>{folhaExcluindoAdmin.status}</strong>
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Motivo / Justificativa da Exclusão *
                </Label>
                <Input
                  placeholder="Informe o motivo da exclusão desta folha..."
                  value={justificativaExclusao}
                  onChange={(e) => setJustificativaExclusao(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFolhaExcluindoAdmin(null)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindoAdmin || !justificativaExclusao.trim()}
              onClick={async () => {
                if (!folhaExcluindoAdmin) return
                setExcluindoAdmin(true)
                try {
                  await excluirFolhaPontoComAuditoria({
                    folhaId: folhaExcluindoAdmin.id,
                    usuarioId: user?.id || '',
                    usuarioNome: user?.name || user?.email || 'Administrador',
                    justificativa: justificativaExclusao.trim(),
                  })
                  toast.success('Folha excluída pelo Administrador com auditoria gravada.')
                  setFolhaExcluindoAdmin(null)
                  carregarFolhas()
                } catch (err: any) {
                  toast.error(err.message || 'Erro ao excluir folha.')
                } finally {
                  setExcluindoAdmin(false)
                }
              }}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {excluindoAdmin ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* RECALCULO EM LOTE 5x2 (v0.0.1010): confirmação → progresso → resumo */}
      <Dialog
        open={modalRecalculo5x2Aberto}
        onOpenChange={(aberto) => {
          if (!recalculando5x2) setModalRecalculo5x2Aberto(aberto)
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-violet-700" />
              <span>Recalcular tudo (escala 5x2)</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Recalcula TODAS as folhas da escala 5x2 (qualquer competência, inclusive fechadas) a
              partir das batidas já gravadas — nada de digitação é alterado. Dias a partir de
              14/12/2026 usam a prevista nova (08:24 na 8h / 07:12 na 6h, almoço mínimo de 1h); dias
              anteriores mantêm a régua antiga (08:00, sábado 04:00, lanche 15–30min). Aplica o
              limite de 2h extras, preserva tipos de dia, observações e marcações de auditoria e não
              muda o status Fechada das folhas.
            </DialogDescription>
          </DialogHeader>

          {!resumoRecalculo5x2 ? (
            <>
              <div className="py-2 text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded p-3">
                Esta ação grava os campos derivados (prevista, trabalhadas, crédito, débito, saldo
                do dia e Banco de Horas) de todas as folhas 5x2 de uma vez. Não pode ser desfeita
                automaticamente. Confirma a execução?
              </div>
              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={recalculando5x2}
                  onClick={() => setModalRecalculo5x2Aberto(false)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  disabled={recalculando5x2}
                  onClick={async () => {
                    setRecalculando5x2(true)
                    setProgressoRecalculo5x2({
                      processadas: 0,
                      total: 0,
                      atual: 'Carregando folhas...',
                    })
                    try {
                      const res = await recalcularFolhas5x2EmLote({
                        aoProgresso: (processadas, total, atual) =>
                          setProgressoRecalculo5x2({ processadas, total, atual }),
                      })
                      setResumoRecalculo5x2(res)
                      toast.success(
                        `Recálculo concluído: ${res.folhasRecalculadas} folha(s) recalculada(s), ${res.diasAlterados} dia(s) alterado(s).`,
                      )
                      carregarFolhas()
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao recalcular as folhas 5x2.')
                      setModalRecalculo5x2Aberto(false)
                    } finally {
                      setRecalculando5x2(false)
                    }
                  }}
                  className="bg-violet-700 hover:bg-violet-800 text-white text-xs"
                >
                  {recalculando5x2 ? 'Recalculando...' : 'Confirmar recálculo'}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <div className="py-2 text-xs space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded text-center">
                    <div className="text-lg font-bold text-slate-900">
                      {resumoRecalculo5x2.folhasRecalculadas}
                    </div>
                    <div className="text-[11px] text-slate-500">folha(s) recalculada(s)</div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded text-center">
                    <div className="text-lg font-bold text-slate-900">
                      {resumoRecalculo5x2.diasAlterados}
                    </div>
                    <div className="text-[11px] text-slate-500">dia(s) alterado(s)</div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500">
                  {resumoRecalculo5x2.folhasSemMudanca} folha(s) já estavam na régua correta
                  (nenhuma alteração).
                  {resumoRecalculo5x2.folhasComErro.length > 0
                    ? ` ${resumoRecalculo5x2.folhasComErro.length} folha(s) com erro — ver o console.`
                    : ''}
                </div>
                {resumoRecalculo5x2.folhasComErro.length > 0 && (
                  <div className="max-h-40 overflow-y-auto border border-red-200 rounded divide-y divide-red-100">
                    {resumoRecalculo5x2.folhasComErro.map((f, idx) => (
                      <div key={idx} className="p-2 text-[11px] text-red-800">
                        <span className="font-semibold">{f.colaborador}</span>
                        {f.loja ? ` · ${f.loja}` : ''} {f.competencia ? `· ${f.competencia}` : ''}:{' '}
                        {f.erro}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <DialogFooter className="gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setModalRecalculo5x2Aberto(false)
                    setResumoRecalculo5x2(null)
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
                >
                  Fechar
                </Button>
              </DialogFooter>
            </>
          )}

          {recalculando5x2 && progressoRecalculo5x2.total > 0 && (
            <div className="pb-2 text-xs text-slate-600">
              <div className="flex justify-between mb-1">
                <span>
                  {progressoRecalculo5x2.atual
                    ? `Recalculando: ${progressoRecalculo5x2.atual}`
                    : 'Processando...'}
                </span>
                <span>
                  {progressoRecalculo5x2.processadas}/{progressoRecalculo5x2.total}
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded overflow-hidden">
                <div
                  className="h-full bg-violet-600 transition-all"
                  style={{
                    width: `${Math.round((progressoRecalculo5x2.processadas / Math.max(1, progressoRecalculo5x2.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
