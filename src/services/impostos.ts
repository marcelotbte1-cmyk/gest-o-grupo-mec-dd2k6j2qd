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

export interface LinhaGradeImpostosView {
  competencia: string
  ano: number
  mes: number
  dataVencimento: string
  mesPagamento: string
  faturamento: number
  fonteFaturamentoUsada: 'metas' | 'fechamentos' | 'planilha'
  impostos: number
  valorPis?: number
  valorCofins?: number
  valorCpp?: number
  valorIrpj?: number
  valorCsll?: number
  percentualImpostos: number // DERIVADO: impostos / faturamento * 100
  mediaMovel12Meses: number // DERIVADA: soma impostos / soma faturamento da janela de meses fechados (ponderada)
  rbt12Acumulado: number // DERIVADO: soma faturamento últimos 12 meses
  mesFechado: boolean // Indica se o mês tem impostos / faturamento efetivamente preenchidos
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

  // 2. Busca config fiscal para conhecer a fonte_faturamento configurada
  const configFiscal = await obterConfigFiscalLoja(lojaId, empresaId, 2026)
  const metaFiscal2026 = configFiscal?.meta_fiscal_anual || 0
  const tetoRbt12 = configFiscal?.teto_rbt12 || 4800000
  const fonteConfig: 'metas' | 'fechamentos' | 'planilha' =
    configFiscal?.fonte_faturamento || 'planilha'
  const sociosParticipacao = configFiscal?.socios_participacao || ''

  // 3. Busca metas_mensais se necessário ou para fallback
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

  // 4. Busca fechamentos diários para agregar por competência (suporte futuro dinâmico)
  const mapaFechamentosMes = new Map<string, number>()
  if (fonteConfig === 'fechamentos') {
    try {
      const fechamentos = await pb.collection('fechamentos').getFullList({
        filter: `loja_id = '${lojaId}'`,
        sort: 'data',
      })
      for (const f of fechamentos) {
        if (f.data && f.total_dia > 0) {
          const comp = String(f.data).substring(0, 7) // YYYY-MM
          const atual = mapaFechamentosMes.get(comp) || 0
          mapaFechamentosMes.set(comp, atual + f.total_dia)
        }
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // 5. Montar lista de competências única e ordenada
  // Considera todas as competências com dados de DARF/tributos
  const compSet = new Set<string>()
  darfs.forEach((d) => compSet.add(d.competencia))
  if (fonteConfig === 'metas') {
    metasMensais.forEach((m) => {
      if (m.competencia && m.realizado_faturamento > 0) compSet.add(m.competencia)
    })
  } else if (fonteConfig === 'fechamentos') {
    mapaFechamentosMes.forEach((_, comp) => compSet.add(comp))
  }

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
    fonteFaturamentoUsada: 'metas' | 'fechamentos' | 'planilha'
    impostos: number
    valorPis?: number
    valorCofins?: number
    valorCpp?: number
    valorIrpj?: number
    valorCsll?: number
    percentualImpostos: number
    mesFechado: boolean
  }> = []

  for (const comp of compsOrdenadas) {
    const parts = comp.split('-')
    const ano = parseInt(parts[0], 10)
    const mes = parseInt(parts[1], 10)

    const darf = mapaDarfs.get(comp)
    const fatPlanilha = darf?.faturamento_base || 0
    const fatMeta = mapaRealizadoMetas.get(comp) || 0
    const fatFechamento = mapaFechamentosMes.get(comp) || 0

    let faturamento = 0
    let fonteUsada: 'metas' | 'fechamentos' | 'planilha' = fonteConfig

    // Respeitar estritamente a fonte_faturamento configurada com fallback gracioso
    if (fonteConfig === 'planilha') {
      if (fatPlanilha > 0) {
        faturamento = fatPlanilha
        fonteUsada = 'planilha'
      } else if (fatMeta > 0) {
        faturamento = fatMeta
        fonteUsada = 'metas'
      }
    } else if (fonteConfig === 'fechamentos') {
      if (fatFechamento > 0) {
        faturamento = fatFechamento
        fonteUsada = 'fechamentos'
      } else if (fatPlanilha > 0) {
        faturamento = fatPlanilha
        fonteUsada = 'planilha'
      } else if (fatMeta > 0) {
        faturamento = fatMeta
        fonteUsada = 'metas'
      }
    } else {
      // 'metas'
      if (fatMeta > 0) {
        faturamento = fatMeta
        fonteUsada = 'metas'
      } else if (fatPlanilha > 0) {
        faturamento = fatPlanilha
        fonteUsada = 'planilha'
      }
    }

    // Imposto total calculado ou gravado
    let impostos = darf?.valor_impostos || 0
    const valorPis = darf?.valor_pis || 0
    const valorCofins = darf?.valor_cofins || 0
    const valorCpp = darf?.valor_cpp || 0
    const valorIrpj = darf?.valor_irpj || 0
    const valorCsll = darf?.valor_csll || 0

    const somaTributosIndividuais = valorPis + valorCofins + valorCpp + valorIrpj + valorCsll
    if (somaTributosIndividuais > 0 && impostos === 0) {
      impostos = somaTributosIndividuais
    }

    // Um mês é considerado efetivamente fechado quando possui impostos > 0 e faturamento > 0
    const mesFechado = faturamento > 0 && impostos > 0

    // DERIVAÇÃO ESTRITA: % Impostos ÷ Faturamento (NUNCA digitado)
    const percentualImpostos = faturamento > 0 && impostos > 0 ? (impostos / faturamento) * 100 : 0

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
      valorPis,
      valorCofins,
      valorCpp,
      valorIrpj,
      valorCsll,
      percentualImpostos,
      mesFechado,
    })
  }

  // 6. Janela móvel 12 meses:
  // - RBT12: faturamento acumulado dos últimos 12 meses até a competência
  // - Média móvel 12 meses: PONDERADA (soma impostos ÷ soma faturamento) APENAS dos meses fechados na janela
  const linhas: LinhaGradeImpostosView[] = []

  for (let i = 0; i < linhasTemp.length; i++) {
    const item = linhasTemp[i]

    // Janela dos últimos 12 meses (incluindo o mês atual)
    const inicioJanela = Math.max(0, i - 11)
    const janela = linhasTemp.slice(inicioJanela, i + 1)

    const rbt12Acumulado = janela.reduce((acc, curr) => acc + curr.faturamento, 0)

    // Média móvel ponderada: soma impostos / soma faturamento nos meses fechados da janela
    const mesesFechadosJanela = janela.filter(
      (j) => j.mesFechado && j.faturamento > 0 && j.impostos > 0,
    )
    let mediaMovel12Meses = 0
    if (mesesFechadosJanela.length > 0) {
      const somaImpJanela = mesesFechadosJanela.reduce((acc, curr) => acc + curr.impostos, 0)
      const somaFatJanela = mesesFechadosJanela.reduce((acc, curr) => acc + curr.faturamento, 0)
      mediaMovel12Meses = somaFatJanela > 0 ? (somaImpJanela / somaFatJanela) * 100 : 0
    } else {
      mediaMovel12Meses = item.percentualImpostos
    }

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

  // Cálculo agregado SOMENTE sobre os meses efetivamente fechados (preenchidos)
  const mesesFechados = linhas.filter((l) => l.mesFechado)
  const totalFaturamentoPeriodo = mesesFechados.reduce((acc, curr) => acc + curr.faturamento, 0)
  const totalImpostosPeriodo = mesesFechados.reduce((acc, curr) => acc + curr.impostos, 0)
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
      fonte_faturamento: 'metas',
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
