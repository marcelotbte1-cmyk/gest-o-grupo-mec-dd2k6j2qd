import pb from '@/lib/pocketbase/client'

// Lojas destino do módulo Limpeza e Descartável Mensal. A pseudo-loja COZ (Cozinha)
// também lança pedidos neste módulo (o que era dela está na coluna L11 da planilha).
export const LOJAS_LIMPEZA: string[] = [
  'L01',
  'L02',
  'L03',
  'L04',
  'L05',
  'L06',
  'L07',
  'L08',
  'L09',
  'L10',
  'L11',
  'COZ',
]

export type CategoriaLimpeza = 'Limpeza' | 'Descartável'
export const CATEGORIAS_LIMPEZA: CategoriaLimpeza[] = ['Limpeza', 'Descartável']

// Normaliza "L1", "l 06", "L11" para o padrão L01..L11; pseudo-loja 'Cozinha' => 'COZ'.
// Devolve '' quando inválido.
export function normalizarCodigoLojaLimpeza(bruto: string): string {
  const limpo = String(bruto || '')
    .trim()
    .toUpperCase()
  // Pseudo-loja Cozinha: 'Cozinha' => 'COZ' (não deve cair no caminho de dígitos)
  if (limpo.startsWith('COZ')) return 'COZ'
  const apenasDigitos = limpo.replace(/[^0-9]/g, '')
  if (!apenasDigitos) return ''
  const n = parseInt(apenasDigitos, 10)
  if (!Number.isFinite(n) || n < 1 || n > 99) return ''
  return `L${String(n).padStart(2, '0')}`
}

// Chave de dedup de nomes: minúsculo, sem acentos, só letras/números/espaço único.
export function normalizarChaveItem(nome: string): string {
  return String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export interface UsuarioAuditoria {
  usuario_id: string
  usuario_nome: string
}

// Auditoria do módulo (coleção limpeza_auditoria — usuario_id é OBRIGATÓRIO).
export async function registrarAuditoriaLimpeza(reg: {
  usuario_id: string
  usuario_nome: string
  acao: string
  entidade?: string
  registro_id?: string
  loja_id?: string
  competencia?: string
  detalhes?: string
}): Promise<void> {
  if (!reg.usuario_id) {
    console.warn('Auditoria limpeza ignorada: usuario_id ausente', reg.acao)
    return
  }
  try {
    await pb.collection('limpeza_auditoria').create({
      usuario_id: reg.usuario_id,
      usuario_nome: reg.usuario_nome || '',
      acao: reg.acao,
      entidade: reg.entidade || '',
      registro_id: reg.registro_id || '',
      loja_id: reg.loja_id || '',
      competencia: reg.competencia || '',
      detalhes: reg.detalhes || '',
    })
  } catch (err) {
    // Auditoria nunca bloqueia a operação principal, mas registra no console.
    console.error('Erro ao registrar auditoria de limpeza:', err)
  }
}

export function competenciaMensalAtual(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function navegarCompetenciaMensal(competencia: string, direcao: number): string {
  const [ano, mes] = competencia.split('-').map(Number)
  const d = new Date(ano || new Date().getFullYear(), (mes || 1) - 1 + direcao, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const MESES = [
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

export function rotuloCompetenciaMensal(competencia: string): string {
  const [ano, mes] = competencia.split('-').map(Number)
  if (!ano || !mes) return competencia
  return `${MESES[mes - 1]}/${ano}`
}
