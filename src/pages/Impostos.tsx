import React, { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import pb from '@/lib/pocketbase/client'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import type { Loja, Empresa } from '@/types'
import {
  carregarGradeCompletaImpostosLoja,
  consolidarResumosImpostos,
  salvarConfigFiscalLoja,
  salvarDarfManual,
  type ResumoImpostosLoja,
  type LinhaGradeImpostosView,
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
  PlusCircle,
  Pencil,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModalLancamentoDarf } from '@/components/impostos/ModalLancamentoDarf'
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

export type PeriodicidadeFiltro = 'mensal' | 'trimestral' | 'semestral' | 'anual'

export interface LinhaPeriodicidadeAgrupada {
  chave: string // Rótulo da periodicidade, ex: "2026-07" ou "1º Trimestre/2026" ou "2026"
  subtitulo?: string // Competências contempladas, ex: "jan/2026 a mar/2026"
  ano: number
  mesPagamento: string
  faturamento: number // faturamento fiscal da competência
  faturamentoFonteSelecionada: number | null
  temDadosFonteSelecionada: boolean
  fonteFaturamentoUsada: 'metas' | 'fechamentos' | 'planilha'
  origemFaturamentoBase?: string
  impostos: number
  origemImpostosLinear?: string
  percentualImpostos: number // alíquota pontual do período (% impostos ÷ faturamento fiscal)
  mediaMovel12Meses: number // média móvel calculada sobre a base mensal original
  rbt12Acumulado: number // ancorado no último mês do agrupamento (baseado na fonte_faturamento)
  mesesFechadosCount: number
  darfMesAnteriorComp?: string
  darfMesAnteriorFat?: number
  valorIcmsDif?: number
}

export const Impostos: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, lojasAutorizadas, isAdmin } = useAuth()
  const { toast } = useToast()

  const [lojas, setLojas] = useState<Loja[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [lojaSelecionadaId, setLojaSelecionadaId] = useFiltroPersistente<string>(
    'impostos_loja',
    'loja_selecionada',
    canAccessAllStores ? 'all' : lojaAtiva?.id || '',
  )

  // Proteção: usuário sem canAccessAllStores não pode permanecer com 'all' selecionado
  useEffect(() => {
    if (!canAccessAllStores && lojaSelecionadaId === 'all') {
      if (lojaAtiva?.id) {
        setLojaSelecionadaId(lojaAtiva.id)
      } else if (lojasAutorizadas && lojasAutorizadas.length > 0) {
        setLojaSelecionadaId(lojasAutorizadas[0].id)
      }
    }
  }, [canAccessAllStores, lojaAtiva, lojasAutorizadas, lojaSelecionadaId, setLojaSelecionadaId])
  const [loading, setLoading] = useState<boolean>(true)
  const [resumo, setResumo] = useState<ResumoImpostosLoja | null>(null)

  // Filtros de período (início/fim livres e atalho de ano)
  const [filtroPeriodoInicio, setFiltroPeriodoInicio] = useFiltroPersistente<string>(
    'impostos',
    'periodoInicio',
    '',
  )
  const [filtroPeriodoFim, setFiltroPeriodoFim] = useFiltroPersistente<string>(
    'impostos',
    'periodoFim',
    '',
  )
  const [anoFiltro, setAnoFiltro] = useFiltroPersistente<string>('impostos', 'ano', '2026')

  // Novo filtro de Periodicidade: Mensal / Trimestral / Semestral / Anual
  const [periodicidade, setPeriodicidade] = useFiltroPersistente<PeriodicidadeFiltro>(
    'impostos',
    'periodicidade',
    'mensal',
  )

  // Modal de Lançamento / Edição Manual
  const [modalLancamentoOpen, setModalLancamentoOpen] = useState(false)
  const [linhaEmEdicao, setLinhaEmEdicao] = useState<LinhaGradeImpostosView | null>(null)
  const [competenciaNova, setCompetenciaNova] = useState<string>('')

  // Modal de Configuração Fiscal
  const [modalConfigOpen, setModalConfigOpen] = useState(false)
  const [tetoConfig, setTetoConfig] = useState<string>('4800000')
  const [metaFiscalConfig, setMetaFiscalConfig] = useState<string>('0')
  const [fonteConfig, setFonteConfig] = useState<'metas' | 'fechamentos' | 'planilha'>(
    'fechamentos',
  )
  const [salvandoConfig, setSalvandoConfig] = useState(false)

  // Diálogo mínimo: Faturamento Fiscal manual da competência (vence sobre metas/planilha)
  const [modalFatManualOpen, setModalFatManualOpen] = useState(false)
  const [compFatManual, setCompFatManual] = useState<string>('')
  const [valorFatManual, setValorFatManual] = useState<string>('')
  const [linhaFatManual, setLinhaFatManual] = useState<LinhaGradeImpostosView | null>(null)
  const [salvandoFatManual, setSalvandoFatManual] = useState(false)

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

        // Se ainda não houver seleção válida:
        if (!lojaSelecionadaId) {
          if (canAccessAllStores) {
            setLojaSelecionadaId('all')
          } else if (lojaAtiva?.id) {
            setLojaSelecionadaId(lojaAtiva.id)
          } else if (lList.length > 0) {
            setLojaSelecionadaId(lList[0].id)
          }
        }
      } catch (err) {
        console.error('Erro ao carregar lojas e empresas:', err)
      }
    }
    carregarCadastros()
  }, [lojaAtiva, canAccessAllStores])

  // Inicializa o filtro livre com o ano padrão 2026 (2026-01 a 2026-12)
  useEffect(() => {
    if (!filtroPeriodoInicio && !filtroPeriodoFim && anoFiltro === '2026') {
      setFiltroPeriodoInicio('2026-01')
      setFiltroPeriodoFim('2026-12')
    }
  }, [anoFiltro, filtroPeriodoInicio, filtroPeriodoFim])

  const isTodasLojas = useMemo(() => {
    return canAccessAllStores && lojaSelecionadaId === 'all'
  }, [canAccessAllStores, lojaSelecionadaId])

  // 2. Carrega dados da loja selecionada ou modo consolidado
  const lojaAtual = useMemo(() => {
    if (isTodasLojas) return null
    return lojas.find((l) => l.id === lojaSelecionadaId) || lojas[0] || null
  }, [lojas, lojaSelecionadaId, isTodasLojas])

  const empresaAtual = useMemo(() => {
    if (!lojaAtual?.empresa_id) return null
    return empresas.find((e) => e.id === lojaAtual.empresa_id) || null
  }, [empresas, lojaAtual])

  // L1 é Lucro Presumido, não Simples Nacional
  const ehL1LucroPresumido = useMemo(() => {
    if (isTodasLojas || !lojaAtual) return false
    const cod = (lojaAtual.codigo || '').toLowerCase().replace(/\s+/g, '')
    const nome = (lojaAtual.nome || '').toLowerCase()
    return (
      cod === 'loja01' ||
      cod === 'l1' ||
      cod === 'l01' ||
      (nome.includes('taubaté shopping') && nome.includes('cacau'))
    )
  }, [lojaAtual, isTodasLojas])

  const carregarDadosLoja = async () => {
    if (lojas.length === 0) return
    setLoading(true)
    try {
      if (isTodasLojas) {
        // Carrega todas as lojas acessíveis em paralelo e consolida
        const lojasAlvo = canAccessAllStores
          ? lojas
          : lojasAutorizadas.length > 0
            ? lojasAutorizadas
            : lojas
        const promessas = lojasAlvo.map((l) => {
          const emp = l.empresa_id ? empresas.find((e) => e.id === l.empresa_id) : undefined
          return carregarGradeCompletaImpostosLoja(
            l.id,
            l.codigo,
            l.nome,
            emp?.id,
            emp?.cnpj,
            emp?.razao_social,
          )
        })
        const resumosLojas = await Promise.all(promessas)
        const consolidado = consolidarResumosImpostos(resumosLojas)
        setResumo(consolidado)
        setTetoConfig(String(consolidado.tetoRbt12 || 4800000))
        setMetaFiscalConfig(String(consolidado.metaFiscal2026 || 0))
        setFonteConfig(consolidado.fonteFaturamento || 'fechamentos')
      } else if (lojaAtual) {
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
        setFonteConfig(res.fonteFaturamento || 'planilha')
      }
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
    if (lojas.length > 0) {
      carregarDadosLoja()
    }
  }, [lojaSelecionadaId, isTodasLojas, lojas, empresas])

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  const formatPct = (val: number) => {
    return `${(val || 0).toFixed(2).replace('.', ',')}%`
  }

  const formatCompetenciaExtenso = (comp: string) => {
    if (!comp) return ''
    const [ano, mes] = comp.split('-')
    const nomes = [
      '',
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]
    const mNum = parseInt(mes, 10)
    return `${nomes[mNum] || mes}/${ano}`
  }

  const { user, perfil } = useAuth()
  const podeLancarOuEditar = useMemo(() => {
    const perfilStr = (perfil || user?.perfil || '').toLowerCase()
    return (
      isAdmin ||
      perfil === 'Administrador' ||
      perfil === 'Financeiro' ||
      perfilStr === 'administrador' ||
      perfilStr.includes('admin') ||
      perfilStr.includes('financeiro')
    )
  }, [isAdmin, perfil, user])

  const anosDisponiveis = useMemo(() => {
    const setAnos = new Set<string>()
    if (resumo) {
      resumo.linhas.forEach((l) => setAnos.add(String(l.ano)))
    }
    // Inclui sempre 2025, 2026 e 2027 para permitir navegar para o futuro
    setAnos.add('2025')
    setAnos.add('2026')
    setAnos.add('2027')
    return Array.from(setAnos).sort()
  }, [resumo])

  // Sincroniza período inicial e final quando muda o atalho de ano
  const handleAnoFiltroChange = (ano: string) => {
    setAnoFiltro(ano)
    if (ano === 'todos') {
      setFiltroPeriodoInicio('')
      setFiltroPeriodoFim('')
    } else {
      setFiltroPeriodoInicio(`${ano}-01`)
      setFiltroPeriodoFim(`${ano}-12`)
    }
  }

  // Avançar / retroceder competência no período filtrado
  const avancarAnoFiltro = () => {
    const anoNum = parseInt(anoFiltro, 10)
    if (!isNaN(anoNum)) {
      const prox = String(anoNum + 1)
      handleAnoFiltroChange(prox)
    } else if (filtroPeriodoFim) {
      const [anoStr, mesStr] = filtroPeriodoFim.split('-')
      const anoNumFim = parseInt(anoStr, 10) + 1
      handleAnoFiltroChange(String(anoNumFim))
    }
  }

  const retrocederAnoFiltro = () => {
    const anoNum = parseInt(anoFiltro, 10)
    if (!isNaN(anoNum)) {
      const ant = String(anoNum - 1)
      handleAnoFiltroChange(ant)
    } else if (filtroPeriodoInicio) {
      const [anoStr] = filtroPeriodoInicio.split('-')
      const anoNumIni = parseInt(anoStr, 10) - 1
      handleAnoFiltroChange(String(anoNumIni))
    }
  }

  // Filtragem estrita das linhas mensais conforme o período ativo,
  // preenchendo competências vazias quando o usuário filtra um ano ou período futuro!
  const linhasFiltradasPeriodo = useMemo(() => {
    if (!resumo) return []
    const mapaLinhasExistentes = new Map<string, LinhaGradeImpostosView>()
    resumo.linhas.forEach((l) => mapaLinhasExistentes.set(l.competencia, l))

    // Se houver filtro de início e fim, ou filtro por ano, podemos gerar as competências do intervalo
    let compInicio = filtroPeriodoInicio
    let compFim = filtroPeriodoFim

    if (anoFiltro !== 'todos' && !compInicio && !compFim) {
      compInicio = `${anoFiltro}-01`
      compFim = `${anoFiltro}-12`
    }

    // Se temos intervalo delimitado, gera todos os meses do intervalo para permitir visualização futura
    if (compInicio && compFim && compInicio <= compFim) {
      const [anoIni, mesIni] = compInicio.split('-').map((v) => parseInt(v, 10))
      const [anoFim, mesFim] = compFim.split('-').map((v) => parseInt(v, 10))

      const linhasCompletas: LinhaGradeImpostosView[] = []
      let curAno = anoIni
      let curMes = mesIni

      while (curAno < anoFim || (curAno === anoFim && curMes <= mesFim)) {
        const comp = `${curAno}-${String(curMes).padStart(2, '0')}`
        const existente = mapaLinhasExistentes.get(comp)

        if (existente) {
          linhasCompletas.push(existente)
        } else {
          // Linha futura / vazia: não fecha o mês, faturamento e impostos zerados
          let mesProx = curMes + 1
          let anoProx = curAno
          if (mesProx > 12) {
            mesProx = 1
            anoProx++
          }
          const dataVencimento = `${anoProx}-${String(mesProx).padStart(2, '0')}-20`
          const mesPagamento = `${anoProx}-${String(mesProx).padStart(2, '0')}`

          linhasCompletas.push({
            competencia: comp,
            ano: curAno,
            mes: curMes,
            dataVencimento,
            mesPagamento,
            faturamento: 0,
            faturamentoFonteSelecionada: null,
            temDadosFonteSelecionada: false,
            fonteFaturamentoUsada: resumo.fonteFaturamento || 'planilha',
            impostos: 0,
            percentualImpostos: 0,
            mediaMovel12Meses: 0,
            rbt12Acumulado: 0,
            mesFechado: false,
          })
        }

        curMes++
        if (curMes > 12) {
          curMes = 1
          curAno++
        }
      }

      return linhasCompletas
    }

    // Se for "todos os anos" sem início/fim delimitado, retorna todas as linhas existentes
    let base = resumo.linhas
    if (compInicio) {
      base = base.filter((l) => l.competencia >= compInicio)
    }
    if (compFim) {
      base = base.filter((l) => l.competencia <= compFim)
    }

    return base
  }, [resumo, anoFiltro, filtroPeriodoInicio, filtroPeriodoFim])

  // Meses efetivamente fechados dentro do período filtrado (com DARF / impostos > 0)
  const mesesFechadosFiltrados = useMemo(() => {
    return linhasFiltradasPeriodo.filter((l) => l.mesFechado && l.impostos > 0)
  }, [linhasFiltradasPeriodo])

  // Meses com faturamento no período filtrado
  const mesesComFaturamentoFiltrados = useMemo(() => {
    return linhasFiltradasPeriodo.filter((l) => (l.faturamento || 0) > 0)
  }, [linhasFiltradasPeriodo])

  // Agregações do cabeçalho SINCRONIZADAS COM O FILTRO ATIVO:
  // (1) Acumulado de Faturamento Fiscal soma TODOS os meses com realizado na janela exibida
  //     (mesmo critério de /metas)
  const totalFaturamentoPeriodoFiltrado = useMemo(() => {
    return linhasFiltradasPeriodo.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
  }, [linhasFiltradasPeriodo])

  // (2) Acumulado de Impostos soma apenas meses fechados (com DARF lançado)
  const totalImpostosPeriodoFiltrado = useMemo(() => {
    return mesesFechadosFiltrados.reduce((acc, curr) => acc + curr.impostos, 0)
  }, [mesesFechadosFiltrados])

  // (3) % Efetiva acumulada: soma impostos (meses fechados) ÷ soma faturamento da MESMA competência desses meses fechados
  const aliquotaMediaPeriodoFiltrada = useMemo(() => {
    const fatMesesFechados = mesesFechadosFiltrados.reduce(
      (acc, curr) => acc + (curr.faturamento || 0),
      0,
    )
    if (fatMesesFechados > 0) {
      return (totalImpostosPeriodoFiltrado / fatMesesFechados) * 100
    }
    return 0
  }, [mesesFechadosFiltrados, totalImpostosPeriodoFiltrado])

  // RBT12 Ancorado no ÚLTIMO mês com dados dentro do período filtrado
  const ultimoMesComDados = useMemo(() => {
    if (linhasFiltradasPeriodo.length === 0) return null
    // Prioriza o último mês que esteja fechado, ou o último filtrado
    const fechados = linhasFiltradasPeriodo.filter((l) => l.mesFechado)
    if (fechados.length > 0) {
      return fechados[fechados.length - 1]
    }
    return linhasFiltradasPeriodo[linhasFiltradasPeriodo.length - 1]
  }, [linhasFiltradasPeriodo])

  const rbt12Ancorado = useMemo(() => {
    if (!ultimoMesComDados) return 0
    return ultimoMesComDados.rbt12Acumulado || 0
  }, [ultimoMesComDados])

  const rotuloRbt12 = useMemo(() => {
    if (!ultimoMesComDados) return 'RBT12 — últimos 12 meses'
    return `RBT12 — últimos 12 meses até ${formatCompetenciaExtenso(ultimoMesComDados.competencia)}`
  }, [ultimoMesComDados])

  const percentualTetoUtilizadoFiltrado = useMemo(() => {
    const teto = resumo?.tetoRbt12 || 4800000
    if (ehL1LucroPresumido || teto <= 0) return 0
    return (rbt12Ancorado / teto) * 100
  }, [resumo, rbt12Ancorado, ehL1LucroPresumido])

  // Média móvel média/âncora no período filtrado
  const mediaMovelAncorada = useMemo(() => {
    if (!ultimoMesComDados) return 0
    return ultimoMesComDados.mediaMovel12Meses || 0
  }, [ultimoMesComDados])

  type ColunaImposto =
    | 'periodo'
    | 'mes_pagto'
    | 'faturamento'
    | 'impostos'
    | 'aliquota'
    | 'media_movel'
    | 'rbt12'
  const [ordImposto, setOrdImposto] = useState<EstadoOrdenacao<ColunaImposto> | null>(null)

  // Agrupamento das linhas da grade conforme a PERIODICIDADE selecionada:
  // Mensal / Trimestral / Semestral / Anual
  const linhasGradeAgrupadas = useMemo<LinhaPeriodicidadeAgrupada[]>(() => {
    if (linhasFiltradasPeriodo.length === 0) return []

    if (periodicidade === 'mensal') {
      return linhasFiltradasPeriodo.map((l) => ({
        chave: l.competencia,
        subtitulo: formatCompetenciaExtenso(l.competencia),
        ano: l.ano,
        mesPagamento: l.mesPagamento,
        faturamento: l.faturamento,
        faturamentoFonteSelecionada: l.faturamentoFonteSelecionada,
        temDadosFonteSelecionada: l.temDadosFonteSelecionada,
        fonteFaturamentoUsada: l.fonteFaturamentoUsada,
        origemFaturamentoBase: l.origemFaturamentoBase,
        impostos: l.impostos,
        origemImpostosLinear: l.origemImpostosLinear,
        percentualImpostos: l.percentualImpostos,
        mediaMovel12Meses: l.mediaMovel12Meses,
        rbt12Acumulado: l.rbt12Acumulado,
        mesesFechadosCount: l.mesFechado ? 1 : 0,
        darfMesAnteriorComp: l.darfMesAnteriorComp,
        darfMesAnteriorFat: l.darfMesAnteriorFat,
        valorIcmsDif: l.valorIcmsDif,
      }))
    }

    // Função auxiliar para chave de agrupamento
    const mapaGrupos = new Map<
      string,
      {
        chave: string
        subtitulo: string
        ano: number
        meses: LinhaGradeImpostosView[]
      }
    >()

    for (const linha of linhasFiltradasPeriodo) {
      let grupoId = ''
      let rotuloGrupo = ''
      let sub = ''

      if (periodicidade === 'trimestral') {
        const tri = Math.ceil(linha.mes / 3)
        grupoId = `${linha.ano}-T${tri}`
        rotuloGrupo = `${tri}º Trimestre/${linha.ano}`
        const mesIni = (tri - 1) * 3 + 1
        const mesFim = tri * 3
        sub = `${String(mesIni).padStart(2, '0')}/${linha.ano} a ${String(mesFim).padStart(2, '0')}/${linha.ano}`
      } else if (periodicidade === 'semestral') {
        const sem = Math.ceil(linha.mes / 6)
        grupoId = `${linha.ano}-S${sem}`
        rotuloGrupo = `${sem}º Semestre/${linha.ano}`
        const mesIni = (sem - 1) * 6 + 1
        const mesFim = sem * 6
        sub = `${String(mesIni).padStart(2, '0')}/${linha.ano} a ${String(mesFim).padStart(2, '0')}/${linha.ano}`
      } else {
        // anual
        grupoId = `${linha.ano}`
        rotuloGrupo = `Ano ${linha.ano}`
        sub = `01/${linha.ano} a 12/${linha.ano}`
      }

      if (!mapaGrupos.has(grupoId)) {
        mapaGrupos.set(grupoId, {
          chave: rotuloGrupo,
          subtitulo: sub,
          ano: linha.ano,
          meses: [],
        })
      }
      mapaGrupos.get(grupoId)!.meses.push(linha)
    }

    const resultado: LinhaPeriodicidadeAgrupada[] = []

    for (const [, grupo] of mapaGrupos) {
      const meses = grupo.meses
      const mesesFechados = meses.filter((m) => m.mesFechado && m.impostos > 0)
      // Acumulado de Faturamento Fiscal soma todos os meses com faturamento do grupo
      const fatTotal = meses.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
      // Acumulado de Impostos soma apenas meses fechados (com DARF)
      const impTotal = mesesFechados.reduce((acc, curr) => acc + curr.impostos, 0)
      // % Efetiva acumulada do grupo: soma impostos (meses fechados) ÷ soma faturamento da mesma competência desses meses fechados
      const fatMesesFechados = mesesFechados.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
      const pctPontual = fatMesesFechados > 0 ? (impTotal / fatMesesFechados) * 100 : 0

      // Último mês do grupo (para RBT12 e Média Móvel ancorados)
      const ultimoMes = meses[meses.length - 1]
      const rbt12 = ultimoMes?.rbt12Acumulado || 0
      const mediaMovel = ultimoMes?.mediaMovel12Meses || 0
      const fonteUsada = meses[0]?.fonteFaturamentoUsada || 'planilha'
      const todosTemDados = meses.every((m) => m.temDadosFonteSelecionada)

      resultado.push({
        chave: grupo.chave,
        subtitulo: `${grupo.subtitulo} (${mesesFechados.length} mês(es) fechado(s))`,
        ano: grupo.ano,
        mesPagamento: ultimoMes?.mesPagamento || '—',
        faturamento: fatTotal,
        faturamentoFonteSelecionada: ultimoMes?.faturamentoFonteSelecionada ?? null,
        temDadosFonteSelecionada: todosTemDados,
        fonteFaturamentoUsada: fonteUsada,
        origemFaturamentoBase: ultimoMes?.origemFaturamentoBase,
        impostos: impTotal,
        origemImpostosLinear: ultimoMes?.origemImpostosLinear,
        percentualImpostos: pctPontual,
        mediaMovel12Meses: mediaMovel,
        rbt12Acumulado: rbt12,
        mesesFechadosCount: mesesFechados.length,
        darfMesAnteriorComp: ultimoMes?.darfMesAnteriorComp,
        darfMesAnteriorFat: ultimoMes?.darfMesAnteriorFat,
        valorIcmsDif: ultimoMes?.valorIcmsDif,
      })
    }

    if (!ordImposto) return resultado

    return ordenarLista(resultado, ordImposto, (l, campo) => {
      switch (campo) {
        case 'periodo':
          return l.chave || ''
        case 'mes_pagto':
          return l.mesPagamento || ''
        case 'faturamento':
          return l.faturamento || 0
        case 'impostos':
          return l.impostos || 0
        case 'aliquota':
          return l.percentualImpostos || 0
        case 'media_movel':
          return l.mediaMovel12Meses || 0
        case 'rbt12':
          return l.rbt12Acumulado || 0
        default:
          return ''
      }
    })
  }, [linhasFiltradasPeriodo, periodicidade, ordImposto])

  // Ações de Lançamento / Edição Manual
  const handleAbrirNovoLancamento = (compSugerida?: string) => {
    if (!podeLancarOuEditar) {
      toast({
        title: 'Acesso restrito',
        description:
          'Lançamento e edição de impostos restrito aos perfis Administrador e Financeiro.',
        variant: 'destructive',
      })
      return
    }
    setLinhaEmEdicao(null)
    setCompetenciaNova(compSugerida || '')
    setModalLancamentoOpen(true)
  }

  const handleAbrirEdicaoLinha = (linha: LinhaGradeImpostosView) => {
    if (!podeLancarOuEditar) {
      toast({
        title: 'Acesso restrito',
        description:
          'Lançamento e edição de impostos restrito aos perfis Administrador e Financeiro.',
        variant: 'destructive',
      })
      return
    }
    setLinhaEmEdicao(linha)
    setCompetenciaNova(linha.competencia)
    setModalLancamentoOpen(true)
  }

  // Abre o diálogo mínimo de Faturamento Fiscal manual da competência
  const handleAbrirFatManual = (
    compMensalOriginal: LinhaGradeImpostosView | null,
    chave: string,
  ) => {
    if (!podeLancarOuEditar) {
      toast({
        title: 'Acesso restrito',
        description: 'Edição do faturamento fiscal restrita aos perfis Administrador e Financeiro.',
        variant: 'destructive',
      })
      return
    }
    setCompFatManual(compMensalOriginal?.competencia || chave)
    setLinhaFatManual(compMensalOriginal)
    setValorFatManual(
      compMensalOriginal && compMensalOriginal.faturamento > 0
        ? String(compMensalOriginal.faturamento)
        : '',
    )
    setModalFatManualOpen(true)
  }

  // Salva o faturamento fiscal manual via salvarDarfManual (origem 'manual', preserva valor_impostos)
  const handleSalvarFatManual = async () => {
    if (!lojaAtual) return
    const fatNum = parseFloat(valorFatManual.replace(/\./g, '').replace(',', '.'))
    if (isNaN(fatNum) || fatNum <= 0) {
      toast({
        title: 'Valor inválido',
        description: 'Informe o faturamento fiscal da competência.',
        variant: 'destructive',
      })
      return
    }
    setSalvandoFatManual(true)
    try {
      await salvarDarfManual({
        loja_id: lojaAtual.id,
        empresa_id: empresaAtual?.id,
        competencia: compFatManual,
        faturamento_base: fatNum,
        valor_impostos: linhaFatManual?.impostos || 0,
        valor_pis: linhaFatManual?.valorPis || 0,
        valor_cofins: linhaFatManual?.valorCofins || 0,
        valor_cpp: linhaFatManual?.valorCpp || 0,
        valor_irpj: linhaFatManual?.valorIrpj || 0,
        valor_csll: linhaFatManual?.valorCsll || 0,
        valor_icms_dif: linhaFatManual?.valorIcmsDif || 0,
        eh_loja_01: ehL1LucroPresumido,
        observacoes: linhaFatManual?.observacoes || '',
      })
      toast({
        title: 'Faturamento fiscal salvo',
        description: `${compFatManual} gravado com origem manual e percentuais recalculados.`,
      })
      setModalFatManualOpen(false)
      await carregarDadosLoja()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar faturamento fiscal',
        description: err.message || 'Falha ao gravar o valor manual.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoFatManual(false)
    }
  }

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
            <h1 className="text-lg font-bold text-slate-900">
              {ehL1LucroPresumido
                ? 'Impostos — Lucro Presumido (PIS/COFINS/IR/CSLL)'
                : 'Impostos — Simples Nacional'}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {ehL1LucroPresumido
              ? 'Gestão de tributos federais da L1 (PIS, COFINS, IRPJ e CSLL), composição mensal e alíquotas efetivas sobre o faturamento.'
              : 'Gestão de tributos mensais, alíquotas efetivas, média móvel 12 meses e acompanhamento do RBT12 vs Teto de R$ 4,8M.'}
          </p>
        </div>

        {/* Seleção de Loja, Filtros de Período e Ações */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Loja */}
          <div className="w-56">
            <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
              <SelectTrigger className="text-xs h-9 bg-white font-medium">
                <SelectValue placeholder="Selecione a Loja" />
              </SelectTrigger>
              <SelectContent>
                {canAccessAllStores && (
                  <SelectItem value="all" className="text-xs font-semibold text-amber-800">
                    Todas as Lojas (Consolidado)
                  </SelectItem>
                )}
                {lojas.map((l) => (
                  <SelectItem key={l.id} value={l.id} className="text-xs">
                    {l.codigo} — {l.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Navegação Rápida de Período / Ano com setas para o Futuro e Passado */}
          <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden h-9">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={retrocederAnoFiltro}
              title="Ano anterior"
              className="h-8 w-7 rounded-none text-slate-500 hover:text-slate-800"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </Button>

            <Select value={anoFiltro} onValueChange={handleAnoFiltroChange}>
              <SelectTrigger className="text-xs h-8 border-0 shadow-none font-medium px-2 bg-transparent focus:ring-0">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos" className="text-xs">
                  Todos
                </SelectItem>
                {anosDisponiveis.map((a) => (
                  <SelectItem key={a} value={a} className="text-xs">
                    Ano {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={avancarAnoFiltro}
              title="Avançar para ano futuro"
              className="h-8 w-7 rounded-none text-slate-500 hover:text-slate-800"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {/* Filtro Livre Início e Fim (YYYY-MM) */}
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs h-9">
            <span className="text-slate-400 text-[10px] font-semibold">DE</span>
            <input
              type="month"
              value={filtroPeriodoInicio}
              onChange={(e) => {
                setFiltroPeriodoInicio(e.target.value)
                setAnoFiltro('personalizado')
              }}
              className="bg-transparent text-xs text-slate-700 outline-none w-24 cursor-pointer"
            />
            <span className="text-slate-400 text-[10px] font-semibold">ATÉ</span>
            <input
              type="month"
              value={filtroPeriodoFim}
              onChange={(e) => {
                setFiltroPeriodoFim(e.target.value)
                setAnoFiltro('personalizado')
              }}
              className="bg-transparent text-xs text-slate-700 outline-none w-24 cursor-pointer"
            />
          </div>

          {/* Seletor de Periodicidade: Mensal / Trimestral / Semestral / Anual */}
          <div className="w-28">
            <Select
              value={periodicidade}
              onValueChange={(val: PeriodicidadeFiltro) => setPeriodicidade(val)}
            >
              <SelectTrigger className="text-xs h-9 bg-white font-medium">
                <SelectValue placeholder="Periodicidade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mensal" className="text-xs">
                  Mensal
                </SelectItem>
                <SelectItem value="trimestral" className="text-xs">
                  Trimestral
                </SelectItem>
                <SelectItem value="semestral" className="text-xs">
                  Semestral
                </SelectItem>
                <SelectItem value="anual" className="text-xs">
                  Anual
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* BOTÃO LANÇAR MÊS (Restrito a Administrador e Financeiro e requer loja específica) */}
          {podeLancarOuEditar && !isTodasLojas && (
            <Button
              size="sm"
              onClick={() => handleAbrirNovoLancamento()}
              className="text-xs h-9 gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-medium"
              title="Lançar competência manual ou pré-lançar mês futuro"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Lançar Mês
            </Button>
          )}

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

          {isAdmin && !ehL1LucroPresumido && !isTodasLojas && (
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

      {/* BLOCO DE INDICADORES: SINCRONIZADO COM O FILTRO ATIVO */}
      {resumo && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Card 1: Faturamento Fiscal do Período Filtrado */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              Faturamento Fiscal no Período ({mesesComFaturamentoFiltrados.length} meses com
              realizado)
            </span>
            <strong className="text-base font-bold text-slate-900 block mt-0.5 font-mono">
              {formatBRL(totalFaturamentoPeriodoFiltrado)}
            </strong>
            <span className="text-[10px] text-slate-500 block mt-1">
              Origem da alíquota:{' '}
              <span className="font-semibold text-slate-700">
                Base DARF Fiscal ({mesesFechadosFiltrados.length} comp. com DARF)
              </span>
            </span>
          </div>

          {/* Card 2: RBT12 Ancorado vs Teto Simples (ou Regime L1 Lucro Presumido) */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            {ehL1LucroPresumido ? (
              <>
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Regime Tributário
                </span>
                <strong className="text-base font-bold text-indigo-900 block mt-0.5">
                  Lucro Presumido
                </strong>
                <span className="text-[10px] text-slate-500 block mt-1">
                  Composição: PIS, COFINS, IRPJ e CSLL (Teto Simples N/A)
                </span>
              </>
            ) : (
              <>
                <span
                  className="text-[10px] text-slate-400 uppercase font-semibold block truncate"
                  title={rotuloRbt12}
                >
                  {rotuloRbt12}
                </span>
                <strong className="text-base font-bold text-slate-900 block mt-0.5 font-mono">
                  {formatBRL(rbt12Ancorado)}
                </strong>
                <div className="mt-1 flex items-center justify-between text-[10px]">
                  <span className="text-slate-500">
                    Fonte RBT12:{' '}
                    <span className="font-semibold text-slate-700 capitalize">
                      {resumo.fonteFaturamento === 'fechamentos'
                        ? 'Fechamentos Auditados'
                        : resumo.fonteFaturamento === 'metas'
                          ? 'Metas'
                          : 'Planilha'}
                    </span>{' '}
                    | Teto:
                  </span>
                  <span
                    className={`font-bold font-mono ${
                      percentualTetoUtilizadoFiltrado >= 90
                        ? 'text-rose-600'
                        : percentualTetoUtilizadoFiltrado >= 75
                          ? 'text-amber-600'
                          : 'text-emerald-700'
                    }`}
                  >
                    {formatPct(percentualTetoUtilizadoFiltrado)} do teto
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Card 3: % Impostos / Faturamento do Período (Alíquota Pontual Ponderada) */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              % Impostos / Faturamento do Período
            </span>
            <strong className="text-base font-bold text-slate-900 block mt-0.5 font-mono">
              {formatPct(aliquotaMediaPeriodoFiltrada)}
            </strong>
            <div className="mt-1 text-[10px] text-slate-500 flex items-center justify-between">
              <span>Total Impostos:</span>
              <span className="font-semibold text-slate-700 font-mono">
                {formatBRL(totalImpostosPeriodoFiltrado)}
              </span>
            </div>
          </div>

          {/* Card 4: Média Móvel 12 Meses (Estrutural, Janela Deslizante) */}
          <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">
              Média Móvel 12 Meses (Estrutural)
            </span>
            <strong className="text-base font-bold text-slate-900 block mt-0.5 font-mono">
              {formatPct(mediaMovelAncorada)}
            </strong>
            <span
              className="text-[10px] text-slate-500 block mt-1 truncate"
              title={
                ultimoMesComDados
                  ? `Janela deslizante encerrada em ${formatCompetenciaExtenso(ultimoMesComDados.competencia)}`
                  : 'Janela deslizante 12 meses'
              }
            >
              {ultimoMesComDados
                ? `Janela até ${formatCompetenciaExtenso(ultimoMesComDados.competencia)}`
                : 'Janela deslizante'}
            </span>
          </div>
        </div>
      )}

      {/* Alerta quando a fonte de RBT12/teto configurada tem meses sem dados */}
      {resumo &&
        !ehL1LucroPresumido &&
        linhasFiltradasPeriodo.some((l) => !l.temDadosFonteSelecionada) && (
          <div className="flex items-center gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <strong>Atenção sobre a fonte de RBT12/teto:</strong> A fonte selecionada (
              <span className="font-semibold underline capitalize">{resumo.fonteFaturamento}</span>)
              não possui lançamentos em alguns meses do período. O cálculo de RBT12 e teto não usa
              outra fonte silenciosamente — meses sem registro constam como sem dados na fonte. As
              alíquotas e faturamentos fiscais da grade continuam íntegros com base no DARF.
            </div>
          </div>
        )}

      {/* TABELA GRADE CNPJ / LOJA CONFORME A PERIODICIDADE (MENSAL / TRIMESTRAL / SEMESTRAL / ANUAL) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div
          className="p-3.5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors"
          style={{
            backgroundColor: 'var(--cor-cabecalho-faixa, #ffffff)',
            borderColor: 'var(--cor-cabecalho-faixa-borda, #f1f5f9)',
          }}
        >
          <div>
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-amber-600" />
              {isTodasLojas
                ? `Grade Tributária Consolidada — Todas as Lojas [Visão ${periodicidade.toUpperCase()}]`
                : ehL1LucroPresumido
                  ? `Grade de Tributos — Lucro Presumido (PIS/COFINS/IR/CSLL) [Visão ${periodicidade.toUpperCase()}]`
                  : `Grade Tributária — Simples Nacional [Visão ${periodicidade.toUpperCase()}]`}
            </h2>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {isTodasLojas ? (
                <span>
                  Visão consolidada:{' '}
                  <strong>{resumo?.detalhesPorLoja?.length || lojas.length} lojas</strong> (soma
                  exata das apurações fiscais por competência)
                </span>
              ) : (
                <>
                  Loja: <strong>{lojaAtual?.codigo}</strong> — {lojaAtual?.nome}{' '}
                  {ehL1LucroPresumido && (
                    <span className="ml-1 text-indigo-700 font-semibold bg-indigo-50 px-1.5 py-0.5 rounded text-[10px]">
                      Optante Lucro Presumido
                    </span>
                  )}{' '}
                  | CNPJ: <strong>{empresaAtual?.cnpj || 'Não vinculado'}</strong> (
                  {empresaAtual?.razao_social || '—'})
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              Vencimento: Dia 20 do mês seguinte à competência
            </span>
            <span className="text-slate-400">|</span>
            <span className="font-semibold text-slate-600">
              Periodicidade: <span className="capitalize text-amber-700">{periodicidade}</span>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <CabecalhoOrdenavel
                  campo="periodo"
                  label={periodicidade === 'mensal' ? 'Competência' : 'Período Agrupado'}
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-100 z-10 w-44"
                />
                <CabecalhoOrdenavel
                  campo="mes_pagto"
                  label="Mês Pagto"
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  alinhamento="center"
                  className="p-2.5 text-center border-r border-slate-200 w-24"
                />
                <CabecalhoOrdenavel
                  campo="faturamento"
                  label="Faturamento Fiscal (R$)"
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-2.5 text-right border-r border-slate-200 font-bold"
                />
                <th className="p-2.5 text-center border-r border-slate-200 w-28">Fonte RBT12</th>
                <CabecalhoOrdenavel
                  campo="impostos"
                  label={
                    ehL1LucroPresumido
                      ? 'Simples Federal L01 (ICMS dif + PIS + COFINS + IRPJ + CSLL)'
                      : 'Impostos / Simples Federal'
                  }
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-2.5 text-right border-r border-slate-200 text-rose-900 font-bold"
                />
                <CabecalhoOrdenavel
                  campo="aliquota"
                  label="% Alíquota Efetiva"
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="center"
                  className="p-2.5 text-center border-r border-slate-200 font-bold bg-amber-50/50"
                />
                <CabecalhoOrdenavel
                  campo="media_movel"
                  label="Média Móvel 12 Meses (Estrutural)"
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="center"
                  className="p-2.5 text-center border-r border-slate-200"
                />
                <CabecalhoOrdenavel
                  campo="rbt12"
                  label={ehL1LucroPresumido ? 'Faturamento 12M' : 'RBT12 Acumulado (R$)'}
                  ordenacao={ordImposto}
                  onOrdenar={(c) => setOrdImposto((prev) => alternarOrdenacao(prev, c, 'desc'))}
                  alinhamento="right"
                  className="p-2.5 text-right border-r border-slate-200 font-medium"
                />
                {podeLancarOuEditar && periodicidade === 'mensal' && !isTodasLojas && (
                  <th className="p-2.5 text-center w-20 font-medium">Ações</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {linhasGradeAgrupadas.length === 0 ? (
                <tr>
                  <td
                    colSpan={podeLancarOuEditar && !isTodasLojas ? 9 : 8}
                    className="p-8 text-center text-slate-400"
                  >
                    Nenhum registro de imposto ou faturamento encontrado no período filtrado.
                  </td>
                </tr>
              ) : (
                linhasGradeAgrupadas.map((l) => {
                  const compMensalOriginal =
                    periodicidade === 'mensal'
                      ? resumo?.linhas.find((r) => r.competencia === l.chave)
                      : null

                  const ehMesVazioOuFuturo =
                    l.mesesFechadosCount === 0 && l.faturamento === 0 && l.impostos === 0
                  const origemManual = compMensalOriginal?.origemDados === 'manual'
                  const alteradoSobrePlanilha =
                    origemManual &&
                    compMensalOriginal?.observacoes &&
                    compMensalOriginal.observacoes.includes('Alterado manualmente')

                  return (
                    <tr
                      key={l.chave}
                      onDoubleClick={() => {
                        if (periodicidade === 'mensal' && podeLancarOuEditar && !isTodasLojas) {
                          if (compMensalOriginal) {
                            handleAbrirEdicaoLinha(compMensalOriginal)
                          } else {
                            handleAbrirNovoLancamento(l.chave)
                          }
                        }
                      }}
                      className={`transition-colors cursor-default ${
                        ehMesVazioOuFuturo
                          ? 'bg-slate-50/40 text-slate-400 hover:bg-slate-100/50'
                          : 'hover:bg-slate-50/70'
                      }`}
                      title={
                        periodicidade === 'mensal' && podeLancarOuEditar && !isTodasLojas
                          ? 'Dê duplo clique para editar este mês'
                          : undefined
                      }
                    >
                      {/* Competência / Período Agrupado com Texto Linear */}
                      <td className="p-2.5 font-semibold text-slate-900 border-r border-slate-200 sticky left-0 bg-inherit z-10">
                        <div className="flex items-center gap-1.5">
                          <span>{l.chave}</span>
                          {/* TEXTO LINEAR (sem badges) para indicar origem ou status */}
                          {origemManual && (
                            <span
                              className="text-[10px] text-amber-700 font-normal"
                              title={
                                alteradoSobrePlanilha
                                  ? 'Valor alterado manualmente sobre a planilha'
                                  : 'Lançamento manual'
                              }
                            >
                              • {alteradoSobrePlanilha ? 'manual (alterado)' : 'manual'}
                            </span>
                          )}
                          {ehMesVazioOuFuturo && (
                            <span className="text-[10px] text-slate-400 font-normal">• aberto</span>
                          )}
                        </div>
                        {l.subtitulo && l.subtitulo !== l.chave && (
                          <div className="text-[10px] text-slate-400 font-normal">
                            {l.subtitulo}
                          </div>
                        )}
                      </td>

                      {/* Mês Pagamento */}
                      <td className="p-2.5 text-center border-r border-slate-200 text-slate-500 font-mono text-[11px]">
                        {l.mesPagamento || '—'}
                      </td>

                      {/* Faturamento Fiscal com Indicação Linear de Origem */}
                      <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                        <div className="flex flex-col items-end">
                          <span className="font-bold text-slate-900">
                            {l.faturamento > 0 ? formatBRL(l.faturamento) : '—'}
                          </span>
                          {/* Indicação linear de origem (ex: 'Metas — realizado') */}
                          {l.faturamento > 0 && (
                            <span className="text-[10px] font-normal text-emerald-800">
                              {compMensalOriginal?.origemFaturamentoBase === 'manual' ||
                              l.origemFaturamentoBase === 'manual'
                                ? 'Manual — faturamento fiscal'
                                : compMensalOriginal?.origemFaturamentoBase ||
                                  l.origemFaturamentoBase ||
                                  'Metas — realizado'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status da Fonte RBT12 em TEXTO LINEAR simples */}
                      <td className="p-2.5 text-center border-r border-slate-200 text-[11px]">
                        {l.temDadosFonteSelecionada ? (
                          <div className="flex flex-col items-center">
                            <span className="text-slate-600 font-medium">
                              {l.fonteFaturamentoUsada === 'metas'
                                ? 'Metas'
                                : l.fonteFaturamentoUsada === 'fechamentos'
                                  ? 'Fechamentos'
                                  : 'Planilha'}
                            </span>
                            {compMensalOriginal?.origemFaturamentoLinear && (
                              <span
                                className={`text-[10px] ${
                                  compMensalOriginal.origemFaturamentoLinear === 'auditoria'
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-slate-400'
                                }`}
                              >
                                {compMensalOriginal.origemFaturamentoLinear}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span
                            className="text-slate-400 cursor-help"
                            title="Sem dados na fonte selecionada para esta competência"
                          >
                            sem dados
                          </span>
                        )}
                      </td>

                      {/* Impostos / Simples Federal (com soma de diferenças de alíquota para L01) */}
                      <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                        <div className="flex flex-col items-end">
                          <span className="font-bold text-slate-800">
                            {l.impostos > 0 ? formatBRL(l.impostos) : '—'}
                          </span>
                          {ehL1LucroPresumido && l.impostos > 0 ? (
                            <span
                              className="text-[10px] font-normal text-indigo-900 font-sans"
                              title="Soma de ICMS Dif. + PIS + COFINS + IRPJ + CSLL"
                            >
                              Soma Dif. Alíquota
                            </span>
                          ) : (
                            l.impostos > 0 &&
                            (compMensalOriginal?.origemImpostosLinear ||
                              l.origemImpostosLinear) && (
                              <span
                                className="text-[10px] font-normal text-slate-500 font-sans"
                                title={`Origem da apuração fiscal: ${compMensalOriginal?.origemImpostosLinear || l.origemImpostosLinear}`}
                              >
                                {compMensalOriginal?.origemImpostosLinear || l.origemImpostosLinear}
                              </span>
                            )
                          )}
                        </div>
                      </td>

                      {/* % Alíquota Efetiva (DARF da competência ÷ Faturamento Fiscal da própria competência) */}
                      <td className="p-2.5 text-center border-r border-slate-200 font-bold bg-amber-50/40 text-amber-950 font-mono">
                        <div className="flex flex-col items-center">
                          <span>
                            {l.percentualImpostos > 0 ? formatPct(l.percentualImpostos) : '—'}
                          </span>
                          {l.percentualImpostos > 0 && (
                            <span
                              className="text-[10px] font-normal text-amber-900 font-sans"
                              title={`Base faturamento da própria competência: ${formatBRL(l.faturamento)}`}
                            >
                              base própria
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Média Móvel 12 Meses (estrutural) */}
                      <td className="p-2.5 text-center border-r border-slate-200 text-slate-700 font-medium font-mono">
                        {l.mediaMovel12Meses > 0 ? formatPct(l.mediaMovel12Meses) : '—'}
                      </td>

                      {/* RBT12 Acumulado */}
                      <td className="p-2.5 text-right border-r border-slate-200 font-medium text-slate-800 font-mono">
                        {l.rbt12Acumulado > 0 ? formatBRL(l.rbt12Acumulado) : '—'}
                      </td>

                      {/* Ações: Lápis do faturamento fiscal manual + Editar / Lançar mês */}
                      {podeLancarOuEditar && periodicidade === 'mensal' && !isTodasLojas && (
                        <td className="p-1.5 text-center">
                          <div className="flex items-center justify-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleAbrirFatManual(compMensalOriginal, l.chave)}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-amber-900 hover:bg-amber-50"
                              title="Digitar faturamento fiscal manual da competência (vence sobre metas)"
                            >
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                if (compMensalOriginal) {
                                  handleAbrirEdicaoLinha(compMensalOriginal)
                                } else {
                                  handleAbrirNovoLancamento(l.chave)
                                }
                              }}
                              className="h-7 px-2 text-[11px] text-amber-700 hover:text-amber-900 hover:bg-amber-50"
                              title="Editar / Lançar competência"
                            >
                              <Pencil className="w-3 h-3 mr-1" />
                              {ehMesVazioOuFuturo ? 'Lançar' : 'Editar'}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
            {linhasGradeAgrupadas.length > 0 && (
              <tfoot className="bg-slate-50 font-bold text-slate-900 border-t-2 border-slate-200">
                <tr>
                  <td
                    className="p-2.5 border-r border-slate-200 sticky left-0 bg-slate-50 z-10"
                    colSpan={2}
                  >
                    TOTAL DO PERÍODO FILTRADO ({mesesComFaturamentoFiltrados.length} meses com
                    realizado / {mesesFechadosFiltrados.length} com DARF)
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                    {formatBRL(totalFaturamentoPeriodoFiltrado)}
                  </td>
                  <td className="p-2.5 border-r border-slate-200 text-center text-[10px] text-slate-400">
                    —
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono text-rose-900">
                    {formatBRL(totalImpostosPeriodoFiltrado)}
                  </td>
                  <td className="p-2.5 text-center border-r border-slate-200 font-mono bg-amber-100/50">
                    {formatPct(aliquotaMediaPeriodoFiltrada)}
                  </td>
                  <td className="p-2.5 text-center border-r border-slate-200 font-mono text-slate-700">
                    {formatPct(mediaMovelAncorada)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono text-slate-900">
                    {formatBRL(rbt12Ancorado)}
                  </td>
                  {podeLancarOuEditar && periodicidade === 'mensal' && !isTodasLojas && (
                    <td className="p-2.5 text-center text-[10px] text-slate-400">—</td>
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* VISÃO DISCRIMINADA POR LOJA NO MODO CONSOLIDADO */}
      {isTodasLojas && resumo?.detalhesPorLoja && resumo.detalhesPorLoja.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-600" />
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Resumo Consolidado por Loja (Período Filtrado)
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              {resumo.detalhesPorLoja.length} lojas apuradas
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                <tr>
                  <th className="p-2.5 border-r border-slate-200">Código</th>
                  <th className="p-2.5 border-r border-slate-200">Loja</th>
                  <th className="p-2.5 text-right border-r border-slate-200">
                    Fat. Fiscal Período (R$)
                  </th>
                  <th className="p-2.5 text-right border-r border-slate-200">
                    Impostos Período (R$)
                  </th>
                  <th className="p-2.5 text-center border-r border-slate-200">% Alíquota Média</th>
                  <th className="p-2.5 text-right border-r border-slate-200">RBT12 Atual (R$)</th>
                  <th className="p-2.5 text-center">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resumo.detalhesPorLoja.map((item) => {
                  // Filtra as linhas da loja individual pelo mesmo período filtrado atual
                  const linhasLojaFiltradas = item.resumo.linhas.filter((l) => {
                    if (filtroPeriodoInicio && l.competencia < filtroPeriodoInicio) return false
                    if (filtroPeriodoFim && l.competencia > filtroPeriodoFim) return false
                    return true
                  })
                  const fechadosLoja = linhasLojaFiltradas.filter(
                    (l) => l.mesFechado && l.impostos > 0,
                  )
                  // Acumulado de Faturamento Fiscal da loja: soma todos os meses com faturamento
                  const fatLojaPeriodo = linhasLojaFiltradas.reduce(
                    (acc, curr) => acc + (curr.faturamento || 0),
                    0,
                  )
                  // Impostos: soma apenas meses fechados (com DARF)
                  const impLojaPeriodo = fechadosLoja.reduce((acc, curr) => acc + curr.impostos, 0)
                  // % efetiva acumulada: soma impostos (meses fechados) ÷ soma faturamento da mesma competência desses meses fechados
                  const fatMesesFechadosLoja = fechadosLoja.reduce(
                    (acc, curr) => acc + (curr.faturamento || 0),
                    0,
                  )
                  const aliqLojaPeriodo =
                    fatMesesFechadosLoja > 0 ? (impLojaPeriodo / fatMesesFechadosLoja) * 100 : 0

                  return (
                    <tr key={item.lojaId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-2.5 font-bold text-slate-800 border-r border-slate-200">
                        {item.lojaCodigo}
                      </td>
                      <td className="p-2.5 font-medium text-slate-900 border-r border-slate-200">
                        {item.lojaNome}
                      </td>
                      <td className="p-2.5 text-right border-r border-slate-200 font-mono font-bold text-slate-800">
                        {formatBRL(fatLojaPeriodo)}
                      </td>
                      <td className="p-2.5 text-right border-r border-slate-200 font-mono font-bold text-rose-900">
                        {formatBRL(impLojaPeriodo)}
                      </td>
                      <td className="p-2.5 text-center border-r border-slate-200 font-mono font-semibold text-amber-950">
                        {formatPct(aliqLojaPeriodo)}
                      </td>
                      <td className="p-2.5 text-right border-r border-slate-200 font-mono text-slate-700">
                        {formatBRL(item.resumo.rbt12Atual)}
                      </td>
                      <td className="p-1.5 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setLojaSelecionadaId(item.lojaId)}
                          className="h-7 px-2 text-[11px] text-amber-700 hover:text-amber-900 hover:bg-amber-50"
                          title={`Ver grade detalhada de ${item.lojaCodigo}`}
                        >
                          Ver Loja
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="bg-slate-50 font-bold text-slate-900 border-t-2 border-slate-200">
                <tr>
                  <td colSpan={2} className="p-2.5 border-r border-slate-200">
                    SOMA CONSOLIDADA ({resumo.detalhesPorLoja.length} LOJAS)
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                    {formatBRL(totalFaturamentoPeriodoFiltrado)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono text-rose-900">
                    {formatBRL(totalImpostosPeriodoFiltrado)}
                  </td>
                  <td className="p-2.5 text-center border-r border-slate-200 font-mono bg-amber-100/50">
                    {formatPct(aliquotaMediaPeriodoFiltrada)}
                  </td>
                  <td className="p-2.5 text-right border-r border-slate-200 font-mono">
                    {formatBRL(rbt12Ancorado)}
                  </td>
                  <td className="p-2.5 text-center text-slate-400">—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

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
                Fonte de Faturamento (RBT12, % Teto e Projeção)
              </label>
              <Select value={fonteConfig} onValueChange={(val: any) => setFonteConfig(val)}>
                <SelectTrigger className="text-xs h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="fechamentos" className="text-xs">
                    Fechamentos Auditados (padrão oficial)
                  </SelectItem>
                  <SelectItem value="planilha" className="text-xs">
                    Planilha Fiscal Importada (fallback)
                  </SelectItem>
                  <SelectItem value="metas" className="text-xs">
                    Metas Mensais (realizado_faturamento)
                  </SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[10px] text-slate-400">
                A alíquota pontual e média usa sempre o faturamento fiscal da competência do DARF.
              </span>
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

      {/* MODAL DE LANÇAMENTO E EDIÇÃO MANUAL DE DARF */}
      {modalLancamentoOpen && lojaAtual && (
        <ModalLancamentoDarf
          open={modalLancamentoOpen}
          onOpenChange={setModalLancamentoOpen}
          lojaId={lojaAtual.id}
          lojaNome={lojaAtual.nome}
          lojaCodigo={lojaAtual.codigo}
          empresaId={empresaAtual?.id}
          linhaExistente={linhaEmEdicao}
          competenciaPredefinida={competenciaNova}
          ehLucroPresumido={ehL1LucroPresumido}
          faturamentoMesAnteriorPadrao={
            linhaEmEdicao?.darfMesAnteriorFat ||
            (() => {
              if (!competenciaNova && !linhaEmEdicao) return 0
              const c = linhaEmEdicao?.competencia || competenciaNova
              const compAnt = c
                ? `${parseInt(c.split('-')[0], 10)}-${String(parseInt(c.split('-')[1], 10) - 1).padStart(2, '0')}`
                : ''
              const lAnt = resumo?.linhas.find((r) => r.competencia === compAnt)
              return lAnt?.faturamento || 0
            })()
          }
          onSalvoComSucesso={() => {
            carregarDadosLoja()
          }}
        />
      )}

      {/* DIÁLOGO MÍNIMO — FATURAMENTO FISCAL MANUAL DA COMPETÊNCIA */}
      <Dialog open={modalFatManualOpen} onOpenChange={setModalFatManualOpen}>
        <DialogContent className="max-w-sm bg-white">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Faturamento Fiscal Manual — {compFatManual}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <p className="text-slate-500">
              Valor digitado vence sobre metas e planilha nesta competência; os percentuais
              recalculam ao salvar.
            </p>
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Faturamento Fiscal (R$)</label>
              <Input
                autoFocus
                type="number"
                min="0"
                step="0.01"
                value={valorFatManual}
                onChange={(e) => setValorFatManual(e.target.value)}
                placeholder="0,00"
                className="text-xs h-9 font-mono"
              />
            </div>
            {linhaFatManual && linhaFatManual.impostos > 0 && (
              <p className="text-[10px] text-slate-400">
                Impostos lançados mantidos: {formatBRL(linhaFatManual.impostos)}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalFatManualOpen(false)}
              className="text-xs h-8"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleSalvarFatManual}
              disabled={salvandoFatManual}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white"
            >
              {salvandoFatManual ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Impostos
