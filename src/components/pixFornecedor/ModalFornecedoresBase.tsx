/**
 * Modal CRUD da Base de Fornecedores (coleção fornecedor_base, 0268/0269).
 * Aberto pelo ícone no cabeçalho do Pix Fornecedor e usado também como padrão
 * da tela /fornecedores-base. Nome em Title Case (conectivos em minúsculo),
 * chave PIX editável. Texto linear, sem badges.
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
  listarFornecedoresBase as listarFornecedoresBaseUnico,
  salvarFornecedorBase,
  type RegistroFornecedorBase as RegistroFornecedorBaseServico,
} from '@/services/fornecedorBase'
import {
  excluirFornecedorBase as excluirFornecedorBasePix,
  type RegistroFornecedorBase,
} from '@/services/pixFornecedor'

interface Props {
  lojaId: string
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

export default function ModalFornecedoresBase({ lojaId, aberto, onFechar, modoNovo }: Props) {
  const { toast } = useToast()
  const [lista, setLista] = useState<RegistroFornecedorBase[]>([])
  const [carregando, setCarregando] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState<FormForn>(FORM_VAZIO)

  // BANCO ÚNICO L06+L11: lista SEM filtro de loja_atuante_id — o cadastro é o
  // mesmo para as duas lojas (loja_atuante_id é só origem, nunca filtro).
  const carregar = async () => {
    setCarregando(true)
    try {
      setLista((await listarFornecedoresBaseUnico(lojaId)) as RegistroFornecedorBase[])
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
      await salvarFornecedorBase(lojaId, editandoId, dados)
      toast({ title: editandoId ? 'Fornecedor atualizado' : 'Fornecedor incluído' })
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
      await excluirFornecedorBasePix(f.id)
      toast({ title: 'Fornecedor excluído' })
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
          <DialogTitle>Base de Fornecedores</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="p-2.5 bg-amber-50/60 border border-amber-200 rounded text-slate-700 text-xs">
            <span className="font-semibold text-amber-900">Banco único L06 + L11:</span> a base de
            fornecedores é compartilhada pelas duas lojas. Incluir, editar ou excluir um fornecedor
            aqui vale para as duas telas (Fornecedor e PIX Fornecedor) — a loja selecionada é só a
            origem do cadastro, nunca um filtro.
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="mb-nome">Fornecedor</Label>
              <Input
                id="mb-nome"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="mb-chave">Chave Pix</Label>
              <Input
                id="mb-chave"
                value={form.chave_pix}
                onChange={(e) => setForm({ ...form, chave_pix: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="mb-contato">Contato</Label>
              <Input
                id="mb-contato"
                value={form.contato}
                onChange={(e) => setForm({ ...form, contato: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="mb-telefone">Telefone</Label>
              <Input
                id="mb-telefone"
                type="tel"
                value={form.telefone}
                onChange={(e) => setForm({ ...form, telefone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="mb-documento">Documento</Label>
              <Input
                id="mb-documento"
                value={form.documento}
                onChange={(e) => setForm({ ...form, documento: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="mb-valor">Valor de Referência</Label>
              <Input
                id="mb-valor"
                inputMode="decimal"
                value={form.valor_referencia}
                onChange={(e) => setForm({ ...form, valor_referencia: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="mb-ativo">Situação</Label>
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
              <Label htmlFor="mb-obs">Observação</Label>
              <Input
                id="mb-obs"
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
                      Nenhum fornecedor na base. Preencha acima e clique em Incluir Fornecedor.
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
