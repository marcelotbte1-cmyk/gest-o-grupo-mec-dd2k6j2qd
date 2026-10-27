import React, { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary capturou um erro não tratado:', error, errorInfo)
  }

  private handleRecarregarPagina = () => {
    // Quando ocorre erro de DOM (ex: removeChild / NotFoundError provocado por tradutores automáticos
    // ou extensão reescrevendo nós), a árvore interna do React fica corrompida.
    // Um simples re-render (setState) falha repetidamente; um full reload é obrigatório.
    try {
      window.location.reload()
    } catch {
      window.location.replace(window.location.href)
    }
  }
  public render() {
    if (this.state.hasError) {
      const mensagemErro = this.state.error?.message || 'Erro inesperado durante a renderização.'
      const isDomCorruption = /removeChild|insertBefore|appendChild|not found|Node/i.test(
        mensagemErro,
      )

      return (
        <div
          className="min-h-screen bg-slate-50 flex items-center justify-center p-4 notranslate"
          translate="no"
        >
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-base font-bold text-slate-900">
                Ocorreu um erro ao carregar esta tela
              </h2>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              O sistema encontrou uma falha de renderização no cliente.
              {isDomCorruption
                ? ' Se o navegador traduziu a página automaticamente, desative a tradução para evitar conflitos com o sistema.'
                : ' Você pode recarregar a página ou retornar para o início.'}
            </p>

            <div className="bg-slate-100 rounded-lg p-3 border border-slate-200 text-xs font-mono text-slate-800 break-words whitespace-pre-wrap max-h-48 overflow-y-auto">
              {mensagemErro}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button
                type="button"
                onClick={this.handleRecarregarPagina}
                className="gap-2 text-xs bg-amber-600 hover:bg-amber-700 text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Recarregar página
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  window.location.href = '/'
                }}
                className="text-xs"
              >
                Ir para o início
              </Button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
