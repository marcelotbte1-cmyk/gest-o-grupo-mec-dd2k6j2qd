import React from 'react'

export type DirecaoOrdenacao = 'asc' | 'desc'

export interface EstadoOrdenacao<T extends string = string> {
  campo: T
  direcao: DirecaoOrdenacao
}

/**
 * Alterna a direção da ordenação:
 * - Se clicar no mesmo campo, inverte 'asc' <-> 'desc'
 * - Se clicar em outro campo, adota a direção padrão recomendada (geralmente 'asc' para texto, 'desc' para data/valor)
 */
export function alternarOrdenacao<T extends string = string>(
  atual: EstadoOrdenacao<T> | null | undefined,
  novoCampo: T,
  padraoInicial: DirecaoOrdenacao = 'asc',
): EstadoOrdenacao<T> {
  if (atual && atual.campo === novoCampo) {
    return {
      campo: novoCampo,
      direcao: atual.direcao === 'asc' ? 'desc' : 'asc',
    }
  }
  return {
    campo: novoCampo,
    direcao: padraoInicial,
  }
}

/**
 * Função utilitária pura para ordenar listas em memória sem alterar o array original
 */
export function ordenarLista<Item, Campo extends string = string>(
  lista: Item[],
  ordenacao: EstadoOrdenacao<Campo> | null | undefined,
  obterValor: (item: Item, campo: Campo) => string | number | Date | boolean | null | undefined,
): Item[] {
  if (!ordenacao || !ordenacao.campo || !Array.isArray(lista)) {
    return lista
  }

  const { campo, direcao } = ordenacao
  const multiplicador = direcao === 'asc' ? 1 : -1

  return [...lista].sort((a, b) => {
    const valA = obterValor(a, campo)
    const valB = obterValor(b, campo)

    if (valA === valB) return 0
    if (valA === null || valA === undefined || valA === '') return 1
    if (valB === null || valB === undefined || valB === '') return -1

    if (typeof valA === 'number' && typeof valB === 'number') {
      return (valA - valB) * multiplicador
    }

    if (valA instanceof Date && valB instanceof Date) {
      return (valA.getTime() - valB.getTime()) * multiplicador
    }

    const strA = String(valA).trim()
    const strB = String(valB).trim()

    // Se ambos forem números em string (ex: '10' vs '2')
    const numA = Number(strA.replace(',', '.'))
    const numB = Number(strB.replace(',', '.'))
    if (!isNaN(numA) && !isNaN(numB) && !strA.includes('/') && !strA.includes('-')) {
      return (numA - numB) * multiplicador
    }

    return strA.localeCompare(strB, 'pt-BR', { numeric: true, sensitivity: 'base' }) * multiplicador
  })
}

export interface CabecalhoOrdenavelProps<T extends string = string> {
  campo: T
  label: string
  ordenacao: EstadoOrdenacao<T> | null | undefined
  onOrdenar: (campo: T) => void
  alinhamento?: 'left' | 'center' | 'right'
  className?: string
  title?: string
}

/**
 * Componente reutilizável de cabeçalho de tabela ordenável (TH)
 * Segue o padrão linear com seta discreta e clique alternando asc/desc
 */
export function CabecalhoOrdenavel<T extends string = string>({
  campo,
  label,
  ordenacao,
  onOrdenar,
  alinhamento = 'left',
  className = '',
  title,
}: CabecalhoOrdenavelProps<T>) {
  const ativo = ordenacao?.campo === campo
  const direcao = ativo ? ordenacao!.direcao : null

  const justifyClass =
    alinhamento === 'right'
      ? 'justify-end text-right'
      : alinhamento === 'center'
        ? 'justify-center text-center'
        : 'justify-start text-left'

  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onOrdenar(campo)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-foreground transition-colors cursor-pointer select-none ${justifyClass}`}
        title={title || `Clique para ordenar por ${label} (alterna crescente/descendente)`}
      >
        <span>{label}</span>
        <span
          className={`text-[9px] font-normal not-italic ${
            ativo ? 'text-primary font-bold' : 'text-muted-foreground/60'
          }`}
          aria-hidden="true"
        >
          {ativo ? (direcao === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </button>
    </th>
  )
}

export default CabecalhoOrdenavel
