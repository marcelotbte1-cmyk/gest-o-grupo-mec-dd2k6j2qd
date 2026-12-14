import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  LOJAS_LIMPEZA,
  normalizarCodigoLojaLimpeza,
  competenciaMensalAtual,
  navegarCompetenciaMensal,
  rotuloCompetenciaMensal,
  listarItensCatalogoLimpeza,
  buscarPedidoMensal,
  listarItensDoPedidoLimpeza,
  listarPedidosPorCompetenciaLimpeza,
  listarHistoricoPedidosLimpeza,
  atualizarPedidoAdminLimpeza,
  excluirPedidoComItensLimpeza,
  LimpezaCatalogoItem,
  LimpezaPedido,
  LimpezaPedidoItem,
} from '@/services/limpezaMensal'
import { AbaMeuPedido } from '@/components/limpezaMensal/AbaMeuPedido'
import { AbaPedidoMes } from '@/components/limpezaMensal/AbaPedidoMes'
import { AbaCatalogoItens } from '@/components/limpezaMensal/AbaCatalogoItens'
import { AbaHistoricoPedidos } from '@/components/limpezaMensal/AbaHistoricoPedidos'
import { ehPerfilLojaOuGerente } from '@/lib/permissoes'
import { ChevronLeft, ChevronRight, Lock, SprayCan } from 'lucide-react'
import { Button } from '@/components/ui/button'

type AbaLimpeza = 'meu_pedido' | 'pedido_mes' | 'catalogo' | 'historico'

export const LimpezaMensal: React.FC = () => {
  const { user, can, isAdmin, lojaAtiva } = useAuth()

  // Gate segue a MATRIZ DE PERMISSÕES (submódulo limpeza_mensal, ação visualizar).
  // Perfis de loja (Gerente/Loja/Funcionário) acessam pela própria loja (todas as 11);
  // Admin/Financeiro/Compras e perfis de escritório liberados pela matriz acessam com seletor.
  const perfil = user?.perfil || ''
  const ehPerfilOperacionalLoja = ehPerfilLojaOuGerente(perfil)

  // Identificação da loja do usuário logado — módulo vale para TODAS as 11 lojas
  const codigoLojaUsuario = normalizarCodigoLojaLimpeza(user?.loja_codigo || '')
  const ehLojaPermitida = codigoLojaUsuario !== '' && LOJAS_LIMPEZA.includes(codigoLojaUsuario)

  // Usuário de loja sem loja válida é bloqueado
  const temAcesso =
    can('limpeza_mensal', 'visualizar') && (!ehPerfilOperacionalLoja || ehLojaPermitida)
  // Acesso amplo (seletor de loja, abas de gestão): qualquer perfil NÃO operacional de loja
  const ehAdminOuFinanceiro = !ehPerfilOperacionalLoja

  // Competência selecionada (âncora 'AAAA-MM')
  const [competencia, setCompetencia] = useState<string>(() => competenciaMensalAtual())

  // Loja do seletor global do app (lojaAtiva do AuthContext), normalizada para L01..L11/COZ
  const codigoLojaAtivaGlobal = normalizarCodigoLojaLimpeza(lojaAtiva?.codigo || '')

  // Loja ativa para a aba Meu Pedido. Admin/escritório inicia na LOJA ATIVA do seletor
  // global (nunca fixo em L01); perfil de loja fica preso à própria loja.
  const [lojaSelecionada, setLojaSelecionada] = useState<string>(() => {
    if (ehPerfilOperacionalLoja) return ehLojaPermitida ? codigoLojaUsuario : 'L01'
    if (codigoLojaAtivaGlobal && LOJAS_LIMPEZA.includes(codigoLojaAtivaGlobal)) {
      return codigoLojaAtivaGlobal
    }
    return 'L01'
  })

  // Sincronização controlada:
  // 1) Perfil operacional de loja (Gerente/Loja/Funcionário) permanece preso à própria loja.
  // 2) Admin/Financeiro/Compras segue a LOJA ATIVA do seletor global — mas SOMENTE quando
  //    ela muda (referência anterior guardada). Assim, trocar a loja no seletor da página
  //    não é revertido: user.loja_codigo é congelado no carregamento e não representa o
  //    seletor global; sincronizar por ele fazia a página voltar para L01 sozinha.
  const ultimaLojaGlobalRef = useRef<string>('')
  useEffect(() => {
    if (ehPerfilOperacionalLoja) {
      if (ehLojaPermitida && codigoLojaUsuario && lojaSelecionada !== codigoLojaUsuario) {
        setLojaSelecionada(codigoLojaUsuario)
      }
      return
    }
    if (!codigoLojaAtivaGlobal) return
    if (ultimaLojaGlobalRef.current !== codigoLojaAtivaGlobal) {
      ultimaLojaGlobalRef.current = codigoLojaAtivaGlobal
      if (LOJAS_LIMPEZA.includes(codigoLojaAtivaGlobal)) {
        setLojaSelecionada(codigoLojaAtivaGlobal)
      }
    }
  }, [
    ehPerfilOperacionalLoja,
    ehLojaPermitida,
    codigoLojaUsuario,
    codigoLojaAtivaGlobal,
    lojaSelecionada,
  ])

  // Lista de lojas cadastradas no sistema
  const [lojasBanco, setLojasBanco] = useState<Array<{ id: string; codigo: string; nome: string }>>(
    [],
  )

  // Aba ativa: lojas caem direto em "meu_pedido"; admin/financeiro em pedido_mes
  const [abaAtiva, setAbaAtiva] = useState<AbaLimpeza>(() => {
    if (!ehAdminOuFinanceiro && ehLojaPermitida) return 'meu_pedido'
    return 'pedido_mes'
  })

  // Estados de dados
  const [catalogo, setCatalogo] = useState<LimpezaCatalogoItem[]>([])
  const [carregandoCatalogo, setCarregandoCatalogo] = useState(false)

  // Dados do pedido atual da loja (Aba Meu Pedido)
  const [pedidoAtual, setPedidoAtual] = useState<LimpezaPedido | null>(null)
  const [quantidades, setQuantidades] = useState<Record<string, number>>({})
  const [carregandoPedidoAtual, setCarregandoPedidoAtual] = useState(false)

  // Dados consolidados do mês (Aba Pedido do Mês)
  const [pedidosMes, setPedidosMes] = useState<LimpezaPedido[]>([])
  const [itensPorPedidoMes, setItensPorPedidoMes] = useState<Record<string, LimpezaPedidoItem[]>>(
    {},
  )
  const [carregandoMes, setCarregandoMes] = useState(false)

  // Dados do Histórico
  const [pedidosHistorico, setPedidosHistorico] = useState<LimpezaPedido[]>([])
  const [itensHistorico, setItensHistorico] = useState<Record<string, LimpezaPedidoItem[]>>({})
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
        console.error('Erro ao carregar lojas em LimpezaMensal:', err)
      }
    }
    carregarLojas()
    return () => {
      montado = false
    }
  }, [])

  // Mapa de loja atual por código
  const lojaAtualInfo = useMemo(() => {
    const alvo = normalizarCodigoLojaLimpeza(lojaSelecionada)
    return (
      lojasBanco.find((l) => normalizarCodigoLojaLimpeza(l.codigo) === alvo) || {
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
      const itens = await listarItensCatalogoLimpeza()
      setCatalogo(itens)
    } catch (err) {
      console.error('Erro ao carregar catálogo de limpeza:', err)
    } finally {
      setCarregandoCatalogo(false)
    }
  }, [])

  useEffect(() => {
    if (temAcesso) {
      recarregarCatalogo()
    }
  }, [temAcesso, recarregarCatalogo])

  // Carregar pedido da loja na competência + quantidades já salvas
  const recarregarPedidoAtual = useCallback(async () => {
    if (!lojaAtualInfo.id || !competencia) return
    try {
      setCarregandoPedidoAtual(true)
      // Leitura pura: abrir a aba NUNCA cria pedido (regra permanente das Compras).
      const ped = await buscarPedidoMensal(lojaAtualInfo.id, competencia)
      setPedidoAtual(ped)

      if (ped) {
        const itens = await listarItensDoPedidoLimpeza(ped.id)
        const qtds: Record<string, number> = {}
        for (const it of itens) {
          if (it.catalogo_item_id && it.quantidade_solicitada > 0) {
            qtds[it.catalogo_item_id] = it.quantidade_solicitada
          }
        }
        setQuantidades(qtds)
      } else {
        setQuantidades({})
      }
    } catch (err) {
      console.error('Erro ao carregar pedido mensal da loja:', err)
    } finally {
      setCarregandoPedidoAtual(false)
    }
  }, [lojaAtualInfo.id, competencia])

  useEffect(() => {
    if (temAcesso && (abaAtiva === 'meu_pedido' || ehLojaPermitida)) {
      recarregarPedidoAtual()
    }
  }, [temAcesso, abaAtiva, ehLojaPermitida, recarregarPedidoAtual])

  // Atualização LOCAL de itens de pedido (Comprado / Local da Compra): muda só a(s)
  // linha(s) na grade, sem recarregar a competência e sem resetar o scroll.
  const atualizarItensPedidoLocal = useCallback(
    (ids: string[], patch: Partial<LimpezaPedidoItem>) => {
      const idSet = new Set(ids)
      const aplicar = (lista: LimpezaPedidoItem[]) =>
        lista.map((it) => (idSet.has(it.id) ? { ...it, ...patch } : it))
      setItensPorPedidoMes((prev) => {
        let mudou = false
        const copia: Record<string, LimpezaPedidoItem[]> = {}
        for (const [pid, lista] of Object.entries(prev)) {
          if (lista.some((it) => idSet.has(it.id))) {
            mudou = true
            copia[pid] = aplicar(lista)
          } else copia[pid] = lista
        }
        return mudou ? copia : prev
      })
      setItensHistorico((prev) => {
        let mudou = false
        const copia: Record<string, LimpezaPedidoItem[]> = {}
        for (const [pid, lista] of Object.entries(prev)) {
          if (lista.some((it) => idSet.has(it.id))) {
            mudou = true
            copia[pid] = aplicar(lista)
          } else copia[pid] = lista
        }
        return mudou ? copia : prev
      })
    },
    [],
  )

  // Carregar consolidação do mês (Aba Pedido do Mês)
  const recarregarMes = useCallback(async () => {
    if (!competencia) return
    try {
      setCarregandoMes(true)
      const pedidos = await listarPedidosPorCompetenciaLimpeza(competencia)
      setPedidosMes(pedidos)

      const itensMapa: Record<string, LimpezaPedidoItem[]> = {}
      for (const ped of pedidos) {
        const itens = await listarItensDoPedidoLimpeza(ped.id)
        itensMapa[ped.id] = itens
      }
      setItensPorPedidoMes(itensMapa)
    } catch (err) {
      console.error('Erro ao carregar pedidos do mês:', err)
    } finally {
      setCarregandoMes(false)
    }
  }, [competencia])

  useEffect(() => {
    if (temAcesso && abaAtiva === 'pedido_mes') {
      recarregarMes()
    }
  }, [temAcesso, abaAtiva, recarregarMes])

  // Carregar histórico
  const recarregarHistorico = useCallback(async () => {
    try {
      setCarregandoHistorico(true)
      const peds = await listarHistoricoPedidosLimpeza(
        ehAdminOuFinanceiro ? undefined : { lojaId: lojaAtualInfo.id },
      )
      setPedidosHistorico(peds)

      const mapa: Record<string, LimpezaPedidoItem[]> = {}
      for (const p of peds) {
        const itens = await listarItensDoPedidoLimpeza(p.id)
        mapa[p.id] = itens
      }
      setItensHistorico(mapa)
    } catch (err) {
      console.error('Erro ao carregar histórico de pedidos mensais:', err)
    } finally {
      setCarregandoHistorico(false)
    }
  }, [ehAdminOuFinanceiro, lojaAtualInfo.id])

  useEffect(() => {
    if (temAcesso && abaAtiva === 'historico') {
      recarregarHistorico()
    }
  }, [temAcesso, abaAtiva, recarregarHistorico])

  // Navegação de competência (mês anterior / próximo mês)
  const navegarMes = (direcao: number) => {
    setCompetencia(navegarCompetenciaMensal(competencia, direcao))
  }

  // Se o usuário não tem acesso, bloqueia linearmente sem tela em branco
  if (!temAcesso) {
    return (
      <div className="p-6 max-w-xl mx-auto space-y-3">
        <div className="border border-slate-200 rounded p-5 bg-white text-xs space-y-2">
          <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
            <Lock className="w-4 h-4 text-slate-600" />
            Módulo Restrito — Limpeza e Descartável Mensal
          </div>
          <p className="text-slate-600">
            O módulo de pedido mensal de Limpeza e Descartável está disponível para as lojas{' '}
            <strong>L01</strong> a <strong>L11</strong>, além dos perfis de Administrador,
            Financeiro e Compras.
          </p>
          <p className="text-slate-500 text-[11px]">
            Sua conta atual ({codigoLojaUsuario || 'Sem loja'} — {perfil}) não possui permissão para
            visualizar ou gerar pedidos mensais.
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
            <SprayCan className="w-4 h-4 text-slate-800" />
            Limpeza e Descartável Mensal
          </h1>
          <p className="text-xs text-slate-500">
            Gestão do pedido mensal de materiais de limpeza e descartáveis por loja, com fornecedor
            e ciclo de entrega.
          </p>
        </div>

        {/* Seletor de Competência do Mês */}
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Mês de Pedido:</span>
          <div className="flex items-center border border-slate-200 rounded bg-white">
            <button
              type="button"
              onClick={() => navegarMes(-1)}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-50 border-r border-slate-200 transition-colors"
              title="Mês anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 py-1 font-semibold text-slate-800 text-xs">
              {rotuloCompetenciaMensal(competencia)}
            </span>
            <button
              type="button"
              onClick={() => navegarMes(1)}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-50 border-l border-slate-200 transition-colors"
              title="Próximo mês"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCompetencia(competenciaMensalAtual())}
            className="h-7 text-[11px] px-2"
          >
            Mês Atual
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

          {/* Aba 2: Pedido do Mês (Admin/Financeiro/Compras) */}
          {ehAdminOuFinanceiro && (
            <button
              type="button"
              onClick={() => setAbaAtiva('pedido_mes')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                abaAtiva === 'pedido_mes'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Pedido do Mês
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
              {LOJAS_LIMPEZA.map((codigo) => (
                <option key={codigo} value={codigo}>
                  {codigo}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Conteúdo da Aba Ativa */}
      {abaAtiva === 'meu_pedido' && (
        <AbaMeuPedido
          catalogo={
            catalogo.filter((c) => {
              if (c.ativo === false) return false
              if (!Array.isArray(c.lojas_codigos) || c.lojas_codigos.length === 0) return true
              const permitidasNorm = c.lojas_codigos.map((x) => normalizarCodigoLojaLimpeza(x))
              return permitidasNorm.includes(normalizarCodigoLojaLimpeza(lojaAtualInfo.codigo))
            }) as LimpezaCatalogoItem[]
          }
          pedido={pedidoAtual}
          quantidades={quantidades}
          onQuantidadeChange={(catalogoItemId, qtd) =>
            setQuantidades((prev) => {
              const prox = { ...prev }
              if (qtd <= 0) {
                delete prox[catalogoItemId]
              } else {
                prox[catalogoItemId] = qtd
              }
              return prox
            })
          }
          carregando={carregandoPedidoAtual || carregandoCatalogo}
          lojaAtual={lojaAtualInfo}
          competencia={competencia}
          onRecarregar={() => {
            recarregarPedidoAtual()
            recarregarCatalogo()
          }}
          onPedidoCriado={(ped) => setPedidoAtual(ped)}
        />
      )}

      {abaAtiva === 'pedido_mes' && ehAdminOuFinanceiro && (
        <AbaPedidoMes
          pedidos={pedidosMes}
          itensPorPedido={itensPorPedidoMes}
          catalogo={catalogo}
          competencia={competencia}
          lojasCadastradas={lojasBanco}
          carregando={carregandoMes || carregandoCatalogo}
          onRecarregar={() => {
            recarregarMes()
            recarregarCatalogo()
          }}
          onAtualizarItensPedido={atualizarItensPedidoLocal}
        />
      )}

      {abaAtiva === 'catalogo' && (
        <AbaCatalogoItens
          itens={catalogo}
          carregando={carregandoCatalogo}
          onRecarregar={() => {
            recarregarCatalogo()
          }}
          auditoria={{
            usuario_id: user?.id || '',
            usuario_nome: (user as any)?.name || (user as any)?.email || 'Usuário',
          }}
        />
      )}

      {abaAtiva === 'historico' && (
        <AbaHistoricoPedidos
          pedidos={pedidosHistorico}
          itensPorPedido={itensHistorico}
          carregando={carregandoHistorico}
          isAdmin={isAdmin}
          onEditar={(p, d) =>
            atualizarPedidoAdminLimpeza(p.id, d.status, d.quantidades).then(() =>
              recarregarHistorico(),
            )
          }
          onExcluir={(p) => excluirPedidoComItensLimpeza(p.id).then(() => recarregarHistorico())}
        />
      )}
    </div>
  )
}

export default LimpezaMensal
