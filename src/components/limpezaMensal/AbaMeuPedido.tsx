import React, { useEffect, useMemo, useState } from 'react'
import { Save, Send, Search, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import {
  LimpezaCatalogoItem,
  LimpezaPedido,
  criarRascunhoPedidoMensal,
  salvarRascunhoPedidoLimpeza,
  enviarPedidoLimpeza,
  verificarBloqueioEnvioMensal,
  MSG_BLOQUEIO_PEDIDO_ANTERIOR,
  rotuloCompetenciaLimpeza,
} from '@/services/limpezaMensal'
import { competenciaMensalAtual } from '@/services/limpezaMensalTipos'
import { lojasDeItem } from './util'

interface AbaMeuPedidoProps {
  catalogo: LimpezaCatalogoItem[]
  pedido: LimpezaPedido | null
  quantidades: Record<string, number>
  onQuantidadeChange: (catalogoItemId: string, qtd: number) => void
  carregando: boolean
  lojaAtual: { id: string; codigo: string; nome: string } | null
  competencia: string
  onRecarregar: () => void
  onPedidoCriado: (pedido: LimpezaPedido) => void
}

export const AbaMeuPedido: React.FC<AbaMeuPedidoProps> = ({
  catalogo,
  pedido,
  quantidades,
  onQuantidadeChange,
  carregando,
  lojaAtual,
  competencia,
  onRecarregar,
  onPedidoCriado,
}) => {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [salvando, setSalvando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [iniciando, setIniciando] = useState(false)
  const [mensagemBloqueio, setMensagemBloqueio] = useState('')

  // Regra permanente (igual Compras): o pedido só existe após o primeiro salvamento real.
  const pedidoBloqueado = pedido ? pedido.status !== 'Aberto' : false

  // Ciclo fechado: verifica se o pedido do MÊS ANTERIOR já foi concluído pelo gestor.
  // Rascunho sempre liberado; o bloqueio vale somente para o botão Enviar.
  useEffect(() => {
    let ativo = true
    const verificar = async () => {
      if (lojaAtual?.id && competencia) {
        const msg = await verificarBloqueioEnvioMensal(lojaAtual.id, competencia)
        if (ativo) setMensagemBloqueio(msg || '')
      }
    }
    verificar()
    return () => {
      ativo = false
    }
  }, [pedido, competencia, lojaAtual?.id])

  const itensFiltrados = useMemo(() => {
    return catalogo
      .filter((it) => {
        if (!it.ativo) return false
        if (categoriaFiltro !== 'todas' && it.categoria !== categoriaFiltro) return false
        if (busca) {
          const t = busca.toLowerCase()
          const matchItem = it.item.toLowerCase().includes(t)
          const matchForn = (it.fornecedor || '').toLowerCase().includes(t)
          if (!matchItem && !matchForn) return false
        }
        return true
      })
      .sort((a, b) => {
        if (a.categoria !== b.categoria) return a.categoria.localeCompare(b.categoria, 'pt-BR')
        return a.item.localeCompare(b.item, 'pt-BR')
      })
  }, [catalogo, busca, categoriaFiltro])

  const totalItensPedidos = useMemo(
    () => Object.values(quantidades).filter((q) => q > 0).length,
    [quantidades],
  )

  // Mês vigente: a loja só inicia pedido na competência corrente (mês fechado é leitura).
  const competenciaVigente = competencia.slice(0, 7) === competenciaMensalAtual()

  const iniciarPedido = async () => {
    if (!lojaAtual) {
      toast({
        title: 'Loja não identificada',
        description: 'Não foi possível identificar a loja do usuário.',
        variant: 'destructive',
      })
      return
    }
    try {
      setIniciando(true)
      const criado = await criarRascunhoPedidoMensal(lojaAtual.id, competencia)
      onPedidoCriado(criado)
    } catch (err: any) {
      toast({
        title: 'Não foi possível iniciar o pedido',
        description: err.message || 'Falha ao criar o rascunho do pedido.',
        variant: 'destructive',
      })
    } finally {
      setIniciando(false)
    }
  }

  const handleSalvar = async () => {
    if (!lojaAtual) {
      toast({
        title: 'Loja não identificada',
        description: 'Não foi possível identificar a loja do usuário.',
        variant: 'destructive',
      })
      return
    }
    try {
      setSalvando(true)
      // Rascunho só nasce no primeiro salvamento real (nunca ao abrir a aba).
      const ped = pedido || (await criarRascunhoPedidoMensal(lojaAtual.id, competencia))
      if (!pedido) onPedidoCriado(ped)
      await salvarRascunhoPedidoLimpeza(ped.id, quantidades)
      toast({ title: 'Rascunho salvo', description: 'As quantidades do mês foram salvas.' })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar rascunho',
        description: err.message || 'Falha ao salvar o rascunho.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const handleEnviar = async () => {
    if (!lojaAtual) {
      toast({
        title: 'Loja não identificada',
        description: 'Não foi possível identificar a loja do usuário.',
        variant: 'destructive',
      })
      return
    }
    if (totalItensPedidos === 0) {
      toast({
        title: 'Pedido vazio',
        description: 'Informe pelo menos um item com quantidade antes de enviar.',
        variant: 'destructive',
      })
      return
    }
    // Revalidação do ciclo fechado no momento do envio
    const msgBloqueio = await verificarBloqueioEnvioMensal(lojaAtual.id, competencia)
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
      // Enviar também é salvamento real: nasce o rascunho aqui se ainda não existe.
      const ped = pedido || (await criarRascunhoPedidoMensal(lojaAtual.id, competencia))
      if (!pedido) onPedidoCriado(ped)
      await salvarRascunhoPedidoLimpeza(ped.id, quantidades)
      await enviarPedidoLimpeza(ped.id)
      toast({
        title: 'Pedido enviado',
        description: 'O pedido do mês foi enviado para conferência.',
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

  const lojasDoItem = (it: LimpezaCatalogoItem) => {
    const lojas = lojasDeItem(it)
    return lojas.length === 0 || lojas.includes(lojaAtual?.codigo || '')
  }

  const itensVisiveis = useMemo(() => {
    // Loja só vê itens marcados para ela (ou itens sem restrição)
    return itensFiltrados.filter((it) => lojasDoItem(it))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itensFiltrados, lojaAtual?.codigo])

  // Estado vazio: sem pedido salvo, a loja vê o botão de início — nada é criado ao abrir a aba.
  if (!pedido && !carregando) {
    const mesRotulo = rotuloCompetenciaLimpeza(competencia)
    return (
      <div className="border border-slate-200 rounded bg-white p-8 flex flex-col items-center gap-3 text-center">
        <Play className="w-6 h-6 text-slate-400" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-bold text-slate-900">Nenhum pedido iniciado</h3>
          <p className="text-xs text-slate-500 max-w-md">
            {competenciaVigente
              ? `Nenhum pedido de ${mesRotulo} foi iniciado para a loja ${lojaAtual?.codigo || '—'}. Ao iniciar, você monta a lista do mês e envia até o último dia do mês.`
              : `A competência ${mesRotulo} já está encerrada — a loja só inicia pedido no mês vigente. Consulte o Histórico para ver pedidos anteriores.`}
          </p>
        </div>
        {competenciaVigente ? (
          <Button
            type="button"
            size="sm"
            onClick={iniciarPedido}
            disabled={iniciando}
            className="h-8 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Play className="w-3.5 h-3.5 mr-1" />
            {iniciando ? 'Iniciando...' : 'Iniciar pedido do mês'}
          </Button>
        ) : (
          <p className="text-[11px] text-slate-400">Somente leitura — competência encerrada.</p>
        )}
      </div>
    )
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
            onClick={handleSalvar}
            disabled={salvando || enviando || pedidoBloqueado || carregando}
            className="h-8 text-xs font-medium"
          >
            <Save className="w-3.5 h-3.5 mr-1" />
            {salvando ? 'Salvando...' : 'Salvar Rascunho'}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleEnviar}
            disabled={salvando || enviando || pedidoBloqueado || carregando || !!mensagemBloqueio}
            className="h-8 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Send className="w-3.5 h-3.5 mr-1" />
            {enviando ? 'Enviando...' : 'Enviar Pedido'}
          </Button>
        </div>
      </div>

      {/* Mensagem de bloqueio do ciclo anterior (texto linear, sob a barra de ações) */}
      {mensagemBloqueio && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          {mensagemBloqueio}
        </p>
      )}

      {pedido && pedido.status !== 'Aberto' && (
        <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-xs text-blue-800">
          Este pedido já foi <strong>{pedido.status.toLowerCase()}</strong> e não pode mais ser
          editado pela loja. {competenciaVigente ? '' : 'Competência encerrada — somente leitura.'}
        </div>
      )}

      <div className="border border-slate-200 rounded bg-white overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-slate-200">
            <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
              <tr>
                <th className="px-3 py-2">Item / Material</th>
                <th className="px-3 py-2">Fornecedor</th>
                <th className="px-3 py-2">Categoria</th>
                <th className="px-2 py-2 text-center w-16">UN</th>
                <th className="px-2 py-2 text-center w-28">Qtd do Mês</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {carregando ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                    Carregando itens...
                  </td>
                </tr>
              ) : itensVisiveis.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                    Nenhum item disponível para {lojaAtual?.codigo || 'sua loja'}. Peça ao
                    administrador para importar o catálogo.
                  </td>
                </tr>
              ) : (
                itensVisiveis.map((it) => {
                  const qtd = quantidades[it.id] || 0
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
                      <td className="px-2 py-1.5 text-center text-slate-500">
                        {it.unidade || 'UN'}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="number"
                          min={0}
                          disabled={pedidoBloqueado}
                          value={qtd === 0 ? '' : qtd}
                          placeholder="0"
                          onChange={(e) =>
                            onQuantidadeChange(it.id, Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-20 h-7 px-2 text-xs text-right border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-400"
                        />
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
        {totalItensPedidos} item(ns) com quantidade • Loja {lojaAtual?.codigo || '—'} • Competência{' '}
        {competencia}
      </p>
    </div>
  )
}

export default AbaMeuPedido
