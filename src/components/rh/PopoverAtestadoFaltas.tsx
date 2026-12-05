import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Stethoscope, UserX, Plus, Trash2 } from 'lucide-react'

// Item de atestado/falta gravado no campo itens JSON do resumo contábil
export interface ItemAtestadoFalta {
  id: string
  tipo: 'Atestado' | 'Falta'
  data: string // 'YYYY-MM-DD'
  dias: number
  observacao?: string
}

interface Props {
  itens: ItemAtestadoFalta[]
  disabled?: boolean
  onChange: (itens: ItemAtestadoFalta[]) => void
}

// Monta o resumo curto exibido na célula: '1 atest. • 1 dia'
export function resumoAtestadoFaltas(itens: ItemAtestadoFalta[]): string {
  const atest = itens.filter((i) => i.tipo === 'Atestado')
  const faltas = itens.filter((i) => i.tipo === 'Falta')
  const diasAtest = atest.reduce((s, i) => s + (Number(i.dias) || 0), 0)
  const diasFaltas = faltas.reduce((s, i) => s + (Number(i.dias) || 0), 0)
  const partes: string[] = []
  if (atest.length > 0)
    partes.push(
      `${atest.length} atest.${atest.length > 1 ? 's' : ''} • ${diasAtest} dia${diasAtest === 1 ? '' : 's'}`,
    )
  if (faltas.length > 0)
    partes.push(
      `${faltas.length} falta${faltas.length > 1 ? 's' : ''} • ${diasFaltas} dia${diasFaltas === 1 ? '' : 's'}`,
    )
  return partes.length > 0 ? partes.join('  ') : '—'
}

export const PopoverAtestadoFaltas: React.FC<Props> = ({ itens, disabled, onChange }) => {
  const [aberto, setAberto] = useState(false)
  const [novoTipo, setNovoTipo] = useState<'Atestado' | 'Falta'>('Atestado')
  const [novaData, setNovaData] = useState('')
  const [novosDias, setNovosDias] = useState(1)

  const adicionar = () => {
    const item: ItemAtestadoFalta = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tipo: novoTipo,
      data: novaData || new Date().toISOString().slice(0, 10),
      dias: Math.max(1, Number(novosDias) || 1),
    }
    onChange([...itens, item])
    setNovaData('')
    setNovosDias(1)
  }

  const atualizar = (id: string, campo: keyof ItemAtestadoFalta, valor: unknown) => {
    onChange(itens.map((i) => (i.id === id ? { ...i, [campo]: valor } : i)))
  }

  const remover = (id: string) => {
    onChange(itens.filter((i) => i.id !== id))
  }

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label="Editar atestados e faltas"
          className="h-6 w-full max-w-[110px] text-[11px] text-center font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-slate-400 disabled:opacity-50 truncate px-1"
        >
          {resumoAtestadoFaltas(itens)}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-3" align="start">
        <p className="text-[11px] font-bold text-slate-800 mb-2">Atestados e Faltas</p>

        {itens.length === 0 && (
          <p className="text-[11px] text-slate-500 mb-2">Nenhum atestado ou falta lançado.</p>
        )}

        <div className="space-y-1.5 max-h-[180px] overflow-y-auto mb-2">
          {itens.map((it) => (
            <div key={it.id} className="flex items-center gap-1">
              <select
                aria-label="Tipo"
                value={it.tipo}
                onChange={(e) => atualizar(it.id, 'tipo', e.target.value as 'Atestado' | 'Falta')}
                className="h-6 text-[11px] border border-slate-300 rounded px-1 bg-white text-slate-800"
              >
                <option value="Atestado">Atestado</option>
                <option value="Falta">Falta</option>
              </select>
              <Input
                type="date"
                aria-label="Data"
                value={it.data}
                onChange={(e) => atualizar(it.id, 'data', e.target.value)}
                className="h-6 text-[10px] p-0.5 flex-1"
              />
              <Input
                type="number"
                min={1}
                step="1"
                aria-label="Quantidade de dias"
                value={it.dias}
                onChange={(e) =>
                  atualizar(it.id, 'dias', Math.max(1, parseInt(e.target.value, 10) || 1))
                }
                className="h-6 w-[46px] text-[11px] font-mono text-center p-0.5"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Remover item"
                onClick={() => remover(it.id)}
                className="h-6 w-6 p-0 text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="w-3 h-3" />
              </Button>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-200 pt-2 flex items-center gap-1">
          <select
            aria-label="Novo tipo"
            value={novoTipo}
            onChange={(e) => setNovoTipo(e.target.value as 'Atestado' | 'Falta')}
            className="h-6 text-[11px] border border-slate-300 rounded px-1 bg-white text-slate-800"
          >
            <option value="Atestado">
              <Stethoscope className="inline w-3 h-3 mr-0.5" />
              Atestado
            </option>
            <option value="Falta">
              <UserX className="inline w-3 h-3 mr-0.5" />
              Falta
            </option>
          </select>
          <Input
            type="date"
            aria-label="Nova data"
            value={novaData}
            onChange={(e) => setNovaData(e.target.value)}
            className="h-6 text-[10px] p-0.5 flex-1"
          />
          <Input
            type="number"
            min={1}
            step="1"
            aria-label="Novos dias"
            value={novosDias}
            onChange={(e) => setNovosDias(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="h-6 w-[46px] text-[11px] font-mono text-center p-0.5"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={adicionar}
            className="h-6 px-1.5 text-[11px] flex items-center gap-0.5 border-slate-300"
          >
            <Plus className="w-3 h-3" />
            <span>Adicionar</span>
          </Button>
        </div>
        <p className="text-[10px] text-slate-400 mt-1.5">
          Salve o rascunho para gravar os itens no resumo.
        </p>
      </PopoverContent>
    </Popover>
  )
}
