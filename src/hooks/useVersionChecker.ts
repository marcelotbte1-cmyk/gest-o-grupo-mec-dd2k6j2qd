import { useEffect, useState, useCallback, useRef } from 'react'
import {
  consultarVersaoPublicada,
  isVersaoDiferente,
  recarregarAppCompleto,
  APP_RAW_VERSION,
} from '@/lib/version'

const INTERVALO_VERIFICACAO_MS = 5 * 60 * 1000 // 5 minutos

export interface UseVersionCheckerReturn {
  temNovaVersao: boolean
  versaoRemota: string | null
  versaoLocal: string
  verificarAgora: () => Promise<void>
  atualizarApp: () => void
}

export function useVersionChecker(): UseVersionCheckerReturn {
  const [temNovaVersao, setTemNovaVersao] = useState(false)
  const [versaoRemota, setVersaoRemota] = useState<string | null>(null)
  const checandoRef = useRef(false)

  const checar = useCallback(async () => {
    if (checandoRef.current) return
    checandoRef.current = true
    try {
      const serverInfo = await consultarVersaoPublicada()
      if (serverInfo && serverInfo.version) {
        setVersaoRemota(serverInfo.version)
        const diferente = isVersaoDiferente(serverInfo.version, APP_RAW_VERSION)
        setTemNovaVersao(diferente)
      } else {
        // Se não conseguiu obter versão, não altera o estado atual
      }
    } finally {
      checandoRef.current = false
    }
  }, [])

  useEffect(() => {
    // 1. Ao abrir o app
    checar()

    // 2. A cada 5 minutos em background
    const intervalId = window.setInterval(() => {
      checar()
    }, INTERVALO_VERIFICACAO_MS)

    // Opcional: checar também quando a janela volta a ficar visível/focada
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checar()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [checar])

  const atualizarApp = useCallback(() => {
    recarregarAppCompleto()
  }, [])

  return {
    temNovaVersao,
    versaoRemota,
    versaoLocal: APP_RAW_VERSION,
    verificarAgora: checar,
    atualizarApp,
  }
}
