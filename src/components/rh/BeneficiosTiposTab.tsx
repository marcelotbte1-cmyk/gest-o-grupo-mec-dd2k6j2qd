import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
  Plus,
  Edit2,
  Trash2,
  Search,
  SlidersHorizontal,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { BeneficioTipo, TipoCalculoBeneficio, IncidenciaBeneficio } from '@/types'
import {
  listBeneficiosTipos,
  createBeneficioTipo,
  updateBeneficioTipo,
  deleteBeneficioTipo,
  TIPOS_CALCULO_BENEFICIO,
  TIPOS_INCIDENCIA,
} from '@/services/politicaSalarial'
import { formatarDataBR } from '@/lib/formatters'

export function BeneficiosTiposTab() {
  const { toast } = useToast()
  const [lista, setLista] = useState<BeneficioTipo[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')

  // Modal Novo / Edição
  const [modalAberto, setModalAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [itemEdicao, setItemEdicao] = useState<Partial<BeneficioTipo> | null>(null)

  // Dialog Exclusão
  const [alertaExcluirAberto, setAlertaExcluirAberto] = useState(false)
  const [itemExcluir, setItemExcluir] = useState<BeneficioTipo | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  const carregarDados = async () => {
    try {
      setLoading(true)
      const res = await listBeneficiosTipos(false)
      setLista(res)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar tipos de benefícios',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [])

  const handleAbrirNovo = () => {
    setItemEdicao({
      codigo: '',
      nome: '',
      tipo_calculo: 'fixo_mensal',
      incidencia: 'por_dentro',
      descricao: '',
      ativo: true,
    })
    setModalAberto(true)
  }

  const handleAbrirEditar = (item: BeneficioTipo) => {
    setItemEdicao({ ...item })
    setModalAberto(true)
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!itemEdicao || !itemEdicao.codigo?.trim() || !itemEdicao.nome?.trim()) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Informe o código identificador e a denominação do benefício/remuneração.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      if (itemEdicao.id) {
        await updateBeneficioTipo(itemEdicao.id, itemEdicao)
        toast({ title: 'Tipo de benefício atualizado com sucesso' })
      } else {
        await createBeneficioTipo({
          codigo: itemEdicao.codigo!,
          nome: itemEdicao.nome!,
          tipo_calculo: (itemEdicao.tipo_calculo as TipoCalculoBeneficio) || 'fixo_mensal',
          incidencia: (itemEdicao.incidencia as IncidenciaBeneficio) || 'por_dentro',
          descricao: itemEdicao.descricao || '',
          ativo: itemEdicao.ativo !== false,
        })
        toast({ title: 'Tipo de benefício cadastrado no catálogo' })
      }
      setModalAberto(false)
      setItemEdicao(null)
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha ao gravar item no banco.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const handleToggleAtivo = async (item: BeneficioTipo) => {
    try {
      const novoAtivo = !item.ativo
      await updateBeneficioTipo(item.id, { ativo: novoAtivo })
      toast({
        title: novoAtivo ? 'Item reativado' : 'Item inativado',
        description: `${item.nome} agora está ${novoAtivo ? 'ativo' : 'inativo'}.`,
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

  const handleConfirmarExclusao = async () => {
    if (!itemExcluir) return
    setExcluindo(true)
    try {
      await deleteBeneficioTipo(itemExcluir.id)
      toast({ title: 'Tipo de benefício removido com sucesso' })
      setAlertaExcluirAberto(false)
      setItemExcluir(null)
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir',
        description: err?.message || 'Falha ao remover item.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  const itensFiltrados = lista.filter((i) => {
    if (!busca.trim()) return true
    const b = busca.toLowerCase()
    return (
      i.codigo?.toLowerCase().includes(b) ||
      i.nome?.toLowerCase().includes(b) ||
      i.descricao?.toLowerCase().includes(b)
    )
  })

  const getRotuloCalculo = (tipo: string) => {
    const enc = TIPOS_CALCULO_BENEFICIO.find((c) => c.valor === tipo)
    return enc ? enc.rotulo : tipo
  }

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-amber-600" />
              Catálogo de Tipos de Benefício e Remuneração
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Definição de regras de cálculo (Fixo mensal, % do faturamento/metas, por dia
              trabalhado, por loja gerenciada) e enquadramento tributário ("por dentro" em folha /
              "por fora" não salarial).
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar código ou nome..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="pl-8 text-xs h-8 bg-white"
              />
            </div>
            <Button
              size="sm"
              onClick={handleAbrirNovo}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Novo Tipo
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-semibold">
                <tr>
                  <th className="p-3">Código</th>
                  <th className="p-3">Denominação</th>
                  <th className="p-3">Tipo de Cálculo</th>
                  <th className="p-3">Incidência</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Cadastrado em</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Carregando catálogo de benefícios...
                    </td>
                  </tr>
                ) : itensFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Nenhum tipo de benefício encontrado no catálogo. Clique em "Novo Tipo" para
                      cadastrar.
                    </td>
                  </tr>
                ) : (
                  itensFiltrados.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 font-mono font-semibold text-slate-800">{item.codigo}</td>
                      <td className="p-3">
                        <div className="font-medium text-slate-900">{item.nome}</div>
                        {item.descricao && (
                          <div className="text-[11px] text-slate-500 line-clamp-1">
                            {item.descricao}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-slate-700">{getRotuloCalculo(item.tipo_calculo)}</td>
                      <td className="p-3">
                        {/* Padrão do projeto: texto linear simples, sem balões coloridos */}
                        <span
                          className={
                            item.incidencia === 'por_dentro'
                              ? 'text-blue-700 font-medium'
                              : 'text-emerald-700 font-medium'
                          }
                        >
                          {item.incidencia === 'por_dentro'
                            ? 'Por dentro (Folha/INSS/FGTS)'
                            : 'Por fora (Não salarial/Bônus)'}
                        </span>
                      </td>
                      <td className="p-3">
                        {/* Texto linear simples sem balão */}
                        <span
                          className={
                            item.ativo !== false ? 'text-slate-800 font-medium' : 'text-slate-400'
                          }
                        >
                          {item.ativo !== false ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="p-3 text-right font-mono text-slate-500 text-[11px]">
                        {item.created ? formatarDataBR(item.created) : '-'}
                      </td>
                      <td className="p-3 text-right space-x-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleToggleAtivo(item)}
                          className={`h-7 w-7 ${item.ativo !== false ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                          title={item.ativo !== false ? 'Inativar item' : 'Reativar item'}
                        >
                          {item.ativo !== false ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleAbrirEditar(item)}
                          className="h-7 w-7 text-slate-500 hover:text-slate-900"
                          title="Editar"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setItemExcluir(item)
                            setAlertaExcluirAberto(true)
                          }}
                          className="h-7 w-7 text-slate-400 hover:text-red-600"
                          title="Excluir"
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

      {/* MODAL CRIAR / EDITAR */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <SlidersHorizontal className="w-4 h-4 text-amber-600" />
              {itemEdicao?.id
                ? 'Editar Tipo de Benefício / Remuneração'
                : 'Novo Tipo de Benefício / Remuneração'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Configure as regras cadastrais do catálogo para que o RH vincule às políticas por
              loja.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvar} className="space-y-3.5 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700">Código *</Label>
                <Input
                  required
                  placeholder="Ex: VR, CESTA, PE"
                  value={itemEdicao?.codigo || ''}
                  onChange={(e) =>
                    setItemEdicao((prev) => (prev ? { ...prev, codigo: e.target.value } : null))
                  }
                  className="text-xs mt-1 uppercase font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Denominação do Item *
                </Label>
                <Input
                  required
                  placeholder="Ex: Vale Refeição, Bônus Ponto de Equilíbrio..."
                  value={itemEdicao?.nome || ''}
                  onChange={(e) =>
                    setItemEdicao((prev) => (prev ? { ...prev, nome: e.target.value } : null))
                  }
                  className="text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700">Tipo de Cálculo *</Label>
                <select
                  required
                  value={itemEdicao?.tipo_calculo || 'fixo_mensal'}
                  onChange={(e) =>
                    setItemEdicao((prev) =>
                      prev
                        ? { ...prev, tipo_calculo: e.target.value as TipoCalculoBeneficio }
                        : null,
                    )
                  }
                  className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                >
                  {TIPOS_CALCULO_BENEFICIO.map((tc) => (
                    <option key={tc.valor} value={tc.valor}>
                      {tc.rotulo}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Incidência Tributária *
                </Label>
                <select
                  required
                  value={itemEdicao?.incidencia || 'por_dentro'}
                  onChange={(e) =>
                    setItemEdicao((prev) =>
                      prev ? { ...prev, incidencia: e.target.value as IncidenciaBeneficio } : null,
                    )
                  }
                  className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                >
                  {TIPOS_INCIDENCIA.map((ti) => (
                    <option key={ti.valor} value={ti.valor}>
                      {ti.rotulo}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Notas de Aplicação
              </Label>
              <Textarea
                rows={2}
                placeholder="Ex: VR obrigatório para escala de shopping com carga diária superior a 6h..."
                value={itemEdicao?.descricao || ''}
                onChange={(e) =>
                  setItemEdicao((prev) => (prev ? { ...prev, descricao: e.target.value } : null))
                }
                className="text-xs mt-1"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="benef_ativo"
                checked={itemEdicao?.ativo !== false}
                onChange={(e) =>
                  setItemEdicao((prev) => (prev ? { ...prev, ativo: e.target.checked } : null))
                }
                className="rounded border-slate-300 text-amber-600"
              />
              <label htmlFor="benef_ativo" className="text-xs text-slate-700 cursor-pointer">
                Item ativo e disponível para seleção nas políticas por loja
              </label>
            </div>

            <div className="bg-amber-50/60 p-2.5 rounded border border-amber-200 text-slate-700 text-[11px] flex items-start gap-2">
              <HelpCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Regra:</strong> Os valores numéricos ou percentuais específicos por
                loja/perfil serão configurados na aba "Parâmetros por Loja + Perfil".
              </span>
            </div>

            <DialogFooter className="pt-2">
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
                {salvando ? 'Gravando...' : 'Salvar no Catálogo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO */}
      <AlertDialog open={alertaExcluirAberto} onOpenChange={setAlertaExcluirAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900 text-sm font-bold">
              Confirmar Exclusão de Item do Catálogo
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Deseja realmente excluir o tipo de benefício{' '}
              <strong>
                {itemExcluir?.codigo} - {itemExcluir?.nome}
              </strong>
              ? Esta ação será auditada na trilha de auditoria do RH.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindo} className="text-xs">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirmarExclusao()
              }}
              disabled={excluindo}
              className="bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              {excluindo ? 'Excluindo...' : 'Confirmar Exclusão'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
export default BeneficiosTiposTab
