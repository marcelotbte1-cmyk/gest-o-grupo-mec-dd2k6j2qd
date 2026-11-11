import React, { useMemo, useState } from 'react'
import { Plus, Search, Upload, Download, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import {
  LimpezaCatalogoItem,
  LimpezaFornecedor,
  UsuarioAuditoria,
  alternarAtivoItemCatalogoLimpeza,
  excluirItensCatalogoLimpeza,
  listarFornecedoresLimpeza,
} from '@/services/limpezaMensal'
import { lojasDeItem } from './util'
import { ModalItemCatalogo } from './ModalItemCatalogo'
import { ModalImportarCatalogoXlsx } from './ModalImportarCatalogoXlsx'
import { ModalConfirmacao } from './ModalConfirmacao'

interface AbaCatalogoItensProps {
  itens: LimpezaCatalogoItem[]
  carregando: boolean
  onRecarregar: () => void
  auditoria: UsuarioAuditoria
}

export const AbaCatalogoItens: React.FC<AbaCatalogoItensProps> = ({
  itens,
  carregando,
  onRecarregar,
  auditoria,
}) => {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [modalAberto, setModalAberto] = useState(false)
  const [itemEdicao, setItemEdicao] = useState<LimpezaCatalogoItem | null>(null)
  const [importarAberto, setImportarAberto] = useState(false)
  const [exclusaoAberta, setExclusaoAberta] = useState(false)
  const [itemParaExcluir, setItemParaExcluir] = useState<LimpezaCatalogoItem | null>(null)
  const [excluindo, setExcluindo] = useState(false)
  const [fornecedores, setFornecedores] = useState<LimpezaFornecedor[]>([])

  const nomesFornecedores = useMemo(() => {
    const set = new Set<string>()
    for (const it of itens) if (it.fornecedor) set.add(it.fornecedor)
    for (const f of fornecedores) if (f.nome) set.add(f.nome)
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [itens, fornecedores])

  const itensFiltrados = useMemo(() => {
    return itens.filter((it) => {
      if (categoriaFiltro !== 'todas' && it.categoria !== categoriaFiltro) return false
      if (busca) {
        const t = busca.toLowerCase()
        const matchItem = it.item.toLowerCase().includes(t)
        const matchForn = (it.fornecedor || '').toLowerCase().includes(t)
        if (!matchItem && !matchForn) return false
      }
      return true
    })
  }, [itens, busca, categoriaFiltro])

  const abrirNovo = () => {
    setItemEdicao(null)
    setModalAberto(true)
  }

  const abrirEdicao = (it: LimpezaCatalogoItem) => {
    setItemEdicao(it)
    setModalAberto(true)
  }

  const aoAbrirModal = () => {
    listarFornecedoresLimpeza().then(setFornecedores)
  }

  const handleAlternarAtivo = async (it: LimpezaCatalogoItem) => {
    try {
      await alternarAtivoItemCatalogoLimpeza(it, auditoria)
      toast({
        title: it.ativo ? 'Item inativado' : 'Item reativado',
        description: it.item,
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar item',
        description: err.message || 'Falha ao alterar o item.',
        variant: 'destructive',
      })
    }
  }

  const handleConfirmarExclusao = async () => {
    if (!itemParaExcluir) return
    try {
      setExcluindo(true)
      const res = await excluirItensCatalogoLimpeza([itemParaExcluir.id], auditoria)
      if (res.falhas > 0) {
        toast({
          title: 'Erro ao excluir item',
          description: 'A exclusão falhou — tente novamente.',
          variant: 'destructive',
        })
      } else {
        toast({ title: 'Item excluído', description: itemParaExcluir.item })
      }
      setExclusaoAberta(false)
      setItemParaExcluir(null)
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir item',
        description: err.message || 'Falha ao excluir o item.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar item ou fornecedor..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
          <select
            value={categoriaFiltro}
            onChange={(e) => setCategoriaFiltro(e.target.value)}
            aria-label="Filtrar por categoria"
            className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700 font-medium"
          >
            <option value="todas">Todas as Categorias</option>
            <option value="Limpeza">Limpeza</option>
            <option value="Descartável">Descartável</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              aoAbrirModal()
              setImportarAberto(true)
            }}
            className="h-8 text-xs font-medium"
          >
            <Upload className="w-3.5 h-3.5 mr-1 text-emerald-700" />
            Importar XLSX
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              aoAbrirModal()
              abrirNovo()
            }}
            className="h-8 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Novo Item
          </Button>
        </div>
      </div>

      <div className="border border-slate-200 rounded bg-white overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-slate-200">
            <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
              <tr>
                <th className="px-3 py-2">Item / Material</th>
                <th className="px-3 py-2">Fornecedor</th>
                <th className="px-3 py-2">Categoria</th>
                <th className="px-3 py-2">Lojas</th>
                <th className="px-2 py-2 text-center w-16">UN</th>
                <th className="px-2 py-2 text-center w-20">Status</th>
                <th className="px-2 py-2 text-center w-24 nao-imprimir">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {carregando ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Carregando catálogo...
                  </td>
                </tr>
              ) : itensFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                    Nenhum item encontrado. Importe a planilha ou cadastre manualmente.
                  </td>
                </tr>
              ) : (
                itensFiltrados.map((it) => {
                  const lojas = lojasDeItem(it)
                  return (
                    <tr key={it.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-3 py-1.5 font-medium text-slate-900">{it.item}</td>
                      <td className="px-3 py-1.5 text-slate-600">{it.fornecedor || '—'}</td>
                      <td className="px-3 py-1.5">
                        <span
                          className={`text-[11px] font-semibold ${
                            it.categoria === 'Limpeza' ? 'text-sky-700' : 'text-amber-700'
                          }`}
                        >
                          {it.categoria}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-slate-600">
                        {lojas.length > 0 ? lojas.join(', ') : 'Todas'}
                      </td>
                      <td className="px-2 py-1.5 text-center text-slate-500">
                        {it.unidade || 'UN'}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleAlternarAtivo(it)}
                          className={`text-[11px] font-semibold ${
                            it.ativo ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {it.ativo ? 'Ativo' : 'Inativo'}
                        </button>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => abrirEdicao(it)}
                            className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50"
                            title="Editar item"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setItemParaExcluir(it)
                              setExclusaoAberta(true)
                            }}
                            className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                            title="Excluir item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        {itensFiltrados.length} de {itens.length} itens • Categorias: Limpeza e Descartável
      </p>

      <ModalItemCatalogo
        aberto={modalAberto}
        onOpenChange={setModalAberto}
        itemEdicao={itemEdicao}
        categoriasExistentes={nomesFornecedores}
        onSucesso={onRecarregar}
        auditoria={auditoria}
      />

      <ModalImportarCatalogoXlsx
        aberto={importarAberto}
        onOpenChange={setImportarAberto}
        onSucesso={onRecarregar}
        auditoria={auditoria}
      />

      <ModalConfirmacao
        aberto={exclusaoAberta}
        onOpenChange={setExclusaoAberta}
        titulo="Excluir item do catálogo"
        descricao={`Excluir "${itemParaExcluir?.item || ''}" do catálogo? Esta ação não pode ser desfeita.`}
        rotuloConfirmar={excluindo ? 'Excluindo...' : 'Excluir'}
        onConfirmar={handleConfirmarExclusao}
      />
    </div>
  )
}

export default AbaCatalogoItens
