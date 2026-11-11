import pb from '@/lib/pocketbase/client'
import type {
  ManutencaoPreventiva,
  ManutencaoCorretiva,
  PeriodicidadeManutencao,
  SituacaoManutencaoCorretiva,
  PrioridadeManutencaoCorretiva,
  ExecucaoManutencaoHistorico,
  Loja,
} from '@/types'
import { capitalizarTitulo } from '@/lib/capitalizacao'

/**
 * Mapeamento de periodicidade para quantidade de meses a avançar
 */
export const PERIODICIDADE_MESES: Record<PeriodicidadeManutencao, number> = {
  Anual: 12,
  Semestral: 6,
  Trimestral: 3,
  Bimestral: 2,
  Mensal: 1,
  Quinzenal: 0, // calculado por dias (15)
  Semanal: 0, // calculado por dias (7)
  Livre: 0,
}

const NOMES_MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/**
 * Formata um Date em YYYY-MM-DD
 */
export function formatarDataIso(data: Date): string {
  const y = data.getFullYear()
  const m = String(data.getMonth() + 1).padStart(2, '0')
  const d = String(data.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Converte string 'YYYY-MM-DD' para objeto Date local (sem distorção de timezone)
 */
export function parseDataLocal(dataStr: string): Date | null {
  if (!dataStr) return null
  const partes = dataStr.slice(0, 10).split('-')
  if (partes.length !== 3) return null
  const ano = parseInt(partes[0], 10)
  const mes = parseInt(partes[1], 10) - 1
  const dia = parseInt(partes[2], 10)
  if (isNaN(ano) || isNaN(mes) || isNaN(dia)) return null
  return new Date(ano, mes, dia, 12, 0, 0)
}

/**
 * Obtém nome do mês de conclusão a partir de uma data YYYY-MM-DD
 */
export function obterMesConclusao(dataStr?: string): string {
  if (!dataStr) return ''
  const dt = parseDataLocal(dataStr)
  if (!dt) return ''
  return NOMES_MESES[dt.getMonth()] || ''
}

/**
 * Deriva a competência no formato MM/AA a partir de uma data YYYY-MM-DD ou ISO
 */
export function extrairCompetenciaMmAa(dataStr?: string): string {
  if (!dataStr) return ''
  const dt = parseDataLocal(dataStr)
  if (!dt) return ''
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const aa = String(dt.getFullYear()).slice(-2)
  return `${mm}/${aa}`
}

/**
 * Converte qualquer representação de mês (ou data) para o formato estrito MM/AA (ex: '11/26').
 * Caso o valor original não seja conversível para MM/AA, retorna vazio ou o fallback baseado na data.
 */
export function formatarMesConclusaoMmAa(
  mesOriginal?: string,
  dataASerFeita?: string,
): { mmAa: string; textoResidual: string } {
  // 1. Tenta identificar se mesOriginal já está em MM/AA ou MM/AAAA
  if (mesOriginal) {
    const limpo = mesOriginal.trim()
    const matchMmAa = limpo.match(/^(\d{1,2})\/(\d{2,4})$/)
    if (matchMmAa) {
      const mm = matchMmAa[1].padStart(2, '0')
      let aa = matchMmAa[2]
      if (aa.length === 4) aa = aa.slice(2)
      return { mmAa: `${mm}/${aa}`, textoResidual: '' }
    }

    // 2. Se mesOriginal for uma data em string ISO ou Date.toString()
    // Ex: "Fri Dec 12 2025 ..." ou "2025-12-12"
    const parsedDate = new Date(limpo)
    if (!isNaN(parsedDate.getTime()) && limpo.length > 7) {
      const mm = String(parsedDate.getMonth() + 1).padStart(2, '0')
      const aa = String(parsedDate.getFullYear()).slice(-2)
      return { mmAa: `${mm}/${aa}`, textoResidual: limpo }
    }

    // 3. Se for nome de mês por extenso (ex: "Setembro", "Dezembro")
    const idxNome = NOMES_MESES.findIndex((m) => m.toLowerCase() === limpo.toLowerCase())
    if (idxNome >= 0 && dataASerFeita) {
      const dt = parseDataLocal(dataASerFeita)
      const mm = String(idxNome + 1).padStart(2, '0')
      const aa = dt
        ? String(dt.getFullYear()).slice(-2)
        : String(new Date().getFullYear()).slice(-2)
      return { mmAa: `${mm}/${aa}`, textoResidual: '' }
    }
  }

  // 4. Fallback pela data a ser feita
  if (dataASerFeita) {
    const dt = parseDataLocal(dataASerFeita)
    if (dt) {
      const mm = String(dt.getMonth() + 1).padStart(2, '0')
      const aa = String(dt.getFullYear()).slice(-2)
      const residual =
        mesOriginal && mesOriginal.trim() !== NOMES_MESES[dt.getMonth()] ? mesOriginal.trim() : ''
      return { mmAa: `${mm}/${aa}`, textoResidual: residual }
    }
  }

  return { mmAa: '', textoResidual: mesOriginal ? mesOriginal.trim() : '' }
}

/**
 * Normaliza string de periodicidade vinda de planilha ou input
 */
export function normalizarPeriodicidade(valor?: string): PeriodicidadeManutencao {
  if (!valor) return 'Mensal'
  const v = valor.trim().toLowerCase()
  if (v.includes('anu')) return 'Anual'
  if (v.includes('semest')) return 'Semestral'
  if (v.includes('trimest')) return 'Trimestral'
  if (v.includes('bimest')) return 'Bimestral'
  if (v.includes('quinzen')) return 'Quinzenal'
  if (v.includes('seman')) return 'Semanal'
  if (v.includes('livr') || v.includes('eventual') || v.includes('avulso')) return 'Livre'
  if (v.includes('mens')) return 'Mensal'
  return 'Mensal'
}

/**
 * Normaliza prioridade de corretiva vinda de planilha
 */
export function normalizarPrioridadeCorretiva(valor?: string): PrioridadeManutencaoCorretiva {
  if (!valor) return 'Média'
  const v = valor.trim().toLowerCase()
  if (v.includes('alt') || v.includes('urg') || v.includes('crit')) return 'Alta'
  if (v.includes('baix')) return 'Baixa'
  return 'Média'
}

/**
 * Normaliza situação de corretiva vinda de planilha
 */
export function normalizarSituacaoCorretiva(valor?: string): SituacaoManutencaoCorretiva {
  if (!valor) return 'Pendente'
  const v = valor.trim().toLowerCase()
  if (v.includes('resolv') || v.includes('conclu') || v.includes('feito') || v.includes('ok')) {
    return 'Resolvido'
  }
  return 'Pendente'
}

/**
 * Calcula a próxima data a ser feita a partir de uma data base/realização + periodicidade
 */
export function calcularProximaData(
  dataReferenciaStr: string,
  periodicidade: PeriodicidadeManutencao,
  periodicidadeDias?: number,
): string {
  const base = parseDataLocal(dataReferenciaStr)
  if (!base) return dataReferenciaStr

  const meses = PERIODICIDADE_MESES[periodicidade]
  const novaData = new Date(base.getTime())

  if (meses > 0) {
    novaData.setMonth(novaData.getMonth() + meses)
  } else if (periodicidade === 'Quinzenal') {
    novaData.setDate(novaData.getDate() + 15)
  } else if (periodicidade === 'Semanal') {
    novaData.setDate(novaData.getDate() + 7)
  } else if (periodicidade === 'Livre') {
    if (periodicidadeDias && periodicidadeDias > 0) {
      novaData.setDate(novaData.getDate() + periodicidadeDias)
    }
  }

  return formatarDataIso(novaData)
}

/**
 * Status de prazo de uma manutenção preventiva
 * - vencida: data_a_ser_feita < hoje e não realizada recentemente
 * - a_vencer: data_a_ser_feita >= hoje e <= hoje + 30 dias
 * - em_dia: data_a_ser_feita > hoje + 30 dias
 * - indefinida: sem data a ser feita
 */
export type StatusPrazoPreventiva = 'vencida' | 'a_vencer' | 'em_dia' | 'indefinida'

export function classificarPrazoPreventiva(
  dataASerFeita?: string,
  hojeStr?: string,
): StatusPrazoPreventiva {
  if (!dataASerFeita) return 'indefinida'
  const dataAlvo = parseDataLocal(dataASerFeita)
  if (!dataAlvo) return 'indefinida'

  const hoje = hojeStr ? parseDataLocal(hojeStr) || new Date() : new Date()
  hoje.setHours(0, 0, 0, 0)
  dataAlvo.setHours(0, 0, 0, 0)

  const diffMs = dataAlvo.getTime() - hoje.getTime()
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  if (diffDias < 0) return 'vencida'
  if (diffDias <= 30) return 'a_vencer'
  return 'em_dia'
}

// ==========================================
// UTILITÁRIOS: THROTTLE, RETRY COM BACKOFF E FORMATAÇÃO DE ERRO
// ==========================================

export function esperarMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Identifica se um erro é 429 Too Many Requests do PocketBase
 */
export function isErro429(err: any): boolean {
  if (!err) return false
  const status = err.status || err.response?.status || err.statusCode
  if (status === 429) return true
  const msg = String(err.message || '').toLowerCase()
  const dataMsg = String(err.data?.message || '').toLowerCase()
  return msg.includes('too many requests') || dataMsg.includes('too many requests')
}

/**
 * Extrai mensagem em português amigável do erro
 */
export function formatarMensagemErroAmigavel(err: any): string {
  if (!err) return 'Erro desconhecido'
  if (isErro429(err)) {
    return 'Limite de requisições excedido temporariamente (aguardando liberação do servidor)'
  }
  const status = err.status || err.response?.status
  if (status === 400) {
    if (err.data?.data) {
      const campos = Object.entries(err.data.data)
        .map(([k, v]: [string, any]) => `${k}: ${v?.message || JSON.stringify(v)}`)
        .join('; ')
      if (campos) return `Dados inválidos (${campos})`
    }
    return err.data?.message || err.message || 'Dados inválidos ao salvar'
  }
  if (status === 403) return 'Sem permissão para gravar este registro'
  if (status === 404) return 'Registro não encontrado'
  return err.message || 'Falha ao processar operação'
}

/**
 * Executa uma operação assíncrona com throttle (delay prévio) e retry com backoff exponencial se receber 429.
 * Delays padrão de retry: 1000ms, 2000ms, 4000ms
 */
export async function executarComThrottleERetry<T>(
  operacao: () => Promise<T>,
  opcoes?: {
    delayThrottleMs?: number // ~200ms garante <= 5 req/s
    maxTentativas?: number // default: 4 (1 inicial + 3 retries)
    backoffBaseMs?: number // default: 1000ms
  },
): Promise<T> {
  const delayThrottle = opcoes?.delayThrottleMs ?? 200
  const maxTentativas = opcoes?.maxTentativas ?? 4
  const backoffBase = opcoes?.backoffBaseMs ?? 1000

  if (delayThrottle > 0) {
    await esperarMs(delayThrottle)
  }

  let tentativa = 1
  while (true) {
    try {
      return await operacao()
    } catch (err: any) {
      const eh429 = isErro429(err)
      if (eh429 && tentativa < maxTentativas) {
        // Retry com backoff: 1s, 2s, 4s...
        const espera = backoffBase * Math.pow(2, tentativa - 1)
        await esperarMs(espera)
        tentativa++
        continue
      }
      throw err
    }
  }
}

// ==========================================
// CRUD PREVENTIVA
// ==========================================

export async function listarManutencaoPreventiva(lojaId?: string): Promise<ManutencaoPreventiva[]> {
  const filter = lojaId ? `loja_id = '${lojaId}'` : ''
  const records = await pb.collection('manutencao_preventiva').getFullList<ManutencaoPreventiva>({
    filter,
    sort: 'numero,atividade',
    expand: 'loja_id',
  })
  return records
}

export async function criarManutencaoPreventiva(
  dados: Partial<ManutencaoPreventiva>,
): Promise<ManutencaoPreventiva> {
  const periodicidade = dados.periodicidade || 'Mensal'
  const dataRealizacao = dados.data_realizacao || dados.data_base
  let dataASerFeita = dados.data_a_ser_feita

  if (!dataASerFeita && dataRealizacao) {
    dataASerFeita = calcularProximaData(dataRealizacao, periodicidade, dados.periodicidade_dias)
  }

  const { mmAa: mesConclusao } = formatarMesConclusaoMmAa(dados.mes_conclusao, dataASerFeita)

  const payload = {
    ...dados,
    atividade: capitalizarTitulo(dados.atividade || ''),
    periodicidade,
    data_a_ser_feita: dataASerFeita,
    mes_conclusao: mesConclusao,
    chave_dedup:
      dados.chave_dedup ||
      `${dados.loja_id}_${dados.numero || ''}_${(dados.atividade || '').trim().toLowerCase()}`,
  }

  const record = await pb.collection('manutencao_preventiva').create<ManutencaoPreventiva>(payload)
  return record
}

export async function atualizarManutencaoPreventiva(
  id: string,
  dados: Partial<ManutencaoPreventiva>,
): Promise<ManutencaoPreventiva> {
  const payload: Partial<ManutencaoPreventiva> = { ...dados }
  if (dados.atividade) {
    payload.atividade = capitalizarTitulo(dados.atividade)
  }
  if (dados.data_a_ser_feita || dados.mes_conclusao) {
    const { mmAa } = formatarMesConclusaoMmAa(dados.mes_conclusao, dados.data_a_ser_feita)
    if (mmAa) payload.mes_conclusao = mmAa
  }
  const record = await pb
    .collection('manutencao_preventiva')
    .update<ManutencaoPreventiva>(id, payload)
  return record
}

/**
 * Registra a execução de uma atividade preventiva
 */
export async function registrarExecucaoPreventiva(
  item: ManutencaoPreventiva,
  dataRealizada: string,
  observacao?: string,
  usuarioNome?: string,
): Promise<ManutencaoPreventiva> {
  const novaProximaData = calcularProximaData(
    dataRealizada,
    item.periodicidade,
    item.periodicidade_dias,
  )
  const { mmAa: novoMes } = formatarMesConclusaoMmAa('', novaProximaData)

  const novaExecucao: ExecucaoManutencaoHistorico = {
    data_realizacao: dataRealizada,
    observacao: observacao || '',
    registrado_em: new Date().toISOString(),
    registrado_por_nome: usuarioNome || 'Usuário',
  }

  const historico = Array.isArray(item.historico_execucoes)
    ? [...item.historico_execucoes, novaExecucao]
    : [novaExecucao]

  const obsAtualizada = observacao
    ? item.observacao
      ? `${item.observacao} | ${dataRealizada}: ${observacao}`
      : `${dataRealizada}: ${observacao}`
    : item.observacao

  const record = await pb
    .collection('manutencao_preventiva')
    .update<ManutencaoPreventiva>(item.id, {
      data_realizacao: dataRealizada,
      data_a_ser_feita: novaProximaData,
      mes_conclusao: novoMes,
      observacao: obsAtualizada,
      historico_execucoes: historico,
    })

  return record
}

export async function excluirManutencaoPreventiva(id: string): Promise<boolean> {
  await pb.collection('manutencao_preventiva').delete(id)
  return true
}

// ==========================================
// CRUD CORRETIVA
// ==========================================

export async function listarManutencaoCorretiva(filtros?: {
  lojaId?: string
  situacao?: SituacaoManutencaoCorretiva
  prioridade?: PrioridadeManutencaoCorretiva
}): Promise<ManutencaoCorretiva[]> {
  const partes: string[] = []
  if (filtros?.lojaId) partes.push(`loja_id = '${filtros.lojaId}'`)
  if (filtros?.situacao) partes.push(`situacao = '${filtros.situacao}'`)
  if (filtros?.prioridade) partes.push(`prioridade = '${filtros.prioridade}'`)

  const filter = partes.join(' && ')
  const records = await pb.collection('manutencao_corretiva').getFullList<ManutencaoCorretiva>({
    filter,
    sort: '-data,-created',
    expand: 'loja_id,resolvido_por_id',
  })
  return records
}

export async function criarManutencaoCorretiva(
  dados: Partial<ManutencaoCorretiva>,
): Promise<ManutencaoCorretiva> {
  const payload = {
    ...dados,
    atividade_servico: capitalizarTitulo(dados.atividade_servico || ''),
    situacao: dados.situacao || 'Pendente',
    prioridade: dados.prioridade || 'Média',
  }
  const record = await pb.collection('manutencao_corretiva').create<ManutencaoCorretiva>(payload)
  return record
}

export async function atualizarManutencaoCorretiva(
  id: string,
  dados: Partial<ManutencaoCorretiva>,
): Promise<ManutencaoCorretiva> {
  const payload: Partial<ManutencaoCorretiva> = { ...dados }
  if (dados.atividade_servico) {
    payload.atividade_servico = capitalizarTitulo(dados.atividade_servico)
  }
  const record = await pb
    .collection('manutencao_corretiva')
    .update<ManutencaoCorretiva>(id, payload)
  return record
}

export async function resolverManutencaoCorretiva(
  id: string,
  dataResolucao: string,
  usuarioId?: string,
  observacao?: string,
): Promise<ManutencaoCorretiva> {
  const record = await pb.collection('manutencao_corretiva').update<ManutencaoCorretiva>(id, {
    situacao: 'Resolvido',
    data_resolucao: dataResolucao,
    resolvido_por_id: usuarioId || null,
    observacao: observacao || undefined,
  })
  return record
}

export async function excluirManutencaoCorretiva(id: string): Promise<boolean> {
  await pb.collection('manutencao_corretiva').delete(id)
  return true
}

// ==========================================
// IMPORTAÇÃO XLSX (PREVENTIVA + CORRETIVA)
// ==========================================

export interface LinhaImportacaoPreventiva {
  lojaIdentificador: string
  numero?: number
  atividade: string
  prazo: string
  dataRealizacao?: string
  dataASerFeita?: string
  mesConclusao?: string
  observacao?: string
}

export interface ResultadoImportacaoPreventiva {
  totalLido: number
  criados: number
  atualizados: number
  ignorados: number
  erros: string[]
}

export interface ResultadoImportacaoCorretiva {
  totalLido: number
  criados: number
  atualizados: number
  ignorados: number
  erros: string[]
}

export interface ResultadoImportacaoGeral {
  preventiva: ResultadoImportacaoPreventiva
  corretiva: ResultadoImportacaoCorretiva
  totalLido: number
  criados: number
  atualizados: number
  ignorados: number
  erros: string[]
}

/**
 * Converte valor de célula Excel (serial date ou string) em YYYY-MM-DD
 */
export function formatarDataExcel(val: any): string | undefined {
  if (!val) return undefined
  if (typeof val === 'number') {
    // Excel serial date (epoch: 1899-12-30)
    const epoch = new Date(1899, 11, 30)
    const msPorDia = 24 * 60 * 60 * 1000
    const d = new Date(epoch.getTime() + val * msPorDia)
    if (!isNaN(d.getTime())) {
      return formatarDataIso(d)
    }
  }
  if (val instanceof Date) {
    if (!isNaN(val.getTime())) {
      return formatarDataIso(val)
    }
  }
  if (typeof val === 'string') {
    const s = val.trim()
    // Testar dd/mm/yyyy
    const partesBr = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/)
    if (partesBr) {
      const dia = partesBr[1].padStart(2, '0')
      const mes = partesBr[2].padStart(2, '0')
      let ano = partesBr[3]
      if (ano.length === 2) ano = `20${ano}`
      return `${ano}-${mes}-${dia}`
    }
    // Testar yyyy-mm-dd
    const partesIso = s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/)
    if (partesIso) {
      const ano = partesIso[1]
      const mes = partesIso[2].padStart(2, '0')
      const dia = partesIso[3].padStart(2, '0')
      return `${ano}-${mes}-${dia}`
    }
  }
  return undefined
}

/**
 * Faz o matching de uma loja a partir do texto lido na planilha
 */
export function encontrarLojaPorTexto(texto: string, lojas: Loja[]): Loja | undefined {
  if (!texto) return undefined
  const tNorm = texto
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

  return lojas.find((l) => {
    const codNorm = l.codigo.toLowerCase().replace(/[^a-z0-9]/g, '')
    const nomeNorm = l.nome.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (codNorm === tNorm || nomeNorm.includes(tNorm) || tNorm.includes(codNorm)) return true

    if (Array.isArray(l.apelidos)) {
      return l.apelidos.some((ap) => {
        const apNorm = String(ap)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
        return apNorm === tNorm || tNorm.includes(apNorm)
      })
    }
    return false
  })
}

/**
 * Verifica se dois registros preventivos são idênticos para evitar atualização desnecessária
 */
function dadosPreventivaIdenticos(
  existente: ManutencaoPreventiva,
  novo: {
    numero?: number
    atividade: string
    periodicidade: PeriodicidadeManutencao
    data_realizacao?: string
    data_a_ser_feita?: string
    mes_conclusao?: string
    observacao?: string
  },
): boolean {
  if ((existente.numero ?? undefined) !== (novo.numero ?? undefined)) return false
  if ((existente.atividade || '').trim().toLowerCase() !== novo.atividade.trim().toLowerCase()) {
    return false
  }
  if ((existente.periodicidade || 'Mensal') !== novo.periodicidade) return false
  if (
    (existente.data_realizacao || '').slice(0, 10) !== (novo.data_realizacao || '').slice(0, 10)
  ) {
    return false
  }
  if (
    (existente.data_a_ser_feita || '').slice(0, 10) !== (novo.data_a_ser_feita || '').slice(0, 10)
  ) {
    return false
  }
  if ((existente.mes_conclusao || '').trim() !== (novo.mes_conclusao || '').trim()) return false
  if ((existente.observacao || '').trim() !== (novo.observacao || '').trim()) return false
  return true
}

/**
 * Verifica se dois registros corretivos são idênticos para evitar atualização desnecessária
 */
function dadosCorretivaIdenticos(
  existente: ManutencaoCorretiva,
  novo: {
    data: string
    atividade_servico: string
    situacao: SituacaoManutencaoCorretiva
    prioridade: PrioridadeManutencaoCorretiva
    responsavel?: string
    local?: string
    semana_data?: string
    comprar?: string
    observacao?: string
  },
): boolean {
  if ((existente.data || '').slice(0, 10) !== novo.data.slice(0, 10)) return false
  if (
    (existente.atividade_servico || '').trim().toLowerCase() !==
    novo.atividade_servico.trim().toLowerCase()
  ) {
    return false
  }
  if ((existente.situacao || 'Pendente') !== novo.situacao) return false
  if ((existente.prioridade || 'Média') !== novo.prioridade) return false
  if ((existente.responsavel || '').trim() !== (novo.responsavel || '').trim()) return false
  if ((existente.local || '').trim() !== (novo.local || '').trim()) return false
  if ((existente.semana_data || '').trim() !== (novo.semana_data || '').trim()) return false
  if ((existente.comprar || '').trim() !== (novo.comprar || '').trim()) return false
  if ((existente.observacao || '').trim() !== (novo.observacao || '').trim()) return false
  return true
}

/**
 * Importa a aba PREVENTIVA de uma planilha XLSX
 */
export async function importarPreventivaXlsx(
  buffer: ArrayBuffer,
  lojaPadraoId?: string,
): Promise<ResultadoImportacaoPreventiva> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })

  // Localizar aba 'PREVENTIVA' ou usar a primeira (se não for corretiva)
  const nomeAba =
    wb.SheetNames.find((n) => n.trim().toUpperCase().includes('PREVENTIV')) ||
    wb.SheetNames.find((n) => !n.trim().toUpperCase().includes('CORRETIV')) ||
    wb.SheetNames[0]

  const ws = wb.Sheets[nomeAba]
  if (!ws) {
    return {
      totalLido: 0,
      criados: 0,
      atualizados: 0,
      ignorados: 0,
      erros: ['Aba de manutenção preventiva não encontrada no arquivo.'],
    }
  }

  const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
  if (!rows || rows.length < 2) {
    return {
      totalLido: 0,
      criados: 0,
      atualizados: 0,
      ignorados: 0,
      erros: ['Aba preventiva vazia'],
    }
  }

  // Identificar cabeçalho
  let headerIndex = -1
  let colLoja = -1
  let colNr = -1
  let colAtividade = -1
  let colPrazo = -1
  let colDataReal = -1
  let colDataFeita = -1
  let colMes = -1
  let colObs = -1

  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue

    const rowStr = row.map((c) =>
      String(c || '')
        .toLowerCase()
        .trim(),
    )
    const idxAtiv = rowStr.findIndex(
      (c) =>
        c.includes('atividad') ||
        c.includes('manuten') ||
        c.includes('serviço') ||
        c.includes('servico'),
    )

    if (idxAtiv !== -1) {
      headerIndex = r
      colAtividade = idxAtiv
      colLoja = rowStr.findIndex((c) => c.includes('loja') || c.includes('unidade'))
      colNr = rowStr.findIndex(
        (c) => c === 'nr' || c === 'nº' || c === 'no' || c.includes('número') || c === 'item',
      )
      colPrazo = rowStr.findIndex((c) => c.includes('prazo') || c.includes('periodic'))
      colDataReal = rowStr.findIndex(
        (c) => c.includes('realiza') || (c.includes('data') && c.includes('real')),
      )
      colDataFeita = rowStr.findIndex(
        (c) =>
          c.includes('feita') || c.includes('próxim') || c.includes('proxim') || c.includes('venc'),
      )
      colMes = rowStr.findIndex(
        (c) => c.includes('mês') || c.includes('mes') || c.includes('conclu'),
      )
      colObs = rowStr.findIndex((c) => c.includes('obs') || c.includes('observa'))
      break
    }
  }

  if (headerIndex === -1 || colAtividade === -1) {
    headerIndex = 0
    colLoja = 0
    colNr = 1
    colAtividade = 2
    colPrazo = 3
    colDataReal = 4
    colDataFeita = 5
    colMes = 6
    colObs = 7
  }

  // Buscar lojas
  const lojas = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })

  // Buscar registros existentes
  const existentes = await pb
    .collection('manutencao_preventiva')
    .getFullList<ManutencaoPreventiva>()
  const existentesMap = new Map<string, ManutencaoPreventiva>()
  for (const ex of existentes) {
    if (ex.chave_dedup) existentesMap.set(ex.chave_dedup, ex)
    const altKey = `${ex.loja_id}_${ex.numero || ''}_${(ex.atividade || '').trim().toLowerCase()}`
    existentesMap.set(altKey, ex)
  }

  let totalLido = 0
  let criados = 0
  let atualizados = 0
  let ignorados = 0
  const erros: string[] = []

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue

    const atividadeRaw = colAtividade >= 0 ? String(row[colAtividade] || '').trim() : ''
    if (!atividadeRaw) continue

    totalLido++

    // Loja
    let lojaAlvo: Loja | undefined
    if (colLoja >= 0 && row[colLoja]) {
      const textoLoja = String(row[colLoja]).trim()
      lojaAlvo = encontrarLojaPorTexto(textoLoja, lojas)
    }
    if (!lojaAlvo && lojaPadraoId) {
      lojaAlvo = lojas.find((l) => l.id === lojaPadraoId)
    }
    if (!lojaAlvo) {
      lojaAlvo = lojas[0]
    }

    if (!lojaAlvo) {
      erros.push(`Linha ${r + 1}: Nenhuma loja correspondente encontrada para '${row[colLoja]}'`)
      ignorados++
      continue
    }

    // Número
    let numero: number | undefined
    if (colNr >= 0 && row[colNr]) {
      const numParsed = parseInt(String(row[colNr]).replace(/\D/g, ''), 10)
      if (!isNaN(numParsed)) numero = numParsed
    }

    // Prazo / Periodicidade
    const prazoRaw = colPrazo >= 0 ? String(row[colPrazo] || '') : ''
    const periodicidade = normalizarPeriodicidade(prazoRaw)

    // Datas
    const dataRealizacao = colDataReal >= 0 ? formatarDataExcel(row[colDataReal]) : undefined
    let dataASerFeita = colDataFeita >= 0 ? formatarDataExcel(row[colDataFeita]) : undefined

    if (!dataASerFeita && dataRealizacao) {
      dataASerFeita = calcularProximaData(dataRealizacao, periodicidade)
    }

    const mesOriginalPlanilha = colMes >= 0 && row[colMes] ? String(row[colMes]).trim() : ''
    const { mmAa: mesConclusao, textoResidual } = formatarMesConclusaoMmAa(
      mesOriginalPlanilha,
      dataASerFeita,
    )

    let observacao = colObs >= 0 && row[colObs] ? String(row[colObs]).trim() : ''
    if (textoResidual && !observacao.includes(textoResidual)) {
      observacao = observacao ? `${observacao} | ${textoResidual}` : textoResidual
    }
    const atividadeFormatada = capitalizarTitulo(atividadeRaw)

    const chaveDedup = `${lojaAlvo.id}_${numero || ''}_${atividadeRaw.toLowerCase()}`
    const existente = existentesMap.get(chaveDedup)

    const payload = {
      numero,
      atividade: atividadeFormatada,
      periodicidade,
      data_realizacao: dataRealizacao,
      data_a_ser_feita: dataASerFeita,
      mes_conclusao: mesConclusao,
      observacao,
    }

    // Idempotência: se for estritamente idêntico, ignora sem bater no backend
    if (existente && dadosPreventivaIdenticos(existente, payload)) {
      ignorados++
      continue
    }

    try {
      await executarComThrottleERetry(async () => {
        if (existente) {
          const atualizado = await pb
            .collection('manutencao_preventiva')
            .update<ManutencaoPreventiva>(existente.id, {
              numero: numero || existente.numero,
              atividade: atividadeFormatada,
              periodicidade,
              data_realizacao: dataRealizacao || existente.data_realizacao,
              data_a_ser_feita: dataASerFeita || existente.data_a_ser_feita,
              mes_conclusao: mesConclusao || existente.mes_conclusao,
              observacao: observacao || existente.observacao,
            })
          existentesMap.set(chaveDedup, atualizado)
          atualizados++
        } else {
          const criado = await pb.collection('manutencao_preventiva').create<ManutencaoPreventiva>({
            loja_id: lojaAlvo.id,
            numero,
            atividade: atividadeFormatada,
            periodicidade,
            data_realizacao: dataRealizacao,
            data_a_ser_feita: dataASerFeita,
            mes_conclusao: mesConclusao,
            observacao,
            chave_dedup: chaveDedup,
          })
          existentesMap.set(chaveDedup, criado)
          criados++
        }
      })
    } catch (err: any) {
      const motivo = formatarMensagemErroAmigavel(err)
      erros.push(`Linha ${r + 1} (${atividadeRaw}): ${motivo}`)
    }
  }

  return { totalLido, criados, atualizados, ignorados, erros }
}

/**
 * Importa a aba CORRETIVA de uma planilha XLSX
 */
export async function importarCorretivaXlsx(
  buffer: ArrayBuffer,
  lojaPadraoId?: string,
): Promise<ResultadoImportacaoCorretiva> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })

  // Localizar aba 'CORRETIVA'
  const nomeAba = wb.SheetNames.find((n) => {
    const u = n.trim().toUpperCase()
    return u.includes('CORRETIV') || u.includes('CORREÇÃO') || u.includes('CHAMADO')
  })

  if (!nomeAba) {
    return {
      totalLido: 0,
      criados: 0,
      atualizados: 0,
      ignorados: 0,
      erros: [], // Sem erro se o arquivo simplesmente não tiver aba corretiva
    }
  }

  const ws = wb.Sheets[nomeAba]
  if (!ws) {
    return { totalLido: 0, criados: 0, atualizados: 0, ignorados: 0, erros: [] }
  }

  const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
  if (!rows || rows.length < 2) {
    return { totalLido: 0, criados: 0, atualizados: 0, ignorados: 0, erros: [] }
  }

  // Identificar cabeçalho da corretiva
  let headerIndex = -1
  let colLoja = -1
  let colData = -1
  let colAtividade = -1
  let colPrioridade = -1
  let colSituacao = -1
  let colResponsavel = -1
  let colLocal = -1
  let colSemana = -1
  let colComprar = -1
  let colObs = -1

  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue

    const rowStr = row.map((c) =>
      String(c || '')
        .toLowerCase()
        .trim(),
    )
    const idxAtiv = rowStr.findIndex(
      (c) =>
        c.includes('atividad') ||
        c.includes('serviço') ||
        c.includes('servico') ||
        c.includes('problema') ||
        c.includes('descriç') ||
        c.includes('descricao'),
    )

    if (idxAtiv !== -1) {
      headerIndex = r
      colAtividade = idxAtiv
      colLoja = rowStr.findIndex((c) => c.includes('loja') || c.includes('unidade'))
      colData = rowStr.findIndex((c) => c.includes('data') && !c.includes('resolu'))
      colPrioridade = rowStr.findIndex((c) => c.includes('prioridad') || c.includes('urgên'))
      colSituacao = rowStr.findIndex(
        (c) => c.includes('situa') || c.includes('status') || c.includes('resolv'),
      )
      colResponsavel = rowStr.findIndex((c) => c.includes('respons') || c.includes('técnico'))
      colLocal = rowStr.findIndex((c) => c.includes('local') || c.includes('setor'))
      colSemana = rowStr.findIndex((c) => c.includes('semana'))
      colComprar = rowStr.findIndex(
        (c) =>
          c.includes('compra') || c.includes('peça') || c.includes('peca') || c.includes('insumo'),
      )
      colObs = rowStr.findIndex((c) => c.includes('obs') || c.includes('observa'))
      break
    }
  }

  if (headerIndex === -1 || colAtividade === -1) {
    // Fallback: Data (0), Loja (1), Atividade (2), Prioridade (3), Situação (4), Responsável (5), Local (6), Comprar (7), Obs (8)
    headerIndex = 0
    colData = 0
    colLoja = 1
    colAtividade = 2
    colPrioridade = 3
    colSituacao = 4
    colResponsavel = 5
    colLocal = 6
    colComprar = 7
    colObs = 8
  }

  // Buscar lojas
  const lojas = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })

  // Buscar registros existentes de corretiva
  const existentes = await pb.collection('manutencao_corretiva').getFullList<ManutencaoCorretiva>()
  const existentesMap = new Map<string, ManutencaoCorretiva>()
  for (const ex of existentes) {
    const dataStr = (ex.data || '').slice(0, 10)
    const ativStr = (ex.atividade_servico || '').trim().toLowerCase()
    const chave = `${ex.loja_id}_${dataStr}_${ativStr}`
    existentesMap.set(chave, ex)
    // Chave ampla sem data se a mesma atividade na mesma loja
    const chaveAmpla = `${ex.loja_id}__${ativStr}`
    if (!existentesMap.has(chaveAmpla)) {
      existentesMap.set(chaveAmpla, ex)
    }
  }

  let totalLido = 0
  let criados = 0
  let atualizados = 0
  let ignorados = 0
  const erros: string[] = []

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue

    const atividadeRaw = colAtividade >= 0 ? String(row[colAtividade] || '').trim() : ''
    if (!atividadeRaw) continue

    totalLido++

    // Loja
    let lojaAlvo: Loja | undefined
    if (colLoja >= 0 && row[colLoja]) {
      const textoLoja = String(row[colLoja]).trim()
      lojaAlvo = encontrarLojaPorTexto(textoLoja, lojas)
    }
    if (!lojaAlvo && lojaPadraoId) {
      lojaAlvo = lojas.find((l) => l.id === lojaPadraoId)
    }
    if (!lojaAlvo) {
      lojaAlvo = lojas[0]
    }

    if (!lojaAlvo) {
      erros.push(`Linha ${r + 1}: Nenhuma loja correspondente encontrada para '${row[colLoja]}'`)
      ignorados++
      continue
    }

    // Data
    const dataVal = colData >= 0 ? formatarDataExcel(row[colData]) : undefined
    const dataCorretiva = dataVal || formatarDataIso(new Date())

    // Prioridade
    const prioridadeRaw = colPrioridade >= 0 ? String(row[colPrioridade] || '') : ''
    const prioridade = normalizarPrioridadeCorretiva(prioridadeRaw)

    // Situação
    const situacaoRaw = colSituacao >= 0 ? String(row[colSituacao] || '') : ''
    const situacao = normalizarSituacaoCorretiva(situacaoRaw)

    const responsavel =
      colResponsavel >= 0 && row[colResponsavel] ? String(row[colResponsavel]).trim() : ''
    const local = colLocal >= 0 && row[colLocal] ? String(row[colLocal]).trim() : ''
    const semanaData = colSemana >= 0 && row[colSemana] ? String(row[colSemana]).trim() : ''
    const comprar = colComprar >= 0 && row[colComprar] ? String(row[colComprar]).trim() : ''
    const observacao = colObs >= 0 && row[colObs] ? String(row[colObs]).trim() : ''
    const atividadeFormatada = capitalizarTitulo(atividadeRaw)

    const chave = `${lojaAlvo.id}_${dataCorretiva}_${atividadeRaw.toLowerCase()}`
    const chaveAmpla = `${lojaAlvo.id}__${atividadeRaw.toLowerCase()}`
    const existente = existentesMap.get(chave) || existentesMap.get(chaveAmpla)

    const payload = {
      data: dataCorretiva,
      atividade_servico: atividadeFormatada,
      situacao,
      prioridade,
      responsavel,
      local,
      semana_data: semanaData,
      comprar,
      observacao,
    }

    // Idempotência: se for estritamente idêntico, ignora
    if (existente && dadosCorretivaIdenticos(existente, payload)) {
      ignorados++
      continue
    }

    try {
      await executarComThrottleERetry(async () => {
        if (existente) {
          const atualizado = await pb
            .collection('manutencao_corretiva')
            .update<ManutencaoCorretiva>(existente.id, {
              data: dataCorretiva || existente.data,
              atividade_servico: atividadeFormatada,
              situacao,
              prioridade,
              responsavel: responsavel || existente.responsavel,
              local: local || existente.local,
              semana_data: semanaData || existente.semana_data,
              comprar: comprar || existente.comprar,
              observacao: observacao || existente.observacao,
            })
          existentesMap.set(chave, atualizado)
          atualizados++
        } else {
          const criado = await pb.collection('manutencao_corretiva').create<ManutencaoCorretiva>({
            loja_id: lojaAlvo.id,
            data: dataCorretiva,
            atividade_servico: atividadeFormatada,
            situacao,
            prioridade,
            responsavel,
            local,
            semana_data: semanaData,
            comprar,
            observacao,
          })
          existentesMap.set(chave, criado)
          criados++
        }
      })
    } catch (err: any) {
      const motivo = formatarMensagemErroAmigavel(err)
      erros.push(`Linha ${r + 1} (${atividadeRaw}): ${motivo}`)
    }
  }

  return { totalLido, criados, atualizados, ignorados, erros }
}

/**
 * Importa planilha XLSX completa de manutenção:
 * Lê tanto a aba PREVENTIVA quanto a aba CORRETIVA se existirem no mesmo arquivo.
 */
export async function importarManutencaoXlsx(
  buffer: ArrayBuffer,
  lojaPadraoId?: string,
): Promise<ResultadoImportacaoGeral> {
  const resPrev = await importarPreventivaXlsx(buffer, lojaPadraoId)
  const resCorr = await importarCorretivaXlsx(buffer, lojaPadraoId)

  return {
    preventiva: resPrev,
    corretiva: resCorr,
    totalLido: resPrev.totalLido + resCorr.totalLido,
    criados: resPrev.criados + resCorr.criados,
    atualizados: resPrev.atualizados + resCorr.atualizados,
    ignorados: resPrev.ignorados + resCorr.ignorados,
    erros: [
      ...resPrev.erros.map((e) => `[Preventiva] ${e}`),
      ...resCorr.erros.map((e) => `[Corretiva] ${e}`),
    ],
  }
}
