import React, { useEffect, useState, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import type {
  Fechamento,
  Loja,
  Envelope,
  MovimentacaoBancaria,
  TransacaoAdquirente,
  Recebivel,
} from '@/types'
import { RefreshCw, Filter, AlertTriangle, CheckCircle2, ChevronRight, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { Link } from 'react-router-dom'

interface ItemConciliacaoDiaria {
  id: string
  lojaId: string
  lojaNome: string
  lojaCodigo: string
  data: string
  fechamentoId?: string
  fechamentoStatus?: string
  // Dinheiro
  fechamentoDinheiro: number
  envelopeRecolhido: number
  depositoExtrato: number
  diferencaDinheiro: number
  statusDinheiro: string
  // Cartão
  fechamentoCartao: number
  cartaoLiquidadoPrevisto: number
  creditoExtrato: number
  diferencaCartao: number
  statusCartao: string
  // Status Geral
  statusGeral: string
  temOcorrenciaAberta: boolean
}

export const ConciliacaoDiaria: React.FC = () => {
  const { lojaAtiva, canAccessAllStores, user, isAdmin } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lojas, setLojas] = useState<Loja[]>([])
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')
  const [dataInicio, setDataInicio] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().split('T')[0]
  })
  const [dataFim, setDataFim] = useState<string>(() => {
    return new Date().toISOString().split('T')[0]
  })
  const [filtroStatus, setFiltroStatus] = useState<string>('todos')

  const [fechamentos, setFechamentos] = useState<Fechamento[]>([])
  const [itensFechamento, setItensFechamento] = useState<any[]>([])
  const [meiosPagamento, setMeiosPagamento] = useState<any[]>([])
  const [envelopes, setEnvelopes] = useState<Envelope[]>([])
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoBancaria[]>([])
  const [transacoesAdquirente, setTransacoesAdquirente] = useState<TransacaoAdquirente[]>([])
  const [recebiveis, setRecebiveis] = useState<Recebivel[]>([])
  const [ocorrencias, setOcorrencias] = useState<any[]>([])

  const [processandoAcao, setProcessandoAcao] = useState(false)

  // Gerente de Loja só vê a sua loja; Administrador / Financeiro veem todas
  const perfilStr = (user?.perfil || '').toLowerCase()
  const isGerente = perfilStr.includes('gerente')
  const canSeeAll =
    canAccessAllStores || isAdmin || perfilStr.includes('financeiro') || perfilStr.includes('admin')

  const carregarDados = async () => {
    try {
      setLoading(true)

      // 1. Carregar Lojas
      const resLojas = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
      setLojas(resLojas)

      // 2. Carregar Meios de Pagamento
      const resMeios = await pb.collection('meios_pagamento').getFullList({ sort: 'nome' })
      setMeiosPagamento(resMeios)

      // 3. Montar filtro de loja
      let lojaQuery = ''
      if (!canSeeAll && lojaAtiva) {
        lojaQuery = `loja_id = '${lojaAtiva.id}'`
      } else if (lojaFiltro !== 'todas') {
        lojaQuery = `loja_id = '${lojaFiltro}'`
      }

      // 4. Carregar Fechamentos no intervalo
      let filterFech = `data >= '${dataInicio}' && data <= '${dataFim}'`
      if (lojaQuery) {
        filterFech += ` && ${lojaQuery}`
      }

      const resFech = await pb.collection('fechamentos').getFullList<Fechamento>({
        filter: filterFech,
        expand: 'loja_id',
        sort: '-data',
      })
      setFechamentos(resFech)

      // Se houver fechamentos, carregar itens de fechamento
      if (resFech.length > 0) {
        const fechIds = resFech.map((f) => f.id)
        // carregar em lotes ou filtro
        const chunkFilter = fechIds
          .slice(0, 100)
          .map((id) => `fechamento_id = '${id}'`)
          .join(' || ')
        const resItens = await pb.collection('fechamento_itens').getFullList({
          filter: chunkFilter,
        })
        setItensFechamento(resItens)
      } else {
        setItensFechamento([])
      }

      // 5. Carregar Envelopes no período
      let filterEnv = `data >= '${dataInicio}' && data <= '${dataFim}'`
      if (lojaQuery) {
        filterEnv += ` && ${lojaQuery}`
      }
      const resEnv = await pb.collection('envelopes').getFullList<Envelope>({
        filter: filterEnv,
      })
      setEnvelopes(resEnv)

      // 6. Carregar Movimentações Bancárias no período (com margem de dias para d_plus)
      const resMov = await pb
        .collection('movimentacoes_bancarias')
        .getFullList<MovimentacaoBancaria>({
          sort: '-data',
        })
      setMovimentacoes(resMov)

      // 7. Carregar Transações Adquirente e Recebíveis
      const resTrans = await pb
        .collection('transacoes_adquirente')
        .getFullList<TransacaoAdquirente>({
          filter: lojaQuery || undefined,
          sort: '-data_transacao',
        })
      setTransacoesAdquirente(resTrans)

      const resRec = await pb.collection('recebiveis').getFullList<Recebivel>({
        sort: '-data_prevista',
      })
      setRecebiveis(resRec)

      // 8. Carregar Ocorrências já abertas
      const resOc = await pb.collection('ocorrencias').getFullList({
        filter: `status != 'Resolvida'`,
      })
      setOcorrencias(resOc)
    } catch (err) {
      console.error('Erro ao carregar dados de conciliação diária:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível buscar as informações para conciliação diária.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregarDados()
  }, [lojaAtiva, lojaFiltro, dataInicio, dataFim])

  // Processa as linhas agregadas loja × dia
  const linhasConciliadas = useMemo(() => {
    const mapa = new Map<string, ItemConciliacaoDiaria>()

    // Dicionário de meios
    const meiosMap = new Map<string, any>()
    meiosPagamento.forEach((m) => meiosMap.set(m.id, m))

    // Dicionário de itens agrupados por fechamento_id
    const itensPorFech = new Map<string, any[]>()
    itensFechamento.forEach((it) => {
      const arr = itensPorFech.get(it.fechamento_id) || []
      arr.push(it)
      itensPorFech.set(it.fechamento_id, arr)
    })

    // Dicionário de lojas
    const lojasMap = new Map<string, Loja>()
    lojas.forEach((l) => lojasMap.set(l.id, l))

    // 1. Inicializa pelas datas dos fechamentos
    fechamentos.forEach((fech) => {
      const dStr = fech.data.split('T')[0]
      const lId = fech.loja_id
      const chave = `${lId}_${dStr}`
      const lojaObj = lojasMap.get(lId)

      // Separação dos valores do fechamento: Dinheiro vs Cartões
      const itensDoFech = itensPorFech.get(fech.id) || []
      let vlrDinheiro = 0
      let vlrCartao = 0

      itensDoFech.forEach((it) => {
        const meio = meiosMap.get(it.meio_pagamento_id)
        const categoria = meio?.categoria || ''
        const nome = (meio?.nome || '').toLowerCase()
        const val = Number(it.valor) || 0

        if (categoria === 'Dinheiro' || nome.includes('dinheiro')) {
          vlrDinheiro += val
        } else if (
          categoria === 'Crédito' ||
          categoria === 'Débito' ||
          nome.includes('cred') ||
          nome.includes('deb') ||
          nome.includes('visa') ||
          nome.includes('master') ||
          nome.includes('elo') ||
          nome.includes('cielo') ||
          nome.includes('rede')
        ) {
          vlrCartao += val
        }
      })

      mapa.set(chave, {
        id: chave,
        lojaId: lId,
        lojaNome: lojaObj?.nome || fech.expand?.loja_id?.nome || 'Loja',
        lojaCodigo: lojaObj?.codigo || fech.expand?.loja_id?.codigo || '-',
        data: dStr,
        fechamentoId: fech.id,
        fechamentoStatus: fech.status,
        fechamentoDinheiro: Math.round(vlrDinheiro * 100) / 100,
        envelopeRecolhido: 0,
        depositoExtrato: 0,
        diferencaDinheiro: 0,
        statusDinheiro: 'Pendente',
        fechamentoCartao: Math.round(vlrCartao * 100) / 100,
        cartaoLiquidadoPrevisto: 0,
        creditoExtrato: 0,
        diferencaCartao: 0,
        statusCartao: 'Pendente',
        statusGeral: 'Pendente',
        temOcorrenciaAberta: false,
      })
    })

    // 2. Cruzar Envelopes recolhidos
    envelopes.forEach((env) => {
      const dStr = env.data.split('T')[0]
      const chave = `${env.loja_id}_${dStr}`
      const item = mapa.get(chave)
      if (item) {
        item.envelopeRecolhido += env.valor || 0
      }
    })

    // 3. Cruzar Extrato Bancário respeitando d_plus_deposito da loja
    // Para cada loja e data, a data esperada do depósito no extrato é data + d_plus_deposito
    mapa.forEach((item) => {
      const lojaObj = lojasMap.get(item.lojaId)
      const dPlus = lojaObj?.d_plus_deposito || 0

      // Calcula a data esperada do depósito no extrato
      const dEsperada = new Date(`${item.data}T12:00:00Z`)
      dEsperada.setDate(dEsperada.getDate() + dPlus)
      const dEsperadaIso = dEsperada.toISOString().split('T')[0]

      // Busca movimentações bancárias de crédito nesta data (ou intervalo próximo)
      // com descrição compatível com depósito / dinheiro
      const movsBancoDia = movimentacoes.filter((m) => {
        const mData = m.data.split('T')[0]
        const isCredito = m.tipo === 'Credito'
        const hist = (m.historico || '').toLowerCase()
        const isDep =
          hist.includes('dep') ||
          hist.includes('dinheiro') ||
          hist.includes('envelope') ||
          hist.includes('especie')
        return mData === dEsperadaIso && isCredito && isDep
      })

      const somaDepExtrato = movsBancoDia.reduce((acc, m) => acc + (m.valor || 0), 0)
      item.depositoExtrato = Math.round(somaDepExtrato * 100) / 100

      // Cálculos da coluna DINHEIRO
      // Se há extrato bancário disponível na data esperada
      const temExtratoBanco = movimentacoes.some((m) => m.data.split('T')[0] === dEsperadaIso)

      if (!temExtratoBanco && item.fechamentoDinheiro > 0) {
        item.statusDinheiro = 'Pendente — sem extrato do dia'
        item.diferencaDinheiro = 0
      } else {
        // Tolerância de R$ 1,00
        // Compara: Dinheiro do Fechamento × Envelope Recolhido × Depósito Extrato
        const diffEnvelope = Math.abs(item.fechamentoDinheiro - item.envelopeRecolhido)
        const diffExtrato = Math.abs(item.fechamentoDinheiro - item.depositoExtrato)
        const maiorDif = Math.max(diffEnvelope, diffExtrato)

        item.diferencaDinheiro =
          Math.round(
            (item.depositoExtrato > 0
              ? item.depositoExtrato - item.fechamentoDinheiro
              : item.envelopeRecolhido - item.fechamentoDinheiro) * 100,
          ) / 100

        if (
          item.fechamentoDinheiro === 0 &&
          item.envelopeRecolhido === 0 &&
          item.depositoExtrato === 0
        ) {
          item.statusDinheiro = 'Conciliado'
        } else if (maiorDif <= 1.0) {
          item.statusDinheiro = 'Conciliado'
        } else {
          item.statusDinheiro = `Divergência de R$ ${Math.abs(item.diferencaDinheiro).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
        }
      }

      // 4. Cruzar CARTÃO: Fechamento × Liquidação Prevista (transacoes_adquirente/recebiveis) × Crédito Extrato
      // Transações da loja no dia
      const transDoDia = transacoesAdquirente.filter((t) => {
        const tData = t.data_transacao.split('T')[0]
        return t.loja_id === item.lojaId && tData === item.data
      })
      const somaTransBruta = transDoDia.reduce((acc, t) => acc + (t.valor_bruto || 0), 0)
      const somaTransLiq = transDoDia.reduce(
        (acc, t) => acc + (t.valor_liquido || t.valor_bruto || 0),
        0,
      )
      item.cartaoLiquidadoPrevisto =
        Math.round((somaTransLiq > 0 ? somaTransLiq : somaTransBruta) * 100) / 100

      // Créditos no extrato de adquirentes (Cielo, Rede, Stone, PagSeguro, Cartão)
      const movsCartao = movimentacoes.filter((m) => {
        const mData = m.data.split('T')[0]
        const hist = (m.historico || '').toLowerCase()
        const isCartao =
          hist.includes('cielo') ||
          hist.includes('rede') ||
          hist.includes('stone') ||
          hist.includes('cart')
        return mData === item.data && m.tipo === 'Credito' && isCartao
      })
      item.creditoExtrato =
        Math.round(movsCartao.reduce((acc, m) => acc + (m.valor || 0), 0) * 100) / 100

      const temTransOuRec = transDoDia.length > 0 || item.creditoExtrato > 0
      if (!temTransOuRec && item.fechamentoCartao > 0) {
        item.statusCartao = 'Pendente — sem extrato do dia'
        item.diferencaCartao = 0
      } else {
        const difCartao =
          Math.round((item.cartaoLiquidadoPrevisto - item.fechamentoCartao) * 100) / 100
        item.diferencaCartao = difCartao
        if (item.fechamentoCartao === 0 && item.cartaoLiquidadoPrevisto === 0) {
          item.statusCartao = 'Conciliado'
        } else if (Math.abs(difCartao) <= 1.0) {
          item.statusCartao = 'Conciliado'
        } else {
          item.statusCartao = `Divergência de R$ ${Math.abs(difCartao).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
        }
      }

      // Status Geral
      if (
        item.statusDinheiro.startsWith('Divergência') ||
        item.statusCartao.startsWith('Divergência')
      ) {
        const vlrDif = Math.max(Math.abs(item.diferencaDinheiro), Math.abs(item.diferencaCartao))
        item.statusGeral = `Divergência de R$ ${vlrDif.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      } else if (
        item.statusDinheiro.startsWith('Pendente') ||
        item.statusCartao.startsWith('Pendente')
      ) {
        item.statusGeral = 'Pendente — sem extrato do dia'
      } else {
        item.statusGeral = 'Conciliado'
      }

      // Checa se há ocorrência aberta
      item.temOcorrenciaAberta = ocorrencias.some((oc) => {
        return oc.loja_id === item.lojaId && (oc.descricao || '').includes(item.data)
      })
    })

    const lista = Array.from(mapa.values())
    lista.sort((a, b) => b.data.localeCompare(a.data))
    return lista
  }, [
    fechamentos,
    itensFechamento,
    meiosPagamento,
    envelopes,
    movimentacoes,
    transacoesAdquirente,
    recebiveis,
    ocorrencias,
    lojas,
  ])

  // Filtragem local por status
  const linhasFiltradas = useMemo(() => {
    if (filtroStatus === 'conciliado') {
      return linhasConciliadas.filter((l) => l.statusGeral === 'Conciliado')
    }
    if (filtroStatus === 'divergencia') {
      return linhasConciliadas.filter((l) => l.statusGeral.startsWith('Divergência'))
    }
    if (filtroStatus === 'pendente') {
      return linhasConciliadas.filter((l) => l.statusGeral.startsWith('Pendente'))
    }
    return linhasConciliadas
  }, [linhasConciliadas, filtroStatus])

  // Abre ocorrência automática para divergências acima de R$ 1,00
  const handleAbrirOcorrenciasAutomaticas = async () => {
    try {
      setProcessandoAcao(true)
      let abertas = 0

      for (const item of linhasConciliadas) {
        // Divergência em Dinheiro
        if (
          item.statusDinheiro.startsWith('Divergência') &&
          Math.abs(item.diferencaDinheiro) > 1.0 &&
          !item.temOcorrenciaAberta
        ) {
          try {
            await pb.collection('ocorrencias').create({
              loja_id: item.lojaId,
              tipo: 'Depósito/Envelope divergente',
              categoria: 'Conciliação',
              prioridade: 'Alta',
              origem: 'Automática',
              valor: Math.abs(item.diferencaDinheiro),
              descricao: `Conciliação Diária (${item.data}) - Divergência no Dinheiro: Fechamento R$ ${item.fechamentoDinheiro.toFixed(2)} vs Envelope R$ ${item.envelopeRecolhido.toFixed(2)} vs Extrato R$ ${item.depositoExtrato.toFixed(2)} (Dif: R$ ${Math.abs(item.diferencaDinheiro).toFixed(2)})`,
              status: 'Aberta',
              fechamento_id: item.fechamentoId || undefined,
            })
            abertas++
          } catch (e) {
            console.warn('Erro ao criar ocorrência de dinheiro:', e)
          }
        }

        // Divergência em Cartão
        if (
          item.statusCartao.startsWith('Divergência') &&
          Math.abs(item.diferencaCartao) > 1.0 &&
          !item.temOcorrenciaAberta
        ) {
          try {
            await pb.collection('ocorrencias').create({
              loja_id: item.lojaId,
              tipo: 'Divergência Cielo/Rede/Itaú',
              categoria: 'Adquirente',
              prioridade: 'Alta',
              origem: 'Automática',
              valor: Math.abs(item.diferencaCartao),
              descricao: `Conciliação Diária (${item.data}) - Divergência no Cartão: Fechamento R$ ${item.fechamentoCartao.toFixed(2)} vs Adquirente Previsto R$ ${item.cartaoLiquidadoPrevisto.toFixed(2)} (Dif: R$ ${Math.abs(item.diferencaCartao).toFixed(2)})`,
              status: 'Aberta',
              fechamento_id: item.fechamentoId || undefined,
            })
            abertas++
          } catch (e) {
            console.warn('Erro ao criar ocorrência de cartão:', e)
          }
        }
      }

      toast({
        title: abertas > 0 ? `${abertas} ocorrência(s) aberta(s)` : 'Nenhuma nova divergência',
        description:
          abertas > 0
            ? 'As divergências foram registradas no módulo Ocorrências.'
            : 'Todas as divergências já possuem ocorrência registrada ou estão dentro da tolerância.',
      })

      await carregarDados()
    } catch (err: any) {
      toast({
        title: 'Erro ao processar ocorrências',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setProcessandoAcao(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Topo / Título */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            Conciliação Diária
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cruzamento diário por loja: Dinheiro (Fechamento × Envelope × Extrato Bancário) e
            Cartões (Fechamento × Adquirente × Crédito no Extrato).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={carregarDados}
            variant="outline"
            size="sm"
            disabled={loading}
            className="text-xs h-8"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>

          <Button
            onClick={handleAbrirOcorrenciasAutomaticas}
            variant="default"
            size="sm"
            disabled={processandoAcao || loading}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8"
          >
            Gerar Ocorrências de Divergência
          </Button>
        </div>
      </div>

      {/* Barra de Filtros */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          {/* Loja */}
          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Loja</label>
            {canSeeAll ? (
              <select
                value={lojaFiltro}
                onChange={(e) => setLojaFiltro(e.target.value)}
                className="w-full h-8 px-2 rounded-md border border-slate-200 bg-white text-xs"
              >
                <option value="todas">Todas as Lojas</option>
                {lojas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} — {l.nome}
                  </option>
                ))}
              </select>
            ) : (
              <div className="h-8 px-2 flex items-center rounded-md border border-slate-200 bg-slate-50 text-slate-700">
                {lojaAtiva ? `${lojaAtiva.codigo} — ${lojaAtiva.nome}` : 'Sua Loja'}
              </div>
            )}
          </div>

          {/* Data Início */}
          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Início</label>
            <Input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>

          {/* Data Fim */}
          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Data Fim</label>
            <Input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              className="h-8 text-xs bg-white"
            />
          </div>

          {/* Situação */}
          <div className="space-y-1">
            <label className="text-slate-600 font-medium">Situação</label>
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              className="w-full h-8 px-2 rounded-md border border-slate-200 bg-white text-xs"
            >
              <option value="todos">Todos os Status</option>
              <option value="conciliado">Conciliado</option>
              <option value="divergencia">Com Divergência</option>
              <option value="pendente">Pendente — sem extrato</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Regra explicativa em texto linear */}
      <div className="p-3 bg-slate-100 rounded-lg text-slate-700 text-xs leading-relaxed space-y-1">
        <p className="font-semibold text-slate-900">
          Critérios de Conciliação Diária (Texto Linear sem Badges):
        </p>
        <p>
          • <strong>Dinheiro:</strong> Confronta o dinheiro apurado no fechamento com o envelope
          recolhido e com o crédito correspondente no extrato bancário, respeitando o prazo de
          depósito configurado na loja (d_plus_deposito).
        </p>
        <p>
          • <strong>Cartão:</strong> Confronta os recebimentos de cartões do fechamento com o valor
          líquido previsto das adquirentes e com os créditos no extrato.
        </p>
        <p>
          • <strong>Divergências:</strong> Variações superiores a R$ 1,00 geram ocorrências
          automáticas dos tipos "Depósito/Envelope divergente" e "Divergência Cielo/Rede/Itaú".
        </p>
      </div>

      {/* Grade Principal Loja × Dia */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="p-3 font-semibold">Data</th>
                <th className="p-3 font-semibold">Loja</th>
                <th className="p-3 font-semibold text-right">Fech. Dinheiro</th>
                <th className="p-3 font-semibold text-right">Envelope</th>
                <th className="p-3 font-semibold text-right">Extrato Banco</th>
                <th className="p-3 font-semibold text-left">Status Dinheiro</th>
                <th className="p-3 font-semibold text-right">Fech. Cartão</th>
                <th className="p-3 font-semibold text-right">Previsto Adq.</th>
                <th className="p-3 font-semibold text-left">Status Cartão</th>
                <th className="p-3 font-semibold text-left">Status Geral</th>
                <th className="p-3 font-semibold text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    Carregando conciliação diária...
                  </td>
                </tr>
              ) : linhasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    Nenhum registro encontrado no período selecionado.
                  </td>
                </tr>
              ) : (
                linhasFiltradas.map((linha) => {
                  return (
                    <tr key={linha.id} className="hover:bg-slate-50 transition-colors">
                      {/* Data */}
                      <td className="p-3 font-medium text-slate-900 whitespace-nowrap">
                        {linha.data}
                      </td>

                      {/* Loja */}
                      <td className="p-3 whitespace-nowrap text-slate-700">
                        <span className="font-semibold">{linha.lojaCodigo}</span> — {linha.lojaNome}
                      </td>

                      {/* Fechamento Dinheiro */}
                      <td className="p-3 text-right font-mono text-slate-900">
                        {formatBRL(linha.fechamentoDinheiro)}
                      </td>

                      {/* Envelope Recolhido */}
                      <td className="p-3 text-right font-mono text-slate-700">
                        {formatBRL(linha.envelopeRecolhido)}
                      </td>

                      {/* Depósito Extrato */}
                      <td className="p-3 text-right font-mono text-slate-700">
                        {formatBRL(linha.depositoExtrato)}
                      </td>

                      {/* Status Dinheiro em TEXTO LINEAR */}
                      <td className="p-3 whitespace-nowrap text-slate-800">
                        {linha.statusDinheiro === 'Conciliado' ? (
                          <span className="text-emerald-700 font-medium">Conciliado</span>
                        ) : linha.statusDinheiro.startsWith('Divergência') ? (
                          <span className="text-red-700 font-semibold">{linha.statusDinheiro}</span>
                        ) : (
                          <span className="text-slate-500 italic">{linha.statusDinheiro}</span>
                        )}
                      </td>

                      {/* Fechamento Cartão */}
                      <td className="p-3 text-right font-mono text-slate-900">
                        {formatBRL(linha.fechamentoCartao)}
                      </td>

                      {/* Previsto Adquirente */}
                      <td className="p-3 text-right font-mono text-slate-700">
                        {formatBRL(linha.cartaoLiquidadoPrevisto)}
                      </td>

                      {/* Status Cartão em TEXTO LINEAR */}
                      <td className="p-3 whitespace-nowrap text-slate-800">
                        {linha.statusCartao === 'Conciliado' ? (
                          <span className="text-emerald-700 font-medium">Conciliado</span>
                        ) : linha.statusCartao.startsWith('Divergência') ? (
                          <span className="text-red-700 font-semibold">{linha.statusCartao}</span>
                        ) : (
                          <span className="text-slate-500 italic">{linha.statusCartao}</span>
                        )}
                      </td>

                      {/* Status Geral em TEXTO LINEAR */}
                      <td className="p-3 whitespace-nowrap">
                        {linha.statusGeral === 'Conciliado' ? (
                          <span className="text-emerald-700 font-bold">Conciliado</span>
                        ) : linha.statusGeral.startsWith('Divergência') ? (
                          <span className="text-red-700 font-bold">{linha.statusGeral}</span>
                        ) : (
                          <span className="text-slate-500 italic">{linha.statusGeral}</span>
                        )}
                        {linha.temOcorrenciaAberta && (
                          <span className="block text-[10px] text-amber-700">
                            (ocorrência já aberta)
                          </span>
                        )}
                      </td>

                      {/* Ações */}
                      <td className="p-3 text-center whitespace-nowrap">
                        {linha.fechamentoId ? (
                          <Link to={`/fechamento/${linha.fechamentoId}`}>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-slate-600 hover:text-slate-900"
                              title="Ver Fechamento"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" /> Ver Fechamento
                            </Button>
                          </Link>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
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
    </div>
  )
}

export default ConciliacaoDiaria
