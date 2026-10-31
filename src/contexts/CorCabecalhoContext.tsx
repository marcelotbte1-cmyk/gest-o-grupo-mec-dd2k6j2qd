import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import {
  type OpcaoCorCabecalho,
  CORES_TRADICIONAIS_CABECALHO,
  obterCorCabecalhoSalva,
  salvarCorCabecalhoLocal,
  obterOpcaoCorPorId,
  aplicarCorCabecalhoNoDocumento,
} from '@/services/corCabecalhoService'

interface CorCabecalhoContextType {
  corAtivaId: string | null
  corAtiva: OpcaoCorCabecalho | null
  coresDisponiveis: OpcaoCorCabecalho[]
  definirCor: (corId: string | null) => void
  restaurarPadrao: () => void
}

const CorCabecalhoContext = createContext<CorCabecalhoContextType | undefined>(undefined)

export const CorCabecalhoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [corAtivaId, setCorAtivaId] = useState<string | null>(() => {
    const salva = obterCorCabecalhoSalva()
    aplicarCorCabecalhoNoDocumento(salva)
    return salva
  })

  // Sincroniza e garante aplicação ao carregar
  useEffect(() => {
    const salva = obterCorCabecalhoSalva()
    aplicarCorCabecalhoNoDocumento(salva)
    setCorAtivaId(salva)
  }, [])

  const definirCor = useCallback((corId: string | null) => {
    setCorAtivaId(corId)
    salvarCorCabecalhoLocal(corId)
    aplicarCorCabecalhoNoDocumento(corId)
  }, [])

  const restaurarPadrao = useCallback(() => {
    definirCor(null)
  }, [definirCor])

  const corAtiva = obterOpcaoCorPorId(corAtivaId)

  return (
    <CorCabecalhoContext.Provider
      value={{
        corAtivaId,
        corAtiva,
        coresDisponiveis: CORES_TRADICIONAIS_CABECALHO,
        definirCor,
        restaurarPadrao,
      }}
    >
      {children}
    </CorCabecalhoContext.Provider>
  )
}

export const useCorCabecalho = () => {
  const ctx = useContext(CorCabecalhoContext)
  if (!ctx) {
    throw new Error('useCorCabecalho deve ser usado dentro de um CorCabecalhoProvider')
  }
  return ctx
}
