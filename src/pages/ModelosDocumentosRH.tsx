import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  FileText,
  Plus,
  Search,
  Filter,
  Download,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  FileCheck,
  Send,
  UploadCloud,
  FileSpreadsheet,
  AlertTriangle,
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
  CategoriaModeloDocumento,
  listModelosDocumentos,
  createModeloDocumento,
  updateModeloDocumento,
  deleteModeloDocumento,
  substituirArquivoModelo,
  preencherPlaceholdersModelo,
  uploadDocumento,
  listColaboradores,
} from '@/services/rh'
import { Colaborador, Loja, Empresa } from '@/types'
import { formatarDataBR } from '@/lib/formatters'

const CATEGORIAS: CategoriaModeloDocumento[] = [
  'Modelos de Contratos de Trabalho',
  'Termos Aditivos',
  'Modelos de Advertências',
  'Modelos de Suspensões',
  'Regras e Regulamentos do Grupo MeC',
  'Outros Documentos de RH',
]

export function ModelosDocumentosRH() {
  const { hasAccessRH, user } = useAuth()
  const { toast } = useToast()

  const [modelos, setModelos] = useState<ModeloDocumentoRH[]>([])
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('all')
  const [busca, setBusca] = useState('')

  // Modal Novo / Editar Modelo
  const [modalModeloAberto, setModalModeloAberto] = useState(false)
  const [modeloEmEdicaoId, setModeloEmEdicaoId] = useState<string | null>(null)
  const [formData, setFormData] = useState<Partial<ModeloDocumentoRH>>({
    nome: '',
    categoria: 'Modelos de Contratos de Trabalho',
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

  // Modal Gerar / Pré-visualizar Documento com Dados Reais
  const [modalGeracaoAberto, setModalGeracaoAberto] = useState(false)
  const [modeloSelecionado, setModeloSelecionado] = useState<ModeloDocumentoRH | null>(null)
  const [colaboradorSelecionadoId, setColaboradorSelecionadoId] = useState<string>('')
  const [textoGerado, setTextoGerado] = useState<string>('')
  const [salvandoProntuario, setSalvandoProntuario] = useState(false)

  // Exclusão
  const [alertaExclusaoAberto, setAlertaExclusaoAberto] = useState(false)
  const [modeloParaExcluir, setModeloParaExcluir] = useState<ModeloDocumentoRH | null>(null)

  const carregarTudo = async () => {
    try {
      setLoading(true)
      const [mods, colabs, ljList, empList] = await Promise.all([
        listModelosDocumentos(categoriaFiltro),
        listColaboradores({ situacao: 'all' }),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        pb.collection('empresas').getFullList<Empresa>({ sort: 'nome_fantasia' }),
      ])
      setModelos(mods)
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
  }, [categoriaFiltro])

  const modelosFiltrados = useMemo(() => {
    return modelos.filter((m) => {
      const matchBusca =
        !busca.trim() ||
        m.nome.toLowerCase().includes(busca.toLowerCase().trim()) ||
        (m.descricao || '').toLowerCase().includes(busca.toLowerCase().trim())
      return matchBusca
    })
  }, [modelos, busca])

  // Abrir Modal de Edição / Criação
  const handleAbrirCriar = () => {
    setModeloEmEdicaoId(null)
    setFormData({
      nome: '',
      categoria: 'Modelos de Contratos de Trabalho',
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
      categoria: m.categoria,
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
    if (!formData.nome?.trim()) {
      toast({ title: 'Nome obrigatório', variant: 'destructive' })
      return
    }

    setSalvando(true)
    try {
      if (modeloEmEdicaoId) {
        await updateModeloDocumento(modeloEmEdicaoId, formData)
        toast({ title: 'Modelo atualizado com sucesso!' })
      } else {
        await createModeloDocumento({ ...formData, usuario_id: user?.id }, arquivoUpload)
        toast({ title: 'Modelo criado com sucesso!' })
      }
      setModalModeloAberto(false)
      carregarTudo()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar modelo',
        description: err?.message,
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
      toast({
        title: 'Erro ao substituir arquivo',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Confirmar exclusão
  const handleConfirmarExclusao = async () => {
    if (!modeloParaExcluir) return
    try {
      await deleteModeloDocumento(modeloParaExcluir.id)
      toast({ title: 'Modelo excluído com sucesso' })
      setAlertaExclusaoAberto(false)
      setModeloParaExcluir(null)
      carregarTudo()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir modelo', description: err?.message, variant: 'destructive' })
    }
  }

  // Abrir tela de Geração / Pré-visualização com dados reais
  const handleAbrirGeracao = (m: ModeloDocumentoRH) => {
    setModeloSelecionado(m)
    const primeiroColab = colaboradores[0]?.id || ''
    setColaboradorSelecionadoId(primeiroColab)
    atualizarPrevisualizacao(m, primeiroColab)
    setModalGeracaoAberto(true)
  }

  const atualizarPrevisualizacao = (m: ModeloDocumentoRH, colabId: string) => {
    const colab = colaboradores.find((c) => c.id === colabId)
    if (!colab || !m.conteudo_modelo) {
      setTextoGerado(m.conteudo_modelo || 'Nenhum conteúdo em texto cadastrado para este modelo.')
      return
    }

    const lojaAtu = lojas.find((l) => l.id === colab.loja_atuante_id)
    const lojaReg = lojas.find((l) => l.id === colab.loja_registro_id)
    const empresa = empresas.find(
      (ep) => ep.id === lojaReg?.empresa_id || ep.id === lojaAtu?.empresa_id,
    )

    const textoFormatado = preencherPlaceholdersModelo(m.conteudo_modelo, {
      colaborador: colab,
      lojaAtuante: lojaAtu,
      lojaRegistro: lojaReg,
      empresa,
    })
    setTextoGerado(textoFormatado)
  }

  // Salvar documento gerado no prontuário do colaborador
  const handleSalvarNoProntuario = async () => {
    if (!modeloSelecionado || !colaboradorSelecionadoId || !textoGerado) return
    try {
      setSalvandoProntuario(true)
      const blob = new Blob([textoGerado], { type: 'text/plain;charset=utf-8' })
      const fileName = `${modeloSelecionado.nome.replace(/[^a-zA-Z0-9]/g, '_')}_gerado.txt`
      const file = new File([blob], fileName, { type: 'text/plain' })

      const colab = colaboradores.find((c) => c.id === colaboradorSelecionadoId)
      const desc = `Gerado a partir do modelo "${modeloSelecionado.nome}" em ${new Date().toLocaleDateString('pt-BR')}`

      // Identifica o tipo do documento baseado na categoria do modelo
      let tipoDoc: any = 'Outro'
      if (modeloSelecionado.categoria === 'Modelos de Contratos de Trabalho') tipoDoc = 'Contrato'
      else if (modeloSelecionado.categoria === 'Termos Aditivos') tipoDoc = 'Termo'
      else if (modeloSelecionado.categoria === 'Modelos de Advertências') tipoDoc = 'Advertência'
      else if (modeloSelecionado.categoria === 'Modelos de Suspensões') tipoDoc = 'Suspensão'

      await uploadDocumento(colaboradorSelecionadoId, file, desc, tipoDoc)

      toast({
        title: 'Documento gerado e salvo!',
        description: `O documento foi arquivado no prontuário de ${colab?.nome_completo || 'colaborador'}.`,
      })
      setModalGeracaoAberto(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao arquivar no prontuário',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSalvandoProntuario(false)
    }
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
            Biblioteca corporativa de minutas, contratos, aditivos, advertências e regulamentos com
            preenchimento automático de dados cadastrais reais do Grupo MeC.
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
        </div>
      </div>

      {/* Barra de Filtros */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar modelo</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  placeholder="Nome do modelo ou descrição..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="pl-8 text-xs h-8"
                />
              </div>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Categoria</Label>
              <Select value={categoriaFiltro} onValueChange={setCategoriaFiltro}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as categorias" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as Categorias</SelectItem>
                  {CATEGORIAS.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grid de Modelos por Categoria */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full p-12 text-center text-slate-500 text-xs">
            Carregando biblioteca de modelos...
          </div>
        ) : modelosFiltrados.length === 0 ? (
          <div className="col-span-full p-12 text-center text-slate-500 text-xs bg-white rounded-lg border border-slate-200">
            Nenhum modelo de documento encontrado.
          </div>
        ) : (
          modelosFiltrados.map((m) => (
            <Card
              key={m.id}
              className={`border-slate-200 shadow-sm flex flex-col justify-between hover:border-amber-300 transition-colors ${
                !m.ativo ? 'opacity-60 bg-slate-50' : 'bg-white'
              }`}
            >
              <CardHeader className="p-4 pb-2">
                <div className="flex items-start justify-between gap-2">
                  <Badge
                    variant="outline"
                    className="text-[10px] bg-amber-50 text-amber-800 border-amber-300 font-medium"
                  >
                    {m.categoria}
                  </Badge>
                  <div className="flex items-center gap-1">
                    <Badge
                      className={
                        m.ativo
                          ? 'bg-emerald-600 text-white text-[9px]'
                          : 'bg-slate-200 text-slate-600 text-[9px]'
                      }
                    >
                      {m.ativo ? 'Ativo' : 'Inativo'}
                    </Badge>
                    <span className="text-[10px] font-mono text-slate-400">
                      v{m.versao || '1.0'}
                    </span>
                  </div>
                </div>

                <CardTitle className="text-xs font-bold text-slate-900 mt-2 line-clamp-2">
                  {m.nome}
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500 line-clamp-2 mt-1">
                  {m.descricao || 'Sem descrição cadastrada.'}
                </CardDescription>
              </CardHeader>

              <CardContent className="p-4 pt-2 space-y-3">
                <div className="bg-slate-50 p-2 rounded text-[10px] text-slate-600 flex items-center justify-between border border-slate-100">
                  <span>Conteúdo textual editável:</span>
                  <span className="font-semibold text-slate-800">
                    {m.conteudo_modelo ? 'Configurado' : 'Apenas anexo'}
                  </span>
                </div>

                {m.arquivo && (
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="truncate max-w-[180px] font-mono text-[10px]">
                      {m.arquivo}
                    </span>
                    <a
                      href={pb.files.getURL(m, m.arquivo)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-amber-700 hover:text-amber-800 font-medium flex items-center gap-1 text-[10px]"
                    >
                      <Download className="w-3 h-3" /> Baixar
                    </a>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleAbrirGeracao(m)}
                    className="text-xs h-7 border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center gap-1 font-medium"
                  >
                    <Eye className="w-3 h-3" /> Gerar Documento
                  </Button>

                  {hasAccessRH && (
                    <div className="flex items-center gap-1">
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
                        className={`h-7 w-7 ${m.ativo ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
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
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* MODAL CRIAR / EDITAR MODELO */}
      <Dialog open={modalModeloAberto} onOpenChange={setModalModeloAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-600" />
              {modeloEmEdicaoId ? 'Editar Modelo de Documento' : 'Novo Modelo de Documento'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Cadastre o modelo e use os placeholders oficiais:{' '}
              <code className="text-amber-700 font-mono text-[10px]">
                {'{{colaborador.nome}}'}, {'{{colaborador.cpf}}'}, {'{{loja.atuante}}'},{' '}
                {'{{data_atual}}'}
              </code>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarModelo} className="space-y-3.5 py-2">
            <div>
              <Label className="text-xs font-medium">Nome do Modelo *</Label>
              <Input
                required
                value={formData.nome || ''}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Advertência Disciplinar por Falta Injustificada"
                className="text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Categoria *</Label>
                <Select
                  value={formData.categoria || 'Modelos de Contratos de Trabalho'}
                  onValueChange={(v) => setFormData({ ...formData, categoria: v as any })}
                >
                  <SelectTrigger className="text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIAS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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

            <div>
              <Label className="text-xs font-medium">Descrição / Objetivo</Label>
              <Input
                value={formData.descricao || ''}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Ex: Utilizado para advertir colaboradores em casos de reincidência..."
                className="text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-medium">
                Conteúdo do Modelo (com Placeholders Dinâmicos)
              </Label>
              <textarea
                rows={9}
                value={formData.conteudo_modelo || ''}
                onChange={(e) => setFormData({ ...formData, conteudo_modelo: e.target.value })}
                placeholder="Cole aqui o texto do contrato ou advertência usando {{colaborador.nome}}, {{colaborador.cpf}}, {{colaborador.rg}}, {{colaborador.cargo}}, {{colaborador.data_admissao}}, {{loja.atuante}}, {{empresa.cnpj}}..."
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
              <strong>{modeloSubstituindo?.nome}</strong>.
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

      {/* MODAL GERAÇÃO / PRÉ-VISUALIZAÇÃO COM DADOS REAIS */}
      <Dialog open={modalGeracaoAberto} onOpenChange={setModalGeracaoAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-emerald-600" />
              Gerar Documento — {modeloSelecionado?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Selecione o colaborador. Os dados reais atuais (nome, CPF, RG, endereço, cargo, loja e
              empresa) serão mesclados instantaneamente no documento.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-medium">Selecione o Colaborador *</Label>
              <Select
                value={colaboradorSelecionadoId}
                onValueChange={(v) => {
                  setColaboradorSelecionadoId(v)
                  if (modeloSelecionado) {
                    atualizarPrevisualizacao(modeloSelecionado, v)
                  }
                }}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {colaboradores.map((colab) => (
                    <SelectItem key={colab.id} value={colab.id}>
                      {colab.nome_completo} ({colab.expand?.cargo_id?.nome || 'Cargo não def.'}) —{' '}
                      {colab.expand?.loja_atuante_id?.codigo || 'Loja'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium text-slate-700 flex items-center justify-between">
                <span>Pré-visualização do Texto Preenchido</span>
                <span className="text-[10px] text-emerald-700 font-semibold">
                  Dados reais vinculados
                </span>
              </Label>
              <div className="mt-1 p-3 bg-slate-50 border border-slate-200 rounded text-xs font-mono whitespace-pre-wrap max-h-80 overflow-y-auto text-slate-800 leading-relaxed shadow-inner">
                {textoGerado || 'Nenhum texto gerado.'}
              </div>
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
                  onClick={() => {
                    const blob = new Blob([textoGerado], { type: 'text/plain;charset=utf-8' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = `${modeloSelecionado?.nome || 'documento'}.txt`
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
                  disabled={salvandoProntuario || !colaboradorSelecionadoId}
                  onClick={handleSalvarNoProntuario}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  {salvandoProntuario ? 'Arquivando...' : 'Salvar no Prontuário do Colaborador'}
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
              Deseja realmente remover o modelo <strong>{modeloParaExcluir?.nome}</strong>? Esta
              ação é permitida apenas se o modelo não tiver restrições de integridade.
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
