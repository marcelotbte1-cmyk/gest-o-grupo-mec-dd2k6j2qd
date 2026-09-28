/**
 * Serviço de Negócio e Cálculos Determinísticos para Contratos de Locação
 *
 * Regras do usuário:
 * 1. Janela de alerta para renegociação renovatória: 240 dias antes do vencimento do contrato.
 * 2. Início obrigatório da renovatória: até 180 dias antes do contrato.
 * 3. Situação — estados alinhados à régua definida pelo usuário (sempre DERIVADOS das datas):
 *    - "Vencido": passou do término do contrato sem renovação (diasAteVencimento < 0).
 *    - "Em renovação": a 180 dias ou menos do término — e/ou com data_negociacao_renovatoria preenchida — até o término.
 *    - "Iniciar renovatória": dentro da janela de 240 dias antes do vencimento (181 a 240 dias), sem negociação iniciada.
 *    - "Vigente": fora da janela de renovação (> 240 dias antes do vencimento).
 *    - Usuário NÃO QUER balões/badges coloridos chamativos nas listagens: usar texto linear simples com peso/cor discreta.
 * 4. Aluguel atual: último reajuste preenchido (reajuste_5 down to reajuste_1), senão aluguel_minimo.
 * 5. Variações consecutivas entre reajustes: % de aumento entre cada degrau.
 */

import pb from '@/lib/pocketbase/client'
import type { ContratoLocacao, ContratoLocacaoCalculado, Loja } from '@/types'
import { formatarDataBR } from '@/lib/formatters'

/**
 * Normaliza uma data para início do dia UTC/Local sem deslocamento de fuso
 */
export function parseDataZeroHora(dataStr?: string | Date | null): Date | null {
  if (!dataStr) return null
  if (dataStr instanceof Date) {
    if (isNaN(dataStr.getTime())) return null
    return new Date(dataStr.getFullYear(), dataStr.getMonth(), dataStr.getDate())
  }
  const limpo = String(dataStr).trim()
  if (!limpo) return null
  // Formato YYYY-MM-DD
  const matchIso = limpo.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (matchIso) {
    const ano = parseInt(matchIso[1], 10)
    const mes = parseInt(matchIso[2], 10) - 1
    const dia = parseInt(matchIso[3], 10)
    return new Date(ano, mes, dia)
  }
  // Formato DD/MM/YYYY
  const matchBr = limpo.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (matchBr) {
    const dia = parseInt(matchBr[1], 10)
    const mes = parseInt(matchBr[2], 10) - 1
    const ano = parseInt(matchBr[3], 10)
    return new Date(ano, mes, dia)
  }
  const d = new Date(limpo)
  if (isNaN(d.getTime())) return null
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/**
 * Calcula a diferença em dias entre duas datas (dataAlvo - dataBase)
 */
export function calcularDiferencaDias(dataAlvo: Date, dataBase: Date): number {
  const MS_POR_DIA = 1000 * 60 * 60 * 24
  const diffTime = dataAlvo.getTime() - dataBase.getTime()
  return Math.round(diffTime / MS_POR_DIA)
}

/**
 * Calcula a variação percentual entre dois valores numéricos: ((novo - anterior) / anterior) * 100
 */
export function calcularVariacaoPercentual(
  anterior?: number | null,
  novo?: number | null,
): number | undefined {
  if (anterior === undefined || anterior === null || anterior <= 0) return undefined
  if (novo === undefined || novo === null || novo <= 0) return undefined
  const diff = ((novo - anterior) / anterior) * 100
  return Math.round(diff * 100) / 100
}

/**
 * Obtém o valor do aluguel vigente (último reajuste preenchido ou mínimo inicial)
 */
export function obterAluguelAtual(contrato: Partial<ContratoLocacao>): number {
  if (
    contrato.reajuste_5 !== undefined &&
    contrato.reajuste_5 !== null &&
    contrato.reajuste_5 > 0
  ) {
    return contrato.reajuste_5
  }
  if (
    contrato.reajuste_4 !== undefined &&
    contrato.reajuste_4 !== null &&
    contrato.reajuste_4 > 0
  ) {
    return contrato.reajuste_4
  }
  if (
    contrato.reajuste_3 !== undefined &&
    contrato.reajuste_3 !== null &&
    contrato.reajuste_3 > 0
  ) {
    return contrato.reajuste_3
  }
  if (
    contrato.reajuste_2 !== undefined &&
    contrato.reajuste_2 !== null &&
    contrato.reajuste_2 > 0
  ) {
    return contrato.reajuste_2
  }
  if (
    contrato.reajuste_1 !== undefined &&
    contrato.reajuste_1 !== null &&
    contrato.reajuste_1 > 0
  ) {
    return contrato.reajuste_1
  }
  return contrato.aluguel_minimo || 0
}

/**
 * Calcula todos os derivados de um contrato de locação
 */
export type { ContratoLocacaoCalculado }

export function calcularDerivadosContrato(
  contrato: ContratoLocacao,
  loja?: Loja,
  dataReferencia: Date = new Date(),
): ContratoLocacaoCalculado {
  const ref = new Date(
    dataReferencia.getFullYear(),
    dataReferencia.getMonth(),
    dataReferencia.getDate(),
  )
  const dataVenc = parseDataZeroHora(contrato.data_vencimento)
  const dataNeg = parseDataZeroHora(contrato.data_negociacao_renovatoria)

  let diasAteVencimento: number | null = null
  let diasAteLimiteRenovacao: number | null = null
  let situacaoTexto = 'Sem data de vencimento'
  let situacaoTipo: ContratoLocacaoCalculado['situacaoTipo'] = 'sem_data'

  if (dataVenc) {
    diasAteVencimento = calcularDiferencaDias(dataVenc, ref)
    // Regra: Renovação deve iniciar até 180 dias antes do vencimento
    // Data limite para iniciar renovação = dataVenc - 180 dias
    const dataLimiteRenovacao = new Date(dataVenc.getTime() - 180 * 24 * 60 * 60 * 1000)
    diasAteLimiteRenovacao = calcularDiferencaDias(dataLimiteRenovacao, ref)
    const dataLimiteFormatada = formatarDataBR(dataLimiteRenovacao)

    if (diasAteVencimento < 0) {
      // Passou do término do contrato sem renovação
      const diasPassados = Math.abs(diasAteVencimento)
      situacaoTexto = `Vencido — há ${diasPassados} dias do término`
      situacaoTipo = 'vencido'
    } else if (diasAteVencimento === 0) {
      // Vencimento hoje
      if (Boolean(dataNeg) || diasAteVencimento <= 180) {
        situacaoTexto = 'Em renovação — término hoje'
        situacaoTipo = 'em_renovacao'
      } else {
        situacaoTexto = 'Vigente — término hoje'
        situacaoTipo = 'vigente'
      }
    } else if (diasAteVencimento <= 180 || Boolean(dataNeg)) {
      // A 180 dias ou menos do término — e/ou com data_negociacao_renovatoria preenchida — até o término
      situacaoTexto = `Em renovação — restam ${diasAteVencimento} dias até o término`
      situacaoTipo = 'em_renovacao'
    } else if (diasAteVencimento <= 240) {
      // Dentro da janela de 240 dias antes do vencimento, sem negociação iniciada
      situacaoTexto = `Iniciar renovatória — término em ${diasAteVencimento} dias (iniciar até ${dataLimiteFormatada})`
      situacaoTipo = 'iniciar_renovatoria'
    } else {
      // Fora da janela de renovação (> 240 dias)
      situacaoTexto = `Vigente — término em ${diasAteVencimento} dias`
      situacaoTipo = 'vigente'
    }
  } else if (dataNeg) {
    situacaoTexto = 'Em renovação'
    situacaoTipo = 'em_renovacao'
  }

  const aluguelAtual = obterAluguelAtual(contrato)
  const metragem = contrato.metragem && contrato.metragem > 0 ? contrato.metragem : 0
  const aluguelM2Atual = metragem > 0 ? Math.round((aluguelAtual / metragem) * 100) / 100 : 0

  const deMinimoParaR1 = calcularVariacaoPercentual(contrato.aluguel_minimo, contrato.reajuste_1)
  const deR1ParaR2 = calcularVariacaoPercentual(contrato.reajuste_1, contrato.reajuste_2)
  const deR2ParaR3 = calcularVariacaoPercentual(contrato.reajuste_2, contrato.reajuste_3)
  const deR3ParaR4 = calcularVariacaoPercentual(contrato.reajuste_3, contrato.reajuste_4)
  const deR4ParaR5 = calcularVariacaoPercentual(contrato.reajuste_4, contrato.reajuste_5)

  return {
    contrato,
    loja,
    aluguelAtual,
    aluguelM2Atual,
    diasAteVencimento,
    diasAteLimiteRenovacao,
    situacaoTexto,
    situacaoTipo,
    variacaoReajustes: {
      deMinimoParaR1,
      deR1ParaR2,
      deR2ParaR3,
      deR3ParaR4,
      deR4ParaR5,
    },
  }
}

// -------------------------------------------------------------
// OPERAÇÕES DE API / POCKETBASE
// -------------------------------------------------------------

/**
 * Lista todos os contratos de locação cadastrados
 */
export async function listarContratosLocacao(): Promise<ContratoLocacao[]> {
  try {
    const records = await pb.collection('contratos_locacao').getFullList<ContratoLocacao>({
      sort: 'loja_id',
      expand: 'loja_id',
    })
    return records
  } catch (err) {
    console.warn('[CONTRATOS] Erro ao listar contratos:', err)
    return []
  }
}

/**
 * Lista todas as lojas ativas do grupo
 */
export async function listarLojas(): Promise<Loja[]> {
  try {
    const records = await pb.collection('lojas').getFullList<Loja>({
      sort: 'codigo',
    })
    return records
  } catch (err) {
    console.warn('[CONTRATOS] Erro ao listar lojas:', err)
    return []
  }
}

/**
 * Carrega a visão completa com contratos combinados com todas as lojas
 */
export async function carregarGradeContratosCompleta(): Promise<{
  lojas: Loja[]
  contratos: ContratoLocacao[]
  calculados: ContratoLocacaoCalculado[]
}> {
  const [todasLojas, contratos] = await Promise.all([listarLojas(), listarContratosLocacao()])

  // Mapa de contratos por loja_id
  const mapaPorLoja = new Map<string, ContratoLocacao>()
  contratos.forEach((c) => {
    if (c.loja_id) mapaPorLoja.set(c.loja_id, c)
  })

  // Regra de negócio (Item 3): listar apenas lojas com registro em contratos_locacao (excluindo RET e lojas sem contrato)
  // Lojas filtradas que possuem contrato cadastrado
  const lojasComContrato = todasLojas.filter(
    (l) => l.codigo?.toUpperCase() !== 'RET' && mapaPorLoja.has(l.id),
  )

  const calculados: ContratoLocacaoCalculado[] = lojasComContrato.map((loja) => {
    const contratoExistente = mapaPorLoja.get(loja.id)!
    return calcularDerivadosContrato(contratoExistente, loja)
  })

  return { lojas: lojasComContrato, contratos, calculados }
}

/**
 * Cria ou atualiza um contrato de locação
 */
export async function salvarContratoLocacao(
  dados: Partial<ContratoLocacao> & { loja_id: string },
): Promise<ContratoLocacao> {
  const payload: Record<string, any> = { ...dados }
  delete payload.expand

  // Normalizar datas vazias para null para evitar erros de validação
  const camposData: (keyof ContratoLocacao)[] = [
    'data_inicio',
    'data_vencimento',
    'data_negociacao_renovatoria',
  ]
  for (const campo of camposData) {
    if (payload[campo] !== undefined) {
      const val = payload[campo]
      if (typeof val === 'string') {
        const v = val.trim()
        payload[campo] = v ? (v.includes('T') ? v : `${v} 00:00:00.000Z`) : null
      } else if (!val) {
        payload[campo] = null
      }
    }
  }

  if (dados.id && dados.id.trim() !== '') {
    return await pb.collection('contratos_locacao').update<ContratoLocacao>(dados.id, payload)
  }

  // Verificar se já existe por loja_id antes de criar
  try {
    const existente = await pb
      .collection('contratos_locacao')
      .getFirstListItem<ContratoLocacao>(`loja_id = '${dados.loja_id}'`)
    if (existente?.id) {
      return await pb.collection('contratos_locacao').update<ContratoLocacao>(existente.id, payload)
    }
  } catch {
    /* não existe, prosseguir para create */
  }

  return await pb.collection('contratos_locacao').create<ContratoLocacao>(payload)
}

/**
 * Envia lote de contratos via hook backend
 */
export async function salvarLoteContratosLocacao(
  contratos: any[],
  origemArquivo: string = '10.CONTRATOS LOCAÇÃO.xlsx',
): Promise<{
  sucesso: boolean
  total: number
  criados: number
  atualizados: number
  erros: string[]
}> {
  const token = pb.authStore.token
  const baseUrl = pb.baseUrl || ''
  const url = `${baseUrl}/backend/v1/contratos-locacao/importar-lote`

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    },
    body: JSON.stringify({
      origemArquivo,
      contratos,
    }),
  })

  if (!response.ok) {
    const errData = await response.json().catch(() => ({ error: 'Erro desconhecido' }))
    throw new Error(errData.error || `HTTP ${response.status}`)
  }

  return await response.json()
}
