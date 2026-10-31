import React, { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import {
  User,
  FileText,
  History,
  CalendarCheck,
  Palmtree,
  FileSpreadsheet,
  ArrowLeft,
  Edit3,
  Plus,
  Trash2,
  Calendar,
  Building,
  Briefcase,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle,
  Clock,
  UploadCloud,
  File,
  DollarSign,
  TrendingUp,
  MapPin,
  Filter,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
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
import type {
  Colaborador,
  ContratoTrabalho,
  FolgaMovimento,
  FeriasPeriodo,
  FeriasEvento,
  DocumentoColaborador,
  Cargo,
  Loja,
  Empresa,
  TipoMovimentoFolga,
  ColaboradorMovimentacao,
  TipoColaboradorMovimentacao,
  PoliticaLojaPerfil,
} from '@/types'
import { findPoliticaPorLojaEPerfil } from '@/services/politicaSalarial'
import { alinharFolhasEmPreenchimentoColaborador } from '@/services/ponto'
import {
  getColaboradorById,
  updateColaborador,
  inativarColaborador,
  reativarColaborador,
  derivarStatusColaborador,
  listContratosByColaborador,
  createContrato,
  updateContrato,
  deleteContrato,
  listSituacoesContrato,
  listFolgasByColaborador,
  createFolgaMovimento,
  deleteFolgaMovimento,
  calcularSaldoFolgas,
  listFeriasPeriodosByColaborador,
  createFeriasPeriodo,
  updateFeriasPeriodo,
  deleteFeriasPeriodo,
  listFeriasEventos,
  createFeriasEvento,
  deleteFeriasEvento,
  derivarSituacaoFeriasPeriodo,
  listDocumentosByColaborador,
  uploadDocumento,
  updateDocumentoColaborador,
  deleteDocumento,
  listCargos,
  listMovimentacoesByColaborador,
  createColaboradorMovimentacao,
  updateColaboradorMovimentacao,
  deleteColaboradorMovimentacao,
  listTiposMovimentacaoRH,
  AuxiliarRHItem,
  listTiposDocumentos,
  TipoDocumentoRH,
  hardDeleteColaborador,
} from '@/services/rh'
import { formatarDataBR, getNomeCurtoLoja, paraDataInput } from '@/lib/formatters'
import {
  limparCpf,
  formatarCpf,
  validarCpf,
  capitalizarNome,
  formatarTelefone,
  limparCep,
  formatarCep,
} from '@/lib/capitalizacao'
import { calcularStatusContrato } from '@/lib/contratos'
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

export const ColaboradorDetalhe: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, perfil, isAdmin, hasAccessRH, canViewSensibleRHData, can } = useAuth()
  const { toast } = useToast()
  const [modalHardDeleteAberto, setModalHardDeleteAberto] = useState(false)
  const [excluindoHard, setExcluindoHard] = useState(false)

  const [colaborador, setColaborador] = useState<Colaborador | null>(null)
  const [loading, setLoading] = useState(true)
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [politicaHerdada, setPoliticaHerdada] = useState<PoliticaLojaPerfil | null>(null)
  const [loadingPoliticaHerdada, setLoadingPoliticaHerdada] = useState(false)
  const [lojas, setLojas] = useState<Loja[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [exibirSensivel, setExibirSensivel] = useState(false)

  // Sub-entidades
  const [contratos, setContratos] = useState<ContratoTrabalho[]>([])
  const [situacoesContrato, setSituacoesContrato] = useState<AuxiliarRHItem[]>([])
  const [tiposMovimentacaoAux, setTiposMovimentacaoAux] = useState<AuxiliarRHItem[]>([])
  const [filtroContratos, setFiltroContratos] = useState<'ativos' | 'inativos' | 'todos'>('ativos')
  const [contratoParaExcluir, setContratoParaExcluir] = useState<string | null>(null)
  const [contratoEmEdicaoId, setContratoEmEdicaoId] = useState<string | null>(null)

  const [movimentacoes, setMovimentacoes] = useState<ColaboradorMovimentacao[]>([])
  const [movimentacaoEmEdicaoId, setMovimentacaoEmEdicaoId] = useState<string | null>(null)
  const [movArquivoUpload, setMovArquivoUpload] = useState<File | null>(null)
  const [movimentacaoParaExcluir, setMovimentacaoParaExcluir] =
    useState<ColaboradorMovimentacao | null>(null)
  const [justificativaExclusaoMov, setJustificativaExclusaoMov] = useState('')
  const [excluindoMovimentacao, setExcluindoMovimentacao] = useState(false)

  const [folgas, setFolgas] = useState<FolgaMovimento[]>([])
  const [feriasPeriodos, setFeriasPeriodos] = useState<FeriasPeriodo[]>([])
  const [feriasEventos, setFeriasEventos] = useState<FeriasEvento[]>([])
  const [documentos, setDocumentos] = useState<DocumentoColaborador[]>([])

  // Filtros de Movimentação
  const [filtroTipoMov, setFiltroTipoMov] = useState<string>('all')
  const [filtroDataInicioMov, setFiltroDataInicioMov] = useState<string>('')
  const [filtroDataFimMov, setFiltroDataFimMov] = useState<string>('')

  // Modais
  const [modalEdicaoAberto, setModalEdicaoAberto] = useState(false)
  const [modalContratoAberto, setModalContratoAberto] = useState(false)
  const [modalMovimentacaoAberto, setModalMovimentacaoAberto] = useState(false)
  const [modalFolgaAberto, setModalFolgaAberto] = useState(false)
  const [modalFeriasPeriodoAberto, setModalFeriasPeriodoAberto] = useState(false)
  const [modalFeriasEventoAberto, setModalFeriasEventoAberto] = useState(false)
  const [modalDocAberto, setModalDocAberto] = useState(false)

  // Form States
  const [editColabData, setEditColabData] = useState<Partial<Colaborador>>({})
  const [buscandoCepEdicao, setBuscandoCepEdicao] = useState(false)
  const [camposEditadosManualmente, setCamposEditadosManualmente] = useState<
    Record<string, boolean>
  >({})

  // Busca automática de CEP via ViaCEP para Edição
  const handleBuscarCepEdicao = async (cepParaBuscar: string) => {
    const limpo = limparCep(cepParaBuscar)
    if (limpo.length !== 8) return

    try {
      setBuscandoCepEdicao(true)
      const res = await fetch(`https://viacep.com.br/ws/${limpo}/json/`)
      const data = await res.json()

      if (!data.erro) {
        setEditColabData((prev) => ({
          ...prev,
          endereco: camposEditadosManualmente.endereco
            ? prev.endereco
            : data.logradouro
              ? capitalizarNome(data.logradouro)
              : prev.endereco,
          bairro: camposEditadosManualmente.bairro
            ? prev.bairro
            : data.bairro
              ? capitalizarNome(data.bairro)
              : prev.bairro,
          cidade: camposEditadosManualmente.cidade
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
      setBuscandoCepEdicao(false)
    }
  }
  // Modal de confirmação de Reativação (Correção vs Recontratação)
  const [modalReativacaoAberto, setModalReativacaoAberto] = useState(false)
  const [tipoReativacaoEscolhida, setTipoReativacaoEscolhida] = useState<
    'correcao' | 'recontratacao'
  >('correcao')
  const [motivoReativacao, setMotivoReativacao] = useState('')
  const [salvandoReativacao, setSalvandoReativacao] = useState(false)
  const [contratoForm, setContratoForm] = useState<Partial<ContratoTrabalho>>({
    situacao: 'Ativo',
    contrato_experiencia: true,
  })
  const [movimentacaoForm, setMovimentacaoForm] = useState<Partial<ColaboradorMovimentacao>>({
    tipo: 'Transferência de Loja Atuante',
    data_vigencia: new Date().toISOString().split('T')[0],
  })
  const [folgaForm, setFolgaForm] = useState<Partial<FolgaMovimento>>({
    tipo: 'Crédito de folga',
    qtd_dias: 1,
    data: new Date().toISOString().split('T')[0],
  })
  const [periodoForm, setPeriodoForm] = useState<Partial<FeriasPeriodo>>({
    situacao: 'Dentro do prazo',
    dias_direito: 30,
  })
  const [eventoForm, setEventoForm] = useState<Partial<FeriasEvento>>({
    dias_planejados: 30,
    venda_abono_dias: 0,
  })
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docDescricao, setDocDescricao] = useState('')
  const [docTipo, setDocTipo] = useState<string>('')
  const [docTipoId, setDocTipoId] = useState<string>('')
  const [modalEditarDocAberto, setModalEditarDocAberto] = useState(false)
  const [documentoEmEdicao, setDocumentoEmEdicao] = useState<DocumentoColaborador | null>(null)
  const [editDocDescricao, setEditDocDescricao] = useState('')
  const [editDocTipoId, setEditDocTipoId] = useState('')
  const [editDocArquivoNovo, setEditDocArquivoNovo] = useState<File | null>(null)
  const [salvandoDocEdicao, setSalvandoDocEdicao] = useState(false)
  const [modalEditarFeriasAberto, setModalEditarFeriasAberto] = useState(false)
  const [periodoFeriasEmEdicao, setPeriodoFeriasEmEdicao] = useState<FeriasPeriodo | null>(null)
  const [periodoParaExcluir, setPeriodoParaExcluir] = useState<FeriasPeriodo | null>(null)
  const [excluindoPeriodo, setExcluindoPeriodo] = useState(false)
  const [feriasForm, setFeriasForm] = useState<Partial<FeriasPeriodo>>({})
  const [tiposDocsCadastrados, setTiposDocsCadastrados] = useState<TipoDocumentoRH[]>([])

  const carregarTudo = async () => {
    if (!id) return
    try {
      setLoading(true)
      const [
        colab,
        cList,
        todosCargos,
        lList,
        empList,
        contrList,
        sitContratos,
        movList,
        fList,
        pList,
        evList,
        dList,
        tiposMovList,
        tiposDocsList,
      ] = await Promise.all([
        getColaboradorById(id),
        listCargos(true),
        listCargos(false),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        pb.collection('empresas').getFullList<Empresa>({ sort: 'nome_fantasia' }),
        listContratosByColaborador(id, true), // incluir todos para filtro na aba
        listSituacoesContrato(true),
        listMovimentacoesByColaborador(id, {
          tipo: filtroTipoMov,
          dataInicio: filtroDataInicioMov,
          dataFim: filtroDataFimMov,
        }),
        listFolgasByColaborador(id),
        listFeriasPeriodosByColaborador(id),
        listFeriasEventos(),
        listDocumentosByColaborador(id),
        listTiposMovimentacaoRH(false), // todos para mapear histórico, filtrando ativos no form
        listTiposDocumentos(false).catch(() => []),
      ])
      setColaborador(colab)
      setEditColabData({
        ...colab,
        contato_emergencia: colab.contato_emergencia || '',
        telefone_emergencia: colab.telefone_emergencia || '',
      })
      setCargos(cList)

      // Se o colaborador tem um cargo legado/inativo, incluir no seletor de edição para não perder a seleção
      if (colab.cargo_id && !cList.some((c) => c.id === colab.cargo_id)) {
        const cargoInativo = todosCargos.find((c) => c.id === colab.cargo_id)
        if (cargoInativo) {
          setCargos([cargoInativo, ...cList])
        }
      }

      // Carregar política salarial herdada da loja + perfil do colaborador (buscar no conjunto total para resolver legados também)
      const cargoColab = todosCargos.find((c) => c.id === colab.cargo_id)
      const perfilChave = cargoColab?.perfil_politica_chave
      if (colab.loja_atuante_id && perfilChave) {
        setLoadingPoliticaHerdada(true)
        findPoliticaPorLojaEPerfil(colab.loja_atuante_id, perfilChave)
          .then((pol) => setPoliticaHerdada(pol))
          .catch((e) => console.warn('Erro ao herdar política salarial:', e))
          .finally(() => setLoadingPoliticaHerdada(false))
      } else {
        setPoliticaHerdada(null)
      }

      setLojas(lList)
      setEmpresas(empList)
      setContratos(contrList)
      setSituacoesContrato(sitContratos)
      setTiposMovimentacaoAux(tiposMovList)
      setMovimentacoes(movList)
      setFolgas(fList)
      setFeriasPeriodos(pList)
      // filtrar eventos apenas dos períodos desse colaborador
      const periodoIds = new Set(pList.map((p) => p.id))
      setFeriasEventos(evList.filter((e) => periodoIds.has(e.periodo_id)))
      setDocumentos(dList)
      setTiposDocsCadastrados(tiposDocsList)
      const ativosDocs = tiposDocsList.filter((t) => t.ativo)
      if (ativosDocs.length > 0 && !docTipoId) {
        setDocTipoId(ativosDocs[0].id)
        setDocTipo(ativosDocs[0].nome)
      }
    } catch (err: any) {
      console.error('Erro ao carregar dados do colaborador:', err)
      toast({
        title: 'Erro ao carregar colaborador',
        description: err?.message || 'Registro não encontrado.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarTudo()
  }, [id, filtroTipoMov, filtroDataInicioMov, filtroDataFimMov])

  // Cálculos de Folga
  const saldoFolgas = calcularSaldoFolgas(folgas)

  // Salvar Edição de Dados Pessoais (com propagação para contrato vigente e data_rescisao obrigatória)
  const handleSalvarEdicaoColab = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !colaborador) return

    const situacaoAnterior = colaborador.situacao || 'Ativo'
    const situacaoFinal = editColabData.situacao || 'Ativo'
    // Previne perda acidental da data_rescisao: se o banco tem e o form não foi preenchido, preserva
    const rescisaoBruta =
      editColabData.data_rescisao !== undefined
        ? editColabData.data_rescisao?.trim()
        : colaborador.data_rescisao?.trim()
    const rescisaoFinal = rescisaoBruta ? paraDataInput(rescisaoBruta) : ''

    // Requisito 2 & 4: Bloquear inativação sem Data de Rescisão com mensagem explícita
    if (situacaoFinal === 'Inativo' && !rescisaoFinal) {
      toast({
        title: 'Data de Rescisão obrigatória',
        description: 'Data de Rescisão é obrigatória para inativar o colaborador',
        variant: 'destructive',
      })
      return
    }

    // Cenário: Transição Inativo -> Ativo (Reativação)
    if (situacaoAnterior === 'Inativo' && situacaoFinal === 'Ativo') {
      // Abre diálogo para usuário escolher se é correção ou recontratação
      setTipoReativacaoEscolhida('correcao')
      setMotivoReativacao('')
      setModalReativacaoAberto(true)
      return
    }

    // Cenário: Transição Ativo -> Inativo (Inativação Centralizada)
    if (situacaoFinal === 'Inativo') {
      try {
        await inativarColaborador(id, rescisaoFinal, {
          motivo: 'Inativação via Editar Cadastro',
          responsavelId: user?.id,
        })
        // Atualiza os demais campos cadastrais
        const payloadDemaisCampos: Partial<Colaborador> = {
          nome_completo: editColabData.nome_completo,
          cargo_id: editColabData.cargo_id || '',
          cargo_confianca: Boolean(editColabData.cargo_confianca),
          loja_atuante_id: editColabData.loja_atuante_id || '',
          loja_registro_id: editColabData.loja_registro_id || '',
          cpf: editColabData.cpf || '',
          rg: editColabData.rg || '',
          ctps: editColabData.ctps || '',
          ctps_numero: editColabData.ctps_numero || '',
          ctps_serie: editColabData.ctps_serie || '',
          pis: editColabData.pis || '',
          nacionalidade: editColabData.nacionalidade || '',
          celular: editColabData.celular || '',
          email: editColabData.email || '',
          endereco: editColabData.endereco || '',
          endereco_numero: editColabData.endereco_numero || '',
          complemento: editColabData.complemento || '',
          bairro: editColabData.bairro || '',
          cidade: editColabData.cidade || '',
          cep: editColabData.cep || '',
          estado_civil: editColabData.estado_civil,
          contato_emergencia: String(editColabData.contato_emergencia || '').trim(),
          telefone_emergencia: String(editColabData.telefone_emergencia || '').trim(),
          nome_mae: editColabData.nome_mae || '',
          data_admissao: editColabData.data_admissao
            ? paraDataInput(editColabData.data_admissao)
            : '',
          data_nascimento: editColabData.data_nascimento
            ? paraDataInput(editColabData.data_nascimento)
            : '',
        }
        await updateColaborador(id, payloadDemaisCampos)

        toast({ title: 'Colaborador inativado com sucesso!' })
        setModalEdicaoAberto(false)
        await carregarTudo()
        return
      } catch (err: any) {
        toast({
          title: 'Erro ao inativar colaborador',
          description: err?.message || 'Falha ao processar rescisão.',
          variant: 'destructive',
        })
        return
      }
    }

    // Cenário: Colaborador continua Ativo ou continua Inativo (apenas salvando alterações cadastrais)
    const cpfLimpoEdit = limparCpf(editColabData.cpf)
    if (cpfLimpoEdit) {
      if (cpfLimpoEdit.length !== 11 || !validarCpf(cpfLimpoEdit)) {
        toast({
          title: 'CPF incompleto ou inválido',
          description: 'O CPF precisa ter 11 dígitos válidos (ou ser deixado em branco).',
          variant: 'destructive',
        })
        return
      }
    }

    try {
      const payloadColab: Partial<Colaborador> = {
        nome_completo: editColabData.nome_completo,
        cargo_id: editColabData.cargo_id || '',
        loja_atuante_id: editColabData.loja_atuante_id || '',
        loja_registro_id: editColabData.loja_registro_id || '',
        cpf: cpfLimpoEdit ? formatarCpf(cpfLimpoEdit) : '',
        rg: editColabData.rg || '',
        ctps: editColabData.ctps || '',
        ctps_numero: editColabData.ctps_numero || '',
        ctps_serie: editColabData.ctps_serie || '',
        pis: editColabData.pis || '',
        nacionalidade: editColabData.nacionalidade || '',
        celular: editColabData.celular || '',
        email: editColabData.email || '',
        endereco: editColabData.endereco || '',
        endereco_numero: editColabData.endereco_numero || '',
        complemento: editColabData.complemento || '',
        bairro: editColabData.bairro || '',
        cidade: editColabData.cidade || '',
        cep: editColabData.cep || '',
        estado_civil: editColabData.estado_civil,
        possui_filhos: editColabData.possui_filhos,
        qtd_filhos: editColabData.qtd_filhos,
        contato_emergencia: String(editColabData.contato_emergencia || '').trim(),
        telefone_emergencia: String(editColabData.telefone_emergencia || '').trim(),
        nome_mae: editColabData.nome_mae || '',
        cargo_confianca: Boolean(editColabData.cargo_confianca),
        situacao: situacaoFinal,
        // Ao definir 'Ativo', limpar data_rescisao explicitamente ('')
        data_rescisao:
          situacaoFinal === 'Ativo'
            ? ''
            : rescisaoFinal ||
              (situacaoFinal === 'Inativo' ? colaborador.data_rescisao : undefined),
        data_admissao: editColabData.data_admissao
          ? paraDataInput(editColabData.data_admissao)
          : undefined,
        data_nascimento: editColabData.data_nascimento
          ? paraDataInput(editColabData.data_nascimento)
          : undefined,
      }

      await updateColaborador(id, payloadColab)

      // Se a loja atuante foi alterada, realinha imediatamente as folhas em preenchimento (em duplicidade defensiva com o hook backend)
      if (
        editColabData.loja_atuante_id &&
        editColabData.loja_atuante_id !== colaborador.loja_atuante_id
      ) {
        try {
          await alinharFolhasEmPreenchimentoColaborador({
            colaboradorId: id,
            novaLojaId: editColabData.loja_atuante_id,
            motivoAcao: 'Edição de cadastro do colaborador',
            usuarioId: user?.id,
          })
        } catch (errAlinhar) {
          console.warn('Alinhamento de folhas pelo client:', errAlinhar)
        }
      }

      toast({ title: 'Dados atualizados com sucesso' })
      setModalEdicaoAberto(false)
      await carregarTudo()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar dados',
        description: err?.message || 'Falha ao salvar.',
        variant: 'destructive',
      })
    }
  }

  // Execução da Reativação Confirmada
  const handleConfirmarReativacao = async () => {
    if (!id || !colaborador) return
    try {
      setSalvandoReativacao(true)
      await reativarColaborador(id, {
        tipoReativacao: tipoReativacaoEscolhida,
        motivo:
          motivoReativacao ||
          (tipoReativacaoEscolhida === 'correcao' ? 'Correção de engano' : 'Recontratação'),
        responsavelId: user?.id,
        novoCargoId: editColabData.cargo_id,
        novaLojaAtuanteId: editColabData.loja_atuante_id,
        novaLojaRegistroId: editColabData.loja_registro_id,
      })

      // Salvar os demais campos do cadastro editados no formulário
      const payloadDemaisCampos: Partial<Colaborador> = {
        nome_completo: editColabData.nome_completo,
        cargo_id: editColabData.cargo_id || '',
        loja_atuante_id: editColabData.loja_atuante_id || '',
        loja_registro_id: editColabData.loja_registro_id || '',
        cpf: editColabData.cpf || '',
        rg: editColabData.rg || '',
        ctps: editColabData.ctps || '',
        ctps_numero: editColabData.ctps_numero || '',
        ctps_serie: editColabData.ctps_serie || '',
        pis: editColabData.pis || '',
        nacionalidade: editColabData.nacionalidade || '',
        celular: editColabData.celular || '',
        email: editColabData.email || '',
        endereco: editColabData.endereco || '',
        endereco_numero: editColabData.endereco_numero || '',
        complemento: editColabData.complemento || '',
        bairro: editColabData.bairro || '',
        cidade: editColabData.cidade || '',
        cep: editColabData.cep || '',
        estado_civil: editColabData.estado_civil,
        contato_emergencia: String(editColabData.contato_emergencia || '').trim(),
        telefone_emergencia: String(editColabData.telefone_emergencia || '').trim(),
        nome_mae: editColabData.nome_mae || '',
        cargo_confianca: Boolean(editColabData.cargo_confianca),
        possui_filhos: editColabData.possui_filhos,
        qtd_filhos: editColabData.qtd_filhos,
        data_admissao: editColabData.data_admissao
          ? paraDataInput(editColabData.data_admissao)
          : undefined,
        data_nascimento: editColabData.data_nascimento
          ? paraDataInput(editColabData.data_nascimento)
          : undefined,
      }
      await updateColaborador(id, payloadDemaisCampos)

      toast({
        title: 'Colaborador reativado com sucesso!',
        description:
          tipoReativacaoEscolhida === 'correcao'
            ? 'Data de rescisão removida e status retornado para Ativo.'
            : 'Novo vínculo criado preservando o histórico anterior.',
      })

      setModalReativacaoAberto(false)
      setModalEdicaoAberto(false)
      await carregarTudo()
    } catch (err: any) {
      toast({
        title: 'Erro ao reativar colaborador',
        description: err?.message || 'Falha ao reativar.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoReativacao(false)
    }
  }

  // Abrir Modal de Nova Movimentação pré-preenchendo valores "anteriores"
  const handleAbrirNovaMovimentacao = (tipoInicial?: TipoColaboradorMovimentacao) => {
    const tipoAtivoValido =
      tiposMovimentacaoAux.find((tm) => tm.ativo && tm.nome === tipoInicial)?.nome ||
      tiposMovimentacaoAux.find((tm) => tm.ativo)?.nome ||
      tipoInicial ||
      'Transferência de Loja Atuante'
    const t = tipoAtivoValido
    // Descobrir CNPJ atual a partir da loja de registro ou atuante
    const lojaReg = lojas.find((l) => l.id === colaborador?.loja_registro_id)
    const lojaAtu = lojas.find((l) => l.id === colaborador?.loja_atuante_id)
    const cnpjAtualId = lojaReg?.empresa_id || lojaAtu?.empresa_id

    setMovimentacaoEmEdicaoId(null)
    setMovArquivoUpload(null)
    setMovimentacaoForm({
      tipo: t,
      data_vigencia: new Date().toISOString().split('T')[0],
      colaborador_id: id,
      cargo_anterior_id: colaborador?.cargo_id,
      loja_atuante_anterior_id: colaborador?.loja_atuante_id,
      loja_registro_anterior_id: colaborador?.loja_registro_id,
      cnpj_anterior_id: cnpjAtualId,
    })
    setModalMovimentacaoAberto(true)
  }

  const handleAbrirEditarMovimentacao = (mov: ColaboradorMovimentacao) => {
    setMovimentacaoEmEdicaoId(mov.id)
    setMovArquivoUpload(null)
    setMovimentacaoForm({
      tipo: mov.tipo,
      data_vigencia: paraDataInput(mov.data_vigencia),
      colaborador_id: mov.colaborador_id,
      cargo_anterior_id: mov.cargo_anterior_id,
      cargo_novo_id: mov.cargo_novo_id,
      loja_atuante_anterior_id: mov.loja_atuante_anterior_id,
      loja_atuante_nova_id: mov.loja_atuante_nova_id,
      loja_registro_anterior_id: mov.loja_registro_anterior_id,
      loja_registro_nova_id: mov.loja_registro_nova_id,
      cnpj_anterior_id: mov.cnpj_anterior_id,
      cnpj_novo_id: mov.cnpj_novo_id,
      jornada_anterior: mov.jornada_anterior,
      jornada_nova: mov.jornada_nova,
      motivo: mov.motivo,
      observacoes: mov.observacoes,
      documento_id: mov.documento_id,
    })
    setModalMovimentacaoAberto(true)
  }

  // Trocar tipo na criação de movimentação mantendo os anteriores atualizados
  const handleMudarTipoMovimentacao = (tipo: TipoColaboradorMovimentacao) => {
    const lojaReg = lojas.find((l) => l.id === colaborador?.loja_registro_id)
    const lojaAtu = lojas.find((l) => l.id === colaborador?.loja_atuante_id)
    const cnpjAtualId = lojaReg?.empresa_id || lojaAtu?.empresa_id

    setMovimentacaoForm((prev) => ({
      ...prev,
      tipo,
      cargo_anterior_id: colaborador?.cargo_id,
      loja_atuante_anterior_id: colaborador?.loja_atuante_id,
      loja_registro_anterior_id: colaborador?.loja_registro_id,
      cnpj_anterior_id: cnpjAtualId,
    }))
  }

  // Salvar Movimentação com Sincronização
  const handleSalvarMovimentacao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !movimentacaoForm.tipo || !movimentacaoForm.data_vigencia) {
      toast({
        title: 'Preencha os campos obrigatórios',
        description: 'Tipo e data de vigência são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      let documentoIdVinculado = movimentacaoForm.documento_id

      // Se o usuário selecionou um arquivo diretamente no formulário de movimentação:
      if (movArquivoUpload) {
        const desc = `Movimentação - ${movimentacaoForm.tipo} - ${formatarData(movimentacaoForm.data_vigencia)}`
        const docCriado = await uploadDocumento(id, movArquivoUpload, desc, 'Outro')
        documentoIdVinculado = docCriado.id
      }

      const payload = {
        ...movimentacaoForm,
        documento_id: documentoIdVinculado,
        colaborador_id: id,
        responsavel_id: user?.id,
      }

      if (movimentacaoEmEdicaoId) {
        await updateColaboradorMovimentacao(movimentacaoEmEdicaoId, payload)
        toast({
          title: 'Movimentação atualizada com sucesso!',
          description: 'As alterações na movimentação foram registradas na auditoria.',
        })
      } else {
        await createColaboradorMovimentacao(
          payload,
          true, // sincronizar cadastro-mestre
        )

        // Se informou loja atuante nova na movimentação, realinha folhas em preenchimento (defesa no frontend)
        if (
          movimentacaoForm.loja_atuante_nova_id &&
          movimentacaoForm.loja_atuante_nova_id !== colaborador?.loja_atuante_id
        ) {
          try {
            await alinharFolhasEmPreenchimentoColaborador({
              colaboradorId: id,
              novaLojaId: movimentacaoForm.loja_atuante_nova_id,
              motivoAcao: `Movimentação registrada: ${movimentacaoForm.tipo || 'Transferência'}`,
              usuarioId: user?.id,
            })
          } catch (errAlinharMov) {
            console.warn('Alinhamento de folhas via movimentação pelo client:', errAlinharMov)
          }
        }

        toast({
          title: 'Movimentação registrada com sucesso!',
          description: 'O histórico foi salvo e os dados atuais do colaborador foram atualizados.',
        })
      }

      setModalMovimentacaoAberto(false)
      setMovimentacaoEmEdicaoId(null)
      setMovArquivoUpload(null)
      carregarTudo()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar movimentação',
        description: err?.message || 'Falha ao salvar no banco.',
        variant: 'destructive',
      })
    }
  }

  const handleAbrirExcluirMovimentacao = (mov: ColaboradorMovimentacao) => {
    setMovimentacaoParaExcluir(mov)
    setJustificativaExclusaoMov('')
  }

  const handleConfirmarExclusaoMovimentacao = async () => {
    if (!movimentacaoParaExcluir || !justificativaExclusaoMov.trim()) return

    setExcluindoMovimentacao(true)
    try {
      const res = await deleteColaboradorMovimentacao(movimentacaoParaExcluir.id, {
        justificativa: justificativaExclusaoMov.trim(),
        responsavelId: user?.id,
        softDelete: true,
      })

      if (res.reversao.revertido && res.reversao.camposRevertidos.length > 0) {
        toast({
          title: 'Movimentação excluída e cadastro revertido!',
          description: res.reversao.camposRevertidos.join('; '),
        })
      } else {
        toast({
          title: 'Movimentação excluída com sucesso',
          description: 'A ação foi registrada na auditoria do RH.',
        })
      }

      setMovimentacaoParaExcluir(null)
      setJustificativaExclusaoMov('')
      await carregarTudo()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir movimentação',
        description: err?.message || 'Não foi possível excluir a movimentação.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoMovimentacao(false)
    }
  }

  // Contratos CRUD
  const handleAbrirNovoContrato = () => {
    setContratoEmEdicaoId(null)
    setContratoForm({
      situacao: 'Ativo',
      contrato_experiencia: true,
      data_inicio: new Date().toISOString().split('T')[0],
      primeira_prorrogacao: '',
      segunda_prorrogacao: '',
      data_rescisao: '',
      observacoes: '',
      situacao_id: '',
    })
    setModalContratoAberto(true)
  }

  const handleAbrirEditarContrato = (contrato: ContratoTrabalho) => {
    setContratoEmEdicaoId(contrato.id)
    // Busca situacao_id correspondente ou pela coleção de situações
    const matchedSit = situacoesContrato.find(
      (s) => s.id === contrato.situacao_id || s.nome === contrato.situacao,
    )
    setContratoForm({
      data_inicio: paraDataInput(contrato.data_inicio),
      contrato_experiencia: contrato.contrato_experiencia ?? true,
      primeira_prorrogacao: paraDataInput(contrato.primeira_prorrogacao),
      segunda_prorrogacao: paraDataInput(contrato.segunda_prorrogacao),
      situacao: contrato.situacao || 'Ativo',
      situacao_id: matchedSit?.id || contrato.situacao_id || '',
      data_rescisao: paraDataInput(contrato.data_rescisao || colaborador?.data_rescisao),
      observacoes: contrato.observacoes || '',
    })
    setModalContratoAberto(true)
  }

  const handleSalvarContrato = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !contratoForm.data_inicio) return

    // Se situacao_id estiver selecionado, sincronizar nome da situação
    let situacaoNome = contratoForm.situacao || 'Ativo'
    if (contratoForm.situacao_id) {
      const sitObj = situacoesContrato.find((s) => s.id === contratoForm.situacao_id)
      if (sitObj?.nome) {
        situacaoNome = sitObj.nome as any
      }
    }

    // Se a situação for Ativo, garantir explicitamente data_rescisao vazia
    const isAtivoStatus =
      situacaoNome === 'Ativo' || situacaoNome === 'Efetivado' || situacaoNome === 'Prorrogado'
    const dataRescisaoFormatada = isAtivoStatus
      ? ''
      : contratoForm.data_rescisao
        ? paraDataInput(contratoForm.data_rescisao)
        : ''

    const payload: Partial<ContratoTrabalho> = {
      ...contratoForm,
      situacao: situacaoNome,
      data_rescisao: dataRescisaoFormatada as any,
      data_inicio: paraDataInput(contratoForm.data_inicio),
      primeira_prorrogacao: contratoForm.primeira_prorrogacao
        ? paraDataInput(contratoForm.primeira_prorrogacao)
        : '',
      segunda_prorrogacao: contratoForm.segunda_prorrogacao
        ? paraDataInput(contratoForm.segunda_prorrogacao)
        : '',
    }

    try {
      if (contratoEmEdicaoId) {
        await updateContrato(contratoEmEdicaoId, payload)
        toast({ title: 'Contrato atualizado com sucesso' })
      } else {
        await createContrato({
          ...payload,
          colaborador_id: id,
        })
        toast({ title: 'Contrato registrado com sucesso' })
      }

      // Sincronização bidirecional: se o contrato foi inativado/rescindido, inativar o colaborador também
      if (situacaoNome === 'Inativo' || situacaoNome === 'Rescindido') {
        await updateColaborador(id, {
          situacao: 'Inativo',
          data_rescisao: dataRescisaoFormatada,
        })
      } else if (
        situacaoNome === 'Ativo' ||
        situacaoNome === 'Efetivado' ||
        situacaoNome === 'Prorrogado' ||
        situacaoNome === 'Experiência'
      ) {
        if (colaborador?.situacao === 'Inativo' || colaborador?.data_rescisao) {
          await updateColaborador(id, { situacao: 'Ativo', data_rescisao: '' as any })
        }
      }

      setModalContratoAberto(false)
      setContratoEmEdicaoId(null)
      setContratoForm({ situacao: 'Ativo', contrato_experiencia: true })
      await carregarTudo()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar contrato',
        description: err?.message || 'Falha ao salvar.',
        variant: 'destructive',
      })
    }
  }

  const handleConfirmarExclusaoContrato = async () => {
    if (!contratoParaExcluir) return
    try {
      await deleteContrato(contratoParaExcluir, true)
      toast({
        title: 'Contrato excluído com sucesso',
        description: 'O contrato foi marcado como excluído e mantido para auditoria.',
      })
      setContratoParaExcluir(null)
      if (id) {
        const updated = await listContratosByColaborador(id, true)
        setContratos(updated)
        // Se estava no filtro "ativos", muda para "inativos" para que o usuário veja imediatamente o contrato recém-excluído com o badge "Excluído"
        if (filtroContratos === 'ativos') {
          setFiltroContratos('inativos')
        }
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir contrato',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Folgas CRUD
  const handleSalvarFolga = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !folgaForm.data || !folgaForm.qtd_dias) return
    try {
      await createFolgaMovimento({
        ...folgaForm,
        colaborador_id: id,
        responsavel_id: user?.id,
      })
      toast({ title: 'Movimentação de folga registrada' })
      setModalFolgaAberto(false)
      setFolgaForm({
        tipo: 'Crédito de folga',
        qtd_dias: 1,
        data: new Date().toISOString().split('T')[0],
      })
      const updated = await listFolgasByColaborador(id)
      setFolgas(updated)
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar folga',
        description: err?.message || 'Falha ao salvar.',
        variant: 'destructive',
      })
    }
  }

  const handleExcluirFolga = async (fid: string) => {
    if (!window.confirm('Deseja estornar/excluir este lançamento de folga?')) return
    try {
      await deleteFolgaMovimento(fid)
      toast({ title: 'Movimento de folga removido' })
      setFolgas(folgas.filter((f) => f.id !== fid))
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  // Férias Período CRUD
  const handleSalvarPeriodo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !id ||
      !periodoForm.inicio_aquisitivo ||
      !periodoForm.fim_aquisitivo ||
      !periodoForm.limite_concessao
    )
      return
    try {
      await createFeriasPeriodo({
        ...periodoForm,
        colaborador_id: id,
      })
      toast({ title: 'Período aquisitivo registrado' })
      setModalFeriasPeriodoAberto(false)
      setPeriodoForm({ situacao: 'Dentro do prazo', dias_direito: 30 })
      const updated = await listFeriasPeriodosByColaborador(id)
      setFeriasPeriodos(updated)
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar período de férias',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Férias Evento CRUD
  const handleSalvarEvento = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!eventoForm.periodo_id) {
      toast({ title: 'Selecione o período aquisitivo de referência', variant: 'destructive' })
      return
    }
    try {
      await createFeriasEvento(eventoForm)
      toast({ title: 'Evento de férias registrado com sucesso' })
      setModalFeriasEventoAberto(false)
      setEventoForm({ dias_planejados: 30, venda_abono_dias: 0 })
      const allEv = await listFeriasEventos()
      const pIds = new Set(feriasPeriodos.map((p) => p.id))
      setFeriasEventos(allEv.filter((e) => pIds.has(e.periodo_id)))
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar evento de férias',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleExcluirEvento = async (evId: string) => {
    if (!window.confirm('Deseja excluir este evento de férias?')) return
    try {
      await deleteFeriasEvento(evId)
      toast({ title: 'Evento removido' })
      setFeriasEventos(feriasEventos.filter((e) => e.id !== evId))
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  // Upload Documento (Fonte única de tipo de documento)
  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !docFile) {
      toast({ title: 'Selecione um arquivo para enviar', variant: 'destructive' })
      return
    }
    try {
      const tipoSel = tiposDocsCadastrados.find((t) => t.id === docTipoId)
      const nomeTipo = tipoSel?.nome || docTipo || 'Outro'
      await uploadDocumento(id, docFile, docDescricao, nomeTipo, docTipoId || undefined)
      toast({ title: 'Documento anexado com sucesso' })
      setModalDocAberto(false)
      setDocFile(null)
      setDocDescricao('')
      const updated = await listDocumentosByColaborador(id)
      setDocumentos(updated)
    } catch (err: any) {
      toast({
        title: 'Erro ao anexar documento',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleAbrirEditarDoc = (doc: DocumentoColaborador) => {
    setDocumentoEmEdicao(doc)
    setEditDocDescricao(doc.descricao || '')
    // Se tiver tipo_documento_id direto usa ele, senão tenta achar pelo nome do tipo
    let tipoId = doc.tipo_documento_id || ''
    if (!tipoId && doc.tipo) {
      const found = tiposDocsCadastrados.find(
        (t) => t.nome.toLowerCase() === doc.tipo?.toLowerCase(),
      )
      if (found) tipoId = found.id
    }
    setEditDocTipoId(tipoId)
    setEditDocArquivoNovo(null)
    setModalEditarDocAberto(true)
  }

  const handleSalvarEditarDoc = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!documentoEmEdicao) return

    setSalvandoDocEdicao(true)
    try {
      const tipoObj = tiposDocsCadastrados.find((t) => t.id === editDocTipoId)
      await updateDocumentoColaborador(
        documentoEmEdicao.id,
        {
          descricao: editDocDescricao,
          tipo_documento_id: editDocTipoId || undefined,
          tipo: tipoObj?.nome || documentoEmEdicao.tipo,
        },
        editDocArquivoNovo,
      )
      toast({
        title: editDocArquivoNovo
          ? 'Arquivo substituído e auditado!'
          : 'Documento atualizado com sucesso!',
      })
      setModalEditarDocAberto(false)
      setDocumentoEmEdicao(null)
      setEditDocArquivoNovo(null)
      if (id) {
        const updated = await listDocumentosByColaborador(id)
        setDocumentos(updated)
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar documento',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSalvandoDocEdicao(false)
    }
  }

  const handleExcluirDoc = async (docId: string) => {
    if (!window.confirm('Deseja excluir este documento?')) return
    try {
      await deleteDocumento(docId)
      toast({ title: 'Documento excluído' })
      setDocumentos(documentos.filter((d) => d.id !== docId))
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir documento',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Abertura e cálculo dos 3 períodos de férias do período aquisitivo
  const handleAbrirEditarFerias = (p: FeriasPeriodo) => {
    setPeriodoFeriasEmEdicao(p)
    setFeriasForm({
      ...p,
      periodo1_inicio: paraDataInput(p.periodo1_inicio),
      periodo1_fim: paraDataInput(p.periodo1_fim),
      periodo2_inicio: paraDataInput(p.periodo2_inicio),
      periodo2_fim: paraDataInput(p.periodo2_fim),
      periodo3_inicio: paraDataInput(p.periodo3_inicio),
      periodo3_fim: paraDataInput(p.periodo3_fim),
      abono_pecuniario_data: paraDataInput(p.abono_pecuniario_data),
    })
    setModalEditarFeriasAberto(true)
  }

  const calcularDiasPeriodo = (inicio?: string, fim?: string): number => {
    if (!inicio || !fim) return 0
    const d1 = new Date(inicio + 'T00:00:00')
    const d2 = new Date(fim + 'T00:00:00')
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0
    const diff = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1
    return diff > 0 ? diff : 0
  }

  const handleSalvarFerias = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!periodoFeriasEmEdicao) return

    const direito = periodoFeriasEmEdicao.dias_direito || 30
    const p1Dias = Number(feriasForm.periodo1_dias) || 0
    const p2Dias = Number(feriasForm.periodo2_dias) || 0
    const p3Dias = Number(feriasForm.periodo3_dias) || 0
    const abonoDias = Number(feriasForm.abono_pecuniario_dias) || 0

    const totalUtilizado = p1Dias + p2Dias + p3Dias + abonoDias
    const saldo = direito - totalUtilizado

    if (totalUtilizado > direito) {
      toast({
        title: 'Limite de dias excedido!',
        description: `A soma dos períodos (${p1Dias} + ${p2Dias} + ${p3Dias}) + abono (${abonoDias}) é de ${totalUtilizado} dias, ultrapassando os ${direito} dias de direito (saldo ficaria ${saldo}).`,
        variant: 'destructive',
      })
      return
    }

    if (abonoDias > 30) {
      toast({
        title: 'Limite de abono excedido!',
        description: 'A quantidade máxima de dias de abono/venda é de 30 dias.',
        variant: 'destructive',
      })
      return
    }

    try {
      // Sanitização completa do payload: strings vazias em vez de undefined para limpar campos no PocketBase
      const p1Ini = feriasForm.periodo1_inicio ? paraDataInput(feriasForm.periodo1_inicio) : ''
      const p1Fim = feriasForm.periodo1_fim ? paraDataInput(feriasForm.periodo1_fim) : ''
      const p2Ini = feriasForm.periodo2_inicio ? paraDataInput(feriasForm.periodo2_inicio) : ''
      const p2Fim = feriasForm.periodo2_fim ? paraDataInput(feriasForm.periodo2_fim) : ''
      const p3Ini = feriasForm.periodo3_inicio ? paraDataInput(feriasForm.periodo3_inicio) : ''
      const p3Fim = feriasForm.periodo3_fim ? paraDataInput(feriasForm.periodo3_fim) : ''
      const abonoData = feriasForm.abono_pecuniario_data
        ? paraDataInput(feriasForm.abono_pecuniario_data)
        : ''

      const payload: Partial<FeriasPeriodo> = {
        periodo1_inicio: p1Ini,
        periodo1_fim: p1Fim,
        periodo1_dias: p1Dias,
        periodo2_inicio: p2Ini,
        periodo2_fim: p2Fim,
        periodo2_dias: p2Dias,
        periodo3_inicio: p3Ini,
        periodo3_fim: p3Fim,
        periodo3_dias: p3Dias,
        abono_pecuniario_dias: abonoDias,
        abono_pecuniario_data: abonoData,
        abono_pecuniario_obs: feriasForm.abono_pecuniario_obs || '',
        saldo_restante: saldo,
      }

      await updateFeriasPeriodo(periodoFeriasEmEdicao.id, payload)
      toast({ title: 'Controle de férias atualizado com sucesso!' })
      setModalEditarFeriasAberto(false)
      setPeriodoFeriasEmEdicao(null)
      const targetColabId = id || periodoFeriasEmEdicao.colaborador_id
      if (targetColabId) {
        const updated = await listFeriasPeriodosByColaborador(targetColabId)
        setFeriasPeriodos(updated)
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar férias',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleConfirmarExclusaoPeriodo = async () => {
    if (!periodoParaExcluir) return
    try {
      setExcluindoPeriodo(true)
      await deleteFeriasPeriodo(periodoParaExcluir.id)
      toast({
        title: 'Período de férias excluído',
        description: 'O período aquisitivo de férias foi removido com sucesso.',
      })
      setPeriodoParaExcluir(null)
      const targetColabId = id || periodoParaExcluir.colaborador_id
      if (targetColabId) {
        const updated = await listFeriasPeriodosByColaborador(targetColabId)
        setFeriasPeriodos(updated)
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir período de férias',
        description: err?.message || 'Falha ao remover o registro de férias.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoPeriodo(false)
    }
  }

  const handleConfirmarHardDelete = async () => {
    if (!id || !colaborador) return
    try {
      setExcluindoHard(true)
      await hardDeleteColaborador(id)
      toast({
        title: 'Colaborador excluído definitivamente',
        description: `O registro de ${colaborador.nome_completo} foi removido fisicamente do sistema.`,
      })
      setModalHardDeleteAberto(false)
      navigate('/rh/colaboradores')
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir colaborador',
        description: err?.message || 'Falha ao executar exclusão física.',
        variant: 'destructive',
      })
    } finally {
      setExcluindoHard(false)
    }
  }

  const mascararCpf = (cpf?: string) => {
    if (!cpf) return '-'
    if (canViewSensibleRHData && exibirSensivel) return cpf
    const limpo = cpf.replace(/\D/g, '')
    if (limpo.length === 11) {
      return `***.${limpo.substring(3, 6)}.${limpo.substring(6, 9)}-**`
    }
    return '***.***.***-**'
  }

  const formatarData = (d?: string) => {
    return formatarDataBR(d)
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 font-sans text-xs">
        Carregando prontuário do colaborador...
      </div>
    )
  }

  if (!colaborador) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-slate-600 text-sm">Colaborador não encontrado.</p>
        <Link to="/rh/colaboradores">
          <Button variant="outline" size="sm">
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Voltar para a Lista
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Barra Superior / Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/rh/colaboradores')}
            className="h-8 w-8 text-slate-600"
            title="Voltar para a listagem"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{colaborador.nome_completo}</h1>
              {(() => {
                const contratoVig =
                  contratos.find(
                    (c) =>
                      !c.excluido_em && c.situacao !== 'Inativo' && c.situacao !== 'Rescindido',
                  ) || contratos[0]
                const statusUnificado = derivarStatusColaborador(colaborador, contratoVig)
                return (
                  <span
                    className={`text-xs font-semibold ${
                      statusUnificado.isAtivo ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    • {statusUnificado.situacao}
                  </span>
                )
              })()}
            </div>
            <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
              <span>{colaborador.expand?.cargo_id?.nome || 'Sem cargo definido'}</span>
              <span>•</span>
              <span>
                Loja Atuante: {getNomeCurtoLoja(colaborador.expand?.loja_atuante_id)}
                {colaborador.expand?.loja_atuante_id?.nome &&
                colaborador.expand?.loja_atuante_id?.codigo?.toUpperCase() !== 'RET'
                  ? ` (${colaborador.expand?.loja_atuante_id?.nome})`
                  : ''}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canViewSensibleRHData && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExibirSensivel(!exibirSensivel)}
              className="text-xs h-8 text-slate-700"
            >
              {exibirSensivel ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 mr-1 text-slate-500" /> Mascarar Dados
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 mr-1 text-amber-600" /> Ver Dados Sensíveis
                </>
              )}
            </Button>
          )}

          {(isAdmin || can('colaboradores', 'editar')) && (
            <Button
              size="sm"
              onClick={() => {
                // Carregar do cadastro-mestre com fallback seguro para contrato vigente
                const vig =
                  contratos.find(
                    (c) =>
                      !c.excluido_em && c.situacao !== 'Inativo' && c.situacao !== 'Rescindido',
                  ) || contratos[0]
                const dataRescAtual = colaborador.data_rescisao || vig?.data_rescisao || ''
                setCamposEditadosManualmente({})
                setEditColabData({
                  ...colaborador,
                  contato_emergencia: colaborador.contato_emergencia || '',
                  telefone_emergencia: colaborador.telefone_emergencia || '',
                  data_rescisao: dataRescAtual,
                })
                setModalEdicaoAberto(true)
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
            >
              <Edit3 className="w-3.5 h-3.5 mr-1.5" />
              Editar Cadastro
            </Button>
          )}

          {/* REQUISITO (4): Exclusão Definitiva (Hard Delete Real) apenas para Administrador */}
          {(isAdmin || can('colaboradores', 'excluir')) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalHardDeleteAberto(true)}
              className="text-xs h-8 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1 text-red-600" />
              Excluir Definitivamente
            </Button>
          )}
        </div>
      </div>

      {/* Tabs Principais do Módulo RH */}
      <Tabs defaultValue="dados" className="space-y-4">
        <TabsList className="bg-slate-100 p-1 border border-slate-200 flex flex-wrap">
          <TabsTrigger value="dados" className="text-xs flex items-center gap-1.5">
            <User className="w-3.5 h-3.5" />
            Dados Pessoais
          </TabsTrigger>
          <TabsTrigger value="contratos" className="text-xs flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            Contratos ({contratos.length})
          </TabsTrigger>
          <TabsTrigger value="historico" className="text-xs flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-amber-600" />
            Histórico ({movimentacoes.length})
          </TabsTrigger>
          <TabsTrigger value="folgas" className="text-xs flex items-center gap-1.5">
            <CalendarCheck className="w-3.5 h-3.5" />
            Folgas (Saldo: {saldoFolgas.saldoTotal}d)
          </TabsTrigger>
          <TabsTrigger value="ferias" className="text-xs flex items-center gap-1.5">
            <Palmtree className="w-3.5 h-3.5" />
            Férias ({feriasPeriodos.length} períodos)
          </TabsTrigger>
          <TabsTrigger value="documentos" className="text-xs flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Documentos ({documentos.length})
          </TabsTrigger>
        </TabsList>

        {/* ABA 1: DADOS PESSOAIS COMPLETO */}
        <TabsContent value="dados" className="space-y-4">
          {/* Card de Herança da Política Salarial da Loja + Perfil (Visível apenas para Administrador e Financeiro) */}
          {(isAdmin || perfil === 'Administrador' || perfil === 'Financeiro') && (
            <Card className="border-slate-200 shadow-sm bg-slate-50/70">
              <CardHeader className="p-3 pb-2 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-amber-600" />
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Parâmetros Herdados da Política Salarial (Loja + Função do Quadro)
                  </CardTitle>
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {colaborador.expand?.loja_atuante_id?.codigo || 'Loja'} +{' '}
                  {colaborador.expand?.cargo_id?.nome || 'Cargo'}
                </div>
              </CardHeader>
              <CardContent className="p-3 text-xs">
                {loadingPoliticaHerdada ? (
                  <p className="text-slate-400 italic">Buscando política aplicável...</p>
                ) : politicaHerdada ? (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="p-2 bg-white rounded border border-slate-200">
                      <span className="text-[10px] text-slate-400 uppercase block font-semibold">
                        Pisos Salariais (Sindicato:{' '}
                        {politicaHerdada.expand?.sindicato_id?.nome || 'Padrão'})
                      </span>
                      <div className="text-slate-900 font-mono mt-0.5">
                        <strong>8h:</strong> R${' '}
                        {Number(politicaHerdada.piso_8h || 0).toLocaleString('pt-BR', {
                          minimumFractionDigits: 2,
                        })}{' '}
                        | <strong>6h:</strong> R${' '}
                        {Number(politicaHerdada.piso_6h || 0).toLocaleString('pt-BR', {
                          minimumFractionDigits: 2,
                        })}
                      </div>
                    </div>

                    <div className="p-2 bg-white rounded border border-slate-200">
                      <span className="text-[10px] text-slate-400 uppercase block font-semibold">
                        Cargo de Confiança
                      </span>
                      <div className="text-slate-900 font-mono mt-0.5">
                        {politicaHerdada.percentual_cargo_confianca ? (
                          <span className="font-semibold text-amber-800">
                            {politicaHerdada.percentual_cargo_confianca}% sobre o piso base
                          </span>
                        ) : (
                          <span className="text-slate-500">Não aplicável a este perfil</span>
                        )}
                      </div>
                    </div>

                    <div className="p-2 bg-white rounded border border-slate-200">
                      <span className="text-[10px] text-slate-400 uppercase block font-semibold">
                        Vale Transporte (Holerite)
                      </span>
                      <div className="text-slate-900 font-mono mt-0.5">
                        {politicaHerdada.vt_ativo ? (
                          <span>Ativo (Desc. {politicaHerdada.vt_desconto_percentual || 6}%)</span>
                        ) : (
                          <span className="text-slate-500">Não optante</span>
                        )}
                      </div>
                    </div>

                    <div className="p-2 bg-white rounded border border-slate-200">
                      <span className="text-[10px] text-slate-400 uppercase block font-semibold">
                        Bonificações / Metas da Loja
                      </span>
                      <div className="text-slate-900 font-mono font-medium mt-0.5">
                        {politicaHerdada.meta_1_nome ? (
                          <span>
                            {politicaHerdada.meta_1_nome} (
                            {politicaHerdada.meta_1_tipo === 'percentual'
                              ? `${politicaHerdada.meta_1_valor}%`
                              : `R$ ${Number(politicaHerdada.meta_1_valor || 0).toFixed(2)}`}
                            )
                          </span>
                        ) : (
                          <span>Metas sequenciais ativas</span>
                        )}
                        {politicaHerdada.meta_2_nome && (
                          <span className="text-[10px] text-slate-500 block truncate font-sans">
                            Metas: {politicaHerdada.meta_1_nome || 'PE'},{' '}
                            {politicaHerdada.meta_2_nome || 'M1'}...
                          </span>
                        )}
                        {politicaHerdada.ultima_alteracao_data && (
                          <span className="text-[9px] text-slate-400 block font-sans">
                            Alt: {formatarData(politicaHerdada.ultima_alteracao_data)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-500 text-[11px] flex items-center justify-between">
                    <span>
                      Nenhuma política salarial ativa cadastrada para a combinação da loja{' '}
                      <strong>{colaborador.expand?.loja_atuante_id?.codigo || 'atual'}</strong> com
                      o cargo <strong>{colaborador.expand?.cargo_id?.nome || 'atual'}</strong>.
                    </span>
                    <Link
                      to="/rh/politica-salarial"
                      className="text-amber-700 hover:underline font-semibold ml-2 shrink-0"
                    >
                      Configurar em Política Salarial →
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Bloco 1: Vínculo */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2 border-b border-slate-100">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-amber-600" /> Vínculo Operacional
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2.5 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Cargo</span>
                  <span className="font-semibold text-slate-800">
                    {colaborador.expand?.cargo_id?.nome || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Cargo de confiança?</span>
                  <span className="font-medium text-slate-800">
                    {colaborador.cargo_confianca ? 'Sim' : 'Não'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Loja Atuante</span>
                  <span className="font-semibold text-slate-800">
                    {colaborador.expand?.loja_atuante_id?.codigo?.toUpperCase() === 'RET'
                      ? 'Retaguarda'
                      : `${colaborador.expand?.loja_atuante_id?.codigo || '-'} - ${colaborador.expand?.loja_atuante_id?.nome || '-'}`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">
                    Loja de Registro (CNPJ/CTPS)
                  </span>
                  <span className="font-semibold text-slate-800">
                    {colaborador.expand?.loja_registro_id
                      ? `${colaborador.expand?.loja_registro_id?.codigo} - ${colaborador.expand?.loja_registro_id?.nome}`
                      : 'Mesma da atuação'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Data de Admissão</span>
                  <span className="font-mono text-slate-700">
                    {formatarData(colaborador.data_admissao)}
                  </span>
                </div>
                {(colaborador.data_rescisao || colaborador.situacao === 'Inativo') && (
                  <div>
                    <span className="text-slate-400 block text-[10px]">Data de Rescisão</span>
                    <span className="font-mono text-red-600 font-semibold">
                      {formatarData(colaborador.data_rescisao)}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Bloco 2: Documentos Oficiais */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2 border-b border-slate-100">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-amber-600" /> Documentação Oficial
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">CPF</span>
                  <span className="font-mono font-medium text-slate-800">
                    {mascararCpf(colaborador.cpf)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">RG</span>
                  <span className="font-mono text-slate-700">
                    {canViewSensibleRHData && exibirSensivel
                      ? colaborador.rg || '-'
                      : colaborador.rg
                        ? '**.***.***-*'
                        : '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">
                    CTPS (Carteira de Trabalho / Nº e Série)
                  </span>
                  <span className="font-mono text-slate-700">
                    {colaborador.ctps_numero
                      ? `Nº ${colaborador.ctps_numero} - Série ${colaborador.ctps_serie || '-'}`
                      : colaborador.ctps || '-'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">PIS / PASEP</span>
                  <span className="font-mono text-slate-700">{colaborador.pis || '-'}</span>
                </div>
              </CardContent>
            </Card>

            {/* Bloco 3: Pessoal e Família */}
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="p-4 pb-2 border-b border-slate-100">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-amber-600" /> Dados Pessoais e Familiares
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2.5 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Data de Nascimento</span>
                  <span className="font-mono text-slate-700">
                    {formatarData(colaborador.data_nascimento)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Nacionalidade</span>
                  <span className="text-slate-800">
                    {colaborador.nacionalidade || 'Brasileira'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Estado Civil</span>
                  <span className="text-slate-800">{colaborador.estado_civil || '-'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Filhos</span>
                    <span className="text-slate-800">
                      {colaborador.possui_filhos ? `Sim (${colaborador.qtd_filhos || 1})` : 'Não'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Nome da Mãe</span>
                    <span className="text-slate-800 truncate block">
                      {colaborador.nome_mae || '-'}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Bloco Contato e Residência */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Endereço e Contatos
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Celular / WhatsApp</span>
                <span className="font-mono text-slate-800">
                  {colaborador.celular ? formatarTelefone(colaborador.celular) : '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">E-mail</span>
                <span className="text-slate-800">{colaborador.email || '-'}</span>
              </div>
              <div className="md:col-span-2">
                <span className="text-slate-400 block text-[10px]">Contato de Emergência</span>
                <span className="text-slate-800 font-medium">
                  {colaborador.contato_emergencia || '-'}
                  {colaborador.telefone_emergencia && (
                    <span className="font-mono font-normal text-slate-600 ml-2">
                      ({formatarTelefone(colaborador.telefone_emergencia)})
                    </span>
                  )}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">CEP</span>
                <span className="font-mono text-slate-800">
                  {colaborador.cep ? formatarCep(colaborador.cep) : '-'}
                </span>
              </div>
              <div className="md:col-span-2">
                <span className="text-slate-400 block text-[10px]">Logradouro / Número</span>
                <span className="text-slate-800">
                  {colaborador.endereco || '-'}
                  {colaborador.endereco_numero ? `, nº ${colaborador.endereco_numero}` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Complemento</span>
                <span className="text-slate-800">{colaborador.complemento || '-'}</span>
              </div>
              <div className="md:col-span-4">
                <span className="text-slate-400 block text-[10px]">Bairro / Cidade</span>
                <span className="text-slate-800">
                  {colaborador.bairro ? `${colaborador.bairro}, ` : ''}
                  {colaborador.cidade || '-'}
                </span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ABA 2: CONTRATOS DE TRABALHO */}
        <TabsContent value="contratos" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                MOVIMENTAÇÃO DE CONTRATOS DE TRABALHO
              </h2>
              <p className="text-[11px] text-slate-500">
                Registro de contratos de experiência, prorrogações, efetivações ou rescisões
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={filtroContratos}
                onValueChange={(v) => setFiltroContratos(v as 'ativos' | 'inativos' | 'todos')}
              >
                <SelectTrigger className="w-36 h-8 text-xs bg-white border-slate-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ativos">Ativos</SelectItem>
                  <SelectItem value="inativos">Inativos</SelectItem>
                  <SelectItem value="todos">Todos</SelectItem>
                </SelectContent>
              </Select>

              {(isAdmin || can('contratos', 'criar')) && (
                <Button
                  size="sm"
                  onClick={handleAbrirNovoContrato}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Novo Contrato
                </Button>
              )}
            </div>
          </div>

          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Início</th>
                    <th className="p-3">1ª Prorrogação</th>
                    <th className="p-3">2ª Prorrogação</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Situação</th>
                    <th className="p-3">Status Calculado</th>
                    <th className="p-3">Rescisão</th>
                    <th className="p-3">Observações</th>
                    <th className="p-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const contratosFiltrados = contratos.filter((c) => {
                      const statusCalculado = calcularStatusContrato(c, colaborador)
                      const isAtivo =
                        !c.excluido_em &&
                        c.situacao !== 'Rescindido' &&
                        c.situacao !== 'Inativo' &&
                        statusCalculado.descricao !== 'Inativo' &&
                        statusCalculado.descricao !== 'Rescindido'

                      if (filtroContratos === 'ativos') return isAtivo
                      if (filtroContratos === 'inativos') return !isAtivo
                      return true
                    })

                    if (contratosFiltrados.length === 0) {
                      return (
                        <tr>
                          <td colSpan={9} className="p-6 text-center text-slate-500">
                            Nenhum contrato encontrado para o filtro selecionado.
                          </td>
                        </tr>
                      )
                    }

                    return contratosFiltrados.map((c) => {
                      const statusCalculado = calcularStatusContrato(c, colaborador)
                      const isContratoInativo =
                        !!c.excluido_em || c.situacao === 'Inativo' || c.situacao === 'Rescindido'

                      return (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-medium text-slate-800">
                            {formatarData(c.data_inicio)}
                          </td>
                          <td className="p-3 font-mono text-slate-600">
                            {formatarData(c.primeira_prorrogacao)}
                          </td>
                          <td className="p-3 font-mono text-slate-600">
                            {formatarData(c.segunda_prorrogacao)}
                          </td>
                          <td className="p-3">
                            {c.contrato_experiencia ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-blue-50 text-blue-700 border-blue-200"
                              >
                                Experiência
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-slate-50 text-slate-700"
                              >
                                {statusCalculado.tipoVinculo}
                              </Badge>
                            )}
                          </td>
                          <td className="p-3">
                            {c.excluido_em ? (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Badge
                                      variant="outline"
                                      className="bg-slate-100 text-slate-600 border-slate-300 text-[10px] cursor-help"
                                    >
                                      Excluído
                                    </Badge>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs">
                                      Excluído em {formatarData(c.excluido_em)}
                                    </p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            ) : (
                              <Badge
                                className={
                                  isContratoInativo
                                    ? 'bg-red-600 text-white text-[10px]'
                                    : c.situacao === 'Ativo' || c.situacao === 'Efetivado'
                                      ? 'bg-emerald-600 text-white text-[10px]'
                                      : 'bg-amber-600 text-white text-[10px]'
                                }
                              >
                                {c.situacao}
                              </Badge>
                            )}
                          </td>
                          <td className="p-3">
                            <span className="text-[11px] text-slate-600 font-medium">
                              {c.excluido_em ? 'Excluído' : statusCalculado.descricao}
                            </span>
                          </td>
                          <td className="p-3 font-mono text-slate-600">
                            {formatarData(c.data_rescisao)}
                          </td>
                          <td className="p-3 text-slate-600 max-w-xs truncate">
                            {c.observacoes || '-'}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleAbrirEditarContrato(c)}
                                className="h-7 w-7 text-slate-400 hover:text-amber-600"
                                title="Editar contrato"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                              {c.excluido_em ? (
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span
                                        tabIndex={0}
                                        className="inline-block cursor-not-allowed"
                                      >
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          disabled
                                          className="h-7 w-7 text-slate-300 opacity-50 pointer-events-none"
                                          aria-label="Contrato já excluído logicamente (histórico preservado para auditoria)"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      <p className="text-xs">
                                        Contrato já excluído logicamente (histórico preservado para
                                        auditoria)
                                      </p>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setContratoParaExcluir(c.id)}
                                  className="h-7 w-7 text-slate-400 hover:text-red-600"
                                  title="Excluir contrato"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  })()}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* ABA 3: HISTÓRICO DE MOVIMENTAÇÕES (LINHA DO TEMPO) */}
        <TabsContent value="historico" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <History className="w-4 h-4 text-amber-600" />
                Histórico Funcional de Movimentações
              </h2>
              <p className="text-[11px] text-slate-500">
                Linha do tempo cronológica com a trajetória do colaborador (transferências, cargos,
                aditivos e afastamentos)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleAbrirNovaMovimentacao('Transferência de Loja Atuante')}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Nova Movimentação
              </Button>
            </div>
          </div>

          {/* Filtros da Linha do Tempo */}
          <Card className="border-slate-200 shadow-sm bg-slate-50/70 p-3">
            <div className="flex flex-col sm:flex-row items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <span>Filtros:</span>
              </div>
              <div className="flex items-center gap-2 flex-1 w-full sm:w-auto">
                <Select value={filtroTipoMov} onValueChange={(v) => setFiltroTipoMov(v)}>
                  <SelectTrigger className="text-xs h-8 bg-white w-full sm:w-56">
                    <SelectValue placeholder="Todos os tipos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os tipos de movimentação</SelectItem>
                    {tiposMovimentacaoAux.length > 0 ? (
                      tiposMovimentacaoAux.map((tm) => (
                        <SelectItem key={tm.id} value={tm.nome}>
                          {tm.nome} {!tm.ativo ? '(Inativo)' : ''}
                        </SelectItem>
                      ))
                    ) : (
                      <>
                        <SelectItem value="Admissão">Admissão</SelectItem>
                        <SelectItem value="Alteração de cargo/função">
                          Alteração de cargo/função
                        </SelectItem>
                        <SelectItem value="Promoção">Promoção</SelectItem>
                        <SelectItem value="Transferência de Loja Atuante">
                          Transferência de Loja Atuante
                        </SelectItem>
                        <SelectItem value="Transferência de Loja de Registro">
                          Transferência de Loja de Registro
                        </SelectItem>
                        <SelectItem value="Transferência entre CNPJs">
                          Transferência entre CNPJs
                        </SelectItem>
                        <SelectItem value="Alteração de jornada/carga horária">
                          Alteração de jornada/carga horária
                        </SelectItem>
                        <SelectItem value="Afastamento">Afastamento</SelectItem>
                        <SelectItem value="Retorno de afastamento">
                          Retorno de afastamento
                        </SelectItem>
                        <SelectItem value="Rescisão">Rescisão</SelectItem>
                        <SelectItem value="Recontratação">Recontratação</SelectItem>
                        <SelectItem value="Alteração contratual">Alteração contratual</SelectItem>
                        <SelectItem value="Outro">Outro</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>

                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span>De:</span>
                  <Input
                    type="date"
                    value={filtroDataInicioMov}
                    onChange={(e) => setFiltroDataInicioMov(e.target.value)}
                    className="h-8 text-xs bg-white w-32"
                  />
                  <span>Até:</span>
                  <Input
                    type="date"
                    value={filtroDataFimMov}
                    onChange={(e) => setFiltroDataFimMov(e.target.value)}
                    className="h-8 text-xs bg-white w-32"
                  />
                </div>
              </div>

              {(filtroTipoMov !== 'all' || filtroDataInicioMov || filtroDataFimMov) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFiltroTipoMov('all')
                    setFiltroDataInicioMov('')
                    setFiltroDataFimMov('')
                  }}
                  className="h-8 text-xs text-slate-500 hover:text-slate-900"
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          </Card>

          {/* Timeline de Movimentações */}
          <div className="space-y-4">
            {movimentacoes.length === 0 ? (
              <Card className="border-slate-200 shadow-sm p-8 text-center text-slate-500 text-xs">
                <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p>Nenhuma movimentação registrada no histórico deste colaborador.</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Clique em "Nova Movimentação" para registrar transferências, alterações de cargo
                  ou aditivos contratuais.
                </p>
              </Card>
            ) : (
              <div className="relative pl-6 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 space-y-4">
                {movimentacoes.map((mov) => {
                  const getBadgeColor = (tipo: string) => {
                    switch (tipo) {
                      case 'Admissão':
                      case 'Recontratação':
                        return 'bg-emerald-600 text-white'
                      case 'Promoção':
                        return 'bg-purple-600 text-white'
                      case 'Alteração salarial':
                        return 'bg-amber-600 text-white'
                      case 'Transferência de Loja Atuante':
                      case 'Transferência de Loja de Registro':
                      case 'Transferência entre CNPJs':
                        return 'bg-blue-600 text-white'
                      case 'Afastamento':
                        return 'bg-amber-500 text-white'
                      case 'Retorno de afastamento':
                        return 'bg-teal-600 text-white'
                      case 'Rescisão':
                        return 'bg-red-600 text-white'
                      default:
                        return 'bg-slate-600 text-white'
                    }
                  }

                  return (
                    <div key={mov.id} className="relative group">
                      {/* Marcador na linha do tempo */}
                      <div className="absolute -left-6 top-3 w-4 h-4 rounded-full border-2 border-white bg-amber-600 shadow-sm flex items-center justify-center">
                        <div className="w-1.5 h-1.5 bg-white rounded-full" />
                      </div>

                      <Card className="border-slate-200 shadow-sm hover:border-slate-300 transition-colors">
                        <CardHeader className="p-3.5 pb-2 border-b border-slate-100 flex flex-row items-center justify-between space-y-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge className={`${getBadgeColor(mov.tipo)} text-[10px]`}>
                              {mov.tipo}
                            </Badge>
                            <span className="text-xs font-semibold text-slate-800">
                              Vigência: {formatarData(mov.data_vigencia)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-400 hidden sm:inline">
                              Registrado por:{' '}
                              {mov.expand?.responsavel_id?.name ||
                                mov.expand?.responsavel_id?.email ||
                                'Sistema'}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={!hasAccessRH}
                              onClick={() => handleAbrirEditarMovimentacao(mov)}
                              className="h-6 w-6 text-slate-400 hover:text-amber-600 disabled:opacity-40"
                              title="Editar movimentação (auditada)"
                            >
                              <Edit3 className="w-3 h-3" />
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleAbrirExcluirMovimentacao(mov)}
                                className="h-6 w-6 text-slate-400 hover:text-red-600"
                                title="Excluir movimentação (apenas Administrador)"
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        </CardHeader>
                        <CardContent className="p-3.5 space-y-3 text-xs">
                          {/* Detalhes específicos com base no que foi alterado */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                            {/* Transferência de Loja Atuante */}
                            {(mov.loja_atuante_anterior_id || mov.loja_atuante_nova_id) && (
                              <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                                  Loja Atuante
                                </span>
                                <div className="mt-1 flex items-center gap-1.5 text-slate-800">
                                  <span className="line-through text-slate-500 font-medium">
                                    {mov.expand?.loja_atuante_anterior_id
                                      ? getNomeCurtoLoja(mov.expand.loja_atuante_anterior_id)
                                      : 'Não informada'}
                                  </span>
                                  <span className="text-amber-600 font-bold">→</span>
                                  <span className="font-semibold text-emerald-700">
                                    {mov.expand?.loja_atuante_nova_id
                                      ? getNomeCurtoLoja(mov.expand.loja_atuante_nova_id)
                                      : '-'}
                                  </span>{' '}
                                </div>
                              </div>
                            )}

                            {/* Transferência de Loja Registro */}
                            {(mov.loja_registro_anterior_id || mov.loja_registro_nova_id) && (
                              <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                                  Loja de Registro (CTPS)
                                </span>
                                <div className="mt-1 flex items-center gap-1.5 text-slate-800">
                                  <span className="line-through text-slate-500 font-medium">
                                    {mov.expand?.loja_registro_anterior_id
                                      ? getNomeCurtoLoja(mov.expand.loja_registro_anterior_id)
                                      : 'Não informada'}
                                  </span>
                                  <span className="text-amber-600 font-bold">→</span>
                                  <span className="font-semibold text-emerald-700">
                                    {mov.expand?.loja_registro_nova_id
                                      ? getNomeCurtoLoja(mov.expand.loja_registro_nova_id)
                                      : '-'}
                                  </span>{' '}
                                </div>
                              </div>
                            )}

                            {/* Transferência entre CNPJs */}
                            {(mov.cnpj_anterior_id || mov.cnpj_novo_id) && (
                              <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                                  Empresa / CNPJ
                                </span>
                                <div className="mt-1 flex items-center gap-1.5 text-slate-800">
                                  <span className="line-through text-slate-500 font-medium truncate">
                                    {mov.expand?.cnpj_anterior_id
                                      ? `${mov.expand.cnpj_anterior_id.nome_fantasia} (${mov.expand.cnpj_anterior_id.cnpj})`
                                      : 'Não informado'}
                                  </span>
                                  <span className="text-amber-600 font-bold">→</span>
                                  <span className="font-semibold text-emerald-700 truncate">
                                    {mov.expand?.cnpj_novo_id
                                      ? `${mov.expand.cnpj_novo_id.nome_fantasia} (${mov.expand.cnpj_novo_id.cnpj})`
                                      : '-'}
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Cargo / Promoção */}
                            {(mov.cargo_anterior_id || mov.cargo_novo_id) && (
                              <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                                  Cargo / Função
                                </span>
                                <div className="mt-1 flex items-center gap-1.5 text-slate-800">
                                  <span className="line-through text-slate-500 font-medium">
                                    {mov.expand?.cargo_anterior_id?.nome || 'Sem cargo anterior'}
                                  </span>
                                  <span className="text-amber-600 font-bold">→</span>
                                  <span className="font-semibold text-purple-700">
                                    {mov.expand?.cargo_novo_id?.nome || '-'}
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Documento no lugar do Salário */}
                            <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                              <span className="text-[10px] text-slate-400 block uppercase font-medium">
                                Documento Comprobatório
                              </span>
                              <div className="mt-1">
                                {mov.documento_id && mov.expand?.documento_id ? (
                                  <a
                                    href={pb.files.getURL(
                                      mov.expand.documento_id,
                                      mov.expand.documento_id.arquivo,
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 text-xs text-amber-700 hover:underline font-medium break-all"
                                  >
                                    <File className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                                    <span>
                                      {mov.tipo} — {formatarData(mov.data_vigencia)} —{' '}
                                      {mov.expand.documento_id.arquivo}
                                    </span>
                                  </a>
                                ) : (
                                  <span className="text-slate-400 italic text-[11px]">
                                    Nenhum documento anexado
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Jornada */}
                            {(mov.jornada_anterior || mov.jornada_nova) && (
                              <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                                  Jornada / Escala
                                </span>
                                <div className="mt-1 flex items-center gap-1.5 text-slate-800">
                                  <span className="line-through text-slate-500">
                                    {mov.jornada_anterior || 'Anterior'}
                                  </span>
                                  <span className="text-amber-600 font-bold">→</span>
                                  <span className="font-semibold text-blue-700">
                                    {mov.jornada_nova || '-'}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Motivo e Observações */}
                          {(mov.motivo || mov.observacoes) && (
                            <div className="border-t border-slate-100 pt-2 space-y-1 text-slate-700">
                              {mov.motivo && (
                                <p>
                                  <strong className="text-slate-900">Motivo:</strong> {mov.motivo}
                                </p>
                              )}
                              {mov.observacoes && (
                                <p className="text-slate-600 text-[11px]">
                                  <strong className="text-slate-900">Observações:</strong>{' '}
                                  {mov.observacoes}
                                </p>
                              )}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ABA 4: FOLGAS E MOVIMENTAÇÕES COM SALDO */}
        <TabsContent value="folgas" className="space-y-4">
          {/* Card Resumo do Livro de Folgas */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Card className="border-slate-200 shadow-sm bg-amber-50/50 border-l-4 border-l-amber-600">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-amber-900 block">
                  Saldo Atual de Folgas
                </span>
                <span className="text-2xl font-bold text-amber-700 font-mono">
                  {saldoFolgas.saldoTotal} <span className="text-xs font-normal">dia(s)</span>
                </span>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-600 block">
                  Créditos de Folga
                </span>
                <span className="text-lg font-bold text-emerald-700 font-mono">
                  +{saldoFolgas.totalCreditos} <span className="text-xs font-normal">dias</span>
                </span>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-600 block">
                  Concedidas / Usufruídas
                </span>
                <span className="text-lg font-bold text-red-700 font-mono">
                  -{saldoFolgas.totalConcessoes} <span className="text-xs font-normal">dias</span>
                </span>
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-3">
                <span className="text-[11px] font-semibold text-slate-600 block">
                  Ajustes / Cancelamentos
                </span>
                <span className="text-lg font-bold text-slate-700 font-mono">
                  {saldoFolgas.totalAjustes >= 0
                    ? `+${saldoFolgas.totalAjustes}`
                    : saldoFolgas.totalAjustes}{' '}
                  / +{saldoFolgas.totalCancelamentos}
                </span>
              </CardContent>
            </Card>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Livro de Movimentações de Folga
              </h2>
              <p className="text-[11px] text-slate-500">
                Histórico detalhado com auditoria de quem lançou e motivos
              </p>
            </div>
            {(isAdmin || can('folgas', 'criar')) && (
              <Button
                size="sm"
                onClick={() => setModalFolgaAberto(true)}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Lançar Movimento de Folga
              </Button>
            )}
          </div>

          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Data</th>
                    <th className="p-3">Tipo de Movimento</th>
                    <th className="p-3 text-center">Quantidade</th>
                    <th className="p-3">Motivo</th>
                    <th className="p-3">Observação</th>
                    <th className="p-3">Responsável</th>
                    <th className="p-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {folgas.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-500">
                        Nenhuma movimentação de folga registrada.
                      </td>
                    </tr>
                  ) : (
                    folgas.map((f) => {
                      const isPositivo =
                        f.tipo === 'Crédito de folga' ||
                        f.tipo === 'Cancelamento' ||
                        (f.tipo === 'Ajuste' && f.qtd_dias > 0)
                      return (
                        <tr key={f.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-medium text-slate-800">
                            {formatarData(f.data)}
                          </td>
                          <td className="p-3">
                            <Badge
                              variant="outline"
                              className={
                                f.tipo === 'Crédito de folga'
                                  ? 'border-emerald-300 text-emerald-800 bg-emerald-50'
                                  : f.tipo === 'Concessão'
                                    ? 'border-red-300 text-red-800 bg-red-50'
                                    : 'border-slate-300 text-slate-800 bg-slate-50'
                              }
                            >
                              {f.tipo}
                            </Badge>
                          </td>
                          <td className="p-3 text-center font-bold font-mono">
                            <span className={isPositivo ? 'text-emerald-700' : 'text-red-700'}>
                              {isPositivo ? `+${Math.abs(f.qtd_dias)}` : `-${Math.abs(f.qtd_dias)}`}{' '}
                              d
                            </span>
                          </td>
                          <td className="p-3 text-slate-700 font-medium">{f.motivo || '-'}</td>
                          <td className="p-3 text-slate-500 max-w-xs truncate">
                            {f.observacao || '-'}
                          </td>
                          <td className="p-3 text-slate-500 text-[11px]">
                            {f.expand?.responsavel_id?.name ||
                              f.expand?.responsavel_id?.email ||
                              'Sistema'}
                          </td>
                          <td className="p-3 text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleExcluirFolga(f.id)}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </TabsContent>

        {/* ABA 4: FÉRIAS — PERÍODOS E EVENTOS */}
        <TabsContent value="ferias" className="space-y-6">
          {/* Seção de Períodos Aquisitivos e os 3 períodos diretos de férias */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Controle de Férias — Períodos Aquisitivos & Gozos
                </h2>
                <p className="text-[11px] text-slate-500">
                  Estrutura com até 3 períodos por período aquisitivo, abono/venda de dias e saldo
                  automático:
                  <span className="font-mono text-amber-700 ml-1">
                    Saldo = Dias de Direito − P1 − P2 − P3 − Abono
                  </span>
                </p>
              </div>
              {(isAdmin || can('ferias', 'criar')) && (
                <Button
                  size="sm"
                  onClick={() => setModalFeriasPeriodoAberto(true)}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Novo Período Aquisitivo
                </Button>
              )}
            </div>

            <div className="space-y-3">
              {feriasPeriodos.length === 0 ? (
                <Card className="border-slate-200 shadow-sm p-6 text-center text-slate-500 text-xs">
                  Nenhum período de férias cadastrado para este colaborador.
                </Card>
              ) : (
                feriasPeriodos.map((p) => {
                  const direito = p.dias_direito || 30
                  const p1 = Number(p.periodo1_dias) || 0
                  const p2 = Number(p.periodo2_dias) || 0
                  const p3 = Number(p.periodo3_dias) || 0
                  const abono = Number(p.abono_pecuniario_dias) || 0
                  const totalUtilizado = p1 + p2 + p3 + abono
                  const saldoCalculado = direito - totalUtilizado
                  const situacaoDerivada = derivarSituacaoFeriasPeriodo(p)

                  return (
                    <Card
                      key={p.id}
                      className="border-slate-200 shadow-sm overflow-hidden bg-white"
                    >
                      <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            Período Aquisitivo: {formatarData(p.inicio_aquisitivo)} a{' '}
                            {formatarData(p.fim_aquisitivo)}
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="text-xs text-slate-600 font-mono">
                            Limite de Concessão: {formatarData(p.limite_concessao)}
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="text-xs text-slate-700 font-medium">
                            {situacaoDerivada}
                          </span>
                          {p.necessita_revisao_manual && (
                            <span className="text-[11px] text-red-600 font-medium">
                              (necessita revisão manual)
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 self-start sm:self-auto">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleAbrirEditarFerias(p)}
                            className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-50"
                          >
                            <Edit3 className="w-3 h-3 mr-1" /> Editar Períodos & Abono
                          </Button>
                          {(isAdmin || can('ferias', 'excluir')) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPeriodoParaExcluir(p)}
                              className="h-7 text-xs border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
                              title="Excluir período de férias"
                            >
                              <Trash2 className="w-3 h-3 mr-1" /> Excluir
                            </Button>
                          )}
                        </div>
                      </div>

                      {p.historico_migracao && (
                        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800 font-mono">
                          ℹ️ {p.historico_migracao}
                        </div>
                      )}

                      <CardContent className="p-4 space-y-4 text-xs">
                        {/* Grade de Indicadores de Saldo */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-md border border-slate-200">
                          <div>
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">
                              Dias de Direito
                            </span>
                            <span className="text-base font-bold text-slate-800 font-mono">
                              {direito} dias
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">
                              Dias Utilizados
                            </span>
                            <span className="text-base font-bold text-blue-700 font-mono">
                              {p1 + p2 + p3} dias
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">
                              Dias Vendidos (Abono)
                            </span>
                            <span className="text-base font-bold text-purple-700 font-mono">
                              {abono} dias
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 uppercase block font-semibold">
                              Saldo Restante
                            </span>
                            <span
                              className={`text-base font-bold font-mono ${
                                saldoCalculado < 0
                                  ? 'text-red-600'
                                  : saldoCalculado === 0
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {saldoCalculado} dias
                            </span>
                          </div>
                        </div>

                        {/* Detalhamento dos Períodos Preenchidos */}
                        <div className="space-y-2">
                          <span className="text-[11px] font-bold uppercase text-slate-700 block">
                            Detalhamento dos Períodos Gozados / Agendados:
                          </span>

                          {(() => {
                            const periodosPreenchidos: Array<{
                              numero: number
                              inicio: string
                              fim: string
                              dias: number
                            }> = []

                            if (p.periodo1_inicio || (p.periodo1_dias && p.periodo1_dias > 0)) {
                              periodosPreenchidos.push({
                                numero: 1,
                                inicio: paraDataInput(p.periodo1_inicio),
                                fim: paraDataInput(p.periodo1_fim),
                                dias: p.periodo1_dias || 0,
                              })
                            }
                            if (p.periodo2_inicio || (p.periodo2_dias && p.periodo2_dias > 0)) {
                              periodosPreenchidos.push({
                                numero: 2,
                                inicio: paraDataInput(p.periodo2_inicio),
                                fim: paraDataInput(p.periodo2_fim),
                                dias: p.periodo2_dias || 0,
                              })
                            }
                            if (p.periodo3_inicio || (p.periodo3_dias && p.periodo3_dias > 0)) {
                              periodosPreenchidos.push({
                                numero: 3,
                                inicio: paraDataInput(p.periodo3_inicio),
                                fim: paraDataInput(p.periodo3_fim),
                                dias: p.periodo3_dias || 0,
                              })
                            }

                            if (periodosPreenchidos.length === 0 && abono === 0) {
                              return (
                                <div className="p-3 bg-slate-50 border border-dashed border-slate-200 rounded text-xs text-slate-400 italic">
                                  Nenhum período de gozo ou abono agendado para este período
                                  aquisitivo. Clique em &quot;Editar Períodos &amp; Abono&quot; para
                                  planejar.
                                </div>
                              )
                            }

                            return (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {periodosPreenchidos.map((per) => (
                                  <div
                                    key={per.numero}
                                    className="p-3 rounded border text-xs bg-emerald-50/60 border-emerald-300 text-emerald-950 shadow-sm"
                                  >
                                    <span className="font-bold block text-[11px] text-emerald-900">
                                      Período {per.numero}
                                    </span>
                                    <p className="mt-1 font-mono text-emerald-950">
                                      {formatarDataBR(per.inicio)} a {formatarDataBR(per.fim)} —{' '}
                                      <strong className="text-emerald-800">{per.dias} dias</strong>
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )
                          })()}

                          {abono > 0 && (
                            <div className="p-2.5 bg-purple-50 border border-purple-200 rounded text-purple-900 text-xs">
                              <strong>Abono Pecuniário (Venda de Férias):</strong> {abono} dias
                              {p.abono_pecuniario_data && (
                                <span className="ml-1 font-mono">
                                  em {formatarDataBR(p.abono_pecuniario_data)}
                                </span>
                              )}
                              {p.abono_pecuniario_obs && (
                                <span className="ml-2 italic text-purple-700">
                                  — Obs: {p.abono_pecuniario_obs}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  )
                })
              )}
            </div>
          </div>{' '}
        </TabsContent>

        {/* ABA 5: DOCUMENTOS */}
        <TabsContent value="documentos" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Documentos e Arquivos do Colaborador
              </h2>
              <p className="text-[11px] text-slate-500">
                Prontuário digital vinculado à fonte única de Tipos de Documentos, com suporte a
                edição e substituição com auditoria.
              </p>
            </div>
            {(isAdmin || can('documentos', 'criar')) && (
              <Button
                size="sm"
                onClick={() => {
                  const ativos = tiposDocsCadastrados.filter((t) => t.ativo)
                  if (ativos.length > 0) {
                    setDocTipoId(ativos[0].id)
                    setDocTipo(ativos[0].nome)
                  }
                  setDocFile(null)
                  setDocDescricao('')
                  setModalDocAberto(true)
                }}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
              >
                <UploadCloud className="w-3.5 h-3.5 mr-1" /> Enviar Documento Manual
              </Button>
            )}
          </div>

          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Descrição</th>
                    <th className="p-3">Tipo de Documento</th>
                    <th className="p-3">Data de Envio</th>
                    <th className="p-3">Arquivo</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documentos.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">
                        Nenhum documento digital anexado.
                      </td>
                    </tr>
                  ) : (
                    documentos.map((d) => {
                      const fileUrl = pb.files.getURL(d, d.arquivo)
                      const tipoNome =
                        d.expand?.tipo_documento_id?.nome ||
                        tiposDocsCadastrados.find((t) => t.id === d.tipo_documento_id)?.nome ||
                        d.tipo ||
                        'Outro'
                      return (
                        <tr key={d.id} className="hover:bg-slate-50">
                          <td className="p-3 font-semibold text-slate-800">
                            {d.descricao || 'Sem descrição'}
                          </td>
                          <td className="p-3">
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-slate-50 border-slate-300"
                            >
                              {tipoNome}
                            </Badge>
                          </td>
                          <td className="p-3 font-mono text-slate-500">
                            {formatarData(d.created)}
                          </td>
                          <td className="p-3">
                            <a
                              href={fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-amber-700 hover:underline inline-flex items-center gap-1 font-medium font-mono text-[11px]"
                            >
                              <File className="w-3.5 h-3.5" /> {d.arquivo}
                            </a>
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAbrirEditarDoc(d)}
                              className="h-7 w-7 text-slate-500 hover:text-amber-600"
                              title="Editar documento ou substituir arquivo (com auditoria)"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleExcluirDoc(d.id)}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                              title="Excluir documento"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </TabsContent>
      </Tabs>

      {/* MODAL: EDITAR CADASTRO COMPLETO */}
      <Dialog open={modalEdicaoAberto} onOpenChange={setModalEdicaoAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Editar Cadastro do Colaborador
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Atualize as informações do prontuário mestre.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEdicaoColab} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Label className="text-xs font-medium">Nome Completo *</Label>
                <Input
                  required
                  value={editColabData.nome_completo || ''}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, nome_completo: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Situação</Label>
                <Select
                  value={editColabData.situacao || 'Ativo'}
                  onValueChange={(v) => setEditColabData({ ...editColabData, situacao: v as any })}
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-medium">
                  Data de Rescisão{' '}
                  {editColabData.situacao === 'Inativo' && <span className="text-red-500">*</span>}
                </Label>
                <Input
                  type="date"
                  required={editColabData.situacao === 'Inativo'}
                  value={paraDataInput(editColabData.data_rescisao)}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, data_rescisao: e.target.value })
                  }
                  className={`text-xs mt-1 ${editColabData.situacao === 'Inativo' && !editColabData.data_rescisao ? 'border-red-400 bg-red-50/30 ring-1 ring-red-400' : ''}`}
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Cargo</Label>
                <Select
                  value={editColabData.cargo_id || ''}
                  onValueChange={(v) => setEditColabData({ ...editColabData, cargo_id: v })}
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {cargos
                      .filter((cg) => cg.ativo !== false || cg.id === editColabData.cargo_id)
                      .map((cg) => (
                        <SelectItem key={cg.id} value={cg.id}>
                          {cg.nome}
                          {cg.ativo === false ? ' (Inativo)' : ''}
                          {cg.perfil_politica_chave ? ` (Perfil: ${cg.perfil_politica_chave})` : ''}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-medium">Cargo de confiança? *</Label>
                <Select
                  value={editColabData.cargo_confianca ? 'sim' : 'nao'}
                  onValueChange={(v) =>
                    setEditColabData({ ...editColabData, cargo_confianca: v === 'sim' })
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
                <Label className="text-xs font-medium">Loja Atuante</Label>
                <Select
                  value={editColabData.loja_atuante_id || ''}
                  onValueChange={(v) => setEditColabData({ ...editColabData, loja_atuante_id: v })}
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue placeholder="Selecione" />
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
                <Label className="text-xs font-medium">Loja Registro (CTPS)</Label>
                <Select
                  value={editColabData.loja_registro_id || ''}
                  onValueChange={(v) => setEditColabData({ ...editColabData, loja_registro_id: v })}
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue placeholder="Selecione" />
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
                <Label className="text-xs font-medium">CPF</Label>
                <Input
                  placeholder="000.000.000-00"
                  value={editColabData.cpf || ''}
                  onChange={(e) => {
                    const formatado = formatarCpf(e.target.value)
                    setEditColabData({ ...editColabData, cpf: formatado })
                  }}
                  maxLength={14}
                  inputMode="numeric"
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">RG</Label>
                <Input
                  value={editColabData.rg || ''}
                  onChange={(e) => setEditColabData({ ...editColabData, rg: e.target.value })}
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">CTPS Nº</Label>
                <Input
                  value={editColabData.ctps_numero || editColabData.ctps || ''}
                  onChange={(e) =>
                    setEditColabData({
                      ...editColabData,
                      ctps_numero: e.target.value,
                      ctps: e.target.value,
                    })
                  }
                  placeholder="Número da CTPS"
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">CTPS Série</Label>
                <Input
                  value={editColabData.ctps_serie || ''}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, ctps_serie: e.target.value })
                  }
                  placeholder="Série da CTPS"
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">PIS / PASEP</Label>
                <Input
                  value={editColabData.pis || ''}
                  onChange={(e) => setEditColabData({ ...editColabData, pis: e.target.value })}
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Nacionalidade</Label>
                <Input
                  value={editColabData.nacionalidade ?? 'Brasileira'}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, nacionalidade: e.target.value })
                  }
                  placeholder="Ex: Brasileira"
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Estado Civil</Label>
                <Select
                  value={editColabData.estado_civil || 'Solteiro(a)'}
                  onValueChange={(v) =>
                    setEditColabData({ ...editColabData, estado_civil: v as any })
                  }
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

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Possui filhos?</Label>
                <div className="flex items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="edit_possui_filhos"
                      checked={Boolean(editColabData.possui_filhos)}
                      onChange={() =>
                        setEditColabData({
                          ...editColabData,
                          possui_filhos: true,
                          qtd_filhos:
                            editColabData.qtd_filhos && editColabData.qtd_filhos > 0
                              ? editColabData.qtd_filhos
                              : 1,
                        })
                      }
                      className="text-amber-600 focus:ring-amber-500"
                    />
                    <span>Sim</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="edit_possui_filhos"
                      checked={!editColabData.possui_filhos}
                      onChange={() =>
                        setEditColabData({
                          ...editColabData,
                          possui_filhos: false,
                          qtd_filhos: 0,
                        })
                      }
                      className="text-amber-600 focus:ring-amber-500"
                    />
                    <span>Não</span>
                  </label>
                </div>
              </div>

              <div>
                <Label className="text-xs font-medium">Quantidade de filhos</Label>
                <Input
                  type="number"
                  min={0}
                  max={20}
                  disabled={!editColabData.possui_filhos}
                  value={editColabData.possui_filhos ? (editColabData.qtd_filhos ?? '') : 0}
                  onChange={(e) =>
                    setEditColabData({
                      ...editColabData,
                      qtd_filhos: parseInt(e.target.value) || 0,
                    })
                  }
                  className="text-xs mt-1 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Data de Admissão</Label>
                <Input
                  type="date"
                  value={paraDataInput(editColabData.data_admissao)}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, data_admissao: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Data de Nascimento</Label>
                <Input
                  type="date"
                  value={paraDataInput(editColabData.data_nascimento)}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, data_nascimento: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Nome da Mãe</Label>
                <Input
                  placeholder="Nome completo da mãe"
                  value={editColabData.nome_mae || ''}
                  onChange={(e) => setEditColabData({ ...editColabData, nome_mae: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Celular / WhatsApp</Label>
                <Input
                  value={editColabData.celular || ''}
                  onChange={(e) => setEditColabData({ ...editColabData, celular: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">E-mail</Label>
                <Input
                  type="email"
                  value={editColabData.email || ''}
                  onChange={(e) => setEditColabData({ ...editColabData, email: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Contato de Emergência (Nome)</Label>
                <Input
                  placeholder="Nome do contato"
                  value={editColabData.contato_emergencia || ''}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, contato_emergencia: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Telefone Contato de Emergência</Label>
                <Input
                  placeholder="(00) 00000-0000"
                  value={editColabData.telefone_emergencia || ''}
                  onChange={(e) =>
                    setEditColabData({
                      ...editColabData,
                      telefone_emergencia: formatarTelefone(e.target.value),
                    })
                  }
                  maxLength={15}
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">CEP</Label>
                  {buscandoCepEdicao && (
                    <span className="text-[10px] text-amber-600 animate-pulse font-medium">
                      Buscando endereço...
                    </span>
                  )}
                </div>
                <Input
                  placeholder="12000-000"
                  value={editColabData.cep || ''}
                  onChange={(e) => {
                    const formatado = formatarCep(e.target.value)
                    setEditColabData({ ...editColabData, cep: formatado })
                    const limpo = limparCep(formatado)
                    if (limpo.length === 8) {
                      handleBuscarCepEdicao(limpo)
                    }
                  }}
                  onBlur={() => {
                    if (editColabData.cep) {
                      handleBuscarCepEdicao(editColabData.cep)
                    }
                  }}
                  maxLength={9}
                  className="text-xs mt-1 font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="text-xs font-medium">Endereço (Logradouro)</Label>
                <Input
                  value={editColabData.endereco || ''}
                  onChange={(e) => {
                    setCamposEditadosManualmente((prev) => ({ ...prev, endereco: true }))
                    setEditColabData({ ...editColabData, endereco: e.target.value })
                  }}
                  placeholder="Rua, Avenida, Praça..."
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Número</Label>
                <Input
                  value={editColabData.endereco_numero || ''}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, endereco_numero: e.target.value })
                  }
                  placeholder="Ex: 120, S/N"
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Complemento</Label>
                <Input
                  value={editColabData.complemento || ''}
                  onChange={(e) =>
                    setEditColabData({ ...editColabData, complemento: e.target.value })
                  }
                  placeholder="Apto, Bloco..."
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Bairro</Label>
                <Input
                  value={editColabData.bairro || ''}
                  onChange={(e) => {
                    setCamposEditadosManualmente((prev) => ({ ...prev, bairro: true }))
                    setEditColabData({ ...editColabData, bairro: e.target.value })
                  }}
                  placeholder="Bairro"
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Cidade</Label>
                <Input
                  value={editColabData.cidade || ''}
                  onChange={(e) => {
                    setCamposEditadosManualmente((prev) => ({ ...prev, cidade: true }))
                    setEditColabData({ ...editColabData, cidade: e.target.value })
                  }}
                  placeholder="Cidade"
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEdicaoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Alterações
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL DE CONFIRMAÇÃO DE REATIVAÇÃO: Correção vs Recontratação */}
      <Dialog open={modalReativacaoAberto} onOpenChange={setModalReativacaoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-5 h-5 text-emerald-600" />
              Reativar Colaborador
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              O colaborador <strong className="text-slate-800">
                {colaborador.nome_completo}
              </strong>{' '}
              está atualmente <strong>Inativo</strong>. Escolha o tipo de reativação a ser
              realizada:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2">
              <label
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  tipoReativacaoEscolhida === 'correcao'
                    ? 'border-emerald-500 bg-emerald-50/40'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
                onClick={() => setTipoReativacaoEscolhida('correcao')}
              >
                <input
                  type="radio"
                  name="tipoReativacao"
                  className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                  checked={tipoReativacaoEscolhida === 'correcao'}
                  onChange={() => setTipoReativacaoEscolhida('correcao')}
                />
                <div>
                  <span className="font-semibold text-slate-900 block">Correção de engano</span>
                  <span className="text-[11px] text-slate-500 block">
                    Remove a data de rescisão e restaura o status Ativo no cadastro e no contrato.
                    Não cria novo vínculo.
                  </span>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  tipoReativacaoEscolhida === 'recontratacao'
                    ? 'border-emerald-500 bg-emerald-50/40'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
                onClick={() => setTipoReativacaoEscolhida('recontratacao')}
              >
                <input
                  type="radio"
                  name="tipoReativacao"
                  className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                  checked={tipoReativacaoEscolhida === 'recontratacao'}
                  onChange={() => setTipoReativacaoEscolhida('recontratacao')}
                />
                <div>
                  <span className="font-semibold text-slate-900 block">
                    Recontratação (Novo Vínculo)
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    Preserva o contrato anterior e a rescisão no histórico e cria um novo contrato
                    ativo a partir de hoje.
                  </span>
                </div>
              </label>
            </div>

            <div>
              <Label className="text-xs font-medium text-slate-700">Motivo / Observações</Label>
              <Input
                placeholder={
                  tipoReativacaoEscolhida === 'correcao'
                    ? 'Ex: Inativado por engano'
                    : 'Ex: Novo processo seletivo'
                }
                value={motivoReativacao}
                onChange={(e) => setMotivoReativacao(e.target.value)}
                className="text-xs mt-1"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={salvandoReativacao}
              onClick={() => setModalReativacaoAberto(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={salvandoReativacao}
              onClick={handleConfirmarReativacao}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {salvandoReativacao ? 'Processando...' : 'Confirmar Reativação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: NOVA MOVIMENTAÇÃO */}
      <Dialog open={modalMovimentacaoAberto} onOpenChange={setModalMovimentacaoAberto}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <History className="w-4 h-4 text-amber-600" />
              {movimentacaoEmEdicaoId
                ? 'Editar Movimentação do Colaborador'
                : 'Registrar Movimentação do Colaborador'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {movimentacaoEmEdicaoId
                ? 'Atualize os dados da movimentação histórica do colaborador.'
                : 'Selecione o tipo de movimentação. Os dados atuais do cadastro-mestre serão atualizados automaticamente mantendo os dados anteriores gravados no histórico.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarMovimentacao} className="space-y-3.5 py-2">
            {/* Tipo e Data de Vigência */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Tipo de Movimentação *</Label>
                <Select
                  value={movimentacaoForm.tipo || 'Transferência de Loja Atuante'}
                  onValueChange={(v) =>
                    handleMudarTipoMovimentacao(v as TipoColaboradorMovimentacao)
                  }
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tiposMovimentacaoAux.length > 0 ? (
                      tiposMovimentacaoAux
                        .filter((tm) => tm.ativo || tm.nome === movimentacaoForm.tipo)
                        .map((tm) => (
                          <SelectItem key={tm.id} value={tm.nome}>
                            {tm.nome} {!tm.ativo ? '(Inativo)' : ''}
                          </SelectItem>
                        ))
                    ) : (
                      <>
                        <SelectItem value="Admissão">Admissão</SelectItem>
                        <SelectItem value="Alteração de cargo/função">
                          Alteração de cargo/função
                        </SelectItem>
                        <SelectItem value="Promoção">Promoção</SelectItem>
                        <SelectItem value="Transferência de Loja Atuante">
                          Transferência de Loja Atuante
                        </SelectItem>
                        <SelectItem value="Transferência de Loja de Registro">
                          Transferência de Loja de Registro
                        </SelectItem>
                        <SelectItem value="Transferência entre CNPJs">
                          Transferência entre CNPJs
                        </SelectItem>
                        <SelectItem value="Alteração de jornada/carga horária">
                          Alteração de jornada/carga horária
                        </SelectItem>
                        <SelectItem value="Afastamento">Afastamento</SelectItem>
                        <SelectItem value="Retorno de afastamento">
                          Retorno de afastamento
                        </SelectItem>
                        <SelectItem value="Rescisão">Rescisão</SelectItem>
                        <SelectItem value="Recontratação">Recontratação</SelectItem>
                        <SelectItem value="Alteração contratual">Alteração contratual</SelectItem>
                        <SelectItem value="Outro">Outro</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-medium">Data de Vigência *</Label>
                <Input
                  type="date"
                  required
                  value={paraDataInput(movimentacaoForm.data_vigencia)}
                  onChange={(e) =>
                    setMovimentacaoForm({ ...movimentacaoForm, data_vigencia: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>
            </div>

            {/* SEÇÃO DINÂMICA: Conforme o tipo selecionado */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
              {/* CASO 1: Transferência de Loja Atuante */}
              {movimentacaoForm.tipo === 'Transferência de Loja Atuante' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-500">
                      Loja Atuante Anterior
                    </Label>
                    <Select
                      value={movimentacaoForm.loja_atuante_anterior_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, loja_atuante_anterior_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1 bg-slate-100">
                        <SelectValue placeholder="Selecione" />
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
                    <Label className="text-xs font-medium text-emerald-700">
                      Nova Loja Atuante *
                    </Label>
                    <Select
                      value={movimentacaoForm.loja_atuante_nova_id || ''}
                      onValueChange={(v) => {
                        const targetCargoId =
                          movimentacaoForm.cargo_novo_id ||
                          movimentacaoForm.cargo_anterior_id ||
                          colaborador?.cargo_id
                        setMovimentacaoForm({
                          ...movimentacaoForm,
                          loja_atuante_nova_id: v,
                          cargo_novo_id: targetCargoId,
                        })
                      }}
                    >
                      <SelectTrigger className="text-xs mt-1 border-emerald-300">
                        <SelectValue placeholder="Selecione a nova loja" />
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

                  <div className="sm:col-span-2">
                    <Label className="text-xs font-medium text-purple-700">
                      Cargo / Função na Nova Loja *
                    </Label>
                    <Select
                      value={movimentacaoForm.cargo_novo_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, cargo_novo_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1 border-purple-300">
                        <SelectValue placeholder="Selecione ou confirme o cargo da nova loja" />
                      </SelectTrigger>
                      <SelectContent>
                        {cargos
                          .filter(
                            (cg) => cg.ativo !== false || cg.id === movimentacaoForm.cargo_novo_id,
                          )
                          .map((cg) => (
                            <SelectItem key={cg.id} value={cg.id}>
                              {cg.nome}
                              {cg.ativo === false ? ' (Inativo)' : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Ao selecionar a loja, o cargo atual foi mantido como padrão. Você pode
                      alterá-lo se a função na nova loja for diferente.
                    </span>
                  </div>
                </div>
              )}

              {/* CASO 2: Transferência de Loja de Registro */}
              {movimentacaoForm.tipo === 'Transferência de Loja de Registro' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-500">
                      Loja de Registro Anterior
                    </Label>
                    <Select
                      value={movimentacaoForm.loja_registro_anterior_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, loja_registro_anterior_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1 bg-slate-100">
                        <SelectValue placeholder="Selecione" />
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
                    <Label className="text-xs font-medium text-emerald-700">
                      Nova Loja de Registro (CTPS) *
                    </Label>
                    <Select
                      value={movimentacaoForm.loja_registro_nova_id || ''}
                      onValueChange={(v) => {
                        const targetCargoId =
                          movimentacaoForm.cargo_novo_id ||
                          movimentacaoForm.cargo_anterior_id ||
                          colaborador?.cargo_id
                        setMovimentacaoForm({
                          ...movimentacaoForm,
                          loja_registro_nova_id: v,
                          cargo_novo_id: targetCargoId,
                        })
                      }}
                    >
                      <SelectTrigger className="text-xs mt-1 border-emerald-300">
                        <SelectValue placeholder="Selecione a nova loja" />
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

                  <div className="sm:col-span-2">
                    <Label className="text-xs font-medium text-purple-700">
                      Cargo / Função na Nova Loja *
                    </Label>
                    <Select
                      value={movimentacaoForm.cargo_novo_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, cargo_novo_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1 border-purple-300">
                        <SelectValue placeholder="Selecione ou confirme o cargo da nova loja" />
                      </SelectTrigger>
                      <SelectContent>
                        {cargos
                          .filter(
                            (cg) => cg.ativo !== false || cg.id === movimentacaoForm.cargo_novo_id,
                          )
                          .map((cg) => (
                            <SelectItem key={cg.id} value={cg.id}>
                              {cg.nome}
                              {cg.ativo === false ? ' (Inativo)' : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {/* CASO 3: Transferência entre CNPJs */}
              {movimentacaoForm.tipo === 'Transferência entre CNPJs' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-medium text-slate-500">
                        CNPJ / Empresa Anterior
                      </Label>
                      <Select
                        value={movimentacaoForm.cnpj_anterior_id || ''}
                        onValueChange={(v) =>
                          setMovimentacaoForm({ ...movimentacaoForm, cnpj_anterior_id: v })
                        }
                      >
                        <SelectTrigger className="text-xs mt-1 bg-slate-100">
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {empresas.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id}>
                              {emp.nome_fantasia} ({emp.cnpj})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs font-medium text-emerald-700">
                        Novo CNPJ / Empresa *
                      </Label>
                      <Select
                        value={movimentacaoForm.cnpj_novo_id || ''}
                        onValueChange={(v) =>
                          setMovimentacaoForm({ ...movimentacaoForm, cnpj_novo_id: v })
                        }
                      >
                        <SelectTrigger className="text-xs mt-1 border-emerald-300">
                          <SelectValue placeholder="Selecione o novo CNPJ" />
                        </SelectTrigger>
                        <SelectContent>
                          {empresas.map((emp) => (
                            <SelectItem key={emp.id} value={emp.id}>
                              {emp.nome_fantasia} ({emp.cnpj})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div>
                    <Label className="text-xs font-medium text-slate-700">
                      Nova Loja de Registro (opcional)
                    </Label>
                    <Select
                      value={movimentacaoForm.loja_registro_nova_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, loja_registro_nova_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1">
                        <SelectValue placeholder="Selecione a loja correspondente ao novo CNPJ" />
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
              )}

              {/* CASO 4: Cargo / Promoção */}
              {(movimentacaoForm.tipo === 'Alteração de cargo/função' ||
                movimentacaoForm.tipo === 'Promoção') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-500">Cargo Anterior</Label>
                    <Select
                      value={movimentacaoForm.cargo_anterior_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, cargo_anterior_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1 bg-slate-100">
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {cargos.map((cg) => (
                          <SelectItem key={cg.id} value={cg.id}>
                            {cg.nome}
                            {cg.ativo === false ? ' (Inativo)' : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-purple-700">Novo Cargo *</Label>
                    <Select
                      value={movimentacaoForm.cargo_novo_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, cargo_novo_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1 border-purple-300">
                        <SelectValue placeholder="Selecione o novo cargo" />
                      </SelectTrigger>
                      <SelectContent>
                        {cargos
                          .filter(
                            (cg) => cg.ativo !== false || cg.id === movimentacaoForm.cargo_novo_id,
                          )
                          .map((cg) => (
                            <SelectItem key={cg.id} value={cg.id}>
                              {cg.nome}
                              {cg.ativo === false ? ' (Inativo)' : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {/* CASO 6: Alteração de Jornada */}
              {movimentacaoForm.tipo === 'Alteração de jornada/carga horária' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-500">Jornada Anterior</Label>
                    <Input
                      placeholder="Ex: 44h semanais, 6x1 das 14h às 22h"
                      value={movimentacaoForm.jornada_anterior || ''}
                      onChange={(e) =>
                        setMovimentacaoForm({
                          ...movimentacaoForm,
                          jornada_anterior: e.target.value,
                        })
                      }
                      className="text-xs mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-blue-700">Nova Jornada *</Label>
                    <Input
                      placeholder="Ex: 40h semanais, 5x2 das 08h às 17h"
                      value={movimentacaoForm.jornada_nova || ''}
                      onChange={(e) =>
                        setMovimentacaoForm({
                          ...movimentacaoForm,
                          jornada_nova: e.target.value,
                        })
                      }
                      className="text-xs mt-1 border-blue-300"
                    />
                  </div>
                </div>
              )}

              {/* CASO 7: Admissão ou Recontratação */}
              {(movimentacaoForm.tipo === 'Admissão' ||
                movimentacaoForm.tipo === 'Recontratação') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-medium">Cargo de Ingresso</Label>
                    <Select
                      value={movimentacaoForm.cargo_novo_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, cargo_novo_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1">
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {cargos
                          .filter(
                            (cg) => cg.ativo !== false || cg.id === movimentacaoForm.cargo_novo_id,
                          )
                          .map((cg) => (
                            <SelectItem key={cg.id} value={cg.id}>
                              {cg.nome}
                              {cg.ativo === false ? ' (Inativo)' : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium">Loja Atuante de Ingresso</Label>
                    <Select
                      value={movimentacaoForm.loja_atuante_nova_id || ''}
                      onValueChange={(v) =>
                        setMovimentacaoForm({ ...movimentacaoForm, loja_atuante_nova_id: v })
                      }
                    >
                      <SelectTrigger className="text-xs mt-1">
                        <SelectValue placeholder="Selecione" />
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
              )}

              {/* CASO 8: Afastamento / Retorno / Rescisão / Contratual / Outro */}
              {(movimentacaoForm.tipo === 'Afastamento' ||
                movimentacaoForm.tipo === 'Retorno de afastamento' ||
                movimentacaoForm.tipo === 'Rescisão' ||
                movimentacaoForm.tipo === 'Alteração contratual' ||
                movimentacaoForm.tipo === 'Outro' ||
                ![
                  'Transferência de Loja Atuante',
                  'Transferência de Loja de Registro',
                  'Transferência entre CNPJs',
                  'Alteração de cargo/função',
                  'Promoção',
                  'Alteração de jornada/carga horária',
                  'Admissão',
                  'Recontratação',
                ].includes(movimentacaoForm.tipo || '')) && (
                <div>
                  <p className="text-xs text-slate-600">
                    {movimentacaoForm.tipo === 'Afastamento' &&
                      'Registre o início do afastamento médico, licença-maternidade ou inss.'}
                    {movimentacaoForm.tipo === 'Retorno de afastamento' &&
                      'Retorno das atividades normais do colaborador.'}
                    {movimentacaoForm.tipo === 'Rescisão' &&
                      'Encerramento do vínculo contratual (o status do colaborador será atualizado para Inativo).'}
                    {movimentacaoForm.tipo === 'Alteração contratual' &&
                      'Aditivos de contrato, prorrogação ou alteração de cláusulas.'}
                    {movimentacaoForm.tipo === 'Outro' &&
                      'Outra alteração de trajetória funcional.'}
                    {![
                      'Afastamento',
                      'Retorno de afastamento',
                      'Rescisão',
                      'Alteração contratual',
                      'Outro',
                    ].includes(movimentacaoForm.tipo || '') &&
                      'Registre a data de vigência, observações e anexe o comprovante correspondente.'}
                  </p>
                </div>
              )}
            </div>

            {/* Motivo e Observações */}
            <div>
              <Label className="text-xs font-medium">Motivo / Justificativa</Label>
              <Input
                placeholder="Ex: Pedido do gestor, adequação de escala, mérito profissional..."
                value={movimentacaoForm.motivo || ''}
                onChange={(e) =>
                  setMovimentacaoForm({ ...movimentacaoForm, motivo: e.target.value })
                }
                className="text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-medium">Observações</Label>
              <Input
                placeholder="Informações adicionais do histórico"
                value={movimentacaoForm.observacoes || ''}
                onChange={(e) =>
                  setMovimentacaoForm({ ...movimentacaoForm, observacoes: e.target.value })
                }
                className="text-xs mt-1"
              />
            </div>

            {/* Upload de Arquivo Direto no Formulário */}
            <div className="p-3 bg-amber-50/40 rounded-lg border border-amber-200 space-y-2">
              <Label className="text-xs font-medium text-amber-900 block">
                Comprovante / Anexo (Upload de Arquivo)
              </Label>
              <Input
                type="file"
                onChange={(e) => setMovArquivoUpload(e.target.files?.[0] || null)}
                className="text-xs bg-white"
              />
              <span className="text-[10px] text-slate-500 block">
                O arquivo será salvo no prontuário do colaborador e vinculado a esta movimentação.
              </span>
            </div>

            {/* Documento Vinculado Existente */}
            <div>
              <Label className="text-xs font-medium">Ou vincular a documento já existente</Label>
              <Select
                value={movimentacaoForm.documento_id || 'none'}
                onValueChange={(v) =>
                  setMovimentacaoForm({
                    ...movimentacaoForm,
                    documento_id: v === 'none' ? undefined : v,
                  })
                }
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Vincular a um documento do prontuário" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum documento pré-existente selecionado</SelectItem>
                  {documentos.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.descricao || 'Sem descrição'} ({d.tipo || 'Geral'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setModalMovimentacaoAberto(false)
                  setMovimentacaoEmEdicaoId(null)
                  setMovArquivoUpload(null)
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {movimentacaoEmEdicaoId ? 'Salvar Alterações' : 'Salvar Movimentação'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: NOVO OU EDITAR CONTRATO */}
      <Dialog open={modalContratoAberto} onOpenChange={setModalContratoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              {contratoEmEdicaoId ? 'Editar Contrato de Trabalho' : 'Novo Contrato de Trabalho'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {contratoEmEdicaoId
                ? 'Atualize os dados e a situação contratual do colaborador.'
                : 'Registre início, experiência e prorrogações do colaborador.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarContrato} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Data de Início *</Label>
              <Input
                type="date"
                required
                value={paraDataInput(contratoForm.data_inicio)}
                onChange={(e) => setContratoForm({ ...contratoForm, data_inicio: e.target.value })}
                className="text-xs mt-1"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="check_exp"
                checked={!!contratoForm.contrato_experiencia}
                onChange={(e) =>
                  setContratoForm({ ...contratoForm, contrato_experiencia: e.target.checked })
                }
                className="rounded border-slate-300 text-amber-600"
              />
              <label htmlFor="check_exp" className="text-xs text-slate-700">
                Contrato de Experiência
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium">1ª Prorrogação</Label>
                <Input
                  type="date"
                  value={paraDataInput(contratoForm.primeira_prorrogacao)}
                  onChange={(e) =>
                    setContratoForm({ ...contratoForm, primeira_prorrogacao: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs font-medium">2ª Prorrogação</Label>
                <Input
                  type="date"
                  value={paraDataInput(contratoForm.segunda_prorrogacao)}
                  onChange={(e) =>
                    setContratoForm({ ...contratoForm, segunda_prorrogacao: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-medium">Situação do Contrato</Label>
              <Select
                value={
                  contratoForm.situacao_id ||
                  (situacoesContrato.find((s) => s.nome === contratoForm.situacao)?.id ?? '') ||
                  'custom'
                }
                onValueChange={(v) => {
                  if (v === 'custom') return
                  const sObj = situacoesContrato.find((s) => s.id === v)
                  setContratoForm({
                    ...contratoForm,
                    situacao_id: v,
                    situacao: sObj ? (sObj.nome as any) : contratoForm.situacao,
                  })
                }}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione a situação" />
                </SelectTrigger>
                <SelectContent>
                  {situacoesContrato.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome}
                    </SelectItem>
                  ))}
                  {situacoesContrato.length === 0 && (
                    <>
                      <SelectItem value="Ativo">Ativo</SelectItem>
                      <SelectItem value="Prorrogado">Prorrogado</SelectItem>
                      <SelectItem value="Efetivado">Efetivado</SelectItem>
                      <SelectItem value="Rescindido">Rescindido</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            {(contratoForm.situacao === 'Rescindido' ||
              situacoesContrato.find((s) => s.id === contratoForm.situacao_id)?.nome ===
                'Rescindido') && (
              <div>
                <Label className="text-xs font-medium">Data de Rescisão</Label>
                <Input
                  type="date"
                  value={paraDataInput(contratoForm.data_rescisao)}
                  onChange={(e) =>
                    setContratoForm({ ...contratoForm, data_rescisao: e.target.value })
                  }
                  className="text-xs mt-1"
                />
              </div>
            )}

            <div>
              <Label className="text-xs font-medium">Observações</Label>
              <Input
                placeholder="Detalhes ou cláusulas específicas"
                value={contratoForm.observacoes || ''}
                onChange={(e) => setContratoForm({ ...contratoForm, observacoes: e.target.value })}
                className="text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalContratoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {contratoEmEdicaoId ? 'Salvar Alterações' : 'Salvar Contrato'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: LANÇAR MOVIMENTO DE FOLGA */}
      <Dialog open={modalFolgaAberto} onOpenChange={setModalFolgaAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Lançar Movimento de Folga</DialogTitle>
            <DialogDescription className="text-xs">
              Crédito soma ao saldo; Concessão desconta; Ajuste/Cancelamento atualizam o livro de
              movimentações.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarFolga} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Tipo de Movimentação *</Label>
              <Select
                value={folgaForm.tipo || 'Crédito de folga'}
                onValueChange={(v) => setFolgaForm({ ...folgaForm, tipo: v as TipoMovimentoFolga })}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Crédito de folga">Crédito de folga (+)</SelectItem>
                  <SelectItem value="Concessão">Concessão / Usufruída (-)</SelectItem>
                  <SelectItem value="Ajuste">Ajuste de saldo (±)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium">Data do Fato *</Label>
                <Input
                  type="date"
                  required
                  value={paraDataInput(folgaForm.data)}
                  onChange={(e) => setFolgaForm({ ...folgaForm, data: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Qtd de Dias *</Label>
                <Input
                  type="number"
                  step="0.5"
                  required
                  value={folgaForm.qtd_dias ?? 1}
                  onChange={(e) =>
                    setFolgaForm({ ...folgaForm, qtd_dias: parseFloat(e.target.value) || 0 })
                  }
                  className="text-xs mt-1 font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-medium">Motivo</Label>
              <Input
                placeholder="Ex: Trabalho em domingo, feriado trabalhado, folga gozada..."
                value={folgaForm.motivo || ''}
                onChange={(e) => setFolgaForm({ ...folgaForm, motivo: e.target.value })}
                className="text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-medium">Observações adicionais</Label>
              <Input
                placeholder="Detalhes ou justificativa"
                value={folgaForm.observacao || ''}
                onChange={(e) => setFolgaForm({ ...folgaForm, observacao: e.target.value })}
                className="text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalFolgaAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Registrar Movimento
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: NOVO PERÍODO AQUISITIVO */}
      <Dialog open={modalFeriasPeriodoAberto} onOpenChange={setModalFeriasPeriodoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              Novo Período Aquisitivo de Férias
            </DialogTitle>
            <DialogDescription className="text-xs">
              12 meses de aquisição + 12 meses para concessão legal.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarPeriodo} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Início Aquisitivo *</Label>
              <Input
                type="date"
                required
                value={paraDataInput(periodoForm.inicio_aquisitivo)}
                onChange={(e) => {
                  const ini = e.target.value
                  const dIni = new Date(ini + 'T00:00:00')
                  if (!isNaN(dIni.getTime())) {
                    // + 12 meses menos 1 dia para fim aquisitivo
                    const dFim = new Date(dIni)
                    dFim.setFullYear(dFim.getFullYear() + 1)
                    dFim.setDate(dFim.getDate() - 1)
                    // + 12 meses adicionais para limite de concessao
                    const dLim = new Date(dFim)
                    dLim.setFullYear(dLim.getFullYear() + 1)

                    const formatISO = (d: Date) => {
                      const yr = d.getFullYear()
                      const mo = String(d.getMonth() + 1).padStart(2, '0')
                      const dy = String(d.getDate()).padStart(2, '0')
                      return `${yr}-${mo}-${dy}`
                    }

                    setPeriodoForm({
                      ...periodoForm,
                      inicio_aquisitivo: ini,
                      fim_aquisitivo: formatISO(dFim),
                      limite_concessao: formatISO(dLim),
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
                  value={paraDataInput(periodoForm.fim_aquisitivo)}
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
                  value={paraDataInput(periodoForm.limite_concessao)}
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
                onClick={() => setModalFeriasPeriodoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Período
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: AGENDAR / REGISTRAR EVENTO DE FÉRIAS */}
      <Dialog open={modalFeriasEventoAberto} onOpenChange={setModalFeriasEventoAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Agendar / Registrar Férias</DialogTitle>
            <DialogDescription className="text-xs">
              Informe as datas planejadas ou realizadas e eventual abono pecuniário.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEvento} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Período Aquisitivo de Referência *</Label>
              <Select
                value={eventoForm.periodo_id || ''}
                onValueChange={(v) => setEventoForm({ ...eventoForm, periodo_id: v })}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione o período" />
                </SelectTrigger>
                <SelectContent>
                  {feriasPeriodos.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {formatarData(p.inicio_aquisitivo)} até {formatarData(p.fim_aquisitivo)}{' '}
                      (Limite: {formatarData(p.limite_concessao)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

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
                  <Label className="text-[11px]">Venda / Abono (dias)</Label>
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
                onClick={() => setModalFeriasEventoAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Evento
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: UPLOAD DE DOCUMENTO */}
      <Dialog open={modalDocAberto} onOpenChange={setModalDocAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Anexar Documento Digital</DialogTitle>
            <DialogDescription className="text-xs">
              Envie contratos, laudos, termos ou comprovantes em PDF ou imagem.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUploadDoc} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Arquivo *</Label>
              <Input
                type="file"
                required
                onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                className="text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-medium">Tipo de Documento (Fonte Única) *</Label>
              <Select
                value={docTipoId || ''}
                onValueChange={(v) => {
                  setDocTipoId(v)
                  const t = tiposDocsCadastrados.find((item) => item.id === v)
                  if (t) setDocTipo(t.nome)
                }}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione o tipo de documento" />
                </SelectTrigger>
                <SelectContent>
                  {tiposDocsCadastrados
                    .filter((t) => t.ativo)
                    .map((td) => (
                      <SelectItem key={td.id} value={td.id}>
                        {td.nome}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium">Descrição</Label>
              <Input
                placeholder="Ex: Contrato de experiência assinado"
                value={docDescricao}
                onChange={(e) => setDocDescricao(e.target.value)}
                className="text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalDocAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Enviar Arquivo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDITAR CONTROLE DE FÉRIAS (3 PERÍODOS + ABONO PECUNIÁRIO + SALDO) */}
      <Dialog open={modalEditarFeriasAberto} onOpenChange={setModalEditarFeriasAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Controle de Férias — Período Aquisitivo
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {periodoFeriasEmEdicao && (
                <span>
                  Período Aquisitivo: {formatarData(periodoFeriasEmEdicao.inicio_aquisitivo)} a{' '}
                  {formatarData(periodoFeriasEmEdicao.fim_aquisitivo)} (Direito:{' '}
                  <strong>{periodoFeriasEmEdicao.dias_direito || 30} dias</strong>)
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarFerias} className="space-y-4 py-2">
            {/* Resumo Dinâmico de Saldo */}
            {(() => {
              const direito = periodoFeriasEmEdicao?.dias_direito || 30
              const p1 = Number(feriasForm.periodo1_dias) || 0
              const p2 = Number(feriasForm.periodo2_dias) || 0
              const p3 = Number(feriasForm.periodo3_dias) || 0
              const abono = Number(feriasForm.abono_pecuniario_dias) || 0
              const totalUtilizado = p1 + p2 + p3 + abono
              const saldo = direito - totalUtilizado
              const estourou = totalUtilizado > direito

              return (
                <div
                  className={`p-3 rounded-lg border text-xs grid grid-cols-2 sm:grid-cols-4 gap-2 ${
                    estourou
                      ? 'bg-red-50 border-red-300 text-red-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Dias de Direito
                    </span>
                    <strong className="text-sm font-mono">{direito} dias</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Dias Utilizados
                    </span>
                    <strong className="text-sm font-mono text-blue-700">{p1 + p2 + p3} dias</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Dias Vendidos
                    </span>
                    <strong className="text-sm font-mono text-purple-700">{abono} dias</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-500 block">
                      Saldo Restante
                    </span>
                    <strong
                      className={`text-sm font-mono ${
                        estourou
                          ? 'text-red-600'
                          : saldo === 0
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {saldo} dias
                    </strong>
                  </div>
                  {estourou && (
                    <div className="col-span-full text-red-600 font-semibold text-[11px] pt-1 border-t border-red-200">
                      ⚠️ A soma dos períodos e abono excede os {direito} dias de direito! Ajuste os
                      dias antes de salvar.
                    </div>
                  )}
                </div>
              )
            })()}

            {/* Período 1 */}
            <div className="p-3 bg-slate-50/60 rounded-lg border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-800 uppercase block">
                1º Período de Férias
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Data Início</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.periodo1_inicio)}
                    onChange={(e) => {
                      const ini = e.target.value
                      const fim = feriasForm.periodo1_fim
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : feriasForm.periodo1_dias
                      setFeriasForm({
                        ...feriasForm,
                        periodo1_inicio: ini,
                        periodo1_dias: diasCalc || feriasForm.periodo1_dias,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Data Fim</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.periodo1_fim)}
                    onChange={(e) => {
                      const fim = e.target.value
                      const ini = feriasForm.periodo1_inicio
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : feriasForm.periodo1_dias
                      setFeriasForm({
                        ...feriasForm,
                        periodo1_fim: fim,
                        periodo1_dias: diasCalc || feriasForm.periodo1_dias,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Quantidade de Dias</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={feriasForm.periodo1_dias ?? 0}
                    onChange={(e) =>
                      setFeriasForm({
                        ...feriasForm,
                        periodo1_dias: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Período 2 */}
            <div className="p-3 bg-slate-50/60 rounded-lg border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-800 uppercase block">
                2º Período de Férias
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Data Início</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.periodo2_inicio)}
                    onChange={(e) => {
                      const ini = e.target.value
                      const fim = feriasForm.periodo2_fim
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : feriasForm.periodo2_dias
                      setFeriasForm({
                        ...feriasForm,
                        periodo2_inicio: ini,
                        periodo2_dias: diasCalc || feriasForm.periodo2_dias,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Data Fim</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.periodo2_fim)}
                    onChange={(e) => {
                      const fim = e.target.value
                      const ini = feriasForm.periodo2_inicio
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : feriasForm.periodo2_dias
                      setFeriasForm({
                        ...feriasForm,
                        periodo2_fim: fim,
                        periodo2_dias: diasCalc || feriasForm.periodo2_dias,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Quantidade de Dias</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={feriasForm.periodo2_dias ?? 0}
                    onChange={(e) =>
                      setFeriasForm({
                        ...feriasForm,
                        periodo2_dias: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Período 3 */}
            <div className="p-3 bg-slate-50/60 rounded-lg border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-800 uppercase block">
                3º Período de Férias
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Data Início</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.periodo3_inicio)}
                    onChange={(e) => {
                      const ini = e.target.value
                      const fim = feriasForm.periodo3_fim
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : feriasForm.periodo3_dias
                      setFeriasForm({
                        ...feriasForm,
                        periodo3_inicio: ini,
                        periodo3_dias: diasCalc || feriasForm.periodo3_dias,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Data Fim</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.periodo3_fim)}
                    onChange={(e) => {
                      const fim = e.target.value
                      const ini = feriasForm.periodo3_inicio
                      const diasCalc =
                        ini && fim ? calcularDiasPeriodo(ini, fim) : feriasForm.periodo3_dias
                      setFeriasForm({
                        ...feriasForm,
                        periodo3_fim: fim,
                        periodo3_dias: diasCalc || feriasForm.periodo3_dias,
                      })
                    }}
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Quantidade de Dias</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={feriasForm.periodo3_dias ?? 0}
                    onChange={(e) =>
                      setFeriasForm({
                        ...feriasForm,
                        periodo3_dias: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Abono Pecuniário (Venda de dias) */}
            <div className="p-3 bg-purple-50/50 rounded-lg border border-purple-200 space-y-2">
              <span className="text-xs font-bold text-purple-900 uppercase block">
                Abono Pecuniário (Venda de Dias de Férias)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <Label className="text-[11px]">Quantidade de Dias Vendidos (Máx 30)</Label>
                  <Input
                    type="number"
                    min="0"
                    max="30"
                    value={feriasForm.abono_pecuniario_dias ?? 0}
                    onChange={(e) =>
                      setFeriasForm({
                        ...feriasForm,
                        abono_pecuniario_dias: parseInt(e.target.value) || 0,
                      })
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Data do Abono</Label>
                  <Input
                    type="date"
                    value={paraDataInput(feriasForm.abono_pecuniario_data)}
                    onChange={(e) =>
                      setFeriasForm({ ...feriasForm, abono_pecuniario_data: e.target.value })
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[11px]">Observações do Abono</Label>
                  <Input
                    placeholder="Ex: Venda autorizada"
                    value={feriasForm.abono_pecuniario_obs || ''}
                    onChange={(e) =>
                      setFeriasForm({ ...feriasForm, abono_pecuniario_obs: e.target.value })
                    }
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
                onClick={() => setModalEditarFeriasAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Períodos de Férias
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: EDITAR DOCUMENTO DO COLABORADOR COM AUDITORIA */}
      <Dialog open={modalEditarDocAberto} onOpenChange={setModalEditarDocAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <Edit3 className="w-4 h-4 text-amber-600" />
              Editar Documento do Colaborador
            </DialogTitle>
            <DialogDescription className="text-xs">
              Altere o Tipo de Documento (fonte única), descrição ou substitua o arquivo anexo (com
              registro de auditoria).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarEditarDoc} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Tipo de Documento (Fonte Única) *</Label>
              <Select value={editDocTipoId} onValueChange={(v) => setEditDocTipoId(v)}>
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione o tipo de documento" />
                </SelectTrigger>
                <SelectContent>
                  {tiposDocsCadastrados
                    .filter((t) => t.ativo || t.id === editDocTipoId)
                    .map((td) => (
                      <SelectItem key={td.id} value={td.id}>
                        {td.nome} {!td.ativo ? '(Inativo)' : ''}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium">Descrição</Label>
              <Input
                placeholder="Ex: Contrato de trabalho assinado"
                value={editDocDescricao}
                onChange={(e) => setEditDocDescricao(e.target.value)}
                className="text-xs mt-1"
              />
            </div>

            <div className="p-3 bg-amber-50/50 rounded-lg border border-amber-200 space-y-1.5">
              <Label className="text-xs font-medium text-amber-900 block">
                Substituir Arquivo Atual (Opcional)
              </Label>
              {documentoEmEdicao && (
                <span className="text-[10px] text-slate-500 font-mono block truncate">
                  Arquivo atual: {documentoEmEdicao.arquivo}
                </span>
              )}
              <Input
                type="file"
                onChange={(e) => setEditDocArquivoNovo(e.target.files?.[0] || null)}
                className="text-xs bg-white"
              />
              <span className="text-[10px] text-slate-500 block">
                Se enviado, a substituição será registrada na trilha de auditoria do RH (quem,
                quando e arquivo anterior).
              </span>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalEditarDocAberto(false)}
                disabled={salvandoDocEdicao}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoDocEdicao}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {salvandoDocEdicao ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGO DE CONFIRMAÇÃO DE EXCLUSÃO DE MOVIMENTAÇÃO (COM JUSTIFICATIVA OBRIGATÓRIA) */}
      <AlertDialog
        open={!!movimentacaoParaExcluir}
        onOpenChange={(aberto) => {
          if (!aberto) {
            setMovimentacaoParaExcluir(null)
            setJustificativaExclusaoMov('')
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-bold text-red-600 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" /> Excluir Movimentação Funcional
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-3">
              <p>A movimentação será excluída e a ação registrada na auditoria.</p>
              {movimentacaoParaExcluir && (
                <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-[11px] space-y-1 text-slate-800">
                  <div>
                    <span className="font-semibold">Tipo:</span> {movimentacaoParaExcluir.tipo}
                  </div>
                  <div>
                    <span className="font-semibold">Vigência:</span>{' '}
                    {formatarData(movimentacaoParaExcluir.data_vigencia)}
                  </div>
                  {movimentacaoParaExcluir.expand?.cargo_novo_id && (
                    <div>
                      <span className="font-semibold">Cargo:</span>{' '}
                      {movimentacaoParaExcluir.expand?.cargo_novo_id?.nome}
                    </div>
                  )}
                  {movimentacaoParaExcluir.expand?.loja_atuante_nova_id && (
                    <div>
                      <span className="font-semibold">Loja Atuante:</span>{' '}
                      {getNomeCurtoLoja(movimentacaoParaExcluir.expand.loja_atuante_nova_id)}
                    </div>
                  )}
                  {movimentacaoParaExcluir.expand?.loja_registro_nova_id && (
                    <div>
                      <span className="font-semibold">Loja Registro:</span>{' '}
                      {getNomeCurtoLoja(movimentacaoParaExcluir.expand.loja_registro_nova_id)}
                    </div>
                  )}
                </div>
              )}
              <div className="space-y-1.5 pt-1">
                <Label
                  htmlFor="justificativa-exclusao-mov"
                  className="text-xs font-semibold text-slate-800"
                >
                  Justificativa da Exclusão <span className="text-red-600">*</span>
                </Label>
                <Input
                  id="justificativa-exclusao-mov"
                  value={justificativaExclusaoMov}
                  onChange={(e) => setJustificativaExclusaoMov(e.target.value)}
                  placeholder="Informe o motivo da exclusão desta movimentação..."
                  className="text-xs"
                  autoFocus
                />
                {!justificativaExclusaoMov.trim() && (
                  <p className="text-[10px] text-amber-600">
                    * O preenchimento da justificativa é obrigatório para confirmar a exclusão.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={excluindoMovimentacao}
              className="text-xs"
              onClick={() => {
                setMovimentacaoParaExcluir(null)
                setJustificativaExclusaoMov('')
              }}
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={!justificativaExclusaoMov.trim() || excluindoMovimentacao}
              onClick={handleConfirmarExclusaoMovimentacao}
              className="bg-red-600 hover:bg-red-700 text-white text-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {excluindoMovimentacao ? 'Excluindo...' : 'Confirmar exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* DIÁLOGO DE CONFIRMAÇÃO DE EXCLUSÃO DE PERÍODO DE FÉRIAS */}
      <AlertDialog
        open={!!periodoParaExcluir}
        onOpenChange={(aberto) => {
          if (!aberto) setPeriodoParaExcluir(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-bold text-red-600 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" /> Excluir Período de Férias
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              <p>Tem certeza de que deseja excluir este período aquisitivo de férias?</p>
              {periodoParaExcluir && (
                <div className="bg-slate-50 p-2.5 rounded border border-slate-200 font-mono text-slate-800 text-[11px]">
                  <div>
                    Período: {formatarData(periodoParaExcluir.inicio_aquisitivo)} a{' '}
                    {formatarData(periodoParaExcluir.fim_aquisitivo)}
                  </div>
                  <div>Limite Concessão: {formatarData(periodoParaExcluir.limite_concessao)}</div>
                  <div>Direito: {periodoParaExcluir.dias_direito || 30} dias</div>
                </div>
              )}
              <p className="text-slate-500">
                Esta ação removerá o período do colaborador e não poderá ser desfeita.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindoPeriodo} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={excluindoPeriodo}
              onClick={handleConfirmarExclusaoPeriodo}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {excluindoPeriodo ? 'Excluindo...' : 'Confirmar exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* DIÁLOGO DE CONFIRMAÇÃO DE EXCLUSÃO DE CONTRATO (SOFT DELETE) */}
      <AlertDialog
        open={!!contratoParaExcluir}
        onOpenChange={(aberto) => {
          if (!aberto) setContratoParaExcluir(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-bold text-slate-900">
              Excluir Contrato de Trabalho
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Tem certeza de que deseja excluir este contrato? Esta ação pode causar perda do
              histórico contratual do colaborador e não é recomendada. Sempre que possível, prefira
              inativar ou corrigir o contrato.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmarExclusaoContrato}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              Confirmar exclusão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* REQUISITO (4): Diálogo de Confirmação de Exclusão Definitiva (Hard Delete) */}
      <AlertDialog open={modalHardDeleteAberto} onOpenChange={setModalHardDeleteAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-red-600 flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              Exclusão Definitiva (Hard Delete)
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              <p>
                Tem certeza que deseja excluir <strong>definitivamente</strong> o cadastro de{' '}
                <strong className="text-slate-900">{colaborador.nome_completo}</strong>?
              </p>
              <p className="bg-red-50 text-red-800 p-2.5 rounded border border-red-200">
                Esta ação é irreversível. O registro será removido permanentemente do banco de
                dados, sem cópia ou registro de auditoria, juntamente com todos os seus contratos,
                folgas, férias e documentos vinculados.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindoHard} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={excluindoHard}
              onClick={handleConfirmarHardDelete}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
            >
              {excluindoHard ? 'Excluindo definitivamente...' : 'Sim, excluir definitivamente'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default ColaboradorDetalhe
