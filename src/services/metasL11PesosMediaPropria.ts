import pb from '@/lib/pocketbase/client'
import type { MetaDistribuicaoDiaria } from '@/types'

/**
 * Pesos diários da L11 (id wluuao2jw3ilwbn, Loja de Rua inaugurada em jun/26):
 * a loja NÃO tem referência 2025 e fica SEM fallback de outra loja. Os pesos
 * são calculados a partir da MÉDIA DO REALIZADO PRÓPRIO dos últimos 3 meses
 * com realizado disponível (ex.: ago, set e out/2026): para cada dia da semana,
 * peso = média do realizado daquele dia da semana nos 3 meses ÷ total do
 * período, normalizado para somar 100% no mês-alvo. Domingos de loja de rua
 * fechada ficam com peso 0.
 */
export const LOJA_L11_ID = 'wluuao2jw3ilwbn'

export interface PesosMediaPropria {
  pesos: Record<number, number> // 0=Dom .. 6=Sáb (peso bruto relativo)
  mesesUsados: string[]
  totalPeriodo: number
  temBase: boolean
}

/** Busca os últimos meses com realizado próprio da loja (até `qtdeMeses`), retroagindo a partir do mês anterior ao alvo. */
export async function carregarUltimosMesesComRealizado(
  lojaId: string,
  competenciaAlvo: string,
  qtdeMeses = 3,
): Promise<Map<string, Partial<MetaDistribuicaoDiaria>[]>> {
  const resultado = new Map<string, Partial<MetaDistribuicaoDiaria>[]>()
  const [anoA, mesA] = competenciaAlvo.split('-').map((v) => parseInt(v, 10))
  let ano = anoA
  let mes = mesA - 1

  // Retroage até 24 meses procurando os últimos N meses com realizado próprio
  for (let tentativa = 0; tentativa < 24 && resultado.size < qtdeMeses; tentativa++) {
    if (mes === 0) {
      mes = 12
      ano--
    }
    const comp = `${ano}-${String(mes).padStart(2, '0')}`
    let dias: Partial<MetaDistribuicaoDiaria>[] = []
    try {
      dias = await pb
        .collection('metas_distribuicao_diaria')
        .getFullList<Partial<MetaDistribuicaoDiaria>>({
          filter: `loja_id = '${lojaId}' && competencia = '${comp}' && realizado_faturamento_dia > 0`,
          sort: 'data',
        })
    } catch {
      // Sem dados/erro de rede: segue para o mês anterior
    }
    if (dias.length > 0) resultado.set(comp, dias)
    mes--
  }

  return resultado
}

/** Soma o realizado por dia da semana a partir dos meses carregados. */
function somarRealizadoPorDiaSemana(meses: Map<string, Partial<MetaDistribuicaoDiaria>[]>): {
  soma: number[]
  ocorrencias: number[]
  totalPeriodo: number
  mesesUsados: string[]
} {
  const soma = [0, 0, 0, 0, 0, 0, 0]
  const ocorrencias = [0, 0, 0, 0, 0, 0, 0]
  const mesesUsados: string[] = []
  let totalPeriodo = 0

  for (const [comp, dias] of meses) {
    let somaMes = 0
    const somasMes = [0, 0, 0, 0, 0, 0, 0]
    const ocorrMes = [0, 0, 0, 0, 0, 0, 0]
    for (const item of dias) {
      if (!item.data) continue
      const [y, m, d] = item.data
        .substring(0, 10)
        .split('-')
        .map((v) => parseInt(v, 10))
      const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
      const venda = Number(item.realizado_faturamento_dia) || 0
      if (venda > 0) {
        somasMes[dow] += venda
        ocorrMes[dow] += 1
        somaMes += venda
      }
    }
    if (somaMes > 0) {
      for (let d = 0; d < 7; d++) {
        soma[d] += somasMes[d]
        ocorrencias[d] += ocorrMes[d]
      }
      totalPeriodo += somaMes
      mesesUsados.push(comp)
    }
  }

  return { soma, ocorrencias, totalPeriodo, mesesUsados }
}

/**
 * Calcula os pesos diários da L11 pela média do realizado PRÓPRIO dos últimos
 * 3 meses com realizado disponível (sem fallback de outra loja). Domingo fica
 * com peso 0 (loja de Rua fechada).
 */
export async function calcularPesosDiasSemanaMediaPropriaL11(
  competenciaAlvo: string,
): Promise<PesosMediaPropria> {
  const meses = await carregarUltimosMesesComRealizado(LOJA_L11_ID, competenciaAlvo, 3)
  const { soma, ocorrencias, totalPeriodo, mesesUsados } = somarRealizadoPorDiaSemana(meses)

  const pesos: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }
  let temBase = false
  if (totalPeriodo > 0) {
    for (let d = 1; d <= 6; d++) {
      const media = ocorrencias[d] > 0 ? soma[d] / ocorrencias[d] : 0
      pesos[d] = Math.round((media / totalPeriodo) * 100 * 10000) / 10000
      if (pesos[d] > 0) temBase = true
    }
  }
  pesos[0] = 0 // Domingo: loja de Rua fechada

  return { pesos, mesesUsados, totalPeriodo, temBase }
}

/** Indica se a loja é a L11, sem base 2025 (pesos pela média do próprio realizado). */
export function ehLojaSemReferencia2025(lojaId: string): boolean {
  return lojaId === LOJA_L11_ID
}
