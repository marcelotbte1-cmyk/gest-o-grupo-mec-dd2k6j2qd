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

import pb from '@/lib/pocketbase/client'
import type { Loja, MetaDistribuicaoDiaria, MetaMensal } from '@/types'
import { obterFeriado } from '@/lib/pontoCalculos'
import { identificarLayoutLoja, LayoutFechamentoTipo } from './metasFechamentoImport'
import {
  carregarPesosPropostosParaGeracao,
  mapearDatasEquivalentes2025,
  extrairTickets2025PorData,
  extrairRealizadosHistoricoPorData,
  type PesosPropostosCarregados,
} from './metasDistribuicaoPesos2025'
import { garantirPesosDiarios2025 } from './metasPesosAuto2025'
import { calcularMediasOcorrenciasAnteriores } from './metasPesos2025'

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
  // Origem dos pesos: 'pesos_propostos_2025' quando a geração usou a proposta
  // gravada em configuracoes_loja ('Propor pesos com base em 2025');
  // ausente quando usa a régua por dia da semana
  origemPesos?: 'pesos_propostos_2025'
  pesosPropostosGravadoEm?: string
  fatorPesosPropostos?: number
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
  totaisMetasOriginal: {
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
export const LOJAS_VIRTUAIS_IDS = ['lasdb60j4uujslt', 'bu6xg2jtq1br3x6']

export function ehLojaVirtual(loja: { id?: string; codigo?: string; nome?: string }): boolean {
  if (loja.id && LOJAS_VIRTUAIS_IDS.includes(loja.id)) return true
  const cod = (loja.codigo || '').toUpperCase()
  const nome = (loja.nome || '').toUpperCase()
  return (
    cod.includes('CANAIS') ||
    cod.includes('RETAGUARDA') ||
    nome.includes('CANAIS') ||
    nome.includes('RETAGUARDA')
  )
}

export function determinarTipoLocalLoja(loja: {
  id?: string
  codigo?: string
  nome?: string
  local_tipo?: string
}): 'rua' | 'shopping' {
  if (loja.local_tipo === 'Loja de Rua') return 'rua'
  if (loja.local_tipo === 'Loja de Shopping') return 'shopping'

  const cod = (loja.codigo || '').toUpperCase()
  const nome = (loja.nome || '').toUpperCase()

  // Shopping stores: L01, L03, L04, L05, L06, L10
  const ehShopping =
    ['L01', 'L1', 'L03', 'L3', 'L04', 'L4', 'L05', 'L5', 'L06', 'L6', 'L10'].some(
      (c) =>
        cod === c || cod.startsWith(`${c} `) || cod.startsWith(`${c}-`) || cod.includes(` ${c} `),
    ) ||
    nome.includes('SHOPPING') ||
    nome.includes('PATIO') ||
    nome.includes('PÁTIO')

  if (ehShopping) return 'shopping'

  const ehRua =
    ['L02', 'L2', 'L07', 'L7', 'L08', 'L8', 'L09', 'L9', 'L11'].some(
      (c) => cod === c || cod.startsWith(`${c} `) || cod.includes(` ${c}`) || cod.includes(c),
    ) ||
    nome.includes('RUA') ||
    nome.includes('CENTRO')

  return ehRua ? 'rua' : 'shopping'
}

/**
 * Avalia se o dia específico está aberto ou fechado para a loja, considerando:
 * - Local tipo: Loja de Shopping vs Loja de Rua
 * - Horários de funcionamento cadastrados em ponto_loja_horarios
 * - Feriados nacionais / estaduais
 * - Campanhas de abertura extraordinária (ponto_campanhas)
 *
 * Regra definitiva de feriado: loja de SHOPPING abre em TODO feriado
 * (só fecha 25/12 e 01/01, ou com campanha tipo 'fechamento' explícita);
 * loja de RUA fecha domingo/feriado salvo campanha tipo 'abertura' no dia.
 * Exceção por data (tipo 'fechamento'): a loja NÃO abre neste dia,
 * independentemente de ser Rua ou Shopping.
 */
export function verificarDiaAbertoOperacao(params: {
  tipoLocal: 'rua' | 'shopping'
  diaSemanaNum: number // 0=Dom ... 6=Sáb
  feriado?: string | null
  temCampanha?: boolean
  horarios?: {
    abre_dom_fer?: string
    fecha_dom_fer?: string
    abre_seg_sab?: string
    fecha_seg_sab?: string
    abre_sab?: string
    fecha_sab?: string
  } | null
}): { aberto: boolean; motivoFechado?: string } {
  const { tipoLocal, diaSemanaNum, feriado, temCampanha = false } = params
  const ehDomingo = diaSemanaNum === 0
  const ehFeriado = Boolean(feriado)
  const ehDomOuFer = ehDomingo || ehFeriado

  if (tipoLocal === 'rua') {
    // LOJAS DE RUA: FECHADAS aos domingos e feriados, exceto se houver campanha cadastrada
    if (ehDomOuFer) {
      if (!temCampanha) {
        return {
          aberto: false,
          motivoFechado: ehDomingo
            ? 'Domingo (Loja de Rua fechada)'
            : `Feriado: ${feriado || 'Feriado'}`,
        }
      }
    }
    return { aberto: true }
  }

  // LOJAS DE SHOPPING:
  // Abrem TODOS os dias da semana, inclusive domingos e feriados.
  // Só fecham em 25/12 (Natal) e 01/01 (Ano Novo) — ou por fechamento
  // excepcional com campanha tipo 'fechamento' (tratado fora desta função).
  if (ehDomOuFer) {
    const ehFechamentoFixo = feriado === 'Natal' || feriado === 'Ano Novo'
    if (ehFechamentoFixo) {
      return { aberto: false, motivoFechado: `Feriado: ${feriado} (shopping fechado)` }
    }
    return { aberto: true }
  }

  return { aberto: true }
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
  // Mapa data ('YYYY-MM-DD') → campanha com tipo. Dia com tipo 'fechamento'
  // é tratado como fechado na prévia (peso 0, sem meta), igual ao gerador.
  // Registros sem tipo resolvem como 'abertura' (comportamento antigo).
  campanhaTipoPorData?: Record<string, { nome: string; tipo: 'abertura' | 'fechamento' }>
  horariosFuncionamento?: {
    abre_dom_fer?: string
    fecha_dom_fer?: string
    abre_seg_sab?: string
    fecha_seg_sab?: string
    abre_sab?: string
    fecha_sab?: string
  } | null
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
  // Pesos diários propostos ("Propor pesos com base em 2025") para a MESMA
  // competência futura. Presente => a distribuição usa os pesos POR DATA
  // (venda 2025 do dia posicionalmente equivalente × fator gravado).
  pesosPropostosPorData?: Record<string, number>
  fatorPesosPropostos?: number
  gravadoEmPesosPropostos?: string
  // Registros diários do mês histórico (necessários para tickets 2025 no modo
  // pesos propostos; opcional nos demais modos)
  historicoDias?: Partial<MetaDistribuicaoDiaria>[]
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
    campanhaTipoPorData,
    horariosFuncionamento = null,
    fechamentosExistentesPorData = new Map(),
    pesosPropostosPorData,
    fatorPesosPropostos,
    gravadoEmPesosPropostos,
    historicoDias = [],
    avisosIniciais = [],
  } = params

  const usarPesosPropostos =
    !!pesosPropostosPorData && Object.keys(pesosPropostosPorData).length > 0

  const avisos = [...avisosIniciais]
  const [anoFuturo, mesFuturo] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  const [anoHist, mesHist] = competenciaHistorica.split('-').map((v) => parseInt(v, 10))

  const totalDiasMesFuturo = new Date(anoFuturo, mesFuturo, 0).getDate()
  const totalDiasMesHist = new Date(anoHist, mesHist, 0).getDate()

  const tipoLocal = determinarTipoLocalLoja(loja)
  const campanhasSet = new Set(campanhasDatas)
  const campanhaFechamentoPorData = new Map<string, string>()
  if (campanhaTipoPorData) {
    for (const [data, camp] of Object.entries(campanhaTipoPorData)) {
      if (camp?.tipo === 'fechamento') {
        campanhaFechamentoPorData.set(data, camp.nome || 'Campanha')
      }
    }
  }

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

    const statusAbertura = verificarDiaAbertoOperacao({
      tipoLocal,
      diaSemanaNum,
      feriado,
      temCampanha,
      horarios: horariosFuncionamento,
    })
    // EXCEÇÃO POR DATA — tipo 'fechamento': a loja NÃO abre neste dia,
    // independentemente de ser Rua ou Shopping. Pesa 0 e zera todas as metas.
    const nomeFechamentoExcepcional = campanhaFechamentoPorData.get(dataStr)
    const aberto = nomeFechamentoExcepcional !== undefined ? false : statusAbertura.aberto
    const motivoFechado =
      nomeFechamentoExcepcional !== undefined
        ? `Fechamento excepcional: ${nomeFechamentoExcepcional}`
        : statusAbertura.motivoFechado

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

  // ====== MODO PESOS PROPOSTOS ("Propor pesos com base em 2025") ======
  // Meta do dia = peso gravado (venda 2025 do dia posicionalmente equivalente)
  // × fator gravado na proposta. Dias fechados recebem zero e NÃO entram no
  // rateio. O resíduo (arredondamentos + meta − soma base) fecha no ÚLTIMO
  // dia aberto COM base maior que zero.
  let diasPropostos: {
    metaFaturamentoDia: number
    metaMecDia: number
    metaCacauDia: number
    metaPeDia: number
    meta1Dia: number
    meta2Dia: number
    meta3Dia: number
    metaTicketsDia: number
    metaTmDia: number
    avisoAjuste?: string
  } | null = null

  // Pesos efetivos por data: o peso gravado; para dia ABERTO com peso gravado zero ou
  // ausente, média das ocorrências anteriores do mesmo dia da semana em 2025 (fallback)
  const pesosEfetivosProp: Record<string, number> = {}
  const ticketsFallbackProp = new Map<string, number>()

  if (usarPesosPropostos) {
    const fator = fatorPesosPropostos && fatorPesosPropostos > 0 ? fatorPesosPropostos : 1
    const datasEquivalentesProp = mapearDatasEquivalentes2025(
      competenciaFutura,
      competenciaHistorica,
    )
    const realizados2025 = extrairRealizadosHistoricoPorData(historicoDias)
    const mediasFallback = calcularMediasOcorrenciasAnteriores(
      competenciaFutura,
      competenciaHistorica,
      realizados2025.vendas,
      realizados2025.tickets,
    )
    for (const d of diasMontados) {
      const gravado = pesosPropostosPorData![d.dataStr] || 0
      pesosEfetivosProp[d.dataStr] = gravado
      if (!d.aberto || gravado > 0) continue
      const media = mediasFallback.get(d.dataStr)
      const ocorrencia = Math.ceil(d.dia / 7)
      const [anoD, mesD, diaD] = d.dataStr.split('-')
      const dataBR = `${diaD}/${mesD}/${anoD}`
      const motivo = datasEquivalentesProp.get(d.dataStr)
        ? 'com peso gravado zero em 2025'
        : 'sem equivalente em 2025'
      const nomeDia = d.diaSemanaNome.toLowerCase()
      if (media && media.mediaFaturamento > 0) {
        pesosEfetivosProp[d.dataStr] = media.mediaFaturamento
        ticketsFallbackProp.set(d.dataStr, media.mediaTickets)
        const valorMedia = media.mediaFaturamento.toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL',
        })
        avisos.push(
          `${dataBR} (${ocorrencia}ª ${nomeDia}) ${motivo} — usada a média das ocorrências anteriores de ${d.diaSemanaNome} (${valorMedia}) × fator.`,
        )
      } else {
        avisos.push(
          `${dataBR} (${ocorrencia}ª ${nomeDia}) ${motivo} e sem ocorrências anteriores com venda em 2025 — peso mantido zero.`,
        )
      }
    }

    const somaPesosAbertosProp = diasMontados.reduce(
      (acc, d) => acc + (d.aberto ? pesosEfetivosProp[d.dataStr] || 0 : 0),
      0,
    )

    if (somaPesosAbertosProp <= 0) {
      avisos.push(
        'A proposta de pesos diários 2025 gravada não possui vendas para os dias abertos desta competência; a geração usou os pesos históricos por dia da semana.',
      )
    } else {
      const bruto = (d: DiaMontado) => (d.aberto ? (pesosEfetivosProp[d.dataStr] || 0) * fator : 0)

      // Equivalência posicional com 2025 (para tickets 2025 no dia equivalente)
      const datasEquivalentes = datasEquivalentesProp

      // Passo 1: metas brutas por dia, antes do ajuste de fechamento
      const metasBrutas = new Map<number, number>()
      for (const d of diasMontados) metasBrutas.set(d.dia, bruto(d))

      // Passo 2: ajuste de fechamento no último dia aberto com base > 0
      const ultimoDiaBase = [...diasMontados].reverse().find((d) => d.aberto && bruto(d) > 0)
      const somaBruta = diasMontados.reduce((acc, dd) => acc + (metasBrutas.get(dd.dia) || 0), 0)
      if (ultimoDiaBase) {
        const ajusteUltimoDia = Math.round((metas.metaFaturamentoMensal - somaBruta) * 100) / 100
        metasBrutas.set(ultimoDiaBase.dia, metasBrutas.get(ultimoDiaBase.dia)! + ajusteUltimoDia)
      }

      // proporção de cada dia sobre a soma das bases da proposta
      const proporcaoProp = (d: DiaMontado) =>
        somaPesosAbertosProp > 0 && d.aberto
          ? (pesosEfetivosProp[d.dataStr] || 0) / somaPesosAbertosProp
          : 0

      // Tickets: venda 2025 do equivalente × fator (inteiro), quando a proposta
      // gravada os define; caso contrário, rateio pela meta de tickets mensal.
      const tks2025PorData = extrairTickets2025PorData(historicoDias)
      const metaTicketsMensalEfetiva =
        metas.metaTicketsMensal && metas.metaTicketsMensal > 0 ? metas.metaTicketsMensal : 0

      const diaSemanal: { metaTicketsDia: number; metaTmDia: number }[] = []
      for (const d of diasMontados) {
        const metaFatDia = metasBrutas.get(d.dia) || 0
        const tks2025 = ticketsFallbackProp.has(d.dataStr)
          ? Math.round(ticketsFallbackProp.get(d.dataStr)! * fator)
          : historicoDias.length
            ? (() => {
                const eq = datasEquivalentes.get(d.dataStr)
                if (!eq) return 0
                const v = tks2025PorData.get(eq) || 0
                return v > 0 ? Math.round(v * fator) : 0
              })()
            : 0

        let tksDia = 0
        if (tks2025 > 0) {
          tksDia = tks2025
        } else if (metaTicketsMensalEfetiva > 0 && somaPesosAbertosProp > 0) {
          tksDia = Math.round(metaTicketsMensalEfetiva * proporcaoProp(d))
        }

        // TM do dia = meta do dia ÷ tickets do dia (mesma lógica da proposta)
        const tmDia = tksDia > 0 ? Math.round((metaFatDia / tksDia) * 100) / 100 : 0
        diaSemanal.push({ metaTicketsDia: tksDia, metaTmDia: tmDia })
      }

      diasPropostos = diaSemanal as unknown as NonNullable<typeof diasPropostos>
    }
  }

  // Soma dos pesos base apenas dos dias abertos
  const somaPesosAbertos = diasMontados.reduce((acc, d) => acc + (d.aberto ? d.pesoBase : 0), 0)

  // Proporção da base 2025 do dia sobre a soma das bases (modo pesos propostos)
  const somaPesosAbertosProp = usarPesosPropostos
    ? diasMontados.reduce((acc, d) => acc + (d.aberto ? pesosEfetivosProp[d.dataStr] || 0 : 0), 0)
    : 0
  const proporcaoPropostos = (dia: number): number => {
    const d = diasMontados[dia - 1]
    if (!d || !d.aberto || somaPesosAbertosProp <= 0) return 0
    return (pesosEfetivosProp[d.dataStr] || 0) / somaPesosAbertosProp
  }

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
    const proposto = usarPesosPropostos && diasPropostos ? diasPropostos[d.dia - 1] : null

    // Proporção final (dias fechados recebem peso 0; dias abertos rateiam proporcionalmente)
    const proporcao = d.aberto && somaPesosAbertos > 0 ? d.pesoBase / somaPesosAbertos : 0

    const metaFatDia = proposto
      ? Math.round(proposto.metaFaturamentoDia * 100) / 100
      : d.aberto
        ? Math.round(metas.metaFaturamentoMensal * proporcao * 100) / 100
        : 0

    // Peso do dia é sempre meta_faturamento_dia ÷ meta mensal, para que o peso gravado
    // acompanhe a meta gravada (no modo proposto a meta vem da proposta, não da proporção histórica)
    const pesoFinalPct =
      proposto && metas.metaFaturamentoMensal > 0
        ? Math.round((metaFatDia / metas.metaFaturamentoMensal) * 10000) / 100
        : Math.round(proporcao * 10000) / 100
    const metaMecDia = proposto
      ? d.aberto && metas.metaMecMensal
        ? Math.round(metas.metaMecMensal * proporcaoPropostos(d.dia) * 100) / 100
        : 0
      : d.aberto && metas.metaMecMensal
        ? Math.round(metas.metaMecMensal * proporcao * 100) / 100
        : 0
    const metaCacauDia = proposto
      ? d.aberto && metas.metaCacauMensal
        ? Math.round(metas.metaCacauMensal * proporcaoPropostos(d.dia) * 100) / 100
        : 0
      : d.aberto && metas.metaCacauMensal
        ? Math.round(metas.metaCacauMensal * proporcao * 100) / 100
        : 0
    const metaPeDia = proposto
      ? d.aberto && metas.metaPeMensal
        ? Math.round(metas.metaPeMensal * proporcaoPropostos(d.dia) * 100) / 100
        : 0
      : d.aberto && metas.metaPeMensal
        ? Math.round(metas.metaPeMensal * proporcao * 100) / 100
        : 0
    const meta1Dia = proposto
      ? d.aberto && metas.meta1Mensal
        ? Math.round(metas.meta1Mensal * proporcaoPropostos(d.dia) * 100) / 100
        : d.aberto
          ? metaFatDia
          : 0
      : d.aberto && metas.meta1Mensal
        ? Math.round(metas.meta1Mensal * proporcao * 100) / 100
        : d.aberto
          ? metaFatDia
          : 0
    const meta2Dia = proposto
      ? d.aberto && metas.meta2Mensal
        ? Math.round(metas.meta2Mensal * proporcaoPropostos(d.dia) * 100) / 100
        : 0
      : d.aberto && metas.meta2Mensal
        ? Math.round(metas.meta2Mensal * proporcao * 100) / 100
        : 0
    const meta3Dia = proposto
      ? d.aberto && metas.meta3Mensal
        ? Math.round(metas.meta3Mensal * proporcaoPropostos(d.dia) * 100) / 100
        : 0
      : d.aberto && metas.meta3Mensal
        ? Math.round(metas.meta3Mensal * proporcao * 100) / 100
        : 0

    // Meta TM e Meta Tickets do dia:
    // Se houver cálculo proposto (por histórico 2025/ano anterior):
    // - Usa proposto.metaTmDia e proposto.metaTicketsDia
    // Caso contrário, se houver histórico do mesmo dia do ano anterior (fechamentos ou históricoDias):
    let metaTmDia = proposto ? proposto.metaTmDia : 0
    let metaTicketsDia = proposto ? (d.aberto ? proposto.metaTicketsDia : 0) : 0

    if (!proposto && d.aberto) {
      // Tentar histórico do dia do ano anterior
      const dataHistEquiv = `${anoHist}-${String(mesHist).padStart(2, '0')}-${String(d.dia).padStart(2, '0')}`
      const fHist = fechamentosExistentesPorData.get(dataHistEquiv)
      const distHistItem = historicoDias.find((h) => {
        const diaNum = h.dia_mes || (h.data ? parseInt(h.data.substring(8, 10), 10) : 0)
        return diaNum === d.dia
      })

      const tksHist = fHist?.quantidade_tickets || distHistItem?.realizado_tickets_dia || 0
      let tmHist = fHist?.ticket_medio || distHistItem?.realizado_tm_dia || 0
      const fatHist = fHist?.total_dia || distHistItem?.realizado_faturamento_dia || 0
      if ((!tmHist || tmHist <= 0) && tksHist > 0 && fatHist > 0) {
        tmHist = Math.round((fatHist / tksHist) * 100) / 100
      }

      const totalRealizadoHist = totalVendasHistorico > 0 ? totalVendasHistorico : 0
      const indiceAnoAnterior =
        totalRealizadoHist > 0 && metas.metaFaturamentoMensal > 0
          ? metas.metaFaturamentoMensal / totalRealizadoHist
          : 1

      if (tksHist > 0 || tmHist > 0) {
        const tksCalc = tksHist > 0 ? Math.round(tksHist * indiceAnoAnterior) : 0
        if (tksCalc > 0 && metaFatDia > 0) {
          metaTicketsDia = tksCalc
          metaTmDia = Math.round((metaFatDia / tksCalc) * 100) / 100
        } else if (tmHist > 0) {
          metaTmDia = Math.round(tmHist * indiceAnoAnterior * 100) / 100
          metaTicketsDia = metaTmDia > 0 && metaFatDia > 0 ? Math.round(metaFatDia / metaTmDia) : 0
        }
      } else if (metas.metaTicketsMensal && metas.metaTicketsMensal > 0) {
        metaTicketsDia = Math.round(metas.metaTicketsMensal * proporcao)
        metaTmDia = metaTicketsDia > 0 ? Math.round((metaFatDia / metaTicketsDia) * 100) / 100 : 0
      }
    }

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
      aviso: [d.avisoDia, proposto?.avisoAjuste].filter(Boolean).join(' ') || undefined,
    })
  }

  // PASSO 3: Regra geral do dia residual do alinhamento (fechar meta cravado)
  // No modo sem proposta explícita (ou quando houver resíduo em somaMetaFatCalc),
  // ajusta no dia residual do fim do mês (ou no último dia aberto) para que a SOMA
  // das metas diárias bata CRAVADO com a meta mensal estipulada da competência.
  const diasAbertos = diasCalculados.filter((d) => d.aberto)
  if (diasAbertos.length > 0) {
    const difFaturamento = Math.round((metas.metaFaturamentoMensal - somaMetaFatCalc) * 100) / 100
    if (difFaturamento !== 0) {
      // Priorizar dia residual no fim do mês (ehDiaExtra ou dia > diasHistoricoEncontrados)
      const diasResiduaisAbertos = diasAbertos.filter((d) => {
        const diaMontado = diasMontados[d.dia - 1]
        return (
          diaMontado?.ehDiaExtra || (diasHistoricoEncontrados && d.dia > diasHistoricoEncontrados)
        )
      })
      const diaFecho =
        diasResiduaisAbertos.length > 0
          ? diasResiduaisAbertos[diasResiduaisAbertos.length - 1]
          : diasAbertos[diasAbertos.length - 1]

      if (diaFecho) {
        const valorOriginal = diaFecho.metaFaturamentoDia
        const novoValor = Math.round((valorOriginal + difFaturamento) * 100) / 100
        diaFecho.metaFaturamentoDia = novoValor
        somaMetaFatCalc = Math.round((somaMetaFatCalc + difFaturamento) * 100) / 100

        // Ajustar também meta1/metaMec se coincidir com meta de faturamento
        if (diaFecho.meta1Dia === valorOriginal) {
          diaFecho.meta1Dia = novoValor
          somaMeta1Calc = Math.round((somaMeta1Calc + difFaturamento) * 100) / 100
        }
        if (metas.metaMecMensal && diaFecho.metaMecDia === valorOriginal) {
          diaFecho.metaMecDia = novoValor
          somaMetaMecCalc = Math.round((somaMetaMecCalc + difFaturamento) * 100) / 100
        }

        // Salvaguarda: se a diferença for negativa ou destoar fortemente da média histórica do dia
        const destoa =
          novoValor < 0 || (valorOriginal > 0 && Math.abs(difFaturamento) / valorOriginal > 0.5)

        if (novoValor < 0 || destoa) {
          const alertaFecho = `dia de fecho: diferença ${difFaturamento >= 0 ? '+' : ''}${difFaturamento.toFixed(2)} destoa da média ${valorOriginal.toFixed(2)}`
          diaFecho.aviso = diaFecho.aviso ? `${diaFecho.aviso} | ${alertaFecho}` : alertaFecho
          avisos.push(`Dia ${diaFecho.dia}: ${alertaFecho}`)
        }
      }
    }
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
    ...(usarPesosPropostos && diasPropostos
      ? {
          origemPesos: 'pesos_propostos_2025' as const,
          pesosPropostosGravadoEm: gravadoEmPesosPropostos,
          fatorPesosPropostos:
            fatorPesosPropostos && fatorPesosPropostos > 0 ? fatorPesosPropostos : 1,
        }
      : {}),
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
    totaisMetasOriginal: {
      metaFaturamento: metas.metaFaturamentoMensal,
      metaMec: metas.metaMecMensal || 0,
      metaCacau: metas.metaCacauMensal || 0,
      metaPe: metas.metaPeMensal || 0,
      meta1: metas.meta1Mensal || 0,
      meta2: metas.meta2Mensal || 0,
      meta3: metas.meta3Mensal || 0,
      metaTickets: metas.metaTicketsMensal || 0,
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
  if (ehLojaVirtual(loja)) {
    throw new Error(
      `A loja ${loja.codigo || loja.nome} é virtual (Canais/Retaguarda) e não gera distribuição diária.`,
    )
  }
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

  // 3b. Pesos diários propostos gravados ("Propor pesos com base em 2025"):
  // quando a proposta gravada em configuracoes_loja é para a MESMA competência
  // futura, a distribuição usa os pesos POR DATA (venda 2025 do dia
  // posicionalmente equivalente × fator gravado) no lugar da régua semanal.
  // FALHA EXPLÍCITA (regra permanente, mesmo comportamento do gerarDistribuicaoDiaria
  // em metas.ts): loja SEM o registro 'pesos_diarios_2025' mas COM base 2025 diária
  // própria recebe os pesos calculados e GRAVADOS na hora (garantirPesosDiarios2025).
  // Se a verificação/leitura/gravação falhar, a prévia ABORTA com erro claro — nunca
  // cai na régua chapada por dia da semana em silêncio. Exceções legítimas:
  // 'sem_base_2025' (ex.: L11, média do realizado próprio dos últimos 3 meses,
  // migração 0242) segue o fallback de dia da semana.
  let pesosPropostos: PesosPropostosCarregados | null = null
  try {
    const pesosAuto = await garantirPesosDiarios2025(lojaId, competenciaFutura)
    if (pesosAuto && pesosAuto.motivo === 'gerado') {
      console.log(
        `Pesos diários 2025 gerados automaticamente para a loja ${lojaId} (${competenciaFutura}) na prévia por histórico.`,
      )
    }
    if (
      pesosAuto &&
      (pesosAuto.motivo === 'gerado' || pesosAuto.motivo === 'ja_tem_pesos') &&
      pesosAuto.pesos &&
      Object.keys(pesosAuto.pesos).length > 0
    ) {
      pesosPropostos = await carregarPesosPropostosParaGeracao(lojaId, competenciaFutura)
      if (!pesosPropostos) {
        // garantirPesosDiarios2025 acabou de confirmar o registro, mas a
        // releitura não o devolveu: inconsistência de leitura — falha EXPLÍCITA
        // (nunca cair na régua chapada por dia da semana em silêncio).
        throw new Error(
          `os pesos_diarios_2025 da loja existem para ${competenciaFutura} mas não puderam ser lidos na prévia`,
        )
      }
    }
  } catch (err) {
    console.error('Falha ao obter/gerar pesos diários 2025 na prévia por histórico:', err)
    throw new Error(
      `Não foi possível gerar os pesos com base 2025 — motivo: ${
        err instanceof Error ? err.message : String(err)
      }`,
    )
  }

  // 5. Buscar campanhas cadastradas para a loja nesta competência futura.
  // Cada registro carrega o tipo: 'abertura' (comportamento antigo) ou
  // 'fechamento' (loja NÃO abre no dia — dia fechado na prévia também).
  const [anoFuturo] = competenciaFutura.split('-').map((v) => parseInt(v, 10))
  let campanhasDatas: string[] = []
  const campanhaTipoPorData: Record<string, { nome: string; tipo: 'abertura' | 'fechamento' }> = {}
  try {
    const camps = await pb.collection('ponto_campanhas').getFullList({
      filter: `loja_id = '${lojaId}' && ano = ${anoFuturo}`,
    })
    for (const c of camps as any[]) {
      const data = (c.data || '').substring(0, 10)
      if (!data) continue
      campanhasDatas.push(data)
      campanhaTipoPorData[data] = {
        nome: c.nome_campanha || 'Campanha',
        tipo: c.tipo === 'fechamento' ? 'fechamento' : 'abertura',
      }
    }
  } catch (err) {
    console.warn('Erro ao consultar ponto_campanhas:', err)
  }

  // 5b. Buscar horários cadastrados da loja em ponto_loja_horarios
  let horariosFuncionamento: any = null
  try {
    const listHorarios = await pb.collection('ponto_loja_horarios').getFullList({
      filter: `loja_id = '${lojaId}'`,
    })
    if (listHorarios.length > 0) {
      horariosFuncionamento = listHorarios[0]
    }
  } catch (err) {
    console.warn('Erro ao consultar ponto_loja_horarios:', err)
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
    campanhaTipoPorData,
    horariosFuncionamento,
    fechamentosExistentesPorData: fechamentosMap,
    ...(pesosPropostos
      ? {
          pesosPropostosPorData: pesosPropostos.pesos,
          fatorPesosPropostos: pesosPropostos.fator,
          gravadoEmPesosPropostos: pesosPropostos.gravadoEm,
        }
      : {}),
    historicoDias: historicoDistribuicao,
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

      // Se houver realizado real apurado ou pré-existente, preserva (prioridade máxima para edição manual)
      const existente = mapaExistentes.get(diaItem.dataStr)
      const ehManual = existente?.origem_realizado === 'manual'

      if (ehManual && existente) {
        // Preserva valores editados/limpos manualmente na distribuição diária
        payload.realizado_faturamento_dia = existente.realizado_faturamento_dia
        payload.realizado_tickets_dia = existente.realizado_tickets_dia
        payload.realizado_tm_dia = existente.realizado_tm_dia
        payload.origem_realizado = 'manual'
        payload.auditado = existente.auditado
      } else if (
        diaItem.realizadoFaturamentoDia !== undefined &&
        diaItem.realizadoFaturamentoDia > 0
      ) {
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
        justificativa:
          resumo.origemPesos === 'pesos_propostos_2025'
            ? 'Distribuição proporcional pelos pesos diários propostos com base no realizado de 2025'
            : `Redistribuição proporcional por peso histórico do dia da semana do ano anterior`,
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
