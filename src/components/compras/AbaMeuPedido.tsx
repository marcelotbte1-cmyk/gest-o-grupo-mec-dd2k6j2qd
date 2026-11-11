import React, { useEffect, useMemo, useState } from 'react'
import {
  ComprasCatalogoItem,
  ComprasPedido,
  ComprasPedidoItem,
  salvarRascunhoPedido,
  enviarPedidoSemana,
  reabrirPedidoSemana,
  verificarBloqueioEnvioSemanal,
  MSG_BLOQUEIO_PEDIDO_ANTERIOR,
} from '@/services/compras'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Save, Send, RotateCcw, Search, CheckCircle, Clock, AlertCircle, Lock } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

interface AbaMeuPedidoProps {
  lojaCodigo: string
  lojaNome: string
  competencia: string
  pedido: ComprasPedido | null
  itensPedido: ComprasPedidoItem[]
  catalogo: ComprasCatalogoItem[]
  carregando: boolean
  podeReabrir: boolean
  onRecarregar: () => void
}

export const AbaMeuPedido: React.FC<AbaMeuPedidoProps> = ({
  lojaCodigo,
  lojaNome,
  competencia,
  pedido,
  itensPedido,
  catalogo,
  carregando,
  podeReabrir,
  onRecarregar,
}) => {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas')
  const [quantidades, setQuantidades] = useState<Record<string, number>>({})
  const [salvandoRascunho, setSalvandoRascunho] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [reabrindo, setReabrindo] = useState(false)
  const [mensagemBloqueio, setMensagemBloqueio] = useState('')

  // Ciclo fechado: verifica se o pedido da SEMANA ANTERIOR já foi concluído pelo gestor.
  // Rascunho sempre liberado; o bloqueio vale somente para o botão Enviar.
  useEffect(() => {
    let ativo = true
    const verificar = async () => {
      if (lojaCodigo && competencia) {
        const msg = await verificarBloqueioEnvioSemanal(lojaCodigo, competencia)
        if (ativo) setMensagemBloqueio(msg || '')
      }
    }
    verificar()
    return () => {
      ativo = false
    }
  }, [pedido, competencia, lojaCodigo])

  // Sincroniza quantidades a partir dos itens do pedido existente
  React.useEffect(() => {
    const mapa: Record<string, number> = {}
    for (const it of itensPedido) {
      if (it.catalogo_item_id && it.quantidade_solicitada > 0) {
        mapa[it.catalogo_item_id] = it.quantidade_solicitada
      }
    }
    setQuantidades(mapa)
  }, [itensPedido])

  const statusPedido = pedido?.status || 'Aberto'
  const estaBloqueadoParaEdicao = statusPedido === 'Enviado' || statusPedido === 'Concluído'

  // Categorias disponíveis no catálogo
  const categorias = useMemo(() => {
    const cats = new Set<string>()
    catalogo.forEach((c) => {
      if (c.categoria) cats.add(c.categoria)
    })
    return Array.from(cats).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [catalogo])

  // Filtragem de catálogo para a loja atual
  const itensFiltrados = useMemo(() => {
    return catalogo.filter((it) => {
      if (categoriaFiltro !== 'todas' && it.categoria !== categoriaFiltro) return false
      if (busca) {
        const termo = busca.toLowerCase()
        const matchItem = it.item.toLowerCase().includes(termo)
        const matchCat = it.categoria.toLowerCase().includes(termo)
        if (!matchItem && !matchCat) return false
      }
      return true
    })
  }, [catalogo, categoriaFiltro, busca])

  // Agrupamento por categoria em ordem ALFABÉTICA estrita e itens em ordem ALFABÉTICA estrita
  const gruposPorCategoria = useMemo(() => {
    const mapa = new Map<string, ComprasCatalogoItem[]>()
    for (const it of itensFiltrados) {
      const cat = it.categoria || 'Mercado em Geral'
      if (!mapa.has(cat)) mapa.set(cat, [])
      mapa.get(cat)!.push(it)
    }

    const categoriasOrdenadas = Array.from(mapa.keys()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }),
    )

    return categoriasOrdenadas.map((cat) => {
      const its = mapa.get(cat) || []
      const itsOrdenados = [...its].sort((a, b) =>
        a.item.localeCompare(b.item, 'pt-BR', { sensitivity: 'base' }),
      )
      return [cat, itsOrdenados] as [string, ComprasCatalogoItem[]]
    })
  }, [itensFiltrados])

  // Totalizadores do rascunho
  const totais = useMemo(() => {
    let itensComQtd = 0
    let totalUnidades = 0
    for (const [catId, qtd] of Object.entries(quantidades)) {
      if (qtd > 0) {
        itensComQtd++
        totalUnidades += qtd
      }
    }
    return { itensComQtd, totalUnidades }
  }, [quantidades])

  const handleQtdChange = (catalogoId: string, valStr: string) => {
    if (estaBloqueadoParaEdicao) return
    const num = valStr === '' ? 0 : Math.max(0, Number(valStr) || 0)
    setQuantidades((prev) => ({
      ...prev,
      [catalogoId]: num,
    }))
  }

  const handleSalvarRascunho = async () => {
    if (!pedido) return
    try {
      setSalvandoRascunho(true)
      await salvarRascunhoPedido(pedido.id, quantidades)
      toast({
        title: 'Rascunho salvo',
        description: 'As quantidades preenchidas foram guardadas com sucesso.',
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar rascunho',
        description: err.message || 'Falha ao salvar as quantidades.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoRascunho(false)
    }
  }

  const handleEnviarPedido = async () => {
    if (!pedido) return

    if (totais.itensComQtd === 0) {
      toast({
        title: 'Pedido sem itens',
        description: 'Preencha a quantidade de ao menos um item antes de enviar o pedido.',
        variant: 'destructive',
      })
      return
    }

    // Revalidação do ciclo fechado no momento do envio
    const msgBloqueio = await verificarBloqueioEnvioSemanal(lojaCodigo, competencia)
    if (msgBloqueio) {
      setMensagemBloqueio(msgBloqueio)
      toast({
        title: 'Envio bloqueado',
        description: MSG_BLOQUEIO_PEDIDO_ANTERIOR,
        variant: 'destructive',
      })
      return
    }

    try {
      setEnviando(true)
      // Salva rascunho primeiro para garantir consistência
      await salvarRascunhoPedido(pedido.id, quantidades)
      await enviarPedidoSemana(pedido.id)

      toast({
        title: 'Pedido semanal enviado',
        description:
          'Seu pedido foi registrado e encaminhado para a equipe de Compras. A edição foi bloqueada.',
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao enviar pedido',
        description: err.message || 'Falha ao enviar o pedido.',
        variant: 'destructive',
      })
    } finally {
      setEnviando(false)
    }
  }

  const handleReabrir = async () => {
    if (!pedido) return
    try {
      setReabrindo(true)
      await reabrirPedidoSemana(pedido.id)
      toast({
        title: 'Pedido reaberto',
        description: 'O status voltou para Aberto e a loja pode realizar correções.',
      })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao reabrir pedido',
        description: err.message || 'Falha na reabertura do pedido.',
        variant: 'destructive',
      })
    } finally {
      setReabrindo(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Barra de Status e Resumo do Pedido da Semana */}
      <div className="bg-white border border-slate-200 rounded p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <p className="font-semibold text-slate-800 text-sm">
            {lojaCodigo} — {lojaNome}
          </p>
          <p className="text-slate-500 flex items-center gap-1.5">
            Status do Pedido:{' '}
            <span
              className={`font-semibold ${
                statusPedido === 'Concluído'
                  ? 'text-emerald-700'
                  : statusPedido === 'Enviado'
                    ? 'text-blue-700'
                    : 'text-amber-700'
              }`}
            >
              {statusPedido}
            </span>
            {estaBloqueadoParaEdicao && (
              <span className="text-slate-400 flex items-center gap-1 text-[11px]">
                <Lock className="w-3 h-3 text-slate-400" /> Edição bloqueada para a loja
              </span>
            )}
          </p>
        </div>

        {/* Mensagem de bloqueio do ciclo anterior (texto linear, sob a barra de status) */}
        {mensagemBloqueio && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
            {mensagemBloqueio}
          </p>
        )}

        <div className="flex items-center gap-4 text-slate-700">
          <div>
            <span className="text-slate-400 text-[11px] block">Itens Solicitados</span>
            <span className="font-bold text-slate-900 text-sm">{totais.itensComQtd} itens</span>
          </div>
          <div>
            <span className="text-slate-400 text-[11px] block">Volume Total</span>
            <span className="font-bold text-slate-900 text-sm">{totais.totalUnidades} un</span>
          </div>

          <div className="flex items-center gap-2 pl-2">
            {!estaBloqueadoParaEdicao ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={salvandoRascunho || enviando || carregando}
                  onClick={handleSalvarRascunho}
                  className="h-8 text-xs font-medium"
                >
                  <Save className="w-3.5 h-3.5 mr-1 text-slate-600" />
                  {salvandoRascunho ? 'Salvando...' : 'Salvar Rascunho'}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  disabled={
                    salvandoRascunho ||
                    enviando ||
                    carregando ||
                    totais.itensComQtd === 0 ||
                    !!mensagemBloqueio
                  }
                  onClick={handleEnviarPedido}
                  className="h-8 text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                >
                  <Send className="w-3.5 h-3.5 mr-1" />
                  {enviando ? 'Enviando...' : 'Enviar Pedido Semanal'}
                </Button>
              </>
            ) : (
              podeReabrir && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={reabrindo}
                  onClick={handleReabrir}
                  className="h-8 text-xs text-amber-700 border-amber-300 hover:bg-amber-50 font-medium"
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1" />
                  {reabrindo ? 'Reabrindo...' : 'Reabrir para Edição'}
                </Button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Filtros e Busca de Itens */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar por item ou categoria..."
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
          <option value="todas">Todas as Categorias ({catalogo.length} itens)</option>
          {categorias.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Grade de Itens Agrupados por Categoria */}
      <div className="space-y-4">
        {carregando ? (
          <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded bg-white">
            Carregando catálogo e pedido da semana...
          </div>
        ) : gruposPorCategoria.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded bg-white">
            Nenhum item do catálogo encontrado para os filtros selecionados ou para a loja{' '}
            {lojaCodigo}.
          </div>
        ) : (
          gruposPorCategoria.map(([categoriaNome, itens]) => (
            <div
              key={categoriaNome}
              className="border border-slate-200 rounded bg-white overflow-hidden"
            >
              <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 uppercase tracking-wide">
                  {categoriaNome}
                </span>
                <span className="text-slate-500 text-[11px]">{itens.length} item(ns)</span>
              </div>

              <div className="divide-y divide-slate-100">
                {itens.map((it) => {
                  const qtd = quantidades[it.id] ?? 0
                  const itemPedidoExistente = itensPedido.find((p) => p.catalogo_item_id === it.id)

                  return (
                    <div
                      key={it.id}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/50 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-slate-900 truncate">{it.item}</p>
                        <p className="text-[11px] text-slate-400">
                          Unidade: {it.unidade || 'UN'}
                          {itemPedidoExistente?.situacao &&
                            itemPedidoExistente.situacao !== 'Pendente' && (
                              <span
                                className={`ml-2 font-medium ${
                                  itemPedidoExistente.situacao === 'Entregue'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                • Situação da entrega: {itemPedidoExistente.situacao}
                                {itemPedidoExistente.quantidade_entregue !== undefined &&
                                  ` (${itemPedidoExistente.quantidade_entregue} ${it.unidade || 'UN'})`}
                              </span>
                            )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-slate-400 text-[11px]">Qtd:</span>
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          disabled={estaBloqueadoParaEdicao}
                          value={qtd > 0 ? qtd : ''}
                          placeholder="0"
                          onChange={(e) => handleQtdChange(it.id, e.target.value)}
                          className="h-7 w-20 text-xs text-right font-medium"
                        />
                        <span className="text-slate-500 text-[11px] w-8">{it.unidade || 'UN'}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default AbaMeuPedido
