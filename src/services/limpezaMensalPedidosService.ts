import pb from '@/lib/pocketbase/client'
import { UsuarioAuditoria } from './limpezaMensalTipos'

// ==========================================
// PEDIDOS MENSais — LIMPEZA E DESCARTÁVEL
// Espelha comprasPedidosService com competência 'AAAA-MM'.
// ==========================================

export type StatusPedidoLimpeza = 'Aberto' | 'Enviado' | 'Concluído'
export type SituacaoItemLimpeza = 'Pendente' | 'Entregue' | 'Faltante'

export interface LimpezaPedido {
  id: string
  loja_id: string
  competencia: string // 'AAAA-MM'
  status: StatusPedidoLimpeza
  criado_por_id?: string
  enviado_em?: string
  enviado_por_id?: string
  concluido_em?: string
  concluido_por_id?: string
  observacao?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: { id: string; codigo: string; nome: string }
    criado_por_id?: { id: string; name: string; email: string }
    enviado_por_id?: { id: string; name: string }
    concluido_por_id?: { id: string; name: string }
  }
}

export interface LimpezaPedidoItem {
  id: string
  pedido_id: string
  catalogo_item_id: string
  quantidade_solicitada: number
  situacao: SituacaoItemLimpeza
  quantidade_entregue?: number
  data_entrega?: string
  observacao?: string
  local_compra?: string
  created?: string
  updated?: string
  expand?: {
    catalogo_item_id?: import('./limpezaMensalCatalogoService').LimpezaCatalogoItem
    pedido_id?: LimpezaPedido
  }
}

export async function obterOuCriarPedidoMensal(
  lojaId: string,
  competencia: string,
): Promise<LimpezaPedido> {
  const compNorm = competencia.slice(0, 7)
  const existentes = await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
    filter: `loja_id = '${lojaId}' && competencia = '${compNorm}'`,
    expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
  })
  if (existentes.length > 0) return existentes[0]

  const user = pb.authStore.record || pb.authStore.model
  const criado = await pb.collection('limpeza_pedidos').create<LimpezaPedido>({
    loja_id: lojaId,
    competencia: compNorm,
    status: 'Aberto',
    criado_por_id: user?.id || null,
  })
  return criado
}

export async function listarItensDoPedidoLimpeza(pedidoId: string): Promise<LimpezaPedidoItem[]> {
  try {
    return await pb.collection('limpeza_pedido_itens').getFullList<LimpezaPedidoItem>({
      filter: `pedido_id = '${pedidoId}'`,
      expand: 'catalogo_item_id',
    })
  } catch (err) {
    console.error('Erro ao listar itens do pedido de limpeza:', err)
    return []
  }
}

export async function salvarRascunhoPedidoLimpeza(
  pedidoId: string,
  quantidadesPorCatalogoId: Record<string, number>,
): Promise<void> {
  const pedido = await pb.collection('limpeza_pedidos').getOne<LimpezaPedido>(pedidoId)
  if (pedido.status === 'Enviado' || pedido.status === 'Concluído') {
    throw new Error(
      `Este pedido já foi ${pedido.status.toLowerCase()} e não pode ser editado pela loja.`,
    )
  }

  const itensAtuais = await listarItensDoPedidoLimpeza(pedidoId)
  const mapaAtuais = new Map<string, LimpezaPedidoItem>()
  for (const it of itensAtuais) {
    if (it.catalogo_item_id) mapaAtuais.set(it.catalogo_item_id, it)
  }

  const batch = pb.createBatch()
  let totalOperacoes = 0

  for (const [catalogoId, qtd] of Object.entries(quantidadesPorCatalogoId)) {
    const qtdNum = Math.max(0, Number(qtd) || 0)
    const existente = mapaAtuais.get(catalogoId)

    if (existente) {
      if (qtdNum === 0) {
        batch.collection('limpeza_pedido_itens').delete(existente.id)
        totalOperacoes++
      } else if (existente.quantidade_solicitada !== qtdNum) {
        batch.collection('limpeza_pedido_itens').update(existente.id, {
          quantidade_solicitada: qtdNum,
        })
        totalOperacoes++
      }
    } else if (qtdNum > 0) {
      batch.collection('limpeza_pedido_itens').create({
        pedido_id: pedidoId,
        catalogo_item_id: catalogoId,
        quantidade_solicitada: qtdNum,
        situacao: 'Pendente',
      })
      totalOperacoes++
    }
  }

  if (totalOperacoes > 0) {
    await batch.send()
  }
}

export async function enviarPedidoLimpeza(pedidoId: string): Promise<LimpezaPedido> {
  const pedido = await pb.collection('limpeza_pedidos').getOne<LimpezaPedido>(pedidoId)
  if (pedido.status === 'Enviado' || pedido.status === 'Concluído') return pedido

  const user = pb.authStore.record || pb.authStore.model
  const agora = new Date().toISOString()
  const atualizado = await pb.collection('limpeza_pedidos').update<LimpezaPedido>(pedidoId, {
    status: 'Enviado',
    enviado_em: agora,
    enviado_por_id: user?.id || null,
  })
  return atualizado
}

export const MSG_BLOQUEIO_PEDIDO_ANTERIOR = 'Conclua o pedido anterior antes de enviar o próximo'

export function competenciaMesAnterior(competencia: string): string {
  const comp = competencia.slice(0, 7)
  const [a, m] = comp.split('-').map(Number)
  if (!a || !m) return ''
  const data = new Date(a, m - 2, 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}`
}

/**
 * Ciclo fechado: a loja só pode ENVIAR o pedido do mês atual quando o pedido do
 * MÊS ANTERIOR estiver Concluído pelo gestor de compras. Rascunho sempre liberado.
 */
export async function verificarBloqueioEnvioMensal(
  lojaId: string,
  competencia: string,
): Promise<string | null> {
  const mesAnterior = competenciaMesAnterior(competencia)
  if (!mesAnterior || !lojaId) return null
  try {
    const anteriores = await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
      filter: `loja_id = '${lojaId}' && competencia = '${mesAnterior}'`,
      sort: '-created',
    })
    if (anteriores.length === 0) return null
    if (anteriores[0].status !== 'Concluído') return MSG_BLOQUEIO_PEDIDO_ANTERIOR
    return null
  } catch (err) {
    console.error('Erro ao verificar ciclo anterior do Limpeza e Descartável Mensal:', err)
    return null
  }
}

export async function reabrirPedidoLimpeza(pedidoId: string): Promise<LimpezaPedido> {
  return await pb.collection('limpeza_pedidos').update<LimpezaPedido>(pedidoId, {
    status: 'Aberto',
  })
}

export async function listarPedidosPorCompetenciaLimpeza(
  competencia?: string,
): Promise<LimpezaPedido[]> {
  try {
    const filter = competencia ? `competencia = '${competencia.slice(0, 7)}'` : ''
    return await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
      filter,
      sort: 'loja_id.codigo,competencia',
      expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
    })
  } catch (err) {
    console.error('Erro ao listar pedidos mensais:', err)
    return []
  }
}

export async function listarTodosItensDaCompetenciaLimpeza(
  competencia: string,
): Promise<LimpezaPedidoItem[]> {
  try {
    return await pb.collection('limpeza_pedido_itens').getFullList<LimpezaPedidoItem>({
      filter: `pedido_id.competencia = '${competencia.slice(0, 7)}'`,
      expand: 'catalogo_item_id,pedido_id,pedido_id.loja_id',
    })
  } catch (err) {
    console.error('Erro ao listar itens da competência mensal:', err)
    return []
  }
}

export async function atualizarSituacaoItemLimpeza(params: {
  itemId: string
  situacao: SituacaoItemLimpeza
  quantidadeEntregue?: number
  dataEntrega?: string
  observacao?: string
}): Promise<LimpezaPedidoItem> {
  const dataHoje = params.dataEntrega || new Date().toISOString().slice(0, 10)
  const payload: any = {
    situacao: params.situacao,
    quantidade_entregue: params.quantidadeEntregue !== undefined ? params.quantidadeEntregue : null,
    data_entrega: params.situacao === 'Entregue' ? dataHoje : null,
    observacao: params.observacao?.trim() || '',
  }
  return await pb
    .collection('limpeza_pedido_itens')
    .update<LimpezaPedidoItem>(params.itemId, payload, {
      expand: 'catalogo_item_id,pedido_id',
    })
}

// Salva o 'Local da Compra' de um item de pedido (editável pelo gestor na grade consolidada).
export async function salvarLocalCompraLimpeza(params: {
  itemId: string
  localCompra: string
}): Promise<LimpezaPedidoItem> {
  return await pb.collection('limpeza_pedido_itens').update<LimpezaPedidoItem>(params.itemId, {
    local_compra: (params.localCompra || '').trim().slice(0, 120),
  })
}

export async function concluirPedidoLimpeza(pedidoId: string): Promise<LimpezaPedido> {
  const user = pb.authStore.record || pb.authStore.model
  const agora = new Date().toISOString()
  const atualizado = await pb.collection('limpeza_pedidos').update<LimpezaPedido>(pedidoId, {
    status: 'Concluído',
    concluido_em: agora,
    concluido_por_id: user?.id || null,
  })
  return atualizado
}

/**
 * Edição administrativa direta no Histórico: altera o status do pedido e as
 * quantidades solicitadas dos itens em cascata (regra Admin da migração 0231).
 */
export async function atualizarPedidoAdminLimpeza(
  pedidoId: string,
  status: StatusPedidoLimpeza,
  quantidadesPorItemId: Record<string, number>,
): Promise<void> {
  const pedido = await pb.collection('limpeza_pedidos').getOne<LimpezaPedido>(pedidoId)

  await pb.collection('limpeza_pedidos').update(pedidoId, { status })

  const entradas = Object.entries(quantidadesPorItemId)
  if (entradas.length > 0) {
    const batch = pb.createBatch()
    for (const [itemId, qtd] of entradas) {
      batch.collection('limpeza_pedido_itens').update(itemId, {
        quantidade_solicitada: Math.max(0, Number(qtd) || 0),
      })
    }
    await batch.send()
  }

  await registrarAcaoLimpezaPedidos({
    acao: 'pedido_editado_admin',
    entidade: 'limpeza_pedidos',
    registro_id: pedidoId,
    loja_id: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: 'Pedido editado pelo Administrador no Histórico (status e/ou quantidades)',
  })
}

/**
 * Exclusão administrativa com cascata manual: remove primeiro todos os itens
 * vinculados ao pedido, depois o próprio pedido (regra Admin da migração 0231).
 */
export async function excluirPedidoComItensLimpeza(pedidoId: string): Promise<void> {
  const pedido = await pb.collection('limpeza_pedidos').getOne<LimpezaPedido>(pedidoId)
  const itens = await listarItensDoPedidoLimpeza(pedidoId)

  if (itens.length > 0) {
    const batch = pb.createBatch()
    for (const it of itens) {
      batch.collection('limpeza_pedido_itens').delete(it.id)
    }
    await batch.send()
  }

  await pb.collection('limpeza_pedidos').delete(pedidoId)

  await registrarAcaoLimpezaPedidos({
    acao: 'pedido_excluido_admin',
    entidade: 'limpeza_pedidos',
    registro_id: pedidoId,
    loja_id: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: `Pedido e ${itens.length} item(ns) excluídos pelo Administrador no Histórico`,
  })
}

export async function listarHistoricoPedidosLimpeza(filtros?: {
  lojaId?: string
  competencia?: string
  status?: StatusPedidoLimpeza
}): Promise<LimpezaPedido[]> {
  try {
    const parts: string[] = []
    if (filtros?.lojaId && filtros.lojaId !== 'todas') {
      parts.push(`loja_id = '${filtros.lojaId}'`)
    }
    if (filtros?.competencia && filtros.competencia !== 'todas') {
      parts.push(`competencia = '${filtros.competencia.slice(0, 7)}'`)
    }
    if (filtros?.status) {
      parts.push(`status = '${filtros.status}'`)
    }
    const filter = parts.length > 0 ? parts.join(' && ') : ''
    return await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
      filter,
      sort: '-competencia,loja_id.codigo',
      expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
    })
  } catch (err) {
    console.error('Erro ao listar histórico de pedidos mensais:', err)
    return []
  }
}

// ==========================================
// AUDITORIA — usuario_id OBRIGATÓRIO (limpeza_auditoria)
// ==========================================

export function usuarioAuditoriaAtual(): UsuarioAuditoria {
  const user = pb.authStore.record || pb.authStore.model
  return {
    usuario_id: user?.id || '',
    usuario_nome: (user as any)?.name || (user as any)?.email || 'Usuário',
  }
}

export async function registrarAcaoLimpezaPedidos(params: {
  acao: string
  entidade?: string
  registro_id?: string
  loja_id?: string
  competencia?: string
  detalhes?: string
}): Promise<void> {
  const { registrarAuditoriaLimpeza } = await import('./limpezaMensalTipos')
  const auditoria = usuarioAuditoriaAtual()
  await registrarAuditoriaLimpeza({
    usuario_id: auditoria.usuario_id,
    usuario_nome: auditoria.usuario_nome,
    acao: params.acao,
    entidade: params.entidade,
    registro_id: params.registro_id,
    loja_id: params.loja_id,
    competencia: params.competencia,
    detalhes: params.detalhes,
  })
}
