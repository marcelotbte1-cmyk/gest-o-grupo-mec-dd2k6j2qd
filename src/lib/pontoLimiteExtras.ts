import type { PontoLancamentoDiario } from '@/types'

/**
 * LIMITE DURO DE 2H EXTRAS DIÁRIAS (v0.0.1000)
 *
 * O excedente fica FORA do sistema por design: a folha impressa nunca registra
 * mais de 2h extras num dia (controle paralelo feito pelo gerente). Por isso o
 * motor NÃO recalcula nada aqui — apenas devolvemos o horário de saída truncado
 * para o horário exato de 2h extras (entrada + jornada prevista + 120min).
 */

/** Limite CLT diário de horas extras: 2 horas (120 minutos). */
export const LIMITE_EXTRAS_DIARIAS_MINUTOS = 120

/**
 * Formata minutos do dia em HH:MM. Para minutos negativos devolve a própria
 * entrada (o chamador não deve truncar nesse caso). Minutos ≥ 1440 também não
 * são truncáveis (passariam da meia-noite).
 */
export function truncarHorasParaMinutos(minutos: number): string | null {
  if (!Number.isFinite(minutos) || minutos < 0 || minutos >= 1440) return null
  const h = Math.floor(minutos / 60) % 24
  const m = Math.floor(minutos % 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export interface ResultadoTruncamentoExtras {
  /** Valor final do campo saída ('' quando não há o que truncar). */
  saida: string
  /** true quando a saída foi ajustada para o limite de 2h extras. */
  truncado: boolean
  /** Horário exato do limite de 2h extras (HH:MM), para a mensagem. */
  saidaLimite?: string
  /** Mensagem pronta para toast/aviso na linha. */
  mensagem?: string
}

/**
 * Aplica o limite duro de 2h extras diárias ao campo SAÍDA de um dia.
 *
 * `jornadaPrevistaMinutos` é a jornada prevista REAL do dia (8:24 = 504min na
 * 5x2 8h; 7:12 = 432min na 5x2 6h; shopping 7:20; rua sábado 4h etc.) — nunca
 * alteramos a jornada, apenas usamos como base: limite = prevista + 120min.
 *
 * `trabalhadoMinutos` é o total já calculado pelo motor (batidas − intervalos).
 * Quando trabalhado > prevista + 120, a saída é ajustada para entrada +
 * prevista + 120 − intervalos, preservando os intervalos do dia.
 */
export function aplicarLimiteExtrasSaida(
  lancamento: Pick<
    PontoLancamentoDiario,
    | 'entrada'
    | 'saida'
    | 'intervalo1_saida'
    | 'intervalo1_retorno'
    | 'intervalo2_saida'
    | 'intervalo2_retorno'
  >,
  jornadaPrevistaMinutos: number,
  trabalhadoMinutos: number,
): ResultadoTruncamentoExtras {
  const saida = String(lancamento.saida || '').trim()
  const entrada = String(lancamento.entrada || '').trim()
  if (!saida || !entrada || jornadaPrevistaMinutos <= 0) {
    return { saida, truncado: false }
  }

  const limite = jornadaPrevistaMinutos + LIMITE_EXTRAS_DIARIAS_MINUTOS
  if (trabalhadoMinutos <= limite) {
    return { saida, truncado: false }
  }

  const min = (v: string | undefined) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim())
    if (!m) return 0
    return Number(m[1]) * 60 + Number(m[2])
  }

  const intervalos =
    Math.max(0, min(lancamento.intervalo1_retorno) - min(lancamento.intervalo1_saida)) +
    Math.max(0, min(lancamento.intervalo2_retorno) - min(lancamento.intervalo2_saida))

  const entradaMin = min(entrada)
  const saidaLimiteMin = entradaMin + limite + intervalos
  const saidaLimite = truncarHorasParaMinutos(saidaLimiteMin)
  if (!saidaLimite) {
    // Não é possível representar o limite como HH:MM do mesmo dia — não trunca.
    return { saida, truncado: false }
  }

  return {
    saida: saidaLimite,
    truncado: true,
    saidaLimite,
    mensagem: `Não é permitido mais de 2h extras diárias — saída ajustada para ${saidaLimite}`,
  }
}
