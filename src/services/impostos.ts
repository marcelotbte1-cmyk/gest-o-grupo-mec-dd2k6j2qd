import pb from '@/lib/pocketbase/client'
import type { ItemSimplesLojaMes, ResultadoParseSimplesNacional } from './impostosImportParser'

export interface DarfSimplesRegistro {
  id: string
  loja_id: string
  empresa_id?: string
  ano: number
  mes: number
  competencia: string // YYYY-MM
  data_vencimento: string // YYYY-MM-20
  mes_pagamento: string // YYYY-MM
  faturamento_base: number
  valor_impostos: number
  valor_pis?: number
  valor_cofins?: number
  valor_cpp?: number
  valor_irpj?: number
  valor_csll?: number
  valor_icms_dif?: number
  aliquota_efetiva: number
  origem_dados?: 'planilha_simples' | 'boletos_despesas' | 'manual' | string
  observacoes?: string
}

export interface MetaFiscalRegistro {
  id: string
  empresa_id: string
  loja_id?: string
  ano: number
  meta_fiscal_anual: number
  teto_rbt12: number
  fonte_faturamento: 'metas' | 'fechamentos' | 'planilha'
  socios_participacao?: string
  observacoes?: string
}

export const GRUPO_DESPESAS_IMPOSTOS_ID = 'ogbwvjdfea9zzvn'

export interface LinhaGradeImpostosView {
  id?: string // ID do registro darf_simples_mensais se existir
  competencia: string
  ano: number
  mes: number
  dataVencimento: string
  mesPagamento: string
  faturamento: number // Faturamento fiscal do mês próprio (puxa realizado_faturamento de metas ou darf_simples_mensais)
  origemFaturamentoBase?: 'Metas — realizado' | 'manual' | 'planilha' | 'fechamento' | 'aberto'
  faturamentoBaseManual?: boolean
  faturamentoFonteSelecionada: number | null // Faturamento da fonte_faturamento configurada (ou null se sem dados)
  temDadosFonteSelecionada: boolean // false quando a fonte_faturamento escolhida não tem dado no mês
  fonteFaturamentoUsada: 'metas' | 'fechamentos' | 'planilha'
  origemFaturamentoLinear?: string // 'auditoria' | 'bruto — pendente de auditoria' | 'planilha' | 'metas'
  impostos: number
  valorPis?: number
  valorCofins?: number
  valorCpp?: number
  valorIrpj?: number
  valorCsll?: number
  valorIcmsDif?: number
  darfMesAnteriorComp?: string // Competência anterior (informativo)
  darfMesAnteriorFat?: number
  origemDados?: string
  origemImpostosLinear?: string // 'Despesas — grupo Impostos' | 'Planilha — Simples' | 'manual'
  observacoes?: string
  percentualImpostos: number // DERIVADO COM DEFASAGEM: DARF do mês ÷ faturamento fiscal do mês anterior * 100
  mediaMovel12Meses: number // DERIVADA: soma impostos / soma faturamento da janela de meses fechados (ponderada)
  rbt12Acumulado: number // DERIVADO: soma faturamento da fonte_faturamento configurada nos últimos 12 meses
  mesFechado: boolean // Indica se o mês tem impostos e faturamento fiscal preenchidos
}

export interface ResumoImpostosLoja {
  lojaId: string
  lojaCodigo: string
  lojaNome: string
  empresaId?: string
  empresaCnpj?: string
  empresaRazao?: string
  metaFiscal2026: number
  tetoRbt12: number
  fonteFaturamento: 'metas' | 'fechamentos' | 'planilha'
  sociosParticipacao?: string
  rbt12Atual: number
  percentualTetoUtilizado: number
  linhas: LinhaGradeImpostosView[]
  totalFaturamentoPeriodo: number
  totalImpostosPeriodo: number
  aliquotaMediaPeriodo: number
  mesesSemDadosFonteCount: number
  detalhesPorLoja?: Array<{
    lojaId: string
    lojaCodigo: string
    lojaNome: string
    resumo: ResumoImpostosLoja
  }>
}

/**
 * Busca registros de DARF cadastrados para uma loja
 */
export async function listarDarfPorLoja(lojaId: string): Promise<DarfSimplesRegistro[]> {
  try {
    const records = await pb.collection('darf_simples_mensais').getFullList<DarfSimplesRegistro>({
      filter: `loja_id = '${lojaId}'`,
      sort: 'competencia',
    })
    return records
  } catch (err) {
    console.warn('Erro ao listar DARFs da loja:', err)
    return []
  }
}

/**
 * Busca configurações fiscais por empresa ou loja
 */
export async function obterConfigFiscalLoja(
  lojaId: string,
  empresaId?: string,
  ano: number = 2026,
): Promise<MetaFiscalRegistro | null> {
  try {
    let filter = `ano = ${ano}`
    if (empresaId) {
      filter += ` && empresa_id = '${empresaId}'`
    } else {
      filter += ` && loja_id = '${lojaId}'`
    }
    const record = await pb
      .collection('metas_fiscais_cnpj')
      .getFirstListItem<MetaFiscalRegistro>(filter)
    return record
  } catch {
    return null
  }
}

/**
 * Salva ou atualiza configuração fiscal da empresa/loja
 */
export async function salvarConfigFiscalLoja(
  empresaId: string,
  lojaId: string,
  ano: number,
  dados: {
    meta_fiscal_anual?: number
    teto_rbt12?: number
    fonte_faturamento?: 'metas' | 'fechamentos' | 'planilha'
    socios_participacao?: string
  },
): Promise<MetaFiscalRegistro> {
  const existente = await pb
    .collection('metas_fiscais_cnpj')
    .getFirstListItem<MetaFiscalRegistro>(`empresa_id = '${empresaId}' && ano = ${ano}`)
    .catch(() => null)

  if (existente?.id) {
    return await pb.collection('metas_fiscais_cnpj').update<MetaFiscalRegistro>(existente.id, {
      ...dados,
      loja_id: lojaId,
    })
  } else {
    return await pb.collection('metas_fiscais_cnpj').create<MetaFiscalRegistro>({
      empresa_id: empresaId,
      loja_id: lojaId,
      ano,
      meta_fiscal_anual: dados.meta_fiscal_anual || 0,
      teto_rbt12: dados.teto_rbt12 || 4800000,
      fonte_faturamento: dados.fonte_faturamento || 'planilha',
      socios_participacao: dados.socios_participacao || '',
    })
  }
}

/**
 * Constrói a Grade CNPJ/Loja com todos os indicadores derivados:
 * - (a) Alíquota pontual (% impostos ÷ faturamento), alíquota média do período do cabeçalho
 *   e média móvel 12 meses USAM SEMPRE o faturamento fiscal da MESMA competência do DARF
 *   (faturamento_base de darf_simples_mensais), independentemente da fonte_faturamento configurada.
 *   A média é ponderada (soma impostos ÷ soma faturamento) e considera somente meses fechados/preenchidos.
 * - (b) fonte_faturamento (metas | fechamentos | planilha) afeta APENAS o RBT12, o % de uso do teto e projeções.
 *   Se a fonte escolhida não tiver dado no mês, exibe aviso "sem dados na fonte selecionada" em vez de
 *   usar outra fonte silenciosamente.
 * - Vencimento dia 20 do mês seguinte
 */
export async function carregarGradeCompletaImpostosLoja(
  lojaId: string,
  lojaCodigo: string,
  lojaNome: string,
  empresaId?: string,
  empresaCnpj?: string,
  empresaRazao?: string,
): Promise<ResumoImpostosLoja> {
  // Identificação de Loja 01 (Lucro Presumido / Regra L01)
  const codLojaNormalizado = (lojaCodigo || '').toLowerCase().replace(/\s+/g, '')
  const nomeLojaNormalizado = (lojaNome || '').toLowerCase()
  const ehL01 =
    lojaId === 'dy6oazr7q797mcx' ||
    codLojaNormalizado === 'loja01' ||
    codLojaNormalizado === 'l1' ||
    codLojaNormalizado === 'l01' ||
    (nomeLojaNormalizado.includes('taubaté shopping') && nomeLojaNormalizado.includes('cacau'))

  // 1. Busca DARFs da loja e despesas lançadas do grupo 'Impostos'
  const [darfs, mapaDespesasImpostos] = await Promise.all([
    listarDarfPorLoja(lojaId),
    buscarDespesasGrupoImpostosPorLoja(lojaId, ehL01),
  ])

  // 2. Busca config fiscal para conhecer a fonte_faturamento configurada
  const configFiscal = await obterConfigFiscalLoja(lojaId, empresaId, 2026)
  const metaFiscal2026 = configFiscal?.meta_fiscal_anual || 0
  const tetoRbt12 = configFiscal?.teto_rbt12 || 4800000
  const fonteConfig: 'metas' | 'fechamentos' | 'planilha' =
    configFiscal?.fonte_faturamento || 'planilha'
  const sociosParticipacao = configFiscal?.socios_participacao || ''

  // 3. Busca metas_mensais se a fonte selecionada for 'metas' ou para compor histórico
  let metasMensais: any[] = []
  try {
    metasMensais = await pb.collection('metas_mensais').getFullList({
      filter: `loja_id = '${lojaId}'`,
      sort: 'competencia',
    })
  } catch {
    /* intentionally ignored */
  }

  const mapaRealizadoMetas = new Map<string, number>()
  for (const m of metasMensais) {
    if (m.competencia && typeof m.realizado_faturamento === 'number') {
      mapaRealizadoMetas.set(m.competencia, m.realizado_faturamento)
    }
  }

  // 4. Busca fechamentos diários para agregar por competência se a fonte for 'fechamentos'
  // Prioriza SEMPRE o valor auditado (f.auditado && f.valor_final_auditado > 0), com fallback em total_dia
  const mapaFechamentosMes = new Map<string, number>()
  const mapaFechamentosAuditadosMes = new Map<
    string,
    { total: number; auditados: number; dias: number }
  >()

  if (fonteConfig === 'fechamentos') {
    try {
      const fechamentos = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}'`,
        sort: 'data',
      })
      for (const f of fechamentos) {
        const comp = f.data ? String(f.data).substring(0, 7) : ''
        if (!comp) continue

        const ehAuditado = !!(f.auditado && (f.valor_final_auditado || 0) > 0)
        const valorDia = ehAuditado ? f.valor_final_auditado! : f.total_dia || 0

        if (valorDia > 0) {
          const atual = mapaFechamentosMes.get(comp) || 0
          mapaFechamentosMes.set(comp, atual + valorDia)

          const contagem = mapaFechamentosAuditadosMes.get(comp) || {
            total: 0,
            auditados: 0,
            dias: 0,
          }
          contagem.total += valorDia
          contagem.dias += 1
          if (ehAuditado) contagem.auditados += 1
          mapaFechamentosAuditadosMes.set(comp, contagem)
        }
      }
    } catch {
      /* intentionally ignored */
    }
  }
  // 5. Montar lista de competências única e ordenada
  // Inclui competências do DARF e todas as competências que tenham metas_mensais cadastradas,
  // além de competências onde haja despesas do grupo Impostos na competência seguinte (defasagem C+1 -> C)
  const compSet = new Set<string>()
  darfs.forEach((d) => compSet.add(d.competencia))
  metasMensais.forEach((m) => {
    if (m.competencia) compSet.add(m.competencia)
  })
  if (fonteConfig === 'fechamentos') {
    mapaFechamentosMes.forEach((_, comp) => compSet.add(comp))
  }
  mapaDespesasImpostos.forEach((_, compDespesa) => {
    const compAlvo = obterCompetenciaAnterior(compDespesa)
    if (compAlvo) compSet.add(compAlvo)
  })

  const compsOrdenadas = Array.from(compSet).sort()

  const mapaDarfs = new Map<string, DarfSimplesRegistro>()
  darfs.forEach((d) => mapaDarfs.set(d.competencia, d))

  let mesesSemDadosFonteCount = 0

  const linhasTemp: Array<{
    id?: string
    competencia: string
    ano: number
    mes: number
    dataVencimento: string
    mesPagamento: string
    faturamento: number // faturamento fiscal do mês próprio
    origemFaturamentoBase: 'Metas — realizado' | 'manual' | 'planilha' | 'fechamento' | 'aberto'
    faturamentoBaseManual: boolean
    faturamentoFonteSelecionada: number | null
    temDadosFonteSelecionada: boolean
    fonteFaturamentoUsada: 'metas' | 'fechamentos' | 'planilha'
    origemFaturamentoLinear?: string
    impostos: number
    valorPis?: number
    valorCofins?: number
    valorCpp?: number
    valorIrpj?: number
    valorCsll?: number
    valorIcmsDif?: number
    origemDados?: string
    origemImpostosLinear?: string
    observacoes?: string
    percentualImpostos: number
    mesFechado: boolean
  }> = []

  // Mapa rápido de faturamento base apurado por competência para aplicar na defasagem
  const mapaFaturamentoBaseApurado = new Map<string, number>()

  for (const comp of compsOrdenadas) {
    const parts = comp.split('-')
    const ano = parseInt(parts[0], 10)
    const mes = parseInt(parts[1], 10)

    const darf = mapaDarfs.get(comp)
    const metaRealizado = mapaRealizadoMetas.get(comp)

    // REGRA DE FATURAMENTO BASE:
    // O Faturamento Base de cada loja/mês puxa AUTOMATICAMENTE o realizado_faturamento
    // de metas_mensais da competência, de TODAS as lojas, sem digitação manual.
    // Se o DARF já foi editado/salvo manualmente com faturamento diferente e origem manual, respeita o ajuste manual.
    let faturamentoFiscal = 0
    let origemFaturamentoBase:
      | 'Metas — realizado'
      | 'manual'
      | 'planilha'
      | 'fechamento'
      | 'aberto' = 'aberto'
    let faturamentoBaseManual = false

    if (metaRealizado !== undefined && metaRealizado > 0) {
      // Se houver DARF manual com faturamento diferente, permite ajuste manual
      if (
        darf &&
        darf.origem_dados === 'manual' &&
        darf.faturamento_base > 0 &&
        Math.abs(darf.faturamento_base - metaRealizado) > 0.01
      ) {
        faturamentoFiscal = darf.faturamento_base
        origemFaturamentoBase = 'manual'
        faturamentoBaseManual = true
      } else {
        faturamentoFiscal = metaRealizado
        origemFaturamentoBase = 'Metas — realizado'
      }
    } else if (darf && typeof darf.faturamento_base === 'number' && darf.faturamento_base > 0) {
      faturamentoFiscal = darf.faturamento_base
      origemFaturamentoBase = darf.origem_dados === 'manual' ? 'manual' : 'planilha'
      faturamentoBaseManual = darf.origem_dados === 'manual'
    } else {
      faturamentoFiscal = 0
      origemFaturamentoBase = 'aberto'
    }

    mapaFaturamentoBaseApurado.set(comp, faturamentoFiscal)

    // fonte_faturamento afeta RBT12, teto e projeção
    let faturamentoFonteSelecionada: number | null = null
    let temDadosFonteSelecionada = true

    if (fonteConfig === 'planilha') {
      if (faturamentoFiscal > 0) {
        faturamentoFonteSelecionada = faturamentoFiscal
      } else {
        temDadosFonteSelecionada = false
        faturamentoFonteSelecionada = null
      }
    } else if (fonteConfig === 'metas') {
      if (mapaRealizadoMetas.has(comp)) {
        const val = mapaRealizadoMetas.get(comp)!
        if (val > 0) {
          faturamentoFonteSelecionada = val
        } else {
          temDadosFonteSelecionada = false
          faturamentoFonteSelecionada = null
        }
      } else {
        temDadosFonteSelecionada = false
        faturamentoFonteSelecionada = null
      }
    } else if (fonteConfig === 'fechamentos') {
      if (mapaFechamentosMes.has(comp)) {
        const val = mapaFechamentosMes.get(comp)!
        if (val > 0) {
          faturamentoFonteSelecionada = val
        } else {
          temDadosFonteSelecionada = false
          faturamentoFonteSelecionada = null
        }
      } else {
        temDadosFonteSelecionada = false
        faturamentoFonteSelecionada = null
      }
    }

    if (!temDadosFonteSelecionada) {
      mesesSemDadosFonteCount++
    }

    // DEFASAGEM C+1 -> C DE DESPESAS DO GRUPO 'IMPOSTOS' E PREVALÊNCIA DA PLANILHA:
    // A coluna DARF da competência C recebe as despesas de impostos lançadas na competência C+1
    // (ex: despesa lançada em 2026-10 alimenta a coluna de 2026-09).
    const compSeguinte = obterCompetenciaProxima(comp)
    const despesasCompSeguinte = mapaDespesasImpostos.get(compSeguinte)

    let impostos = 0
    let origemImpostosLinear: string | undefined
    let origemDadosFinal = darf?.origem_dados

    // Regra de prevalência:
    // 1) Se existir DARF manual, respeita o ajuste manual salvo
    // 2) Se houver DARF importado da planilha (origem_dados = 'planilha_simples'), prevalece a planilha
    // 3) Senão, usa a soma das despesas do grupo Impostos com defasagem C+1 -> C
    // 4) Se não houver despesa nem planilha, usa valor gravado no DARF (se houver)
    if (darf && darf.origem_dados === 'manual' && typeof darf.valor_impostos === 'number') {
      impostos = darf.valor_impostos
      origemImpostosLinear = 'manual'
    } else if (
      darf &&
      darf.origem_dados === 'planilha_simples' &&
      typeof darf.valor_impostos === 'number' &&
      darf.valor_impostos > 0
    ) {
      impostos = darf.valor_impostos
      origemImpostosLinear = 'planilha_simples'
    } else if (despesasCompSeguinte && despesasCompSeguinte.total > 0) {
      impostos = despesasCompSeguinte.total
      origemImpostosLinear = 'Despesas — grupo Impostos'
      origemDadosFinal = 'despesas_grupo_impostos'
    } else if (darf && typeof darf.valor_impostos === 'number' && darf.valor_impostos > 0) {
      impostos = darf.valor_impostos
      origemImpostosLinear =
        darf.origem_dados === 'planilha_simples'
          ? 'planilha_simples'
          : darf.origem_dados || 'manual'
    }

    const valorPis = darf?.valor_pis || 0
    const valorCofins = darf?.valor_cofins || 0
    const valorCpp = darf?.valor_cpp || 0
    const valorIrpj = darf?.valor_irpj || 0
    const valorCsll = darf?.valor_csll || 0
    const valorIcmsDif = darf?.valor_icms_dif || 0

    // EXCEÇÃO L01: coluna Simples Federal = SOMA das diferenças de alíquota ICMS+PIS+COFINS+IRPJ+CSLL (não o DAS)
    if (ehL01) {
      const somaL01 = valorIcmsDif + valorPis + valorCofins + valorIrpj + valorCsll
      if (somaL01 > 0) {
        impostos = Math.round(somaL01 * 100) / 100
      }
    } else {
      const somaTributosIndividuais = valorPis + valorCofins + valorCpp + valorIrpj + valorCsll
      if (somaTributosIndividuais > 0 && impostos === 0) {
        impostos = somaTributosIndividuais
      }
    }

    // Vencimento dia 20 do mês seguinte
    let mesProx = mes + 1
    let anoProx = ano
    if (mesProx > 12) {
      mesProx = 1
      anoProx++
    }
    const dataVencimento =
      darf?.data_vencimento || `${anoProx}-${String(mesProx).padStart(2, '0')}-20`
    const mesPagamento = darf?.mes_pagamento || `${anoProx}-${String(mesProx).padStart(2, '0')}`

    let origemFaturamentoLinear: string | undefined
    if (origemFaturamentoBase === 'Metas — realizado') {
      origemFaturamentoLinear = 'metas'
    } else if (fonteConfig === 'fechamentos') {
      const stats = mapaFechamentosAuditadosMes.get(comp)
      if (stats && stats.dias > 0) {
        origemFaturamentoLinear =
          stats.auditados === stats.dias
            ? 'auditoria'
            : stats.auditados > 0
              ? 'parcialmente auditado'
              : 'bruto — pendente de auditoria'
      } else {
        origemFaturamentoLinear = 'sem fechamento'
      }
    } else if (fonteConfig === 'planilha') {
      origemFaturamentoLinear = 'planilha'
    } else if (fonteConfig === 'metas') {
      origemFaturamentoLinear = 'metas'
    }

    linhasTemp.push({
      id: darf?.id,
      competencia: comp,
      ano,
      mes,
      dataVencimento,
      mesPagamento,
      faturamento: faturamentoFiscal,
      origemFaturamentoBase,
      faturamentoBaseManual,
      faturamentoFonteSelecionada,
      temDadosFonteSelecionada,
      fonteFaturamentoUsada: fonteConfig,
      origemFaturamentoLinear,
      impostos,
      valorPis,
      valorCofins,
      valorCpp,
      valorIrpj,
      valorCsll,
      valorIcmsDif,
      origemDados: origemDadosFinal,
      origemImpostosLinear,
      observacoes: darf?.observacoes,
      percentualImpostos: 0, // calculado abaixo com defasagem
      mesFechado: impostos > 0,
    })
  }

  // 6. Janela móvel 12 meses e CÁLCULO DA ALÍQUOTA EFETIVA (% DE IMPOSTOS):
  // - REGRA PERMANENTE: o DARF da competência refere-se ao faturamento da PRÓPRIA competência
  //   (% = DARF da competência ÷ faturamento fiscal da MESMA competência).
  // - A defasagem ocorre apenas na DATA DE PAGAMENTO (DARF de jan pago em fev),
  //   NUNCA no denominador da alíquota.
  // - RBT12: faturamento acumulado dos últimos 12 meses até a competência baseado na FONTE CONFIGURADA
  // - Média móvel 12 meses: PONDERADA (soma impostos ÷ soma faturamento fiscal da mesma competência)
  const linhas: LinhaGradeImpostosView[] = []

  for (let i = 0; i < linhasTemp.length; i++) {
    const item = linhasTemp[i]

    // Competência anterior informativa:
    const compAnterior = obterCompetenciaAnterior(item.competencia)
    let fatMesAnterior = 0
    if (i > 0 && linhasTemp[i - 1].competencia === compAnterior) {
      fatMesAnterior = linhasTemp[i - 1].faturamento
    } else {
      fatMesAnterior = mapaFaturamentoBaseApurado.get(compAnterior) || 0
    }

    // Cálculo da alíquota efetiva: DARF da competência ÷ faturamento fiscal da própria competência
    const baseCompetenciaPropria = item.faturamento
    let percentualAliquota = 0
    if (item.impostos > 0 && baseCompetenciaPropria > 0) {
      percentualAliquota = (item.impostos / baseCompetenciaPropria) * 100
    }
    const percentualImpostosFinal = Math.round(percentualAliquota * 100) / 100

    // Janela dos últimos 12 meses (incluindo o mês atual)
    const inicioJanela = Math.max(0, i - 11)
    const janela = linhasTemp.slice(inicioJanela, i + 1)

    // RBT12 acumula o faturamento da fonte_faturamento configurada
    const rbt12Acumulado = janela.reduce(
      (acc, curr) => acc + (curr.faturamentoFonteSelecionada || 0),
      0,
    )

    // Média móvel ponderada: soma impostos / soma faturamento da própria competência nos meses fechados da janela
    const mesesFechadosJanela = janela.filter((j) => j.mesFechado && j.impostos > 0)
    let mediaMovel12Meses = 0
    if (mesesFechadosJanela.length > 0) {
      const somaImpJanela = mesesFechadosJanela.reduce((acc, curr) => acc + curr.impostos, 0)
      const somaFatJanela = mesesFechadosJanela.reduce((acc, curr) => acc + curr.faturamento, 0)
      mediaMovel12Meses = somaFatJanela > 0 ? (somaImpJanela / somaFatJanela) * 100 : 0
    } else {
      mediaMovel12Meses = percentualImpostosFinal
    }

    linhas.push({
      ...item,
      darfMesAnteriorComp: compAnterior,
      darfMesAnteriorFat: fatMesAnterior,
      percentualImpostos: percentualImpostosFinal,
      rbt12Acumulado,
      mediaMovel12Meses: Math.round(mediaMovel12Meses * 100) / 100,
    })
  }
  // RBT12 atual (últimos 12 meses da série mais recente)
  const ultimos12 = linhas.slice(-12)
  const rbt12Atual = ultimos12.reduce(
    (acc, curr) => acc + (curr.faturamentoFonteSelecionada || 0),
    0,
  )
  const percentualTetoUtilizado = tetoRbt12 > 0 ? (rbt12Atual / tetoRbt12) * 100 : 0

  // Regra do Acumulado de Faturamento Fiscal vs Impostos:
  // (1) ACUMULADO DE FATURAMENTO FISCAL soma TODOS os meses com realizado/faturamento na janela exibida,
  //     independente de ter DARF/imposto lançado (mesmo critério do acumulado de /metas).
  // (2) ACUMULADO DE IMPOSTOS soma apenas meses fechados (com DARF/imposto > 0).
  // (3) % EFETIVA ACUMULADA (% alíquota média): soma impostos (meses fechados) ÷ soma faturamento da MESMA competência desses meses fechados.
  const totalFaturamentoPeriodo = linhas.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
  const mesesFechados = linhas.filter((l) => l.mesFechado && l.impostos > 0)
  const totalImpostosPeriodo = mesesFechados.reduce((acc, curr) => acc + curr.impostos, 0)
  const fatMesesFechados = mesesFechados.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
  const aliquotaMediaPeriodo =
    fatMesesFechados > 0 ? (totalImpostosPeriodo / fatMesesFechados) * 100 : 0

  return {
    lojaId,
    lojaCodigo,
    lojaNome,
    empresaId,
    empresaCnpj,
    empresaRazao,
    metaFiscal2026,
    tetoRbt12,
    fonteFaturamento: fonteConfig,
    sociosParticipacao,
    rbt12Atual,
    percentualTetoUtilizado,
    linhas,
    totalFaturamentoPeriodo,
    totalImpostosPeriodo,
    aliquotaMediaPeriodo,
    mesesSemDadosFonteCount,
  }
}

/**
 * Consolida uma lista de Resumos de Impostos por Loja em um Resumo Consolidado global.
 * Garante que os totais por competência sejam a SOMA exata das lojas individuais,
 * sem distorções nem recalculos que desalinhem da planilha (fonte da verdade).
 */
export function consolidarResumosImpostos(
  resumosIndividuais: ResumoImpostosLoja[],
  metaFiscalConsolidada?: number,
  tetoConsolidado?: number,
): ResumoImpostosLoja {
  if (!resumosIndividuais || resumosIndividuais.length === 0) {
    return {
      lojaId: 'all',
      lojaCodigo: 'TODAS',
      lojaNome: 'Todas as Lojas (Consolidado)',
      metaFiscal2026: 0,
      tetoRbt12: 4800000,
      fonteFaturamento: 'fechamentos',
      rbt12Atual: 0,
      percentualTetoUtilizado: 0,
      linhas: [],
      totalFaturamentoPeriodo: 0,
      totalImpostosPeriodo: 0,
      aliquotaMediaPeriodo: 0,
      mesesSemDadosFonteCount: 0,
      detalhesPorLoja: [],
    }
  }

  // 1. Coleta todas as competências presentes em qualquer loja, ordenadas cronologicamente
  const compSet = new Set<string>()
  resumosIndividuais.forEach((r) => {
    r.linhas.forEach((l) => compSet.add(l.competencia))
  })
  const compsOrdenadas = Array.from(compSet).sort()

  // 2. Para cada competência, consolida somando os valores das lojas
  const linhasConsolidadas: LinhaGradeImpostosView[] = []

  for (let i = 0; i < compsOrdenadas.length; i++) {
    const comp = compsOrdenadas[i]
    const [anoStr, mesStr] = comp.split('-')
    const ano = parseInt(anoStr, 10)
    const mes = parseInt(mesStr, 10)

    let somaFaturamento = 0
    let somaImpostos = 0
    let somaPis = 0
    let somaCofins = 0
    let somaCpp = 0
    let somaIrpj = 0
    let somaCsll = 0
    let somaIcmsDif = 0
    let somaRbt12 = 0
    let somaFatMesAnterior = 0
    let somaFatFonte = 0
    let temAlgumDadoFonte = false
    let algumMesFechado = false
    let dataVencimento = ''
    let mesPagamento = ''

    resumosIndividuais.forEach((r) => {
      const linha = r.linhas.find((l) => l.competencia === comp)
      if (linha) {
        somaFaturamento += linha.faturamento || 0
        somaImpostos += linha.impostos || 0
        somaPis += linha.valorPis || 0
        somaCofins += linha.valorCofins || 0
        somaCpp += linha.valorCpp || 0
        somaIrpj += linha.valorIrpj || 0
        somaCsll += linha.valorCsll || 0
        somaIcmsDif += linha.valorIcmsDif || 0
        somaRbt12 += linha.rbt12Acumulado || 0
        somaFatMesAnterior += linha.darfMesAnteriorFat || 0

        if (
          linha.faturamentoFonteSelecionada !== null &&
          linha.faturamentoFonteSelecionada !== undefined
        ) {
          somaFatFonte += linha.faturamentoFonteSelecionada
          temAlgumDadoFonte = true
        }

        if (linha.mesFechado) {
          algumMesFechado = true
        }

        if (!dataVencimento && linha.dataVencimento) {
          dataVencimento = linha.dataVencimento
        }
        if (!mesPagamento && linha.mesPagamento) {
          mesPagamento = linha.mesPagamento
        }
      }
    })

    if (!dataVencimento) {
      let mesProx = mes + 1
      let anoProx = ano
      if (mesProx > 12) {
        mesProx = 1
        anoProx++
      }
      dataVencimento = `${anoProx}-${String(mesProx).padStart(2, '0')}-20`
      mesPagamento = `${anoProx}-${String(mesProx).padStart(2, '0')}`
    }

    // Alíquota consolidada:
    // soma impostos ÷ soma faturamento da MESMA competência
    const percentualImpostos =
      somaImpostos > 0 && somaFaturamento > 0
        ? Math.round((somaImpostos / somaFaturamento) * 10000) / 100
        : 0

    const compAnterior = obterCompetenciaAnterior(comp)

    linhasConsolidadas.push({
      competencia: comp,
      ano,
      mes,
      dataVencimento,
      mesPagamento,
      faturamento: Math.round(somaFaturamento * 100) / 100,
      origemFaturamentoBase: 'Metas — realizado',
      faturamentoFonteSelecionada: temAlgumDadoFonte ? Math.round(somaFatFonte * 100) / 100 : null,
      temDadosFonteSelecionada: temAlgumDadoFonte,
      fonteFaturamentoUsada: 'fechamentos',
      origemFaturamentoLinear: 'consolidado todas as lojas',
      impostos: Math.round(somaImpostos * 100) / 100,
      valorPis: Math.round(somaPis * 100) / 100,
      valorCofins: Math.round(somaCofins * 100) / 100,
      valorCpp: Math.round(somaCpp * 100) / 100,
      valorIrpj: Math.round(somaIrpj * 100) / 100,
      valorCsll: Math.round(somaCsll * 100) / 100,
      valorIcmsDif: Math.round(somaIcmsDif * 100) / 100,
      darfMesAnteriorComp: compAnterior,
      darfMesAnteriorFat: Math.round(somaFatMesAnterior * 100) / 100,
      origemDados: 'consolidado_todas_lojas',
      origemImpostosLinear: 'Consolidado (Soma das Lojas)',
      percentualImpostos,
      mediaMovel12Meses: 0, // calculado no loop abaixo
      rbt12Acumulado: Math.round(somaRbt12 * 100) / 100,
      mesFechado: algumMesFechado,
    })
  }

  // 3. Média móvel ponderada consolidada dos últimos 12 meses
  for (let i = 0; i < linhasConsolidadas.length; i++) {
    const inicioJanela = Math.max(0, i - 11)
    const janela = linhasConsolidadas.slice(inicioJanela, i + 1)
    const mesesFechadosJanela = janela.filter((j) => j.mesFechado && j.impostos > 0)

    let mediaMovel12Meses = 0
    if (mesesFechadosJanela.length > 0) {
      const somaImpJanela = mesesFechadosJanela.reduce((acc, curr) => acc + curr.impostos, 0)
      const somaFatJanela = mesesFechadosJanela.reduce((acc, curr) => {
        return acc + curr.faturamento
      }, 0)
      mediaMovel12Meses = somaFatJanela > 0 ? (somaImpJanela / somaFatJanela) * 100 : 0
    } else {
      mediaMovel12Meses = linhasConsolidadas[i].percentualImpostos
    }
    linhasConsolidadas[i].mediaMovel12Meses = Math.round(mediaMovel12Meses * 100) / 100
  }

  // 4. Totais gerais agregados
  // Acumulado de Faturamento Fiscal soma TODOS os meses com faturamento, igual /metas.
  // Impostos soma apenas meses fechados.
  // Alíquota média ponderada: soma impostos (meses fechados) ÷ soma faturamento da própria competência desses meses fechados.
  const totalFaturamentoPeriodo = linhasConsolidadas.reduce(
    (acc, curr) => acc + (curr.faturamento || 0),
    0,
  )
  const mesesFechados = linhasConsolidadas.filter((l) => l.mesFechado && l.impostos > 0)
  const totalImpostosPeriodo = mesesFechados.reduce((acc, curr) => acc + curr.impostos, 0)
  const fatMesesFechados = mesesFechados.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
  const aliquotaMediaPeriodo =
    fatMesesFechados > 0 ? (totalImpostosPeriodo / fatMesesFechados) * 100 : 0

  const rbt12Atual = resumosIndividuais.reduce((acc, curr) => acc + (curr.rbt12Atual || 0), 0)
  const tetoRbt12 =
    tetoConsolidado !== undefined && tetoConsolidado > 0
      ? tetoConsolidado
      : resumosIndividuais.reduce((acc, curr) => acc + (curr.tetoRbt12 || 4800000), 0)
  const metaFiscal2026 =
    metaFiscalConsolidada !== undefined
      ? metaFiscalConsolidada
      : resumosIndividuais.reduce((acc, curr) => acc + (curr.metaFiscal2026 || 0), 0)
  const percentualTetoUtilizado = tetoRbt12 > 0 ? (rbt12Atual / tetoRbt12) * 100 : 0

  return {
    lojaId: 'all',
    lojaCodigo: 'TODAS',
    lojaNome: 'Todas as Lojas (Consolidado)',
    metaFiscal2026,
    tetoRbt12,
    fonteFaturamento: 'fechamentos',
    rbt12Atual: Math.round(rbt12Atual * 100) / 100,
    percentualTetoUtilizado,
    linhas: linhasConsolidadas,
    totalFaturamentoPeriodo: Math.round(totalFaturamentoPeriodo * 100) / 100,
    totalImpostosPeriodo: Math.round(totalImpostosPeriodo * 100) / 100,
    aliquotaMediaPeriodo,
    mesesSemDadosFonteCount: 0,
    detalhesPorLoja: resumosIndividuais.map((r) => ({
      lojaId: r.lojaId,
      lojaCodigo: r.lojaCodigo,
      lojaNome: r.lojaNome,
      resumo: r,
    })),
  }
}

/**
 * Salva registros em lote vindos da importação determinística da planilha
 */
/**
 * Utilitário de sleep
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Função utilitária para executar operações com retry inteligente e backoff exponencial
 * para absorver erros 429 (Rate Limit / Too Many Requests) de forma transparente
 */
async function executarComRetry<T>(
  fn: () => Promise<T>,
  tentativasMax = 4,
  delayInicial = 1000,
): Promise<T> {
  let tentativa = 0
  let delay = delayInicial

  while (tentativa < tentativasMax) {
    try {
      return await fn()
    } catch (err: any) {
      tentativa++
      const status = err?.status || err?.response?.status || err?.statusCode
      const isRateLimit =
        status === 429 ||
        String(err?.message || '').includes('429') ||
        String(err?.message || '')
          .toLowerCase()
          .includes('too many requests')

      if (isRateLimit && tentativa < tentativasMax) {
        let tempoEspera = delay
        const retryAfterHeader =
          err?.response?.headers?.get?.('retry-after') ||
          err?.headers?.['retry-after'] ||
          err?.response?.headers?.['retry-after']

        if (retryAfterHeader) {
          const parsedSec = parseInt(String(retryAfterHeader), 10)
          if (!isNaN(parsedSec) && parsedSec > 0) {
            tempoEspera = parsedSec * 1000
          }
        } else {
          const jitter = Math.floor(Math.random() * 300)
          tempoEspera = delay + jitter
          delay *= 2
        }

        console.warn(
          `[Impostos Import] 429 Rate Limit detectado. Tentativa ${tentativa}/${tentativasMax}. Aguardando ${tempoEspera}ms antes de retentar...`,
        )
        await sleep(tempoEspera)
      } else {
        throw err
      }
    }
  }

  throw new Error('Número máximo de tentativas excedido')
}

export interface SalvarDarfManualInput {
  loja_id: string
  empresa_id?: string
  competencia: string // YYYY-MM
  data_vencimento?: string // YYYY-MM-DD (padrão dia 20 do mês seguinte)
  mes_pagamento?: string // YYYY-MM (padrão mês seguinte)
  faturamento_base: number
  valor_impostos?: number
  valor_pis?: number
  valor_cofins?: number
  valor_cpp?: number
  valor_irpj?: number
  valor_csll?: number
  valor_icms_dif?: number
  observacoes?: string
  faturamento_base_manual?: boolean
  eh_loja_01?: boolean
}

/**
 * Calcula a competência imediatamente anterior (ex: '2026-10' -> '2026-09', '2026-01' -> '2025-12').
 */
export function obterCompetenciaAnterior(competencia: string): string {
  if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) return ''
  const [anoStr, mesStr] = competencia.split('-')
  let ano = parseInt(anoStr, 10)
  let mes = parseInt(mesStr, 10) - 1
  if (mes < 1) {
    mes = 12
    ano -= 1
  }
  return `${ano}-${String(mes).padStart(2, '0')}`
}

/**
 * Calcula a competência imediatamente seguinte (ex: '2026-09' -> '2026-10', '2026-12' -> '2027-01').
 */
export function obterCompetenciaProxima(competencia: string): string {
  if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) return ''
  const [anoStr, mesStr] = competencia.split('-')
  let ano = parseInt(anoStr, 10)
  let mes = parseInt(mesStr, 10) + 1
  if (mes > 12) {
    mes = 1
    ano += 1
  }
  return `${ano}-${String(mes).padStart(2, '0')}`
}

export interface DespesaImpostoItem {
  id: string
  loja_id: string
  competencia: string
  valor: number
  tipo?: string
  grupo_id?: string
  fornecedor_id?: string
  fornecedor_nome?: string
  descricao_id?: string
  observacao?: string
  expand?: {
    fornecedor_id?: {
      id?: string
      nome?: string
      razao_social?: string
    }
    descricao_id?: {
      id?: string
      descricao_padronizada?: string
    }
  }
}

/**
 * Normaliza uma string removendo acentos e espaços extras para comparação insensível.
 */
function normalizarTextoComparacao(txt?: string): string {
  if (!txt) return ''
  return txt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Determina se uma despesa do grupo Impostos deve compor a coluna "Simples Federal".
 * REGRA FISCAL E DE NEGÓCIO:
 * - A coluna Simples Federal deve somar APENAS as despesas do Simples Nacional do grupo Impostos.
 * - Identificação por:
 *   * Fornecedor contendo 'SIMPLES' (ex: 'SIMPLES', 'Darf( SIMPLES )' quando for o simples nacional)
 *   * Descrição padronizada contendo 'Simples Nacional' ou 'SIMPLES'
 *   * Observação contendo 'Simples' ou 'Simples Nacional'
 * - EXCLUSÕES EXPLÍCITAS (NUNCA entram na coluna Simples Federal):
 *   * 'Outros (Impostos)'
 *   * 'ISS'
 *   * 'DARF' avulso / 'Irrpj (DARF)' / 'IRPJ (DARF)'
 *   * 'GARE' / 'Gare Dif Icms' / ICMS Difal avulso
 *   * Outros tributos isolados que não sejam o Simples Nacional unificado
 */
export function ehDespesaSimplesNacional(
  item: {
    fornecedor_nome?: string
    observacao?: string
    descricao_padronizada?: string
    expand?: {
      fornecedor_id?: { nome?: string; razao_social?: string }
      descricao_id?: { descricao_padronizada?: string }
    }
  },
  ehLoja01?: boolean,
): boolean {
  const forn = normalizarTextoComparacao(
    item.expand?.fornecedor_id?.nome ||
      item.expand?.fornecedor_id?.razao_social ||
      item.fornecedor_nome ||
      '',
  )
  const desc = normalizarTextoComparacao(
    item.expand?.descricao_id?.descricao_padronizada || item.descricao_padronizada || '',
  )
  const obs = normalizarTextoComparacao(item.observacao || '')

  // 1. Exclusões explícitas para TODAS as lojas (inclusive L01):
  // - 'Outros (Impostos)' ou 'Outros Impostos'
  if (
    desc.includes('outros') ||
    forn.includes('outros') ||
    desc.includes('outros (impostos)') ||
    forn.includes('outros (impostos)')
  ) {
    return false
  }

  // - ISS isolado
  if (desc === 'iss' || forn === 'iss' || desc.startsWith('iss ') || forn.startsWith('iss ')) {
    return false
  }

  // - GARE isolada
  if (desc.includes('gare') || forn.includes('gare')) {
    return false
  }

  // 2. EXCEÇÃO L01 (Lucro Presumido / Regra L01):
  // Na L01, os tributos federais e ICMS Diferencial são recolhidos de forma discriminada
  // (PIS, COFINS, IRPJ/IRRPJ, CSLL e Diferença de Alíquota do ICMS / Difal).
  // Eles NÃO contêm a palavra 'simples', mas compõem a coluna Simples Federal (soma).
  if (ehLoja01) {
    const ehPis =
      forn === 'pis' || desc === 'pis' || forn.startsWith('pis ') || desc.startsWith('pis ')
    const ehCofins =
      forn === 'cofins' ||
      desc === 'cofins' ||
      forn.startsWith('cofins ') ||
      desc.startsWith('cofins ')
    const ehIrpj =
      forn.includes('irpj') ||
      forn.includes('irrpj') ||
      desc.includes('irpj') ||
      desc.includes('irrpj')
    const ehCsll =
      forn === 'csll' || desc === 'csll' || forn.startsWith('csll ') || desc.startsWith('csll ')
    const ehIcmsDifal =
      forn.includes('difal') ||
      desc.includes('difal') ||
      forn.includes('diferenca de aliquota do icms') ||
      desc.includes('diferenca de aliquota do icms') ||
      forn.includes('diferenca de aliquota') ||
      desc.includes('diferenca de aliquota')

    const contemSimplesL01 =
      forn.includes('simples') || desc.includes('simples') || obs.includes('simples')

    return ehPis || ehCofins || ehIrpj || ehCsll || ehIcmsDifal || contemSimplesL01
  }

  // 3. Regra padrão para DEMAIS LOJAS (Simples Nacional tradicional):
  // Exige menção a 'simples' em fornecedor, descrição ou observação
  const contemSimples =
    forn.includes('simples') || desc.includes('simples') || obs.includes('simples')

  if (!contemSimples) {
    return false
  }

  // Se for DARF avulso de IRPJ / CSLL sem menção ao Simples
  if (
    (desc.includes('irrpj') ||
      desc.includes('irpj') ||
      forn.includes('irrpj') ||
      forn.includes('irpj')) &&
    !contemSimples
  ) {
    return false
  }

  // Se a descrição é DARF pura e a observação/fornecedor não confirmam Simples
  if ((desc === 'darf' || forn === 'darf') && !contemSimples) {
    return false
  }

  // Se chegou aqui com contemSimples=true e sem as exclusões, é Simples Nacional
  return true
}

/**
 * Busca e agrega lançamentos de despesas do grupo 'Impostos' (grupo_id = 'ogbwvjdfea9zzvn')
 * por competência e loja. Retorna um Map onde a chave é a competência da despesa (ex: '2026-10')
 * e o valor é a soma dos valores dos lançamentos DO SIMPLES NACIONAL.
 *
 * Filtra APENAS despesas de Simples Nacional (excluindo 'Outros (Impostos)', ISS, DARF avulso, GARE).
 * Para a Loja 01 (L01), aplica a exceção onde tributos individuais (PIS, COFINS, IRPJ/IRRPJ, CSLL e Difal)
 * somam na coluna Simples Federal mesmo sem conter a palavra 'simples'.
 */
export async function buscarDespesasGrupoImpostosPorLoja(
  lojaId: string,
  ehLoja01?: boolean,
): Promise<Map<string, { total: number; count: number }>> {
  const mapa = new Map<string, { total: number; count: number }>()
  try {
    const filter = `loja_id = '${lojaId}' && grupo_id = '${GRUPO_DESPESAS_IMPOSTOS_ID}' && (tipo = 'despesa' || tipo = '' || tipo = null)`
    const lancamentos = await pb
      .collection('despesas_lancamentos')
      .getFullList<DespesaImpostoItem>({
        filter,
        sort: 'competencia',
        expand: 'descricao_id,fornecedor_id',
      })

    for (const l of lancamentos) {
      const comp = l.competencia || ''
      if (!comp) continue

      // Filtra apenas despesas pertinentes ao Simples Nacional
      const descPadrao = l.expand?.descricao_id?.descricao_padronizada || ''
      const ehSimples = ehDespesaSimplesNacional(
        {
          fornecedor_nome: l.fornecedor_nome,
          observacao: l.observacao,
          descricao_padronizada: descPadrao,
          expand: l.expand,
        },
        ehLoja01,
      )

      if (!ehSimples) {
        continue
      }

      const valor = typeof l.valor === 'number' ? l.valor : 0
      const atual = mapa.get(comp) || { total: 0, count: 0 }
      atual.total = Math.round((atual.total + valor) * 100) / 100
      atual.count += 1
      mapa.set(comp, atual)
    }
  } catch (err) {
    console.warn('Erro ao carregar despesas do grupo Impostos para a loja:', err)
  }
  return mapa
}

/**
 * Calcula os impostos e alíquota para lançamento manual:
 * - Exceção L01: Simples Federal = SOMA de ICMS dif + PIS + COFINS + IRPJ + CSLL (não o DAS).
 * - Demais lojas: se as parcelas detalhadas forem preenchidas (soma > 0), valor_impostos = soma delas.
 * - Caso contrário, usa valor_impostos informado diretamente.
 * - alíquota_efetiva: usa o faturamento informado (ou faturamento base do mês anterior na defasagem).
 */
export function calcularImpostosManual(input: {
  faturamento_base: number
  valor_impostos?: number
  valor_pis?: number
  valor_cofins?: number
  valor_cpp?: number
  valor_irpj?: number
  valor_csll?: number
  valor_icms_dif?: number
  eh_loja_01?: boolean
  faturamento_mes_anterior?: number
}): {
  valor_impostos: number
  aliquota_efetiva: number
  usouSomaParcelas: boolean
} {
  const pis = Math.max(0, input.valor_pis || 0)
  const cofins = Math.max(0, input.valor_cofins || 0)
  const cpp = Math.max(0, input.valor_cpp || 0)
  const irpj = Math.max(0, input.valor_irpj || 0)
  const csll = Math.max(0, input.valor_csll || 0)
  const icmsDif = Math.max(0, input.valor_icms_dif || 0)

  let valorFinalImpostos = 0
  let usouSomaParcelas = false

  if (input.eh_loja_01) {
    // Exceção L01: coluna Simples Federal = SOMA das diferenças de alíquota ICMS + PIS + COFINS + IRPJ + CSLL (não o DAS)
    const somaL01 = icmsDif + pis + cofins + irpj + csll
    const preencheuL01 =
      (input.valor_icms_dif !== undefined && input.valor_icms_dif > 0) ||
      (input.valor_pis !== undefined && input.valor_pis > 0) ||
      (input.valor_cofins !== undefined && input.valor_cofins > 0) ||
      (input.valor_irpj !== undefined && input.valor_irpj > 0) ||
      (input.valor_csll !== undefined && input.valor_csll > 0)

    if (preencheuL01 || somaL01 > 0) {
      valorFinalImpostos = Math.round(somaL01 * 100) / 100
      usouSomaParcelas = true
    } else {
      valorFinalImpostos = Math.max(0, input.valor_impostos || 0)
      valorFinalImpostos = Math.round(valorFinalImpostos * 100) / 100
    }
  } else {
    const somaParcelas = pis + cofins + cpp + irpj + csll
    const preencheuParcelas =
      (input.valor_pis !== undefined && input.valor_pis > 0) ||
      (input.valor_cofins !== undefined && input.valor_cofins > 0) ||
      (input.valor_cpp !== undefined && input.valor_cpp > 0) ||
      (input.valor_irpj !== undefined && input.valor_irpj > 0) ||
      (input.valor_csll !== undefined && input.valor_csll > 0)

    if (preencheuParcelas && somaParcelas > 0) {
      valorFinalImpostos = Math.round(somaParcelas * 100) / 100
      usouSomaParcelas = true
    } else {
      valorFinalImpostos = Math.max(0, input.valor_impostos || 0)
      valorFinalImpostos = Math.round(valorFinalImpostos * 100) / 100
    }
  }

  // Denominador para alíquota: usa o faturamento_base da própria competência.
  // Caso não informado faturamento_base mas informado faturamento_mes_anterior como fallback legado, utiliza-o.
  const baseCalculo =
    input.faturamento_base !== undefined && input.faturamento_base > 0
      ? input.faturamento_base
      : Math.max(0, input.faturamento_mes_anterior || 0)

  const aliquota = baseCalculo > 0 ? (valorFinalImpostos / baseCalculo) * 100 : 0
  const aliquotaArredondada = Math.round(aliquota * 10000) / 10000

  return {
    valor_impostos: valorFinalImpostos,
    aliquota_efetiva: aliquotaArredondada,
    usouSomaParcelas,
  }
}

/**
 * Sugere a data de vencimento padrão para uma competência YYYY-MM:
 * Dia 20 do mês subsequente (YYYY-MM-20).
 */
export function sugerirVencimentoDarf(competencia: string): {
  data_vencimento: string
  mes_pagamento: string
} {
  if (!competencia || !competencia.includes('-')) {
    const hoje = new Date()
    const ano = hoje.getFullYear()
    const mes = hoje.getMonth() + 1
    return {
      data_vencimento: `${ano}-${String(mes).padStart(2, '0')}-20`,
      mes_pagamento: `${ano}-${String(mes).padStart(2, '0')}`,
    }
  }

  const [anoStr, mesStr] = competencia.split('-')
  let ano = parseInt(anoStr, 10)
  let mes = parseInt(mesStr, 10) + 1
  if (mes > 12) {
    mes = 1
    ano++
  }

  const mesFormatado = String(mes).padStart(2, '0')
  return {
    data_vencimento: `${ano}-${mesFormatado}-20`,
    mes_pagamento: `${ano}-${mesFormatado}`,
  }
}

/**
 * Salva ou atualiza manualmente um registro na tabela darf_simples_mensais.
 * - Faz upsert por loja_id + competencia (índice único existente).
 * - Define origem_dados = 'manual'.
 * - Se estava antes como 'planilha_simples' ou continha dados importados, marca origem_dados = 'manual'
 *   e preserva/atualiza observacoes linear informando que foi alterado manualmente.
 */
export async function salvarDarfManual(input: SalvarDarfManualInput): Promise<DarfSimplesRegistro> {
  if (!input.loja_id) {
    throw new Error('A loja é obrigatória para o lançamento.')
  }
  if (!input.competencia || !/^\d{4}-\d{2}$/.test(input.competencia)) {
    throw new Error('Competência inválida. Formato esperado: AAAA-MM.')
  }

  const [anoStr, mesStr] = input.competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)

  const calc = calcularImpostosManual({
    faturamento_base: input.faturamento_base,
    valor_impostos: input.valor_impostos,
    valor_pis: input.valor_pis,
    valor_cofins: input.valor_cofins,
    valor_cpp: input.valor_cpp,
    valor_irpj: input.valor_irpj,
    valor_csll: input.valor_csll,
    valor_icms_dif: input.valor_icms_dif,
    eh_loja_01: input.eh_loja_01,
  })

  const defaults = sugerirVencimentoDarf(input.competencia)
  const dataVencimento = input.data_vencimento || defaults.data_vencimento
  const mesPagamento = input.mes_pagamento || defaults.mes_pagamento

  // 1. Busca se já existe um registro para loja_id + competencia
  let existente: DarfSimplesRegistro | null = null
  try {
    existente = await pb
      .collection('darf_simples_mensais')
      .getFirstListItem<DarfSimplesRegistro>(
        `loja_id = '${input.loja_id}' && competencia = '${input.competencia}'`,
      )
  } catch {
    existente = null
  }

  // Tratamento de observações se era planilha
  let observacoesFinal = input.observacoes?.trim() || ''
  if (existente && existente.origem_dados && existente.origem_dados !== 'manual') {
    const avisoManual = `[Alterado manualmente sobre ${existente.origem_dados}]`
    if (!observacoesFinal.includes(avisoManual)) {
      observacoesFinal = observacoesFinal ? `${avisoManual} ${observacoesFinal}` : avisoManual
    }
  }

  const payload: any = {
    loja_id: input.loja_id,
    ano,
    mes,
    competencia: input.competencia,
    data_vencimento: dataVencimento,
    mes_pagamento: mesPagamento,
    faturamento_base: Math.round(input.faturamento_base * 100) / 100,
    valor_impostos: calc.valor_impostos,
    aliquota_efetiva: calc.aliquota_efetiva,
    valor_pis: input.valor_pis !== undefined ? Math.round(input.valor_pis * 100) / 100 : 0,
    valor_cofins: input.valor_cofins !== undefined ? Math.round(input.valor_cofins * 100) / 100 : 0,
    valor_cpp: input.valor_cpp !== undefined ? Math.round(input.valor_cpp * 100) / 100 : 0,
    valor_irpj: input.valor_irpj !== undefined ? Math.round(input.valor_irpj * 100) / 100 : 0,
    valor_csll: input.valor_csll !== undefined ? Math.round(input.valor_csll * 100) / 100 : 0,
    valor_icms_dif:
      input.valor_icms_dif !== undefined ? Math.round(input.valor_icms_dif * 100) / 100 : 0,
    origem_dados: 'manual',
    observacoes: observacoesFinal,
  }

  if (input.empresa_id) {
    payload.empresa_id = input.empresa_id
  }

  if (existente?.id) {
    return await pb
      .collection('darf_simples_mensais')
      .update<DarfSimplesRegistro>(existente.id, payload)
  } else {
    return await pb.collection('darf_simples_mensais').create<DarfSimplesRegistro>(payload)
  }
}

export interface ResultadoImportacaoImpostosLote {
  sucesso: boolean
  totalProcessadosDarf: number
  criadosDarf: number
  atualizadosDarf: number
  metasCriadas: number
  metasAtualizadas: number
  totalMetasFiscais: number
  erros?: string[]
}

/**
 * Salva registros em lote vindos da importação determinística da planilha.
 * PREFERENCIAL: Endpoint server-side em lote (/backend/v1/impostos/importar-lote)
 * imune a 429 Too Many Requests, executando upsert atômico e idempotente no SQLite.
 * FALLBACK: Gravação sequencial controlada pelo cliente com retry e backoff exponencial real.
 */
export async function salvarLoteImportacaoSimples(
  resultado: ResultadoParseSimplesNacional,
  origemArquivo: string = '3.controle-do-simples-federal.xlsx',
  onProgresso?: (progresso: { etapa: string; concluidos: number; total: number }) => void,
): Promise<{ criadosDarf: number; atualizadosDarf: number; metasAtualizadas: number }> {
  // 1. TENTATIVA PREFERENCIAL: ENDPOINT EM LOTE NO SERVIDOR (HOOK PB_HOOKS)
  try {
    if (onProgresso) {
      onProgresso({
        etapa: 'Enviando lote completo ao servidor...',
        concluidos: 0,
        total: resultado.itensMes.length,
      })
    }

    const payloadBackend = {
      origemArquivo,
      tetoPadrao: resultado.tetoPadrao || 4800000,
      itensMes: resultado.itensMes.map((it) => ({
        lojaCodigo: it.lojaCodigo,
        abaLojaKey: it.abaLojaKey,
        competencia: it.competencia,
        ano: it.ano,
        mes: it.mes,
        dataVencimento: it.dataVencimento,
        mesPagamento: it.mesPagamento,
        faturamentoBase: it.faturamentoBase,
        valorImpostos: it.valorImpostos,
        aliquotaEfetivaOriginal: it.aliquotaEfetivaOriginal,
      })),
      metasFiscais: resultado.metasFiscais.map((mf) => ({
        lojaCodigo: mf.lojaCodigo,
        abaLojaKey: mf.abaLojaKey,
        sociosParticipacao: mf.sociosParticipacao,
        metaFiscal2026: mf.metaFiscal2026,
        rbt12Planilha: mf.rbt12Planilha,
        ano: 2026,
      })),
    }

    const resHook = await pb.send<ResultadoImportacaoImpostosLote>(
      '/backend/v1/impostos/importar-lote',
      {
        method: 'POST',
        body: payloadBackend,
      },
    )

    if (resHook && typeof resHook.totalProcessadosDarf === 'number') {
      if (onProgresso) {
        onProgresso({
          etapa: 'Concluído pelo servidor',
          concluidos: resHook.totalProcessadosDarf,
          total: resHook.totalProcessadosDarf,
        })
      }
      return {
        criadosDarf: resHook.criadosDarf,
        atualizadosDarf: resHook.atualizadosDarf,
        metasAtualizadas: resHook.totalMetasFiscais,
      }
    }
  } catch (errHook: any) {
    console.warn(
      '[Impostos Import] Falha ao gravar via endpoint hook backend, iniciando fallback cliente sequencial:',
      errHook,
    )
  }

  // 2. FALLBACK SEGURO DO CLIENTE COM RETRY E BACKOFF EXPONENCIAL
  const lojas = await executarComRetry(
    async () => await pb.collection('lojas').getFullList({ sort: 'codigo' }),
    3,
    500,
  )
  const mapaLojas = new Map<string, any>()
  lojas.forEach((l) => {
    mapaLojas.set(l.codigo, l)
    mapaLojas.set(l.codigo.toUpperCase(), l)
    const num = l.codigo.replace(/\D/g, '')
    if (num) {
      mapaLojas.set(`L${parseInt(num, 10)}`, l)
      mapaLojas.set(`L${parseInt(num, 10)}`.toUpperCase(), l)
      mapaLojas.set(`Loja ${num.padStart(2, '0')}`, l)
      mapaLojas.set(`Loja ${num.padStart(2, '0')}`.toUpperCase(), l)
    }
  })

  let criadosDarf = 0
  let atualizadosDarf = 0
  let metasAtualizadas = 0

  const totalGeral = resultado.itensMes.length
  let indexDarf = 0

  // 1. Gravar/atualizar itens mensais de DARF
  for (const item of resultado.itensMes) {
    indexDarf++
    const loja =
      mapaLojas.get(item.lojaCodigo) ||
      mapaLojas.get(item.lojaCodigo.toUpperCase()) ||
      mapaLojas.get(item.abaLojaKey) ||
      mapaLojas.get(item.abaLojaKey.toUpperCase())
    if (!loja) continue

    const empresaId = loja.empresa_id || undefined

    // Verifica se já existe com retry
    let existente: any = null
    try {
      existente = await executarComRetry(
        async () =>
          await pb
            .collection('darf_simples_mensais')
            .getFirstListItem(`loja_id = '${loja.id}' && competencia = '${item.competencia}'`),
        3,
        500,
      )
    } catch {
      /* intentionally ignored */
    }

    const aliquota =
      item.faturamentoBase > 0 ? (item.valorImpostos / item.faturamentoBase) * 100 : 0

    const payload = {
      loja_id: loja.id,
      empresa_id: empresaId,
      ano: item.ano,
      mes: item.mes,
      competencia: item.competencia,
      data_vencimento: item.dataVencimento,
      mes_pagamento: item.mesPagamento,
      faturamento_base: item.faturamentoBase,
      valor_impostos: item.valorImpostos,
      aliquota_efetiva: Math.round(aliquota * 10000) / 10000,
      origem_dados: origemArquivo,
      observacoes: item.aliquotaEfetivaOriginal
        ? `Aba % original: ${item.aliquotaEfetivaOriginal}%`
        : '',
    }

    await executarComRetry(
      async () => {
        if (existente?.id) {
          await pb.collection('darf_simples_mensais').update(existente.id, payload)
          atualizadosDarf++
        } else {
          await pb.collection('darf_simples_mensais').create(payload)
          criadosDarf++
        }
      },
      4,
      1000,
    )

    if (onProgresso && indexDarf % 10 === 0) {
      onProgresso({
        etapa: `Gravando DARFs (${indexDarf}/${totalGeral})...`,
        concluidos: indexDarf,
        total: totalGeral,
      })
    }

    await sleep(60)
  }

  // 2. Gravar metas fiscais e sócios por empresa/loja
  for (const mf of resultado.metasFiscais) {
    const loja =
      mapaLojas.get(mf.lojaCodigo) ||
      mapaLojas.get(mf.lojaCodigo.toUpperCase()) ||
      mapaLojas.get(mf.abaLojaKey) ||
      mapaLojas.get(mf.abaLojaKey.toUpperCase())
    if (!loja || !loja.empresa_id) continue

    let existente: any = null
    try {
      existente = await executarComRetry(
        async () =>
          await pb
            .collection('metas_fiscais_cnpj')
            .getFirstListItem(`empresa_id = '${loja.empresa_id}' && ano = 2026`),
        3,
        500,
      )
    } catch {
      /* intentionally ignored */
    }

    const payload = {
      empresa_id: loja.empresa_id,
      loja_id: loja.id,
      ano: 2026,
      meta_fiscal_anual: mf.metaFiscal2026,
      teto_rbt12: resultado.tetoPadrao || 4800000,
      fonte_faturamento: 'planilha',
      socios_participacao: mf.sociosParticipacao || '',
      observacoes: `RBT12 Planilha ref: ${mf.rbt12Planilha}`,
    }

    await executarComRetry(
      async () => {
        if (existente?.id) {
          await pb.collection('metas_fiscais_cnpj').update(existente.id, payload)
        } else {
          await pb.collection('metas_fiscais_cnpj').create(payload)
        }
      },
      4,
      1000,
    )
    metasAtualizadas++
    await sleep(60)
  }

  return { criadosDarf, atualizadosDarf, metasAtualizadas }
}
