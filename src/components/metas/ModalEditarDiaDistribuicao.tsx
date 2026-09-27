import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { Edit2, RefreshCw, Save } from 'lucide-react'
import type { MetaDistribuicaoDiaria, Loja } from '@/types'
import { atualizarDiaDistribuicao } from '@/services/metas'

interface ModalEditarDiaDistribuicaoProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  diaItem: MetaDistribuicaoDiaria | null
  onSucesso: () => void
}

export const ModalEditarDiaDistribuicao: React.FC<ModalEditarDiaDistribuicaoProps> = ({
  open,
  onOpenChange,
  loja,
  diaItem,
  onSucesso,
}) => {
  const { toast } = useToast()

  const [metaFat, setMetaFat] = useState<number>(0)
  const [metaMec, setMetaMec] = useState<number>(0)
  const [metaCacau, setMetaCacau] = useState<number>(0)
  const [metaTm, setMetaTm] = useState<number>(0)
  const [metaTickets, setMetaTickets] = useState<number>(0)

  const [realFat, setRealFat] = useState<number>(0)
  const [realTickets, setRealTickets] = useState<number>(0)
  const [realTm, setRealTm] = useState<number>(0)
  const [observacao, setObservacao] = useState<string>('')

  const [salvando, setSalvando] = useState(false)

  React.useEffect(() => {
    if (diaItem) {
      setMetaFat(diaItem.meta_faturamento_dia || 0)
      setMetaMec(diaItem.meta_mec_dia || 0)
      setMetaCacau(diaItem.meta_cacau_dia || 0)
      setMetaTm(diaItem.meta_tm_dia || 0)
      setMetaTickets(diaItem.meta_tickets_dia || 0)

      setRealFat(diaItem.realizado_faturamento_dia || 0)
      setRealTickets(diaItem.realizado_tickets_dia || 0)
      setRealTm(diaItem.realizado_tm_dia || 0)
      setObservacao(diaItem.observacao || '')
    }
  }, [diaItem, open])

  const handleSalvar = async () => {
    if (!diaItem?.id) return

    try {
      setSalvando(true)
      await atualizarDiaDistribuicao(diaItem.id, {
        meta_faturamento_dia: metaFat,
        meta_mec_dia: metaMec,
        meta_cacau_dia: metaCacau,
        meta_tm_dia: metaTm,
        meta_tickets_dia: metaTickets,
        realizado_faturamento_dia: realFat,
        realizado_tickets_dia: realTickets,
        realizado_tm_dia: realTm,
        observacao,
      })

      toast({
        title: 'Dia atualizado com sucesso!',
        description: `Metas e realizado do dia ${diaItem.dia_mes} foram gravados.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar dia',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const dataFormatada = diaItem?.data
    ? diaItem.data.substring(0, 10).split('-').reverse().join('/')
    : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Edit2 className="w-4 h-4 text-indigo-600" />
            Editar Dia {diaItem?.dia_mes} ({dataFormatada}) — {diaItem?.dia_semana}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} • {loja.nome} — Ajuste manual das metas ou realizado do dia
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-800">
              Meta Faturamento do Dia (R$)
            </Label>
            <Input
              type="number"
              step="0.01"
              value={metaFat || ''}
              onChange={(e) => setMetaFat(parseFloat(e.target.value) || 0)}
              className="text-xs h-8 font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Meta MEC (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={metaMec || ''}
                onChange={(e) => setMetaMec(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Meta Franquia / Cacau (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={metaCacau || ''}
                onChange={(e) => setMetaCacau(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Meta TM (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={metaTm || ''}
                onChange={(e) => setMetaTm(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Meta Tickets (Qtd)</Label>
              <Input
                type="number"
                value={metaTickets || ''}
                onChange={(e) => setMetaTickets(parseInt(e.target.value, 10) || 0)}
                className="text-xs h-8"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-2">
            <span className="text-xs font-bold text-slate-800 block">Realizado do Dia</span>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px] text-slate-600">Faturamento (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={realFat || ''}
                  onChange={(e) => setRealFat(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-emerald-800"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-slate-600">Tickets</Label>
                <Input
                  type="number"
                  value={realTickets || ''}
                  onChange={(e) => setRealTickets(parseInt(e.target.value, 10) || 0)}
                  className="text-xs h-8"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-slate-600">TM (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={realTm || ''}
                  onChange={(e) => setRealTm(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-slate-600">Observação do Dia</Label>
            <Input
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex: Feriado municipal, horário estendido..."
              className="text-xs h-8"
            />
          </div>
        </div>

        <DialogFooter className="border-t border-slate-100 pt-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            onClick={handleSalvar}
            disabled={salvando}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
          >
            {salvando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                Salvando...
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 mr-1.5" />
                Salvar Dia
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
