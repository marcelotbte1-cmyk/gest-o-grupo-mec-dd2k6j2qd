import React, { useState, useEffect } from 'react'
import { Trash2, AlertTriangle, Share2 } from 'lucide-react'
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
import { excluirLancamentoDespesa, listarLancamentosPorRateioId } from '@/services/despesas'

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
  const [irmaosRateio, setIrmaosRateio] = useState<DespesaLancamento[]>([])

  useEffect(() => {
    let cancelado = false
    if (open) {
      setConfirmado(false)
      setMotivo('')
      setExcluindo(false)
      setIrmaosRateio([])
      // Lançamento em lote de rateio: o lote inteiro é atingido pela exclusão
      const rateioId = (lancamento?.rateio_id || '').trim()
      if (rateioId) {
        listarLancamentosPorRateioId(rateioId)
          .then((lista) => {
            if (!cancelado) setIrmaosRateio(lista)
          })
          .catch(() => {
            /* falha silenciosa: a exclusão individual permanece válida */
          })
      }
    }
    return () => {
      cancelado = true
    }
  }, [open, lancamento])

  if (!lancamento) return null

  const rateioIdAtual = (lancamento.rateio_id || '').trim()
  const temRateio = rateioIdAtual.length > 0 && irmaosRateio.length > 1
  const valorLote = irmaosRateio.reduce((acc, l) => acc + (l.valor || 0), 0)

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
      // Em lote de rateio: exclui cada irmão (cada um com suas parcelas) e por último o próprio
      const alvoIds = temRateio ? irmaosRateio.map((l) => l.id) : [lancamento.id]
      let excluidos = 0
      let ultimoErro: any = null
      for (const idAlvo of alvoIds) {
        try {
          await excluirLancamentoDespesa(idAlvo, usuarioId, usuarioNome, motivo.trim() || undefined)
          excluidos += 1
        } catch (errAlvo) {
          console.error('Erro ao excluir lançamento do lote de rateio:', errAlvo)
          ultimoErro = errAlvo
        }
      }

      if (excluidos === 0) {
        throw ultimoErro || new Error('Nenhum lançamento pôde ser excluído.')
      }

      const valorAfetado = temRateio ? valorLote : lancamento.valor || 0
      const valorAfetadoFormatado = valorAfetado.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })

      toast({
        title: temRateio ? 'Lote de rateio excluído' : 'Lançamento excluído',
        description: temRateio
          ? `${excluidos} lançamento(s) do rateio (${valorAfetadoFormatado} no total) e todas as suas parcelas foram excluídos com auditoria gravada.`
          : `O lançamento de ${valorFormatado} e todas as suas parcelas foram excluídos com auditoria gravada.`,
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

          {/* Aviso do lote de rateio */}
          {temRateio && (
            <div className="flex items-start gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900">
              <Share2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-relaxed">
                <p className="font-semibold">
                  Este lançamento faz parte de um rateio entre {irmaosRateio.length} lojas.
                </p>
                <p className="mt-0.5">
                  Ao confirmar, <strong>o lote inteiro será excluído</strong> — todos os{' '}
                  {irmaosRateio.length} lançamentos do rateio (
                  {valorLote.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no
                  total), um por loja, cada um com suas parcelas.
                </p>
                <p className="mt-1">
                  Lojas do rateio:{' '}
                  {irmaosRateio
                    .map((l) => {
                      const lj = lojas.find((x) => x.id === l.loja_id) || l.expand?.loja_id
                      return lj?.codigo || 'Loja'
                    })
                    .join(', ')}
                  .
                </p>
              </div>
            </div>
          )}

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
                {temRateio
                  ? `Confirmo que desejo excluir os ${irmaosRateio.length} lançamentos do rateio, cada um com as suas parcelas, de uma vez`
                  : 'Confirmo que desejo excluir este lançamento e todas as suas parcelas de uma vez'}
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
