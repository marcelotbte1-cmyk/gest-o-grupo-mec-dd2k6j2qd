import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Calendar,
  Layers,
  TrendingUp,
  FileSpreadsheet,
  Coins,
  DollarSign,
  PlusCircle,
  HelpCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'

interface OperacaoItem {
  id: string
  codigo: string
  nome: string
  software_pdv: string
  software_retaguarda: string
  status_implantacao: string
  ativo: boolean
  configuracoes: any
}

interface LinhaAuditoriaCacau {
  id: string
  data: string
  lojaId: string
  lojaCodigo: string
  lojaNome: string
  totalDia: number
  totalLoja: number
  totalMazza: number
  totalDinheiro: number
  totalCartao: number
  totalPix: number
  totalIfood: number
  totalMoedas: number
  fundoEsperado: number
  fundoContado: number
  sangriaTotal: number
  sangriaCaixinha: number
  envelopeEsperado: number
  envelopeRecolhido: number
  depositoBancarioExtrato: number
  cartaoPrevistoAdq: number
  cartaoExtrato: number
  sobraFaltaReal: number
  responsavelNome: string
  temperaturaLoja: number
  temperaturaEstoque: number
  statusTexto: string
  statusTipo: 'conciliado' | 'divergencia' | 'pendente'
  detalhesConciliacao?: any
  temOcorrenciaAberta: boolean
  // Metas
  metaDiaEsperada: number
  metaAtingimentoPct: number
  metaMensalAcumuladaPct: number
  projecaoMes: number
}

/**
 * Normaliza qualquer formato de data retornado pelo PocketBase ("2026-09-09 00:00:00.000Z",
 * "2026-09-09T00:00:00.000Z", "2026-09-09", Date ou DD/MM/AAAA) para estritamente "AAAA-MM-DD".
 */
export function normalizarData(valor?: string | Date | null): string {
  if (!valor) return ''
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return ''
    const ano = valor.getUTCFullYear()
    const mes = String(valor.getUTCMonth() + 1).padStart(2, '0')
    const dia = String(valor.getUTCDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  const str = String(valor).trim()
  if (!str) return ''

  // PocketBase / ISO com espaço ou 'T': "YYYY-MM-DD..."
  const corte = str.split(/[T\s]/)[0]
  if (/^\d{4}-\d{2}-\d{2}$/.test(corte)) {
    return corte
  }

  // Padrão brasileiro DD/MM/AAAA
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(corte)) {
    const [d, m, y] = corte.split('/')
    return `${y}-${m}-${d}`
  }

  // Tenta substring direta de 10 caracteres se começar com 4 dígitos
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }

  return corte
}

export const AuditoriaFechamentoCacau: React.FC = () => {
  const { user, isAdmin, lojaAtiva } = useAuth()
  const { toast } = useToast()

  // Operação ativa: Cacau Show padrão, outras indicadas como "em implantação"
  const [operacoes, setOperacoes] = useState<OperacaoItem[]>([])
  const [operacaoSelecionada, setOperacaoSelecionada] = useState<string>('cacau_show')

  // Filtros
  const [lojas, setLojas] = useState<any[]>([])
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [dataInicio, setDataInicio] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return normalizarData(d)
  })
  const [dataFim, setDataFim] = useState<string>(() => normalizarData(new Date()))
  const [filtroStatus, setFiltroStatus] = useState<string>('todos')
  const [loading, setLoading] = useState(false)
  const [linhas, setLinhas] = useState<LinhaAuditoriaCacau[]>([])

  // Modal de Detalhe e Lançamento de Sobra/Falta
  const [linhaSelecionada, setLinhaSelecionada] = useState<LinhaAuditoriaCacau | null>(null)
  const [modalDetalheAberto, setModalDetalheAberto] = useState(false)
  const [modalSobraFaltaAberto, setModalSobraFaltaAberto] = useState(false)
  const [sobraFaltaValor, setSobraFaltaValor] = useState<string>('')
  const [sobraFaltaTipo, setSobraFaltaTipo] = useState<'sobra' | 'falta' | 'exata'>('falta')
  const [sobraFaltaMotivo, setSobraFaltaMotivo] = useState<string>('')
  const [salvandoSobraFalta, setSalvandoSobraFalta] = useState(false)

  // 1. Carregar Operações e Lojas
  useEffect(() => {
    const carregarCadastros = async () => {
      try {
        const ops = await pb.collection('fechamento_operacoes').getFullList({ sort: 'nome' })
        setOperacoes(ops as any)

        const lj = await pb.collection('lojas').getFullList({ sort: 'codigo' })
        setLojas(lj)
      } catch (e) {
        console.warn('Erro ao carregar operações/lojas:', e)
      }
    }
    carregarCadastros()
  }, [])

  // 2. Carregar dados de fechamento, conciliação e metas
  const carregarDadosAuditoria = useCallback(async () => {
    try {
      setLoading(true)

      // Se a operação não for cacau_show, não carrega fechamento Cacau
      if (operacaoSelecionada !== 'cacau_show') {
        setLinhas([])
        return
      }

      // Lojas Cacau Show (L1, L2, L5, L7, L8 ou segmento Cacau)
      const lojasCacau = lojas.filter(
        (l) =>
          (l.segmento && l.segmento.toLowerCase().includes('cacau')) ||
          (l.nome && l.nome.toLowerCase().includes('cacau')),
      )
      const lojasCacauIds = lojasCacau.map((l) => l.id)

      const dtIniNorm = normalizarData(dataInicio)
      const dtFimNorm = normalizarData(dataFim)

      let filterFech = `data >= '${dtIniNorm} 00:00:00.000Z' && data <= '${dtFimNorm} 23:59:59.999Z'`
      if (lojaFiltro !== 'todas') {
        filterFech += ` && loja_id = '${lojaFiltro}'`
      }

      // Busca fechamentos gravados
      const fechamentos = await pb.collection('fechamentos').getFullList({
        filter: filterFech,
        sort: '-data',
      })

      // Busca envelopes recolhidos no período
      const envelopes = await pb.collection('envelopes').getFullList({
        filter: `data >= '${dtIniNorm} 00:00:00.000Z' && data <= '${dtFimNorm} 23:59:59.999Z'`,
      })

      // Busca movimentações bancárias (extrato)
      const movBancarias = await pb.collection('movimentacoes_bancarias').getFullList({
        filter: `data >= '${dtIniNorm} 00:00:00.000Z' && data <= '${dtFimNorm} 23:59:59.999Z'`,
      })

      // Busca transações de adquirentes (Cielo/Master)
      const transAdquirente = await pb.collection('transacoes_adquirente').getFullList({
        filter: `data_transacao >= '${dtIniNorm} 00:00:00.000Z' && data_transacao <= '${dtFimNorm} 23:59:59.999Z'`,
      })

      // Busca ocorrências abertas
      const ocorrencias = await pb.collection('ocorrencias').getFullList({
        filter: `status = 'Aberta'`,
      })

      // Busca metas mensais do período para cálculo da meta diária e atingimento
      const mesInicio = dtIniNorm.substring(0, 7)
      const mesFim = dtFimNorm.substring(0, 7)
      const metasMensais = await pb.collection('metas_mensais').getFullList({
        filter:
          mesInicio === mesFim
            ? `competencia = '${mesInicio}'`
            : `competencia >= '${mesInicio}' && competencia <= '${mesFim}'`,
      })

      const mapLojas = new Map(lojas.map((l) => [l.id, l]))

      const linhasProcessadas: LinhaAuditoriaCacau[] = fechamentos.map((f: any) => {
        const dStr = normalizarData(f.data)
        const lj = mapLojas.get(f.loja_id)
        const dPlus = typeof lj?.d_plus_deposito === 'number' ? lj.d_plus_deposito : 1

        // 1. Envelope recolhido para a loja e data
        const envsDia = envelopes.filter(
          (e) => e.loja_id === f.loja_id && normalizarData(e.data) === dStr,
        )
        const envelopeRecolhido = envsDia.reduce((acc, e) => acc + (e.valor || 0), 0)

        // 2. Depósito bancário D+1
        const dataDepositoDPlus = new Date(`${dStr}T12:00:00Z`)
        dataDepositoDPlus.setDate(dataDepositoDPlus.getDate() + dPlus)
        const dataDepositoIso = normalizarData(dataDepositoDPlus)

        const movsDep = movBancarias.filter((m) => {
          const mData = normalizarData(m.data)
          const hist = (m.historico || '').toLowerCase()
          return (
            mData === dataDepositoIso &&
            m.tipo === 'Credito' &&
            (hist.includes('dep') || hist.includes('dinheiro') || hist.includes('envelope'))
          )
        })
        const depositoExtrato = movsDep.reduce((acc, m) => acc + (m.valor || 0), 0)

        // 3. Cartão previsto adquirente Cielo/Master
        const transDia = transAdquirente.filter(
          (t) => t.loja_id === f.loja_id && normalizarData(t.data_transacao) === dStr,
        )
        const somaCartaoPrevisto = transDia.reduce(
          (acc, t) => acc + (t.valor_liquido || t.valor_bruto || 0),
          0,
        )

        // 4. Cartão extrato bancário
        const movsCartao = movBancarias.filter((m) => {
          const mData = normalizarData(m.data)
          const hist = (m.historico || '').toLowerCase()
          return (
            mData === dStr &&
            m.tipo === 'Credito' &&
            (hist.includes('cielo') ||
              hist.includes('master') ||
              hist.includes('rede') ||
              hist.includes('stone'))
          )
        })
        const somaCartaoExtrato = movsCartao.reduce((acc, m) => acc + (m.valor || 0), 0)

        // 5. Ocorrência aberta
        const temOc = ocorrencias.some(
          (oc) =>
            oc.fechamento_id === f.id ||
            (oc.loja_id === f.loja_id && (oc.descricao || '').includes(dStr)),
        )

        // 6. Metas: Loja + Mazza somam para a meta
        const totalVendaMeta = (f.total_loja || 0) + (f.total_mazza || 0) || f.total_dia || 0
        const mesData = dStr.substring(0, 7)
        const metaLojaObj = metasMensais.find(
          (m) => m.loja_id === f.loja_id && (m.competencia === mesData || !m.competencia),
        )
        // Meta do dia aproximada (meta mensal / dias do mês, ex 30)
        const metaMes = metaLojaObj?.meta_mec || metaLojaObj?.meta_cacau || metaLojaObj?.meta_1 || 0
        const diasNoMes = 30
        const metaDiaEsperada =
          f.meta_dia_esperada && f.meta_dia_esperada > 0
            ? f.meta_dia_esperada
            : Math.round((metaMes / diasNoMes) * 100) / 100
        const metaAtingimentoPct =
          f.meta_atingimento_pct && f.meta_atingimento_pct > 0
            ? f.meta_atingimento_pct
            : metaDiaEsperada > 0
              ? Math.round((totalVendaMeta / metaDiaEsperada) * 1000) / 10
              : 0

        // Status em texto linear (sem badges)
        let statusTipo: 'conciliado' | 'divergencia' | 'pendente' = 'conciliado'
        let statusTexto = f.status || 'Conciliado'

        const sobraFalta = typeof f.sobra_falta === 'number' ? f.sobra_falta : 0
        if (Math.abs(sobraFalta) > 0.05) {
          statusTipo = 'divergencia'
          statusTexto = `Divergência de R$ ${Math.abs(sobraFalta).toFixed(2)} (${sobraFalta < 0 ? 'Falta' : 'Sobra'})`
        } else if (f.status === 'Conciliado') {
          statusTipo = 'conciliado'
          statusTexto = 'Conciliado'
        } else if (f.total_dia === 0) {
          statusTipo = 'pendente'
          statusTexto = 'Pendente — sem relatório do dia'
        } else if (f.status === 'Em preenchimento' || f.status === 'Enviado pela loja') {
          statusTipo = 'pendente'
          statusTexto = f.status
        } else if (f.total_dinheiro > 0 && envelopeRecolhido === 0 && depositoExtrato === 0) {
          statusTipo = 'pendente'
          statusTexto = f.status_conciliacao_texto || 'Pendente — aguardando envelope/depósito'
        } else if (f.status) {
          statusTexto = f.status
        }

        return {
          id: f.id,
          data: dStr,
          lojaId: f.loja_id,
          lojaCodigo: lj?.codigo || 'L??',
          lojaNome: lj?.nome || 'Loja',
          totalDia: f.total_dia || 0,
          totalLoja: f.total_loja || f.total_dia - (f.total_mazza || 0),
          totalMazza: f.total_mazza || 0,
          totalDinheiro: f.total_dinheiro || 0,
          totalCartao: f.total_cartao || 0,
          totalPix: f.total_pix || 0,
          totalIfood: f.total_ifood || 0,
          totalMoedas: f.total_moedas || 0,
          fundoEsperado: f.fundo_esperado || 0,
          fundoContado: f.fundo_contado || f.fundo_esperado || 0,
          sangriaTotal: f.total_sangria || 0,
          sangriaCaixinha: f.total_sangria_caixinha || 0,
          envelopeEsperado: f.total_envelope || 0,
          envelopeRecolhido,
          depositoBancarioExtrato: depositoExtrato,
          cartaoPrevistoAdq: somaCartaoPrevisto,
          cartaoExtrato: somaCartaoExtrato,
          sobraFaltaReal: sobraFalta,
          responsavelNome: f.responsavel_nome || '—',
          temperaturaLoja: f.temperatura_loja || 0,
          temperaturaEstoque: f.temperatura_estoque || 0,
          statusTexto,
          statusTipo,
          detalhesConciliacao: f.detalhes_conciliacao,
          temOcorrenciaAberta: temOc,
          metaDiaEsperada,
          metaAtingimentoPct,
          metaMensalAcumuladaPct: metaAtingimentoPct,
          projecaoMes: Math.round(totalVendaMeta * 30),
        }
      })

      setLinhas(linhasProcessadas)
    } catch (e: any) {
      console.error('Erro na auditoria Cacau Show:', e)
      toast({
        title: 'Erro ao carregar auditoria',
        description: e.message || 'Falha ao buscar os fechamentos do período.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [operacaoSelecionada, dataInicio, dataFim, lojaFiltro, lojas, toast])

  useEffect(() => {
    if (lojas.length > 0) {
      carregarDadosAuditoria()
    }
  }, [lojas, carregarDadosAuditoria])

  // Filtragem de linhas por status
  const linhasFiltradas = useMemo(() => {
    if (filtroStatus === 'conciliado') return linhas.filter((l) => l.statusTipo === 'conciliado')
    if (filtroStatus === 'divergencia') return linhas.filter((l) => l.statusTipo === 'divergencia')
    if (filtroStatus === 'pendente') return linhas.filter((l) => l.statusTipo === 'pendente')
    return linhas
  }, [linhas, filtroStatus])

  // Totais consolidados do período selecionado
  const resumoPeriodo = useMemo(() => {
    let faturamentoTotal = 0
    let faturamentoMazza = 0
    let faturamentoLoja = 0
    let totalDinheiro = 0
    let totalCartao = 0
    let totalPix = 0
    let totalIfood = 0
    let totalMoedas = 0
    let totalEnvelope = 0
    let totalCaixinha = 0
    let totalDivergencias = 0

    linhasFiltradas.forEach((l) => {
      faturamentoTotal += l.totalDia
      faturamentoMazza += l.totalMazza
      faturamentoLoja += l.totalLoja
      totalDinheiro += l.totalDinheiro
      totalCartao += l.totalCartao
      totalPix += l.totalPix
      totalIfood += l.totalIfood
      totalMoedas += l.totalMoedas
      totalEnvelope += l.envelopeEsperado
      totalCaixinha += l.sangriaCaixinha
      if (Math.abs(l.sobraFaltaReal) > 1.0) totalDivergencias++
    })

    return {
      faturamentoTotal: Math.round(faturamentoTotal * 100) / 100,
      faturamentoMazza: Math.round(faturamentoMazza * 100) / 100,
      faturamentoLoja: Math.round(faturamentoLoja * 100) / 100,
      totalDinheiro: Math.round(totalDinheiro * 100) / 100,
      totalCartao: Math.round(totalCartao * 100) / 100,
      totalPix: Math.round(totalPix * 100) / 100,
      totalIfood: Math.round(totalIfood * 100) / 100,
      totalMoedas: Math.round(totalMoedas * 100) / 100,
      totalEnvelope: Math.round(totalEnvelope * 100) / 100,
      totalCaixinha: Math.round(totalCaixinha * 100) / 100,
      totalDivergencias,
    }
  }, [linhasFiltradas])

  // Lançar Sobra/Falta manual auditável
  const handleSalvarSobraFalta = async () => {
    if (!linhaSelecionada) return
    const rawVal = sobraFaltaValor.trim()
    const parsedVal = rawVal ? parseFloat(rawVal.replace(',', '.')) : 0
    const valorNum = isNaN(parsedVal) ? 0 : Math.abs(parsedVal)

    if (sobraFaltaTipo !== 'exata' && valorNum <= 0) {
      toast({
        title: 'Informe um valor válido',
        description:
          'Digite o valor da sobra ou falta apurada ou marque "Sem diferença (R$ 0,00)".',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvandoSobraFalta(true)
      const ajusteReal =
        sobraFaltaTipo === 'exata' ? 0 : sobraFaltaTipo === 'sobra' ? valorNum : -valorNum
      const novoStatus = Math.abs(ajusteReal) > 0 ? 'Divergência' : 'Conciliado'

      const descricaoAjuste =
        ajusteReal === 0
          ? 'Conferido sem diferença (R$ 0,00)'
          : `${sobraFaltaTipo.toUpperCase()} de R$ ${valorNum.toFixed(2)}`

      // Atualiza no fechamento
      await pb.collection('fechamentos').update(linhaSelecionada.id, {
        sobra_falta: ajusteReal,
        observacoes: `${linhaSelecionada.statusTexto} | Ajuste Financeiro: ${descricaoAjuste} - Motivo: ${sobraFaltaMotivo || 'Conferência de caixa/envelope'}`,
        status: novoStatus,
      })

      // Se houver diferença, abre ocorrência para histórico auditável
      if (Math.abs(ajusteReal) > 0) {
        await pb.collection('ocorrencias').create({
          loja_id: linhaSelecionada.lojaId,
          tipo: sobraFaltaTipo === 'sobra' ? 'Sobra de caixa' : 'Falta de caixa',
          categoria: 'Caixa',
          prioridade: valorNum > 50 ? 'Alta' : 'Média',
          origem: 'Manual',
          valor: valorNum,
          descricao: `Lançamento manual de ${sobraFaltaTipo} de R$ ${valorNum.toFixed(2)} no fechamento do dia ${linhaSelecionada.data} pelo financeiro. Motivo: ${sobraFaltaMotivo || 'Conferência de envelope/caixa'}`,
          status: 'Aberta',
          fechamento_id: linhaSelecionada.id,
          responsavel_id: user?.id,
        })
      }

      toast({
        title: 'Lançamento registrado!',
        description:
          ajusteReal === 0
            ? 'Fechamento concilado sem divergência (status: Conciliado).'
            : `${sobraFaltaTipo === 'sobra' ? 'Sobra' : 'Falta'} de R$ ${valorNum.toFixed(2)} registrada (status: Divergência).`,
      })

      setModalSobraFaltaAberto(false)
      setSobraFaltaValor('')
      setSobraFaltaMotivo('')
      carregarDadosAuditoria()
    } catch (e: any) {
      toast({
        title: 'Erro ao registrar',
        description: e.message || 'Falha ao salvar a sobra/falta.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoSobraFalta(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-600" />
            Auditoria e Conciliação de Fechamentos
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Módulo Financeiro por Operação • Conferência dia a dia com fonte única Master Retail
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={carregarDadosAuditoria}
            variant="outline"
            size="sm"
            disabled={loading}
            className="text-xs h-8 text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Seletor de Operação (Cacau Show ativa, outras em implantação linear) */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-700 uppercase tracking-wider text-[11px]">
            Operação de Fechamento:
          </span>
          <span className="text-[11px] text-slate-500">
            Cada operação possui seu software de PDV e retaguarda específico
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {operacoes.map((op) => {
            const isSelected = operacaoSelecionada === op.codigo
            const isAtivo = op.codigo === 'cacau_show' || op.status_implantacao === 'ativo'

            return (
              <button
                key={op.codigo}
                onClick={() => {
                  if (isAtivo) setOperacaoSelecionada(op.codigo)
                  else {
                    toast({
                      title: `${op.nome} (Em Implantação)`,
                      description:
                        'Esta operação será disponibilizada nas próximas etapas do projeto, conforme planejamento aprovado.',
                    })
                  }
                }}
                className={`px-3 py-1.5 rounded text-xs font-medium text-left transition-colors border ${
                  isSelected
                    ? 'bg-amber-600 border-amber-600 text-white'
                    : isAtivo
                      ? 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                      : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <span>{op.nome}</span>
                {!isAtivo && (
                  <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                    (em implantação)
                  </span>
                )}
                {isSelected && (
                  <span className="block text-[10px] text-amber-100 font-normal">
                    {op.software_pdv} • {op.software_retaguarda}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Mensagem caso selecione uma operação em implantação */}
      {operacaoSelecionada !== 'cacau_show' && (
        <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-lg space-y-3">
          <Layers className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-sm font-semibold text-slate-800">Operação em Implantação</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Nesta entrega inicial o modelo Cacau Show foi priorizado e finalizado integralmente. O
            suporte às operações Havaianas, Pingo Doce e Under Down será liberado em seguida.
          </p>
          <Button
            size="sm"
            onClick={() => setOperacaoSelecionada('cacau_show')}
            className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
          >
            Retornar para Cacau Show
          </Button>
        </div>
      )}

      {/* Seção Operação Cacau Show Ativa */}
      {operacaoSelecionada === 'cacau_show' && (
        <>
          {/* Barra de Filtros */}
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-slate-600 font-medium">Loja Cacau Show</label>
                <select
                  value={lojaFiltro}
                  onChange={(e) => setLojaFiltro(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-slate-200 bg-white text-xs"
                >
                  <option value="todas">Todas as Lojas Cacau</option>
                  {lojas.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.codigo} — {l.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-slate-600 font-medium">Data Início</label>
                <Input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-600 font-medium">Data Fim</label>
                <Input
                  type="date"
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-600 font-medium">Status da Conciliação</label>
                <select
                  value={filtroStatus}
                  onChange={(e) => setFiltroStatus(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-slate-200 bg-white text-xs"
                >
                  <option value="todos">Todos</option>
                  <option value="conciliado">Apenas Conciliados</option>
                  <option value="divergencia">Com Divergência</option>
                  <option value="pendente">Pendentes</option>
                </select>
              </div>
            </CardContent>
          </Card>

          {/* Cards de Resumo Linear */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-0.5">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                Faturamento Total
              </span>
              <span className="text-sm font-bold text-slate-900 block font-mono">
                {formatBRL(resumoPeriodo.faturamentoTotal)}
              </span>
              <span className="text-[10px] text-slate-500">
                Loja: {formatBRL(resumoPeriodo.faturamentoLoja)}
              </span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-0.5">
              <span className="text-[10px] text-amber-700 uppercase tracking-wider block font-semibold">
                Canal Mazza (Revenda)
              </span>
              <span className="text-sm font-bold text-amber-900 block font-mono">
                {formatBRL(resumoPeriodo.faturamentoMazza)}
              </span>
              <span className="text-[10px] text-emerald-600">Soma na meta da loja</span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-0.5">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                Dinheiro / Envelopes
              </span>
              <span className="text-sm font-bold text-slate-900 block font-mono">
                {formatBRL(resumoPeriodo.totalDinheiro)}
              </span>
              <span className="text-[10px] text-slate-500">
                Env. esperados: {formatBRL(resumoPeriodo.totalEnvelope)}
              </span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-0.5">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                Cartões / TEF / POS
              </span>
              <span className="text-sm font-bold text-slate-900 block font-mono">
                {formatBRL(resumoPeriodo.totalCartao)}
              </span>
              <span className="text-[10px] text-slate-500">Conciliação Cielo / Master</span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-0.5">
              <span className="text-[10px] text-slate-500 uppercase tracking-wider block">
                iFood / PIX
              </span>
              <span className="text-sm font-bold text-slate-900 block font-mono">
                {formatBRL(resumoPeriodo.totalIfood + resumoPeriodo.totalPix)}
              </span>
              <span className="text-[10px] text-slate-500">
                iFood: {formatBRL(resumoPeriodo.totalIfood)} • PIX:{' '}
                {formatBRL(resumoPeriodo.totalPix)}
              </span>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-0.5">
              <span className="text-[10px] text-blue-700 uppercase tracking-wider block font-semibold">
                Moedas Estrangeiras
              </span>
              <span className="text-sm font-bold text-blue-900 block font-mono">
                {formatBRL(resumoPeriodo.totalMoedas)}
              </span>
              <span className="text-[10px] text-blue-600">Entrada semanal caixinha</span>
            </div>
          </div>

          {/* Tabela de Fechamentos Loja x Dia */}
          <Card className="border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100/90 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="p-3 font-semibold">Data</th>
                    <th className="p-3 font-semibold">Loja</th>
                    <th className="p-3 font-semibold text-right">Fat. Total</th>
                    <th className="p-3 font-semibold text-right">Mazza (Rev.)</th>
                    <th className="p-3 font-semibold text-right">Dinheiro</th>
                    <th className="p-3 font-semibold text-right">Envelope</th>
                    <th className="p-3 font-semibold text-right">Cartões</th>
                    <th className="p-3 font-semibold text-right">iFood/PIX</th>
                    <th className="p-3 font-semibold text-right">Moedas</th>
                    <th className="p-3 font-semibold text-center">Meta Dia</th>
                    <th className="p-3 font-semibold text-center">Temp (°C)</th>
                    <th className="p-3 font-semibold text-left">Situação Conciliação</th>
                    <th className="p-3 font-semibold text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={13} className="p-8 text-center text-slate-400">
                        Carregando fechamentos e conciliação...
                      </td>
                    </tr>
                  ) : linhasFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="p-8 text-center text-slate-500">
                        Nenhum fechamento encontrado para o período e filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    linhasFiltradas.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="p-3 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {l.data}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{l.lojaCodigo}</span>
                          <span className="text-[10px] text-slate-500 block truncate max-w-[120px]">
                            {l.lojaNome}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatBRL(l.totalDia)}
                        </td>
                        <td className="p-3 text-right font-mono text-amber-900 whitespace-nowrap">
                          {l.totalMazza > 0 ? formatBRL(l.totalMazza) : '—'}
                        </td>
                        <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatBRL(l.totalDinheiro)}
                        </td>
                        <td className="p-3 text-right font-mono whitespace-nowrap">
                          <span className="text-slate-900">{formatBRL(l.envelopeEsperado)}</span>
                          {l.envelopeRecolhido > 0 && (
                            <span className="text-[10px] text-slate-500 block">
                              Rec: {formatBRL(l.envelopeRecolhido)}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatBRL(l.totalCartao)}
                        </td>
                        <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatBRL(l.totalIfood + l.totalPix)}
                        </td>
                        <td className="p-3 text-right font-mono text-blue-800 whitespace-nowrap">
                          {l.totalMoedas > 0 ? formatBRL(l.totalMoedas) : '—'}
                        </td>
                        {/* Meta do Dia */}
                        <td className="p-3 text-center whitespace-nowrap">
                          {l.metaDiaEsperada > 0 ? (
                            <div className="font-mono text-[11px]">
                              <span
                                className={
                                  l.metaAtingimentoPct >= 100
                                    ? 'text-emerald-700 font-bold'
                                    : 'text-amber-700'
                                }
                              >
                                {l.metaAtingimentoPct}%
                              </span>
                              <span className="text-[10px] text-slate-400 block">
                                {formatBRL(l.metaDiaEsperada)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {/* Temperaturas da Loja */}
                        <td className="p-3 text-center text-[11px] whitespace-nowrap">
                          {l.temperaturaLoja > 0 ? (
                            <span>
                              {l.temperaturaLoja}° / {l.temperaturaEstoque}°
                            </span>
                          ) : (
                            <span className="text-slate-400">Não inf.</span>
                          )}
                        </td>
                        {/* Status da Conciliação em TEXTO LINEAR */}
                        <td className="p-3 whitespace-nowrap">
                          <div className="text-[11px]">
                            <span
                              className={`font-medium ${
                                l.statusTipo === 'conciliado'
                                  ? 'text-emerald-700'
                                  : l.statusTipo === 'divergencia'
                                    ? 'text-rose-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {l.statusTexto}
                            </span>
                            {l.temOcorrenciaAberta && (
                              <span className="text-[10px] text-amber-700 block">
                                • Ocorrência aberta
                              </span>
                            )}
                          </div>
                        </td>
                        {/* Ações */}
                        <td className="p-3 text-center whitespace-nowrap space-x-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] text-slate-700 hover:bg-slate-200"
                            onClick={() => {
                              setLinhaSelecionada(l)
                              setModalDetalheAberto(true)
                            }}
                          >
                            Auditar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] text-amber-700 hover:bg-amber-100"
                            onClick={() => {
                              setLinhaSelecionada(l)
                              if (l.sobraFaltaReal === 0) {
                                setSobraFaltaTipo('exata')
                                setSobraFaltaValor('0')
                              } else {
                                setSobraFaltaTipo(l.sobraFaltaReal > 0 ? 'sobra' : 'falta')
                                setSobraFaltaValor(String(Math.abs(l.sobraFaltaReal)))
                              }
                              setModalSobraFaltaAberto(true)
                            }}
                          >
                            Sobra/Falta
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Modal de Auditoria Completa do Dia */}
      <Dialog open={modalDetalheAberto} onOpenChange={setModalDetalheAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center justify-between">
              <span>
                Auditoria do Fechamento: {linhaSelecionada?.lojaCodigo} — {linhaSelecionada?.data}
              </span>
              <span className="text-xs font-normal text-slate-500 font-mono">
                {linhaSelecionada?.statusTexto}
              </span>
            </DialogTitle>
          </DialogHeader>

          {linhaSelecionada && (
            <div className="space-y-4 pt-2">
              {/* Informações da Loja */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <span className="text-slate-500 text-[10px] block">Responsável</span>
                  <span className="font-semibold text-slate-800">
                    {linhaSelecionada.responsavelNome}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Temp. Loja / Estoque</span>
                  <span className="font-semibold text-slate-800">
                    {linhaSelecionada.temperaturaLoja}°C / {linhaSelecionada.temperaturaEstoque}°C
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Fundo Caixa Esperado</span>
                  <span className="font-semibold text-slate-800 font-mono">
                    {formatBRL(linhaSelecionada.fundoEsperado)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Sangria para Caixinha</span>
                  <span className="font-semibold text-emerald-700 font-mono">
                    {formatBRL(linhaSelecionada.sangriaCaixinha)}
                  </span>
                </div>
              </div>

              {/* Faturamento e Composição */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-100 p-2 font-semibold text-slate-700 text-xs">
                  Composição do Faturamento Diário (Master Retail + Mazza)
                </div>
                <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="space-y-0.5">
                    <span className="text-slate-500 text-[11px] block">Vendas PDV (Loja)</span>
                    <span className="font-bold text-slate-900 font-mono">
                      {formatBRL(linhaSelecionada.totalLoja)}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-amber-800 text-[11px] block font-medium">
                      Vendas Mazza (Revendedores)
                    </span>
                    <span className="font-bold text-amber-900 font-mono">
                      {formatBRL(linhaSelecionada.totalMazza)}
                    </span>
                    <span className="text-[10px] text-emerald-600 block">Soma para Meta</span>
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-slate-500 text-[11px] block">
                      Faturamento Geral Total
                    </span>
                    <span className="font-bold text-slate-900 font-mono text-sm">
                      {formatBRL(linhaSelecionada.totalDia)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Conciliações por Modalidade */}
              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 text-xs">Cruzamento das Modalidades:</h3>

                <div className="space-y-2">
                  {/* Dinheiro / Envelope / Banco */}
                  <div className="p-2.5 border border-slate-200 rounded bg-white space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">1. Dinheiro & Envelopes</span>
                      <span className="text-slate-500 text-[11px]">
                        Fórmula: Dinheiro Contado − Fundo Fixo = Envelope Lacrado
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Dinheiro apurado no PDV:{' '}
                      <strong>{formatBRL(linhaSelecionada.totalDinheiro)}</strong> | Envelope
                      esperado: <strong>{formatBRL(linhaSelecionada.envelopeEsperado)}</strong> |
                      Envelope conferido:{' '}
                      <strong>{formatBRL(linhaSelecionada.envelopeRecolhido)}</strong> | Depósito
                      bancário extrato:{' '}
                      <strong>{formatBRL(linhaSelecionada.depositoBancarioExtrato)}</strong>
                    </p>
                  </div>

                  {/* Cartões / Adquirentes */}
                  <div className="p-2.5 border border-slate-200 rounded bg-white space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        2. Cartões (TEF / SITEF / POS)
                      </span>
                      <span className="text-slate-500 text-[11px]">Conferência Cielo / Master</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Relatório Fechamento:{' '}
                      <strong>{formatBRL(linhaSelecionada.totalCartao)}</strong> | Extrato
                      operadoras: <strong>{formatBRL(linhaSelecionada.cartaoPrevistoAdq)}</strong>
                    </p>
                  </div>

                  {/* Moedas Estrangeiras */}
                  <div className="p-2.5 border border-slate-200 rounded bg-white space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-blue-900">3. Moedas Estrangeiras</span>
                      <span className="text-blue-700 text-[11px]">
                        Não vai em envelope • Entrada semanal no caixinha
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Total de moedas no dia:{' '}
                      <strong>{formatBRL(linhaSelecionada.totalMoedas)}</strong>. Deve acumular
                      semanalmente e bater com o movimento de entrada da caixinha da loja.
                    </p>
                  </div>
                </div>
              </div>

              {/* Detalhes brutos do Master Retail se disponíveis */}
              {linhaSelecionada.detalhesConciliacao?.recebimentos && (
                <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50 space-y-2">
                  <span className="font-semibold text-slate-700 text-[11px] block">
                    Recebimentos Apurados no Relatório Master Retail:
                  </span>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {linhaSelecionada.detalhesConciliacao.recebimentos.map(
                      (r: any, idx: number) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-[11px] bg-white p-1.5 rounded border border-slate-100"
                        >
                          <span className="font-medium text-slate-800">{r.meioNome}</span>
                          <div className="space-x-3 font-mono text-[10px]">
                            <span>Bruto: {formatBRL(r.valorBruto || r.valor)}</span>
                            <span>Depósito: {formatBRL(r.deposito)}</span>
                            <span>Sangria: {formatBRL(r.sangria)}</span>
                            <span className="font-semibold text-slate-900">
                              Real: {formatBRL(r.real)}
                            </span>
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalDetalheAberto(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Lançamento de Sobra/Falta */}
      <Dialog open={modalSobraFaltaAberto} onOpenChange={setModalSobraFaltaAberto}>
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Lançamento de Sobra / Falta Auditável
            </DialogTitle>
          </DialogHeader>

          {linhaSelecionada && (
            <div className="space-y-4 pt-2">
              <p className="text-slate-600">
                Loja: <strong>{linhaSelecionada.lojaCodigo}</strong> • Data:{' '}
                <strong>{linhaSelecionada.data}</strong>
              </p>

              <div className="space-y-2">
                <label className="font-semibold text-slate-700 block">Tipo de Apuração</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSobraFaltaTipo('falta')}
                    className={`py-2 text-center rounded border font-semibold ${
                      sobraFaltaTipo === 'falta'
                        ? 'border-rose-600 bg-rose-50 text-rose-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Falta de Caixa
                  </button>
                  <button
                    type="button"
                    onClick={() => setSobraFaltaTipo('sobra')}
                    className={`py-2 text-center rounded border font-semibold ${
                      sobraFaltaTipo === 'sobra'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Sobra de Caixa
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSobraFaltaTipo('exata')
                      setSobraFaltaValor('0')
                    }}
                    className={`py-2 text-center rounded border font-semibold ${
                      sobraFaltaTipo === 'exata'
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Sem Diferença (R$ 0,00)
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">Valor (R$)</label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={sobraFaltaValor}
                  onChange={(e) => setSobraFaltaValor(e.target.value)}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Motivo / Justificativa Auditável
                </label>
                <textarea
                  rows={3}
                  placeholder="Ex: Diferença na contagem do envelope físico no escritório..."
                  value={sobraFaltaMotivo}
                  onChange={(e) => setSobraFaltaMotivo(e.target.value)}
                  className="w-full text-xs p-2 rounded border border-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500 bg-white"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalSobraFaltaAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={salvandoSobraFalta}
              onClick={handleSalvarSobraFalta}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs"
            >
              {salvandoSobraFalta ? 'Salvando...' : 'Confirmar Lançamento'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AuditoriaFechamentoCacau
