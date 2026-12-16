import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import type {
  Empresa,
  Loja,
  PDV,
  MeioPagamento,
  Regra,
  PontoLojaHorario,
  PontoCampanha,
} from '@/types'
import {
  Settings,
  Building2,
  Store,
  CreditCard,
  Cpu,
  Plus,
  CheckCircle2,
  Edit2,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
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
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { toast as sonnerToast } from 'sonner'
import { validarCampoWhatsAppCadastros } from '@/services/whatsappMetasHelper'
import {
  listarTodosHorariosLojas,
  salvarHorarioLoja,
  listarCampanhas,
  salvarCampanha,
  excluirCampanha,
} from '@/services/ponto'
import {
  listarTodasFormasPagamentoAdicionais,
  salvarFormaPagamentoAdicional,
  excluirFormaPagamentoAdicional,
} from '@/services/lojaFormasPagamentoAdicionaisService'
import type { FormaPagamentoAdicional } from '@/types'
import { normalizarEscalaPonto } from '@/lib/pontoCalculos'

export const AdminCadastros: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') || 'lojas'

  const [activeTab, setActiveTab] = useState(initialTab)
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [meios, setMeios] = useState<MeioPagamento[]>([])
  const [formasAdicionais, setFormasAdicionais] = useState<FormaPagamentoAdicional[]>([])
  const [lojaFiltroFormasAdicionais, setLojaFiltroFormasAdicionais] = useState<string>('todas')
  const [modalFormaAdicionalAberto, setModalFormaAdicionalAberto] = useState(false)
  const [formaAdicionalEditando, setFormaAdicionalEditando] =
    useState<Partial<FormaPagamentoAdicional> | null>(null)
  const [bandeirasInput, setBandeirasInput] = useState('')
  const [regras, setRegras] = useState<Regra[]>([])
  const [horariosLojas, setHorariosLojas] = useState<PontoLojaHorario[]>([])
  const [campanhas, setCampanhas] = useState<PontoCampanha[]>([])
  const [pdvs, setPdvs] = useState<PDV[]>([])
  const [lojaFiltroPdv, setLojaFiltroPdv] = useState<string>('todas')
  const [modalPdvAberto, setModalPdvAberto] = useState(false)
  const [pdvEditando, setPdvEditando] = useState<Partial<PDV> | null>(null)
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  // Modal de Horário de Loja
  const [modalHorarioAberto, setModalHorarioAberto] = useState(false)
  const [horarioEditando, setHorarioEditando] = useState<Partial<PontoLojaHorario> | null>(null)
  const [escalaFolhaHorario, setEscalaFolhaHorario] = useState<'5x2' | '12x36'>('12x36')
  const [salvandoHorario, setSalvandoHorario] = useState(false)
  // Lista de lojas posicionadas por padrão em 12/36 (sem escala marcada) na 1ª carga
  const [lojasPosicionadasPadrao, setLojasPosicionadasPadrao] = useState<string[] | null>(null)
  const [toastPadraoMostrado, setToastPadraoMostrado] = useState(false)

  // Modal de Campanhas
  const [modalCampanhaAberto, setModalCampanhaAberto] = useState(false)
  const [campanhaEditando, setCampanhaEditando] = useState<Partial<PontoCampanha> | null>(null)

  // Modal de Edição de Loja (inclui E-mail e WhatsApp para envio de metas)
  const [modalLojaAberto, setModalLojaAberto] = useState(false)
  const [lojaEditando, setLojaEditando] = useState<Partial<Loja> | null>(null)
  const [salvandoLoja, setSalvandoLoja] = useState(false)

  const carregarTudo = async () => {
    try {
      setLoading(true)
      const [empRes, ljRes, meiosRes, regRes, horariosRes, campanhasRes, pdvsRes, formasAdicRes] =
        await Promise.all([
          pb.collection('empresas').getFullList<Empresa>({ sort: 'cnpj' }),
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo', expand: 'empresa_id' }),
          pb.collection('meios_pagamento').getFullList<MeioPagamento>({ sort: 'categoria,nome' }),
          pb.collection('regras').getFullList<Regra>({ sort: 'id_regra' }),
          listarTodosHorariosLojas(),
          listarCampanhas(),
          pb.collection('pdvs').getFullList<PDV>({ sort: 'codigo', expand: 'loja_id' }),
          listarTodasFormasPagamentoAdicionais(),
        ])
      setEmpresas(empRes)
      setLojas(ljRes)
      setMeios(meiosRes)
      setRegras(regRes)
      setHorariosLojas(horariosRes)
      setCampanhas(campanhasRes)
      setPdvs(pdvsRes)
      setFormasAdicionais(formasAdicRes)
      // FASE 2 (vigência 14/12/2026): lojas sem escala marcada (escala_5x2 null/false
      // legado de 6x1) ficam posicionadas por padrão como 12/36 — informativo único.
      const semEscala = ljRes
        .filter((l) => l.escala_5x2 !== true)
        .map((l) => `${l.codigo} — ${l.nome}`)
      setLojasPosicionadasPadrao(semEscala)
      if (!toastPadraoMostrado && semEscala.length > 0) {
        sonnerToast.info(
          `${semEscala.length} loja(s) sem escala marcada foram posicionadas por padrão como 12/36: ${semEscala.join('; ')}`,
          { duration: 12000 },
        )
        setToastPadraoMostrado(true)
      }
    } catch (err) {
      console.error('Erro ao carregar cadastros:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarTudo()
  }, [])

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-6 h-6 text-amber-600" />
          Cadastros Gerais e Motor de Regras
        </h1>
        <p className="text-xs text-slate-500">
          Configuração centralizada dos 11 CNPJs, 11 Lojas, Meios de Pagamento e Catálogo do Motor
          de Regras
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setActiveTab(val)
          setSearchParams({ tab: val })
        }}
        className="space-y-4"
      >
        <TabsList className="bg-slate-200/80 p-1 text-xs">
          <TabsTrigger value="lojas" className="text-xs">
            11 Lojas
          </TabsTrigger>
          <TabsTrigger value="pdvs" className="text-xs">
            PDVs & Fundo de Troco
          </TabsTrigger>
          <TabsTrigger value="horarios_ponto" className="text-xs">
            Horários de Ponto & Escalas
          </TabsTrigger>
          <TabsTrigger value="campanhas_ponto" className="text-xs">
            Campanhas (Lojas de Rua)
          </TabsTrigger>
          <TabsTrigger value="empresas" className="text-xs">
            11 CNPJs
          </TabsTrigger>
          <TabsTrigger value="meios" className="text-xs">
            Meios de Pagamento
          </TabsTrigger>
          <TabsTrigger value="formas_adicionais" className="text-xs">
            Formas Adicionais PDV
          </TabsTrigger>
          <TabsTrigger value="regras" className="text-xs">
            Motor de Regras
          </TabsTrigger>
        </TabsList>

        {/* Tab PDVs & Fundo de Troco Fixo */}
        <TabsContent value="pdvs" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Gestão de PDVs e Fundo de Troco Fixo por Loja
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  O fundo de troco fixo não compõe faturamento e é verificado diariamente na
                  conferência de caixa.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                <Select value={lojaFiltroPdv} onValueChange={setLojaFiltroPdv}>
                  <SelectTrigger className="w-48 h-8 text-xs">
                    <SelectValue placeholder="Filtrar por loja" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas as Lojas</SelectItem>
                    {lojas.map((lj) => (
                      <SelectItem key={lj.id} value={lj.id}>
                        {lj.codigo} - {lj.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  size="sm"
                  onClick={() => {
                    setPdvEditando({
                      loja_id: lojaFiltroPdv !== 'todas' ? lojaFiltroPdv : lojas[0]?.id || '',
                      codigo: '',
                      fundo_fixo: 0,
                      fornecedor: '',
                      ativo: true,
                    })
                    setModalPdvAberto(true)
                  }}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo PDV</span>
                </Button>
              </div>
            </CardHeader>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Loja</th>
                    <th className="p-3">Código PDV</th>
                    <th className="p-3">Fornecedor / Software</th>
                    <th className="p-3 text-right">Fundo Fixo (R$)</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pdvs
                    .filter((p) => lojaFiltroPdv === 'todas' || p.loja_id === lojaFiltroPdv)
                    .map((p) => {
                      const l = p.expand?.loja_id || lojas.find((lj) => lj.id === p.loja_id)
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="p-3 font-semibold text-slate-800">
                            {l ? `${l.codigo} - ${l.nome}` : p.loja_id}
                          </td>
                          <td className="p-3 font-mono font-bold text-slate-900">{p.codigo}</td>
                          <td className="p-3 text-slate-600">{p.fornecedor || '-'}</td>
                          <td className="p-3 text-right font-mono font-bold text-slate-900">
                            {new Intl.NumberFormat('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            }).format(p.fundo_fixo || 0)}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`text-[10px] ${
                                p.ativo ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {p.ativo ? 'Ativo' : 'Inativo'}
                            </span>
                          </td>
                          <td className="p-3 text-center space-x-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-amber-700"
                              onClick={() => {
                                setPdvEditando(p)
                                setModalPdvAberto(true)
                              }}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-red-700"
                              onClick={async () => {
                                if (confirm(`Deseja inativar/remover o PDV ${p.codigo}?`)) {
                                  try {
                                    await pb.collection('pdvs').update(p.id, { ativo: !p.ativo })
                                    setPdvs((prev) =>
                                      prev.map((item) =>
                                        item.id === p.id ? { ...item, ativo: !item.ativo } : item,
                                      ),
                                    )
                                    toast({ title: 'Status do PDV atualizado' })
                                  } catch (err: any) {
                                    toast({
                                      title: 'Erro ao alterar status',
                                      description: err.message,
                                      variant: 'destructive',
                                    })
                                  }
                                }
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  {pdvs.filter((p) => lojaFiltroPdv === 'todas' || p.loja_id === lojaFiltroPdv)
                    .length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400">
                        Nenhum PDV cadastrado para o filtro selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Lojas */}
        <TabsContent value="lojas" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Lojas do Grupo MeC ({lojas.length})
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Código</th>
                    <th className="p-3">Nome Fantasia</th>
                    <th className="p-3">Segmento</th>
                    <th className="p-3">Tipo / Cidade</th>
                    <th className="p-3">Gerente</th>
                    <th className="p-3">E-mail Metas</th>
                    <th className="p-3">WhatsApp Metas</th>
                    <th className="p-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lojas.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{l.codigo}</td>
                      <td className="p-3 font-semibold text-slate-800">{l.nome}</td>
                      <td className="p-3 text-slate-600">{l.segmento}</td>
                      <td className="p-3 text-slate-500 text-[11px]">
                        {l.local_tipo} ({l.cidade})
                      </td>
                      <td className="p-3 text-slate-700">{l.gerente}</td>
                      <td
                        className="p-3 text-slate-600 text-[11px] max-w-[200px] truncate"
                        title={l.email_envio_metas || 'Sem e-mail cadastrado'}
                      >
                        {l.email_envio_metas ? (
                          <span className="text-slate-700 font-mono text-[11px]">
                            {l.email_envio_metas}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Sem e-mail</span>
                        )}
                      </td>
                      <td className="p-3 text-slate-600 text-[11px]">
                        {l.whatsapp_envio_metas ? (
                          <span className="text-slate-700 font-mono">{l.whatsapp_envio_metas}</span>
                        ) : (
                          <span className="text-slate-400 italic">Sem WhatsApp</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setLojaEditando({ ...l })
                            setModalLojaAberto(true)
                          }}
                          className="h-7 px-2 text-xs text-slate-700 hover:text-slate-900 hover:bg-slate-100"
                        >
                          <Edit2 className="w-3.5 h-3.5 mr-1" />
                          Editar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Empresas */}
        <TabsContent value="empresas" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Cadastro dos 11 CNPJs
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">CNPJ</th>
                    <th className="p-3">Razão Social</th>
                    <th className="p-3">Nome Fantasia</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3">Observações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {empresas.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-slate-800 font-semibold">{e.cnpj}</td>
                      <td className="p-3 text-slate-700">{e.razao_social}</td>
                      <td className="p-3 font-medium text-slate-900">{e.nome_fantasia}</td>
                      <td className="p-3 text-center">
                        <Badge className="bg-emerald-600 text-white text-[10px]">{e.status}</Badge>
                      </td>
                      <td className="p-3 text-slate-500 text-[11px]">{e.observacoes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Meios de Pagamento */}
        <TabsContent value="meios" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Catálogo Global de Meios de Pagamento ({meios.length})
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nome do Meio</th>
                    <th className="p-3">Categoria</th>
                    <th className="p-3">Operador / Adquirente</th>
                    <th className="p-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {meios.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="p-3 font-semibold text-slate-900">{m.nome}</td>
                      <td className="p-3">
                        <Badge variant="outline" className="text-[10px]">
                          {m.categoria}
                        </Badge>
                      </td>
                      <td className="p-3 text-slate-600">{m.operador || '-'}</td>
                      <td className="p-3 text-center">
                        <Badge className="bg-emerald-600 text-white text-[10px]">Ativo</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Formas de Pagamento Adicionais por Loja */}
        <TabsContent value="formas_adicionais" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Formas de Pagamento Adicionais por Loja ({formasAdicionais.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Formas de recebimento específicas do PDV de cada loja que não existem nas linhas
                  fixas do formulário. Quando presentes no relatório, entram na tabela de
                  recebimentos automaticamente.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                <Select
                  value={lojaFiltroFormasAdicionais}
                  onValueChange={setLojaFiltroFormasAdicionais}
                >
                  <SelectTrigger className="w-52 h-8 text-xs">
                    <SelectValue placeholder="Filtrar por loja" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas as Lojas</SelectItem>
                    {lojas.map((lj) => (
                      <SelectItem key={lj.id} value={lj.id}>
                        {lj.codigo} - {lj.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  size="sm"
                  onClick={() => {
                    const lojaInicial =
                      lojaFiltroFormasAdicionais !== 'todas'
                        ? lojaFiltroFormasAdicionais
                        : lojas[0]?.id || ''
                    setFormaAdicionalEditando({
                      loja_id: lojaInicial,
                      nome_relatorio: '',
                      tipo: 'cartao',
                      categoria: 'Crédito',
                      conta_faturamento: true,
                      bandeiras: [],
                      ativo: true,
                      observacoes: '',
                    })
                    setBandeirasInput('')
                    setModalFormaAdicionalAberto(true)
                  }}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nova Forma Adicional</span>
                </Button>
              </div>
            </CardHeader>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Loja</th>
                    <th className="p-3">Nome no Relatório PDV</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3 text-center">Faturamento / Meta</th>
                    <th className="p-3">Bandeiras / Sub-linhas</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {formasAdicionais
                    .filter(
                      (fa) =>
                        lojaFiltroFormasAdicionais === 'todas' ||
                        fa.loja_id === lojaFiltroFormasAdicionais,
                    )
                    .map((fa) => {
                      const l = fa.expand?.loja_id || lojas.find((lj) => lj.id === fa.loja_id)
                      const bandeirasLista = Array.isArray(fa.bandeiras) ? fa.bandeiras : []
                      return (
                        <tr key={fa.id} className="hover:bg-slate-50">
                          <td className="p-3 font-semibold text-slate-800">
                            {l ? `${l.codigo} - ${l.nome}` : fa.loja_id}
                          </td>
                          <td className="p-3 font-mono font-medium text-slate-900">
                            {fa.nome_relatorio}
                          </td>
                          <td className="p-3 text-slate-700 capitalize">
                            {fa.tipo === 'cartao'
                              ? 'Cartão'
                              : fa.tipo === 'dinheiro'
                                ? 'Dinheiro'
                                : fa.tipo === 'eletronico'
                                  ? 'Eletrônico'
                                  : 'Outro'}
                          </td>
                          <td className="p-3 text-center text-slate-700">
                            {fa.conta_faturamento !== false ? 'Sim' : 'Não'}
                          </td>
                          <td className="p-3 text-slate-600 text-[11px]">
                            {bandeirasLista.length > 0 ? bandeirasLista.join(', ') : '-'}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`text-[10px] ${
                                fa.ativo !== false
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-slate-400'
                              }`}
                            >
                              {fa.ativo !== false ? 'Ativo' : 'Inativo'}
                            </span>
                          </td>
                          <td className="p-3 text-center space-x-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-amber-700"
                              onClick={() => {
                                setFormaAdicionalEditando(fa)
                                setBandeirasInput(
                                  Array.isArray(fa.bandeiras) ? fa.bandeiras.join(', ') : '',
                                )
                                setModalFormaAdicionalAberto(true)
                              }}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-red-700"
                              onClick={async () => {
                                if (
                                  confirm(
                                    `Deseja realmente excluir a forma adicional "${fa.nome_relatorio}"?`,
                                  )
                                ) {
                                  try {
                                    await excluirFormaPagamentoAdicional(fa.id)
                                    setFormasAdicionais((prev) =>
                                      prev.filter((item) => item.id !== fa.id),
                                    )
                                    sonnerToast.success('Forma adicional excluída com sucesso.')
                                  } catch (err: any) {
                                    sonnerToast.error(
                                      err.message || 'Erro ao excluir forma adicional.',
                                    )
                                  }
                                }
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  {formasAdicionais.filter(
                    (fa) =>
                      lojaFiltroFormasAdicionais === 'todas' ||
                      fa.loja_id === lojaFiltroFormasAdicionais,
                  ).length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        Nenhuma forma de pagamento adicional cadastrada para o filtro selecionado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Regras do Motor */}
        <TabsContent value="regras" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Catálogo do Motor de Regras ({regras.length})
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Regras estruturadas com lógica, tolerância e ações parametrizadas (Aba 05_Regras)
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">ID</th>
                    <th className="p-3">Módulo</th>
                    <th className="p-3">Nome da Regra</th>
                    <th className="p-3">Lógica do Sistema</th>
                    <th className="p-3 text-center">Tolerância</th>
                    <th className="p-3 text-center">Prioridade</th>
                    <th className="p-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {regras.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-amber-700">{r.id_regra}</td>
                      <td className="p-3 text-slate-600 font-medium">{r.modulo}</td>
                      <td className="p-3 font-semibold text-slate-900">{r.nome}</td>
                      <td className="p-3 text-slate-600 text-[11px] max-w-sm truncate">
                        {r.logica}
                      </td>
                      <td className="p-3 text-center font-mono">
                        {r.tolerancia != null ? `± ${r.tolerancia}` : 'N/A'}
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${r.prioridade === 'Crítica' ? 'text-red-700 border-red-300' : 'text-slate-600'}`}
                        >
                          {r.prioridade}
                        </Badge>
                      </td>
                      <td className="p-3 text-center">
                        <Badge className="bg-emerald-600 text-white text-[10px]">{r.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Horários de Ponto & Escalas */}
        <TabsContent value="horarios_ponto" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Parametrização de Horários de Funcionamento e Escalas ({horariosLojas.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Configurações pré-carregadas por loja para cálculo da folha de ponto
                </CardDescription>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Loja</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3 text-center">Escala Padrão</th>
                    <th className="p-3 text-center">Escala Folha</th>
                    <th className="p-3">Segunda a Sábado</th>
                    <th className="p-3">Domingo / Feriado</th>
                    <th className="p-3">Horário Especial</th>
                    <th className="p-3">Descrição da Jornada</th>
                    <th className="p-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {horariosLojas.map((h) => {
                    const l = h.expand?.loja_id
                    return (
                      <tr key={h.id} className="hover:bg-slate-50">
                        <td className="p-3">
                          <span className="font-bold text-slate-900">{l?.codigo}</span>
                          <span className="text-slate-600 ml-1.5">{l?.nome}</span>
                        </td>
                        <td className="p-3 text-slate-500">{l?.local_tipo}</td>
                        <td className="p-3 text-center">
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-semibold ${
                              h.escala_tipo === '3x1'
                                ? 'border-amber-300 text-amber-700 bg-amber-50'
                                : h.escala_tipo === '2x1'
                                  ? 'border-blue-300 text-blue-700 bg-blue-50'
                                  : 'border-purple-300 text-purple-700 bg-purple-50'
                            }`}
                          >
                            {h.escala_tipo}
                          </Badge>
                        </td>
                        <td className="p-3 text-center">
                          {(() => {
                            const lojaDaLinha = lojas.find((lj) => lj.id === h.loja_id)
                            const escala = normalizarEscalaPonto(
                              lojaDaLinha?.escala_5x2 ? '5x2' : '12x36',
                            )
                            return (
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-semibold ${
                                  escala === '5x2'
                                    ? 'border-emerald-300 text-emerald-700 bg-emerald-50'
                                    : 'border-blue-300 text-blue-700 bg-blue-50'
                                }`}
                              >
                                {escala}
                              </Badge>
                            )
                          })()}
                        </td>
                        <td className="p-3 font-mono text-slate-800">
                          {h.abre_seg_sab ? `${h.abre_seg_sab} - ${h.fecha_seg_sab}` : '-'}
                        </td>
                        <td className="p-3 font-mono text-slate-800">
                          {h.abre_dom_fer ? (
                            `${h.abre_dom_fer} - ${h.fecha_dom_fer}`
                          ) : (
                            <span className="text-slate-400 italic">Fechado</span>
                          )}
                        </td>
                        <td className="p-3 font-mono text-slate-700 text-[11px]">
                          {h.abre_sab && `Sáb: ${h.abre_sab}-${h.fecha_sab}`}
                          {h.abre_sex_sab && `Sex/Sáb: ${h.abre_sex_sab}-${h.fecha_sex_sab}`}
                          {!h.abre_sab && !h.abre_sex_sab && '-'}
                        </td>
                        <td
                          className="p-3 text-slate-600 text-[11px] max-w-xs truncate"
                          title={h.descricao_jornada}
                        >
                          {h.descricao_jornada || '-'}
                        </td>
                        <td className="p-3 text-center">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-slate-600 hover:text-amber-700"
                            onClick={() => {
                              setHorarioEditando(h)
                              setEscalaFolhaHorario(
                                lojas.find((lj) => lj.id === h.loja_id)?.escala_5x2 === true
                                  ? '5x2'
                                  : '12x36',
                              )
                              setModalHorarioAberto(true)
                            }}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Tab Campanhas (Lojas de Rua) */}
        <TabsContent value="campanhas_ponto" className="space-y-4">
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Cadastro de Campanhas de Domingo/Feriado para Lojas de Rua ({campanhas.length})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Lojas de rua não abrem em domingos/feriados exceto campanhas (Natal, Páscoa, Dia
                  das Mães, Dia dos Namorados; L9 e L11 só Natal)
                </CardDescription>
              </div>

              <Button
                size="sm"
                onClick={() => {
                  setCampanhaEditando({
                    ano: 2026,
                    data: '2026-12-20',
                    nome_campanha: 'Natal',
                    horario_abertura: '09:00',
                    horario_fechamento: '18:00',
                  })
                  setModalCampanhaAberto(true)
                }}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Data de Campanha</span>
              </Button>
            </CardHeader>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Loja</th>
                    <th className="p-3">Ano</th>
                    <th className="p-3">Data</th>
                    <th className="p-3">Nome da Campanha</th>
                    <th className="p-3">Horário Autorizado</th>
                    <th className="p-3">Observações</th>
                    <th className="p-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {campanhas.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        Nenhuma campanha de domingo/feriado cadastrada ainda.
                      </td>
                    </tr>
                  ) : (
                    campanhas.map((c) => {
                      const l = c.expand?.loja_id
                      const dataFormatada = c.data ? c.data.split('T')[0] : ''
                      return (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="p-3 font-semibold text-slate-900">
                            {l?.codigo} - {l?.nome}
                          </td>
                          <td className="p-3 font-mono">{c.ano}</td>
                          <td className="p-3 font-mono font-semibold text-amber-700">
                            {dataFormatada}
                          </td>
                          <td className="p-3 font-medium text-slate-800">{c.nome_campanha}</td>
                          <td className="p-3 font-mono text-slate-700">
                            {c.horario_abertura
                              ? `${c.horario_abertura} - ${c.horario_fechamento}`
                              : '-'}
                          </td>
                          <td className="p-3 text-slate-500 text-[11px]">{c.observacoes || '-'}</td>
                          <td className="p-3 text-center space-x-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-amber-700"
                              onClick={() => {
                                setCampanhaEditando(c)
                                setModalCampanhaAberto(true)
                              }}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-slate-600 hover:text-red-700"
                              onClick={async () => {
                                if (confirm(`Deseja excluir a campanha ${c.nome_campanha}?`)) {
                                  try {
                                    await excluirCampanha(c.id)
                                    setCampanhas((prev) => prev.filter((item) => item.id !== c.id))
                                    sonnerToast.success('Campanha excluída.')
                                  } catch {
                                    sonnerToast.error('Erro ao excluir campanha.')
                                  }
                                }
                              }}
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

      {/* Modal Cadastro/Edição de Forma de Pagamento Adicional */}
      <Dialog open={modalFormaAdicionalAberto} onOpenChange={setModalFormaAdicionalAberto}>
        <DialogContent className="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                !formaAdicionalEditando?.loja_id ||
                !formaAdicionalEditando?.nome_relatorio?.trim()
              ) {
                sonnerToast.error(
                  'Selecione a loja e informe o nome da forma exatamente como aparece no relatório.',
                )
                return
              }

              const bandeirasArray = bandeirasInput
                .split(',')
                .map((b) => b.trim())
                .filter(Boolean)

              try {
                const salvo = await salvarFormaPagamentoAdicional({
                  id: formaAdicionalEditando.id,
                  loja_id: formaAdicionalEditando.loja_id,
                  nome_relatorio: formaAdicionalEditando.nome_relatorio.trim(),
                  tipo: (formaAdicionalEditando.tipo as any) || 'cartao',
                  categoria: formaAdicionalEditando.categoria?.trim() || 'Cartões',
                  conta_faturamento: formaAdicionalEditando.conta_faturamento !== false,
                  bandeiras: bandeirasArray,
                  ativo: formaAdicionalEditando.ativo !== false,
                  observacoes: formaAdicionalEditando.observacoes?.trim() || '',
                })

                setFormasAdicionais((prev) => {
                  const idx = prev.findIndex((item) => item.id === salvo.id)
                  if (idx >= 0) {
                    const copia = [...prev]
                    copia[idx] = salvo
                    return copia
                  }
                  return [...prev, salvo]
                })

                sonnerToast.success('Forma adicional salva com sucesso!')
                setModalFormaAdicionalAberto(false)
              } catch (err: any) {
                sonnerToast.error(err.message || 'Erro ao salvar forma de pagamento adicional.')
              }
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-slate-900">
                {formaAdicionalEditando?.id
                  ? 'Editar Forma Adicional'
                  : 'Nova Forma de Pagamento Adicional'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Cadastre a forma exatamente como vem no relatório do PDV da loja.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div>
                <Label className="text-xs">Loja *</Label>
                <Select
                  value={formaAdicionalEditando?.loja_id || ''}
                  onValueChange={(val) =>
                    setFormaAdicionalEditando((prev) => ({ ...prev, loja_id: val }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojas.map((lj) => (
                      <SelectItem key={lj.id} value={lj.id}>
                        {lj.codigo} - {lj.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Nome no Relatório do PDV *</Label>
                <Input
                  type="text"
                  placeholder="Ex: POS CREDITO-Pos Credito-Parc. 2x"
                  className="h-8 text-xs font-mono"
                  value={formaAdicionalEditando?.nome_relatorio || ''}
                  onChange={(e) =>
                    setFormaAdicionalEditando((prev) => ({
                      ...prev,
                      nome_relatorio: e.target.value,
                    }))
                  }
                  required
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  O texto é normalizado automaticamente para correspondência flexível (acentos,
                  pontuação e espaços).
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Tipo *</Label>
                  <Select
                    value={formaAdicionalEditando?.tipo || 'cartao'}
                    onValueChange={(val: any) =>
                      setFormaAdicionalEditando((prev) => ({ ...prev, tipo: val }))
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cartao">Cartão</SelectItem>
                      <SelectItem value="dinheiro">Dinheiro</SelectItem>
                      <SelectItem value="eletronico">Eletrônico / PIX</SelectItem>
                      <SelectItem value="outro">Outro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs">Categoria</Label>
                  <Input
                    type="text"
                    placeholder="Ex: Crédito, Débito, Voucher"
                    className="h-8 text-xs"
                    value={formaAdicionalEditando?.categoria || ''}
                    onChange={(e) =>
                      setFormaAdicionalEditando((prev) => ({
                        ...prev,
                        categoria: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Bandeiras / Sub-linhas (separadas por vírgula)</Label>
                <Input
                  type="text"
                  placeholder="Ex: Mastercard, Visa, Elo"
                  className="h-8 text-xs"
                  value={bandeirasInput}
                  onChange={(e) => setBandeirasInput(e.target.value)}
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Se informado, a linha ganha expansão por bandeira na tabela de recebimentos.
                </p>
              </div>

              <div className="flex items-center justify-between border rounded p-2.5 bg-slate-50">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-slate-800">
                    Conta para Faturamento / Metas
                  </span>
                  <p className="text-[10px] text-slate-500">
                    Se ativado, compõe a venda líquida diária e o atingimento de metas da loja.
                  </p>
                </div>
                <Switch
                  checked={formaAdicionalEditando?.conta_faturamento !== false}
                  onCheckedChange={(checked) =>
                    setFormaAdicionalEditando((prev) => ({ ...prev, conta_faturamento: checked }))
                  }
                />
              </div>

              <div className="flex items-center justify-between border rounded p-2.5 bg-slate-50">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-slate-800">Status Ativo</span>
                  <p className="text-[10px] text-slate-500">
                    Se desativado, o parser voltará a marcar a forma como não mapeada.
                  </p>
                </div>
                <Switch
                  checked={formaAdicionalEditando?.ativo !== false}
                  onCheckedChange={(checked) =>
                    setFormaAdicionalEditando((prev) => ({ ...prev, ativo: checked }))
                  }
                />
              </div>

              <div>
                <Label className="text-xs">Observações</Label>
                <Input
                  type="text"
                  placeholder="Ex: Máquina POS contingência L05"
                  className="h-8 text-xs"
                  value={formaAdicionalEditando?.observacoes || ''}
                  onChange={(e) =>
                    setFormaAdicionalEditando((prev) => ({
                      ...prev,
                      observacoes: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalFormaAdicionalAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Forma Adicional
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Editar Horário de Loja */}
      <Dialog open={modalHorarioAberto} onOpenChange={setModalHorarioAberto}>
        <DialogContent className="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!horarioEditando?.loja_id || !horarioEditando?.escala_tipo) {
                sonnerToast.error('Preencha os campos obrigatórios.')
                return
              }
              try {
                setSalvandoHorario(true)
                const salvo = await salvarHorarioLoja({
                  ...horarioEditando,
                  loja_id: horarioEditando.loja_id,
                  escala_tipo: horarioEditando.escala_tipo,
                })
                // Escala da folha de ponto (5x2/6x1) mora em lojas.escala_5x2,
                // separada da escala de funcionamento (escala_tipo) e dos horários.
                const lojaAtualizada = await pb
                  .collection('lojas')
                  .update<Loja>(horarioEditando.loja_id, {
                    escala_5x2: escalaFolhaHorario === '5x2',
                  })
                setLojas((prev) =>
                  prev.map((item) =>
                    item.id === lojaAtualizada.id
                      ? { ...item, escala_5x2: escalaFolhaHorario === '5x2' }
                      : item,
                  ),
                )
                setHorariosLojas((prev) =>
                  prev.map((item) => (item.id === salvo.id ? salvo : item)),
                )
                sonnerToast.success('Horário da loja salvo com sucesso!')
                setModalHorarioAberto(false)
              } catch (err: any) {
                sonnerToast.error(err.message || 'Erro ao salvar horário da loja.')
              } finally {
                setSalvandoHorario(false)
              }
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-slate-900">
                Editar Horários & Escala da Loja
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Configura os parâmetros operacionais da loja para o controle de ponto.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Escala Padrão *</Label>
                  <Select
                    value={horarioEditando?.escala_tipo || '3x1'}
                    onValueChange={(val) =>
                      setHorarioEditando((prev) => ({ ...prev, escala_tipo: val }))
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3x1">3x1 (Shopping L1)</SelectItem>
                      <SelectItem value="2x1">2x1 (Shopping L3/L4/L5/L10)</SelectItem>
                      <SelectItem value="3x1_extra">
                        3x1 + 1 folga semanal (5 folgas/mês - L6)
                      </SelectItem>
                      <SelectItem value="6x1">6x1 (Lojas de Rua)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs">Seg-Sáb Abertura</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs font-mono"
                    value={horarioEditando?.abre_seg_sab || ''}
                    onChange={(e) =>
                      setHorarioEditando((prev) => ({ ...prev, abre_seg_sab: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Seg-Sáb Fechamento</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs font-mono"
                    value={horarioEditando?.fecha_seg_sab || ''}
                    onChange={(e) =>
                      setHorarioEditando((prev) => ({ ...prev, fecha_seg_sab: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <Label className="text-xs">Dom/Fer Abertura</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs font-mono"
                    value={horarioEditando?.abre_dom_fer || ''}
                    onChange={(e) =>
                      setHorarioEditando((prev) => ({ ...prev, abre_dom_fer: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Dom/Fer Fechamento</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs font-mono"
                    value={horarioEditando?.fecha_dom_fer || ''}
                    onChange={(e) =>
                      setHorarioEditando((prev) => ({ ...prev, fecha_dom_fer: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <Label className="text-xs">Sábado Específico (Rua)</Label>
                  <Input
                    type="text"
                    placeholder="ex: 08:45-14:00"
                    className="h-8 text-xs font-mono"
                    value={
                      horarioEditando?.abre_sab
                        ? `${horarioEditando.abre_sab}-${horarioEditando.fecha_sab || ''}`
                        : ''
                    }
                    onChange={(e) => {
                      const partes = e.target.value.split('-')
                      setHorarioEditando((prev) => ({
                        ...prev,
                        abre_sab: partes[0] || '',
                        fecha_sab: partes[1] || '',
                      }))
                    }}
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Descrição Resumida da Jornada</Label>
                <Input
                  type="text"
                  className="h-8 text-xs"
                  value={horarioEditando?.descricao_jornada || ''}
                  onChange={(e) =>
                    setHorarioEditando((prev) => ({ ...prev, descricao_jornada: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Escala Folha *</Label>
                <Select
                  value={escalaFolhaHorario}
                  onValueChange={(val) => setEscalaFolhaHorario(val as '5x2' | '12x36')}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5x2">5x2 (42h/semana, 8h24/dia)</SelectItem>
                    <SelectItem value="12x36">
                      12/36 (jornada 12h, folga no dia seguinte)
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-slate-500">
                  Escala da folha de ponto (vigência 14/12/2026) — a 6x1 deixou de existir. Não
                  altera a escala de funcionamento nem os horários.
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalHorarioAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoHorario}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                {salvandoHorario ? 'Salvando...' : 'Salvar Horário'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Campanha (Domingo/Feriado Rua) */}
      <Dialog open={modalCampanhaAberto} onOpenChange={setModalCampanhaAberto}>
        <DialogContent className="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                !campanhaEditando?.loja_id ||
                !campanhaEditando?.ano ||
                !campanhaEditando?.data ||
                !campanhaEditando?.nome_campanha
              ) {
                sonnerToast.error('Preencha a loja, o ano, a data e o nome da campanha.')
                return
              }
              try {
                const salvo = await salvarCampanha({
                  ...campanhaEditando,
                  loja_id: campanhaEditando.loja_id,
                  ano: Number(campanhaEditando.ano),
                  data: campanhaEditando.data,
                  nome_campanha: campanhaEditando.nome_campanha,
                })
                const recarregadas = await listarCampanhas()
                setCampanhas(recarregadas)
                sonnerToast.success('Data de campanha salva com sucesso!')
                setModalCampanhaAberto(false)
              } catch (err: any) {
                sonnerToast.error(err.message || 'Erro ao salvar data de campanha.')
              }
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-slate-900">
                Cadastrar Data de Campanha (Rua)
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Libera a abertura e o trabalho em domingos/feriados para a loja de rua indicada.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div>
                <Label className="text-xs">Loja de Rua *</Label>
                <Select
                  value={campanhaEditando?.loja_id || ''}
                  onValueChange={(val) =>
                    setCampanhaEditando((prev) => ({ ...prev, loja_id: val }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Selecione a loja de rua" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojas
                      .filter((l) => l.local_tipo === 'Loja de Rua')
                      .map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.codigo} - {l.nome}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Ano *</Label>
                  <Input
                    type="number"
                    className="h-8 text-xs font-mono"
                    value={campanhaEditando?.ano || 2026}
                    onChange={(e) =>
                      setCampanhaEditando((prev) => ({ ...prev, ano: Number(e.target.value) }))
                    }
                  />
                </div>

                <div>
                  <Label className="text-xs">Data da Campanha *</Label>
                  <Input
                    type="date"
                    className="h-8 text-xs font-mono"
                    value={
                      campanhaEditando?.data ? campanhaEditando.data.split('T')[0] : '2026-12-20'
                    }
                    onChange={(e) =>
                      setCampanhaEditando((prev) => ({ ...prev, data: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Nome da Campanha *</Label>
                <Input
                  type="text"
                  placeholder="ex: Natal, Páscoa, Dia das Mães..."
                  className="h-8 text-xs"
                  value={campanhaEditando?.nome_campanha || ''}
                  onChange={(e) =>
                    setCampanhaEditando((prev) => ({ ...prev, nome_campanha: e.target.value }))
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Horário Abertura</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs font-mono"
                    value={campanhaEditando?.horario_abertura || '09:00'}
                    onChange={(e) =>
                      setCampanhaEditando((prev) => ({
                        ...prev,
                        horario_abertura: e.target.value,
                      }))
                    }
                  />
                </div>

                <div>
                  <Label className="text-xs">Horário Fechamento</Label>
                  <Input
                    type="time"
                    className="h-8 text-xs font-mono"
                    value={campanhaEditando?.horario_fechamento || '18:00'}
                    onChange={(e) =>
                      setCampanhaEditando((prev) => ({
                        ...prev,
                        horario_fechamento: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Observações</Label>
                <Input
                  type="text"
                  placeholder="ex: Autorizado conforme acordo coletivo da data"
                  className="h-8 text-xs"
                  value={campanhaEditando?.observacoes || ''}
                  onChange={(e) =>
                    setCampanhaEditando((prev) => ({ ...prev, observacoes: e.target.value }))
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalCampanhaAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                Salvar Campanha
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Edição de Loja (E-mails e WhatsApp para envio de metas) */}
      <Dialog open={modalLojaAberto} onOpenChange={setModalLojaAberto}>
        <DialogContent className="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!lojaEditando || !lojaEditando.id) return

              const whatsappLimpo = (lojaEditando.whatsapp_envio_metas || '').trim()

              // Validação informativa e não-bloqueante de números com menos de 10 dígitos ou inválidos
              if (whatsappLimpo) {
                const validacao = validarCampoWhatsAppCadastros(whatsappLimpo)
                if (validacao.numerosCurtos.length > 0) {
                  toast({
                    title: 'Atenção ao WhatsApp cadastrado',
                    description: `O número "${validacao.numerosCurtos.join(', ')}" tem menos de 10 dígitos (falta DDD?). O cadastro foi salvo, mas revise se necessário.`,
                  })
                } else if (validacao.numerosInvalidos.length > 0) {
                  toast({
                    title: 'Atenção ao WhatsApp cadastrado',
                    description: `Número inconsistente identificado (${validacao.numerosInvalidos.join(', ')}). O cadastro foi salvo.`,
                  })
                }
              }

              setSalvandoLoja(true)
              try {
                const dadosAtualizar = {
                  nome: lojaEditando.nome,
                  gerente: lojaEditando.gerente,
                  escala_5x2: lojaEditando.escala_5x2 === true,
                  email_envio_metas: (lojaEditando.email_envio_metas || '').trim(),
                  whatsapp_envio_metas: whatsappLimpo,
                }
                const resAtualizada = await pb
                  .collection('lojas')
                  .update<Loja>(lojaEditando.id, dadosAtualizar)

                setLojas((atuais) =>
                  atuais.map((l) => (l.id === resAtualizada.id ? { ...l, ...resAtualizada } : l)),
                )

                toast({
                  title: 'Loja atualizada com sucesso',
                  description: `Configurações de ${resAtualizada.codigo} salvas.`,
                })
                setModalLojaAberto(false)
              } catch (err: any) {
                toast({
                  title: 'Erro ao atualizar loja',
                  description: err?.message || 'Falha ao salvar dados da loja.',
                  variant: 'destructive',
                })
              } finally {
                setSalvandoLoja(false)
              }
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-slate-900">
                Editar Loja: {lojaEditando?.codigo} — {lojaEditando?.nome}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Configure os canais de recebimento de metas diárias (E-mail e WhatsApp) e
                responsáveis.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div>
                <Label className="text-xs font-semibold text-slate-700">Código</Label>
                <Input
                  disabled
                  value={lojaEditando?.codigo || ''}
                  className="text-xs bg-slate-50 text-slate-500"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">Nome Fantasia</Label>
                <Input
                  value={lojaEditando?.nome || ''}
                  onChange={(e) =>
                    setLojaEditando((prev) => (prev ? { ...prev, nome: e.target.value } : null))
                  }
                  className="text-xs"
                  required
                />
              </div>

              <div>
                <Label className="text-xs font-semibold text-slate-700">Gerente</Label>
                <Input
                  value={lojaEditando?.gerente || ''}
                  onChange={(e) =>
                    setLojaEditando((prev) => (prev ? { ...prev, gerente: e.target.value } : null))
                  }
                  className="text-xs"
                />
              </div>

              <div className="space-y-1 pt-1 border-t border-slate-100">
                <Label className="text-xs font-bold text-slate-800">
                  E-mail para envio de metas
                </Label>
                <Input
                  placeholder="ex: loja01@grupomec.com, gerente.loja01@gmail.com"
                  value={lojaEditando?.email_envio_metas || ''}
                  onChange={(e) =>
                    setLojaEditando((prev) =>
                      prev ? { ...prev, email_envio_metas: e.target.value } : null,
                    )
                  }
                  className="text-xs font-mono"
                />
                <p className="text-[11px] text-slate-500">
                  Aceita múltiplos e-mails separados por vírgula. O job mensal dispara a planilha
                  diária para estes endereços.
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-800">
                  WhatsApp para envio de metas
                </Label>
                <Input
                  placeholder="Números separados por vírgula, com DDD (ex. 12988880330, 12999887766)"
                  value={lojaEditando?.whatsapp_envio_metas || ''}
                  onChange={(e) =>
                    setLojaEditando((prev) =>
                      prev ? { ...prev, whatsapp_envio_metas: e.target.value } : null,
                    )
                  }
                  className="text-xs font-mono"
                />
                <p className="text-[11px] text-slate-500">
                  Números separados por vírgula, com DDD (ex. 12988880330, 12999887766). Aceita
                  gerente e supervisor.
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Escala Folha</Label>
                <Select
                  value={lojaEditando?.escala_5x2 === true ? '5x2' : '12x36'}
                  onValueChange={(val) =>
                    setLojaEditando((prev) =>
                      prev ? { ...prev, escala_5x2: val === '5x2' } : null,
                    )
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5x2">5x2 (42h/semana, 8h24/dia)</SelectItem>
                    <SelectItem value="12x36">
                      12/36 (jornada 12h, folga no dia seguinte)
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-slate-500">
                  Escala da folha de ponto (vigência 14/12/2026) — a 6x1 deixou de existir. Não
                  altera a escala de funcionamento nem os horários.
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalLojaAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvandoLoja}
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                {salvandoLoja ? 'Salvando...' : 'Salvar Loja'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Gestão PDV */}
      <Dialog open={modalPdvAberto} onOpenChange={setModalPdvAberto}>
        <DialogContent className="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!pdvEditando?.loja_id || !pdvEditando?.codigo) {
                toast({
                  title: 'Campos obrigatórios',
                  description: 'Informe a loja e o código do PDV.',
                  variant: 'destructive',
                })
                return
              }
              try {
                if (pdvEditando.id) {
                  const salvo = await pb.collection('pdvs').update<PDV>(pdvEditando.id, {
                    loja_id: pdvEditando.loja_id,
                    codigo: pdvEditando.codigo,
                    fundo_fixo: Number(pdvEditando.fundo_fixo) || 0,
                    fornecedor: pdvEditando.fornecedor || '',
                    ativo: pdvEditando.ativo !== false,
                  })
                  setPdvs((prev) => prev.map((p) => (p.id === salvo.id ? salvo : p)))
                  toast({ title: 'PDV atualizado com sucesso!' })
                } else {
                  const salvo = await pb.collection('pdvs').create<PDV>({
                    loja_id: pdvEditando.loja_id,
                    codigo: pdvEditando.codigo,
                    fundo_fixo: Number(pdvEditando.fundo_fixo) || 0,
                    fornecedor: pdvEditando.fornecedor || '',
                    ativo: pdvEditando.ativo !== false,
                  })
                  setPdvs((prev) => [...prev, salvo])
                  toast({ title: 'PDV cadastrado com sucesso!' })
                }
                setModalPdvAberto(false)
              } catch (err: any) {
                toast({
                  title: 'Erro ao salvar PDV',
                  description: err.message,
                  variant: 'destructive',
                })
              }
            }}
          >
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-slate-900">
                {pdvEditando?.id ? 'Editar PDV e Fundo Fixo' : 'Novo PDV'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Defina o código do PDV e o fundo de troco fixo que permanece no caixa.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-3 text-xs">
              <div>
                <Label className="text-xs">Loja *</Label>
                <Select
                  value={pdvEditando?.loja_id || ''}
                  onValueChange={(val) => setPdvEditando((prev) => ({ ...prev, loja_id: val }))}
                >
                  <SelectTrigger className="h-8 text-xs">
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

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Código do PDV *</Label>
                  <Input
                    type="text"
                    placeholder="ex: PDV01"
                    className="h-8 text-xs font-mono font-bold"
                    value={pdvEditando?.codigo || ''}
                    onChange={(e) =>
                      setPdvEditando((prev) => ({ ...prev, codigo: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <Label className="text-xs">Fundo de Troco Fixo (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0,00"
                    className="h-8 text-xs font-mono"
                    value={pdvEditando?.fundo_fixo ?? 0}
                    onChange={(e) =>
                      setPdvEditando((prev) => ({
                        ...prev,
                        fundo_fixo: parseFloat(e.target.value) || 0,
                      }))
                    }
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Fornecedor / Software de Frente de Caixa</Label>
                <Input
                  type="text"
                  placeholder="ex: Software Show, Linx, etc."
                  className="h-8 text-xs"
                  value={pdvEditando?.fornecedor || ''}
                  onChange={(e) =>
                    setPdvEditando((prev) => ({ ...prev, fornecedor: e.target.value }))
                  }
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="pdv_ativo_chk"
                  checked={pdvEditando?.ativo !== false}
                  onChange={(e) => setPdvEditando((prev) => ({ ...prev, ativo: e.target.checked }))}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <label htmlFor="pdv_ativo_chk" className="text-xs text-slate-700">
                  PDV ativo no fechamento
                </label>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalPdvAberto(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                Salvar PDV
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
export default AdminCadastros
