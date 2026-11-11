import React, { useMemo, useState } from 'react'
import {
  ComprasCatalogoItem,
  alternarAtivoItemCatalogo,
  excluirItensCatalogoEmLote,
} from '@/services/compras'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Plus,
  FileSpreadsheet,
  Pencil,
  Trash2,
  Search,
  Filter,
  CheckCircle,
  XCircle,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { ModalItemCatalogo } from './ModalItemCatalogo'
import { ModalImportarCatalogoXlsx } from './ModalImportarCatalogoXlsx'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'

interface AbaCatalogoItensProps {
  catalogo: ComprasCatalogoItem[]
  podeEditar: boolean
  carregando: boolean
  onRecarregar: () => void
}

export const AbaCatalogoItens: React.FC<AbaCatalogoItensProps> = ({
  catalogo,
  podeEditar,
  carregando,
  onRecarregar,
}) => {
  const { toast } = useToast()

  const [busca, setBusca] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas')
  const [statusFiltro, setStatusFiltro] = useState<'todos' | 'ativos' | 'inativos'>('todos')
  const [lojaFiltro, setLojaFiltro] = useState<'todas' | 'L01' | 'L06' | 'L11'>('todas')

  const [modalItemAberto, setModalItemAberto] = useState(false)
  const [itemParaEditar, setItemParaEditar] = useState<ComprasCatalogoItem | null>(null)

  const [modalImportarAberto, setModalImportarAberto] = useState(false)

  const [itemParaExcluir, setItemParaExcluir] = useState<ComprasCatalogoItem | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  // Categorias únicas
  const categorias = useMemo(() => {
    const setCats = new Set<string>()
    catalogo.forEach((c) => {
      if (c.categoria) setCats.add(c.categoria)
    })
    return Array.from(setCats).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [catalogo])

  type ColunaCatalogo = 'categoria' | 'item' | 'unidade' | 'lojas' | 'status'
  const [ordCatalogo, setOrdCatalogo] = useState<EstadoOrdenacao<ColunaCatalogo> | null>({
    campo: 'categoria',
    direcao: 'asc',
  })

  // Filtros aplicados
  const itensFiltrados = useMemo(() => {
    const filtrados = catalogo.filter((it) => {
      if (categoriaFiltro !== 'todas' && it.categoria !== categoriaFiltro) return false
      if (statusFiltro === 'ativos' && !it.ativo) return false
      if (statusFiltro === 'inativos' && it.ativo) return false
      if (
        lojaFiltro !== 'todas' &&
        Array.isArray(it.lojas_codigos) &&
        !it.lojas_codigos.includes(lojaFiltro)
      ) {
        return false
      }
      if (busca) {
        const termo = busca.toLowerCase()
        const matchItem = it.item.toLowerCase().includes(termo)
        const matchCat = it.categoria.toLowerCase().includes(termo)
        if (!matchItem && !matchCat) return false
      }
      return true
    })

    return ordenarLista(filtrados, ordCatalogo, (it, campo) => {
      switch (campo) {
        case 'categoria':
          return it.categoria || ''
        case 'item':
          return it.item || ''
        case 'unidade':
          return it.unidade || ''
        case 'lojas':
          return Array.isArray(it.lojas_codigos) ? it.lojas_codigos.join(', ') : ''
        case 'status':
          return it.ativo ? 'Ativo' : 'Inativo'
        default:
          return ''
      }
    })
  }, [catalogo, categoriaFiltro, statusFiltro, lojaFiltro, busca, ordCatalogo])

  const handleAlternarAtivo = async (item: ComprasCatalogoItem) => {
    if (!podeEditar) return
    try {
      const novoAtivo = !item.ativo
      await alternarAtivoItemCatalogo(item.id, novoAtivo)
      toast({
        title: novoAtivo ? 'Item ativado' : 'Item desativado',
        description: novoAtivo
          ? 'O item agora está disponível para novos pedidos.'
          : 'O item foi desativado para novos pedidos. O histórico existente foi preservado.',
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao alterar status',
        description: err.message || 'Falha ao atualizar o item.',
        variant: 'destructive',
      })
    }
  }

  const handleExcluir = async () => {
    if (!itemParaExcluir) return
    try {
      setExcluindo(true)
      await excluirItensCatalogoEmLote([itemParaExcluir.id])
      toast({
        title: 'Item excluído',
        description: `O item "${itemParaExcluir.item}" foi excluído do catálogo.`,
      })
      setItemParaExcluir(null)
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir item',
        description: err.message || 'Falha na exclusão do item.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Barra de Ações do Catálogo */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar item ou categoria..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>

          <select
            value={categoriaFiltro}
            onChange={(e) => setCategoriaFiltro(e.target.value)}
            aria-label="Filtrar por Categoria"
            className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
          >
            <option value="todas">Todas as Categorias</option>
            {categorias.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={lojaFiltro}
            onChange={(e) => setLojaFiltro(e.target.value as any)}
            aria-label="Filtrar por Loja"
            className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
          >
            <option value="todas">Todas as Lojas</option>
            <option value="L01">L01</option>
            <option value="L06">L06</option>
            <option value="L11">L11</option>
          </select>

          <select
            value={statusFiltro}
            onChange={(e) => setStatusFiltro(e.target.value as any)}
            aria-label="Filtrar por Status"
            className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
          >
            <option value="todos">Todos os Status</option>
            <option value="ativos">Apenas Ativos</option>
            <option value="inativos">Apenas Inativos</option>
          </select>
        </div>

        {podeEditar && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalImportarAberto(true)}
              className="h-8 text-xs font-medium"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1 text-emerald-700" />
              Importar Planilha XLSX
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => {
                setItemParaEditar(null)
                setModalItemAberto(true)
              }}
              className="h-8 text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Novo Item
            </Button>
          </div>
        )}
      </div>

      {/* Tabela do Catálogo */}
      <div className="border border-slate-200 rounded bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-slate-100">
            <thead className="bg-slate-100/60 text-[11px] font-bold text-slate-700 uppercase">
              <tr>
                <CabecalhoOrdenavel
                  campo="categoria"
                  label="CATEGORIA"
                  ordenacao={ordCatalogo}
                  onOrdenar={(c) => setOrdCatalogo((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="px-3 py-2"
                />
                <CabecalhoOrdenavel
                  campo="item"
                  label="ITEM / MATERIAL"
                  ordenacao={ordCatalogo}
                  onOrdenar={(c) => setOrdCatalogo((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="px-3 py-2"
                />
                <CabecalhoOrdenavel
                  campo="unidade"
                  label="UNIDADE"
                  ordenacao={ordCatalogo}
                  onOrdenar={(c) => setOrdCatalogo((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="px-3 py-2"
                />
                <CabecalhoOrdenavel
                  campo="lojas"
                  label="LOJAS"
                  ordenacao={ordCatalogo}
                  onOrdenar={(c) => setOrdCatalogo((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  className="px-3 py-2"
                />
                <CabecalhoOrdenavel
                  campo="status"
                  label="STATUS"
                  ordenacao={ordCatalogo}
                  onOrdenar={(c) => setOrdCatalogo((prev) => alternarOrdenacao(prev, c, 'asc'))}
                  alinhamento="center"
                  className="px-3 py-2 text-center"
                />
                {podeEditar && <th className="px-3 py-2 text-center">AÇÕES</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {carregando ? (
                <tr>
                  <td colSpan={podeEditar ? 6 : 5} className="px-3 py-8 text-center text-slate-400">
                    Carregando catálogo de itens...
                  </td>
                </tr>
              ) : itensFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={podeEditar ? 6 : 5} className="px-3 py-8 text-center text-slate-400">
                    Nenhum item encontrado no catálogo. Cadastre um novo item ou importe a planilha
                    XLSX.
                  </td>
                </tr>
              ) : (
                itensFiltrados.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50/50">
                    <td className="px-3 py-2 text-slate-500 font-medium">{it.categoria}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {it.item}
                      {!it.ativo && (
                        <span className="ml-1.5 text-[11px] text-slate-400 font-normal">
                          (desativado para novos pedidos)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{it.unidade || 'UN'}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {Array.isArray(it.lojas_codigos) && it.lojas_codigos.length > 0
                        ? it.lojas_codigos.join(', ')
                        : 'L01, L06, L11'}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleAlternarAtivo(it)}
                        disabled={!podeEditar}
                        className={`text-xs font-semibold cursor-pointer ${
                          it.ativo ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                        title="Clique para alternar o status do item"
                      >
                        {it.ativo ? 'Ativo' : 'Inativo'}
                      </button>
                    </td>
                    {podeEditar && (
                      <td className="px-3 py-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setItemParaEditar(it)
                              setModalItemAberto(true)
                            }}
                            className="p-1 text-slate-400 hover:text-slate-800 transition-colors"
                            title="Editar item"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setItemParaExcluir(it)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                            title="Excluir item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de inclusão / edição de item */}
      <ModalItemCatalogo
        aberto={modalItemAberto}
        onOpenChange={setModalItemAberto}
        itemParaEditar={itemParaEditar}
        categoriasExistentes={categorias}
        onSucesso={() => {
          onRecarregar()
        }}
      />

      {/* Modal de importação de catálogo via planilha XLSX */}
      <ModalImportarCatalogoXlsx
        aberto={modalImportarAberto}
        onOpenChange={setModalImportarAberto}
        onSucesso={() => {
          onRecarregar()
        }}
      />

      {/* Diálogo de confirmação de exclusão */}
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
              Confirmar Exclusão de Item do Catálogo
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O item será removido do catálogo. Se preferir mantê-lo no histórico sem que apareça em
              novos pedidos, utilize a opção de desativar.
            </DialogDescription>
          </DialogHeader>

          {itemParaExcluir && (
            <div className="space-y-2 py-2 text-slate-700">
              <p>
                Deseja excluir permanentemente o item <strong>{itemParaExcluir.item}</strong> (
                {itemParaExcluir.categoria})?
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
    </div>
  )
}

export default AbaCatalogoItens
