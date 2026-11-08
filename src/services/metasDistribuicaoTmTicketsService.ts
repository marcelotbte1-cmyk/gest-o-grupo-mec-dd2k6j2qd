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
 */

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
export function calcularMetaDiaTmTickets(params: {
  dia: number
  tmHistorico?: number | null
  ticketsHistorico?: number | null
  indice: number | null
  metaFaturamentoDia?: number | null
  anoHistorico?: number
}): CalculoTmTicketsDiaResultado {
  const {
    dia,
    tmHistorico,
    ticketsHistorico,
    indice,
    metaFaturamentoDia = 0,
    anoHistorico = 2025,
  } = params

  const tmValido = typeof tmHistorico === 'number' && tmHistorico > 0
  const tksValido = typeof ticketsHistorico === 'number' && ticketsHistorico > 0

  // Se não houver histórico de TM nem de tickets daquele dia
  if (!tmValido && !tksValido) {
    return {
      dia,
      metaTmDia: 0,
      metaTicketsDia: 0,
      temHistorico: false,
      textoApoio: `sem histórico ${anoHistorico}`,
      origem: 'sem_historico',
    }
  }

  // Fator efetivo a aplicar
  const fatorEfetivo = indice && indice > 0 ? indice : 1

  let metaTmCalculada = 0
  let metaTicketsCalculada = 0

  const fatDia = metaFaturamentoDia && metaFaturamentoDia > 0 ? metaFaturamentoDia : 0

  if (tmValido && tksValido) {
    // Ambos disponíveis no ano anterior
    const tmComIndice = Math.round(tmHistorico! * fatorEfetivo * 100) / 100
    const ticketsComIndice = Math.round(ticketsHistorico! * fatorEfetivo)

    if (fatDia > 0) {
      // Coerência matemática garantida:
      // Se tivermos metaFaturamentoDia, mantemos os tickets proporcionais ao índice
      // e ajustamos o TM de modo que TM × tickets ≈ metaFaturamentoDia,
      // ou se tickets com índice der 0, derivamos pelo TM com índice.
      if (ticketsComIndice > 0) {
        metaTicketsCalculada = ticketsComIndice
        metaTmCalculada = Math.round((fatDia / ticketsComIndice) * 100) / 100
      } else if (tmComIndice > 0) {
        metaTmCalculada = tmComIndice
        metaTicketsCalculada = Math.round(fatDia / tmComIndice)
      } else {
        metaTmCalculada = tmComIndice
        metaTicketsCalculada = ticketsComIndice
      }
    } else {
      metaTmCalculada = tmComIndice
      metaTicketsCalculada = ticketsComIndice
    }
  } else if (tmValido && !tksValido) {
    // Apenas TM histórico disponível
    metaTmCalculada = Math.round(tmHistorico! * fatorEfetivo * 100) / 100
    if (fatDia > 0 && metaTmCalculada > 0) {
      metaTicketsCalculada = Math.round(fatDia / metaTmCalculada)
    } else {
      metaTicketsCalculada = 0
    }
  } else if (!tmValido && tksValido) {
    // Apenas Tickets histórico disponível
    metaTicketsCalculada = Math.round(ticketsHistorico! * fatorEfetivo)
    if (fatDia > 0 && metaTicketsCalculada > 0) {
      metaTmCalculada = Math.round((fatDia / metaTicketsCalculada) * 100) / 100
    } else {
      metaTmCalculada = 0
    }
  }

  return {
    dia,
    metaTmDia: metaTmCalculada,
    metaTicketsDia: metaTicketsCalculada,
    temHistorico: true,
    origem: 'automatico_ano_anterior',
  }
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

    const jaTemValorManual =
      !sobrescrever &&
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
      tmHistorico: hist?.ticketMedio,
      ticketsHistorico: hist?.quantidadeTickets,
      indice,
      metaFaturamentoDia: item.meta_faturamento_dia,
      anoHistorico: anoHist,
    })

    if (!calc.temHistorico) {
      return {
        ...item,
        meta_tm_dia: item.meta_tm_dia || 0,
        meta_tickets_dia: item.meta_tickets_dia || 0,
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
