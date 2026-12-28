import type { PontoLancamentoDiario, TipoJornadaPonto } from '@/types'
import { calcularHorasTrabalhadasDia, normalizarEscalaPonto } from './pontoCalculos'

/**
 * VALIDAÇÃO CLT DE INTERVALO INTRAJORNADA (compartilhada por toda a rotina de folha de ponto):
 * - Jornada do dia ATÉ 4 HORAS -> não há intervalo obrigatório (NUNCA bloqueia; apenas aviso informativo).
 * - Jornada ACIMA DE 4 HORAS ATÉ 6 HORAS -> obrigatório NO MÍNIMO 15 MINUTOS de intervalo.
 * - Jornada ACIMA DE 6 HORAS -> obrigatório NO MÍNIMO 1 HORA de intervalo.
 *
 * A jornada do dia é a soma das horas trabalhadas (bruto menos intervalos), conforme o modelo
 * de dados atual (calcularHorasTrabalhadasDia). Mensagens EXATAS definidas pelo usuário.
 */

export const MSG_INTERVALO_ATE_4H = 'Jornada de até 4 horas: não há intervalo obrigatório'
export const MSG_INTERVALO_ACIMA_4H =
  'Jornada acima de 4 horas: obrigatório pelo menos 15 minutos de intervalo'
export const MSG_INTERVALO_ACIMA_6H =
  'Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo'

/** Aviso amarelo exibido na coluna de Alertas quando o dia tem justificativa e o intervalo ficou abaixo do mínimo CLT. */
export const MSG_INTERVALO_ABAIXO_MINIMO_CLT = 'Intervalo abaixo do mínimo CLT'

/** Dia com justificativa não pode ter o salvamento RECUSADO pelo bloqueio de intervalo (regra de todas as lojas). */
function ehDiaJustificado(lanc: Partial<PontoLancamentoDiario>): boolean {
  return (
    lanc.tipo_dia === 'falta_justificada' ||
    (lanc.tipo_atestado !== undefined && String(lanc.tipo_atestado || '').trim() !== '') ||
    (lanc.atestado_dias !== undefined && Number(lanc.atestado_dias || 0) > 0) ||
    (lanc.horas_justificadas_minutos !== undefined &&
      Number(lanc.horas_justificadas_minutos || 0) > 0)
  )
}

export interface ResultadoValidacaoIntervaloCLT {
  /** true quando o salvamento/fechamento deve ser BLOQUEADO */
  bloqueado: boolean
  /** mensagem exata do bloqueio (15min ou 1h) quando bloqueado */
  mensagem: string
  /** aviso informativo (até 4h sem intervalo) — nunca bloqueia */
  aviso: string | null
  /** jornada líquida do dia em minutos (trabalhado) */
  jornadaMinutos: number
  /** total de minutos de intervalo lançado no dia */
  intervaloMinutos: number
}

/**
 * Valida o intervalo intrajornada de UM dia conforme a CLT.
 * Retorna bloqueado=true quando o intervalo lançado é menor que o mínimo da faixa da jornada.
 */
export function validarIntervaloCLT(
  lanc: Partial<PontoLancamentoDiario>,
  tipoJornada?: TipoJornadaPonto,
  escala?: string,
  _dataIso?: string,
): ResultadoValidacaoIntervaloCLT {
  const { trabalhadoMinutos, intervaloTotalMinutos, incompleto } = calcularHorasTrabalhadasDia(lanc)

  // Batida incompleta (só entrada ou só saída): nada a validar de intervalo aqui
  if (incompleto || (trabalhadoMinutos <= 0 && intervaloTotalMinutos <= 0)) {
    return {
      bloqueado: false,
      mensagem: '',
      aviso: null,
      jornadaMinutos: trabalhadoMinutos,
      intervaloMinutos: intervaloTotalMinutos,
    }
  }

  // REGRA DO USUÁRIO (Ana Clara L11, dia 02/12): dia com tipo_dia
  // 'falta_justificada' (ou com atestado / horas abonadas) NUNCA tem o salvamento
  // RECUSADO pelo bloqueio de intervalo. As batidas reais são salvas; o intervalo
  // abaixo do mínimo vira AVISO AMARELO na coluna de Alertas (o retorno segue
  // bloqueado=false e a inconsistência amarela é gerada pelo motor de recálculo,
  // que vê o mesmo flag). Vale para TODAS as lojas (validador compartilhado), e
  // a regra CLT dos dias de trabalho normal SEM justificativa permanece intacta.
  if (ehDiaJustificado(lanc) && intervaloTotalMinutos > 0) {
    const minimoFaixa =
      tipoJornada === '6h'
        ? trabalhadoMinutos <= 7 * 60
          ? 15
          : 60
        : trabalhadoMinutos <= 6 * 60
          ? 15
          : 60
    if (intervaloTotalMinutos < minimoFaixa) {
      return {
        bloqueado: false,
        mensagem: '',
        aviso: MSG_INTERVALO_ABAIXO_MINIMO_CLT,
        jornadaMinutos: trabalhadoMinutos,
        intervaloMinutos: intervaloTotalMinutos,
      }
    }
  }

  // Faixa 1: jornada do dia ATÉ 4 horas -> não há intervalo obrigatório (só aviso, nunca bloqueio)
  if (trabalhadoMinutos <= 4 * 60) {
    const aviso = intervaloTotalMinutos <= 0 ? MSG_INTERVALO_ATE_4H : null
    return {
      bloqueado: false,
      mensagem: '',
      aviso,
      jornadaMinutos: trabalhadoMinutos,
      intervaloMinutos: intervaloTotalMinutos,
    }
  }

  // ESCALA 5x2 (todos os regimes, regra permanente decidida pelo usuário em 28/12/2026):
  // - até 7h trabalhadas: basta lanche (mínimo 15 min; 30 min de lanche é válido);
  // - acima de 7h trabalhadas: 1 hora de almoço obrigatória, sem exceção.
  // Não há data de vigência para esta regra.
  if (normalizarEscalaPonto(escala) === '5x2') {
    const limite = trabalhadoMinutos <= 7 * 60 ? 15 : 60
    const bloqueado = intervaloTotalMinutos < limite
    return {
      bloqueado,
      mensagem: bloqueado ? (limite === 15 ? MSG_INTERVALO_ACIMA_4H : MSG_INTERVALO_ACIMA_6H) : '',
      aviso: null,
      jornadaMinutos: trabalhadoMinutos,
      intervaloMinutos: intervaloTotalMinutos,
    }
  }

  // EXCEÇÃO JORNADA 6h (escalas que não são 5x2):
  // - até 7h trabalhadas: intervalo de 15 a 30 minutos é VÁLIDO (bloqueia somente abaixo de 15 min);
  // - acima de 7h: 1 hora de almoço obrigatória.
  if (String(tipoJornada || '') === '6h') {
    if (trabalhadoMinutos <= 7 * 60) {
      const bloqueado = intervaloTotalMinutos < 15
      return {
        bloqueado,
        mensagem: bloqueado ? MSG_INTERVALO_ACIMA_4H : '',
        aviso: null,
        jornadaMinutos: trabalhadoMinutos,
        intervaloMinutos: intervaloTotalMinutos,
      }
    }
    const bloqueado = intervaloTotalMinutos < 60
    return {
      bloqueado,
      mensagem: bloqueado ? MSG_INTERVALO_ACIMA_6H : '',
      aviso: null,
      jornadaMinutos: trabalhadoMinutos,
      intervaloMinutos: intervaloTotalMinutos,
    }
  }

  // Faixa 2: acima de 4h até 6h -> mínimo 15 minutos
  if (trabalhadoMinutos <= 6 * 60) {
    const bloqueado = intervaloTotalMinutos < 15
    return {
      bloqueado,
      mensagem: bloqueado ? MSG_INTERVALO_ACIMA_4H : '',
      aviso: null,
      jornadaMinutos: trabalhadoMinutos,
      intervaloMinutos: intervaloTotalMinutos,
    }
  }

  // Faixa 3: acima de 6h -> mínimo 1 hora
  const bloqueado = intervaloTotalMinutos < 60
  return {
    bloqueado,
    mensagem: bloqueado ? MSG_INTERVALO_ACIMA_6H : '',
    aviso: null,
    jornadaMinutos: trabalhadoMinutos,
    intervaloMinutos: intervaloTotalMinutos,
  }
}

/**
 * Valida TODOS os dias de uma grade (linha por linha). Retorna a lista de dias bloqueados
 * com a mensagem exata correspondente. Usada por salvarGradePonto, fecharFolhaPonto e
 * editarFolhaPontoAdmin — e pela grade (gestor e colaborador) que já recalcula via
 * recalcularEValidarGrade.
 */
export function validarIntervalosCLTGrade(
  lancamentos: Partial<PontoLancamentoDiario>[],
  tipoJornada?: TipoJornadaPonto,
  escala?: string,
): { data: string; diaSemana: string; mensagem: string }[] {
  const bloqueios: { data: string; diaSemana: string; mensagem: string }[] = []
  for (const lanc of lancamentos || []) {
    const r = validarIntervaloCLT(
      lanc,
      tipoJornada,
      escala,
      lanc.data ? String(lanc.data).split(/[T\s]/)[0] : undefined,
    )
    if (r.bloqueado) {
      bloqueios.push({
        data: lanc.data ? String(lanc.data).split(/[T\s]/)[0] : '',
        diaSemana: lanc.dia_semana || '',
        mensagem: r.mensagem,
      })
    }
  }
  return bloqueios
}

/**
 * Monta a mensagem de erro consolidada para exibir ao usuário quando há bloqueio de intervalo.
 */
export function montarMensagemBloqueioIntervalos(
  bloqueios: { data: string; diaSemana: string; mensagem: string }[],
): string {
  return bloqueios
    .map(
      (b) =>
        `${b.data ? b.data.split('-').reverse().join('/') : 'dia'}${b.diaSemana ? ` (${b.diaSemana})` : ''}: ${b.mensagem}`,
    )
    .join(' | ')
}
