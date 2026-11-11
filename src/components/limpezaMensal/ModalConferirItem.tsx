import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  SituacaoItemLimpeza,
  atualizarSituacaoItemLimpeza,
  LimpezaPedidoItem,
} from '@/services/limpezaMensal'

interface ModalConferirItemProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  item: LimpezaPedidoItem | null
  onSucesso: () => void
}

export const ModalConferirItem: React.FC<ModalConferirItemProps> = ({
  aberto,
  onOpenChange,
  item,
  onSucesso,
}) => {
  const { toast } = useToast()
  const [situacao, setSituacao] = useState<SituacaoItemLimpeza>('Entregue')
  const [quantidade, setQuantidade] = useState<string>('')
  const [dataEntrega, setDataEntrega] = useState<string>(new Date().toISOString().slice(0, 10))
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [iniciadoPara, setIniciadoPara] = useState<string | null>(null)

  // Reinicia o formulário sempre que o item muda
  if (aberto && item && iniciadoPara !== item.id) {
    setIniciadoPara(item.id)
    setSituacao(item.situacao === 'Faltante' ? 'Faltante' : 'Entregue')
    setQuantidade(
      item.quantidade_entregue !== undefined && item.quantidade_entregue !== null
        ? String(item.quantidade_entregue)
        : String(item.quantidade_solicitada || ''),
    )
    setDataEntrega(item.data_entrega || new Date().toISOString().slice(0, 10))
    setObservacao(item.observacao || '')
  }
  if (!aberto && iniciadoPara !== null) {
    setIniciadoPara(null)
  }

  const nomeItem = item?.expand?.catalogo_item_id?.item || 'Item'

  const handleSalvar = async () => {
    if (!item) return
    try {
      setSalvando(true)
      const qtd = Number(quantidade) || 0
      await atualizarSituacaoItemLimpeza({
        itemId: item.id,
        situacao,
        quantidadeEntregue: situacao === 'Entregue' ? qtd : 0,
        dataEntrega: situacao === 'Entregue' ? dataEntrega : undefined,
        observacao,
      })
      toast({ title: 'Situação atualizada', description: `${nomeItem}: ${situacao}.` })
      onOpenChange(false)
      onSucesso()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar item',
        description: err.message || 'Falha ao atualizar a situação do item.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Conferir Entrega</DialogTitle>
          <DialogDescription>
            {nomeItem} — quantidade solicitada: {item?.quantidade_solicitada ?? 0}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-1">
          <div className="grid gap-1.5">
            <Label>Situação</Label>
            <Select value={situacao} onValueChange={(v) => setSituacao(v as SituacaoItemLimpeza)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Entregue">Entregue</SelectItem>
                <SelectItem value="Faltante">Faltante</SelectItem>
                <SelectItem value="Pendente">Pendente</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {situacao === 'Entregue' && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="qtd-entregue">Quantidade entregue</Label>
                <input
                  id="qtd-entregue"
                  type="number"
                  min={0}
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="data-entrega">Data da entrega</Label>
                <input
                  id="data-entrega"
                  type="date"
                  value={dataEntrega}
                  onChange={(e) => setDataEntrega(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                />
              </div>
            </>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="obs-item">Observação</Label>
            <Textarea
              id="obs-item"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: entregou faltando 2 caixas..."
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button
            onClick={handleSalvar}
            disabled={salvando}
            className="bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            {salvando ? 'Salvando...' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ModalConferirItem
