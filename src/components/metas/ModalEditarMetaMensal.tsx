import React, { useState, useEffect } from 'react'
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

  // Determina o perfil exato da loja conforme diretriz do Grupo MeC:
  // - Cacau Show (L1, L2, L5, L7, L8): META MEC e META CACAU
  // - Pingo Doce (L6, L11): META 1 e META 2
  // - Under Down (L3): PE, META 1, META 2, META 3, Desconto R$, Desconto %
  // - Havaianas (L4, L9, L10): PE, META 1, META 2, META 3, Volume/PIN, PM, P/A
  const codLojaLimpo = (loja.codigo || '').toUpperCase()
  const nomeLojaLimpo = (loja.nome || '').toUpperCase()
  const segmentoLojaLimpo = (loja.segmento || '').toUpperCase()

  const ehPingoDoce =
    ['LOJA 06', 'LOJA 6', 'L06', 'L6', 'LOJA 11', 'L11'].some((c) => codLojaLimpo.includes(c)) ||
    nomeLojaLimpo.includes('PINGO DOCE') ||
    segmentoLojaLimpo.includes('PINGO DOCE')

  const ehUnderDown =
    ['LOJA 03', 'LOJA 3', 'L03', 'L3'].some((c) => codLojaLimpo.includes(c)) ||
    nomeLojaLimpo.includes('UNDER DOWN') ||
    segmentoLojaLimpo.includes('UNDER DOWN') ||
    codLojaLimpo.includes('CANAIS') ||
    nomeLojaLimpo.includes('CANAIS') ||
    modelo?.codigo === 'under_down'

  const ehHavaianas =
    ['LOJA 04', 'LOJA 4', 'L04', 'L4', 'LOJA 09', 'LOJA 9', 'L09', 'L9', 'LOJA 10', 'L10'].some(
      (c) => codLojaLimpo.includes(c),
    ) ||
    nomeLojaLimpo.includes('HAVAIANAS') ||
    segmentoLojaLimpo.includes('HAVAIANAS') ||
    modelo?.codigo === 'havaianas'

  const ehCacauShow = !ehPingoDoce && !ehUnderDown && !ehHavaianas

  useEffect(() => {
    if (metaExistente) {
      setMeta1(metaExistente.meta_1 || 0)
      setMeta2(metaExistente.meta_2 || 0)
      setMeta3(metaExistente.meta_3 || 0)

      if (ehCacauShow) {
        // Nas lojas Cacau Show: Meta MEC = meta_1, Meta Cacau = meta_2
        setMetaMec(metaExistente.meta_mec || metaExistente.meta_1 || 0)
        setMetaCacau(metaExistente.meta_cacau || metaExistente.meta_2 || 0)
      } else if (ehUnderDown || ehHavaianas) {
        // Nas lojas Under Down e Havaianas: PE é sempre derivado (95% da Meta 1)
        const m1 = metaExistente.meta_1 || 0
        setMetaMec(m1 > 0 ? Math.round(m1 * 0.95 * 100) / 100 : metaExistente.meta_mec || 0)
        setMetaCacau(metaExistente.meta_cacau || 0)
      } else {
        setMetaMec(metaExistente.meta_mec || 0)
        setMetaCacau(metaExistente.meta_cacau || 0)
      }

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
  }, [metaExistente, open, ehCacauShow, ehUnderDown, ehHavaianas])

  // Atualização em tempo real de Meta 1 para Under Down e Havaianas (PE = 95% da Meta 1)
  const handleMeta1Change = (val: number) => {
    setMeta1(val)
    if (ehUnderDown || ehHavaianas) {
      setMetaMec(val > 0 ? Math.round(val * 0.95 * 100) / 100 : 0)
    }
  }

  // Atualização dos realizados com cálculo automático de TM, PM, PA
  const handleRealizadoFatChange = (val: number) => {
    setRealizadoFat(val)
    if (ehUnderDown || ehHavaianas) {
      if (realizadoTickets > 0) {
        setRealizadoTm(Math.round((val / realizadoTickets) * 100) / 100)
      }
      if (ehHavaianas && realizadoVolume > 0) {
        setRealizadoPm(Math.round((val / realizadoVolume) * 100) / 100)
      }
    }
  }

  const handleRealizadoTicketsChange = (val: number) => {
    setRealizadoTickets(val)
    if (ehUnderDown || ehHavaianas) {
      if (val > 0 && realizadoFat > 0) {
        setRealizadoTm(Math.round((realizadoFat / val) * 100) / 100)
      } else if (val === 0) {
        setRealizadoTm(0)
      }
      if (ehHavaianas) {
        if (val > 0 && realizadoVolume > 0) {
          setRealizadoPa(Math.round((realizadoVolume / val) * 100) / 100)
        } else if (val === 0) {
          setRealizadoPa(0)
        }
      }
    }
  }

  const handleRealizadoVolumeChange = (val: number) => {
    setRealizadoVolume(val)
    if (ehHavaianas) {
      if (val > 0 && realizadoFat > 0) {
        setRealizadoPm(Math.round((realizadoFat / val) * 100) / 100)
      } else if (val === 0) {
        setRealizadoPm(0)
      }
      if (realizadoTickets > 0 && val > 0) {
        setRealizadoPa(Math.round((val / realizadoTickets) * 100) / 100)
      } else if (realizadoTickets === 0 || val === 0) {
        setRealizadoPa(0)
      }
    }
  }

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

      if (ehUnderDown || ehHavaianas) {
        const tmAuto =
          res.totalTickets > 0
            ? Math.round((res.faturamentoTotal / res.totalTickets) * 100) / 100
            : 0
        setRealizadoTm(tmAuto)
        if (ehHavaianas && realizadoVolume > 0) {
          setRealizadoPm(Math.round((res.faturamentoTotal / realizadoVolume) * 100) / 100)
          if (res.totalTickets > 0) {
            setRealizadoPa(Math.round((realizadoVolume / res.totalTickets) * 100) / 100)
          }
        }
      } else {
        setRealizadoTm(res.ticketMedio)
      }

      const detalheOrigem =
        res.diasAuditados === res.diasComFechamento
          ? 'fonte: auditoria oficial'
          : res.diasAuditados > 0
            ? `${res.diasAuditados}/${res.diasComFechamento} auditados`
            : 'bruto — pendente de auditoria'

      toast({
        title: 'Dados sugeridos aplicados!',
        description: `Puxado faturamento acumulado de R$ ${res.faturamentoTotal.toLocaleString('pt-BR')} (${res.diasComFechamento} fechamentos • ${detalheOrigem}).`,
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

      // Sincroniza meta_1 e meta_2 com meta_mec e meta_cacau para Cacau Show
      const m1Final = ehCacauShow ? metaMec || meta1 : meta1
      const m2Final = ehCacauShow ? metaCacau || meta2 : meta2
      const mMecFinal = ehCacauShow
        ? metaMec || meta1
        : ehUnderDown || ehHavaianas
          ? Math.round(m1Final * 0.95 * 100) / 100
          : metaMec
      const mCacauFinal = ehCacauShow ? metaCacau || meta2 : metaCacau

      // Derivados automáticos para Havaianas e Under Down
      let tmFinal = realizadoTm
      let pmFinal = realizadoPm
      let paFinal = realizadoPa

      if (ehUnderDown || ehHavaianas) {
        tmFinal =
          realizadoTickets > 0 && realizadoFat > 0
            ? Math.round((realizadoFat / realizadoTickets) * 100) / 100
            : 0
      }
      if (ehHavaianas) {
        pmFinal =
          realizadoVolume > 0 && realizadoFat > 0
            ? Math.round((realizadoFat / realizadoVolume) * 100) / 100
            : 0
        paFinal =
          realizadoTickets > 0 && realizadoVolume > 0
            ? Math.round((realizadoVolume / realizadoTickets) * 100) / 100
            : 0
      }

      await salvarMetaMensal(
        {
          loja_id: loja.id,
          ano,
          mes,
          meta_1: m1Final,
          meta_2: m2Final,
          meta_3: meta3,
          meta_mec: mMecFinal,
          meta_cacau: mCacauFinal,
          meta_tickets: metaTickets,
          meta_tm: metaTm,
          realizado_faturamento: realizadoFat,
          realizado_tickets: realizadoTickets,
          realizado_tm: tmFinal,
          realizado_desconto_valor: realizadoDescVal,
          realizado_desconto_percentual: realizadoDescPerc,
          realizado_volume: realizadoVolume,
          realizado_pm: pmFinal,
          realizado_pa: paFinal,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900">
            Lançamento Mensal — {MESES_NOMES[mes - 1]} de {ano}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} — {loja.nome} • Perfil:{' '}
            <span className="font-semibold text-slate-800">
              {ehCacauShow
                ? 'Cacau Show (Meta MEC e Meta Cacau)'
                : ehPingoDoce
                  ? 'Pingo Doce (Meta 1 e Meta 2)'
                  : ehUnderDown
                    ? 'Under Down (PE, Meta 1, 2, 3 e Descontos)'
                    : 'Havaianas (PE, Meta 1, 2, 3, Volume, PM e P/A)'}
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* SEÇÃO PLANEJAMENTO (METAS ESPECÍFICAS DO PERFIL DA LOJA) */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
              <span>Planejamento de Metas (Mês)</span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {/* CACAU SHOW: META MEC e META CACAU */}
              {ehCacauShow && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">Meta MEC (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={metaMec || ''}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0
                        setMetaMec(val)
                        // Para compatibilidade, preenche meta1 se meta1 não estiver definida
                        if (!meta1 || meta1 === 0) setMeta1(val)
                      }}
                      className="text-xs h-8 font-semibold text-amber-900"
                      placeholder="0,00"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">
                      Meta Cacau / Franquia (R$)
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={metaCacau || ''}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0
                        setMetaCacau(val)
                        if (!meta2 || meta2 === 0) setMeta2(val)
                      }}
                      className="text-xs h-8 font-semibold text-amber-900"
                      placeholder="0,00"
                    />
                  </div>
                </>
              )}

              {/* PINGO DOCE: META 1 e META 2 */}
              {ehPingoDoce && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">Meta 1 (R$)</Label>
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
                    <Label className="text-xs text-slate-600 font-semibold">Meta 2 (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={meta2 || ''}
                      onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8 font-semibold"
                      placeholder="0,00"
                    />
                  </div>
                </>
              )}

              {/* UNDER DOWN E HAVAIANAS: PE, META 1, META 2, META 3 */}
              {(ehUnderDown || ehHavaianas) && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">
                      PE — Ponto de Equilíbrio (95% da Meta 1)
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={metaMec || ''}
                      readOnly
                      disabled
                      className="text-xs h-8 font-semibold text-blue-900 bg-slate-50 cursor-not-allowed"
                      placeholder="Calculado (95% Meta 1)"
                    />
                    <span className="text-[10px] text-blue-600 block">
                      Derivado automático = 95% da Meta 1
                    </span>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">Meta 1 (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={meta1 || ''}
                      onChange={(e) => handleMeta1Change(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8 font-semibold"
                      placeholder="0,00"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">Meta 2 (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={meta2 || ''}
                      onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8 font-semibold"
                      placeholder="0,00"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-semibold">Meta 3 (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={meta3 || ''}
                      onChange={(e) => setMeta3(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8 font-semibold"
                      placeholder="0,00"
                    />
                  </div>
                </>
              )}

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
                  onChange={(e) => handleRealizadoFatChange(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-emerald-800"
                  placeholder="0,00"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Quantidade de Tickets</Label>
                <Input
                  type="number"
                  value={realizadoTickets || ''}
                  onChange={(e) => handleRealizadoTicketsChange(parseInt(e.target.value, 10) || 0)}
                  className="text-xs h-8"
                  placeholder="0"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-600">
                  {ehUnderDown || ehHavaianas
                    ? 'Ticket Médio (TM) (Auto)'
                    : 'Ticket Médio (TM) (R$)'}
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={realizadoTm || ''}
                  onChange={(e) => setRealizadoTm(parseFloat(e.target.value) || 0)}
                  readOnly={ehUnderDown || ehHavaianas}
                  disabled={ehUnderDown || ehHavaianas}
                  className={`text-xs h-8 ${ehUnderDown || ehHavaianas ? 'bg-slate-50 cursor-not-allowed font-medium' : ''}`}
                  placeholder="0,00"
                />
              </div>

              {/* Campos específicos Under Down (Desconto R$ e Desconto %) */}
              {ehUnderDown && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-medium">Desconto R$</Label>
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
                    <Label className="text-xs text-slate-600 font-medium">% Desconto</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={realizadoDescPerc || ''}
                      onChange={(e) => setRealizadoDescPerc(parseFloat(e.target.value) || 0)}
                      className="text-xs h-8"
                      placeholder="Ex: 5.5%"
                    />
                  </div>
                </>
              )}

              {/* Campos específicos Havaianas (Volume/PIN, PM e P/A) */}
              {ehHavaianas && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-medium">
                      Volume / PIN (Pares/Peças)
                    </Label>
                    <Input
                      type="number"
                      value={realizadoVolume || ''}
                      onChange={(e) =>
                        handleRealizadoVolumeChange(parseInt(e.target.value, 10) || 0)
                      }
                      className="text-xs h-8"
                      placeholder="0"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-medium">
                      Preço Médio (PM) (Auto)
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={realizadoPm || ''}
                      readOnly
                      disabled
                      className="text-xs h-8 bg-slate-50 cursor-not-allowed font-medium"
                      placeholder="0,00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600 font-medium">P/A (Auto)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={realizadoPa || ''}
                      readOnly
                      disabled
                      className="text-xs h-8 bg-slate-50 cursor-not-allowed font-medium"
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
