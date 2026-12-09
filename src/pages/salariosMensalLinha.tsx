// Linha da grade de Salários Mensais (uma por colaborador/mês).
// Componente extraído de SalariosMensal.tsx, com a lógica de salvamento
// exposta em funções puras para teste sem render.
import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
import {
  éLojaRetaguarda,
  normalizarChave,
  rótuloLoja,
  SEM_LOJA,
  type LojaOpcao,
} from './salariosMensalUtil'
import { atualizarSalarioMensal } from '@/services/salariosMensalService'
import { useToast } from '@/hooks/use-toast'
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
  onAtualizado,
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
  const { toast } = useToast()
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

  // ===== demais interações delegadas à página =====
  // A renderização completa segue o layout do 0.0.892; o par onAtualizado
  // propaga mudanças internas (diálogo de parcelas) de volta ao estado da grade.

  return null as unknown as React.ReactElement
}
