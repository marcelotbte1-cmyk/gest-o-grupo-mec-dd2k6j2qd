import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CheckCircle2, XCircle, Clock } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  ComprasPedidoItem,
  SituacaoItemPedido,
  atualizarSituacaoItemPedido,
} from '@/services/compras'

interface ModalConferirItemProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  item: ComprasPedidoItem | null
  onSucesso: (itemAtualizado: ComprasPedidoItem) => void
}

export const ModalConferirItem: React.FC<ModalConferirItemProps> = ({
  aberto,
  onOpenChange,
  item,
  onSucesso,
}) => {
  const { toast } = useToast()

  const [situacao, setSituacao] = useState<SituacaoItemPedido>('Entregue')
  const [quantidadeEntregue, setQuantidadeEntregue] = useState<number>(0)
  const [dataEntrega, setDataEntrega] = useState<string>(new Date().toISOString().slice(0, 10))
  const [observacao, setObservacao] = useState<string>('')
  const [salvando, setSalvando] = useState(false)

  React.useEffect(() => {
    if (aberto && item) {
      setSituacao(item.situacao === 'Pendente' ? 'Entregue' : item.situacao)
      setQuantidadeEntregue(
        item.quantidade_entregue !== undefined && item.quantidade_entregue !== null
          ? item.quantidade_entregue
          : item.quantidade_solicitada,
      )
      setDataEntrega(item.data_entrega?.slice(0, 10) || new Date().toISOString().slice(0, 10))
      setObservacao(item.observacao || '')
    }
  }, [aberto, item])

  if (!item) return null

  const nomeItem = item.expand?.catalogo_item_id?.item || 'Item'
  const categoria = item.expand?.catalogo_item_id?.categoria || 'Geral'
  const unidade = item.expand?.catalogo_item_id?.unidade || 'UN'

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()

    try {
      setSalvando(true)
      const res = await atualizarSituacaoItemPedido({
        itemId: item.id,
        situacao,
        quantidadeEntregue: situacao === 'Entregue' ? Number(quantidadeEntregue) || 0 : 0,
        dataEntrega: situacao === 'Entregue' ? dataEntrega : undefined,
        observacao: observacao.trim(),
      })

      toast({
        title: 'Item conferido',
        description: `Situação do item atualizada para ${situacao}.`,
      })

      onSucesso(res)
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao conferir item',
        description: err.message || 'Falha ao salvar conferência.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md text-xs">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
            Conferência de Entrega do Item
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Atualize o status de entrega do item para a loja na competência da semana.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-3 py-2 text-slate-700">
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
            <p className="font-semibold text-slate-900 text-sm">{nomeItem}</p>
            <p className="text-slate-500">
              Categoria: {categoria} • Solicitado: {item.quantidade_solicitada} {unidade}
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
              Situação da Entrega:
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSituacao('Entregue')
                  if (!quantidadeEntregue) setQuantidadeEntregue(item.quantidade_solicitada)
                }}
                className={`py-2 px-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  situacao === 'Entregue'
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Entregue
              </button>

              <button
                type="button"
                onClick={() => {
                  setSituacao('Faltante')
                  setQuantidadeEntregue(0)
                }}
                className={`py-2 px-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  situacao === 'Faltante'
                    ? 'bg-rose-50 border-rose-600 text-rose-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <XCircle className="w-3.5 h-3.5 text-rose-600" />
                Faltante
              </button>

              <button
                type="button"
                onClick={() => setSituacao('Pendente')}
                className={`py-2 px-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  situacao === 'Pendente'
                    ? 'bg-amber-50 border-amber-600 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Pendente
              </button>
            </div>
          </div>

          {situacao === 'Entregue' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Qtd Entregue ({unidade})
                </label>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={quantidadeEntregue}
                  onChange={(e) => setQuantidadeEntregue(Number(e.target.value) || 0)}
                  className="h-8 text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Data da Entrega
                </label>
                <Input
                  type="date"
                  value={dataEntrega}
                  onChange={(e) => setDataEntrega(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Observação (opcional)
            </label>
            <Input
              type="text"
              placeholder="Ex: Entregue lote parcial; saldo na próxima rota"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              className="h-8 text-xs"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={salvando}
              className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              {salvando ? 'Salvando...' : 'Salvar Conferência'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default ModalConferirItem
