import React, { useState, useEffect } from 'react'
import {
  TrendingUp,
  Percent,
  ChevronLeft,
  ChevronRight,
  Save,
  RotateCcw,
  Info,
  DollarSign,
  PieChart,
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
import { useToast } from '@/hooks/use-toast'
import type { Loja, DreCompetenciaResumo, DreOperacaoBloco, LinhaDreItem } from '@/types'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  calcularDreIloMes,
  carregarDadosDreCompetencias,
  salvarMargemLojaOperacao,
  salvarMargemDRE,
  salvarMargemOperacaoGrupo,
  buscarMargensSugeridasMesAnterior,
  replicarMargensMesAnterior,
  replicarMargensAnoInteiro,
  listarMargensDRE,
  identificarOperacaoCodigoLoja,
} from '@/services/despesas'

export interface DreModuloTabProps {
  competencia: string
  ano: number
  mes: number
  lojas: Loja[]
  lojaSelecionadaId: string
  setLojaSelecionadaId: (id: string) => void
  onMudarCompetencia: (ano: number, mes: number) => void
  podeGerenciar: boolean
  usuarioId?: string
  usuarioNome?: string
  formatBRL: (val: number) => string
  onMargensAlteradas?: () => Promise<void> | void
  recarregarGradeAno?: () => Promise<void> | void
}

export const DreModuloTab: React.FC<DreModuloTabProps> = ({
  competencia,
  ano,
  mes,
  lojas,
  lojaSelecionadaId,
  setLojaSelecionadaId,
  onMudarCompetencia,
  podeGerenciar,
  usuarioId,
  usuarioNome,
  formatBRL,
  onMargensAlteradas,
  recarregarGradeAno,
}) => {
  const { toast } = useToast()

  const [carregando, setCarregando] = useState<boolean>(true)
  const [salvandoMargens, setSalvandoMargens] = useState<boolean>(false)
  const [salvandoLojaId, setSalvandoLojaId] = useState<string | null>(null)
  const [dreResumo, setDreResumo] = useState<DreCompetenciaResumo | null>(null)
  const [margensEditaveis, setMargensEditaveis] = useState<Record<string, string>>({})
  // Estado para edição e exibição individual da margem por loja x operação (chave: `${loja_id}_${operacao_codigo}` -> percentual string)
  const [margensPorLoja, setMargensPorLoja] = useState<Record<string, string>>({})
  const [houvePreenchimentoSugerido, setHouvePreenchimentoSugerido] = useState<boolean>(false)
  const [detalheAberto, setDetalheAberto] = useState<'nenhum' | 'faturamento' | 'despesas'>(
    'nenhum',
  )

  // Estados dos modais de confirmação de replicação e aplicação de margens
  const [modalReplicarMesAberto, setModalReplicarMesAberto] = useState<boolean>(false)
  const [modalReplicarAnoAberto, setModalReplicarAnoAberto] = useState<boolean>(false)
  const [modalAplicarGrupoAberto, setModalAplicarGrupoAberto] = useState<boolean>(false)
  const [operacaoParaAplicarGrupo, setOperacaoParaAplicarGrupo] = useState<{
    codigo: string
    nome: string
    margem: number
  } | null>(null)
  const [processandoReplicacao, setProcessandoReplicacao] = useState<boolean>(false)
  const [previaReplicarMes, setPreviaReplicarMes] = useState<{
    competenciaOrigem: string
    competenciaDestino: string
    quantidade: number
    itens: { operacaoNome: string; margem: number; lojaCodigo?: string }[]
  } | null>(null)
  const [previaReplicarAno, setPreviaReplicarAno] = useState<{
    ano: number
    mesesSemMargem: string[]
    quantidadePorMes: number
    totalRegistros: number
    itensOrigem: { operacaoNome: string; margem: number }[]
  } | null>(null)

  // Modo de visualização do filtro próprio do DRE: 'ano' (Ano completo acumulado) ou 'mes' (Mês individual)
  const [modoVisualizacaoDre, setModoVisualizacaoDre] = useState<'ano' | 'mes'>('mes')
  const [anoFiltroDre, setAnoFiltroDre] = useState<number>(ano)

  // Sincroniza anoFiltroDre se ano prop mudar
  useEffect(() => {
    setAnoFiltroDre(ano)
  }, [ano])

  // Carregar dados de DRE (Mês individual via calcularDreIloMes ou Ano completo acumulado via carregarDadosDreCompetencias)
  const carregarDadosDRE = async () => {
    setCarregando(true)
    try {
      if (modoVisualizacaoDre === 'mes') {
        const resumo = await calcularDreIloMes({
          competencia,
          lojaId: lojaSelecionadaId,
          lojas,
        })
        setDreResumo(resumo)

        // Busca todas as margens cadastradas na competência para carregar loja x operação
        // Chaveia por `${loja_id}_${operacao_codigo}`, mantendo o registro com updated mais recente
        const margensDaCompetencia = await listarMargensDRE(competencia)
        const mapaLojaMargem: Record<string, string> = {}
        const mapaTimestamp: Record<string, string> = {}
        for (const m of margensDaCompetencia) {
          if (
            m.loja_id &&
            m.operacao_codigo &&
            m.margem_cmv_percentual !== undefined &&
            m.margem_cmv_percentual !== null
          ) {
            const chave = `${m.loja_id}_${m.operacao_codigo}`
            const tsM = m.updated || m.created || ''
            const tsAtual = mapaTimestamp[chave] || ''
            if (!mapaLojaMargem[chave] || tsM >= tsAtual) {
              mapaLojaMargem[chave] = String(m.margem_cmv_percentual)
              mapaTimestamp[chave] = tsM
            }
          }
        }
        setMargensPorLoja(mapaLojaMargem)

        // Monta estado das margens editáveis
        const editMap: Record<string, string> = {}
        for (const op of resumo.operacoes) {
          if (op.temMargemDefinida && op.margemCmvPercentual !== undefined) {
            editMap[op.operacaoCodigo] = String(op.margemCmvPercentual)
          } else {
            editMap[op.operacaoCodigo] = ''
          }
        }

        // Se nenhuma margem existir no mês atual, busca do mês anterior como sugestão
        if (!resumo.temAlgumaMargemDefinida) {
          const margensAnt = await buscarMargensSugeridasMesAnterior(competencia)
          if (margensAnt.length > 0) {
            for (const m of margensAnt) {
              if (!editMap[m.operacao_codigo]) {
                editMap[m.operacao_codigo] = String(m.margem_cmv_percentual)
              }
            }
            setHouvePreenchimentoSugerido(true)
          } else {
            setHouvePreenchimentoSugerido(false)
          }
        } else {
          setHouvePreenchimentoSugerido(false)
        }

        setMargensEditaveis(editMap)
      } else {
        // Modo "Ano completo": apuração acumulada dos 12 meses do ano selecionado
        const competenciasAno: string[] = []
        for (let m = 1; m <= 12; m++) {
          competenciasAno.push(`${anoFiltroDre}-${String(m).padStart(2, '0')}`)
        }

        // Carrega cada mês do ano em paralelo para compor o acumulado com detalhe de operações e itens
        const resumosMeses = await Promise.all(
          competenciasAno.map((comp) =>
            calcularDreIloMes({
              competencia: comp,
              lojaId: lojaSelecionadaId,
              lojas,
            }),
          ),
        )

        let faturamentoTotal = 0
        let despesasOperacionaisCaixa = 0
        let cmvTotal = 0
        let temAlgumaMargemDefinida = false
        const mapaOperacoes = new Map<
          string,
          {
            operacaoNome: string
            faturamento: number
            valorCmv: number
            temMargemDefinida: boolean
            somaMargem: number
            qtdComMargem: number
          }
        >()
        const itensFaturamento: LinhaDreItem[] = []
        const itensDespesasCaixa: LinhaDreItem[] = []

        for (const r of resumosMeses) {
          faturamentoTotal += r.faturamentoTotal
          despesasOperacionaisCaixa += r.despesasOperacionaisCaixa
          cmvTotal += r.cmvTotal
          if (r.temAlgumaMargemDefinida) temAlgumaMargemDefinida = true

          for (const op of r.operacoes) {
            if (!mapaOperacoes.has(op.operacaoCodigo)) {
              mapaOperacoes.set(op.operacaoCodigo, {
                operacaoNome: op.operacaoNome,
                faturamento: 0,
                valorCmv: 0,
                temMargemDefinida: false,
                somaMargem: 0,
                qtdComMargem: 0,
              })
            }
            const agg = mapaOperacoes.get(op.operacaoCodigo)!
            agg.faturamento += op.faturamento
            agg.valorCmv += op.valorCmv
            if (op.temMargemDefinida) {
              agg.temMargemDefinida = true
              agg.somaMargem += op.margemCmvPercentual || 0
              agg.qtdComMargem += 1
            }
          }

          itensFaturamento.push(...r.itensFaturamento)
          itensDespesasCaixa.push(...r.itensDespesasCaixa)
        }

        const resultadoIlo = faturamentoTotal - despesasOperacionaisCaixa - cmvTotal
        const iloMargemPct = faturamentoTotal > 0 ? (resultadoIlo / faturamentoTotal) * 100 : 0

        const operacoesAcumuladas = Array.from(mapaOperacoes.entries()).map(([codigo, val]) => ({
          operacaoCodigo: codigo,
          operacaoNome: val.operacaoNome,
          faturamento: val.faturamento,
          margemCmvPercentual:
            val.qtdComMargem > 0
              ? Number((val.somaMargem / val.qtdComMargem).toFixed(2))
              : undefined,
          valorCmv: val.valorCmv,
          temMargemDefinida: val.temMargemDefinida,
        }))

        const resumoAnual: DreCompetenciaResumo = {
          competencia: `Ano ${anoFiltroDre} (Acumulado)`,
          lojaId: lojaSelecionadaId,
          faturamentoTotal,
          fonteFaturamento: 'fechamentos',
          fonteFaturamentoDescricao: `Apuração acumulada dos 12 meses de ${anoFiltroDre}`,
          operacoes: operacoesAcumuladas,
          despesasOperacionaisCaixa,
          cmvTotal,
          resultadoIlo,
          iloMargemPct,
          temAlgumaMargemDefinida,
          itensFaturamento,
          itensDespesasCaixa,
        }

        setDreResumo(resumoAnual)
        setHouvePreenchimentoSugerido(false)
        setMargensEditaveis({})
        setMargensPorLoja({})
      }
    } catch (err: any) {
      console.error('Erro ao calcular DRE:', err)
      toast({
        title: 'Erro ao carregar DRE',
        description: 'Não foi possível apurar o DRE.',
        variant: 'destructive',
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregarDadosDRE()
  }, [competencia, lojaSelecionadaId, lojas, modoVisualizacaoDre, anoFiltroDre])

  // Navegação de mês
  const irMesAnterior = () => {
    if (mes === 1) {
      onMudarCompetencia(ano - 1, 12)
    } else {
      onMudarCompetencia(ano, mes - 1)
    }
  }

  const irProximoMes = () => {
    if (mes === 12) {
      onMudarCompetencia(ano + 1, 1)
    } else {
      onMudarCompetencia(ano, mes + 1)
    }
  }

  // Abrir modal de confirmação para "Replicar margens do mês anterior"
  const handleAbrirModalReplicarMesAnterior = async () => {
    try {
      const [anoStr, mesStr] = competencia.split('-')
      const anoNum = parseInt(anoStr, 10)
      const mesNum = parseInt(mesStr, 10)
      let anoAnt = anoNum
      let mesAnt = mesNum - 1
      if (mesAnt === 0) {
        mesAnt = 12
        anoAnt -= 1
      }
      const compAnterior = `${anoAnt}-${String(mesAnt).padStart(2, '0')}`

      const margensAnt = await buscarMargensSugeridasMesAnterior(competencia)
      if (margensAnt.length === 0) {
        toast({
          title: 'Mês anterior sem margens cadastradas',
          description: `Não foram encontradas margens cadastradas na competência anterior (${compAnterior}).`,
          variant: 'destructive',
        })
        return
      }

      setPreviaReplicarMes({
        competenciaOrigem: compAnterior,
        competenciaDestino: competencia,
        quantidade: margensAnt.length,
        itens: margensAnt.map((m) => {
          const lj = lojas.find((l) => l.id === m.loja_id)
          return {
            operacaoNome: m.operacao_nome || m.operacao_codigo,
            margem: m.margem_cmv_percentual,
            lojaCodigo: lj?.codigo,
          }
        }),
      })
      setModalReplicarMesAberto(true)
    } catch (err: any) {
      toast({
        title: 'Erro ao carregar margens anteriores',
        description: err?.message || 'Falha ao buscar competência anterior.',
        variant: 'destructive',
      })
    }
  }

  // Executar confirmação de replicação do mês anterior
  const handleConfirmarReplicarMesAnterior = async () => {
    if (!podeGerenciar) return
    setProcessandoReplicacao(true)
    try {
      const res = await replicarMargensMesAnterior({
        competenciaDestino: competencia,
        usuarioId,
        usuarioNome,
      })
      toast({
        title: 'Margens replicadas com sucesso',
        description: `${res.totalCriados} registros de margens criados/atualizados para a competência ${competencia}.`,
      })
      setModalReplicarMesAberto(false)
      await carregarDadosDRE()
      if (onMargensAlteradas) {
        await onMargensAlteradas()
      }
      if (recarregarGradeAno) {
        await recarregarGradeAno()
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao replicar margens',
        description: err?.message || 'Falha ao replicar margens do mês anterior.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoReplicacao(false)
    }
  }

  // Abrir modal de confirmação para "Replicar para o ano inteiro"
  const handleAbrirModalReplicarAnoInteiro = async () => {
    try {
      const compJaneiro = '2026-01'
      const margensJaneiro = await listarMargensDRE(compJaneiro)
      if (margensJaneiro.length === 0) {
        toast({
          title: 'Janeiro/2026 sem margens',
          description: `Não há margens de CMV cadastradas para a competência ${compJaneiro} para usar como base.`,
          variant: 'destructive',
        })
        return
      }

      // Descobre quais meses de 2026 ainda NÃO têm margem
      const todas2026 = await listarMargensDRE('') // busca via dre_margens_cmv
      // Busca direto do pocketbase para o ano de 2026
      const pbModule = await import('@/lib/pocketbase/client')
      const pbClient = pbModule.default
      const pbMargens2026 = await pbClient.collection('dre_margens_cmv').getFullList({
        filter: "competencia >= '2026-01' && competencia <= '2026-12'",
      })

      const mesesComMargem = new Set<string>()
      for (const m of pbMargens2026) {
        mesesComMargem.add(m.competencia)
      }

      const mesesSemMargem: string[] = []
      for (let m = 2; m <= 12; m++) {
        const comp = `2026-${String(m).padStart(2, '0')}`
        if (!mesesComMargem.has(comp)) {
          mesesSemMargem.push(comp)
        }
      }

      if (mesesSemMargem.length === 0) {
        toast({
          title: 'Todos os meses de 2026 já possuem margens',
          description: 'Todos os meses de 2026 já têm margem cadastrada. Nenhum registro pendente.',
        })
        return
      }

      const totalRegistros = mesesSemMargem.length * margensJaneiro.length
      setPreviaReplicarAno({
        ano: 2026,
        mesesSemMargem,
        quantidadePorMes: margensJaneiro.length,
        totalRegistros,
        itensOrigem: margensJaneiro.map((m) => ({
          operacaoNome: m.operacao_nome || m.operacao_codigo,
          margem: m.margem_cmv_percentual,
        })),
      })
      setModalReplicarAnoAberto(true)
    } catch (err: any) {
      toast({
        title: 'Erro ao verificar margens de 2026',
        description: err?.message || 'Falha ao consultar margens cadastradas.',
        variant: 'destructive',
      })
    }
  }

  // Executar confirmação de replicação para o ano inteiro
  const handleConfirmarReplicarAnoInteiro = async () => {
    if (!podeGerenciar) return
    setProcessandoReplicacao(true)
    try {
      const res = await replicarMargensAnoInteiro({
        ano: 2026,
        usuarioId,
        usuarioNome,
      })
      toast({
        title: 'Margens replicadas para o ano de 2026',
        description: `${res.totalRegistrosCriados} registros criados em ${res.mesesReplicados.length} meses (${res.mesesReplicados.join(', ')}).`,
      })
      setModalReplicarAnoAberto(false)
      await carregarDadosDRE()
      if (onMargensAlteradas) {
        await onMargensAlteradas()
      }
      if (recarregarGradeAno) {
        await recarregarGradeAno()
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao replicar margens para 2026',
        description: err?.message || 'Falha ao replicar margens para os meses do ano.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoReplicacao(false)
    }
  }

  // Salvar a margem de lucro bruto de UMA loja individualmente no consolidado
  const handleSalvarMargemIndividualLoja = async (
    loja: Loja,
    operacaoCodigo: string,
    operacaoNome: string,
  ) => {
    if (!podeGerenciar) return
    const chaveLojaOp = `${loja.id}_${operacaoCodigo}`
    const valStr = margensPorLoja[chaveLojaOp] ?? ''
    const valNum = parseFloat(valStr.replace(',', '.'))
    if (isNaN(valNum) || valNum < 0) {
      toast({
        title: 'Margem inválida',
        description: `Informe um percentual de margem válido para a loja ${loja.codigo}.`,
        variant: 'destructive',
      })
      return
    }

    setSalvandoLojaId(loja.id)
    try {
      await salvarMargemLojaOperacao({
        competencia,
        loja_id: loja.id,
        operacao_codigo: operacaoCodigo,
        operacao_nome: operacaoNome,
        margem_cmv_percentual: valNum,
        ajustado_por_id: usuarioId,
        ajustado_por_nome: usuarioNome,
        observacao: `Margem individual da loja ${loja.codigo} (${competencia})`,
      })

      toast({
        title: 'Margem individual salva',
        description: `Margem de ${valNum}% salva com sucesso para ${loja.codigo}. As demais lojas não foram alteradas.`,
      })

      await carregarDadosDRE()
      if (onMargensAlteradas) {
        await onMargensAlteradas()
      }
      if (recarregarGradeAno) {
        await recarregarGradeAno()
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar margem individual',
        description: err?.message || `Falha ao gravar margem da loja ${loja.codigo}.`,
        variant: 'destructive',
      })
    } finally {
      setSalvandoLojaId(null)
    }
  }

  // Salvar margens de CMV editadas (se loja específica selecionada, grava apenas para ela; se 'todas', grava para a loja ou avisa)
  const handleSalvarMargens = async () => {
    if (!podeGerenciar) return
    setSalvandoMargens(true)
    try {
      const ehLojaEspecifica = lojaSelecionadaId && lojaSelecionadaId !== 'todas'
      const promessas: Promise<any>[] = []

      for (const [opCod, valStr] of Object.entries(margensEditaveis)) {
        const valNum = parseFloat(valStr.replace(',', '.'))
        if (!isNaN(valNum) && valNum >= 0) {
          const opNome =
            dreResumo?.operacoes.find((o) => o.operacaoCodigo === opCod)?.operacaoNome || opCod

          if (ehLojaEspecifica) {
            // Decisão: grava apenas com o loja_id da loja selecionada, SEM homogeneizar o grupo
            promessas.push(
              salvarMargemLojaOperacao({
                competencia,
                loja_id: lojaSelecionadaId,
                operacao_codigo: opCod,
                operacao_nome: opNome,
                margem_cmv_percentual: valNum,
                ajustado_por_id: usuarioId,
                ajustado_por_nome: usuarioNome,
                observacao: `Ajuste da margem de lucro bruto da loja (${competencia})`,
              }),
            )
          } else {
            // Com 'todas' selecionado, salva registro geral da operação
            promessas.push(
              salvarMargemDRE({
                competencia,
                operacao_codigo: opCod,
                operacao_nome: opNome,
                margem_cmv_percentual: valNum,
                ajustado_por_id: usuarioId,
                ajustado_por_nome: usuarioNome,
                observacao: `Margem de referência da operação DRE ${competencia}`,
              }),
            )
          }
        }
      }

      await Promise.all(promessas)
      const lojaNome = ehLojaEspecifica
        ? lojas.find((l) => l.id === lojaSelecionadaId)?.codigo || 'da loja selecionada'
        : 'referência da operação'

      toast({
        title: 'Margens de lucro bruto gravadas',
        description: `Margens de lucro bruto da competência ${competencia} salvas com sucesso para ${lojaNome}.`,
      })
      await carregarDadosDRE()
      if (onMargensAlteradas) {
        await onMargensAlteradas()
      }
      if (recarregarGradeAno) {
        await recarregarGradeAno()
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar margens',
        description: err?.message || 'Falha ao gravar margem de lucro bruto.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoMargens(false)
    }
  }

  // Ação explícita com modal de confirmação para aplicar a margem a TODAS as lojas da operação
  const handleAbrirModalAplicarGrupo = (opCod: string, opNome: string) => {
    const valStr = margensEditaveis[opCod] ?? ''
    const valNum = parseFloat(valStr.replace(',', '.'))
    if (isNaN(valNum) || valNum <= 0) {
      toast({
        title: 'Margem inválida',
        description: 'Informe um percentual de margem válido antes de aplicar a todas as lojas.',
        variant: 'destructive',
      })
      return
    }
    setOperacaoParaAplicarGrupo({
      codigo: opCod,
      nome: opNome,
      margem: valNum,
    })
    setModalAplicarGrupoAberto(true)
  }

  const handleConfirmarAplicarGrupo = async () => {
    if (!operacaoParaAplicarGrupo || !podeGerenciar) return
    setProcessandoReplicacao(true)
    try {
      await salvarMargemOperacaoGrupo({
        competencia,
        operacao_codigo: operacaoParaAplicarGrupo.codigo,
        operacao_nome: operacaoParaAplicarGrupo.nome,
        margem_cmv_percentual: operacaoParaAplicarGrupo.margem,
        ajustado_por_id: usuarioId,
        ajustado_por_nome: usuarioNome,
        observacao: `Aplicação explícita em grupo para todas as lojas da operação ${operacaoParaAplicarGrupo.nome} (${competencia})`,
      })

      toast({
        title: 'Margem aplicada a todas as lojas da operação',
        description: `A margem de ${operacaoParaAplicarGrupo.margem}% foi aplicada a todas as lojas da operação ${operacaoParaAplicarGrupo.nome} na competência ${competencia}.`,
      })
      setModalAplicarGrupoAberto(false)
      setOperacaoParaAplicarGrupo(null)
      await carregarDadosDRE()
      if (onMargensAlteradas) {
        await onMargensAlteradas()
      }
      if (recarregarGradeAno) {
        await recarregarGradeAno()
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao aplicar margem em grupo',
        description: err?.message || 'Falha ao replicar margem para todas as lojas.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoReplicacao(false)
    }
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Barra de Controles DRE: Filtro Próprio com Modos "Mês individual" e "Ano completo", Navegação e Loja (BARRA DINÂMICA) */}
      <div
        className="p-3 rounded-lg border shadow-xs flex flex-col gap-3 transition-colors"
        style={{
          backgroundColor: 'var(--cor-cabecalho-faixa, rgba(251, 191, 36, 0.35))',
          borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
          color: '#0f172a',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Seletor de Modo: Ano Completo vs Mês Individual */}
            <div
              className="flex items-center border rounded p-0.5"
              style={{
                borderColor: 'var(--cor-cabecalho-faixa-borda, rgba(217, 119, 6, 0.6))',
                backgroundColor: 'rgba(0,0,0,0.05)',
              }}
            >
              <button
                type="button"
                onClick={() => setModoVisualizacaoDre('mes')}
                className="px-2.5 py-1 text-xs font-semibold rounded transition-colors"
                style={{
                  backgroundColor:
                    modoVisualizacaoDre === 'mes'
                      ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                      : 'transparent',
                  color:
                    modoVisualizacaoDre === 'mes'
                      ? 'var(--cor-cabecalho-texto, #000000)'
                      : '#0f172a',
                }}
              >
                Mês individual
              </button>
              <button
                type="button"
                onClick={() => setModoVisualizacaoDre('ano')}
                className="px-2.5 py-1 text-xs font-semibold rounded transition-colors"
                style={{
                  backgroundColor:
                    modoVisualizacaoDre === 'ano'
                      ? 'var(--cor-cabecalho-botao-ativo, #f59e0b)'
                      : 'transparent',
                  color:
                    modoVisualizacaoDre === 'ano'
                      ? 'var(--cor-cabecalho-texto, #000000)'
                      : '#0f172a',
                }}
              >
                Ano completo
              </button>
            </div>

            {/* Controles de Navegação de Mês (quando em Mês individual) */}
            {modoVisualizacaoDre === 'mes' ? (
              <div
                className="flex items-center gap-1 border rounded p-1"
                style={{
                  backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                  borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                }}
              >
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-slate-800 hover:bg-black/10"
                  onClick={irMesAnterior}
                  title="Competência anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-xs font-bold px-2 text-slate-900 font-mono">
                  Competência {competencia}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-slate-800 hover:bg-black/10"
                  onClick={irProximoMes}
                  title="Próxima competência"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            ) : (
              /* Seletor de Ano (quando em Ano completo) */
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-800 font-semibold">Ano:</span>
                <Select
                  value={String(anoFiltroDre)}
                  onValueChange={(v) => {
                    const novoAno = parseInt(v, 10)
                    setAnoFiltroDre(novoAno)
                    onMudarCompetencia(novoAno, mes)
                  }}
                >
                  <SelectTrigger
                    className="h-8 w-28 text-xs font-mono font-bold border"
                    style={{
                      backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                      borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                      color: '#0f172a',
                    }}
                  >
                    <SelectValue placeholder="Ano" />
                  </SelectTrigger>
                  <SelectContent>
                    {[2025, 2026, 2027, 2028].map((a) => (
                      <SelectItem key={a} value={String(a)} className="text-xs font-mono">
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-[11px] text-slate-600 font-mono font-medium">
                  (Acumulado dos 12 meses)
                </span>
              </div>
            )}

            {/* Seletor de Loja */}
            <div className="w-56">
              <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
                <SelectTrigger
                  className="h-8 text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--cor-cabecalho-input-bg, rgba(254, 243, 199, 0.95))',
                    borderColor: 'var(--cor-cabecalho-input-border, #d97706)',
                    color: '#0f172a',
                  }}
                >
                  <SelectValue placeholder="Todas as Lojas (Consolidado)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas" className="text-xs">
                    Todas as Lojas (Consolidado)
                  </SelectItem>
                  {lojas.map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs">
                      {l.codigo} — {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="text-[11px] text-slate-700 font-mono flex flex-wrap items-center gap-2">
            <span>
              Fonte faturamento:{' '}
              <strong className="text-slate-900 font-bold">
                {dreResumo?.fonteFaturamentoDescricao || 'Apurando fonte...'}
              </strong>
            </span>
            <span>•</span>
            <span>Despesas: regime de caixa</span>
          </div>
        </div>
      </div>

      {/* Avisos Lineares (sem badges) */}
      {!carregando &&
        dreResumo &&
        !dreResumo.temAlgumaMargemDefinida &&
        modoVisualizacaoDre === 'mes' && (
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Aviso linear: Nenhuma margem de CMV ajustada para a competência {competencia}.
              </p>
              <p className="text-[11px] text-amber-800">
                {houvePreenchimentoSugerido
                  ? 'Os percentuais de margem do mês anterior foram sugeridos nos campos abaixo. Você pode editá-los e clicar em "Salvar Margens de Lucro Bruto" para consolidar o cálculo do CMV e do ILO.'
                  : 'O DRE está sendo exibido sem o bloco de dedução de CMV até que as margens operacionais sejam informadas e salvas nos campos abaixo.'}
              </p>
            </div>
          </div>
        )}

      {/* BLOCO DE AJUSTE MÊS A MÊS DAS MARGENS DE CMV POR OPERAÇÃO (apenas no modo Mês individual) */}
      {modoVisualizacaoDre === 'mes' && (
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-slate-100 gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <Percent className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-slate-900 uppercase tracking-wide">
                  Margem de Lucro Bruto % —{' '}
                  {lojaSelecionadaId === 'todas'
                    ? 'Consolidado / Operação'
                    : lojas.find((l) => l.id === lojaSelecionadaId)?.codigo || 'Loja'}{' '}
                  — Competência {competencia}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {lojaSelecionadaId === 'todas'
                  ? 'Visualização consolidada. Para aplicar uma margem em lote a todas as lojas de uma operação, use a ação explícita com confirmação no card.'
                  : `Editando a margem exclusiva da loja ${lojas.find((l) => l.id === lojaSelecionadaId)?.codigo || ''}. O salvamento afeta apenas esta loja, sem alterar as demais do grupo.`}
              </p>
            </div>

            {podeGerenciar && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAbrirModalReplicarMesAnterior}
                  disabled={salvandoMargens || processandoReplicacao}
                  className="text-xs h-8 text-slate-700 hover:text-slate-900 border-slate-300"
                  title="Copia as margens do mês anterior para a competência aberta"
                >
                  Replicar margens do mês anterior
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAbrirModalReplicarAnoInteiro}
                  disabled={salvandoMargens || processandoReplicacao}
                  className="text-xs h-8 text-slate-700 hover:text-slate-900 border-slate-300"
                  title="Replica as margens de janeiro para todos os meses de 2026 ainda sem margem"
                >
                  Replicar para o ano inteiro
                </Button>
                <Button
                  size="sm"
                  onClick={handleSalvarMargens}
                  disabled={salvandoMargens || processandoReplicacao}
                  className="text-xs h-8 gap-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {salvandoMargens ? 'Gravando...' : 'Salvar Margens de Lucro Bruto'}
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {dreResumo?.operacoes.map((op) => {
              const valorInput = margensEditaveis[op.operacaoCodigo] ?? ''
              const numVal = parseFloat(valorInput.replace(',', '.')) || 0

              // Identifica as lojas pertencentes a esta operação
              const lojasDestaOperacao = lojas.filter(
                (l) => identificarOperacaoCodigoLoja(l).codigo === op.operacaoCodigo,
              )

              // Mapeia o faturamento de cada loja nesta operação a partir dos itens detalhados de faturamento
              const faturamentoPorLojaId = new Map<string, number>()
              if (dreResumo?.itensFaturamento) {
                for (const item of dreResumo.itensFaturamento) {
                  if (item.operacaoCodigo === op.operacaoCodigo) {
                    const ljEncontrada = lojas.find((l) => l.codigo === item.lojaCodigo)
                    if (ljEncontrada) {
                      faturamentoPorLojaId.set(
                        ljEncontrada.id,
                        (faturamentoPorLojaId.get(ljEncontrada.id) || 0) + item.valor,
                      )
                    }
                  }
                }
              }

              // Se lojaSelecionadaId !== 'todas', calcula pelo campo de referência único
              // Se 'todas', recalcula o CMV da operação somando o CMV de cada loja usando a margem individual da própria loja
              let cmvCalculadoPrev = 0
              if (lojaSelecionadaId === 'todas') {
                let somaCmvLojas = 0
                let temAlgumaMargemLoja = false
                for (const lj of lojasDestaOperacao) {
                  const chaveLojaOp = `${lj.id}_${op.operacaoCodigo}`
                  const mStr = margensPorLoja[chaveLojaOp] ?? ''
                  const mNum = parseFloat(mStr.replace(',', '.'))
                  const fatLj = faturamentoPorLojaId.get(lj.id) || 0
                  if (!isNaN(mNum) && mNum >= 0) {
                    temAlgumaMargemLoja = true
                    somaCmvLojas += fatLj * ((100 - mNum) / 100)
                  } else if (numVal > 0) {
                    // Fallback para a margem geral da operação se houver
                    temAlgumaMargemLoja = true
                    somaCmvLojas += fatLj * ((100 - numVal) / 100)
                  }
                }
                cmvCalculadoPrev = temAlgumaMargemLoja ? somaCmvLojas : op.valorCmv || 0
              } else {
                cmvCalculadoPrev =
                  numVal > 0 ? op.faturamento * ((100 - numVal) / 100) : op.valorCmv || 0
              }

              return (
                <div
                  key={op.operacaoCodigo}
                  className="p-3 rounded border border-slate-200 bg-slate-50/60 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 text-xs">{op.operacaoNome}</span>
                    <span className="text-[11px] font-mono text-slate-600">
                      Fat: {formatBRL(op.faturamento)}
                    </span>
                  </div>

                  {/* VISÃO INDIVIDUAL DE LOJAS QUANDO EM "TODAS AS LOJAS (CONSOLIDADO)" */}
                  {lojaSelecionadaId === 'todas' ? (
                    <div className="space-y-2 pt-1 border-t border-slate-200">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold uppercase tracking-wide text-slate-700">
                          Margem por Loja
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {lojasDestaOperacao.length}{' '}
                          {lojasDestaOperacao.length === 1 ? 'loja' : 'lojas'}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {lojasDestaOperacao.map((lj) => {
                          const chaveLojaOp = `${lj.id}_${op.operacaoCodigo}`
                          const valLoja = margensPorLoja[chaveLojaOp] ?? ''
                          const numLoja = parseFloat(valLoja.replace(',', '.'))
                          const temMargem = !isNaN(numLoja) && numLoja >= 0
                          const rotuloLinear = `${lj.codigo} ${temMargem ? `${numLoja.toFixed(1).replace('.', ',')}%` : 'sem margem'}`
                          const fatLj = faturamentoPorLojaId.get(lj.id) || 0
                          const cmvLj = temMargem ? fatLj * ((100 - numLoja) / 100) : 0
                          const salvandoEsta = salvandoLojaId === lj.id

                          return (
                            <div
                              key={lj.id}
                              className="p-2 bg-white rounded border border-slate-200 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between font-mono">
                                <span className="font-semibold text-slate-900 text-[11px]">
                                  {rotuloLinear}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  Fat: {formatBRL(fatLj)}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 relative">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    placeholder="sem margem"
                                    value={valLoja}
                                    onChange={(e) => {
                                      const v = e.target.value
                                      setMargensPorLoja((prev) => ({
                                        ...prev,
                                        [chaveLojaOp]: v,
                                      }))
                                    }}
                                    disabled={!podeGerenciar || salvandoEsta}
                                    className="h-7 text-xs font-mono font-bold pr-6 bg-slate-50/50"
                                  />
                                  <span className="absolute right-2 top-1.5 text-slate-500 text-[11px] font-mono">
                                    %
                                  </span>
                                </div>
                                {podeGerenciar && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={salvandoEsta || salvandoMargens}
                                    onClick={() =>
                                      handleSalvarMargemIndividualLoja(
                                        lj,
                                        op.operacaoCodigo,
                                        op.operacaoNome,
                                      )
                                    }
                                    className="h-7 px-2 text-[11px] bg-slate-900 hover:bg-slate-800 text-white font-medium"
                                    title={`Salvar margem individual da loja ${lj.codigo}`}
                                  >
                                    {salvandoEsta ? '...' : 'Salvar'}
                                  </Button>
                                )}
                              </div>

                              <div className="text-[10px] text-slate-500 font-mono flex items-center justify-between">
                                <span>CMV da loja:</span>
                                <span className="font-semibold text-slate-800">
                                  {temMargem ? formatBRL(cmvLj) : '—'}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      {/* Campo de referência geral / lote para aplicar a todas as lojas com confirmação */}
                      <div className="pt-2 border-t border-slate-200 space-y-1.5">
                        <label className="text-[10px] text-slate-600 font-medium block">
                          Margem padrão para aplicar em lote %
                        </label>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 relative">
                            <Input
                              type="number"
                              step="0.01"
                              placeholder="Ex: 38.0"
                              value={valorInput}
                              onChange={(e) => {
                                const val = e.target.value
                                setMargensEditaveis((prev) => ({
                                  ...prev,
                                  [op.operacaoCodigo]: val,
                                }))
                              }}
                              disabled={!podeGerenciar}
                              className="h-7 text-xs font-mono font-bold pr-6 bg-white"
                            />
                            <span className="absolute right-2 top-1.5 text-slate-500 text-[11px] font-mono">
                              %
                            </span>
                          </div>
                        </div>

                        {podeGerenciar && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              handleAbrirModalAplicarGrupo(op.operacaoCodigo, op.operacaoNome)
                            }
                            className="w-full h-7 text-[10px] text-slate-700 hover:text-slate-900 border-dashed border-slate-300"
                            title="Ação explícita: replica este percentual para todas as lojas desta operação"
                          >
                            Aplicar a todas as lojas da operação
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* VISÃO DE LOJA ESPECÍFICA (SELETOR DE LOJA INDIVIDUAL) */
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-600 font-medium block">
                        Margem de lucro bruto %
                      </label>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 relative">
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="Ex: 38.5"
                            value={valorInput}
                            onChange={(e) => {
                              const val = e.target.value
                              setMargensEditaveis((prev) => ({
                                ...prev,
                                [op.operacaoCodigo]: val,
                              }))
                            }}
                            disabled={!podeGerenciar}
                            className="h-8 text-xs font-mono font-bold pr-7 bg-white"
                          />
                          <span className="absolute right-2.5 top-2 text-slate-500 text-xs font-mono">
                            %
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="text-[10px] text-slate-500 flex items-center justify-between font-mono pt-1 border-t border-slate-200">
                    <span>CMV estimado da operação:</span>
                    <span className="font-bold text-slate-800">
                      {cmvCalculadoPrev > 0 ? formatBRL(cmvCalculadoPrev) : '—'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* QUADRO DRE / ILO CONSOLIDADO */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="font-bold text-slate-900 uppercase tracking-wide">
              Demonstrativo do Resultado Operacional (DRE) —{' '}
              {modoVisualizacaoDre === 'ano'
                ? `Ano ${anoFiltroDre} (Acumulado 12 meses)`
                : competencia}
            </span>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Escopo:{' '}
              {lojaSelecionadaId === 'todas'
                ? 'Todas as Lojas (Consolidado)'
                : lojas.find((l) => l.id === lojaSelecionadaId)?.codigo || 'Loja selecionada'}
              . Texto linear simples sem badges.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setDetalheAberto(detalheAberto === 'faturamento' ? 'nenhum' : 'faturamento')
              }
              className={`h-7 text-[11px] ${
                detalheAberto === 'faturamento'
                  ? 'bg-slate-200 border-slate-400 font-bold'
                  : 'text-slate-700'
              }`}
            >
              Ver Composição Faturamento
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDetalheAberto(detalheAberto === 'despesas' ? 'nenhum' : 'despesas')}
              className={`h-7 text-[11px] ${
                detalheAberto === 'despesas'
                  ? 'bg-slate-200 border-slate-400 font-bold'
                  : 'text-slate-700'
              }`}
            >
              Ver Composição Despesas (Caixa)
            </Button>
          </div>
        </div>

        {carregando ? (
          <div className="p-8 text-center text-slate-500">
            Apurando demonstrativo da competência...
          </div>
        ) : !dreResumo ? (
          <div className="p-8 text-center text-slate-500">Dados não disponíveis.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {/* LINHA 1: FATURAMENTO BRUTO COM FONTE LINEAR */}
            <div className="p-3 hover:bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900 text-xs">
                    (+) FATURAMENTO OPERACIONAL BRUTO
                  </span>
                  <span className="text-[11px] text-slate-600 font-mono">
                    — {dreResumo.fonteFaturamentoDescricao}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {dreResumo.fonteFaturamento === 'fechamentos'
                    ? 'Total apurado a partir dos fechamentos diários registrados no mês por operação.'
                    : 'Total apurado a partir da soma do realizado importado (metas_distribuicao_diaria) por loja/dia da competência.'}
                </p>
              </div>
              <div className="text-right font-mono">
                <span className="text-sm font-bold text-slate-900">
                  {formatBRL(dreResumo.faturamentoTotal)}
                </span>
                <span className="text-[10px] text-slate-500 block">100,00% da receita</span>
              </div>
            </div>

            {/* Abertura do faturamento por operação */}
            <div className="bg-slate-50/60 p-3 pl-6 space-y-1.5 border-l-2 border-slate-300">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">
                  Composição do Faturamento por Operação:
                </span>
                <span className="text-[11px] text-slate-600 font-mono">
                  Fonte: {dreResumo.fonteFaturamentoDescricao}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                {dreResumo.operacoes.map((op) => {
                  const partPct =
                    dreResumo.faturamentoTotal > 0
                      ? (op.faturamento / dreResumo.faturamentoTotal) * 100
                      : 0
                  return (
                    <div
                      key={op.operacaoCodigo}
                      className="p-2 bg-white rounded border border-slate-200 font-mono"
                    >
                      <span className="text-[11px] text-slate-600 block">{op.operacaoNome}</span>
                      <span className="font-bold text-slate-900">{formatBRL(op.faturamento)}</span>
                      <span className="text-[10px] text-slate-500 block">
                        ({partPct.toFixed(1)}% do faturamento)
                      </span>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {dreResumo.fonteFaturamento === 'fechamentos'
                          ? 'Fechamentos diários'
                          : 'Realizado importado'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* LINHA 2: DESPESAS OPERACIONAIS EM REGIME DE CAIXA */}
            <div className="p-3 hover:bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="font-bold text-rose-900 text-xs">
                  (−) DESPESAS OPERACIONAIS (REGIME DE CAIXA)
                </span>
                <p className="text-[11px] text-slate-500">
                  Parcelas e contas pagas efetivamente no mês (classificação "Despesa", excluindo
                  CMV).
                </p>
              </div>
              <div className="text-right font-mono">
                <span className="text-sm font-bold text-rose-700">
                  {formatBRL(dreResumo.despesasOperacionaisCaixa)}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  {dreResumo.faturamentoTotal > 0
                    ? (
                        (dreResumo.despesasOperacionaisCaixa / dreResumo.faturamentoTotal) *
                        100
                      ).toFixed(2)
                    : '0.00'}
                  % do faturamento
                </span>
              </div>
            </div>

            {/* LINHA 3: CMV (PERCENTUAL SOBRE FATURAMENTO) */}
            {dreResumo.temAlgumaMargemDefinida ? (
              <div className="p-3 hover:bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="font-bold text-amber-950 text-xs">
                    (−) CMV (CUSTO DA MERCADORIA VENDIDA)
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Calculado por margem % sobre o faturamento de cada operação (não sobre compras
                    pagas).
                  </p>
                </div>
                <div className="text-right font-mono">
                  <span className="text-sm font-bold text-amber-900">
                    {formatBRL(dreResumo.cmvTotal)}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    {dreResumo.faturamentoTotal > 0
                      ? ((dreResumo.cmvTotal / dreResumo.faturamentoTotal) * 100).toFixed(2)
                      : '0.00'}
                    % médio ponderado
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-amber-50/40 text-[11px] text-amber-900 font-mono">
                [Bloco CMV Omitido] Nenhuma margem percentual informada para {competencia}. Informe
                e salve as margens acima para calcular o CMV.
              </div>
            )}

            {/* Abertura do CMV por operação quando definido */}
            {dreResumo.temAlgumaMargemDefinida && (
              <div className="bg-slate-50/60 p-3 pl-6 space-y-1.5 border-l-2 border-amber-300">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">
                  Detalhamento do CMV por Operação:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {dreResumo.operacoes.map((op) => {
                    return (
                      <div
                        key={op.operacaoCodigo}
                        className="p-2 bg-white rounded border border-slate-200 font-mono"
                      >
                        <span className="text-[11px] text-slate-600 block">{op.operacaoNome}</span>
                        <span className="font-bold text-slate-900">{formatBRL(op.valorCmv)}</span>
                        <span className="text-[10px] text-slate-500 block">
                          Margem:{' '}
                          {op.margemCmvPercentual !== undefined
                            ? `${op.margemCmvPercentual}%`
                            : 'não definida'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* LINHA 4: RESULTADO MENSAL = ILO (ÍNDICE DE LUCRATIVIDADE OPERACIONAL) */}
            <div className="p-4 bg-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="font-bold text-slate-900 text-sm uppercase tracking-wide block">
                  (=) RESULTADO MENSAL — ILO (ÍNDICE DE LUCRATIVIDADE OPERACIONAL)
                </span>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Fórmula: Faturamento Mensal ({formatBRL(dreResumo.faturamentoTotal)}) − Despesas
                  Caixa ({formatBRL(dreResumo.despesasOperacionaisCaixa)}) − CMV Margem (
                  {formatBRL(dreResumo.cmvTotal)}).
                </p>
              </div>

              <div className="text-right font-mono">
                <span
                  className={`text-base font-bold ${
                    dreResumo.resultadoIlo >= 0 ? 'text-emerald-800' : 'text-rose-800'
                  }`}
                >
                  {formatBRL(dreResumo.resultadoIlo)}
                </span>
                <span className="text-xs font-bold text-slate-700 block mt-0.5">
                  Margem ILO: {dreResumo.iloMargemPct.toFixed(2)}%
                </span>
              </div>
            </div>

            {/* DECOMPOSIÇÃO COMPLETA DO RESULTADO / CÁLCULO DO ILO LINHA A LINHA */}
            <div className="p-3.5 bg-slate-50 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                  Decomposição Completa do Resultado (Cálculo do ILO Linha a Linha)
                </span>
                <span className="text-[11px] text-slate-600 font-mono">
                  Fonte Faturamento: {dreResumo.fonteFaturamentoDescricao}
                </span>
              </div>

              <div className="border border-slate-200 rounded bg-white overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-semibold">
                      <th className="p-2">Etapa da Apuração</th>
                      <th className="p-2">Detalhamento / Operação</th>
                      <th className="p-2">Margem % Aplicada / Fonte</th>
                      <th className="p-2 text-right">Impacto no Resultado</th>
                      <th className="p-2 text-right">Saldo Acumulado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-xs">
                    {/* Linha 1: Faturamento Bruto total */}
                    <tr className="bg-slate-50/50 font-bold text-slate-900">
                      <td className="p-2 font-sans">(+) Faturamento Operacional</td>
                      <td className="p-2 font-sans">
                        Consolidado ({dreResumo.operacoes.filter((o) => o.faturamento > 0).length}{' '}
                        operações com receita)
                      </td>
                      <td className="p-2 text-slate-600 font-sans">
                        {dreResumo.fonteFaturamentoDescricao}
                      </td>
                      <td className="p-2 text-right text-emerald-800">
                        +{formatBRL(dreResumo.faturamentoTotal)}
                      </td>
                      <td className="p-2 text-right font-bold text-slate-900">
                        {formatBRL(dreResumo.faturamentoTotal)}
                      </td>
                    </tr>

                    {/* Linhas de faturamento por operação */}
                    {dreResumo.operacoes.map((op) => (
                      <tr key={`fat-${op.operacaoCodigo}`} className="text-slate-700 text-[11px]">
                        <td className="p-2 pl-4 text-slate-500 font-sans">
                          • Faturamento da Operação
                        </td>
                        <td className="p-2 font-semibold text-slate-800">{op.operacaoNome}</td>
                        <td className="p-2 text-slate-500 font-sans">
                          {dreResumo.fonteFaturamento === 'fechamentos'
                            ? 'Fechamentos diários'
                            : 'Realizado importado (planilhas)'}
                        </td>
                        <td className="p-2 text-right text-slate-800">
                          {formatBRL(op.faturamento)}
                        </td>
                        <td className="p-2 text-right text-slate-400">—</td>
                      </tr>
                    ))}

                    {/* Linha de Despesas em regime de caixa */}
                    <tr className="bg-rose-50/40 text-rose-950 font-semibold">
                      <td className="p-2 font-sans">(−) Despesas Operacionais</td>
                      <td className="p-2 font-sans">
                        Regime de Caixa ({dreResumo.itensDespesasCaixa.length} pagamentos realizados
                        no mês)
                      </td>
                      <td className="p-2 text-slate-600 font-sans">
                        {dreResumo.faturamentoTotal > 0
                          ? `${((dreResumo.despesasOperacionaisCaixa / dreResumo.faturamentoTotal) * 100).toFixed(2)}% da receita`
                          : '—'}
                      </td>
                      <td className="p-2 text-right text-rose-700 font-bold">
                        −{formatBRL(dreResumo.despesasOperacionaisCaixa)}
                      </td>
                      <td className="p-2 text-right font-bold text-slate-800">
                        {formatBRL(
                          dreResumo.faturamentoTotal - dreResumo.despesasOperacionaisCaixa,
                        )}
                      </td>
                    </tr>

                    {/* Linha do CMV consolidado */}
                    <tr className="bg-amber-50/40 text-amber-950 font-semibold">
                      <td className="p-2 font-sans">(−) Custo da Mercadoria Vendida (CMV)</td>
                      <td className="p-2 font-sans">
                        {dreResumo.temAlgumaMargemDefinida
                          ? 'Soma do CMV das 4 operações'
                          : 'Sem margens cadastradas (CMV R$ 0,00)'}
                      </td>
                      <td className="p-2 text-slate-600 font-sans">
                        {dreResumo.temAlgumaMargemDefinida && dreResumo.faturamentoTotal > 0
                          ? `${((dreResumo.cmvTotal / dreResumo.faturamentoTotal) * 100).toFixed(2)}% médio ponderado`
                          : 'Nenhuma margem'}
                      </td>
                      <td className="p-2 text-right text-amber-900 font-bold">
                        −{formatBRL(dreResumo.cmvTotal)}
                      </td>
                      <td className="p-2 text-right font-bold text-slate-800">
                        {formatBRL(
                          dreResumo.faturamentoTotal -
                            dreResumo.despesasOperacionaisCaixa -
                            dreResumo.cmvTotal,
                        )}
                      </td>
                    </tr>

                    {/* Linhas de CMV por operação com a margem aplicada */}
                    {dreResumo.operacoes.map((op) => (
                      <tr key={`cmv-${op.operacaoCodigo}`} className="text-slate-700 text-[11px]">
                        <td className="p-2 pl-4 text-slate-500 font-sans">• CMV da Operação</td>
                        <td className="p-2 font-semibold text-slate-800">{op.operacaoNome}</td>
                        <td className="p-2 text-slate-700 font-sans">
                          {op.margemCmvPercentual !== undefined
                            ? `${op.margemCmvPercentual}% sobre ${formatBRL(op.faturamento)}`
                            : 'Margem não informada (0%)'}
                        </td>
                        <td className="p-2 text-right text-amber-950">−{formatBRL(op.valorCmv)}</td>
                        <td className="p-2 text-right text-slate-400">—</td>
                      </tr>
                    ))}

                    {/* Linha final: Resultado ILO */}
                    <tr className="bg-slate-100 font-bold text-slate-900 text-xs border-t-2 border-slate-300">
                      <td className="p-2.5 font-sans" colSpan={2}>
                        (=) ÍNDICE DE LUCRATIVIDADE OPERACIONAL (ILO)
                      </td>
                      <td className="p-2.5 font-sans text-slate-700">
                        Margem ILO: {dreResumo.iloMargemPct.toFixed(2)}%
                      </td>
                      <td
                        className={`p-2.5 text-right font-bold ${
                          dreResumo.resultadoIlo >= 0 ? 'text-emerald-800' : 'text-rose-800'
                        }`}
                        colSpan={2}
                      >
                        {formatBRL(dreResumo.resultadoIlo)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* COMPOSIÇÃO DETALHADA: FATURAMENTO */}
      {detalheAberto === 'faturamento' && dreResumo && (
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 space-y-2">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <div>
              <span className="font-bold text-slate-900 block">
                Composição de Faturamento — Competência {competencia} (
                {dreResumo.itensFaturamento.length} lançamentos de faturamento)
              </span>
              <span className="text-[11px] text-slate-600 font-mono">
                Fonte utilizada: {dreResumo.fonteFaturamentoDescricao}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDetalheAberto('nenhum')}
              className="text-xs h-7 text-slate-500"
            >
              Fechar detalhe
            </Button>
          </div>
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2 font-semibold">Data</th>
                  <th className="p-2 font-semibold">Loja</th>
                  <th className="p-2 font-semibold">Operação</th>
                  <th className="p-2 font-semibold">Descrição</th>
                  <th className="p-2 font-semibold text-right">Valor (R$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {dreResumo.itensFaturamento.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-2 text-slate-700">
                      {item.data.split('-').reverse().join('/')}
                    </td>
                    <td className="p-2 font-bold text-slate-900">{item.lojaCodigo}</td>
                    <td className="p-2 text-slate-700">{item.operacaoNome}</td>
                    <td className="p-2 text-slate-600 font-sans">{item.descricao}</td>
                    <td className="p-2 text-right font-bold text-slate-900">
                      {formatBRL(item.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMPOSIÇÃO DETALHADA: DESPESAS (CAIXA) */}
      {detalheAberto === 'despesas' && dreResumo && (
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 space-y-2">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <span className="font-bold text-slate-900">
              Composição de Despesas Operacionais em Caixa — Competência {competencia} (
              {dreResumo.itensDespesasCaixa.length} pagamentos)
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDetalheAberto('nenhum')}
              className="text-xs h-7 text-slate-500"
            >
              Fechar detalhe
            </Button>
          </div>
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="p-2 font-semibold">Data Pagamento</th>
                  <th className="p-2 font-semibold">Loja</th>
                  <th className="p-2 font-semibold">Descrição / Parcela</th>
                  <th className="p-2 font-semibold text-right">Valor (R$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {dreResumo.itensDespesasCaixa.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="p-2 text-slate-700">
                      {item.data.split('-').reverse().join('/')}
                    </td>
                    <td className="p-2 font-bold text-slate-900">{item.lojaCodigo}</td>
                    <td className="p-2 text-slate-600 font-sans">{item.descricao}</td>
                    <td className="p-2 text-right font-bold text-slate-900">
                      {formatBRL(item.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rodapé Linear Esclarecendo Regimes */}
      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1">
        <p className="font-semibold text-slate-800">
          Critérios de Apuração Contábil e Regimes de Demonstração:
        </p>
        <p>
          • <strong>Regime de Caixa (Grade e DRE):</strong> Apenas despesas e parcelas efetivamente
          pagas compõem a grade e a dedução do DRE, alocadas na data de sua baixa. Parcelas
          pendentes não reduzem o resultado do mês.
        </p>
        <p>
          • <strong>Regime de Pendência (Saldo de Fornecedores e Agenda):</strong> Compromissos
          pendentes permanecem monitorados na Agenda "Próximos Vencimentos" e no saldo do
          fornecedor, garantindo visão completa do endividamento futuro sem distorcer o fluxo
          realizado.
        </p>
        <p>
          • <strong>CMV por Percentual de Margem:</strong> O Custo da Mercadoria Vendida é apurado
          aplicando o % de margem sobre o faturamento faturado de cada bandeira no mês, permitindo
          ajustes mês a mês conforme negociações e flutuações de margem.
        </p>
      </div>

      {/* Modal de Confirmação: Replicar margens do mês anterior */}
      <Dialog open={modalReplicarMesAberto} onOpenChange={setModalReplicarMesAberto}>
        <DialogContent className="sm:max-w-md bg-white text-slate-900 border border-slate-200 text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Confirmar replicação de margens do mês anterior
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Copiar percentuais de CMV da competência anterior para a competência atual.
            </DialogDescription>
          </DialogHeader>

          {previaReplicarMes && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1 font-mono text-[11px]">
                <div>
                  <span className="text-slate-500 font-sans">Origem:</span>{' '}
                  <strong className="text-slate-900">{previaReplicarMes.competenciaOrigem}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">Destino:</span>{' '}
                  <strong className="text-slate-900">{previaReplicarMes.competenciaDestino}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">
                    Total de registros a serem criados:
                  </span>{' '}
                  <strong className="text-slate-900">
                    {previaReplicarMes.quantidade} registro(s)
                  </strong>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-700">
                  Margens que serão copiadas:
                </span>
                <div className="border border-slate-200 rounded divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {previaReplicarMes.itens.map((it, idx) => (
                    <div
                      key={idx}
                      className="p-2 flex items-center justify-between font-mono text-[11px]"
                    >
                      <span className="text-slate-800">
                        {it.lojaCodigo ? `${it.lojaCodigo} — ` : ''}
                        {it.operacaoNome}
                      </span>
                      <span className="font-bold text-slate-900">{it.margem}%</span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Os registros existentes na competência {previaReplicarMes.competenciaDestino} serão
                atualizados com estes percentuais.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={processandoReplicacao}
              onClick={() => setModalReplicarMesAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={processandoReplicacao}
              onClick={handleConfirmarReplicarMesAnterior}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              {processandoReplicacao ? 'Gravando...' : 'Confirmar e Gravar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação: Replicar margens para o ano inteiro */}
      <Dialog open={modalReplicarAnoAberto} onOpenChange={setModalReplicarAnoAberto}>
        <DialogContent className="sm:max-w-md bg-white text-slate-900 border border-slate-200 text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Confirmar replicação de margens para o ano inteiro
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Replica as margens cadastradas em janeiro para todos os meses de 2026 que ainda não
              possuem margem.
            </DialogDescription>
          </DialogHeader>

          {previaReplicarAno && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1 font-mono text-[11px]">
                <div>
                  <span className="text-slate-500 font-sans">Mês base de origem:</span>{' '}
                  <strong className="text-slate-900">2026-01 (Janeiro/2026)</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">
                    Meses de 2026 sem margem cadastrada:
                  </span>{' '}
                  <strong className="text-slate-900">
                    {previaReplicarAno.mesesSemMargem.length} mês(es) (
                    {previaReplicarAno.mesesSemMargem.join(', ')})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">Margens por mês:</span>{' '}
                  <strong className="text-slate-900">
                    {previaReplicarAno.quantidadePorMes} operação(ões)
                  </strong>
                </div>
                <div className="pt-1 border-t border-slate-200 text-xs">
                  <span className="text-slate-700 font-sans font-semibold">
                    Total de registros a serem criados:
                  </span>{' '}
                  <strong className="text-slate-900 font-bold">
                    {previaReplicarAno.totalRegistros} registro(s)
                  </strong>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-700">
                  Percentuais base de Janeiro/2026:
                </span>
                <div className="border border-slate-200 rounded divide-y divide-slate-100 max-h-40 overflow-y-auto">
                  {previaReplicarAno.itensOrigem.map((it, idx) => (
                    <div
                      key={idx}
                      className="p-2 flex items-center justify-between font-mono text-[11px]"
                    >
                      <span className="text-slate-800">{it.operacaoNome}</span>
                      <span className="font-bold text-slate-900">{it.margem}%</span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Os meses que já possuem margem cadastrada não serão modificados. Apenas os meses
                listados acima receberão os novos registros.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={processandoReplicacao}
              onClick={() => setModalReplicarAnoAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={processandoReplicacao}
              onClick={handleConfirmarReplicarAnoInteiro}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              {processandoReplicacao ? 'Gravando...' : 'Confirmar e Gravar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação: Aplicar margem a todas as lojas da operação (Ação Explícita) */}
      <Dialog open={modalAplicarGrupoAberto} onOpenChange={setModalAplicarGrupoAberto}>
        <DialogContent className="sm:max-w-md bg-white text-slate-900 border border-slate-200 text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Aplicar margem a todas as lojas da operação?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Esta ação explícita atualizará a margem de CMV de todas as lojas que pertencem à
              operação selecionada nesta competência.
            </DialogDescription>
          </DialogHeader>

          {operacaoParaAplicarGrupo && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-amber-50/60 border border-amber-200 rounded space-y-1 font-mono text-[11px] text-amber-950">
                <div>
                  <span className="text-slate-600 font-sans">Operação:</span>{' '}
                  <strong className="text-slate-900">{operacaoParaAplicarGrupo.nome}</strong>
                </div>
                <div>
                  <span className="text-slate-600 font-sans">Competência:</span>{' '}
                  <strong className="text-slate-900">{competencia}</strong>
                </div>
                <div>
                  <span className="text-slate-600 font-sans">Nova margem de lucro bruto:</span>{' '}
                  <strong className="text-slate-900 text-sm font-bold">
                    {operacaoParaAplicarGrupo.margem}%
                  </strong>
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Todas as lojas associadas à operação{' '}
                <strong>{operacaoParaAplicarGrupo.nome}</strong> terão seus registros atualizados
                para <strong>{operacaoParaAplicarGrupo.margem}%</strong> na competência{' '}
                {competencia}.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={processandoReplicacao}
              onClick={() => {
                setModalAplicarGrupoAberto(false)
                setOperacaoParaAplicarGrupo(null)
              }}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={processandoReplicacao}
              onClick={handleConfirmarAplicarGrupo}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              {processandoReplicacao ? 'Aplicando...' : 'Confirmar e Aplicar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
