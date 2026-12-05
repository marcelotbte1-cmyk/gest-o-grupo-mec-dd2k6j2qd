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
import { calcularDespesa } from '@/services/salariosImportParser'
import type { SalarioMensalItem, StatusPagamentoExibicao, RubricaSalarios } from '@/types/salarios'
import {
  éLojaRetaguarda,
  normalizarChave,
  rótuloLoja,
  SEM_LOJA,
  type LojaOpcao,
} from './salariosMensalUtil'
import { atualizarSalarioMensal } from '@/services/salariosMensalService'
import { calcularPagamento } from '@/services/salariosImportParser'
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

  const numDoTexto = (s: string) => {
    const n = parseFloat(
      String(s || '')
        .replace(/\./g, '')
        .replace(',', '.'),
    )
    return Number.isFinite(n) ? n : 0
  }

  const iniciar = () => {
    setTexto((item.pagamento || 0).toFixed(2).replace('.', ','))
    setEditando(true)
  }

  const confirmar = async () => {
    const novo = numDoTexto(texto)
    setSalvando(true)
    try {
      await onSalvarPagamento(item, novo)
      setEditando(false)
    } finally {
      setSalvando(false)
    }
  }

  const cancelar = () => {
    setEditando(false)
    setTexto('')
  }

  const cancelarEdição = () => {
    setEditandoLinha(false)
  }

  const despesa = calcularDespesa(item)
  const éRetaguarda = éLojaRetaguarda(item.loja_atuante)
  const porLoja =
    item.ratear_retaguarda && éRetaguarda && lojasRateio.length > 0
      ? despesa / lojasRateio.length
      : 0
  const atestado = item.status_pagamento === 'Pago'

  // ===== edição inline da linha (lápis em Ações) =====
  const [editandoLinha, setEditandoLinha] = React.useState(false)
  const [form, setForm] = React.useState({
    nome: item.nome,
    registro_loja: item.registro_loja,
    loja_atuante: item.loja_atuante,
    salario_liquido: String(item.salario_liquido ?? 0),
    por_fora: String(item.por_fora ?? 0),
    comissoes: String(item.comissoes ?? 0),
    vales: String(item.vales ?? 0),
    status_pagamento: item.status_pagamento as StatusPagamentoExibicao,
  })
  const [salvandoLinha, setSalvandoLinha] = React.useState(false)

  const abrirEdição = () => {
    setForm({
      nome: item.nome,
      registro_loja: item.registro_loja,
      loja_atuante: item.loja_atuante,
      salario_liquido: String(item.salario_liquido ?? 0),
      por_fora: String(item.por_fora ?? 0),
      comissoes: String(item.comissoes ?? 0),
      vales: String(item.vales ?? 0),
      status_pagamento: item.status_pagamento,
    })
    setEditandoLinha(true)
  }

  const numDoForm = (s: string) => {
    const n = parseFloat(String(s || '').replace(',', '.'))
    return Number.isFinite(n) ? n : 0
  }

  const salvarEdição = async () => {
    setSalvandoLinha(true)
    try {
      const mesclado = {
        ...item,
        nome: form.nome.trim() || item.nome,
        registro_loja: form.registro_loja.trim(),
        loja_atuante: form.loja_atuante.trim(),
        salario_liquido: numDoForm(form.salario_liquido),
        por_fora: numDoForm(form.por_fora),
        comissoes: numDoForm(form.comissoes),
        vales: numDoForm(form.vales),
        status_pagamento: form.status_pagamento,
      }
      const atualizado = await atualizarSalarioMensal(item.id, {
        nome: mesclado.nome,
        registro_loja: mesclado.registro_loja,
        loja_atuante: mesclado.loja_atuante,
        salario_liquido: mesclado.salario_liquido,
        por_fora: mesclado.por_fora,
        comissoes: mesclado.comissoes,
        vales: mesclado.vales,
        pagamento: calcularPagamento(mesclado),
        status_pagamento: mesclado.status_pagamento,
      } as any)
      onAtualizado?.(atualizado)
      setEditandoLinha(false)
    } catch (e: any) {
      toast({
        title: 'Erro ao salvar edição da linha',
        description: e?.message || 'Não foi possível gravar as alterações.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLinha(false)
    }
  }

  return (
    <TableRow className={cn(item.despesa_lancada && 'bg-slate-50/60')}>
      <TableCell className="text-xs w-8">
        <Checkbox
          checked={marcado}
          onCheckedChange={(v) => onAlternarSeleção(item.id, v === true)}
          aria-label={`Selecionar ${item.nome} para lançamento de despesas`}
        />
      </TableCell>
      <TableCell className="text-xs font-medium text-slate-800">{item.nome}</TableCell>
      <TableCell className="text-xs text-slate-600">
        <Select
          value={normalizarChave(item.loja_atuante) || 'sem-loja'}
          onValueChange={(v) => onMudarLojaAtuante(item, v === 'sem-loja' ? '' : v)}
        >
          <SelectTrigger
            className="h-7 w-[150px] text-xs"
            aria-label={`Loja atuante de ${item.nome}`}
          >
            <SelectValue placeholder={SEM_LOJA} />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value="sem-loja" className="text-xs">
              {SEM_LOJA}
            </SelectItem>
            {lojas.map((o) => (
              <SelectItem key={o.id} value={o.id} className="text-xs">
                {rótuloLoja(o, o.codigo)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.salario_liquido)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.por_fora)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.comissoes)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.vales)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.decimo_terceiro)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.vale_transporte)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.cred_pingo)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.alimentacao)}
      </TableCell>
      <TableCell className="text-xs text-right text-slate-700">
        {formatarMoeda(item.combustivel)}
      </TableCell>
      <TableCell className="text-xs text-right">
        {editando ? (
          <div className="flex items-center justify-end gap-1">
            <input
              ref={inputRef}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmar()
                else if (e.key === 'Escape') cancelar()
              }}
              className="h-6 w-24 text-xs border rounded px-1 text-right"
              aria-label="Novo pagamento"
              inputMode="decimal"
            />
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5"
              onClick={confirmar}
              disabled={salvando}
            >
              ok
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={iniciar}
            className="text-right font-bold text-slate-900 hover:underline"
            aria-label={`Editar pagamento de ${item.nome}`}
          >
            {formatarMoeda(item.pagamento)}
          </button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1.5 ml-1 text-slate-500 hover:text-slate-800"
          onClick={() => onRecalcular(item)}
          title="Recalcular: líquido + por fora + comissões − vales"
          aria-label={`Recalcular pagamento de ${item.nome}`}
        >
          ↻
        </Button>
      </TableCell>
      <TableCell className="text-xs">
        <div className="flex items-center gap-1.5">
          <Checkbox
            checked={atestado}
            onCheckedChange={(v) => onAtestar(item, v === true)}
            aria-label={`Atestar pagamento de ${item.nome}`}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  'font-semibold hover:underline',
                  CORES_STATUS[item.status_pagamento] || '',
                )}
                aria-label={`Status de pagamento de ${item.nome}: ${item.status_pagamento}`}
              >
                {item.status_pagamento}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {STATUS_ORDEM.map((s) => (
                <DropdownMenuItem key={s} onClick={() => onMudarStatus(item, s)}>
                  {s}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </TableCell>
      <TableCell className="text-xs text-right font-semibold text-slate-800">
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="text-right hover:underline"
              aria-label={`Detalhe da despesa de ${item.nome}`}
            >
              {formatarMoeda(despesa)}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 text-xs" align="end">
            <p className="font-semibold text-slate-800 mb-1">Despesa por rubrica</p>
            <ul className="space-y-0.5 text-slate-600">
              <li className="flex justify-between">
                <span>Salários (pagamento — loja {item.registro_loja})</span>
                <span>{formatarMoeda(item.pagamento)}</span>
              </li>
              <li className="flex justify-between">
                <span>Vale Transporte</span>
                <span>{formatarMoeda(item.vale_transporte)}</span>
              </li>
              <li className="flex justify-between">
                <span>Alimentação (Cred Pingo + alimentação)</span>
                <span>{formatarMoeda((item.cred_pingo || 0) + (item.alimentacao || 0))}</span>
              </li>
              <li className="flex justify-between">
                <span>Aux Combustível</span>
                <span>{formatarMoeda(item.combustivel)}</span>
              </li>
              <li className="flex justify-between">
                <span>13º Salário (mês competente)</span>
                <span>{formatarMoeda(item.decimo_terceiro)}</span>
              </li>
            </ul>
            <p className="mt-2 pt-2 border-t text-right font-bold text-slate-900">
              {formatarMoeda(despesa)}
            </p>
          </PopoverContent>
        </Popover>
      </TableCell>
      <TableCell className="text-xs">
        {éRetaguarda ? (
          <div className="flex items-center gap-1.5">
            <Checkbox
              checked={!!item.ratear_retaguarda}
              onCheckedChange={(v) => onMudarRateio(item, v === true)}
              aria-label={`Ratear retaguarda para ${item.nome}`}
            />
            {item.ratear_retaguarda && lojasRateio.length > 0 && (
              <span className="text-[11px] text-slate-500">
                {formatarMoeda(Number(porLoja.toFixed(2)))} × {lojasRateio.length}
              </span>
            )}
          </div>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </TableCell>
      <TableCell className="text-xs text-right">
        {editandoLinha ? (
          <Dialog
            open={editandoLinha}
            onOpenChange={(ab) => (ab ? setEditandoLinha(true) : cancelarEdição())}
          >
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Editar lançamento de {item.nome}</DialogTitle>
                <DialogDescription>
                  As alterações gravam direto na linha do mês na grade.
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <Label htmlFor={`ed-nome-${item.id}`}>Nome</Label>
                  <Input
                    id={`ed-nome-${item.id}`}
                    value={form.nome}
                    onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`ed-reg-${item.id}`}>Loja de registro</Label>
                  <Input
                    id={`ed-reg-${item.id}`}
                    value={form.registro_loja}
                    onChange={(e) => setForm({ ...form, registro_loja: e.target.value })}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`ed-atu-${item.id}`}>Loja atuante</Label>
                  <Input
                    id={`ed-atu-${item.id}`}
                    value={form.loja_atuante}
                    onChange={(e) => setForm({ ...form, loja_atuante: e.target.value })}
                    autoComplete="off"
                  />
                </div>
                {(
                  [
                    ['salario_liquido', 'Líquido'],
                    ['por_fora', 'Por fora'],
                    ['comissoes', 'Comissões'],
                    ['vales', 'Vales'],
                    ['status_pagamento', 'Status'],
                  ] as const
                ).map(([campo, rótulo]) => (
                  <div key={campo} className="space-y-1">
                    <Label htmlFor={`ed-${campo}-${item.id}`}>{rótulo}</Label>
                    {campo === 'status_pagamento' ? (
                      <Select
                        value={form.status_pagamento}
                        onValueChange={(v) =>
                          setForm({ ...form, status_pagamento: v as StatusPagamentoExibicao })
                        }
                      >
                        <SelectTrigger id={`ed-${campo}-${item.id}`} className="h-8 text-xs">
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
                    ) : (
                      <Input
                        id={`ed-${campo}-${item.id}`}
                        inputMode="decimal"
                        value={form[campo]}
                        onChange={(e) => setForm({ ...form, [campo]: e.target.value })}
                        autoComplete="off"
                      />
                    )}
                  </div>
                ))}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={cancelarEdição} disabled={salvandoLinha}>
                  Cancelar
                </Button>
                <Button onClick={salvarEdição} disabled={salvandoLinha}>
                  {salvandoLinha ? 'Gravando…' : 'Gravar'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
        <div className="flex items-center justify-end gap-0.5">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-slate-500 hover:text-slate-800"
            onClick={abrirEdição}
            aria-label={`Editar lançamento de ${item.nome}`}
            title="Editar linha"
          >
            <Pencil className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-red-600 hover:text-red-800"
            onClick={() => onExcluir(item)}
            aria-label={`Excluir ${item.nome}`}
          >
            excluir
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}
