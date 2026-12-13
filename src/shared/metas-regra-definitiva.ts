/**
 * REGRA DEFINITIVA das metas diárias MeC/Cacau — FONTE ÚNICA no app (0.0.938).
 * Espelhada na migração 0338 (pocketbase/migrations) — o JSVM não importa
 * módulos de src/, os dois lados NUNCA podem divergir.
 *
 * Regra permanente do usuário:
 *   (1) Dia equivalente de 2026 = MESMO DIA DA SEMANA do mesmo mês de 2025,
 *       deslocado pela diferença de calendário (ex.: 06/12/2026 domingo herda
 *       o peso do domingo 07/12/2025, NUNCA do sábado 06/12/2025).
 *   (2) ANCORAGEM de feriados fixos (janela 15/12 → 10/01): PRÉ-NATAL, dia a
 *       N dias de 25/12 (ou de 01/01) herda o dia a N dias de 25/12/01-01 de
 *       2025; PÓS-NATAL (dias ≥ 27/12), a semana inteira desloca +1 dia —
 *       27/12/2026 herda 28/12/2025, 28/12/2026 herda 29/12/2025, … (a
 *       semana pós-Natal de 2026 começa no domingo 27/12; a de 2025 começa
 *       no domingo 28/12) — o pico pré-Natal NUNCA vaza para a semana
 *       pós-Natal e o 'Dia sem movimento/fechado' de 2025 FECHA o dia de 2026.
 *   (3) Dia de 2026 sem par em 2025: peso = MÉDIA das 3 ÚLTIMAS ocorrências
 *       daquele mesmo dia da semana no mês de 2025.
 *   (4) RESÍDUO: sobra/falta para cravar a meta mensal dividida pelo número
 *       de dias do mês e somada IGUAL em TODOS os dias. Soma 01→31 = meta
 *       mensal centavo a centavo.
 *   (5) peso_dia persistido = peso efetivamente usado; tickets =
 *       round(meta_fat_dia ÷ TM meta do mês); TM do dia = TM meta do mês.
 *   (6) FECHAMENTO: o dia equivalente de 2025 MANDA — se o domingo/feriado
 *       equivalente de 2025 teve realizado > 0 OU meta > 0, o dia de 2026
 *       herda peso/meta normalmente (loja de Rua que abriu em 2025 abre em
 *       2026). Só fica fechado/zerado o dia que em 2025 foi fechado de
 *       verdade (sem realizado e sem meta — 'Dia sem movimento/fechado').
 *       SUBSTITUI qualquer tabela fixa 'shopping abre, rua fecha': L01/L06
 *       abrirem em domingo é consequência, não regra separada; só L11 tem
 *       folga_semanal como regra própria.
 */

export interface DiaFonte2025 {
  /** dia do mês (1-31) de 2025 */
  dia: number
  /** mês (1-12) de 2025 */
  mes: number
  /** realizado de faturamento do dia em 2025 */
  realizado: number
  /** de onde veio o peso: par exato mesmo dia da semana, ancorado em feriado, média das 3 últimas ou vizinhos */
  origem: 'exato' | 'ancorado' | 'media3' | 'vizinhos' | 'sem-base'
}

export interface ResultadoPesoDia {
  /** peso bruto proporcional (realizado de 2025, ou média, ou 0) */
  pesoBruto: number
  /** dia/mês de 2025 que forneceu o peso (quando houver par único) */
  parDia?: number
  parMes?: number
  origem: DiaFonte2025['origem']
  /** texto legível para relatório/log (ex.: "07/12 (domingo de 2025)") */
  detalhe: string
}

function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** Dia da semana JS: 0=Domingo..6=Sábado */
export function diaSemanaDe(ano: number, mes: number, dia: number): number {
  return new Date(ano, mes - 1, dia).getDay()
}

export const NOMES_DIA_SEMANA = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
]

/**
 * Distância em DIAS assinada ao feriado fixo mais próximo (25/12 ou 01/01):
 * negativa = antes do feriado, positiva = depois. null = fora da janela de
 * ancoragem (15/12 → 10/01).
 */
export function distanciaFeriadoFixo(ano: number, mes: number, dia: number): number | null {
  if (mes === 12 && dia >= 15 && dia <= 31) return dia - 25
  if (mes === 1 && dia >= 1 && dia <= 10) return dia - 1
  return null
}

/**
 * Etapa (1) da regra: dia de 2025 com o MESMO DIA DA SEMANA, priorizando o
 * par exato (mesmo dia do mês), depois deslize de 1-2 dias.
 */
export function encontrarParMesmoDiaSemana(
  ano26: number,
  mes: number,
  dia26: number,
  realizado25: Record<number, number>,
  diasNoMes25: number,
): ResultadoPesoDia | null {
  const dsw26 = diaSemanaDe(ano26, mes, dia26)
  const diasNoMes26 = new Date(ano26, mes, 0).getDate()

  // par exato: mesmo dia do mês, se cair no mesmo dia da semana e tem realizado
  if (dia26 <= diasNoMes25) {
    const r = realizado25[dia26] || 0
    if (r > 0 && diaSemanaDe(2025, mes, dia26) === dsw26) {
      return {
        pesoBruto: r,
        parDia: dia26,
        parMes: mes,
        origem: 'exato',
        detalhe: `${dia26}/${mes} de 2025 (mesmo dia da semana)`,
      }
    }
  }

  // ancoragem por feriado fixo (janela 15/12 → 10/01) — TEM PRIORIDADE sobre o deslize
  const distFeriado = distanciaFeriadoFixo(ano26, mes, dia26)
  if (distFeriado !== null) {
    if (mes === 12) {
      // PÓS-NATAL: a semana pós-Natal desloca +1 dia (27/12/2026 → 28/12/2025);
      // 31/12 sem par em dez/2025 gruda no último dia (31/12/2025).
      const diaAnc = dia26 >= 27 ? Math.min(dia26 + 1, diasNoMes25) : 25 + distFeriado
      if (diaAnc >= 1 && diaAnc <= 31) {
        const r = realizado25[diaAnc] || 0
        if (r > 0) {
          return {
            pesoBruto: r,
            parDia: diaAnc,
            parMes: 12,
            origem: 'ancorado',
            detalhe: `${diaAnc}/12 de 2025 (ancorado no Natal, dist ${distFeriado > 0 ? '+' : ''}${distFeriado} dia(s))`,
          }
        }
      }
    } else if (mes === 1) {
      const diaAnc = 1 + distFeriado
      const r = realizado25[diaAnc] || 0
      if (r > 0) {
        return {
          pesoBruto: r,
          parDia: diaAnc,
          parMes: 1,
          origem: 'ancorado',
          detalhe: `${diaAnc}/1 de 2025 (ancorado no Ano Novo, dist ${distFeriado > 0 ? '+' : ''}${distFeriado} dia(s))`,
        }
      }
    }
  }

  // deslize de 1-2 dias: mesmo dia da semana mais próximo
  for (const ds of [1, 2]) {
    const candMais = dia26 + ds
    const candMenos = dia26 - ds
    if (
      candMais <= diasNoMes25 &&
      diaSemanaDe(2025, mes, candMais) === dsw26 &&
      (realizado25[candMais] || 0) > 0
    ) {
      return {
        pesoBruto: realizado25[candMais],
        parDia: candMais,
        parMes: mes,
        origem: 'exato',
        detalhe: `${candMais}/${mes} de 2025 (mesmo dia da semana, deslize de ${ds} dia)`,
      }
    }
    if (
      candMenos >= 1 &&
      diaSemanaDe(2025, mes, candMenos) === dsw26 &&
      (realizado25[candMenos] || 0) > 0
    ) {
      return {
        pesoBruto: realizado25[candMenos],
        parDia: candMenos,
        parMes: mes,
        origem: 'exato',
        detalhe: `${candMenos}/${mes} de 2025 (mesmo dia da semana, deslize de ${ds} dia)`,
      }
    }
  }

  return null
}

/**
 * Etapa (3) da regra: MÉDIA dos realizados das 3 ÚLTIMAS ocorrências do
 * MESMO dia da semana no mês de 2025.
 */
export function media3UltimasOcorrencias(
  mes: number,
  dia26: number,
  ano26: number,
  realizado25: Record<number, number>,
  diasNoMes25: number,
): ResultadoPesoDia | null {
  const dsw26 = diaSemanaDe(ano26, mes, dia26)
  const ocorrencias: number[] = []
  for (let d = diasNoMes25; d >= 1 && ocorrencias.length < 3; d--) {
    if (diaSemanaDe(2025, mes, d) === dsw26 && (realizado25[d] || 0) > 0) {
      ocorrencias.push(d)
    }
  }
  if (ocorrencias.length === 0) return null
  const soma = ocorrencias.reduce((acc, d) => acc + (realizado25[d] || 0), 0)
  return {
    pesoBruto: soma / ocorrencias.length,
    parDia: ocorrencias[0],
    parMes: mes,
    origem: 'media3',
    detalhe: `média das ${ocorrencias.length} últimas ${NOMES_DIA_SEMANA[dsw26]} (${ocorrencias.join(', ')})`,
  }
}

/**
 * Etapa de segurança: média dos vizinhos com base em 2025 (±3 dias, mesmo mês).
 */
export function mediaVizinhosComBase(
  dia26: number,
  realizado25: Record<number, number>,
  diasNoMes25: number,
): ResultadoPesoDia | null {
  let soma = 0
  let qtd = 0
  for (let dv = -3; dv <= 3; dv++) {
    if (dv === 0) continue
    const dv2 = dia26 + dv
    if (dv2 < 1 || dv2 > diasNoMes25) continue
    const rv = realizado25[dv2] || 0
    if (rv > 0) {
      soma += rv
      qtd++
    }
  }
  if (qtd === 0) return null
  return {
    pesoBruto: soma / qtd,
    origem: 'vizinhos',
    detalhe: `média de ${qtd} vizinhos de 2025 (±3 dias)`,
  }
}

/**
 * Data equivalente de 2025 para o FECHAMENTO (etapa 6), independente de
 * realizado: par exato (mesmo dia caindo no mesmo dia da semana), ANCORAGEM
 * PÓS-NATAL obrigatória (dias ≥ 27/12 herdam a semana pós-Natal de 2025, +1
 * dia — 27/12/2026 → 28/12/2025), ancorado no feriado fixo (15/12 → 10/01)
 * e deslize de 1-2 dias. null = sem par.
 */
export function encontrarDataEquivalente2025(
  ano26: number,
  mes: number,
  dia26: number,
): { mes25: number; dia25: number } | null {
  const diasNoMes25 = new Date(2025, mes, 0).getDate()
  const dsw26 = diaSemanaDe(ano26, mes, dia26)
  if (dia26 <= diasNoMes25 && diaSemanaDe(2025, mes, dia26) === dsw26) {
    return { mes25: mes, dia25: dia26 }
  }
  if (mes === 12 && dia26 >= 27) {
    // PÓS-NATAL: herda a SEMANA pós-Natal de 2025 (+1 dia) — nunca o pico pré-Natal
    return { mes25: 12, dia25: Math.min(dia26 + 1, diasNoMes25) }
  }
  const dist = distanciaFeriadoFixo(ano26, mes, dia26)
  if (dist !== null) {
    if (mes === 12) {
      const d = 25 + dist
      if (d >= 1 && d <= 31) return { mes25: 12, dia25: d }
    } else {
      const d = 1 + dist
      if (d >= 1 && d <= 31) return { mes25: 1, dia25: d }
    }
  }
  for (const ds of [1, 2]) {
    const mais = dia26 + ds
    const menos = dia26 - ds
    if (mais <= diasNoMes25 && diaSemanaDe(2025, mes, mais) === dsw26) {
      return { mes25: mes, dia25: mais }
    }
    if (menos >= 1 && diaSemanaDe(2025, mes, menos) === dsw26) {
      return { mes25: mes, dia25: menos }
    }
  }
  return null
}

/**
 * Etapa (6) — FECHAMENTO: o dia equivalente de 2025 MANDA. Um dia de 2026
 * (domingo/feriado) só fica fechado/zerado quando o equivalente de 2025 foi
 * fechado de verdade: realizado = 0 E meta = 0 (ex. 'Dia sem movimento/
 * fechado'). Se o equivalente de 2025 teve realizado > 0 OU meta > 0, o dia
 * de 2026 abre e herda peso/meta normalmente — loja de Rua que abriu em
 * 2025 abre em 2026. SUBSTITUI qualquer tabela fixa 'shopping abre, rua
 * fecha' (só L11 tem folga_semanal como regra própria, fora daqui).
 */
export function diaFechadoPeloEquivalente2025(realizado25: number, meta25: number): boolean {
  return !((Number(realizado25) || 0) > 0 || (Number(meta25) || 0) > 0)
}

/**
 * Calcula o peso BRUTO de UM dia de 2026 a partir da base 2025 (etapas 1, 2
 * e 3 da regra). Retornar pesoBruto=0 e origem='sem-base' quando não há base.
 */
export function calcularPesoDia(
  ano26: number,
  mes: number,
  dia26: number,
  realizado25: Record<number, number>,
  diasNoMes25: number,
): ResultadoPesoDia {
  const par = encontrarParMesmoDiaSemana(ano26, mes, dia26, realizado25, diasNoMes25)
  if (par && par.pesoBruto > 0) return par

  const m3 = media3UltimasOcorrencias(mes, dia26, ano26, realizado25, diasNoMes25)
  if (m3) return m3

  const viz = mediaVizinhosComBase(dia26, realizado25, diasNoMes25)
  if (viz) return viz

  return { pesoBruto: 0, origem: 'sem-base', detalhe: 'SEM base 2025' }
}

/**
 * Etapa (4): RESÍDUO = meta mensal − soma provisória, dividido IGUALMENTE
 * entre todos os dias abertos NÃO preservados, centavo a centavo. Retorna os
 * valores finais por dia e o total aplicado por dia (para conferência).
 */
export function aplicarResiduoIgual(
  valoresProvisorios: Record<number, number>,
  metaMensal: number,
  diasAbertosNaoPreservados: number[],
): { valoresFinais: Record<number, number>; residuoTotal: number } {
  const valoresFinais = { ...valoresProvisorios }
  const somaProvisoria = Object.values(valoresProvisorios).reduce((a, b) => a + b, 0)
  const residuo = round2(metaMensal - round2(somaProvisoria))
  if (residuo === 0 || diasAbertosNaoPreservados.length === 0) {
    return { valoresFinais, residuoTotal: 0 }
  }

  const n = diasAbertosNaoPreservados.length
  const centavos = Math.round(residuo * 100)
  const sinal = centavos < 0 ? -1 : 1
  const abs = Math.abs(centavos)
  const parteCent = Math.floor(abs / n)
  let resto = abs - parteCent * n

  for (const dia of diasAbertosNaoPreservados) {
    let inc = (parteCent / 100) * sinal
    if (resto > 0) {
      inc += 0.01 * sinal
      resto--
    }
    valoresFinais[dia] = round2((valoresFinais[dia] || 0) + inc)
  }
  return { valoresFinais, residuoTotal: residuo }
}

/**
 * Etapa (5): peso final persistido = peso EFETIVAMENTE usado (meta do dia ÷
 * meta mensal × 100, 8 casas). Tickets do dia = round(meta ÷ TM do mês).
 */
export function calcularPesoPersistido(metaDia: number, metaMensal: number): number {
  if (!(metaMensal > 0)) return 0
  // 8 casas: com 4 casas o erro do peso contra metas mensais grandes (ex.
  // R$ 1,5 mi) chega a R$ 0,75 — derruba a conferência peso × mensal = meta.
  return Math.round((metaDia / metaMensal) * 100 * 1e8) / 1e8
}

export function calcularTicketsDia(metaDia: number, tmMes: number): number {
  if (!(tmMes > 0) || !(metaDia > 0)) return 0
  return Math.round(metaDia / tmMes)
}

/** Conferência obrigatória: soma dos dias = meta mensal (centavo a centavo). */
export function conferirSomaMensal(
  metasDiarias: Record<number, number>,
  metaMensal: number,
): { ok: boolean; soma: number; diferenca: number } {
  const soma = round2(Object.values(metasDiarias).reduce((a, b) => a + b, 0))
  const diferenca = round2(soma - round2(metaMensal))
  return { ok: Math.abs(diferenca) < 0.005, soma, diferenca }
}
