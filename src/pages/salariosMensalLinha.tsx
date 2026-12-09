// Linha da grade de Salários Mensais (uma por colaborador/mês).
// Componente extraído de SalariosMensal.tsx, com a lógica de salvamento
// exposta em funções puras para teste sem render.
// Colunas na ordem do cabeçalho da página: seleção, colaborador, loja atuante,
// líquido, por fora, comissões, vales, 13º, VT, cred pingo, alimentação,
// combustível, pagamento, status, despesa, rateio retaguarda e ações.
import React from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TableCell, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { formatarMoeda } from '@/lib/formatters'
import { calcularDespesa, calcularPagamento, round2 } from '@/services/salariosImportParser'
import type { SalarioMensalItem, StatusPagamentoExibicao, RubricaSalarios } from '@/types/salarios'
import { chaveLojaExibida, type LojaOpcao } from './salariosMensalUtil'
import { Input } from '@/components/ui/input'
import { Pencil, X } from 'lucide-react'

const STATUS_ORDEM: StatusPagamentoExibicao[] = ['Pendente', 'Agendado', 'Pago']
const CORES_STATUS: Record<StatusPagamentoExibicao, string> = {
  Pendente: 'text-slate-500',
  Agendado: 'text-amber-600',
  Pago: 'text-emerald-700',
}

export function rubricaLabel(r: RubricaSalarios): string {
  const mapa: Record<RubricaSalarios, string> = {
    Salários: 'Salários',
    'Vale Transporte': 'Vale Transporte',
    Alimentação: 'Alimentação',
    'Aux Combustível': 'Aux Combustível',
    '13º Salário': '13º Salário',
  }
  return mapa[r] || r
}

// ===== lógica de salvamento da linha (pura, testável) =====

// Texto digitado ('1.234,56') → número; invazio/vazio = 0.
export function númeroDoTexto(s: string): number {
  const n = parseFloat(
    String(s || '')
      .replace(/\./g, '')
      .replace(',', '.'),
  )
  return Number.isFinite(n) ? n : 0
}

// Payload de atualização ao salvar o PAGAMENTO digitado manualmente.
export function payloadPagamentoManual(
  item: SalarioMensalItem,
  novoPagamento: number,
): Record<string, unknown> {
  return { pagamento: round2(novoPagamento) }
}

// Payload de atualização ao RECALCULAR o pagamento a partir das rubricas.
export function payloadRecalcular(item: SalarioMensalItem): Record<string, unknown> {
  return { pagamento: calcularPagamento(item) }
}

export function LinhaSalario({
  item,
  lojasRateio,
  lojas,
  marcado,
  onAlternarSeleção,
  onAtestar,
  onMudarLojaAtuante,
  onSalvarPagamento,
  onRecalcular,
  onMudarStatus,
  onMudarRateio,
  onExcluir,
}: {
  item: SalarioMensalItem
  lojasRateio: string[]
  lojas: LojaOpcao[]
  marcado: boolean
  onAlternarSeleção: (id: string, marcado: boolean) => void
  onAtestar: (item: SalarioMensalItem, atestado: boolean) => Promise<void>
  onMudarLojaAtuante: (item: SalarioMensalItem, código: string) => Promise<void>
  onSalvarPagamento: (item: SalarioMensalItem, novo: number) => Promise<void>
  onRecalcular: (item: SalarioMensalItem) => Promise<void>
  onMudarStatus: (item: SalarioMensalItem, novo: StatusPagamentoExibicao) => Promise<void>
  onMudarRateio: (item: SalarioMensalItem, novo: boolean) => Promise<void>
  onExcluir: (item: SalarioMensalItem) => Promise<void>
  onAtualizado?: (atualizado: SalarioMensalItem) => void
}) {
  const [editando, setEditando] = React.useState(false)
  const [texto, setTexto] = React.useState('')
  const [salvando, setSalvando] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (editando && inputRef.current) inputRef.current.focus()
  }, [editando])

  const confirmar = async () => {
    const novo = númeroDoTexto(texto)
    setSalvando(true)
    try {
      await onSalvarPagamento(item, novo)
    } finally {
      setSalvando(false)
      setEditando(false)
    }
  }

  // Lojas do select de loja atuante: cadastro + a já gravada na linha
  const opçõesAtuante = React.useMemo(() => {
    const lista = [...lojas]
    const atual = chaveLojaExibida(item.loja_atuante)
    if (atual && !lista.some((o) => o.id === atual)) {
      lista.push({ id: atual, codigo: item.loja_atuante, nome: '' })
    }
    return lista
  }, [lojas, item.loja_atuante])

  const célulaRubrica = (valor: number) => (
    <TableCell className="text-xs text-right text-slate-700">{formatarMoeda(valor || 0)}</TableCell>
  )

  return (
    <TableRow className={cn(marcado && 'bg-amber-50/70')}>
      <TableCell>
        <Checkbox
          checked={marcado}
          onCheckedChange={(v) => onAlternarSeleção(item.id, v === true)}
          aria-label={`Selecionar ${item.nome}`}
        />
      </TableCell>
      <TableCell className="text-xs font-medium text-slate-900">{item.nome}</TableCell>
      <TableCell>
        <Select
          value={chaveLojaExibida(item.loja_atuante)}
          onValueChange={(c) => onMudarLojaAtuante(item, c)}
        >
          <SelectTrigger className="h-7 w-[9rem] text-xs">
            <SelectValue placeholder="Loja" />
          </SelectTrigger>
          <SelectContent>
            {opçõesAtuante.map((o) => (
              <SelectItem key={o.id} value={o.id} className="text-xs">
                {o.nome && o.nome !== o.codigo ? `${o.codigo} — ${o.nome}` : o.codigo}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      {célulaRubrica(item.salario_liquido)}
      {célulaRubrica(item.por_fora)}
      {célulaRubrica(item.comissoes)}
      {célulaRubrica(item.vales)}
      {célulaRubrica(item.decimo_terceiro)}
      {célulaRubrica(item.vale_transporte)}
      {célulaRubrica(item.cred_pingo)}
      {célulaRubrica(item.alimentacao)}
      {célulaRubrica(item.combustivel)}
      <TableCell className="text-xs text-right">
        {editando ? (
          <div className="flex items-center justify-end gap-1">
            <Input
              ref={inputRef}
              className="h-7 w-24 text-right text-xs"
              inputMode="decimal"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmar()
                if (e.key === 'Escape') setEditando(false)
              }}
              aria-label={`Pagamento de ${item.nome}`}
            />
            <Button size="sm" className="h-7 px-2 text-xs" onClick={confirmar} disabled={salvando}>
              OK
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-1"
              onClick={() => setEditando(false)}
              aria-label="Cancelar edição do pagamento"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-1">
            <span className="font-medium text-slate-900">{formatarMoeda(item.pagamento || 0)}</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1"
              onClick={() => {
                setTexto((item.pagamento || 0).toFixed(2).replace('.', ','))
                setEditando(true)
              }}
              aria-label={`Editar pagamento de ${item.nome}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
        <button
          type="button"
          className="ml-auto block text-[10px] text-slate-500 underline hover:text-slate-700"
          onClick={() => onRecalcular(item)}
        >
          recalcular
        </button>
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1.5">
          <Checkbox
            checked={item.status_pagamento === 'Pago'}
            onCheckedChange={(v) => onAtestar(item, v === true)}
            aria-label={`Atestar pagamento de ${item.nome}`}
          />
          <Select
            value={item.status_pagamento}
            onValueChange={(n) => onMudarStatus(item, n as StatusPagamentoExibicao)}
          >
            <SelectTrigger
              className={cn('h-7 w-[6.5rem] text-xs', CORES_STATUS[item.status_pagamento])}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_ORDEM.map((s) => (
                <SelectItem key={s} value={s} className="text-xs">
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {item.despesa_lancada && (
          <p className="mt-0.5 text-[10px] text-slate-500">despesa lançada</p>
        )}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(calcularDespesa(item))}
      </TableCell>
      <TableCell>
        <Checkbox
          checked={item.ratear_retaguarda}
          disabled={lojasRateio.length === 0}
          onCheckedChange={(v) => onMudarRateio(item, v === true)}
          aria-label={`Rateio retaguarda de ${item.nome}`}
        />
      </TableCell>
      <TableCell className="text-right">
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-slate-500 hover:text-red-600"
          onClick={() => onExcluir(item)}
          aria-label={`Excluir ${item.nome}`}
        >
          <X className="h-4 w-4" />
        </Button>
      </TableCell>
    </TableRow>
  )
}
