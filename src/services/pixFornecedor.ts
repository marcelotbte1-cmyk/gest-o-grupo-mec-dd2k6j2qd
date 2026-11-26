/**
 * Serviço do módulo Pix Fornecedor (L06 e L11) — coleção pix_fornecedor.
 * Controle de pagamentos via PIX por fornecedor e loja, com data de vencimento/
 * pagamento. Padrão de capitalização: Title Case com conectivos em minúsculo
 * (src/lib/capitalizacao.ts, CONECTIVOS_PADRAO inclui de/da/do/das/dos/e/para/com).
 * Chave única de importação: loja + data + fornecedor_nome (índice único na coleção).
 */
import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'

export const STATUS_PIX = ['Pendente', 'Pago', 'Cancelado'] as const
export type StatusPix = (typeof STATUS_PIX)[number]

export interface RegistroPixFornecedor {
  id: string
  loja_atuante_id: string
  data: string // AAAA-MM-DD
  fornecedor_nome: string
  fornecedor_id: string
  valor: number
  status: string
  descricao: string
  chave_pix: string
  created: string
  updated: string
}

export interface FiltroPixFornecedor {
  fornecedor?: string
  status?: string
  dataInicio?: string
  dataFim?: string
}

export function normalizarStatus(valor: unknown): string {
  const texto = String(valor ?? '').trim()
  const lower = texto.toLowerCase()
  if (lower.startsWith('pag')) return 'Pago'
  if (lower.startsWith('canc')) return 'Cancelado'
  if (lower.startsWith('pend')) return 'Pendente'
  return STATUS_PIX.includes(texto as StatusPix) ? texto : 'Pendente'
}

export function normalizarData(valor: unknown): string {
  if (valor instanceof Date && !isNaN(valor.getTime())) {
    const y = valor.getFullYear()
    const m = String(valor.getMonth() + 1).padStart(2, '0')
    const d = String(valor.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    // Número de série do Excel (ex. 45982) — mesmo tratamento de
    // fornecedorImportParser.ts (excelDateToIso via XLSX.SSF.parse_date_code).
    const parsed = XLSX.SSF.parse_date_code(valor)
    if (parsed) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
    }
    return ''
  }
  const texto = String(valor ?? '').trim()
  if (!texto) return ''
  const br = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (br) {
    const ano = br[3].length === 2 ? `20${br[3]}` : br[3]
    return `${ano}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`
  }
  const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`
  return ''
}

export function normalizarValor(valor: unknown): number {
  if (typeof valor === 'number') return valor
  const texto = String(valor ?? '')
    .trim()
    .replace(/\s/g, '')
  if (!texto) return 0
  const negativo = texto.startsWith('-') || texto.startsWith('(')
  const limpo = texto.replace(/[^\d,.]/g, '')
  let numero: number
  if (limpo.includes(',')) {
    numero = parseFloat(limpo.replace(/\./g, '').replace(',', '.'))
  } else {
    numero = parseFloat(limpo)
  }
  if (!isFinite(numero)) return 0
  return negativo ? -numero : numero
}

export function formatarDataBR(valor: string): string {
  const iso = normalizarData(valor)
  if (!iso) return valor || ''
  const [ano, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${ano}`
}

export function formatarValorBR(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export interface LinhaPixImportada {
  data: string
  fornecedor: string
  chave_pix: string
  valor: number
  status: string
  descricao: string
}

export interface ResultadoImportacaoPix {
  inseridos: number
  atualizados: number
  falhas: { linha: number; motivo: string }[]
}

/** Resolve o id do fornecedor na base (por nome) para vincular o PIX. */
export async function resolverFornecedorId(lojaId: string, nome: string): Promise<string> {
  try {
    const rec = await pb
      .collection('fornecedor_base')
      .getFirstListItem(`loja_atuante_id="${lojaId}" && nome="${nome}"`)
    return rec.id
  } catch {
    return ''
  }
}

/** Encontra registro existente pela chave única (loja + data + fornecedor). */
export async function buscarExistentePix(
  lojaId: string,
  data: string,
  fornecedor: string,
): Promise<RegistroPixFornecedor | null> {
  try {
    const rec = await pb
      .collection('pix_fornecedor')
      .getFirstListItem(
        `loja_atuante_id="${lojaId}" && data="${data}" && fornecedor_nome="${fornecedor}"`,
      )
    return rec as unknown as RegistroPixFornecedor
  } catch {
    return null
  }
}

/** Grava um registro (insert ou update pela chave única). */
export async function upsertPix(
  lojaId: string,
  linha: LinhaPixImportada,
  existente?: RegistroPixFornecedor | null,
): Promise<'inserido' | 'atualizado'> {
  if (existente) {
    const rec = await pb.collection('pix_fornecedor').getOne(existente.id)
    rec.set('fornecedor_nome', linha.fornecedor)
    rec.set('chave_pix', linha.chave_pix)
    rec.set('valor', linha.valor)
    rec.set('status', linha.status)
    rec.set('descricao', linha.descricao)
    await pb.collection('pix_fornecedor').update(rec.id, rec.export())
    return 'atualizado'
  }
  const fornecedorId = await resolverFornecedorId(lojaId, linha.fornecedor)
  await pb.collection('pix_fornecedor').create({
    loja_atuante_id: lojaId,
    data: linha.data,
    fornecedor_nome: linha.fornecedor,
    fornecedor_id: fornecedorId,
    valor: linha.valor,
    status: linha.status,
    descricao: linha.descricao,
    chave_pix: linha.chave_pix,
  })
  return 'inserido'
}

/** Lista os registros da loja com filtros opcionais. */
export async function listarPix(
  lojaId: string,
  filtro: FiltroPixFornecedor = {},
): Promise<RegistroPixFornecedor[]> {
  const partes: string[] = [`loja_atuante_id="${lojaId}"`]
  if (filtro.fornecedor) partes.push(`fornecedor_nome="${filtro.fornecedor}"`)
  if (filtro.status) partes.push(`status="${filtro.status}"`)
  if (filtro.dataInicio) partes.push(`data>="${filtro.dataInicio}"`)
  if (filtro.dataFim) partes.push(`data<="${filtro.dataFim}"`)
  try {
    const recs = await pb.collection('pix_fornecedor').getFullList({
      filter: partes.join(' && '),
      sort: '-data,fornecedor_nome',
    })
    return recs as unknown as RegistroPixFornecedor[]
  } catch {
    return []
  }
}

/** Lista de fornecedores distintos da base da loja (alimenta o select). */
export async function listarNomesFornecedoresBase(lojaId: string): Promise<string[]> {
  try {
    const recs = await pb.collection('fornecedores_loja').getFullList({
      filter: `loja_atuante_id="${lojaId}"`,
      sort: 'nome',
    })
    const nomes = recs.map((r: any) => String(r.nome || '')).filter(Boolean)
    return Array.from(new Set(nomes)).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  } catch {
    return []
  }
}

/** Consolida por fornecedor (para totais e visão resumida). */
export function consolidarPix(
  registros: RegistroPixFornecedor[],
): { fornecedor: string; total: number; pagos: number; pendentes: number; quantidade: number }[] {
  const mapa = new Map<
    string,
    { fornecedor: string; total: number; pagos: number; pendentes: number; quantidade: number }
  >()
  for (const r of registros) {
    const chave = r.fornecedor_nome || '(sem fornecedor)'
    const atual = mapa.get(chave) || {
      fornecedor: chave,
      total: 0,
      pagos: 0,
      pendentes: 0,
      quantidade: 0,
    }
    atual.total += r.valor || 0
    if (r.status === 'Pago') atual.pagos += r.valor || 0
    else if (r.status === 'Pendente') atual.pendentes += r.valor || 0
    atual.quantidade += 1
    mapa.set(chave, atual)
  }
  return Array.from(mapa.values()).sort(
    (a, b) => b.total - a.total || a.fornecedor.localeCompare(b.fornecedor, 'pt-BR'),
  )
}

export interface TotaisPix {
  total: number
  pagos: number
  pendentes: number
  quantidade: number
}

export function calcularTotaisPix(registros: RegistroPixFornecedor[]): TotaisPix {
  return consolidarPix(registros).reduce<TotaisPix>(
    (acc, f) => ({
      total: acc.total + f.total,
      pagos: acc.pagos + f.pagos,
      pendentes: acc.pendentes + f.pendentes,
      quantidade: acc.quantidade + f.quantidade,
    }),
    { total: 0, pagos: 0, pendentes: 0, quantidade: 0 },
  )
}

/** Normaliza uma linha bruta da planilha (aba PIX) para a estrutura do módulo. */
export function normalizarLinhaPix(bruta: Record<string, unknown>): LinhaPixImportada {
  return {
    data: normalizarData(bruta.data),
    fornecedor: capitalizarTitulo(String(bruta.fornecedor ?? '').trim()),
    chave_pix: String(bruta.chave_pix ?? '').trim(),
    valor: normalizarValor(bruta.valor),
    status: normalizarStatus(bruta.status),
    descricao: String(bruta.descricao ?? '').trim(),
  }
}

/** Valida uma linha normalizada; devolve motivo da falha ou null. */
export function validarLinhaPix(linha: LinhaPixImportada): string | null {
  if (!linha.data) return 'Data inválida ou ausente (use DD/MM/AAAA ou AAAA-MM-DD)'
  if (!linha.fornecedor) return 'Fornecedor ausente'
  return null
}

/** Exclui um registro. */
export async function excluirPix(id: string): Promise<void> {
  await pb.collection('pix_fornecedor').delete(id)
}
