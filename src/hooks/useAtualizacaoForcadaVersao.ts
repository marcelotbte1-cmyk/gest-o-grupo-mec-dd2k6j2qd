import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import {
  APP_RAW_VERSION,
  consultarVersaoPublicada,
  isVersaoDiferente,
  recarregarAppCompleto,
} from '@/lib/version'

/**
 * Atualização forçada manual de versão (complemento do BannerNovaVersao).
 * Fluxo do botão "Atualizar versão" no Header:
 * 1) Limpa caches locais (Cache Storage) e desregistra service workers;
 * 2) Busca /version.json com cache no-store;
 * 3) Se a versão remota for diferente da do bundle, recarrega a página (location.reload());
 * 4) Se for igual, mostra toast "Você já está na versão mais recente".
 */
export function useAtualizacaoForcadaVersao() {
  const [atualizando, setAtualizando] = useState(false)

  const limparCachesEServiceWorkers = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistrations) {
        const registros = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registros.map((r) => r.unregister().catch(() => undefined)))
      }
    } catch {
      // Sem service worker ou API indisponível — segue o fluxo
    }
    try {
      if (typeof window !== 'undefined' && window.caches?.keys) {
        const chaves = await window.caches.keys()
        await Promise.all(chaves.map((c) => window.caches.delete(c).catch(() => undefined)))
      }
    } catch {
      // Cache Storage indisponível — segue o fluxo
    }
  }, [])

  const atualizarVersaoForcada = useCallback(async () => {
    if (atualizando) return
    setAtualizando(true)
    try {
      await limparCachesEServiceWorkers()
      const info = await consultarVersaoPublicada()
      if (info && isVersaoDiferente(info.version, APP_RAW_VERSION)) {
        recarregarAppCompleto()
        return
      }
      toast('Você já está na versão mais recente')
    } catch {
      toast('Não foi possível verificar a versão. Tente novamente.')
    } finally {
      setAtualizando(false)
    }
  }, [atualizando, limparCachesEServiceWorkers])

  return { atualizando, atualizarVersaoForcada }
}
