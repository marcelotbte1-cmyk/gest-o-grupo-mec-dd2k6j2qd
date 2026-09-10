import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  Plus,
  Search,
  Filter,
  Eye,
  EyeOff,
  UserCheck,
  Building,
  Briefcase,
  Calendar,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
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
import type { Cargo, Colaborador, Loja } from '@/types'
import { createColaborador, listCargos, listColaboradores } from '@/services/rh'

export const ColaboradoresLista: React.FC = () => {
  const { lojaAtiva, lojasAutorizadas, hasAccessRH, canViewSensibleRHData } = useAuth()
  const { toast } = useToast()

  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [cargos, setCargos] = useState<Cargo[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [filtroLoja, setFiltroLoja] = useState<string>('all')
  const [filtroSituacao, setFiltroSituacao] = useState<string>('all')
  const [filtroCargo, setFiltroCargo] = useState<string>('all')
  const [filtroBusca, setFiltroBusca] = useState<string>('')
  const [exibirDadosSensiveis, setExibirDadosSensiveis] = useState<boolean>(false)

  // Modal Novo Colaborador
  const [modalNovoAberto, setModalNovoAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // Form State
  const initialFormData: Partial<Colaborador> = {
    nome_completo: '',
    situacao: 'Ativo',
    cargo_id: '',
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
    nome_mae: '',
  }

  const [formData, setFormData] = useState<Partial<Colaborador>>(initialFormData)

  const carregarDados = async () => {
    try {
      setLoading(true)
      const [colabs, listaCargos, listaLojas] = await Promise.all([
        listColaboradores({
          lojaId: filtroLoja,
          situacao: filtroSituacao,
          cargoId: filtroCargo,
          busca: filtroBusca,
        }),
        listCargos(),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
      ])
      setColaboradores(colabs)
      setCargos(listaCargos)
      setLojas(listaLojas)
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
  }, [filtroLoja, filtroSituacao, filtroCargo, filtroBusca])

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

    try {
      setSalvando(true)
      await createColaborador({
        ...formData,
        nome_completo: formData.nome_completo.trim(),
        cpf: formData.cpf?.trim() || '',
        cep: formData.cep?.trim() || '',
      })
      toast({
        title: 'Colaborador cadastrado',
        description: `${formData.nome_completo} foi adicionado com sucesso.`,
      })
      setModalNovoAberto(false)
      setFormData(initialFormData)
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

  const mascararCpf = (cpf?: string) => {
    if (!cpf) return '-'
    if (canViewSensibleRHData && exibirDadosSensiveis) return cpf
    const limpo = cpf.replace(/\D/g, '')
    if (limpo.length === 11) {
      return `***.${limpo.substring(3, 6)}.${limpo.substring(6, 9)}-**`
    }
    return '***.***.***-**'
  }

  const formatarData = (d?: string) => {
    if (!d) return '-'
    try {
      const [ano, mes, dia] = d.split('T')[0].split('-')
      if (ano && mes && dia) return `${dia}/${mes}/${ano}`
      return new Date(d).toLocaleDateString('pt-BR')
    } catch (_) {
      return d
    }
  }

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
            <Badge
              variant="outline"
              className="text-xs bg-amber-50 text-amber-800 border-amber-300"
            >
              Cadastro Único
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastro mestre e unificado de pessoal do Grupo MeC. Todas as regras de contratos,
            folgas e férias estão vinculadas aqui.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canViewSensibleRHData && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExibirDadosSensiveis(!exibirDadosSensiveis)}
              className="text-xs text-slate-700 h-9"
              title="Alternar visibilidade de dados pessoais sensíveis"
            >
              {exibirDadosSensiveis ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 mr-1 text-slate-500" /> Mascarar CPF/Contatos
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 mr-1 text-amber-600" /> Ver Dados Sensíveis
                </>
              )}
            </Button>
          )}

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

          <Button
            size="sm"
            onClick={() => {
              setFormData({
                ...initialFormData,
                loja_atuante_id: lojaAtiva?.id || '',
                loja_registro_id: lojaAtiva?.id || '',
              })
              setModalNovoAberto(true)
            }}
            className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Novo Colaborador
          </Button>
        </div>
      </div>

      {/* Barra de Filtros */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  placeholder="Nome, CPF ou e-mail..."
                  value={filtroBusca}
                  onChange={(e) => setFiltroBusca(e.target.value)}
                  className="pl-8 text-xs h-8"
                />
              </div>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Loja</Label>
              <Select value={filtroLoja} onValueChange={setFiltroLoja}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as Lojas</SelectItem>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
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
                  <SelectItem value="Ativo">Ativo</SelectItem>
                  <SelectItem value="Inativo">Inativo</SelectItem>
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
                  {cargos.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista de Colaboradores */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-amber-600" />
            Colaboradores Encontrados ({colaboradores.length})
          </CardTitle>
          <span className="text-[11px] text-slate-500">
            Clique no colaborador para ver contratos, folgas, férias e documentos
          </span>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Nome Completo</th>
                <th className="p-3">Cargo</th>
                <th className="p-3">Loja Atuante / Registro</th>
                <th className="p-3">Admissão</th>
                <th className="p-3">CPF</th>
                <th className="p-3">Contato</th>
                <th className="p-3 text-center">Situação</th>
                <th className="p-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    Carregando quadro de colaboradores...
                  </td>
                </tr>
              ) : colaboradores.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    Nenhum colaborador encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                colaboradores.map((c) => (
                  <tr key={c.id} className="hover:bg-amber-50/40 transition-colors">
                    <td className="p-3 font-semibold text-slate-900">
                      <Link
                        to={`/rh/colaboradores/${c.id}`}
                        className="hover:text-amber-600 hover:underline flex items-center gap-1.5"
                      >
                        <span className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-[10px]">
                          {c.nome_completo?.[0] || 'C'}
                        </span>
                        <span>{c.nome_completo}</span>
                      </Link>
                    </td>
                    <td className="p-3 text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="w-3 h-3 text-slate-400" />
                        {c.expand?.cargo_id?.nome || '-'}
                      </span>
                    </td>
                    <td className="p-3 text-slate-600">
                      <div className="flex flex-col">
                        <span className="font-medium text-slate-800">
                          {c.expand?.loja_atuante_id?.codigo} -{' '}
                          {c.expand?.loja_atuante_id?.nome || 'Não informada'}
                        </span>
                        {c.loja_registro_id && c.loja_registro_id !== c.loja_atuante_id && (
                          <span className="text-[10px] text-amber-700">
                            Reg: {c.expand?.loja_registro_id?.codigo}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-slate-600 font-mono text-[11px]">
                      {formatarData(c.data_admissao)}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-600">
                      {mascararCpf(c.cpf)}
                    </td>
                    <td className="p-3 text-slate-600 text-[11px]">
                      {c.celular ? (
                        <span>{c.celular}</span>
                      ) : c.email ? (
                        <span className="truncate max-w-[120px] block">{c.email}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <Badge
                        variant={c.situacao === 'Ativo' ? 'default' : 'secondary'}
                        className={
                          c.situacao === 'Ativo'
                            ? 'bg-emerald-600 text-white text-[10px]'
                            : 'bg-slate-200 text-slate-700 text-[10px]'
                        }
                      >
                        {c.situacao}
                      </Badge>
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Formulário Completo de Cadastro de Colaborador */}
      <Dialog open={modalNovoAberto} onOpenChange={setModalNovoAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-amber-600" />
              Novo Colaborador (Cadastro Mestre)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Preencha os dados do colaborador. Nenhuma tabela filha repetirá nome/CPF/RG.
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
                    onValueChange={(v) => setFormData({ ...formData, situacao: v as any })}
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
                  <Label className="text-xs font-medium">Cargo</Label>
                  <Select
                    value={formData.cargo_id || ''}
                    onValueChange={(v) => setFormData({ ...formData, cargo_id: v })}
                  >
                    <SelectTrigger className="text-xs mt-1">
                      <SelectValue placeholder="Selecione o cargo" />
                    </SelectTrigger>
                    <SelectContent>
                      {cargos.map((cg) => (
                        <SelectItem key={cg.id} value={cg.id}>
                          {cg.nome}
                        </SelectItem>
                      ))}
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

            {/* Seção 2: Documentos Oficiais */}
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                2. Documentos Pessoais (Preservar formatação e zeros à esquerda)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <Label className="text-xs font-medium">CPF (Texto)</Label>
                  <Input
                    placeholder="000.000.000-00"
                    value={formData.cpf || ''}
                    onChange={(e) => setFormData({ ...formData, cpf: e.target.value })}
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
                    value={formData.data_admissao ? formData.data_admissao.split('T')[0] : ''}
                    onChange={(e) => setFormData({ ...formData, data_admissao: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Data de Nascimento</Label>
                  <Input
                    type="date"
                    value={formData.data_nascimento ? formData.data_nascimento.split('T')[0] : ''}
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
                  <Label className="text-xs font-medium">Contato de Emergência</Label>
                  <Input
                    placeholder="Nome e telefone"
                    value={formData.contato_emergencia || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, contato_emergencia: e.target.value })
                    }
                    className="text-xs mt-1"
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
                  <Label className="text-xs font-medium">CEP (Texto)</Label>
                  <Input
                    placeholder="12000-000"
                    value={formData.cep || ''}
                    onChange={(e) => setFormData({ ...formData, cep: e.target.value })}
                    className="text-xs mt-1 font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Label className="text-xs font-medium">Endereço (Rua, Av, Nº)</Label>
                  <Input
                    placeholder="Ex: Rua Barão da Pedra Negra, 120"
                    value={formData.endereco || ''}
                    onChange={(e) => setFormData({ ...formData, endereco: e.target.value })}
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
                    onChange={(e) => setFormData({ ...formData, bairro: e.target.value })}
                    className="text-xs mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-medium">Cidade</Label>
                  <Input
                    placeholder="Cidade"
                    value={formData.cidade || ''}
                    onChange={(e) => setFormData({ ...formData, cidade: e.target.value })}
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
    </div>
  )
}

export default ColaboradoresLista
