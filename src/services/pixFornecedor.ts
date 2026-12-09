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
import {
  gerarDespesaCmvDaAuditoria,
  desfazerDespesasCmvDoLancamento,
} from '@/services/cmvAuditoriaService'
import {
  calcularRateioDestino,
  carregarLojasDestino,
  normalizarDestinoAuditoria,
  type DestinoAuditoria,
} from '@/services/destinoAuditoria'
import { toast } from '@/hooks/use-toast'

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
  statusPagamento?: string // 'pago' | 'a_pagar' (0269)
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
    // lançamento novo nasce 'a pagar' (0269); planilha pode trazer 'pago'
    status_pagamento: normalizarStatusPagamento(linha.status),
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
  if (filtro.dataInicio) partes.push(`data>="${filtro.dataInicio}"`)
  if (filtro.dataFim) partes.push(`data<="${filtro.dataFim}"`)
  // O filtro de status considera status_pagamento (0269: pago/a_pagar), não só
  // o campo antigo 'status'. Registros anteriores à evolução (sem
  // status_pagamento) continuam filtrando pelo legado 'status'.
  if (filtro.statusPagamento) {
    partes.push(
      filtro.statusPagamento === 'pago'
        ? `(status_pagamento="pago" || (status_pagamento="" && status="Pago"))`
        : `(status_pagamento="a_pagar" || (status_pagamento="" && status!="Pago" && status!="Cancelado"))`,
    )
  } else if (filtro.status) {
    partes.push(`status="${filtro.status}"`)
  }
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

/** Lista de fornecedores distintos da base da loja (alimenta o select).
 *  Coleção real (0268): fornecedor_base — 'fornecedores_loja' não existe.
 *  Só fornecedores ATIVOS entram no select do lançamento (0298). */
export async function listarNomesFornecedoresBase(lojaId: string): Promise<string[]> {
  try {
    const recs = await pb.collection('fornecedor_base').getFullList({
      filter: `loja_atuante_id="${lojaId}" && ativo=true`,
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
  registros: RegistroPixCompleto[],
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
    // Pago passa a considerar status_pagamento (0269); 'status' antigo mantém
    // compatibilidade com registros gravados antes da evolução.
    const pago = r.status_pagamento ? r.status_pagamento === 'pago' : r.status === 'Pago'
    // Cancelado sai da conta por completo (nem total, nem pago, nem pendente)
    // para valer sempre a identidade Pago + Pendente = Total Geral.
    const cancelado = !r.status_pagamento && r.status === 'Cancelado'
    if (cancelado) {
      atual.quantidade += 1
      mapa.set(chave, atual)
      continue
    }
    atual.total += r.valor || 0
    if (pago) atual.pagos += r.valor || 0
    // Pendente = tudo que não está pago: tanto o lançamento novo (que nasce
    // com status_pagamento 'a_pagar') quanto o legado com status 'Pendente'.
    else atual.pendentes += r.valor || 0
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

export function calcularTotaisPix(registros: RegistroPixCompleto[]): TotaisPix {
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

// ---------------------------------------------------------------------------
// AUDITORIA · PAGAMENTO · FECHAMENTO DE COMPETÊNCIA (formato Cartão da Empresa)
// ---------------------------------------------------------------------------
// (interfaces abaixo)

/** Campos de pagamento/auditoria adicionados pela migração 0269. */
export interface ControlePixFornecedor {
  status_pagamento?: string // a_pagar | pago
  pago_em?: string
  pago_por?: string
  pago_por_expand?: { name?: string }
  auditado?: boolean
  auditado_em?: string
  auditado_por?: string
  auditado_por_expand?: { name?: string }
}

export type RegistroPixCompleto = RegistroPixFornecedor & ControlePixFornecedor

/** 'pago'/'pago em' da planilha mapeia para status_pagamento 'pago'. */
export function normalizarStatusPagamento(valor: unknown): 'a_pagar' | 'pago' {
  const lower = String(valor ?? '')
    .trim()
    .toLowerCase()
  return lower === 'pago' || lower.startsWith('pag') ? 'pago' : 'a_pagar'
}

/** Marca um lançamento PIX como pago (grava data e usuário). Não exige auditoria:
 *  o Financeiro paga os fornecedores semanalmente e audita depois, no fim do mês. */
export async function marcarPagoPix(id: string, usuarioId?: string): Promise<void> {
  await pb.collection('pix_fornecedor').update(id, {
    status_pagamento: 'pago',
    pago_em: new Date().toISOString().slice(0, 10),
    pago_por: usuarioId || null,
  })
}

/** Marca vários lançamentos como pago em lote (por ids). Não exige auditoria. */
export async function marcarPagoLotePix(ids: string[], usuarioId?: string): Promise<void> {
  const dados = {
    status_pagamento: 'pago',
    pago_em: new Date().toISOString().slice(0, 10),
    pago_por: usuarioId || null,
  }
  const falhas: string[] = []
  for (const id of ids) {
    try {
      await pb.collection('pix_fornecedor').update(id, dados)
    } catch {
      falhas.push(id)
    }
  }
  if (falhas.length > 0) {
    throw new Error(`${falhas.length} lançamento(s) não puderam ser pagos. Tente novamente.`)
  }
}

/** Marca o lançamento como auditado (só Financeiro/Admin chamam).
 *  Ao auditar, gera a despesa CMV na DRE da competência (só CMV; despesas
 *  comuns seguem no Caixinha). Idempotente via despesas_geradas_ids;
 *  re-auditar (com vínculo antigo) desfaz e regenera, preservando parcela Paga. */
export async function auditarPix(
  id: string,
  usuarioId?: string,
  competenciaFechada = false,
  destino?: DestinoAuditoria | null,
): Promise<void> {
  const rec = await pb.collection('pix_fornecedor').getOne(id)
  const destinoNorm = normalizarDestinoAuditoria(destino)
  await pb.collection('pix_fornecedor').update(id, {
    auditado: true,
    auditado_em: new Date().toISOString().slice(0, 10),
    auditado_por: usuarioId || null,
    destino_auditoria: destinoNorm || null,
  })

  // Despesa CMV na DRE — competência = mês do lançamento, data = dia do PIX
  const data = String((rec as any).data || '').slice(0, 10)
  const mes = data.slice(0, 7)
  if (!mes) return
  const lojaIdRec = String((rec as any).loja_atuante_id || '')
  const fechada =
    competenciaFechada ||
    Boolean(await verificarCompetenciaFechada(lojaIdRec, 'pix_fornecedor', mes))
  const idsAntigos = ((rec as any).despesas_geradas_ids || []) as string[]

  // Destino fixo (CANAIS/COZINHA) sobrepõe a loja única do lançamento
  let partes: Array<{ lojaId: string; valor: number }> | undefined
  if (destinoNorm) {
    try {
      const lojas = await carregarLojasDestino()
      partes = calcularRateioDestino(Number((rec as any).valor || 0), destinoNorm, lojas).map(
        (p) => ({ lojaId: p.lojaId, valor: p.valor }),
      )
    } catch (errDest) {
      console.error('Erro no rateio do destino de auditoria (PIX):', errDest)
      throw errDest instanceof Error ? errDest : new Error(String(errDest))
    }
  }

  try {
    await gerarDespesaCmvDaAuditoria({
      origem: 'pix_fornecedor',
      id,
      lojaId: lojaIdRec,
      data,
      competencia: mes,
      fornecedorNome: String((rec as any).fornecedor_nome || ''),
      valor: Number((rec as any).valor || 0),
      descricao: String((rec as any).descricao || ''),
      partes,
      despesasGeradasIds: idsAntigos,
      regerar: idsAntigos.length > 0,
      competenciaFechada: fechada,
      usuario_id: usuarioId,
      usuario_nome: pb.authStore.record?.name || '',
    })
  } catch (err) {
    console.error('Erro ao gerar despesa CMV da auditoria (PIX):', err)
  }
}

/** Remove a auditoria (reabrir para correção). Desfaz a despesa CMV gerada na
 *  DRE e limpa despesas_geradas_ids (parcela Paga permanece, como no Cartão). */
export async function desauditarPix(id: string): Promise<void> {
  let rec: any = null
  try {
    rec = await pb.collection('pix_fornecedor').getOne(id)
  } catch {
    /* segue — atualiza a auditoria mesmo sem ler o vínculo */
  }
  await pb.collection('pix_fornecedor').update(id, {
    auditado: false,
    auditado_em: null,
    auditado_por: null,
  })
  if (rec?.id) {
    await desfazerDespesasCmvDoLancamento({
      origem: 'pix_fornecedor',
      id,
      despesasGeradasIds: (rec.despesas_geradas_ids || []) as string[],
      usuario_id: pb.authStore.record?.id,
      usuario_nome: pb.authStore.record?.name || '',
    })
  }
}

// ---- competência fechada (módulos pix_fornecedor e fornecedores) ----------

export type ModuloCompetencia = 'pix_fornecedor' | 'fornecedores'

export interface CompetenciaFechada {
  id: string
  loja_id: string
  modulo: ModuloCompetencia
  mes: string // AAAA-MM
  fechado_em?: string
  fechado_por?: string
  expand?: { fechado_por?: { name?: string } }
}

/** Consulta se a competência (loja+modulo+mes) está fechada. */
export async function verificarCompetenciaFechada(
  lojaId: string,
  modulo: ModuloCompetencia,
  mes: string, // AAAA-MM
): Promise<CompetenciaFechada | null> {
  if (!lojaId || !mes) return null
  try {
    const rec = await pb
      .collection('competencias_fechadas')
      .getFirstListItem(`loja_id="${lojaId}" && modulo="${modulo}" && mes="${mes}"`)
    return rec as unknown as CompetenciaFechada
  } catch {
    return null
  }
}

/** Fecha a competência (só Financeiro/Admin — regra de API da coleção). */
export async function fecharCompetencia(
  lojaId: string,
  modulo: ModuloCompetencia,
  mes: string,
  usuarioId?: string,
): Promise<void> {
  const existente = await verificarCompetenciaFechada(lojaId, modulo, mes)
  if (existente) return
  await pb.collection('competencias_fechadas').create({
    loja_id: lojaId,
    modulo,
    mes,
    fechado_em: new Date().toISOString(),
    fechado_por: usuarioId || null,
  })
}

/** Reabre a competência (apaga o registro de fechamento). */
export async function reabrirCompetencia(
  lojaId: string,
  modulo: ModuloCompetencia,
  mes: string,
): Promise<void> {
  const existente = await verificarCompetenciaFechada(lojaId, modulo, mes)
  if (!existente) return
  await pb.collection('competencias_fechadas').delete(existente.id)
}

/** Lista todas as competências fechadas de uma loja/módulo (para a grade). */
export async function listarCompetenciasFechadas(
  lojaId: string,
  modulo: ModuloCompetencia,
): Promise<CompetenciaFechada[]> {
  try {
    const recs = await pb.collection('competencias_fechadas').getFullList({
      filter: `loja_id="${lojaId}" && modulo="${modulo}"`,
    })
    return recs as unknown as CompetenciaFechada[]
  } catch {
    return []
  }
}

/** Extrai AAAA-MM de uma data ISO (usado ao salvar/excluir/pagar). */
export function mesDeDataIso(dataIso: string): string {
  const texto = String(dataIso || '').trim()
  const m = texto.match(/^(\d{4})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}` : ''
}

// ---- Base de fornecedores (coleção fornecedor_base, 0268) -----------------

export interface RegistroFornecedorBase {
  id: string
  loja_atuante_id: string
  nome: string
  contato: string
  telefone: string
  documento: string
  chave_pix: string
  valor_referencia?: number
  observacao?: string
  ativo: boolean
  created?: string
  updated?: string
}

/** Lista a base de fornecedores da loja. */
export async function listarFornecedoresBase(
  lojaId: string,
  apenasAtivos = false,
): Promise<RegistroFornecedorBase[]> {
  const partes: string[] = [`loja_atuante_id="${lojaId}"`]
  if (apenasAtivos) partes.push('ativo=true')
  try {
    const recs = await pb.collection('fornecedor_base').getFullList({
      filter: partes.join(' && '),
      sort: 'nome',
    })
    return recs as unknown as RegistroFornecedorBase[]
  } catch {
    return []
  }
}

/** Cria um fornecedor na base (nome em Title Case, conectivos em minúsculo). */
export async function criarFornecedorBase(
  lojaId: string,
  dados: Partial<RegistroFornecedorBase>,
): Promise<RegistroFornecedorBase> {
  const rec = await pb.collection('fornecedor_base').create({
    loja_atuante_id: lojaId,
    nome: capitalizarTitulo(String(dados.nome ?? '').trim()),
    contato: String(dados.contato ?? '').trim(),
    telefone: String(dados.telefone ?? '').trim(),
    documento: String(dados.documento ?? '').trim(),
    chave_pix: String(dados.chave_pix ?? '').trim(),
    valor_referencia: dados.valor_referencia ?? 0,
    observacao: String(dados.observacao ?? '').trim(),
    ativo: dados.ativo !== false,
  })
  return rec as unknown as RegistroFornecedorBase
}

/** Atualiza um fornecedor da base. */
export async function atualizarFornecedorBase(
  id: string,
  dados: Partial<RegistroFornecedorBase>,
): Promise<void> {
  await pb.collection('fornecedor_base').update(id, {
    nome: capitalizarTitulo(String(dados.nome ?? '').trim()),
    contato: String(dados.contato ?? '').trim(),
    telefone: String(dados.telefone ?? '').trim(),
    documento: String(dados.documento ?? '').trim(),
    chave_pix: String(dados.chave_pix ?? '').trim(),
    valor_referencia: dados.valor_referencia ?? 0,
    observacao: String(dados.observacao ?? '').trim(),
    ativo: dados.ativo !== false,
  })
}

/** Exclui um fornecedor da base. */
export async function excluirFornecedorBase(id: string): Promise<void> {
  await pb.collection('fornecedor_base').delete(id)
}
