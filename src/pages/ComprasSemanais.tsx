import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  LOJAS_COMPRAS_PERMITIDAS,
  calcularSegundaFeiraSemana,
  ehLojaComprasPermitida,
  normalizarCodigoLojaCompras,
  listarItensCatalogo,
  obterOuCriarPedidoSemana,
  listarItensDoPedido,
  listarPedidosPorCompetencia,
  listarTodosPedidosHistorico,
  atualizarPedidoAdminCompras,
  excluirPedidoComItens,
  ComprasCatalogoItem,
  ComprasPedido,
  ComprasPedidoItem,
} from '@/services/compras'
import { AbaMeuPedido } from '@/components/compras/AbaMeuPedido'
import { AbaPedidosSemana } from '@/components/compras/AbaPedidosSemana'
import { AbaCatalogoItens } from '@/components/compras/AbaCatalogoItens'
import { AbaHistoricoPedidos } from '@/components/compras/AbaHistoricoPedidos'
import { ehPerfilLojaOuGerente } from '@/lib/permissoes'
import { ShoppingBag, ChevronLeft, ChevronRight, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'

type AbaCompras = 'meu_pedido' | 'pedidos_semana' | 'catalogo' | 'historico'

export const ComprasSemanais: React.FC = () => {
  const { user, can, isAdmin } = useAuth()

  // Gate segue a MATRIZ DE PERMISSÕES (submódulo mercado_semanal, ação visualizar).
  // Perfis de loja (Gerente/Loja/Funcionário) continuam limitados às lojas L01/L06/L11;
  // Admin/Financeiro/Compras e perfis de escritório liberados pela matriz acessam com seletor.
  const perfil = user?.perfil || ''
  const ehPerfilOperacionalLoja = ehPerfilLojaOuGerente(perfil)

  // Identificação da loja do usuário logado
  const codigoLojaUsuario = normalizarCodigoLojaCompras(user?.loja_codigo || '')
  const ehLojaPermitida = ehLojaComprasPermitida(codigoLojaUsuario)

  // Usuário de loja sem acesso (ex: L02) é bloqueado
  const temAcesso =
    can('mercado_semanal', 'visualizar') && (!ehPerfilOperacionalLoja || ehLojaPermitida)
  // Acesso amplo (seletor de loja, abas de gestão): qualquer perfil NÃO operacional de loja
  const ehAdminOuFinanceiro = !ehPerfilOperacionalLoja

  // Competência selecionada (segunda-feira da semana como âncora 'AAAA-MM-DD')
  const [competencia, setCompetencia] = useState<string>(() =>
    calcularSegundaFeiraSemana(new Date()),
  )

  // Loja ativa para a aba Meu Pedido
  const [lojaSelecionada, setLojaSelecionada] = useState<string>(() => {
    if (ehLojaPermitida) return codigoLojaUsuario
    return 'L01'
  })

  // Sincroniza lojaSelecionada caso o usuário seja de loja permitida
  useEffect(() => {
    if (ehLojaPermitida && codigoLojaUsuario && lojaSelecionada !== codigoLojaUsuario) {
      setLojaSelecionada(codigoLojaUsuario)
    }
  }, [ehLojaPermitida, codigoLojaUsuario, lojaSelecionada])

  // Lista de lojas cadastradas no sistema
  const [lojasBanco, setLojasBanco] = useState<Array<{ id: string; codigo: string; nome: string }>>(
    [],
  )

  // Aba ativa: lojas L01/L06/L11 caem direto em "meu_pedido"; admin/financeiro podem ver pedidos_semana
  const [abaAtiva, setAbaAtiva] = useState<AbaCompras>(() => {
    if (!ehAdminOuFinanceiro && ehLojaPermitida) return 'meu_pedido'
    return 'pedidos_semana'
  })

  // Estados de dados
  const [catalogo, setCatalogo] = useState<ComprasCatalogoItem[]>([])
  const [carregandoCatalogo, setCarregandoCatalogo] = useState(false)

  // Dados do pedido atual da loja (Aba 1)
  const [pedidoAtual, setPedidoAtual] = useState<ComprasPedido | null>(null)
  const [itensPedidoAtual, setItensPedidoAtual] = useState<ComprasPedidoItem[]>([])
  const [carregandoPedidoAtual, setCarregandoPedidoAtual] = useState(false)

  // Dados consolidados da semana (Aba 2)
  const [pedidosSemana, setPedidosSemana] = useState<ComprasPedido[]>([])
  const [itensPorPedidoSemana, setItensPorPedidoSemana] = useState<
    Record<string, ComprasPedidoItem[]>
  >({})
  const [carregandoSemana, setCarregandoSemana] = useState(false)

  // Atualização LOCAL de um item de pedido (toggle Comprado / Local da Compra):
  // muda só a linha na grade, sem recarregar a competência e sem resetar o scroll.
  const atualizarItemPedidoLocal = useCallback(
    (itemId: string, patch: Partial<ComprasPedidoItem>) => {
      setItensPorPedidoSemana((prev) => {
        const copia: Record<string, ComprasPedidoItem[]> = {}
        let mudou = false
        for (const [pid, lista] of Object.entries(prev)) {
          const novaLista = lista.map((it) => {
            if (it.id !== itemId || mudou) return it
            mudou = true
            return { ...it, ...patch }
          })
          copia[pid] = novaLista
        }
        return mudou ? copia : prev
      })
      setItensPedidoAtual((prev) =>
        prev.some((it) => it.id === itemId)
          ? prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
          : prev,
      )
      setItensHistorico((prev) => {
        let mudou = false
        const copia: Record<string, ComprasPedidoItem[]> = {}
        for (const [pid, lista] of Object.entries(prev)) {
          if (lista.some((it) => it.id === itemId)) {
            mudou = true
            copia[pid] = lista.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
          } else {
            copia[pid] = lista
          }
        }
        return mudou ? copia : prev
      })
    },
    [],
  )

  // Dados do Histórico (Aba Histórico)
  const [pedidosHistorico, setPedidosHistorico] = useState<ComprasPedido[]>([])
  const [itensHistorico, setItensHistorico] = useState<Record<string, ComprasPedidoItem[]>>({})
  const [carregandoHistorico, setCarregandoHistorico] = useState(false)

  // Carrega lista de lojas do PocketBase
  useEffect(() => {
    let montado = true
    const carregarLojas = async () => {
      try {
        const registros = await pb.collection('lojas').getFullList({
          sort: 'codigo',
        })
        if (montado) {
          const mapeadas = registros.map((r: any) => ({
            id: r.id,
            codigo: (r.codigo || '').toUpperCase(),
            nome: r.nome || r.codigo,
          }))
          setLojasBanco(mapeadas)
        }
      } catch (err) {
        console.error('Erro ao carregar lojas em ComprasSemanais:', err)
      }
    }
    carregarLojas()
    return () => {
      montado = false
    }
  }, [])

  // Mapa de loja id por código
  const lojaAtualInfo = useMemo(() => {
    const alvo = normalizarCodigoLojaCompras(lojaSelecionada)
    return (
      lojasBanco.find((l) => normalizarCodigoLojaCompras(l.codigo) === alvo) || {
        id: '',
        codigo: alvo,
        nome: `Loja ${alvo}`,
      }
    )
  }, [lojasBanco, lojaSelecionada])

  // Carregar catálogo de itens
  const recarregarCatalogo = useCallback(async () => {
    try {
      setCarregandoCatalogo(true)
      const itens = await listarItensCatalogo()
      setCatalogo(itens)
    } catch (err) {
      console.error('Erro ao carregar catálogo de compras:', err)
    } finally {
      setCarregandoCatalogo(false)
    }
  }, [])

  useEffect(() => {
    if (temAcesso) {
      recarregarCatalogo()
    }
  }, [temAcesso, recarregarCatalogo])

  // Carregar pedido da loja na competência
  const recarregarPedidoAtual = useCallback(async () => {
    if (!lojaAtualInfo.id || !competencia) return
    try {
      setCarregandoPedidoAtual(true)
      const ped = await obterOuCriarPedidoSemana(lojaAtualInfo.id, competencia)
      setPedidoAtual(ped)

      if (ped) {
        const itens = await listarItensDoPedido(ped.id)
        setItensPedidoAtual(itens)
      } else {
        setItensPedidoAtual([])
      }
    } catch (err) {
      console.error('Erro ao carregar pedido atual:', err)
    } finally {
      setCarregandoPedidoAtual(false)
    }
  }, [lojaAtualInfo.id, competencia])

  useEffect(() => {
    if (temAcesso && (abaAtiva === 'meu_pedido' || ehLojaPermitida)) {
      recarregarPedidoAtual()
    }
  }, [temAcesso, abaAtiva, ehLojaPermitida, recarregarPedidoAtual])

  // Carregar consolidação da semana (Aba 2)
  const recarregarSemana = useCallback(async () => {
    if (!competencia) return
    try {
      setCarregandoSemana(true)
      const pedidos = await listarPedidosPorCompetencia(competencia)
      setPedidosSemana(pedidos)

      // Carrega itens de cada pedido em lote
      const itensMapa: Record<string, ComprasPedidoItem[]> = {}
      for (const ped of pedidos) {
        const itens = await listarItensDoPedido(ped.id)
        itensMapa[ped.id] = itens
      }
      setItensPorPedidoSemana(itensMapa)
    } catch (err) {
      console.error('Erro ao carregar pedidos da semana:', err)
    } finally {
      setCarregandoSemana(false)
    }
  }, [competencia])

  useEffect(() => {
    if (temAcesso && abaAtiva === 'pedidos_semana') {
      recarregarSemana()
    }
  }, [temAcesso, abaAtiva, recarregarSemana])

  // Carregar histórico
  const recarregarHistorico = useCallback(async () => {
    try {
      setCarregandoHistorico(true)
      const peds = await listarTodosPedidosHistorico(
        ehAdminOuFinanceiro ? undefined : { lojaId: lojaAtualInfo.id },
      )
      setPedidosHistorico(peds)

      const mapa: Record<string, ComprasPedidoItem[]> = {}
      for (const p of peds) {
        const itens = await listarItensDoPedido(p.id)
        mapa[p.id] = itens
      }
      setItensHistorico(mapa)
    } catch (err) {
      console.error('Erro ao carregar histórico de compras:', err)
    } finally {
      setCarregandoHistorico(false)
    }
  }, [ehAdminOuFinanceiro, lojaAtualInfo.id])

  useEffect(() => {
    if (temAcesso && abaAtiva === 'historico') {
      recarregarHistorico()
    }
  }, [temAcesso, abaAtiva, recarregarHistorico])

  // Navegação de semana (-7 dias, +7 dias)
  const navegarSemana = (direcao: number) => {
    const [ano, mes, dia] = competencia.split('-').map(Number)
    const dataAtual = new Date(ano, mes - 1, dia)
    dataAtual.setDate(dataAtual.getDate() + direcao * 7)
    setCompetencia(calcularSegundaFeiraSemana(dataAtual))
  }

  // Se o usuário não tem acesso, bloqueia linearmente sem tela em branco
  if (!temAcesso) {
    return (
      <div className="p-6 max-w-xl mx-auto space-y-3">
        <div className="border border-slate-200 rounded p-5 bg-white text-xs space-y-2">
          <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
            <Lock className="w-4 h-4 text-slate-600" />
            Módulo Restrito — Mercado Semanal
          </div>
          <p className="text-slate-600">
            O módulo Mercado Semanal está disponível exclusivamente para as lojas{' '}
            <strong>L01</strong>, <strong>L06</strong> e <strong>L11</strong>, além dos perfis de
            Administrador, Financeiro e Compras.
          </p>
          <p className="text-slate-500 text-[11px]">
            Sua conta atual ({codigoLojaUsuario || 'Sem loja'} — {perfil}) não possui permissão para
            visualizar ou gerar pedidos do Mercado Semanal.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Página */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h1 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-slate-800" />
            Mercado Semanal
          </h1>
          <p className="text-xs text-slate-500">
            Gestão de pedidos semanais de materiais e insumos (Lojas L01, L06 e L11).
          </p>
        </div>

        {/* Seletor de Competência da Semana */}
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Semana de Entrega:</span>
          <div className="flex items-center border border-slate-200 rounded bg-white">
            <button
              type="button"
              onClick={() => navegarSemana(-1)}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-50 border-r border-slate-200 transition-colors"
              title="Semana anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 py-1 font-semibold text-slate-800 text-xs">
              {competencia.split('-').reverse().join('/')} (segunda-feira)
            </span>
            <button
              type="button"
              onClick={() => navegarSemana(1)}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-50 border-l border-slate-200 transition-colors"
              title="Próxima semana"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCompetencia(calcularSegundaFeiraSemana(new Date()))}
            className="h-7 text-[11px] px-2"
          >
            Semana Atual
          </Button>
        </div>
      </div>

      {/* Navegação entre Abas */}
      <div className="flex items-center justify-between border-b border-slate-200">
        <div className="flex items-center gap-1">
          {/* Aba 1: Meu Pedido */}
          <button
            type="button"
            onClick={() => setAbaAtiva('meu_pedido')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              abaAtiva === 'meu_pedido'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Meu Pedido
          </button>

          {/* Aba 2: Pedidos da Semana (Admin/Financeiro/Compras) */}
          {ehAdminOuFinanceiro && (
            <button
              type="button"
              onClick={() => setAbaAtiva('pedidos_semana')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                abaAtiva === 'pedidos_semana'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Pedidos da Semana
            </button>
          )}

          {/* Aba 3: Catálogo de Itens */}
          <button
            type="button"
            onClick={() => setAbaAtiva('catalogo')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              abaAtiva === 'catalogo'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Catálogo de Itens
          </button>

          {/* Aba Histórico de Pedidos */}
          <button
            type="button"
            onClick={() => setAbaAtiva('historico')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
              abaAtiva === 'historico'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Histórico
          </button>
        </div>

        {/* Seletor de Loja para Admin/Financeiro na Aba Meu Pedido */}
        {abaAtiva === 'meu_pedido' && ehAdminOuFinanceiro && (
          <div className="flex items-center gap-1.5 pb-1 text-xs">
            <span className="text-slate-500">Visualizar como:</span>
            <select
              value={lojaSelecionada}
              onChange={(e) => setLojaSelecionada(e.target.value)}
              className="h-7 text-xs border border-slate-200 rounded px-2 bg-white text-slate-800 font-medium"
            >
              <option value="L01">L01 — Loja 01</option>
              <option value="L06">L06 — Loja 06</option>
              <option value="L11">L11 — Loja 11</option>
              <option value="COZ">COZ — Cozinha</option>
            </select>
          </div>
        )}
      </div>

      {/* Conteúdo da Aba Ativa */}
      {abaAtiva === 'meu_pedido' && (
        <AbaMeuPedido
          lojaCodigo={lojaAtualInfo.codigo}
          lojaNome={lojaAtualInfo.nome}
          competencia={competencia}
          pedido={pedidoAtual}
          itensPedido={itensPedidoAtual}
          catalogo={catalogo.filter((c) => {
            if (c.ativo === false) return false
            if (!Array.isArray(c.lojas_codigos) || c.lojas_codigos.length === 0) return true
            const permitidasNorm = c.lojas_codigos.map((x) => normalizarCodigoLojaCompras(x))
            return permitidasNorm.includes(normalizarCodigoLojaCompras(lojaAtualInfo.codigo))
          })}
          carregando={carregandoPedidoAtual || carregandoCatalogo}
          podeReabrir={ehAdminOuFinanceiro}
          onRecarregar={() => {
            recarregarPedidoAtual()
            recarregarCatalogo()
          }}
        />
      )}

      {abaAtiva === 'pedidos_semana' && ehAdminOuFinanceiro && (
        <AbaPedidosSemana
          pedidos={pedidosSemana}
          itensPorPedido={itensPorPedidoSemana}
          competencia={competencia}
          catalogo={catalogo}
          carregando={carregandoSemana || carregandoCatalogo}
          onRecarregar={() => {
            recarregarSemana()
            recarregarCatalogo()
          }}
          onAtualizarItemPedido={atualizarItemPedidoLocal}
        />
      )}

      {abaAtiva === 'catalogo' && (
        <AbaCatalogoItens
          catalogo={catalogo}
          podeEditar={ehAdminOuFinanceiro}
          carregando={carregandoCatalogo}
          onRecarregar={() => {
            recarregarCatalogo()
          }}
        />
      )}

      {abaAtiva === 'historico' && (
        <AbaHistoricoPedidos
          pedidosHistorico={pedidosHistorico}
          itensHistoricoPorPedido={itensHistorico}
          carregando={carregandoHistorico}
          isAdmin={isAdmin}
          onEditar={(p, d) =>
            atualizarPedidoAdminCompras(p.id, d.status, d.quantidades).then(() =>
              recarregarHistorico(),
            )
          }
          onExcluir={(p) => excluirPedidoComItens(p.id).then(() => recarregarHistorico())}
        />
      )}
    </div>
  )
}

export default ComprasSemanais
