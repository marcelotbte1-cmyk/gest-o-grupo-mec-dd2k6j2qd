import { capitalizarTitulo } from '@/lib/capitalizacao'

export function normalizarChave(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

// Nome de pessoa normalizado para casamento (acentos, pontuação, espaços e caixa fora)
export function normalizarNome(s: string): string {
  return normalizarChave(s)
}

// Retaguarda é o nome usado no cadastro de colaboradores; 'Escritório' (e
// variantes) gravado por imports antigos é tratado como Retaguarda na leitura.
const CHAVES_RETAGUARDA = new Set(['escritorio', 'esc', 'retaguarda', 'ret', 'matriz'])
export const RÓTULO_RETAGUARDA = 'Retaguarda'

export function éLojaRetaguarda(s: string): boolean {
  return CHAVES_RETAGUARDA.has(normalizarChave(s))
}

// Chave de filtro/agrupamento: normaliza e unifica Escritório → Retaguarda
export function chaveLojaExibida(s: string): string {
  const n = normalizarChave(s)
  return CHAVES_RETAGUARDA.has(n) ? 'retaguarda' : n
}

export interface LojaOpcao {
  id: string
  codigo: string
  nome: string
}

const PREFIXO_LOJA_RE = /^l(\d{1,2})$/
export const SEM_LOJA = 'Sem loja definida'

export function rótuloLoja(opcao: LojaOpcao | undefined, cru: string): string {
  if (opcao && opcao.nome) {
    return opcao.codigo === opcao.nome ? opcao.codigo : `${opcao.codigo} — ${opcao.nome}`
  }
  const t = (cru || '').trim()
  if (!t) return SEM_LOJA
  const n = normalizarChave(t)
  const m = PREFIXO_LOJA_RE.exec(n)
  if (m) return `Loja ${m[1].padStart(2, '0')}`
  if (/^(escritorio|esc|retaguarda|ret|matriz)/.test(n)) return RÓTULO_RETAGUARDA
  return capitalizarTitulo(t)
}

export function mesAtual(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function competênciaDe(mesPagto: string): string {
  const [a, m] = mesPagto.split('-')
  return `${a}-${m}`
}

export function últimoDiaDoMês(mesPagto: string): string {
  const [a, m] = mesPagto.split('-').map(Number)
  return `${a}-${String(m).padStart(2, '0')}-${new Date(a, m, 0).getDate()}`
}
