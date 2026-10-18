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
    <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs text-xs space-y-2">
      {/* Linha superior: Título descritivo + resumo em texto linear + botões Todos / Limpar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
            Filtrar por Mês (Competência):
          </span>
          <span className="text-[11px] text-slate-500 font-mono">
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
            variant="outline"
            size="sm"
            onClick={onSelecionarTodos}
            className="h-7 px-2.5 text-[11px] font-semibold text-slate-700 hover:text-slate-900 border-slate-300 hover:bg-slate-50"
            title="Marcar todos os meses disponíveis"
          >
            <CheckSquare className="w-3 h-3 mr-1 text-slate-600" />
            Todos
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onLimparTodos}
            className="h-7 px-2.5 text-[11px] font-semibold text-slate-600 hover:text-rose-700 border-slate-300 hover:bg-rose-50/50"
            title="Desmarcar todos os meses"
          >
            <Square className="w-3 h-3 mr-1 text-slate-500" />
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
                  ? 'border-amber-600 bg-amber-50 text-amber-950 font-bold'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900'
              }`}
              title={`${m.label} (${m.chave}) — clique para ${ativo ? 'desmarcar' : 'marcar'}`}
            >
              <span
                className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-sm border ${
                  ativo ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-300 bg-white'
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
