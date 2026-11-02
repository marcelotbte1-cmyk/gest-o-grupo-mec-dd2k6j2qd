import React, { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import {
  listarComprasPedidos,
  criarCompraPedido,
  atualizarCompraPedido,
  excluirCompraPedido,
} from '@/services/comprasLogisticaService'
import type { CompraPedido, StatusCompraPedido } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ShoppingCart, Plus, Search, Trash2, Edit2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { formatarMoeda } from '@/lib/formatters'

export default function ComprasPage() {
  const { lojaAtiva, lojasAutorizadas, canAccessAllStores } = useAuth()
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>(
    lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? ''),
  )

  useEffect(() => {
    if (lojaAtiva?.id && !canAccessAllStores) {
      setLojaSelecionadaId(lojaAtiva.id)
    } else if (lojaAtiva?.id && !lojaSelecionadaId) {
      setLojaSelecionadaId(lojaAtiva.id)
    }
  }, [lojaAtiva, canAccessAllStores, lojaSelecionadaId])

  const [pedidos, setPedidos] = useState<CompraPedido[]>([])
  const [carregando, setCarregando] = useState(false)
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState<string>('todas')

  // Modal
  const [modalAberto, setModalAberto] = useState(false)
  const [itemEdicao, setItemEdicao] = useState<CompraPedido | null>(null)
  const [formLojaId, setFormLojaId] = useState('')
  const [formData, setFormData] = useState(new Date().toISOString().slice(0, 10))
  const [formDescricao, setFormDescricao] = useState('')
  const [formFornecedor, setFormFornecedor] = useState('')
  const [formValor, setFormValor] = useState('')
  const [formStatus, setFormStatus] = useState<StatusCompraPedido>('Pendente')
  const [formResponsavel, setFormResponsavel] = useState('')
  const [formObservacao, setFormObservacao] = useState('')

  const carregar = async () => {
    try {
      setCarregando(true)
      const lojaFiltro = canAccessAllStores
        ? lojaSelecionadaId === 'todas'
          ? undefined
          : lojaSelecionadaId
        : lojaSelecionadaId || lojaAtiva?.id
      const statusFiltro =
        filtroStatus !== 'todas' ? (filtroStatus as StatusCompraPedido) : undefined

      const dados = await listarComprasPedidos({ lojaId: lojaFiltro, status: statusFiltro })
      setPedidos(dados)
    } catch (err: any) {
      toast.error('Erro ao carregar compras: ' + (err.message || ''))
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [lojaSelecionadaId, filtroStatus])

  const abrirModalNovo = () => {
    setItemEdicao(null)
    setFormLojaId(
      lojaSelecionadaId !== 'todas'
        ? lojaSelecionadaId
        : lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? ''),
    )
    setFormData(new Date().toISOString().slice(0, 10))
    setFormDescricao('')
    setFormFornecedor('')
    setFormValor('')
    setFormStatus('Pendente')
    setFormResponsavel('')
    setFormObservacao('')
    setModalAberto(true)
  }

  const abrirModalEditar = (item: CompraPedido) => {
    setItemEdicao(item)
    setFormLojaId(item.loja_id)
    setFormData(item.data ? item.data.slice(0, 10) : new Date().toISOString().slice(0, 10))
    setFormDescricao(item.descricao)
    setFormFornecedor(item.fornecedor || '')
    setFormValor(item.valor ? String(item.valor) : '')
    setFormStatus(item.status)
    setFormResponsavel(item.responsavel || '')
    setFormObservacao(item.observacao || '')
    setModalAberto(true)
  }

  const salvar = async () => {
    if (!formLojaId) {
      toast.error('Selecione a loja')
      return
    }
    if (!formDescricao.trim()) {
      toast.error('Informe a descrição do pedido')
      return
    }

    try {
      const valorNum = formValor ? parseFloat(formValor.replace(',', '.')) : undefined

      if (itemEdicao) {
        await atualizarCompraPedido(itemEdicao.id, {
          loja_id: formLojaId,
          data: formData,
          descricao: formDescricao,
          fornecedor: formFornecedor,
          valor: valorNum,
          status: formStatus,
          responsavel: formResponsavel,
          observacao: formObservacao,
        })
        toast.success('Pedido atualizado com sucesso')
      } else {
        await criarCompraPedido({
          loja_id: formLojaId,
          data: formData,
          descricao: formDescricao,
          fornecedor: formFornecedor,
          valor: valorNum,
          status: formStatus,
          responsavel: formResponsavel,
          observacao: formObservacao,
        })
        toast.success('Pedido cadastrado com sucesso')
      }

      setModalAberto(false)
      carregar()
    } catch (err: any) {
      toast.error('Erro ao salvar: ' + (err.message || ''))
    }
  }

  const excluir = async (item: CompraPedido) => {
    if (!window.confirm(`Deseja excluir o pedido "${item.descricao}"?`)) return
    try {
      await excluirCompraPedido(item.id)
      toast.success('Pedido excluído')
      carregar()
    } catch (err: any) {
      toast.error('Erro ao excluir: ' + (err.message || ''))
    }
  }

  const pedidosFiltrados = useMemo(() => {
    return pedidos.filter((p) => {
      if (busca) {
        const termo = busca.toLowerCase()
        const descMatch = p.descricao.toLowerCase().includes(termo)
        const fornMatch = (p.fornecedor || '').toLowerCase().includes(termo)
        const respMatch = (p.responsavel || '').toLowerCase().includes(termo)
        if (!descMatch && !fornMatch && !respMatch) return false
      }
      return true
    })
  }, [pedidos, busca])

  const formatarDataBR = (dStr?: string) => {
    if (!dStr) return '-'
    const p = dStr.slice(0, 10).split('-')
    if (p.length !== 3) return dStr
    return `${p[2]}/${p[1]}/${p[0]}`
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-primary" />
            Compras e Pedidos
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Gestão de pedidos de compras, suprimentos e insumos operacionais por loja
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canAccessAllStores && lojasAutorizadas.length > 1 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Loja:</span>
              <Select value={lojaSelecionadaId} onValueChange={setLojaSelecionadaId}>
                <SelectTrigger className="w-[200px] h-8 text-xs">
                  <SelectValue placeholder="Selecione a loja" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as Lojas</SelectItem>
                  {lojasAutorizadas.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.codigo} - {l.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="text-xs font-medium px-3 py-1.5 rounded bg-muted/60 text-foreground border">
              Loja: {lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : 'Loja vinculada'}
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={carregar}
            title="Atualizar"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar</span>
          </Button>

          <Button size="sm" className="h-8 text-xs gap-1.5" onClick={abrirModalNovo}>
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Pedido</span>
          </Button>
        </div>
      </div>

      {/* Barra de Filtro */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-muted/20 p-2.5 rounded-md border">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            placeholder="Buscar por descrição, fornecedor, responsável..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <span className="text-xs text-muted-foreground">Status:</span>
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger className="w-[140px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todos os status</SelectItem>
              <SelectItem value="Pendente">Pendente</SelectItem>
              <SelectItem value="Aprovado">Aprovado</SelectItem>
              <SelectItem value="Em cotação">Em cotação</SelectItem>
              <SelectItem value="Entregue">Entregue</SelectItem>
              <SelectItem value="Cancelado">Cancelado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Grade de Compras */}
      <div className="border rounded-md overflow-hidden bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/70 text-muted-foreground font-semibold border-b">
              <tr>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-24">DATA</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28">LOJA</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px]">
                  DESCRIÇÃO DO PEDIDO
                </th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-40">
                  FORNECEDOR
                </th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28 text-right">
                  VALOR
                </th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28">STATUS</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-32">
                  RESPONSÁVEL
                </th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px]">OBSERVAÇÃO</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] text-right w-24">
                  AÇÕES
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {carregando ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-muted-foreground">
                    Carregando pedidos de compras...
                  </td>
                </tr>
              ) : pedidosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-muted-foreground">
                    Nenhum pedido de compra registrado.
                  </td>
                </tr>
              ) : (
                pedidosFiltrados.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-3 font-mono text-muted-foreground whitespace-nowrap">
                      {formatarDataBR(item.data)}
                    </td>
                    <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {item.expand?.loja_id?.codigo || '-'}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-foreground">{item.descricao}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{item.fornecedor || '-'}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-medium">
                      {item.valor !== undefined && item.valor !== null
                        ? formatarMoeda(item.valor)
                        : '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          item.status === 'Entregue' || item.status === 'Aprovado'
                            ? 'text-emerald-700'
                            : item.status === 'Cancelado'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                      {item.responsavel || '-'}
                    </td>
                    <td
                      className="py-2.5 px-3 text-muted-foreground truncate max-w-xs"
                      title={item.observacao}
                    >
                      {item.observacao || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground"
                          onClick={() => abrirModalEditar(item)}
                          title="Editar"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                          onClick={() => excluir(item)}
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Novo/Editar */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {itemEdicao ? 'Editar Pedido de Compra' : 'Novo Pedido de Compra'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Loja *</Label>
                <Select
                  value={formLojaId}
                  onValueChange={setFormLojaId}
                  disabled={!canAccessAllStores && lojasAutorizadas.length <= 1}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue placeholder="Selecione a loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {lojasAutorizadas.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.codigo} - {l.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Data *</Label>
                <Input
                  type="date"
                  value={formData}
                  onChange={(e) => setFormData(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Descrição do Pedido *</Label>
              <Input
                placeholder="Ex: 10 caixas térmicas para transporte..."
                value={formDescricao}
                onChange={(e) => setFormDescricao(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Fornecedor</Label>
                <Input
                  placeholder="Ex: Embalagens Express..."
                  value={formFornecedor}
                  onChange={(e) => setFormFornecedor(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs">Valor Estimado / Total (R$)</Label>
                <Input
                  placeholder="Ex: 450,00"
                  value={formValor}
                  onChange={(e) => setFormValor(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Status *</Label>
                <Select
                  value={formStatus}
                  onValueChange={(v: StatusCompraPedido) => setFormStatus(v)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pendente">Pendente</SelectItem>
                    <SelectItem value="Aprovado">Aprovado</SelectItem>
                    <SelectItem value="Em cotação">Em cotação</SelectItem>
                    <SelectItem value="Entregue">Entregue</SelectItem>
                    <SelectItem value="Cancelado">Cancelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Responsável</Label>
                <Input
                  placeholder="Ex: Gerente Maria..."
                  value={formResponsavel}
                  onChange={(e) => setFormResponsavel(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Observação</Label>
              <Textarea
                placeholder="Observações complementares..."
                value={formObservacao}
                onChange={(e) => setFormObservacao(e.target.value)}
                className="text-xs mt-1 min-h-[60px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => setModalAberto(false)}
            >
              Cancelar
            </Button>
            <Button size="sm" className="text-xs" onClick={salvar}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
