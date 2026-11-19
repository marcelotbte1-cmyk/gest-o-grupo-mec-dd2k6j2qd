import pb from '@/lib/pocketbase/client'
import {
  ComprasPedido,
  ComprasPedidoItem,
  registrarAuditoriaCompras,
  SituacaoItemPedido,
  StatusPedidoSemanal,
} from './comprasTipos'

export async function obterOuCriarPedidoSemanal(
  lojaId: string,
  competencia: string,
): Promise<ComprasPedido> {
  const compNorm = competencia.slice(0, 10)
  const existentes = await pb.collection('compras_pedidos').getFullList<ComprasPedido>({
    filter: `loja_id = '${lojaId}' && competencia = '${compNorm}'`,
    expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
  })

  if (existentes.length > 0) {
    return existentes[0]
  }

  const user = pb.authStore.record || pb.authStore.model
  const criado = await pb.collection('compras_pedidos').create<ComprasPedido>({
    loja_id: lojaId,
    competencia: compNorm,
    status: 'Aberto',
    criado_por_id: user?.id || null,
  })

  await registrarAuditoriaCompras({
    acao: 'criacao_pedido_semanal',
    entidade: 'compras_pedidos',
    registroId: criado.id,
    lojaId,
    competencia: compNorm,
    detalhes: `Rascunho de pedido semanal criado para competência ${compNorm}`,
  })

  return criado
}

export async function listarItensPedido(pedidoId: string): Promise<ComprasPedidoItem[]> {
  try {
    return await pb.collection('compras_pedido_itens').getFullList<ComprasPedidoItem>({
      filter: `pedido_id = '${pedidoId}'`,
      expand: 'catalogo_item_id',
    })
  } catch (err) {
    console.error('Erro ao listar itens do pedido:', err)
    return []
  }
}

export async function salvarRascunhoPedido(
  pedidoId: string,
  quantidadesPorCatalogoId: Record<string, number>,
): Promise<void> {
  const pedido = await pb.collection('compras_pedidos').getOne<ComprasPedido>(pedidoId)
  if (pedido.status === 'Enviado' || pedido.status === 'Concluído') {
    throw new Error(
      `Este pedido já foi ${pedido.status.toLowerCase()} e não pode ser editado pela loja.`,
    )
  }

  const itensAtuais = await listarItensPedido(pedidoId)
  const mapaAtuais = new Map<string, ComprasPedidoItem>()
  for (const it of itensAtuais) {
    if (it.catalogo_item_id) {
      mapaAtuais.set(it.catalogo_item_id, it)
    }
  }

  const batch = pb.createBatch()
  let totalOperacoes = 0

  for (const [catalogoId, qtd] of Object.entries(quantidadesPorCatalogoId)) {
    const qtdNum = Math.max(0, Number(qtd) || 0)
    const existente = mapaAtuais.get(catalogoId)

    if (existente) {
      if (qtdNum === 0) {
        batch.collection('compras_pedido_itens').delete(existente.id)
        totalOperacoes++
      } else if (existente.quantidade_solicitada !== qtdNum) {
        batch.collection('compras_pedido_itens').update(existente.id, {
          quantidade_solicitada: qtdNum,
        })
        totalOperacoes++
      }
    } else if (qtdNum > 0) {
      batch.collection('compras_pedido_itens').create({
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

  await registrarAuditoriaCompras({
    acao: 'rascunho_pedido_salvo',
    entidade: 'compras_pedidos',
    registroId: pedidoId,
    lojaId: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: `Rascunho de pedido salvo com sucesso`,
  })
}

export async function enviarPedidoSemana(pedidoId: string): Promise<ComprasPedido> {
  const pedido = await pb.collection('compras_pedidos').getOne<ComprasPedido>(pedidoId)
  if (pedido.status === 'Enviado' || pedido.status === 'Concluído') {
    return pedido
  }

  const user = pb.authStore.record || pb.authStore.model
  const agora = new Date().toISOString()

  const atualizado = await pb.collection('compras_pedidos').update<ComprasPedido>(pedidoId, {
    status: 'Enviado',
    enviado_em: agora,
    enviado_por_id: user?.id || null,
  })

  await registrarAuditoriaCompras({
    acao: 'pedido_enviado',
    entidade: 'compras_pedidos',
    registroId: pedidoId,
    lojaId: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: `Pedido semanal enviado pela loja e bloqueado para alterações`,
  })

  return atualizado
}

export function competenciaSemanaAnterior(competencia: string): string {
  const ymd = competencia.slice(0, 10)
  const [a, m, d] = ymd.split('-').map(Number)
  if (!a || !m || !d) return ''
  const segunda = new Date(a, m - 1, d)
  segunda.setDate(segunda.getDate() - 7)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${segunda.getFullYear()}-${p(segunda.getMonth() + 1)}-${p(segunda.getDate())}`
}

export const MSG_BLOQUEIO_PEDIDO_ANTERIOR = 'Conclua o pedido anterior antes de enviar o próximo'

/**
 * Ciclo fechado: a loja só pode ENVIAR o pedido da semana atual quando o pedido
 * da SEMANA ANTERIOR estiver Concluído pelo gestor de compras. Rascunho sempre liberado.
 */
export async function verificarBloqueioEnvioSemanal(
  lojaCodigo: string,
  competencia: string,
): Promise<string | null> {
  const compAnterior = competenciaSemanaAnterior(competencia)
  if (!compAnterior || !lojaCodigo) return null
  try {
    const anteriores = await pb.collection('compras_pedidos').getFullList<ComprasPedido>({
      filter: `loja_id.codigo = '${lojaCodigo}' && competencia = '${compAnterior}'`,
      sort: '-created',
    })
    if (anteriores.length === 0) return null
    if (anteriores[0].status !== 'Concluído') return MSG_BLOQUEIO_PEDIDO_ANTERIOR
    return null
  } catch (err) {
    console.error('Erro ao verificar ciclo anterior do Mercado Semanal:', err)
    return null
  }
}

export async function reabrirPedidoSemana(pedidoId: string): Promise<ComprasPedido> {
  const pedido = await pb.collection('compras_pedidos').getOne<ComprasPedido>(pedidoId)
  const atualizado = await pb.collection('compras_pedidos').update<ComprasPedido>(pedidoId, {
    status: 'Aberto',
  })

  await registrarAuditoriaCompras({
    acao: 'pedido_reaberto',
    entidade: 'compras_pedidos',
    registroId: pedidoId,
    lojaId: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: `Pedido semanal reaberto para edição da loja`,
  })

  return atualizado
}

export async function listarPedidosDaSemana(competencia?: string): Promise<ComprasPedido[]> {
  try {
    const filter = competencia ? `competencia = '${competencia.slice(0, 10)}'` : ''
    return await pb.collection('compras_pedidos').getFullList<ComprasPedido>({
      filter,
      sort: 'loja_id.codigo,competencia',
      expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
    })
  } catch (err) {
    console.error('Erro ao listar pedidos da semana:', err)
    return []
  }
}

export async function listarTodosItensDaCompetencia(
  competencia: string,
): Promise<ComprasPedidoItem[]> {
  try {
    return await pb.collection('compras_pedido_itens').getFullList<ComprasPedidoItem>({
      filter: `pedido_id.competencia = '${competencia.slice(0, 10)}'`,
      expand: 'catalogo_item_id,pedido_id,pedido_id.loja_id',
    })
  } catch (err) {
    console.error('Erro ao listar itens da competência:', err)
    return []
  }
}

export async function atualizarSituacaoItemPedido(params: {
  itemId: string
  situacao: SituacaoItemPedido
  quantidadeEntregue?: number
  dataEntrega?: string
  observacao?: string
}): Promise<ComprasPedidoItem> {
  const dataHoje = params.dataEntrega || new Date().toISOString().slice(0, 10)
  const payload: any = {
    situacao: params.situacao,
    quantidade_entregue: params.quantidadeEntregue !== undefined ? params.quantidadeEntregue : null,
    data_entrega: params.situacao === 'Entregue' ? dataHoje : null,
    observacao: params.observacao?.trim() || '',
  }

  const atualizado = await pb
    .collection('compras_pedido_itens')
    .update<ComprasPedidoItem>(params.itemId, payload, {
      expand: 'catalogo_item_id,pedido_id',
    })

  await registrarAuditoriaCompras({
    acao: 'conferencia_item',
    entidade: 'compras_pedido_itens',
    registroId: params.itemId,
    detalhes: `Item marcado como ${params.situacao} (entregue: ${params.quantidadeEntregue ?? 'N/D'})`,
  })

  return atualizado
}

// Salva o 'Local da Compra' de um item de pedido (editável pelo gestor na grade da semana).
export async function salvarLocalCompraItemPedido(params: {
  itemId: string
  localCompra: string
}): Promise<ComprasPedidoItem> {
  return await pb.collection('compras_pedido_itens').update<ComprasPedidoItem>(params.itemId, {
    local_compra: (params.localCompra || '').trim().slice(0, 120),
  })
}

export async function concluirPedidoSemanal(pedidoId: string): Promise<ComprasPedido> {
  const user = pb.authStore.record || pb.authStore.model
  const agora = new Date().toISOString()

  const atualizado = await pb.collection('compras_pedidos').update<ComprasPedido>(pedidoId, {
    status: 'Concluído',
    concluido_em: agora,
    concluido_por_id: user?.id || null,
  })

  await registrarAuditoriaCompras({
    acao: 'pedido_concluido',
    entidade: 'compras_pedidos',
    registroId: pedidoId,
    lojaId: atualizado.loja_id,
    competencia: atualizado.competencia,
    detalhes: `Pedido semanal finalizado e marcado como Concluído`,
  })

  return atualizado
}

/**
 * Edição administrativa direta no Histórico: altera o status do pedido e as
 * quantidades solicitadas dos itens em cascata (regra Admin da migração 0231).
 */
export async function atualizarPedidoAdminCompras(
  pedidoId: string,
  status: StatusPedidoSemanal,
  quantidadesPorItemId: Record<string, number>,
): Promise<void> {
  const pedido = await pb.collection('compras_pedidos').getOne<ComprasPedido>(pedidoId)

  await pb.collection('compras_pedidos').update(pedidoId, { status })

  const entradas = Object.entries(quantidadesPorItemId)
  if (entradas.length > 0) {
    const batch = pb.createBatch()
    for (const [itemId, qtd] of entradas) {
      batch.collection('compras_pedido_itens').update(itemId, {
        quantidade_solicitada: Math.max(0, Number(qtd) || 0),
      })
    }
    await batch.send()
  }

  await registrarAuditoriaCompras({
    acao: 'pedido_editado_admin',
    entidade: 'compras_pedidos',
    registroId: pedidoId,
    lojaId: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: 'Pedido editado pelo Administrador no Histórico (status e/ou quantidades)',
  })
}

/**
 * Exclusão administrativa com cascata manual: remove primeiro todos os itens
 * vinculados ao pedido, depois o próprio pedido (regra Admin da migração 0231).
 */
export async function excluirPedidoComItens(pedidoId: string): Promise<void> {
  const pedido = await pb.collection('compras_pedidos').getOne<ComprasPedido>(pedidoId)
  const itens = await listarItensPedido(pedidoId)

  if (itens.length > 0) {
    const batch = pb.createBatch()
    for (const it of itens) {
      batch.collection('compras_pedido_itens').delete(it.id)
    }
    await batch.send()
  }

  await pb.collection('compras_pedidos').delete(pedidoId)

  await registrarAuditoriaCompras({
    acao: 'pedido_excluido_admin',
    entidade: 'compras_pedidos',
    registroId: pedidoId,
    lojaId: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: `Pedido e ${itens.length} item(ns) excluídos pelo Administrador no Histórico`,
  })
}

export async function listarHistoricoPedidos(filtros?: {
  lojaId?: string
  competencia?: string
  status?: StatusPedidoSemanal
}): Promise<ComprasPedido[]> {
  try {
    const parts: string[] = []
    if (filtros?.lojaId && filtros.lojaId !== 'todas') {
      parts.push(`loja_id = '${filtros.lojaId}'`)
    }
    if (filtros?.competencia && filtros.competencia !== 'todas') {
      parts.push(`competencia = '${filtros.competencia.slice(0, 10)}'`)
    }
    if (filtros?.status) {
      parts.push(`status = '${filtros.status}'`)
    }

    const filter = parts.length > 0 ? parts.join(' && ') : ''

    return await pb.collection('compras_pedidos').getFullList<ComprasPedido>({
      filter,
      sort: '-competencia,loja_id.codigo',
      expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
    })
  } catch (err) {
    console.error('Erro ao listar histórico de pedidos:', err)
    return []
  }
}
