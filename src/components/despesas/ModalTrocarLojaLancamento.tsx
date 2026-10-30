import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Building2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import type { Loja, DespesaLancamento } from '@/types'
import { alterarLojaLancamento, identificarMarcaLoja } from '@/services/despesas'

export interface ModalTrocarLojaLancamentoProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lancamento: DespesaLancamento | null
  lojas: Loja[]
  usuarioId?: string
  onSucesso?: (novaLoja: Loja, lancamentoAtualizado: DespesaLancamento) => void | Promise<void>
}

export const ModalTrocarLojaLancamento: React.FC<ModalTrocarLojaLancamentoProps> = ({
  open,
  onOpenChange,
  lancamento,
  lojas,
  usuarioId,
  onSucesso,
}) => {
  const { toast } = useToast()
  const [novaLojaId, setNovaLojaId] = useState<string>('')
  const [salvando, setSalvando] = useState<boolean>(false)
  const [motivo, setMotivo] = useState<string>('')

  const lojaAtual = lojas.find((l) => l.id === lancamento?.loja_id)

  useEffect(() => {
    if (open) {
      setNovaLojaId('')
      setMotivo('')
      setSalvando(false)
    }
  }, [open])

  if (!lancamento) return null

  const rotuloLancamento =
    lancamento.fornecedor_nome ||
    lancamento.expand?.fornecedor_id?.nome_padronizado ||
    lancamento.expand?.descricao_id?.descricao_padronizada ||
    lancamento.expand?.grupo_id?.nome ||
    lancamento.observacao ||
    'Lançamento'

  const handleConfirmar = async () => {
    if (!novaLojaId) {
      toast({
        title: 'Selecione uma loja',
        description: 'Escolha a loja de destino para onde o lançamento deve ser transferido.',
        variant: 'destructive',
      })
      return
    }

    if (novaLojaId === lancamento.loja_id) {
      toast({
        title: 'Mesma loja',
        description: 'A loja de destino selecionada é igual à loja atual do lançamento.',
        variant: 'destructive',
      })
      return
    }

    const novaLoja = lojas.find((l) => l.id === novaLojaId)
    const nomeLojaDestino = novaLoja?.codigo
      ? `${novaLoja.codigo} (${novaLoja.nome})`
      : novaLoja?.nome || novaLojaId

    setSalvando(true)
    try {
      const res = await alterarLojaLancamento(
        lancamento.id,
        novaLojaId,
        usuarioId,
        motivo.trim() || undefined,
      )

      toast({
        title: 'Loja alterada',
        description: `Loja alterada. O lançamento e todas as parcelas passaram a valer para a loja ${nomeLojaDestino}.`,
      })

      if (onSucesso && novaLoja) {
        await onSucesso(novaLoja, res.lancamento)
      }

      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao transferir loja do lançamento:', err)
      toast({
        title: 'Erro ao trocar loja',
        description: err?.message || 'Não foi possível alterar a loja do lançamento.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-700" />
            Trocar Loja do Lançamento
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {/* Informações lineares do lançamento */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-slate-700 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Lançamento:</span>
              <span className="font-semibold text-slate-900 truncate max-w-[220px]">
                {rotuloLancamento}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Valor:</span>
              <span className="font-mono font-bold text-slate-900">
                R$ {lancamento.valor ? lancamento.valor.toFixed(2).replace('.', ',') : '0,00'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 font-medium">Loja atual:</span>
              <span className="font-medium text-slate-800">
                {lojaAtual?.codigo ? `${lojaAtual.codigo} — ${lojaAtual.nome}` : 'Não definida'}
              </span>
            </div>
          </div>

          {/* Aviso linear explicativo (sem badges) */}
          <p className="text-[11px] text-slate-600 leading-relaxed">
            A troca de centro de custo será propagada para o lançamento e para todas as parcelas
            vinculadas (abertas, vencidas e pagas), com registro obrigatório na auditoria.
          </p>

          {/* Seletor simples de Loja de Destino */}
          <div>
            <Label className="text-[11px] font-semibold text-slate-700">
              Nova Loja de Destino *
            </Label>
            <Select value={novaLojaId} onValueChange={setNovaLojaId}>
              <SelectTrigger className="h-8 text-xs mt-1 bg-white">
                <SelectValue placeholder="Selecione a nova loja..." />
              </SelectTrigger>
              <SelectContent>
                {lojas.map((l) => {
                  const ehAtual = l.id === lancamento.loja_id
                  return (
                    <SelectItem key={l.id} value={l.id} disabled={ehAtual} className="text-xs">
                      {l.codigo} — {l.nome} ({identificarMarcaLoja(l)})
                      {ehAtual ? ' [Loja Atual]' : ''}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={salvando}
            className="text-xs h-8"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirmar}
            disabled={!novaLojaId || novaLojaId === lancamento.loja_id || salvando}
            className="text-xs h-8 bg-slate-900 hover:bg-slate-800 text-white font-semibold"
          >
            {salvando ? 'Alterando...' : 'Confirmar Troca de Loja'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
