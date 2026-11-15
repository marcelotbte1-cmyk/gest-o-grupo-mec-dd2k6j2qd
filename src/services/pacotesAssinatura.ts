/**
 * Serviço de pacotes de assinatura conjunta de documentos RH.
 * Usa as coleções criadas pela migração 0222 (rh_pacotes_assinatura / rh_pacotes_assinatura_itens)
 * e a rota pública /backend/v1/rh/pacotes-assinatura/{token} (pocketbase/hooks/rh_pacotes_assinatura.js).
 */
import pb from '@/lib/pocketbase/client'
import { normalizarNumeroWhatsApp } from './whatsappMetasHelper'

export interface PacoteAssinatura {
  id: string
  colaborador_id: string
  token: string
  status: 'pendente' | 'assinado'
  criado_por_id?: string
  criado_por_nome?: string
  celular_envio?: string
  assinatura_imagem?: string
  assinatura_nome?: string
  assinatura_cpf?: string
  ip_assinatura?: string
  assinado_em?: string
  observacao?: string
  created: string
  updated: string
  expand?: {
    colaborador_id?: { id: string; nome_completo: string; celular?: string; cpf?: string }
    criado_por_id?: { id: string; name?: string }
  }
}

export interface ItemPacoteAssinatura {
  id: string
  pacote_id: string
  modelo_id?: string
  titulo: string
  pdf_original?: string
  pdf_assinado?: string
  status: 'pendente' | 'assinado'
  assinado_em?: string
  created: string
  updated: string
}

export function urlArquivoPacote(
  rec: { id: string; collectionId?: string; collectionName?: string },
  nomeArquivo?: string,
): string | null {
  if (!nomeArquivo) return null
  try {
    return pb.files.getURL(
      { id: rec.id, collectionId: rec.collectionId || 'rh_pacotes_assinatura' } as any,
      nomeArquivo,
    )
  } catch {
    return null
  }
}

export function urlItemPacote(
  rec: ItemPacoteAssinatura & { collectionId?: string },
  nomeArquivo?: string,
): string | null {
  if (!nomeArquivo) return null
  try {
    return pb.files.getURL(
      { id: rec.id, collectionId: rec.collectionId || 'rh_pacotes_assinatura_itens' } as any,
      nomeArquivo,
    )
  } catch {
    return null
  }
}

/** Gera token aleatório URL-safe. */
export function gerarTokenPacote(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Cria o pacote (1 registro em rh_pacotes_assinatura + 1 item por modelo).
 * Recebe já o PDF gerado de cada modelo (pdf_original).
 */
export async function criarPacoteAssinatura(params: {
  colaboradorId: string
  celularEnvio?: string
  observacao?: string
  itens: Array<{ modelo_id: string; titulo: string; pdf_original: Blob; nome_arquivo: string }>
}): Promise<PacoteAssinatura> {
  const token = gerarTokenPacote()
  const agora = new Date().toISOString()

  const pacote = await pb.collection('rh_pacotes_assinatura').create({
    colaborador_id: params.colaboradorId,
    token,
    status: 'pendente',
    criado_por_id: pb.authStore.record?.id,
    criado_por_nome: pb.authStore.record?.name,
    celular_envio: params.celularEnvio || '',
    observacao: params.observacao || '',
  })

  for (const item of params.itens) {
    const fd = new FormData()
    fd.append('pacote_id', pacote.id)
    fd.append('modelo_id', item.modelo_id)
    fd.append('titulo', item.titulo)
    fd.append('status', 'pendente')
    fd.append('pdf_original', item.pdf_original, item.nome_arquivo)
    await pb.collection('rh_pacotes_assinatura_itens').create(fd)
  }

  const pacoteTipado = pacote as unknown as PacoteAssinatura
  return { ...pacoteTipado, token }
}

/** Lista pacotes recentes (com colaborador expandido). */
export async function listarPacotes(limit = 30): Promise<PacoteAssinatura[]> {
  const res = await pb.collection('rh_pacotes_assinatura').getList(1, limit, {
    sort: '-created',
    expand: 'colaborador_id,criado_por_id',
  })
  return res.items.map((r) => r as unknown as PacoteAssinatura)
}

/** Itens de um pacote. */
export async function listarItensPacote(pacoteId: string): Promise<ItemPacoteAssinatura[]> {
  const res = await pb.collection('rh_pacotes_assinatura_itens').getFullList({
    filter: `pacote_id="${pacoteId}"`,
    sort: 'created',
  })
  return (res as unknown as ItemPacoteAssinatura[]) ?? []
}

/** Link único do pacote (rota pública). */
export function montarLinkPacote(token: string): string {
  const base = typeof window !== 'undefined' ? window.location.origin : ''
  return `${base}/assinar-pacote/${token}`
}

/** Monta a URL do wa.me com mensagem pré-preenchida (mesmo padrão de /rh/holerites). */
export function montarMensagemWhatsAppPacote(link: string, nomeColaborador: string): string {
  return encodeURIComponent(
    `${nomeColaborador}, você tem documentos pendentes de assinatura. Acesse o link para rubricar todos de uma vez: ${link}`,
  )
}

export function montarUrlWhatsAppPacote(
  celular: string | undefined | null,
  link: string,
  nomeColaborador: string,
): string {
  const mensagem = montarMensagemWhatsAppPacote(link, nomeColaborador)
  const destino = normalizarNumeroWhatsApp(celular || '')
  if (destino.valido) {
    return `https://wa.me/${destino.waPhone}?text=${mensagem}`
  }
  return `https://wa.me/?text=${mensagem}`
}

/** Exclui pacote (itens caem por cascadeDelete). */
export async function excluirPacote(pacoteId: string): Promise<void> {
  await pb.collection('rh_pacotes_assinatura').delete(pacoteId)
}

export interface ItemPacotePublico {
  id: string
  titulo: string
  status: 'pendente' | 'assinado'
  assinado_em?: string
  pdf_original_url?: string | null
  pdf_assinado_url?: string | null
}

export interface RespostaPacotePublico {
  pacote: {
    id: string
    status: 'pendente' | 'assinado'
    assinado_em?: string
    ip_assinatura?: string
    assinatura_nome?: string
    assinatura_cpf?: string
    assinatura_imagem_url?: string | null
    criado_por_nome?: string
    observacao?: string
    colaborador?: { id: string; nome_completo: string; cpf?: string } | null
  }
  itens: ItemPacotePublico[]
}

export interface PayloadAssinaturaPacote {
  cpf: string
  nome: string
  imagem_base64: string
  assinados: Array<{ item_id: string; pdf_base64: string; titulo: string }>
}

/** Base absoluta do backend (rota custom /backend/v1/ não é servida pelo host estático). */
function baseUrlBackend(): string {
  return (pb.baseUrl || '').replace(/\/+$/, '')
}

/** GET público do pacote por token (rota custom /backend/v1/rh/pacotes-assinatura/{token}). */
export async function obterPacotePublicoPorToken(token: string): Promise<RespostaPacotePublico> {
  const resp = await fetch(
    `${baseUrlBackend()}/backend/v1/rh/pacotes-assinatura/${encodeURIComponent(token)}`,
  )
  const json = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error(json?.error || 'Falha ao carregar pacote de assinatura.')
  return json as RespostaPacotePublico
}

/** POST público da rubrica única (PDFs já carimbados no navegador, em base64). */
export async function assinarPacotePublico(
  token: string,
  payload: PayloadAssinaturaPacote,
): Promise<{
  success: boolean
  message?: string
  pacote_status?: string
  assinado_em?: string
  ip_assinatura?: string
  documentos_anexados?: number
  falhas?: Array<{ titulo: string; erro: string }>
}> {
  const resp = await fetch(
    `${baseUrlBackend()}/backend/v1/rh/pacotes-assinatura/${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )
  const json = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error(json?.error || 'Erro ao registrar assinatura do pacote.')
  return json
}
