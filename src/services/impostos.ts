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
  aliquota_efetiva: number
  origem_dados?: string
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

export interface LinhaGradeImpostosView {
  competencia: string
  ano: number
  mes: number
  dataVencimento: string
  mesPagamento: string
  faturamento: number
  fonteFaturamentoUsada: 'metas' | 'planilha'
  impostos: number
  percentualImpostos: number // DERIVADO: impostos / faturamento * 100
  mediaMovel12Meses: number // DERIVADA: média dos % dos últimos 12 meses encerrados
  rbt12Acumulado: number // DERIVADO: soma faturamento últimos 12 meses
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
      fonte_faturamento: dados.fonte_faturamento || 'metas',
      socios_participacao: dados.socios_participacao || '',
    })
  }
}

/**
 * Constrói a Grade CNPJ/Loja com todos os indicadores derivados:
 * - Faturamento: metas_mensais.realizado_faturamento quando disponível; senão faturamento da planilha
 * - % Impostos / Faturamento DERIVADO (impostos / faturamento * 100)
 * - Média móvel 12 meses dos percentuais
 * - RBT12 nos últimos 12 meses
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
  // 1. Busca DARFs da loja
  const darfs = await listarDarfPorLoja(lojaId)

  // 2. Busca metas_mensais da mesma loja para derivar faturamento realizado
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
    if (m.competencia && m.realizado_faturamento > 0) {
      mapaRealizadoMetas.set(m.competencia, m.realizado_faturamento)
    }
  }

  // 3. Busca config fiscal
  const configFiscal = await obterConfigFiscalLoja(lojaId, empresaId, 2026)
  const metaFiscal2026 = configFiscal?.meta_fiscal_anual || 0
  const tetoRbt12 = configFiscal?.teto_rbt12 || 4800000
  const fonteConfig = configFiscal?.fonte_faturamento || 'metas'
  const sociosParticipacao = configFiscal?.socios_participacao || ''

  // 4. Montar lista ordenada de competências disponíveis
  // Unifica competências vindas dos DARFs e das metas
  const compSet = new Set<string>()
  darfs.forEach((d) => compSet.add(d.competencia))
  metasMensais.forEach((m) => {
    if (m.competencia) compSet.add(m.competencia)
  })

  const compsOrdenadas = Array.from(compSet).sort()

  const mapaDarfs = new Map<string, DarfSimplesRegistro>()
  darfs.forEach((d) => mapaDarfs.set(d.competencia, d))

  const linhasTemp: Array<{
    competencia: string
    ano: number
    mes: number
    dataVencimento: string
    mesPagamento: string
    faturamento: number
    fonteFaturamentoUsada: 'metas' | 'planilha'
    impostos: number
    percentualImpostos: number
  }> = []

  for (const comp of compsOrdenadas) {
    const parts = comp.split('-')
    const ano = parseInt(parts[0], 10)
    const mes = parseInt(parts[1], 10)

    const darf = mapaDarfs.get(comp)
    const fatPlanilha = darf?.faturamento_base || 0
    const fatMeta = mapaRealizadoMetas.get(comp) || 0

    let faturamento = fatPlanilha
    let fonteUsada: 'metas' | 'planilha' = 'planilha'

    if (fonteConfig === 'metas' && fatMeta > 0) {
      faturamento = fatMeta
      fonteUsada = 'metas'
    } else if (fatPlanilha > 0) {
      faturamento = fatPlanilha
      fonteUsada = 'planilha'
    } else if (fatMeta > 0) {
      faturamento = fatMeta
      fonteUsada = 'metas'
    }

    const impostos = darf?.valor_impostos || 0

    // DERIVAÇÃO ESTRITA: % Impostos ÷ Faturamento (NUNCA digitado)
    const percentualImpostos = faturamento > 0 ? (impostos / faturamento) * 100 : 0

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

    linhasTemp.push({
      competencia: comp,
      ano,
      mes,
      dataVencimento,
      mesPagamento,
      faturamento,
      fonteFaturamentoUsada: fonteUsada,
      impostos,
      percentualImpostos,
    })
  }

  // 5. Calcula DERIVADOS de janela móvel 12 meses:
  // - RBT12 (faturamento acumulado dos últimos 12 meses até a competência)
  // - Média móvel 12 meses dos percentuais de impostos
  const linhas: LinhaGradeImpostosView[] = []

  for (let i = 0; i < linhasTemp.length; i++) {
    const item = linhasTemp[i]

    // Janela dos últimos 12 meses (incluindo o mês atual)
    const inicioJanela = Math.max(0, i - 11)
    const janela = linhasTemp.slice(inicioJanela, i + 1)

    const rbt12Acumulado = janela.reduce((acc, curr) => acc + curr.faturamento, 0)

    // Média móvel dos percentuais na janela
    const itensComPct = janela.filter((j) => j.percentualImpostos > 0)
    const mediaMovel12Meses =
      itensComPct.length > 0
        ? itensComPct.reduce((acc, curr) => acc + curr.percentualImpostos, 0) / itensComPct.length
        : item.percentualImpostos

    linhas.push({
      ...item,
      mediaMovel12Meses,
      rbt12Acumulado,
    })
  }

  // RBT12 atual (últimos 12 meses da série mais recente)
  const ultimos12 = linhas.slice(-12)
  const rbt12Atual = ultimos12.reduce((acc, curr) => acc + curr.faturamento, 0)
  const percentualTetoUtilizado = tetoRbt12 > 0 ? (rbt12Atual / tetoRbt12) * 100 : 0

  const totalFaturamentoPeriodo = linhas.reduce((acc, curr) => acc + curr.faturamento, 0)
  const totalImpostosPeriodo = linhas.reduce((acc, curr) => acc + curr.impostos, 0)
  const aliquotaMediaPeriodo =
    totalFaturamentoPeriodo > 0 ? (totalImpostosPeriodo / totalFaturamentoPeriodo) * 100 : 0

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
  }
}

/**
 * Salva registros em lote vindos da importação determinística da planilha
 */
export async function salvarLoteImportacaoSimples(
  resultado: ResultadoParseSimplesNacional,
  origemArquivo: string = '3.controle-do-simples-federal.xlsx',
): Promise<{ criadosDarf: number; atualizadosDarf: number; metasAtualizadas: number }> {
  // Carrega lojas e empresas do banco para mapear códigos
  const lojas = await pb.collection('lojas').getFullList({ sort: 'codigo' })
  const mapaLojas = new Map<string, any>()
  lojas.forEach((l) => {
    mapaLojas.set(l.codigo, l)
    // Map L01, L02..
    const num = l.codigo.replace(/\D/g, '')
    if (num) {
      mapaLojas.set(`L${parseInt(num, 10)}`, l)
      mapaLojas.set(`Loja ${num.padStart(2, '0')}`, l)
    }
  })

  let criadosDarf = 0
  let atualizadosDarf = 0
  let metasAtualizadas = 0

  // 1. Gravar/atualizar itens mensais de DARF
  for (const item of resultado.itensMes) {
    const loja = mapaLojas.get(item.lojaCodigo) || mapaLojas.get(item.abaLojaKey)
    if (!loja) continue

    const empresaId = loja.empresa_id || undefined

    // Verifica se já existe
    let existente: any = null
    try {
      existente = await pb
        .collection('darf_simples_mensais')
        .getFirstListItem(`loja_id = '${loja.id}' && competencia = '${item.competencia}'`)
    } catch {
      /* intentionally ignored */
    }

    // Percentual derivado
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

    if (existente?.id) {
      await pb.collection('darf_simples_mensais').update(existente.id, payload)
      atualizadosDarf++
    } else {
      await pb.collection('darf_simples_mensais').create(payload)
      criadosDarf++
    }
  }

  // 2. Gravar metas fiscais e sócios por empresa/loja
  for (const mf of resultado.metasFiscais) {
    const loja = mapaLojas.get(mf.lojaCodigo) || mapaLojas.get(mf.abaLojaKey)
    if (!loja || !loja.empresa_id) continue

    let existente: any = null
    try {
      existente = await pb
        .collection('metas_fiscais_cnpj')
        .getFirstListItem(`empresa_id = '${loja.empresa_id}' && ano = 2026`)
    } catch {
      /* intentionally ignored */
    }

    const payload = {
      empresa_id: loja.empresa_id,
      loja_id: loja.id,
      ano: 2026,
      meta_fiscal_anual: mf.metaFiscal2026,
      teto_rbt12: resultado.tetoPadrao || 4800000,
      fonte_faturamento: 'metas',
      socios_participacao: mf.sociosParticipacao || '',
      observacoes: `RBT12 Planilha ref: ${mf.rbt12Planilha}`,
    }

    if (existente?.id) {
      await pb.collection('metas_fiscais_cnpj').update(existente.id, payload)
    } else {
      await pb.collection('metas_fiscais_cnpj').create(payload)
    }
    metasAtualizadas++
  }

  return { criadosDarf, atualizadosDarf, metasAtualizadas }
}
