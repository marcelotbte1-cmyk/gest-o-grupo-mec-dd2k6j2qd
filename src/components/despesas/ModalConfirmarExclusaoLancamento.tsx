import React, { useState, useEffect } from 'react'
import { Trash2, AlertTriangle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import type { Loja, DespesaLancamento } from '@/types'
import { excluirLancamentoDespesa } from '@/services/despesas'

export interface ModalConfirmarExclusaoLancamentoProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lancamento: DespesaLancamento | null
  lojas: Loja[]
  usuarioId?: string
  usuarioNome?: string
  onSucesso?: (lancamentoExcluido: DespesaLancamento) => void | Promise<void>
}

export const ModalConfirmarExclusaoLancamento: React.FC<ModalConfirmarExclusaoLancamentoProps> = ({
  open,
  onOpenChange,
  lancamento,
  lojas,
  usuarioId,
  usuarioNome,
  onSucesso,
}) => {
  const { toast } = useToast()
  const [confirmado, setConfirmado] = useState<boolean>(false)
  const [motivo, setMotivo] = useState<string>('')
  const [excluindo, setExcluindo] = useState<boolean>(false)

  useEffect(() => {
    if (open) {
      setConfirmado(false)
      setMotivo('')
      setExcluindo(false)
    }
  }, [open])

  if (!lancamento) return null

  const lojaAtual = lojas.find((l) => l.id === lancamento.loja_id) || lancamento.expand?.loja_id
  const nomeLoja = lojaAtual?.codigo
    ? `${lojaAtual.codigo} — ${lojaAtual.nome}`
    : lojaAtual?.nome || lancamento.loja_id || 'Não informada'

  const rotuloDescricao =
    lancamento.expand?.descricao_id?.descricao_padronizada ||
    lancamento.observacao ||
    lancamento.expand?.grupo_id?.nome ||
    'Sem descrição'

  const rotuloFornecedor =
    lancamento.fornecedor_nome || lancamento.expand?.fornecedor_id?.nome_padronizado || '—'

  const valorFormatado = (lancamento.valor || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })

  const handleConfirmarExclusao = async () => {
    if (!confirmado) {
      toast({
        title: 'Confirmação necessária',
        description: 'Marque a caixa de confirmação antes de prosseguir com a exclusão.',
        variant: 'destructive',
      })
      return
    }

    setExcluindo(true)
    try {
      await excluirLancamentoDespesa(
        lancamento.id,
        usuarioId,
        usuarioNome,
        motivo.trim() || undefined,
      )

      toast({
        title: 'Lançamento excluído',
        description: `O lançamento de ${valorFormatado} e todas as suas parcelas foram excluídos com auditoria gravada.`,
      })

      if (onSucesso) {
        await onSucesso(lancamento)
      }

      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao excluir lançamento:', err)
      toast({
        title: 'Erro ao excluir lançamento',
        description: err?.message || 'Não foi possível excluir o lançamento.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-rose-700 flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-700" />
            Excluir Lançamento Definitivamente
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {/* Informações lineares do lançamento (sem badges) */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Descrição:</span>
              <span className="font-semibold text-slate-900 truncate max-w-[240px]">
                {rotuloDescricao}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Fornecedor:</span>
              <span className="font-medium text-slate-800 truncate max-w-[240px]">
                {rotuloFornecedor}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Valor Total:</span>
              <span className="font-mono font-bold text-slate-900">{valorFormatado}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Loja:</span>
              <span className="font-medium text-slate-800">{nomeLoja}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200 text-[11px]">
              <span className="text-slate-500">Parcelamento:</span>
              <span className="font-mono text-slate-700">
                {lancamento.qtd_parcelas || 1} parcela(s) vinculada(s)
              </span>
            </div>
          </div>

          {/* Aviso linear explicativo */}
          <div className="flex items-start gap-2 p-2.5 bg-rose-50 border border-rose-200 rounded text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="text-[11px] leading-relaxed">
              A exclusão é definitiva. O boleto e <strong>todas as suas parcelas</strong> (incluindo
              abertas, vencidas e pagas) serão excluídos em cascata sem deixar registros órfãos. A
              operação será registrada na auditoria.
            </p>
          </div>

          {/* Campo opcional de justificativa */}
          <div>
            <Label className="text-[11px] font-semibold text-slate-700">
              Motivo da Exclusão (opcional)
            </Label>
            <Input
              type="text"
              placeholder="Ex: Lançamento duplicado, relançar na loja correta..."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="h-8 text-xs mt-1 bg-white"
            />
          </div>

          {/* Checkbox de confirmação explícita */}
          <div className="pt-1">
            <label className="flex items-start gap-2 cursor-pointer text-slate-900 select-none">
              <input
                type="checkbox"
                checked={confirmado}
                onChange={(e) => setConfirmado(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 h-4 w-4"
              />
              <span className="text-xs font-semibold leading-tight">
                Confirmo que desejo excluir este lançamento e todas as suas parcelas de uma vez
              </span>
            </label>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={excluindo}
            className="text-xs h-8"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirmarExclusao}
            disabled={!confirmado || excluindo}
            className="text-xs h-8 bg-rose-600 hover:bg-rose-700 text-white font-semibold"
          >
            {excluindo ? 'Excluindo...' : 'Excluir Definitivamente'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
