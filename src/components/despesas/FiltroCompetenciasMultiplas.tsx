import React from 'react'
import { Check, CheckSquare, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { MesDisponivelItem } from '@/services/despesas'

export interface FiltroCompetenciasMultiplasProps {
  mesesDisponiveis: MesDisponivelItem[]
  competenciasSelecionadas: string[]
  onToggleCompetencia: (chave: string) => void
  onSelecionarTodos: () => void
  onLimparTodos: () => void
}

/**
 * Filtro linear de seleção múltipla de meses a partir de Jan/2026.
 * Design sem balões/badges coloridos — texto linear limpo com estados selecionados discretos e marcadores claros.
 */
export const FiltroCompetenciasMultiplas: React.FC<FiltroCompetenciasMultiplasProps> = ({
  mesesDisponiveis,
  competenciasSelecionadas,
  onToggleCompetencia,
  onSelecionarTodos,
  onLimparTodos,
}) => {
  const total = mesesDisponiveis.length
  const selecionados = competenciasSelecionadas.length
  const todosSelecionados = total > 0 && selecionados === total
  const nenhumSelecionado = selecionados === 0

  return (
    <div className="bg-amber-500 text-black p-3 rounded-lg border border-amber-600 shadow-xs text-xs space-y-2">
      {/* Linha superior: Título descritivo + resumo em texto linear + botões Todos / Limpar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-600/40 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-black uppercase tracking-wide text-[11px]">
            Filtrar por Mês (Competência):
          </span>
          <span className="text-[11px] text-black font-semibold font-mono">
            {todosSelecionados
              ? `Todos os ${total} meses selecionados`
              : nenhumSelecionado
                ? 'Nenhum mês selecionado'
                : `${selecionados} de ${total} meses selecionados`}
          </span>
        </div>

        {/* Botões de Ação: "Todos" e "Limpar" */}
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            onClick={onSelecionarTodos}
            className="h-7 px-2.5 text-[11px] font-semibold text-black bg-amber-400 hover:bg-amber-300 border border-amber-600 shadow-xs"
            title="Marcar todos os meses disponíveis"
          >
            <CheckSquare className="w-3 h-3 mr-1 text-black" />
            Todos
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onLimparTodos}
            className="h-7 px-2.5 text-[11px] font-semibold text-black bg-amber-400 hover:bg-amber-300 border border-amber-600 shadow-xs"
            title="Desmarcar todos os meses"
          >
            <Square className="w-3 h-3 mr-1 text-black" />
            Limpar
          </Button>
        </div>
      </div>

      {/* Grade linear dos meses disponíveis a partir de Jan/2026 ordenados cronologicamente */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {mesesDisponiveis.map((m) => {
          const ativo = competenciasSelecionadas.includes(m.chave)
          return (
            <button
              key={m.chave}
              type="button"
              onClick={() => onToggleCompetencia(m.chave)}
              aria-pressed={ativo}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-mono transition-colors select-none ${
                ativo
                  ? 'border-black bg-black text-amber-300 font-bold shadow-xs'
                  : 'border-amber-600/60 bg-amber-400/70 text-black font-semibold hover:border-amber-700 hover:bg-amber-400'
              }`}
              title={`${m.label} (${m.chave}) — clique para ${ativo ? 'desmarcar' : 'marcar'}`}
            >
              <span
                className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-sm border ${
                  ativo
                    ? 'border-amber-300 bg-amber-400 text-black'
                    : 'border-amber-700 bg-amber-200/80'
                }`}
              >
                {ativo && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <span>{m.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
