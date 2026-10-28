import React from 'react'
import { useVersionChecker } from '@/hooks/useVersionChecker'
import { RefreshCw } from 'lucide-react'

export interface BannerNovaVersaoProps {
  className?: string
}

/**
 * Banner de aviso de nova versão disponível.
 * Regras estritas do projeto:
 * - Fixo no topo da aplicação
 * - Texto linear sem badge / balão colorido: "Nova versão disponível — clique aqui para atualizar"
 * - Ao clicar, executa recarga completa da aplicação (bypass de cache)
 * - Não é exibido se a versão do build for igual à que está rodando
 */
export const BannerNovaVersao: React.FC<BannerNovaVersaoProps> = ({ className = '' }) => {
  const { temNovaVersao, atualizarApp } = useVersionChecker()

  if (!temNovaVersao) {
    return null
  }

  return (
    <aside
      role="alert"
      aria-live="polite"
      onClick={atualizarApp}
      className={`w-full bg-amber-600 hover:bg-amber-700 text-white cursor-pointer transition-colors shadow-sm select-none z-50 ${className}`}
    >
      <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-center gap-2 text-center text-xs sm:text-sm font-medium">
        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 opacity-90" />
        <span className="underline-offset-2 hover:underline">
          Nova versão disponível — clique aqui para atualizar
        </span>
      </div>
    </aside>
  )
}

export default BannerNovaVersao
