import { pb } from '@/lib/pocketbase/client'
import type { Fechamento, MetaDistribuicaoDiaria, MetaMensal } from '@/types'
import {
  calcularIndiceCrescimentoAnoAnterior,
  calcularMetaDiaTmTickets,
} from './metasDistribuicaoTmTicketsService'

export interface DadosHistoricoAnoAnteriorLoja {
  anoAnterior: number
  competenciaHistorica: string
  metaMensalFaturamento: number
  realizadoMesAnoAnteriorFaturamento: number
  indice: number | null
  temHistoricoMes: boolean
  diasMap: Map<
    number,
    {
      ticketMedio: number
      quantidadeTickets: number
      totalDia: number
    }
  >
}

/**
 * Carrega fechamentos e/ou metas_distribuicao_diaria do mesmo mês do ano anterior
 * para a loja especificada e calcula o índice de crescimento/decrescimento da meta.
 */
export async function carregarHistoricoTmTicketsAnoAnterior(params: {
  lojaId: string
  competenciaFutura: string // 'YYYY-MM'
  metaMensalFaturamento?: number
}): Promise<DadosHistoricoAnoAnteriorLoja> {
  const { lojaId, competenciaFutura, metaMensalFaturamento = 0 } = params

  const [anoFut, mesFut] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  const anoAnt = anoFut - 1
  const competenciaHistorica = `${anoAnt}-${String(mesFut).padStart(2, '0')}`
  const totalDiasMesHist = new Date(anoAnt, mesFut, 0).getDate()

  const diasMap = new Map<
    number,
    {
      ticketMedio: number
      quantidadeTickets: number
      totalDia: number
    }
  >()

  // 1. Buscar fechamentos do ano anterior
  try {
    const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
      filter: `loja_id = '${lojaId}' && data >= '${competenciaHistorica}-01' && data <= '${competenciaHistorica}-${String(totalDiasMesHist).padStart(2, '0')}'`,
    })

    for (const f of fechamentos) {
      if (!f.data) continue
      const diaNum = parseInt(f.data.substring(8, 10), 10)
      if (Number.isNaN(diaNum)) continue

      const valorDia =
        f.auditado && (f.valor_final_auditado || 0) > 0 ? f.valor_final_auditado! : f.total_dia || 0
      const tks = f.quantidade_tickets || 0
      let tm = f.ticket_medio || 0
      if ((!tm || tm <= 0) && tks > 0 && valorDia > 0) {
        tm = Math.round((valorDia / tks) * 100) / 100
      }

      diasMap.set(diaNum, {
        ticketMedio: tm,
        quantidadeTickets: tks,
        totalDia: valorDia,
      })
    }
  } catch (err) {
    console.warn('Aviso ao carregar fechamentos do ano anterior:', err)
  }

  // 2. Se dias não estiverem preenchidos via fechamentos, buscar em metas_distribuicao_diaria do ano anterior
  try {
    const distHist = await pb
      .collection('metas_distribuicao_diaria')
      .getFullList<MetaDistribuicaoDiaria>({
        filter: `loja_id = '${lojaId}' && competencia = '${competenciaHistorica}'`,
      })

    for (const d of distHist) {
      const diaNum = d.dia_mes || (d.data ? parseInt(d.data.substring(8, 10), 10) : 0)
      if (!diaNum) continue

      const existente = diasMap.get(diaNum)
      const tks = d.realizado_tickets_dia || existente?.quantidadeTickets || 0
      const fat = d.realizado_faturamento_dia || existente?.totalDia || 0
      let tm = d.realizado_tm_dia || existente?.ticketMedio || 0
      if ((!tm || tm <= 0) && tks > 0 && fat > 0) {
        tm = Math.round((fat / tks) * 100) / 100
      }

      if (!existente || (!existente.quantidadeTickets && tks > 0)) {
        diasMap.set(diaNum, {
          ticketMedio: tm,
          quantidadeTickets: tks,
          totalDia: fat,
        })
      }
    }
  } catch (err) {
    console.warn('Aviso ao carregar metas_distribuicao_diaria do ano anterior:', err)
  }

  // 3. Obter faturamento realizado do mesmo mês do ano anterior
  // Primeiro tentar somatório dos fechamentos/distribuição
  let realizadoMesAnoAnteriorFaturamento = 0
  for (const info of diasMap.values()) {
    realizadoMesAnoAnteriorFaturamento += info.totalDia || 0
  }

  // Se somatório diário for zero, tentar registro mensal de metas_mensais do ano anterior
  if (realizadoMesAnoAnteriorFaturamento <= 0) {
    try {
      const metasMensaisHist = await pb.collection('metas_mensais').getFullList<MetaMensal>({
        filter: `loja_id = '${lojaId}' && ano = ${anoAnt} && mes = ${mesFut}`,
      })
      if (metasMensaisHist.length > 0) {
        const m = metasMensaisHist[0]
        realizadoMesAnoAnteriorFaturamento = m.realizado_faturamento || 0
      }
    } catch (err) {
      console.warn('Aviso ao carregar meta_mensal do ano anterior:', err)
    }
  }

  // Se metaMensalFaturamento não foi informada, buscar em metas_mensais da competência futura
  let metaFatFinal = metaMensalFaturamento
  if (metaFatFinal <= 0) {
    try {
      const metasMensaisFut = await pb.collection('metas_mensais').getFullList<MetaMensal>({
        filter: `loja_id = '${lojaId}' && ano = ${anoFut} && mes = ${mesFut}`,
      })
      if (metasMensaisFut.length > 0) {
        const m = metasMensaisFut[0]
        metaFatFinal = m.meta_1 || m.meta_mec || m.meta_faturamento || 0
      }
    } catch (err) {
      console.warn('Aviso ao carregar meta_mensal futura:', err)
    }
  }

  const indice = calcularIndiceCrescimentoAnoAnterior(
    metaFatFinal,
    realizadoMesAnoAnteriorFaturamento,
  )

  const temHistoricoMes = diasMap.size > 0 && realizadoMesAnoAnteriorFaturamento > 0

  return {
    anoAnterior: anoAnt,
    competenciaHistorica,
    metaMensalFaturamento: metaFatFinal,
    realizadoMesAnoAnteriorFaturamento,
    indice,
    temHistoricoMes,
    diasMap,
  }
}

/**
 * Preenche automaticamente a distribuição diária em memória com os valores
 * calculados de TM e Tickets aplicando o índice do ano anterior, preservando
 * edições manuais existentes.
 */
export function enriquecerDistribuicaoComTmTicketsAutomaticos(
  distribuicao: MetaDistribuicaoDiaria[],
  historico: DadosHistoricoAnoAnteriorLoja,
): (MetaDistribuicaoDiaria & {
  temHistoricoTmTickets?: boolean
  textoApoioTmTickets?: string
})[] {
  return distribuicao.map((item) => {
    const diaNum = item.dia_mes || (item.data ? parseInt(item.data.substring(8, 10), 10) : 0)
    const histDia = historico.diasMap.get(diaNum)

    // Se o dia já tem meta_tm_dia ou meta_tickets_dia gravados (ajuste manual salvo),
    // preservamos o valor e não sobrescrevemos.
    const jaTemValor =
      (item.meta_tm_dia !== undefined && item.meta_tm_dia > 0) ||
      (item.meta_tickets_dia !== undefined && item.meta_tickets_dia > 0)

    if (jaTemValor) {
      return {
        ...item,
        temHistoricoTmTickets: true,
      }
    }

    const calc = calcularMetaDiaTmTickets({
      dia: diaNum,
      tmHistorico: histDia?.ticketMedio,
      ticketsHistorico: histDia?.quantidadeTickets,
      indice: historico.indice,
      metaFaturamentoDia: item.meta_faturamento_dia,
      anoHistorico: historico.anoAnterior,
    })

    if (!calc.temHistorico) {
      return {
        ...item,
        meta_tm_dia: 0,
        meta_tickets_dia: 0,
        temHistoricoTmTickets: false,
        textoApoioTmTickets: calc.textoApoio,
      }
    }

    return {
      ...item,
      meta_tm_dia: calc.metaTmDia,
      meta_tickets_dia: calc.metaTicketsDia,
      temHistoricoTmTickets: true,
    }
  })
}
