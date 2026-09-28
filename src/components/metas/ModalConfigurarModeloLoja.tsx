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
import { Settings2, RefreshCw, Save } from 'lucide-react'
import type { Loja, MetaModeloOperacao, MetaLojaConfig } from '@/types'
import { atualizarConfigLoja } from '@/services/metas'
import { useAuth } from '@/contexts/AuthContext'

interface ModalConfigurarModeloLojaProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  loja: Loja
  configExistente: MetaLojaConfig | null
  modelos: MetaModeloOperacao[]
  onSucesso: () => void
}

export const ModalConfigurarModeloLoja: React.FC<ModalConfigurarModeloLojaProps> = ({
  open,
  onOpenChange,
  loja,
  configExistente,
  modelos,
  onSucesso,
}) => {
  const { user } = useAuth()
  const { toast } = useToast()

  const [modeloId, setModeloId] = useState<string>(configExistente?.modelo_id || '')
  const [observacoes, setObservacoes] = useState<string>(configExistente?.observacoes || '')
  const [salvando, setSalvando] = useState(false)

  React.useEffect(() => {
    if (configExistente) {
      setModeloId(configExistente.modelo_id)
      setObservacoes(configExistente.observacoes || '')
    } else if (modelos.length > 0) {
      setModeloId(modelos[0].id)
    }
  }, [configExistente, modelos, open])

  const handleSalvar = async () => {
    if (!configExistente?.id || !modeloId) return

    try {
      setSalvando(true)
      await atualizarConfigLoja(configExistente.id, modeloId, observacoes, user?.id)

      toast({
        title: 'Modelo da loja atualizado!',
        description: `A loja ${loja.codigo} agora opera com o modelo selecionado.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar modelo',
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="border-b border-slate-100 pb-3">
          <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-slate-700" />
            Configurar Modelo de Metas — {loja.codigo} — {loja.nome}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {loja.codigo} — {loja.nome} • Segmento cadastrado: {loja.segmento}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <Label className="text-xs font-medium text-slate-700">Modelo de Operação</Label>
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
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1">
              <span className="font-semibold text-slate-800">Indicadores Ativos do Modelo:</span>
              <p className="text-slate-600">{modeloSelecionado.descricao}</p>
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
            disabled={salvando || !modeloId}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs"
          >
            {salvando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin mr-2" />
                Salvando...
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 mr-1.5" />
                Salvar Vinculação
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
