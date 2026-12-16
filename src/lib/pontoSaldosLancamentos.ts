import type {
  PontoLancamentoDiario,
  PontoLojaHorario,
  PontoCampanha,
  TipoJornadaPonto,
} from '@/types'
import { recalcularEValidarGrade, type EscalaPonto } from '@/lib/pontoCalculos'

/**
 * Soma apenas os lançamentos do mês (sem saldo inicial manual), no mesmo
 * critério de recalcularEValidarGrade (banco normal x feriado). Usada onde o
 * memo do ciclo ainda não existe (ex.: salvarSaldoInicial na grade da folha).
 * ESCALA + SEXO (Fase 2): repassados ao motor para o recálculo usar 5x2 ou
 * 12/36 conforme a loja da folha.
 */
export function calcularSaldosLancamentos(
  lancamentos: PontoLancamentoDiario[],
  tipoJornada: TipoJornadaPonto,
  isLojaShopping: boolean,
  horarioConfigLoja?: PontoLojaHorario | null,
  campanhasLoja: PontoCampanha[] = [],
  sabadoSemLimite4h = false,
  jornada440 = false,
  escala: EscalaPonto = '6x1',
  sexoColaborador?: string | null,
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
    undefined,
    escala,
    sexoColaborador,
  )
  return { saldoNormal: saldoNormalMinutos, saldoFeriado: saldoFeriadoMinutos }
}
