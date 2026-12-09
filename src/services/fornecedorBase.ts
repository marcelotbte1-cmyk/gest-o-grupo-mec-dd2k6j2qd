/**
 * Serviço do módulo Fornecedor (L06 e L11) — coleções fornecedor_base (base)
 * e fornecedor_valores (valores consolidados por fornecedor/mês).
 * A base de fornecedores alimenta o select do módulo Pix Fornecedor.
 * Chave única: base = loja+nome (índice único); valores = loja+mês+fornecedor+categoria.
 * Evolução 0277: tipo de movimento (entrada/saida) e data do lançamento —
 * competência (mes) = mês da data; auditoria usa a data (não mais o dia 1º).
 */
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  normalizarData,
  normalizarValor,
  formatarDataBR,
  formatarValorBR,
  verificarCompetenciaFechada,
  fecharCompetencia,
  mesDeDataIso,
} from '@/services/pixFornecedor'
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

export { formatarDataBR, formatarValorBR, normalizarData, normalizarValor }

export const COLECAO_FORNECEDOR_BASE = 'fornecedor_base'
export const COLECAO_FORNECEDOR_VALORES = 'fornecedor_valores'

export interface RegistroFornecedorBase {
  id: string
  loja_atuante_id: string
  nome: string
  contato: string
  telefone: string
  documento: string
  valor_referencia: number
  observacao: string
  ativo: boolean
  created: string
  updated: string
}

export interface RegistroValorConsolidado {
  id: string
  loja_atuante_id: string
  mes: string // AAAA-MM
  fornecedor: string
  categoria: string
  valor: number
  quantidade: number
  observacao: string
  tipo?: string // 'entrada' | 'saida' (0277)
  data?: string // data do lançamento (0277)
  status_pagamento?: string // 'pago' | 'a_pagar' (0283)
  pago_em?: string // data do pagamento (0283)
  pago_por?: string // usuário que marcou como pago (0283)
  created: string
  updated: string
}

/** Banco ÚNICO L06+L11: lista TODOS os fornecedores da base, sem filtro de loja
 *  — incluir, editar ou excluir em uma loja reflete na outra (são os mesmos
 *  fornecedores). Homônimos legados (mesmo nome criado nas duas lojas quando a
 *  base era por loja) são fundidos na listagem, ficando o primeiro registro. */
export async function listarFornecedoresBase(_lojaId: string): Promise<RegistroFornecedorBase[]> {
  try {
    const recs = await pb.collection(COLECAO_FORNECEDOR_BASE).getFullList({ sort: 'nome' })
    const vistos = new Set<string>()
    const unicos: RegistroFornecedorBase[] = []
    for (const r of recs as unknown as RegistroFornecedorBase[]) {
      const chave = String(r.nome || '')
        .trim()
        .toLowerCase()
      if (!chave || vistos.has(chave)) continue
      vistos.add(chave)
      unicos.push(r)
    }
    return unicos
  } catch {
    return []
  }
}

export async function buscarFornecedorPorNome(
  lojaId: string,
  nome: string,
): Promise<RegistroFornecedorBase | null> {
  // Banco único: procura na loja e, se não achar, em qualquer loja (o cadastro
  // é o mesmo para L06 e L11).
  for (const filtro of [`loja_atuante_id="${lojaId}" && nome="${nome}"`, `nome="${nome}"`]) {
    try {
      const rec = await pb.collection(COLECAO_FORNECEDOR_BASE).getFirstListItem(filtro)
      return rec as unknown as RegistroFornecedorBase
    } catch {
      /* tenta o próximo filtro */
    }
  }
  return null
}

export interface LinhaFornecedorImportada {
  nome: string
  contato: string
  telefone: string
  documento: string
  valor_referencia: number
  observacao: string
}

export interface LinhaValorImportada {
  mes: string
  fornecedor: string
  categoria: string
  valor: number
  quantidade: number
  observacao: string
  tipo?: string
  data?: string
}

export interface ResultadoImportacaoFornecedor {
  inseridos: number
  atualizados: number
  falhas: { linha: number; motivo: string }[]
}

/** Grava (insert/update) um fornecedor da base pela chave única (loja + nome). */
export async function upsertFornecedorBase(
  lojaId: string,
  linha: LinhaFornecedorImportada,
): Promise<'inserido' | 'atualizado'> {
  const existente = await buscarFornecedorPorNome(lojaId, linha.nome)
  if (existente) {
    const rec = await pb.collection(COLECAO_FORNECEDOR_BASE).getOne(existente.id)
    rec.set('contato', linha.contato)
    rec.set('telefone', linha.telefone)
    rec.set('documento', linha.documento)
    rec.set('valor_referencia', linha.valor_referencia)
    rec.set('observacao', linha.observacao)
    rec.set('ativo', true)
    await pb.collection(COLECAO_FORNECEDOR_BASE).update(rec.id, rec.export())
    return 'atualizado'
  }
  await pb.collection(COLECAO_FORNECEDOR_BASE).create({
    loja_atuante_id: lojaId,
    nome: linha.nome,
    contato: linha.contato,
    telefone: linha.telefone,
    documento: linha.documento,
    valor_referencia: linha.valor_referencia,
    observacao: linha.observacao,
    ativo: true,
  })
  return 'inserido'
}

/** Grava (insert/update) manual de fornecedor a partir do formulário. */
export async function salvarFornecedorBase(
  lojaId: string,
  id: string | null,
  dados: LinhaFornecedorImportada & { ativo: boolean },
): Promise<void> {
  if (id) {
    const rec = await pb.collection(COLECAO_FORNECEDOR_BASE).getOne(id)
    rec.set('nome', dados.nome)
    rec.set('contato', dados.contato)
    rec.set('telefone', dados.telefone)
    rec.set('documento', dados.documento)
    rec.set('valor_referencia', dados.valor_referencia)
    rec.set('observacao', dados.observacao)
    rec.set('ativo', dados.ativo)
    await pb.collection(COLECAO_FORNECEDOR_BASE).update(rec.id, rec.export())
    return
  }
  await pb.collection(COLECAO_FORNECEDOR_BASE).create({
    loja_atuante_id: lojaId,
    nome: dados.nome,
    contato: dados.contato,
    telefone: dados.telefone,
    documento: dados.documento,
    valor_referencia: dados.valor_referencia,
    observacao: dados.observacao,
    ativo: dados.ativo,
  })
}

/** Exclui um fornecedor da base. */
export async function excluirFornecedorBase(id: string): Promise<void> {
  await pb.collection(COLECAO_FORNECEDOR_BASE).delete(id)
}

/** Encontra valores consolidados pela chave única (loja + mês + fornecedor + categoria). */
export async function buscarExistenteValor(
  lojaId: string,
  mes: string,
  fornecedor: string,
  categoria: string,
): Promise<RegistroValorConsolidado | null> {
  try {
    const filtroCategoria = categoria
      ? ` && categoria="${categoria}"`
      : ' && (categoria="" || categoria=null)'
    const rec = await pb
      .collection(COLECAO_FORNECEDOR_VALORES)
      .getFirstListItem(
        `loja_atuante_id="${lojaId}" && mes="${mes}" && fornecedor="${fornecedor}"${filtroCategoria}`,
      )
    return rec as unknown as RegistroValorConsolidado
  } catch {
    return null
  }
}

/** Grava (insert/update) um valor consolidado pela chave única. */
export async function upsertValorConsolidado(
  lojaId: string,
  linha: LinhaValorImportada,
  existente?: RegistroValorConsolidado | null,
): Promise<'inserido' | 'atualizado'> {
  if (existente) {
    const rec = await pb.collection(COLECAO_FORNECEDOR_VALORES).getOne(existente.id)
    rec.set('valor', linha.valor)
    rec.set('quantidade', linha.quantidade)
    rec.set('observacao', linha.observacao)
    rec.set('categoria', linha.categoria)
    await pb.collection(COLECAO_FORNECEDOR_VALORES).update(rec.id, rec.export())
    return 'atualizado'
  }
  await pb.collection(COLECAO_FORNECEDOR_VALORES).create({
    loja_atuante_id: lojaId,
    mes: linha.mes,
    fornecedor: linha.fornecedor,
    categoria: linha.categoria,
    valor: linha.valor,
    quantidade: linha.quantidade,
    observacao: linha.observacao,
  })
  return 'inserido'
}

/** Lista valores consolidados da loja com filtros opcionais. */
export async function listarValoresConsolidados(
  lojaId: string,
  filtro: { mes?: string; fornecedor?: string } = {},
): Promise<RegistroValorConsolidado[]> {
  const partes: string[] = [`loja_atuante_id="${lojaId}"`]
  if (filtro.mes) partes.push(`mes="${filtro.mes}"`)
  if (filtro.fornecedor) partes.push(`fornecedor="${filtro.fornecedor}"`)
  try {
    const recs = await pb.collection(COLECAO_FORNECEDOR_VALORES).getFullList({
      filter: partes.join(' && '),
      sort: '-mes,fornecedor',
    })
    return recs as unknown as RegistroValorConsolidado[]
  } catch {
    return []
  }
}

/** Consolida valores por fornecedor (visão Valores Consolidados). */
export function consolidarPorFornecedor(
  registros: RegistroValorConsolidado[],
): { fornecedor: string; total: number; quantidade: number }[] {
  const mapa = new Map<string, { fornecedor: string; total: number; quantidade: number }>()
  for (const r of registros) {
    const chave = r.fornecedor || '(sem fornecedor)'
    const atual = mapa.get(chave) || { fornecedor: chave, total: 0, quantidade: 0 }
    atual.total += r.valor || 0
    atual.quantidade += r.quantidade || 1
    mapa.set(chave, atual)
  }
  return Array.from(mapa.values()).sort(
    (a, b) => b.total - a.total || a.fornecedor.localeCompare(b.fornecedor, 'pt-BR'),
  )
}

export interface TotaisFornecedor {
  total: number
  quantidade: number
  fornecedores: number
}

export function calcularTotaisValores(registros: RegistroValorConsolidado[]): TotaisFornecedor {
  let total = 0
  let quantidade = 0
  const fornecedores = new Set<string>()
  for (const r of registros) {
    total += r.valor || 0
    quantidade += r.quantidade || 1
    fornecedores.add(r.fornecedor || '(sem fornecedor)')
  }
  return { total, quantidade, fornecedores: fornecedores.size }
}

/** Regra de caixa: entradas somam, saídas subtraem (registro sem tipo é saída). */
export function calcularSaldoCompetencia(registros: RegistroValorConsolidado[]): number {
  return registros.reduce((acc, r) => {
    const valor = Number(r.valor) || 0
    return r.tipo === 'entrada' ? acc + valor : acc - valor
  }, 0)
}

/** Livro sem fim: saldo acumulado dos meses ANTERIORES à competência — soma de
 *  entradas − saídas de todos os lançamentos da loja anteriores. Usado como
 *  saldo inicial do livro da competência, calculado do histórico real (sem
 *  campo persistido), então nunca defasa e o mês seguinte emenda sozinho. */
export async function calcularSaldoInicial(lojaId: string, competencia: string): Promise<number> {
  if (!lojaId || !competencia) return 0
  const todos = await listarValoresConsolidados(lojaId)
  const anteriores = todos.filter((r) => r.mes && r.mes < competencia)
  return calcularSaldoCompetencia(anteriores)
}

// ---- Livro por loja (formato Caixinha) -------------------------------------
// Cada loja tem o SEU livro: entradas, saídas e saldo recalculado linha a
// linha. O saldo inicial do mês é o saldo final do mês anterior da MESMA loja
// (livro sem fim — calculado do histórico real, sem campo persistido, então
// nunca defasa e o mês seguinte emenda sozinho no último dia do mês).
export interface LinhaLivroCaixa {
  id: string
  origem: 'fornecedores' | 'pix_fornecedor'
  data: string
  descricao: string
  entrada: number
  saida: number
  saldo: number
}

export interface LivroCaixaLoja {
  saldoInicial: number
  entradas: number
  saidas: number
  saldoFinal: number
  linhas: LinhaLivroCaixa[]
}

/** Monta o livro de caixa da loja na competência: movimentos do módulo
 *  Fornecedor (fornecedor_valores, nasce pago) e do Pix Fornecedor
 *  (pix_fornecedor somente PAGO — a pagar ainda não saiu do caixa), com saldo
 *  linha a linha e saldo inicial = acumulado dos meses anteriores da loja. */
export async function calcularLivroCaixaLoja(
  lojaId: string,
  competencia: string,
): Promise<LivroCaixaLoja> {
  const vazio: LivroCaixaLoja = {
    saldoInicial: 0,
    entradas: 0,
    saidas: 0,
    saldoFinal: 0,
    linhas: [],
  }
  if (!lojaId || !competencia) return vazio
  const movimentos: Array<Omit<LinhaLivroCaixa, 'saldo'>> = []
  const valores = await listarValoresConsolidados(lojaId)
  for (const r of valores) {
    const valor = Number(r.valor) || 0
    if (!valor) continue
    movimentos.push({
      id: r.id,
      origem: 'fornecedores',
      data: String(r.data || `${r.mes}-01`).slice(0, 10),
      descricao: r.fornecedor || '(sem fornecedor)',
      entrada: r.tipo === 'entrada' ? valor : 0,
      saida: r.tipo === 'entrada' ? 0 : valor,
    })
  }
  try {
    const pixs = await pb
      .collection('pix_fornecedor')
      .getFullList({ filter: `loja_atuante_id="${lojaId}"`, sort: 'data' })
    for (const p of pixs as unknown as Record<string, any>[]) {
      const pago = p.status_pagamento === 'pago' || (!p.status_pagamento && p.status === 'Pago')
      const valor = Number(p.valor) || 0
      if (!pago || !valor) continue
      movimentos.push({
        id: String(p.id),
        origem: 'pix_fornecedor',
        data: String(p.data || '').slice(0, 10),
        descricao: p.fornecedor_nome || '(sem fornecedor)',
        entrada: 0,
        saida: valor,
      })
    }
  } catch {
    /* sem PIX para esta loja — o livro segue com Fornecedor */
  }
  movimentos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id < b.id ? -1 : 1))
  let saldo = 0
  let saldoInicial = 0
  const linhas: LinhaLivroCaixa[] = []
  for (const m of movimentos) {
    saldo += m.entrada - m.saida
    const mes = mesDeDataIso(m.data)
    if (mes && mes < competencia) {
      saldoInicial = saldo
      continue
    }
    if (mes !== competencia) continue
    linhas.push({ ...m, saldo })
  }
  const entradas = linhas.reduce((acc, l) => acc + l.entrada, 0)
  const saidas = linhas.reduce((acc, l) => acc + l.saida, 0)
  return { saldoInicial, entradas, saidas, saldoFinal: saldoInicial + entradas - saidas, linhas }
}

/** Fecha a competência do módulo Fornecedor (só Financeiro chama): audita os
 *  lançamentos de SAÍDA ainda pendentes do mês — o que lança cada valor no CMV
 *  da LOJA que fez o lançamento (despesa com classificacao 'CMV' na DRE, parte
 *  do resultado operacional daquele mês) — e depois grava o fechamento, que
 *  trava edição/exclusão para a loja. Entradas não são CMV e ficam como estão. */
export async function fecharCompetenciaComCmv(
  lojaId: string,
  mes: string,
  usuarioId?: string,
): Promise<{ auditados: number; falhas: number }> {
  const valores = (await listarValoresConsolidados(lojaId, {
    mes,
  })) as RegistroValorCompleto[]
  let auditados = 0
  let falhas = 0
  for (const v of valores) {
    if (v.auditado || v.tipo === 'entrada') continue
    try {
      await auditarValorConsolidado(v.id, usuarioId, true, null)
      auditados++
    } catch (err) {
      falhas++
      console.error('Falha ao lançar CMV de lançamento no fechamento:', err)
    }
  }
  await fecharCompetencia(lojaId, 'fornecedores', mes, usuarioId)
  return { auditados, falhas }
}

export function normalizarLinhaFornecedor(
  bruta: Record<string, unknown>,
): LinhaFornecedorImportada {
  return {
    nome: capitalizarTitulo(String(bruta.nome ?? '').trim()),
    contato: String(bruta.contato ?? '').trim(),
    telefone: String(bruta.telefone ?? '').trim(),
    documento: String(bruta.documento ?? '').trim(),
    valor_referencia: normalizarValor(bruta.valor_referencia ?? bruta.valor ?? 0),
    observacao: String(bruta.observacao ?? '').trim(),
  }
}

export function validarLinhaFornecedor(linha: LinhaFornecedorImportada): string | null {
  if (!linha.nome) return 'Nome do fornecedor ausente'
  return null
}

export function normalizarMes(valor: unknown): string {
  const texto = String(valor ?? '').trim()
  if (/^\d{4}-\d{2}$/.test(texto)) return texto
  const m = texto.match(/^(\d{2})\/(\d{4})$/)
  if (m) return `${m[2]}-${m[1]}`
  const iso = texto.match(/^(\d{4}-\d{2})/)
  if (iso) return iso[1]
  return ''
}

export function normalizarLinhaValor(bruta: Record<string, unknown>): LinhaValorImportada {
  return {
    mes: normalizarMes(bruta.mes),
    fornecedor: capitalizarTitulo(String(bruta.fornecedor ?? '').trim()),
    categoria: capitalizarTitulo(String(bruta.categoria ?? '').trim()),
    valor: normalizarValor(bruta.valor),
    quantidade: Math.max(0, Math.round(normalizarValor(bruta.quantidade))),
    observacao: String(bruta.observacao ?? '').trim(),
  }
}

export function validarLinhaValor(linha: LinhaValorImportada): string | null {
  if (!linha.mes) return 'Mês inválido ou ausente (use AAAA-MM ou MM/AAAA)'
  if (!linha.fornecedor) return 'Fornecedor ausente'
  return null
}

/** Exclui um valor consolidado. */
export async function excluirValorConsolidado(id: string): Promise<void> {
  await pb.collection(COLECAO_FORNECEDOR_VALORES).delete(id)
}

/** Salva (insert/update) um valor consolidado a partir do formulário.
 *  Lançamento do módulo Fornecedor nasce 'pago' (dinheiro direto na loja) —
 *  só falta a auditoria do Financeiro (0269).
 *  0281: update com payload EXPLÍCITO — rec.export() reenviava a data como
 *  string vazia ('') e o derrubava na validação required/Min do PocketBase,
 *  o que era a causa do bug "editar saída não salva". Campos não editáveis
 *  (loja_atuante_id, auditoria, despesas) nunca saem do cliente. */
export async function salvarValorConsolidado(
  lojaId: string,
  id: string | null,
  dados: LinhaValorImportada,
): Promise<void> {
  // competência (mes) = mês da data do lançamento (0277)
  const mes = dados.data ? mesDeDataIso(dados.data) : dados.mes
  const payload = {
    mes,
    fornecedor: dados.fornecedor,
    categoria: dados.categoria ?? '',
    valor: Number(dados.valor) || 0,
    quantidade: Number(dados.quantidade) || 0,
    observacao: dados.observacao ?? '',
    tipo: dados.tipo === 'entrada' ? 'entrada' : 'saida',
    data: dados.data || `${mes}-01 00:00:00.000Z`,
  }
  if (id) {
    await pb.collection(COLECAO_FORNECEDOR_VALORES).update(id, payload)
    return
  }
  // Segunda entrada da mesma chave (loja+mês+fornecedor+categoria): o índice
  // único não aceita duplicata — soma no registro existente em vez de falhar.
  const existente = await buscarExistenteValor(lojaId, mes, dados.fornecedor, payload.categoria)
  if (existente) {
    await pb.collection(COLECAO_FORNECEDOR_VALORES).update(existente.id, {
      valor: (Number(existente.valor) || 0) + payload.valor,
      quantidade: (Number(existente.quantidade) || 0) + payload.quantidade,
      observacao: payload.observacao || existente.observacao || '',
      tipo: payload.tipo,
      data: payload.data,
    })
    toast({
      title: 'Lançamento somado',
      description: 'Valor somado ao lançamento existente deste fornecedor no mês',
    })
    return
  }
  await pb.collection(COLECAO_FORNECEDOR_VALORES).create({
    loja_atuante_id: lojaId,
    ...payload,
  })
}

// ---------------------------------------------------------------------------
// AUDITORIA · FECHAMENTO DE COMPETÊNCIA — módulo Fornecedor (0269)
// ---------------------------------------------------------------------------

export type RegistroValorCompleto = RegistroValorConsolidado & {
  auditado?: boolean
  auditado_em?: string
  auditado_por?: string
  auditado_por_expand?: { name?: string }
}

/** Situação de pagamento do lançamento: status_pagamento (0283) com fallback
 *  ao campo legado (data do lançamento = pago, módulo nasce pago). */
export function situacaoPagamentoValor(
  r: Pick<RegistroValorConsolidado, 'status_pagamento' | 'pago_em' | 'data' | 'mes'>,
): { pago: boolean; pagoEm: string } {
  if (r.status_pagamento === 'a_pagar') return { pago: false, pagoEm: '' }
  if (r.status_pagamento === 'pago')
    return { pago: true, pagoEm: r.pago_em || r.data || `${r.mes}-01` }
  // legado: sem status → tratado como pago (dinheiro direto na loja)
  return { pago: true, pagoEm: r.pago_em || r.data || `${r.mes}-01` }
}

/** Auditoria do lançamento do Fornecedor (só Financeiro/Admin chamam).
 *  Ao auditar, gera a despesa CMV na DRE da competência (grupo CMV — só CMV,
 *  despesas comuns seguem no Caixinha). Idempotente via despesas_geradas_ids;
 *  re-auditar (com vínculo antigo) desfaz e regenera, preservando parcela Paga.
 *  0277: a despesa usa a DATA do lançamento (não mais o dia 1º do mês) e a
 *  competência continua sendo o mês da data. */
export async function auditarValorConsolidado(
  id: string,
  usuarioId?: string,
  competenciaFechada = false,
  destino?: DestinoAuditoria | null,
): Promise<void> {
  const rec = await pb.collection(COLECAO_FORNECEDOR_VALORES).getOne(id)
  const destinoNorm = normalizarDestinoAuditoria(destino)
  await pb.collection(COLECAO_FORNECEDOR_VALORES).update(id, {
    auditado: true,
    auditado_em: new Date().toISOString().slice(0, 10),
    auditado_por: usuarioId || null,
    destino_auditoria: destinoNorm || null,
  })

  // Despesa CMV na DRE — data = DATA do lançamento (0277), competência = mês da data
  const dataLancamento = String((rec as any).data || '')
  const mes =
    dataLancamento && mesDeDataIso(dataLancamento)
      ? mesDeDataIso(dataLancamento)
      : String((rec as any).mes || '').slice(0, 7)
  if (!mes) return
  const lojaIdRec = String((rec as any).loja_atuante_id || '')
  const fechada =
    competenciaFechada || Boolean(await verificarCompetenciaFechada(lojaIdRec, 'fornecedores', mes))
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
      console.error('Erro no rateio do destino de auditoria (Fornecedor):', errDest)
      toast({
        title: 'Erro no rateio do destino',
        description: errDest instanceof Error ? errDest.message : String(errDest),
        variant: 'destructive',
      })
      return
    }
  }

  try {
    await gerarDespesaCmvDaAuditoria({
      origem: 'fornecedores',
      id,
      lojaId: lojaIdRec,
      data: dataLancamento ? dataLancamento.slice(0, 10) : `${mes}-01`,
      competencia: mes,
      fornecedorNome: String((rec as any).fornecedor || ''),
      valor: Number((rec as any).valor || 0),
      descricao: String((rec as any).observacao || ''),
      partes,
      despesasGeradasIds: idsAntigos,
      regerar: idsAntigos.length > 0,
      competenciaFechada: fechada,
      usuario_id: usuarioId,
      usuario_nome: pb.authStore.record?.name || '',
    })
  } catch (err) {
    console.error('Erro ao gerar despesa CMV da auditoria (Fornecedor):', err)
  }
}

/** Reabre a auditoria (desmarca). Desfaz a despesa CMV gerada na DRE e limpa
 *  despesas_geradas_ids (despesa com parcela Paga permanece, como no Cartão). */
export async function desauditarValorConsolidado(id: string): Promise<void> {
  let rec: any = null
  try {
    rec = await pb.collection(COLECAO_FORNECEDOR_VALORES).getOne(id)
  } catch {
    /* segue — atualiza a auditoria mesmo sem ler o vínculo */
  }
  await pb.collection(COLECAO_FORNECEDOR_VALORES).update(id, {
    auditado: false,
    auditado_em: null,
    auditado_por: null,
  })
  if (rec?.id) {
    await desfazerDespesasCmvDoLancamento({
      origem: 'fornecedores',
      id,
      despesasGeradasIds: (rec.despesas_geradas_ids || []) as string[],
      usuario_id: pb.authStore.record?.id,
      usuario_nome: pb.authStore.record?.name || '',
    })
  }
}

/** Reexporta funções de competência do serviço do PIX (mesma coleção). */
export {
  verificarCompetenciaFechada,
  fecharCompetencia,
  reabrirCompetencia,
  listarCompetenciasFechadas,
  mesDeDataIso,
} from '@/services/pixFornecedor'
export type { ModuloCompetencia, CompetenciaFechada } from '@/services/pixFornecedor'
