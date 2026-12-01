import React, { useMemo, useState } from 'react'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  RefreshCw,
  Search,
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
import { Label } from '@/components/ui/label'
import type { DespesaParcela, Loja } from '@/types'
import { formatarDataBR } from '@/lib/formatters'

export interface AgendaProximosPagamentosProps {
  parcelas: DespesaParcela[]
  lojas: Loja[]
  carregando: boolean
  podeGerenciar: boolean
  onMarcarComoPaga: (parcela: DespesaParcela, dataPagamento: string) => Promise<void>
  onMarcarParcelasEmBloco?: (parcelaIds: string[], dataPagamento: string) => Promise<void>
  onRecarregar: () => void
  formatBRL: (val: number) => string
  onTrocarLoja?: (lancamentoId: string) => void
  onExcluirLancamento?: (lancamentoId: string) => void
}

export type GrupoPeriodoKey = 'vencidas' | 'esta_semana' | 'proxima_semana' | 'futuras'

interface ItemParcelaAgrupada extends DespesaParcela {
  diasAtraso?: number
  diasAteVencimento?: number
}

interface GrupoPeriodo {
  chave: GrupoPeriodoKey
  titulo: string
  subtitulo: string
  parcelas: ItemParcelaAgrupada[]
  totalValor: number
  corDestaque: string
}

export const AgendaProximosPagamentos: React.FC<AgendaProximosPagamentosProps> = ({
  parcelas,
  lojas,
  carregando,
  podeGerenciar,
  onMarcarComoPaga,
  onMarcarParcelasEmBloco,
  onRecarregar,
  formatBRL,
  onTrocarLoja,
  onExcluirLancamento,
}) => {
  const STORAGE_KEY_LOJA_AGENDA = 'agenda_proximos_pagamentos_loja_id'

  const [lojaFiltroId, setLojaFiltroId] = useState<string>(() => {
    try {
      if (typeof window !== 'undefined') {
        const salvo = localStorage.getItem(STORAGE_KEY_LOJA_AGENDA)
        if (salvo) return salvo
      }
    } catch {
      /* ignore */
    }
    return 'todas'
  })

  const handleMudarLojaFiltro = (novoId: string) => {
    setLojaFiltroId(novoId)
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_LOJA_AGENDA, novoId)
      }
    } catch {
      /* ignore */
    }
  }

  // Filtro de vencimento por MÊS (competência YYYY-MM). Padrão 'todos' mantém o comportamento
  // atual (todas as pendências, agrupadas por período). Ao trocar de mês, a seleção em bloco
  // é limpa para não levar itens fora do filtro para o pagamento em bloco.
  const [mesFiltro, setMesFiltro] = useState<string>('todos')

  const mesesDisponiveisAgenda = useMemo(() => {
    const setMeses = new Set<string>()
    for (const p of parcelas) {
      if (p.status !== 'Pendente') continue
      const mes = (p.data_vencimento || '').slice(0, 7)
      if (mes.length === 7) setMeses.add(mes)
    }
    return Array.from(setMeses).sort()
  }, [parcelas])

  const labelMesAgenda = (mes: string) => {
    const [ano, num] = mes.split('-')
    const nomes = [
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ]
    const idx = parseInt(num, 10) - 1
    return `${nomes[idx] || num}/${ano}`
  }

  const handleMudarMesFiltro = (novoMes: string) => {
    setMesFiltro(novoMes)
    setSelectedIds(new Set())
  }

  // Busca por fornecedor, NF ou descrição dentro da agenda
  const [buscaAgenda, setBuscaAgenda] = useState<string>('')

  // Ordenação clicável nos cabeçalhos das seções (padrão: vencimento asc, como hoje)
  type OrdenacaoCampo = 'vencimento' | 'fornecedor' | 'loja' | 'valor'
  type OrdenacaoDir = 'asc' | 'desc'
  const [ordenacao, setOrdenacao] = useState<{ campo: OrdenacaoCampo; dir: OrdenacaoDir }>({
    campo: 'vencimento',
    dir: 'asc',
  })

  const alternarOrdenacao = (campo: OrdenacaoCampo) => {
    setOrdenacao((prev) =>
      prev.campo === campo
        ? { campo, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { campo, dir: 'asc' },
    )
  }

  const iconeOrdenacao = (campo: OrdenacaoCampo) => {
    if (ordenacao.campo !== campo) {
      return <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden="true" />
    }
    return ordenacao.dir === 'asc' ? (
      <ArrowUp className="w-3 h-3" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3" aria-hidden="true" />
    )
  }

  const compararParcelas = (
    a: ItemParcelaAgrupada,
    b: ItemParcelaAgrupada,
    campo: OrdenacaoCampo,
  ): number => {
    switch (campo) {
      case 'vencimento':
        return (a.data_vencimento || '').localeCompare(b.data_vencimento || '')
      case 'valor':
        return (a.valor || 0) - (b.valor || 0)
      case 'loja': {
        const la =
          a.expand?.loja_id?.codigo ||
          lojas.find((l) => l.id === a.loja_id)?.codigo ||
          a.loja_id ||
          ''
        const lb =
          b.expand?.loja_id?.codigo ||
          lojas.find((l) => l.id === b.loja_id)?.codigo ||
          b.loja_id ||
          ''
        return la.localeCompare(lb, 'pt-BR')
      }
      case 'fornecedor': {
        const nome = (x: ItemParcelaAgrupada) =>
          capitalizarTitulo(
            x.fornecedor_nome ||
              x.expand?.fornecedor_id?.nome_padronizado ||
              x.expand?.lancamento_id?.expand?.descricao_id?.descricao_padronizada ||
              x.descricao ||
              '',
          ).toLowerCase()
        return nome(a).localeCompare(nome(b), 'pt-BR')
      }
    }
  }

  // (2)(b) Seções por situação de vencimento começam RETRAÍDAS por padrão.
  // Estado de expansão mantido ao trocar de filtro (loja), mas ao abrir o módulo tudo começa retraído.
  const [gruposColapsados, setGruposColapsados] = useState<Record<string, boolean>>(() => ({
    vencidas: true,
    esta_semana: true,
    proxima_semana: true,
    futuras: true,
  }))

  // Modal de confirmação de baixa manual individual
  const [modalBaixaOpen, setModalBaixaOpen] = useState<boolean>(false)
  const [parcelaSelecionada, setParcelaSelecionada] = useState<DespesaParcela | null>(null)
  const [dataPagamentoInput, setDataPagamentoInput] = useState<string>(
    new Date().toISOString().slice(0, 10),
  )
  const [salvandoBaixa, setSalvandoBaixa] = useState<boolean>(false)

  // (3) Pagamento em bloco: seleção múltipla, data comum e modal de confirmação
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [dataPagamentoBloco, setDataPagamentoBloco] = useState<string>(
    new Date().toISOString().slice(0, 10),
  )
  const [modalBlocoOpen, setModalBlocoOpen] = useState<boolean>(false)
  const [salvandoBloco, setSalvandoBloco] = useState<boolean>(false)

  const toggleGrupo = (chave: string) => {
    setGruposColapsados((prev) => ({ ...prev, [chave]: !prev[chave] }))
  }

  // Termo de busca normalizado (sem acento, minúsculo) — busca fornecedor, NF e descrição
  const termoBusca = buscaAgenda
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  const textoBuscaParcela = (p: DespesaParcela): string => {
    const partes = [
      p.fornecedor_nome,
      p.expand?.fornecedor_id?.nome_padronizado,
      p.expand?.lancamento_id?.expand?.descricao_id?.descricao_padronizada,
      p.descricao,
      p.observacao,
      p.expand?.lancamento_id?.observacao,
    ]
    return partes
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  }

  // Filtra parcelas pendentes, por loja, por mês de vencimento e por busca
  const parcelasPendentes = useMemo(() => {
    return parcelas.filter((p) => {
      if (p.status !== 'Pendente') return false
      if (lojaFiltroId !== 'todas' && p.loja_id !== lojaFiltroId) return false
      if (mesFiltro !== 'todos' && (p.data_vencimento || '').slice(0, 7) !== mesFiltro) return false
      if (termoBusca && !textoBuscaParcela(p).includes(termoBusca)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parcelas, lojaFiltroId, mesFiltro, termoBusca])

  // Agrupamento temporal: Vencidas (com dias de atraso), Esta semana, Próxima semana, Demais (semanas/meses futuros)
  const grupos = useMemo(() => {
    const hoje = new Date()
    hoje.setHours(0, 0, 0, 0)
    const hojeTime = hoje.getTime()

    // Dia da semana de hoje (0 = domingo, 1 = segunda, ..., 6 = sábado)
    const diaSemanaHoje = hoje.getDay()
    // Início da semana atual (segunda-feira ou domingo; vamos usar segunda-feira padrão brasileiro)
    const diffParaSegunda = (diaSemanaHoje + 6) % 7
    const inicioEstaSemana = new Date(hoje)
    inicioEstaSemana.setDate(hoje.getDate() - diffParaSegunda)
    inicioEstaSemana.setHours(0, 0, 0, 0)

    const fimEstaSemana = new Date(inicioEstaSemana)
    fimEstaSemana.setDate(inicioEstaSemana.getDate() + 6)
    fimEstaSemana.setHours(23, 59, 59, 999)

    const inicioProxSemana = new Date(fimEstaSemana)
    inicioProxSemana.setDate(fimEstaSemana.getDate() + 1)
    inicioProxSemana.setHours(0, 0, 0, 0)

    const fimProxSemana = new Date(inicioProxSemana)
    fimProxSemana.setDate(inicioProxSemana.getDate() + 6)
    fimProxSemana.setHours(23, 59, 59, 999)

    const vencidas: ItemParcelaAgrupada[] = []
    const estaSemana: ItemParcelaAgrupada[] = []
    const proximaSemana: ItemParcelaAgrupada[] = []
    const futuras: ItemParcelaAgrupada[] = []

    for (const p of parcelasPendentes) {
      const dataIso = (p.data_vencimento || '').slice(0, 10)
      if (!dataIso) continue

      const [ano, mes, dia] = dataIso.split('-').map(Number)
      const dataVenc = new Date(ano, mes - 1, dia)
      dataVenc.setHours(0, 0, 0, 0)
      const vencTime = dataVenc.getTime()

      const diffDias = Math.round((hojeTime - vencTime) / (1000 * 60 * 60 * 24))

      const item: ItemParcelaAgrupada = {
        ...p,
        diasAtraso: diffDias > 0 ? diffDias : 0,
        diasAteVencimento: diffDias <= 0 ? Math.abs(diffDias) : 0,
      }

      if (vencTime < hojeTime) {
        vencidas.push(item)
      } else if (vencTime <= fimEstaSemana.getTime()) {
        estaSemana.push(item)
      } else if (vencTime <= fimProxSemana.getTime()) {
        proximaSemana.push(item)
      } else {
        futuras.push(item)
      }
    }

    // Ordenação interna: padrão por vencimento asc (comportamento atual); clicável nos cabeçalhos
    const ordenar = (lista: ItemParcelaAgrupada[]) => {
      lista.sort((a, b) => {
        const cmp = compararParcelas(a, b, ordenacao.campo)
        return ordenacao.dir === 'asc' ? cmp : -cmp
      })
    }

    ordenar(vencidas)
    ordenar(estaSemana)
    ordenar(proximaSemana)
    ordenar(futuras)

    const listaGrupos: GrupoPeriodo[] = [
      {
        chave: 'vencidas',
        titulo: 'Vencidas',
        subtitulo: 'Parcelas em atraso com necessidade de regularização imediata',
        parcelas: vencidas,
        totalValor: vencidas.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-rose-700',
      },
      {
        chave: 'esta_semana',
        titulo: 'Esta Semana',
        subtitulo: 'Vencimentos até o encerramento da semana corrente',
        parcelas: estaSemana,
        totalValor: estaSemana.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-amber-700',
      },
      {
        chave: 'proxima_semana',
        titulo: 'Próxima Semana',
        subtitulo: 'Compromissos programados para a próxima semana',
        parcelas: proximaSemana,
        totalValor: proximaSemana.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-blue-700',
      },
      {
        chave: 'futuras',
        titulo: 'Demais Semanas e Meses Futuros',
        subtitulo: 'Parcelas a vencer nos períodos subsequentes',
        parcelas: futuras,
        totalValor: futuras.reduce((acc, p) => acc + (p.valor || 0), 0),
        corDestaque: 'text-slate-700',
      },
    ]

    return listaGrupos
  }, [parcelasPendentes, ordenacao])

  // Total geral em aberto
  const totalGeralEmAberto = useMemo(() => {
    return parcelasPendentes.reduce((acc, p) => acc + (p.valor || 0), 0)
  }, [parcelasPendentes])

  // Parcelas próximas ao vencimento: Vencidas + Esta semana + Próxima semana
  const parcelasProximasAoVencimento = useMemo(() => {
    const list: ItemParcelaAgrupada[] = []
    for (const g of grupos) {
      if (g.chave === 'vencidas' || g.chave === 'esta_semana' || g.chave === 'proxima_semana') {
        list.push(...g.parcelas)
      }
    }
    return list
  }, [grupos])

  // Itens atualmente selecionados
  const parcelasSelecionadasLista = useMemo(() => {
    return parcelasPendentes.filter((p) => selectedIds.has(p.id))
  }, [parcelasPendentes, selectedIds])

  const somaValoresSelecionados = useMemo(() => {
    return parcelasSelecionadasLista.reduce((acc, p) => acc + (p.valor || 0), 0)
  }, [parcelasSelecionadasLista])

  // Alternar checkbox individual
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  // Botão "Selecionar todos os próximos ao vencimento"
  const selecionarProximosAoVencimento = () => {
    // Abre os grupos de vencidas, esta semana e próxima semana para visualização imediata
    setGruposColapsados((prev) => ({
      ...prev,
      vencidas: false,
      esta_semana: false,
      proxima_semana: false,
    }))
    const ids = new Set<string>()
    for (const p of parcelasProximasAoVencimento) {
      ids.add(p.id)
    }
    setSelectedIds(ids)
  }

  const limparSelecao = () => {
    setSelectedIds(new Set())
  }

  // Execução do pagamento em bloco
  const confirmarPagamentoEmBloco = async () => {
    if (selectedIds.size === 0 || !dataPagamentoBloco) return
    setSalvandoBloco(true)
    try {
      const idsArray = Array.from(selectedIds)
      if (onMarcarParcelasEmBloco) {
        await onMarcarParcelasEmBloco(idsArray, dataPagamentoBloco)
      } else {
        // Fallback para onMarcarComoPaga individual se handler em bloco não injetado
        for (const p of parcelasSelecionadasLista) {
          await onMarcarComoPaga(p, dataPagamentoBloco)
        }
      }
      setSelectedIds(new Set())
      setModalBlocoOpen(false)
    } finally {
      setSalvandoBloco(false)
    }
  }

  const abrirConfirmacaoBaixa = (parcela: DespesaParcela) => {
    setParcelaSelecionada(parcela)
    setDataPagamentoInput(new Date().toISOString().slice(0, 10))
    setModalBaixaOpen(true)
  }

  const confirmarBaixa = async () => {
    if (!parcelaSelecionada) return
    setSalvandoBaixa(true)
    try {
      await onMarcarComoPaga(parcelaSelecionada, dataPagamentoInput)
      setModalBaixaOpen(false)
      setParcelaSelecionada(null)
    } finally {
      setSalvandoBaixa(false)
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
      {/* Cabeçalho da Agenda */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-lg border gap-3 transition-colors shadow-xs"
        style={{
          backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
          borderColor: 'var(--cor-cabecalho-borda, #d97706)',
          color: 'var(--cor-cabecalho-texto, #000000)',
        }}
      >
        <div>
          <div className="flex items-center gap-2">
            <Calendar
              className="w-5 h-5"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            />
            <h2
              className="text-sm font-bold uppercase tracking-wide"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            >
              PRÓXIMOS VENCIMENTOS — AGENDA DE PAGAMENTOS
            </h2>
          </div>
          <p
            className="text-xs font-medium mt-0.5"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.85 }}
          >
            Parcelas e despesas pendentes ordenadas por vencimento e agrupadas por período.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filtro por loja */}
          <div
            className="flex items-center gap-1.5 text-xs"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
          >
            <Filter className="w-3.5 h-3.5 opacity-70" />
            <span className="font-semibold">Filtrar por loja:</span>
            <Select value={lojaFiltroId} onValueChange={handleMudarLojaFiltro}>
              <SelectTrigger
                className="h-8 text-xs w-44 font-semibold border"
                style={{
                  backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                  borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                  color: '#0f172a',
                }}
              >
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

          {/* Busca por fornecedor, NF ou descrição */}
          <div
            className="flex items-center gap-1.5 text-xs"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
          >
            <Search className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
            <Label htmlFor="agenda-busca" className="sr-only">
              Buscar na agenda por fornecedor, NF ou descrição
            </Label>
            <Input
              id="agenda-busca"
              type="search"
              value={buscaAgenda}
              onChange={(e) => setBuscaAgenda(e.target.value)}
              placeholder="Buscar fornecedor, NF ou descrição..."
              className="h-8 text-xs w-52 font-semibold border bg-white"
              style={{
                backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                color: '#0f172a',
              }}
            />
            {buscaAgenda && (
              <button
                type="button"
                onClick={() => setBuscaAgenda('')}
                className="text-[10px] font-semibold underline underline-offset-2"
                style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
                aria-label="Limpar busca da agenda"
              >
                limpar
              </button>
            )}
          </div>

          {/* Filtro por mês de vencimento (competência) */}
          <div
            className="flex items-center gap-1.5 text-xs"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
          >
            <Calendar className="w-3.5 h-3.5 opacity-70" />
            <span className="font-semibold">Vencimento:</span>
            <Select value={mesFiltro} onValueChange={handleMudarMesFiltro}>
              <SelectTrigger
                className="h-8 text-xs w-40 font-semibold border"
                style={{
                  backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                  borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                  color: '#0f172a',
                }}
              >
                <SelectValue placeholder="Todos os meses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos" className="text-xs">
                  Todos os meses
                </SelectItem>
                {mesesDisponiveisAgenda.map((mes) => (
                  <SelectItem key={mes} value={mes} className="text-xs">
                    {labelMesAgenda(mes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onRecarregar}
            className="h-8 text-xs gap-1 font-semibold border shadow-xs"
            style={{
              backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
              borderColor: 'var(--cor-cabecalho-borda, #d97706)',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
            title="Atualizar agenda"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar
          </Button>
          {mesFiltro !== 'todos' && (
            <span
              className="text-[10px] font-semibold px-1.5"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)', opacity: 0.85 }}
            >
              Mês filtrado: {labelMesAgenda(mesFiltro)}
            </span>
          )}

          {/* Card Totalizador Geral em Aberto */}
          <div
            className="px-3 py-1.5 rounded text-right border"
            style={{
              backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
              borderColor: 'var(--cor-cabecalho-borda, #d97706)',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
          >
            <span className="text-[10px] uppercase font-bold block leading-tight opacity-85">
              Total Geral em Aberto
            </span>
            <span className="text-sm font-bold font-mono leading-tight">
              {formatBRL(totalGeralEmAberto)}
            </span>
            <span className="text-[10px] block leading-tight font-medium opacity-80">
              {parcelasPendentes.length} parcela(s)
            </span>
          </div>
        </div>
      </div>

      {/* (3) BARRA DE PAGAMENTO EM BLOCO */}
      {podeGerenciar && parcelasPendentes.length > 0 && (
        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={selecionarProximosAoVencimento}
              className="h-8 text-xs text-slate-700 font-semibold"
            >
              Selecionar todos os próximos ao vencimento ({parcelasProximasAoVencimento.length})
            </Button>

            {selectedIds.size > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={limparSelecao}
                className="h-8 text-xs text-slate-500 hover:text-slate-800"
              >
                Limpar seleção
              </Button>
            )}

            <span className="text-slate-600 font-medium">
              {selectedIds.size} selecionado(s) — soma: {formatBRL(somaValoresSelecionados)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-600 font-medium">Data comum:</span>
              <Input
                type="date"
                value={dataPagamentoBloco}
                onChange={(e) => setDataPagamentoBloco(e.target.value)}
                className="h-8 text-xs font-mono w-36 bg-white"
              />
            </div>

            <Button
              type="button"
              size="sm"
              disabled={selectedIds.size === 0 || !dataPagamentoBloco || salvandoBloco}
              onClick={() => setModalBlocoOpen(true)}
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              Registrar pagamento em bloco
            </Button>
          </div>
        </div>
      )}

      {/* Grupos de Período */}
      {carregando ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Carregando agenda de próximos vencimentos...
        </div>
      ) : parcelasPendentes.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
          Nenhuma parcela em aberto no momento
          {lojaFiltroId !== 'todas' ? ' para a loja selecionada' : ''}
          {mesFiltro !== 'todos' ? ` com vencimento em ${labelMesAgenda(mesFiltro)}` : ''}. Todas as
          obrigações estão em dia.
        </div>
      ) : (
        <div className="space-y-3">
          {grupos.map((grupo) => {
            const isColapsado = Boolean(gruposColapsados[grupo.chave])
            const temItens = grupo.parcelas.length > 0

            return (
              <div
                key={grupo.chave}
                className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-xs"
              >
                {/* Cabeçalho do Grupo */}
                <div
                  onClick={() => toggleGrupo(grupo.chave)}
                  className="p-3 bg-slate-50 hover:bg-slate-100/80 cursor-pointer transition-colors flex items-center justify-between border-b border-slate-200"
                >
                  <div className="flex items-center gap-2">
                    <button type="button" className="text-slate-500">
                      {isColapsado ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold uppercase tracking-wide ${grupo.corDestaque}`}
                        >
                          {grupo.titulo}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          ({grupo.parcelas.length} {grupo.parcelas.length === 1 ? 'item' : 'itens'})
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500">{grupo.subtitulo}</p>
                    </div>
                  </div>

                  <div className="text-right font-mono">
                    <span className="text-[10px] text-slate-500 mr-1">Subtotal do Grupo:</span>
                    <span className="text-xs font-bold text-slate-900">
                      {formatBRL(grupo.totalValor)}
                    </span>
                  </div>
                </div>

                {/* Tabela do Grupo */}
                {!isColapsado && (
                  <div className="overflow-x-auto">
                    {!temItens ? (
                      <div className="p-3 text-center text-[11px] text-slate-400">
                        Nenhum vencimento neste período.
                      </div>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100/70 text-slate-700 border-b border-slate-200 text-[10px] uppercase">
                            {podeGerenciar && (
                              <th className="p-2.5 w-8 text-center font-semibold">
                                <input
                                  type="checkbox"
                                  aria-label={`Selecionar todas as parcelas de ${grupo.titulo}`}
                                  checked={
                                    grupo.parcelas.length > 0 &&
                                    grupo.parcelas.every((p) => selectedIds.has(p.id))
                                  }
                                  onChange={(e) => {
                                    const checked = e.target.checked
                                    setSelectedIds((prev) => {
                                      const next = new Set(prev)
                                      for (const p of grupo.parcelas) {
                                        if (checked) next.add(p.id)
                                        else next.delete(p.id)
                                      }
                                      return next
                                    })
                                  }}
                                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                />
                              </th>
                            )}
                            <th className="p-2.5 font-semibold">
                              <button
                                type="button"
                                onClick={() => alternarOrdenacao('vencimento')}
                                className="inline-flex items-center gap-1 uppercase hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-500"
                                aria-label={
                                  'Ordenar por Vencimento' +
                                  (ordenacao.campo === 'vencimento'
                                    ? ordenacao.dir === 'asc'
                                      ? ' (crescente)'
                                      : ' (decrescente)'
                                    : '')
                                }
                              >
                                Vencimento {iconeOrdenacao('vencimento')}
                              </button>
                            </th>
                            <th className="p-2.5 font-semibold">
                              <button
                                type="button"
                                onClick={() => alternarOrdenacao('fornecedor')}
                                className="inline-flex items-center gap-1 uppercase hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-500"
                                aria-label={
                                  'Ordenar por Fornecedor ou Descrição' +
                                  (ordenacao.campo === 'fornecedor'
                                    ? ordenacao.dir === 'asc'
                                      ? ' (crescente)'
                                      : ' (decrescente)'
                                    : '')
                                }
                              >
                                Fornecedor / Descrição {iconeOrdenacao('fornecedor')}
                              </button>
                            </th>
                            <th className="p-2.5 font-semibold">
                              <button
                                type="button"
                                onClick={() => alternarOrdenacao('loja')}
                                className="inline-flex items-center gap-1 uppercase hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-500"
                                aria-label={
                                  'Ordenar por Loja' +
                                  (ordenacao.campo === 'loja'
                                    ? ordenacao.dir === 'asc'
                                      ? ' (crescente)'
                                      : ' (decrescente)'
                                    : '')
                                }
                              >
                                Loja {iconeOrdenacao('loja')}
                              </button>
                            </th>
                            <th className="p-2.5 font-semibold text-center">Parcela</th>
                            <th className="p-2.5 font-semibold text-right">
                              <button
                                type="button"
                                onClick={() => alternarOrdenacao('valor')}
                                className="inline-flex items-center gap-1 uppercase hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-500"
                                aria-label={
                                  'Ordenar por Valor' +
                                  (ordenacao.campo === 'valor'
                                    ? ordenacao.dir === 'asc'
                                      ? ' (crescente)'
                                      : ' (decrescente)'
                                    : '')
                                }
                              >
                                Valor (R$) {iconeOrdenacao('valor')}
                              </button>
                            </th>
                            <th className="p-2.5 font-semibold">Situação / Atraso</th>
                            {podeGerenciar && (
                              <th className="p-2.5 font-semibold text-center">Ação</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {grupo.parcelas.map((parc) => {
                            const dataFmt = formatarDataBR(parc.data_vencimento)
                            const rawNome =
                              parc.fornecedor_nome ||
                              parc.expand?.fornecedor_id?.nome_padronizado ||
                              parc.expand?.lancamento_id?.expand?.descricao_id
                                ?.descricao_padronizada ||
                              parc.descricao ||
                              'Despesa / Conta'
                            const nomeFornecedorOuDesc = capitalizarTitulo(rawNome)
                            const siglaLoja =
                              parc.expand?.loja_id?.codigo ||
                              lojas.find((l) => l.id === parc.loja_id)?.codigo ||
                              '—'

                            return (
                              <tr
                                key={parc.id}
                                className={
                                  selectedIds.has(parc.id)
                                    ? 'bg-emerald-50/50 hover:bg-emerald-50/70 font-medium'
                                    : parc.diasAtraso && parc.diasAtraso > 0
                                      ? 'bg-rose-50/40 hover:bg-rose-50/70 font-medium'
                                      : 'hover:bg-slate-50'
                                }
                              >
                                {podeGerenciar && (
                                  <td className="p-2.5 text-center whitespace-nowrap">
                                    <input
                                      type="checkbox"
                                      aria-label={`Selecionar parcela ${parc.identificador_parcela || parc.id}`}
                                      checked={selectedIds.has(parc.id)}
                                      onChange={() => toggleSelect(parc.id)}
                                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                    />
                                  </td>
                                )}
                                <td className="p-2.5 font-mono text-slate-900 whitespace-nowrap">
                                  {dataFmt}
                                </td>
                                <td className="p-2.5 font-medium text-slate-800">
                                  <div>
                                    <span className="font-semibold text-slate-900">
                                      {nomeFornecedorOuDesc}
                                    </span>
                                    {parc.observacao && (
                                      <p className="text-[10px] text-slate-500 truncate max-w-sm">
                                        {parc.observacao}
                                      </p>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5 text-slate-700 whitespace-nowrap">
                                  {siglaLoja}
                                </td>
                                <td className="p-2.5 font-mono font-bold text-center text-slate-800 whitespace-nowrap">
                                  {parc.identificador_parcela ||
                                    `${parc.numero_parcela}/${parc.total_parcelas}`}
                                </td>
                                <td className="p-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {formatBRL(parc.valor)}
                                </td>
                                <td className="p-2.5 text-slate-600 whitespace-nowrap text-[11px]">
                                  {parc.diasAtraso && parc.diasAtraso > 0 ? (
                                    <span className="text-rose-700 font-semibold">
                                      Atrasada ({parc.diasAtraso}{' '}
                                      {parc.diasAtraso === 1 ? 'dia' : 'dias'})
                                    </span>
                                  ) : parc.diasAteVencimento === 0 ? (
                                    <span className="text-amber-700 font-semibold">Vence hoje</span>
                                  ) : (
                                    <span className="text-slate-600">
                                      Pendente (em {parc.diasAteVencimento} dias)
                                    </span>
                                  )}
                                </td>
                                {podeGerenciar && (
                                  <td className="p-2.5 text-center whitespace-nowrap">
                                    <div className="flex items-center justify-center gap-1">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => abrirConfirmacaoBaixa(parc)}
                                        className="h-7 text-[11px] gap-1 text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border-emerald-300 font-semibold"
                                        title="Dar baixa manual nesta parcela individual"
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        Pagar
                                      </Button>
                                      {onTrocarLoja && parc.lancamento_id && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => onTrocarLoja(parc.lancamento_id)}
                                          className="h-7 text-[11px] px-2 text-slate-700 hover:text-amber-800 hover:bg-amber-50 border-slate-300"
                                          title="Trocar loja do lançamento e de todas as parcelas"
                                        >
                                          Trocar loja
                                        </Button>
                                      )}
                                      {onExcluirLancamento && parc.lancamento_id && (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => onExcluirLancamento(parc.lancamento_id)}
                                          className="h-7 text-[11px] px-2 text-rose-600 hover:text-rose-800 hover:bg-rose-50 font-medium"
                                          title="Excluir lançamento e todas as parcelas definitivamente"
                                        >
                                          Excluir lançamento
                                        </Button>
                                      )}
                                    </div>
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t border-slate-200 text-xs">
                          <tr>
                            <td
                              colSpan={podeGerenciar ? 5 : 4}
                              className="p-2 font-semibold text-slate-700"
                            >
                              Subtotal {grupo.titulo}:
                            </td>
                            <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              {formatBRL(grupo.totalValor)}
                            </td>
                            <td
                              colSpan={podeGerenciar ? 2 : 1}
                              className="p-2 text-[10px] text-slate-500 font-mono"
                            >
                              {grupo.parcelas.length} parcela(s)
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de confirmação de baixa manual */}
      <Dialog open={modalBaixaOpen} onOpenChange={setModalBaixaOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Confirmar Pagamento de Parcela
            </DialogTitle>
          </DialogHeader>

          {parcelaSelecionada && (
            <div className="space-y-3 py-2">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Fornecedor / Descrição:</span>
                  <span className="font-semibold text-slate-900">
                    {parcelaSelecionada.fornecedor_nome ||
                      parcelaSelecionada.expand?.fornecedor_id?.nome_padronizado ||
                      parcelaSelecionada.expand?.lancamento_id?.expand?.descricao_id
                        ?.descricao_padronizada ||
                      parcelaSelecionada.descricao ||
                      'Conta'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Parcela:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {parcelaSelecionada.identificador_parcela ||
                      `${parcelaSelecionada.numero_parcela}/${parcelaSelecionada.total_parcelas}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Vencimento Original:</span>
                  <span className="font-mono text-slate-800">
                    {formatarDataBR(parcelaSelecionada.data_vencimento)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="font-semibold text-slate-800">Valor a Liquidar:</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {formatBRL(parcelaSelecionada.valor)}
                  </span>
                </div>
              </div>

              <div>
                <Label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-emerald-600" />
                  Data da Baixa / Pagamento Efetivo *
                </Label>
                <Input
                  type="date"
                  value={dataPagamentoInput}
                  onChange={(e) => setDataPagamentoInput(e.target.value)}
                  className="h-8 text-xs font-mono mt-1 bg-white"
                  required
                />
                <span className="text-[10px] text-slate-500 block mt-1">
                  Data registrada como a efetiva liquidação financeira desta parcela.
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalBaixaOpen(false)}
              className="text-xs h-8"
              disabled={salvandoBaixa}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={confirmarBaixa}
              disabled={salvandoBaixa}
              className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {salvandoBaixa ? 'Registrando...' : 'Confirmar Baixa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* (3) Modal de confirmação do Pagamento em Bloco */}
      <Dialog open={modalBlocoOpen} onOpenChange={setModalBlocoOpen}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Confirmar Pagamento em Bloco
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Quantidade de parcelas:</span>
                <span className="font-semibold text-slate-900 font-mono">
                  {selectedIds.size} selecionada(s)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Data de pagamento comum:</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatarDataBR(dataPagamentoBloco)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200">
                <span className="font-semibold text-slate-800">Soma total dos valores:</span>
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {formatBRL(somaValoresSelecionados)}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Todos os lançamentos e parcelas selecionados receberão o status Paga com a data
              informada em uma única operação.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalBlocoOpen(false)}
              className="text-xs h-8"
              disabled={salvandoBloco}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={confirmarPagamentoEmBloco}
              disabled={salvandoBloco}
              className="text-xs h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {salvandoBloco ? 'Gravando em bloco...' : 'Confirmar Pagamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
