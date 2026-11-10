import React, { useEffect, useMemo, useState } from 'react'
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
import { Pencil, Plus, Store, Trash2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  criarFornecedorCaixinha,
  excluirFornecedorCaixinha,
  atualizarFornecedorCaixinha,
  type FornecedorCaixinha,
} from '@/services/caixinhaFornecedores'

interface ModalFornecedoresCaixinhaProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  fornecedores: FornecedorCaixinha[]
  carregando: boolean
  podeEditar: boolean
  usuarioId?: string
  onAtualizado: () => void
}

// Modal do cadastro global de fornecedores/pré-descrições da Caixinha.
// Texto linear, sem badges. Incluir, editar (renomear) e excluir com confirmação.
export const ModalFornecedoresCaixinha: React.FC<ModalFornecedoresCaixinhaProps> = ({
  aberto,
  onOpenChange,
  fornecedores,
  carregando,
  podeEditar,
  usuarioId,
  onAtualizado,
}) => {
  const { toast } = useToast()

  // Inclusão
  const [novaDescricao, setNovaDescricao] = useState('')
  const [incluindo, setIncluindo] = useState(false)

  // Edição
  const [itemEditando, setItemEditando] = useState<FornecedorCaixinha | null>(null)
  const [descricaoEdicao, setDescricaoEdicao] = useState('')
  const [salvandoEdicao, setSalvandoEdicao] = useState(false)

  // Exclusão
  const [itemParaExcluir, setItemParaExcluir] = useState<FornecedorCaixinha | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  useEffect(() => {
    if (!aberto) {
      setNovaDescricao('')
      setItemEditando(null)
      setDescricaoEdicao('')
      setItemParaExcluir(null)
    }
  }, [aberto])

  const ordenados = useMemo(
    () =>
      [...fornecedores].sort((a, b) =>
        a.ordem !== b.ordem ? a.ordem - b.ordem : a.descricao.localeCompare(b.descricao, 'pt-BR'),
      ),
    [fornecedores],
  )

  const handleIncluir = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!novaDescricao.trim()) {
      toast({ title: 'Descrição obrigatória', variant: 'destructive' })
      return
    }
    const duplicado = fornecedores.some(
      (f) => f.descricao.trim().toLowerCase() === novaDescricao.trim().toLowerCase(),
    )
    if (duplicado) {
      toast({
        title: 'Descrição já cadastrada',
        description: 'Já existe um fornecedor da caixinha com essa descrição.',
        variant: 'destructive',
      })
      return
    }
    try {
      setIncluindo(true)
      await criarFornecedorCaixinha({ descricao: novaDescricao.trim() }, usuarioId)
      toast({ title: 'Fornecedor incluído com sucesso.' })
      setNovaDescricao('')
      onAtualizado()
    } catch (err: any) {
      toast({
        title: 'Erro ao incluir fornecedor',
        description: err.message || 'Falha ao gravar o cadastro.',
        variant: 'destructive',
      })
    } finally {
      setIncluindo(false)
    }
  }

  const iniciarEdicao = (f: FornecedorCaixinha) => {
    setItemEditando(f)
    setDescricaoEdicao(f.descricao)
  }

  const handleSalvarEdicao = async () => {
    if (!itemEditando) return
    const descNova = descricaoEdicao.trim()
    if (!descNova) {
      toast({ title: 'Descrição obrigatória', variant: 'destructive' })
      return
    }
    if (descNova === itemEditando.descricao.trim()) {
      setItemEditando(null)
      return
    }
    const duplicado = fornecedores.some(
      (f) =>
        f.id !== itemEditando.id && f.descricao.trim().toLowerCase() === descNova.toLowerCase(),
    )
    if (duplicado) {
      toast({
        title: 'Descrição já cadastrada',
        description: 'Já existe outro fornecedor da caixinha com essa descrição.',
        variant: 'destructive',
      })
      return
    }
    try {
      setSalvandoEdicao(true)
      await atualizarFornecedorCaixinha(itemEditando.id, { descricao: descNova }, usuarioId)
      toast({
        title: 'Fornecedor renomeado',
        description: `A lista de sugestões passa a exibir "${descNova}". Lançamentos existentes mantêm o texto antigo.`,
      })
      setItemEditando(null)
      setDescricaoEdicao('')
      onAtualizado()
    } catch (err: any) {
      toast({
        title: 'Erro ao renomear fornecedor',
        description: err.message || 'Falha ao gravar a alteração.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoEdicao(false)
    }
  }

  const handleExcluir = async () => {
    if (!itemParaExcluir) return
    try {
      setExcluindo(true)
      await excluirFornecedorCaixinha(itemParaExcluir.id, usuarioId)
      toast({
        title: 'Fornecedor excluído',
        description: 'O item saiu do cadastro e das sugestões do datalist.',
      })
      setItemParaExcluir(null)
      onAtualizado()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir fornecedor',
        description: err.message || 'Falha na exclusão.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <>
      <Dialog open={aberto} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Store className="w-4 h-4 text-amber-600" />
              Fornecedores da Caixinha — Pré-Descrições Cadastradas
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cadastro GLOBAL: todas as lojas usam a mesma lista de descrições. As descrições
              aparecem no datalist do novo lançamento.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {!podeEditar && (
              <p className="text-[11px] text-slate-500">
                Somente Administrador e Financeiro podem incluir, editar ou excluir os itens deste
                cadastro.
              </p>
            )}

            {podeEditar && (
              <form onSubmit={handleIncluir} className="flex items-center gap-2">
                <Input
                  type="text"
                  placeholder="Nova descrição (ex: Material de Higiene)"
                  value={novaDescricao}
                  onChange={(e) => setNovaDescricao(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={incluindo || !novaDescricao.trim()}
                  className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  {incluindo ? 'Incluindo...' : 'Incluir'}
                </Button>
              </form>
            )}

            <div className="border border-slate-200 rounded max-h-72 overflow-y-auto divide-y divide-slate-100">
              {carregando ? (
                <p className="p-4 text-center text-slate-400">Carregando cadastro...</p>
              ) : ordenados.length === 0 ? (
                <p className="p-4 text-center text-slate-400">
                  Nenhuma descrição cadastrada. Inclua a primeira acima.
                </p>
              ) : (
                ordenados.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                    {itemEditando?.id === f.id ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <Input
                          type="text"
                          value={descricaoEdicao}
                          onChange={(e) => setDescricaoEdicao(e.target.value)}
                          className="h-7 text-xs"
                          autoFocus
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={salvandoEdicao}
                          onClick={handleSalvarEdicao}
                          className="h-7 text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white shrink-0"
                        >
                          {salvandoEdicao ? 'Salvando...' : 'Salvar'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setItemEditando(null)}
                          className="h-7 text-[11px] shrink-0"
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <>
                        <span className="text-xs text-slate-800 font-medium truncate">
                          {f.descricao}
                          {!f.ativo && <span className="text-slate-400"> (inativo)</span>}
                        </span>
                        {podeEditar && (
                          <span className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => iniciarEdicao(f)}
                              className="p-1 text-slate-400 hover:text-slate-700 transition-colors"
                              title="Editar descrição"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemParaExcluir(f)}
                              className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                              title="Excluir descrição"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação de exclusão de fornecedor */}
      <Dialog
        open={itemParaExcluir !== null}
        onOpenChange={(ab) => {
          if (!ab) setItemParaExcluir(null)
        }}
      >
        <DialogContent className="max-w-md text-xs">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Confirmar Exclusão de Fornecedor
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              A descrição sai do cadastro global e deixa de aparecer nas sugestões do datalist.
            </DialogDescription>
          </DialogHeader>
          {itemParaExcluir && (
            <div className="space-y-2 py-2 text-slate-700">
              <p>
                Excluir a descrição <strong>{itemParaExcluir.descricao}</strong> do cadastro de
                fornecedores da caixinha?
              </p>
              <p className="text-[11px] text-slate-500">
                Lançamentos existentes do livro de caixinha que usam essa descrição continuam com o
                texto — não há vínculo entre eles e o cadastro.
              </p>
            </div>
          )}
          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={excluindo}
              onClick={() => setItemParaExcluir(null)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={excluindo}
              onClick={handleExcluir}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              {excluindo ? 'Excluindo...' : 'Sim, Excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export default ModalFornecedoresCaixinha
