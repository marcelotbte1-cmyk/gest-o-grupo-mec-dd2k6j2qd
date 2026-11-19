import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { executarFilaExclusoes } from '@/lib/filaExclusao'
import pb from '@/lib/pocketbase/client'

// ==========================================
// TIPOS E CONSTANTES
// ==========================================

export const LOJAS_COMPRAS_PERMITIDAS = ['L01', 'L06', 'L11', 'COZ'] as const
export type LojaComprasCodigo = (typeof LOJAS_COMPRAS_PERMITIDAS)[number]

// Categorias fixas oficiais do catálogo de compras semanais
export const CATEGORIAS_COMPRAS_FIXAS = [
  'Bebidas',
  'Doces',
  'Descartável',
  'Mercado em Geral',
] as const
export type CategoriaComprasFixa = (typeof CATEGORIAS_COMPRAS_FIXAS)[number]

/**
 * Normaliza qualquer categoria informada para uma das 4 categorias fixas:
 * 'Bebidas', 'Doces', 'Descartável', 'Mercado em Geral'.
 * Qualquer termo desconhecido é mapeado para 'Mercado em Geral'.
 */
export function normalizarCategoriaCompras(cat?: string): CategoriaComprasFixa {
  if (!cat) return 'Mercado em Geral'
  const limpo = cat
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  if (
    limpo.includes('bebid') ||
    limpo.includes('suco') ||
    limpo.includes('refrig') ||
    limpo.includes('agua') ||
    limpo.includes('cha') ||
    limpo.includes('cafe')
  ) {
    return 'Bebidas'
  }
  if (
    limpo.includes('doce') ||
    limpo.includes('chocolat') ||
    limpo.includes('sobremes') ||
    limpo.includes('biscoit') ||
    limpo.includes('bolach')
  ) {
    return 'Doces'
  }
  if (
    limpo.includes('descart') ||
    limpo.includes('copo') ||
    limpo.includes('guardanap') ||
    limpo.includes('papel') ||
    limpo.includes('sacola') ||
    limpo.includes('embalag')
  ) {
    return 'Descartável'
  }
  if (
    limpo.includes('mercado') ||
    limpo.includes('limpez') ||
    limpo.includes('alimento') ||
    limpo.includes('geral') ||
    limpo.includes('diversos')
  ) {
    return 'Mercado em Geral'
  }

  // Compara exato ignorando acentos
  for (const fixa of CATEGORIAS_COMPRAS_FIXAS) {
    const fixaLimpa = fixa
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    if (limpo === fixaLimpa) return fixa
  }

  return 'Mercado em Geral'
}

export interface ComprasCatalogoItem {
  id: string
  item: string
  categoria: string
  lojas_codigos: string[]
  unidade: string
  ativo: boolean
  ordem: number
  created?: string
  updated?: string
}

export type StatusPedidoSemanal = 'Aberto' | 'Enviado' | 'Concluído'
export type SituacaoItemPedido = 'Pendente' | 'Entregue' | 'Faltante'

export interface ComprasPedido {
  id: string
  loja_id: string
  competencia: string // 'AAAA-MM-DD' — sempre a segunda-feira da semana
  status: StatusPedidoSemanal
  criado_por_id?: string
  enviado_em?: string
  enviado_por_id?: string
  concluido_em?: string
  concluido_por_id?: string
  observacao?: string
  created?: string
  updated?: string
  expand?: {
    loja_id?: {
      id: string
      codigo: string
      nome: string
    }
    criado_por_id?: {
      id: string
      name: string
      email: string
    }
    enviado_por_id?: {
      id: string
      name: string
    }
    concluido_por_id?: {
      id: string
      name: string
    }
  }
}

export interface ComprasPedidoItem {
  id: string
  pedido_id: string
  catalogo_item_id: string
  quantidade_solicitada: number
  situacao: SituacaoItemPedido
  quantidade_entregue?: number
  data_entrega?: string
  observacao?: string
  local_compra?: string
  created?: string
  updated?: string
  expand?: {
    catalogo_item_id?: ComprasCatalogoItem
    pedido_id?: ComprasPedido
  }
}

export interface ComprasAuditoria {
  id: string
  usuario_id: string
  usuario_nome?: string
  acao: string
  entidade?: string
  registro_id?: string
  loja_id?: string
  competencia?: string
  detalhes?: string
  created?: string
}

// ==========================================
// UTILITÁRIOS DE DATA E COMPETÊNCIA
// ==========================================

export function obterSegundaFeiraDaSemana(data: Date = new Date()): string {
  const d = new Date(data.getFullYear(), data.getMonth(), data.getDate())
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dia}`
}

export function formatarPeriodoSemana(segundaFeiraISO: string): string {
  if (!segundaFeiraISO || !/^\d{4}-\d{2}-\d{2}$/.test(segundaFeiraISO.slice(0, 10))) {
    return segundaFeiraISO || ''
  }
  const [ano, mes, dia] = segundaFeiraISO.slice(0, 10).split('-').map(Number)
  const dInicio = new Date(ano, mes - 1, dia)
  const dFim = new Date(ano, mes - 1, dia + 6)

  const fInicio = `${String(dInicio.getDate()).padStart(2, '0')}/${String(dInicio.getMonth() + 1).padStart(2, '0')}/${dInicio.getFullYear()}`
  const fFim = `${String(dFim.getDate()).padStart(2, '0')}/${String(dFim.getMonth() + 1).padStart(2, '0')}/${dFim.getFullYear()}`

  return `Semana ${fInicio} a ${fFim}`
}

export function gerarOpcoesSemanas(qtdSemanas = 12): Array<{ valor: string; label: string }> {
  const opcoes: Array<{ valor: string; label: string }> = []
  const base = new Date()
  const segAtual = obterSegundaFeiraDaSemana(base)
  const [ano, mes, dia] = segAtual.split('-').map(Number)

  for (let i = 0; i < qtdSemanas; i++) {
    const d = new Date(ano, mes - 1, dia - i * 7)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const iso = `${y}-${m}-${dd}`
    opcoes.push({
      valor: iso,
      label: `${formatarPeriodoSemana(iso)}${i === 0 ? ' (Semana Atual)' : ''}`,
    })
  }

  return opcoes
}

export function normalizarCodigoLojaCompras(codigo?: string): string {
  if (!codigo) return ''
  const limpo = codigo.trim().toUpperCase()
  // Pseudo-loja Cozinha: 'Cozinha' => 'COZ' (não deve cair no caminho 'Loja NN')
  if (limpo.startsWith('COZ')) return 'COZ'
  const num = limpo.replace(/\D/g, '')
  if (num) {
    return `L${num.padStart(2, '0')}`
  }
  return limpo
}

export function ehLojaComprasPermitida(codigo?: string): boolean {
  const norm = normalizarCodigoLojaCompras(codigo)
  return LOJAS_COMPRAS_PERMITIDAS.includes(norm as LojaComprasCodigo)
}

export function normalizarChaveDedup(str: string): string {
  return (str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

// ==========================================
// AUDITORIA DO MÓDULO DE COMPRAS
// ==========================================

export async function registrarAuditoriaCompras(params: {
  acao: string
  entidade?: string
  registroId?: string
  lojaId?: string
  competencia?: string
  detalhes?: string
}): Promise<void> {
  try {
    const user = pb.authStore.record || pb.authStore.model
    const usuarioId = user?.id || ''
    if (!usuarioId) {
      console.warn('[compras_auditoria] Ignorando registro de auditoria sem usuario_id autenticado')
      return
    }

    const usuarioNome = (user as any)?.name || (user as any)?.email || 'Usuário'

    await pb.collection('compras_auditoria').create({
      usuario_id: usuarioId,
      usuario_nome: usuarioNome,
      acao: params.acao,
      entidade: params.entidade || 'compras',
      registro_id: params.registroId || '',
      loja_id: params.lojaId || null,
      competencia: params.competencia || '',
      detalhes: params.detalhes || '',
    })
  } catch (err) {
    console.warn('[compras_auditoria] Falha não impeditiva ao gravar auditoria:', err)
  }
}
