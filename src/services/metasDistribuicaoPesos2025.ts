import type { MetaDistribuicaoDiaria } from '@/types'
import { obterPesosDiarios2025 } from './metasPesos2025'
import { formatarDataHoraGravacao } from './metasDistribuicaoFormat'

/**
 * Conexão entre a geração da Distribuição Diária por Histórico e os pesos diários
 * propostos por "Propor pesos com base em 2025" (gravados em configuracoes_loja).
 *
 * Quando existe uma proposta gravada para a MESMA competência futura, a geração
 * usa os pesos POR DATA (venda 2025 do dia posicionalmente equivalente × fator
 * gravado) em vez da régua por dia da semana.
 */

export interface PesosPropostosCarregados {
  competencia: string
  gravadoEm: string
  fator: number
  /** mapa data 'YYYY-MM-DD' (competência futura) → peso (venda 2025 do equivalente) */
  pesos: Record<string, number>
}

/**
 * Carrega os pesos diários propostos gravados na loja, SOMENTE quando a
 * competência gravada é exatamente a competência futura da geração.
 * Retorna null quando não há proposta, quando a competência difere ou quando
 * o mapa de pesos está vazio (nesse caso a geração segue o comportamento atual).
 */
export async function carregarPesosPropostosParaGeracao(
  lojaId: string,
  competenciaFutura: string,
): Promise<PesosPropostosCarregados | null> {
  try {
    const cfg = await obterPesosDiarios2025(lojaId, competenciaFutura)
    if (!cfg) return null
    if (!cfg.competencia || cfg.competencia !== competenciaFutura) return null
    if (!cfg.pesos || Object.keys(cfg.pesos).length === 0) return null
    return {
      competencia: cfg.competencia,
      gravadoEm: cfg.gravadoEm || '',
      fator: Number(cfg.fator) || 1,
      pesos: cfg.pesos,
    }
  } catch (err) {
    console.warn('Erro ao carregar pesos diários propostos para a geração:', err)
    return null
  }
}

/**
 * Mapa posicional data futura → data equivalente em 2025:
 * a Nª ocorrência do mesmo dia da semana no mês futuro corresponde à Nª
 * ocorrência do mesmo dia da semana no mês histórico (mesmo mês, ano anterior).
 * Dias sem equivalente (ex.: 5ª segunda) ficam fora do mapa.
 */
export function mapearDatasEquivalentes2025(
  competenciaFutura: string,
  competenciaHistorica: string,
): Map<string, string> {
  const mapa = new Map<string, string>()
  const montarChaves = (competencia: string) => {
    const [anoStr, mesStr] = competencia.split('-').map((v) => parseInt(v, 10))
    const totalDias = new Date(anoStr, mesStr, 0).getDate()
    const contador: Record<number, number> = {}
    const chavePorData = new Map<string, string>()
    for (let d = 1; d <= totalDias; d++) {
      const wd = new Date(Date.UTC(anoStr, mesStr - 1, d, 12)).getUTCDay()
      contador[wd] = (contador[wd] || 0) + 1
      const data = `${anoStr}-${String(mesStr).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      chavePorData.set(data, `${wd}:${contador[wd]}`)
    }
    return chavePorData
  }

  const chavePorDataFutura = montarChaves(competenciaFutura)
  const dataHistoricaPorChave = montarChaves(competenciaHistorica)

  const inversoHistorico = new Map<string, string>()
  for (const [data, chave] of dataHistoricaPorChave.entries()) {
    inversoHistorico.set(chave, data)
  }

  for (const [dataFutura, chave] of chavePorDataFutura.entries()) {
    const dataHist = inversoHistorico.get(chave)
    if (dataHist) mapa.set(dataFutura, dataHist)
  }
  return mapa
}

/**
 * Extrai o mapa data 'YYYY-MM-DD' → realizado de tickets de 2025 a partir dos
 * registros diários do mês histórico (mesma fonte usada na proposta de pesos).
 */
export function extrairTickets2025PorData(
  historicoDias: Partial<MetaDistribuicaoDiaria>[],
): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const item of historicoDias) {
    const data = (item.data || '').substring(0, 10)
    if (!data) continue
    const tks = Number(item.realizado_tickets_dia) || 0
    const atual = mapa.get(data)
    if (atual === undefined || tks > atual) mapa.set(data, tks)
  }
  return mapa
}

/**
 * Texto de origem dos pesos usado no resumo da prévia e nos avisos da geração.
 */
export function descreverOrigemPesosPropostos(resumo: {
  origemPesos?: string
  pesosPropostosGravadoEm?: string
}): string {
  if (resumo.origemPesos !== 'pesos_propostos_2025') {
    return 'Pesos históricos por dia da semana do ano anterior'
  }
  return `Pesos diários propostos com base em 2025 (gravados em ${formatarDataHoraGravacao(
    resumo.pesosPropostosGravadoEm,
  )})`
}

/**
 * Realizados do mês histórico por data: faturamento (maior registro por data, como na
 * proposta de pesos) e tickets do mesmo registro. Base do fallback de média para dias
 * sem equivalente posicional.
 */
export function extrairRealizadosHistoricoPorData(
  historicoDias: Partial<MetaDistribuicaoDiaria>[],
): {
  vendas: Map<string, number>
  tickets: Map<string, number>
} {
  const vendas = new Map<string, number>()
  const tickets = new Map<string, number>()
  for (const item of historicoDias) {
    const data = (item.data || '').substring(0, 10)
    if (!data) continue
    const val = Number(item.realizado_faturamento_dia) || 0
    const tks = Number(item.realizado_tickets_dia) || 0
    const atual = vendas.get(data)
    if (atual === undefined || val > atual) {
      vendas.set(data, val)
      tickets.set(data, tks)
    }
  }
  return { vendas, tickets }
}
