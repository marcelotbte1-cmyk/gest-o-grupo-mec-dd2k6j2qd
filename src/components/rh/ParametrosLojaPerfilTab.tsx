import { useEffect, useState, useMemo } from 'react'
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
  Store,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Percent,
  DollarSign,
  PackageCheck,
  ChevronRight,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  PoliticaLojaPerfil,
  PoliticaBeneficioPadrao,
  Loja,
  Sindicato,
  BeneficioTipo,
  PerfilPoliticaChave,
} from '@/types'
import {
  listPoliticasLojaPerfil,
  createPoliticaLojaPerfil,
  updatePoliticaLojaPerfil,
  deletePoliticaLojaPerfil,
  listBeneficiosPadraoPorPolitica,
  createBeneficioPadrao,
  updateBeneficioPadrao,
  deleteBeneficioPadrao,
  listSindicatos,
  listBeneficiosTipos,
  calcularAdicionalConfianca,
  isLojaBonusPeFixo,
  PERFIS_POLITICA,
  VALOR_BONUS_PE_FIXO,
} from '@/services/politicaSalarial'
import pb from '@/lib/pocketbase/client'
import { formatarDataBR } from '@/lib/formatters'

export function ParametrosLojaPerfilTab() {
  const { toast } = useToast()

  const [politicas, setPoliticas] = useState<PoliticaLojaPerfil[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [sindicatos, setSindicatos] = useState<Sindicato[]>([])
  const [beneficiosTipos, setBeneficiosTipos] = useState<BeneficioTipo[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>('todas')
  const [busca, setBusca] = useState('')

  // Modal Política Loja + Perfil
  const [modalPoliticaAberto, setModalPoliticaAberto] = useState(false)
  const [salvandoPolitica, setSalvandoPolitica] = useState(false)
  const [politicaEdicao, setPoliticaEdicao] = useState<Partial<PoliticaLojaPerfil> | null>(null)

  // Modal Benefícios da Política
  const [modalBeneficiosAberto, setModalBeneficiosAberto] = useState(false)
  const [politicaSelecionada, setPoliticaSelecionada] = useState<PoliticaLojaPerfil | null>(null)
  const [beneficiosDaPolitica, setBeneficiosDaPolitica] = useState<PoliticaBeneficioPadrao[]>([])
  const [loadingBeneficios, setLoadingBeneficios] = useState(false)

  // Sub-modal adicionar benefício padrão à política
  const [modalNovoBeneficioAberto, setModalNovoBeneficioAberto] = useState(false)
  const [novoBeneficioData, setNovoBeneficioData] = useState<Partial<PoliticaBeneficioPadrao>>({
    beneficio_tipo_id: '',
    valor_padrao: 0,
    percentual_padrao: 0,
    regra_customizada: '',
    a_negociar: false,
    valor_negociado: '',
    ativo: true,
  })
  const [salvandoBeneficio, setSalvandoBeneficio] = useState(false)

  // Confirmação Exclusão Política
  const [alertaExcluirAberto, setAlertaExcluirAberto] = useState(false)
  const [politicaExcluir, setPoliticaExcluir] = useState<PoliticaLojaPerfil | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  const carregarDadosIniciais = async () => {
    try {
      setLoading(true)
      const [pols, ljList, sindList, benfList] = await Promise.all([
        listPoliticasLojaPerfil(),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
        listSindicatos(true),
        listBeneficiosTipos(true),
      ])
      setPoliticas(pols)
      setLojas(ljList)
      setSindicatos(sindList)
      setBeneficiosTipos(benfList)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar parâmetros de política',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDadosIniciais()
  }, [])

  // Recarregar apenas políticas
  const recarregarPoliticas = async () => {
    try {
      const pols = await listPoliticasLojaPerfil(
        lojaSelecionadaId !== 'todas' ? lojaSelecionadaId : undefined,
      )
      setPoliticas(pols)
    } catch (err: any) {
      console.warn('Erro ao atualizar políticas:', err)
    }
  }

  // Filtragem
  const politicasFiltradas = useMemo(() => {
    return politicas.filter((p) => {
      if (lojaSelecionadaId !== 'todas' && p.loja_id !== lojaSelecionadaId) {
        return false
      }
      if (!busca.trim()) return true
      const b = busca.toLowerCase()
      const lojaNome = p.expand?.loja_id
        ? `${p.expand.loja_id.codigo} ${p.expand.loja_id.nome}`.toLowerCase()
        : ''
      const sindNome = p.expand?.sindicato_id?.nome?.toLowerCase() || ''
      return (
        p.perfil_nome.toLowerCase().includes(b) ||
        lojaNome.includes(b) ||
        sindNome.includes(b) ||
        (p.observacoes_negociar && p.observacoes_negociar.toLowerCase().includes(b))
      )
    })
  }, [politicas, lojaSelecionadaId, busca])

  // Abrir criação de Política
  const handleAbrirNovaPolitica = () => {
    const lojaInicial = lojas.find((l) => l.id === lojaSelecionadaId) || lojas[0]
    const lojaCodigo = lojaInicial?.codigo || ''
    const temBonusPeFixo = isLojaBonusPeFixo(lojaCodigo)

    setPoliticaEdicao({
      loja_id: lojaInicial?.id || '',
      perfil_chave: 'funcionario',
      perfil_nome: 'Funcionário / Atendente / Vendedor',
      sindicato_id: sindicatos[0]?.id || '',
      piso_6h: 0,
      piso_8h: 0,
      percentual_cargo_confianca: 0,
      vt_ativo: true,
      vt_regra: 'Dias trabalhados (desconto legal 6%)',
      bonus_pe_fixo: temBonusPeFixo ? VALOR_BONUS_PE_FIXO : 0,
      bonus_pe_regra: temBonusPeFixo
        ? 'Bônus PE Fixo R$ 100,00 (Regra específica L04/L09/L10)'
        : '95% da Meta 1 de Faturamento',
      vigencia_inicio: new Date().toISOString().slice(0, 10),
      vigencia_fim: '',
      observacoes_negociar: '',
      itens_negociar: {},
      ativo: true,
    })
    setModalPoliticaAberto(true)
  }

  // Abrir edição de Política
  const handleAbrirEditarPolitica = (item: PoliticaLojaPerfil) => {
    setPoliticaEdicao({ ...item })
    setModalPoliticaAberto(true)
  }

  // Salvar Política
  const handleSalvarPolitica = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!politicaEdicao || !politicaEdicao.loja_id || !politicaEdicao.perfil_chave) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Selecione a Loja e o Perfil da política salarial.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoPolitica(true)
    try {
      const perfilConfig = PERFIS_POLITICA.find((p) => p.chave === politicaEdicao.perfil_chave)
      const nomePerfil = perfilConfig ? perfilConfig.nome : politicaEdicao.perfil_nome || 'Perfil'

      // Verificar regra de loja para bônus PE
      const lojaAlvo = lojas.find((l) => l.id === politicaEdicao.loja_id)
      const ehLojaPeFixo = isLojaBonusPeFixo(lojaAlvo?.codigo)
      const valorBonusPe = ehLojaPeFixo
        ? VALOR_BONUS_PE_FIXO
        : Number(politicaEdicao.bonus_pe_fixo) || 0

      const payload: Omit<PoliticaLojaPerfil, 'id' | 'created' | 'updated'> = {
        loja_id: politicaEdicao.loja_id,
        perfil_chave: politicaEdicao.perfil_chave as PerfilPoliticaChave,
        perfil_nome: nomePerfil,
        sindicato_id: politicaEdicao.sindicato_id || undefined,
        piso_6h: Number(politicaEdicao.piso_6h) || 0,
        piso_8h: Number(politicaEdicao.piso_8h) || 0,
        // Cargo de confiança: usuário definiu padrão 40% calculado pelo sistema
        percentual_cargo_confianca:
          politicaEdicao.perfil_chave === 'gerente'
            ? politicaEdicao.percentual_cargo_confianca !== undefined
              ? Number(politicaEdicao.percentual_cargo_confianca)
              : 40
            : Number(politicaEdicao.percentual_cargo_confianca || 0),
        vt_ativo: Boolean(politicaEdicao.vt_ativo),
        vt_regra: politicaEdicao.vt_regra || 'Dias trabalhados (desconto legal 6%)',
        bonus_pe_fixo: valorBonusPe,
        bonus_pe_regra: ehLojaPeFixo
          ? 'Bônus PE Fixo R$ 100,00 (Regra específica L04/L09/L10)'
          : politicaEdicao.bonus_pe_regra || '95% da Meta 1 de Faturamento',
        vigencia_inicio: politicaEdicao.vigencia_inicio || new Date().toISOString().slice(0, 10),
        vigencia_fim: politicaEdicao.vigencia_fim || undefined,
        observacoes_negociar: politicaEdicao.observacoes_negociar || '',
        itens_negociar: politicaEdicao.itens_negociar || {},
        ativo: politicaEdicao.ativo !== false,
      }

      if (politicaEdicao.id) {
        await updatePoliticaLojaPerfil(politicaEdicao.id, payload)
        toast({ title: 'Parâmetros de política atualizados com sucesso' })
      } else {
        await createPoliticaLojaPerfil(payload)
        toast({ title: 'Política cadastrada para a loja e perfil' })
      }

      setModalPoliticaAberto(false)
      setPoliticaEdicao(null)
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar política',
        description: err?.message || 'Falha ao gravar parâmetros.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoPolitica(false)
    }
  }

  // Alterar ativo de política
  const handleToggleAtivoPolitica = async (item: PoliticaLojaPerfil) => {
    try {
      const novoAtivo = !item.ativo
      await updatePoliticaLojaPerfil(item.id, { ativo: novoAtivo })
      toast({
        title: novoAtivo ? 'Política reativada' : 'Política inativada',
      })
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar status',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Excluir Política
  const handleConfirmarExclusao = async () => {
    if (!politicaExcluir) return
    setExcluindo(true)
    try {
      await deletePoliticaLojaPerfil(politicaExcluir.id)
      toast({ title: 'Política salarial removida com sucesso' })
      setAlertaExcluirAberto(false)
      setPoliticaExcluir(null)
      await recarregarPoliticas()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir política',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  // Gerenciar Benefícios Padrão da Política Selecionada
  const handleAbrirBeneficios = async (item: PoliticaLojaPerfil) => {
    setPoliticaSelecionada(item)
    setModalBeneficiosAberto(true)
    setLoadingBeneficios(true)
    try {
      const bens = await listBeneficiosPadraoPorPolitica(item.id)
      setBeneficiosDaPolitica(bens)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar benefícios padrão',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setLoadingBeneficios(false)
    }
  }

  const handleSalvarBeneficioPadrao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!politicaSelecionada || !novoBeneficioData.beneficio_tipo_id) {
      toast({
        title: 'Selecione o benefício',
        description: 'Escolha um item do catálogo para vincular.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoBeneficio(true)
    try {
      const payload: Omit<PoliticaBeneficioPadrao, 'id' | 'created' | 'updated'> = {
        politica_id: politicaSelecionada.id,
        beneficio_tipo_id: novoBeneficioData.beneficio_tipo_id,
        valor_padrao: Number(novoBeneficioData.valor_padrao) || 0,
        percentual_padrao: Number(novoBeneficioData.percentual_padrao) || 0,
        regra_customizada: novoBeneficioData.regra_customizada || '',
        a_negociar: Boolean(novoBeneficioData.a_negociar),
        valor_negociado: novoBeneficioData.valor_negociado || '',
        ativo: novoBeneficioData.ativo !== false,
      }

      await createBeneficioPadrao(payload)
      toast({ title: 'Benefício vinculado à política com sucesso' })
      setModalNovoBeneficioAberto(false)
      // Recarregar
      const bens = await listBeneficiosPadraoPorPolitica(politicaSelecionada.id)
      setBeneficiosDaPolitica(bens)
    } catch (err: any) {
      toast({
        title: 'Erro ao vincular benefício',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSalvandoBeneficio(false)
    }
  }

  const handleExcluirBeneficioPadrao = async (id: string) => {
    try {
      await deleteBeneficioPadrao(id)
      toast({ title: 'Benefício removido da política' })
      if (politicaSelecionada) {
        const bens = await listBeneficiosPadraoPorPolitica(politicaSelecionada.id)
        setBeneficiosDaPolitica(bens)
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao remover benefício',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Cálculos dinâmicos em tempo de edição
  const calculoConfiancaEdicao = useMemo(() => {
    if (!politicaEdicao) return { adicional: 0, totalComAdicional: 0 }
    const pisoBase = Number(politicaEdicao.piso_8h) || Number(politicaEdicao.piso_6h) || 0
    const perc = Number(politicaEdicao.percentual_cargo_confianca) || 0
    return calcularAdicionalConfianca(pisoBase, perc)
  }, [politicaEdicao?.piso_8h, politicaEdicao?.piso_6h, politicaEdicao?.percentual_cargo_confianca])

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="p-4 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
              <Store className="w-4 h-4 text-amber-600" />
              Parâmetros da Política por Loja + Perfil
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Configurações parametrizáveis para as Lojas (L01 a L11) e Matriz/Escritório por perfil
              de colaborador. Inclui pisos 6h/8h, % de cargo de confiança calculado automaticamente
              (40% do piso), VT, bônus PE e itens a negociar.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Seletor de Loja */}
            <select
              value={lojaSelecionadaId}
              onChange={(e) => setLojaSelecionadaId(e.target.value)}
              className="text-xs h-8 rounded border border-slate-300 bg-white px-2 text-slate-800 font-medium focus:outline-none focus:border-amber-500"
            >
              <option value="todas">Todas as Lojas (L01–L11 + Matriz)</option>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} - {l.nome}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-56">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Buscar perfil..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                className="pl-8 text-xs h-8 bg-white"
              />
            </div>

            <Button
              size="sm"
              onClick={handleAbrirNovaPolitica}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Nova Política
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-semibold">
                <tr>
                  <th className="p-3">Loja / Unidade</th>
                  <th className="p-3">Perfil Funcional</th>
                  <th className="p-3">Sindicato</th>
                  <th className="p-3 text-right">Pisos (6h / 8h)</th>
                  <th className="p-3 text-right">Cargo de Confiança</th>
                  <th className="p-3">Vale Transporte</th>
                  <th className="p-3">Bônus PE (Meta 1)</th>
                  <th className="p-3">Itens a Negociar</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-center text-slate-500">
                      Carregando parâmetros salariais...
                    </td>
                  </tr>
                ) : politicasFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-center text-slate-500">
                      Nenhuma configuração encontrada para este filtro. Clique em "Nova Política"
                      para parametrizar uma loja e perfil.
                    </td>
                  </tr>
                ) : (
                  politicasFiltradas.map((item) => {
                    const loja = item.expand?.loja_id
                    const sindicato = item.expand?.sindicato_id
                    const confiancaCalc = calcularAdicionalConfianca(
                      item.piso_8h || item.piso_6h || 0,
                      item.percentual_cargo_confianca || 0,
                    )
                    const ehGerente = item.perfil_chave === 'gerente'
                    const ehPeFixo = isLojaBonusPeFixo(loja?.codigo)

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3">
                          <div className="font-semibold text-slate-900">
                            {loja?.codigo || 'Loja'}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 truncate max-w-[140px]"
                            title={loja?.nome}
                          >
                            {loja?.nome || '-'}
                          </div>
                        </td>

                        <td className="p-3">
                          <div className="font-medium text-slate-900">{item.perfil_nome}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            Vigência: {formatarDataBR(item.vigencia_inicio)}
                          </div>
                        </td>

                        <td className="p-3 text-slate-700">
                          {sindicato ? (
                            <span title={sindicato.nome} className="truncate max-w-[130px] block">
                              {sindicato.nome}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Não vinculado</span>
                          )}
                        </td>

                        <td className="p-3 text-right font-mono">
                          <div className="text-slate-900">
                            8h: R${' '}
                            {Number(item.piso_8h || 0).toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            6h: R${' '}
                            {Number(item.piso_6h || 0).toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                        </td>

                        <td className="p-3 text-right font-mono">
                          {item.percentual_cargo_confianca &&
                          item.percentual_cargo_confianca > 0 ? (
                            <div>
                              <div className="font-semibold text-amber-800">
                                {item.percentual_cargo_confianca}% (+ R${' '}
                                {confiancaCalc.adicional.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                })}
                                )
                              </div>
                              <div className="text-[10px] text-slate-500">
                                Total: R${' '}
                                {confiancaCalc.totalComAdicional.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                })}
                              </div>
                            </div>
                          ) : ehGerente ? (
                            <span className="text-amber-700 font-medium">40% a calcular</span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        <td className="p-3">
                          {item.vt_ativo ? (
                            <div>
                              <span className="text-slate-800 font-medium">Ativo</span>
                              <div className="text-[10px] text-slate-500 line-clamp-1">
                                {item.vt_regra || 'Dias trabalhados'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Não optante</span>
                          )}
                        </td>

                        <td className="p-3">
                          {ehPeFixo || (item.bonus_pe_fixo && item.bonus_pe_fixo > 0) ? (
                            <div>
                              <span className="font-semibold text-emerald-800 font-mono">
                                FIXO R${' '}
                                {Number(item.bonus_pe_fixo || VALOR_BONUS_PE_FIXO).toLocaleString(
                                  'pt-BR',
                                  { minimumFractionDigits: 2 },
                                )}
                              </span>
                              <div className="text-[10px] text-slate-500">Regra L04/L09/L10</div>
                            </div>
                          ) : (
                            <div>
                              <span className="text-slate-800">95% Meta 1</span>
                              <div className="text-[10px] text-slate-500">% faturamento</div>
                            </div>
                          )}
                        </td>

                        <td className="p-3 max-w-[140px]">
                          {item.observacoes_negociar ? (
                            <div
                              className="text-slate-700 line-clamp-2 text-[11px]"
                              title={item.observacoes_negociar}
                            >
                              {item.observacoes_negociar}
                            </div>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">
                              Nenhum item em aberto
                            </span>
                          )}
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

                        <td className="p-3 text-right space-x-1 shrink-0">
                          {/* Botão para gerenciar benefícios padrão desta política */}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleAbrirBeneficios(item)}
                            className="h-7 text-[11px] px-2 text-slate-700 border-slate-300 hover:bg-slate-100"
                            title="Ver e adicionar benefícios padrão"
                          >
                            <PackageCheck className="w-3.5 h-3.5 mr-1 text-amber-600" />
                            Benefícios
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleToggleAtivoPolitica(item)}
                            className={`h-7 w-7 ${item.ativo !== false ? 'text-amber-600 hover:text-amber-700' : 'text-emerald-600 hover:text-emerald-700'}`}
                            title={item.ativo !== false ? 'Inativar política' : 'Reativar política'}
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
                            onClick={() => handleAbrirEditarPolitica(item)}
                            className="h-7 w-7 text-slate-500 hover:text-slate-900"
                            title="Editar parâmetros"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setPoliticaExcluir(item)
                              setAlertaExcluirAberto(true)
                            }}
                            className="h-7 w-7 text-slate-400 hover:text-red-600"
                            title="Excluir"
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
        </CardContent>
      </Card>

      {/* MODAL CRIAR / EDITAR POLÍTICA */}
      <Dialog open={modalPoliticaAberto} onOpenChange={setModalPoliticaAberto}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <Store className="w-4 h-4 text-amber-600" />
              {politicaEdicao?.id
                ? 'Editar Parâmetros por Loja + Perfil'
                : 'Nova Configuração por Loja + Perfil'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Defina os pisos salariais, sindicato aplicável, regras de cargo de confiança e bônus
              da loja.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarPolitica} className="space-y-4 py-2">
            {/* Bloco 1: Loja e Perfil */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                1. Loja e Perfil Funcional
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Loja de Referência *
                  </Label>
                  <select
                    required
                    value={politicaEdicao?.loja_id || ''}
                    onChange={(e) => {
                      const novaLojaId = e.target.value
                      const lojaAlvo = lojas.find((l) => l.id === novaLojaId)
                      const ehPeFixo = isLojaBonusPeFixo(lojaAlvo?.codigo)
                      setPoliticaEdicao((prev) =>
                        prev
                          ? {
                              ...prev,
                              loja_id: novaLojaId,
                              bonus_pe_fixo: ehPeFixo ? VALOR_BONUS_PE_FIXO : prev.bonus_pe_fixo,
                              bonus_pe_regra: ehPeFixo
                                ? 'Bônus PE Fixo R$ 100,00 (Regra específica L04/L09/L10)'
                                : '95% da Meta 1 de Faturamento',
                            }
                          : null,
                      )
                    }}
                    className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                  >
                    <option value="">Selecione uma loja...</option>
                    {lojas.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.codigo} - {l.nome} ({l.cidade})
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500 mt-1">
                    * Matriz/Escritório (RET) funciona como loja de referência para as áreas
                    administrativas.
                  </p>
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Perfil / Função do Quadro *
                  </Label>
                  <select
                    required
                    value={politicaEdicao?.perfil_chave || 'funcionario'}
                    onChange={(e) => {
                      const chave = e.target.value as PerfilPoliticaChave
                      const perfilInfo = PERFIS_POLITICA.find((p) => p.chave === chave)
                      setPoliticaEdicao((prev) =>
                        prev
                          ? {
                              ...prev,
                              perfil_chave: chave,
                              perfil_nome: perfilInfo ? perfilInfo.nome : chave,
                              percentual_cargo_confianca: chave === 'gerente' ? 40 : 0,
                            }
                          : null,
                      )
                    }}
                    className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                  >
                    {PERFIS_POLITICA.map((p) => (
                      <option key={p.chave} value={p.chave}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">Sindicato Aplicável</Label>
                <select
                  value={politicaEdicao?.sindicato_id || ''}
                  onChange={(e) => {
                    const sindId = e.target.value
                    const sind = sindicatos.find((s) => s.id === sindId)
                    setPoliticaEdicao((prev) =>
                      prev
                        ? {
                            ...prev,
                            sindicato_id: sindId,
                            // Sugerir pisos do sindicato caso estejam em branco
                            piso_6h: prev.piso_6h || sind?.piso_salarial_6h || 0,
                            piso_8h: prev.piso_8h || sind?.piso_salarial_8h || 0,
                          }
                        : null,
                    )
                  }}
                  className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
                >
                  <option value="">Selecione o sindicato correspondente...</option>
                  {sindicatos.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome} ({s.segmento || 'Geral'} - {s.cidade_base || 'Base'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Bloco 2: Pisos Salariais e Cargo de Confiança CALCULADO */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                2. Pisos Salariais e Cargo de Confiança
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Piso 6h (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={politicaEdicao?.piso_6h ?? ''}
                    onChange={(e) =>
                      setPoliticaEdicao((prev) =>
                        prev ? { ...prev, piso_6h: Number(e.target.value) } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">Piso 8h (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={politicaEdicao?.piso_8h ?? ''}
                    onChange={(e) =>
                      setPoliticaEdicao((prev) =>
                        prev ? { ...prev, piso_8h: Number(e.target.value) } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    % Cargo de Confiança
                  </Label>
                  <Input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    placeholder="40"
                    value={politicaEdicao?.percentual_cargo_confianca ?? ''}
                    onChange={(e) =>
                      setPoliticaEdicao((prev) =>
                        prev
                          ? { ...prev, percentual_cargo_confianca: Number(e.target.value) }
                          : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Padrão CLT: 40% sobre o piso</p>
                </div>
              </div>

              {/* Box de cálculo automático do cargo de confiança (decisão do usuário: CALCULADO pelo sistema) */}
              {Number(politicaEdicao?.percentual_cargo_confianca || 0) > 0 && (
                <div className="bg-amber-100/70 p-2.5 rounded border border-amber-300 text-xs text-amber-900 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Percent className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Adicional de Confiança Calculado ({politicaEdicao?.percentual_cargo_confianca}
                      % sobre o piso base):
                    </span>
                  </div>
                  <div className="text-right font-mono font-bold">
                    + R${' '}
                    {calculoConfiancaEdicao.adicional.toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                    })}{' '}
                    →{' '}
                    <span className="underline">
                      Total R${' '}
                      {calculoConfiancaEdicao.totalComAdicional.toLocaleString('pt-BR', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Bloco 3: Vale Transporte e Bônus PE */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                3. Vale Transporte e Bônus Ponto de Equilíbrio (PE)
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="vt_ativo_pol"
                      checked={Boolean(politicaEdicao?.vt_ativo)}
                      onChange={(e) =>
                        setPoliticaEdicao((prev) =>
                          prev ? { ...prev, vt_ativo: e.target.checked } : null,
                        )
                      }
                      className="rounded border-slate-300 text-amber-600"
                    />
                    <label
                      htmlFor="vt_ativo_pol"
                      className="text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Elegível a Vale Transporte (VT)
                    </label>
                  </div>
                  {politicaEdicao?.vt_ativo && (
                    <Input
                      placeholder="Regra: sobre dias trabalhados..."
                      value={politicaEdicao?.vt_regra || ''}
                      onChange={(e) =>
                        setPoliticaEdicao((prev) =>
                          prev ? { ...prev, vt_regra: e.target.value } : null,
                        )
                      }
                      className="text-xs"
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-slate-700">
                    Regra de Bônus PE (Meta 1)
                  </Label>
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-emerald-700 shrink-0" />
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Ex: 100.00"
                      value={politicaEdicao?.bonus_pe_fixo ?? ''}
                      onChange={(e) =>
                        setPoliticaEdicao((prev) =>
                          prev ? { ...prev, bonus_pe_fixo: Number(e.target.value) } : null,
                        )
                      }
                      className="text-xs font-mono w-28"
                    />
                    <Input
                      placeholder="Regra: Fixo R$ 100 ou 95% meta 1"
                      value={politicaEdicao?.bonus_pe_regra || ''}
                      onChange={(e) =>
                        setPoliticaEdicao((prev) =>
                          prev ? { ...prev, bonus_pe_regra: e.target.value } : null,
                        )
                      }
                      className="text-xs flex-1"
                    />
                  </div>
                  <p className="text-[10px] text-slate-500">
                    * Lojas 04, 09 e 10 têm Bônus PE FIXO em R$ 100,00 (decisão validada pelo
                    usuário).
                  </p>
                </div>
              </div>
            </div>

            {/* Bloco 4: Itens "A Negociar" e Vigência */}
            <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                4. Itens "A Negociar" (Campos Livres e Editáveis pelo RH) e Vigência
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Início de Vigência *
                  </Label>
                  <Input
                    type="date"
                    required
                    value={
                      politicaEdicao?.vigencia_inicio
                        ? politicaEdicao.vigencia_inicio.slice(0, 10)
                        : ''
                    }
                    onChange={(e) =>
                      setPoliticaEdicao((prev) =>
                        prev ? { ...prev, vigencia_inicio: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">
                    Fim de Vigência (Opcional)
                  </Label>
                  <Input
                    type="date"
                    value={
                      politicaEdicao?.vigencia_fim ? politicaEdicao.vigencia_fim.slice(0, 10) : ''
                    }
                    onChange={(e) =>
                      setPoliticaEdicao((prev) =>
                        prev ? { ...prev, vigencia_fim: e.target.value } : null,
                      )
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Anotações de Itens "A Negociar" / Condições Singulares
                </Label>
                <Textarea
                  rows={2}
                  placeholder="Ex: PJ Comercial a negociar R$ 2.500 fixo + % carteira; bonificação de abertura aos domingos pendente de validação..."
                  value={politicaEdicao?.observacoes_negociar || ''}
                  onChange={(e) =>
                    setPoliticaEdicao((prev) =>
                      prev ? { ...prev, observacoes_negociar: e.target.value } : null,
                    )
                  }
                  className="text-xs mt-1"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  * Itens marcados "a negociar" na planilha não ficam travados: o RH pode editar
                  livremente a qualquer momento.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="pol_ativo"
                  checked={politicaEdicao?.ativo !== false}
                  onChange={(e) =>
                    setPoliticaEdicao((prev) =>
                      prev ? { ...prev, ativo: e.target.checked } : null,
                    )
                  }
                  className="rounded border-slate-300 text-amber-600"
                />
                <label htmlFor="pol_ativo" className="text-xs text-slate-700 cursor-pointer">
                  Política ativa e vigente para este perfil
                </label>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalPoliticaAberto(false)}
                disabled={salvandoPolitica}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoPolitica}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {salvandoPolitica ? 'Salvando...' : 'Salvar Política da Loja'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL GERENCIAR BENEFÍCIOS PADRÃO DA POLÍTICA */}
      <Dialog open={modalBeneficiosAberto} onOpenChange={setModalBeneficiosAberto}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center justify-between text-slate-900">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-amber-600" />
                <span>
                  Benefícios Padrão: {politicaSelecionada?.perfil_nome} —{' '}
                  {politicaSelecionada?.expand?.loja_id?.codigo || 'Loja'}
                </span>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setNovoBeneficioData({
                    beneficio_tipo_id: beneficiosTipos[0]?.id || '',
                    valor_padrao: 0,
                    percentual_padrao: 0,
                    regra_customizada: '',
                    a_negociar: false,
                    valor_negociado: '',
                    ativo: true,
                  })
                  setModalNovoBeneficioAberto(true)
                }}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-7"
              >
                <Plus className="w-3 h-3 mr-1" />
                Vincular Benefício
              </Button>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Valores pré-definidos para este perfil na loja (VR diário, cesta básica, bônus
              faturamento, etc.). O RH poderá preencher valores padrão ou marcar como "a negociar".
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            {loadingBeneficios ? (
              <p className="text-xs text-slate-500 text-center py-4">
                Carregando benefícios vinculados...
              </p>
            ) : beneficiosDaPolitica.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 rounded border border-dashed border-slate-200">
                <p className="text-xs text-slate-600 font-medium">
                  Nenhum benefício vinculado a este perfil.
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Clique em "Vincular Benefício" acima para escolher itens do catálogo (Cesta, VR,
                  Metas, etc.).
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded overflow-hidden">
                {beneficiosDaPolitica.map((ben) => {
                  const tipo = ben.expand?.beneficio_tipo_id
                  return (
                    <div
                      key={ben.id}
                      className="p-3 bg-white hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>
                            {tipo?.codigo} - {tipo?.nome || 'Benefício'}
                          </span>
                          {/* Texto linear simples sem balão */}
                          <span className="text-[11px] text-slate-500">
                            ({tipo?.incidencia === 'por_dentro' ? 'Por dentro' : 'Por fora'})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {ben.a_negociar ? (
                            <span className="text-amber-800 font-medium">
                              A negociar: {ben.valor_negociado || 'Valor pendente'}
                            </span>
                          ) : ben.valor_padrao ? (
                            <span>
                              Valor padrão:{' '}
                              <strong>R$ {Number(ben.valor_padrao).toFixed(2)}</strong>
                            </span>
                          ) : ben.percentual_padrao ? (
                            <span>
                              Percentual padrão: <strong>{ben.percentual_padrao}%</strong>
                            </span>
                          ) : (
                            <span>{ben.regra_customizada || 'Regra conforme convenção'}</span>
                          )}
                        </div>
                      </div>

                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleExcluirBeneficioPadrao(ben.id)}
                        className="h-7 w-7 text-slate-400 hover:text-red-600 shrink-0"
                        title="Desvincular benefício"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setModalBeneficiosAberto(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SUB-MODAL VINCULAR NOVO BENEFÍCIO À POLÍTICA */}
      <Dialog open={modalNovoBeneficioAberto} onOpenChange={setModalNovoBeneficioAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <Plus className="w-4 h-4 text-amber-600" />
              Vincular Benefício à Política
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Escolha o item do catálogo e configure seu valor ou percentual padrão.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvarBeneficioPadrao} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-700">Item do Catálogo *</Label>
              <select
                required
                value={novoBeneficioData.beneficio_tipo_id || ''}
                onChange={(e) =>
                  setNovoBeneficioData((prev) => ({ ...prev, beneficio_tipo_id: e.target.value }))
                }
                className="w-full text-xs h-9 mt-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-slate-800 shadow-sm focus:border-amber-500 focus:outline-none"
              >
                <option value="">Selecione o benefício...</option>
                {beneficiosTipos.map((bt) => (
                  <option key={bt.id} value={bt.id}>
                    {bt.codigo} - {bt.nome} ({bt.tipo_calculo})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="ben_a_negociar"
                checked={Boolean(novoBeneficioData.a_negociar)}
                onChange={(e) =>
                  setNovoBeneficioData((prev) => ({ ...prev, a_negociar: e.target.checked }))
                }
                className="rounded border-slate-300 text-amber-600"
              />
              <label
                htmlFor="ben_a_negociar"
                className="text-xs font-medium text-slate-800 cursor-pointer"
              >
                Item "A Negociar" (valor em aberto a ser ajustado pelo RH)
              </label>
            </div>

            {novoBeneficioData.a_negociar ? (
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Texto / Proposta a Negociar
                </Label>
                <Input
                  placeholder="Ex: A negociar com a diretoria (est. R$ 500,00)"
                  value={novoBeneficioData.valor_negociado || ''}
                  onChange={(e) =>
                    setNovoBeneficioData((prev) => ({ ...prev, valor_negociado: e.target.value }))
                  }
                  className="text-xs mt-1"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Valor Padrão (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={novoBeneficioData.valor_padrao ?? ''}
                    onChange={(e) =>
                      setNovoBeneficioData((prev) => ({
                        ...prev,
                        valor_padrao: Number(e.target.value),
                      }))
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold text-slate-700">Ou Percentual (%)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={novoBeneficioData.percentual_padrao ?? ''}
                    onChange={(e) =>
                      setNovoBeneficioData((prev) => ({
                        ...prev,
                        percentual_padrao: Number(e.target.value),
                      }))
                    }
                    className="text-xs mt-1 font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Regra Customizada / Observações
              </Label>
              <Textarea
                rows={2}
                placeholder="Ex: Pago quinzenalmente no dia 20..."
                value={novoBeneficioData.regra_customizada || ''}
                onChange={(e) =>
                  setNovoBeneficioData((prev) => ({ ...prev, regra_customizada: e.target.value }))
                }
                className="text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalNovoBeneficioAberto(false)}
                disabled={salvandoBeneficio}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoBeneficio}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {salvandoBeneficio ? 'Vinculando...' : 'Confirmar Vínculo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO DE POLÍTICA */}
      <AlertDialog open={alertaExcluirAberto} onOpenChange={setAlertaExcluirAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-slate-900 text-sm font-bold">
              Confirmar Exclusão de Parâmetros de Política
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Deseja realmente remover os parâmetros de{' '}
              <strong>{politicaExcluir?.perfil_nome}</strong> para a loja{' '}
              <strong>{politicaExcluir?.expand?.loja_id?.codigo}</strong>? Esta ação será auditada
              na trilha do sistema.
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
export default ParametrosLojaPerfilTab
