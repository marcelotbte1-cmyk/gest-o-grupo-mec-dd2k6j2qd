import React, { useMemo } from 'react'
import * as XLSX from 'xlsx'
import { Download, Printer, Check, RotateCcw } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'

import { useToast } from '@/hooks/use-toast'
import { LimpezaCatalogoItem, LOJAS_LIMPEZA } from '@/services/limpezaMensalCatalogoService'
import { normalizarCodigoLojaLimpeza } from '@/services/limpezaMensalTipos'
import {
  LimpezaPedido,
  LimpezaPedidoItem,
  concluirPedidoLimpeza,
  reabrirPedidoLimpeza,
  salvarLocalCompraLimpeza,
  salvarCompradoItemLimpeza,
  marcarCompradoEmLoteLimpeza,
} from '@/services/limpezaMensalPedidosService'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  type EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import { ModalConferirItem } from './ModalConferirItem'
import { ModalConfirmacao } from './ModalConfirmacao'
import { CicloItemLimpeza, cicloDoItem } from './util'

interface AbaPedidoMesProps {
  pedidos: LimpezaPedido[]
  itensPorPedido: Record<string, LimpezaPedidoItem[]>
  catalogo: LimpezaCatalogoItem[]
  competencia: string
  lojasCadastradas?: Array<{ id: string; codigo: string; nome: string }>
  carregando: boolean
  onRecarregar: () => void
  /** Atualização LOCAL dos itens de pedido alterados (sem recarregar a grade inteira). */
  onAtualizarItensPedido?: (ids: string[], patch: Partial<LimpezaPedidoItem>) => void
}

interface SecaoFornecedor {
  fornecedor: string
  itens: LimpezaCatalogoItem[]
}

export const AbaPedidoMes: React.FC<AbaPedidoMesProps> = ({
  pedidos,
  itensPorPedido,
  catalogo,
  competencia,
  lojasCadastradas,
  carregando,
  onRecarregar,
  onAtualizarItensPedido,
}) => {
  const { toast } = useToast()
  const [busca, setBusca] = React.useState('')
  const [categoriaFiltro, setCategoriaFiltro] = React.useState<string>('todas')
  const [concluindo, setConcluindo] = React.useState(false)
  const [reabrindo, setReabrindo] = React.useState(false)
  const [itemConferencia, setItemConferencia] = React.useState<LimpezaPedidoItem | null>(null)
  const [conferenciaAberta, setConferenciaAberta] = React.useState(false)
  const [ordenacao, setOrdenacao] = React.useState<EstadoOrdenacao<
    'item' | 'unid' | 'local'
  > | null>(null)
  const [locaisCompra, setLocaisCompra] = React.useState<Record<string, string>>({})
  const [salvandoLocal, setSalvandoLocal] = React.useState<string | null>(null)
  // Estado local de local_compra por item de pedido (atualização otimista, sem recarregar a grade)
  const [locaisCompraLocal, setLocaisCompraLocal] = React.useState<Record<string, string>>({})
  // Filtro por Local da Compra ('todas' | 'Mercado Local' | 'Internet')
  const [localFiltro, setLocalFiltro] = React.useState<string>('todas')
  // Comprado: edição otimista por item + confirmação do lote no topo
  const [compradoLocal, setCompradoLocal] = React.useState<Record<string, boolean>>({})
  const [salvandoComprado, setSalvandoComprado] = React.useState<string | null>(null)
  const [lotePendente, setLotePendente] = React.useState<{ comprado: boolean } | null>(null)
  const [aplicandoLote, setAplicandoLote] = React.useState(false)

  // Mapeamento de itens por [codigoLoja][catalogoItemId]
  const itensPorLojaECatalogo = useMemo(() => {
    const mapa: Record<string, Record<string, LimpezaPedidoItem>> = {}
    // O codigo cru do banco pode vir como 'Loja 01' — normalizar para o padrão L01..L11
    // antes de indexar, senão nada casa com as colunas LOJAS_LIMPEZA ('L01'..).
    for (const p of pedidos) {
      const cod = normalizarCodigoLojaLimpeza(p.expand?.loja_id?.codigo || '')
      if (!cod) continue
      if (!mapa[cod]) mapa[cod] = {}
      for (const it of itensPorPedido[p.id] || []) {
        mapa[cod][it.catalogo_item_id] = it
      }
    }
    return mapa
  }, [pedidos, itensPorPedido])

  const pedidoConcluido = useMemo(
    () => pedidos.length > 0 && pedidos.every((p) => p.status === 'Concluído'),
    [pedidos],
  )
  const algumPedidoAberto = useMemo(() => pedidos.some((p) => p.status !== 'Concluído'), [pedidos])
  const pedidoBloqueado = pedidoConcluido

  // Lojas cadastradas (L01..L11) que ainda não enviaram o pedido da competência.
  // A grade só mostra pedidos Enviado/Concluído — rascunho ('Aberto') não conta como enviado.
  const lojasPendentesEnvio = useMemo(() => {
    const enviadas = new Set(
      pedidos
        .filter((p) => p.status === 'Enviado' || p.status === 'Concluído')
        .map((p) => normalizarCodigoLojaLimpeza(p.expand?.loja_id?.codigo || '')),
    )
    const codigosCadastradas = (lojasCadastradas || [])
      .map((l) => normalizarCodigoLojaLimpeza(l.codigo))
      .filter(Boolean)
    const alvo = codigosCadastradas.length > 0 ? codigosCadastradas : LOJAS_LIMPEZA
    return alvo.filter((cod) => !enviadas.has(cod))
  }, [pedidos, lojasCadastradas])

  // Seções agrupadas por FORNECEDOR (dedup por nome), itens alfabéticos dentro
  const secoes = useMemo(() => {
    const filtrados = catalogo.filter((it) => {
      if (categoriaFiltro !== 'todas' && it.categoria !== categoriaFiltro) return false
      if (busca) {
        const t = busca.toLowerCase()
        const matchItem = it.item.toLowerCase().includes(t)
        const matchForn = (it.fornecedor || '').toLowerCase().includes(t)
        if (!matchItem && !matchForn) return false
      }
      // Só mostra itens que alguma loja pediu
      return LOJAS_LIMPEZA.some((lj) => {
        const ip = itensPorLojaECatalogo[lj]?.[it.id]
        return ip && ip.quantidade_solicitada > 0
      })
    })

    const mapa = new Map<string, LimpezaCatalogoItem[]>()
    for (const it of filtrados) {
      const forn = it.fornecedor?.trim() || 'Sem Fornecedor'
      if (!mapa.has(forn)) mapa.set(forn, [])
      mapa.get(forn)!.push(it)
    }

    const fornecedoresOrdenados = Array.from(mapa.keys()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }),
    )

    return fornecedoresOrdenados.map((forn) => ({
      fornecedor: forn,
      itens: [...(mapa.get(forn) || [])].sort((a, b) =>
        a.item.localeCompare(b.item, 'pt-BR', { sensitivity: 'base' }),
      ),
    })) as SecaoFornecedor[]
  }, [catalogo, categoriaFiltro, busca, itensPorLojaECatalogo])

  const totalGeral = useMemo(() => {
    let soma = 0
    for (const sec of secoes) {
      for (const it of sec.itens) {
        for (const lj of LOJAS_LIMPEZA) {
          const ip = itensPorLojaECatalogo[lj]?.[it.id]
          if (ip) soma += ip.quantidade_solicitada || 0
        }
      }
    }
    return soma
  }, [secoes, itensPorLojaECatalogo])

  const compradoEfetivo = (itemId: string, valorCampo: boolean | undefined): boolean =>
    compradoLocal[itemId] !== undefined ? compradoLocal[itemId] : valorCampo === true

  const resumoCiclo = useMemo(() => {
    let marcados = 0
    let naoMarcados = 0
    let entregues = 0
    let faltantes = 0
    for (const sec of secoes) {
      for (const it of sec.itens) {
        const itensLojas = LOJAS_LIMPEZA.map((lj) => itensPorLojaECatalogo[lj]?.[it.id]).filter(
          Boolean,
        ) as LimpezaPedidoItem[]
        const ciclo = cicloDoItem(itensLojas, (ip) => compradoEfetivo(ip.id, ip.comprado))
        if (ciclo === 'Entregue') entregues++
        else if (ciclo === 'Faltante') faltantes++
        else if (ciclo === 'Comprado') marcados++
        else naoMarcados++
      }
    }
    return { comprados: marcados, naoComprados: naoMarcados, entregues, faltantes }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secoes, itensPorLojaECatalogo, compradoLocal])

  // Salva o 'Local da Compra' digitado pelo gestor no item de pedido
  const handleSalvarLocalCompra = async (itemPedido: LimpezaPedidoItem, valor: string) => {
    const valorNovo = valor.trim()
    const valorAtual = itemPedido.local_compra || ''
    if (valorNovo === valorAtual.trim()) return
    try {
      setSalvandoLocal(itemPedido.id)
      await salvarLocalCompraLimpeza({ itemId: itemPedido.id, localCompra: valorNovo })
      setLocaisCompra((prev) => {
        const copia = { ...prev }
        delete copia[itemPedido.id]
        return copia
      })
      toast({
        title: 'Local da Compra salvo',
        description: `Item: ${itemPedido.catalogo_item_id || 'item do pedido'}.`,
      })
      // Atualização LOCAL: só a linha clicada muda (sem recarregar a grade, sem reset de scroll)
      setLocaisCompraLocal((prev) => ({ ...prev, [itemPedido.id]: valorNovo }))
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar o Local da Compra',
        description: err.message || 'Falha ao salvar o local da compra do item.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoLocal(null)
    }
  }

  // Valor atual do Local da Compra de um item do catálogo (primeira loja que pediu, senão a primeira)
  const localCompraDoItem = (itemCatalogoId: string): string => {
    const itensPedidos = LOJAS_LIMPEZA.map(
      (lj) => itensPorLojaECatalogo[lj]?.[itemCatalogoId],
    ).filter(Boolean) as LimpezaPedidoItem[]
    if (itensPedidos.length === 0) return ''
    const itensSemLocal = itensPedidos.filter((ip) => (ip.local_compra || '').trim() === '')
    const alvo = itensSemLocal.length > 0 ? itensSemLocal[0] : itensPedidos[0]
    return (
      locaisCompraLocal[alvo.id] ??
      ((locaisCompra[alvo.id] !== undefined ? locaisCompra[alvo.id] : alvo.local_compra) || '')
    )
  }

  // Aplica o filtro de Local da Compra e a ordenação escolhida nos cabeçalhos
  const secoesOrdenadas = useMemo(() => {
    const aplicar = (secoes: SecaoFornecedor[]) =>
      secoes.map((sec) => ({
        ...sec,
        itens: ordenarLista(sec.itens, ordenacao, (item, c) =>
          c === 'unid'
            ? item.unidade || 'UN'
            : c === 'local'
              ? localCompraDoItem(item.id)
              : item.item,
        ),
      }))
    if (localFiltro === 'todas') return aplicar(secoes)
    return aplicar(
      secoes.map((sec) => ({
        ...sec,
        itens: sec.itens.filter((it) => localCompraDoItem(it.id).trim() === localFiltro),
      })),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secoes, ordenacao, localFiltro, itensPorLojaECatalogo, locaisCompra, locaisCompraLocal])

  // Checkbox Comprado de um item do catálogo: salva na hora (update otimista com revert).
  // Grava em TODAS as ocorrências do item entre as lojas — o ciclo é consolidado por item.
  const handleToggleComprado = async (
    itemCatalogoId: string,
    itensLojas: LimpezaPedidoItem[],
    novoValor: boolean,
  ) => {
    const anteriores = itensLojas.map((ip) => ({
      id: ip.id,
      valor: compradoEfetivo(ip.id, ip.comprado),
    }))
    setCompradoLocal((prev) => {
      const copia = { ...prev }
      for (const ip of itensLojas) copia[ip.id] = novoValor
      return copia
    })
    try {
      setSalvandoComprado(itemCatalogoId)
      await marcarCompradoEmLoteLimpeza({
        itemIds: itensLojas.map((ip) => ip.id),
        comprado: novoValor,
      })
      toast({
        title: novoValor ? 'Item marcado como Comprado' : 'Item desmarcado (Não comprado)',
        description: 'Marcação do comprador salva.',
      })
      // Atualização LOCAL: só a(s) linha(s) clicada(s) muda(m) — sem recarregar a grade
      // inteira (que reposicionava o scroll para o primeiro item).
      onAtualizarItensPedido?.(
        itensLojas.map((ip) => ip.id),
        { comprado: novoValor },
      )
    } catch (err: any) {
      setCompradoLocal((prev) => {
        const copia = { ...prev }
        for (const ant of anteriores) {
          if (ant.valor) copia[ant.id] = true
          else delete copia[ant.id]
        }
        return copia
      })
      toast({
        title: 'Erro ao salvar a marcação',
        description: err?.message || 'Falha ao registrar o Comprado do item.',
        variant: 'destructive',
      })
    } finally {
      setSalvandoComprado(null)
    }
  }

  // Lote do topo: confirmação no modal antes de aplicar em todos os itens da competência
  const handleConfirmarLote = async () => {
    if (!lotePendente) return
    const alvo = lotePendente
    setLotePendente(null)
    const ids: string[] = []
    for (const sec of secoes) {
      for (const it of sec.itens) {
        for (const lj of LOJAS_LIMPEZA) {
          const ip = itensPorLojaECatalogo[lj]?.[it.id]
          if (ip) ids.push(ip.id)
        }
      }
    }
    const anteriores = { ...compradoLocal }
    setCompradoLocal((prev) => {
      const copia = { ...prev }
      for (const id of ids) copia[id] = alvo.comprado
      return copia
    })
    try {
      setAplicandoLote(true)
      await marcarCompradoEmLoteLimpeza({ itemIds: ids, comprado: alvo.comprado })
      toast({
        title: alvo.comprado ? 'Itens marcados como Comprado' : 'Itens desmarcados (Não comprado)',
        description: `${ids.length} item(ns) atualizado(s) em lote.`,
      })
      // Atualização LOCAL: só as linhas do lote mudam — sem recarregar a grade inteira.
      onAtualizarItensPedido?.(ids, { comprado: alvo.comprado })
    } catch (err: any) {
      setCompradoLocal(anteriores)
      toast({
        title: 'Erro ao aplicar em lote',
        description: err?.message || 'Falha ao atualizar os itens da competência.',
        variant: 'destructive',
      })
    } finally {
      setAplicandoLote(false)
    }
  }

  const handleConcluir = async () => {
    try {
      setConcluindo(true)
      for (const p of pedidos) {
        if (p.status !== 'Concluído') await concluirPedidoLimpeza(p.id)
      }
      toast({ title: 'Pedido do mês concluído', description: 'Pedidos arquivados no histórico.' })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao concluir pedido',
        description: err.message || 'Falha ao concluir o pedido.',
        variant: 'destructive',
      })
    } finally {
      setConcluindo(false)
    }
  }

  const handleReabrir = async () => {
    try {
      setReabrindo(true)
      for (const p of pedidos) {
        if (p.status === 'Concluído') await reabrirPedidoLimpeza(p.id)
      }
      toast({ title: 'Pedido reaberto', description: 'Os pedidos voltaram para Aberto.' })
      onRecarregar()
    } catch (err: any) {
      toast({
        title: 'Erro ao reabrir pedido',
        description: err.message || 'Falha na reabertura.',
        variant: 'destructive',
      })
    } finally {
      setReabrindo(false)
    }
  }

  const handleExportarXlsx = () => {
    const aoa: any[][] = []
    aoa.push([`Limpeza e Descartável Mensal — competência ${competencia}`])
    aoa.push([])

    const cabecalho = ['FORNECEDOR', 'ITEM / MATERIAL', 'CATEGORIA', 'UNID', 'LOCAL DA COMPRA']
    for (const lj of LOJAS_LIMPEZA) cabecalho.push(`QTD ${lj}`)
    cabecalho.push('TOTAL')
    cabecalho.push('CICLO')
    cabecalho.push('COMPRADO')
    aoa.push(cabecalho)

    // Exportação: só itens pedidos (qtd > 0 em alguma loja), SEM linhas em branco,
    // ordenados por nome do produto e respeitando o filtro de Local da Compra da tela.
    const itensExportar = secoesOrdenadas
      .flatMap((sec) => sec.itens.map((it) => ({ sec, it })))
      .filter(({ it }) =>
        LOJAS_LIMPEZA.some(
          (lj) => (itensPorLojaECatalogo[lj]?.[it.id]?.quantidade_solicitada ?? 0) > 0,
        ),
      )
      .sort((a, b) => a.it.item.localeCompare(b.it.item, 'pt-BR', { sensitivity: 'base' }))

    for (const { sec, it } of itensExportar) {
      const itensLojas = LOJAS_LIMPEZA.map((lj) => itensPorLojaECatalogo[lj]?.[it.id]).filter(
        Boolean,
      ) as LimpezaPedidoItem[]
      const ciclo = cicloDoItem(itensLojas, (ip) => compradoEfetivo(ip.id, ip.comprado))

      const linha: any[] = [
        sec.fornecedor,
        it.item,
        it.categoria,
        it.unidade || 'UN',
        localCompraDoItem(it.id),
      ]
      for (const lj of LOJAS_LIMPEZA) {
        const ip = itensPorLojaECatalogo[lj]?.[it.id]
        const qtd = ip && ip.quantidade_solicitada > 0 ? ip.quantidade_solicitada : ''
        linha.push(qtd)
      }
      const totalItem = itensLojas.reduce((s, ip) => s + (ip.quantidade_solicitada || 0), 0)
      linha.push(totalItem)
      linha.push(ciclo)
      linha.push(ciclo === 'Comprado' ? 'Sim' : 'Não')
      aoa.push(linha)
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Pedido Mensal')
    const nomeArquivo = `Limpeza_Descartavel_Mensal_${competencia}.xlsx`
    XLSX.writeFile(wb, nomeArquivo)
    toast({
      title: 'Planilha exportada',
      description: `Arquivo ${nomeArquivo} gerado com sucesso (somente itens pedidos, ordenados por nome).`,
    })
  }

  return (
    <div className="space-y-3">
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          body * { visibility: hidden; }
          #secao-tabela-pedido-mes, #secao-tabela-pedido-mes * { visibility: visible; }
          #secao-tabela-pedido-mes {
            position: absolute; left: 0; top: 0; width: 100%;
            margin: 0; padding: 10px;
          }
          .nao-imprimir { display: none !important; }
          .linha-sem-qtd-print { display: none !important; }
          table { border-collapse: collapse !important; width: 100% !important; }
          th, td { border: 1px solid #cbd5e1 !important; padding: 3px 5px !important; font-size: 9px !important; }
          .linha-fornecedor-print {
            background-color: #f1f5f9 !important; font-weight: bold !important;
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
          }
        }
      `,
        }}
      />

      {/* Filtros e ações (não imprime) */}
      <div className="nao-imprimir flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <input
            type="text"
            placeholder="Buscar item ou fornecedor..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="h-8 px-2 flex-1 min-w-[180px] text-xs border border-slate-200 rounded bg-white"
          />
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

          <select
            value={localFiltro}
            onChange={(e) => setLocalFiltro(e.target.value)}
            aria-label="Filtrar por Local da Compra"
            className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700 font-medium"
          >
            <option value="todas">Todos os Locais da Compra</option>
            <option value="Mercado Local">Mercado Local</option>
            <option value="Internet">Internet</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportarXlsx}
            className="h-8 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5 mr-1 text-emerald-700" />
            Exportar XLSX
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-8 text-xs font-medium"
          >
            <Printer className="w-3.5 h-3.5 mr-1 text-slate-700" />
            Imprimir
          </Button>
          {pedidoConcluido ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reabrindo}
              onClick={handleReabrir}
              className="h-8 text-xs font-medium text-amber-700 border-amber-300 hover:bg-amber-50"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" />
              {reabrindo ? 'Reabrindo...' : 'Reabrir Pedido'}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={concluindo || !algumPedidoAberto}
              onClick={handleConcluir}
              className="h-8 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Check className="w-3.5 h-3.5 mr-1" />
              {concluindo ? 'Concluindo...' : 'Concluir Pedido'}
            </Button>
          )}
        </div>
      </div>

      {/* Título consolidado */}
      <div id="secao-tabela-pedido-mes" className="space-y-3">
        <div className="border border-slate-200 rounded bg-slate-50 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Pedido Mensal Limpeza e Descartável — {competencia}
            </h2>
            <p className="text-slate-500 text-[11px]">
              Grade consolidada agrupada por fornecedor com quantidades por loja (L01 a L11).
            </p>
          </div>
          {lojasPendentesEnvio.length > 0 && (
            <p className="nao-imprimir w-full text-amber-700 text-[11px]">
              {lojasPendentesEnvio.length}{' '}
              {lojasPendentesEnvio.length === 1
                ? 'loja ainda não enviou'
                : 'lojas ainda não enviaram'}{' '}
              o pedido de {competencia}: {lojasPendentesEnvio.join(', ')}.
            </p>
          )}
          <div className="nao-imprimir text-slate-600 text-[11px] font-medium flex items-center gap-3">
            <span>
              Total: <strong>{totalGeral}</strong>
            </span>
            <span className="text-emerald-700">
              Entregues: <strong>{resumoCiclo.entregues}</strong>
            </span>
            <span className="text-rose-700">
              Faltantes: <strong>{resumoCiclo.faltantes}</strong>
            </span>
            <span className="text-emerald-700">
              Comprados: <strong>{resumoCiclo.comprados}</strong>
            </span>
            <span className="text-slate-700">
              Não comprados: <strong>{resumoCiclo.naoComprados}</strong>
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[11px]"
              disabled={aplicandoLote || secoes.length === 0}
              onClick={() => setLotePendente({ comprado: true })}
            >
              <Check className="w-3 h-3 mr-1 text-emerald-700" />
              Marcar todos como Comprado
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[11px]"
              disabled={aplicandoLote || secoes.length === 0}
              onClick={() => setLotePendente({ comprado: false })}
            >
              <RotateCcw className="w-3 h-3 mr-1 text-slate-600" />
              Marcar todos como Não comprado
            </Button>
          </div>
        </div>

        <div className="border border-slate-200 rounded bg-white overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs divide-y divide-slate-200 border-collapse">
              <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                <tr>
                  <th className="px-2 py-2 border-r border-slate-200">
                    <CabecalhoOrdenavel
                      campo="item"
                      label="Item / Material"
                      ordenacao={ordenacao}
                      onOrdenar={(campo) => setOrdenacao((prev) => alternarOrdenacao(prev, campo))}
                    />
                  </th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 w-14">
                    <CabecalhoOrdenavel
                      campo="unid"
                      label="Unid"
                      ordenacao={ordenacao}
                      onOrdenar={(campo) => setOrdenacao((prev) => alternarOrdenacao(prev, campo))}
                      alinhamento="center"
                    />
                  </th>
                  <th className="px-2 py-2 text-left border-r border-slate-200 w-40 nao-imprimir">
                    <CabecalhoOrdenavel
                      campo="local"
                      label="Local da Compra"
                      ordenacao={ordenacao}
                      onOrdenar={(campo) => setOrdenacao((prev) => alternarOrdenacao(prev, campo))}
                    />
                  </th>
                  {LOJAS_LIMPEZA.map((lj) => (
                    <th key={lj} className="px-2 py-2 text-center border-r border-slate-200 w-12">
                      {lj}
                    </th>
                  ))}
                  <th className="px-2 py-2 text-center border-r border-slate-200 w-16">TOTAL</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 w-16 nao-imprimir">
                    COMPRADO
                  </th>
                  <th className="px-2 py-2 text-center w-24 nao-imprimir">CICLO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {carregando ? (
                  <tr>
                    <td
                      colSpan={3 + LOJAS_LIMPEZA.length + 3}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Carregando grade consolidada do mês...
                    </td>
                  </tr>
                ) : secoesOrdenadas.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3 + LOJAS_LIMPEZA.length + 3}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Nenhuma loja pediu itens ainda neste mês.
                    </td>
                  </tr>
                ) : (
                  secoesOrdenadas.map((sec) => {
                    let subtotalFornecedor = 0
                    for (const it of sec.itens) {
                      for (const lj of LOJAS_LIMPEZA) {
                        subtotalFornecedor +=
                          itensPorLojaECatalogo[lj]?.[it.id]?.quantidade_solicitada || 0
                      }
                    }
                    return (
                      <React.Fragment key={sec.fornecedor}>
                        <tr className="linha-fornecedor-print bg-slate-100/80 font-bold text-slate-800 text-[11px]">
                          <td
                            colSpan={3}
                            className="px-2 py-1.5 uppercase tracking-wide border-t border-b border-slate-200"
                          >
                            {sec.fornecedor} ({sec.itens.length}{' '}
                            {sec.itens.length === 1 ? 'item' : 'itens'})
                          </td>
                          {LOJAS_LIMPEZA.map((lj) => (
                            <td
                              key={lj}
                              className="px-2 py-1.5 text-center border-r border-slate-100"
                            />
                          ))}
                          <td className="px-2 py-1.5 text-center font-bold text-emerald-800">
                            {subtotalFornecedor}
                          </td>
                          <td className="nao-imprimir" />
                          <td className="nao-imprimir" />
                        </tr>
                        {sec.itens.map((it) => {
                          const itensLojas = LOJAS_LIMPEZA.map(
                            (lj) => itensPorLojaECatalogo[lj]?.[it.id],
                          ).filter(Boolean) as LimpezaPedidoItem[]
                          const ciclo: CicloItemLimpeza = cicloDoItem(itensLojas, (ip) =>
                            compradoEfetivo(ip.id, ip.comprado),
                          )
                          let totalItem = 0
                          for (const lj of LOJAS_LIMPEZA) {
                            totalItem +=
                              itensPorLojaECatalogo[lj]?.[it.id]?.quantidade_solicitada || 0
                          }
                          const corCiclo =
                            ciclo === 'Entregue'
                              ? 'text-emerald-700 font-semibold'
                              : ciclo === 'Faltante'
                                ? 'text-rose-700 font-semibold'
                                : ciclo === 'Comprado'
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-slate-500'
                          const temAlgumaQtd = itensLojas.some(
                            (ip) => (ip.quantidade_solicitada ?? 0) > 0,
                          )
                          return (
                            <tr
                              key={it.id}
                              className={`hover:bg-slate-50/70 transition-colors ${
                                temAlgumaQtd ? '' : 'linha-sem-qtd-print'
                              }`}
                            >
                              <td className="px-2 py-1.5 font-medium border-r border-slate-100 text-slate-900">
                                {it.item}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-500 border-r border-slate-100">
                                {it.unidade || 'UN'}
                              </td>
                              {/* Coluna Local da Compra (edição inline pelo gestor, não imprime) */}
                              <td className="px-2 py-1.5 border-r border-slate-100 nao-imprimir">
                                {(() => {
                                  if (itensLojas.length === 0) {
                                    return <span className="text-slate-300">—</span>
                                  }
                                  const itensSemLocal = itensLojas.filter(
                                    (ip) => (ip.local_compra || '').trim() === '',
                                  )
                                  const alvo =
                                    itensSemLocal.length > 0 ? itensSemLocal[0] : itensLojas[0]
                                  const valorExibido =
                                    locaisCompraLocal[alvo.id] ??
                                    ((locaisCompra[alvo.id] !== undefined
                                      ? locaisCompra[alvo.id]
                                      : alvo.local_compra) ||
                                      '')
                                  return (
                                    <select
                                      value={valorExibido}
                                      aria-label="Local da Compra"
                                      onChange={(e) =>
                                        handleSalvarLocalCompra(alvo, e.target.value)
                                      }
                                      disabled={salvandoLocal === alvo.id}
                                      className="h-6 px-1.5 py-0 text-[11px] w-full min-w-[100px] border border-slate-200 rounded bg-white text-slate-700"
                                    >
                                      <option value="">Selecione...</option>
                                      <option value="Mercado Local">Mercado Local</option>
                                      <option value="Internet">Internet</option>
                                    </select>
                                  )
                                })()}
                              </td>
                              {LOJAS_LIMPEZA.map((lj) => {
                                const ip = itensPorLojaECatalogo[lj]?.[it.id]
                                const temQtd = ip && ip.quantidade_solicitada > 0
                                return (
                                  <td
                                    key={`${it.id}-${lj}`}
                                    className="px-2 py-1.5 text-right border-r border-slate-100"
                                  >
                                    {temQtd ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setItemConferencia(ip)
                                          setConferenciaAberta(true)
                                        }}
                                        title="Clique para conferir a entrega"
                                        className={`
                                          w-9 h-6 text-center rounded border text-slate-900 font-semibold hover:border-emerald-600
                                          ${
                                            ip.situacao === 'Entregue'
                                              ? 'bg-emerald-100 border-emerald-300'
                                              : ip.situacao === 'Faltante'
                                                ? 'bg-rose-100 border-rose-300'
                                                : 'bg-white border-slate-200'
                                          }
                                        `}
                                      >
                                        {ip.quantidade_solicitada}
                                      </button>
                                    ) : (
                                      <span className="text-slate-300 select-none">—</span>
                                    )}
                                  </td>
                                )
                              })}
                              <td className="px-2 py-1.5 text-center font-bold text-slate-900 border-r border-slate-100">
                                {totalItem || '—'}
                              </td>
                              <td className="px-2 py-1.5 text-center nao-imprimir border-r border-slate-100">
                                {itensLojas.length > 0 ? (
                                  <Checkbox
                                    checked={itensLojas.every((ip) =>
                                      compradoEfetivo(ip.id, ip.comprado),
                                    )}
                                    onCheckedChange={(v) =>
                                      handleToggleComprado(it.id, itensLojas, v === true)
                                    }
                                    disabled={salvandoComprado === it.id || aplicandoLote}
                                    aria-label={`Marcar ${it.item} como comprado`}
                                    className="mx-auto"
                                  />
                                ) : (
                                  <span className="text-slate-300 select-none">—</span>
                                )}
                              </td>
                              <td
                                className={`px-2 py-1.5 text-center text-[11px] nao-imprimir ${corCiclo}`}
                              >
                                {ciclo}
                              </td>
                            </tr>
                          )
                        })}
                      </React.Fragment>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ModalConferirItem
        aberto={conferenciaAberta}
        onOpenChange={setConferenciaAberta}
        item={itemConferencia}
        onSucesso={onRecarregar}
      />

      <ModalConfirmacao
        aberto={lotePendente !== null}
        onOpenChange={(aberta) => {
          if (!aberta) setLotePendente(null)
        }}
        titulo={
          lotePendente?.comprado ? 'Marcar todos como Comprado' : 'Marcar todos como Não comprado'
        }
        descricao={`Confirma marcar TODOS os itens do Pedido do Mês de ${competencia} como ${
          lotePendente?.comprado ? 'Comprado' : 'Não comprado'
        }?`}
        rotuloConfirmar="Confirmar"
        onConfirmar={handleConfirmarLote}
      />
    </div>
  )
}

export default AbaPedidoMes
