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
import { Sparkles, RefreshCw, Save } from 'lucide-react'
import type { Loja, MetaMensal, MetaModeloOperacao } from '@/types'
import { salvarMetaMensal, buscarRealizadoSugeridoFechamentos } from '@/services/metas'
import { useAuth } from '@/contexts/AuthContext'

interface ModalEditarMetaMensalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  modelo: MetaModeloOperacao | null
  ano: number
  mes: number
  metaExistente?: MetaMensal | null
  onSucesso: () => void
}

const MESES_NOMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export const ModalEditarMetaMensal: React.FC<ModalEditarMetaMensalProps> = ({
  open,
  onOpenChange,
  loja,
  modelo,
  ano,
  mes,
  metaExistente,
  onSucesso,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const competencia = `${ano}-${String(mes).padStart(2, '0')}`

  const [meta1, setMeta1] = useState<number>(0)
  const [meta2, setMeta2] = useState<number>(0)
  const [meta3, setMeta3] = useState<number>(0)
  const [metaMec, setMetaMec] = useState<number>(0)
  const [metaCacau, setMetaCacau] = useState<number>(0)
  const [metaTickets, setMetaTickets] = useState<number>(0)
  const [metaTm, setMetaTm] = useState<number>(0)

  const [realizadoFat, setRealizadoFat] = useState<number>(0)
  const [realizadoTickets, setRealizadoTickets] = useState<number>(0)
  const [realizadoTm, setRealizadoTm] = useState<number>(0)
  const [realizadoDescVal, setRealizadoDescVal] = useState<number>(0)
  const [realizadoDescPerc, setRealizadoDescPerc] = useState<number>(0)
  const [realizadoVolume, setRealizadoVolume] = useState<number>(0)
  const [realizadoPm, setRealizadoPm] = useState<number>(0)
  const [realizadoPa, setRealizadoPa] = useState<number>(0)

  const [observacoes, setObservacoes] = useState<string>('')
  const [salvando, setSalvando] = useState(false)
  const [buscandoSugerido, setBuscandoSugerido] = useState(false)

  React.useEffect(() => {
    if (metaExistente) {
      setMeta1(metaExistente.meta_1 || 0)
      setMeta2(metaExistente.meta_2 || 0)
      setMeta3(metaExistente.meta_3 || 0)
      setMetaMec(metaExistente.meta_mec || 0)
      setMetaCacau(metaExistente.meta_cacau || 0)
      setMetaTickets(metaExistente.meta_tickets || 0)
      setMetaTm(metaExistente.meta_tm || 0)

      setRealizadoFat(metaExistente.realizado_faturamento || 0)
      setRealizadoTickets(metaExistente.realizado_tickets || 0)
      setRealizadoTm(metaExistente.realizado_tm || 0)
      setRealizadoDescVal(metaExistente.realizado_desconto_valor || 0)
      setRealizadoDescPerc(metaExistente.realizado_desconto_percentual || 0)
      setRealizadoVolume(metaExistente.realizado_volume || 0)
      setRealizadoPm(metaExistente.realizado_pm || 0)
      setRealizadoPa(metaExistente.realizado_pa || 0)
      setObservacoes(metaExistente.observacoes || '')
    } else {
      setMeta1(0)
      setMeta2(0)
      setMeta3(0)
      setMetaMec(0)
      setMetaCacau(0)
      setMetaTickets(0)
      setMetaTm(0)
      setRealizadoFat(0)
      setRealizadoTickets(0)
      setRealizadoTm(0)
      setRealizadoDescVal(0)
      setRealizadoDescPerc(0)
      setRealizadoVolume(0)
      setRealizadoPm(0)
      setRealizadoPa(0)
      setObservacoes('')
    }
  }, [metaExistente, open])

  // Buscar sugestão de realizado baseada nos fechamentos de caixa existentes
  const handlePuxarFechamentos = async () => {
    try {
      setBuscandoSugerido(true)
      const res = await buscarRealizadoSugeridoFechamentos(loja.id, competencia)
      if (res.diasComFechamento === 0) {
        toast({
          title: 'Nenhum fechamento encontrado',
          description: `Não há fechamentos de caixa registrados para ${competencia}.`,
        })
        return
      }

      setRealizadoFat(res.faturamentoTotal)
      setRealizadoTickets(res.totalTickets)
      setRealizadoTm(res.ticketMedio)

      toast({
        title: 'Dados sugeridos aplicados!',
        description: `Puxado faturamento acumulado de R$ ${res.faturamentoTotal.toLocaleString('pt-BR')} (${res.diasComFechamento} fechamentos).`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao buscar fechamentos',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setBuscandoSugerido(false)
    }
  }

  const handleSalvar = async () => {
    try {
      setSalvando(true)
      await salvarMetaMensal(
        {
          loja_id: loja.id,
          ano,
          mes,
          meta_1: meta1,
          meta_2: meta2,
          meta_3: meta3,
          meta_mec: metaMec,
          meta_cacau: metaCacau,
          meta_tickets: metaTickets,
          meta_tm: metaTm,
          realizado_faturamento: realizadoFat,
          realizado_tickets: realizadoTickets,
          realizado_tm: realizadoTm,
          realizado_desconto_valor: realizadoDescVal,
          realizado_desconto_percentual: realizadoDescPerc,
          realizado_volume: realizadoVolume,
          realizado_pm: realizadoPm,
          realizado_pa: realizadoPa,
          observacoes,
          origem_dados: 'manual',
        },
        user?.id,
      )

      toast({
        title: 'Mês salvo com sucesso!',
        description: `Metas e realizados de ${MESES_NOMES[mes - 1]} / ${ano} atualizados.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar mês',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const modeloCodigo = modelo?.codigo || 'cacau_pingo'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900">
            Lançamento Mensal — {MESES_NOMES[mes - 1]} de {ano}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} • {loja.nome} — Modelo:{' '}
            <span className="font-semibold text-slate-800">{modelo?.nome || 'Padrão'}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* SEÇÃO PLANEJAMENTO (METAS) */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
              <span>Planejamento de Metas (Mês)</span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Meta 1 (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta1 || ''}
                  onChange={(e) => setMeta1(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold"
                  placeholder="0,00"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Meta 2 (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta2 || ''}
                  onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold"
                  placeholder="0,00"
                />
              </div>

              {['under_down', 'havaianas'].includes(modeloCodigo) && (
                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">Meta 3 (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={meta3 || ''}
                    onChange={(e) => setMeta3(parseFloat(e.target.value) || 0)}
                    className="text-xs h-8 font-semibold"
                    placeholder="0,00"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Meta MEC (R$)</Label>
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
                <Label className="text-xs text-slate-600">Meta Franquia / Cacau</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaCacau || ''}
                  onChange={(e) => setMetaCacau(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8"
                  placeholder="Opcional"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Meta Ticket Médio (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaTm || ''}
                  onChange={(e) => setMetaTm(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8"
                  placeholder="0,00"
                />
              </div>
            </div>
          </div>

          {/* SEÇÃO REALIZADOS */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Realizado do Mês
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePuxarFechamentos}
                disabled={buscandoSugerido}
                className="text-xs h-7 gap-1 border-slate-300 text-slate-700"
                title="Puxar valores consolidados dos fechamentos de caixa já realizados neste mês"
              >
                {buscandoSugerido ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3 text-amber-600" />
                )}
                Sugerir dos Fechamentos
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Faturamento Líquido (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={realizadoFat || ''}
                  onChange={(e) => setRealizadoFat(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-emerald-800"
                  placeholder="0,00"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Quantidade de Tickets</Label>
                <Input
                  type="number"
                  value={realizadoTickets || ''}
                  onChange={(e) => setRealizadoTickets(parseInt(e.target.value, 10) || 0)}
                  className="text-xs h-8"
                  placeholder="0"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Ticket Médio (TM) (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={realizadoTm || ''}
                  onChange={(e) => setRealizadoTm(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8"
                  placeholder="0,00"
                />
              </div>

              {/* Campos específicos Under Down */}
              {modeloCodigo === 'under_down' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Desconto Concedido (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={realizadoDescVal || ''}
                      onChange={(e) => setRealizadoDescVal(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8"
                      placeholder="0,00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">% Desconto Médio</Label>
                    <Input
                      type="number"
                      step="0.1"
                      value={realizadoDescPerc || ''}
                      onChange={(e) => setRealizadoDescPerc(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8"
                      placeholder="Ex: 5.5%"
                    />
                  </div>
                </>
              )}

              {/* Campos específicos Havaianas */}
              {modeloCodigo === 'havaianas' && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Volume Total (Pares/Peças)</Label>
                    <Input
                      type="number"
                      value={realizadoVolume || ''}
                      onChange={(e) => setRealizadoVolume(parseInt(e.target.value, 10) || 0)}
                      className="text-xs h-8"
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Preço Médio (PM) (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={realizadoPm || ''}
                      onChange={(e) => setRealizadoPm(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8"
                      placeholder="0,00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">P/A (Peças por Atendimento)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={realizadoPa || ''}
                      onChange={(e) => setRealizadoPa(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8"
                      placeholder="Ex: 1.45"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="space-y-1 border-t border-slate-100 pt-3">
            <Label className="text-xs text-slate-600">Observações do Mês</Label>
            <Input
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex: Mês com ação promocional de Páscoa / Black Friday..."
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
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
          >
            {salvando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                Salvando...
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 mr-1.5" />
                Salvar Mês
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
