import React, { useEffect, useState, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type {
  Loja,
  MetaModeloOperacao,
  MetaLojaConfig,
  MetaMensal,
  MetaDistribuicaoDiaria,
  Fechamento,
} from '@/types'
import {
  listarModelosOperacao,
  obterOuCriarConfigLoja,
  listarMetasMensaisLoja,
  listarDistribuicaoDiaria,
} from '@/services/metas'
import {
  Target,
  FileSpreadsheet,
  CalendarDays,
  Settings2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Edit2,
  Upload,
  RefreshCw,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ModalImportacaoMetas } from '@/components/metas/ModalImportacaoMetas'
import { ModalDistribuicaoDiaria } from '@/components/metas/ModalDistribuicaoDiaria'
import { ModalEditarMetaMensal } from '@/components/metas/ModalEditarMetaMensal'
import { ModalConfigurarModeloLoja } from '@/components/metas/ModalConfigurarModeloLoja'
import { ModalEditarDiaDistribuicao } from '@/components/metas/ModalEditarDiaDistribuicao'
import { ModalCampanhasLoja } from '@/components/metas/ModalCampanhasLoja'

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

export const Metas: React.FC = () => {
  const { user, perfil, isAdmin } = useAuth()

  // Permissões: Admin e Financeiro têm acesso pleno de edição e importação (restringir conforme regra de negócio)
  const perfilNome = (user?.perfil || perfil || '').toLowerCase()
  const podeEditarMetas =
    isAdmin ||
    perfilNome.includes('financeiro') ||
    perfilNome.includes('admin') ||
    perfilNome === 'administrador'

  // Estado geral
  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>('')
  const [anoSelecionado, setAnoSelecionado] = useState<number>(new Date().getFullYear())
  const [tipoPeriodo, setTipoPeriodo] = useState<'ano' | 'personalizado'>('ano')
  const [dataInicioPersonalizada, setDataInicioPersonalizada] = useState<string>(
    `${new Date().getFullYear()}-01-01`,
  )
  const [dataFimPersonalizada, setDataFimPersonalizada] = useState<string>(
    `${new Date().getFullYear()}-12-31`,
  )
  const [abaAtiva, setAbaAtiva] = useState<'grade_mensal' | 'distribuicao_diaria'>('grade_mensal')

  // Configuração do modelo da loja
  const [modelos, setModelos] = useState<MetaModeloOperacao[]>([])
  const [lojaConfig, setLojaConfig] = useState<MetaLojaConfig | null>(null)

  // Metas do ano atual e ano anterior (para cálculo de atingimento e % vs ano anterior)
  const [metasAnoAtual, setMetasAnoAtual] = useState<MetaMensal[]>([])
  const [metasAnoAnterior, setMetasAnoAnterior] = useState<MetaMensal[]>([])
  const [distribuicoesIntervalo, setDistribuicoesIntervalo] = useState<MetaDistribuicaoDiaria[]>([])
  const [fechamentosIntervalo, setFechamentosIntervalo] = useState<Fechamento[]>([])
  const [loading, setLoading] = useState(true)

  // Distribuição Diária
  const [mesDistribuicao, setMesDistribuicao] = useState<number>(new Date().getMonth() + 1)
  const [distribuicaoDiaria, setDistribuicaoDiaria] = useState<MetaDistribuicaoDiaria[]>([])
  const [loadingDistribuicao, setLoadingDistribuicao] = useState(false)

  // Modais
  const [modalImportacaoOpen, setModalImportacaoOpen] = useState(false)
  const [modalDistribuicaoOpen, setModalDistribuicaoOpen] = useState(false)
  const [modalEditarMensalOpen, setModalEditarMensalOpen] = useState(false)
  const [mesParaEditar, setMesParaEditar] = useState<number>(new Date().getMonth() + 1)
  const [modalConfigModeloOpen, setModalConfigModeloOpen] = useState(false)
  const [modalEditarDiaOpen, setModalEditarDiaOpen] = useState(false)
  const [diaParaEditar, setDiaParaEditar] = useState<MetaDistribuicaoDiaria | null>(null)
  const [modalCampanhasOpen, setModalCampanhasOpen] = useState(false)

  // Carregar lojas e modelos ao iniciar
  useEffect(() => {
    async function init() {
      try {
        const [lojasRes, modelosRes] = await Promise.all([
          pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
          listarModelosOperacao(),
        ])

        // Filtra lojas ativas e retira a retaguarda se desejar, mas mantém todas operacionais
        const operacionais = lojasRes.filter((l) => l.codigo !== 'RET')
        setLojas(operacionais.length > 0 ? operacionais : lojasRes)
        setModelos(modelosRes)

        if (operacionais.length > 0) {
          setLojaSelecionadaId(operacionais[0].id)
        } else if (lojasRes.length > 0) {
          setLojaSelecionadaId(lojasRes[0].id)
        }
      } catch (err) {
        console.error('Erro ao inicializar metas:', err)
      }
    }
    init()
  }, [])

  // Carregar config da loja e metas do ano
  const carregarDadosLoja = async () => {
    if (!lojaSelecionadaId) return
    try {
      setLoading(true)
      const [cfg, metasRes] = await Promise.all([
        obterOuCriarConfigLoja(lojaSelecionadaId),
        listarMetasMensaisLoja(lojaSelecionadaId, anoSelecionado),
      ])

      setLojaConfig(cfg)
      setMetasAnoAtual(metasRes.atual)
      setMetasAnoAnterior(metasRes.anterior)

      if (tipoPeriodo === 'personalizado' && dataInicioPersonalizada && dataFimPersonalizada) {
        // Carrega distribuições diárias e fechamentos do intervalo personalizado
        const dInicio = dataInicioPersonalizada.substring(0, 10)
        const dFim = dataFimPersonalizada.substring(0, 10)
        const [distRes, fechRes] = await Promise.all([
          pb
            .collection('metas_distribuicao_diaria')
            .getFullList<MetaDistribuicaoDiaria>({
              filter: `loja_id = '${lojaSelecionadaId}' && data >= '${dInicio} 00:00:00.000Z' && data <= '${dFim} 23:59:59.999Z'`,
            })
            .catch(() => []),
          pb
            .collection('fechamentos')
            .getFullList<Fechamento>({
              filter: `loja_id = '${lojaSelecionadaId}' && data >= '${dInicio} 00:00:00.000Z' && data <= '${dFim} 23:59:59.999Z'`,
            })
            .catch(() => []),
        ])
        setDistribuicoesIntervalo(distRes)
        setFechamentosIntervalo(fechRes)
      }
    } catch (err) {
      console.error('Erro ao carregar dados da loja:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDadosLoja()
  }, [
    lojaSelecionadaId,
    anoSelecionado,
    tipoPeriodo,
    dataInicioPersonalizada,
    dataFimPersonalizada,
  ])

  // Carregar distribuição diária se a aba estiver ativa
  const carregarDistribuicao = async () => {
    if (!lojaSelecionadaId) return
    try {
      setLoadingDistribuicao(true)
      const comp = `${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`
      const dados = await listarDistribuicaoDiaria(lojaSelecionadaId, comp)
      setDistribuicaoDiaria(dados)
    } catch (err) {
      console.error('Erro ao carregar distribuição diária:', err)
    } finally {
      setLoadingDistribuicao(false)
    }
  }

  useEffect(() => {
    if (abaAtiva === 'distribuicao_diaria') {
      carregarDistribuicao()
    }
  }, [lojaSelecionadaId, anoSelecionado, mesDistribuicao, abaAtiva])

  const lojaAtiva = useMemo(
    () => lojas.find((l) => l.id === lojaSelecionadaId) || null,
    [lojas, lojaSelecionadaId],
  )

  const modeloAtivo = useMemo(() => {
    if (!lojaConfig) return null
    return (
      (lojaConfig.expand?.modelo_id as MetaModeloOperacao) ||
      modelos.find((m) => m.id === lojaConfig.modelo_id) ||
      null
    )
  }, [lojaConfig, modelos])

  const modeloCodigo = modeloAtivo?.codigo || 'cacau_pingo'

  // Mapeamento dos 12 meses indexados
  const mapaMetasAtual = useMemo(() => {
    const map = new Map<number, MetaMensal>()
    for (const m of metasAnoAtual) {
      map.set(m.mes, m)
    }
    return map
  }, [metasAnoAtual])

  const mapaMetasAnterior = useMemo(() => {
    const map = new Map<number, MetaMensal>()
    for (const m of metasAnoAnterior) {
      map.set(m.mes, m)
    }
    return map
  }, [metasAnoAnterior])

  // Formatação de valores
  const formatBRL = (val?: number) => {
    if (val === undefined || val === null || val === 0) return '-'
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val)
  }

  const formatNumero = (val?: number, decimais = 0) => {
    if (val === undefined || val === null || val === 0) return '-'
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: decimais,
      maximumFractionDigits: decimais,
    }).format(val)
  }

  const formatPercent = (val?: number, comSinal = false) => {
    if (val === undefined || val === null || isNaN(val) || !isFinite(val) || val === 0) return '-'
    const sinal = comSinal && val > 0 ? '+' : ''
    return `${sinal}${val.toFixed(1)}%`
  }

  // Totais do período (seja ano inteiro ou período personalizado)
  const totaisAno = useMemo(() => {
    if (tipoPeriodo === 'personalizado' && dataInicioPersonalizada && dataFimPersonalizada) {
      // Cálculo exato no intervalo personalizado:
      // Realizado: soma dos fechamentos reais no intervalo
      let realizadoFat = 0
      let realizadoTickets = 0
      let diasComFechamento = 0

      for (const f of fechamentosIntervalo) {
        if (f.total_dia && f.total_dia > 0) {
          realizadoFat += f.total_dia
          realizadoTickets += f.quantidade_tickets || 0
          diasComFechamento++
        }
      }

      // Meta do período: soma das metas diárias distribuídas no intervalo;
      // se não houver distribuição diária para certos dias, usa pró-rata da meta mensal proporcional
      const mapaDist = new Map<string, MetaDistribuicaoDiaria>()
      for (const d of distribuicoesIntervalo) {
        if (d.data) mapaDist.set(d.data.substring(0, 10), d)
      }

      let meta1 = 0
      let meta2 = 0
      let meta3 = 0

      const dIni = new Date(`${dataInicioPersonalizada}T00:00:00`)
      const dFim = new Date(`${dataFimPersonalizada}T00:00:00`)

      // Itera dia a dia no intervalo
      const cur = new Date(dIni)
      while (cur <= dFim) {
        const y = cur.getFullYear()
        const m = cur.getMonth() + 1
        const diaNum = cur.getDate()
        const dtStr = `${y}-${String(m).padStart(2, '0')}-${String(diaNum).padStart(2, '0')}`

        const distDia = mapaDist.get(dtStr)
        if (distDia && distDia.meta_faturamento_dia !== undefined) {
          meta1 += distDia.meta_faturamento_dia || 0
          meta2 += distDia.meta_faturamento_dia || 0
        } else {
          // Pró-rata por dia do mês com fallback de peso
          const metaMes = y === anoSelecionado ? mapaMetasAtual.get(m) : undefined
          const diasNoMes = new Date(y, m, 0).getDate()
          const m1 = metaMes?.meta_1 || 0
          const m2 = metaMes?.meta_2 || 0
          const m3 = metaMes?.meta_3 || 0
          meta1 += diasNoMes > 0 ? m1 / diasNoMes : 0
          meta2 += diasNoMes > 0 ? m2 / diasNoMes : 0
          meta3 += diasNoMes > 0 ? m3 / diasNoMes : 0
        }

        cur.setDate(cur.getDate() + 1)
      }

      const atingimentoGeral = meta1 > 0 ? (realizadoFat / meta1) * 100 : 0
      const tmGeral = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0

      return {
        meta1,
        meta2,
        meta3,
        realizadoFat,
        realizadoTickets,
        realizadoVolume: 0,
        mesesComRealizado: diasComFechamento,
        atingimentoGeral,
        crescimentoVsAnoAnterior: 0,
        tmGeral,
        pmGeral: 0,
        paGeral: 0,
        ehPersonalizado: true,
      }
    }

    // Período Ano Inteiro (padrão)
    let meta1 = 0
    let meta2 = 0
    let meta3 = 0
    let realizadoFat = 0
    let realizadoTickets = 0
    let realizadoVolume = 0
    let mesesComRealizado = 0

    let fatAnteriorTotal = 0

    for (let mes = 1; mes <= 12; mes++) {
      const at = mapaMetasAtual.get(mes)
      const ant = mapaMetasAnterior.get(mes)

      if (at) {
        meta1 += at.meta_1 || 0
        meta2 += at.meta_2 || 0
        meta3 += at.meta_3 || 0
        if (at.realizado_faturamento && at.realizado_faturamento > 0) {
          realizadoFat += at.realizado_faturamento
          realizadoTickets += at.realizado_tickets || 0
          realizadoVolume += at.realizado_volume || 0
          mesesComRealizado++
        }
      }

      if (ant && ant.realizado_faturamento) {
        fatAnteriorTotal += ant.realizado_faturamento
      }
    }

    const atingimentoGeral = meta1 > 0 ? (realizadoFat / meta1) * 100 : 0
    const crescimentoVsAnoAnterior =
      fatAnteriorTotal > 0 ? ((realizadoFat - fatAnteriorTotal) / fatAnteriorTotal) * 100 : 0
    const tmGeral = realizadoTickets > 0 ? realizadoFat / realizadoTickets : 0
    const pmGeral = realizadoVolume > 0 ? realizadoFat / realizadoVolume : 0
    const paGeral = realizadoTickets > 0 ? realizadoVolume / realizadoTickets : 0

    return {
      meta1,
      meta2,
      meta3,
      realizadoFat,
      realizadoTickets,
      realizadoVolume,
      mesesComRealizado,
      atingimentoGeral,
      crescimentoVsAnoAnterior,
      tmGeral,
      pmGeral,
      paGeral,
      ehPersonalizado: false,
    }
  }, [
    tipoPeriodo,
    dataInicioPersonalizada,
    dataFimPersonalizada,
    distribuicoesIntervalo,
    fechamentosIntervalo,
    anoSelecionado,
    mapaMetasAtual,
    mapaMetasAnterior,
  ])

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto pb-12">
      {/* CABEÇALHO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-amber-600" />
            <h1 className="text-lg font-bold text-slate-900">Planejamento e Gestão de Metas</h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Metas comerciais mensais baseadas no histórico do ano anterior, comparativos % e
            distribuição diária de faturamento.
          </p>
        </div>

        {/* Seleção de Loja, Ano e Configuração */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-52">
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

          {podeEditarMetas && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalImportacaoOpen(true)}
                className="text-xs h-9 gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-600" />
                Importar Planilha
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalConfigModeloOpen(true)}
                className="text-xs h-9 gap-1.5 border-slate-200 text-slate-700 hover:bg-slate-50"
                title="Configurar qual modelo de operação esta loja utiliza"
              >
                <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                Modelo:{' '}
                {lojaAtiva
                  ? `${lojaAtiva.codigo} — ${modeloAtivo?.nome?.split('/')[0] || 'Configurar'}`
                  : 'Configurar'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* TABS SIMPLES SEM BADGES */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setAbaAtiva('grade_mensal')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
            abaAtiva === 'grade_mensal'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Grade Histórica de Metas ({anoSelecionado})
        </button>

        <button
          type="button"
          onClick={() => setAbaAtiva('distribuicao_diaria')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
            abaAtiva === 'distribuicao_diaria'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          Distribuição Diária de Metas
        </button>

        <div className="ml-auto flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block"></span>
            Planejamento futuro
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block"></span>
            Meta Batida
          </span>
        </div>
      </div>

      {/* ABA 1: GRADE HISTÓRICA DE METAS */}
      {abaAtiva === 'grade_mensal' && (
        <div className="space-y-4">
          {/* Card Resumo Anual */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Meta 1 Anual
              </span>
              <strong className="text-sm font-bold text-slate-900">
                {formatBRL(totaisAno.meta1)}
              </strong>
            </div>

            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Realizado Acumulado
              </span>
              <strong className="text-sm font-bold text-slate-900">
                {formatBRL(totaisAno.realizadoFat)}
              </strong>
              <span className="text-[10px] text-slate-500 block">
                {totaisAno.mesesComRealizado} mês(es) com fechamento
              </span>
            </div>

            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Atingimento M1
              </span>
              <strong
                className={`text-sm font-bold ${
                  totaisAno.atingimentoGeral >= 100 ? 'text-emerald-700' : 'text-slate-800'
                }`}
              >
                {formatPercent(totaisAno.atingimentoGeral)}
              </strong>
            </div>

            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Vs Ano Anterior ({anoSelecionado - 1})
              </span>
              <strong
                className={`text-sm font-bold flex items-center gap-1 ${
                  totaisAno.crescimentoVsAnoAnterior >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {totaisAno.crescimentoVsAnoAnterior >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                {formatPercent(totaisAno.crescimentoVsAnoAnterior, true)}
              </strong>
            </div>

            <div className="bg-white p-3 rounded-lg border border-slate-200">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                Tickets / TM Médio
              </span>
              <strong className="text-sm font-bold text-slate-900">
                {formatNumero(totaisAno.realizadoTickets)} tks
              </strong>
              <span className="text-[10px] text-slate-500 block">
                TM: {formatBRL(totaisAno.tmGeral)}
              </span>
            </div>

            {modeloCodigo === 'havaianas' ? (
              <div className="bg-white p-3 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Volume / PM / P/A
                </span>
                <strong className="text-sm font-bold text-slate-900">
                  {formatNumero(totaisAno.realizadoVolume)} pçs
                </strong>
                <span className="text-[10px] text-slate-500 block">
                  PM: {formatBRL(totaisAno.pmGeral)} • PA: {totaisAno.paGeral.toFixed(2)}
                </span>
              </div>
            ) : (
              <div className="bg-white p-3 rounded-lg border border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Modelo Ativo — {lojaAtiva?.codigo}
                </span>
                <strong
                  className="text-xs font-semibold text-slate-800 block truncate"
                  title={`${lojaAtiva?.codigo} — ${lojaAtiva?.nome}`}
                >
                  {lojaAtiva?.codigo} — {lojaAtiva?.nome}
                </strong>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  {modeloAtivo?.nome || 'Cacau / Pingo Doce'}
                </span>
              </div>
            )}
          </div>

          {/* TABELA ESTILO PLANILHA COM DESTAQUES VERMELHO (PLANEJAMENTO) E VERDE (META BATIDA) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-3 border-b border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-600">
                Grade de Metas da Loja: <strong>{lojaAtiva?.codigo}</strong> — {lojaAtiva?.nome}
              </div>
              <div className="text-[11px] text-slate-400">
                Clique no botão de edição de cada mês para lançar metas ou puxar realizado dos
                fechamentos
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-28">
                      Mês / Ano
                    </th>
                    <th className="p-2.5 text-right border-r border-slate-200">Meta 1</th>
                    <th className="p-2.5 text-right border-r border-slate-200">Meta 2</th>
                    {['under_down', 'havaianas'].includes(modeloCodigo) && (
                      <th className="p-2.5 text-right border-r border-slate-200">Meta 3</th>
                    )}
                    <th className="p-2.5 text-right border-r border-slate-200 font-bold">
                      Realizado Fat.
                    </th>
                    <th className="p-2.5 text-center border-r border-slate-200">% Ating.</th>
                    <th className="p-2.5 text-right border-r border-slate-200">
                      Fat. {anoSelecionado - 1}
                    </th>
                    <th className="p-2.5 text-center border-r border-slate-200">% vs Ant.</th>

                    {/* Indicadores complementares do modelo */}
                    <th className="p-2.5 text-right border-r border-slate-200">Tickets</th>
                    <th className="p-2.5 text-right border-r border-slate-200">TM (R$)</th>
                    <th className="p-2.5 text-center border-r border-slate-200">TM vs Ant.</th>

                    {/* Específicos Under Down */}
                    {modeloCodigo === 'under_down' && (
                      <>
                        <th className="p-2.5 text-right border-r border-slate-200">Desconto R$</th>
                        <th className="p-2.5 text-center border-r border-slate-200">% Desconto</th>
                      </>
                    )}

                    {/* Específicos Havaianas */}
                    {modeloCodigo === 'havaianas' && (
                      <>
                        <th className="p-2.5 text-right border-r border-slate-200">Volume (pçs)</th>
                        <th className="p-2.5 text-right border-r border-slate-200">PM (R$)</th>
                        <th className="p-2.5 text-center border-r border-slate-200">P/A</th>
                      </>
                    )}

                    <th className="p-2.5 text-center w-24">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {MESES.map((mes) => {
                    const at = mapaMetasAtual.get(mes.num)
                    const ant = mapaMetasAnterior.get(mes.num)

                    const meta1 = at?.meta_1 || 0
                    const meta2 = at?.meta_2 || 0
                    const meta3 = at?.meta_3 || 0
                    const realizadoFat = at?.realizado_faturamento || 0

                    const atingimento =
                      meta1 > 0 && realizadoFat > 0 ? (realizadoFat / meta1) * 100 : 0
                    const bateuMeta = realizadoFat > 0 && meta1 > 0 && realizadoFat >= meta1
                    // Destaque funcional em vermelho para meses futuros / em planejamento (meta lançada sem realizado)
                    const ehPlanejamentoFuturo = meta1 > 0 && (!realizadoFat || realizadoFat === 0)

                    // Comparativo com mesmo mês do ano anterior
                    const fatAnterior = ant?.realizado_faturamento || 0
                    const compVsAnt =
                      fatAnterior > 0 && realizadoFat > 0
                        ? ((realizadoFat - fatAnterior) / fatAnterior) * 100
                        : null

                    // TM
                    const tmAtual =
                      at?.realizado_tm ||
                      (at?.realizado_tickets && realizadoFat
                        ? realizadoFat / at.realizado_tickets
                        : 0)
                    const tmAnt = ant?.realizado_tm || 0
                    const tmVsAnt =
                      tmAnt > 0 && tmAtual > 0 ? ((tmAtual - tmAnt) / tmAnt) * 100 : null

                    return (
                      <tr
                        key={mes.num}
                        className={`transition-colors hover:bg-slate-50/70 ${
                          bateuMeta
                            ? 'bg-emerald-50/50'
                            : ehPlanejamentoFuturo
                              ? 'bg-rose-50/40'
                              : ''
                        }`}
                      >
                        {/* Mês / Ano */}
                        <td className="p-2.5 font-medium text-slate-800 border-r border-slate-200 sticky left-0 bg-inherit z-10 flex items-center justify-between">
                          <span>
                            {mes.nome.substring(0, 3)}/{anoSelecionado}
                          </span>
                          {bateuMeta && (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-1 py-0.5 rounded">
                              BATIDA
                            </span>
                          )}
                          {ehPlanejamentoFuturo && (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-100/80 px-1 py-0.5 rounded">
                              PLAN
                            </span>
                          )}
                        </td>

                        {/* Meta 1 */}
                        <td
                          className={`p-2.5 text-right border-r border-slate-200 font-medium ${
                            ehPlanejamentoFuturo ? 'text-rose-700 font-bold' : 'text-slate-800'
                          }`}
                        >
                          {formatBRL(meta1)}
                        </td>

                        {/* Meta 2 */}
                        <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                          {formatBRL(meta2)}
                        </td>

                        {/* Meta 3 (Under Down e Havaianas) */}
                        {['under_down', 'havaianas'].includes(modeloCodigo) && (
                          <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                            {formatBRL(meta3)}
                          </td>
                        )}

                        {/* Realizado Faturamento */}
                        <td
                          className={`p-2.5 text-right border-r border-slate-200 font-bold ${
                            bateuMeta
                              ? 'text-emerald-800 bg-emerald-100/40'
                              : realizadoFat > 0
                                ? 'text-slate-900'
                                : 'text-slate-400'
                          }`}
                        >
                          {formatBRL(realizadoFat)}
                        </td>

                        {/* % Atingimento */}
                        <td
                          className={`p-2.5 text-center border-r border-slate-200 font-semibold ${
                            bateuMeta
                              ? 'text-emerald-800'
                              : atingimento > 0
                                ? 'text-slate-700'
                                : 'text-slate-400'
                          }`}
                        >
                          {formatPercent(atingimento)}
                        </td>

                        {/* Faturamento Ano Anterior */}
                        <td className="p-2.5 text-right border-r border-slate-200 text-slate-500">
                          {formatBRL(fatAnterior)}
                        </td>

                        {/* % vs Ano Anterior */}
                        <td
                          className={`p-2.5 text-center border-r border-slate-200 font-semibold ${
                            compVsAnt === null
                              ? 'text-slate-400'
                              : compVsAnt >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                          }`}
                        >
                          {compVsAnt !== null ? formatPercent(compVsAnt, true) : '-'}
                        </td>

                        {/* Tickets */}
                        <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                          {formatNumero(at?.realizado_tickets)}
                        </td>

                        {/* TM */}
                        <td className="p-2.5 text-right border-r border-slate-200 text-slate-700 font-medium">
                          {formatBRL(tmAtual)}
                        </td>

                        {/* TM vs Ant */}
                        <td
                          className={`p-2.5 text-center border-r border-slate-200 ${
                            tmVsAnt === null
                              ? 'text-slate-400'
                              : tmVsAnt >= 0
                                ? 'text-emerald-700 font-medium'
                                : 'text-rose-600 font-medium'
                          }`}
                        >
                          {tmVsAnt !== null ? formatPercent(tmVsAnt, true) : '-'}
                        </td>

                        {/* Under Down Extras */}
                        {modeloCodigo === 'under_down' && (
                          <>
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                              {formatBRL(at?.realizado_desconto_valor)}
                            </td>
                            <td className="p-2.5 text-center border-r border-slate-200 text-slate-700 font-medium">
                              {at?.realizado_desconto_percentual
                                ? `${at.realizado_desconto_percentual}%`
                                : '-'}
                            </td>
                          </>
                        )}

                        {/* Havaianas Extras */}
                        {modeloCodigo === 'havaianas' && (
                          <>
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-700">
                              {formatNumero(at?.realizado_volume)}
                            </td>
                            <td className="p-2.5 text-right border-r border-slate-200 text-slate-700 font-medium">
                              {formatBRL(at?.realizado_pm)}
                            </td>
                            <td className="p-2.5 text-center border-r border-slate-200 text-slate-700 font-medium">
                              {at?.realizado_pa ? at.realizado_pa.toFixed(2) : '-'}
                            </td>
                          </>
                        )}

                        {/* Ações */}
                        <td className="p-2 text-center">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!podeEditarMetas}
                            onClick={() => {
                              setMesParaEditar(mes.num)
                              setModalEditarMensalOpen(true)
                            }}
                            className="h-7 text-xs px-2 text-slate-600 hover:text-slate-900"
                            title="Editar metas ou realizado deste mês"
                          >
                            <Edit2 className="w-3.5 h-3.5 mr-1" />
                            Editar
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: DISTRIBUIÇÃO DIÁRIA DE METAS */}
      {abaAtiva === 'distribuicao_diaria' && (
        <div className="space-y-4">
          {/* Barra de controle de mês e geração */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-600 font-medium">Mês de Referência:</span>
              <div className="w-40">
                <Select
                  value={String(mesDistribuicao)}
                  onValueChange={(v) => setMesDistribuicao(parseInt(v, 10))}
                >
                  <SelectTrigger className="text-xs h-8 bg-white font-medium">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MESES.map((m) => (
                      <SelectItem key={m.num} value={String(m.num)} className="text-xs">
                        {m.nome} / {anoSelecionado}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={carregarDistribuicao}
                disabled={loadingDistribuicao}
                className="text-xs h-8 gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDistribuicao ? 'animate-spin' : ''}`} />
                Atualizar
              </Button>

              {podeEditarMetas && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setModalCampanhasOpen(true)}
                    className="text-xs h-8 gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
                    title="Cadastrar domingos e feriados em que esta loja abrirá para campanhas"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-amber-600" />
                    Aberturas de Campanha
                  </Button>

                  <Button
                    size="sm"
                    onClick={() => setModalDistribuicaoOpen(true)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 gap-1.5"
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    Gerar / Recalcular Distribuição Diária
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Grade Diária */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-3 border-b border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-600">
                Acompanhamento Diário: <strong>{lojaAtiva?.codigo}</strong> —{' '}
                {MESES.find((m) => m.num === mesDistribuicao)?.nome} / {anoSelecionado}
              </div>
              <div className="text-[11px] text-slate-500">
                Distribuição ponderada pelos dias da semana com base no histórico de vendas da loja
              </div>
            </div>

            {loadingDistribuicao ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Carregando distribuição diária...
              </div>
            ) : distribuicaoDiaria.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Info className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-600">
                  Nenhuma distribuição diária gerada para este mês ainda.
                </p>
                {podeEditarMetas && (
                  <Button
                    size="sm"
                    onClick={() => setModalDistribuicaoOpen(true)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
                  >
                    Gerar Distribuição Diária Agora
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2 border-r border-slate-200 w-24">Data</th>
                      <th className="p-2 border-r border-slate-200 w-24">Dia Semana</th>
                      <th className="p-2 text-center border-r border-slate-200 w-20">Peso %</th>
                      <th className="p-2 text-right border-r border-slate-200">Meta Dia (R$)</th>
                      <th className="p-2 text-right border-r border-slate-200">Meta MEC</th>
                      <th className="p-2 text-right border-r border-slate-200">Meta Cacau</th>
                      <th className="p-2 text-right border-r border-slate-200">Meta TM</th>
                      <th className="p-2 text-right border-r border-slate-200">Meta Tickets</th>
                      <th className="p-2 text-right border-r border-slate-200 font-bold">
                        Realizado Fat.
                      </th>
                      <th className="p-2 text-center border-r border-slate-200">% Ating.</th>
                      <th className="p-2 text-right border-r border-slate-200">Tickets Real.</th>
                      <th className="p-2 text-right border-r border-slate-200">TM Real.</th>
                      <th className="p-2 w-28">Observações</th>
                      <th className="p-2 text-center w-20">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {distribuicaoDiaria.map((item) => {
                      const dataFormatada = item.data
                        ? item.data.substring(0, 10).split('-').reverse().join('/')
                        : `Dia ${item.dia_mes}`

                      const metaDia = item.meta_faturamento_dia || 0
                      const realDia = item.realizado_faturamento_dia || 0
                      const ating = metaDia > 0 && realDia > 0 ? (realDia / metaDia) * 100 : 0
                      const bateu = realDia > 0 && metaDia > 0 && realDia >= metaDia
                      const ehFimDeSemana =
                        item.dia_semana === 'Sábado' || item.dia_semana === 'Domingo'

                      return (
                        <tr
                          key={item.id}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            bateu ? 'bg-emerald-50/40' : ehFimDeSemana ? 'bg-slate-50/30' : ''
                          }`}
                        >
                          <td className="p-2 font-medium text-slate-800 border-r border-slate-200">
                            {dataFormatada}
                          </td>
                          <td
                            className={`p-2 border-r border-slate-200 ${
                              ehFimDeSemana ? 'font-semibold text-indigo-900' : 'text-slate-600'
                            }`}
                          >
                            {item.dia_semana}
                          </td>
                          <td className="p-2 text-center border-r border-slate-200 text-slate-500 font-mono">
                            {item.peso_dia ? `${item.peso_dia}%` : '-'}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 font-medium text-slate-900">
                            {formatBRL(metaDia)}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                            {formatBRL(item.meta_mec_dia)}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                            {formatBRL(item.meta_cacau_dia)}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                            {formatBRL(item.meta_tm_dia)}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 text-slate-600">
                            {formatNumero(item.meta_tickets_dia)}
                          </td>
                          <td
                            className={`p-2 text-right border-r border-slate-200 font-bold ${
                              bateu
                                ? 'text-emerald-800 bg-emerald-100/30'
                                : realDia > 0
                                  ? 'text-slate-900'
                                  : 'text-slate-400'
                            }`}
                          >
                            {formatBRL(realDia)}
                          </td>
                          <td
                            className={`p-2 text-center border-r border-slate-200 font-semibold ${
                              bateu
                                ? 'text-emerald-700'
                                : ating > 0
                                  ? 'text-slate-700'
                                  : 'text-slate-400'
                            }`}
                          >
                            {formatPercent(ating)}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                            {formatNumero(item.realizado_tickets_dia)}
                          </td>
                          <td className="p-2 text-right border-r border-slate-200 text-slate-700">
                            {formatBRL(item.realizado_tm_dia)}
                          </td>
                          <td className="p-2 text-slate-500 truncate max-w-[120px]">
                            {item.observacao || '-'}
                          </td>
                          <td className="p-2 text-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!podeEditarMetas}
                              onClick={() => {
                                setDiaParaEditar(item)
                                setModalEditarDiaOpen(true)
                              }}
                              className="h-6 text-[11px] px-2 text-slate-600 hover:text-slate-900"
                            >
                              Editar
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: IMPORTAÇÃO DE PLANILHA */}
      {lojaAtiva && (
        <ModalImportacaoMetas
          open={modalImportacaoOpen}
          onOpenChange={setModalImportacaoOpen}
          lojaAtual={lojaAtiva}
          lojasDisponiveis={lojas}
          modelos={modelos}
          anoPadrao={anoSelecionado}
          onSucesso={carregarDadosLoja}
        />
      )}

      {/* MODAL 2: DISTRIBUIÇÃO DIÁRIA */}
      {lojaAtiva && (
        <ModalDistribuicaoDiaria
          open={modalDistribuicaoOpen}
          onOpenChange={setModalDistribuicaoOpen}
          loja={lojaAtiva}
          competencia={`${anoSelecionado}-${String(mesDistribuicao).padStart(2, '0')}`}
          metaMensal={mapaMetasAtual.get(mesDistribuicao) || null}
          onSucesso={carregarDistribuicao}
        />
      )}

      {/* MODAL 3: EDIÇÃO MENSAL */}
      {lojaAtiva && (
        <ModalEditarMetaMensal
          open={modalEditarMensalOpen}
          onOpenChange={setModalEditarMensalOpen}
          loja={lojaAtiva}
          modelo={modeloAtivo}
          ano={anoSelecionado}
          mes={mesParaEditar}
          metaExistente={mapaMetasAtual.get(mesParaEditar) || null}
          onSucesso={carregarDadosLoja}
        />
      )}

      {/* MODAL 4: CONFIGURAÇÃO DE MODELO DA LOJA */}
      {lojaAtiva && (
        <ModalConfigurarModeloLoja
          open={modalConfigModeloOpen}
          onOpenChange={setModalConfigModeloOpen}
          loja={lojaAtiva}
          configExistente={lojaConfig}
          modelos={modelos}
          onSucesso={carregarDadosLoja}
        />
      )}

      {/* MODAL 5: EDIÇÃO DE DIA NA DISTRIBUIÇÃO */}
      {lojaAtiva && (
        <ModalEditarDiaDistribuicao
          open={modalEditarDiaOpen}
          onOpenChange={setModalEditarDiaOpen}
          loja={lojaAtiva}
          diaItem={diaParaEditar}
          onSucesso={carregarDistribuicao}
        />
      )}

      {/* MODAL 6: ABERTURAS DE CAMPANHA */}
      {lojaAtiva && (
        <ModalCampanhasLoja
          open={modalCampanhasOpen}
          onOpenChange={setModalCampanhasOpen}
          loja={lojaAtiva}
          ano={anoSelecionado}
          onSucesso={carregarDistribuicao}
        />
      )}
    </div>
  )
}

export default Metas
