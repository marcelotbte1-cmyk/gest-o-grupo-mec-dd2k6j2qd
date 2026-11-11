import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import type { Fechamento } from '@/types'
import {
  Receipt,
  Calendar,
  Plus,
  Filter,
  Eye,
  Download,
  AlertTriangle,
  FileSpreadsheet,
  Trash2,
  Edit,
  Edit3,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatarDataBR } from '@/lib/formatters'
import { useToast } from '@/hooks/use-toast'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  excluirFechamentoComFilhos,
  excluirLoteFechamentos,
} from '@/services/conciliacaoMatrizService'

interface SobraFaltaItem {
  lojaCodigo: string
  lojaNome: string
  responsavel: string
  data: string
  diferenca: number
  tipo: 'sobra' | 'falta'
  statusConciliacao: string
  detalhes: string
}

export const FechamentosLista: React.FC = () => {
  const { user, lojaAtiva, canAccessAllStores, lojasAutorizadas, canConciliate, can, isAdmin } =
    useAuth()
  const { toast } = useToast()

  const podeGerenciarFechamentos =
    isAdmin ||
    user?.perfil === 'Administrador' ||
    user?.perfil === 'Financeiro' ||
    can('fechamentos', 'excluir') ||
    can('fechamentos', 'editar')

  const [fechamentos, setFechamentos] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFiltro, setStatusFiltro] = useFiltroPersistente<string>(
    'fechamentos',
    'status',
    'todos',
  )
  const [modalidadeFiltro, setModalidadeFiltro] = useFiltroPersistente<string>(
    'fechamentos',
    'modalidade',
    'todas',
  )
  const [conciliacaoFiltro, setConciliacaoFiltro] = useFiltroPersistente<string>(
    'fechamentos',
    'conciliacao',
    'todas',
  )
  const [dataInicio, setDataInicio] = useFiltroPersistente<string>('fechamentos', 'dataInicio', '')
  const [dataFim, setDataFim] = useFiltroPersistente<string>('fechamentos', 'dataFim', '')
  const [lojaFiltro, setLojaFiltro] = useFiltroPersistente<string>('fechamentos', 'loja', '')

  // Estados de exclusão unitária e em lote
  const [fechamentoParaExcluir, setFechamentoParaExcluir] = useState<any | null>(null)
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false)
  const [excluindoFechamento, setExcluindoFechamento] = useState(false)

  const [modalExclusaoLoteAberto, setModalExclusaoLoteAberto] = useState(false)
  const [loteLojaId, setLoteLojaId] = useState<string>('todas')
  const [loteDataInicio, setLoteDataInicio] = useState<string>('')
  const [loteDataFim, setLoteDataFim] = useState<string>('')
  const [confirmacaoLoteTexto, setConfirmacaoLoteTexto] = useState('')
  const [excluindoLote, setExcluindoLote] = useState(false)

  // Operação selecionada: Cacau Show ativa, demais em implantação
  const [operacaoSelecionada, setOperacaoSelecionada] = useState<string>('cacau_show')
  const [abaAtiva, setAbaAtiva] = useState<'historico' | 'sobras_faltas'>('historico')

  type ColunaFechamento =
    | 'data'
    | 'loja'
    | 'responsavel'
    | 'total_loja'
    | 'mazza'
    | 'faturamento'
    | 'dinheiro'
    | 'envelope'
    | 'sangria'
    | 'conciliacao'
  const [ordFechamento, setOrdFechamento] = useState<EstadoOrdenacao<ColunaFechamento> | null>({
    campo: 'data',
    direcao: 'desc',
  })

  const fechamentosOrdenados = useMemo(() => {
    return ordenarLista(fechamentos, ordFechamento, (f, campo) => {
      const dataStr = f.data ? f.data.split('T')[0] : ''
      const totalLoja = f.total_loja ?? (f.total_dia || 0) - (f.total_mazza || 0)
      const totalMazza = f.total_mazza || 0
      const ehAuditado = !!(f.auditado && (f.valor_final_auditado || 0) > 0)
      const faturamentoOficial = ehAuditado
        ? f.valor_final_auditado!
        : f.total_dia || totalLoja + totalMazza
      const fundo = f.fundo_contado || f.fundo_esperado || 0
      const dinheiroLiquido = Math.max(0, (f.total_dinheiro || 0) - fundo)

      switch (campo) {
        case 'data':
          return dataStr
        case 'loja':
          return f.expand?.loja_id?.codigo || ''
        case 'responsavel':
          return f.responsavel_nome || ''
        case 'total_loja':
          return totalLoja
        case 'mazza':
          return totalMazza
        case 'faturamento':
          return faturamentoOficial
        case 'dinheiro':
          return dinheiroLiquido
        case 'envelope':
          return f.total_envelope || 0
        case 'sangria':
          return f.total_sangria_caixinha || 0
        case 'conciliacao':
          return f.status_conciliacao_texto || f.status || ''
        default:
          return ''
      }
    })
  }, [fechamentos, ordFechamento])

  const carregarFechamentos = async () => {
    try {
      setLoading(true)
      const filters: string[] = []

      if (!canAccessAllStores && lojaAtiva) {
        filters.push(`loja_id = '${lojaAtiva.id}'`)
      } else if (lojaFiltro) {
        filters.push(`loja_id = '${lojaFiltro}'`)
      }

      if (statusFiltro !== 'todos') {
        filters.push(`status = '${statusFiltro}'`)
      }

      if (dataInicio) {
        filters.push(`data >= '${dataInicio}'`)
      }
      if (dataFim) {
        filters.push(`data <= '${dataFim}'`)
      }

      const filterStr = filters.join(' && ')

      const res = await pb.collection('fechamentos').getList<any>(1, 100, {
        filter: filterStr || undefined,
        expand: 'loja_id,pdv_id',
        sort: '-data',
      })

      let items = res.items

      // Filtro em memória de modalidade se solicitado
      if (modalidadeFiltro !== 'todas') {
        items = items.filter((it) => {
          if (modalidadeFiltro === 'dinheiro') {
            const fundo = it.fundo_contado || it.fundo_esperado || 0
            const dinheiroLiquido = Math.max(0, (it.total_dinheiro || 0) - fundo)
            return dinheiroLiquido > 0
          }
          if (modalidadeFiltro === 'cartao') return (it.total_cartao || 0) > 0
          if (modalidadeFiltro === 'pix') return (it.total_pix || 0) > 0
          if (modalidadeFiltro === 'ifood') return (it.total_ifood || 0) > 0
          if (modalidadeFiltro === 'mazza') return (it.total_mazza || 0) > 0
          return true
        })
      }

      // Filtro de status de conciliação
      if (conciliacaoFiltro !== 'todas') {
        items = items.filter((it) => {
          const st = String(it.status_conciliacao_texto || it.status || '').toLowerCase()
          if (conciliacaoFiltro === 'divergente')
            return st.includes('divergência') || st.includes('sobra') || st.includes('falta')
          if (conciliacaoFiltro === 'conciliado')
            return st.includes('conciliado') || st.includes('aprovado')
          if (conciliacaoFiltro === 'pendente')
            return !st.includes('conciliado') && !st.includes('aprovado')
          return true
        })
      }

      setFechamentos(items)
    } catch (err) {
      console.error('Erro ao carregar fechamentos:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarFechamentos()
  }, [
    lojaAtiva,
    statusFiltro,
    dataInicio,
    dataFim,
    lojaFiltro,
    modalidadeFiltro,
    conciliacaoFiltro,
  ])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  // Extrair relatório de sobras e faltas por loja e responsável
  const sobrasEFaltas: SobraFaltaItem[] = []
  fechamentos.forEach((f) => {
    const conc = f.detalhes_conciliacao || {}
    const dif = typeof conc.diferenca === 'number' ? conc.diferenca : 0
    if (Math.abs(dif) > 0.05) {
      sobrasEFaltas.push({
        lojaCodigo: f.expand?.loja_id?.codigo || 'L01',
        lojaNome: f.expand?.loja_id?.nome || '',
        responsavel: f.responsavel_nome || 'Não informado',
        data: f.data ? f.data.split('T')[0] : '',
        diferenca: dif,
        tipo: dif > 0 ? 'sobra' : 'falta',
        statusConciliacao: f.status_conciliacao_texto || f.status,
        detalhes:
          f.observacoes ||
          (dif > 0 ? `Sobra de R$ ${dif.toFixed(2)}` : `Falta de R$ ${Math.abs(dif).toFixed(2)}`),
      })
    }
  })

  // Agrupamento de sobras/faltas por responsável
  const resumoPorResponsavel = new Map<
    string,
    { totalSobra: number; totalFalta: number; qtd: number }
  >()
  sobrasEFaltas.forEach((s) => {
    const resp = s.responsavel || 'Não informado'
    const atual = resumoPorResponsavel.get(resp) || { totalSobra: 0, totalFalta: 0, qtd: 0 }
    if (s.tipo === 'sobra') atual.totalSobra += s.diferenca
    else atual.totalFalta += Math.abs(s.diferenca)
    atual.qtd++
    resumoPorResponsavel.set(resp, atual)
  })

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-6 h-6 text-amber-600" />
            Histórico de Fechamentos por Operação
          </h1>
          <p className="text-xs text-slate-500">
            Registro unificado de fechamentos diários, modalidades, conciliação e relatório de
            sobras e faltas (texto linear)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {podeGerenciarFechamentos && (
            <Button
              onClick={() => {
                setLoteLojaId(lojaFiltro || 'todas')
                setLoteDataInicio(dataInicio)
                setLoteDataFim(dataFim)
                setConfirmacaoLoteTexto('')
                setModalExclusaoLoteAberto(true)
              }}
              variant="outline"
              className="border-rose-300 text-rose-700 hover:bg-rose-50 text-xs h-9"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-600" /> Excluir em Lote (Testes)
            </Button>
          )}

          {(isAdmin || canConciliate) && (
            <Link to="/fechamento-auditoria">
              <Button variant="outline" className="border-amber-300 text-amber-900 text-xs h-9">
                Matriz de Conciliação
              </Button>
            </Link>
          )}
          {(isAdmin || can('fechamentos', 'criar')) && (
            <Link to="/fechamento/novo">
              <Button className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-9 shadow-sm">
                <Plus className="w-4 h-4 mr-1.5" /> Registrar Fechamento Loja
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* SELETOR DE OPERAÇÃO: CACAU SHOW ATIVA, DEMAIS EM IMPLANTAÇÃO (TEXTO LINEAR, SEM BADGES) */}
      <Card
        className="shadow-sm p-3 transition-colors border"
        style={{
          backgroundColor: 'var(--cor-cabecalho-faixa, rgba(248, 250, 252, 0.6))',
          borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">Operação:</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOperacaoSelecionada('cacau_show')}
                style={
                  operacaoSelecionada === 'cacau_show'
                    ? {
                        backgroundColor: 'var(--cor-cabecalho-botao-ativo, #d97706)',
                        borderColor: 'var(--cor-cabecalho-botao-ativo-borda, #b45309)',
                        color: 'var(--cor-cabecalho-texto, #ffffff)',
                      }
                    : undefined
                }
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors border ${
                  operacaoSelecionada === 'cacau_show'
                    ? 'shadow-xs'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Cacau Show (ativa)
              </button>

              <button
                type="button"
                disabled
                title="Módulo em implantação"
                className="px-3 py-1 rounded text-xs bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
              >
                Havaianas (em implantação)
              </button>

              <button
                type="button"
                disabled
                title="Módulo em implantação"
                className="px-3 py-1 rounded text-xs bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
              >
                Pingo Doce (em implantação)
              </button>

              <button
                type="button"
                disabled
                title="Módulo em implantação"
                className="px-3 py-1 rounded text-xs bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
              >
                Under Down (em implantação)
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500">
            Softwares: Software Show + Mazza (Revenda) | Retaguarda: Master Retail
          </div>
        </div>
      </Card>

      {/* NAVEGAÇÃO DE ABAS: HISTÓRICO OU SOBRAS/FALTAS */}
      <div className="flex border-b border-slate-200 text-xs">
        <button
          type="button"
          onClick={() => setAbaAtiva('historico')}
          style={
            abaAtiva === 'historico'
              ? {
                  borderBottomColor: 'var(--cor-cabecalho-destaque, #d97706)',
                  color: 'var(--cor-cabecalho-borda, #b45309)',
                }
              : undefined
          }
          className={`py-2 px-4 font-semibold border-b-2 transition-colors ${
            abaAtiva === 'historico'
              ? 'border-amber-600 text-amber-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Histórico e Conciliação ({fechamentos.length})
        </button>
        <button
          type="button"
          onClick={() => setAbaAtiva('sobras_faltas')}
          style={
            abaAtiva === 'sobras_faltas'
              ? {
                  borderBottomColor: 'var(--cor-cabecalho-destaque, #d97706)',
                  color: 'var(--cor-cabecalho-borda, #b45309)',
                }
              : undefined
          }
          className={`py-2 px-4 font-semibold border-b-2 transition-colors ${
            abaAtiva === 'sobras_faltas'
              ? 'border-amber-600 text-amber-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Relatório de Sobras e Faltas ({sobrasEFaltas.length})
        </button>
      </div>

      {/* Barra de Filtros */}
      <Card
        className="shadow-sm p-4 transition-colors border"
        style={{
          backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
          borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
          {canAccessAllStores && (
            <div className="space-y-1">
              <label className="text-slate-600 font-medium">Loja</label>
              <select
                value={lojaFiltro}
                onChange={(e) => setLojaFiltro(e.target.value)}
                className="w-full h-8 px-2 rounded border border-slate-200 bg-white"
              >
                <option value="">Todas as Lojas</option>
                {lojasAutorizadas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} - {l.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Modalidade</label>
            <select
              value={modalidadeFiltro}
              onChange={(e) => setModalidadeFiltro(e.target.value)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white"
            >
              <option value="todas">Todas as Modalidades</option>
              <option value="dinheiro">Dinheiro</option>
              <option value="cartao">Cartões / TEF / POS</option>
              <option value="pix">PIX</option>
              <option value="ifood">iFood</option>
              <option value="mazza">Revenda Mazza</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Status de Conciliação</label>
            <select
              value={conciliacaoFiltro}
              onChange={(e) => setConciliacaoFiltro(e.target.value)}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white"
            >
              <option value="todas">Todos os Status</option>
              <option value="conciliado">Conciliado / Aprovado</option>
              <option value="divergente">Com Divergência / Sobra / Falta</option>
              <option value="pendente">Pendente / Em conferência</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Inicial</label>
            <Input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Final</label>
            <Input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>
        </div>
      </Card>

      {/* ABA 1: TABELA DE HISTÓRICO E CONCILIAÇÃO (TEXTO LINEAR SEM BADGES) */}
      {abaAtiva === 'historico' && (
        <Card className="border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                <tr>
                  <CabecalhoOrdenavel
                    campo="data"
                    label="Data"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    className="p-2.5"
                  />
                  <CabecalhoOrdenavel
                    campo="loja"
                    label="Loja"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) => setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'asc'))}
                    className="p-2.5"
                  />
                  <CabecalhoOrdenavel
                    campo="responsavel"
                    label="Responsável"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) => setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'asc'))}
                    className="p-2.5"
                  />
                  <CabecalhoOrdenavel
                    campo="total_loja"
                    label="Total Loja"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    alinhamento="right"
                    className="p-2.5 text-right"
                  />
                  <CabecalhoOrdenavel
                    campo="mazza"
                    label="Mazza (Revenda)"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    alinhamento="right"
                    className="p-2.5 text-right"
                  />
                  <CabecalhoOrdenavel
                    campo="faturamento"
                    label="Faturamento Total"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    alinhamento="right"
                    className="p-2.5 text-right font-bold"
                  />
                  <CabecalhoOrdenavel
                    campo="dinheiro"
                    label="Dinheiro"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    alinhamento="right"
                    className="p-2.5 text-right"
                  />
                  <CabecalhoOrdenavel
                    campo="envelope"
                    label="Envelope"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    alinhamento="right"
                    className="p-2.5 text-right"
                  />
                  <CabecalhoOrdenavel
                    campo="sangria"
                    label="Sangria Caixinha"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) =>
                      setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'desc'))
                    }
                    alinhamento="right"
                    className="p-2.5 text-right"
                  />
                  <CabecalhoOrdenavel
                    campo="conciliacao"
                    label="Situação Conciliação (Linear)"
                    ordenacao={ordFechamento}
                    onOrdenar={(c) => setOrdFechamento((prev) => alternarOrdenacao(prev, c, 'asc'))}
                    className="p-2.5"
                  />
                  <th className="p-2.5 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-slate-400">
                      Carregando fechamentos...
                    </td>
                  </tr>
                ) : fechamentosOrdenados.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-slate-400">
                      Nenhum fechamento encontrado para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  fechamentosOrdenados.map((f) => {
                    const dataStr = f.data ? f.data.split('T')[0] : ''
                    const totalLoja = f.total_loja ?? f.total_dia - (f.total_mazza || 0)
                    const totalMazza = f.total_mazza || 0
                    const ehAuditado = !!(f.auditado && (f.valor_final_auditado || 0) > 0)
                    const faturamentoOficial = ehAuditado
                      ? f.valor_final_auditado!
                      : f.total_dia || totalLoja + totalMazza
                    const statusLinear = f.status_conciliacao_texto || f.status || 'Pendente'

                    return (
                      <tr key={f.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-2.5 font-medium text-slate-900 whitespace-nowrap font-mono">
                          {formatarDataBR(dataStr)}
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <span className="font-semibold text-slate-800">
                            {f.expand?.loja_id?.codigo || 'L01'}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate max-w-[120px]">
                            {f.expand?.loja_id?.nome}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-700 whitespace-nowrap">
                          {f.responsavel_nome || '—'}
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-800">
                          {formatBRL(totalLoja)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-amber-800 font-medium">
                          {totalMazza > 0 ? formatBRL(totalMazza) : '—'}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          <div>{formatBRL(faturamentoOficial)}</div>
                          <div
                            className={`text-[10px] font-normal ${
                              ehAuditado ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {ehAuditado ? 'auditoria' : 'bruto — pendente de auditoria'}
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-700">
                          {(() => {
                            const fundo = f.fundo_contado || f.fundo_esperado || 0
                            const dinheiroLiquido = Math.max(0, (f.total_dinheiro || 0) - fundo)
                            return formatBRL(dinheiroLiquido)
                          })()}
                        </td>
                        <td className="p-2.5 text-right font-mono text-emerald-800 font-semibold">
                          {formatBRL(f.total_envelope || 0)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-amber-700">
                          {formatBRL(f.total_sangria_caixinha || 0)}
                        </td>
                        <td className="p-2.5 text-slate-800 font-normal">
                          {/* Texto linear sem badges */}
                          <span
                            className={
                              statusLinear.toLowerCase().includes('divergência') ||
                              statusLinear.toLowerCase().includes('falta')
                                ? 'text-rose-700 font-semibold'
                                : statusLinear.toLowerCase().includes('conciliado') ||
                                    statusLinear.toLowerCase().includes('aprovado')
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-slate-600'
                            }
                          >
                            {statusLinear}
                          </span>
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap space-x-1">
                          <Link
                            to={`/fechamento/editar/${f.id}`}
                            title="Editar / Digitação Master Retail"
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-amber-700 hover:text-amber-900"
                            >
                              <Edit3 className="w-3.5 h-3.5 mr-1" /> Editar
                            </Button>
                          </Link>

                          {isAdmin || canConciliate ? (
                            <Link to="/fechamento-auditoria">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs text-slate-600 hover:text-slate-900"
                              >
                                <Eye className="w-3.5 h-3.5 mr-1" /> Auditar
                              </Button>
                            </Link>
                          ) : (
                            <Link to={`/fechamento/${f.id}`}>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs text-slate-600 hover:text-slate-900"
                              >
                                <Eye className="w-3.5 h-3.5 mr-1" /> Ver
                              </Button>
                            </Link>
                          )}

                          {podeGerenciarFechamentos && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-rose-700 hover:text-rose-900 hover:bg-rose-50"
                              onClick={() => {
                                setFechamentoParaExcluir(f)
                                setModalExcluirAberto(true)
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-600" /> Excluir
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MODAL 1: EXCLUIR FECHAMENTO INDIVIDUAL */}
      <Dialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Confirmar Exclusão de Fechamento
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Esta ação remove o fechamento e todos os registros dependentes do dia (meios de
              pagamento, caixinha, ocorrências, Mazza, iFood e conciliações) para manter a
              conciliação limpa.
            </DialogDescription>
          </DialogHeader>

          {fechamentoParaExcluir && (
            <div className="space-y-3 py-2 text-slate-700">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-1">
                <div>
                  Loja:{' '}
                  <strong>
                    {fechamentoParaExcluir.expand?.loja_id?.codigo || 'L??'} —{' '}
                    {fechamentoParaExcluir.expand?.loja_id?.nome}
                  </strong>
                </div>
                <div>
                  Data:{' '}
                  <strong>
                    {formatarDataBR(
                      fechamentoParaExcluir.data ? fechamentoParaExcluir.data.split('T')[0] : '',
                    )}
                  </strong>
                </div>
                <div>
                  Faturamento Total:{' '}
                  <strong>{formatBRL(fechamentoParaExcluir.total_dia || 0)}</strong>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={excluindoFechamento}
              onClick={() => setModalExcluirAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindoFechamento}
              onClick={async () => {
                if (!fechamentoParaExcluir) return
                try {
                  setExcluindoFechamento(true)
                  const dIso = fechamentoParaExcluir.data
                    ? fechamentoParaExcluir.data.split(/[T\s]/)[0]
                    : ''
                  await excluirFechamentoComFilhos(
                    fechamentoParaExcluir.id,
                    fechamentoParaExcluir.loja_id,
                    dIso,
                  )
                  toast({
                    title: 'Fechamento excluído',
                    description: 'Registro e dependências removidos com sucesso.',
                  })
                  setModalExcluirAberto(false)
                  setFechamentoParaExcluir(null)
                  carregarFechamentos()
                } catch (e: any) {
                  toast({
                    title: 'Erro ao excluir',
                    description: e.message || 'Falha ao remover o fechamento.',
                    variant: 'destructive',
                  })
                } finally {
                  setExcluindoFechamento(false)
                }
              }}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs"
            >
              {excluindoFechamento ? 'Excluindo...' : 'Sim, Excluir Fechamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: EXCLUSÃO EM LOTE (LIMPEZA DE TESTES) */}
      <Dialog open={modalExclusaoLoteAberto} onOpenChange={setModalExclusaoLoteAberto}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-900 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Limpeza em Lote de Fechamentos de Teste
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Permite limpar fechamentos de teste por loja e intervalo de datas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Loja Alvo</label>
              <select
                value={loteLojaId}
                onChange={(e) => setLoteLojaId(e.target.value)}
                className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs"
              >
                <option value="todas">Todas as Lojas</option>
                {lojasAutorizadas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} — {l.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Data Inicial</label>
                <Input
                  type="date"
                  value={loteDataInicio}
                  onChange={(e) => setLoteDataInicio(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Data Final</label>
                <Input
                  type="date"
                  value={loteDataFim}
                  onChange={(e) => setLoteDataFim(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
              <strong>Atenção:</strong> Serão excluídos permanentemente todos os fechamentos,
              movimentações, ocorrências e lançamentos de conciliação do período selecionado.
            </div>

            <div className="space-y-1 pt-1">
              <label className="font-semibold text-slate-800">
                Digite <strong className="text-rose-700">EXCLUIR</strong> para confirmar:
              </label>
              <Input
                type="text"
                placeholder="EXCLUIR"
                value={confirmacaoLoteTexto}
                onChange={(e) => setConfirmacaoLoteTexto(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={excluindoLote}
              onClick={() => setModalExclusaoLoteAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindoLote || confirmacaoLoteTexto.trim().toUpperCase() !== 'EXCLUIR'}
              onClick={async () => {
                try {
                  setExcluindoLote(true)
                  const res = await excluirLoteFechamentos(loteLojaId, loteDataInicio, loteDataFim)
                  toast({
                    title: 'Limpeza em lote concluída',
                    description: `${res.totalExcluidos} fechamento(s) removido(s) com sucesso.`,
                  })
                  setModalExclusaoLoteAberto(false)
                  setConfirmacaoLoteTexto('')
                  carregarFechamentos()
                } catch (e: any) {
                  toast({
                    title: 'Erro na exclusão',
                    description: e.message || 'Falha ao excluir lote.',
                    variant: 'destructive',
                  })
                } finally {
                  setExcluindoLote(false)
                }
              }}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {excluindoLote ? 'Excluindo Lote...' : 'Confirmar Limpeza em Lote'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ABA 2: RELATÓRIO DE SOBRAS E FALTAS POR LOJA E RESPONSÁVEL (TEXTO LINEAR SEM BADGES) */}
      {abaAtiva === 'sobras_faltas' && (
        <div className="space-y-4">
          {/* Card Resumo por Responsável */}
          <Card
            className="shadow-sm p-4 transition-colors border"
            style={{
              backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
              borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
            }}
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-3">
              Apuração de Sobras e Faltas por Responsável no Período
            </h3>
            {resumoPorResponsavel.size === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhuma divergência apurada nos filtros selecionados.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {Array.from(resumoPorResponsavel.entries()).map(([resp, dados]) => {
                  const saldoGeral = dados.totalSobra - dados.totalFalta
                  return (
                    <div
                      key={resp}
                      className="p-3 rounded border border-slate-200 bg-white space-y-1"
                    >
                      <div className="font-bold text-slate-900 truncate">{resp}</div>
                      <div className="text-[11px] text-slate-600 flex justify-between">
                        <span>Ocorrências:</span>
                        <span>{dados.qtd} dia(s)</span>
                      </div>
                      <div className="text-[11px] text-emerald-700 flex justify-between">
                        <span>Total Sobras:</span>
                        <span className="font-mono">R$ {dados.totalSobra.toFixed(2)}</span>
                      </div>
                      <div className="text-[11px] text-rose-700 flex justify-between">
                        <span>Total Faltas:</span>
                        <span className="font-mono">R$ {dados.totalFalta.toFixed(2)}</span>
                      </div>
                      <div className="pt-1 border-t border-slate-100 text-[11px] font-semibold flex justify-between">
                        <span>Saldo Líquido:</span>
                        <span
                          className={
                            saldoGeral >= 0
                              ? 'text-emerald-700 font-mono'
                              : 'text-rose-700 font-mono'
                          }
                        >
                          R$ {saldoGeral.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* Tabela Detalhada de Sobras/Faltas (Texto Linear) */}
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <div
              className="p-3 border-b flex items-center justify-between text-xs transition-colors"
              style={{
                backgroundColor: 'var(--cor-cabecalho-faixa, #f8fafc)',
                borderColor: 'var(--cor-cabecalho-faixa-borda, #e2e8f0)',
              }}
            >
              <span className="font-bold text-slate-800">
                Detalhamento dos Lançamentos com Sobra ou Falta
              </span>
              <span className="text-slate-500">
                {sobrasEFaltas.length} ocorrência(s) encontrada(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="p-2.5">Data</th>
                    <th className="p-2.5">Loja</th>
                    <th className="p-2.5">Responsável</th>
                    <th className="p-2.5">Tipo (Linear)</th>
                    <th className="p-2.5 text-right">Valor da Divergência</th>
                    <th className="p-2.5">Justificativa / Ocorrência</th>
                    <th className="p-2.5">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sobrasEFaltas.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        Nenhuma sobra ou falta registrada no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    sobrasEFaltas.map((sf, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80">
                        <td className="p-2.5 font-mono">{formatarDataBR(sf.data)}</td>
                        <td className="p-2.5 font-semibold text-slate-800">{sf.lojaCodigo}</td>
                        <td className="p-2.5 text-slate-900">{sf.responsavel}</td>
                        <td className="p-2.5 font-medium">
                          {/* Texto linear sem badge */}
                          <span
                            className={sf.tipo === 'sobra' ? 'text-emerald-700' : 'text-rose-700'}
                          >
                            {sf.tipo === 'sobra' ? 'Sobra de Caixa' : 'Falta de Caixa'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          <span
                            className={sf.tipo === 'sobra' ? 'text-emerald-700' : 'text-rose-700'}
                          >
                            {sf.tipo === 'sobra' ? '+' : '-'} R$ {Math.abs(sf.diferenca).toFixed(2)}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-600 max-w-xs truncate">{sf.detalhes}</td>
                        <td className="p-2.5 text-slate-600">{sf.statusConciliacao}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
export default FechamentosLista
