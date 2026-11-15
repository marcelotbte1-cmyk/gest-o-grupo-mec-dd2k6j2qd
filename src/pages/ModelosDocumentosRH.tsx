import { useState, useEffect, useMemo, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
const formatDetailedErrorMessage = (err: unknown, fallback?: string) =>
  getErrorMessage(err) || fallback || 'Erro inesperado'
import { Link } from 'react-router-dom'
import {
  FileText,
  Plus,
  Search,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  FileCheck,
  UploadCloud,
  AlertTriangle,
  Printer,
  Info,
  ExternalLink,
  RotateCcw,
  Paperclip,
  Download,
  FileSignature,
  MessageCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import {
  ModeloDocumentoRH,
  TipoDocumentoRH,
  listModelosDocumentos,
  createModeloDocumento,
  updateModeloDocumento,
  deleteModeloDocumento,
  substituirArquivoModelo,
  preencherPlaceholdersModelo,
  verificarCamposObrigatoriosModelo,
  listTiposDocumentos,
  listColaboradores,
} from '@/services/rh'
import { extrairTextoDeDocxComTimeout } from '@/lib/docxExtractor'
import { Colaborador, Loja, Empresa } from '@/types'
import { ModalNovoPacoteAssinatura } from '@/components/rh/ModalNovoPacoteAssinatura'
import { PacoteAssinatura } from '@/services/pacotesAssinatura'
import { criarPacoteAssinatura, montarLinkPacote } from '@/services/pacotesAssinatura'
import { gerarPdfDeTexto } from '@/lib/pdfTexto'
import { normalizarNumeroWhatsApp } from '@/services/whatsappMetasHelper'

export function ModelosDocumentosRH() {
  const { hasAccessRH, user } = useAuth()
  const { toast } = useToast()

  const [modelos, setModelos] = useState<ModeloDocumentoRH[]>([])
  const [tiposDocumentos, setTiposDocumentos] = useState<TipoDocumentoRH[]>([])
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [tipoFiltro, setTipoFiltro] = useState<string>('all')
  const [busca, setBusca] = useState('')

  // Modal Novo / Editar Modelo
  const [modalModeloAberto, setModalModeloAberto] = useState(false)
  const [modeloEmEdicaoId, setModeloEmEdicaoId] = useState<string | null>(null)
  const [formData, setFormData] = useState<Partial<ModeloDocumentoRH>>({
    nome: '',
    tipo_documento_id: '',
    categoria: '',
    descricao: '',
    conteudo_modelo: '',
    versao: '1.0',
    ativo: true,
  })
  const [arquivoUpload, setArquivoUpload] = useState<File | null>(null)
  const [salvando, setSalvando] = useState(false)

  // Modal Substituir Arquivo
  const [modalSubstituirAberto, setModalSubstituirAberto] = useState(false)
  const [modeloSubstituindo, setModeloSubstituindo] = useState<ModeloDocumentoRH | null>(null)
  const [novoArquivo, setNovoArquivo] = useState<File | null>(null)

  // Modal Gerar / Visualização para Impressão (NÃO salva no prontuário!)
  const [modalGeracaoAberto, setModalGeracaoAberto] = useState(false)
  const [modeloSelecionado, setModeloSelecionado] = useState<ModeloDocumentoRH | null>(null)
  const [colaboradorSelecionadoId, setColaboradorSelecionadoId] = useState<string>('')
  const [buscaColaboradorModal, setBuscaColaboradorModal] = useState<string>('')
  const [textoGerado, setTextoGerado] = useState<string>('')
  const [textoOriginalGerado, setTextoOriginalGerado] = useState<string>('')
  const [textoBaseTemplate, setTextoBaseTemplate] = useState<string>('')
  const [camposFaltantes, setCamposFaltantes] = useState<string[]>([])
  const [extraindoArquivo, setExtraindoArquivo] = useState(false)
  const [formatoNaoExtraivel, setFormatoNaoExtraivel] = useState<{
    extensao: string
    urlDownload: string
    nomeArquivo: string
    mensagemAviso?: string
  } | null>(null)
  const impressaoRef = useRef<HTMLDivElement>(null)

  // Exclusão
  const [alertaExclusaoAberto, setAlertaExclusaoAberto] = useState(false)
  const [modeloParaExcluir, setModeloParaExcluir] = useState<ModeloDocumentoRH | null>(null)

  // Pacote de assinatura conjunta
  const [modalPacoteAberto, setModalPacoteAberto] = useState(false)
  const [enviandoWhatsIndividual, setEnviandoWhatsIndividual] = useState(false)

  const carregarTudo = async () => {
    try {
      setLoading(true)
      const [mods, tipos, colabs, ljList, empList] = await Promise.all([
        listModelosDocumentos({ tipoDocumentoId: tipoFiltro }),
        listTiposDocumentos(false), // carregar todos para exibir históricos
        listColaboradores({ situacao: 'Ativo' }),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        pb.collection('empresas').getFullList<Empresa>({ sort: 'nome_fantasia' }),
      ])
      setModelos(mods)
      setTiposDocumentos(tipos)
      setColaboradores(colabs)
      setLojas(ljList)
      setEmpresas(empList)
    } catch (err: any) {
      console.error('Erro ao carregar modelos:', err)
      toast({
        title: 'Erro ao carregar modelos',
        description: err?.message || 'Falha ao buscar modelos de documentos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarTudo()
  }, [tipoFiltro])

  // Tipos ativos para novos cadastros
  const tiposAtivos = useMemo(() => {
    return tiposDocumentos.filter((t) => t.ativo)
  }, [tiposDocumentos])

  // Resolução amigável do nome e tipo de documento do modelo
  const getNomeTipo = (m: ModeloDocumentoRH) => {
    if (m.expand?.tipo_documento_id?.nome) return m.expand.tipo_documento_id.nome
    const encontrado = tiposDocumentos.find((t) => t.id === m.tipo_documento_id)
    if (encontrado) return encontrado.nome
    return m.categoria || 'Tipo não definido'
  }

  const getNomeExibicaoModelo = (m: ModeloDocumentoRH) => {
    if (m.nome && m.nome.trim()) return m.nome.trim()
    const tipo = getNomeTipo(m)
    if (m.arquivo) {
      return `${tipo} — ${m.arquivo}`
    }
    return `Modelo de ${tipo}`
  }

  const modelosFiltrados = useMemo(() => {
    return modelos.filter((m) => {
      const nomeExib = getNomeExibicaoModelo(m).toLowerCase()
      const desc = (m.descricao || '').toLowerCase()
      const tipoNome = getNomeTipo(m).toLowerCase()
      const b = busca.toLowerCase().trim()
      if (!b) return true
      return nomeExib.includes(b) || desc.includes(b) || tipoNome.includes(b)
    })
  }, [modelos, busca, tiposDocumentos])

  // Abrir Modal de Criação (Sem nome de modelo livre, categoria substituída por tipo_documento_id)
  const handleAbrirCriar = () => {
    setModeloEmEdicaoId(null)
    const primeiroTipoAtivo = tiposAtivos[0]?.id || ''
    setFormData({
      nome: '',
      tipo_documento_id: primeiroTipoAtivo,
      categoria: tiposAtivos[0]?.nome || '',
      descricao: '',
      conteudo_modelo: '',
      versao: '1.0',
      ativo: true,
      usuario_id: user?.id,
    })
    setArquivoUpload(null)
    setModalModeloAberto(true)
  }

  const handleAbrirEditar = (m: ModeloDocumentoRH) => {
    setModeloEmEdicaoId(m.id)
    setFormData({
      nome: m.nome,
      tipo_documento_id: m.tipo_documento_id || '',
      categoria: m.categoria || '',
      descricao: m.descricao || '',
      conteudo_modelo: m.conteudo_modelo || '',
      versao: m.versao || '1.0',
      ativo: m.ativo ?? true,
      usuario_id: m.usuario_id || user?.id,
    })
    setArquivoUpload(null)
    setModalModeloAberto(true)
  }

  const handleSalvarModelo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.tipo_documento_id) {
      toast({
        title: 'Tipo de Documento obrigatório',
        description: 'Selecione um Tipo de Documento da fonte única.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      const tipoSel = tiposDocumentos.find((t) => t.id === formData.tipo_documento_id)
      const tipoNome = tipoSel?.nome || 'Modelo'

      // Regra de derivação de nome:
      // "Tipo de Documento — nome do arquivo (sem extensão)" ou fallback para "Modelo — {Tipo de Documento}"
      let nomeDerivado = ''
      if (modeloEmEdicaoId && formData.nome?.trim()) {
        nomeDerivado = formData.nome.trim()
      } else if (arquivoUpload) {
        const nomeSemExt = arquivoUpload.name.replace(/\.[^/.]+$/, '').trim()
        nomeDerivado = `${tipoNome} — ${nomeSemExt}`
      } else {
        nomeDerivado = `Modelo — ${tipoNome}`
      }

      // Verificação preventiva de duplicidade: se já existir outro modelo ativo com o mesmo nome exato
      const modeloMesmoNome = modelos.find(
        (m) =>
          m.nome?.trim().toLowerCase() === nomeDerivado.toLowerCase() && m.id !== modeloEmEdicaoId,
      )

      if (modeloMesmoNome) {
        toast({
          title: 'Nome do modelo já existe',
          description: `Já existe um modelo cadastrado com o nome "${nomeDerivado}". Altere o tipo de documento ou renomeie o arquivo para evitar colisão.`,
          variant: 'destructive',
        })
        setSalvando(false)
        return
      }

      if (modeloEmEdicaoId) {
        // Na edição, nunca enviar campos de anexo nem lixo de expand/ids
        const payloadEdicao: Partial<ModeloDocumentoRH> = {
          nome: nomeDerivado,
          tipo_documento_id: formData.tipo_documento_id,
          categoria: tipoSel?.nome || formData.categoria || 'Outros Documentos de RH',
          descricao: formData.descricao || '',
          conteudo_modelo: formData.conteudo_modelo || '',
          versao: formData.versao || '1.0',
          ativo: formData.ativo ?? true,
        }
        if (formData.usuario_id) {
          payloadEdicao.usuario_id = formData.usuario_id
        }

        await updateModeloDocumento(modeloEmEdicaoId, payloadEdicao)
        toast({
          title: 'Modelo atualizado com sucesso!',
          description: `O modelo "${nomeDerivado}" foi atualizado.`,
        })
      } else {
        // Na criação, monta payload limpo
        const payloadCriacao: Partial<ModeloDocumentoRH> = {
          nome: nomeDerivado,
          tipo_documento_id: formData.tipo_documento_id,
          categoria: tipoSel?.nome || formData.categoria || 'Outros Documentos de RH',
          descricao: formData.descricao || '',
          conteudo_modelo: formData.conteudo_modelo || '',
          versao: formData.versao || '1.0',
          ativo: formData.ativo ?? true,
          usuario_id: user?.id,
        }

        await createModeloDocumento(payloadCriacao, arquivoUpload)
        toast({
          title: 'Modelo criado com sucesso!',
          description: `O modelo "${nomeDerivado}" foi salvo na biblioteca oficial.`,
        })
      }
      setModalModeloAberto(false)
      setArquivoUpload(null)
      await carregarTudo()
    } catch (err: any) {
      console.error('Erro ao salvar modelo de documento:', err)
      const mensagemFormatada = formatDetailedErrorMessage(
        err,
        modeloEmEdicaoId
          ? 'Não foi possível atualizar o modelo de documento.'
          : 'Não foi possível criar o modelo de documento.',
      )

      toast({
        title: modeloEmEdicaoId ? 'Erro ao atualizar modelo' : 'Erro ao criar modelo',
        description: mensagemFormatada,
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  // Alternar ativo/inativo
  const handleToggleAtivo = async (m: ModeloDocumentoRH) => {
    try {
      const novoAtivo = !m.ativo
      await updateModeloDocumento(m.id, { ativo: novoAtivo })
      toast({
        title: novoAtivo ? 'Modelo ativado' : 'Modelo inativado',
      })
      carregarTudo()
    } catch (err: any) {
      toast({ title: 'Erro ao alterar status', description: err?.message, variant: 'destructive' })
    }
  }

  // Substituir arquivo
  const handleSubstituirArquivo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modeloSubstituindo || !novoArquivo) return
    try {
      await substituirArquivoModelo(modeloSubstituindo.id, novoArquivo)
      toast({ title: 'Arquivo substituído com sucesso' })
      setModalSubstituirAberto(false)
      setModeloSubstituindo(null)
      setNovoArquivo(null)
      carregarTudo()
    } catch (err: any) {
      console.error('Erro ao substituir arquivo:', err)
      const mensagemFormatada = formatDetailedErrorMessage(
        err,
        'Falha ao substituir arquivo do modelo.',
      )
      toast({
        title: 'Erro ao substituir arquivo',
        description: mensagemFormatada,
        variant: 'destructive',
      })
    }
  }

  // Confirmar exclusão
  const handleConfirmarExclusao = async () => {
    if (!modeloParaExcluir) return
    try {
      await deleteModeloDocumento(modeloParaExcluir.id)
      toast({
        title: 'Modelo excluído com sucesso',
        description: `O modelo "${getNomeExibicaoModelo(modeloParaExcluir)}" foi removido.`,
      })
      setAlertaExclusaoAberto(false)
      setModeloParaExcluir(null)
      await carregarTudo()
    } catch (err: any) {
      console.error('Erro ao excluir modelo:', err)
      const mensagemFormatada = formatDetailedErrorMessage(
        err,
        'Falha ao excluir o modelo de documento.',
      )
      toast({
        title: 'Erro ao excluir modelo',
        description: mensagemFormatada,
        variant: 'destructive',
      })
    }
  }

  // Reavaliar campos faltantes com base no texto atual gerado/editado
  const calcularCamposFaltantes = (
    textoAtual: string,
    textoOriginal: string,
    textoTemplate: string,
    colab?: Colaborador,
    lojaAtu?: Loja,
    lojaReg?: Loja,
    empresa?: Empresa,
  ): string[] => {
    if (!colab || !textoTemplate) return []

    // 1. Obter quais campos faltam no cadastro original com base no texto base do template
    const faltantesOriginais = verificarCamposObrigatoriosModelo(textoTemplate, {
      colaborador: colab,
      lojaAtuante: lojaAtu,
      lojaRegistro: lojaReg,
      empresa,
    })

    if (faltantesOriginais.length === 0) return []

    // Mapeamento dos rótulos de faltantes para os placeholders e padrões correspondentes
    const tagsPorRotulo: Record<string, { tags: string[]; padraoTexto?: RegExp }> = {
      'Nome do Colaborador': {
        tags: ['{{colaborador.nome}}'],
        padraoTexto: /(?:colaborador\(a\)|empregado\(a\)|nome)[:\s_]+[-_]{1,3}\b/i,
      },
      'Nacionalidade do Colaborador': {
        tags: ['{{colaborador.nacionalidade}}'],
        padraoTexto: /(?:nacionalidade)[:\s_]+[-_]{1,3}\b/i,
      },
      'Estado Civil do Colaborador': {
        tags: ['{{colaborador.estado_civil}}'],
        padraoTexto: /(?:estado civil)[:\s_]+[-_]{1,3}\b/i,
      },
      'Profissão do Colaborador': {
        tags: ['{{colaborador.profissao}}'],
        padraoTexto: /(?:profiss[aã]o)[:\s_]+[-_]{1,3}\b/i,
      },
      CPF: {
        tags: ['{{colaborador.cpf}}'],
        padraoTexto: /(?:cpf)[:\s_]+[-_]{1,3}\b/i,
      },
      'RG / Cédula de Identidade': {
        tags: ['{{colaborador.rg}}'],
        padraoTexto: /(?:rg|c[eé]dula)[:\s_]+[-_]{1,3}\b/i,
      },
      CTPS: {
        tags: ['{{colaborador.ctps}}'],
        padraoTexto: /(?:ctps)[:\s_]+[-_]{1,3}\b/i,
      },
      'CTPS Nº': {
        tags: ['{{colaborador.ctps_numero}}'],
        padraoTexto: /(?:ctps n[ºo°]?)[:\s_]+[-_]{1,3}\b/i,
      },
      'CTPS Série': {
        tags: ['{{colaborador.ctps_serie}}'],
        padraoTexto: /(?:ctps s[eé]rie|s[eé]rie)[:\s_]+[-_]{1,3}\b/i,
      },
      'Endereço (Logradouro)': {
        tags: ['{{colaborador.endereco}}'],
        padraoTexto: /(?:endere[cç]o)[:\s_]+[-_]{1,3}\b/i,
      },
      'Número do Endereço': {
        tags: ['{{colaborador.endereco_numero}}'],
        padraoTexto: /(?:n[ºo°])[:\s_]+(?:s\/n|[-_]{1,3})\b/i,
      },
      Bairro: {
        tags: ['{{colaborador.bairro}}'],
        padraoTexto: /(?:bairro)[:\s_]+[-_]{1,3}\b/i,
      },
      'Cidade / Município do Colaborador': {
        tags: ['{{colaborador.cidade}}'],
        padraoTexto: /(?:cidade|munic[ií]pio)[:\s_]+[-_]{1,3}\b/i,
      },
      CEP: {
        tags: ['{{colaborador.cep}}'],
        padraoTexto: /(?:cep)[:\s_]+[-_]{1,3}\b/i,
      },
      Cargo: {
        tags: ['{{colaborador.cargo}}'],
        padraoTexto: /(?:cargo|fun[cç][aã]o)[:\s_]+[-_]{1,3}\b/i,
      },
      'Data de Admissão': {
        tags: ['{{colaborador.data_admissao}}'],
        padraoTexto: /(?:admiss[aã]o)[:\s_]+[-_]{1,3}\b/i,
      },
      'Data de Nascimento': {
        tags: ['{{colaborador.data_nascimento}}', '{{colaborador.nascimento}}'],
        padraoTexto: /(?:nascimento)[:\s_]+[-_]{1,3}\b/i,
      },
      'Razão Social da Empregadora': {
        tags: ['{{empresa.razao_social}}'],
        padraoTexto: /(?:raz[aã]o social)[:\s_]+[-_]{1,3}\b/i,
      },
      'Nome da Empresa': {
        tags: ['{{empresa.nome}}', '{{empresa.nome_fantasia}}'],
        padraoTexto: /(?:empresa)[:\s_]+[-_]{1,3}\b/i,
      },
      'Nome da Loja': {
        tags: ['{{loja.nome}}'],
        padraoTexto: /(?:loja)[:\s_]+[-_]{1,3}\b/i,
      },
      'Loja Atuante': {
        tags: ['{{loja.atuante}}'],
        padraoTexto: /(?:loja atuante)[:\s_]+[-_]{1,3}\b/i,
      },
      'Loja Registro': {
        tags: ['{{loja.registro}}'],
        padraoTexto: /(?:loja registro)[:\s_]+[-_]{1,3}\b/i,
      },
      'CNPJ da Empresa': {
        tags: ['{{empresa.cnpj}}'],
        padraoTexto: /(?:cnpj)[:\s_]+[-_]{1,3}\b/i,
      },
    }

    // Se o texto ainda contiver a tag original não substituída (ex: {{colaborador.cpf}}), continua faltante
    // Se a tag original no preenchimento gerou "-" (ou "S/N" para endereço_numero), e o usuário apagou/substituiu no texto, não conta mais como faltante
    return faltantesOriginais.filter((rotulo) => {
      const config = tagsPorRotulo[rotulo]
      if (!config) return true

      // Se qualquer uma das tags do campo ainda estiver presente como placeholder bruto no texto editado
      const contemTagBruta = config.tags.some((t) => textoAtual.includes(t))
      if (contemTagBruta) return true

      // Se o texto editado for exatamente o texto original gerado, e faltava no cadastro, continua faltante
      if (textoAtual === textoOriginal) {
        return true
      }

      // Se o usuário modificou o texto, verificar se ainda restam resquícios de padrão vazio ("-") no contexto do campo
      if (config.padraoTexto && config.padraoTexto.test(textoAtual)) {
        return true
      }

      // Se o usuário editou o texto e não há mais tag bruta nem indicação evidente de traço vazio no campo,
      // consideramos que o dado foi fornecido/editado manualmente no documento.
      return false
    })
  }

  // Abrir tela de Geração / Visualização (sem auto-save)
  const handleAbrirGeracao = (m: ModeloDocumentoRH) => {
    setModeloSelecionado(m)
    setBuscaColaboradorModal('')
    const primeiroColab = colaboradores[0]?.id || ''
    setColaboradorSelecionadoId(primeiroColab)
    setFormatoNaoExtraivel(null)
    atualizarPrevisualizacao(m, primeiroColab)
    setModalGeracaoAberto(true)
  }

  // Colaboradores filtrados pela busca por nome em tempo real no modal
  const colaboradoresModalFiltrados = useMemo(() => {
    const termo = buscaColaboradorModal.toLowerCase().trim()
    if (!termo) return colaboradores
    return colaboradores.filter((c) => (c.nome_completo || '').toLowerCase().includes(termo))
  }, [colaboradores, buscaColaboradorModal])

  const atualizarPrevisualizacao = async (m: ModeloDocumentoRH, colabId: string) => {
    const colab = colaboradores.find((c) => c.id === colabId)
    setFormatoNaoExtraivel(null)

    // Texto de fallback se o modelo tiver conteúdo configurado no campo de texto
    const conteudoColado =
      m.conteudo_modelo && m.conteudo_modelo.trim() ? m.conteudo_modelo.trim() : ''
    let textoBase = conteudoColado
    let falhaExtracaoDocx = false

    // 1. Se houver arquivo anexado, verificar se é docx para extrair texto
    if (m.arquivo) {
      const nomeLower = m.arquivo.toLowerCase()
      const isDocx = nomeLower.endsWith('.docx')
      const isPdf = nomeLower.endsWith('.pdf')
      const isImagem =
        nomeLower.endsWith('.png') ||
        nomeLower.endsWith('.jpg') ||
        nomeLower.endsWith('.jpeg') ||
        nomeLower.endsWith('.webp')

      if (isDocx) {
        setExtraindoArquivo(true)
        try {
          const fileUrl = pb.files.getURL(m, m.arquivo)
          const resp = await fetch(fileUrl)
          if (resp.ok) {
            const arrayBuf = await resp.arrayBuffer()
            // Executa extração assíncrona com timeout rigoroso de 5 segundos
            const textoExtraido = await extrairTextoDeDocxComTimeout(arrayBuf, 5000)
            if (textoExtraido && textoExtraido.trim()) {
              textoBase = textoExtraido.trim()
            } else {
              falhaExtracaoDocx = true
            }
          } else {
            falhaExtracaoDocx = true
          }
        } catch (docErr) {
          console.warn('Erro ou timeout ao extrair texto do .docx anexado:', docErr)
          falhaExtracaoDocx = true
        } finally {
          // SEMPRE libera o estado de extraindoArquivo
          setExtraindoArquivo(false)
        }

        // Se a extração do docx falhou:
        // Regra do Usuário: "quando o modelo tiver conteúdo colado no campo de texto, usá-lo sempre que a extração do anexo falhar."
        if (falhaExtracaoDocx) {
          if (conteudoColado) {
            textoBase = conteudoColado
          } else {
            // Se NÃO tiver conteúdo colado, exibir aviso e botão de baixar o arquivo original
            setFormatoNaoExtraivel({
              extensao: 'DOCX',
              urlDownload: pb.files.getURL(m, m.arquivo),
              nomeArquivo: m.arquivo,
              mensagemAviso:
                'A leitura direta deste arquivo .docx no navegador não pôde ser completada (estrutura personalizada ou formatação especial). Como este modelo não possui texto colado alternativo, baixe o arquivo original para visualização ou edição.',
            })
            setTextoGerado('')
            setTextoOriginalGerado('')
            setTextoBaseTemplate('')
            setCamposFaltantes([])
            return
          }
        }
      } else if (!conteudoColado && (isPdf || isImagem)) {
        // Formato não extraível e sem texto cadastrado
        setFormatoNaoExtraivel({
          extensao: isPdf ? 'PDF' : 'Imagem',
          urlDownload: pb.files.getURL(m, m.arquivo),
          nomeArquivo: m.arquivo,
          mensagemAviso: `A visualização e preenchimento automático não estão disponíveis diretamente no navegador para modelos no formato ${isPdf ? 'PDF' : 'Imagem'} (${m.arquivo}).`,
        })
        setTextoGerado('')
        setTextoOriginalGerado('')
        setTextoBaseTemplate('')
        setCamposFaltantes([])
        return
      }
    }

    setTextoBaseTemplate(textoBase)

    if (!colab || !textoBase) {
      if (m.arquivo && !textoBase) {
        setFormatoNaoExtraivel({
          extensao: 'arquivo binário',
          urlDownload: pb.files.getURL(m, m.arquivo),
          nomeArquivo: m.arquivo,
          mensagemAviso:
            'Nenhum texto pôde ser extraído do arquivo anexado e não há conteúdo alternativo cadastrado.',
        })
        setTextoGerado('')
        setTextoOriginalGerado('')
      } else {
        const textoMsg = textoBase || 'Nenhum conteúdo em texto cadastrado para este modelo.'
        setTextoGerado(textoMsg)
        setTextoOriginalGerado(textoMsg)
      }
      setCamposFaltantes([])
      return
    }

    const lojaAtu = lojas.find((l) => l.id === colab.loja_atuante_id)
    const lojaReg = lojas.find((l) => l.id === colab.loja_registro_id)
    const empresa = empresas.find(
      (ep) => ep.id === lojaReg?.empresa_id || ep.id === lojaAtu?.empresa_id,
    )

    // Verifica campos obrigatórios exigidos pelo template que estão vazios no cadastro
    const faltantes = verificarCamposObrigatoriosModelo(textoBase, {
      colaborador: colab,
      lojaAtuante: lojaAtu,
      lojaRegistro: lojaReg,
      empresa,
    })
    setCamposFaltantes(faltantes)

    const textoFormatado = preencherPlaceholdersModelo(textoBase, {
      colaborador: colab,
      lojaAtuante: lojaAtu,
      lojaRegistro: lojaReg,
      empresa,
    })
    setTextoGerado(textoFormatado)
    setTextoOriginalGerado(textoFormatado)
  }

  // Manipulador para alterações no texto editável
  const handleTextoGeradoChange = (novoTexto: string) => {
    setTextoGerado(novoTexto)
    const colab = colaboradores.find((c) => c.id === colaboradorSelecionadoId)
    const lojaAtu = lojas.find((l) => l.id === colab?.loja_atuante_id)
    const lojaReg = lojas.find((l) => l.id === colab?.loja_registro_id)
    const empresa = empresas.find(
      (ep) => ep.id === lojaReg?.empresa_id || ep.id === lojaAtu?.empresa_id,
    )

    const novosFaltantes = calcularCamposFaltantes(
      novoTexto,
      textoOriginalGerado,
      textoBaseTemplate,
      colab,
      lojaAtu,
      lojaReg,
      empresa,
    )
    setCamposFaltantes(novosFaltantes)
  }

  // Restaurar texto original (reaplica placeholders com base nos dados do colaborador)
  const handleRestaurarTextoOriginal = () => {
    setTextoGerado(textoOriginalGerado)
    const colab = colaboradores.find((c) => c.id === colaboradorSelecionadoId)
    const lojaAtu = lojas.find((l) => l.id === colab?.loja_atuante_id)
    const lojaReg = lojas.find((l) => l.id === colab?.loja_registro_id)
    const empresa = empresas.find(
      (ep) => ep.id === lojaReg?.empresa_id || ep.id === lojaAtu?.empresa_id,
    )

    if (colab && textoBaseTemplate) {
      const faltantes = verificarCamposObrigatoriosModelo(textoBaseTemplate, {
        colaborador: colab,
        lojaAtuante: lojaAtu,
        lojaRegistro: lojaReg,
        empresa,
      })
      setCamposFaltantes(faltantes)
    }
    toast({
      title: 'Texto restaurado',
      description: 'As alterações manuais foram desfeitas e os placeholders foram reaplicados.',
    })
  }

  const handleValidarEImprimir = () => {
    if (camposFaltantes.length > 0) {
      toast({
        title: 'Impressão bloqueada: dados incompletos',
        description: `O documento possui ${camposFaltantes.length} campo(s) pendente(s) (${camposFaltantes.join(', ')}). Preencha o cadastro ou digite diretamente no texto para liberar a impressão.`,
        variant: 'destructive',
      })
      return
    }
    if (!colaboradorSelecionadoId) {
      toast({
        title: 'Selecione um colaborador',
        description: 'É necessário selecionar um colaborador para gerar e imprimir o documento.',
        variant: 'destructive',
      })
      return
    }
    handleImprimir()
  }

  // Enviar documento individual por WhatsApp (mesmo padrão de /rh/holerites):
  // gera o PDF já preenchido, cria um pacote de 1 documento para obter o link
  // público de assinatura e abre o wa.me com o celular do colaborador; sem
  // celular, abre wa.me genérico + toast de aviso. Sem modal de link.
  const handleEnviarDocumentoWhatsApp = async () => {
    const colab = colaboradores.find((c) => c.id === colaboradorSelecionadoId)
    if (!colab || !modeloSelecionado || !textoGerado) {
      toast({
        title: 'Selecione um colaborador',
        description: 'É necessário selecionar o colaborador e gerar o documento antes do envio.',
        variant: 'destructive',
      })
      return
    }
    if (camposFaltantes.length > 0) {
      toast({
        title: 'Envio bloqueado: dados incompletos',
        description: `O documento possui ${camposFaltantes.length} campo(s) pendente(s) (${camposFaltantes.join(', ')}). Preencha o cadastro ou o texto para liberar o envio.`,
        variant: 'destructive',
      })
      return
    }

    setEnviandoWhatsIndividual(true)
    try {
      const titulo = getNomeExibicaoModelo(modeloSelecionado)
      const pdfBlob = await gerarPdfDeTexto(textoGerado, titulo)
      const nomeBase = `${titulo} - ${colab.nome_completo}`
        .replace(/[^a-zA-Z0-9]/g, '_')
        .replace(/_+/g, '_')

      const pacote = await criarPacoteAssinatura({
        colaboradorId: colab.id,
        celularEnvio: colab.celular || '',
        observacao: `Documento individual gerado pelo RH (${titulo})`,
        itens: [
          {
            modelo_id: modeloSelecionado.id,
            titulo,
            pdf_original: pdfBlob,
            nome_arquivo: `${nomeBase}.pdf`,
          },
        ],
      })

      const linkAssinatura = montarLinkPacote(pacote.token)
      const mensagem = `Olá ${colab.nome_completo}! Segue o link para assinatura eletrônica do documento "${titulo}" do Grupo MeC:\n\n${linkAssinatura}\n\nPor favor, confira os dados e assine eletronicamente.`
      const encoded = encodeURIComponent(mensagem)

      const numero = normalizarNumeroWhatsApp(colab.celular || '')
      if (numero.valido && numero.waPhone) {
        window.open(
          `https://wa.me/${numero.waPhone}?text=${encoded}`,
          '_blank',
          'noopener,noreferrer',
        )
      } else {
        window.open(`https://wa.me/?text=${encoded}`, '_blank', 'noopener,noreferrer')
        toast({
          title: 'Colaborador sem celular cadastrado — selecione o contato manualmente',
          description: 'O WhatsApp foi aberto com a mensagem pronta, sem número preenchido.',
        })
      }

      try {
        await navigator.clipboard.writeText(linkAssinatura)
      } catch {
        // clipboard pode estar indisponível — o envio já foi feito
      }

      toast({
        title: 'Documento enviado para assinatura',
        description: 'Link de assinatura copiado para a área de transferência e WhatsApp aberto.',
      })
    } catch (err: any) {
      console.error('Erro ao enviar documento por WhatsApp:', err)
      toast({
        title: 'Erro ao enviar por WhatsApp',
        description: err?.message || 'Falha ao preparar o documento para assinatura.',
        variant: 'destructive',
      })
    } finally {
      setEnviandoWhatsIndividual(false)
    }
  }

  const handleImprimir = () => {
    const janelaImpressao = window.open('', '_blank', 'width=800,height=900')
    if (!janelaImpressao) {
      window.print()
      return
    }
    const titulo = getNomeExibicaoModelo(modeloSelecionado!)
    janelaImpressao.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title></title>
          <style>
            /* @page com margin 0: o navegador não estampa o nome do arquivo no cabeçalho da impressão */
            @page { margin: 0; }
            body {
              font-family: 'Times New Roman', serif;
              font-size: 12pt;
              line-height: 1.6;
              padding: 2.5cm;
              color: #111;
            }
            h1 {
              font-size: 14pt;
              text-align: center;
              margin-bottom: 24pt;
              text-transform: uppercase;
            }
            pre {
              white-space: pre-wrap;
              font-family: inherit;
              font-size: inherit;
            }
          </style>
        </head>
        <body>
          <h1>${titulo}</h1>
          <pre>${textoGerado}</pre>
        </body>
      </html>
    `)
    janelaImpressao.document.close()
    janelaImpressao.focus()
    setTimeout(() => {
      janelaImpressao.print()
      janelaImpressao.close()
    }, 400)
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-6 h-6 text-amber-600" />
              Modelos e Documentos de RH
            </h1>
            <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300">
              Templates Oficiais
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Biblioteca corporativa de minutas vinculadas à fonte única de Tipos de Documentos, com
            preenchimento automático para impressão e conferência. O upload do assinado deve ser
            feito manualmente no prontuário do colaborador.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasAccessRH && (
            <Button
              size="sm"
              onClick={handleAbrirCriar}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Novo Modelo
            </Button>
          )}
          {hasAccessRH && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setModalPacoteAberto(true)}
              className="text-xs h-9 shadow-sm border-amber-300 text-amber-700 hover:bg-amber-50"
            >
              <FileSignature className="w-4 h-4 mr-1.5" />
              Assinatura Conjunta
            </Button>
          )}
        </div>
      </div>

      {/* Modal do pacote de assinatura conjunta */}
      <ModalNovoPacoteAssinatura
        open={modalPacoteAberto}
        onOpenChange={setModalPacoteAberto}
        modelos={modelosFiltrados.length > 0 ? modelosFiltrados : modelos}
        colaboradores={colaboradores}
        lojas={lojas}
        empresas={empresas}
        pacoteCriado={(pacote: PacoteAssinatura) => {
          toast({
            title: 'Pacote de assinatura criado',
            description: 'Link copiado para a área de transferência e WhatsApp aberto para envio.',
          })
        }}
      />

      {/* Barra de Filtros */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar modelo</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  placeholder="Nome do modelo, tipo ou descrição..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="pl-8 text-xs h-8"
                />
              </div>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Tipo de Documento</Label>
              <Select value={tipoFiltro} onValueChange={setTipoFiltro}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todos os tipos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Tipos de Documento</SelectItem>
                  {tiposDocumentos.map((tipo) => (
                    <SelectItem key={tipo.id} value={tipo.id}>
                      {tipo.nome} {!tipo.ativo ? '(Inativo)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabela / Listagem Única de Modelos de Documentos RH */}
      <Card className="border-slate-200 shadow-sm overflow-hidden bg-white">
        <CardHeader className="p-4 pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-600" />
              Modelos e Minutas Cadastrados ({modelosFiltrados.length})
            </CardTitle>
            <CardDescription className="text-[11px] text-slate-500 mt-0.5">
              Lista unificada de templates corporativos disponíveis para geração de documentos.
            </CardDescription>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="p-3 min-w-[220px]">Nome do Modelo</th>
                <th className="p-3 min-w-[130px]">Categoria / Tipo</th>
                <th className="p-3 min-w-[140px]">Loja Aplicável</th>
                <th className="p-3 text-center min-w-[100px]">Versão / Arquivo</th>
                <th className="p-3 text-center min-w-[80px]">Status</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    Carregando biblioteca de modelos...
                  </td>
                </tr>
              ) : modelosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    Nenhum modelo de documento encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                modelosFiltrados.map((m) => {
                  const nomeExib = getNomeExibicaoModelo(m)
                  const tipoNome = getNomeTipo(m)
                  return (
                    <tr
                      key={m.id}
                      className={`hover:bg-amber-50/40 transition-colors ${
                        !m.ativo ? 'bg-slate-50/60 opacity-70' : ''
                      }`}
                    >
                      {/* Nome do modelo + descrição com quebra de linha */}
                      <td className="p-3 font-medium text-slate-900 max-w-sm">
                        <div className="font-semibold text-slate-900 flex items-start gap-1.5 break-words">
                          <FileText className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
                          <span className="break-words" title={nomeExib}>
                            {nomeExib}
                          </span>
                        </div>
                        {m.descricao && (
                          <p className="text-[11px] text-slate-500 mt-0.5 font-normal break-words">
                            {m.descricao}
                          </p>
                        )}
                      </td>

                      {/* Categoria / Tipo — texto linear sem balão/badge */}
                      <td className="p-3 text-slate-700 font-normal">
                        <span className="break-words">{tipoNome}</span>
                      </td>

                      {/* Loja Aplicável — texto linear sem balão/badge, com quebra dimensionada */}
                      <td className="p-3 text-slate-600 font-normal max-w-[180px]">
                        <span className="break-words">Todas as Lojas (Geral)</span>
                      </td>

                      {/* Versão e Arquivo — sem nome de arquivo, apenas clipe clicável se houver anexo */}
                      <td className="p-3 text-[11px] text-slate-600 font-mono text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="text-slate-500">v{m.versao || '1.0'}</span>
                          {m.arquivo ? (
                            <a
                              href={pb.files.getURL(m, m.arquivo)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center p-1 rounded text-amber-700 hover:text-amber-900 hover:bg-amber-100/70 transition-colors"
                              title={`Baixar anexo: ${m.arquivo}`}
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="text-slate-300 text-[10px]" title="Sem anexo">
                              -
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="p-3 text-center">
                        <Badge
                          className={
                            m.ativo
                              ? 'bg-emerald-600 text-white text-[10px]'
                              : 'bg-slate-200 text-slate-600 text-[10px]'
                          }
                        >
                          {m.ativo ? 'Ativo' : 'Inativo'}
                        </Badge>
                      </td>

                      {/* Ações */}
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleAbrirGeracao(m)}
                            className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 font-medium px-2.5"
                          >
                            <Eye className="w-3 h-3 mr-1" /> Gerar
                          </Button>

                          {hasAccessRH && (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  setModeloSubstituindo(m)
                                  setModalSubstituirAberto(true)
                                }}
                                className="h-7 w-7 text-slate-500 hover:text-amber-600"
                                title="Substituir arquivo anexo"
                              >
                                <UploadCloud className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => handleToggleAtivo(m)}
                                className={`h-7 w-7 ${
                                  m.ativo
                                    ? 'text-amber-600 hover:text-amber-700'
                                    : 'text-emerald-600 hover:text-emerald-700'
                                }`}
                                title={m.ativo ? 'Inativar modelo' : 'Reativar modelo'}
                              >
                                {m.ativo ? (
                                  <XCircle className="w-3.5 h-3.5" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => handleAbrirEditar(m)}
                                className="h-7 w-7 text-slate-500 hover:text-slate-900"
                                title="Editar modelo"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => {
                                  setModeloParaExcluir(m)
                                  setAlertaExclusaoAberto(true)
                                }}
                                className="h-7 w-7 text-slate-400 hover:text-red-600"
                                title="Excluir modelo"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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

      {/* MODAL CRIAR / EDITAR MODELO */}
      <Dialog open={modalModeloAberto} onOpenChange={setModalModeloAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-600" />
              {modeloEmEdicaoId ? 'Editar Modelo de Documento' : 'Novo Modelo de Documento'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Vincule o modelo a um Tipo de Documento. O nome será gerado automaticamente a partir
              do Tipo + nome do arquivo anexado. Placeholders disponíveis:{' '}
              <code className="text-amber-700 font-mono text-[10px]">
                {'{{data.extenso}}'}, {'{{data.dia}}'}, {'{{data.mes}}'}, {'{{data.ano}}'},{' '}
                {'{{data_atual}}'}, {'{{loja.cidade}}'}, {'{{colaborador.cidade}}'},{' '}
                {'{{colaborador.nome}}'}, {'{{colaborador.nacionalidade}}'},{' '}
                {'{{colaborador.estado_civil}}'}, {'{{colaborador.profissao}}'},{' '}
                {'{{colaborador.rg}}'}, {'{{colaborador.cpf}}'}, {'{{colaborador.ctps_numero}}'},{' '}
                {'{{colaborador.ctps_serie}}'}, {'{{colaborador.endereco}}'},{' '}
                {'{{colaborador.endereco_numero}}'}, {'{{colaborador.bairro}}'},{' '}
                {'{{colaborador.cep}}'}, {'{{empresa.razao_social}}'}, {'{{empresa.cnpj}}'}
              </code>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarModelo} className="space-y-3.5 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Tipo de Documento (Fonte Única) *</Label>
                <Select
                  value={formData.tipo_documento_id || ''}
                  onValueChange={(v) => {
                    const tipo = tiposDocumentos.find((t) => t.id === v)
                    setFormData({
                      ...formData,
                      tipo_documento_id: v,
                      categoria: tipo?.nome || '',
                    })
                  }}
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue placeholder="Selecione o Tipo de Documento" />
                  </SelectTrigger>
                  <SelectContent>
                    {tiposAtivos.map((tipo) => (
                      <SelectItem key={tipo.id} value={tipo.id}>
                        {tipo.nome}
                      </SelectItem>
                    ))}
                    {/* Se estiver editando um modelo com tipo inativo, exibi-lo para preservar integridade */}
                    {modeloEmEdicaoId &&
                      formData.tipo_documento_id &&
                      !tiposAtivos.some((t) => t.id === formData.tipo_documento_id) && (
                        <SelectItem value={formData.tipo_documento_id}>
                          {tiposDocumentos.find((t) => t.id === formData.tipo_documento_id)?.nome ||
                            'Tipo inativo atual'}
                        </SelectItem>
                      )}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-slate-500 mt-1">
                  Alimentado exclusivamente pelos Tipos de Documentos cadastrados na Administração
                  RH.
                </p>
              </div>

              <div>
                <Label className="text-xs font-medium">Versão</Label>
                <Input
                  value={formData.versao || '1.0'}
                  onChange={(e) => setFormData({ ...formData, versao: e.target.value })}
                  placeholder="Ex: 1.0, 2.0"
                  className="text-xs mt-1 font-mono"
                />
              </div>
            </div>

            {/* O campo descrição/objetivo foi removido conforme requisito 2 */}

            <div>
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">
                  Conteúdo do Modelo (com Placeholders Dinâmicos)
                </Label>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-mono ${
                      (formData.conteudo_modelo?.length || 0) > 100000
                        ? 'text-red-600 font-bold'
                        : (formData.conteudo_modelo?.length || 0) > 90000
                          ? 'text-amber-600 font-medium'
                          : 'text-slate-500'
                    }`}
                  >
                    {(formData.conteudo_modelo?.length || 0).toLocaleString('pt-BR')} / 100.000
                    caracteres
                  </span>
                  <span className="text-[10px] text-slate-400">
                    • Preenchimento automático na geração
                  </span>
                </div>
              </div>
              <textarea
                rows={9}
                value={formData.conteudo_modelo || ''}
                onChange={(e) => setFormData({ ...formData, conteudo_modelo: e.target.value })}
                placeholder="Cole aqui o texto do contrato, termo ou minuta usando Taubaté, {{data.extenso}}, {{data.dia}}, {{data.mes}}, {{data.ano}}, {{colaborador.nome}}, {{empresa.razao_social}}, {{empresa.cnpj}}, {{colaborador.cpf}}, {{colaborador.rg}}, {{colaborador.nacionalidade}}, {{colaborador.profissao}}, {{colaborador.ctps_numero}}, {{colaborador.endereco}}..."
                className="w-full text-xs font-mono p-2.5 rounded border border-slate-300 focus:outline-none focus:ring-1 focus:ring-amber-500 mt-1"
              />
            </div>

            {!modeloEmEdicaoId && (
              <div>
                <Label className="text-xs font-medium">
                  Anexar Arquivo Modelo Original (PDF / DOCX)
                </Label>
                <Input
                  type="file"
                  onChange={(e) => setArquivoUpload(e.target.files?.[0] || null)}
                  className="text-xs mt-1"
                />
                <p className="text-[10px] text-slate-500 mt-0.5">
                  O nome amigável do modelo na biblioteca será derivado do arquivo ou do tipo de
                  documento.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="check_ativo_modelo"
                checked={formData.ativo ?? true}
                onChange={(e) => setFormData({ ...formData, ativo: e.target.checked })}
                className="rounded border-slate-300 text-amber-600"
              />
              <label htmlFor="check_ativo_modelo" className="text-xs text-slate-700">
                Modelo ativo para geração e consulta
              </label>
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalModeloAberto(false)}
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
                {salvando ? 'Salvando...' : 'Salvar Modelo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL SUBSTITUIR ARQUIVO */}
      <Dialog open={modalSubstituirAberto} onOpenChange={setModalSubstituirAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <UploadCloud className="w-4 h-4 text-amber-600" />
              Substituir Arquivo do Modelo
            </DialogTitle>
            <DialogDescription className="text-xs">
              Selecione o novo arquivo PDF ou Word para o modelo{' '}
              <strong>{modeloSubstituindo ? getNomeExibicaoModelo(modeloSubstituindo) : ''}</strong>
              .
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubstituirArquivo} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Novo Arquivo *</Label>
              <Input
                type="file"
                required
                onChange={(e) => setNovoArquivo(e.target.files?.[0] || null)}
                className="text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalSubstituirAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!novoArquivo}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Atualizar Arquivo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL GERAÇÃO / PRÉ-VISUALIZAÇÃO COM DADOS REAIS (SEM AUTO-SAVE) */}
      <Dialog open={modalGeracaoAberto} onOpenChange={setModalGeracaoAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-emerald-600" />
              Gerar Documento — {modeloSelecionado ? getNomeExibicaoModelo(modeloSelecionado) : ''}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Selecione o colaborador para preencher os dados reais atuais. O documento gerado deve
              ser conferido e impresso para assinatura. Ele <strong>NÃO</strong> é salvo
              automaticamente no prontuário — após assinado, faça o upload manual em Documentos do
              Colaborador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <Label className="text-xs font-medium">Selecione o Colaborador (Ativo) *</Label>
                <span className="text-[11px] text-slate-500">
                  {colaboradoresModalFiltrados.length} colaborador(es) ativo(s)
                </span>
              </div>

              {/* Campo de busca por nome em tempo real */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Buscar colaborador ativo por nome..."
                  value={buscaColaboradorModal}
                  onChange={(e) => setBuscaColaboradorModal(e.target.value)}
                  className="pl-8 text-xs h-8"
                />
              </div>

              <Select
                value={colaboradorSelecionadoId}
                onValueChange={(v) => {
                  setColaboradorSelecionadoId(v)
                  if (modeloSelecionado) {
                    atualizarPrevisualizacao(modeloSelecionado, v)
                  }
                }}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {colaboradoresModalFiltrados.length === 0 ? (
                    <SelectItem value="_nenhum" disabled>
                      Nenhum colaborador ativo encontrado
                    </SelectItem>
                  ) : (
                    colaboradoresModalFiltrados.map((colab) => (
                      <SelectItem key={colab.id} value={colab.id}>
                        {colab.nome_completo} ({colab.expand?.cargo_id?.nome || 'Cargo não def.'}) —{' '}
                        {colab.expand?.loja_atuante_id?.codigo || 'Loja'}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Aviso de campos obrigatórios pendentes */}
            {camposFaltantes.length > 0 && (
              <div className="p-3.5 bg-amber-50 border-2 border-amber-400/80 rounded-lg text-amber-950 text-xs space-y-2.5 shadow-sm">
                <div className="flex items-start gap-2.5">
                  <div className="p-1 bg-amber-100 rounded text-amber-700 shrink-0 mt-0.5">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <p className="font-bold text-amber-900 text-xs">
                        Campos com pendência de preenchimento
                      </p>
                      <Badge className="bg-amber-600 hover:bg-amber-700 text-white text-[10px] w-fit font-semibold px-2 py-0.5">
                        {camposFaltantes.length}{' '}
                        {camposFaltantes.length === 1 ? 'campo pendente' : 'campos pendentes'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-amber-800 mt-1">
                      As informações abaixo não foram localizadas no cadastro. Você pode preencher o
                      cadastro do colaborador ou digitar os valores diretamente na área de edição
                      abaixo para liberar a impressão:
                    </p>
                  </div>
                </div>

                <div className="bg-white/80 border border-amber-200 rounded-md p-2.5">
                  <span className="text-[10px] font-semibold text-amber-900 uppercase tracking-wide block mb-1.5">
                    Campos pendentes no texto:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {camposFaltantes.map((campo) => (
                      <Badge
                        key={campo}
                        variant="outline"
                        className="bg-amber-100/70 border-amber-300 text-amber-900 font-medium text-[11px] py-0.5 px-2 flex items-center gap-1"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-600 inline-block" />
                        {campo}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-amber-200">
                  <p className="text-[11px] text-amber-800 italic">
                    Dica: Ao digitar o dado faltante no texto, ele deixará de contar como pendente.
                  </p>
                  {colaboradorSelecionadoId && (
                    <Link
                      to={`/rh/colaboradores/${colaboradorSelecionadoId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded text-xs font-semibold shadow-sm transition-colors w-fit shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Abrir Cadastro do Colaborador
                    </Link>
                  )}
                </div>
              </div>
            )}

            <div className="p-2.5 bg-blue-50 border border-blue-200 rounded text-blue-800 text-[11px] flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                <strong>Edição segura na sessão:</strong> Você pode editar e ajustar o texto
                livremente antes de imprimir. As alterações valem apenas para esta cópia gerada e{' '}
                <strong>nunca alteram o modelo cadastrado no banco</strong>.
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <Label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                  <Edit2 className="w-3.5 h-3.5 text-amber-600" />
                  <span>Documento Gerado — Área de Edição e Conferência</span>
                </Label>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    {textoGerado.length.toLocaleString('pt-BR')} caracteres
                  </span>
                  {textoGerado !== textoOriginalGerado && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRestaurarTextoOriginal}
                      className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center gap-1 px-2"
                      title="Desfazer edições e reaplicar placeholders originais"
                    >
                      <RotateCcw className="w-3 h-3 text-amber-600" />
                      Restaurar texto original
                    </Button>
                  )}
                </div>
              </div>

              {extraindoArquivo && (
                <div className="mt-2 p-6 text-center text-xs text-amber-700 bg-amber-50/70 border border-amber-200 rounded">
                  Carregando arquivo DOCX do modelo e aplicando placeholders do colaborador...
                </div>
              )}

              {!extraindoArquivo && formatoNaoExtraivel && (
                <div className="mt-2 p-5 bg-slate-50 border border-slate-200 rounded text-center space-y-3">
                  <div className="text-xs text-slate-700 font-medium">
                    {formatoNaoExtraivel.mensagemAviso || (
                      <>
                        A visualização e preenchimento automático não estão disponíveis diretamente
                        no navegador para modelos no formato{' '}
                        <strong>{formatoNaoExtraivel.extensao}</strong> (
                        {formatoNaoExtraivel.nomeArquivo}).
                      </>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                    Você pode baixar o arquivo original abaixo para editá-lo no Word, Google Docs ou
                    outro software de sua preferência.
                  </p>
                  <div>
                    <a
                      href={formatoNaoExtraivel.urlDownload}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-medium shadow-sm transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" /> Baixar Arquivo Original do Modelo
                    </a>
                  </div>
                </div>
              )}

              {!extraindoArquivo && !formatoNaoExtraivel && (
                <div className="space-y-1">
                  <textarea
                    rows={12}
                    value={textoGerado}
                    onChange={(e) => handleTextoGeradoChange(e.target.value)}
                    placeholder="O documento gerado aparecerá aqui..."
                    className="w-full text-xs font-serif p-3.5 rounded border border-slate-300 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white text-slate-900 leading-relaxed shadow-sm min-h-[280px] max-h-[500px] resize-y"
                  />
                  <p className="text-[10px] text-slate-400">
                    * Você pode digitar ou corrigir dados diretamente nesta área (parágrafos e
                    quebras de linha são preservados para a impressão).
                  </p>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalGeracaoAberto(false)}
              >
                Fechar
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleEnviarDocumentoWhatsApp}
                  disabled={!textoGerado || camposFaltantes.length > 0 || enviandoWhatsIndividual}
                  className="text-xs h-8 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  title="Gera o PDF preenchido e envia o link de assinatura pelo WhatsApp do colaborador"
                >
                  <MessageCircle className="w-3.5 h-3.5 mr-1" />
                  {enviandoWhatsIndividual ? 'Preparando...' : 'Enviar por WhatsApp'}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const blob = new Blob([textoGerado], { type: 'text/plain;charset=utf-8' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    const nomeBase = modeloSelecionado
                      ? getNomeExibicaoModelo(modeloSelecionado)
                      : 'documento'
                    a.download = `${nomeBase.replace(/[^a-zA-Z0-9]/g, '_')}.txt`
                    a.click()
                    URL.revokeObjectURL(url)
                  }}
                  className="text-xs h-8 border-slate-300"
                >
                  <Download className="w-3.5 h-3.5 mr-1" />
                  Baixar TXT
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleValidarEImprimir}
                  disabled={!textoGerado || camposFaltantes.length > 0}
                  className="bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs h-8 flex items-center gap-1.5 shadow-sm"
                  title={
                    camposFaltantes.length > 0
                      ? `Preencha os campos faltantes (${camposFaltantes.join(', ')}) para liberar a impressão`
                      : 'Imprimir documento ou salvar como PDF'
                  }
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir / Salvar PDF
                </Button>
              </div>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO */}
      <AlertDialog open={alertaExclusaoAberto} onOpenChange={setAlertaExclusaoAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-bold flex items-center gap-1.5 text-slate-900">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Excluir Modelo de Documento
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Deseja realmente remover o modelo{' '}
              <strong>{modeloParaExcluir ? getNomeExibicaoModelo(modeloParaExcluir) : ''}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmarExclusao}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              Confirmar Exclusão
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default ModelosDocumentosRH
