/**
 * metasDistribuicaoTmTicketsService.ts
 *
 * Cálculo automático de meta diária de TM (ticket médio) e número de tickets
 * aplicando o índice de crescimento/decrescimento ano a ano da meta mensal de faturamento.
 *
 * Regras:
 * 1. Índice = Meta Mensal de Faturamento ÷ Realizado do mesmo mês do ano anterior.
 * 2. Meta TM do dia = TM do mesmo dia do ano anterior × índice.
 *    Meta Tickets do dia = Tickets do mesmo dia do ano anterior × índice.
 *    Coerência matemática: TM × tickets ≈ meta de faturamento do dia.
 * 3. Se não houver histórico do ano anterior (TM ou tickets <= 0 ou ausente),
 *    os campos ficam vazios / zerados com texto de apoio 'sem histórico 2025' em texto linear.
 * 4. Valores automáticos são editáveis manualmente e o ajuste manual prevalece.
 * 5. Metas MeC e Cacau são independentes — nunca somar Meta MeC + Meta Cacau.
 * 6. Tickets do dia = round(meta_fat_dia ÷ TM do mês) — função ÚNICA
 *    calcularTicketsDia de src/shared/metas-regra-definitiva.ts (mesma regra
 *    do gerador metas.ts e da migração 0339 — nunca divergem).
 */

import { calcularTicketsDia } from '@/shared/metas-regra-definitiva'

export interface HistoricoDiaAnoAnterior {
  dia: number
  dataStr?: string
  ticketMedio?: number
  quantidadeTickets?: number
  totalDia?: number
  valorFinalAuditado?: number
}

export interface CalculoTmTicketsDiaResultado {
  dia: number
  metaTmDia: number
  metaTicketsDia: number
  temHistorico: boolean
  textoApoio?: string
  origem: 'automatico_ano_anterior' | 'sem_historico' | 'manual'
}

export interface HistoricoMensalAnoAnterior {
  ano: number
  mes: number
  competencia: string
  realizadoFaturamento: number
  realizadoTickets: number
  realizadoTm: number
}

/**
 * Calcula o índice de crescimento ano a ano da competência:
 * meta mensal de faturamento da loja ÷ faturamento realizado do mesmo mês do ano anterior.
 * Retorna null se não houver realizado no ano anterior ou se os valores forem inválidos/zerados.
 */
export function calcularIndiceCrescimentoAnoAnterior(
  metaMensalFaturamento: number,
  realizadoMesAnoAnteriorFaturamento: number,
): number | null {
  if (
    !metaMensalFaturamento ||
    metaMensalFaturamento <= 0 ||
    !realizadoMesAnoAnteriorFaturamento ||
    realizadoMesAnoAnteriorFaturamento <= 0
  ) {
    return null
  }
  const indice = metaMensalFaturamento / realizadoMesAnoAnteriorFaturamento
  // Proteção contra índices anômalos extremos
  if (!Number.isFinite(indice) || indice <= 0) {
    return null
  }
  return Math.round(indice * 10000) / 10000 // 4 casas decimais
}

/**
 * Aplica o índice diretamente sobre um valor base (TM ou Tickets)
 */
export function aplicarIndiceSobreValor(valorHistorico: number, indice: number): number {
  if (!valorHistorico || valorHistorico <= 0 || !indice || indice <= 0) return 0
  return valorHistorico * indice
}

/**
 * Calcula a meta de TM e Tickets de um dia específico com base no histórico do mesmo dia
 * do ano anterior e no índice da competência, garantindo coerência matemática
 * com a meta de faturamento do dia (TM × tickets ≈ metaFaturamentoDia).
 */
/**
 * NOVO CÁLCULO (grade histórica MENSAL, não dados diários):
 * (1) índice = meta mensal faturamento ÷ realizado faturamento do mesmo mês do ano anterior
 * (2) TM meta do mês = TM do mesmo mês do ano anterior × índice
 * (3) meta de tickets do DIA = calcularTicketsDia (round(meta_fat_dia ÷ TM meta do mês))
 * (4) TM do dia = TM meta do mês (coerência garantida: TM × tickets ≈ meta de faturamento do dia)
 * (5) Se faltar realizado de faturamento ou TM do ano anterior, deixar zerado com 'sem histórico 2025'.
 */
export function calcularMetaDiaTmTickets(params: {
  dia: number
  tmHistoricoMensal?: number | null
  ticketsHistoricoMensal?: number | null
  indice: number | null
  metaFaturamentoDia?: number | null
  anoHistorico?: number
  // compatibilidade com chamadas legadas passando tmHistorico diário
  tmHistorico?: number | null
  ticketsHistorico?: number | null
}): CalculoTmTicketsDiaResultado {
  const {
    dia,
    tmHistoricoMensal,
    indice,
    metaFaturamentoDia = 0,
    anoHistorico = 2025,
    tmHistorico,
  } = params

  const tmBase =
    typeof tmHistoricoMensal === 'number' && tmHistoricoMensal > 0
      ? tmHistoricoMensal
      : typeof tmHistorico === 'number' && tmHistorico > 0
        ? tmHistorico
        : null

  // Se não houver TM do ano anterior ou se índice for nulo/inválido
  if (!tmBase || tmBase <= 0 || !indice || indice <= 0) {
    return {
      dia,
      metaTmDia: 0,
      metaTicketsDia: 0,
      temHistorico: false,
      textoApoio: `sem histórico ${anoHistorico}`,
      origem: 'sem_historico',
    }
  }

  // (2) TM meta do mês = TM do mesmo mês do ano anterior × índice
  const tmMetaMes = Math.round(tmBase * indice * 100) / 100

  if (tmMetaMes <= 0) {
    return {
      dia,
      metaTmDia: 0,
      metaTicketsDia: 0,
      temHistorico: false,
      textoApoio: `sem histórico ${anoHistorico}`,
      origem: 'sem_historico',
    }
  }

  const fatDia = metaFaturamentoDia && metaFaturamentoDia > 0 ? metaFaturamentoDia : 0
  // (3) meta de tickets do DIA = função única do módulo compartilhado
  const metaTicketsDia = fatDia > 0 ? calcularTicketsDia(fatDia, tmMetaMes) : 0

  // (4) TM do dia = TM meta do mês inteiro
  const metaTmDia = tmMetaMes

  return {
    dia,
    metaTmDia,
    metaTicketsDia,
    temHistorico: true,
    origem: 'automatico_ano_anterior',
  }
}

/**
 * Identifica se os valores persistidos no dia são absurdos causados pelo bug
 * do fallback da competência futura (ex: tickets 1-2 e TM na casa de milhares,
 * próximo à própria meta do dia).
 */
export function obterMetaFaturamentoItem(item: {
  meta_faturamento_dia?: number
  meta_mec_dia?: number
  meta_1_dia?: number
  meta_cacau_dia?: number
  meta_2_dia?: number
  meta_pe_dia?: number
}): number {
  return (
    Number(item.meta_faturamento_dia) ||
    Number(item.meta_mec_dia) ||
    Number(item.meta_1_dia) ||
    Number(item.meta_cacau_dia) ||
    Number(item.meta_2_dia) ||
    Number(item.meta_pe_dia) ||
    0
  )
}

/**
 * Identifica se os valores persistidos no dia são absurdos causados pelo bug
 * do fallback da competência futura (ex: tickets 1-2 e TM na casa de milhares,
 * próximo à própria meta do dia).
 */
export function isValorAbsurdoPersistido(item: {
  meta_faturamento_dia?: number
  meta_mec_dia?: number
  meta_1_dia?: number
  meta_cacau_dia?: number
  meta_2_dia?: number
  meta_pe_dia?: number
  meta_tm_dia?: number
  meta_tickets_dia?: number
}): boolean {
  const fat = obterMetaFaturamentoItem(item)
  const tm = Number(item.meta_tm_dia) || 0
  const tks = Number(item.meta_tickets_dia) || 0

  // Se tickets < 5 e o TM é desproporcionalmente alto (ex: >= 1000 ou quase a própria meta do dia)
  if (tks > 0 && tks < 5 && tm >= 1000) {
    return true
  }
  if (fat > 1000 && tks > 0 && tks < 5 && tm >= fat * 0.5) {
    return true
  }
  return false
}

/**
 * Preenche ou sugere automaticamente meta_tm_dia e meta_tickets_dia em uma lista
 * de registros da distribuição diária, preservando qualquer valor previamente editado
 * manualmente ou já persistido maior que zero, caso indicado.
 */
export function aplicarMetasTmTicketsNaDistribuicao<
  T extends {
    dia_mes?: number
    meta_faturamento_dia?: number
    meta_tm_dia?: number
    meta_tickets_dia?: number
    [key: string]: any
  },
>(
  distribuicao: T[],
  historicoDiasMap: Map<number, { ticketMedio?: number; quantidadeTickets?: number }>,
  indice: number | null,
  opcoes?: {
    sobrescreverExistentes?: boolean
    anoHistorico?: number
  },
): (T & {
  temHistoricoTmTickets?: boolean
  textoApoioTmTickets?: string
})[] {
  const anoHist = opcoes?.anoHistorico || 2025
  const sobrescrever = opcoes?.sobrescreverExistentes ?? false

  return distribuicao.map((item) => {
    const dia = item.dia_mes || 0
    const hist = historicoDiasMap.get(dia)

    const ehAbsurdo = isValorAbsurdoPersistido(item)

    const jaTemValorManual =
      !sobrescrever &&
      !ehAbsurdo &&
      ((item.meta_tm_dia && item.meta_tm_dia > 0) ||
        (item.meta_tickets_dia && item.meta_tickets_dia > 0))

    if (jaTemValorManual) {
      return {
        ...item,
        temHistoricoTmTickets: true,
      }
    }

    const calc = calcularMetaDiaTmTickets({
      dia,
      tmHistoricoMensal: hist?.ticketMedio,
      ticketsHistoricoMensal: hist?.quantidadeTickets,
      indice,
      metaFaturamentoDia: item.meta_faturamento_dia,
      anoHistorico: anoHist,
    })

    if (!calc.temHistorico) {
      return {
        ...item,
        meta_tm_dia: 0,
        meta_tickets_dia: 0,
        temHistoricoTmTickets: false,
        textoApoioTmTickets: calc.textoApoio,
      }
    }

    return {
      ...item,
      meta_tm_dia: calc.metaTmDia,
      meta_tickets_dia: calc.metaTicketsDia,
      temHistoricoTmTickets: true,
    }
  })
}
