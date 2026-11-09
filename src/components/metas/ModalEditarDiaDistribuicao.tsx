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
import { Edit2, RefreshCw, Save, Trash2 } from 'lucide-react'
import type { MetaDistribuicaoDiaria, Loja, MetaModeloOperacao } from '@/types'
import { atualizarDiaDistribuicao } from '@/services/metas'
import { useAuth } from '@/contexts/AuthContext'

interface ModalEditarDiaDistribuicaoProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  modelo?: MetaModeloOperacao | null
  diaItem: MetaDistribuicaoDiaria | null
  onSucesso: () => void
}

export const ModalEditarDiaDistribuicao: React.FC<ModalEditarDiaDistribuicaoProps> = ({
  open,
  onOpenChange,
  loja,
  modelo,
  diaItem,
  onSucesso,
}) => {
  const { toast } = useToast()
  const { user, perfil, isAdmin } = useAuth()

  // Permissões: Administrador, Financeiro e Auxiliar Financeiro podem editar/limpar realizado manualmente
  const perfilNome = (user?.perfil || perfil || '').toLowerCase().trim()
  const podeEditarRealizado =
    isAdmin ||
    perfilNome === 'administrador' ||
    perfilNome.includes('admin') ||
    perfilNome.includes('financeiro') ||
    perfilNome.includes('auxiliar financeiro')

  // Classificação do perfil da loja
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

  // Campos por perfil
  const [metaFat, setMetaFat] = useState<number>(0)
  const [metaMec, setMetaMec] = useState<number>(0)
  const [metaCacau, setMetaCacau] = useState<number>(0)
  const [metaPe, setMetaPe] = useState<number>(0)
  const [meta1, setMeta1] = useState<number>(0)
  const [meta2, setMeta2] = useState<number>(0)
  const [meta3, setMeta3] = useState<number>(0)
  const [metaTm, setMetaTm] = useState<number>(0)
  const [metaTickets, setMetaTickets] = useState<number>(0)

  const [realFat, setRealFat] = useState<number>(0)
  const [realTickets, setRealTickets] = useState<number>(0)
  const [realTm, setRealTm] = useState<number>(0)
  const [observacao, setObservacao] = useState<string>('')

  const [salvando, setSalvando] = useState(false)
  const [limpando, setLimpando] = useState(false)

  // Recalcular TM realizada derivada automaticamente quando faturamento ou tickets mudam
  const recalcularTmRealizada = (novoFat: number, novosTickets: number) => {
    if (novosTickets > 0 && novoFat > 0) {
      const tmDerivada = Math.round((novoFat / novosTickets) * 100) / 100
      setRealTm(tmDerivada)
    } else {
      setRealTm(0)
    }
  }

  React.useEffect(() => {
    if (diaItem) {
      setMetaFat(diaItem.meta_faturamento_dia || 0)
      if (ehCacauShow) {
        setMetaMec(diaItem.meta_mec_dia || diaItem.meta_1_dia || diaItem.meta_faturamento_dia || 0)
        setMetaCacau(diaItem.meta_cacau_dia || diaItem.meta_2_dia || 0)
      } else {
        setMetaMec(diaItem.meta_mec_dia || 0)
        setMetaCacau(diaItem.meta_cacau_dia || 0)
      }
      const m1Inicial =
        diaItem.meta_1_dia ||
        (ehPingoDoce
          ? diaItem.meta_faturamento_dia || 0
          : diaItem.meta_1_dia || diaItem.meta_faturamento_dia || 0)
      setMeta1(m1Inicial)
      if (ehUnderDown || ehHavaianas) {
        setMetaPe(m1Inicial > 0 ? Math.round(m1Inicial * 0.95 * 100) / 100 : 0)
      } else {
        setMetaPe(diaItem.meta_pe_dia || 0)
      }
      setMeta2(diaItem.meta_2_dia || 0)
      setMeta3(diaItem.meta_3_dia || 0)
      setMetaTm(diaItem.meta_tm_dia || 0)
      setMetaTickets(diaItem.meta_tickets_dia || 0)

      const fatInicial = diaItem.realizado_faturamento_dia || 0
      const tksInicial = diaItem.realizado_tickets_dia || 0
      setRealFat(fatInicial)
      setRealTickets(tksInicial)

      if (diaItem.realizado_tm_dia !== undefined && diaItem.realizado_tm_dia > 0) {
        setRealTm(diaItem.realizado_tm_dia)
      } else if (tksInicial > 0 && fatInicial > 0) {
        setRealTm(Math.round((fatInicial / tksInicial) * 100) / 100)
      } else {
        setRealTm(0)
      }

      setObservacao(diaItem.observacao || '')
    }
  }, [diaItem, open, ehUnderDown, ehHavaianas, ehPingoDoce, ehCacauShow])

  const handleSalvar = async () => {
    if (!diaItem?.id) return

    try {
      setSalvando(true)

      const tmFinal =
        realTickets > 0 && realFat > 0 ? Math.round((realFat / realTickets) * 100) / 100 : 0

      const payload: Partial<MetaDistribuicaoDiaria> = {
        meta_faturamento_dia: metaFat,
        meta_tm_dia: metaTm,
        meta_tickets_dia: metaTickets,
        realizado_faturamento_dia: realFat,
        realizado_tickets_dia: realTickets,
        realizado_tm_dia: tmFinal,
        origem_realizado: 'manual',
        observacao,
      }

      if (ehCacauShow) {
        payload.meta_mec_dia = metaMec
        payload.meta_cacau_dia = metaCacau
        payload.meta_faturamento_dia = metaMec > 0 ? metaMec : metaFat
      } else if (ehPingoDoce) {
        payload.meta_1_dia = meta1
        payload.meta_2_dia = meta2
        payload.meta_faturamento_dia = meta1 > 0 ? meta1 : metaFat
      } else {
        // Under Down ou Havaianas: PE sempre 95% da Meta 1
        const peCalculado = meta1 > 0 ? Math.round(meta1 * 0.95 * 100) / 100 : 0
        payload.meta_pe_dia = peCalculado
        payload.meta_1_dia = meta1
        payload.meta_2_dia = meta2
        payload.meta_3_dia = meta3
        payload.meta_mec_dia = peCalculado // compatibilidade de schema legado
        payload.meta_faturamento_dia = meta1 > 0 ? meta1 : peCalculado > 0 ? peCalculado : metaFat
      }

      await atualizarDiaDistribuicao(diaItem.id, payload, {
        usuarioId: user?.id,
        justificativa: `Edição manual do dia ${diaItem.dia_mes} em ${loja.codigo} (${dataFormatada}): Realizado Fat R$ ${realFat.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}, Tickets ${realTickets}, TM R$ ${tmFinal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
      })

      toast({
        title: 'Dia atualizado com sucesso!',
        description: `Metas e realizado do dia ${diaItem.dia_mes} foram gravados com trilha de auditoria.`,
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

  const handleLimparRealizado = async () => {
    if (!diaItem?.id) return

    if (
      !window.confirm(
        `Tem certeza que deseja zerar o realizado do dia ${diaItem.dia_mes} (${dataFormatada})? Esta ação zera faturamento, tickets e TM do dia e grava auditoria.`,
      )
    ) {
      return
    }

    try {
      setLimpando(true)

      const payload: Partial<MetaDistribuicaoDiaria> = {
        realizado_faturamento_dia: 0,
        realizado_tickets_dia: 0,
        realizado_tm_dia: 0,
        origem_realizado: 'manual',
      }

      await atualizarDiaDistribuicao(diaItem.id, payload, {
        usuarioId: user?.id,
        limpeza: true,
        justificativa: `Limpeza manual do realizado do dia ${diaItem.dia_mes} em ${loja.codigo} (${dataFormatada}) zerando faturamento, tickets e TM`,
      })

      setRealFat(0)
      setRealTickets(0)
      setRealTm(0)

      toast({
        title: 'Realizado do dia limpo com sucesso!',
        description: `Os valores de realizado do dia ${diaItem.dia_mes} foram zerados e auditados.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao limpar realizado do dia',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setLimpando(false)
    }
  }

  const dataFormatada = diaItem?.data
    ? diaItem.data.substring(0, 10).split('-').reverse().join('/')
    : ''

  const perfilDescricao = ehCacauShow
    ? 'Cacau Show (Meta MEC + Meta Cacau)'
    : ehPingoDoce
      ? 'Pingo Doce (Meta 1 + Meta 2)'
      : ehUnderDown
        ? 'Under Down (PE + Meta 1 + Meta 2 + Meta 3)'
        : 'Havaianas (PE + Meta 1 + Meta 2 + Meta 3)'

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
            <br />
            Perfil: <span className="font-semibold text-slate-700">{perfilDescricao}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-2">
          {/* CACAU SHOW: Meta MEC e Meta Cacau */}
          {ehCacauShow && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-amber-950">Meta MEC do Dia (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaMec || ''}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value) || 0
                    setMetaMec(v)
                    setMetaFat(v)
                  }}
                  className="text-xs h-8 font-semibold text-amber-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-amber-950">
                  Meta Cacau do Dia (R$)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaCacau || ''}
                  onChange={(e) => setMetaCacau(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-amber-900"
                />
              </div>
            </div>
          )}

          {/* PINGO DOCE: Meta 1 e Meta 2 */}
          {ehPingoDoce && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 1 do Dia (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta1 || ''}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value) || 0
                    setMeta1(v)
                    setMetaFat(v)
                  }}
                  className="text-xs h-8 font-semibold text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 2 do Dia (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta2 || ''}
                  onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                />
              </div>
            </div>
          )}

          {/* UNDER DOWN & HAVAIANAS: PE, Meta 1, Meta 2, Meta 3 */}
          {(ehUnderDown || ehHavaianas) && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-blue-900">
                  PE do Dia (95% Meta 1)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaPe || ''}
                  readOnly
                  disabled
                  className="text-xs h-8 font-semibold text-blue-900 bg-slate-50 cursor-not-allowed"
                />
                <span className="text-[10px] text-blue-600 block">Derivado: 95% da Meta 1</span>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-emerald-900">Meta 1 do Dia (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta1 || ''}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value) || 0
                    setMeta1(v)
                    setMetaFat(v)
                    setMetaPe(v > 0 ? Math.round(v * 0.95 * 100) / 100 : 0)
                  }}
                  className="text-xs h-8 font-semibold text-emerald-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 2 do Dia (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta2 || ''}
                  onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 3 do Dia (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta3 || ''}
                  onChange={(e) => setMeta3(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-slate-600">Meta TM (R$)</Label>
                {(!metaTm || metaTm === 0) && (
                  <span className="text-[10px] text-slate-400 font-normal">
                    {(diaItem as any)?.textoApoioTmTickets || 'sem histórico 2025'}
                  </span>
                )}
              </div>
              <Input
                type="number"
                step="0.01"
                value={metaTm || ''}
                onChange={(e) => setMetaTm(parseFloat(e.target.value) || 0)}
                className="text-xs h-8"
                placeholder={
                  !metaTm || metaTm === 0
                    ? (diaItem as any)?.textoApoioTmTickets || 'sem histórico 2025'
                    : '0,00'
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-slate-600">Meta Tickets (Qtd)</Label>
                {(!metaTickets || metaTickets === 0) && (
                  <span className="text-[10px] text-slate-400 font-normal">
                    {(diaItem as any)?.textoApoioTmTickets || 'sem histórico 2025'}
                  </span>
                )}
              </div>
              <Input
                type="number"
                value={metaTickets || ''}
                onChange={(e) => setMetaTickets(parseInt(e.target.value, 10) || 0)}
                className="text-xs h-8"
                placeholder={
                  !metaTickets || metaTickets === 0
                    ? (diaItem as any)?.textoApoioTmTickets || 'sem histórico 2025'
                    : '0'
                }
              />
            </div>
          </div>
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 block">Realizado do Dia</span>
              {podeEditarRealizado && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleLimparRealizado}
                  disabled={salvando || limpando}
                  className="h-6 text-[11px] px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200"
                  title="Zera faturamento, tickets e ticket médio deste dia com registro em auditoria"
                >
                  <Trash2 className="w-3 h-3 mr-1 text-rose-500" />
                  {limpando ? 'Limpando...' : 'Limpar realizado do dia'}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px] text-slate-600">Faturamento (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  disabled={!podeEditarRealizado}
                  value={realFat || ''}
                  onChange={(e) => {
                    const novoFat = parseFloat(e.target.value) || 0
                    setRealFat(novoFat)
                    recalcularTmRealizada(novoFat, realTickets)
                  }}
                  className="text-xs h-8 font-semibold text-emerald-800 disabled:opacity-60"
                  placeholder="0,00"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-slate-600">Tickets</Label>
                <Input
                  type="number"
                  disabled={!podeEditarRealizado}
                  value={realTickets || ''}
                  onChange={(e) => {
                    const novosTickets = parseInt(e.target.value, 10) || 0
                    setRealTickets(novosTickets)
                    recalcularTmRealizada(realFat, novosTickets)
                  }}
                  className="text-xs h-8 disabled:opacity-60"
                  placeholder="0"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-slate-600">TM (R$) [Derivada]</Label>
                <Input
                  type="number"
                  step="0.01"
                  readOnly
                  disabled
                  value={realTm || ''}
                  className="text-xs h-8 bg-slate-50 text-slate-700 cursor-not-allowed font-medium"
                  placeholder="0,00"
                  title="Ticket Médio derivado automaticamente de Faturamento ÷ Tickets"
                />
              </div>
            </div>
            <div className="text-[10px] text-slate-500">
              TM Realizada é derivada automaticamente (Faturamento ÷ Tickets) ao preencher os
              campos.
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
            disabled={salvando || limpando}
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
