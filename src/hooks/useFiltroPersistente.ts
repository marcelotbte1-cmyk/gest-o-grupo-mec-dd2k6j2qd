import { useState, useEffect, useCallback, Dispatch, SetStateAction } from 'react'

const STORAGE_PREFIX = 'filtro_mec_'

/**
 * Hook para persistir e restaurar automaticamente valores de filtros por tela + nome do filtro.
 * Salva no localStorage sob a chave `${STORAGE_PREFIX}${tela}_${nomeFiltro}`.
 * Em caso de erro de parse ou ausência de dado, retorna valorPadrao de forma segura.
 */
export function useFiltroPersistente<T>(
  tela: string,
  nomeFiltro: string,
  valorPadrao: T,
  validador?: (valor: T) => boolean,
): [T, Dispatch<SetStateAction<T>>, () => void] {
  const storageKey = `${STORAGE_PREFIX}${tela}_${nomeFiltro}`

  const [estado, setEstado] = useState<T>(() => {
    if (typeof window === 'undefined') return valorPadrao
    try {
      const item = localStorage.getItem(storageKey)
      if (item === null) return valorPadrao

      let parsed: any
      try {
        parsed = JSON.parse(item)
      } catch {
        // Se foi salvo como string crua
        parsed = item
      }

      if (validador && !validador(parsed)) {
        return valorPadrao
      }

      return parsed as T
    } catch {
      return valorPadrao
    }
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (estado === undefined) {
        localStorage.removeItem(storageKey)
      } else {
        localStorage.setItem(storageKey, JSON.stringify(estado))
      }
    } catch {
      // Ignora falhas de localStorage (ex: quota excedida / navegação anônima)
    }
  }, [storageKey, estado])

  const resetar = useCallback(() => {
    setEstado(valorPadrao)
    try {
      localStorage.removeItem(storageKey)
    } catch {
      // no-op
    }
  }, [storageKey, valorPadrao])

  return [estado, setEstado, resetar]
}

export default useFiltroPersistente
