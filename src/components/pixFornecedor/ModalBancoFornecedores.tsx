/**
 * Modal CRUD do BANCO ÚNICO de Fornecedores (coleção fornecedor_base).
 * L06 e L11 compartilham o mesmo cadastro: incluir, editar ou excluir aqui
 * reflete nas duas lojas — o filtro de loja NÃO se aplica ao cadastro.
 * Layout igual ao modal da Caixinha. Texto linear, sem badges.
 */
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import { capitalizarTitulo } from '@/lib/capitalizacao'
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
  criarFornecedorBase,
  atualizarFornecedorBase,
  excluirFornecedorBase,
  type RegistroFornecedorBase,
} from '@/services/pixFornecedor'

interface Props {
  aberto: boolean
  onFechar: () => void
  /** Quando true, ao abrir o modal limpa o formulário para incluir um fornecedor novo. */
  modoNovo?: boolean
}

interface FormForn {
  nome: string
  contato: string
  telefone: string
  documento: string
  chave_pix: string
  valor_referencia: string
  observacao: string
  ativo: 'Sim' | 'Não'
}

const FORM_VAZIO: FormForn = {
  nome: '',
  contato: '',
  telefone: '',
  documento: '',
  chave_pix: '',
  valor_referencia: '',
  observacao: '',
  ativo: 'Sim',
}

export default function ModalBancoFornecedores({ aberto, onFechar, modoNovo }: Props) {
  const { toast } = useToast()
  const [lista, setLista] = useState<RegistroFornecedorBase[]>([])
  const [carregando, setCarregando] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState<FormForn>(FORM_VAZIO)

  const carregar = async () => {
    setCarregando(true)
    try {
      // Banco único: sem filtro de loja — os mesmos fornecedores para L06 e L11
      const recs = await pb.collection('fornecedor_base').getFullList({ sort: 'nome' })
      setLista(recs as unknown as RegistroFornecedorBase[])
    } catch {
      setLista([])
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    if (aberto) {
      carregar()
      if (modoNovo) {
        setEditandoId(null)
        setForm(FORM_VAZIO)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  const abrirNovo = () => {
    setEditandoId(null)
    setForm(FORM_VAZIO)
  }

  const abrirEdicao = (f: RegistroFornecedorBase) => {
    setEditandoId(f.id)
    setForm({
      nome: f.nome || '',
      contato: f.contato || '',
      telefone: f.telefone || '',
      documento: f.documento || '',
      chave_pix: f.chave_pix || '',
      valor_referencia: String(f.valor_referencia ?? ''),
      observacao: f.observacao || '',
      ativo: f.ativo ? 'Sim' : 'Não',
    })
  }

  const salvar = async () => {
    if (!form.nome.trim()) {
      toast({ title: 'Informe o nome do fornecedor', variant: 'destructive' })
      return
    }
    const dados = {
      nome: capitalizarTitulo(form.nome.trim()),
      contato: form.contato.trim(),
      telefone: form.telefone.trim(),
      documento: form.documento.trim(),
      chave_pix: form.chave_pix.trim(),
      valor_referencia:
        Number(String(form.valor_referencia).replace(/\./g, '').replace(',', '.')) || 0,
      observacao: form.observacao.trim(),
      ativo: form.ativo === 'Sim',
    }
    try {
      if (editandoId) {
        await atualizarFornecedorBase(editandoId, dados)
        toast({ title: 'Fornecedor atualizado' })
      } else {
        await criarFornecedorBase('', dados)
        toast({ title: 'Fornecedor incluído no banco único (L06 e L11)' })
      }
      setEditandoId(null)
      setForm(FORM_VAZIO)
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao salvar fornecedor',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  const excluir = async (f: RegistroFornecedorBase) => {
    try {
      await excluirFornecedorBase(f.id)
      toast({ title: 'Fornecedor excluído do banco único' })
      if (editandoId === f.id) {
        setEditandoId(null)
        setForm(FORM_VAZIO)
      }
      carregar()
    } catch (e: any) {
      toast({
        title: 'Falha ao excluir',
        description: String(e?.message ?? e),
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? null : onFechar())}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Banco de Fornecedores</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Banco único das lojas L06 e L11: um fornecedor incluído, editado ou excluído aqui vale
            para as duas lojas. Os lançamentos de cada loja continuam separados, cada uma no seu
            livro.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="bf-nome">Fornecedor</Label>
              <Input
                id="bf-nome"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="bf-chave">Chave Pix</Label>
              <Input
                id="bf-chave"
                value={form.chave_pix}
                onChange={(e) => setForm({ ...form, chave_pix: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="bf-contato">Contato</Label>
              <Input
                id="bf-contato"
                value={form.contato}
                onChange={(e) => setForm({ ...form, contato: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="bf-telefone">Telefone</Label>
              <Input
                id="bf-telefone"
                type="tel"
                value={form.telefone}
                onChange={(e) => setForm({ ...form, telefone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="bf-documento">Documento</Label>
              <Input
                id="bf-documento"
                value={form.documento}
                onChange={(e) => setForm({ ...form, documento: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="bf-valor">Valor de Referência</Label>
              <Input
                id="bf-valor"
                inputMode="decimal"
                value={form.valor_referencia}
                onChange={(e) => setForm({ ...form, valor_referencia: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="bf-ativo">Situação</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={form.ativo === 'Sim' ? 'default' : 'outline'}
                  onClick={() => setForm({ ...form, ativo: 'Sim' })}
                >
                  Ativo
                </Button>
                <Button
                  type="button"
                  variant={form.ativo === 'Não' ? 'default' : 'outline'}
                  onClick={() => setForm({ ...form, ativo: 'Não' })}
                >
                  Inativo
                </Button>
              </div>
            </div>
            <div>
              <Label htmlFor="bf-obs">Observação</Label>
              <Input
                id="bf-obs"
                value={form.observacao}
                onChange={(e) => setForm({ ...form, observacao: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {editandoId && (
              <Button variant="ghost" onClick={abrirNovo}>
                Cancelar Edição
              </Button>
            )}
            <Button onClick={salvar}>
              {editandoId ? 'Salvar Alterações' : 'Incluir Fornecedor'}
            </Button>
          </div>

          <div className="max-h-72 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fornecedor</TableHead>
                  <TableHead>Chave Pix</TableHead>
                  <TableHead>Contato</TableHead>
                  <TableHead className="text-right">Valor de Referência</TableHead>
                  <TableHead>Situação</TableHead>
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
                      Nenhum fornecedor no banco. Preencha acima e clique em Incluir Fornecedor.
                    </TableCell>
                  </TableRow>
                ) : (
                  lista.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell>{f.nome}</TableCell>
                      <TableCell>{f.chave_pix || '—'}</TableCell>
                      <TableCell>{f.contato || '—'}</TableCell>
                      <TableCell className="text-right">
                        {(f.valor_referencia || 0).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </TableCell>
                      <TableCell>{f.ativo ? 'Ativo' : 'Inativo'}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => abrirEdicao(f)}>
                          Editar
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => excluir(f)}>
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
