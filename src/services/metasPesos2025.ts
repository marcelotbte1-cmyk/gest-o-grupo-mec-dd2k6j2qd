import pb from '@/lib/pocketbase/client'
import type { MetaMensal } from '@/types'
import {
  encontrarDataEquivalente2025,
  diaFechadoPeloEquivalente2025,
} from '@/shared/metas-regra-definitiva'
import { mapearDatasEquivalentes2025 } from './metasDistribuicaoPesos2025'

/**
 * Pesos diários propostos a partir do realizado de 2025 (alinhamento posicional).
 *
 * Conceito: para cada data do mês vigente, localiza no MESMO mês de 2025 o dia
 * posicionalmente equivalente — a Nª ocorrência do mesmo dia da semana
 * (1ª segunda ↔ 1ª segunda, 2ª sexta ↔ 2ª sexta, independentemente do número do dia),
 * com EXCEÇÃO NATAL em dezembro (dias 18-31 mapeados por distância de 25/12, fonte
 * única mapearDatasEquivalentes2025). O peso base de cada dia é o
 * realizado_faturamento_dia desse dia de 2025.
 */

export interface DiaPesoProposto {
  /** Data do mês vigente: 'YYYY-MM-DD' */
  data: string
  /** Dia do mês (1..31) */
  dia: number
  /** Nome do dia da semana (Domingo..Sábado) */
  diaSemana: string
  /** Data equivalente em 2025 ('YYYY-MM-DD') ou null quando não existe equivalente posicional */
  dataEquivalente2025: string | null
  /** Venda (realizado) de 2025 do dia equivalente; 0 quando sem equivalente ou sem venda */
  venda2025: number
  /** Peso proposto do dia (venda 2025; média das ocorrências anteriores quando sem equivalente) */
  peso: number
  /** Como o peso foi derivado */
  origemPeso: 'posicional' | 'media_anteriores' | 'zero_sem_venda' | 'zero_fechado'
  /** Indica que o dia é fechado segundo as regras de operação (peso zero) */
  fechado: boolean
  motivoFechado?: string
  /** Meta de faturamento de 2025 do dia equivalente (regra 6: fechamento histórico) */
  meta2025?: number
  /** Realizado de tickets de 2025 do dia equivalente */
  tickets2025?: number
  /** Tickets propostos = tickets2025 × fator (arredondado para inteiro) ou rateio da meta de tickets */
  ticketsPropostos?: number
  /** TM proposta = meta_faturamento_proposta ÷ ticketsPropostos */
  tmProposta?: number
}

export interface ResultadoProposta2025 {
  lojaId: string
  competencia: string // 'YYYY-MM' do mês vigente
  /** Venda total de 2025 do mesmo mês (soma dos dias com dado diário) */
  total2025: number
  /** Meta mensal vigente da loja (da competência vigente) */
  metaMensal: number
  /** Meta de tickets mensal vigente da loja (da competência vigente) */
  metaTicketsMensal?: number
  /** Meta de TM mensal vigente da loja */
  metaTmMensal?: number
  /** FATOR = meta mensal vigente ÷ soma das vendas 2025 do mês (1.0 = sem crescimento) */
  fator: number
  /** true quando não houve dado diário de 2025 e os pesos atuais foram mantidos (fallback mensal) */
  semDadoDiario2025: boolean
  dias: DiaPesoProposto[]
}

const NOMES_DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const LOJAS_RUA = ['L02', 'L2', 'L07', 'L7', 'L08', 'L8', 'L09', 'L9', 'L11']

/**
 * Abertura dos dias usada na proposta de pesos — mesmo cálculo de abertura de
 * gerarDistribuicaoDiaria (metas.ts), agora sob a REGRA DEFINITIVA (fonte
 * única src/shared/metas-regra-definitiva.ts):
 *
 * O dia equivalente de 2025 MANDA: o dia de 2026 fica fechado APENAS quando o
 * equivalente de 2025 foi fechado de verdade (realizado = 0 E meta = 0 —
 * 'Dia sem movimento/fechado'). Se o equivalente de 2025 teve realizado > 0
 * OU meta > 0, o dia de 2026 abre e herda peso/meta — loja de Rua que abriu
 * domingo/feriado em 2025 (L02, L07, L08, L09) abre em 2026. SUBSTITUI a
 * tabela fixa 'Loja de Rua fecha domingo'.
 * Exceções: campanha tipo 'fechamento' (ponto_campanhas) fecha o dia;
 * L11 mantém regra própria (folga_semanal / média própria) e segue a regra
 * fixa; sem base 2025 para o mês, mantém a regra fixa por tipo de local.
 */
async function calcularAberturaDias(
  lojaId: string,
  ano: number,
  mes: number,
): Promise<Map<string, { aberto: boolean; motivo?: string }>> {
  const mapa = new Map<string, { aberto: boolean; motivo?: string }>()
  let tipoLocal: 'rua' | 'shopping' = 'shopping'
  let ehL11 = false
  try {
    const lojaObj = await pb.collection('lojas').getOne<{
      codigo?: string
      nome?: string
      local_tipo?: string
    }>(lojaId)
    if (lojaObj.local_tipo === 'Loja de Rua') tipoLocal = 'rua'
    else if (lojaObj.local_tipo === 'Loja de Shopping') tipoLocal = 'shopping'
    else {
      const cod = (lojaObj.codigo || '').toUpperCase()
      const nome = (lojaObj.nome || '').toUpperCase()
      const ehShopping =
        ['L01', 'L1', 'L03', 'L3', 'L04', 'L4', 'L05', 'L5', 'L06', 'L6', 'L10'].some(
          (c) =>
            cod === c ||
            cod.startsWith(`${c} `) ||
            cod.startsWith(`${c}-`) ||
            cod.includes(` ${c} `),
        ) ||
        nome.includes('SHOPPING') ||
        nome.includes('PATIO') ||
        nome.includes('PÁTIO')
      if (ehShopping) {
        tipoLocal = 'shopping'
      } else {
        const ehRua =
          LOJAS_RUA.some((c) => cod.startsWith(c) || cod.includes(c)) ||
          nome.includes('RUA') ||
          nome.includes('CENTRO')
        if (ehRua) tipoLocal = 'rua'
      }
    }
    const codLoja = (lojaObj.codigo || '').toUpperCase()
    ehL11 = codLoja.includes('L11') || (lojaObj.nome || '').toUpperCase().includes('L11')
  } catch (err) {
    console.warn('Não foi possível carregar detalhes da loja para proposta de pesos:', err)
  }

  // Exceção explícita: campanha tipo 'fechamento' NÃO abre o dia (Rua OU Shopping)
  const fechamentosExcecao = new Set<string>()
  try {
    const camps = await pb.collection('ponto_campanhas').getFullList<{
      data?: string
      tipo?: string
    }>({
      filter: `loja_id = '${lojaId}' && ano = ${ano}`,
    })
    for (const c of camps) {
      if (c.tipo === 'fechamento') fechamentosExcecao.add((c.data || '').substring(0, 10))
    }
  } catch (err) {
    console.warn('Erro ao consultar ponto_campanhas para proposta de pesos:', err)
  }

  // Base 2025 do mesmo mês: realizado E meta de cada dia (para a etapa de
  // fechamento — o equivalente de 2025 manda). Ausente ⇒ regra fixa mantida.
  const competencia2025 = `2025-${String(mes).padStart(2, '0')}`
  const realizado25 = new Map<number, number>()
  const meta25 = new Map<number, number>()
  try {
    const recs25 = await pb.collection('metas_distribuicao_diaria').getFullList<{
      data: string
      realizado_faturamento_dia?: number
      meta_faturamento_dia?: number
      meta_mec_dia?: number
      meta_cacau_dia?: number
      meta_pe_dia?: number
      meta_1_dia?: number
      meta_2_dia?: number
      meta_3_dia?: number
    }>({
      filter: `loja_id = '${lojaId}' && competencia = '${competencia2025}'`,
    })
    for (const r of recs25) {
      const diaNum = parseInt((r.data || '').substring(8, 10), 10)
      if (!diaNum || Number.isNaN(diaNum)) continue
      const val = Number(r.realizado_faturamento_dia) || 0
      const atual = realizado25.get(diaNum)
      if (atual === undefined || val > atual) realizado25.set(diaNum, val)
      const temMeta =
        (Number(r.meta_faturamento_dia) || 0) > 0 ||
        (Number(r.meta_mec_dia) || 0) > 0 ||
        (Number(r.meta_cacau_dia) || 0) > 0 ||
        (Number(r.meta_pe_dia) || 0) > 0 ||
        (Number(r.meta_1_dia) || 0) > 0 ||
        (Number(r.meta_2_dia) || 0) > 0 ||
        (Number(r.meta_3_dia) || 0) > 0
      if (temMeta) meta25.set(diaNum, 1)
    }
  } catch (err) {
    console.warn('Erro ao carregar base 2025 para abertura (proposta de pesos):', err)
  }
  const temBase2025 = realizado25.size > 0 || meta25.size > 0

  const { obterFeriado } = await import('@/lib/pontoCalculos')
  const totalDias = new Date(ano, mes, 0).getDate()
  for (let dia = 1; dia <= totalDias; dia++) {
    const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    const feriado = obterFeriado(dataStr)
    const diaSemanaNum = new Date(ano, mes - 1, dia, 12).getDay()
    const ehDomOuFer = diaSemanaNum === 0 || Boolean(feriado)

    let aberto = true
    let motivo: string | undefined

    if (fechamentosExcecao.has(dataStr)) {
      aberto = false
      motivo = 'Fechamento excepcional (campanha)'
    } else if (!ehL11 && temBase2025) {
      // REGRA DEFINITIVA: o dia equivalente de 2025 manda
      const par = encontrarDataEquivalente2025(ano, mes, dia)
      if (par && par.mes25 === mes) {
        const r25 = realizado25.get(par.dia25) || 0
        const m25 = meta25.get(par.dia25) || 0
        if (diaFechadoPeloEquivalente2025(r25, m25)) {
          aberto = false
          motivo = `Equivalente ${par.dia25}/${mes}/2025 fechado (sem realizado e sem meta)`
        }
      } else if (tipoLocal === 'rua' && ehDomOuFer) {
        // Dia sem par em 2025: mantém a regra fixa da loja de Rua
        aberto = false
        motivo = diaSemanaNum === 0 ? 'Domingo (Loja de Rua fechada)' : `Feriado: ${feriado}`
      }
    } else if (tipoLocal === 'rua') {
      if (ehDomOuFer) {
        aberto = false
        motivo = diaSemanaNum === 0 ? 'Domingo (Loja de Rua fechada)' : `Feriado: ${feriado}`
      }
    } else {
      // Shopping sem base 2025 — regra fixa: só fecha 25/12 e 01/01
      if (ehDomOuFer) {
        const ehFechamentoFixo = feriado === 'Natal' || feriado === 'Ano Novo'
        if (ehFechamentoFixo) {
          aberto = false
          motivo = `Feriado: ${feriado} (shopping fechado)`
        }
      }
    }
    mapa.set(dataStr, { aberto, motivo })
  }
  return mapa
}

/**
 * Propor os pesos de cada dia do mês vigente com base no realizado diário de 2025.
 * Regras:
 * - Alinhamento posicional: Nª ocorrência do mesmo dia da semana ↔ Nª ocorrência em 2025.
 * - Dia sem equivalente posicional: média dos realizados das ocorrências anteriores do
 *   mesmo dia da semana naquele mês de 2025.
 * - Dia sem venda em 2025 = peso ZERO (loja fechada).
 * - Sem dado diário de 2025 para a loja: usa o realizado mensal de metas_mensais como
 *   fallback, MANTÉM os pesos atuais e marca semDadoDiario2025 (aviso na prévia).
 */
export async function proporPesosComBase2025(
  lojaId: string,
  competencia: string,
  pesosAtuais?: Record<number, number>,
): Promise<ResultadoProposta2025> {
  const [anoStr, mesStr] = competencia.split('-')
  const anoAtual = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  const competencia2025 = `2025-${String(mes).padStart(2, '0')}`
  const totalDiasAtual = new Date(anoAtual, mes, 0).getDate()

  // 1. Realizado diário de 2025 (metas_distribuicao_diaria importadas da planilha 12.METAS)
  const dias2025Raw = await pb.collection('metas_distribuicao_diaria').getFullList<{
    data: string
    realizado_faturamento_dia?: number
    realizado_tickets_dia?: number
    meta_faturamento_dia?: number
  }>({
    filter: `loja_id = '${lojaId}' && competencia = '${competencia2025}'`,
    sort: 'data',
  })

  const vendas2025PorData = new Map<string, number>()
  const tickets2025PorData = new Map<string, number>()
  for (const r of dias2025Raw) {
    const data = (r.data || '').substring(0, 10)
    const val = Number(r.realizado_faturamento_dia) || 0
    const tks = Number(r.realizado_tickets_dia) || 0
    // Se houver mais de um registro para a mesma data, mantém o de maior valor informado
    const atual = vendas2025PorData.get(data)
    if (atual === undefined || val > atual) {
      vendas2025PorData.set(data, val)
      tickets2025PorData.set(data, tks)
    }
  }

  // 2. Fallback: realizado mensal de metas_mensais de 2025
  let totalMensal2025Fallback = 0
  if (vendas2025PorData.size === 0) {
    try {
      const mensal = await pb
        .collection('metas_mensais')
        .getFirstListItem<MetaMensal>(`loja_id = '${lojaId}' && competencia = '${competencia2025}'`)
      totalMensal2025Fallback = Number(mensal?.realizado_faturamento) || 0
    } catch {
      totalMensal2025Fallback = 0
    }
  }

  const total2025Diario = Array.from(vendas2025PorData.values()).reduce((s, v) => s + v, 0)
  const semDadoDiario2025 = vendas2025PorData.size === 0

  // 3. Meta mensal vigente (competência vigente)
  let metaMensal = 0
  let metaTicketsMensal = 0
  let metaTmMensal = 0
  try {
    const metasAtuais = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
    })
    if (metasAtuais.length > 0) {
      const reg = metasAtuais[0]
      metaMensal = Number(reg.meta_mec) > 0 ? Number(reg.meta_mec) : 0
      const candidatos = [reg.meta_1, reg.meta_cacau, reg.meta_2, reg.meta_3]
      for (const c of candidatos) {
        if (!metaMensal && Number(c) > 0) metaMensal = Number(c)
      }
      metaTicketsMensal = Number(reg.meta_tickets) || 0
      metaTmMensal = Number(reg.meta_tm) || 0
    }
  } catch (err) {
    console.warn('Erro ao buscar meta mensal vigente para proposta de pesos:', err)
  }

  // 4. Mapa de equivalentes 2025 por ocorrência do dia da semana
  //    ocorrência = qual 2ª/3ª/... do mês (posicional), contada do início do mês
  const ocorrenciaDe = (ano: number, mesRef: number, totalDias: number) => {
    const contador: Record<number, number> = {}
    const mapa = new Map<string, { diaSemana: number; ocorrencia: number }>()
    for (let d = 1; d <= totalDias; d++) {
      const wd = new Date(ano, mesRef - 1, d, 12).getDay()
      contador[wd] = (contador[wd] || 0) + 1
      const data = `${ano}-${String(mesRef).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      mapa.set(data, { diaSemana: wd, ocorrencia: contador[wd] })
    }
    return mapa
  }

  const mapaAtual = ocorrenciaDe(anoAtual, mes, totalDiasAtual)

  // Mapa data→equivalente 2025: reutiliza a REGRA DEFINITIVA compartilhada
  // (mapearDatasEquivalentes2025) — alinhamento posicional de dia da semana +
  // EXCEÇÃO NATAL em dezembro (dias 18-31 por distância de 25/12, com +1 dia
  // quando o alvo de 2025 é domingo). Fonte única: metasDistribuicaoPesos2025.ts.
  const mapaEquivalente2025 = mapearDatasEquivalentes2025(competencia, competencia2025)

  // Média dos realizados (faturamento e tickets) das ocorrências ANTERIORES do mesmo
  // dia da semana em 2025, por data do mês vigente (fallback para dias sem equivalente)
  const mediasAnteriores = calcularMediasOcorrenciasAnteriores(
    competencia,
    competencia2025,
    vendas2025PorData,
    tickets2025PorData,
  )

  // 5. Regras de abertura do mês vigente
  const aberturas = await calcularAberturaDias(lojaId, anoAtual, mes)

  // 6. Montar os dias
  const dias: DiaPesoProposto[] = []
  for (let d = 1; d <= totalDiasAtual; d++) {
    const dataAtual = `${anoAtual}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const info = mapaAtual.get(dataAtual)!
    const abertura = aberturas.get(dataAtual) || { aberto: true }

    let dataEquivalente: string | null = null
    let venda2025 = 0
    let peso = 0
    let origem: DiaPesoProposto['origemPeso'] = 'zero_sem_venda'

    const data2025Equivalente = mapaEquivalente2025.get(dataAtual) || null

    if (data2025Equivalente) {
      dataEquivalente = data2025Equivalente
      venda2025 = vendas2025PorData.get(data2025Equivalente) || 0
    }

    if (!abertura.aberto) {
      origem = 'zero_fechado'
      peso = 0
    } else if (semDadoDiario2025) {
      // Fallback mensal: manter pesos atuais (normalizados pela meta na distribuição)
      origem = 'posicional'
      peso = 0 // peso "atual" — resolvido na prévia pelos pesos por dia da semana
    } else if (data2025Equivalente && vendas2025PorData.has(data2025Equivalente)) {
      origem = 'posicional'
      peso = venda2025
      if (venda2025 <= 0) origem = 'zero_sem_venda'
    } else {
      // Sem equivalente posicional: média das ocorrências anteriores do mesmo dia da semana
      origem = 'media_anteriores'
      peso = mediasAnteriores.get(dataAtual)?.mediaFaturamento || 0
      if (peso <= 0) origem = 'zero_sem_venda'
    }

    dias.push({
      data: dataAtual,
      dia: d,
      diaSemana: NOMES_DIAS_SEMANA[info.diaSemana],
      dataEquivalente2025: dataEquivalente,
      venda2025,
      peso,
      origemPeso: origem,
      fechado: !abertura.aberto,
      motivoFechado: abertura.motivo,
    })
  }

  // 7. Fator de crescimento uniforme
  const base2025 = total2025Diario > 0 ? total2025Diario : totalMensal2025Fallback
  const fator = base2025 > 0 && metaMensal > 0 ? metaMensal / base2025 : 1

  // 8. Calcular Tickets e TM propostos para cada dia com ajuste no último dia com venda
  const somaPesosTotais = dias.reduce((s, d) => s + (d.fechado ? 0 : d.peso), 0)
  const ultimoDiaComVenda = [...dias].reverse().find((d) => !d.fechado && d.peso > 0)

  // Derivar tickets mensais caso não preenchido
  let metaTicketsFinal = metaTicketsMensal
  if (!metaTicketsFinal && metaTmMensal > 0 && metaMensal > 0) {
    metaTicketsFinal = Math.round(metaMensal / metaTmMensal)
  }

  let somaTicketsPropostosExcetoUltimo = 0
  for (const d of dias) {
    const tks2025Referencia = d.dataEquivalente2025
      ? tickets2025PorData.get(d.dataEquivalente2025) || 0
      : d.origemPeso === 'media_anteriores'
        ? Math.round(mediasAnteriores.get(d.data)?.mediaTickets || 0)
        : 0

    if (d.fechado || d.peso <= 0) {
      d.tickets2025 = tks2025Referencia
      d.ticketsPropostos = 0
      d.tmProposta = 0
      continue
    }

    const tks2025 = tks2025Referencia
    d.tickets2025 = tks2025

    let tksProp = 0
    if (tks2025 > 0) {
      tksProp = Math.round(tks2025 * fator)
    } else if (metaTicketsFinal > 0 && somaPesosTotais > 0) {
      tksProp = Math.round(metaTicketsFinal * (d.peso / somaPesosTotais))
    }

    if (d !== ultimoDiaComVenda) {
      d.ticketsPropostos = tksProp
      somaTicketsPropostosExcetoUltimo += tksProp
      const metaFatDia = d.peso * fator
      d.tmProposta = tksProp > 0 ? Math.round((metaFatDia / tksProp) * 100) / 100 : 0
    }
  }

  // Ajuste no último dia com venda para fechar com a meta mensal de tickets
  if (ultimoDiaComVenda) {
    let tksUltimo = 0
    const tks2025Ultimo = ultimoDiaComVenda.tickets2025 || 0
    if (metaTicketsFinal > 0) {
      tksUltimo = Math.max(0, metaTicketsFinal - somaTicketsPropostosExcetoUltimo)
    } else if (tks2025Ultimo > 0) {
      tksUltimo = Math.round(tks2025Ultimo * fator)
    }
    ultimoDiaComVenda.ticketsPropostos = tksUltimo
    const metaFatDiaUltimo = ultimoDiaComVenda.peso * fator
    ultimoDiaComVenda.tmProposta =
      tksUltimo > 0 ? Math.round((metaFatDiaUltimo / tksUltimo) * 100) / 100 : 0
  }

  return {
    lojaId,
    competencia,
    total2025: total2025Diario || totalMensal2025Fallback,
    metaMensal,
    metaTicketsMensal: metaTicketsFinal,
    metaTmMensal,
    fator,
    semDadoDiario2025,
    dias,
  }
}

/**
 * Formatar o fator como percentual de crescimento legível (ex.: '+14,0% sobre 2025').
 */
export function formatarFatorCrescimento(fator: number): string {
  const pct = (fator - 1) * 100
  const sinal = pct > 0 ? '+' : pct < 0 ? '' : ''
  return `${sinal}${pct.toFixed(1).replace('.', ',')}% sobre 2025`
}

/**
 * Média dos realizados das ocorrências ANTERIORES do mesmo dia da semana no mês
 * histórico, por data do mês futuro (ex.: 5ª segunda ↔ média das segundas 1ª a 4ª).
 * Usada como fallback de peso e de tickets para dias sem equivalente posicional e
 * para dias abertos com peso gravado zero. Valores zero ou ausentes não entram na média.
 */
export interface MediaOcorrenciasAnteriores {
  diaSemanaNome: string
  ocorrencia: number
  qtdAnteriores: number
  mediaFaturamento: number
  mediaTickets: number
}

export function calcularMediasOcorrenciasAnteriores(
  competenciaFutura: string,
  competenciaHistorica: string,
  vendasHistPorData: Map<string, number>,
  ticketsHistPorData: Map<string, number>,
): Map<string, MediaOcorrenciasAnteriores> {
  const montarOcorrencias = (competencia: string) => {
    const [ano, mes] = competencia.split('-').map((v) => parseInt(v, 10))
    const totalDias = new Date(ano, mes, 0).getDate()
    const contador: Record<number, number> = {}
    const porData = new Map<string, { diaSemana: number; ocorrencia: number }>()
    for (let d = 1; d <= totalDias; d++) {
      const wd = new Date(Date.UTC(ano, mes - 1, d, 12)).getUTCDay()
      contador[wd] = (contador[wd] || 0) + 1
      const data = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      porData.set(data, { diaSemana: wd, ocorrencia: contador[wd] })
    }
    return porData
  }

  const futuras = montarOcorrencias(competenciaFutura)
  const historicas = montarOcorrencias(competenciaHistorica)
  const inversoHist = new Map<string, string>()
  for (const [data, info] of historicas.entries()) {
    inversoHist.set(`${info.diaSemana}:${info.ocorrencia}`, data)
  }

  const media = (valores: number[]) =>
    valores.length > 0 ? valores.reduce((s, v) => s + v, 0) / valores.length : 0

  const resultado = new Map<string, MediaOcorrenciasAnteriores>()
  for (const [dataFutura, info] of futuras.entries()) {
    const vendas: number[] = []
    const tickets: number[] = []
    for (let o = 1; o < info.ocorrencia; o++) {
      const dAnt = inversoHist.get(`${info.diaSemana}:${o}`)
      if (!dAnt) continue
      const v = vendasHistPorData.get(dAnt)
      if (v !== undefined && v > 0) vendas.push(v)
      const t = ticketsHistPorData.get(dAnt)
      if (t !== undefined && t > 0) tickets.push(t)
    }
    resultado.set(dataFutura, {
      diaSemanaNome: NOMES_DIAS_SEMANA[info.diaSemana],
      ocorrencia: info.ocorrencia,
      qtdAnteriores: vendas.length,
      mediaFaturamento: media(vendas),
      mediaTickets: media(tickets),
    })
  }
  return resultado
}

/**
 * Gravar o mapa data→peso proposto na configuração da loja (configuracoes_loja),
 * tanto no registro chave/valor ('pesos_diarios_2025') quanto nos campos
 * dedicados criados pela migração 0198 (pesos_diarios_propostos,
 * pesos_diarios_competencia, pesos_diarios_fator, pesos_diarios_gravado_em,
 * pesos_diarios_aplicado_por).
 */
export const CHAVE_CONFIG_PESOS_DIARIOS_2025 = 'pesos_diarios_2025'

/**
 * Versão da regra de geração dos pesos propostos. Propostas gravadas sem este
 * marcador (ou com versão diferente) foram geradas por um motor antigo — ex.:
 * mapeamento posicional puro, sem a EXCEÇÃO NATAL — e são DESCARTADAS no
 * carregamento (garantirPesosDiarios2025 recalcula do zero). Bumpar sempre que
 * a regra de geração mudar.
 */
export const REGRA_VERSAO_PESOS_2025 = 'natal-proximidade-v2'

export interface PesosDiarios2025 {
  competencia: string
  gravadoEm: string
  fator: number
  /** Versão da regra de geração (REGRA_VERSAO_PESOS_2025); ausente = motor antigo */
  regraVersao?: string
  /** mapa data 'YYYY-MM-DD' → peso (venda 2025) */
  pesos: Record<string, number>
}

export async function salvarPesosDiarios2025(
  lojaId: string,
  proposta: ResultadoProposta2025,
  usuarioId?: string,
): Promise<void> {
  const pesos: Record<string, number> = {}
  for (const d of proposta.dias) {
    pesos[d.data] = d.peso
  }
  const gravadoEm = new Date().toISOString()
  const payload: PesosDiarios2025 = {
    competencia: proposta.competencia,
    gravadoEm,
    fator: proposta.fator,
    regraVersao: REGRA_VERSAO_PESOS_2025,
    pesos,
  }
  const jsonStr = JSON.stringify(payload)
  const descricao =
    'Pesos diários propostos com base no realizado de 2025 (alinhamento posicional de dia da semana)'

  // Campos dedicados gravados no MESMO registro do chave/valor (1 registro por loja/chave)
  const camposDedicados = {
    pesos_diarios_propostos: pesos,
    pesos_diarios_competencia: proposta.competencia,
    pesos_diarios_fator: proposta.fator,
    pesos_diarios_gravado_em: gravadoEm,
    ...(usuarioId ? { pesos_diarios_aplicado_por: usuarioId } : {}),
  }

  const list = await pb.collection('configuracoes_loja').getFullList<{ id: string }>({
    filter: `loja_id = '${lojaId}' && chave = '${CHAVE_CONFIG_PESOS_DIARIOS_2025}'`,
  })

  if (list.length > 0) {
    await pb.collection('configuracoes_loja').update(list[0].id, {
      valor: jsonStr,
      descricao,
      ...camposDedicados,
    })
  } else {
    await pb.collection('configuracoes_loja').create({
      loja_id: lojaId,
      chave: CHAVE_CONFIG_PESOS_DIARIOS_2025,
      valor: jsonStr,
      descricao,
      ...camposDedicados,
    })
  }
}

/** Ler a configuração de pesos diários 2025 gravada (ou null). */
export async function obterPesosDiarios2025(
  lojaId: string,
  competencia: string,
): Promise<PesosDiarios2025 | null> {
  try {
    const list = await pb.collection('configuracoes_loja').getFullList<{
      valor: string
      pesos_diarios_propostos?: Record<string, number>
      pesos_diarios_competencia?: string
      pesos_diarios_fator?: number
      pesos_diarios_gravado_em?: string
    }>({
      filter: `loja_id = '${lojaId}' && chave = '${CHAVE_CONFIG_PESOS_DIARIOS_2025}'`,
    })
    if (list.length === 0) return null
    const reg = list[0]
    // Compatibilidade: JSON no campo valor (fonte da regraVersao)
    const parsedValor = (() => {
      if (!reg.valor) return null
      try {
        return JSON.parse(reg.valor) as PesosDiarios2025
      } catch {
        return null
      }
    })()
    // A proposta só é reaproveitada quando foi gerada pelo motor ATUAL
    // (regraVersao = REGRA_VERSAO_PESOS_2025). Sem marcador, ou com versão
    // diferente (ex.: mapeamento posicional antigo, sem a exceção de Natal),
    // DESCARTAR: o chamador (garantirPesosDiarios2025) recalcula do zero e
    // regrava com a versão nova.
    const regraVersao = parsedValor?.regraVersao || ''
    if (regraVersao !== REGRA_VERSAO_PESOS_2025) {
      console.warn(
        `[pesos2025] loja ${lojaId}: proposta gravada sem regraVersao válida ` +
          `('${regraVersao || 'ausente'}' ≠ '${REGRA_VERSAO_PESOS_2025}') — descartada, será recalculada.`,
      )
      return null
    }
    // Formato preferencial: campos dedicados
    if (
      reg.pesos_diarios_propostos &&
      typeof reg.pesos_diarios_propostos === 'object' &&
      Object.keys(reg.pesos_diarios_propostos).length > 0
    ) {
      return {
        competencia: reg.pesos_diarios_competencia || '',
        gravadoEm: reg.pesos_diarios_gravado_em || '',
        fator: Number(reg.pesos_diarios_fator) || 1,
        regraVersao,
        pesos: reg.pesos_diarios_propostos,
      }
    }
    if (parsedValor) {
      return { ...parsedValor, regraVersao }
    }
  } catch (err) {
    console.warn('Erro ao ler pesos diários 2025 da loja:', err)
  }
  return null
}

/**
 * Contar lojas com dado diário de 2025 para o mês (usado no "aplicar para todas as lojas").
 * Retorna { comDado, semDado } contando todas as lojas operacionais.
 */
export async function contarLojasComDado2025(
  lojas: { id: string }[],
  competencia: string,
): Promise<{ comDado: number; semDado: number }> {
  const mes = competencia.split('-')[1]
  const competencia2025 = `2025-${mes}`
  let comDado = 0
  let semDado = 0
  for (const l of lojas) {
    try {
      const regs = await pb.collection('metas_distribuicao_diaria').getList(1, 1, {
        filter: `loja_id = '${l.id}' && competencia = '${competencia2025}'`,
      })
      if (regs.totalItems > 0) comDado++
      else semDado++
    } catch {
      semDado++
    }
  }
  return { comDado, semDado }
}
