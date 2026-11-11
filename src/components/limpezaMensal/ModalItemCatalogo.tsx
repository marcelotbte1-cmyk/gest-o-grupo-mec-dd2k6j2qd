import React, { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  CATEGORIAS_LIMPEZA,
  CategoriaLimpeza,
  LOJAS_LIMPEZA,
  UsuarioAuditoria,
  salvarItemCatalogoLimpeza,
} from '@/services/limpezaMensal'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { X } from 'lucide-react'

interface ModalItemCatalogoProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  itemEdicao?: {
    id: string
    item: string
    categoria: string
    fornecedor: string
    unidade: string
    lojas_codigos?: unknown
    ativo: boolean
  } | null
  categoriasExistentes: string[]
  onSucesso: () => void
  auditoria: UsuarioAuditoria
}

// Converte lojas_codigos (array ou string JSON) para string[]
function lojasDe(bruto: unknown): string[] {
  if (Array.isArray(bruto)) return bruto.map(String)
  if (typeof bruto === 'string' && bruto.trim()) {
    try {
      const parsed = JSON.parse(bruto)
      if (Array.isArray(parsed)) return parsed.map(String)
    } catch {
      return []
    }
  }
  return []
}

export const ModalItemCatalogo: React.FC<ModalItemCatalogoProps> = ({
  aberto,
  onOpenChange,
  itemEdicao,
  categoriasExistentes,
  onSucesso,
  auditoria,
}) => {
  const { toast } = useToast()
  const [nome, setNome] = useState('')
  const [categoria, setCategoria] = useState<string>('Limpeza')
  const [fornecedor, setFornecedor] = useState('')
  const [unidade, setUnidade] = useState('')
  const [lojasSel, setLojasSel] = useState<string[]>([])
  const [ativo, setAtivo] = useState(true)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!aberto) return
    if (itemEdicao) {
      setNome(itemEdicao.item || '')
      setCategoria(itemEdicao.categoria || 'Limpeza')
      setFornecedor(itemEdicao.fornecedor || '')
      setUnidade(itemEdicao.unidade || '')
      setLojasSel(lojasDe(itemEdicao.lojas_codigos))
      setAtivo(itemEdicao.ativo !== false)
    } else {
      setNome('')
      setCategoria('Limpeza')
      setFornecedor('')
      setUnidade('')
      setLojasSel([])
      setAtivo(true)
    }
  }, [aberto, itemEdicao])

  const toggleLoja = (lj: string) => {
    setLojasSel((prev) => (prev.includes(lj) ? prev.filter((l) => l !== lj) : [...prev, lj]))
  }

  const handleSalvar = async () => {
    if (!nome.trim()) {
      toast({ title: 'Informe o nome do item', variant: 'destructive' })
      return
    }
    try {
      setSalvando(true)
      const res = await salvarItemCatalogoLimpeza({
        id: itemEdicao?.id,
        item: nome,
        categoria: categoria as CategoriaLimpeza,
        fornecedor,
        unidade,
        lojas_codigos: lojasSel,
        ativo,
        auditoria,
      })
      if (!res.ok) {
        toast({ title: 'Erro ao salvar item', description: res.mensagem, variant: 'destructive' })
        return
      }
      toast({ title: 'Item salvo com sucesso' })
      onOpenChange(false)
      onSucesso()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar item',
        description: err.message || 'Falha ao salvar o item.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {itemEdicao ? 'Editar Item do Catálogo' : 'Novo Item do Catálogo'}
          </DialogTitle>
          <DialogDescription>
            Catálogo de Limpeza e Descartável Mensal — itens disponíveis para pedido das lojas.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-1">
          <div className="grid gap-1.5">
            <Label htmlFor="item-nome">Item</Label>
            <Input
              id="item-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              onBlur={() => setNome((v) => capitalizarTitulo(v))}
              placeholder="Ex.: Álcool 70%"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Categoria</Label>
              <Select value={categoria} onValueChange={setCategoria}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Categoria" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS_LIMPEZA.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="item-unidade">Unidade</Label>
              <Input
                id="item-unidade"
                value={unidade}
                onChange={(e) => setUnidade(e.target.value)}
                onBlur={() => setUnidade((v) => v.trim().toUpperCase())}
                placeholder="UN, CX, FD..."
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="item-fornecedor">Fornecedor</Label>
            <Input
              id="item-fornecedor"
              value={fornecedor}
              onChange={(e) => setFornecedor(e.target.value)}
              onBlur={() => setFornecedor((v) => capitalizarTitulo(v))}
              placeholder="Ex.: Distribuidora Central"
              list="fornecedores-existentes-limpeza"
            />
            <datalist id="fornecedores-existentes-limpeza">
              {categoriasExistentes.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>

          <div className="grid gap-1.5">
            <Label>Lojas que pedem este item</Label>
            <div className="flex flex-wrap gap-1">
              {LOJAS_LIMPEZA.map((lj) => {
                const sel = lojasSel.includes(lj)
                return (
                  <button
                    key={lj}
                    type="button"
                    onClick={() => toggleLoja(lj)}
                    className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                      sel
                        ? 'bg-emerald-700 border-emerald-700 text-white font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {sel ? '✓ ' : ''}
                    {lj}
                  </button>
                )
              })}
              {lojasSel.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLojasSel([])}
                  className="px-2 py-1 text-[11px] rounded border border-slate-200 text-slate-500 hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Limpar
                </button>
              )}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300"
            />
            Item ativo (disponível nos pedidos)
          </label>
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

export default ModalItemCatalogo
