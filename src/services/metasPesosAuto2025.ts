import pb from '@/lib/pocketbase/client'
import {
  proporPesosComBase2025,
  salvarPesosDiarios2025,
  obterPesosDiarios2025,
  type ResultadoProposta2025,
} from './metasPesos2025'

/**
 * Pesos 2025 automáticos: quando a loja NÃO tem o registro 'pesos_diarios_2025'
 * em configuracoes_loja, mas TEM base 2025 própria em metas_distribuicao_diaria
 * (competência 2025-MM com realizado dia a dia), o gerador calcula os pesos
 * automaticamente e GRAVA o registro — o mesmo resultado do botão "Propor pesos
 * com base 2025". Depois disso o gerador usa o registro normalmente: o
 * Recalcular mantém os pesos VARIÁVEIS (fim do 4,35 chapado em L07/L08).
 *
 * - Lojas que JÁ têm pesos gravados: nunca toca (retorna null).
 * - Loja SEM base 2025 diária (ex.: L11, média do realizado próprio): nunca toca
 *   (semDadoDiario2025 = true em proporPesosComBase2025) — fallback de rua intacto.
 * - Idempotente: gravar e reler devolve o mesmo conjunto de pesos.
 */

export interface PesosAuto2025Resultado {
  gerado: boolean
  motivo: 'ja_tem_pesos' | 'gerado' | 'sem_base_2025' | 'erro'
  pesos?: Record<string, number>
}

export async function garantirPesosDiarios2025(
  lojaId: string,
  competencia: string,
): Promise<PesosAuto2025Resultado> {
  try {
    const existente = await obterPesosDiarios2025(lojaId, competencia)
    if (existente && existente.competencia === competencia && Object.keys(existente.pesos).length) {
      return { gerado: false, motivo: 'ja_tem_pesos' }
    }

    const proposta: ResultadoProposta2025 = await proporPesosComBase2025(lojaId, competencia)
    if (proposta.semDadoDiario2025) {
      // Sem base 2025 diária: não grava nada — comportamento atual mantido
      // (fallback de rua / média própria da L11).
      return { gerado: false, motivo: 'sem_base_2025' }
    }

    // Salvaguarda: somente grava se a proposta tiver pesos positivos abertos
    const temPesoAberto = proposta.dias.some((d) => !d.fechado && d.peso > 0)
    if (!temPesoAberto) {
      return { gerado: false, motivo: 'sem_base_2025' }
    }

    await salvarPesosDiarios2025(lojaId, proposta, undefined)
    return {
      gerado: true,
      motivo: 'gerado',
      pesos: Object.fromEntries(proposta.dias.map((d) => [d.data, d.peso])),
    }
  } catch (err) {
    console.warn('Erro ao gerar pesos diários 2025 automáticos:', err)
    return { gerado: false, motivo: 'erro' }
  }
}
