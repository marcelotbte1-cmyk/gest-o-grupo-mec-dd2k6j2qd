/**
 * REGRA DEFINITIVA das metas diárias — fonte única da lógica compartilhada.
 *
 * Espelha a migração 0337 (reconstrução de 2026) para que QUALQUER competência
 * nova gerada pelo código (ex.: jan/2027) use EXATAMENTE a mesma regra:
 *
 *   peso_dia = realizado(ano anterior, dia equivalente) ÷ realizado(ano anterior, mês)
 *   meta_X_dia = meta mensal × peso_dia, com resíduo de arredondamento no
 *   ÚLTIMO dia aberto (soma = meta mensal, centavo a centavo)
 *   meta_tickets_dia = round(meta_fat_dia ÷ TM meta do mês); TM do dia = TM meta do mês
 *
 * Dia equivalente = MESMO DIA DO MÊS do ano anterior (ex.: 02/01/2027 ↔
 * 02/01/2026): a mesma distância aos feriados fixos 25/12 e 01/01. NUNCA a
 * N-ésima ocorrência do dia da semana — regra antiga que deslizava ~1 semana
 * nos feriados fixos (dias pós-Ano Novo herdavam o pico pré-Natal de dezembro).
 * Exceção vigente: loja sem base do ano anterior próprio (L11) usa média do
 * realizado próprio dos últimos 3 meses — tratada nos chamadores.
 */

/** Competência do ano anterior no mesmo mês: '2027-01' → '2026-01'. */
export function competenciaAnoAnterior(competencia: string): string {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = String(parseInt(mesStr, 10)).padStart(2, '0')
  return `${ano - 1}-${mes}`
}

/**
 * Data equivalente (MESMO DIA DO MÊS) do dia `dia` da competência futura na
 * competência histórica do ano anterior. Retorna null quando o dia não existe
 * no mês histórico (ex.: 29/02 em ano não bissexto) — o chamador aplica o
 * fallback acordado (média do mês histórico).
 */
export function dataEquivalenteMesmoDia(
  competenciaFutura: string,
  dia: number,
  totalDiasMesHistorico: number,
): string | null {
  const anoAnt = competenciaAnoAnterior(competenciaFutura)
  if (dia < 1 || dia > totalDiasMesHistorico) return null
  return `${anoAnt}-${competenciaFutura.substring(5, 7)}-${String(dia).padStart(2, '0')}`
}
