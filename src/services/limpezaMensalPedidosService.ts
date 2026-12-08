import pb from '@/lib/pocketbase/client'
import { UsuarioAuditoria } from './limpezaMensalTipos'

// ==========================================
// PEDIDOS MENSais — LIMPEZA E DESCARTÁVEL
// Espelha comprasPedidosService com competência 'AAAA-MM'.
//
// Ciclo do pedido mensal (mesma regra das Compras):
// - rascunho só é criado no primeiro salvamento real, nunca ao abrir a aba;
// - loja só inicia pedido do MÊS VIGENTE (admin consulta meses passados só leitura);
// - envio zerado bloqueado; após enviado, não há novo pedido na mesma competência;
// - prazo de envio: até o último dia do mês da competência.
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
  /** Marcação explícita do comprador — item sem o campo é tratado como não comprado. */
  comprado?: boolean
  created?: string
  updated?: string
  expand?: {
    catalogo_item_id?: import('./limpezaMensalCatalogoService').LimpezaCatalogoItem
    pedido_id?: LimpezaPedido
  }
}

/** Busca o pedido da loja na competência SEM criar nada (leitura). */
export async function buscarPedidoMensal(
  lojaId: string,
  competencia: string,
): Promise<LimpezaPedido | null> {
  if (!lojaId || !competencia) return null
  try {
    const existentes = await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
      filter: `loja_id = '${lojaId}' && competencia = '${competencia.slice(0, 7)}'`,
      expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
      sort: '-created',
    })
    return existentes.length > 0 ? existentes[0] : null
  } catch (err) {
    console.error('Erro ao buscar pedido mensal de limpeza:', err)
    return null
  }
}

/** Cria o rascunho do pedido mensal — só no primeiro salvamento real. */
export async function criarRascunhoPedidoMensal(
  lojaId: string,
  competencia: string,
): Promise<LimpezaPedido> {
  const compNorm = competencia.slice(0, 7)

  // Regra permanente: loja só pede na competência do MÊS VIGENTE.
  const vigente = competenciaMensalAtualHoje()
  if (compNorm !== vigente) {
    throw new Error(
      `Só é possível iniciar pedido do mês vigente (${rotuloMes(vigente)}). ` +
        `O gestor consulta meses passados apenas em leitura.`,
    )
  }

  const existentes = await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
    filter: `loja_id = '${lojaId}' && competencia = '${compNorm}'`,
    sort: '-created',
  })
  if (existentes.length > 0) return existentes[0]

  const user = pb.authStore.record || pb.authStore.model
  const criado = await pb.collection('limpeza_pedidos').create<LimpezaPedido>({
    loja_id: lojaId,
    competencia: compNorm,
    status: 'Aberto',
    criado_por_id: user?.id || null,
  })

  await registrarAcaoLimpezaPedidos({
    acao: 'rascunho_pedido_mensal_criado',
    entidade: 'limpeza_pedidos',
    registro_id: criado.id,
    loja_id: lojaId,
    competencia: compNorm,
    detalhes: 'Rascunho de pedido mensal criado no primeiro salvamento da loja',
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

export const MSG_PEDIDO_VAZIO = 'Informe pelo menos um item com quantidade antes de enviar.'

export async function enviarPedidoLimpeza(pedidoId: string): Promise<LimpezaPedido> {
  const pedido = await pb.collection('limpeza_pedidos').getOne<LimpezaPedido>(pedidoId)
  if (pedido.status === 'Enviado' || pedido.status === 'Concluído') return pedido

  // Envio zerado nunca acontece (0 itens).
  const itens = await listarItensDoPedidoLimpeza(pedidoId)
  if (itens.length === 0) {
    throw new Error(MSG_PEDIDO_VAZIO)
  }

  // Prazo: o envio vai até o último dia do mês da competência.
  const [ano, mes] = pedido.competencia.split('-').map(Number)
  if (ano && mes) {
    const ultimoDia = new Date(ano, mes, 0).getDate()
    const hoje = new Date()
    const diaHoje = hoje.getDate()
    const mesCorrente = hoje.getMonth() + 1
    const anoCorrente = hoje.getFullYear()
    if (
      anoCorrente > ano ||
      (anoCorrente === ano && (mesCorrente > mes || (mesCorrente === mes && diaHoje > ultimoDia)))
    ) {
      throw new Error(
        `Prazo de envio encerrado: o pedido de ${rotuloMes(pedido.competencia)} só pode ser ` +
          `enviado até o último dia do mês da competência.`,
      )
    }
  }

  const user = pb.authStore.record || pb.authStore.model
  const agora = new Date().toISOString()
  const atualizado = await pb.collection('limpeza_pedidos').update<LimpezaPedido>(pedidoId, {
    status: 'Enviado',
    enviado_em: agora,
    enviado_por_id: user?.id || null,
  })

  await registrarAcaoLimpezaPedidos({
    acao: 'pedido_mensal_enviado',
    entidade: 'limpeza_pedidos',
    registro_id: pedidoId,
    loja_id: pedido.loja_id,
    competencia: pedido.competencia,
    detalhes: `Pedido mensal enviado com ${itens.length} item(ns)`,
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

function competenciaMensalAtualHoje(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const MESES_ROTULO = [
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

function rotuloMes(competencia: string): string {
  const [ano, mes] = competencia.split('-').map(Number)
  if (!ano || !mes) return competencia
  return `${MESES_ROTULO[mes - 1]}/${ano}`
}

/** Rótulo do mês para avisos na interface. */
export const rotuloCompetenciaLimpeza = rotuloMes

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

/**
 * Pedidos da competência, do ponto de vista do GESTOR:
 * somente Enviado ou Concluído — o rascunho (Aberto) nunca entra na grade
 * consolidada nem nos indicadores de ciclo.
 */
export async function listarPedidosPorCompetenciaLimpeza(
  competencia?: string,
): Promise<LimpezaPedido[]> {
  try {
    const parts: string[] = []
    if (competencia) {
      parts.push(`competencia = '${competencia.slice(0, 7)}'`)
    }
    parts.push("(status = 'Enviado' || status = 'Concluído')")
    return await pb.collection('limpeza_pedidos').getFullList<LimpezaPedido>({
      filter: parts.join(' && '),
      sort: 'loja_id.codigo,competencia',
      expand: 'loja_id,criado_por_id,enviado_por_id,concluido_por_id',
    })
  } catch (err) {
    console.error('Erro ao listar pedidos mensais:', err)
    return []
  }
}

/** Itens da competência somente de pedidos Enviado/Concluído (grade do gestor). */
export async function listarTodosItensDaCompetenciaLimpeza(
  competencia: string,
): Promise<LimpezaPedidoItem[]> {
  try {
    return await pb.collection('limpeza_pedido_itens').getFullList<LimpezaPedidoItem>({
      filter:
        `pedido_id.competencia = '${competencia.slice(0, 7)}' && ` +
        `(pedido_id.status = 'Enviado' || pedido_id.status = 'Concluído')`,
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

// Marca/desmarca explicitamente o 'Comprado' de UM item do pedido (checkbox da grade do gestor).
export async function salvarCompradoItemLimpeza(params: {
  itemId: string
  comprado: boolean
}): Promise<LimpezaPedidoItem> {
  return await pb.collection('limpeza_pedido_itens').update<LimpezaPedidoItem>(params.itemId, {
    comprado: !!params.comprado,
  })
}

// Marca em LOTE o 'Comprado' de todos os itens da competência informada (checkbox do topo da grade).
// Recebe os IDs já carregados pela grade (somente pedidos Enviado/Concluído) e aplica via batch.
export async function marcarCompradoEmLoteLimpeza(params: {
  itemIds: string[]
  comprado: boolean
}): Promise<void> {
  if (params.itemIds.length === 0) return
  const batch = pb.createBatch()
  for (const id of params.itemIds) {
    batch.collection('limpeza_pedido_itens').update(id, { comprado: !!params.comprado })
  }
  await batch.send()
  await registrarAcaoLimpezaPedidos({
    acao: 'limpeza_itens_comprado_lote',
    entidade: 'limpeza_pedido_itens',
    detalhes: `${params.itemIds.length} item(ns) marcado(s) como ${
      params.comprado ? 'Comprado' : 'Não comprado'
    } em lote pelo gestor`,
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
