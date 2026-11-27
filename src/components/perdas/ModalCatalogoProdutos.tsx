/**
 * Modal CRUD do catálogo de produtos de Perdas (coleção produtos_catalogo).
 * Complementa o upload de planilha: incluir, editar e excluir produtos da loja
 * ativa (código, descrição, unidade, preço de custo e de venda). Texto linear,
 * sem badges.
 */
import { useEffect, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  listarProdutosCatalogo,
  criarProdutoCatalogo,
  atualizarProdutoCatalogo,
  excluirProdutoCatalogo,
  sugerirCodigoProdutoCatalogo,
  type ProdutoCatalogoPerdas,
} from '@/services/perdas'

interface Props {
  lojaId: string
  aberto: boolean
  onFechar: () => void
  onAlterado?: () => void
}

interface FormProduto {
  codigo: string
  descricao: string
  unidade: string
  preco_custo: string
  preco_venda: string
}

const FORM_VAZIO: FormProduto = {
  codigo: '',
  descricao: '',
  unidade: '',
  preco_custo: '',
  preco_venda: '',
}

function numeroDe(valor: string): number {
  return Number(String(valor).replace(/\./g, '').replace(',', '.')) || 0
}

export default function ModalCatalogoProdutos({ lojaId, aberto, onFechar, onAlterado }: Props) {
  const { toast } = useToast()
  const [lista, setLista] = useState<ProdutoCatalogoPerdas[]>([])
  const [carregando, setCarregando] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [form, setForm] = useState<FormProduto>(FORM_VAZIO)

  const carregar = async () => {
    if (!lojaId) return
    setCarregando(true)
    try {
      // Lista inclusive inativos: o cadastro gerencia a situação do produto.
      const recs = await listarProdutosCatalogo(lojaId, false)
      setLista(recs)
    } catch {
      setLista([])
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    if (aberto) {
      carregar()
      setEditandoId(null)
      setForm(FORM_VAZIO)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, lojaId])

  const abrirNovo = async () => {
    setEditandoId(null)
    const codigo = await sugerirCodigoProdutoCatalogo(lojaId).catch(() => '')
    setForm({ ...FORM_VAZIO, codigo })
  }

  const abrirEdicao = (p: ProdutoCatalogoPerdas) => {
    setEditandoId(p.id)
    setForm({
      codigo: p.codigo || '',
      descricao: p.descricao || '',
      unidade: p.unidade || '',
      preco_custo: p.preco_custo ? String(p.preco_custo) : '',
      preco_venda: p.preco_venda ? String(p.preco_venda) : '',
    })
  }

  const salvar = async () => {
    if (!form.descricao.trim()) {
      toast({ title: 'Informe a descrição do produto', variant: 'destructive' })
      return
    }
    setSalvando(true)
    try {
      if (editandoId) {
        await atualizarProdutoCatalogo(editandoId, {
          codigo: form.codigo.trim(),
          descricao: form.descricao.trim(),
          unidade: form.unidade.trim(),
          preco_custo: numeroDe(form.preco_custo),
          preco_venda: numeroDe(form.preco_venda),
          ativo: true,
        })
        toast({ title: 'Produto atualizado' })
      } else {
        await criarProdutoCatalogo(lojaId, {
          codigo: form.codigo.trim(),
          descricao: form.descricao.trim(),
          unidade: form.unidade.trim(),
          preco_custo: numeroDe(form.preco_custo),
          preco_venda: numeroDe(form.preco_venda),
        })
        toast({ title: 'Produto incluído no catálogo' })
      }
      setEditandoId(null)
      setForm(FORM_VAZIO)
      await carregar()
      onAlterado?.()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar produto',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async (p: ProdutoCatalogoPerdas) => {
    if (!confirm(`Excluir o produto ${p.descricao} do catálogo?`)) return
    try {
      await excluirProdutoCatalogo(p.id)
      toast({ title: 'Produto excluído' })
      if (editandoId === p.id) {
        setEditandoId(null)
        setForm(FORM_VAZIO)
      }
      await carregar()
      onAlterado?.()
    } catch (e: any) {
      toast({
        title: 'Falha ao excluir produto',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Catálogo de Produtos</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <Label htmlFor="pc-codigo">Código</Label>
              <Input
                id="pc-codigo"
                value={form.codigo}
                onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="pc-descricao">Descrição</Label>
              <Input
                id="pc-descricao"
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="pc-unidade">Unidade</Label>
              <Input
                id="pc-unidade"
                value={form.unidade}
                onChange={(e) => setForm({ ...form, unidade: e.target.value })}
                autoComplete="off"
                placeholder="Un, Kg, Caixa…"
              />
            </div>
            <div>
              <Label htmlFor="pc-custo">Preço de Custo</Label>
              <Input
                id="pc-custo"
                inputMode="decimal"
                value={form.preco_custo}
                onChange={(e) => setForm({ ...form, preco_custo: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pc-venda">Preço de Venda</Label>
              <Input
                id="pc-venda"
                inputMode="decimal"
                value={form.preco_venda}
                onChange={(e) => setForm({ ...form, preco_venda: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {editandoId && (
              <Button variant="ghost" onClick={abrirNovo}>
                Cancelar Edição
              </Button>
            )}
            <Button onClick={salvar} disabled={salvando}>
              {editandoId ? 'Salvar Alterações' : 'Incluir Produto'}
            </Button>
          </div>

          <div className="max-h-72 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Unidade</TableHead>
                  <TableHead className="text-right">Preço Custo</TableHead>
                  <TableHead className="text-right">Preço Venda</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {carregando ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      Carregando...
                    </TableCell>
                  </TableRow>
                ) : lista.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      Catálogo vazio. Use o upload da planilha ou preencha acima e clique em Incluir
                      Produto.
                    </TableCell>
                  </TableRow>
                ) : (
                  lista.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{p.codigo || '—'}</TableCell>
                      <TableCell>{p.descricao}</TableCell>
                      <TableCell>{p.unidade || '—'}</TableCell>
                      <TableCell className="text-right">
                        {(p.preco_custo || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </TableCell>
                      <TableCell className="text-right">
                        {(p.preco_venda || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => abrirEdicao(p)}>
                          Editar
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => excluir(p)}>
                          Excluir
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
