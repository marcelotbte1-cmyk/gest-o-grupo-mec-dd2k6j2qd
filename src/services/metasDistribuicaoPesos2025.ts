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
 *
 * EXCEÇÃO NATAL (dezembro): para datas de dezembro dentro de ±7 dias de 25/12
 * (18 a 31/12), o mapeamento é por DISTÂNCIA em relação a 25/12 e não posicional,
 * preservando a estação de Natal: dias ANTES de 25/12 mapeiam para a data de 2025
 * com a mesma distância antes de 25/12/2025 (24/12→24/12) e dias DEPOIS com a
 * mesma distância depois de 25/12/2025 (26/12→26/12). Quando o alvo de 2025 é
 * DOMINGO, desloca +1 dia para preservar o dia da semana (21/12/2026 seg→22/12/2025
 * seg; 28/12/2026 seg→29/12/2025 seg) — o pico pré-Natal nunca vaza para a
 * semana pós-Natal e vice-versa. O próprio 25/12 não é mapeado (fica fechado,
 * sem base histórica).
 * Se a data-alvo de 2025 não existir na competência histórica, cai no
 * comportamento posicional atual.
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

  const datasHistoricas = new Set(dataHistoricaPorChave.keys())
  const [anoFutStr, mesFutStr] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  const [anoHistStr] = competenciaHistorica.split('-').map((v) => parseInt(v, 10))

  for (const [dataFutura, chave] of chavePorDataFutura.entries()) {
    // Exceção Natal: dezembro, dias 18 a 31, mapeamento por distância de 25/12
    if (mesFutStr === 12 && anoFutStr === anoHistStr + 1) {
      const diaFut = parseInt(dataFutura.substring(8, 10), 10)
      if (diaFut >= 18 && diaFut <= 31) {
        if (diaFut !== 25) {
          const alvoDia = 25 + (diaFut - 25) // preserva sinal e distância
          let alvo = `${anoHistStr}-12-${String(alvoDia).padStart(2, '0')}`
          if (alvoDia >= 1 && alvoDia <= 31) {
            // Alvo caindo em DOMINGO em 2025-12 desloca +1 dia para preservar o
            // dia da semana do mês futuro (o Natal muda de dia da semana entre
            // os anos): 21/12/2026 (seg) → 22/12/2025 (seg); 28/12/2026 (seg)
            // → 29/12/2025 (seg). 24/12 e 26/12 não são domingo e ficam fixos.
            const wdAlvo = new Date(Date.UTC(anoHistStr, 11, alvoDia, 12)).getUTCDay()
            if (wdAlvo === 0 && alvoDia + 1 <= 31) {
              alvo = `${anoHistStr}-12-${String(alvoDia + 1).padStart(2, '0')}`
            }
          }
          if (datasHistoricas.has(alvo)) mapa.set(dataFutura, alvo)
        }
        continue // 25/12 e alvos fora do mês histórico seguem sem mapeamento especial
      }
    }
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
