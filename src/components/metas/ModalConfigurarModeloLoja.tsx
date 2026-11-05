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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { Settings2, RefreshCw, Save, Scale } from 'lucide-react'
import type { Loja, MetaModeloOperacao, MetaLojaConfig } from '@/types'
import {
  atualizarConfigLoja,
  obterPesosDiasSemanaLoja,
  salvarPesosDiasSemanaLoja,
  PESOS_DIAS_SEMANA_DEFAULT_UNIFORME,
} from '@/services/metas'
import { useAuth } from '@/contexts/AuthContext'
import { ModalProporPesos2025 } from './ModalProporPesos2025'

interface ModalConfigurarModeloLojaProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  configExistente: MetaLojaConfig | null
  modelos: MetaModeloOperacao[]
  onSucesso: () => void
  competencia?: string
  podeAplicarTodas?: boolean
  todasAsLojas?: Loja[]
}

const DIAS_SEMANA_ROTULOS: { dia: number; rotulo: string; descricao: string }[] = [
  { dia: 1, rotulo: 'Segunda-feira', descricao: 'Início de semana' },
  { dia: 2, rotulo: 'Terça-feira', descricao: 'Dia útil' },
  { dia: 3, rotulo: 'Quarta-feira', descricao: 'Meio de semana' },
  { dia: 4, rotulo: 'Quinta-feira', descricao: 'Dia útil' },
  { dia: 5, rotulo: 'Sexta-feira', descricao: 'Fim de semana' },
  { dia: 6, rotulo: 'Sábado', descricao: 'Pico de varejo' },
  { dia: 0, rotulo: 'Domingo / Feriado', descricao: 'Shopping ou campanhas' },
]

export const ModalConfigurarModeloLoja: React.FC<ModalConfigurarModeloLojaProps> = ({
  open,
  onOpenChange,
  loja,
  configExistente,
  modelos,
  onSucesso,
  competencia,
  podeAplicarTodas = false,
  todasAsLojas = [],
}) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [modeloId, setModeloId] = useState<string>(configExistente?.modelo_id || '')
  const [observacoes, setObservacoes] = useState<string>(configExistente?.observacoes || '')
  const [salvando, setSalvando] = useState(false)

  // Pesos por dia da semana da loja (0: Dom, 1: Seg, ..., 6: Sáb)
  const [pesosDias, setPesosDias] = useState<Record<number, number>>({
    ...PESOS_DIAS_SEMANA_DEFAULT_UNIFORME,
  })
  const [carregandoPesos, setCarregandoPesos] = useState(false)
  const [modalPesos2025Open, setModalPesos2025Open] = useState(false)

  React.useEffect(() => {
    if (configExistente) {
      setModeloId(configExistente.modelo_id)
      setObservacoes(configExistente.observacoes || '')
    } else if (modelos.length > 0) {
      setModeloId(modelos[0].id)
    }
  }, [configExistente, modelos, open])

  React.useEffect(() => {
    if (open && loja?.id) {
      let cancelado = false
      setCarregandoPesos(true)
      obterPesosDiasSemanaLoja(loja.id)
        .then((pesos) => {
          if (!cancelado) setPesosDias(pesos)
        })
        .finally(() => {
          if (!cancelado) setCarregandoPesos(false)
        })
      return () => {
        cancelado = true
      }
    }
  }, [open, loja?.id])

  const handlePesoChange = (dia: number, valor: string) => {
    const num = parseFloat(valor.replace(',', '.'))
    setPesosDias((prev) => ({
      ...prev,
      [dia]: isNaN(num) || num < 0 ? 0 : num,
    }))
  }

  const handleRestaurarPesosUniforme = () => {
    setPesosDias({ ...PESOS_DIAS_SEMANA_DEFAULT_UNIFORME })
  }

  const handleSalvar = async () => {
    if (!configExistente?.id || !modeloId) return

    try {
      setSalvando(true)
      await atualizarConfigLoja(configExistente.id, modeloId, observacoes, user?.id)
      await salvarPesosDiasSemanaLoja(loja.id, pesosDias)

      toast({
        title: 'Configurações de metas salvas!',
        description: `Modelo e pesos por dia da semana atualizados para a loja ${loja.codigo}.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar configurações',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const modeloSelecionado = modelos.find((m) => m.id === modeloId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto text-xs">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-slate-700" />
            Configurar Metas da Loja — {loja.codigo} — {loja.nome}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} — {loja.nome} • Segmento: {loja.segmento} • Tipo:{' '}
            {loja.local_tipo || 'Loja'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Seção 1: Modelo de Operação */}
          <div className="space-y-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-800">Modelo de Operação</Label>
              <Select value={modeloId} onValueChange={setModeloId}>
                <SelectTrigger className="text-xs h-9 bg-white">
                  <SelectValue placeholder="Selecione o modelo" />
                </SelectTrigger>
                <SelectContent>
                  {modelos.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {modeloSelecionado && (
              <div className="text-[11px] space-y-0.5 text-slate-600">
                <span className="font-semibold text-slate-700">Indicadores Ativos do Modelo:</span>
                <p>{modeloSelecionado.descricao}</p>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">
                Observações / Justificativa
              </Label>
              <Input
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: Definido conforme padrão da bandeira franqueadora"
                className="text-xs h-8 bg-white"
              />
            </div>
          </div>

          {/* Seção 2: Pesos por Dia da Semana para Distribuição Diária */}
          <div className="space-y-3 p-3 bg-white border border-slate-200 rounded-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5 text-slate-900 font-semibold text-xs">
                <Scale className="w-4 h-4 text-indigo-600" />
                Pesos por Dia da Semana (Rateio da Meta Mensal)
              </div>
              <div className="flex items-center gap-3">
                {competencia && (
                  <button
                    type="button"
                    onClick={() => setModalPesos2025Open(true)}
                    className="text-[11px] text-indigo-600 hover:underline text-left font-normal"
                    title="Propor os pesos de cada dia do mês vigente a partir do realizado de 2025 (alinhamento posicional de dia da semana)"
                  >
                    Propor pesos com base em 2025
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRestaurarPesosUniforme}
                  className="text-[11px] text-indigo-600 hover:underline text-left font-normal"
                >
                  Restaurar distribuição uniforme (peso 1)
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-600 leading-snug">
              Defina o peso relativo de cada dia da semana para o rateio das metas mensais nesta
              loja (ex.: seg–sex peso 1.0, sábado peso 1.5, domingo peso 1.2). Dias com loja fechada
              permanecem com peso zero no rateio diário.
            </p>

            {carregandoPesos ? (
              <div className="py-4 text-center text-slate-400 text-xs">
                Carregando pesos da loja...
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {DIAS_SEMANA_ROTULOS.map((item) => (
                  <div
                    key={item.dia}
                    className="p-2 border border-slate-200 rounded-md bg-slate-50 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 text-[11px]">
                        {item.rotulo}
                      </span>
                    </div>
                    <Input
                      type="number"
                      step="0.05"
                      min="0"
                      value={pesosDias[item.dia] ?? 1}
                      onChange={(e) => handlePesoChange(item.dia, e.target.value)}
                      className="text-xs h-7 font-mono font-bold bg-white"
                    />
                    <span className="text-[10px] text-slate-500 block truncate">
                      {item.descricao}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {competencia && (
          <ModalProporPesos2025
            open={modalPesos2025Open}
            onOpenChange={setModalPesos2025Open}
            loja={loja}
            competencia={competencia}
            podeAplicarTodas={podeAplicarTodas}
            todasAsLojas={todasAsLojas}
            onSucesso={onSucesso}
          />
        )}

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
            disabled={salvando || !modeloId}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            {salvando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                Salvando...
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 mr-1.5" />
                Salvar Configurações
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
