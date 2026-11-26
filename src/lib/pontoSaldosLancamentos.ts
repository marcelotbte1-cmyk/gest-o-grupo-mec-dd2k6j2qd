import type {
  PontoLancamentoDiario,
  PontoLojaHorario,
  PontoCampanha,
  TipoJornadaPonto,
} from '@/types'
import { recalcularEValidarGrade } from '@/lib/pontoCalculos'

/**
 * Soma apenas os lançamentos do mês (sem saldo inicial manual), no mesmo
 * critério de recalcularEValidarGrade (banco normal x feriado). Usada onde o
 * memo do ciclo ainda não existe (ex.: salvarSaldoInicial na grade da folha).
 */
export function calcularSaldosLancamentos(
  lancamentos: PontoLancamentoDiario[],
  tipoJornada: TipoJornadaPonto,
  isLojaShopping: boolean,
  horarioConfigLoja?: PontoLojaHorario | null,
  campanhasLoja: PontoCampanha[] = [],
  sabadoSemLimite4h = false,
  jornada440 = false,
): { saldoNormal: number; saldoFeriado: number } {
  if (!lancamentos || lancamentos.length === 0) {
    return { saldoNormal: 0, saldoFeriado: 0 }
  }
  const { saldoNormalMinutos, saldoFeriadoMinutos } = recalcularEValidarGrade(
    lancamentos,
    tipoJornada,
    isLojaShopping,
    horarioConfigLoja,
    campanhasLoja,
    sabadoSemLimite4h,
    jornada440,
  )
  return { saldoNormal: saldoNormalMinutos, saldoFeriado: saldoFeriadoMinutos }
}
