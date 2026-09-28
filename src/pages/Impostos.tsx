import React, { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type { Loja, Empresa } from '@/types'
import {
  carregarGradeCompletaImpostosLoja,
  salvarConfigFiscalLoja,
  type ResumoImpostosLoja,
} from '@/services/impostos'
import {
  Building2,
  FileSpreadsheet,
  AlertTriangle,
  Settings2,
  Calendar,
  DollarSign,
  TrendingUp,
  Percent,
  CheckCircle2,
  Clock,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'

export const Impostos: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, isAdmin } = useAuth()
  const { toast } = useToast()

  const [lojas, setLojas] = useState<Loja[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>('')
  const [loading, setLoading] = useState<boolean>(true)
  const [resumo, setResumo] = useState<ResumoImpostosLoja | null>(null)

  // Filtro de ano/competência
  const [anoFiltro, setAnoFiltro] = useState<string>('todos')

  // Modal de Configuração Fiscal
  const [modalConfigOpen, setModalConfigOpen] = useState(false)
  const [tetoConfig, setTetoConfig] = useState<string>('4800000')
  const [metaFiscalConfig, setMetaFiscalConfig] = useState<string>('0')
  const [fonteConfig, setFonteConfig] = useState<'metas' | 'fechamentos' | 'planilha'>('metas')
  const [salvandoConfig, setSalvandoConfig] = useState(false)

  // 1. Carrega lojas e empresas
  useEffect(() => {
    async function carregarCadastros() {
      try {
        const [lList, eList] = await Promise.all([
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
          pb.collection('empresas').getFullList<Empresa>({ sort: 'nome_fantasia' }),
        ])
        setLojas(lList)
        setEmpresas(eList)

        if (lojaAtiva?.id) {
          setLojaSelecionadaId(lojaAtiva.id)
        } else if (lList.length > 0) {
          setLojaSelecionadaId(lList[0].id)
        }
      } catch (err) {
        console.error('Erro ao carregar lojas e empresas:', err)
      }
    }
    carregarCadastros()
  }, [lojaAtiva])

  // 2. Carrega dados da loja selecionada
  const lojaAtual = useMemo(() => {
    return lojas.find((l) => l.id === lojaSelecionadaId) || lojas[0]
  }, [lojas, lojaSelecionadaId])

  const empresaAtual = useMemo(() => {
    if (!lojaAtual?.empresa_id) return null
    return empresas.find((e) => e.id === lojaAtual.empresa_id) || null
  }, [empresas, lojaAtual])

  const carregarDadosLoja = async () => {
    if (!lojaAtual) return
    setLoading(true)
    try {
      const res = await carregarGradeCompletaImpostosLoja(
        lojaAtual.id,
        lojaAtual.codigo,
        lojaAtual.nome,
        empresaAtual?.id,
        empresaAtual?.cnpj,
        empresaAtual?.razao_social,
      )
      setResumo(res)
      setTetoConfig(String(res.tetoRbt12 || 4800000))
      setMetaFiscalConfig(String(res.metaFiscal2026 || 0))
      setFonteConfig(res.fonteFaturamento || 'metas')
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar impostos',
        description: err.message || 'Falha ao buscar grade de tributos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (lojaAtual) {
      carregarDadosLoja()
    }
  }, [lojaAtual, empresaAtual])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const formatPct = (val: number) => {
    return `${(val || 0).toFixed(2).replace('.', ',')}%`
  }

  // Filtragem das linhas da grade
  const linhasFiltradas = useMemo(() => {
    if (!resumo) return []
    if (anoFiltro === 'todos') return resumo.linhas
    return resumo.linhas.filter((l) => String(l.ano) === anoFiltro)
  }, [resumo, anoFiltro])

  const anosDisponiveis = useMemo(() => {
    if (!resumo) return []
    const setAnos = new Set(resumo.linhas.map((l) => String(l.ano)))
    return Array.from(setAnos).sort()
  }, [resumo])

  // Salvar configurações fiscais (teto, meta fiscal e fonte)
  const handleSalvarConfig = async () => {
    if (!lojaAtual || !empresaAtual) return
    try {
      setSalvandoConfig(true)
      await salvarConfigFiscalLoja(empresaAtual.id, lojaAtual.id, 2026, {
        teto_rbt12: parseFloat(tetoConfig) || 4800000,
        meta_fiscal_anual: parseFloat(metaFiscalConfig) || 0,
        fonte_faturamento: fonteConfig,
      })
      toast({
        title: 'Configurações fiscais salvas',
        description: 'Teto, meta fiscal e fonte de faturamento atualizados com sucesso.',
      })
      setModalConfigOpen(false)
      await carregarDadosLoja()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar configurações',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSalvandoConfig(false)
    }
  }

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto pb-12">
      {/* CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-amber-600" />
            <h1 className="text-lg font-bold text-slate-900">Impostos — Simples Nacional</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestão de tributos mensais, DARF/DAS com vencimento dia 20 do mês subsequente, alíquotas
            efetivas e acompanhamento do RBT12 vs Teto de R$ 4,8M.
          </p>
        </div>

        {/* Seleção de Loja e Ações */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-60">
            <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
              <SelectTrigger className="text-xs h-9 bg-white font-medium">
                <SelectValue placeholder="Selecione a Loja" />
              </SelectTrigger>
              <SelectContent>
                {lojas.map((l) => (
                  <SelectItem key={l.id} value={l.id} className="text-xs">
                    {l.codigo} — {l.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-32">
            <Select value={anoFiltro} onValueChange={setAnoFiltro}>
              <SelectTrigger className="text-xs h-9 bg-white font-medium">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos" className="text-xs">
                  Todos os anos
                </SelectItem>
                {anosDisponiveis.map((a) => (
                  <SelectItem key={a} value={a} className="text-xs">
                    Ano {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={carregarDadosLoja}
            className="text-xs h-9 gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>

          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalConfigOpen(true)}
              className="text-xs h-9 gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Settings2 className="w-3.5 h-3.5 text-slate-500" />
              Configurar CNPJ
            </Button>
          )}
        </div>
      </div>

      {/* BLOCO DE INDICADORES RBT12, TETO E PARÂMETROS FISCAIS */}
      {resumo && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Card 1: RBT12 Acumulado */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              RBT12 Atual (Últimos 12 Meses)
            </span>
            <strong className="text-base font-bold text-slate-900 block mt-0.5">
              {formatBRL(resumo.rbt12Atual)}
            </strong>
            <span className="text-[10px] text-slate-500 block mt-1">
              Fonte:{' '}
              <span className="font-semibold text-slate-700 capitalize">
                {resumo.fonteFaturamento === 'metas' ? 'Metas Mensais' : 'Planilha Fiscal'}
              </span>
            </span>
          </div>

          {/* Card 2: Teto RBT12 R$ 4,8M */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              Teto Máximo RBT12 (Simples)
            </span>
            <strong className="text-base font-bold text-slate-900 block mt-0.5">
              {formatBRL(resumo.tetoRbt12)}
            </strong>
            <div className="mt-1 flex items-center justify-between text-[10px]">
              <span className="text-slate-500">Utilização do Teto:</span>
              <span
                className={`font-bold ${
                  resumo.percentualTetoUtilizado >= 90
                    ? 'text-rose-600'
                    : resumo.percentualTetoUtilizado >= 75
                      ? 'text-amber-600'
                      : 'text-emerald-700'
                }`}
              >
                {formatPct(resumo.percentualTetoUtilizado)}
              </span>
            </div>
          </div>

          {/* Card 3: Meta Fiscal 2026 */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              Meta Fiscal 2026
            </span>
            <strong className="text-base font-bold text-indigo-950 block mt-0.5">
              {formatBRL(resumo.metaFiscal2026)}
            </strong>
            <span
              className="text-[10px] text-slate-500 block mt-1 truncate"
              title={resumo.sociosParticipacao}
            >
              {resumo.sociosParticipacao
                ? `Sócios: ${resumo.sociosParticipacao}`
                : 'Planejamento anual'}
            </span>
          </div>

          {/* Card 4: Alíquota Média Efetiva */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              Alíquota Média no Período
            </span>
            <strong className="text-base font-bold text-slate-900 block mt-0.5">
              {formatPct(resumo.aliquotaMediaPeriodo)}
            </strong>
            <div className="mt-1 text-[10px] text-slate-500 flex items-center justify-between">
              <span>Total DARFs:</span>
              <span className="font-semibold text-slate-700">
                {formatBRL(resumo.totalImpostosPeriodo)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TABELA GRADE CNPJ / LOJA × COMPETÊNCIA */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-amber-600" />
              Grade Mensal de Faturamento, DARF e Alíquotas Efetivas
            </h2>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Loja: <strong>{lojaAtual?.codigo}</strong> — {lojaAtual?.nome} | CNPJ:{' '}
              <strong>{empresaAtual?.cnpj || 'Não vinculado'}</strong> (
              {empresaAtual?.razao_social || '—'})
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              Vencimento: Dia 20 (mês seguinte)
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-28">
                  Competência
                </th>
                <th className="p-2.5 text-center border-r border-slate-200 w-28">
                  Vencimento DARF
                </th>
                <th className="p-2.5 text-center border-r border-slate-200 w-24">Mês Pagto</th>
                <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                  Faturamento (R$)
                </th>
                <th className="p-2.5 text-center border-r border-slate-200 w-20">Fonte</th>
                <th className="p-2.5 text-right border-r border-slate-200 text-rose-900 font-bold">
                  Impostos / DARF (R$)
                </th>
                <th className="p-2.5 text-center border-r border-slate-200 font-bold bg-amber-50/50">
                  % Impostos ÷ Fat. (Derivado)
                </th>
                <th className="p-2.5 text-center border-r border-slate-200">
                  Média Móvel 12 Meses
                </th>
                <th className="p-2.5 text-right font-medium">RBT12 Acumulado (R$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {linhasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    Nenhum registro de imposto ou faturamento encontrado para esta loja.
                  </td>
                </tr>
              ) : (
                linhasFiltradas.map((l) => {
                  const dataParts = l.dataVencimento.split('-')
                  const dataVencBr =
                    dataParts.length === 3
                      ? `${dataParts[2]}/${dataParts[1]}/${dataParts[0]}`
                      : l.dataVencimento

                  const compParts = l.competencia.split('-')
                  const compBr =
                    compParts.length === 2 ? `${compParts[1]}/${compParts[0]}` : l.competencia
                  const pagtoBr =
                    l.mesPagamento.split('-').length === 2
                      ? `${l.mesPagamento.split('-')[1]}/${l.mesPagamento.split('-')[0]}`
                      : l.mesPagamento

                  return (
                    <tr key={l.competencia} className="transition-colors hover:bg-slate-50/70">
                      {/* Competência */}
                      <td className="p-2.5 font-semibold text-slate-900 border-r border-slate-200 sticky left-0 bg-inherit z-10">
                        {compBr}
                      </td>

                      {/* Vencimento DARF (Dia 20 mês seguinte) */}
                      <td className="p-2.5 text-center border-r border-slate-200 font-medium text-slate-700">
                        {dataVencBr}
                      </td>

                      {/* Mês Pagamento */}
                      <td className="p-2.5 text-center border-r border-slate-200 text-slate-500 font-mono text-[11px]">
                        {pagtoBr}
                      </td>

                      {/* Faturamento */}
                      <td className="p-2.5 text-right border-r border-slate-200 font-bold text-slate-900 font-mono">
                        {formatBRL(l.faturamento)}
                      </td>

                      {/* Fonte usada */}
                      <td className="p-2.5 text-center border-r border-slate-200">
                        <span
                          className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            l.fonteFaturamentoUsada === 'metas'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {l.fonteFaturamentoUsada === 'metas' ? 'Metas' : 'Planilha'}
                        </span>
                      </td>

                      {/* Impostos / DARF */}
                      <td className="p-2.5 text-right border-r border-slate-200 font-bold text-slate-800 font-mono">
                        {l.impostos > 0 ? formatBRL(l.impostos) : 'R$ 0,00'}
                      </td>

                      {/* % Impostos / Faturamento DERIVADO */}
                      <td className="p-2.5 text-center border-r border-slate-200 font-bold bg-amber-50/40 text-amber-950 font-mono">
                        {formatPct(l.percentualImpostos)}
                      </td>

                      {/* Média Móvel 12 Meses */}
                      <td className="p-2.5 text-center border-r border-slate-200 text-slate-700 font-medium font-mono">
                        {formatPct(l.mediaMovel12Meses)}
                      </td>

                      {/* RBT12 Acumulado */}
                      <td className="p-2.5 text-right font-medium text-slate-800 font-mono">
                        {formatBRL(l.rbt12Acumulado)}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
            {linhasFiltradas.length > 0 && (
              <tfoot className="bg-slate-50 font-bold text-slate-900 border-t-2 border-slate-200">
                <tr>
                  <td
                    className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-50 z-10"
                    colSpan={3}
                  >
                    TOTAL DO PERÍODO
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                    {formatBRL(linhasFiltradas.reduce((acc, curr) => acc + curr.faturamento, 0))}
                  </td>
                  <td className="p-2.5 border-r border-slate-200"></td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                    {formatBRL(linhasFiltradas.reduce((acc, curr) => acc + curr.impostos, 0))}
                  </td>
                  <td className="p-2.5 text-center border-r border-slate-200 font-mono bg-amber-100/50">
                    {(() => {
                      const totFat = linhasFiltradas.reduce(
                        (acc, curr) => acc + curr.faturamento,
                        0,
                      )
                      const totImp = linhasFiltradas.reduce((acc, curr) => acc + curr.impostos, 0)
                      return formatPct(totFat > 0 ? (totImp / totFat) * 100 : 0)
                    })()}
                  </td>
                  <td className="p-2.5 text-center border-r border-slate-200 font-mono">
                    {(() => {
                      const itens = linhasFiltradas.filter((l) => l.percentualImpostos > 0)
                      const media =
                        itens.length > 0
                          ? itens.reduce((acc, curr) => acc + curr.percentualImpostos, 0) /
                            itens.length
                          : 0
                      return formatPct(media)
                    })()}
                  </td>
                  <td className="p-2.5 text-right font-mono">
                    {resumo ? formatBRL(resumo.rbt12Atual) : '—'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* MODAL CONFIGURAÇÃO FISCAL DO CNPJ */}
      <Dialog open={modalConfigOpen} onOpenChange={setModalConfigOpen}>
        <DialogContent className="max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-amber-600" />
              Configurações Fiscais — {empresaAtual?.nome_fantasia || lojaAtual?.nome}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3.5 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-slate-600">
                CNPJ: <strong>{empresaAtual?.cnpj}</strong>
              </div>
              <div className="text-slate-600 truncate">
                Razão Social: <strong>{empresaAtual?.razao_social}</strong>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Teto Máximo RBT12 (R$)</label>
              <Input
                type="number"
                value={tetoConfig}
                onChange={(e) => setTetoConfig(e.target.value)}
                className="text-xs h-8"
              />
              <span className="text-[10px] text-slate-400">
                Padrão Simples Nacional: R$ 4.800.000,00
              </span>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Meta Fiscal 2026 (R$)</label>
              <Input
                type="number"
                value={metaFiscalConfig}
                onChange={(e) => setMetaFiscalConfig(e.target.value)}
                className="text-xs h-8"
              />
              <span className="text-[10px] text-slate-400">
                Meta do planejamento tributário acordada para 2026.
              </span>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">
                Fonte de Faturamento para Cálculo de Alíquotas e RBT12
              </label>
              <Select value={fonteConfig} onValueChange={(val: any) => setFonteConfig(val)}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="metas" className="text-xs">
                    Metas Mensais (realizado_faturamento) — Recomendado
                  </SelectItem>
                  <SelectItem value="planilha" className="text-xs">
                    Planilha Fiscal Importada (faturamento original)
                  </SelectItem>
                  <SelectItem value="fechamentos" className="text-xs">
                    Fechamentos Diários (Futura grade de fechamento)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalConfigOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleSalvarConfig}
              disabled={salvandoConfig}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              Salvar Configurações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Impostos
