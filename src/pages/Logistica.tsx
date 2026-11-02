import React, { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import {
  listarLogisticaRemessas,
  criarLogisticaRemessa,
  atualizarLogisticaRemessa,
  excluirLogisticaRemessa,
} from '@/services/comprasLogisticaService'
import type { LogisticaRemessa, TipoLogisticaRemessa, StatusLogisticaRemessa } from '@/types'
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
import { Package, Plus, Search, Trash2, Edit2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { formatarMoeda } from '@/lib/formatters'

export default function LogisticaPage() {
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

  const [remessas, setRemessas] = useState<LogisticaRemessa[]>([])
  const [carregando, setCarregando] = useState(false)
  const [busca, setBusca] = useState('')
  const [filtroStatus, setFiltroStatus] = useState<string>('todas')
  const [filtroTipo, setFiltroTipo] = useState<string>('todas')

  // Modal
  const [modalAberto, setModalAberto] = useState(false)
  const [itemEdicao, setItemEdicao] = useState<LogisticaRemessa | null>(null)
  const [formLojaId, setFormLojaId] = useState('')
  const [formData, setFormData] = useState(new Date().toISOString().slice(0, 10))
  const [formDescricao, setFormDescricao] = useState('')
  const [formTipo, setFormTipo] = useState<TipoLogisticaRemessa>('Transferência')
  const [formStatus, setFormStatus] = useState<StatusLogisticaRemessa>('Planejado')
  const [formOrigem, setFormOrigem] = useState('')
  const [formDestino, setFormDestino] = useState('')
  const [formResponsavel, setFormResponsavel] = useState('')
  const [formValor, setFormValor] = useState('')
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
        filtroStatus !== 'todas' ? (filtroStatus as StatusLogisticaRemessa) : undefined
      const tipoFiltro = filtroTipo !== 'todas' ? (filtroTipo as TipoLogisticaRemessa) : undefined

      const dados = await listarLogisticaRemessas({
        lojaId: lojaFiltro,
        status: statusFiltro,
        tipo: tipoFiltro,
      })
      setRemessas(dados)
    } catch (err: any) {
      toast.error('Erro ao carregar remessas logísticas: ' + (err.message || ''))
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [lojaSelecionadaId, filtroStatus, filtroTipo])

  const abrirModalNovo = () => {
    setItemEdicao(null)
    setFormLojaId(
      lojaSelecionadaId !== 'todas'
        ? lojaSelecionadaId
        : lojaAtiva?.id || (lojasAutorizadas[0]?.id ?? ''),
    )
    setFormData(new Date().toISOString().slice(0, 10))
    setFormDescricao('')
    setFormTipo('Transferência')
    setFormStatus('Planejado')
    setFormOrigem(lojaAtiva?.codigo || '')
    setFormDestino('')
    setFormResponsavel('')
    setFormValor('')
    setFormObservacao('')
    setModalAberto(true)
  }

  const abrirModalEditar = (item: LogisticaRemessa) => {
    setItemEdicao(item)
    setFormLojaId(item.loja_id)
    setFormData(item.data ? item.data.slice(0, 10) : new Date().toISOString().slice(0, 10))
    setFormDescricao(item.descricao)
    setFormTipo(item.tipo)
    setFormStatus(item.status)
    setFormOrigem(item.origem || '')
    setFormDestino(item.destino || '')
    setFormResponsavel(item.responsavel || '')
    setFormValor(item.valor ? String(item.valor) : '')
    setFormObservacao(item.observacao || '')
    setModalAberto(true)
  }

  const salvar = async () => {
    if (!formLojaId) {
      toast.error('Selecione a loja')
      return
    }
    if (!formDescricao.trim()) {
      toast.error('Informe a descrição da remessa')
      return
    }

    try {
      const valorNum = formValor ? parseFloat(formValor.replace(',', '.')) : undefined

      if (itemEdicao) {
        await atualizarLogisticaRemessa(itemEdicao.id, {
          loja_id: formLojaId,
          data: formData,
          descricao: formDescricao,
          tipo: formTipo,
          status: formStatus,
          origem: formOrigem,
          destino: formDestino,
          responsavel: formResponsavel,
          valor: valorNum,
          observacao: formObservacao,
        })
        toast.success('Remessa atualizada com sucesso')
      } else {
        await criarLogisticaRemessa({
          loja_id: formLojaId,
          data: formData,
          descricao: formDescricao,
          tipo: formTipo,
          status: formStatus,
          origem: formOrigem,
          destino: formDestino,
          responsavel: formResponsavel,
          valor: valorNum,
          observacao: formObservacao,
        })
        toast.success('Remessa cadastrada com sucesso')
      }

      setModalAberto(false)
      carregar()
    } catch (err: any) {
      toast.error('Erro ao salvar: ' + (err.message || ''))
    }
  }

  const excluir = async (item: LogisticaRemessa) => {
    if (!window.confirm(`Deseja excluir a remessa "${item.descricao}"?`)) return
    try {
      await excluirLogisticaRemessa(item.id)
      toast.success('Remessa excluída')
      carregar()
    } catch (err: any) {
      toast.error('Erro ao excluir: ' + (err.message || ''))
    }
  }

  const remessasFiltradas = useMemo(() => {
    return remessas.filter((r) => {
      if (busca) {
        const termo = busca.toLowerCase()
        const descMatch = r.descricao.toLowerCase().includes(termo)
        const origMatch = (r.origem || '').toLowerCase().includes(termo)
        const destMatch = (r.destino || '').toLowerCase().includes(termo)
        const respMatch = (r.responsavel || '').toLowerCase().includes(termo)
        if (!descMatch && !origMatch && !destMatch && !respMatch) return false
      }
      return true
    })
  }, [remessas, busca])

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
            <Package className="w-6 h-6 text-primary" />
            Logística e Transferências
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Controle de remessas, transferências entre lojas e envio de suprimentos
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
            <span>Nova Remessa</span>
          </Button>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-muted/20 p-2.5 rounded-md border">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            placeholder="Buscar por descrição, origem, destino..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
          <span className="text-xs text-muted-foreground">Tipo:</span>
          <Select value={filtroTipo} onValueChange={setFiltroTipo}>
            <SelectTrigger className="w-[140px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todos os tipos</SelectItem>
              <SelectItem value="Transferência">Transferência</SelectItem>
              <SelectItem value="Entrega">Entrega</SelectItem>
              <SelectItem value="Devolução">Devolução</SelectItem>
              <SelectItem value="Suprimentos">Suprimentos</SelectItem>
              <SelectItem value="Outro">Outro</SelectItem>
            </SelectContent>
          </Select>

          <span className="text-xs text-muted-foreground ml-2">Status:</span>
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger className="w-[140px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todos os status</SelectItem>
              <SelectItem value="Planejado">Planejado</SelectItem>
              <SelectItem value="Em trânsito">Em trânsito</SelectItem>
              <SelectItem value="Entregue">Entregue</SelectItem>
              <SelectItem value="Cancelado">Cancelado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Grade de Logística */}
      <div className="border rounded-md overflow-hidden bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/70 text-muted-foreground font-semibold border-b">
              <tr>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-24">DATA</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28">LOJA</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px]">DESCRIÇÃO</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-32">TIPO</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28">ORIGEM</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28">DESTINO</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-28">STATUS</th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-32">
                  RESPONSÁVEL
                </th>
                <th className="py-2.5 px-3 uppercase tracking-wider text-[11px] w-24 text-right">
                  VALOR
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
                  <td colSpan={11} className="text-center py-8 text-muted-foreground">
                    Carregando remessas logísticas...
                  </td>
                </tr>
              ) : remessasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={11} className="text-center py-8 text-muted-foreground">
                    Nenhuma remessa logística registrada.
                  </td>
                </tr>
              ) : (
                remessasFiltradas.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-3 font-mono text-muted-foreground whitespace-nowrap">
                      {formatarDataBR(item.data)}
                    </td>
                    <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                      {item.expand?.loja_id?.codigo || '-'}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-foreground">{item.descricao}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                      {item.tipo}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                      {item.origem || '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                      {item.destino || '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          item.status === 'Entregue'
                            ? 'text-emerald-700'
                            : item.status === 'Em trânsito'
                              ? 'text-blue-700'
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
                    <td className="py-2.5 px-3 text-right font-mono font-medium whitespace-nowrap">
                      {item.valor !== undefined && item.valor !== null
                        ? formatarMoeda(item.valor)
                        : '-'}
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
              {itemEdicao ? 'Editar Remessa' : 'Nova Remessa Logística'}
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
              <Label className="text-xs">Descrição *</Label>
              <Input
                placeholder="Ex: Transferência de 50 barras chocolate para L02..."
                value={formDescricao}
                onChange={(e) => setFormDescricao(e.target.value)}
                className="h-8 text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Tipo *</Label>
                <Select
                  value={formTipo}
                  onValueChange={(v: TipoLogisticaRemessa) => setFormTipo(v)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Transferência">Transferência</SelectItem>
                    <SelectItem value="Entrega">Entrega</SelectItem>
                    <SelectItem value="Devolução">Devolução</SelectItem>
                    <SelectItem value="Suprimentos">Suprimentos</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Status *</Label>
                <Select
                  value={formStatus}
                  onValueChange={(v: StatusLogisticaRemessa) => setFormStatus(v)}
                >
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Planejado">Planejado</SelectItem>
                    <SelectItem value="Em trânsito">Em trânsito</SelectItem>
                    <SelectItem value="Entregue">Entregue</SelectItem>
                    <SelectItem value="Cancelado">Cancelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Origem</Label>
                <Input
                  placeholder="Ex: Matriz / L01..."
                  value={formOrigem}
                  onChange={(e) => setFormOrigem(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs">Destino</Label>
                <Input
                  placeholder="Ex: L02 Taubaté..."
                  value={formDestino}
                  onChange={(e) => setFormDestino(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Responsável / Portador</Label>
                <Input
                  placeholder="Ex: Motorista Carlos..."
                  value={formResponsavel}
                  onChange={(e) => setFormResponsavel(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-xs">Valor Frete / Custo (R$)</Label>
                <Input
                  placeholder="Ex: 85,00"
                  value={formValor}
                  onChange={(e) => setFormValor(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Observação</Label>
              <Textarea
                placeholder="Observações de entrega, romaneio, rastreio..."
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
