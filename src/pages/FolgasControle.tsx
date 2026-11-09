import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarCheck,
  Plus,
  Search,
  Filter,
  Trash2,
  Building,
  User,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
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
import type { Colaborador, FolgaMovimento, Loja, TipoMovimentoFolga } from '@/types'
import {
  listAllFolgas,
  listColaboradores,
  createFolgaMovimento,
  deleteFolgaMovimento,
  calcularSaldoFolgas,
} from '@/services/rh'
import { paraDataInput } from '@/lib/formatters'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'

export const FolgasControle: React.FC = () => {
  const { user, lojaAtiva, canAccessAllStores, lojasAutorizadas } = useAuth()
  const { toast } = useToast()

  const [movimentos, setMovimentos] = useState<FolgaMovimento[]>([])
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [filtroLoja, setFiltroLoja] = useFiltroPersistente<string>(
    'rh_folgas_controle',
    'loja',
    canAccessAllStores ? 'all' : lojaAtiva?.id || 'all',
  )

  useEffect(() => {
    if (!canAccessAllStores && lojaAtiva && filtroLoja === 'all') {
      setFiltroLoja(lojaAtiva.id)
    }
  }, [canAccessAllStores, lojaAtiva, filtroLoja, setFiltroLoja])
  const [filtroTipo, setFiltroTipo] = useFiltroPersistente<string>(
    'rh_folgas_controle',
    'tipo',
    'all',
  )
  const [filtroBusca, setFiltroBusca] = useFiltroPersistente<string>(
    'rh_folgas_controle',
    'busca',
    '',
  )

  // Modal Novo Movimento
  const [modalAberto, setModalAberto] = useState(false)
  const [formMovimento, setFormMovimento] = useState<Partial<FolgaMovimento>>({
    colaborador_id: '',
    tipo: 'Crédito de folga',
    qtd_dias: 1,
    data: new Date().toISOString().split('T')[0],
  })

  const carregarDados = async () => {
    try {
      setLoading(true)
      // No módulo de Controle de Folgas, exibir SOMENTE colaboradores com cargo_confianca = true
      // (funcionários comuns têm folga controlada via folha de ponto)
      const [allFolgas, colabsConfianca, listaLojas] = await Promise.all([
        listAllFolgas(),
        pb.collection('colaboradores').getFullList<Colaborador>({
          filter: "situacao = 'Ativo' && cargo_confianca = true",
          sort: 'nome_completo',
          expand: 'cargo_id,loja_atuante_id,loja_registro_id',
        }),
        pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
      ])

      // Filtra os movimentos para manter apenas os de colaboradores com cargo de confiança
      const idsConfianca = new Set(colabsConfianca.map((c) => c.id))
      const folgasFiltradas = allFolgas.filter((m) => {
        const colabId = m.colaborador_id || m.expand?.colaborador_id?.id
        return colabId ? idsConfianca.has(colabId) : false
      })

      setMovimentos(folgasFiltradas)
      setColaboradores(colabsConfianca)
      setLojas(listaLojas)
    } catch (err: any) {
      console.error('Erro ao carregar folgas:', err)
      toast({
        title: 'Erro ao carregar movimentações',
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

  // Filtragem local dos movimentos
  const movimentosFiltrados = movimentos.filter((m) => {
    const colab = m.expand?.colaborador_id
    if (filtroLoja !== 'all' && colab?.loja_atuante_id !== filtroLoja) {
      return false
    }
    if (filtroTipo !== 'all' && m.tipo !== filtroTipo) {
      return false
    }
    if (filtroBusca.trim()) {
      const b = filtroBusca.toLowerCase()
      const nomeMatch = colab?.nome_completo?.toLowerCase().includes(b)
      const motivoMatch = m.motivo?.toLowerCase().includes(b)
      if (!nomeMatch && !motivoMatch) return false
    }
    return true
  })

  // Cálculos globais
  const totaisGerais = calcularSaldoFolgas(movimentosFiltrados)

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formMovimento.colaborador_id || !formMovimento.data || !formMovimento.qtd_dias) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Selecione o colaborador, a data e a quantidade de dias.',
        variant: 'destructive',
      })
      return
    }

    try {
      await createFolgaMovimento({
        ...formMovimento,
        responsavel_id: user?.id,
      })
      toast({ title: 'Movimentação registrada com sucesso' })
      setModalAberto(false)
      setFormMovimento({
        colaborador_id: '',
        tipo: 'Crédito de folga',
        qtd_dias: 1,
        data: new Date().toISOString().split('T')[0],
      })
      carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao lançar folga',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleExcluir = async (id: string) => {
    if (!window.confirm('Deseja estornar/excluir este lançamento de folga?')) return
    try {
      await deleteFolgaMovimento(id)
      toast({ title: 'Movimento estornado' })
      setMovimentos(movimentos.filter((m) => m.id !== id))
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const formatarData = (d?: string) => {
    if (!d) return '-'
    try {
      const soData = d.split('T')[0].split(' ')[0]
      const [ano, mes, dia] = soData.split('-')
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
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarCheck className="w-6 h-6 text-amber-600" />
            Controle Geral de Folgas
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Livro de movimentações de folgas do Grupo MeC: créditos por escala/domingos, concessões,
            ajustes e saldos acumulados.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => {
            setFormMovimento({
              colaborador_id: '',
              tipo: 'Crédito de folga',
              qtd_dias: 1,
              data: new Date().toISOString().split('T')[0],
            })
            setModalAberto(true)
          }}
          className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Lançar Movimentação
        </Button>
      </div>

      {/* KPI Cards de Folgas */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Card className="border-slate-200 shadow-sm bg-amber-50/50 border-l-4 border-l-amber-600">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-amber-900 block">
              Saldo Total em Aberto
            </span>
            <span className="text-2xl font-bold text-amber-700 font-mono">
              {totaisGerais.saldoTotal} <span className="text-xs font-normal">dia(s)</span>
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600" />
              Total de Créditos
            </span>
            <span className="text-xl font-bold text-emerald-700 font-mono">
              +{totaisGerais.totalCreditos} <span className="text-xs font-normal">dias</span>
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
              <ArrowDownRight className="w-3.5 h-3.5 text-red-600" />
              Concessões (Usufruídas)
            </span>
            <span className="text-xl font-bold text-red-700 font-mono">
              -{totaisGerais.totalConcessoes} <span className="text-xs font-normal">dias</span>
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-3">
            <span className="text-[11px] font-semibold text-slate-600 block">
              Movimentações Filtradas
            </span>
            <span className="text-xl font-bold text-slate-800 font-mono">
              {movimentosFiltrados.length} <span className="text-xs font-normal">registros</span>
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card className="border-slate-200 shadow-sm bg-white">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <Input
                  placeholder="Nome do colaborador ou motivo..."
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
                  {canAccessAllStores && <SelectItem value="all">Todas as Lojas</SelectItem>}
                  {(canAccessAllStores ? lojas : lojasAutorizadas).map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Tipo de Movimento</Label>
              <Select value={filtroTipo} onValueChange={setFiltroTipo}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue placeholder="Todos os Tipos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os Tipos</SelectItem>
                  <SelectItem value="Crédito de folga">Crédito de folga (+)</SelectItem>
                  <SelectItem value="Concessão">Concessão (-)</SelectItem>
                  <SelectItem value="Ajuste">Ajuste (±)</SelectItem>
                  <SelectItem value="Cancelamento">Cancelamento (+)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Movimentos */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="p-4 pb-2 border-b border-slate-100 flex flex-row items-center justify-between">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
            <CalendarCheck className="w-4 h-4 text-amber-600" />
            Lançamentos de Folga ({movimentosFiltrados.length})
          </CardTitle>
          <span className="text-[11px] text-slate-500">
            Regra: Saldo = Σ movimentações (Crédito/Ajuste somam, Concessão desconta, Cancelamento
            estorna)
          </span>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="p-3">Data</th>
                <th className="p-3">Colaborador</th>
                <th className="p-3">Loja</th>
                <th className="p-3">Tipo</th>
                <th className="p-3 text-center">Quantidade</th>
                <th className="p-3">Motivo / Justificativa</th>
                <th className="p-3">Responsável</th>
                <th className="p-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Carregando livro de folgas...
                  </td>
                </tr>
              ) : movimentosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Nenhum movimento de folga encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                movimentosFiltrados.map((m) => {
                  const colab = m.expand?.colaborador_id
                  const isPositivo =
                    m.tipo === 'Crédito de folga' ||
                    m.tipo === 'Cancelamento' ||
                    (m.tipo === 'Ajuste' && m.qtd_dias > 0)
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-medium text-slate-800">
                        {formatarData(m.data)}
                      </td>
                      <td className="p-3">
                        <Link
                          to={`/rh/colaboradores/${colab?.id}`}
                          className="font-semibold text-slate-900 hover:text-amber-600 hover:underline"
                        >
                          {colab?.nome_completo || 'Colaborador não identificado'}
                        </Link>
                      </td>
                      <td className="p-3 text-slate-600">
                        {colab?.expand?.loja_atuante_id?.codigo || '-'}
                      </td>
                      <td className="p-3 text-slate-700 font-normal">
                        <span>{m.tipo}</span>
                      </td>
                      <td className="p-3 text-center font-bold font-mono">
                        <span className={isPositivo ? 'text-emerald-700' : 'text-red-700'}>
                          {isPositivo ? `+${Math.abs(m.qtd_dias)}` : `-${Math.abs(m.qtd_dias)}`} d
                        </span>
                      </td>
                      <td className="p-3 text-slate-700 max-w-xs">
                        <div className="font-medium">{m.motivo || '-'}</div>
                        {m.observacao && (
                          <div className="text-[10px] text-slate-400 truncate">{m.observacao}</div>
                        )}
                      </td>
                      <td className="p-3 text-slate-500 text-[11px]">
                        {m.expand?.responsavel_id?.name ||
                          m.expand?.responsavel_id?.email ||
                          'Sistema'}
                      </td>
                      <td className="p-3 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleExcluir(m.id)}
                          className="h-7 w-7 text-slate-400 hover:text-red-600"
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

      {/* Modal Lançar Folga */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">Lançar Movimento de Folga</DialogTitle>
            <DialogDescription className="text-xs">
              Selecione o colaborador e o tipo de movimento para atualizar o saldo.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSalvar} className="space-y-3 py-2">
            <div>
              <Label className="text-xs font-medium">Colaborador *</Label>
              <Select
                value={formMovimento.colaborador_id || ''}
                onValueChange={(v) => setFormMovimento({ ...formMovimento, colaborador_id: v })}
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {colaboradores.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_completo} ({c.expand?.loja_atuante_id?.codigo || 'Geral'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium">Tipo de Movimento *</Label>
              <Select
                value={formMovimento.tipo || 'Crédito de folga'}
                onValueChange={(v) =>
                  setFormMovimento({ ...formMovimento, tipo: v as TipoMovimentoFolga })
                }
              >
                <SelectTrigger className="text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Crédito de folga">Crédito de folga (+)</SelectItem>
                  <SelectItem value="Concessão">Concessão / Usufruída (-)</SelectItem>
                  <SelectItem value="Ajuste">Ajuste de saldo (±)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium">Data *</Label>
                <Input
                  type="date"
                  required
                  value={paraDataInput(formMovimento.data)}
                  onChange={(e) => setFormMovimento({ ...formMovimento, data: e.target.value })}
                  className="text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-medium">Qtd de Dias *</Label>
                <Input
                  type="number"
                  step="0.5"
                  required
                  value={formMovimento.qtd_dias ?? 1}
                  onChange={(e) =>
                    setFormMovimento({
                      ...formMovimento,
                      qtd_dias: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="text-xs mt-1 font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-medium">Motivo</Label>
              <Input
                placeholder="Ex: Trabalho em domingo, plantão, folga gozada"
                value={formMovimento.motivo || ''}
                onChange={(e) => setFormMovimento({ ...formMovimento, motivo: e.target.value })}
                className="text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-medium">Observações adicionais</Label>
              <Input
                placeholder="Detalhes ou justificativa"
                value={formMovimento.observacao || ''}
                onChange={(e) => setFormMovimento({ ...formMovimento, observacao: e.target.value })}
                className="text-xs mt-1"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                Salvar Movimento
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default FolgasControle
