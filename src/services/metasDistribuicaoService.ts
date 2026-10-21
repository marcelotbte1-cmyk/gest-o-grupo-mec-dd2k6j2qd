/**
 * Serviço de cálculo e geração da distribuição diária de metas
 * por peso histórico dos dias da semana do mesmo mês do ano anterior.
 *
 * REQUISITOS DO NEGÓCIO:
 * 1. Base histórica: metas_distribuicao_diaria da mesma loja no mesmo mês do ano anterior (YYYY-1).
 * 2. Peso histórico por dia da semana (0=Dom .. 6=Sáb): soma de vendas de cada dia da semana no mês histórico / total do mês histórico.
 * 3. Dias fechados na competência futura (conforme regras RUA vs SHOPPING): peso 0, redistribuídos proporcionalmente entre dias abertos.
 * 4. Dia da semana inexistente no mês anterior (ex.: dia 31 vs 30, 29/fev): usa o peso médio diário do mês histórico (1 / dias_do_mes_anterior).
 * 5. Dia da semana sem histórico (sem vendas): cai para o peso médio dos dias abertos.
 * 6. Distribuição idempotente por tipo de meta conforme layout da loja (LAYOUT_A, LAYOUT_B, LAYOUT_C).
 * 7. Sem alteração em metas_mensais (totalmente intocado).
 */

import { pb } from '@/lib/pocketbase/client'
import type { Loja, MetaDistribuicaoDiaria, MetaMensal } from '@/types'
import { obterFeriado } from '@/lib/pontoCalculos'
import { identificarLayoutLoja, LayoutFechamentoTipo } from './metasFechamentoImport'

export const NOMES_DIAS_SEMANA = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
]

export interface HistoricoDiaSemanaResumo {
  diaSemanaNum: number // 0 a 6
  diaSemanaNome: string
  qtdOcorrencias: number
  totalVendas: number
  pesoHistoricoBruto: number // proporção (0 a 1)
  semHistorico: boolean
}

export interface DiaDistribuicaoCalculado {
  dia: number
  dataStr: string // YYYY-MM-DD
  diaSemanaNum: number // 0 a 6
  diaSemanaNome: string
  aberto: boolean
  motivoFechado?: string
  pesoBase: number // peso antes da normalização dos fechados
  pesoFinalPct: number // peso final percentual formatado (ex.: 3.45)
  proporcaoFinal: number // 0 a 1

  // Metas por tipo
  metaFaturamentoDia: number
  metaMecDia: number
  metaCacauDia: number
  metaPeDia: number
  meta1Dia: number
  meta2Dia: number
  meta3Dia: number

  // Métricas operacionais
  metaTmDia: number
  metaTicketsDia: number

  // Fechamento real existente
  realizadoFaturamentoDia?: number
  realizadoTicketsDia?: number
  realizadoTmDia?: number
  origemRealizado?: 'auditado' | 'bruto'
  auditado?: boolean

  aviso?: string
}

export interface ResumoCalculoDistribuicao {
  competenciaFutura: string // 'YYYY-MM'
  competenciaHistorica: string // 'YYYY-MM'
  lojaId: string
  lojaCodigo: string
  lojaNome: string
  tipoLocal: 'rua' | 'shopping'
  layout: LayoutFechamentoTipo
  totalDiasMes: number
  diasAbertos: number
  diasFechados: number
  totalVendasHistorico: number
  diasHistoricoEncontrados: number
  temBaseHistorica: boolean
  mensagemHistorico?: string
  pesosPorDiaSemana: Record<number, HistoricoDiaSemanaResumo>
  dias: DiaDistribuicaoCalculado[]
  totaisMetasCalculadas: {
    metaFaturamento: number
    metaMec: number
    metaCacau: number
    metaPe: number
    meta1: number
    meta2: number
    meta3: number
    metaTickets: number
  }
  avisos: string[]
}

export interface OpcoesMetasLoja {
  metaFaturamentoMensal: number
  metaMecMensal?: number
  metaCacauMensal?: number
  metaPeMensal?: number
  meta1Mensal?: number
  meta2Mensal?: number
  meta3Mensal?: number
  metaTmMensal?: number
  metaTicketsMensal?: number
}

/**
 * Classifica se a loja é de Rua ou Shopping seguindo as regras do negócio:
 * - RUA: L2, L7, L8, L9, L11
 * - SHOPPING: L1, L3, L4, L5, L6, L10
 */
export function determinarTipoLocalLoja(loja: {
  codigo?: string
  nome?: string
  local_tipo?: string
}): 'rua' | 'shopping' {
  if (loja.local_tipo === 'Loja de Rua') return 'rua'
  if (loja.local_tipo === 'Loja de Shopping') return 'shopping'

  const cod = (loja.codigo || '').toUpperCase()
  const nome = (loja.nome || '').toUpperCase()

  const ehRua =
    ['L02', 'L2', 'L07', 'L7', 'L08', 'L8', 'L09', 'L9', 'L11'].some(
      (c) => cod === c || cod.startsWith(`${c} `) || cod.includes(` ${c}`) || cod.includes(c),
    ) ||
    nome.includes('RUA') ||
    nome.includes('CENTRO')

  return ehRua ? 'rua' : 'shopping'
}

/**
 * Extrai os valores das metas a serem distribuídas a partir de um registro de metas_mensais
 * respeitando as regras de layout e compatibilidade da loja.
 */
export function extrairMetasMensaisParaDistribuicao(
  metaMensal: Partial<MetaMensal>,
  layout: LayoutFechamentoTipo,
): OpcoesMetasLoja {
  const meta1 = metaMensal.meta_1 || 0
  const meta2 = metaMensal.meta_2 || 0
  const meta3 = metaMensal.meta_3 || 0
  const metaMec = metaMensal.meta_mec || 0
  const metaCacau = metaMensal.meta_cacau || 0
  const metaTm = metaMensal.meta_tm || 0
  const metaTickets = metaMensal.meta_tickets || 0

  if (layout === 'LAYOUT_A') {
    // L1, L2, L5, L7, L8: META MEC e META CACAU
    // Na grade histórica, meta_mec costuma estar em meta_1 ou meta_mec, e meta_cacau em meta_2 ou meta_cacau
    const realMec = metaMec > 0 ? metaMec : meta1
    const realCacau = metaCacau > 0 ? metaCacau : meta2
    const metaFat = realMec > 0 ? realMec : realCacau

    return {
      metaFaturamentoMensal: metaFat,
      metaMecMensal: realMec,
      metaCacauMensal: realCacau,
      meta1Mensal: realMec,
      meta2Mensal: realCacau,
      meta3Mensal: 0,
      metaPeMensal: 0,
      metaTmMensal: metaTm,
      metaTicketsMensal: metaTickets,
    }
  }

  if (layout === 'LAYOUT_B') {
    // L3, L4, L9, L10: META 1, META 2, META 3 com PE = 95% da META 1
    const peCalculado = meta1 > 0 ? Math.round(meta1 * 0.95 * 100) / 100 : metaMec || 0
    const metaFat = meta1 > 0 ? meta1 : peCalculado > 0 ? peCalculado : meta2

    return {
      metaFaturamentoMensal: metaFat,
      metaMecMensal: peCalculado,
      metaCacauMensal: 0,
      meta1Mensal: meta1,
      meta2Mensal: meta2,
      meta3Mensal: meta3,
      metaPeMensal: peCalculado,
      metaTmMensal: metaTm,
      metaTicketsMensal: metaTickets,
    }
  }

  // LAYOUT_C: L6, L11: META 1 e META 2
  const metaFat = meta1 > 0 ? meta1 : meta2
  return {
    metaFaturamentoMensal: metaFat,
    metaMecMensal: meta1,
    metaCacauMensal: meta2,
    meta1Mensal: meta1,
    meta2Mensal: meta2,
    meta3Mensal: 0,
    metaPeMensal: 0,
    metaTmMensal: metaTm,
    metaTicketsMensal: metaTickets,
  }
}

/**
 * Calcula a competência do ano anterior (YYYY-MM -> (YYYY-1)-MM)
 */
export function calcularCompetenciaAnoAnterior(competencia: string): string {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  return `${ano - 1}-${String(mes).padStart(2, '0')}`
}

/**
 * Pura: calcula os pesos dos dias da semana a partir do histórico de registros diários
 * de metas_distribuicao_diaria do ano anterior.
 */
export function calcularPesosHistoricosDiasSemana(
  historicoDias: Partial<MetaDistribuicaoDiaria>[],
  totalDiasMesAnterior: number,
): {
  pesosPorDiaSemana: Record<number, HistoricoDiaSemanaResumo>
  totalVendasHistorico: number
  diasComVendaTotal: number
  temBaseHistorica: boolean
  avisos: string[]
} {
  const avisos: string[] = []

  // Inicializa mapa para os 7 dias da semana (0=Dom ... 6=Sáb)
  const stats: Record<number, { ocorrencias: number; vendas: number }> = {}
  for (let d = 0; d <= 6; d++) {
    stats[d] = { ocorrencias: 0, vendas: 0 }
  }

  let totalVendasHistorico = 0
  let diasComVendaTotal = 0

  for (const item of historicoDias) {
    if (!item.data) continue
    const dt = new Date(item.data)
    // Se data for string YYYY-MM-DD, parse seguro
    const [y, m, d] = item.data
      .substring(0, 10)
      .split('-')
      .map((v) => parseInt(v, 10))
    const dateObj = new Date(Date.UTC(y, m - 1, d, 12))
    const diaSemana = dateObj.getUTCDay()

    // Venda do dia pode vir de realizado_faturamento_dia ou meta_faturamento_dia se foi histórico de fechamento
    const venda = item.realizado_faturamento_dia || 0
    stats[diaSemana].ocorrencias++
    if (venda > 0) {
      stats[diaSemana].vendas += venda
      totalVendasHistorico += venda
      diasComVendaTotal++
    }
  }

  const temBaseHistorica = totalVendasHistorico > 0 && diasComVendaTotal > 0

  // Se não houver histórico de vendas no mês anterior, retorna pesos uniformes
  if (!temBaseHistorica) {
    avisos.push(
      'Não foram encontradas vendas registradas no histórico do mesmo mês do ano anterior.',
    )
    const fallback: Record<number, HistoricoDiaSemanaResumo> = {}
    for (let d = 0; d <= 6; d++) {
      fallback[d] = {
        diaSemanaNum: d,
        diaSemanaNome: NOMES_DIAS_SEMANA[d],
        qtdOcorrencias: stats[d].ocorrencias,
        totalVendas: 0,
        pesoHistoricoBruto: 1 / 7,
        semHistorico: true,
      }
    }
    return {
      pesosPorDiaSemana: fallback,
      totalVendasHistorico: 0,
      diasComVendaTotal: 0,
      temBaseHistorica: false,
      avisos,
    }
  }

  // Identificar dias da semana com vendas vs sem histórico
  const diasComVendaLista: number[] = []
  const diasSemVendaLista: number[] = []

  for (let d = 0; d <= 6; d++) {
    if (stats[d].vendas > 0) {
      diasComVendaLista.push(d)
    } else {
      diasSemVendaLista.push(d)
    }
  }

  const resultado: Record<number, HistoricoDiaSemanaResumo> = {}

  // Caso 1: todos os dias da semana tiveram vendas
  if (diasSemVendaLista.length === 0) {
    for (let d = 0; d <= 6; d++) {
      const peso = stats[d].vendas / totalVendasHistorico
      resultado[d] = {
        diaSemanaNum: d,
        diaSemanaNome: NOMES_DIAS_SEMANA[d],
        qtdOcorrencias: stats[d].ocorrencias,
        totalVendas: stats[d].vendas,
        pesoHistoricoBruto: peso,
        semHistorico: false,
      }
    }
  } else {
    // Caso 2: algum dia da semana sem histórico (ex: domingo ou dia sem registro).
    // Conforme regra de borda: "Dia da semana sem histórico cai para o peso médio dos dias abertos"
    // ou peso médio diário do mês histórico.
    avisos.push(
      `Dias da semana sem histórico de vendas no mês anterior: ${diasSemVendaLista
        .map((d) => NOMES_DIAS_SEMANA[d])
        .join(', ')}. Aplicado peso médio histórico.`,
    )

    // Peso médio por ocorrência diária histórica
    const pesoMedioDiaHistorico = totalDiasMesAnterior > 0 ? 1 / totalDiasMesAnterior : 1 / 30

    // Para cada dia com venda, calcula seu peso proporcional;
    // para dias sem venda, atribui o peso médio diário.
    let somaPesosBrutos = 0
    const pesosBrutosTemp: Record<number, number> = {}

    for (let d = 0; d <= 6; d++) {
      if (stats[d].vendas > 0) {
        pesosBrutosTemp[d] = stats[d].vendas / totalVendasHistorico
      } else {
        pesosBrutosTemp[d] = pesoMedioDiaHistorico
      }
      somaPesosBrutos += pesosBrutosTemp[d]
    }

    // Normaliza para que a soma dos 7 dias continue sendo 1
    for (let d = 0; d <= 6; d++) {
      const pesoNormalizado = somaPesosBrutos > 0 ? pesosBrutosTemp[d] / somaPesosBrutos : 1 / 7
      resultado[d] = {
        diaSemanaNum: d,
        diaSemanaNome: NOMES_DIAS_SEMANA[d],
        qtdOcorrencias: stats[d].ocorrencias,
        totalVendas: stats[d].vendas,
        pesoHistoricoBruto: pesoNormalizado,
        semHistorico: stats[d].vendas === 0,
      }
    }
  }

  return {
    pesosPorDiaSemana: resultado,
    totalVendasHistorico,
    diasComVendaTotal,
    temBaseHistorica: true,
    avisos,
  }
}

/**
 * Função central PURA: calcula a distribuição diária de um mês futuro com base nos pesos históricos
 * e nas regras de funcionamento da loja (dias abertos / fechados).
 */
export function calcularDistribuicaoFuturaPura(params: {
  competenciaFutura: string // 'YYYY-MM'
  competenciaHistorica: string // 'YYYY-MM'
  loja: {
    id: string
    codigo: string
    nome: string
    local_tipo?: 'Loja de Rua' | 'Loja de Shopping' | (string & {})
  }
  layout: LayoutFechamentoTipo
  metas: OpcoesMetasLoja
  pesosPorDiaSemana: Record<number, HistoricoDiaSemanaResumo>
  temBaseHistorica: boolean
  totalVendasHistorico: number
  diasHistoricoEncontrados: number
  campanhasDatas?: string[] // 'YYYY-MM-DD'
  fechamentosExistentesPorData?: Map<
    string,
    {
      total_dia?: number
      auditado?: boolean
      valor_final_auditado?: number
      quantidade_tickets?: number
      ticket_medio?: number
    }
  >
  avisosIniciais?: string[]
}): ResumoCalculoDistribuicao {
  const {
    competenciaFutura,
    competenciaHistorica,
    loja,
    layout,
    metas,
    pesosPorDiaSemana,
    temBaseHistorica,
    totalVendasHistorico,
    diasHistoricoEncontrados,
    campanhasDatas = [],
    fechamentosExistentesPorData = new Map(),
    avisosIniciais = [],
  } = params

  const avisos = [...avisosIniciais]
  const [anoFuturo, mesFuturo] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  const [anoHist, mesHist] = competenciaHistorica.split('-').map((v) => parseInt(v, 10))

  const totalDiasMesFuturo = new Date(anoFuturo, mesFuturo, 0).getDate()
  const totalDiasMesHist = new Date(anoHist, mesHist, 0).getDate()

  const tipoLocal = determinarTipoLocalLoja(loja)
  const campanhasSet = new Set(campanhasDatas)

  // Borda 1: competência futura tem mais dias que o ano anterior (ex.: dia 31 vs 30, ou 29/fev)
  const pesoMedioPorDiaHistorico = totalDiasMesHist > 0 ? 1 / totalDiasMesHist : 1 / 30

  interface DiaMontado {
    dia: number
    dataStr: string
    diaSemanaNum: number
    diaSemanaNome: string
    aberto: boolean
    motivoFechado?: string
    pesoBase: number
    ehDiaExtra: boolean
    avisoDia?: string
  }

  const diasMontados: DiaMontado[] = []
  let diasFechadosCont = 0
  let diasAbertosCont = 0

  for (let dia = 1; dia <= totalDiasMesFuturo; dia++) {
    const dataStr = `${anoFuturo}-${String(mesFuturo).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    const dt = new Date(Date.UTC(anoFuturo, mesFuturo - 1, dia, 12))
    const diaSemanaNum = dt.getUTCDay()
    const diaSemanaNome = NOMES_DIAS_SEMANA[diaSemanaNum]

    const feriado = obterFeriado(dataStr)
    const temCampanha = campanhasSet.has(dataStr)

    let aberto = true
    let motivoFechado: string | undefined

    if (tipoLocal === 'rua') {
      // LOJAS DE RUA: FECHADAS aos domingos e feriados, exceto se houver campanha cadastrada
      if (diaSemanaNum === 0 || feriado) {
        if (!temCampanha) {
          aberto = false
          motivoFechado =
            diaSemanaNum === 0
              ? 'Domingo (Loja de Rua fechada)'
              : `Feriado: ${feriado || 'Feriado'}`
        }
      }
    }

    if (aberto) {
      diasAbertosCont++
    } else {
      diasFechadosCont++
    }

    // Regra de borda: dia inexistente no mês anterior (ex.: dia 31 vs 30)
    const ehDiaExtra = dia > totalDiasMesHist
    let pesoBase = 0
    let avisoDia: string | undefined

    if (ehDiaExtra) {
      pesoBase = pesoMedioPorDiaHistorico
      avisoDia = `Dia ${dia} não existia em ${competenciaHistorica} (${totalDiasMesHist} dias); aplicado peso médio diário histórico.`
      if (!avisos.some((a) => a.includes(`Dia ${dia} não existia`))) {
        avisos.push(avisoDia)
      }
    } else {
      const infoSemana = pesosPorDiaSemana[diaSemanaNum]
      pesoBase = infoSemana?.pesoHistoricoBruto || 1 / 7
      if (infoSemana?.semHistorico) {
        avisoDia = `${diaSemanaNome} sem histórico de vendas no ano anterior; aplicado peso médio.`
      }
    }

    diasMontados.push({
      dia,
      dataStr,
      diaSemanaNum,
      diaSemanaNome,
      aberto,
      motivoFechado,
      pesoBase,
      ehDiaExtra,
      avisoDia,
    })
  }

  if (diasFechadosCont > 0) {
    avisos.push(
      `${diasFechadosCont} dia(s) fechado(s) na competência receberam peso zero e tiveram seus pesos redistribuídos proporcionalmente entre os ${diasAbertosCont} dias abertos.`,
    )
  }

  // Soma dos pesos base apenas dos dias abertos
  const somaPesosAbertos = diasMontados.reduce((acc, d) => acc + (d.aberto ? d.pesoBase : 0), 0)

  const diasCalculados: DiaDistribuicaoCalculado[] = []

  let somaMetaFatCalc = 0
  let somaMetaMecCalc = 0
  let somaMetaCacauCalc = 0
  let somaMetaPeCalc = 0
  let somaMeta1Calc = 0
  let somaMeta2Calc = 0
  let somaMeta3Calc = 0
  let somaTicketsCalc = 0

  for (const d of diasMontados) {
    // Proporção final (dias fechados recebem peso 0; dias abertos rateiam proporcionalmente)
    const proporcao = d.aberto && somaPesosAbertos > 0 ? d.pesoBase / somaPesosAbertos : 0

    const pesoFinalPct = Math.round(proporcao * 10000) / 100

    const metaFatDia = d.aberto
      ? Math.round(metas.metaFaturamentoMensal * proporcao * 100) / 100
      : 0
    const metaMecDia =
      d.aberto && metas.metaMecMensal ? Math.round(metas.metaMecMensal * proporcao * 100) / 100 : 0
    const metaCacauDia =
      d.aberto && metas.metaCacauMensal
        ? Math.round(metas.metaCacauMensal * proporcao * 100) / 100
        : 0
    const metaPeDia =
      d.aberto && metas.metaPeMensal ? Math.round(metas.metaPeMensal * proporcao * 100) / 100 : 0
    const meta1Dia =
      d.aberto && metas.meta1Mensal
        ? Math.round(metas.meta1Mensal * proporcao * 100) / 100
        : d.aberto
          ? metaFatDia
          : 0
    const meta2Dia =
      d.aberto && metas.meta2Mensal ? Math.round(metas.meta2Mensal * proporcao * 100) / 100 : 0
    const meta3Dia =
      d.aberto && metas.meta3Mensal ? Math.round(metas.meta3Mensal * proporcao * 100) / 100 : 0

    const metaTmDia = metas.metaTmMensal || 0
    const metaTicketsDia = d.aberto
      ? metaTmDia > 0
        ? Math.round(metaFatDia / metaTmDia)
        : metas.metaTicketsMensal
          ? Math.round(metas.metaTicketsMensal * proporcao)
          : 0
      : 0

    // Fechamento real já existente para a data
    const fReal = fechamentosExistentesPorData.get(d.dataStr)
    let realizadoFat: number | undefined
    let realizadoTks: number | undefined
    let realizadoTm: number | undefined
    let origemRealizado: 'auditado' | 'bruto' | undefined
    let auditado: boolean | undefined

    if (fReal) {
      const ehAuditado = !!(fReal.auditado && (fReal.valor_final_auditado || 0) > 0)
      realizadoFat = ehAuditado ? fReal.valor_final_auditado! : fReal.total_dia || 0
      realizadoTks = fReal.quantidade_tickets || 0
      realizadoTm = fReal.ticket_medio || 0
      origemRealizado = ehAuditado ? 'auditado' : 'bruto'
      auditado = ehAuditado
    }

    somaMetaFatCalc += metaFatDia
    somaMetaMecCalc += metaMecDia
    somaMetaCacauCalc += metaCacauDia
    somaMetaPeCalc += metaPeDia
    somaMeta1Calc += meta1Dia
    somaMeta2Calc += meta2Dia
    somaMeta3Calc += meta3Dia
    somaTicketsCalc += metaTicketsDia

    diasCalculados.push({
      dia: d.dia,
      dataStr: d.dataStr,
      diaSemanaNum: d.diaSemanaNum,
      diaSemanaNome: d.diaSemanaNome,
      aberto: d.aberto,
      motivoFechado: d.motivoFechado,
      pesoBase: d.pesoBase,
      pesoFinalPct,
      proporcaoFinal: proporcao,
      metaFaturamentoDia: metaFatDia,
      metaMecDia: metaMecDia,
      metaCacauDia: metaCacauDia,
      metaPeDia: metaPeDia,
      meta1Dia: meta1Dia,
      meta2Dia: meta2Dia,
      meta3Dia: meta3Dia,
      metaTmDia,
      metaTicketsDia,
      realizadoFaturamentoDia: realizadoFat,
      realizadoTicketsDia: realizadoTks,
      realizadoTmDia: realizadoTm,
      origemRealizado,
      auditado,
      aviso: d.avisoDia,
    })
  }

  return {
    competenciaFutura,
    competenciaHistorica,
    lojaId: loja.id,
    lojaCodigo: loja.codigo,
    lojaNome: loja.nome,
    tipoLocal,
    layout,
    totalDiasMes: totalDiasMesFuturo,
    diasAbertos: diasAbertosCont,
    diasFechados: diasFechadosCont,
    totalVendasHistorico,
    diasHistoricoEncontrados,
    temBaseHistorica,
    pesosPorDiaSemana,
    dias: diasCalculados,
    totaisMetasCalculadas: {
      metaFaturamento: Math.round(somaMetaFatCalc * 100) / 100,
      metaMec: Math.round(somaMetaMecCalc * 100) / 100,
      metaCacau: Math.round(somaMetaCacauCalc * 100) / 100,
      metaPe: Math.round(somaMetaPeCalc * 100) / 100,
      meta1: Math.round(somaMeta1Calc * 100) / 100,
      meta2: Math.round(somaMeta2Calc * 100) / 100,
      meta3: Math.round(somaMeta3Calc * 100) / 100,
      metaTickets: somaTicketsCalc,
    },
    avisos,
  }
}

/**
 * Consulta o backend PocketBase, carrega o histórico do ano anterior e calcula a PRÉVIA
 * da distribuição diária SEM gravar nada no banco de dados.
 */
export async function prepararPreviaDistribuicaoHistorica(
  lojaId: string,
  competenciaFutura: string, // 'YYYY-MM'
  metaMensalPreDefinida?: Partial<MetaMensal> | null,
): Promise<ResumoCalculoDistribuicao> {
  // 1. Carregar loja
  const loja = await pb.collection('lojas').getOne<Loja>(lojaId)
  const layout = identificarLayoutLoja(loja.codigo || '')

  // 2. Se meta mensal não foi passada, buscar de metas_mensais (APENAS LEITURA)
  let metaMensal = metaMensalPreDefinida
  if (!metaMensal || (!metaMensal.meta_1 && !metaMensal.meta_mec && !metaMensal.meta_2)) {
    const [anoF, mesF] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
    const listMetas = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && ano = ${anoF} && mes = ${mesF}`,
    })
    if (listMetas.length > 0) {
      metaMensal = listMetas[0]
    }
  }

  if (!metaMensal) {
    throw new Error(
      `Não há meta mensal definida para a loja ${loja.codigo} na competência ${competenciaFutura}. Defina a meta na grade mensal antes de gerar a distribuição diária.`,
    )
  }

  const metasFormatadas = extrairMetasMensaisParaDistribuicao(metaMensal, layout)
  if (!metasFormatadas.metaFaturamentoMensal || metasFormatadas.metaFaturamentoMensal <= 0) {
    throw new Error(
      `A meta mensal de faturamento para ${loja.codigo} em ${competenciaFutura} é zero ou não foi informada.`,
    )
  }

  // 3. Competência histórica (ano anterior)
  const competenciaHistorica = calcularCompetenciaAnoAnterior(competenciaFutura)
  const [anoHist, mesHist] = competenciaHistorica.split('-').map((v) => parseInt(v, 10))
  const totalDiasMesHist = new Date(anoHist, mesHist, 0).getDate()

  // 4. Buscar histórico de metas_distribuicao_diaria no mesmo mês do ano anterior
  let historicoDistribuicao: MetaDistribuicaoDiaria[] = []
  try {
    historicoDistribuicao = await pb
      .collection('metas_distribuicao_diaria')
      .getFullList<MetaDistribuicaoDiaria>({
        filter: `loja_id = '${lojaId}' && competencia = '${competenciaHistorica}'`,
        sort: 'data',
      })
  } catch (err) {
    console.warn('Erro ao consultar histórico de metas_distribuicao_diaria:', err)
  }

  const resultadoPesos = calcularPesosHistoricosDiasSemana(historicoDistribuicao, totalDiasMesHist)

  // 5. Buscar campanhas cadastradas para a loja nesta competência futura
  const [anoFuturo] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  let campanhasDatas: string[] = []
  try {
    const camps = await pb.collection('ponto_campanhas').getFullList({
      filter: `loja_id = '${lojaId}' && ano = ${anoFuturo}`,
    })
    campanhasDatas = camps.map((c: any) => (c.data || '').substring(0, 10))
  } catch (err) {
    console.warn('Erro ao consultar ponto_campanhas:', err)
  }

  // 6. Buscar fechamentos reais já existentes no mês futuro para pré-carregar realizados
  const [anoFut, mesFut] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  const totalDiasMesFut = new Date(anoFut, mesFut, 0).getDate()
  const fechamentosMap = new Map<string, any>()
  try {
    const fechamentos = await pb.collection('fechamentos').getFullList({
      filter: `loja_id = '${lojaId}' && data >= '${competenciaFutura}-01' && data <= '${competenciaFutura}-${String(totalDiasMesFut).padStart(2, '0')}'`,
    })
    for (const f of fechamentos) {
      if (f.data) {
        fechamentosMap.set(f.data.substring(0, 10), f)
      }
    }
  } catch (err) {
    console.warn('Aviso ao consultar fechamentos existentes:', err)
  }

  return calcularDistribuicaoFuturaPura({
    competenciaFutura,
    competenciaHistorica,
    loja,
    layout,
    metas: metasFormatadas,
    pesosPorDiaSemana: resultadoPesos.pesosPorDiaSemana,
    temBaseHistorica: resultadoPesos.temBaseHistorica,
    totalVendasHistorico: resultadoPesos.totalVendasHistorico,
    diasHistoricoEncontrados: historicoDistribuicao.length,
    campanhasDatas,
    fechamentosExistentesPorData: fechamentosMap,
    avisosIniciais: resultadoPesos.avisos,
  })
}

/**
 * Persiste a distribuição diária calculada em metas_distribuicao_diaria.
 * IDEMPOTENTE: por loja_id + data (dia).
 * NUNCA toca nem altera a tabela metas_mensais.
 */
export async function salvarDistribuicaoDiariaConfirmada(
  resumo: ResumoCalculoDistribuicao,
  usuarioId?: string,
): Promise<{
  sucesso: boolean
  diasSalvos: number
  diasAtualizados: number
  diasCriados: number
  erros: string[]
}> {
  const erros: string[] = []
  let diasCriados = 0
  let diasAtualizados = 0

  // 1. Buscar registros já existentes na competência para atualização cirúrgica
  const existentes = await pb
    .collection('metas_distribuicao_diaria')
    .getFullList<MetaDistribuicaoDiaria>({
      filter: `loja_id = '${resumo.lojaId}' && competencia = '${resumo.competenciaFutura}'`,
    })

  const mapaExistentes = new Map<string, MetaDistribuicaoDiaria>()
  for (const item of existentes) {
    if (item.data) {
      mapaExistentes.set(item.data.substring(0, 10), item)
    }
  }

  for (const diaItem of resumo.dias) {
    try {
      const dataIso = `${diaItem.dataStr} 00:00:00.000Z`
      const payload: Partial<MetaDistribuicaoDiaria> = {
        loja_id: resumo.lojaId,
        data: dataIso,
        competencia: resumo.competenciaFutura,
        dia_mes: diaItem.dia,
        dia_semana: diaItem.diaSemanaNome,
        peso_dia: diaItem.pesoFinalPct,
        meta_faturamento_dia: diaItem.metaFaturamentoDia,
        meta_mec_dia: diaItem.metaMecDia,
        meta_cacau_dia: diaItem.metaCacauDia,
        meta_pe_dia: diaItem.metaPeDia,
        meta_1_dia: diaItem.meta1Dia,
        meta_2_dia: diaItem.meta2Dia,
        meta_3_dia: diaItem.meta3Dia,
        meta_tm_dia: diaItem.metaTmDia,
        meta_tickets_dia: diaItem.metaTicketsDia,
        observacao: diaItem.motivoFechado || (diaItem.aberto ? '' : 'Dia sem movimento/fechado'),
      }

      // Se houver realizado real apurado ou pré-existente, preserva
      const existente = mapaExistentes.get(diaItem.dataStr)
      if (diaItem.realizadoFaturamentoDia !== undefined && diaItem.realizadoFaturamentoDia > 0) {
        payload.realizado_faturamento_dia = diaItem.realizadoFaturamentoDia
        payload.realizado_tickets_dia = diaItem.realizadoTicketsDia || 0
        payload.realizado_tm_dia = diaItem.realizadoTmDia || 0
        payload.origem_realizado = diaItem.origemRealizado
        payload.auditado = diaItem.auditado
      } else if (existente?.realizado_faturamento_dia !== undefined) {
        payload.realizado_faturamento_dia = existente.realizado_faturamento_dia
        payload.realizado_tickets_dia = existente.realizado_tickets_dia
        payload.realizado_tm_dia = existente.realizado_tm_dia
        payload.origem_realizado = existente.origem_realizado
        payload.auditado = existente.auditado
      }

      if (existente?.id) {
        await pb.collection('metas_distribuicao_diaria').update(existente.id, payload)
        diasAtualizados++
      } else {
        await pb.collection('metas_distribuicao_diaria').create(payload)
        diasCriados++
      }
    } catch (err: any) {
      erros.push(`Erro no dia ${diaItem.dataStr}: ${err?.message || 'Falha de gravação'}`)
    }
  }

  // Trilha de auditoria (sem tocar metas_mensais)
  if (usuarioId && diasCriados + diasAtualizados > 0) {
    try {
      await pb.collection('auditoria').create({
        usuario_id: usuarioId,
        entidade: 'metas_distribuicao_diaria',
        registro_id: resumo.lojaId,
        campo: 'geracao_distribuicao_historica',
        valor_anterior: '',
        valor_novo: `Distribuição gerada para ${resumo.lojaCodigo} em ${resumo.competenciaFutura} (${diasCriados + diasAtualizados} dias, base ${resumo.competenciaHistorica})`,
        justificativa: `Redistribuição proporcional por peso histórico do dia da semana do ano anterior`,
      })
    } catch (eAudit) {
      console.warn('Aviso ao registrar auditoria da distribuição:', eAudit)
    }
  }

  return {
    sucesso: erros.length === 0,
    diasSalvos: diasCriados + diasAtualizados,
    diasCriados,
    diasAtualizados,
    erros,
  }
}
