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
import { CalendarDays, RefreshCw, Wand2 } from 'lucide-react'
import type { Loja, MetaMensal } from '@/types'
import { gerarDistribuicaoDiaria } from '@/services/metas'

interface ModalDistribuicaoDiariaProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  competencia: string // 'YYYY-MM'
  metaMensal?: MetaMensal | null
  onSucesso: () => void
}

export const ModalDistribuicaoDiaria: React.FC<ModalDistribuicaoDiariaProps> = ({
  open,
  onOpenChange,
  loja,
  competencia,
  metaMensal,
  onSucesso,
}) => {
  const { toast } = useToast()

  const [metaFaturamento, setMetaFaturamento] = useState<number>(
    metaMensal?.meta_1 || metaMensal?.meta_mec || 0,
  )
  const [metaMec, setMetaMec] = useState<number>(metaMensal?.meta_mec || 0)
  const [metaCacau, setMetaCacau] = useState<number>(metaMensal?.meta_cacau || 0)
  const [metaTm, setMetaTm] = useState<number>(metaMensal?.meta_tm || 0)
  const [metaTickets, setMetaTickets] = useState<number>(metaMensal?.meta_tickets || 0)

  const [gerando, setGerando] = useState(false)

  // Atualiza se props mudarem
  React.useEffect(() => {
    if (metaMensal) {
      setMetaFaturamento(metaMensal.meta_1 || metaMensal.meta_mec || 0)
      setMetaMec(metaMensal.meta_mec || 0)
      setMetaCacau(metaMensal.meta_cacau || 0)
      setMetaTm(metaMensal.meta_tm || 0)
      setMetaTickets(metaMensal.meta_tickets || 0)
    }
  }, [metaMensal])

  const handleGerar = async () => {
    if (!metaFaturamento || metaFaturamento <= 0) {
      toast({
        title: 'Valor da meta obrigatório',
        description: 'Informe o valor total da meta mensal de faturamento para distribuir.',
        variant: 'destructive',
      })
      return
    }

    try {
      setGerando(true)
      await gerarDistribuicaoDiaria(
        loja.id,
        competencia,
        metaFaturamento,
        metaMec,
        metaCacau,
        metaTm,
        metaTickets,
      )

      toast({
        title: 'Distribuição diária gerada!',
        description: `Meta de ${competencia} distribuída pelos dias do mês com base no peso histórico.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao gerar distribuição',
        description: err.message || 'Falha ao calcular distribuição diária',
        variant: 'destructive',
      })
    } finally {
      setGerando(false)
    }
  }

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-indigo-600" />
            Distribuir Metas Diárias
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} • {loja.nome} — Competência: <strong>{competencia}</strong>. O sistema
            calcula os pesos por dia da semana a partir do histórico real de vendas da loja
            (shopping/rua).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-2">
          <div className="space-y-1">
            <Label className="text-xs font-medium text-slate-700">
              Meta Mensal de Faturamento (R$) <span className="text-rose-600">*</span>
            </Label>
            <Input
              type="number"
              step="0.01"
              value={metaFaturamento || ''}
              onChange={(e) => setMetaFaturamento(parseFloat(e.target.value) || 0)}
              className="text-xs h-8 font-semibold"
              placeholder="Ex: 120000.00"
            />
            {metaFaturamento > 0 && (
              <span className="text-[11px] text-slate-500 block">{formatBRL(metaFaturamento)}</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Meta MEC (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={metaMec || ''}
                onChange={(e) => setMetaMec(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
                placeholder="Opcional"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">
                Meta Franquia / Cacau (R$)
              </Label>
              <Input
                type="number"
                step="0.01"
                value={metaCacau || ''}
                onChange={(e) => setMetaCacau(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
                placeholder="Opcional"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Meta Ticket Médio (TM)</Label>
              <Input
                type="number"
                step="0.01"
                value={metaTm || ''}
                onChange={(e) => setMetaTm(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
                placeholder="Ex: 65.50"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Meta Tickets (Qtd)</Label>
              <Input
                type="number"
                value={metaTickets || ''}
                onChange={(e) => setMetaTickets(parseInt(e.target.value, 10) || 0)}
                className="text-xs h-8"
                placeholder="Ex: 1800"
              />
            </div>
          </div>

          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <span className="font-semibold text-slate-800 block">Como é feito o cálculo:</span>
            <p>
              1. <strong>Casamento estrito por dia da semana</strong>: segundas comparadas apenas
              com segundas, sábados com sábados.
            </p>
            <p>
              2. <strong>Regras de funcionamento</strong>: Lojas de rua fecham aos domingos e
              feriados (peso 0%), exceto com abertura de campanha marcada; Lojas de shopping
              funcionam todos os dias.
            </p>
            <p>
              3. Divisão proporcional da meta apenas entre os dias abertos e importação de
              fechamentos já realizados.
            </p>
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
            onClick={handleGerar}
            disabled={gerando}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs"
          >
            {gerando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                Gerando Distribuição...
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5 mr-1.5" />
                Gerar Distribuição Diária
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
