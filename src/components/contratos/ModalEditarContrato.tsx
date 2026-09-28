import React, { useState, useEffect } from 'react'
import type { ContratoLocacao, Loja, TipoReajusteContrato } from '@/types'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { salvarContratoLocacao } from '@/services/contratosLocacao'

interface ModalEditarContratoProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  contrato: ContratoLocacao | null
  loja: Loja | null
  onSalvo: () => void
}

export const ModalEditarContrato: React.FC<ModalEditarContratoProps> = ({
  open,
  onOpenChange,
  contrato,
  loja,
  onSalvo,
}) => {
  const { toast } = useToast()
  const [salvando, setSalvando] = useState(false)

  const [metragem, setMetragem] = useState<string>('')
  const [tipoReajuste, setTipoReajuste] = useState<TipoReajusteContrato>('percentual_fixo')
  const [indiceReajuste, setIndiceReajuste] = useState<string>('')
  const [percentualReajuste, setPercentualReajuste] = useState<string>('')
  const [mesBaseReajuste, setMesBaseReajuste] = useState<string>('')
  const [aluguelMinimo, setAluguelMinimo] = useState<string>('')
  const [aluguelM2Inicial, setAluguelM2Inicial] = useState<string>('')
  const [dataInicio, setDataInicio] = useState<string>('')
  const [dataVencimento, setDataVencimento] = useState<string>('')
  const [dataNegociacao, setDataNegociacao] = useState<string>('')
  const [reajuste1, setReajuste1] = useState<string>('')
  const [reajuste2, setReajuste2] = useState<string>('')
  const [reajuste3, setReajuste3] = useState<string>('')
  const [reajuste4, setReajuste4] = useState<string>('')
  const [reajuste5, setReajuste5] = useState<string>('')
  const [observacoes, setObservacoes] = useState<string>('')

  useEffect(() => {
    if (contrato && open) {
      setMetragem(
        contrato.metragem !== undefined && contrato.metragem !== null
          ? String(contrato.metragem)
          : '',
      )
      setTipoReajuste(
        contrato.tipo_reajuste || (contrato.indice_reajuste ? 'indice' : 'percentual_fixo'),
      )
      setIndiceReajuste(contrato.indice_reajuste || '')
      setPercentualReajuste(
        contrato.percentual_reajuste !== undefined && contrato.percentual_reajuste !== null
          ? String(contrato.percentual_reajuste * 100) // exibe em % ex: 4%
          : '',
      )
      setMesBaseReajuste(contrato.mes_base_reajuste || '')
      setAluguelMinimo(
        contrato.aluguel_minimo !== undefined && contrato.aluguel_minimo !== null
          ? String(contrato.aluguel_minimo)
          : '',
      )
      setAluguelM2Inicial(
        contrato.aluguel_m2_inicial !== undefined && contrato.aluguel_m2_inicial !== null
          ? String(contrato.aluguel_m2_inicial)
          : '',
      )
      setDataInicio(contrato.data_inicio ? contrato.data_inicio.split('T')[0] : '')
      setDataVencimento(contrato.data_vencimento ? contrato.data_vencimento.split('T')[0] : '')
      setDataNegociacao(
        contrato.data_negociacao_renovatoria
          ? contrato.data_negociacao_renovatoria.split('T')[0]
          : '',
      )
      setReajuste1(
        contrato.reajuste_1 !== undefined && contrato.reajuste_1 !== null
          ? String(contrato.reajuste_1)
          : '',
      )
      setReajuste2(
        contrato.reajuste_2 !== undefined && contrato.reajuste_2 !== null
          ? String(contrato.reajuste_2)
          : '',
      )
      setReajuste3(
        contrato.reajuste_3 !== undefined && contrato.reajuste_3 !== null
          ? String(contrato.reajuste_3)
          : '',
      )
      setReajuste4(
        contrato.reajuste_4 !== undefined && contrato.reajuste_4 !== null
          ? String(contrato.reajuste_4)
          : '',
      )
      setReajuste5(
        contrato.reajuste_5 !== undefined && contrato.reajuste_5 !== null
          ? String(contrato.reajuste_5)
          : '',
      )
      setObservacoes(contrato.observacoes || '')
    } else {
      setMetragem('')
      setTipoReajuste('percentual_fixo')
      setIndiceReajuste('')
      setPercentualReajuste('')
      setMesBaseReajuste('')
      setAluguelMinimo('')
      setAluguelM2Inicial('')
      setDataInicio('')
      setDataVencimento('')
      setDataNegociacao('')
      setReajuste1('')
      setReajuste2('')
      setReajuste3('')
      setReajuste4('')
      setReajuste5('')
      setObservacoes('')
    }
  }, [contrato, open])

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!loja?.id) {
      toast({
        title: 'Loja inválida',
        description: 'Selecione uma loja para salvar o contrato.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)

      const numOrNull = (v: string) => {
        if (!v || v.trim() === '') return undefined
        const n = parseFloat(v.replace(',', '.'))
        return isNaN(n) ? undefined : n
      }

      const percNum = numOrNull(percentualReajuste)
      const percFinal = percNum !== undefined ? percNum / 100 : undefined // guarda 0.04

      const payload: Partial<ContratoLocacao> & { loja_id: string } = {
        id: contrato?.id || undefined,
        loja_id: loja.id,
        metragem: numOrNull(metragem),
        tipo_reajuste: tipoReajuste,
        indice_reajuste: tipoReajuste === 'indice' ? indiceReajuste.trim() : '',
        percentual_reajuste: tipoReajuste === 'percentual_fixo' ? percFinal : undefined,
        mes_base_reajuste: mesBaseReajuste.trim(),
        aluguel_minimo: numOrNull(aluguelMinimo),
        aluguel_m2_inicial: numOrNull(aluguelM2Inicial),
        data_inicio: dataInicio ? dataInicio : undefined,
        data_vencimento: dataVencimento ? dataVencimento : undefined,
        data_negociacao_renovatoria: dataNegociacao ? dataNegociacao : undefined,
        reajuste_1: numOrNull(reajuste1),
        reajuste_2: numOrNull(reajuste2),
        reajuste_3: numOrNull(reajuste3),
        reajuste_4: numOrNull(reajuste4),
        reajuste_5: numOrNull(reajuste5),
        origem_dados: contrato?.origem_dados || 'manual',
        observacoes: observacoes.trim(),
      }

      await salvarContratoLocacao(payload)

      toast({
        title: 'Contrato salvo com sucesso',
        description: `Informações de locação de ${loja.codigo} - ${loja.nome} atualizadas.`,
      })
      onSalvo()
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao salvar contrato:', err)
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Ocorreu um erro ao gravar o contrato.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            {contrato?.id ? 'Editar Contrato de Locação' : 'Cadastrar Contrato de Locação'}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja ? `${loja.codigo} - ${loja.nome} (${loja.cidade})` : 'Selecione a loja'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-4 text-xs">
          {/* Seção 1: Dados Gerais do Imóvel */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
            <h4 className="font-semibold text-slate-800 text-[11px] uppercase tracking-wider">
              1. Dados do Imóvel e Reajuste
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="metragem" className="text-xs text-slate-700">
                  Metragem (m²)
                </Label>
                <Input
                  id="metragem"
                  type="number"
                  step="0.01"
                  placeholder="Ex: 95.77"
                  value={metragem}
                  onChange={(e) => setMetragem(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-slate-700">Tipo de Reajuste</Label>
                <Select
                  value={tipoReajuste}
                  onValueChange={(val: TipoReajusteContrato) => setTipoReajuste(val)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Selecione o tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentual_fixo">Percentual Fixo (% a.a.)</SelectItem>
                    <SelectItem value="indice">Índice Econômico</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {tipoReajuste === 'percentual_fixo' ? (
                <div className="space-y-1">
                  <Label htmlFor="percentual" className="text-xs text-slate-700">
                    Percentual Fixo (%)
                  </Label>
                  <Input
                    id="percentual"
                    type="number"
                    step="0.01"
                    placeholder="Ex: 4 ou 5"
                    value={percentualReajuste}
                    onChange={(e) => setPercentualReajuste(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="indice" className="text-xs text-slate-700">
                    Nome do Índice
                  </Label>
                  <Input
                    id="indice"
                    placeholder="Ex: IPCA, IGP-DI ou IGP-M"
                    value={indiceReajuste}
                    onChange={(e) => setIndiceReajuste(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="mesBase" className="text-xs text-slate-700">
                  Mês Base Reajuste
                </Label>
                <Input
                  id="mesBase"
                  placeholder="Ex: jul/2024 ou fev-23"
                  value={mesBaseReajuste}
                  onChange={(e) => setMesBaseReajuste(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="aluguelMin" className="text-xs text-slate-700">
                  Aluguel Mínimo Inicial (R$)
                </Label>
                <Input
                  id="aluguelMin"
                  type="number"
                  step="0.01"
                  placeholder="Ex: 9577.00"
                  value={aluguelMinimo}
                  onChange={(e) => setAluguelMinimo(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="aluguelM2" className="text-xs text-slate-700">
                  Aluguel / m² Inicial (R$)
                </Label>
                <Input
                  id="aluguelM2"
                  type="number"
                  step="0.01"
                  placeholder="Ex: 100.00"
                  value={aluguelM2Inicial}
                  onChange={(e) => setAluguelM2Inicial(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Seção 2: Prazos e Negociação Renovatória */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
            <h4 className="font-semibold text-slate-800 text-[11px] uppercase tracking-wider">
              2. Vigência e Renovatória (Alerta 240 dias / Limite 180 dias)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dataInicio" className="text-xs text-slate-700">
                  Início do Contrato
                </Label>
                <Input
                  id="dataInicio"
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="dataVencimento" className="text-xs text-slate-700 font-semibold">
                  Vencimento do Contrato *
                </Label>
                <Input
                  id="dataVencimento"
                  type="date"
                  value={dataVencimento}
                  onChange={(e) => setDataVencimento(e.target.value)}
                  className="h-8 text-xs border-amber-300 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="dataNegociacao" className="text-xs text-slate-700">
                  Início Negociação Renovatória
                </Label>
                <Input
                  id="dataNegociacao"
                  type="date"
                  value={dataNegociacao}
                  onChange={(e) => setDataNegociacao(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              * A negociação deve ser iniciada até 180 dias antes do vencimento. O sistema aciona o
              alerta a partir de 240 dias.
            </p>
          </div>

          {/* Seção 3: Histórico de Reajustes (1º ao 5º) */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
            <h4 className="font-semibold text-slate-800 text-[11px] uppercase tracking-wider">
              3. Evolução dos Reajustes Anuais (R$)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="space-y-1">
                <Label htmlFor="r1" className="text-[11px] text-slate-700">
                  1º Reajuste
                </Label>
                <Input
                  id="r1"
                  type="number"
                  step="0.01"
                  placeholder="R$"
                  value={reajuste1}
                  onChange={(e) => setReajuste1(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r2" className="text-[11px] text-slate-700">
                  2º Reajuste
                </Label>
                <Input
                  id="r2"
                  type="number"
                  step="0.01"
                  placeholder="R$"
                  value={reajuste2}
                  onChange={(e) => setReajuste2(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r3" className="text-[11px] text-slate-700">
                  3º Reajuste
                </Label>
                <Input
                  id="r3"
                  type="number"
                  step="0.01"
                  placeholder="R$"
                  value={reajuste3}
                  onChange={(e) => setReajuste3(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r4" className="text-[11px] text-slate-700">
                  4º Reajuste
                </Label>
                <Input
                  id="r4"
                  type="number"
                  step="0.01"
                  placeholder="R$"
                  value={reajuste4}
                  onChange={(e) => setReajuste4(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="r5" className="text-[11px] text-slate-700">
                  5º Reajuste
                </Label>
                <Input
                  id="r5"
                  type="number"
                  step="0.01"
                  placeholder="R$"
                  value={reajuste5}
                  onChange={(e) => setReajuste5(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Seção 4: Observações */}
          <div className="space-y-1">
            <Label htmlFor="obs" className="text-xs text-slate-700">
              Observações Adicionais
            </Label>
            <Textarea
              id="obs"
              rows={2}
              placeholder="Anotações sobre proprietário, garantias, fiador ou cláusulas especiais..."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="text-xs"
            />
          </div>

          <DialogFooter className="pt-2">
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
              type="submit"
              size="sm"
              disabled={salvando}
              className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white font-medium"
            >
              {salvando ? 'Salvando...' : 'Salvar Alterações'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
