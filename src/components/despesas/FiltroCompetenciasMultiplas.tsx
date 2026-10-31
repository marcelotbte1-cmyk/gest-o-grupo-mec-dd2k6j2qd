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
    <div
      className="p-3 rounded-lg border shadow-xs text-xs space-y-2 transition-colors"
      style={{
        backgroundColor: 'var(--cor-cabecalho-fundo, #f59e0b)',
        borderColor: 'var(--cor-cabecalho-borda, #d97706)',
        color: 'var(--cor-cabecalho-texto, #000000)',
      }}
    >
      {/* Linha superior: Título descritivo + resumo em texto linear + botões Todos / Limpar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"
        style={{ borderColor: 'rgba(0, 0, 0, 0.18)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="font-bold uppercase tracking-wide text-[11px]"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
          >
            Filtrar por Mês (Competência):
          </span>
          <span
            className="text-[11px] font-semibold font-mono"
            style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
          >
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
            className="h-7 px-2.5 text-[11px] font-semibold border shadow-xs"
            style={{
              backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
              borderColor: 'var(--cor-cabecalho-borda, #d97706)',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
            title="Marcar todos os meses disponíveis"
          >
            <CheckSquare
              className="w-3 h-3 mr-1"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            />
            Todos
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onLimparTodos}
            className="h-7 px-2.5 text-[11px] font-semibold border shadow-xs"
            style={{
              backgroundColor: 'var(--cor-cabecalho-destaque, #fbbf24)',
              borderColor: 'var(--cor-cabecalho-borda, #d97706)',
              color: 'var(--cor-cabecalho-texto, #000000)',
            }}
            title="Desmarcar todos os meses"
          >
            <Square
              className="w-3 h-3 mr-1"
              style={{ color: 'var(--cor-cabecalho-texto, #000000)' }}
            />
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-mono transition-colors select-none font-semibold shadow-xs"
              style={{
                backgroundColor: ativo ? '#0f172a' : 'var(--cor-cabecalho-destaque, #fbbf24)',
                borderColor: 'var(--cor-cabecalho-borda, #d97706)',
                color: ativo ? '#ffffff' : 'var(--cor-cabecalho-texto, #000000)',
              }}
              title={`${m.label} (${m.chave}) — clique para ${ativo ? 'desmarcar' : 'marcar'}`}
            >
              <span
                className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-sm border"
                style={{
                  backgroundColor: ativo ? '#22c55e' : 'rgba(0,0,0,0.2)',
                  borderColor: 'transparent',
                  color: '#ffffff',
                }}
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
