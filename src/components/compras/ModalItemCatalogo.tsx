import React, { useEffect, useState } from 'react'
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
import { Plus, Pencil, Tag } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  CATEGORIAS_COMPRAS_FIXAS,
  CategoriaComprasFixa,
  ComprasCatalogoItem,
  salvarItemCatalogo,
  LOJAS_COMPRAS_PERMITIDAS,
  normalizarCategoriaCompras,
} from '@/services/compras'

interface ModalItemCatalogoProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  itemParaEditar?: ComprasCatalogoItem | null
  categoriasExistentes?: string[]
  onSucesso: () => void
}

export const ModalItemCatalogo: React.FC<ModalItemCatalogoProps> = ({
  aberto,
  onOpenChange,
  itemParaEditar,
  onSucesso,
}) => {
  const { toast } = useToast()

  const [item, setItem] = useState('')
  const [categoria, setCategoria] = useState<CategoriaComprasFixa>('Mercado em Geral')
  const [unidade, setUnidade] = useState('UN')
  const [lojasCodigos, setLojasCodigos] = useState<string[]>(['L01', 'L06', 'L11'])
  const [ordem, setOrdem] = useState<number>(0)
  const [ativo, setAtivo] = useState(true)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (aberto) {
      if (itemParaEditar) {
        setItem(itemParaEditar.item)
        setCategoria(normalizarCategoriaCompras(itemParaEditar.categoria))
        setUnidade(itemParaEditar.unidade || 'UN')
        setLojasCodigos(
          Array.isArray(itemParaEditar.lojas_codigos) && itemParaEditar.lojas_codigos.length > 0
            ? itemParaEditar.lojas_codigos
            : ['L01', 'L06', 'L11'],
        )
        setOrdem(itemParaEditar.ordem || 0)
        setAtivo(itemParaEditar.ativo !== false)
      } else {
        setItem('')
        setCategoria('Bebidas')
        setUnidade('UN')
        setLojasCodigos(['L01', 'L06', 'L11'])
        setOrdem(0)
        setAtivo(true)
      }
    }
  }, [aberto, itemParaEditar])

  const toggleLoja = (cod: string) => {
    setLojasCodigos((prev) => (prev.includes(cod) ? prev.filter((c) => c !== cod) : [...prev, cod]))
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!item.trim()) {
      toast({ title: 'Nome do item obrigatório', variant: 'destructive' })
      return
    }

    if (!categoria.trim()) {
      toast({ title: 'Categoria obrigatória', variant: 'destructive' })
      return
    }

    if (lojasCodigos.length === 0) {
      toast({
        title: 'Selecione ao menos uma loja',
        description: 'O item precisa estar disponível para L01, L06 ou L11.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSalvando(true)
      await salvarItemCatalogo({
        id: itemParaEditar?.id,
        item: item.trim(),
        categoria: categoria.trim(),
        unidade: unidade.trim(),
        lojas_codigos: lojasCodigos,
        ordem,
        ativo,
      })

      toast({
        title: itemParaEditar ? 'Item atualizado' : 'Item cadastrado',
        description: `O item "${capitalizarTitulo(item.trim())}" foi salvo com sucesso.`,
      })

      onSucesso()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar item',
        description: err.message || 'Falha ao salvar o item no catálogo.',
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
            {itemParaEditar ? (
              <Pencil className="w-4 h-4 text-slate-700" />
            ) : (
              <Plus className="w-4 h-4 text-slate-700" />
            )}
            {itemParaEditar ? 'Editar Item do Catálogo' : 'Novo Item no Catálogo'}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Cadastre ou altere os dados do material. Conectivos mantidos em minúsculas conforme
            regra de capitalização.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-3 py-2 text-slate-700">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Nome do Item / Material *
            </label>
            <Input
              type="text"
              placeholder="Ex: Copo Descartável 180ml"
              value={item}
              onChange={(e) => setItem(e.target.value)}
              onBlur={() => setItem(capitalizarTitulo(item))}
              className="h-8 text-xs"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Categoria *
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as CategoriaComprasFixa)}
                className="w-full h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-800 font-medium focus:outline-none focus:ring-1 focus:ring-slate-400"
                required
              >
                {CATEGORIAS_COMPRAS_FIXAS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Unidade de Medida
              </label>
              <Input
                type="text"
                placeholder="UN, CX, PCT, KG"
                value={unidade}
                onChange={(e) => setUnidade(e.target.value.toUpperCase())}
                className="h-8 text-xs uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
              <Tag className="w-3.5 h-3.5 text-slate-500" />
              Lojas que utilizam este item:
            </label>
            <div className="flex items-center gap-3">
              {LOJAS_COMPRAS_PERMITIDAS.map((cod) => {
                const checked = lojasCodigos.includes(cod)
                return (
                  <label
                    key={cod}
                    className="flex items-center gap-1.5 cursor-pointer text-xs select-none"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLoja(cod)}
                      className="rounded border-slate-300 text-slate-800 focus:ring-slate-400"
                    />
                    <span className={checked ? 'font-semibold text-slate-900' : 'text-slate-500'}>
                      {cod}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Ordem de Exibição
              </label>
              <Input
                type="number"
                value={ordem}
                onChange={(e) => setOrdem(Number(e.target.value) || 0)}
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex items-center gap-2 cursor-pointer pb-2 select-none text-xs">
                <input
                  type="checkbox"
                  checked={ativo}
                  onChange={(e) => setAtivo(e.target.checked)}
                  className="rounded border-slate-300 text-slate-800 focus:ring-slate-400"
                />
                <span className={ativo ? 'font-semibold text-slate-900' : 'text-slate-400'}>
                  Item Ativo para novos pedidos
                </span>
              </label>
            </div>
          </div>

          <DialogFooter className="pt-3">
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
              {salvando ? 'Salvando...' : itemParaEditar ? 'Salvar Alterações' : 'Cadastrar Item'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default ModalItemCatalogo
