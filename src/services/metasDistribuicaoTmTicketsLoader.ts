import pb from '@/lib/pocketbase/client'
import type { Fechamento, MetaDistribuicaoDiaria, MetaMensal } from '@/types'
import {
  calcularIndiceCrescimentoAnoAnterior,
  calcularMetaDiaTmTickets,
  isValorAbsurdoPersistido,
  obterMetaFaturamentoItem,
} from './metasDistribuicaoTmTicketsService'

export interface DadosHistoricoAnoAnteriorLoja {
  anoAnterior: number
  competenciaHistorica: string
  metaMensalFaturamento: number
  realizadoMesAnoAnteriorFaturamento: number
  realizadoMesAnoAnteriorTickets: number
  realizadoMesAnoAnteriorTm: number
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
  let realizadoMesAnoAnteriorTickets = 0
  let realizadoMesAnoAnteriorTm = 0

  // 2. Buscar prioritariamente em metas_mensais da competência do ano anterior
  // A grade histórica tem o TOTAL MENSAL de nº de tickets e TM do mês
  // (realizado_tickets e realizado_tm em metas_mensais, ex. 2025-11: 8.874 tickets, TM 42,15).
  // Os dados DIÁRIOS de 2025 estão zerados e não devem ser usados.
  try {
    const metasMensaisHist = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && ano = ${anoAnt} && mes = ${mesFut}`,
    })
    if (metasMensaisHist.length > 0) {
      const m = metasMensaisHist[0]
      realizadoMesAnoAnteriorFaturamento = m.realizado_faturamento || 0
      realizadoMesAnoAnteriorTickets = m.realizado_tickets || 0
      realizadoMesAnoAnteriorTm = m.realizado_tm || 0
      if (
        realizadoMesAnoAnteriorTm <= 0 &&
        realizadoMesAnoAnteriorTickets > 0 &&
        realizadoMesAnoAnteriorFaturamento > 0
      ) {
        realizadoMesAnoAnteriorTm =
          Math.round((realizadoMesAnoAnteriorFaturamento / realizadoMesAnoAnteriorTickets) * 100) /
          100
      }
    }
  } catch (err) {
    console.warn('Aviso ao carregar meta_mensal do ano anterior:', err)
  }

  // Fallback secundário caso metas_mensais não tenha e a soma dos dias tenha
  if (realizadoMesAnoAnteriorFaturamento <= 0) {
    for (const h of diasMap.values()) {
      realizadoMesAnoAnteriorFaturamento += h.totalDia || 0
      realizadoMesAnoAnteriorTickets += h.quantidadeTickets || 0
    }
    if (realizadoMesAnoAnteriorTickets > 0 && realizadoMesAnoAnteriorFaturamento > 0) {
      realizadoMesAnoAnteriorTm =
        Math.round((realizadoMesAnoAnteriorFaturamento / realizadoMesAnoAnteriorTickets) * 100) /
        100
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
        metaFatFinal = m.meta_1 || m.meta_mec || m.meta_cacau || 0
      }
    } catch (err) {
      console.warn('Aviso ao carregar meta_mensal futura:', err)
    }
  }

  const indice = calcularIndiceCrescimentoAnoAnterior(
    metaFatFinal,
    realizadoMesAnoAnteriorFaturamento,
  )

  const temHistoricoMes =
    realizadoMesAnoAnteriorFaturamento > 0 &&
    realizadoMesAnoAnteriorTm > 0 &&
    indice !== null &&
    indice > 0

  return {
    anoAnterior: anoAnt,
    competenciaHistorica,
    metaMensalFaturamento: metaFatFinal,
    realizadoMesAnoAnteriorFaturamento,
    realizadoMesAnoAnteriorTickets,
    realizadoMesAnoAnteriorTm,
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

    // Detecção de valores absurdos causados pelo bug do fallback de meta_tm futura (ex: tickets 1-2 e TM na casa de milhares)
    const ehAbsurdo = isValorAbsurdoPersistido(item)

    // Se o dia já tem meta_tm_dia ou meta_tickets_dia gravados (ajuste manual salvo),
    // preservamos o valor e não sobrescrevemos, a menos que seja um valor absurdo persistido.
    const jaTemValorValido =
      !ehAbsurdo &&
      ((item.meta_tm_dia !== undefined && item.meta_tm_dia > 0) ||
        (item.meta_tickets_dia !== undefined && item.meta_tickets_dia > 0))

    if (jaTemValorValido) {
      return {
        ...item,
        temHistoricoTmTickets: true,
      }
    }

    // Usar os dados MENSAL do ano anterior (realizadoMesAnoAnteriorTm)
    const metaFatDia = obterMetaFaturamentoItem(item)
    const calc = calcularMetaDiaTmTickets({
      dia: diaNum,
      tmHistoricoMensal: historico.realizadoMesAnoAnteriorTm,
      ticketsHistoricoMensal: historico.realizadoMesAnoAnteriorTickets,
      indice: historico.indice,
      metaFaturamentoDia: metaFatDia,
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

/**
 * Regenera e persiste em metas_distribuicao_diaria os valores corrigidos de TM e tickets
 * para dias que estejam zerados ou que contenham valores absurdos persistidos
 * (ex: tickets 1-2 e TM na casa de milhares), preservando edições manuais legítimas
 * registradas em auditoria ou sem distorção.
 */
export async function regenerarEPersistirTmTicketsDistribuicao(params: {
  distribuicao: MetaDistribuicaoDiaria[]
  historico: DadosHistoricoAnoAnteriorLoja
  usuarioId?: string
}): Promise<MetaDistribuicaoDiaria[]> {
  const { distribuicao, historico, usuarioId } = params

  if (!historico.temHistoricoMes || !historico.indice) {
    return enriquecerDistribuicaoComTmTicketsAutomaticos(distribuicao, historico)
  }

  // Buscar auditorias de edição manual para preservar edições manuais legítimas do usuário
  const idsComEdicaoManual = new Set<string>()
  try {
    const ids = distribuicao.map((d) => d.id).filter(Boolean)
    if (ids.length > 0) {
      const logs = await pb.collection('auditoria').getFullList({
        filter: `entidade = 'metas_distribuicao_diaria' && (campo = 'edicao_manual_dia' || campo = 'edicao_manual')`,
      })
      for (const l of logs) {
        if (l.registro_id) {
          idsComEdicaoManual.add(l.registro_id)
        }
      }
    }
  } catch (err) {
    console.warn('Aviso ao consultar auditoria de edição manual:', err)
  }

  const atualizados: MetaDistribuicaoDiaria[] = []

  for (const item of distribuicao) {
    const diaNum = item.dia_mes || (item.data ? parseInt(item.data.substring(8, 10), 10) : 0)
    const ehAbsurdo = isValorAbsurdoPersistido(item)
    const temManualLegitimo =
      !ehAbsurdo &&
      (idsComEdicaoManual.has(item.id) ||
        ((item.meta_tm_dia || 0) > 0 && (item.meta_tickets_dia || 0) >= 5))

    if (temManualLegitimo) {
      atualizados.push({
        ...item,
        temHistoricoTmTickets: true,
      } as any)
      continue
    }

    const metaFatDia = obterMetaFaturamentoItem(item)
    const calc = calcularMetaDiaTmTickets({
      dia: diaNum,
      tmHistoricoMensal: historico.realizadoMesAnoAnteriorTm,
      ticketsHistoricoMensal: historico.realizadoMesAnoAnteriorTickets,
      indice: historico.indice,
      metaFaturamentoDia: metaFatDia,
      anoHistorico: historico.anoAnterior,
    })

    if (!calc.temHistorico) {
      atualizados.push({
        ...item,
        meta_tm_dia: 0,
        meta_tickets_dia: 0,
        temHistoricoTmTickets: false,
        textoApoioTmTickets: calc.textoApoio,
      } as any)
      continue
    }

    // Se mudou ou era absurdo ou estava zerado, persistir
    const precisaAtualizarNoBanco =
      ehAbsurdo ||
      item.meta_tm_dia !== calc.metaTmDia ||
      item.meta_tickets_dia !== calc.metaTicketsDia

    let itemFinal = {
      ...item,
      meta_tm_dia: calc.metaTmDia,
      meta_tickets_dia: calc.metaTicketsDia,
      temHistoricoTmTickets: true,
    }

    if (precisaAtualizarNoBanco && item.id) {
      try {
        const payloadUpdate = {
          meta_tm_dia: calc.metaTmDia,
          meta_tickets_dia: calc.metaTicketsDia,
        }
        await pb.collection('metas_distribuicao_diaria').update(item.id, payloadUpdate)
        if (usuarioId && ehAbsurdo) {
          try {
            await pb.collection('auditoria').create({
              usuario_id: usuarioId,
              entidade: 'metas_distribuicao_diaria',
              registro_id: item.id,
              campo: 'recalculo_tm_tickets_automatico',
              valor_antigo: JSON.stringify({
                meta_tm_dia: item.meta_tm_dia,
                meta_tickets_dia: item.meta_tickets_dia,
              }),
              valor_novo: JSON.stringify(payloadUpdate),
              justificativa:
                'Correção automática de TM/tickets pelo índice sobre a grade histórica mensal do ano anterior (remoção de fallback distorcido).',
            })
          } catch (eAudit) {
            console.warn('Aviso ao registrar auditoria de correção automática:', eAudit)
          }
        }
      } catch (err) {
        console.warn(`Aviso ao persistir correção de TM/Tickets para dia ${diaNum}:`, err)
      }
    }

    atualizados.push(itemFinal as any)
  }

  return atualizados
}
