import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import {
  type AparenciaConfig,
  CORES_PADRAO,
  obterConfiguracaoAparencia,
  obterTemaLocal,
  salvarConfiguracaoAparencia,
  restaurarTemaPadrao as restaurarTemaPadraoService,
  aplicarTemaNoDocumento,
} from '@/services/aparencia'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'

interface AparenciaContextType {
  config: AparenciaConfig
  coresPreview: AparenciaConfig
  isLoading: boolean
  isSaving: boolean
  hasChanges: boolean
  atualizarCorPreview: (campo: keyof AparenciaConfig, valor: string) => void
  descartarPreview: () => void
  salvar: () => Promise<void>
  restaurarPadrao: () => Promise<void>
  recarregar: () => Promise<void>
}

const AparenciaContext = createContext<AparenciaContextType | undefined>(undefined)

export const AparenciaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth()

  // Iniciar já com cache local para evitar flicker na tela
  const [config, setConfig] = useState<AparenciaConfig>(() => {
    const cached = obterTemaLocal()
    const inicial = cached || { ...CORES_PADRAO }
    aplicarTemaNoDocumento(inicial)
    return inicial
  })

  const [coresPreview, setCoresPreview] = useState<AparenciaConfig>(config)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [isSaving, setIsSaving] = useState<boolean>(false)

  const recarregar = useCallback(async () => {
    try {
      const remota = await obterConfiguracaoAparencia()
      setConfig(remota)
      setCoresPreview(remota)
      aplicarTemaNoDocumento(remota)
    } catch (err) {
      console.warn('Erro ao carregar configurações de aparência:', err)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    recarregar()

    // Inscrição em tempo real para sincronizar mudanças de tema entre todos os usuários conectados
    let unsub: (() => void) | undefined
    try {
      pb.collection('configuracoes_aparencia')
        .subscribe('*', (e) => {
          if (e.action === 'update' || e.action === 'create') {
            const novo = e.record as unknown as AparenciaConfig
            if (novo.chave === 'tema_padrao') {
              setConfig(novo)
              setCoresPreview(novo)
              aplicarTemaNoDocumento(novo)
            }
          }
        })
        .then((u) => {
          unsub = u
        })
        .catch(() => {})
    } catch {
      /* intentionally ignored */
    }

    return () => {
      if (unsub) unsub()
    }
  }, [recarregar])

  const atualizarCorPreview = useCallback((campo: keyof AparenciaConfig, valor: string) => {
    setCoresPreview((prev) => {
      const next = { ...prev, [campo]: valor }
      // Aplica imediatamente ao documento para dar feedback em tempo real no app todo
      aplicarTemaNoDocumento(next)
      return next
    })
  }, [])

  const descartarPreview = useCallback(() => {
    setCoresPreview(config)
    aplicarTemaNoDocumento(config)
  }, [config])

  const salvar = useCallback(async () => {
    try {
      setIsSaving(true)
      const salvo = await salvarConfiguracaoAparencia(
        {
          cor_fundo: coresPreview.cor_fundo,
          cor_primaria: coresPreview.cor_primaria,
          cor_sidebar_fundo: coresPreview.cor_sidebar_fundo,
          cor_sidebar_texto: coresPreview.cor_sidebar_texto,
          cor_erro: coresPreview.cor_erro,
        },
        user ? { id: user.id, name: user.name, email: user.email } : undefined,
      )
      setConfig(salvo)
      setCoresPreview(salvo)
      aplicarTemaNoDocumento(salvo)
    } finally {
      setIsSaving(false)
    }
  }, [coresPreview, user])

  const restaurarPadrao = useCallback(async () => {
    try {
      setIsSaving(true)
      const restaurado = await restaurarTemaPadraoService(
        user ? { id: user.id, name: user.name, email: user.email } : undefined,
      )
      setConfig(restaurado)
      setCoresPreview(restaurado)
      aplicarTemaNoDocumento(restaurado)
    } finally {
      setIsSaving(false)
    }
  }, [user])

  const hasChanges =
    coresPreview.cor_fundo !== config.cor_fundo ||
    coresPreview.cor_primaria !== config.cor_primaria ||
    coresPreview.cor_sidebar_fundo !== config.cor_sidebar_fundo ||
    coresPreview.cor_sidebar_texto !== config.cor_sidebar_texto ||
    coresPreview.cor_erro !== config.cor_erro

  return (
    <AparenciaContext.Provider
      value={{
        config,
        coresPreview,
        isLoading,
        isSaving,
        hasChanges,
        atualizarCorPreview,
        descartarPreview,
        salvar,
        restaurarPadrao,
        recarregar,
      }}
    >
      {children}
    </AparenciaContext.Provider>
  )
}

export const useAparencia = () => {
  const ctx = useContext(AparenciaContext)
  if (!ctx) {
    throw new Error('useAparencia deve ser usado dentro de um AparenciaProvider')
  }
  return ctx
}
