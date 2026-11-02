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

  const mesConclusao = dados.mes_conclusao || obterMesConclusao(dataASerFeita)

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
  if (dados.data_a_ser_feita && !dados.mes_conclusao) {
    payload.mes_conclusao = obterMesConclusao(dados.data_a_ser_feita)
  }
  const record = await pb
    .collection('manutencao_preventiva')
    .update<ManutencaoPreventiva>(id, payload)
  return record
}

/**
 * Registra a execução de uma atividade preventiva:
 * - Guarda a execução no histórico
 * - Atualiza data_realizacao = dataRealizada
 * - Calcula data_a_ser_feita = dataRealizada + periodicidade
 * - Atualiza mes_conclusao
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
  const novoMes = obterMesConclusao(novaProximaData)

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
// IMPORTAÇÃO XLSX PREVENTIVA (IDEMPOTENTE)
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
 * Importa planilha XLSX lendo a aba Preventiva (ou primeira aba se não houver aba chamada Preventiva)
 * Idempotente: atualiza se chave_dedup (loja_id + numero + atividade normalizada) já existir.
 */
export async function importarPreventivaXlsx(
  buffer: ArrayBuffer,
  lojaPadraoId?: string,
): Promise<ResultadoImportacaoPreventiva> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })

  // Localizar aba 'PREVENTIVA' ou usar a primeira
  const nomeAba =
    wb.SheetNames.find((n) => n.trim().toUpperCase().includes('PREVENTIV')) || wb.SheetNames[0]
  const ws = wb.Sheets[nomeAba]
  if (!ws) {
    throw new Error('Aba PREVENTIVA não encontrada no arquivo XLSX.')
  }

  // Converter para linhas cruas (array de arrays)
  const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
  if (!rows || rows.length < 2) {
    return { totalLido: 0, criados: 0, atualizados: 0, ignorados: 0, erros: ['Planilha vazia'] }
  }

  // Identificar linha de cabeçalho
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
        (c) => c === 'nr' || c === 'nº' || c === 'no' || c.includes('número'),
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
    // Fallback por posições canônicas da planilha de modelo:
    // Loja (0), Nr (1), Atividades (2), Prazo (3), Data Realização (4), Data a ser feita (5), Mês conclusão (6), Observação (7)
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

  // Buscar todas as lojas para mapeamento
  const lojas = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })

  // Buscar registros existentes para checagem de idempotência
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
    if (!atividadeRaw) continue // linha vazia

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
      // Fallback para primeira loja encontrada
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

    const mesConclusao =
      colMes >= 0 && row[colMes]
        ? String(row[colMes]).trim()
        : dataASerFeita
          ? obterMesConclusao(dataASerFeita)
          : ''

    const observacao = colObs >= 0 && row[colObs] ? String(row[colObs]).trim() : ''

    const chaveDedup = `${lojaAlvo.id}_${numero || ''}_${atividadeRaw.toLowerCase()}`
    const existente = existentesMap.get(chaveDedup)

    try {
      if (existente) {
        // Atualiza campos
        await pb.collection('manutencao_preventiva').update(existente.id, {
          numero: numero || existente.numero,
          atividade: capitalizarTitulo(atividadeRaw),
          periodicidade,
          data_realizacao: dataRealizacao || existente.data_realizacao,
          data_a_ser_feita: dataASerFeita || existente.data_a_ser_feita,
          mes_conclusao: mesConclusao || existente.mes_conclusao,
          observacao: observacao || existente.observacao,
        })
        atualizados++
      } else {
        // Cria novo
        const criado = await pb.collection('manutencao_preventiva').create({
          loja_id: lojaAlvo.id,
          numero,
          atividade: capitalizarTitulo(atividadeRaw),
          periodicidade,
          data_realizacao: dataRealizacao,
          data_a_ser_feita: dataASerFeita,
          mes_conclusao: mesConclusao,
          observacao,
          chave_dedup: chaveDedup,
        })
        existentesMap.set(chaveDedup, criado as any)
        criados++
      }
    } catch (err: any) {
      erros.push(`Linha ${r + 1} (${atividadeRaw}): ${err.message || 'Erro ao persistir'}`)
    }
  }

  return { totalLido, criados, atualizados, ignorados, erros }
}
