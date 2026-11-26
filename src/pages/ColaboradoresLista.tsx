import React, { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Users,
  Plus,
  Search,
  Eye,
  EyeOff,
  UserCheck,
  FileSpreadsheet,
  AlertCircle,
  Briefcase,
  Clock,
  AlertTriangle,
  Calendar,
  Share2,
  Copy,
  Check,
  CheckCircle,
  XCircle,
  UserPlus,
  Building,
  Store,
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
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import type {
  Cargo,
  Colaborador,
  Loja,
  ContratoTrabalho,
  ItemAuxiliarRH,
  ColaboradorMovimentacao,
} from '@/types'
import {
  createColaborador,
  createContrato,
  listCargos,
  listColaboradores,
  listPreCadastrosPendentes,
  listSituacoesColaborador,
  listAllContratosAtivos,
  derivarStatusColaborador,
  getLojaTokenAdmissao,
  setLojaTokenAdmissao,
  aprovarPreCadastro,
  rejeitarPreCadastro,
  reativarColaborador,
  obterAfastamentoAberto,
  type AfastamentoAbertoInfo,
} from '@/services/rh'
import {
  obterCamposIncompletos,
  buscarIdsColaboradoresEmFerias,
  buscarIdsColaboradoresDeFolga,
  calcularIndicadoresColaboradores,
} from '@/services/indicadoresRH'
import {
  capitalizarNome,
  capitalizarCargo,
  limparCpf,
  formatarCpf,
  validarCpf,
  limparCep,
  formatarCep,
  formatarTelefone,
} from '@/lib/capitalizacao'
import {
  formatarDataBR,
  toInputDate,
  paraDataInput,
  formatarPrimeiroESegundoNome,
  getNomeCurtoLoja,
} from '@/lib/formatters'
import { calcularStatusContrato, type StatusExperienciaCalculado } from '@/lib/contratos'

export const ColaboradoresLista: React.FC = () => {
  const {
    lojaAtiva,
    canAccessAllStores,
    lojasAutorizadas,
    hasAccessRH,
    canViewSensibleRHData,
    can,
    isAdmin,
  } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [preCadastrosPendentes, setPreCadastrosPendentes] = useState<Colaborador[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [situacoesDisponiveis, setSituacoesDisponiveis] = useState<ItemAuxiliarRH[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [contratosMap, setContratosMap] = useState<Map<string, ContratoTrabalho>>(new Map())
  const [afastamentosMap, setAfastamentosMap] = useState<Map<string, AfastamentoAbertoInfo>>(
    new Map(),
  )
  const [loading, setLoading] = useState(true)

  // Filtros persistidos (localStorage com fallback em sessionStorage)
  const FILTROS_STORAGE_KEY = 'mec_rh_colaboradores_filtros'
  const filtrosIniciaisSalvos = useMemo(() => {
    try {
      const salvo =
        localStorage.getItem(FILTROS_STORAGE_KEY) || sessionStorage.getItem(FILTROS_STORAGE_KEY)
      if (salvo) return JSON.parse(salvo)
    } catch {
      /* ignore */
    }
    return null
  }, [])

  const [filtroLojaRegistro, setFiltroLojaRegistro] = useState<string>(() => {
    const salvo = filtrosIniciaisSalvos?.lojaRegistro
    if (!canAccessAllStores && (!salvo || salvo === 'all')) {
      return lojaAtiva?.id || 'all'
    }
    return salvo || (canAccessAllStores ? 'all' : lojaAtiva?.id || 'all')
  })
  const [filtroLojaAtuante, setFiltroLojaAtuante] = useState<string>(() => {
    const salvo = filtrosIniciaisSalvos?.lojaAtuante
    if (!canAccessAllStores && (!salvo || salvo === 'all')) {
      return lojaAtiva?.id || 'all'
    }
    return salvo || (canAccessAllStores ? 'all' : lojaAtiva?.id || 'all')
  })
  const [filtroSituacao, setFiltroSituacao] = useState<string>(
    filtrosIniciaisSalvos?.situacao || 'all',
  )
  const [filtroCargo, setFiltroCargo] = useState<string>(filtrosIniciaisSalvos?.cargo || 'all')
  const [filtroMesNascimento, setFiltroMesNascimento] = useState<string>(
    filtrosIniciaisSalvos?.mesNascimento || 'all',
  )
  const [filtroVinculo, setFiltroVinculo] = useState<string>(
    filtrosIniciaisSalvos?.vinculo || 'all',
  )
  const [filtroBusca, setFiltroBusca] = useState<string>(filtrosIniciaisSalvos?.busca || '')
  const [exibirDadosSensiveis, setExibirDadosSensiveis] = useState<boolean>(false)

  // Salva no localStorage e sessionStorage sempre que qualquer filtro mudar
  useEffect(() => {
    try {
      const payload = JSON.stringify({
        lojaRegistro: filtroLojaRegistro,
        lojaAtuante: filtroLojaAtuante,
        situacao: filtroSituacao,
        cargo: filtroCargo,
        vinculo: filtroVinculo,
        busca: filtroBusca,
        mesNascimento: filtroMesNascimento,
      })
      localStorage.setItem(FILTROS_STORAGE_KEY, payload)
      sessionStorage.setItem(FILTROS_STORAGE_KEY, payload)
    } catch {
      /* ignore */
    }
  }, [
    filtroLojaRegistro,
    filtroLojaAtuante,
    filtroSituacao,
    filtroCargo,
    filtroMesNascimento,
    filtroVinculo,
    filtroBusca,
  ])

  const [filtroApenasIncompletos, setFiltroApenasIncompletos] = useState<boolean>(false)
  const [idsFeriasHoje, setIdsFeriasHoje] = useState<Set<string>>(new Set())
  const [idsFolgaHoje, setIdsFolgaHoje] = useState<Set<string>>(new Set())

  // Se usuário não tiver acesso a todas as lojas e o filtro for 'all', forçar lojaAtiva
  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva) {
      if (filtroLojaRegistro === 'all') setFiltroLojaRegistro(lojaAtiva.id)
      if (filtroLojaAtuante === 'all') setFiltroLojaAtuante(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, filtroLojaRegistro, filtroLojaAtuante])

  const handleLimparFiltros = () => {
    const padraoLoja = canAccessAllStores ? 'all' : lojaAtiva?.id || 'all'
    setFiltroLojaRegistro(padraoLoja)
    setFiltroLojaAtuante(padraoLoja)
    setFiltroSituacao('all')
    setFiltroCargo('all')
    setFiltroMesNascimento('all')
    setFiltroVinculo('all')
    setFiltroApenasIncompletos(false)
    setFiltroBusca('')
    try {
      localStorage.removeItem(FILTROS_STORAGE_KEY)
      sessionStorage.removeItem(FILTROS_STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }

  const temFiltroAtivo =
    filtroLojaRegistro !== 'all' ||
    filtroLojaAtuante !== 'all' ||
    filtroSituacao !== 'all' ||
    filtroCargo !== 'all' ||
    filtroMesNascimento !== 'all' ||
    filtroVinculo !== 'all' ||
    filtroApenasIncompletos ||
    filtroBusca.trim() !== ''

  // Alerta Modal de Término de Experiência (Requisito 11)
  const [alertaContratosAberto, setAlertaContratosAberto] = useState(false)
  const [contratosEmAlerta, setContratosEmAlerta] = useState<
    Array<{
      colaboradorId: string
      colaboradorNome: string
      lojaNome: string
      diasRestantes: number
      dataTermino: string
    }>
  >([])

  // Modal Novo Colaborador (Requisito 10)
  const [modalNovoAberto, setModalNovoAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const [searchParams, setSearchParams] = useSearchParams()

  // Aba Ativa: 'colaboradores' ou 'pendentes'
  const [abaAtiva, setAbaAtiva] = useState<'colaboradores' | 'pendentes'>(() => {
    return searchParams.get('aba') === 'pendentes' ? 'pendentes' : 'colaboradores'
  })

  // Modal Link de Admissão / WhatsApp
  const [modalLinkAberto, setModalLinkAberto] = useState(false)
  const [lojaSelecionadaLink, setLojaSelecionadaLink] = useState<string>('')
  const [tokenLojaAtual, setTokenLojaAtual] = useState<string>('')
  const [carregandoToken, setCarregandoToken] = useState(false)
  const [copiado, setCopiado] = useState(false)

  // Modal de Detalhe / Aprovação do Pré-Cadastro
  const [preCadastroSelecionado, setPreCadastroSelecionado] = useState<Colaborador | null>(null)
  const [modalAprovarAberto, setModalAprovarAberto] = useState(false)
  const [modalRejeitarAberto, setModalRejeitarAberto] = useState(false)
  const [modalVisualizarAberto, setModalVisualizarAberto] = useState(false)
  const [motivoRejeicao, setMotivoRejeicao] = useState('')
  const [processandoAcao, setProcessandoAcao] = useState(false)
  const [reativandoId, setReativandoId] = useState<string | null>(null)

  // Dados para aprovação de admissão
  const [dadosAprovacao, setDadosAprovacao] = useState<{
    data_admissao: string
    loja_atuante_id: string
    loja_registro_id: string
    cargo_id: string
    cargo_confianca?: boolean
    contrato_experiencia: boolean
    primeira_prorrogacao: string
    segunda_prorrogacao: string
    observacoes: string
  }>({
    data_admissao: new Date().toISOString().split('T')[0],
    loja_atuante_id: '',
    loja_registro_id: '',
    cargo_id: '',
    cargo_confianca: false,
    contrato_experiencia: true,
    primeira_prorrogacao: '',
    segunda_prorrogacao: '',
    observacoes: '',
  })

  // Sincronizar aba ativa quando o searchParams mudar (ex: navegação pela notificação / popstate)
  useEffect(() => {
    const abaParam = searchParams.get('aba')
    if (abaParam === 'pendentes') {
      setAbaAtiva('pendentes')
    } else if (abaParam === 'colaboradores') {
      setAbaAtiva('colaboradores')
    }
  }, [searchParams])

  const alternarAba = (novaAba: 'colaboradores' | 'pendentes') => {
    setAbaAtiva(novaAba)
    const novosParams = new URLSearchParams(searchParams)
    if (novaAba === 'pendentes') {
      novosParams.set('aba', 'pendentes')
    } else {
      novosParams.delete('aba')
    }
    setSearchParams(novosParams, { replace: true })
  }

  // Carregar token quando muda loja no modal de link
  useEffect(() => {
    if (lojaSelecionadaLink) {
      setCarregandoToken(true)
      getLojaTokenAdmissao(lojaSelecionadaLink)
        .then((tok) => setTokenLojaAtual(tok))
        .catch(() => setTokenLojaAtual(lojaSelecionadaLink))
        .finally(() => setCarregandoToken(false))
    }
  }, [lojaSelecionadaLink])

  // Colaboradores que não são pré-cadastros pendentes (quadro regular)
  const colaboradoresQuadro = useMemo(() => {
    return colaboradores.filter((c) => c.situacao !== 'Pré-cadastro pendente de aprovação')
  }, [colaboradores])

  // Conjunto de CPFs que aparecem mais de uma vez entre os pré-cadastros pendentes
  const cpfsDuplicadosPendentes = useMemo(() => {
    const contagem = new Map<string, number>()
    for (const p of preCadastrosPendentes) {
      const cpfL = limparCpf(p.cpf)
      if (cpfL.length >= 11) {
        contagem.set(cpfL, (contagem.get(cpfL) || 0) + 1)
      }
    }
    const duplicados = new Set<string>()
    for (const [cpfL, qtd] of contagem.entries()) {
      if (qtd > 1) duplicados.add(cpfL)
    }
    return duplicados
  }, [preCadastrosPendentes])

  // Form State Novo Colaborador
  const initialFormData: Partial<Colaborador> = {
    nome_completo: '',
    situacao: 'Ativo',
    cargo_id: '',
    cargo_confianca: false,
    loja_atuante_id: '',
    loja_registro_id: '',
    data_admissao: '',
    data_nascimento: '',
    cpf: '',
    rg: '',
    ctps: '',
    pis: '',
    celular: '',
    email: '',
    endereco: '',
    complemento: '',
    bairro: '',
    cidade: '',
    cep: '',
    estado_civil: 'Solteiro(a)',
    possui_filhos: false,
    qtd_filhos: 0,
    contato_emergencia: '',
    telefone_emergencia: '',
    nome_mae: '',
  }

  // Estado de busca de CEP no modal novo
  const [buscandoCepNovo, setBuscandoCepNovo] = useState(false)
  const [camposEditadosManualmenteNovo, setCamposEditadosManualmenteNovo] = useState<
    Record<string, boolean>
  >({})

  const handleBuscarCepNovo = async (cepParaBuscar: string) => {
    const limpo = limparCep(cepParaBuscar)
    if (limpo.length !== 8) return

    try {
      setBuscandoCepNovo(true)
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`)
      const data = await res.json()

      if (!data.erro) {
        setFormData((prev) => ({
          ...prev,
          endereco: camposEditadosManualmenteNovo.endereco
            ? prev.endereco
            : data.logradouro
              ? capitalizarNome(data.logradouro)
              : prev.endereco,
          bairro: camposEditadosManualmenteNovo.bairro
            ? prev.bairro
            : data.bairro
              ? capitalizarNome(data.bairro)
              : prev.bairro,
          cidade: camposEditadosManualmenteNovo.cidade
            ? prev.cidade
            : data.localidade
              ? capitalizarNome(data.localidade)
              : prev.cidade,
        }))
        toast({
          title: 'Endereço encontrado!',
          description: `${data.logradouro || ''}, ${data.bairro || ''} - ${data.localidade || ''}`,
        })
      } else {
        toast({
          title: 'CEP não localizado',
          description: 'Verifique o número digitado ou preencha o endereço manualmente.',
        })
      }
    } catch (e) {
      console.warn('Erro ao consultar ViaCEP:', e)
      toast({
        title: 'Não foi possível consultar o CEP',
        description: 'Você pode preencher o endereço manualmente.',
      })
    } finally {
      setBuscandoCepNovo(false)
    }
  }

  // Contrato inicial no cadastro do novo colaborador
  const [isExperienciaNovo, setIsExperienciaNovo] = useState<boolean>(true)
  const [contratoInicialData, setContratoInicialData] = useState({
    data_inicio: '',
    primeira_prorrogacao: '',
    segunda_prorrogacao: '',
    situacao: 'Ativo',
    observacoes: '',
  })

  const [formData, setFormData] = useState<Partial<Colaborador>>(initialFormData)

  const carregarDados = async () => {
    try {
      setLoading(true)
      const situacaoParaBusca = filtroSituacao === 'Afastado' ? 'all' : filtroSituacao

      const [
        colabs,
        listaPendentes,
        listaCargos,
        listaLojas,
        listaSits,
        todosContratos,
        feriasSet,
        folgaSet,
        todasMovsAfastamento,
      ] = await Promise.all([
        listColaboradores({
          lojaRegistroId: filtroLojaRegistro,
          lojaAtuanteId: filtroLojaAtuante,
          situacao: situacaoParaBusca,
          cargoId: filtroCargo,
          busca: filtroBusca,
        }),
        listPreCadastrosPendentes(),
        listCargos(false), // todos os cargos para histórico/filtro
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listSituacoesColaborador(false),
        listAllContratosAtivos().catch(() => [] as ContratoTrabalho[]),
        buscarIdsColaboradoresEmFerias(),
        buscarIdsColaboradoresDeFolga(),
        pb
          .collection('colaborador_movimentacoes')
          .getFullList<ColaboradorMovimentacao>({
            filter: `(tipo = 'Afastamento' || tipo = 'Retorno de afastamento') && (excluido_em = '' || excluido_em = null)`,
            sort: 'data_vigencia,created',
          })
          .catch(() => [] as ColaboradorMovimentacao[]),
      ])

      setIdsFeriasHoje(feriasSet)
      setIdsFolgaHoje(folgaSet)

      // Mapear movimentações de afastamento por colaborador e derivar afastamento aberto
      const movsPorColab = new Map<string, ColaboradorMovimentacao[]>()
      for (const mv of todasMovsAfastamento) {
        if (!mv.colaborador_id) continue
        const lista = movsPorColab.get(mv.colaborador_id) || []
        lista.push(mv)
        movsPorColab.set(mv.colaborador_id, lista)
      }

      const afastMap = new Map<string, AfastamentoAbertoInfo>()
      for (const [colabId, lista] of movsPorColab.entries()) {
        const info = obterAfastamentoAberto(lista)
        if (info.aberto) {
          afastMap.set(colabId, info)
        }
      }
      setAfastamentosMap(afastMap)

      // Se filtroSituacao === 'Afastado', filtrar localmente quem tem afastamento aberto
      let colabsFinais =
        filtroSituacao === 'Afastado' ? colabs.filter((c) => afastMap.has(c.id)) : colabs

      // Mês de nascimento: filtro independente da situação — combina com Buscar,
      // Situação e Cargo, que continuam com a responsabilidade de restringir status.
      if (filtroMesNascimento !== 'all') {
        const mesAlvo = Number(filtroMesNascimento)
        colabsFinais = colabsFinais.filter((c) => {
          const data = String((c as any).data_nascimento || '')
          const partes = data.split('-')
          if (partes.length < 2) return false
          return Number(partes[1]) === mesAlvo
        })
      }

      // Mapear o contrato mais recente por colaborador
      const cMap = new Map<string, ContratoTrabalho>()
      for (const ct of todosContratos) {
        if (!cMap.has(ct.colaborador_id)) {
          cMap.set(ct.colaborador_id, ct)
        }
      }

      setColaboradores(colabsFinais)
      setPreCadastrosPendentes(listaPendentes)
      setCargos(listaCargos)
      setLojas(listaLojas)
      setSituacoesDisponiveis(listaSits)
      setContratosMap(cMap)

      // Requisito 11: Checar alertas de término (<= 10 dias da 2ª prorrogação/término)
      // Não alertar para inativos/rescindidos ou já convertidos em efetivos
      const alertas: Array<{
        colaboradorId: string
        colaboradorNome: string
        lojaNome: string
        diasRestantes: number
        dataTermino: string
      }> = []

      for (const colab of colabs) {
        const c = cMap.get(colab.id)
        const unificado = derivarStatusColaborador(colab, c)
        if (unificado.isInativo) continue
        if (!c) continue
        const status = calcularStatusContrato(c, colab)
        if (status.emAlertaTermino && status.proximoTerminoEmDias !== undefined) {
          const ljNome =
            colab.expand?.loja_atuante_id?.codigo || colab.expand?.loja_atuante_id?.nome || 'Loja'
          alertas.push({
            colaboradorId: colab.id,
            colaboradorNome: colab.nome_completo,
            lojaNome: ljNome,
            diasRestantes: status.proximoTerminoEmDias,
            dataTermino: status.dataAlvo || c.segunda_prorrogacao || '',
          })
        }
      }

      setContratosEmAlerta(alertas)

      // Exibir pop-up uma única vez por sessão (sessionStorage)
      const jaViuAlertaSessao = sessionStorage.getItem('mec_rh_alerta_experiencia_visto')
      if (alertas.length > 0 && !jaViuAlertaSessao) {
        setAlertaContratosAberto(true)
        sessionStorage.setItem('mec_rh_alerta_experiencia_visto', 'true')
      }
    } catch (err) {
      console.error('Erro ao carregar colaboradores:', err)
      toast({
        title: 'Erro ao carregar lista',
        description: 'Não foi possível carregar os colaboradores.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [
    filtroLojaRegistro,
    filtroLojaAtuante,
    filtroSituacao,
    filtroCargo,
    filtroMesNascimento,
    filtroBusca,
  ])

  // Indicadores consolidados do topo
  const indicadores = useMemo(() => {
    return calcularIndicadoresColaboradores(
      colaboradoresQuadro,
      contratosMap,
      idsFeriasHoje,
      idsFolgaHoje,
    )
  }, [colaboradoresQuadro, contratosMap, idsFeriasHoje, idsFolgaHoje])

  type ColunaColaborador =
    | 'nome'
    | 'cargo'
    | 'cargo_confianca'
    | 'loja_atuante'
    | 'loja_registro'
    | 'admissao'
    | 'vinculo'
    | 'dias_restantes'
    | 'situacao'
  const [ordColaborador, setOrdColaborador] = useState<EstadoOrdenacao<ColunaColaborador> | null>({
    campo: 'nome',
    direcao: 'asc',
  })

  // Filtragem local por Tipo de Vínculo (Experiência ou Efetivo) e Cadastros Incompletos
  const colaboradoresFiltrados = useMemo(() => {
    let lista = colaboradoresQuadro

    if (filtroVinculo !== 'all') {
      lista = lista.filter((c) => {
        const ct = contratosMap.get(c.id)
        const st = calcularStatusContrato(ct, c)
        return st.tipoVinculo === filtroVinculo
      })
    }

    if (filtroApenasIncompletos) {
      lista = lista.filter((c) => {
        const ct = contratosMap.get(c.id)
        const stUnif = derivarStatusColaborador(c, ct)
        const isAtivo = stUnif.situacao === 'Ativo' && !stUnif.isInativo
        if (!isAtivo) return false
        const faltantes = obterCamposIncompletos(c)
        return faltantes.length > 0
      })
    }

    return ordenarLista(lista, ordColaborador, (c, campo) => {
      const ct = contratosMap.get(c.id)
      const st = calcularStatusContrato(ct, c)
      const stUnif = derivarStatusColaborador(c, ct)

      switch (campo) {
        case 'nome':
          return c.nome_completo || ''
        case 'cargo':
          return c.expand?.cargo_id?.nome || ''
        case 'cargo_confianca':
          return c.cargo_confianca ? 'Sim' : 'Não'
        case 'loja_atuante':
          return c.expand?.loja_atuante_id?.codigo || ''
        case 'loja_registro':
          return c.expand?.loja_registro_id?.codigo || ''
        case 'admissao':
          return c.data_admissao || ''
        case 'vinculo':
          return st.tipoVinculo || ''
        case 'dias_restantes':
          return st.diasRestantes ?? -9999
        case 'situacao':
          return stUnif.situacao || c.situacao || ''
        default:
          return ''
      }
    })
  }, [colaboradoresQuadro, contratosMap, filtroVinculo, filtroApenasIncompletos, ordColaborador])

  // URL gerada para o link de admissão com origin atual
  const linkAdmissaoCompleto = useMemo(() => {
    const origin = window.location.origin
    if (tokenLojaAtual) {
      return `${origin}/admissao/${tokenLojaAtual}`
    }
    return `${origin}/admissao`
  }, [tokenLojaAtual])

  const lojaSelecionadaObj = useMemo(() => {
    return lojas.find((l) => l.id === lojaSelecionadaLink)
  }, [lojas, lojaSelecionadaLink])

  const textoWhatsApp = useMemo(() => {
    const nomeLoja = lojaSelecionadaObj
      ? `${lojaSelecionadaObj.codigo} - ${lojaSelecionadaObj.nome}`
      : 'Grupo MeC'
    return encodeURIComponent(
      `Olá! Segue o link para preenchimento dos seus dados admissionais do Grupo MeC (${nomeLoja}):\n\n${linkAdmissaoCompleto}\n\nPor favor, preencha com atenção para darmos início ao seu contrato de trabalho!`,
    )
  }, [lojaSelecionadaObj, linkAdmissaoCompleto])

  const handleCopiarLink = async () => {
    try {
      await navigator.clipboard.writeText(linkAdmissaoCompleto)
      setCopiado(true)
      toast({
        title: 'Link copiado!',
        description: 'O link de admissão foi copiado para a área de transferência.',
      })
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      toast({
        title: 'Erro ao copiar',
        description: 'Selecione e copie o link manualmente.',
        variant: 'destructive',
      })
    }
  }

  const handleAbrirAprovacao = (colab: Colaborador) => {
    setPreCadastroSelecionado(colab)
    setDadosAprovacao({
      data_admissao: new Date().toISOString().split('T')[0],
      loja_atuante_id: colab.loja_atuante_id || colab.expand?.loja_atuante_id?.id || '',
      loja_registro_id:
        colab.loja_registro_id || colab.expand?.loja_registro_id?.id || colab.loja_atuante_id || '',
      cargo_id: colab.cargo_id || colab.expand?.cargo_id?.id || '',
      cargo_confianca: colab.cargo_confianca ?? false,
      contrato_experiencia: true,
      primeira_prorrogacao: '',
      segunda_prorrogacao: '',
      observacoes: 'Aprovado via formulário de admissão',
    })
    setModalAprovarAberto(true)
  }

  const handleConfirmarAprovacao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!preCadastroSelecionado) return

    if (!dadosAprovacao.data_admissao) {
      toast({
        title: 'Data de admissão obrigatória',
        description: 'Informe a data de início/admissão do colaborador.',
        variant: 'destructive',
      })
      return
    }

    try {
      setProcessandoAcao(true)
      await aprovarPreCadastro(preCadastroSelecionado.id, dadosAprovacao)
      toast({
        title: 'Colaborador aprovado com sucesso!',
        description: `${preCadastroSelecionado.nome_completo} agora está ativo e integrado ao quadro de colaboradores.`,
      })
      setModalAprovarAberto(false)
      setPreCadastroSelecionado(null)
      carregarDados()
    } catch (err: any) {
      console.error('Erro ao aprovar pré-cadastro:', err)
      toast({
        title: 'Erro ao aprovar',
        description: err?.message || 'Não foi possível aprovar o pré-cadastro.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoAcao(false)
    }
  }

  const handleAbrirRejeicao = (colab: Colaborador) => {
    setPreCadastroSelecionado(colab)
    setMotivoRejeicao('')
    setModalRejeitarAberto(true)
  }

  const handleConfirmarRejeicao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!preCadastroSelecionado) return

    if (!motivoRejeicao.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description: 'Informe o motivo da rejeição do pré-cadastro.',
        variant: 'destructive',
      })
      return
    }

    try {
      setProcessandoAcao(true)
      await rejeitarPreCadastro(preCadastroSelecionado.id, motivoRejeicao.trim())
      toast({
        title: 'Pré-cadastro rejeitado',
        description: `O cadastro de ${preCadastroSelecionado.nome_completo} foi finalizado como inativo.`,
      })
      setModalRejeitarAberto(false)
      setPreCadastroSelecionado(null)
      carregarDados()
    } catch (err: any) {
      console.error('Erro ao rejeitar pré-cadastro:', err)
      toast({
        title: 'Erro ao rejeitar',
        description: err?.message || 'Não foi possível registrar a rejeição.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoAcao(false)
    }
  }

  const handleSalvarNovo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome_completo?.trim()) {
      toast({
        title: 'Campo obrigatório',
        description: 'Informe o nome completo do colaborador.',
        variant: 'destructive',
      })
      return
    }

    // Validação de CPF caso informado: não pode ser incompleto nem inválido
    const cpfLimpo = limparCpf(formData.cpf)
    if (cpfLimpo) {
      if (cpfLimpo.length !== 11 || !validarCpf(cpfLimpo)) {
        toast({
          title: 'CPF incompleto ou inválido',
          description: 'O CPF precisa ter 11 dígitos válidos (ou ser deixado em branco).',
          variant: 'destructive',
        })
        return
      }
      // Checar duplicidade na lista carregada
      const colabDuplicado = colaboradores.find((c) => {
        const cLimpo = limparCpf(c.cpf)
        return cLimpo.length === 11 && cLimpo === cpfLimpo
      })
      if (colabDuplicado) {
        toast({
          title: 'CPF já cadastrado',
          description: `Este CPF já pertence ao colaborador ${colabDuplicado.nome_completo}.`,
          variant: 'destructive',
        })
        return
      }
    }

    try {
      setSalvando(true)
      // 1. Criar o Colaborador
      const novoColab = await createColaborador({
        ...formData,
        nome_completo: formData.nome_completo.trim(),
        cpf: cpfLimpo ? formatarCpf(cpfLimpo) : '',
        cep: formData.cep?.trim() || '',
        contato_emergencia: String(formData.contato_emergencia || '').trim(),
        telefone_emergencia: String(formData.telefone_emergencia || '').trim(),
      })

      // 2. Se informou data de início de contrato, criar o contrato de trabalho inicial (Requisito 10)
      if (contratoInicialData.data_inicio) {
        await createContrato({
          colaborador_id: novoColab.id,
          data_inicio: contratoInicialData.data_inicio,
          contrato_experiencia: isExperienciaNovo,
          primeira_prorrogacao: isExperienciaNovo
            ? contratoInicialData.primeira_prorrogacao || undefined
            : undefined,
          segunda_prorrogacao: isExperienciaNovo
            ? contratoInicialData.segunda_prorrogacao || undefined
            : undefined,
          situacao: contratoInicialData.situacao || 'Ativo',
          observacoes: contratoInicialData.observacoes || 'Contrato inicial de admissão',
        })
      }

      toast({
        title: 'Colaborador cadastrado',
        description: `${formData.nome_completo} foi adicionado com sucesso.`,
      })
      setModalNovoAberto(false)
      setFormData(initialFormData)
      setContratoInicialData({
        data_inicio: '',
        primeira_prorrogacao: '',
        segunda_prorrogacao: '',
        situacao: 'Ativo',
        observacoes: '',
      })
      carregarDados()
    } catch (err: any) {
      console.error('Erro ao cadastrar:', err)
      toast({
        title: 'Erro ao cadastrar',
        description: err?.message || 'Falha ao salvar colaborador.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const cargosAtivos = useMemo(() => cargos.filter((c) => c.ativo), [cargos])
  const situacoesAtivas = useMemo(
    () => situacoesDisponiveis.filter((s) => s.ativo),
    [situacoesDisponiveis],
  )

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-6 h-6 text-amber-600" />
              Gestão de Colaboradores (RH)
            </h1>
            <span className="text-xs text-slate-500">— Cadastro Único</span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastro mestre e unificado de pessoal do Grupo MeC. Todas as regras de contratos,
            folgas e férias estão vinculadas aqui.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {contratosEmAlerta.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAlertaContratosAberto(true)}
              className="text-xs border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 h-9 font-medium animate-pulse"
            >
              <AlertTriangle className="w-4 h-4 mr-1.5 text-amber-600" />
              {contratosEmAlerta.length} Término de Experiência
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const lojaInicial = lojaSelecionadaLink || lojaAtiva?.id || (lojas[0]?.id ?? '')
              setLojaSelecionadaLink(lojaInicial)
              setModalLinkAberto(true)
            }}
            className="text-xs border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 h-9 font-medium"
          >
            <Share2 className="w-3.5 h-3.5 mr-1.5 text-emerald-700" />
            Link de Admissão / WhatsApp
          </Button>

          <Link to="/rh/importacao">
            <Button
              variant="outline"
              size="sm"
              className="text-xs border-amber-300 text-amber-800 hover:bg-amber-50 h-9"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
              Importar Planilha
            </Button>
          </Link>

          {(isAdmin || can('colaboradores', 'criar')) && (
            <Button
              size="sm"
              onClick={() => {
                setFormData({
                  ...initialFormData,
                  loja_atuante_id: lojaAtiva?.id || '',
                  loja_registro_id: lojaAtiva?.id || '',
                })
                setContratoInicialData({
                  data_inicio: new Date().toISOString().split('T')[0],
                  primeira_prorrogacao: '',
                  segunda_prorrogacao: '',
                  situacao: 'Ativo',
                  observacoes: '',
                })
                setIsExperienciaNovo(true)
                setModalNovoAberto(true)
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Novo Colaborador
            </Button>
          )}
        </div>
      </div>

      {/* Painel de Indicadores do RH no Topo (Texto linear simples, sem badges/balões coloridos) */}
      <div className="bg-white rounded-lg border border-slate-200 p-3 shadow-xs">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:flex lg:flex-wrap lg:items-center gap-3 lg:gap-x-6 lg:gap-y-2 text-xs">
          <div className="text-slate-700">
            <strong className="text-slate-900 font-bold text-sm">
              {indicadores.qtdeAtivos}
            </strong>{' '}
            <span>qtde de funcionarios ativos</span>
          </div>

          <div className="text-slate-300 hidden lg:inline select-none">|</div>

          <div className="text-slate-700">
            <strong className="text-slate-900 font-bold text-sm">
              {indicadores.qtdePrimeiraExperiencia}
            </strong>{' '}
            <span>qtde de funcionarios em 1ª experiencia</span>
          </div>

          <div className="text-slate-300 hidden lg:inline select-none">|</div>

          <div className="text-slate-700">
            <strong className="text-slate-900 font-bold text-sm">
              {indicadores.qtdeSegundaExperiencia}
            </strong>{' '}
            <span>qtde de funcionarios em 2ª experiencia</span>
          </div>

          <div className="text-slate-300 hidden lg:inline select-none">|</div>

          <div className="text-slate-700">
            <strong className="text-slate-900 font-bold text-sm">
              {indicadores.qtdeFeriasNaData}
            </strong>{' '}
            <span>qtde funcionarios de férias na data</span>
          </div>

          <div className="text-slate-300 hidden lg:inline select-none">|</div>

          <div className="text-slate-700">
            <strong className="text-slate-900 font-bold text-sm">
              {indicadores.qtdeFolgaNaData}
            </strong>{' '}
            <span>qtde funcionarios de folga na data</span>
          </div>

          <div className="text-slate-300 hidden lg:inline select-none">|</div>

          <button
            type="button"
            onClick={() => setFiltroApenasIncompletos((prev) => !prev)}
            title="Clique para filtrar a listagem somente pelos colaboradores com cadastro incompleto"
            className={`cursor-pointer transition-colors text-left flex items-center gap-1.5 col-span-2 md:col-span-1 lg:col-auto ${
              filtroApenasIncompletos
                ? 'text-amber-800 font-medium underline underline-offset-4 decoration-amber-600'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <strong
              className={`font-bold text-sm ${
                filtroApenasIncompletos ? 'text-amber-800' : 'text-slate-900'
              }`}
            >
              {indicadores.qtdeCadastrosIncompletos}
            </strong>{' '}
            <span>
              qtde funcionarios com cadastro incompletos
              {filtroApenasIncompletos
                ? ' (filtrando - clique para desativar)'
                : ' (clique para filtrar)'}
            </span>
          </button>
        </div>
      </div>

      {/* Abas: Colaboradores do Quadro vs Pré-cadastros Pendentes */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-1">
        <button
          type="button"
          onClick={() => alternarAba('colaboradores')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors border-b-2 -mb-[5px] relative ${
            abaAtiva === 'colaboradores'
              ? 'border-amber-600 text-amber-900 bg-white shadow-sm'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4 text-amber-600" />
          <span>Quadro de Colaboradores ({colaboradoresQuadro.length})</span>
        </button>

        <button
          type="button"
          onClick={() => alternarAba('pendentes')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors border-b-2 -mb-[5px] relative ${
            abaAtiva === 'pendentes'
              ? 'border-amber-600 text-amber-900 bg-white shadow-sm'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
        >
          {' '}
          <Clock className="w-4 h-4 text-amber-600" />
          <span>Pré-cadastros Pendentes</span>
          {preCadastrosPendentes.length > 0 && (
            <span className="text-xs font-semibold text-amber-700 ml-1">
              ({preCadastrosPendentes.length})
            </span>
          )}
        </button>
      </div>

      {abaAtiva === 'pendentes' ? (
        /* ABA: PRÉ-CADASTROS PENDENTES */
        <Card className="border-slate-200 shadow-sm overflow-hidden">
          <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600" />
                Pré-cadastros Aguardando Aprovação ({preCadastrosPendentes.length})
              </CardTitle>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Colaboradores que preencheram o link público de admissão via WhatsApp/Web. Valide os
                dados para ativar o colaborador no quadro.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const lojaInicial = lojaSelecionadaLink || lojaAtiva?.id || (lojas[0]?.id ?? '')
                setLojaSelecionadaLink(lojaInicial)
                setModalLinkAberto(true)
              }}
              className="text-xs border-emerald-400 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 h-8"
            >
              <Share2 className="w-3.5 h-3.5 mr-1.5 text-emerald-700" />
              Gerar Novo Link
            </Button>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="p-3">Nome do Candidato</th>
                  <th className="p-3">CPF</th>
                  <th className="p-3">Contato / Celular</th>
                  <th className="p-3">Loja Pretendida</th>
                  <th className="p-3">Cargo Pretendido</th>
                  <th className="p-3">Data de Envio</th>
                  <th className="p-3 text-center">Situação</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-500">
                      Carregando pré-cadastros pendentes...
                    </td>
                  </tr>
                ) : preCadastrosPendentes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-500">
                      Nenhum pré-cadastro pendente de aprovação no momento.
                    </td>
                  </tr>
                ) : (
                  preCadastrosPendentes.map((p) => {
                    const lojaNome =
                      p.expand?.loja_atuante_id?.codigo ||
                      p.expand?.loja_atuante_id?.nome ||
                      lojas.find((l) => l.id === p.loja_atuante_id)?.nome ||
                      '-'
                    const cargoNome =
                      p.expand?.cargo_id?.nome ||
                      cargos.find((cg) => cg.id === p.cargo_id)?.nome ||
                      '-'

                    return (
                      <tr key={p.id} className="hover:bg-amber-50/40 transition-colors">
                        <td className="p-3 font-semibold text-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              setPreCadastroSelecionado(p)
                              setModalVisualizarAberto(true)
                            }}
                            className="hover:text-amber-700 hover:underline flex items-center gap-1.5 text-left"
                          >
                            <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-900 flex items-center justify-center font-bold text-[10px]">
                              {p.nome_completo?.[0] || 'P'}
                            </span>
                            <span>{p.nome_completo}</span>
                          </button>
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-600">
                          <div>{formatarCpf(p.cpf)}</div>
                          {cpfsDuplicadosPendentes.has(limparCpf(p.cpf)) && (
                            <div className="text-[10px] text-amber-700 font-sans font-medium mt-0.5">
                              CPF com múltiplos envios pendentes
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-slate-600">
                          {p.celular ? formatarTelefone(p.celular) : p.email || '-'}
                        </td>
                        <td className="p-3 text-slate-800 font-medium">{lojaNome}</td>
                        <td className="p-3 text-slate-600">{cargoNome}</td>
                        <td className="p-3 font-mono text-[11px] text-slate-500">
                          {formatarDataBR(p.created || '')}
                        </td>
                        <td className="p-3 text-center">
                          <span className="text-xs font-medium text-amber-800">
                            Pendente de Aprovação
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setPreCadastroSelecionado(p)
                                setModalVisualizarAberto(true)
                              }}
                              className="h-7 text-xs text-slate-700 hover:text-slate-900 hover:bg-slate-100"
                              title="Visualizar dados completos do pré-cadastro"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1 text-slate-500" />
                              Ver Detalhes
                            </Button>

                            {(isAdmin ||
                              can('colaboradores', 'editar') ||
                              can('colaboradores', 'criar')) && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleAbrirAprovacao(p)}
                                  className="h-7 text-xs bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                                >
                                  <Check className="w-3.5 h-3.5 mr-1 text-emerald-700" />
                                  Aprovar
                                </Button>

                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleAbrirRejeicao(p)}
                                  className="h-7 text-xs bg-red-50 text-red-800 border-red-300 hover:bg-red-100"
                                >
                                  <XCircle className="w-3.5 h-3.5 mr-1 text-red-600" />
                                  Rejeitar
                                </Button>
                              </>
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
      ) : null}

      {abaAtiva === 'colaboradores' && (
        <>
          {/* Barra de Filtros */}
          <Card className="border-slate-200 shadow-sm bg-white">
            <CardContent className="p-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Buscar</Label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                    <Input
                      placeholder="Nome, cargo ou e-mail..."
                      value={filtroBusca}
                      onChange={(e) => setFiltroBusca(e.target.value)}
                      className="pl-8 text-xs h-8"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Loja de Registro</Label>
                  <Select value={filtroLojaRegistro} onValueChange={setFiltroLojaRegistro}>
                    <SelectTrigger className="text-xs h-8">
                      <SelectValue placeholder="Todas as Lojas" />
                    </SelectTrigger>
                    <SelectContent>
                      {canAccessAllStores && <SelectItem value="all">Todas</SelectItem>}
                      {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.codigo?.toUpperCase() === 'RET' ? 'Retaguarda' : l.codigo} - {l.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Loja Atuante</Label>
                  <Select value={filtroLojaAtuante} onValueChange={setFiltroLojaAtuante}>
                    <SelectTrigger className="text-xs h-8">
                      <SelectValue placeholder="Todas as Lojas" />
                    </SelectTrigger>
                    <SelectContent>
                      {canAccessAllStores && <SelectItem value="all">Todas</SelectItem>}
                      {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.codigo?.toUpperCase() === 'RET' ? 'Retaguarda' : l.codigo} - {l.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Situação</Label>
                  <Select value={filtroSituacao} onValueChange={setFiltroSituacao}>
                    <SelectTrigger className="text-xs h-8">
                      <SelectValue placeholder="Todas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas as Situações</SelectItem>
                      {situacoesDisponiveis.map((sit) => (
                        <SelectItem key={sit.id} value={sit.nome}>
                          {sit.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Tipo de Vínculo</Label>
                  <Select value={filtroVinculo} onValueChange={setFiltroVinculo}>
                    <SelectTrigger className="text-xs h-8">
                      <SelectValue placeholder="Todos os Vínculos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os Vínculos</SelectItem>
                      <SelectItem value="Experiência">Experiência</SelectItem>
                      <SelectItem value="Efetivo">Efetivo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Cargo</Label>
                  <Select value={filtroCargo} onValueChange={setFiltroCargo}>
                    <SelectTrigger className="text-xs h-8">
                      <SelectValue placeholder="Todos os Cargos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os Cargos</SelectItem>
                      {cargos
                        .filter((c) => c.ativo || c.id === filtroCargo)
                        .map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome} {!c.ativo && '(Inativo)'}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[11px] text-slate-500 mb-1 block">Mês de Nascimento</Label>
                  <Select value={filtroMesNascimento} onValueChange={setFiltroMesNascimento}>
                    <SelectTrigger className="text-xs h-8">
                      <SelectValue placeholder="Todos os Meses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os Meses</SelectItem>
                      {[
                        'Janeiro',
                        'Fevereiro',
                        'Março',
                        'Abril',
                        'Maio',
                        'Junho',
                        'Julho',
                        'Agosto',
                        'Setembro',
                        'Outubro',
                        'Novembro',
                        'Dezembro',
                      ].map((nomeMes, idx) => (
                        <SelectItem key={idx} value={String(idx + 1)}>
                          {nomeMes}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {temFiltroAtivo && (
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">
                      Filtros aplicados (permanecem salvos ao abrir colaboradores)
                    </span>
                    {filtroApenasIncompletos && (
                      <span className="text-[11px] font-medium text-amber-800">
                        • Apenas cadastros incompletos ({colaboradoresFiltrados.length})
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleLimparFiltros}
                    className="h-6 text-[11px] text-slate-600 hover:text-red-700 px-2"
                  >
                    Limpar filtros
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Lista de Colaboradores: REQUISITO 4 */}
          {/* Na tela "Colaboradores Encontrados", REMOVIDAS as colunas CPF e Contato */}
          {/* INCLUÍDAS: (a) Tipo de vínculo atual: Experiência ou Efetivo; (b) Dias restantes do período de experiência */}
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-amber-600" />
                Colaboradores Encontrados ({colaboradoresFiltrados.length})
              </CardTitle>
              <span className="text-[11px] text-slate-500">
                Clique no colaborador para ver contratos, folgas, férias e documentos
              </span>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <CabecalhoOrdenavel
                      campo="nome"
                      label="Nome Completo"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="cargo"
                      label="Cargo"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="cargo_confianca"
                      label="Cargo de Confiança"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="loja_atuante"
                      label="Loja Atuante"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="loja_registro"
                      label="Loja de Registro"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="admissao"
                      label="Admissão"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'desc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="vinculo"
                      label="Tipo de Vínculo"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="dias_restantes"
                      label="Dias Restantes"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      className="p-3"
                    />
                    <CabecalhoOrdenavel
                      campo="situacao"
                      label="Situação"
                      ordenacao={ordColaborador}
                      onOrdenar={(cp) =>
                        setOrdColaborador((prev) => alternarOrdenacao(prev, cp, 'asc'))
                      }
                      alinhamento="center"
                      className="p-3 text-center"
                    />
                    <th className="p-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-500">
                        Carregando quadro de colaboradores...
                      </td>
                    </tr>
                  ) : colaboradoresFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-500">
                        Nenhum colaborador encontrado com os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    colaboradoresFiltrados.map((c) => {
                      const contrato = contratosMap.get(c.id)
                      const statusExperiencia = calcularStatusContrato(contrato, c)

                      // Fonte única centralizada de status
                      const statusUnificado = derivarStatusColaborador(c, contrato)
                      const isInativo = statusUnificado.isInativo
                      const situacaoEfetiva = statusUnificado.situacao

                      // Divergência: Ativo no cadastro + contrato com rescisão
                      const temDivergenciaRescisao =
                        c.situacao === 'Ativo' &&
                        !c.data_rescisao &&
                        Boolean(
                          contrato?.data_rescisao ||
                          contrato?.situacao === 'Inativo' ||
                          contrato?.situacao === 'Rescindido',
                        )

                      const dataRescisaoContratoFormatada = contrato?.data_rescisao
                        ? formatarDataBR(contrato.data_rescisao)
                        : ''

                      const handleReativarRapido = async () => {
                        try {
                          setReativandoId(c.id)
                          await reativarColaborador(c.id, {
                            tipoReativacao: 'correcao',
                            motivo:
                              'Correção de rescisão residual em contrato de colaborador ativo',
                          })
                          toast({
                            title: 'Contrato corrigido com sucesso!',
                            description: `${c.nome_completo} está reativado e regularizado.`,
                          })
                          await carregarDados()
                        } catch (err: any) {
                          toast({
                            title: 'Erro ao reativar',
                            description: err?.message || 'Falha ao corrigir rescisão.',
                            variant: 'destructive',
                          })
                        } finally {
                          setReativandoId(null)
                        }
                      }

                      return (
                        <tr key={c.id} className="hover:bg-amber-50/40 transition-colors">
                          <td className="p-3 font-semibold text-slate-900">
                            <Link
                              to={`/rh/colaboradores/${c.id}`}
                              className="hover:text-amber-600 hover:underline inline-flex items-center gap-1.5"
                            >
                              <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-[10px] shrink-0">
                                {c.nome_completo?.[0] || 'C'}
                              </span>
                              <span>{formatarPrimeiroESegundoNome(c.nome_completo)}</span>
                            </Link>
                            {(() => {
                              const faltantes = obterCamposIncompletos(c)
                              if (faltantes.length > 0) {
                                return (
                                  <div className="text-[11px] text-amber-800 font-normal mt-0.5">
                                    Faltam: {faltantes.join(', ')}
                                  </div>
                                )
                              }
                              return null
                            })()}
                            {temDivergenciaRescisao && (
                              <div className="text-[11px] text-amber-700 font-normal mt-1 flex items-center gap-1 flex-wrap">
                                <span>
                                  Contrato com data de rescisão{' '}
                                  {dataRescisaoContratoFormatada
                                    ? `em ${dataRescisaoContratoFormatada} `
                                    : ''}
                                  —{' '}
                                </span>
                                <button
                                  type="button"
                                  disabled={reativandoId === c.id}
                                  onClick={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    handleReativarRapido()
                                  }}
                                  className="underline text-amber-900 hover:text-amber-950 font-medium disabled:opacity-50"
                                >
                                  {reativandoId === c.id
                                    ? 'Reativando...'
                                    : 'clique em Reativar para corrigir'}
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <Briefcase className="w-3 h-3 text-slate-400" />
                              {c.expand?.cargo_id?.nome || '-'}
                            </span>
                          </td>

                          {/* Cargo de confiança: texto linear sem badges */}
                          <td className="p-3 text-slate-700">
                            {c.cargo_confianca ? 'Sim' : 'Não'}
                          </td>

                          {/* Coluna 1: Loja Atuante */}
                          <td className="p-3 text-slate-800 font-medium">
                            {getNomeCurtoLoja(c.expand?.loja_atuante_id)}
                          </td>

                          {/* Coluna 2: Loja de Registro independente */}
                          <td className="p-3 text-slate-600">
                            {c.expand?.loja_registro_id
                              ? getNomeCurtoLoja(c.expand.loja_registro_id)
                              : getNomeCurtoLoja(c.expand?.loja_atuante_id)}
                          </td>

                          <td className="p-3 text-slate-600 font-mono text-[11px]">
                            {formatarDataBR(c.data_admissao)}
                          </td>

                          {/* Tipo de Vínculo: Experiência ou Efetivo */}
                          <td className="p-3 text-slate-700 font-normal">
                            {statusExperiencia.tipoVinculo}
                          </td>

                          {/* Dias Restantes (sem negativos, apenas descrição / dias) */}
                          <td className="p-3 text-slate-700">
                            {statusExperiencia.tipoVinculo === 'Efetivo' ? (
                              <span className="text-slate-400 font-normal">—</span>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <Clock
                                  className={`w-3.5 h-3.5 ${
                                    statusExperiencia.emAlertaTermino
                                      ? 'text-red-500'
                                      : 'text-amber-600'
                                  }`}
                                />
                                <span
                                  className={`text-[11px] ${
                                    statusExperiencia.emAlertaTermino
                                      ? 'text-red-700 font-bold'
                                      : 'text-slate-800'
                                  }`}
                                >
                                  {statusExperiencia.descricao}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Situação: Inativo em vermelho / Afastado (motivo) / Ativo (Texto linear, sem badges) */}
                          <td className="p-3 text-center">
                            {(() => {
                              const afast = afastamentosMap.get(c.id)
                              if (!isInativo && afast?.aberto) {
                                const textoAfastado = afast.motivo
                                  ? `Afastado (${afast.motivo})`
                                  : 'Afastado'
                                return (
                                  <span className="text-xs font-semibold text-amber-700">
                                    {textoAfastado}
                                  </span>
                                )
                              }
                              return (
                                <span
                                  className={`text-xs font-semibold ${
                                    isInativo ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {situacaoEfetiva}
                                </span>
                              )
                            })()}
                          </td>
                          <td className="p-3 text-right">
                            <Link to={`/rh/colaboradores/${c.id}`}>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs text-amber-700 hover:text-amber-800 hover:bg-amber-100/50"
                              >
                                Ver Detalhes
                              </Button>
                            </Link>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* REQUISITO 11: POP-UP DE ALERTA DE TÉRMINO DE EXPERIÊNCIA (10 DIAS OU MENOS) */}
      <Dialog open={alertaContratosAberto} onOpenChange={setAlertaContratosAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              Contratos de experiência próximos do término
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Os seguintes colaboradores estão a 10 dias ou menos do vencimento da 2ª prorrogação /
              término de experiência. Clique para acessar o prontuário.
            </DialogDescription>
          </DialogHeader>

          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto py-2">
            {contratosEmAlerta.map((item) => (
              <div
                key={item.colaboradorId}
                onClick={() => {
                  setAlertaContratosAberto(false)
                  navigate(`/rh/colaboradores/${item.colaboradorId}`)
                }}
                className="py-2.5 px-3 flex items-center justify-between hover:bg-amber-50 cursor-pointer rounded transition-colors group"
              >
                <div>
                  <p className="font-semibold text-xs text-slate-900 group-hover:text-amber-700">
                    {formatarPrimeiroESegundoNome(item.colaboradorNome)} — {item.lojaNome}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Término previsto: {formatarDataBR(item.dataTermino)}
                  </p>
                </div>
                <span className="text-xs font-medium text-red-700">
                  {item.diasRestantes === 0
                    ? 'Termina hoje'
                    : item.diasRestantes === 1
                      ? 'Termina em 1 dia'
                      : `Termina em ${item.diasRestantes} dias`}
                </span>
              </div>
            ))}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAlertaContratosAberto(false)}
            >
              Fechar Alerta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Formulário Completo de Cadastro de Colaborador */}
      <Dialog open={modalNovoAberto} onOpenChange={setModalNovoAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-amber-600" />
              Novo Colaborador (Cadastro Mestre)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Preencha os dados do colaborador e as informações iniciais de contrato.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarNovo} className="space-y-4 py-2">
            {/* Seção 1: Dados Principais e Vínculo */}
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                1. Vínculo e Função
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <Label className="text-xs font-medium">Nome Completo *</Label>
                  <Input
                    required
                    placeholder="Ex: Maria Eduarda da Silva"
                    value={formData.nome_completo || ''}
                    onChange={(e) => setFormData({ ...formData, nome_completo: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Situação</Label>
                  <Select
                    value={formData.situacao || 'Ativo'}
                    onValueChange={(v) => setFormData({ ...formData, situacao: v })}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {situacoesAtivas.map((s) => (
                        <SelectItem key={s.id} value={s.nome}>
                          {s.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Cargo</Label>
                  <Select
                    value={formData.cargo_id || ''}
                    onValueChange={(v) => {
                      const cg = cargos.find((c) => c.id === v)
                      const ehGer = (cg?.nome || '').toLowerCase().includes('gerente')
                      setFormData({
                        ...formData,
                        cargo_id: v,
                        cargo_confianca: ehGer ? true : formData.cargo_confianca,
                      })
                    }}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue placeholder="Selecione o cargo" />
                    </SelectTrigger>
                    <SelectContent>
                      {cargosAtivos.map((cg) => (
                        <SelectItem key={cg.id} value={cg.id}>
                          {cg.nome}
                          {cg.perfil_politica_chave ? ` (Perfil: ${cg.perfil_politica_chave})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>{' '}
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Cargo de confiança? *</Label>
                  <Select
                    value={formData.cargo_confianca ? 'sim' : 'nao'}
                    onValueChange={(v) =>
                      setFormData({ ...formData, cargo_confianca: v === 'sim' })
                    }
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nao">Não</SelectItem>
                      <SelectItem value="sim">Sim</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Loja Atuante (Onde trabalha)</Label>
                  <Select
                    value={formData.loja_atuante_id || ''}
                    onValueChange={(v) => setFormData({ ...formData, loja_atuante_id: v })}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue placeholder="Selecione a loja" />
                    </SelectTrigger>
                    <SelectContent>
                      {lojas.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.codigo} - {l.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Loja Registro (CTPS/CNPJ)</Label>
                  <Select
                    value={formData.loja_registro_id || ''}
                    onValueChange={(v) => setFormData({ ...formData, loja_registro_id: v })}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue placeholder="Selecione a loja" />
                    </SelectTrigger>
                    <SelectContent>
                      {lojas.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.codigo} - {l.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* REQUISITO 10: CONTRATO INICIAL CONDICIONAL */}
            <div className="bg-amber-50/50 p-3 rounded-lg border border-amber-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-700" />
                  Contrato de Trabalho Inicial
                </h3>
                <span className="text-[11px] text-amber-700">
                  Defina o período inicial deste colaborador
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-medium">Data de Início do Contrato</Label>
                  <Input
                    type="date"
                    value={paraDataInput(contratoInicialData.data_inicio)}
                    onChange={(e) => {
                      const dt = e.target.value
                      setContratoInicialData({ ...contratoInicialData, data_inicio: dt })
                      if (!formData.data_admissao) {
                        setFormData({ ...formData, data_admissao: dt })
                      }
                    }}
                    className="text-xs mt-1"
                  />{' '}
                </div>

                <div>
                  <Label className="text-xs font-medium">Tipo de Contrato</Label>
                  <Select
                    value={isExperienciaNovo ? 'experiencia' : 'efetivo'}
                    onValueChange={(v) => setIsExperienciaNovo(v === 'experiencia')}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="experiencia">Contrato de Experiência</SelectItem>
                      <SelectItem value="efetivo">Não é experiência (Efetivo direto)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Situação do Contrato</Label>
                  <Select
                    value={contratoInicialData.situacao}
                    onValueChange={(v) =>
                      setContratoInicialData({ ...contratoInicialData, situacao: v })
                    }
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Ativo">Ativo</SelectItem>
                      <SelectItem value="Prorrogado">Prorrogado</SelectItem>
                      <SelectItem value="Efetivado">Efetivado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Campos condicionais: habilitados apenas se for contrato de experiência */}
                {isExperienciaNovo && (
                  <>
                    <div>
                      <Label className="text-xs font-medium">
                        1ª Prorrogação (Opcional no momento)
                      </Label>
                      <Input
                        type="date"
                        value={paraDataInput(contratoInicialData.primeira_prorrogacao)}
                        onChange={(e) =>
                          setContratoInicialData({
                            ...contratoInicialData,
                            primeira_prorrogacao: e.target.value,
                          })
                        }
                        className="text-xs mt-1"
                      />{' '}
                    </div>

                    <div>
                      <Label className="text-xs font-medium">
                        2ª Prorrogação / Término (Opcional no momento)
                      </Label>
                      <Input
                        type="date"
                        value={paraDataInput(contratoInicialData.segunda_prorrogacao)}
                        onChange={(e) =>
                          setContratoInicialData({
                            ...contratoInicialData,
                            segunda_prorrogacao: e.target.value,
                          })
                        }
                        className="text-xs mt-1"
                      />{' '}
                    </div>

                    <div>
                      <Label className="text-xs font-medium">Observações do Contrato</Label>
                      <Input
                        placeholder="Ex: 45 + 45 dias"
                        value={contratoInicialData.observacoes}
                        onChange={(e) =>
                          setContratoInicialData({
                            ...contratoInicialData,
                            observacoes: e.target.value,
                          })
                        }
                        className="text-xs mt-1"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Seção 2: Documentos Oficiais */}
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                2. Documentos Pessoais
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <Label className="text-xs font-medium">CPF</Label>
                  <Input
                    placeholder="000.000.000-00"
                    value={formData.cpf || ''}
                    onChange={(e) => {
                      const formatado = formatarCpf(e.target.value)
                      setFormData({ ...formData, cpf: formatado })
                    }}
                    maxLength={14}
                    inputMode="numeric"
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">RG</Label>
                  <Input
                    placeholder="00.000.000-0"
                    value={formData.rg || ''}
                    onChange={(e) => setFormData({ ...formData, rg: e.target.value })}
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">CTPS</Label>
                  <Input
                    placeholder="Nº e Série"
                    value={formData.ctps || ''}
                    onChange={(e) => setFormData({ ...formData, ctps: e.target.value })}
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">PIS</Label>
                  <Input
                    placeholder="000.00000.00-0"
                    value={formData.pis || ''}
                    onChange={(e) => setFormData({ ...formData, pis: e.target.value })}
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Data de Admissão</Label>
                  <Input
                    type="date"
                    value={paraDataInput(formData.data_admissao)}
                    onChange={(e) => setFormData({ ...formData, data_admissao: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Data de Nascimento</Label>
                  <Input
                    type="date"
                    value={paraDataInput(formData.data_nascimento)}
                    onChange={(e) => setFormData({ ...formData, data_nascimento: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Estado Civil</Label>
                  <Select
                    value={formData.estado_civil || 'Solteiro(a)'}
                    onValueChange={(v) => setFormData({ ...formData, estado_civil: v as any })}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Solteiro(a)">Solteiro(a)</SelectItem>
                      <SelectItem value="Casado(a)">Casado(a)</SelectItem>
                      <SelectItem value="Divorciado(a)">Divorciado(a)</SelectItem>
                      <SelectItem value="Viúvo(a)">Viúvo(a)</SelectItem>
                      <SelectItem value="União Estável">União Estável</SelectItem>
                      <SelectItem value="Outro">Outro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Possui Filhos?</Label>
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      type="checkbox"
                      id="filhos_check"
                      checked={!!formData.possui_filhos}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          possui_filhos: e.target.checked,
                          qtd_filhos: e.target.checked ? formData.qtd_filhos || 1 : 0,
                        })
                      }
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <label htmlFor="filhos_check" className="text-xs text-slate-700">
                      Sim
                    </label>
                    {formData.possui_filhos && (
                      <Input
                        type="number"
                        min="1"
                        placeholder="Qtd"
                        value={formData.qtd_filhos || 1}
                        onChange={(e) =>
                          setFormData({ ...formData, qtd_filhos: parseInt(e.target.value) || 0 })
                        }
                        className="text-xs h-7 w-16 ml-1"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Seção 3: Contatos e Endereço */}
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                3. Contato, Filiação e Endereço
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-medium">Celular / WhatsApp</Label>
                  <Input
                    placeholder="(12) 99999-9999"
                    value={formData.celular || ''}
                    onChange={(e) => setFormData({ ...formData, celular: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">E-mail</Label>
                  <Input
                    type="email"
                    placeholder="colaborador@email.com"
                    value={formData.email || ''}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Contato de Emergência (Nome)</Label>
                  <Input
                    placeholder="Nome do contato"
                    value={formData.contato_emergencia || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, contato_emergencia: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Telefone Contato de Emergência</Label>
                  <Input
                    placeholder="(00) 00000-0000"
                    value={formData.telefone_emergencia || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        telefone_emergencia: formatarTelefone(e.target.value),
                      })
                    }
                    maxLength={15}
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label className="text-xs font-medium">Nome da Mãe</Label>
                  <Input
                    placeholder="Nome completo da mãe"
                    value={formData.nome_mae || ''}
                    onChange={(e) => setFormData({ ...formData, nome_mae: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium">CEP</Label>
                    {buscandoCepNovo && (
                      <span className="text-[10px] text-amber-600 animate-pulse font-medium">
                        Buscando endereço...
                      </span>
                    )}
                  </div>
                  <Input
                    placeholder="12000-000"
                    value={formData.cep || ''}
                    onChange={(e) => {
                      const formatado = formatarCep(e.target.value)
                      setFormData({ ...formData, cep: formatado })
                      const limpo = limparCep(formatado)
                      if (limpo.length === 8) {
                        handleBuscarCepNovo(limpo)
                      }
                    }}
                    onBlur={() => {
                      if (formData.cep) {
                        handleBuscarCepNovo(formData.cep)
                      }
                    }}
                    maxLength={9}
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label className="text-xs font-medium">Endereço (Rua, Av, Nº)</Label>
                  <Input
                    placeholder="Ex: Rua Barão da Pedra Negra, 120"
                    value={formData.endereco || ''}
                    onChange={(e) => {
                      setCamposEditadosManualmenteNovo((prev) => ({ ...prev, endereco: true }))
                      setFormData({ ...formData, endereco: e.target.value })
                    }}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Complemento</Label>
                  <Input
                    placeholder="Apto, Bloco..."
                    value={formData.complemento || ''}
                    onChange={(e) => setFormData({ ...formData, complemento: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Bairro</Label>
                  <Input
                    placeholder="Bairro"
                    value={formData.bairro || ''}
                    onChange={(e) => {
                      setCamposEditadosManualmenteNovo((prev) => ({ ...prev, bairro: true }))
                      setFormData({ ...formData, bairro: e.target.value })
                    }}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Cidade</Label>
                  <Input
                    placeholder="Cidade"
                    value={formData.cidade || ''}
                    onChange={(e) => {
                      setCamposEditadosManualmenteNovo((prev) => ({ ...prev, cidade: true }))
                      setFormData({ ...formData, cidade: e.target.value })
                    }}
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
                onClick={() => setModalNovoAberto(false)}
                disabled={salvando}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {salvando ? 'Salvando...' : 'Cadastrar Colaborador'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL LINK DE ADMISSÃO / WHATSAPP */}
      <Dialog open={modalLinkAberto} onOpenChange={setModalLinkAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Share2 className="w-5 h-5 text-emerald-600" />
              Link de Admissão Pública / WhatsApp
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Envie este link para o futuro colaborador. Ao acessar, ele preencherá o formulário
              admissional sem necessidade de login.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Selecione a Loja de Destino *
              </Label>
              <Select
                value={lojaSelecionadaLink}
                onValueChange={(val) => setLojaSelecionadaLink(val)}
              >
                <SelectTrigger className="text-xs mt-1 h-9">
                  <SelectValue placeholder="Selecione a loja" />
                </SelectTrigger>
                <SelectContent>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} — {l.nome} ({l.cidade || 'SP'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-500 mt-1">
                O token da loja pré-seleciona a unidade no formulário do candidato.
              </p>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Link Completo de Admissão
              </Label>
              <div className="flex items-center gap-2 mt-1">
                <Input
                  readOnly
                  value={carregandoToken ? 'Gerando link...' : linkAdmissaoCompleto}
                  className="text-xs font-mono bg-slate-50 h-9"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopiarLink}
                  disabled={carregandoToken}
                  className="h-9 px-3 text-xs shrink-0 border-slate-300"
                >
                  {copiado ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                      Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 mr-1" />
                      Copiar
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs space-y-2 text-emerald-900">
              <div className="font-semibold flex items-center gap-1.5 text-emerald-800">
                <Store className="w-4 h-4 text-emerald-600" />
                Disparo via WhatsApp
              </div>
              <p className="text-[11px] leading-relaxed text-emerald-800">
                Clique no botão abaixo para abrir a conversa no WhatsApp já com a mensagem e o link
                formatados para o candidato.
              </p>
              <a
                href={`https://wa.me/?text=${textoWhatsApp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block w-full pt-1"
              >
                <Button
                  type="button"
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 shadow-sm"
                >
                  <Share2 className="w-3.5 h-3.5 mr-2" />
                  Abrir no WhatsApp
                </Button>
              </a>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalLinkAberto(false)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL VISUALIZAR PRÉ-CADASTRO */}
      <Dialog open={modalVisualizarAberto} onOpenChange={setModalVisualizarAberto}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-amber-600" />
              Dados do Pré-Cadastro
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Informações preenchidas pelo colaborador no formulário de admissão pública.
            </DialogDescription>
          </DialogHeader>

          {preCadastroSelecionado && (
            <div className="space-y-4 py-2 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  1. Dados Pessoais
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <p>
                    <strong>Nome Completo:</strong> {preCadastroSelecionado.nome_completo}
                  </p>
                  <p>
                    <strong>CPF:</strong> {formatarCpf(preCadastroSelecionado.cpf)}
                  </p>
                  <p>
                    <strong>RG:</strong> {preCadastroSelecionado.rg || '-'}
                  </p>
                  <p>
                    <strong>Data de Nascimento:</strong>{' '}
                    {formatarDataBR(preCadastroSelecionado.data_nascimento)}
                  </p>
                  <p>
                    <strong>Estado Civil:</strong> {preCadastroSelecionado.estado_civil || '-'}
                  </p>
                  <p>
                    <strong>Nome da Mãe:</strong> {preCadastroSelecionado.nome_mae || '-'}
                  </p>
                  <p>
                    <strong>Possui Filhos:</strong>{' '}
                    {preCadastroSelecionado.possui_filhos
                      ? `Sim (${preCadastroSelecionado.qtd_filhos || 1})`
                      : 'Não'}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  2. Contato e Endereço
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <p>
                    <strong>Celular / WhatsApp:</strong>{' '}
                    {formatarTelefone(preCadastroSelecionado.celular || '')}
                  </p>
                  <p>
                    <strong>E-mail:</strong> {preCadastroSelecionado.email || '-'}
                  </p>
                  <div>
                    <strong>Contato Emergência:</strong>{' '}
                    {preCadastroSelecionado.contato_emergencia || '-'}
                  </div>
                  <div>
                    <strong>Telefone Emergência:</strong>{' '}
                    {preCadastroSelecionado.telefone_emergencia
                      ? formatarTelefone(preCadastroSelecionado.telefone_emergencia)
                      : '-'}
                  </div>
                  <p>
                    <strong>CEP:</strong> {preCadastroSelecionado.cep || '-'}
                  </p>
                  <p>
                    <strong>Cidade:</strong> {preCadastroSelecionado.cidade || '-'}
                  </p>
                  <p className="sm:col-span-2">
                    <strong>Endereço:</strong> {preCadastroSelecionado.endereco || '-'}
                    {preCadastroSelecionado.endereco_numero
                      ? `, Nº ${preCadastroSelecionado.endereco_numero}`
                      : ''}
                    {preCadastroSelecionado.complemento
                      ? ` (${preCadastroSelecionado.complemento})`
                      : ''}
                    {preCadastroSelecionado.bairro
                      ? ` - Bairro ${preCadastroSelecionado.bairro}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  3. Documentos Trabalhistas e Vaga
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <p>
                    <strong>CTPS Nº:</strong>{' '}
                    {preCadastroSelecionado.ctps_numero || preCadastroSelecionado.ctps || '-'}
                  </p>
                  <p>
                    <strong>CTPS Série:</strong> {preCadastroSelecionado.ctps_serie || '-'}
                  </p>
                  <p>
                    <strong>PIS:</strong> {preCadastroSelecionado.pis || '-'}
                  </p>
                  <p>
                    <strong>Loja Pretendida:</strong>{' '}
                    {preCadastroSelecionado.expand?.loja_atuante_id?.codigo ||
                      preCadastroSelecionado.expand?.loja_atuante_id?.nome ||
                      lojas.find((l) => l.id === preCadastroSelecionado.loja_atuante_id)?.nome ||
                      '-'}
                  </p>
                  <p>
                    <strong>Cargo Pretendido:</strong>{' '}
                    {preCadastroSelecionado.expand?.cargo_id?.nome ||
                      cargos.find((cg) => cg.id === preCadastroSelecionado.cargo_id)?.nome ||
                      '-'}
                  </p>
                  <p>
                    <strong>Enviado em:</strong>{' '}
                    {formatarDataBR(preCadastroSelecionado.created || '')}
                  </p>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 flex items-center justify-between sm:justify-between w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalVisualizarAberto(false)}
            >
              Fechar
            </Button>

            {preCadastroSelecionado &&
              (isAdmin || can('colaboradores', 'editar') || can('colaboradores', 'criar')) && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setModalVisualizarAberto(false)
                      handleAbrirRejeicao(preCadastroSelecionado)
                    }}
                    className="bg-red-50 text-red-800 border-red-300 hover:bg-red-100 text-xs"
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1" />
                    Rejeitar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setModalVisualizarAberto(false)
                      handleAbrirAprovacao(preCadastroSelecionado)
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    <Check className="w-3.5 h-3.5 mr-1" />
                    Aprovar Admissão
                  </Button>
                </div>
              )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL APROVAR PRÉ-CADASTRO */}
      <Dialog open={modalAprovarAberto} onOpenChange={setModalAprovarAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
              Aprovar Admissão de Colaborador
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Confirme os dados de contratação para ativar{' '}
              <strong>{preCadastroSelecionado?.nome_completo}</strong> no quadro oficial de
              colaboradores.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmarAprovacao} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Data de Admissão Oficial *
              </Label>
              <Input
                type="date"
                required
                value={paraDataInput(dadosAprovacao.data_admissao)}
                onChange={(e) =>
                  setDadosAprovacao({ ...dadosAprovacao, data_admissao: e.target.value })
                }
                className="text-xs mt-1 h-9"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Loja Atuante (Trabalho)
                </Label>
                <Select
                  value={dadosAprovacao.loja_atuante_id}
                  onValueChange={(val) =>
                    setDadosAprovacao({ ...dadosAprovacao, loja_atuante_id: val })
                  }
                >
                  <SelectTrigger className="text-xs mt-1 h-9">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojas.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.codigo} - {l.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Loja de Registro (CTPS)
                </Label>
                <Select
                  value={dadosAprovacao.loja_registro_id}
                  onValueChange={(val) =>
                    setDadosAprovacao({ ...dadosAprovacao, loja_registro_id: val })
                  }
                >
                  <SelectTrigger className="text-xs mt-1 h-9">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojas.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.codigo} - {l.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700">Cargo Efetivo</Label>
                <Select
                  value={dadosAprovacao.cargo_id}
                  onValueChange={(val) => {
                    const cg = cargos.find((c) => c.id === val)
                    const ehGer = (cg?.nome || '').toLowerCase().includes('gerente')
                    setDadosAprovacao({
                      ...dadosAprovacao,
                      cargo_id: val,
                      cargo_confianca: ehGer ? true : dadosAprovacao.cargo_confianca,
                    })
                  }}
                >
                  <SelectTrigger className="text-xs mt-1 h-9">
                    <SelectValue placeholder="Selecione o cargo" />
                  </SelectTrigger>
                  <SelectContent>
                    {cargos
                      .filter((c) => c.ativo)
                      .map((cg) => (
                        <SelectItem key={cg.id} value={cg.id}>
                          {cg.nome}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Cargo de confiança? *
                </Label>
                <Select
                  value={dadosAprovacao.cargo_confianca ? 'sim' : 'nao'}
                  onValueChange={(v) =>
                    setDadosAprovacao({ ...dadosAprovacao, cargo_confianca: v === 'sim' })
                  }
                >
                  <SelectTrigger className="text-xs mt-1 h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nao">Não</SelectItem>
                    <SelectItem value="sim">Sim</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">
                  Contrato de Experiência?
                </Label>
                <input
                  type="checkbox"
                  checked={dadosAprovacao.contrato_experiencia}
                  onChange={(e) =>
                    setDadosAprovacao({ ...dadosAprovacao, contrato_experiencia: e.target.checked })
                  }
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
              </div>

              {dadosAprovacao.contrato_experiencia && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <div>
                    <Label className="text-[11px] text-slate-600">1ª Prorrogação (Opcional)</Label>
                    <Input
                      type="date"
                      value={paraDataInput(dadosAprovacao.primeira_prorrogacao)}
                      onChange={(e) =>
                        setDadosAprovacao({
                          ...dadosAprovacao,
                          primeira_prorrogacao: e.target.value,
                        })
                      }
                      className="text-xs mt-1 h-8"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-slate-600">2ª Prorrogação (Opcional)</Label>
                    <Input
                      type="date"
                      value={paraDataInput(dadosAprovacao.segunda_prorrogacao)}
                      onChange={(e) =>
                        setDadosAprovacao({
                          ...dadosAprovacao,
                          segunda_prorrogacao: e.target.value,
                        })
                      }
                      className="text-xs mt-1 h-8"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Observações de Admissão
              </Label>
              <Input
                placeholder="Ex: Aprovado após entrevista e conferência de docs"
                value={dadosAprovacao.observacoes}
                onChange={(e) =>
                  setDadosAprovacao({ ...dadosAprovacao, observacoes: e.target.value })
                }
                className="text-xs mt-1 h-9"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalAprovarAberto(false)}
                disabled={processandoAcao}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={processandoAcao}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                {processandoAcao ? 'Aprovando...' : 'Confirmar Aprovação'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL REJEITAR PRÉ-CADASTRO */}
      <Dialog open={modalRejeitarAberto} onOpenChange={setModalRejeitarAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-red-900 flex items-center gap-2">
              <XCircle className="w-5 h-5 text-red-600" />
              Rejeitar Pré-Cadastro
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Informe o motivo da rejeição do cadastro de{' '}
              <strong>{preCadastroSelecionado?.nome_completo}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmarRejeicao} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-700">Motivo da Rejeição *</Label>
              <textarea
                required
                rows={3}
                placeholder="Ex: Desistência do candidato, documentação com divergência..."
                value={motivoRejeicao}
                onChange={(e) => setMotivoRejeicao(e.target.value)}
                className="w-full text-xs rounded-md border border-slate-300 p-2 focus:ring-1 focus:ring-red-500 focus:border-red-500 mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalRejeitarAberto(false)}
                disabled={processandoAcao}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={processandoAcao}
                className="bg-red-600 hover:bg-red-700 text-white text-xs"
              >
                {processandoAcao ? 'Rejeitando...' : 'Confirmar Rejeição'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default ColaboradoresLista
