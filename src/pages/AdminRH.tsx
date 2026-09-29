import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
  Briefcase,
  Users,
  FileText,
  History,
  Plus,
  Edit2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Search,
  Scale,
  SlidersHorizontal,
  Building,
  Store,
} from 'lucide-react'
import { BeneficiosTiposTab } from '@/components/rh/BeneficiosTiposTab'
import { SindicatosTab } from '@/components/rh/SindicatosTab'
import { ParametrosLojaPerfilTab } from '@/components/rh/ParametrosLojaPerfilTab'
import { useToast } from '@/hooks/use-toast'
import {
  listCargos,
  createCargo,
  updateCargo,
  excluirOuInativarCargo,
  listSituacoesColaborador,
  createSituacaoColaborador,
  updateSituacaoColaborador,
  excluirOuInativarSituacaoColaborador,
  listSituacoesContrato,
  createSituacaoContrato,
  updateSituacaoContrato,
  excluirOuInativarSituacaoContrato,
  listTiposMovimentacaoRH,
  createTipoMovimentacaoRH,
  updateTipoMovimentacaoRH,
  excluirOuInativarTipoMovimentacao,
  AuxiliarRHItem,
  TipoDocumentoRH,
  listTiposDocumentos,
  createTipoDocumento,
  updateTipoDocumento,
  deleteTipoDocumento,
} from '@/services/rh'
import { Cargo } from '@/types'
import { formatarDataBR } from '@/lib/formatters'

type TabAuxiliar =
  | 'politica_lojas'
  | 'politica_beneficios'
  | 'politica_sindicatos'
  | 'cargos'
  | 'situacoes_colaborador'
  | 'situacoes_contrato'
  | 'tipos_movimentacao'
  | 'tipos_documentos'

export function AdminRH() {
  const { can, isAdmin } = useAuth()
  const { toast } = useToast()

  const [activeTab, setActiveTab] = useState<TabAuxiliar>('cargos')
  const [busca, setBusca] = useState('')
  const [loading, setLoading] = useState(true)

  // Listas de dados (incluem inativos para visualização/gestão completa)
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [situacoesColaborador, setSituacoesColaborador] = useState<AuxiliarRHItem[]>([])
  const [situacoesContrato, setSituacoesContrato] = useState<AuxiliarRHItem[]>([])
  const [tiposMovimentacao, setTiposMovimentacao] = useState<AuxiliarRHItem[]>([])
  const [tiposDocumentos, setTiposDocumentos] = useState<TipoDocumentoRH[]>([])

  // Modal de Criação / Edição
  const [modalAberto, setModalAberto] = useState(false)
  const [itemEmEdicao, setItemEmEdicao] = useState<{
    id?: string
    tipo: TabAuxiliar
    nome: string
    ativo?: boolean
  } | null>(null)
  const [salvando, setSalvando] = useState(false)

  // Dialog de Confirmação de Exclusão / Inativação com verificação de integridade
  const [alertaExclusaoAberto, setAlertaExclusaoAberto] = useState(false)
  const [itemParaExcluir, setItemParaExcluir] = useState<{
    id: string
    nome: string
    tipo: TabAuxiliar
  } | null>(null)
  const [processandoExclusao, setProcessandoExclusao] = useState(false)

  const carregarDados = async () => {
    try {
      setLoading(true)
      const [cg, sc, sct, tm, td] = await Promise.all([
        listCargos(false), // todos, inclusive inativos
        listSituacoesColaborador(false),
        listSituacoesContrato(false),
        listTiposMovimentacaoRH(false),
        listTiposDocumentos(false),
      ])
      setCargos(cg)
      setSituacoesColaborador(sc)
      setSituacoesContrato(sct)
      setTiposMovimentacao(tm)
      setTiposDocumentos(td)
    } catch (err: any) {
      console.error('Erro ao carregar cadastros de RH:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: err?.message || 'Falha ao buscar tabelas auxiliares de RH.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [])

  const temPermissaoAdminRH = isAdmin || can('administracao_rh', 'visualizar')

  if (!temPermissaoAdminRH) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-slate-300" />
        <h2 className="text-lg font-bold text-slate-800">Acesso Restrito ao RH</h2>
        <p className="text-sm text-slate-500 max-w-md">
          Apenas usuários com permissão para o módulo Administração RH têm acesso para gerenciar as
          tabelas auxiliares e cadastros de RH.
        </p>
      </div>
    )
  }

  // Abertura de modal para NOVO
  const handleAbrirNovo = (tipo: TabAuxiliar) => {
    setItemEmEdicao({
      tipo,
      nome: '',
      ativo: true,
    })
    setModalAberto(true)
  }

  // Abertura de modal para EDITAR
  const handleAbrirEditar = (tipo: TabAuxiliar, item: any) => {
    setItemEmEdicao({
      id: item.id,
      tipo,
      nome: item.nome || '',
      ativo: item.ativo ?? true,
    })
    setModalAberto(true)
  }

  // Salvar (criar ou editar)
  const handleSalvarItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!itemEmEdicao || !itemEmEdicao.nome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe a denominação do cadastro.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      const { id, tipo, nome, ativo } = itemEmEdicao

      if (tipo === 'cargos') {
        if (id) {
          await updateCargo(id, { nome: nome.trim(), ativo })
          toast({ title: 'Cargo atualizado com sucesso' })
        } else {
          await createCargo(nome.trim())
          toast({ title: 'Cargo criado com sucesso' })
        }
      } else if (tipo === 'situacoes_colaborador') {
        if (id) {
          await updateSituacaoColaborador(id, { nome: nome.trim(), ativo })
          toast({ title: 'Situação de colaborador atualizada' })
        } else {
          await createSituacaoColaborador(nome.trim())
          toast({ title: 'Situação de colaborador cadastrada' })
        }
      } else if (tipo === 'situacoes_contrato') {
        if (id) {
          await updateSituacaoContrato(id, {
            nome: nome.trim(),
            ativo,
          })
          toast({ title: 'Situação de contrato atualizada' })
        } else {
          await createSituacaoContrato(nome.trim())
          toast({ title: 'Situação de contrato cadastrada' })
        }
      } else if (tipo === 'tipos_movimentacao') {
        if (id) {
          await updateTipoMovimentacaoRH(id, { nome: nome.trim(), ativo })
          toast({ title: 'Tipo de movimentação atualizado' })
        } else {
          await createTipoMovimentacaoRH(nome.trim())
          toast({ title: 'Tipo de movimentação cadastrado' })
        }
      } else if (tipo === 'tipos_documentos') {
        if (id) {
          await updateTipoDocumento(id, { nome: nome.trim(), ativo })
          toast({ title: 'Tipo de documento atualizado' })
        } else {
          await createTipoDocumento({ nome: nome.trim(), ativo: true })
          toast({ title: 'Tipo de documento cadastrado' })
        }
      }

      setModalAberto(false)
      setItemEmEdicao(null)
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha na gravação do registro.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  // Alternar ativo/inativo rapidamente
  const handleToggleAtivo = async (tipo: TabAuxiliar, item: any) => {
    try {
      const novoAtivo = !item.ativo
      if (tipo === 'cargos') {
        await updateCargo(item.id, { ativo: novoAtivo })
      } else if (tipo === 'situacoes_colaborador') {
        await updateSituacaoColaborador(item.id, { ativo: novoAtivo })
      } else if (tipo === 'situacoes_contrato') {
        await updateSituacaoContrato(item.id, { ativo: novoAtivo })
      } else if (tipo === 'tipos_movimentacao') {
        await updateTipoMovimentacaoRH(item.id, { ativo: novoAtivo })
      } else if (tipo === 'tipos_documentos') {
        await updateTipoDocumento(item.id, { ativo: novoAtivo })
      }
      toast({
        title: novoAtivo ? 'Registro reativado' : 'Registro inativado',
        description: `${item.nome} agora está ${novoAtivo ? 'disponível para seleção' : 'inativo'}.`,
      })
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar status',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Confirmar exclusão com integridade referencial:
  // Se houver vínculos em uso, o backend converterá automaticamente em inativação auditada
  const handleConfirmarExclusao = async () => {
    if (!itemParaExcluir) return
    setProcessandoExclusao(true)
    try {
      const { id, nome, tipo } = itemParaExcluir
      let resultado: { acao: 'inativado' | 'excluido'; mensagem: string }

      if (tipo === 'cargos') {
        resultado = await excluirOuInativarCargo(id)
      } else if (tipo === 'situacoes_colaborador') {
        resultado = await excluirOuInativarSituacaoColaborador(id, nome)
      } else if (tipo === 'situacoes_contrato') {
        resultado = await excluirOuInativarSituacaoContrato(id, nome)
      } else if (tipo === 'tipos_documentos') {
        const resTipoDoc = await deleteTipoDocumento(id)
        resultado = {
          acao: resTipoDoc.tipo === 'inativado' ? 'inativado' : 'excluido',
          mensagem:
            resTipoDoc.tipo === 'inativado'
              ? `O tipo está vinculado a ${resTipoDoc.count} documento(s) e foi inativado para proteger o prontuário.`
              : 'Tipo de documento excluído com sucesso.',
        }
      } else {
        resultado = await excluirOuInativarTipoMovimentacao(id, nome)
      }

      if (resultado.acao === 'inativado') {
        toast({
          title: 'Registro Inativado (Em Uso)',
          description: resultado.mensagem,
          variant: 'default',
        })
      } else {
        toast({
          title: 'Excluído com sucesso',
          description: resultado.mensagem,
        })
      }

      setAlertaExclusaoAberto(false)
      setItemParaExcluir(null)
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir/inativar',
        description: err?.message || 'Falha ao processar solicitação.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoExclusao(false)
    }
  }

  // Filtragem da busca textual
  const filtrarItens = <T extends { nome: string }>(lista: T[]): T[] => {
    if (!busca.trim()) return lista
    const b = busca.toLowerCase().trim()
    return lista.filter((i) => i.nome?.toLowerCase().includes(b))
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-amber-600" />
            Administração de Cadastros e Política Salarial RH
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gestão parametrizável da Política Salarial (Camada 1 — Loja+Perfil, Catálogo de
            Benefícios, Sindicatos), além de Cargos, Situações e Tipos de Movimentação com
            preservação de histórico e auditoria completa.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!activeTab.startsWith('politica_') && (
            <Button
              size="sm"
              onClick={() => handleAbrirNovo(activeTab)}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Novo Registro
            </Button>
          )}
        </div>
      </div>

      {/* Tabs Principais */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          setActiveTab(v as TabAuxiliar)
          setBusca('')
        }}
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <TabsList className="bg-slate-100 p-1 border border-slate-200 flex-wrap h-auto">
            <TabsTrigger value="politica_lojas" className="text-xs flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-amber-600" />
              Política: Loja + Perfil
            </TabsTrigger>
            <TabsTrigger value="politica_beneficios" className="text-xs flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />
              Catálogo de Benefícios
            </TabsTrigger>
            <TabsTrigger value="politica_sindicatos" className="text-xs flex items-center gap-1.5">
              <Building className="w-3.5 h-3.5 text-amber-600" />
              Sindicatos
            </TabsTrigger>
            <TabsTrigger value="cargos" className="text-xs flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5" />
              Cargos ({cargos.length})
            </TabsTrigger>
            <TabsTrigger
              value="situacoes_colaborador"
              className="text-xs flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" />
              Situações Colaborador ({situacoesColaborador.length})
            </TabsTrigger>
            <TabsTrigger value="situacoes_contrato" className="text-xs flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              Situações Contrato ({situacoesContrato.length})
            </TabsTrigger>
            <TabsTrigger value="tipos_movimentacao" className="text-xs flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              Tipos de Movimentação ({tiposMovimentacao.length})
            </TabsTrigger>
            <TabsTrigger value="tipos_documentos" className="text-xs flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              Tipos de Documento ({tiposDocumentos.length})
            </TabsTrigger>
          </TabsList>

          {!activeTab.startsWith('politica_') && (
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar pelo nome..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="pl-8 text-xs h-8 bg-white"
              />
            </div>
          )}
        </div>

        {/* SUBMÓDULOS POLÍTICA SALARIAL (CAMADA 1) */}
        <TabsContent value="politica_lojas" className="space-y-4">
          <ParametrosLojaPerfilTab />
        </TabsContent>

        <TabsContent value="politica_beneficios" className="space-y-4">
          <BeneficiosTiposTab />
        </TabsContent>

        <TabsContent value="politica_sindicatos" className="space-y-4">
          <SindicatosTab />
        </TabsContent>

        {/* TAB 1: CARGOS */}
        <TabsContent value="cargos" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Cargos Cadastrados
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Funções operacionais e administrativas vinculadas aos colaboradores. Se o cargo
                  possuir colaboradores ou movimentações, sua exclusão é bloqueada e convertida em
                  inativação.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Cargo / Função</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Cadastrado em</th>
                      <th className="p-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Carregando cargos...
                        </td>
                      </tr>
                    ) : filtrarItens(cargos).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Nenhum cargo encontrado.
                        </td>
                      </tr>
                    ) : (
                      filtrarItens(cargos).map((cg) => (
                        <tr key={cg.id} className="hover:bg-slate-50">
                          <td className="p-3 font-medium text-slate-900">{cg.nome}</td>
                          <td className="p-3 text-center">
                            <Badge
                              variant={cg.ativo !== false ? 'default' : 'secondary'}
                              className={
                                cg.ativo !== false
                                  ? 'bg-emerald-600 text-white text-[10px]'
                                  : 'bg-slate-200 text-slate-600 text-[10px]'
                              }
                            >
                              {cg.ativo !== false ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </td>
                          <td className="p-3 text-right font-mono text-slate-500 text-[11px]">
                            {cg.created ? formatarDataBR(cg.created) : '-'}
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleToggleAtivo('cargos', cg)}
                              className={`h-7 w-7 ${cg.ativo !== false ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                              title={cg.ativo !== false ? 'Inativar cargo' : 'Reativar cargo'}
                            >
                              {cg.ativo !== false ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAbrirEditar('cargos', cg)}
                              className="h-7 w-7 text-slate-500 hover:text-slate-900"
                              title="Editar cargo"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setItemParaExcluir({ id: cg.id, nome: cg.nome, tipo: 'cargos' })
                                setAlertaExclusaoAberto(true)
                              }}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                              title="Excluir ou inativar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: SITUAÇÕES DO COLABORADOR */}
        <TabsContent value="situacoes_colaborador" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Situações do Colaborador
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Status cadastrais disponíveis (Ex: Ativo, Inativo, Afastado, Em Férias). Registros
                  em uso são convertidos em inativação.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Situação</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Cadastrado em</th>
                      <th className="p-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Carregando situações...
                        </td>
                      </tr>
                    ) : filtrarItens(situacoesColaborador).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Nenhuma situação encontrada.
                        </td>
                      </tr>
                    ) : (
                      filtrarItens(situacoesColaborador).map((sc) => (
                        <tr key={sc.id} className="hover:bg-slate-50">
                          <td className="p-3 font-medium text-slate-900">{sc.nome}</td>
                          <td className="p-3 text-center">
                            <Badge
                              variant={sc.ativo ? 'default' : 'secondary'}
                              className={
                                sc.ativo
                                  ? 'bg-emerald-600 text-white text-[10px]'
                                  : 'bg-slate-200 text-slate-600 text-[10px]'
                              }
                            >
                              {sc.ativo ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </td>
                          <td className="p-3 text-right font-mono text-slate-500 text-[11px]">
                            {sc.created ? formatarDataBR(sc.created) : '-'}
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleToggleAtivo('situacoes_colaborador', sc)}
                              className={`h-7 w-7 ${sc.ativo ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                              title={sc.ativo ? 'Inativar situação' : 'Reativar situação'}
                            >
                              {sc.ativo ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAbrirEditar('situacoes_colaborador', sc)}
                              className="h-7 w-7 text-slate-500 hover:text-slate-900"
                              title="Editar"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setItemParaExcluir({
                                  id: sc.id,
                                  nome: sc.nome,
                                  tipo: 'situacoes_colaborador',
                                })
                                setAlertaExclusaoAberto(true)
                              }}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                              title="Excluir ou inativar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: SITUAÇÕES DO CONTRATO */}
        <TabsContent value="situacoes_contrato" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Situações de Contrato de Trabalho
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Estados contratuais (Ativo, Prorrogado, Efetivado, Rescindido) com controle de
                  integridade nos contratos vigentes e históricos.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Situação Contratual</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Cadastrado em</th>
                      <th className="p-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Carregando situações contratuais...
                        </td>
                      </tr>
                    ) : filtrarItens(situacoesContrato).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Nenhuma situação de contrato cadastrada.
                        </td>
                      </tr>
                    ) : (
                      filtrarItens(situacoesContrato).map((sct) => (
                        <tr key={sct.id} className="hover:bg-slate-50">
                          <td className="p-3 font-medium text-slate-900">{sct.nome}</td>
                          <td className="p-3 text-center">
                            <Badge
                              variant={sct.ativo ? 'default' : 'secondary'}
                              className={
                                sct.ativo
                                  ? 'bg-emerald-600 text-white text-[10px]'
                                  : 'bg-slate-200 text-slate-600 text-[10px]'
                              }
                            >
                              {sct.ativo ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </td>
                          <td className="p-3 text-right font-mono text-slate-500 text-[11px]">
                            {sct.created ? formatarDataBR(sct.created) : '-'}
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleToggleAtivo('situacoes_contrato', sct)}
                              className={`h-7 w-7 ${sct.ativo ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                              title={sct.ativo ? 'Inativar situação' : 'Reativar situação'}
                            >
                              {sct.ativo ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAbrirEditar('situacoes_contrato', sct)}
                              className="h-7 w-7 text-slate-500 hover:text-slate-900"
                              title="Editar"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setItemParaExcluir({
                                  id: sct.id,
                                  nome: sct.nome,
                                  tipo: 'situacoes_contrato',
                                })
                                setAlertaExclusaoAberto(true)
                              }}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                              title="Excluir ou inativar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: TIPOS DE DOCUMENTO */}
        <TabsContent value="tipos_documentos" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Tipos de Documento Cadastrados
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Tipos categorizados para o envio de anexos nos prontuários dos colaboradores. Se o
                  tipo estiver em uso em documentos existentes, sua exclusão física é bloqueada e
                  convertida em inativação (não aparece em novos envios, mas permanece nos antigos).
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Nome do Tipo</th>
                      <th className="p-3">Descrição</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Cadastrado em</th>
                      <th className="p-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-500">
                          Carregando tipos de documento...
                        </td>
                      </tr>
                    ) : filtrarItens(tiposDocumentos).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-500">
                          Nenhum tipo de documento encontrado.
                        </td>
                      </tr>
                    ) : (
                      filtrarItens(tiposDocumentos).map((td) => (
                        <tr key={td.id} className="hover:bg-slate-50">
                          <td className="p-3 font-medium text-slate-900">{td.nome}</td>
                          <td className="p-3 text-slate-500 text-[11px]">{td.descricao || '-'}</td>
                          <td className="p-3 text-center">
                            <Badge
                              variant={td.ativo !== false ? 'default' : 'secondary'}
                              className={
                                td.ativo !== false
                                  ? 'bg-emerald-600 text-white text-[10px]'
                                  : 'bg-slate-200 text-slate-600 text-[10px]'
                              }
                            >
                              {td.ativo !== false ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </td>
                          <td className="p-3 text-right font-mono text-slate-500 text-[11px]">
                            {td.created ? formatarDataBR(td.created) : '-'}
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleToggleAtivo('tipos_documentos', td)}
                              className={`h-7 w-7 ${td.ativo !== false ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                              title={td.ativo !== false ? 'Inativar tipo' : 'Reativar tipo'}
                            >
                              {td.ativo !== false ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAbrirEditar('tipos_documentos', td)}
                              className="h-7 w-7 text-slate-500 hover:text-slate-900"
                              title="Editar"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setItemParaExcluir({
                                  id: td.id,
                                  nome: td.nome,
                                  tipo: 'tipos_documentos',
                                })
                                setAlertaExclusaoAberto(true)
                              }}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                              title="Excluir ou inativar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: TIPOS DE MOVIMENTAÇÃO */}
        <TabsContent value="tipos_movimentacao" className="space-y-4">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Tipos de Movimentação Funcional
                </CardTitle>
                <CardDescription className="text-[11px] text-slate-500">
                  Classificação das alterações da trajetória funcional (Transferências, Admissão,
                  Promoção, Jornada, Rescisão, etc.). Não permite exclusão caso já haja movimentação
                  registrada no histórico.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Tipo de Movimentação</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Cadastrado em</th>
                      <th className="p-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Carregando tipos de movimentação...
                        </td>
                      </tr>
                    ) : filtrarItens(tiposMovimentacao).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-500">
                          Nenhum tipo de movimentação cadastrado.
                        </td>
                      </tr>
                    ) : (
                      filtrarItens(tiposMovimentacao).map((tm) => (
                        <tr key={tm.id} className="hover:bg-slate-50">
                          <td className="p-3 font-medium text-slate-900">{tm.nome}</td>
                          <td className="p-3 text-center">
                            <Badge
                              variant={tm.ativo ? 'default' : 'secondary'}
                              className={
                                tm.ativo
                                  ? 'bg-emerald-600 text-white text-[10px]'
                                  : 'bg-slate-200 text-slate-600 text-[10px]'
                              }
                            >
                              {tm.ativo ? 'Ativo' : 'Inativo'}
                            </Badge>
                          </td>
                          <td className="p-3 text-right font-mono text-slate-500 text-[11px]">
                            {tm.created ? formatarDataBR(tm.created) : '-'}
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleToggleAtivo('tipos_movimentacao', tm)}
                              className={`h-7 w-7 ${tm.ativo ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                              title={tm.ativo ? 'Inativar tipo' : 'Reativar tipo'}
                            >
                              {tm.ativo ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleAbrirEditar('tipos_movimentacao', tm)}
                              className="h-7 w-7 text-slate-500 hover:text-slate-900"
                              title="Editar"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setItemParaExcluir({
                                  id: tm.id,
                                  nome: tm.nome,
                                  tipo: 'tipos_movimentacao',
                                })
                                setAlertaExclusaoAberto(true)
                              }}
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                              title="Excluir ou inativar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL CRIAR / EDITAR */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
              <Briefcase className="w-4 h-4 text-amber-600" />
              {itemEmEdicao?.id ? 'Editar Cadastro' : 'Novo Cadastro'} —{' '}
              {itemEmEdicao?.tipo === 'cargos'
                ? 'Cargo'
                : itemEmEdicao?.tipo === 'situacoes_colaborador'
                  ? 'Situação do Colaborador'
                  : itemEmEdicao?.tipo === 'situacoes_contrato'
                    ? 'Situação do Contrato'
                    : itemEmEdicao?.tipo === 'tipos_documentos'
                      ? 'Tipo de Documento'
                      : 'Tipo de Movimentação'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Preencha os campos abaixo. As alterações serão salvas com registro de auditoria.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarItem} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Nome / Denominação *</Label>
              <Input
                required
                value={itemEmEdicao?.nome || ''}
                onChange={(e) =>
                  setItemEmEdicao((prev) => (prev ? { ...prev, nome: e.target.value } : null))
                }
                placeholder="Ex: Farmacêutico, Subgerente, Transferência..."
                className="text-xs mt-1"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="check_ativo_modal"
                checked={itemEmEdicao?.ativo !== false}
                onChange={(e) =>
                  setItemEmEdicao((prev) => (prev ? { ...prev, ativo: e.target.checked } : null))
                }
                className="rounded border-slate-300 text-amber-600"
              />
              <label htmlFor="check_ativo_modal" className="text-xs text-slate-700">
                Item ativo para novos cadastros
              </label>
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalAberto(false)}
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
                {salvando ? 'Salvando...' : 'Salvar Registro'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ALERT DIALOG: Confirmação de Exclusão / Inativação */}
      <AlertDialog open={alertaExclusaoAberto} onOpenChange={setAlertaExclusaoAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-slate-900 text-sm font-bold">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              Confirmar Exclusão ou Inativação
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2">
              <p>
                Você solicitou a exclusão de: <strong>{itemParaExcluir?.nome}</strong>.
              </p>
              <p className="bg-amber-50 p-2.5 rounded border border-amber-200 text-amber-900">
                <strong>Regra de Integridade:</strong> Se este item estiver em uso por qualquer
                colaborador, contrato ou histórico de movimentação, o sistema{' '}
                <strong>NÃO realizará a exclusão física</strong>. Ele será automaticamente{' '}
                <strong>inativado</strong> para garantir a imutabilidade do histórico funcional.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={processandoExclusao} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirmarExclusao()
              }}
              disabled={processandoExclusao}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {processandoExclusao ? 'Processando...' : 'Confirmar e Prosseguir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
export default AdminRH
