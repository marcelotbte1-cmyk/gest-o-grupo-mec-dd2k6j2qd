import React, { useState, useEffect, useMemo } from 'react'
import {
  Wallet,
  Plus,
  Edit2,
  Trash2,
  Building2,
  Filter,
  Search,
  ChevronLeft,
  ChevronRight,
  History,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import type {
  Loja,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  MarcaDespesa,
} from '@/types'
import {
  listarDespesasGrupos,
  criarDespesaGrupo,
  atualizarDespesaGrupo,
  excluirDespesaGrupo,
  listarDespesasDescricoes,
  criarDespesaDescricao,
  atualizarDespesaDescricao,
  excluirDespesaDescricao,
  listarDespesasFornecedores,
  criarDespesaFornecedor,
  atualizarDespesaFornecedor,
  excluirDespesaFornecedor,
  listarLancamentosDespesas,
  salvarLancamentoDespesa,
  excluirLancamentoDespesa,
  identificarMarcaLoja,
  filtrarItensParaLoja,
} from '@/services/despesas'

const MESES = [
  { num: 1, nome: 'Janeiro' },
  { num: 2, nome: 'Fevereiro' },
  { num: 3, nome: 'Março' },
  { num: 4, nome: 'Abril' },
  { num: 5, nome: 'Maio' },
  { num: 6, nome: 'Junho' },
  { num: 7, nome: 'Julho' },
  { num: 8, nome: 'Agosto' },
  { num: 9, nome: 'Setembro' },
  { num: 10, nome: 'Outubro' },
  { num: 11, nome: 'Novembro' },
  { num: 12, nome: 'Dezembro' },
]

export const Despesas: React.FC = () => {
  const { user, perfil, canAccessAllStores } = useAuth()
  const { toast } = useToast()

  const podeGerenciar = perfil === 'Administrador' || perfil === 'Financeiro'

  // Abas principais
  const [abaAtiva, setAbaAtiva] = useState<'grade' | 'grupos' | 'descricoes' | 'fornecedores'>(
    'grade',
  )

  // Lojas
  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>('todas')

  // Competência
  const anoAtual = new Date().getFullYear()
  const mesAtual = new Date().getMonth() + 1
  const [anoSelecionado, setAnoSelecionado] = useState<number>(anoAtual)
  const [mesSelecionado, setMesSelecionado] = useState<number>(mesAtual)

  const competenciaSelecionada = `${anoSelecionado}-${String(mesSelecionado).padStart(2, '0')}`

  // Dados mestres
  const [grupos, setGrupos] = useState<DespesaGrupo[]>([])
  const [descricoes, setDescricoes] = useState<DespesaDescricao[]>([])
  const [fornecedores, setFornecedores] = useState<DespesaFornecedor[]>([])
  const [lancamentos, setLancamentos] = useState<DespesaLancamento[]>([])
  const [carregando, setCarregando] = useState<boolean>(true)

  // Filtros de busca
  const [buscaTexto, setBuscaTexto] = useState<string>('')
  const [grupoFiltroId, setGrupoFiltroId] = useState<string>('todos')

  // Modais de Lançamento
  const [modalLancamentoOpen, setModalLancamentoOpen] = useState<boolean>(false)
  const [lancamentoEdicao, setLancamentoEdicao] = useState<DespesaLancamento | null>(null)
  const [formLojaId, setFormLojaId] = useState<string>('')
  const [formGrupoId, setFormGrupoId] = useState<string>('')
  const [formDescricaoId, setFormDescricaoId] = useState<string>('')
  const [formFornecedorId, setFormFornecedorId] = useState<string>('')
  const [formValor, setFormValor] = useState<string>('')
  const [formObservacao, setFormObservacao] = useState<string>('')
  const [formMotivoAuditoria, setFormMotivoAuditoria] = useState<string>('')
  const [salvandoLancamento, setSalvandoLancamento] = useState<boolean>(false)

  // Modal Histórico de Auditoria
  const [modalAuditoriaOpen, setModalAuditoriaOpen] = useState<boolean>(false)
  const [lancamentoAuditoria, setLancamentoAuditoria] = useState<DespesaLancamento | null>(null)

  // Modais CRUD Grupos
  const [modalGrupoOpen, setModalGrupoOpen] = useState<boolean>(false)
  const [grupoEdicao, setGrupoEdicao] = useState<DespesaGrupo | null>(null)
  const [formGrupoNome, setFormGrupoNome] = useState<string>('')
  const [formGrupoMarca, setFormGrupoMarca] = useState<MarcaDespesa>('Cacau Show')
  const [formGrupoObs, setFormGrupoObs] = useState<string>('')

  // Modais CRUD Descrições
  const [modalDescricaoOpen, setModalDescricaoOpen] = useState<boolean>(false)
  const [descricaoEdicao, setDescricaoEdicao] = useState<DespesaDescricao | null>(null)
  const [formDescNome, setFormDescNome] = useState<string>('')
  const [formDescGrupoId, setFormDescGrupoId] = useState<string>('')
  const [formDescMarcas, setFormDescMarcas] = useState<string>('')
  const [formDescLojas, setFormDescLojas] = useState<string>('')
  const [formDescCodigos, setFormDescCodigos] = useState<string>('')
  const [formDescVariacoes, setFormDescVariacoes] = useState<string>('')

  // Modais CRUD Fornecedores
  const [modalFornecedorOpen, setModalFornecedorOpen] = useState<boolean>(false)
  const [fornecedorEdicao, setFornecedorEdicao] = useState<DespesaFornecedor | null>(null)
  const [formFornNome, setFormFornNome] = useState<string>('')
  const [formFornCnpj, setFormFornCnpj] = useState<string>('')
  const [formFornContato, setFormFornContato] = useState<string>('')
  const [formFornMarcas, setFormFornMarcas] = useState<string>('')
  const [formFornLojas, setFormFornLojas] = useState<string>('')
  const [formFornVariacoes, setFormFornVariacoes] = useState<string>('')

  // 1. Carregar Lojas
  useEffect(() => {
    async function carregarLojas() {
      try {
        const res = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
        const ativas = res.filter((l) => l.codigo !== 'RET')
        setLojas(ativas)
      } catch (err) {
        console.error('Erro ao carregar lojas:', err)
      }
    }
    carregarLojas()
  }, [])

  // 2. Carregar Cadastros Mestres e Lançamentos
  const carregarDados = async () => {
    setCarregando(true)
    try {
      const [grps, descs, forns, lancs] = await Promise.all([
        listarDespesasGrupos(),
        listarDespesasDescricoes(),
        listarDespesasFornecedores(),
        listarLancamentosDespesas(competenciaSelecionada),
      ])
      setGrupos(grps)
      setDescricoes(descs)
      setFornecedores(forns)
      setLancamentos(lancs)
    } catch (err) {
      console.error('Erro ao carregar dados de despesas:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os cadastros de despesas.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [competenciaSelecionada])

  // Loja objeto ativa para o formulário de lançamento
  const lojaFormObj = useMemo(() => {
    return lojas.find((l) => l.id === formLojaId) || null
  }, [lojas, formLojaId])

  // Regra central: grupos válidos para a marca da loja selecionada no form
  const gruposValidosParaLoja = useMemo(() => {
    if (!lojaFormObj) return grupos
    const marcaLoja = identificarMarcaLoja(lojaFormObj)
    return grupos.filter((g) => g.marca === marcaLoja || g.marca === 'Todas')
  }, [grupos, lojaFormObj])

  // Regra central: descrições válidas para a loja e grupo selecionados
  const descricoesValidasParaLoja = useMemo(() => {
    if (!lojaFormObj) return descricoes
    let filtradas = filtrarItensParaLoja(descricoes, lojaFormObj)
    if (formGrupoId) {
      const grpObj = grupos.find((g) => g.id === formGrupoId)
      filtradas = filtradas.filter(
        (d) =>
          d.grupo_id === formGrupoId ||
          (grpObj && d.grupos_nomes && d.grupos_nomes.includes(grpObj.nome)),
      )
    }
    return filtradas
  }, [descricoes, lojaFormObj, formGrupoId, grupos])

  // Regra central: fornecedores válidos para a loja
  const fornecedoresValidosParaLoja = useMemo(() => {
    if (!lojaFormObj) return fornecedores
    return filtrarItensParaLoja(fornecedores, lojaFormObj)
  }, [fornecedores, lojaFormObj])

  // Lançamentos filtrados na tabela da grade
  const lancamentosFiltrados = useMemo(() => {
    return lancamentos.filter((lanc) => {
      if (lojaSelecionadaId !== 'todas' && lanc.loja_id !== lojaSelecionadaId) {
        return false
      }
      if (grupoFiltroId !== 'todos' && lanc.grupo_id !== grupoFiltroId) {
        return false
      }
      if (buscaTexto.trim()) {
        const termo = buscaTexto.toLowerCase()
        const descNome = lanc.expand?.descricao_id?.descricao_padronizada?.toLowerCase() || ''
        const fornNome = (
          lanc.fornecedor_nome ||
          lanc.expand?.fornecedor_id?.nome_padronizado ||
          ''
        ).toLowerCase()
        const obs = (lanc.observacao || '').toLowerCase()
        const lojaNome = (lanc.expand?.loja_id?.nome || '').toLowerCase()
        const lojaCod = (lanc.expand?.loja_id?.codigo || '').toLowerCase()
        if (
          !descNome.includes(termo) &&
          !fornNome.includes(termo) &&
          !obs.includes(termo) &&
          !lojaNome.includes(termo) &&
          !lojaCod.includes(termo)
        ) {
          return false
        }
      }
      return true
    })
  }, [lancamentos, lojaSelecionadaId, grupoFiltroId, buscaTexto])

  // Matriz Loja × Grupo para visualização consolidada
  const resumoPorLoja = useMemo(() => {
    const mapa = new Map<string, { loja: Loja; total: number; qtd: number }>()
    for (const l of lojas) {
      mapa.set(l.id, { loja: l, total: 0, qtd: 0 })
    }
    for (const lanc of lancamentos) {
      if (mapa.has(lanc.loja_id)) {
        const item = mapa.get(lanc.loja_id)!
        item.total += lanc.valor || 0
        item.qtd += 1
      }
    }
    return Array.from(mapa.values())
  }, [lojas, lancamentos])

  const totalGeralMes = useMemo(() => {
    return lancamentosFiltrados.reduce((acc, cur) => acc + (cur.valor || 0), 0)
  }, [lancamentosFiltrados])

  // Abertura do Modal de Lançamento
  const abrirNovoLancamento = () => {
    setLancamentoEdicao(null)
    const lojaInicialId =
      lojaSelecionadaId !== 'todas' ? lojaSelecionadaId : lojas.length > 0 ? lojas[0].id : ''
    setFormLojaId(lojaInicialId)
    setFormGrupoId('')
    setFormDescricaoId('')
    setFormFornecedorId('')
    setFormValor('')
    setFormObservacao('')
    setFormMotivoAuditoria('')
    setModalLancamentoOpen(true)
  }

  const abrirEdicaoLancamento = (lanc: DespesaLancamento) => {
    setLancamentoEdicao(lanc)
    setFormLojaId(lanc.loja_id)
    setFormGrupoId(lanc.grupo_id)
    setFormDescricaoId(lanc.descricao_id)
    setFormFornecedorId(lanc.fornecedor_id || '')
    setFormValor(lanc.valor ? String(lanc.valor) : '')
    setFormObservacao(lanc.observacao || '')
    setFormMotivoAuditoria('')
    setModalLancamentoOpen(true)
  }

  const handleSalvarLancamento = async () => {
    if (!formLojaId || !formGrupoId || !formDescricaoId) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Selecione a loja, o grupo e a descrição da despesa.',
        variant: 'destructive',
      })
      return
    }

    const valorNum = parseFloat(formValor.replace(/\./g, '').replace(',', '.'))
    if (isNaN(valorNum) || valorNum <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe um valor maior que zero.',
        variant: 'destructive',
      })
      return
    }

    if (lancamentoEdicao && !formMotivoAuditoria.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description: 'Para editar um lançamento existente, informe o motivo para a auditoria.',
        variant: 'destructive',
      })
      return
    }

    setSalvandoLancamento(true)
    try {
      const fornObj = fornecedores.find((f) => f.id === formFornecedorId)
      await salvarLancamentoDespesa({
        id: lancamentoEdicao?.id,
        loja_id: formLojaId,
        competencia: competenciaSelecionada,
        grupo_id: formGrupoId,
        descricao_id: formDescricaoId,
        fornecedor_id: formFornecedorId || undefined,
        fornecedor_nome: fornObj?.nome_padronizado || undefined,
        valor: valorNum,
        observacao: formObservacao,
        usuario_id: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        motivo_auditoria: formMotivoAuditoria,
      })

      toast({
        title: lancamentoEdicao ? 'Lançamento atualizado' : 'Lançamento registrado',
        description: `Despesa gravada com sucesso para ${competenciaSelecionada}.`,
      })

      setModalLancamentoOpen(false)
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Não foi possível gravar o lançamento.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLancamento(false)
    }
  }

  const handleExcluirLancamento = async (lanc: DespesaLancamento) => {
    const confirmacao = window.confirm(
      `Deseja realmente excluir a despesa de R$ ${lanc.valor.toFixed(2)}? Uma trilha de auditoria será registrada.`,
    )
    if (!confirmacao) return

    const motivo = window.prompt('Informe a justificativa da exclusão para registro na auditoria:')
    if (!motivo) {
      toast({
        title: 'Exclusão cancelada',
        description: 'A justificativa é obrigatória para a auditoria.',
      })
      return
    }

    try {
      await excluirLancamentoDespesa(
        lanc.id,
        user?.id,
        user?.name || user?.email || 'Usuário',
        motivo,
      )
      toast({
        title: 'Lançamento excluído',
        description: 'Despesa removida com registro na trilha de auditoria.',
      })
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir',
        description: err?.message || 'Falha ao remover lançamento.',
        variant: 'destructive',
      })
    }
  }

  // Formatação em BRL
  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto pb-12">
      {/* CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-amber-600" />
            <h1 className="text-lg font-bold text-slate-900">Despesas e Fornecedores por Loja</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestão mensal de despesas operacionais por competência e loja, vinculadas a marcas,
            grupos e fornecedores unificados.
          </p>
        </div>

        {/* Competência e Ação */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor Mês */}
          <div className="w-36">
            <Select
              value={String(mesSelecionado)}
              onValueChange={(v) => setMesSelecionado(parseInt(v, 10))}
            >
              <SelectTrigger className="h-9 text-xs bg-white">
                <SelectValue placeholder="Mês" />
              </SelectTrigger>
              <SelectContent>
                {MESES.map((m) => (
                  <SelectItem key={m.num} value={String(m.num)} className="text-xs">
                    {m.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Seletor Ano */}
          <div className="flex items-center border border-slate-200 rounded-lg bg-white h-9 px-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-600 hover:text-slate-900"
              onClick={() => setAnoSelecionado((a) => a - 1)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-xs font-bold px-2 text-slate-800">{anoSelecionado}</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-600 hover:text-slate-900"
              onClick={() => setAnoSelecionado((a) => a + 1)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {podeGerenciar && (
            <Button
              onClick={abrirNovoLancamento}
              className="text-xs h-9 gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-medium"
            >
              <Plus className="w-4 h-4" />
              Lançar Despesa
            </Button>
          )}
        </div>
      </div>

      {/* NAVEGAÇÃO ENTRE ABAS */}
      <div className="flex border-b border-slate-200 gap-2 text-xs">
        <button
          type="button"
          onClick={() => setAbaAtiva('grade')}
          className={`py-2 px-3 font-semibold border-b-2 transition-colors ${
            abaAtiva === 'grade'
              ? 'border-amber-600 text-amber-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Grade Mensal ({competenciaSelecionada})
        </button>

        {podeGerenciar && (
          <>
            <button
              type="button"
              onClick={() => setAbaAtiva('grupos')}
              className={`py-2 px-3 font-semibold border-b-2 transition-colors ${
                abaAtiva === 'grupos'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Grupos de Despesas ({grupos.length})
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('descricoes')}
              className={`py-2 px-3 font-semibold border-b-2 transition-colors ${
                abaAtiva === 'descricoes'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Descrições ({descricoes.length})
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('fornecedores')}
              className={`py-2 px-3 font-semibold border-b-2 transition-colors ${
                abaAtiva === 'fornecedores'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Fornecedores ({fornecedores.length})
            </button>
          </>
        )}
      </div>

      {/* CONTEÚDO: ABA 1 - GRADE MENSAL DE LANÇAMENTOS */}
      {abaAtiva === 'grade' && (
        <div className="space-y-4">
          {/* CARDS DE RESUMO CONSOLIDADO POR LOJA (TEXTO LINEAR SEM BADGES) */}
          <div className="bg-white p-3.5 rounded-lg border border-slate-200">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Resumo por Loja — Competência {competenciaSelecionada}
              </span>
              <span className="text-xs font-mono font-bold text-amber-900">
                Total Geral: {formatBRL(totalGeralMes)} ({lancamentosFiltrados.length} lançamentos)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 text-xs">
              {resumoPorLoja.map((item) => (
                <div
                  key={item.loja.id}
                  onClick={() =>
                    setLojaSelecionadaId(
                      lojaSelecionadaId === item.loja.id ? 'todas' : item.loja.id,
                    )
                  }
                  className={`p-2 rounded border cursor-pointer transition-colors ${
                    lojaSelecionadaId === item.loja.id
                      ? 'bg-amber-50 border-amber-300 font-semibold'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-[11px] text-slate-600 truncate">{item.loja.codigo}</div>
                  <div className="text-xs font-bold text-slate-900 font-mono mt-0.5">
                    {formatBRL(item.total)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{item.qtd} despesas</div>
                </div>
              ))}
            </div>
          </div>

          {/* FILTROS DA LISTA */}
          <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-lg border border-slate-200 text-xs">
            {/* Seletor Loja */}
            <div className="w-52">
              <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
                <SelectTrigger className="h-8 text-xs bg-white">
                  <SelectValue placeholder="Todas as Lojas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas" className="text-xs">
                    Todas as Lojas
                  </SelectItem>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs">
                      {l.codigo} — {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Seletor Grupo */}
            <div className="w-52">
              <Select value={grupoFiltroId} onValueChange={setGrupoFiltroId}>
                <SelectTrigger className="h-8 text-xs bg-white">
                  <SelectValue placeholder="Todos os Grupos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos" className="text-xs">
                    Todos os Grupos
                  </SelectItem>
                  {grupos.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.nome} ({g.marca})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Busca textual */}
            <div className="flex-1 min-w-[200px] relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                type="text"
                placeholder="Buscar por descrição, fornecedor ou observação..."
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          {/* TABELA DE LANÇAMENTOS (TEXTO LINEAR SEM BADGES) */}
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="p-2.5 font-semibold">Loja</th>
                    <th className="p-2.5 font-semibold">Grupo</th>
                    <th className="p-2.5 font-semibold">Descrição da Despesa</th>
                    <th className="p-2.5 font-semibold">Fornecedor</th>
                    <th className="p-2.5 font-semibold text-right">Valor (R$)</th>
                    <th className="p-2.5 font-semibold">Observação</th>
                    <th className="p-2.5 font-semibold">Auditoria</th>
                    {podeGerenciar && <th className="p-2.5 font-semibold text-center">Ações</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {carregando ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500">
                        Carregando despesas da competência...
                      </td>
                    </tr>
                  ) : lancamentosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500">
                        Nenhum lançamento de despesa registrado para {competenciaSelecionada} nos
                        filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    lancamentosFiltrados.map((lanc) => {
                      const lojaObj = lanc.expand?.loja_id
                      const grupoObj = lanc.expand?.grupo_id
                      const descObj = lanc.expand?.descricao_id
                      const fornNome =
                        lanc.fornecedor_nome || lanc.expand?.fornecedor_id?.nome_padronizado || '—'
                      const qtdAuditoria = lanc.historico_auditoria?.length || 0

                      return (
                        <tr key={lanc.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-medium text-slate-900 whitespace-nowrap">
                            {lojaObj?.codigo || '—'}
                          </td>
                          <td className="p-2.5 text-slate-700 whitespace-nowrap">
                            {grupoObj?.nome || '—'}
                          </td>
                          <td className="p-2.5 font-medium text-slate-900">
                            {descObj?.descricao_padronizada || '—'}
                          </td>
                          <td className="p-2.5 text-slate-700">{fornNome}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            {formatBRL(lanc.valor)}
                          </td>
                          <td
                            className="p-2.5 text-slate-600 max-w-xs truncate"
                            title={lanc.observacao}
                          >
                            {lanc.observacao || '—'}
                          </td>
                          <td className="p-2.5 text-slate-500 whitespace-nowrap">
                            {qtdAuditoria > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setLancamentoAuditoria(lanc)
                                  setModalAuditoriaOpen(true)
                                }}
                                className="text-[11px] text-blue-700 hover:underline flex items-center gap-1"
                              >
                                <History className="w-3 h-3" />
                                {qtdAuditoria} alteração(ões)
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Sem alterações</span>
                            )}
                          </td>
                          {podeGerenciar && (
                            <td className="p-2.5 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => abrirEdicaoLancamento(lanc)}
                                  className="h-7 w-7 text-slate-600 hover:text-slate-900"
                                  title="Editar despesa"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleExcluirLancamento(lanc)}
                                  className="h-7 w-7 text-rose-600 hover:text-rose-800"
                                  title="Excluir despesa"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CONTEÚDO: ABA 2 - GRUPOS DE DESPESAS */}
      {abaAtiva === 'grupos' && podeGerenciar && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-3 rounded-lg border border-slate-200">
            <span className="text-xs text-slate-600">
              Grupos cadastrados vinculados a marcas específicas ou válidos para todas.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setGrupoEdicao(null)
                setFormGrupoNome('')
                setFormGrupoMarca('Cacau Show')
                setFormGrupoObs('')
                setModalGrupoOpen(true)
              }}
              className="text-xs h-8 gap-1 bg-amber-600 hover:bg-amber-700 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Grupo
            </Button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 font-semibold">Nome do Grupo</th>
                  <th className="p-2.5 font-semibold">Marca Vinculada</th>
                  <th className="p-2.5 font-semibold">Observações</th>
                  <th className="p-2.5 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grupos.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-medium text-slate-900">{g.nome}</td>
                    <td className="p-2.5 text-slate-700">{g.marca}</td>
                    <td className="p-2.5 text-slate-600">{g.observacoes || '—'}</td>
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setGrupoEdicao(g)
                            setFormGrupoNome(g.nome)
                            setFormGrupoMarca(g.marca)
                            setFormGrupoObs(g.observacoes || '')
                            setModalGrupoOpen(true)
                          }}
                          className="h-7 w-7 text-slate-600 hover:text-slate-900"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            if (window.confirm(`Excluir o grupo ${g.nome}?`)) {
                              await excluirDespesaGrupo(g.id)
                              carregarDados()
                            }
                          }}
                          className="h-7 w-7 text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTEÚDO: ABA 3 - DESCRIÇÕES DE DESPESAS */}
      {abaAtiva === 'descricoes' && podeGerenciar && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-3 rounded-lg border border-slate-200">
            <span className="text-xs text-slate-600">
              Descrições padronizadas associadas a grupos, marcas e lojas aplicáveis.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setDescricaoEdicao(null)
                setFormDescNome('')
                setFormDescGrupoId(grupos[0]?.id || '')
                setFormDescMarcas('')
                setFormDescLojas('')
                setFormDescCodigos('')
                setFormDescVariacoes('')
                setModalDescricaoOpen(true)
              }}
              className="text-xs h-8 gap-1 bg-amber-600 hover:bg-amber-700 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Descrição
            </Button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 font-semibold">Descrição Padronizada</th>
                  <th className="p-2.5 font-semibold">Grupo(s)</th>
                  <th className="p-2.5 font-semibold">Marcas</th>
                  <th className="p-2.5 font-semibold">Lojas</th>
                  <th className="p-2.5 font-semibold">Cód. Original</th>
                  <th className="p-2.5 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {descricoes.map((d) => {
                  const grpNome = d.grupos_nomes?.join(', ') || d.expand?.grupo_id?.nome || '—'
                  const marcasStr = d.marcas?.join(', ') || 'Todas'
                  const lojasStr = d.lojas_codigos?.join(', ') || 'Todas'

                  return (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="p-2.5 font-medium text-slate-900">
                        {d.descricao_padronizada}
                      </td>
                      <td className="p-2.5 text-slate-700">{grpNome}</td>
                      <td className="p-2.5 text-slate-700">{marcasStr}</td>
                      <td className="p-2.5 text-slate-700">{lojasStr}</td>
                      <td className="p-2.5 text-slate-500 font-mono">
                        {d.codigos_originais || '—'}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setDescricaoEdicao(d)
                              setFormDescNome(d.descricao_padronizada)
                              setFormDescGrupoId(d.grupo_id || '')
                              setFormDescMarcas(d.marcas?.join(', ') || '')
                              setFormDescLojas(d.lojas_codigos?.join(', ') || '')
                              setFormDescCodigos(d.codigos_originais || '')
                              setFormDescVariacoes(d.variacoes_encontradas || '')
                              setModalDescricaoOpen(true)
                            }}
                            className="h-7 w-7 text-slate-600 hover:text-slate-900"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={async () => {
                              if (
                                window.confirm(`Excluir a descrição ${d.descricao_padronizada}?`)
                              ) {
                                await excluirDespesaDescricao(d.id)
                                carregarDados()
                              }
                            }}
                            className="h-7 w-7 text-rose-600 hover:text-rose-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTEÚDO: ABA 4 - FORNECEDORES */}
      {abaAtiva === 'fornecedores' && podeGerenciar && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-3 rounded-lg border border-slate-200">
            <span className="text-xs text-slate-600">
              Fornecedores pré-cadastrados com variações originais preservadas para auditoria.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setFornecedorEdicao(null)
                setFormFornNome('')
                setFormFornCnpj('')
                setFormFornContato('')
                setFormFornMarcas('')
                setFormFornLojas('')
                setFormFornVariacoes('')
                setModalFornecedorOpen(true)
              }}
              className="text-xs h-8 gap-1 bg-amber-600 hover:bg-amber-700 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Fornecedor
            </Button>
          </div>

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2.5 font-semibold">Nome Padronizado</th>
                  <th className="p-2.5 font-semibold">CNPJ</th>
                  <th className="p-2.5 font-semibold">Marcas</th>
                  <th className="p-2.5 font-semibold">Lojas</th>
                  <th className="p-2.5 font-semibold">Variações Encontradas</th>
                  <th className="p-2.5 font-semibold text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fornecedores.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50">
                    <td className="p-2.5 font-medium text-slate-900">{f.nome_padronizado}</td>
                    <td className="p-2.5 text-slate-600 font-mono">{f.cnpj || '—'}</td>
                    <td className="p-2.5 text-slate-700">{f.marcas?.join(', ') || 'Todas'}</td>
                    <td className="p-2.5 text-slate-700">
                      {f.lojas_codigos?.join(', ') || 'Todas'}
                    </td>
                    <td
                      className="p-2.5 text-slate-500 max-w-xs truncate"
                      title={f.variacoes_encontradas}
                    >
                      {f.variacoes_encontradas || '—'}
                    </td>
                    <td className="p-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setFornecedorEdicao(f)
                            setFormFornNome(f.nome_padronizado)
                            setFormFornCnpj(f.cnpj || '')
                            setFormFornContato(f.contato || '')
                            setFormFornMarcas(f.marcas?.join(', ') || '')
                            setFormFornLojas(f.lojas_codigos?.join(', ') || '')
                            setFormFornVariacoes(f.variacoes_encontradas || '')
                            setModalFornecedorOpen(true)
                          }}
                          className="h-7 w-7 text-slate-600 hover:text-slate-900"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            if (window.confirm(`Excluir fornecedor ${f.nome_padronizado}?`)) {
                              await excluirDespesaFornecedor(f.id)
                              carregarDados()
                            }
                          }}
                          className="h-7 w-7 text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: LANÇAMENTO / EDIÇÃO DE DESPESA */}
      <Dialog open={modalLancamentoOpen} onOpenChange={setModalLancamentoOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {lancamentoEdicao ? 'Editar Lançamento de Despesa' : 'Novo Lançamento de Despesa'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3.5 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Loja</Label>
              <Select
                value={formLojaId}
                onValueChange={(val) => {
                  setFormLojaId(val)
                  setFormGrupoId('')
                  setFormDescricaoId('')
                  setFormFornecedorId('')
                }}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione a loja" />
                </SelectTrigger>
                <SelectContent>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs">
                      {l.codigo} — {l.nome} ({identificarMarcaLoja(l)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Grupo de Despesas (válido para {identificarMarcaLoja(lojaFormObj)})
              </Label>
              <Select
                value={formGrupoId}
                onValueChange={(val) => {
                  setFormGrupoId(val)
                  setFormDescricaoId('')
                }}
                disabled={!formLojaId}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione o grupo" />
                </SelectTrigger>
                <SelectContent>
                  {gruposValidosParaLoja.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Descrição da Despesa
              </Label>
              <Select
                value={formDescricaoId}
                onValueChange={setFormDescricaoId}
                disabled={!formLojaId || !formGrupoId}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione a descrição" />
                </SelectTrigger>
                <SelectContent>
                  {descricoesValidasParaLoja.map((d) => (
                    <SelectItem key={d.id} value={d.id} className="text-xs">
                      {d.descricao_padronizada}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Fornecedor (Opcional)
              </Label>
              <Select
                value={formFornecedorId}
                onValueChange={setFormFornecedorId}
                disabled={!formLojaId}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione ou deixe sem fornecedor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="" className="text-xs">
                    (Sem fornecedor vinculado)
                  </SelectItem>
                  {fornecedoresValidosParaLoja.map((f) => (
                    <SelectItem key={f.id} value={f.id} className="text-xs">
                      {f.nome_padronizado} {f.cnpj ? `(${f.cnpj})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Valor (R$)</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="Ex: 1500.50"
                value={formValor}
                onChange={(e) => setFormValor(e.target.value)}
                className="h-8 text-xs font-mono font-bold mt-1"
              />
            </div>

            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Observação</Label>
              <Input
                type="text"
                placeholder="Ex: NF 1234, boleto ref. manutenção..."
                value={formObservacao}
                onChange={(e) => setFormObservacao(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            {lancamentoEdicao && (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-950">
                <Label className="text-[11px] font-bold text-amber-950 block">
                  Justificativa da Edição (Auditoria) *
                </Label>
                <Input
                  type="text"
                  placeholder="Informe o motivo da alteração de valor/dados..."
                  value={formMotivoAuditoria}
                  onChange={(e) => setFormMotivoAuditoria(e.target.value)}
                  className="h-8 text-xs bg-white mt-1 border-amber-300"
                />
                <span className="text-[10px] text-amber-800 block mt-1">
                  Valor anterior: R$ {lancamentoEdicao.valor.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalLancamentoOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleSalvarLancamento}
              disabled={salvandoLancamento}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              {salvandoLancamento ? 'Salvando...' : 'Salvar Despesa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: HISTÓRICO DE AUDITORIA DO LANÇAMENTO */}
      <Dialog open={modalAuditoriaOpen} onOpenChange={setModalAuditoriaOpen}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              Trilha de Auditoria do Lançamento
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 py-2 max-h-72 overflow-y-auto">
            {lancamentoAuditoria?.historico_auditoria &&
            lancamentoAuditoria.historico_auditoria.length > 0 ? (
              lancamentoAuditoria.historico_auditoria.map((item, idx) => (
                <div
                  key={idx}
                  className="p-2.5 bg-slate-50 border border-slate-200 rounded space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {item.usuario_nome || 'Usuário'}
                    </span>
                    <span>{new Date(item.data).toLocaleString('pt-BR')}</span>
                  </div>
                  <div className="text-slate-700 text-xs">{item.detalhes}</div>
                  {item.valor_anterior !== undefined && (
                    <div className="text-[10px] text-slate-500 font-mono">
                      Valor anterior: R$ {item.valor_anterior.toFixed(2)} → Novo: R${' '}
                      {(item.valor_novo || 0).toFixed(2)}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="text-slate-500 text-center py-4">Nenhum evento registrado.</p>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalAuditoriaOpen(false)}
              className="text-xs h-8"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CRUD GRUPO */}
      <Dialog open={modalGrupoOpen} onOpenChange={setModalGrupoOpen}>
        <DialogContent className="max-w-sm text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {grupoEdicao ? 'Editar Grupo' : 'Novo Grupo de Despesas'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Nome do Grupo</Label>
              <Input
                type="text"
                placeholder="Ex: Custo de ocupação"
                value={formGrupoNome}
                onChange={(e) => setFormGrupoNome(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Marca Vinculada</Label>
              <Select
                value={formGrupoMarca}
                onValueChange={(v) => setFormGrupoMarca(v as MarcaDespesa)}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Cacau Show" className="text-xs">
                    Cacau Show
                  </SelectItem>
                  <SelectItem value="Havaianas" className="text-xs">
                    Havaianas
                  </SelectItem>
                  <SelectItem value="Pingo Doce" className="text-xs">
                    Pingo Doce
                  </SelectItem>
                  <SelectItem value="Under Down" className="text-xs">
                    Under Down
                  </SelectItem>
                  <SelectItem value="Todas" className="text-xs">
                    Todas as Marcas
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Observações</Label>
              <Input
                type="text"
                value={formGrupoObs}
                onChange={(e) => setFormGrupoObs(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalGrupoOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!formGrupoNome.trim()) return
                if (grupoEdicao) {
                  await atualizarDespesaGrupo(grupoEdicao.id, {
                    nome: formGrupoNome,
                    marca: formGrupoMarca,
                    observacoes: formGrupoObs,
                  })
                } else {
                  await criarDespesaGrupo({
                    nome: formGrupoNome,
                    marca: formGrupoMarca,
                    observacoes: formGrupoObs,
                  })
                }
                setModalGrupoOpen(false)
                carregarDados()
              }}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CRUD DESCRIÇÃO */}
      <Dialog open={modalDescricaoOpen} onOpenChange={setModalDescricaoOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {descricaoEdicao ? 'Editar Descrição de Despesa' : 'Nova Descrição de Despesa'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Descrição Padronizada
              </Label>
              <Input
                type="text"
                placeholder="Ex: Aluguel fixo Loja"
                value={formDescNome}
                onChange={(e) => setFormDescNome(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Grupo Principal</Label>
              <Select value={formDescGrupoId} onValueChange={setFormDescGrupoId}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione o grupo" />
                </SelectTrigger>
                <SelectContent>
                  {grupos.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.nome} ({g.marca})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Marcas Aplicáveis (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: Cacau Show, Havaianas"
                value={formDescMarcas}
                onChange={(e) => setFormDescMarcas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Lojas Aplicáveis (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: L1, L2, L4, L5"
                value={formDescLojas}
                onChange={(e) => setFormDescLojas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Códigos Originais</Label>
              <Input
                type="text"
                placeholder="Ex: 600"
                value={formDescCodigos}
                onChange={(e) => setFormDescCodigos(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Variações Encontradas (Auditoria)
              </Label>
              <Input
                type="text"
                placeholder="Ex: Aluguel Fixo; Aluguel minimo"
                value={formDescVariacoes}
                onChange={(e) => setFormDescVariacoes(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalDescricaoOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!formDescNome.trim()) return
                const marcasArr = formDescMarcas
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                const lojasArr = formDescLojas
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)

                if (descricaoEdicao) {
                  await atualizarDespesaDescricao(descricaoEdicao.id, {
                    descricao_padronizada: formDescNome,
                    grupo_id: formDescGrupoId || null,
                    marcas: marcasArr,
                    lojas_codigos: lojasArr,
                    codigos_originais: formDescCodigos,
                    variacoes_encontradas: formDescVariacoes,
                  })
                } else {
                  await criarDespesaDescricao({
                    descricao_padronizada: formDescNome,
                    grupo_id: formDescGrupoId || null,
                    marcas: marcasArr,
                    lojas_codigos: lojasArr,
                    codigos_originais: formDescCodigos,
                    variacoes_encontradas: formDescVariacoes,
                  })
                }
                setModalDescricaoOpen(false)
                carregarDados()
              }}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CRUD FORNECEDOR */}
      <Dialog open={modalFornecedorOpen} onOpenChange={setModalFornecedorOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              {fornecedorEdicao ? 'Editar Fornecedor' : 'Novo Fornecedor'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Nome Padronizado / Razão Social
              </Label>
              <Input
                type="text"
                placeholder="Ex: NOBELPACK EMBALAGENS"
                value={formFornNome}
                onChange={(e) => setFormFornNome(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">CNPJ (Opcional)</Label>
              <Input
                type="text"
                placeholder="00.000.000/0000-00"
                value={formFornCnpj}
                onChange={(e) => setFormFornCnpj(e.target.value)}
                className="h-8 text-xs mt-1 font-mono"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">Contato / Telefone</Label>
              <Input
                type="text"
                placeholder="Ex: (12) 3600-0000"
                value={formFornContato}
                onChange={(e) => setFormFornContato(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Marcas (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: Cacau Show, Havaianas"
                value={formFornMarcas}
                onChange={(e) => setFormFornMarcas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Lojas (separadas por vírgula)
              </Label>
              <Input
                type="text"
                placeholder="Ex: L1, L2, L5"
                value={formFornLojas}
                onChange={(e) => setFormFornLojas(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-slate-700">
                Variações Encontradas (Auditoria)
              </Label>
              <Input
                type="text"
                placeholder="Ex: NOBEL PACK; NOBELPACK EMBALAGENS LTDA"
                value={formFornVariacoes}
                onChange={(e) => setFormFornVariacoes(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalFornecedorOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                if (!formFornNome.trim()) return
                const marcasArr = formFornMarcas
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                const lojasArr = formFornLojas
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)

                if (fornecedorEdicao) {
                  await atualizarDespesaFornecedor(fornecedorEdicao.id, {
                    nome_padronizado: formFornNome,
                    cnpj: formFornCnpj,
                    contato: formFornContato,
                    marcas: marcasArr,
                    lojas_codigos: lojasArr,
                    variacoes_encontradas: formFornVariacoes,
                  })
                } else {
                  await criarDespesaFornecedor({
                    nome_padronizado: formFornNome,
                    cnpj: formFornCnpj,
                    contato: formFornContato,
                    marcas: marcasArr,
                    lojas_codigos: lojasArr,
                    variacoes_encontradas: formFornVariacoes,
                  })
                }
                setModalFornecedorOpen(false)
                carregarDados()
              }}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Despesas
