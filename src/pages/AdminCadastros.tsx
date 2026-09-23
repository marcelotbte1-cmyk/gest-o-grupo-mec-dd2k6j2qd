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
import { useToast } from '@/hooks/use-toast'
import { toast as sonnerToast } from 'sonner'
import {
  listarTodosHorariosLojas,
  salvarHorarioLoja,
  listarCampanhas,
  salvarCampanha,
  excluirCampanha,
} from '@/services/ponto'

export const AdminCadastros: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') || 'lojas'

  const [activeTab, setActiveTab] = useState(initialTab)
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [meios, setMeios] = useState<MeioPagamento[]>([])
  const [regras, setRegras] = useState<Regra[]>([])
  const [horariosLojas, setHorariosLojas] = useState<PontoLojaHorario[]>([])
  const [campanhas, setCampanhas] = useState<PontoCampanha[]>([])
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  // Modal de Horário de Loja
  const [modalHorarioAberto, setModalHorarioAberto] = useState(false)
  const [horarioEditando, setHorarioEditando] = useState<Partial<PontoLojaHorario> | null>(null)

  // Modal de Campanhas
  const [modalCampanhaAberto, setModalCampanhaAberto] = useState(false)
  const [campanhaEditando, setCampanhaEditando] = useState<Partial<PontoCampanha> | null>(null)

  const carregarTudo = async () => {
    try {
      setLoading(true)
      const [empRes, ljRes, meiosRes, regRes, horariosRes, campanhasRes] = await Promise.all([
        pb.collection('empresas').getFullList<Empresa>({ sort: 'cnpj' }),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo', expand: 'empresa_id' }),
        pb.collection('meios_pagamento').getFullList<MeioPagamento>({ sort: 'categoria,nome' }),
        pb.collection('regras').getFullList<Regra>({ sort: 'id_regra' }),
        listarTodosHorariosLojas(),
        listarCampanhas(),
      ])
      setEmpresas(empRes)
      setLojas(ljRes)
      setMeios(meiosRes)
      setRegras(regRes)
      setHorariosLojas(horariosRes)
      setCampanhas(campanhasRes)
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
          <TabsTrigger value="regras" className="text-xs">
            Motor de Regras
          </TabsTrigger>
        </TabsList>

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
                    <th className="p-3 text-center">GIS</th>
                    <th className="p-3 text-center">Módulos</th>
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
                      <td className="p-3 text-center font-mono">
                        {l.percentual_gis ? `${l.percentual_gis * 100}%` : '-'}
                      </td>
                      <td className="p-3 text-center space-x-1">
                        {l.modulo_telemetria && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-amber-700 border-amber-300"
                          >
                            Temperatura
                          </Badge>
                        )}
                        {l.modulo_fornecedor && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-pink-700 border-pink-300"
                          >
                            Fornecedor
                          </Badge>
                        )}
                        {!l.modulo_telemetria && !l.modulo_fornecedor && (
                          <span className="text-slate-400 text-[10px]">Padrão</span>
                        )}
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
                const salvo = await salvarHorarioLoja({
                  ...horarioEditando,
                  loja_id: horarioEditando.loja_id,
                  escala_tipo: horarioEditando.escala_tipo,
                })
                setHorariosLojas((prev) =>
                  prev.map((item) => (item.id === salvo.id ? salvo : item)),
                )
                sonnerToast.success('Horário da loja salvo com sucesso!')
                setModalHorarioAberto(false)
              } catch (err: any) {
                sonnerToast.error(err.message || 'Erro ao salvar horário da loja.')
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
                className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
              >
                Salvar Horário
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
    </div>
  )
}
export default AdminCadastros
