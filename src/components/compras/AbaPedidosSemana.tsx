import React, { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import {
  ComprasCatalogoItem,
  ComprasPedido,
  ComprasPedidoItem,
  concluirPedidoSemana,
  reabrirPedidoSemana,
  atualizarSituacaoItemPedido,
  salvarLocalCompraItemPedido,
  LOJAS_COMPRAS_PERMITIDAS,
  normalizarCodigoLojaCompras,
} from '@/services/compras'
import {
  CabecalhoOrdenavel,
  alternarOrdenacao,
  ordenarLista,
  type EstadoOrdenacao,
} from '@/components/CabecalhoOrdenavel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  CheckCircle2,
  XCircle,
  Clock,
  Check,
  RotateCcw,
  Search,
  Filter,
  Download,
  Printer,
  AlertCircle,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { ModalConferirItem } from './ModalConferirItem'
import { ModalConfirmacao } from '@/components/limpezaMensal/ModalConfirmacao'

interface AbaPedidosSemanaProps {
  pedidos: ComprasPedido[]
  itensPorPedido: Record<string, ComprasPedidoItem[]>
  competencia: string
  catalogo?: ComprasCatalogoItem[]
  carregando: boolean
  onRecarregar: () => void
  /**
   * Atualização LOCAL de um único item de pedido (sem recarregar a grade inteira).
   * Usado no toggle Pendente→Comprado e no Local da Compra para não resetar o scroll.
   */
  onAtualizarItemPedido?: (itemId: string, patch: Partial<ComprasPedidoItem>) => void
}

/**
 * Formata intervalo da semana: DD/MM/AA a DD/MM/AA
 * baseando-se na segunda-feira de competência (YYYY-MM-DD) e no domingo (+6 dias).
 */
function formatarIntervaloSemana(segundaYmd: string): string {
  if (!segundaYmd) return ''
  const [ano, mes, dia] = segundaYmd.split('-').map(Number)
  const dataInicio = new Date(ano, mes - 1, dia)
  const dataFim = new Date(ano, mes - 1, dia)
  dataFim.setDate(dataFim.getDate() + 6)

  const f = (d: Date) => {
    const dd = String(d.getDate()).padStart(2, '0')
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const aa = String(d.getFullYear()).slice(-2)
    return `${dd}/${mm}/${aa}`
  }

  return `${f(dataInicio)} a ${f(dataFim)}`
}

export const AbaPedidosSemana: React.FC<AbaPedidosSemanaProps> = ({
  pedidos,
  itensPorPedido,
  competencia,
  catalogo = [],
  carregando,
  onRecarregar,
  onAtualizarItemPedido,
}) => {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas')
  const [lojaFiltro, setLojaFiltro] = useState<string>('todas')

  const [itemSelecionadoParaConferir, setItemSelecionadoParaConferir] =
    useState<ComprasPedidoItem | null>(null)
  const [modalConferirAberto, setModalConferirAberto] = useState(false)
  const [processandoItemIds, setProcessandoItemIds] = useState<Record<string, boolean>>({})

  // Concluir Pedido ÚNICO (igual ao Limpeza Mensal): um botão para todos os pedidos da semana
  const [concluindo, setConcluindo] = useState(false)
  const [reabrindo, setReabrindo] = useState(false)
  const [confirmacaoConcluir, setConfirmacaoConcluir] = useState(false)
  const algumPedidoAberto = useMemo(() => pedidos.some((p) => p.status !== 'Concluído'), [pedidos])
  const pedidoConcluido = useMemo(
    () => pedidos.length > 0 && pedidos.every((p) => p.status === 'Concluído'),
    [pedidos],
  )

  // Ordenação dos cabeçalhos da grade (asc/desc ao clicar)
  const [ordenacao, setOrdenacao] = useState<EstadoOrdenacao<'item' | 'unid' | 'local'> | null>(
    null,
  )
  // Valores do 'Local da Compra' por item de pedido (edição inline pelo gestor)
  const [locaisCompra, setLocaisCompra] = useState<Record<string, string>>({})
  const [salvandoLocal, setSalvandoLocal] = useState<string | null>(null)
  // Filtro por Local da Compra ('todas' | 'Mercado Local' | 'Internet')
  const [localFiltro, setLocalFiltro] = useState<string>('todas')

  // Mapeamento de pedido por código de loja normalizado ('L01', 'L06', 'L11') —
  // o expand.trai o codigo cru do banco ('Loja 01'), sempre normalizar antes de indexar.
  const pedidoPorLoja = useMemo(() => {
    const mapa: Record<string, ComprasPedido> = {}
    for (const p of pedidos) {
      const cod = normalizarCodigoLojaCompras(p.expand?.loja_id?.codigo || '')
      if (cod) mapa[cod] = p
    }
    return mapa
  }, [pedidos])

  // Mapeamento de itens por [codigoLoja normalizado][catalogoItemId] => ComprasPedidoItem
  const itensPorLojaECatalogo = useMemo(() => {
    const mapa: Record<string, Record<string, ComprasPedidoItem>> = {}
    for (const lj of LOJAS_COMPRAS_PERMITIDAS) {
      mapa[lj] = {}
    }

    for (const p of pedidos) {
      const cod = normalizarCodigoLojaCompras(p.expand?.loja_id?.codigo || '')
      if (!cod) continue
      if (!mapa[cod]) mapa[cod] = {}
      const itens = itensPorPedido[p.id] || []
      for (const it of itens) {
        mapa[cod][it.catalogo_item_id] = it
      }
    }

    return mapa
  }, [pedidos, itensPorPedido])

  // Lojas visíveis de acordo com o filtro
  const lojasVisiveis = useMemo(() => {
    if (lojaFiltro === 'todas') return [...LOJAS_COMPRAS_PERMITIDAS]
    return [lojaFiltro]
  }, [lojaFiltro])

  // Rótulo da coluna: lojas reais ('Loja 01') e a pseudo-loja COZ ('Cozinha')
  const rotuloLoja = (lj: string) =>
    lj === 'COZ' ? 'Cozinha' : `Loja ${lj.replace('L', '').padStart(2, '0')}`

  // Intervalo da semana formatado
  const intervaloSemana = useMemo(() => {
    return formatarIntervaloSemana(competencia)
  }, [competencia])

  const tituloTabela = `Compra Semanal Mercado — semana ${intervaloSemana}`

  // Categorias disponíveis no catálogo
  const categorias = useMemo(() => {
    const setCats = new Set<string>()
    catalogo.forEach((c) => {
      if (c.categoria) setCats.add(c.categoria)
    })
    return Array.from(setCats).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [catalogo])

  // Estrutura agrupada de linhas para a tabela consolidada
  // Itens em ordem alfabética dentro das categorias em ordem alfabética
  const secoesConsolidadas = useMemo(() => {
    const mapa = new Map<string, ComprasCatalogoItem[]>()

    // Filtra itens do catálogo que correspondam aos filtros de busca e categoria
    const itensFiltrados = catalogo.filter((c) => {
      if (categoriaFiltro !== 'todas' && c.categoria !== categoriaFiltro) return false
      if (busca) {
        const termo = busca.toLowerCase()
        const matchItem = c.item.toLowerCase().includes(termo)
        const matchCat = c.categoria.toLowerCase().includes(termo)
        if (!matchItem && !matchCat) return false
      }
      return true
    })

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
      return {
        categoria: cat,
        itens: itsOrdenados,
      }
    })
  }, [catalogo, categoriaFiltro, busca])

  // Valor atual do Local da Compra de um item do catálogo (primeira loja que pediu, senão a primeira)
  const localCompraDoItem = (itemCatalogoId: string): string => {
    const itensPedidos = lojasVisiveis
      .map((lj) => itensPorLojaECatalogo[lj]?.[itemCatalogoId])
      .filter(Boolean) as ComprasPedidoItem[]
    if (itensPedidos.length === 0) return ''
    const itensSemLocal = itensPedidos.filter((ip) => (ip.local_compra || '').trim() === '')
    const alvo = itensSemLocal.length > 0 ? itensSemLocal[0] : itensPedidos[0]
    return (locaisCompra[alvo.id] !== undefined ? locaisCompra[alvo.id] : alvo.local_compra) || ''
  }

  // Aplica o filtro de Local da Compra e a ordenação escolhida nos cabeçalhos
  const secoesOrdenadas = useMemo(() => {
    const aplicar = (secoes: typeof secoesConsolidadas) =>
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
    if (localFiltro === 'todas') return aplicar(secoesConsolidadas)
    return aplicar(
      secoesConsolidadas.map((sec) => ({
        ...sec,
        itens: sec.itens.filter((it) => localCompraDoItem(it.id).trim() === localFiltro),
      })),
    )
  }, [
    secoesConsolidadas,
    ordenacao,
    localFiltro,
    itensPorLojaECatalogo,
    lojasVisiveis,
    locaisCompra,
  ])

  // Totalizadores globais da semana
  const resumoGlobal = useMemo(() => {
    let totalItensSolicitados = 0
    let totalItensEntregues = 0
    let totalItensFaltantes = 0
    let totalItensPendentes = 0

    for (const p of pedidos) {
      const itens = itensPorPedido[p.id] || []
      for (const it of itens) {
        if (it.quantidade_solicitada > 0) {
          totalItensSolicitados++
          if (it.situacao === 'Entregue') totalItensEntregues++
          else if (it.situacao === 'Faltante') totalItensFaltantes++
          else totalItensPendentes++
        }
      }
    }

    return {
      totalItensSolicitados,
      totalItensEntregues,
      totalItensFaltantes,
      totalItensPendentes,
    }
  }, [pedidos, itensPorPedido])

  // Toggle direto de checkbox Comprado/Entregue
  const handleToggleEntregue = async (itemPedido: ComprasPedidoItem) => {
    if (processandoItemIds[itemPedido.id]) return

    const estaEntregue = itemPedido.situacao === 'Entregue'
    const novaSituacao = estaEntregue ? 'Pendente' : 'Entregue'
    const novaQtd = estaEntregue ? 0 : itemPedido.quantidade_solicitada

    try {
      setProcessandoItemIds((prev) => ({ ...prev, [itemPedido.id]: true }))
      await atualizarSituacaoItemPedido({
        itemId: itemPedido.id,
        situacao: novaSituacao,
        quantidadeEntregue: novaQtd,
        dataEntrega:
          novaSituacao === 'Entregue' ? new Date().toISOString().slice(0, 10) : undefined,
      })

      toast({
        title:
          novaSituacao === 'Entregue' ? 'Item marcado como Entregue' : 'Item voltou para Pendente',
        description: `O item agora está com status ${novaSituacao}.`,
      })
      // Atualização LOCAL: só a linha clicada muda — sem recarregar a grade
      // inteira (que reposicionava o scroll para o primeiro item).
      onAtualizarItemPedido?.(itemPedido.id, {
        situacao: novaSituacao,
        quantidade_entregue: novaQtd,
        data_entrega: novaSituacao === 'Entregue' ? new Date().toISOString().slice(0, 10) : '',
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar situação',
        description: err.message || 'Falha ao atualizar o item.',
        variant: 'destructive',
      })
    } finally {
      setProcessandoItemIds((prev) => ({ ...prev, [itemPedido.id]: false }))
    }
  }

  // Abertura do modal para registrar faltante ou observação detalhada
  const handleAbrirFaltante = (itemPedido: ComprasPedidoItem) => {
    setItemSelecionadoParaConferir(itemPedido)
    setModalConferirAberto(true)
  }

  // Concluir / Reabrir Pedido (único, igual ao Limpeza Mensal): conclui todos os pedidos abertos da semana
  const handleConcluir = async () => {
    try {
      setConcluindo(true)
      for (const ped of pedidos) {
        if (ped.status !== 'Concluído') await concluirPedidoSemana(ped.id)
      }
      toast({
        title: 'Pedido da semana concluído',
        description: 'Pedidos marcados como Concluído e arquivados no Histórico.',
      })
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
      for (const ped of pedidos) {
        if (ped.status === 'Concluído') await reabrirPedidoSemana(ped.id)
      }
      toast({
        title: 'Pedido da semana reaberto',
        description: 'Os pedidos voltaram para Aberto para edição.',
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

  // Exportação XLSX fiel ao layout consolidado.
  // Só entram linhas de itens PEDIDOS (quantidade > 0 em alguma loja) — nada de linha em branco.
  // Sai ordenado por nome do produto e com a coluna Local da Compra.
  const handleExportarXlsx = () => {
    const dadosAoa: any[][] = []
    // (linhas em branco entre seções NÃO são exportadas — exportação só com itens pedidos)

    // Título consolidado na linha 1
    dadosAoa.push([tituloTabela])
    dadosAoa.push([]) // Linha em branco

    // Cabeçalho de colunas
    const cabecalho = ['CATEGORIA', 'ITEM / MATERIAL', 'UNIDADE', 'LOCAL DA COMPRA']
    for (const lj of LOJAS_COMPRAS_PERMITIDAS) {
      cabecalho.push(`QTD ${lj}`)
      cabecalho.push(`SITUAÇÃO ${lj}`)
    }
    dadosAoa.push(cabecalho)

    // Itens pedidos (qtd > 0 em alguma loja), ordenados por nome do produto e
    // já filtrados pelo Local da Compra selecionado na tela (secoesOrdenadas)
    const itensPedidos = secoesOrdenadas
      .flatMap((sec) => sec.itens.map((it) => ({ sec, it })))
      .filter(({ it }) =>
        LOJAS_COMPRAS_PERMITIDAS.some(
          (lj) => (itensPorLojaECatalogo[lj]?.[it.id]?.quantidade_solicitada ?? 0) > 0,
        ),
      )
      .sort((a, b) => a.it.item.localeCompare(b.it.item, 'pt-BR', { sensitivity: 'base' }))

    for (const { sec, it } of itensPedidos) {
      const linha: any[] = [sec.categoria, it.item, it.unidade || 'UN', localCompraDoItem(it.id)]

      for (const lj of LOJAS_COMPRAS_PERMITIDAS) {
        const itemPed = itensPorLojaECatalogo[lj]?.[it.id]
        if (itemPed && itemPed.quantidade_solicitada > 0) {
          linha.push(itemPed.quantidade_solicitada)
          linha.push(itemPed.situacao || 'Pendente')
        } else {
          linha.push('') // Célula em branco quando não pediu
          linha.push('')
        }
      }

      dadosAoa.push(linha)
    }

    const ws = XLSX.utils.aoa_to_sheet(dadosAoa)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Compra Semanal')

    const nomeArquivo = `Compra_Semanal_Mercado_${competencia}.xlsx`
    XLSX.writeFile(wb, nomeArquivo)

    toast({
      title: 'Planilha exportada',
      description: `Arquivo ${nomeArquivo} gerado com sucesso (somente itens pedidos, ordenados por nome).`,
    })
  }

  // Ação de impressão da tabela limpa
  const handleImprimir = () => {
    window.print()
  }

  // Salva o 'Local da Compra' digitado pelo gestor no item de pedido
  const handleSalvarLocalCompra = async (itemPedido: ComprasPedidoItem, valor: string) => {
    const valorNovo = valor.trim()
    const valorAtual = itemPedido.local_compra || ''
    if (valorNovo === valorAtual.trim()) return
    try {
      setSalvandoLocal(itemPedido.id)
      await salvarLocalCompraItemPedido({ itemId: itemPedido.id, localCompra: valorNovo })
      setLocaisCompra((prev) => {
        const copia = { ...prev }
        delete copia[itemPedido.id]
        return copia
      })
      toast({
        title: 'Local da Compra salvo',
        description: `Item: ${itemPedido.expand?.catalogo_item_id?.item || 'item do pedido'}.`,
      })
      // Atualização LOCAL: só a linha clicada muda (sem reset de scroll)
      onAtualizarItemPedido?.(itemPedido.id, { local_compra: valorNovo })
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

  return (
    <div className="space-y-4">
      {/* Estilos específicos de impressão para tabela limpa no mercado */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          body * {
            visibility: hidden;
          }
          #secao-tabela-consolidada-compras, #secao-tabela-consolidada-compras * {
            visibility: visible;
          }
          #secao-tabela-consolidada-compras {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 10px;
          }
          .nao-imprimir {
            display: none !important;
          }
          .linha-sem-qtd-print {
            display: none !important;
          }
          table {
            border-collapse: collapse !important;
            width: 100% !important;
          }
          th, td {
            border: 1px solid #cbd5e1 !important;
            padding: 4px 6px !important;
            font-size: 10px !important;
          }
          .linha-categoria-print {
            background-color: #f1f5f9 !important;
            font-weight: bold !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `,
        }}
      />

      {/* Barra de Filtros e Ações (não imprime) */}
      <div className="nao-imprimir flex flex-wrap items-center justify-between gap-2 text-xs">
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

          <div className="flex items-center gap-1.5 shrink-0">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={categoriaFiltro}
              onChange={(e) => setCategoriaFiltro(e.target.value)}
              aria-label="Filtrar por Categoria"
              className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700 font-medium"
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
              onChange={(e) => setLojaFiltro(e.target.value)}
              aria-label="Filtrar por Loja"
              className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700 font-medium"
            >
              <option value="todas">Todas as Lojas (L01, L06, L11, COZ)</option>
              {LOJAS_COMPRAS_PERMITIDAS.map((lj) => (
                <option key={lj} value={lj}>
                  Apenas {lj}
                </option>
              ))}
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
        </div>

        <div className="flex items-center gap-2">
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
              onClick={() => setConfirmacaoConcluir(true)}
              className="h-8 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Check className="w-3.5 h-3.5 mr-1" />
              {concluindo ? 'Concluindo...' : 'Concluir Pedido'}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportarXlsx}
            className="h-8 text-xs font-medium"
            title="Exportar tabela estilo Excel em XLSX"
          >
            <Download className="w-3.5 h-3.5 mr-1 text-emerald-700" />
            Exportar XLSX
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleImprimir}
            className="h-8 text-xs font-medium"
            title="Imprimir relação limpa para levar ao mercado"
          >
            <Printer className="w-3.5 h-3.5 mr-1 text-slate-700" />
            Imprimir
          </Button>
        </div>
      </div>

      {/* Painel de Status e Conclusão de Pedidos por Loja (não imprime) */}
      <div className="nao-imprimir grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
        {LOJAS_COMPRAS_PERMITIDAS.map((lj) => {
          const ped = pedidoPorLoja[lj]
          const status = ped ? ped.status : 'Não Iniciado'
          const itens = ped ? itensPorPedido[ped.id] || [] : []
          const qtdSolicitados = itens.filter((i) => i.quantidade_solicitada > 0).length
          const qtdEntregues = itens.filter((i) => i.situacao === 'Entregue').length

          return (
            <div
              key={lj}
              className="p-2.5 border border-slate-200 rounded bg-white flex items-center gap-2 shadow-2xs"
            >
              <div>
                <p className="font-bold text-slate-900">
                  {lj} — {rotuloLoja(lj)}
                </p>
                <p className="text-[11px] text-slate-500">
                  Status:{' '}
                  <span
                    className={`font-semibold ${
                      status === 'Concluído'
                        ? 'text-emerald-700'
                        : status === 'Enviado'
                          ? 'text-blue-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {status}
                  </span>{' '}
                  • {qtdEntregues}/{qtdSolicitados} entregues
                </p>
              </div>

              <span
                className={`text-[11px] font-semibold whitespace-nowrap ${
                  status === 'Concluído'
                    ? 'text-emerald-700'
                    : status === 'Enviado'
                      ? 'text-blue-700'
                      : 'text-amber-700'
                }`}
              >
                {status}
              </span>
            </div>
          )
        })}
      </div>

      {/* TABELA ÚNICA ESTILO PLANILHA EXCEL */}
      <div id="secao-tabela-consolidada-compras" className="space-y-3">
        {/* Título Oficial Exigido */}
        <div className="border border-slate-200 rounded bg-slate-50 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              {tituloTabela}
            </h2>
            <p className="text-slate-500 text-[11px]">
              Visão consolidada estilo planilha com quantidades solicitadas por loja e conferência
              de entrega.
            </p>
          </div>

          <div className="nao-imprimir text-slate-600 text-[11px] font-medium flex items-center gap-3">
            <span>
              Total Solicitados: <strong>{resumoGlobal.totalItensSolicitados}</strong>
            </span>
            <span className="text-emerald-700">
              Entregues: <strong>{resumoGlobal.totalItensEntregues}</strong>
            </span>
            <span className="text-rose-700">
              Faltantes: <strong>{resumoGlobal.totalItensFaltantes}</strong>
            </span>
            <span className="text-amber-700">
              Pendentes: <strong>{resumoGlobal.totalItensPendentes}</strong>
            </span>
          </div>
        </div>

        {/* Grade Estilo Planilha */}
        <div className="border border-slate-200 rounded bg-white overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs divide-y divide-slate-200 border-collapse">
              <thead className="bg-slate-100 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-2 border-r border-slate-200">
                    <CabecalhoOrdenavel
                      campo="item"
                      label="Item / Material"
                      ordenacao={ordenacao}
                      onOrdenar={(campo) => setOrdenacao((prev) => alternarOrdenacao(prev, campo))}
                    />
                  </th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 w-16">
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
                  {lojasVisiveis.map((lj) => (
                    <th
                      key={lj}
                      colSpan={2}
                      className="px-3 py-2 text-center border-r border-slate-200 bg-slate-100/90"
                    >
                      {lj} — {rotuloLoja(lj)}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-center w-28 nao-imprimir">STATUS GERAL</th>
                </tr>
                <tr className="bg-slate-50 text-[10px] text-slate-600 uppercase border-t border-slate-200">
                  <th className="px-3 py-1 border-r border-slate-200">Descrição</th>
                  <th className="px-2 py-1 text-center border-r border-slate-200">UN</th>
                  <th className="px-2 py-1 text-left border-r border-slate-200 nao-imprimir">
                    Mercado / Fornecedor
                  </th>
                  {lojasVisiveis.map((lj) => (
                    <React.Fragment key={`${lj}-sub`}>
                      <th className="px-2 py-1 text-right border-r border-slate-200 w-16">Qtd</th>
                      <th className="px-2 py-1 text-center border-r border-slate-200 w-28">
                        Entrega
                      </th>
                    </React.Fragment>
                  ))}
                  <th className="px-3 py-1 text-center nao-imprimir">Conferência</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-slate-800 text-xs">
                {carregando ? (
                  <tr>
                    <td
                      colSpan={3 + lojasVisiveis.length * 2 + 1}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Carregando tabela consolidada da semana...
                    </td>
                  </tr>
                ) : secoesOrdenadas.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2 + lojasVisiveis.length * 2 + 1}
                      className="px-3 py-8 text-center text-slate-400"
                    >
                      Nenhum item do catálogo encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  secoesOrdenadas.map((sec) => {
                    // Na impressão, seções sem nenhum item com quantidade somem junto com suas linhas
                    const secaoTemQtd = sec.itens.some((it) =>
                      lojasVisiveis.some(
                        (lj) =>
                          (itensPorLojaECatalogo[lj]?.[it.id]?.quantidade_solicitada ?? 0) > 0,
                      ),
                    )
                    return (
                      <React.Fragment key={sec.categoria}>
                        {/* Linha de Seção da Categoria */}
                        <tr
                          className={`linha-categoria-print bg-slate-100/80 font-bold text-slate-800 text-[11px] ${
                            secaoTemQtd ? '' : 'linha-sem-qtd-print'
                          }`}
                        >
                          <td
                            colSpan={3 + lojasVisiveis.length * 2 + 1}
                            className="px-3 py-1.5 uppercase tracking-wide border-t border-b border-slate-200"
                          >
                            {sec.categoria} ({sec.itens.length}{' '}
                            {sec.itens.length === 1 ? 'item' : 'itens'})
                          </td>
                        </tr>

                        {/* Itens da Categoria */}
                        {sec.itens.map((it) => {
                          // Verifica se alguma loja pediu este item
                          const algumPediu = lojasVisiveis.some((lj) => {
                            const itemPed = itensPorLojaECatalogo[lj]?.[it.id]
                            return itemPed && itemPed.quantidade_solicitada > 0
                          })

                          return (
                            <tr
                              key={it.id}
                              className={`hover:bg-slate-50/70 transition-colors ${
                                !algumPediu ? 'linha-sem-qtd-print text-slate-400 opacity-60' : ''
                              }`}
                            >
                              <td className="px-3 py-1.5 font-medium border-r border-slate-100 text-slate-900">
                                {it.item}
                              </td>
                              <td className="px-2 py-1.5 text-center text-slate-500 border-r border-slate-100">
                                {it.unidade || 'UN'}
                              </td>

                              {/* Coluna Local da Compra (edição inline pelo gestor, não imprime) */}
                              <td className="px-2 py-1.5 border-r border-slate-100 nao-imprimir">
                                {(() => {
                                  const itensPedidos = lojasVisiveis
                                    .map((lj) => itensPorLojaECatalogo[lj]?.[it.id])
                                    .filter(Boolean) as ComprasPedidoItem[]
                                  if (itensPedidos.length === 0) {
                                    return <span className="text-slate-300">—</span>
                                  }
                                  const itensSemLocal = itensPedidos.filter(
                                    (ip) => (ip.local_compra || '').trim() === '',
                                  )
                                  const alvo =
                                    itensSemLocal.length > 0 ? itensSemLocal[0] : itensPedidos[0]
                                  const valorExibido =
                                    locaisCompra[alvo.id] !== undefined
                                      ? locaisCompra[alvo.id]
                                      : alvo.local_compra || ''
                                  return (
                                    <select
                                      value={valorExibido}
                                      aria-label="Local da Compra"
                                      onChange={(e) =>
                                        handleSalvarLocalCompra(alvo, e.target.value)
                                      }
                                      disabled={salvandoLocal === alvo.id}
                                      className="h-6 px-1.5 py-0 text-[11px] w-full min-w-[110px] border border-slate-200 rounded bg-white text-slate-700"
                                    >
                                      <option value="">Selecione...</option>
                                      <option value="Mercado Local">Mercado Local</option>
                                      <option value="Internet">Internet</option>
                                    </select>
                                  )
                                })()}
                              </td>

                              {lojasVisiveis.map((lj) => {
                                const itemPed = itensPorLojaECatalogo[lj]?.[it.id]
                                const temQtd = itemPed && itemPed.quantidade_solicitada > 0
                                const estaEntregue = itemPed?.situacao === 'Entregue'
                                const estaFaltante = itemPed?.situacao === 'Faltante'

                                return (
                                  <React.Fragment key={`${it.id}-${lj}`}>
                                    {/* Coluna Quantidade Solicitada (ou CÉLULA EM BRANCO quando a loja não pediu) */}
                                    <td className="px-2 py-1.5 text-right font-semibold border-r border-slate-100">
                                      {temQtd ? (
                                        <span className="text-slate-900">
                                          {itemPed.quantidade_solicitada}
                                        </span>
                                      ) : (
                                        <span className="text-transparent select-none">—</span>
                                      )}
                                    </td>

                                    {/* Coluna Status / Checkbox Comprado/Entregue */}
                                    <td className="px-2 py-1.5 text-center border-r border-slate-100">
                                      {temQtd ? (
                                        <div className="flex items-center justify-center gap-1.5">
                                          <label
                                            className="inline-flex items-center gap-1 cursor-pointer select-none"
                                            title={
                                              estaEntregue
                                                ? 'Comprado e Entregue (clique para desmarcar)'
                                                : 'Marcar como Comprado/Entregue'
                                            }
                                          >
                                            <input
                                              type="checkbox"
                                              checked={estaEntregue}
                                              onChange={() => handleToggleEntregue(itemPed)}
                                              className="w-3.5 h-3.5 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                                            />
                                            <span
                                              className={`text-[11px] font-medium ${
                                                estaEntregue
                                                  ? 'text-emerald-700 font-semibold'
                                                  : estaFaltante
                                                    ? 'text-rose-700 font-semibold'
                                                    : 'text-slate-600'
                                              }`}
                                            >
                                              {estaEntregue
                                                ? 'Entregue'
                                                : estaFaltante
                                                  ? 'Faltante'
                                                  : 'Pendente'}
                                            </span>
                                          </label>

                                          {/* Botão de Faltante / Observação */}
                                          <button
                                            type="button"
                                            onClick={() => handleAbrirFaltante(itemPed)}
                                            className="nao-imprimir text-slate-400 hover:text-rose-600 p-0.5 rounded transition-colors"
                                            title="Registrar falta ou observação de entrega"
                                          >
                                            <AlertCircle className="w-3 h-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="text-slate-300">—</span>
                                      )}
                                    </td>
                                  </React.Fragment>
                                )
                              })}

                              {/* Coluna de Status Geral */}
                              <td className="px-3 py-1.5 text-center text-[11px] nao-imprimir text-slate-500">
                                {algumPediu ? (
                                  <span className="text-slate-700">Em andamento</span>
                                ) : (
                                  <span className="text-slate-400">Não pedido</span>
                                )}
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

      {/* Modal de conferência de entrega / faltante */}
      <ModalConferirItem
        aberto={modalConferirAberto}
        onOpenChange={setModalConferirAberto}
        item={itemSelecionadoParaConferir}
        onSucesso={() => {
          onRecarregar()
        }}
      />

      {/* Confirmação antes de concluir o pedido da semana (arquiva no Histórico) */}
      <ModalConfirmacao
        aberto={confirmacaoConcluir}
        onOpenChange={setConfirmacaoConcluir}
        titulo="Concluir Pedido da Semana"
        descricao="Todos os pedidos da semana serão marcados como Concluído e arquivados no Histórico. Ao concluir, as lojas ficam liberadas para enviar o pedido da próxima semana. Deseja continuar?"
        rotuloConfirmar="Concluir Pedido"
        onConfirmar={() => {
          setConfirmacaoConcluir(false)
          handleConcluir()
        }}
      />
    </div>
  )
}

export default AbaPedidosSemana
