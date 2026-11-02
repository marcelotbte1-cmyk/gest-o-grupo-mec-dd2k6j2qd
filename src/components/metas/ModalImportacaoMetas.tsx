import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Building2,
  Check,
  Layers,
  Sparkles,
} from 'lucide-react'
import type { Loja, MetaModeloOperacao } from '@/types'
import {
  lerWorkbookMetas,
  autoMapearColunas,
  processarLinhasMapeadas,
  processarTodasAbasLojas,
  reconciliarAbaComLoja,
  type AbaPlanilhaMeta,
  type LinhaMetaImportada,
  type ConsolidadoPorLoja,
} from '@/services/metasImportParser'
import { salvarMetasEmLote, type ResultadoImportacaoLote, salvarMetaMensal } from '@/services/metas'
import { useAuth } from '@/contexts/AuthContext'

interface ModalImportacaoMetasProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lojaAtual: Loja
  lojasDisponiveis: Loja[]
  modelos: MetaModeloOperacao[]
  anoPadrao: number
  onSucesso: () => void
}

export const ModalImportacaoMetas: React.FC<ModalImportacaoMetasProps> = ({
  open,
  onOpenChange,
  lojaAtual,
  lojasDisponiveis,
  modelos,
  anoPadrao,
  onSucesso,
}) => {
  const { user, perfil, isAdmin } = useAuth()
  const { toast } = useToast()

  const [etapa, setEtapa] = useState<'upload' | 'consolidado' | 'mapeamento_manual' | 'relatorio'>(
    'upload',
  )
  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [progressoGravacao, setProgressoGravacao] = useState<{
    lojaAtual: string
    concluidos: number
    total: number
  } | null>(null)

  const [nomeArquivo, setNomeArquivo] = useState('')
  const [abas, setAbas] = useState<AbaPlanilhaMeta[]>([])
  const [filtroAnoVisualizacao, setFiltroAnoVisualizacao] = useState<string>('todos')

  // Modo de visualização/importação: 'todas_lojas' (lote global) ou 'loja_atual' (apenas loja ativa)
  const [modoImportacao, setModoImportacao] = useState<'todas_lojas' | 'loja_atual'>('todas_lojas')

  // Dados consolidados de todas as lojas detectadas no arquivo
  const [consolidadoLojas, setConsolidadoLojas] = useState<ConsolidadoPorLoja[]>([])
  const [abasSemLoja, setAbasSemLoja] = useState<string[]>([])
  const [lojaExpandidaId, setLojaExpandidaId] = useState<string | null>(null)

  // Para modo manual de ajuste de uma aba específica
  const [abaSelecionada, setAbaSelecionada] = useState<string>('')
  const [mapeamentoManual, setMapeamentoManual] = useState<Record<string, string>>({})
  const [linhasManuais, setLinhasManuais] = useState<LinhaMetaImportada[]>([])

  // Resultado final da importação
  const [resultadoFinal, setResultadoFinal] = useState<ResultadoImportacaoLote | null>(null)

  const camposSistemaDisponiveis = [
    { chave: 'competencia', label: 'Mês/Ano ou Competência (ex: Jan/2024 ou 01/2024)' },
    { chave: 'ano', label: 'Ano (se coluna separada)' },
    { chave: 'meta_1', label: 'Meta 1 (R$)' },
    { chave: 'meta_2', label: 'Meta 2 (R$)' },
    { chave: 'meta_3', label: 'Meta 3 (R$)' },
    { chave: 'meta_mec', label: 'Meta MEC (R$)' },
    { chave: 'meta_cacau', label: 'Meta Cacau (R$)' },
    { chave: 'realizado_faturamento', label: 'Realizado / Faturamento Líquido (R$)' },
    { chave: 'meta_tickets', label: 'Meta de Tickets (qtd)' },
    { chave: 'realizado_tickets', label: 'Realizado Tickets (qtd)' },
    { chave: 'meta_tm', label: 'Meta Ticket Médio (TM) (R$)' },
    { chave: 'realizado_tm', label: 'Realizado Ticket Médio (TM) (R$)' },
    { chave: 'realizado_desconto_valor', label: 'Realizado Desconto Valor (R$)' },
    { chave: 'realizado_desconto_percentual', label: 'Realizado % Desconto' },
    { chave: 'meta_volume', label: 'Meta Volume de Peças' },
    { chave: 'realizado_volume', label: 'Realizado Volume de Peças' },
    { chave: 'meta_pm', label: 'Meta Preço Médio (PM) (R$)' },
    { chave: 'realizado_pm', label: 'Realizado Preço Médio (PM) (R$)' },
    { chave: 'meta_pa', label: 'Meta P/A (Peças por Atendimento)' },
    { chave: 'realizado_pa', label: 'Realizado P/A (Peças por Atendimento)' },
  ]

  const formatBRL = (v?: number) => {
    if (!v) return '-'
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setLoading(true)
      setNomeArquivo(file.name)
      const buffer = await file.arrayBuffer()
      const abasLidas = lerWorkbookMetas(buffer, lojasDisponiveis)

      if (abasLidas.length === 0) {
        toast({
          title: 'Planilha vazia',
          description: 'Não foi possível encontrar dados ou abas válidas no arquivo selecionado.',
          variant: 'destructive',
        })
        return
      }

      setAbas(abasLidas)

      // Processar todas as abas das lojas automaticamente sem fallback sobrescrevente
      const resultadoConsolidado = processarTodasAbasLojas(abasLidas, lojasDisponiveis, modelos, 0)

      setConsolidadoLojas(resultadoConsolidado.consolidadoLojas)
      setAbasSemLoja(resultadoConsolidado.abasSemLoja)

      // Se encontrou múltiplas lojas, padrão é importar todas de uma vez
      if (resultadoConsolidado.consolidadoLojas.length > 1) {
        setModoImportacao('todas_lojas')
      } else if (resultadoConsolidado.consolidadoLojas.length === 1) {
        // Se só tem 1 loja ou aba específica da loja atual
        setModoImportacao('loja_atual')
      }

      // Expande a primeira loja para pré-visualização imediata
      if (resultadoConsolidado.consolidadoLojas.length > 0) {
        setLojaExpandidaId(resultadoConsolidado.consolidadoLojas[0].loja.id)
      }

      setEtapa('consolidado')
    } catch (err: any) {
      toast({
        title: 'Erro ao ler arquivo',
        description: err.message || 'Falha ao processar arquivo Excel/CSV',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  // Permite abrir uma aba para ajuste manual de mapeamento de colunas se necessário
  const handleAbrirMapeamentoManual = (nomeAba: string) => {
    const aba = abas.find((a) => a.nome === nomeAba)
    if (!aba) return

    setAbaSelecionada(nomeAba)
    const lj = reconciliarAbaComLoja(nomeAba, lojasDisponiveis) || lojaAtual
    const cod = (lj.codigo || '').toUpperCase()
    const nome = (lj.nome || '').toUpperCase()
    let codModelo = 'cacau_pingo'
    if (
      cod.includes('03') ||
      cod.includes('UNDER') ||
      cod.includes('CANAIS') ||
      nome.includes('CANAIS')
    ) {
      codModelo = 'under_down'
    } else if (cod.includes('04') || cod.includes('09') || cod.includes('10')) {
      codModelo = 'havaianas'
    }

    const auto = autoMapearColunas(aba.colunas, codModelo)
    setMapeamentoManual(auto)
    let proc: LinhaMetaImportada[] = []
    if (aba.blocos && aba.blocos.length > 0) {
      for (const bloco of aba.blocos) {
        const mapB = autoMapearColunas(bloco.colunas, codModelo)
        const aB = bloco.anoDetectado || 0
        proc.push(...processarLinhasMapeadas(bloco.linhasBrutas, mapB, aB, lj, aba.nome))
      }
    } else {
      proc = processarLinhasMapeadas(aba.linhasBrutas, auto, 0, lj, aba.nome)
    }
    setLinhasManuais(proc)
    setEtapa('mapeamento_manual')
  }

  const handleAtualizarMapeamentoManual = (campoChave: string, colunaPlanilha: string) => {
    setMapeamentoManual((prev) => {
      const copy = { ...prev }
      if (!colunaPlanilha || colunaPlanilha === '__IGNORAR__') {
        delete copy[campoChave]
      } else {
        copy[campoChave] = colunaPlanilha
      }
      return copy
    })
  }

  const handleSalvarMapeamentoManualEVoltar = () => {
    const aba = abas.find((a) => a.nome === abaSelecionada)
    if (!aba) return

    const lj = reconciliarAbaComLoja(aba.nome, lojasDisponiveis) || lojaAtual
    let linhasAtualizadas: LinhaMetaImportada[] = []
    if (aba.blocos && aba.blocos.length > 0) {
      for (const bloco of aba.blocos) {
        const aB = bloco.anoDetectado || 0
        linhasAtualizadas.push(
          ...processarLinhasMapeadas(bloco.linhasBrutas, mapeamentoManual, aB, lj, aba.nome),
        )
      }
    } else {
      linhasAtualizadas = processarLinhasMapeadas(
        aba.linhasBrutas,
        mapeamentoManual,
        0,
        lj,
        aba.nome,
      )
    }

    // Atualiza o item correspondente no consolidado
    setConsolidadoLojas((prev) => {
      const idx = prev.findIndex((c) => c.abaNome === aba.nome)
      const validas = linhasAtualizadas.filter((l) => l.statusValido)
      const erros = linhasAtualizadas.filter((l) => !l.statusValido)
      const totalFat = validas.reduce((acc, l) => acc + (l.realizado_faturamento || 0), 0)
      const totalM1 = validas.reduce((acc, l) => acc + (l.meta_1 || 0), 0)

      const novoItem: ConsolidadoPorLoja = {
        loja: lj,
        abaNome: aba.nome,
        linhas: linhasAtualizadas,
        linhasValidasCount: validas.length,
        linhasComErroCount: erros.length,
        competencias: Array.from(new Set(linhasAtualizadas.map((l) => l.competencia))).sort(),
        anosDetectados: Array.from(new Set(linhasAtualizadas.map((l) => l.ano))).sort(),
        totalFaturamentoRealizado: totalFat,
        totalMeta1: totalM1,
        modeloOperacao: prev[idx]?.modeloOperacao || 'cacau_pingo',
      }

      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = novoItem
        return copy
      } else {
        return [...prev, novoItem]
      }
    })

    setEtapa('consolidado')
  }

  // Verificação de permissão estrita: apenas Administrador e Financeiro
  const perfilStr = (perfil || user?.perfil || '').toLowerCase()
  const podeImportar =
    isAdmin ||
    user?.perfil === 'Administrador' ||
    perfil === 'Administrador' ||
    perfil === 'Financeiro' ||
    perfilStr === 'administrador' ||
    perfilStr.includes('admin') ||
    perfilStr.includes('financeiro')

  // Confirmar Importação em Lote (TODAS AS LOJAS ou APENAS LOJA SELECIONADA)
  const handleConfirmarImportacaoLote = async () => {
    if (!podeImportar) {
      toast({
        title: 'Permissão negada',
        description:
          'Apenas os perfis Administrador e Financeiro possuem permissão para importar metas.',
        variant: 'destructive',
      })
      return
    }
    const alvos =
      modoImportacao === 'todas_lojas'
        ? consolidadoLojas
        : consolidadoLojas.filter((c) => c.loja.id === lojaAtual.id)

    if (alvos.length === 0) {
      toast({
        title: 'Nenhuma loja selecionada',
        description: 'Não há dados válidos de lojas para importar.',
        variant: 'destructive',
      })
      return
    }

    const totalLinhasValidas = alvos.reduce((acc, c) => acc + c.linhasValidasCount, 0)
    if (totalLinhasValidas === 0) {
      toast({
        title: 'Nenhum mês válido',
        description: 'Todas as linhas das lojas selecionadas apresentam erro ou valores vazios.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)

      const payloadLote = alvos.map((item) => ({
        loja: {
          id: item.loja.id,
          codigo: item.loja.codigo,
          nome: item.loja.nome,
        },
        abaNome: item.abaNome,
        linhas: item.linhas,
      }))

      setProgressoGravacao({
        lojaAtual: 'Iniciando gravação...',
        concluidos: 0,
        total: totalLinhasValidas,
      })

      const resultado = await salvarMetasEmLote(payloadLote, nomeArquivo, user?.id, (p) =>
        setProgressoGravacao(p),
      )

      setResultadoFinal(resultado)
      setEtapa('relatorio')

      toast({
        title: 'Importação concluída com sucesso!',
        description: `${resultado.totalGeralMeses} registros mensais foram salvos/atualizados no banco de dados.`,
      })

      onSucesso()
    } catch (err: any) {
      toast({
        title: 'Erro ao gravar no banco',
        description: err.message || 'Falha ao salvar registros de metas em lote.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  // Totais gerais para a pré-visualização
  const totaisGerais = consolidadoLojas.reduce(
    (acc, c) => {
      acc.totalLojas++
      acc.totalLinhasValidas += c.linhasValidasCount
      acc.totalLinhasComErro += c.linhasComErroCount
      acc.totalFat += c.totalFaturamentoRealizado
      acc.totalM1 += c.totalMeta1
      return acc
    },
    {
      totalLojas: 0,
      totalLinhasValidas: 0,
      totalLinhasComErro: 0,
      totalFat: 0,
      totalM1: 0,
    },
  )

  const lojaAtivaConsolidada = consolidadoLojas.find((c) => c.loja.id === lojaExpandidaId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
        {/* CABEÇALHO */}
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              Importação Consolidada de Metas Mensais
            </span>
            {etapa === 'consolidado' && (
              <span className="text-xs font-normal text-slate-500 bg-slate-100 px-2.5 py-1 rounded">
                Arquivo: <strong>{nomeArquivo}</strong>
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Importe o histórico de metas e realizados de todas as lojas (L1 a L12) de uma única vez
            direto para o banco de dados. A importação é idempotente (atualiza os meses existentes
            sem duplicar).
          </DialogDescription>
        </DialogHeader>

        {/* STEPPER SIMPLES EM TEXTO (sem badges coloridos) */}
        <div className="flex items-center gap-4 text-xs font-medium py-2 border-b border-slate-100 text-slate-500">
          <span className={etapa === 'upload' ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
            1. Carregar Arquivo Excel
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span
            className={etapa === 'consolidado' ? 'text-emerald-700 font-bold' : 'text-slate-600'}
          >
            2. Pré-visualização Consolidada por Loja
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span className={etapa === 'relatorio' ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
            3. Gravação e Relatório Final
          </span>
        </div>

        {/* CONTEÚDO PRINCIPAL */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          {/* ETAPA 1: UPLOAD */}
          {etapa === 'upload' && (
            <div className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl p-10 hover:border-slate-300 transition-colors">
              <Upload className="w-10 h-10 text-slate-400 mb-3" />
              <p className="text-sm font-semibold text-slate-800">
                Selecione a planilha de Metas (Excel com abas L1 a L12)
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-lg text-center">
                O sistema lê automaticamente as abas de cada loja, detecta os blocos de anos
                empilhados verticalmente (2022 a 2026) com cabeçalhos mesclados e linhas anuais,
                filtra colunas de porcentagem e grava todas as competências.
              </p>

              <div className="mt-4 flex flex-col items-center gap-1 text-center max-w-md bg-slate-50 p-3 rounded-lg border border-slate-200">
                <span className="text-xs font-semibold text-slate-700">
                  Detecção Automática Estrita de Blocos Anuais
                </span>
                <span className="text-[11px] text-slate-500">
                  Cada seção da planilha (ex: 2022, 2023, 2024, 2025 e 2026) é identificada pelo seu
                  próprio cabeçalho anual. Caso uma linha não tenha ano detectável, será exibida
                  como <strong>Ano Indefinido</strong> para validação antes da gravação (sem
                  rotulação automática).
                </span>
              </div>

              <label className="mt-5 cursor-pointer">
                <Input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  disabled={loading}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs pointer-events-none"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                      Lendo abas e processando lojas...
                    </>
                  ) : (
                    'Escolher Arquivo do Computador'
                  )}
                </Button>
              </label>
            </div>
          )}

          {/* ETAPA 2: PRÉ-VISUALIZAÇÃO CONSOLIDADA POR LOJA */}
          {etapa === 'consolidado' && (
            <div className="space-y-4">
              {/* Opções de Escopo da Importação */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div className="flex items-center gap-4">
                  <span className="text-xs font-semibold text-slate-700">Importar:</span>
                  <label className="flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="modoImportacao"
                      value="todas_lojas"
                      checked={modoImportacao === 'todas_lojas'}
                      onChange={() => setModoImportacao('todas_lojas')}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    <strong>Tudo de uma vez</strong> ({consolidadoLojas.length} lojas detectadas)
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="modoImportacao"
                      value="loja_atual"
                      checked={modoImportacao === 'loja_atual'}
                      onChange={() => setModoImportacao('loja_atual')}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    Apenas a loja ativa ({lojaAtual.codigo} — {lojaAtual.nome})
                  </label>
                </div>

                <div className="text-xs text-slate-600">
                  Total Geral a Gravar:{' '}
                  <strong className="text-emerald-700">
                    {modoImportacao === 'todas_lojas'
                      ? totaisGerais.totalLinhasValidas
                      : consolidadoLojas.find((c) => c.loja.id === lojaAtual.id)
                          ?.linhasValidasCount || 0}
                  </strong>{' '}
                  meses
                </div>
              </div>

              {/* Grid / Lista de Lojas Detectadas no Arquivo */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 px-1">
                  <span>Resumo das Lojas e Abas Identificadas ({consolidadoLojas.length})</span>
                  <span className="text-slate-400 font-normal">
                    Clique em uma loja para ver a grade detalhada mês a mês
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {consolidadoLojas.map((item) => {
                    const isSelected = lojaExpandidaId === item.loja.id
                    const isLojaAtual = item.loja.id === lojaAtual.id

                    return (
                      <div
                        key={item.loja.id}
                        onClick={() => setLojaExpandidaId(item.loja.id)}
                        className={`p-3 rounded-lg border text-xs cursor-pointer transition-all ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/40 shadow-sm ring-1 ring-emerald-500'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-slate-900 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-slate-500" />
                            {item.loja.codigo}
                            {isLojaAtual && (
                              <span className="text-[10px] bg-slate-200 text-slate-700 px-1 rounded">
                                Atual
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono">
                            Aba: [{item.abaNome}]
                          </span>
                        </div>

                        <div className="text-slate-600 truncate mb-2 font-medium">
                          {item.loja.nome}
                        </div>

                        <div className="flex items-center justify-between text-[11px] border-t border-slate-100 pt-1.5 text-slate-500">
                          <span>
                            Válidos:{' '}
                            <strong className="text-emerald-700">
                              {item.linhasValidasCount} meses
                            </strong>
                          </span>
                          {item.linhasComErroCount > 0 ? (
                            <span className="text-amber-600">
                              {item.linhasComErroCount} inconsistência(s)
                            </span>
                          ) : item.outliersDetectados && item.outliersDetectados.length > 0 ? (
                            <span
                              className="text-amber-700 font-medium flex items-center gap-0.5"
                              title={item.outliersDetectados
                                .map((o) => `${o.competencia}: ${o.motivo}`)
                                .join('; ')}
                            >
                              <AlertTriangle className="w-3 h-3 text-amber-600" />{' '}
                              {item.outliersDetectados.length} alerta(s)
                            </span>
                          ) : (
                            <span className="text-emerald-700 flex items-center gap-0.5">
                              <Check className="w-3 h-3" /> 100% OK
                            </span>
                          )}
                        </div>

                        <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap gap-1 text-[10px]">
                          {(() => {
                            // Contagem de meses válidos por ano
                            const mesesPorAno = item.linhas.reduce(
                              (acc, l) => {
                                const a = l.ano > 0 ? String(l.ano) : 'Indefinido'
                                acc[a] = (acc[a] || 0) + 1
                                return acc
                              },
                              {} as Record<string, number>,
                            )

                            return Object.entries(mesesPorAno).map(([a, count]) => (
                              <span
                                key={a}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                  a === 'Indefinido'
                                    ? 'bg-rose-100 text-rose-800 font-bold'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {a}: {count}m
                              </span>
                            ))
                          })()}
                        </div>

                        <div className="mt-1 flex items-center justify-end text-[10px] text-slate-400">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleAbrirMapeamentoManual(item.abaNome)
                            }}
                            className="text-slate-600 hover:text-slate-900 underline"
                          >
                            Revisar Colunas
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Alerta de Abas Não Vinculadas a Nenhuma Loja */}
              {abasSemLoja.length > 0 && (
                <div className="text-xs text-slate-500 bg-slate-50 p-2.5 rounded border border-slate-200">
                  <span className="font-semibold text-slate-700">
                    Abas ignoradas (não são lojas):
                  </span>{' '}
                  {abasSemLoja.join(', ')}
                </div>
              )}

              {/* Grade de Detalhes da Loja Selecionada */}
              {lojaAtivaConsolidada && (
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                  <div className="bg-slate-100/80 p-2.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
                      <span>
                        Pré-visualização da Loja: {lojaAtivaConsolidada.loja.codigo} —{' '}
                        {lojaAtivaConsolidada.loja.nome}
                      </span>
                      <span className="text-[11px] font-normal text-slate-500">
                        ({lojaAtivaConsolidada.linhasValidasCount} meses válidos)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-slate-500 text-[11px]">Filtrar ano:</span>
                        <select
                          value={filtroAnoVisualizacao}
                          onChange={(e) => setFiltroAnoVisualizacao(e.target.value)}
                          className="text-xs h-7 px-2 py-0.5 rounded border border-slate-300 bg-white"
                        >
                          <option value="todos">Todos os anos</option>
                          {Array.from(
                            new Set(
                              lojaAtivaConsolidada.linhas.map((l) =>
                                l.ano > 0 ? String(l.ano) : 'Indefinido',
                              ),
                            ),
                          )
                            .sort()
                            .map((ano) => (
                              <option key={ano} value={ano}>
                                {ano === 'Indefinido' ? 'Ano Indefinido' : ano}
                              </option>
                            ))}
                        </select>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleAbrirMapeamentoManual(lojaAtivaConsolidada.abaNome)}
                        className="text-xs h-7 text-slate-600 hover:text-slate-900"
                      >
                        Ajustar colunas
                      </Button>
                    </div>
                  </div>

                  {/* Resumo dos Blocos Anuais da Loja Selecionada */}
                  <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-slate-500 font-medium">Blocos anuais detectados:</span>
                    {(() => {
                      const anosUnicos = Array.from(
                        new Set(
                          lojaAtivaConsolidada.linhas.map((l) =>
                            l.ano > 0 ? String(l.ano) : 'Indefinido',
                          ),
                        ),
                      ).sort()
                      return anosUnicos.map((anoStr) => {
                        const count = lojaAtivaConsolidada.linhas.filter(
                          (l) => (l.ano > 0 ? String(l.ano) : 'Indefinido') === anoStr,
                        ).length
                        const isIndef = anoStr === 'Indefinido'
                        return (
                          <div
                            key={anoStr}
                            className={`px-2 py-1 rounded border text-xs flex items-center gap-1.5 ${
                              isIndef
                                ? 'bg-rose-50 border-rose-300 text-rose-800'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <span className="font-semibold">{isIndef ? 'Indefinido' : anoStr}</span>
                            <span className="text-slate-400">|</span>
                            <span>{count} meses</span>
                          </div>
                        )
                      })
                    })()}
                  </div>

                  {/* Notificação de Outliers / Anomalias detectadas na loja */}
                  {lojaAtivaConsolidada.outliersDetectados &&
                    lojaAtivaConsolidada.outliersDetectados.length > 0 && (
                      <div className="p-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-amber-800">
                            Atenção para valores discrepantes / possíveis linhas de total ou
                            trimestre:
                          </span>
                          <ul className="list-disc pl-4 mt-1 space-y-0.5">
                            {lojaAtivaConsolidada.outliersDetectados.map((out, idx) => (
                              <li key={idx}>
                                <strong>{out.competencia}:</strong> {out.motivo}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                  <div className="overflow-x-auto max-h-[300px]">
                    {' '}
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-700 font-semibold sticky top-0 z-10 border-b border-slate-200">
                        <tr>
                          <th className="p-2">Status</th>
                          <th className="p-2">Competência</th>
                          <th className="p-2 text-right">Meta 1</th>
                          <th className="p-2 text-right">Meta 2</th>
                          <th className="p-2 text-right">Realizado Fat.</th>
                          <th className="p-2 text-right">Tickets</th>
                          <th className="p-2 text-right">TM</th>
                          <th className="p-2">Obs / Avisos</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {lojaAtivaConsolidada.linhas
                          .filter((l) => {
                            if (filtroAnoVisualizacao === 'todos') return true
                            const anoLinha = l.ano > 0 ? String(l.ano) : 'Indefinido'
                            return anoLinha === filtroAnoVisualizacao
                          })
                          .map((l) => (
                            <tr
                              key={l.idTemp}
                              className={
                                l.statusValido
                                  ? 'hover:bg-slate-50/60'
                                  : 'bg-rose-50/50 hover:bg-rose-50'
                              }
                            >
                              <td className="p-2 whitespace-nowrap">
                                {l.statusValido ? (
                                  <span className="flex items-center gap-1 text-emerald-700 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Ok
                                  </span>
                                ) : (
                                  <span
                                    className="flex items-center gap-1 text-rose-600 font-medium"
                                    title={l.erros.join(', ')}
                                  >
                                    <AlertTriangle className="w-3.5 h-3.5" /> Erro
                                  </span>
                                )}
                              </td>
                              <td className="p-2 font-medium text-slate-800 whitespace-nowrap">
                                {l.mesNome} /{' '}
                                {l.ano > 0 ? (
                                  l.ano
                                ) : (
                                  <span className="text-rose-600 font-bold">Indefinido</span>
                                )}
                              </td>
                              <td className="p-2 text-right text-slate-700">
                                {formatBRL(l.meta_1)}
                              </td>
                              <td className="p-2 text-right text-slate-700">
                                {formatBRL(l.meta_2)}
                              </td>
                              <td className="p-2 text-right font-medium text-slate-900">
                                {formatBRL(l.realizado_faturamento)}
                              </td>
                              <td className="p-2 text-right text-slate-700">
                                {l.realizado_tickets || '-'}
                              </td>
                              <td className="p-2 text-right text-slate-700">
                                {formatBRL(l.realizado_tm)}
                              </td>
                              <td className="p-2 text-slate-500 text-[11px]">
                                {l.erros.length > 0 ? (
                                  <span className="text-rose-600">{l.erros.join(', ')}</span>
                                ) : l.avisos.length > 0 ? (
                                  <span className="text-amber-700">{l.avisos.join(', ')}</span>
                                ) : (
                                  '-'
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ETAPA OPCIONAL: MAPEAMENTO MANUAL DE UMA ABA ESPECÍFICA */}
          {etapa === 'mapeamento_manual' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div className="text-xs">
                  Aba em edição: <strong className="text-slate-800">{abaSelecionada}</strong>
                </div>
                <Button
                  size="sm"
                  onClick={handleSalvarMapeamentoManualEVoltar}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                >
                  Confirmar Ajuste e Voltar ao Consolidado
                </Button>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5 w-1/2">Campo do Sistema</th>
                      <th className="p-2.5 w-1/2">Coluna Correspondente na Planilha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {camposSistemaDisponiveis.map((campo) => {
                      const valorMapeado = mapeamentoManual[campo.chave] || '__IGNORAR__'
                      const colunasAba = abas.find((a) => a.nome === abaSelecionada)?.colunas || []

                      return (
                        <tr key={campo.chave} className="hover:bg-slate-50/70">
                          <td className="p-2.5 font-medium text-slate-800">
                            {campo.label}
                            {campo.chave === 'competencia' && (
                              <span className="text-rose-600 ml-1 font-bold">*</span>
                            )}
                          </td>
                          <td className="p-2">
                            <Select
                              value={valorMapeado}
                              onValueChange={(val) =>
                                handleAtualizarMapeamentoManual(campo.chave, val)
                              }
                            >
                              <SelectTrigger className="text-xs h-8 bg-white border-slate-200">
                                <SelectValue placeholder="-- Não importar este campo --" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__IGNORAR__">
                                  -- Não importar este campo --
                                </SelectItem>
                                {colunasAba.map((col) => (
                                  <SelectItem key={col} value={col}>
                                    {col}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ETAPA 3: RELATÓRIO FINAL DA GRAVAÇÃO */}
          {etapa === 'relatorio' && resultadoFinal && (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <div className="flex items-center gap-2 font-bold text-sm text-emerald-800">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  Importação Finalizada com Sucesso!
                </div>
                <p>
                  Foram gravados/atualizados <strong>{resultadoFinal.totalGeralMeses} meses</strong>{' '}
                  no banco de dados através da operação consolidada em lote.
                </p>
              </div>

              {resultadoFinal.errosGerais.length > 0 && (
                <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 text-xs text-rose-800 space-y-1">
                  <strong className="block font-semibold">Ocorrências registradas:</strong>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {resultadoFinal.errosGerais.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Tabela do Relatório por Loja */}
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                <div className="bg-slate-100 p-2.5 font-semibold text-xs text-slate-800 border-b border-slate-200">
                  Detalhamento por Loja Importada
                </div>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2">Loja</th>
                      <th className="p-2">Aba Origem</th>
                      <th className="p-2 text-right">Meses Importados</th>
                      <th className="p-2">Meses Ignorados / Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resultadoFinal.lojasProcessadas.map((r) => (
                      <tr key={r.lojaId} className="hover:bg-slate-50/60">
                        <td className="p-2 font-medium text-slate-800">
                          {r.lojaCodigo} — {r.lojaNome}
                        </td>
                        <td className="p-2 text-slate-600 font-mono">[{r.abaNome}]</td>
                        <td className="p-2 text-right font-bold text-emerald-700">
                          {r.mesesInseridosOuAtualizados} meses
                        </td>
                        <td className="p-2 text-slate-500 text-[11px]">
                          {r.mesesIgnorados.length === 0 ? (
                            <span className="text-emerald-700">Nenhum</span>
                          ) : (
                            r.mesesIgnorados.map((ign, idx) => (
                              <span key={idx} className="block text-amber-700">
                                {ign.competencia}: {ign.motivo}
                              </span>
                            ))
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* RODAPÉ DO MODAL */}
        <DialogFooter className="border-t border-slate-100 pt-3 flex items-center justify-between">
          <div>
            {etapa === 'consolidado' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEtapa('upload')}
                className="text-xs"
              >
                Voltar
              </Button>
            )}
            {etapa === 'mapeamento_manual' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEtapa('consolidado')}
                className="text-xs"
              >
                Cancelar Ajuste
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {etapa !== 'relatorio' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="text-xs"
              >
                Fechar
              </Button>
            )}

            {etapa === 'consolidado' && (
              <div className="flex items-center gap-3">
                {salvando && progressoGravacao && (
                  <span className="text-xs text-slate-600 font-medium">
                    {progressoGravacao.lojaAtual} ({progressoGravacao.concluidos}/
                    {progressoGravacao.total})
                  </span>
                )}
                <Button
                  size="sm"
                  onClick={handleConfirmarImportacaoLote}
                  disabled={salvando || consolidadoLojas.length === 0}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                >
                  {salvando ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                      Gravando Lote no Banco...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 mr-1" />
                      {modoImportacao === 'todas_lojas'
                        ? `Importar Tudo de Uma Vez (${totaisGerais.totalLinhasValidas} meses / ${consolidadoLojas.length} lojas)`
                        : `Importar Loja Atual (${consolidadoLojas.find((c) => c.loja.id === lojaAtual.id)?.linhasValidasCount || 0} meses)`}
                    </>
                  )}
                </Button>
              </div>
            )}

            {etapa === 'relatorio' && (
              <Button
                size="sm"
                onClick={() => {
                  onOpenChange(false)
                  setEtapa('upload')
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
              >
                Concluir
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
