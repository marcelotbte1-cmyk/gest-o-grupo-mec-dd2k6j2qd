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
  Building,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { Sindicato } from '@/types'
import {
  listSindicatos,
  createSindicato,
  updateSindicato,
  deleteSindicato,
} from '@/services/politicaSalarial'
import { formatarDataBR } from '@/lib/formatters'

export function SindicatosTab() {
  const { toast } = useToast()
  const [lista, setLista] = useState<Sindicato[]>([])
  const [loading, setLoading] = useState(true)
  const [busca, setBusca] = useState('')

  // Modal Novo / Edição
  const [modalAberto, setModalAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [itemEdicao, setItemEdicao] = useState<Partial<Sindicato> | null>(null)

  // Dialog Exclusão
  const [alertaExcluirAberto, setAlertaExcluirAberto] = useState(false)
  const [itemExcluir, setItemExcluir] = useState<Sindicato | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  const carregarDados = async () => {
    try {
      setLoading(true)
      const res = await listSindicatos(false)
      setLista(res)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar sindicatos',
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
      nome: '',
      cnpj: '',
      segmento: '',
      cidade_base: 'Taubaté/SP',
      data_base: 'Setembro',
      vigencia_inicio: '',
      vigencia_fim: '',
      piso_salarial_6h: 0,
      piso_salarial_8h: 0,
      cesta_basica_valor: 0,
      cesta_basica_regras: '',
      vr_diario_obrigatorio: false,
      vr_valor_diario: 0,
      vr_diferenciado_dom_fer: false,
      vr_valor_dom_fer: 0,
      clausulas_adicionais: '',
      ativo: true,
    })
    setModalAberto(true)
  }

  const handleAbrirEditar = (item: Sindicato) => {
    setItemEdicao({ ...item })
    setModalAberto(true)
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!itemEdicao || !itemEdicao.nome?.trim()) {
      toast({
        title: 'Razão social obrigatória',
        description: 'Informe a denominação da entidade sindical.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      const payload: Omit<Sindicato, 'id' | 'created' | 'updated'> = {
        nome: itemEdicao.nome!.trim(),
        cnpj: itemEdicao.cnpj?.trim() || '',
        segmento: itemEdicao.segmento?.trim() || '',
        cidade_base: itemEdicao.cidade_base?.trim() || '',
        data_base: itemEdicao.data_base?.trim() || '',
        vigencia_inicio: itemEdicao.vigencia_inicio || undefined,
        vigencia_fim: itemEdicao.vigencia_fim || undefined,
        piso_salarial_6h: Number(itemEdicao.piso_salarial_6h) || 0,
        piso_salarial_8h: Number(itemEdicao.piso_salarial_8h) || 0,
        cesta_basica_valor: Number(itemEdicao.cesta_basica_valor) || 0,
        cesta_basica_regras: itemEdicao.cesta_basica_regras || '',
        vr_diario_obrigatorio: Boolean(itemEdicao.vr_diario_obrigatorio),
        vr_valor_diario: Number(itemEdicao.vr_valor_diario) || 0,
        vr_diferenciado_dom_fer: Boolean(itemEdicao.vr_diferenciado_dom_fer),
        vr_valor_dom_fer: Number(itemEdicao.vr_valor_dom_fer) || 0,
        clausulas_adicionais: itemEdicao.clausulas_adicionais || '',
        ativo: itemEdicao.ativo !== false,
      }

      if (itemEdicao.id) {
        await updateSindicato(itemEdicao.id, payload)
        toast({ title: 'Sindicato e cláusulas atualizados com sucesso' })
      } else {
        await createSindicato(payload)
        toast({ title: 'Entidade sindical cadastrada com sucesso' })
      }
      setModalAberto(false)
      setItemEdicao(null)
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar sindicato',
        description: err?.message || 'Falha ao gravar registro.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const handleToggleAtivo = async (item: Sindicato) => {
    try {
      const novoAtivo = !item.ativo
      await updateSindicato(item.id, { ativo: novoAtivo })
      toast({
        title: novoAtivo ? 'Sindicato reativado' : 'Sindicato inativado',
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
      await deleteSindicato(itemExcluir.id)
      toast({ title: 'Sindicato excluído com sucesso' })
      setAlertaExcluirAberto(false)
      setItemExcluir(null)
      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir sindicato',
        description: err?.message || 'Falha ao remover registro.',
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
      i.nome?.toLowerCase().includes(b) ||
      i.segmento?.toLowerCase().includes(b) ||
      i.cidade_base?.toLowerCase().includes(b) ||
      i.data_base?.toLowerCase().includes(b)
    )
  })

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <Building className="w-4 h-4 text-amber-600" />
              Cadastro de Sindicatos e Cláusulas Coletivas
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Convenções coletivas por segmento com parâmetros normativos: pisos 6h/8h, cesta
              básica, VR diário, VR diferenciado para domingo/feriado (peculiaridade da L01),
              data-base e vigência.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar por nome, segmento ou cidade..."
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
              Novo Sindicato
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-semibold">
                <tr>
                  <th className="p-3">Sindicato / Razão Social</th>
                  <th className="p-3">Segmento / Cidade</th>
                  <th className="p-3 text-right">Pisos (6h / 8h)</th>
                  <th className="p-3">Cesta Básica</th>
                  <th className="p-3">Vale Refeição (VR)</th>
                  <th className="p-3">Data-Base / Vigência</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-500">
                      Carregando sindicatos cadastrados...
                    </td>
                  </tr>
                ) : itensFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-500">
                      Nenhum sindicato cadastrado. Clique no botão "Novo Sindicato" para preencher
                      as cláusulas da convenção coletiva.
                    </td>
                  </tr>
                ) : (
                  itensFiltrados.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{item.nome}</div>
                        {item.cnpj && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            CNPJ: {item.cnpj}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="text-slate-800 font-medium">{item.segmento || 'Geral'}</div>
                        <div className="text-[11px] text-slate-500">{item.cidade_base || '-'}</div>
                      </td>
                      <td className="p-3 text-right font-mono">
                        <div className="text-slate-900">
                          8h: R${' '}
                          {Number(item.piso_salarial_8h || 0).toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                          })}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          6h: R${' '}
                          {Number(item.piso_salarial_6h || 0).toLocaleString('pt-BR', {
                            minimumFractionDigits: 2,
                          })}
                        </div>
                      </td>
                      <td className="p-3">
                        {item.cesta_basica_valor ? (
                          <div>
                            <span className="font-semibold text-slate-800">
                              R${' '}
                              {Number(item.cesta_basica_valor).toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                              })}
                            </span>
                            {item.cesta_basica_regras && (
                              <p className="text-[10px] text-slate-500 line-clamp-1">
                                {item.cesta_basica_regras}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Não prevista</span>
                        )}
                      </td>
                      <td className="p-3">
                        {item.vr_diario_obrigatorio ? (
                          <div className="space-y-0.5">
                            <div className="font-medium text-slate-800">
                              R${' '}
                              {Number(item.vr_valor_diario || 0).toLocaleString('pt-BR', {
                                minimumFractionDigits: 2,
                              })}{' '}
                              / dia
                            </div>
                            {item.vr_diferenciado_dom_fer && (
                              <div className="text-[10px] text-amber-800 font-medium">
                                Dom/Fer: R${' '}
                                {Number(item.vr_valor_dom_fer || 0).toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                })}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Não obrigatório</span>
                        )}
                      </td>
                      <td className="p-3 text-[11px] text-slate-600">
                        <div>
                          Data-base:{' '}
                          <strong className="text-slate-800">{item.data_base || 'Não def.'}</strong>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {item.vigencia_inicio ? formatarDataBR(item.vigencia_inicio) : '-'} até{' '}
                          {item.vigencia_fim ? formatarDataBR(item.vigencia_fim) : 'indeterminado'}
                        </div>
                      </td>
                      <td className="p-3">
                        {/* Padrão do projeto: texto linear simples sem balão */}
                        <span
                          className={
                            item.ativo !== false ? 'text-slate-800 font-medium' : 'text-slate-400'
                          }
                        >
                          {item.ativo !== false ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleToggleAtivo(item)}
                          className={`h-7 w-7 ${item.ativo !== false ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                          title={item.ativo !== false ? 'Inativar sindicato' : 'Reativar sindicato'}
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

      {/* MODAL CRIAR / EDITAR SINDICATO */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <Building className="w-4 h-4 text-amber-600" />
              {itemEdicao?.id
                ? 'Editar Cadastro de Sindicato e Cláusulas'
                : 'Novo Sindicato e Cláusulas Coletivas'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Preencha os termos acordados na convenção coletiva do segmento/região.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvar} className="space-y-4 py-2">
            {/* Bloco 1: Identificação */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                1. Identificação do Sindicato
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <Label className="text-xs font-semibold text-slate-700">
                    Razão Social / Nome da Entidade *
                  </Label>
                  <Input
                    required
                    placeholder="Ex: Sincomerciários Taubaté e Região (SecTaubaté)"
                    value={itemEdicao?.nome || ''}
                    onChange={(e) =>
                      setItemEdicao((prev) => (prev ? { ...prev, nome: e.target.value } : null))
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">CNPJ</Label>
                  <Input
                    placeholder="00.000.000/0000-00"
                    value={itemEdicao?.cnpj || ''}
                    onChange={(e) =>
                      setItemEdicao((prev) => (prev ? { ...prev, cnpj: e.target.value } : null))
                    }
                    className="text-xs mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Segmento Econômico</Label>
                  <Input
                    placeholder="Ex: Comércio Varejista, Alimentação e Bebidas..."
                    value={itemEdicao?.segmento || ''}
                    onChange={(e) =>
                      setItemEdicao((prev) => (prev ? { ...prev, segmento: e.target.value } : null))
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Cidade Base</Label>
                  <Input
                    placeholder="Ex: Taubaté/SP, Pindamonhangaba/SP"
                    value={itemEdicao?.cidade_base || ''}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, cidade_base: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Bloco 2: Pisos Salariais e Vigência */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                2. Pisos Salariais e Vigência Coletiva
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Piso 6 Horas (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={itemEdicao?.piso_salarial_6h ?? ''}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, piso_salarial_6h: Number(e.target.value) } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Piso 8 Horas (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={itemEdicao?.piso_salarial_8h ?? ''}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, piso_salarial_8h: Number(e.target.value) } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Data-Base Coletiva</Label>
                  <Input
                    placeholder="Ex: 1º de Setembro"
                    value={itemEdicao?.data_base || ''}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, data_base: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Início Vigência CCT
                  </Label>
                  <Input
                    type="date"
                    value={
                      itemEdicao?.vigencia_inicio ? itemEdicao.vigencia_inicio.slice(0, 10) : ''
                    }
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, vigencia_inicio: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Bloco 3: Benefícios Obrigatórios (Cesta Básica e VR) */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                3. Cláusulas de Cesta Básica e Vale Refeição (VR)
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Valor Cesta Básica (R$)
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={itemEdicao?.cesta_basica_valor ?? ''}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, cesta_basica_valor: Number(e.target.value) } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Ex: sindicato da Loja 06 com cesta básica compulsória.
                  </p>
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Regras / Condições da Cesta
                  </Label>
                  <Input
                    placeholder="Ex: Não ter mais de 1 falta injustificada no mês..."
                    value={itemEdicao?.cesta_basica_regras || ''}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, cesta_basica_regras: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="vr_obrigatorio"
                    checked={Boolean(itemEdicao?.vr_diario_obrigatorio)}
                    onChange={(e) =>
                      setItemEdicao((prev) =>
                        prev ? { ...prev, vr_diario_obrigatorio: e.target.checked } : null,
                      )
                    }
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <label
                    htmlFor="vr_obrigatorio"
                    className="text-xs font-medium text-slate-800 cursor-pointer"
                  >
                    VR Diário Obrigatório pelo sindicato
                  </label>
                </div>

                {itemEdicao?.vr_diario_obrigatorio && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-6 pt-1">
                    <div>
                      <Label className="text-xs font-semibold text-slate-700">
                        Valor Diário Normal (R$)
                      </Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Ex: 25.00"
                        value={itemEdicao?.vr_valor_diario ?? ''}
                        onChange={(e) =>
                          setItemEdicao((prev) =>
                            prev ? { ...prev, vr_valor_diario: Number(e.target.value) } : null,
                          )
                        }
                        className="text-xs mt-1 font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="checkbox"
                          id="vr_dom_fer"
                          checked={Boolean(itemEdicao?.vr_diferenciado_dom_fer)}
                          onChange={(e) =>
                            setItemEdicao((prev) =>
                              prev ? { ...prev, vr_diferenciado_dom_fer: e.target.checked } : null,
                            )
                          }
                          className="rounded border-slate-300 text-amber-600"
                        />
                        <label
                          htmlFor="vr_dom_fer"
                          className="text-xs text-slate-700 cursor-pointer"
                        >
                          VR diferenciado em Domingos e Feriados (ex: L01)
                        </label>
                      </div>
                      {itemEdicao?.vr_diferenciado_dom_fer && (
                        <div>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Valor dom/fer R$ Ex: 35.00"
                            value={itemEdicao?.vr_valor_dom_fer ?? ''}
                            onChange={(e) =>
                              setItemEdicao((prev) =>
                                prev ? { ...prev, vr_valor_dom_fer: Number(e.target.value) } : null,
                              )
                            }
                            className="text-xs mt-1 font-mono"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bloco 4: Cláusulas Adicionais */}
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Outras Cláusulas Coletivas / Observações
              </Label>
              <Textarea
                rows={2}
                placeholder="Ex: Adicional de quebra de caixa 10%, banco de horas 12 meses, dia do comerciário pago como feriado..."
                value={itemEdicao?.clausulas_adicionais || ''}
                onChange={(e) =>
                  setItemEdicao((prev) =>
                    prev ? { ...prev, clausulas_adicionais: e.target.value } : null,
                  )
                }
                className="text-xs mt-1"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="sindicato_ativo"
                checked={itemEdicao?.ativo !== false}
                onChange={(e) =>
                  setItemEdicao((prev) => (prev ? { ...prev, ativo: e.target.checked } : null))
                }
                className="rounded border-slate-300 text-amber-600"
              />
              <label htmlFor="sindicato_ativo" className="text-xs text-slate-700 cursor-pointer">
                Sindicato ativo para vinculação nas lojas e colaboradores
              </label>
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
                {salvando ? 'Salvando...' : 'Salvar Sindicato'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO */}
      <AlertDialog open={alertaExcluirAberto} onOpenChange={setAlertaExcluirAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900 text-sm font-bold flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-amber-600" />
              Confirmar Exclusão de Sindicato
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Deseja realmente remover o registro sindical de <strong>{itemExcluir?.nome}</strong>?
              As ações são registradas na trilha de auditoria do RH.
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
export default SindicatosTab
