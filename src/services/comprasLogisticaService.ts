import pb from '@/lib/pocketbase/client'
import type {
  CompraPedido,
  StatusCompraPedido,
  LogisticaRemessa,
  TipoLogisticaRemessa,
  StatusLogisticaRemessa,
} from '@/types'
import { capitalizarTitulo } from '@/lib/capitalizacao'

// ==========================================
// COMPRAS
// ==========================================

export async function listarComprasPedidos(filtros?: {
  lojaId?: string
  status?: StatusCompraPedido
}): Promise<CompraPedido[]> {
  const partes: string[] = []
  if (filtros?.lojaId) partes.push(`loja_id = '${filtros.lojaId}'`)
  if (filtros?.status) partes.push(`status = '${filtros.status}'`)

  const filter = partes.join(' && ')
  const records = await pb.collection('compras_pedidos').getFullList<CompraPedido>({
    filter,
    sort: '-data,-created',
    expand: 'loja_id',
  })
  return records
}

export async function criarCompraPedido(dados: Partial<CompraPedido>): Promise<CompraPedido> {
  const payload = {
    ...dados,
    descricao: capitalizarTitulo(dados.descricao || ''),
    fornecedor: dados.fornecedor ? capitalizarTitulo(dados.fornecedor) : undefined,
    status: dados.status || 'Pendente',
  }
  const record = await pb.collection('compras_pedidos').create<CompraPedido>(payload)
  return record
}

export async function atualizarCompraPedido(
  id: string,
  dados: Partial<CompraPedido>,
): Promise<CompraPedido> {
  const payload: Partial<CompraPedido> = { ...dados }
  if (dados.descricao) payload.descricao = capitalizarTitulo(dados.descricao)
  if (dados.fornecedor) payload.fornecedor = capitalizarTitulo(dados.fornecedor)

  const record = await pb.collection('compras_pedidos').update<CompraPedido>(id, payload)
  return record
}

export async function excluirCompraPedido(id: string): Promise<boolean> {
  await pb.collection('compras_pedidos').delete(id)
  return true
}

// ==========================================
// LOGÍSTICA
// ==========================================

export async function listarLogisticaRemessas(filtros?: {
  lojaId?: string
  status?: StatusLogisticaRemessa
  tipo?: TipoLogisticaRemessa
}): Promise<LogisticaRemessa[]> {
  const partes: string[] = []
  if (filtros?.lojaId) partes.push(`loja_id = '${filtros.lojaId}'`)
  if (filtros?.status) partes.push(`status = '${filtros.status}'`)
  if (filtros?.tipo) partes.push(`tipo = '${filtros.tipo}'`)

  const filter = partes.join(' && ')
  const records = await pb.collection('logistica_remessas').getFullList<LogisticaRemessa>({
    filter,
    sort: '-data,-created',
    expand: 'loja_id',
  })
  return records
}

export async function criarLogisticaRemessa(
  dados: Partial<LogisticaRemessa>,
): Promise<LogisticaRemessa> {
  const payload = {
    ...dados,
    descricao: capitalizarTitulo(dados.descricao || ''),
    tipo: dados.tipo || 'Transferência',
    status: dados.status || 'Planejado',
  }
  const record = await pb.collection('logistica_remessas').create<LogisticaRemessa>(payload)
  return record
}

export async function atualizarLogisticaRemessa(
  id: string,
  dados: Partial<LogisticaRemessa>,
): Promise<LogisticaRemessa> {
  const payload: Partial<LogisticaRemessa> = { ...dados }
  if (dados.descricao) payload.descricao = capitalizarTitulo(dados.descricao)

  const record = await pb.collection('logistica_remessas').update<LogisticaRemessa>(id, payload)
  return record
}

export async function excluirLogisticaRemessa(id: string): Promise<boolean> {
  await pb.collection('logistica_remessas').delete(id)
  return true
}
