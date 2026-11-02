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
import type { Loja, MetaMensal, MetaModeloOperacao } from '@/types'
import { gerarDistribuicaoDiaria } from '@/services/metas'

interface ModalDistribuicaoDiariaProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  modelo?: MetaModeloOperacao | null
  competencia: string // 'YYYY-MM'
  metaMensal?: MetaMensal | null
  onSucesso: () => void
}

export const ModalDistribuicaoDiaria: React.FC<ModalDistribuicaoDiariaProps> = ({
  open,
  onOpenChange,
  loja,
  modelo,
  competencia,
  metaMensal,
  onSucesso,
}) => {
  const { toast } = useToast()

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

  // Estados dos campos de meta conforme perfil
  const [metaMec, setMetaMec] = useState<number>(metaMensal?.meta_mec || metaMensal?.meta_1 || 0)
  const [metaCacau, setMetaCacau] = useState<number>(
    metaMensal?.meta_cacau || metaMensal?.meta_2 || 0,
  )

  // Pingo Doce (Meta 1 e Meta 2)
  const [meta1, setMeta1] = useState<number>(metaMensal?.meta_1 || 0)
  const [meta2, setMeta2] = useState<number>(metaMensal?.meta_2 || 0)

  // Under Down & Havaianas (PE, Meta 1, Meta 2, Meta 3)
  const [metaPe, setMetaPe] = useState<number>(
    ehUnderDown || ehHavaianas ? metaMensal?.meta_mec || 0 : 0,
  )
  const [meta3, setMeta3] = useState<number>(metaMensal?.meta_3 || 0)

  const [metaTm, setMetaTm] = useState<number>(metaMensal?.meta_tm || 0)
  const [metaTickets, setMetaTickets] = useState<number>(metaMensal?.meta_tickets || 0)

  const [gerando, setGerando] = useState(false)

  // Atualiza se props mudarem
  React.useEffect(() => {
    if (metaMensal) {
      if (ehCacauShow) {
        setMetaMec(metaMensal.meta_1 || metaMensal.meta_mec || 0)
        setMetaCacau(metaMensal.meta_2 || metaMensal.meta_cacau || 0)
      } else {
        setMetaMec(metaMensal.meta_mec || 0)
        setMetaCacau(metaMensal.meta_cacau || 0)
      }
      setMeta1(metaMensal.meta_1 || 0)
      setMeta2(metaMensal.meta_2 || 0)
      setMetaPe(ehUnderDown || ehHavaianas ? metaMensal.meta_mec || 0 : 0)
      setMeta3(metaMensal.meta_3 || 0)
      setMetaTm(metaMensal.meta_tm || 0)
      setMetaTickets(metaMensal.meta_tickets || 0)
    }
  }, [metaMensal, ehCacauShow, ehUnderDown, ehHavaianas])

  const handleGerar = async () => {
    // Determinar meta faturamento principal para distribuição base
    let metaFaturamentoPrincipal = 0
    if (ehCacauShow) {
      metaFaturamentoPrincipal = metaMec > 0 ? metaMec : metaCacau
    } else if (ehPingoDoce) {
      metaFaturamentoPrincipal = meta1 > 0 ? meta1 : meta2
    } else {
      // Under Down & Havaianas
      metaFaturamentoPrincipal = meta1 > 0 ? meta1 : metaPe > 0 ? metaPe : meta2
    }

    if (!metaFaturamentoPrincipal || metaFaturamentoPrincipal <= 0) {
      toast({
        title: 'Valor de meta obrigatório',
        description: ehCacauShow
          ? 'Informe a Meta MEC para distribuir as metas diárias.'
          : 'Informe a Meta 1 para distribuir as metas diárias.',
        variant: 'destructive',
      })
      return
    }

    try {
      setGerando(true)

      let opcoesPerfil = undefined
      let pMetaMec = 0
      let pMetaCacau = 0

      if (ehCacauShow) {
        pMetaMec = metaMec
        pMetaCacau = metaCacau
      } else if (ehPingoDoce) {
        opcoesPerfil = {
          meta1Mensal: meta1,
          meta2Mensal: meta2,
        }
      } else {
        // Under Down ou Havaianas
        pMetaMec = metaPe // preserva no campo meta_mec_dia para compatibilidade de schema legado
        opcoesPerfil = {
          metaPeMensal: metaPe,
          meta1Mensal: meta1,
          meta2Mensal: meta2,
          meta3Mensal: meta3,
        }
      }

      await gerarDistribuicaoDiaria(
        loja.id,
        competencia,
        metaFaturamentoPrincipal,
        pMetaMec,
        pMetaCacau,
        metaTm,
        metaTickets,
        opcoesPerfil,
      )

      toast({
        title: 'Distribuição diária gerada!',
        description: `Metas de ${competencia} distribuídas pelos dias do mês conforme o perfil ${
          ehCacauShow
            ? 'Cacau Show'
            : ehPingoDoce
              ? 'Pingo Doce'
              : ehUnderDown
                ? 'Under Down'
                : 'Havaianas'
        }.`,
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

  const perfilDescricao = ehCacauShow
    ? 'Cacau Show (Meta MEC + Meta Cacau)'
    : ehPingoDoce
      ? 'Pingo Doce (Meta 1 + Meta 2)'
      : ehUnderDown
        ? 'Under Down (PE + Meta 1 + Meta 2 + Meta 3)'
        : 'Havaianas (PE + Meta 1 + Meta 2 + Meta 3)'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-indigo-600" />
            Distribuir Metas Diárias
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} • {loja.nome} — Competência: <strong>{competencia}</strong>
            <br />
            Perfil aplicado: <span className="font-semibold text-slate-800">{perfilDescricao}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-2">
          {/* CAMPOS ESPECÍFICOS POR PERFIL */}

          {/* 1. CACAU SHOW: Meta MEC + Meta Cacau */}
          {ehCacauShow && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-amber-950">
                  Meta MEC (R$) <span className="text-rose-600">*</span>
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaMec || ''}
                  onChange={(e) => setMetaMec(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-amber-900"
                  placeholder="Ex: 120000.00"
                />
                {metaMec > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(metaMec)}</span>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-amber-950">
                  Meta Cacau / Franquia (R$)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaCacau || ''}
                  onChange={(e) => setMetaCacau(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-amber-900"
                  placeholder="Ex: 130000.00"
                />
                {metaCacau > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(metaCacau)}</span>
                )}
              </div>
            </div>
          )}

          {/* 2. PINGO DOCE: Meta 1 + Meta 2 */}
          {ehPingoDoce && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">
                  Meta 1 (R$) <span className="text-rose-600">*</span>
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta1 || ''}
                  onChange={(e) => setMeta1(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                  placeholder="Ex: 60000.00"
                />
                {meta1 > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(meta1)}</span>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 2 (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta2 || ''}
                  onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                  placeholder="Ex: 65000.00"
                />
                {meta2 > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(meta2)}</span>
                )}
              </div>
            </div>
          )}

          {/* 3. UNDER DOWN & HAVAIANAS: PE + Meta 1 + Meta 2 + Meta 3 */}
          {(ehUnderDown || ehHavaianas) && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-blue-900">
                  PE — Ponto Equilíbrio (R$)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={metaPe || ''}
                  onChange={(e) => setMetaPe(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-blue-900"
                  placeholder="Ex: 110000.00"
                />
                {metaPe > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(metaPe)}</span>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-emerald-900">
                  Meta 1 (R$) <span className="text-rose-600">*</span>
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta1 || ''}
                  onChange={(e) => setMeta1(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-emerald-900"
                  placeholder="Ex: 130000.00"
                />
                {meta1 > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(meta1)}</span>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 2 (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta2 || ''}
                  onChange={(e) => setMeta2(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                  placeholder="Ex: 135000.00"
                />
                {meta2 > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(meta2)}</span>
                )}
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-800">Meta 3 (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={meta3 || ''}
                  onChange={(e) => setMeta3(parseFloat(e.target.value) || 0)}
                  className="text-xs h-8 font-semibold text-slate-900"
                  placeholder="Ex: 140000.00"
                />
                {meta3 > 0 && (
                  <span className="text-[11px] text-slate-500 block">{formatBRL(meta3)}</span>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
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
            <span className="font-semibold text-slate-800 block">
              Como é feito o rateio diário:
            </span>
            <p>
              1. <strong>Pesos por dia da semana da loja</strong>: aplica os pesos configurados no
              cadastro da loja (ex.: peso diferenciado para sábado, domingo ou uniforme padrão).
            </p>
            <p>
              2. <strong>Regras de funcionamento</strong>: Lojas de rua fecham aos domingos e
              feriados (peso zero no rateio), exceto com abertura de campanha; Lojas de shopping
              funcionam todos os dias.
            </p>
            <p>
              3. Divisão proporcional dos tipos de meta da loja entre os dias abertos e
              sincronização automática dos fechamentos já realizados.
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
