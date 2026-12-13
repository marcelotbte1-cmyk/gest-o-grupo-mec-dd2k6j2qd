import React, { useState, useEffect, useCallback } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  listNotificacoesSistemaLimite,
  marcarNotificacaoComoLida,
  marcarTodasNotificacoesComoLidas,
} from '@/services/rh'
import { formatarDataBR } from '@/lib/formatters'
import { ehPerfilLojaOuGerente, matrizVemDoBanco } from '@/lib/permissoes'
import {
  Building2,
  Store,
  Receipt,
  Wallet,
  Mail,
  Target,
  ArrowLeftRight,
  UploadCloud,
  CreditCard,
  LayoutDashboard,
  TrendingUp,
  BarChart3,
  Settings,
  Users,
  ShieldCheck,
  Palette,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Bell,
  UserCheck,
  CalendarCheck,
  Palmtree,
  CalendarDays,
  Sliders,
  FileText,
  FileSpreadsheet,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShoppingCart,
  Package,
  SprayCan,
  Wrench,
  Boxes,
  ShoppingBag,
  PackageMinus,
  QrCode,
  NotebookText,
  Banknote,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { getAppVersion } from '@/lib/version'
import { useAtualizacaoForcadaVersao } from '@/hooks/useAtualizacaoForcadaVersao'
import { RefreshCw } from 'lucide-react'
import { SeletorCorCabecalho } from '@/components/SeletorCorCabecalho'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    lojaAtiva,
    lojasAutorizadas,
    setLojaAtiva,
    perfil,
    logout,
    canAccessAllStores,
    podeTrocarEntreVinculos,
    canConfigure,
    hasAccessRH,
    isAdmin,
    canConciliate,
    can,
    ehSessaoCozinha,
  } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { atualizando: atualizandoVersao, atualizarVersaoForcada } = useAtualizacaoForcadaVersao()

  // Notificações do Sistema (com foco em novos pré-cadastros de admissão + vencimentos do dia para Financeiro/Admin)
  const [notificacoes, setNotificacoes] = useState<any[]>([])
  const [carregandoNotif, setCarregandoNotif] = useState(false)
  const [notificacaoVencimentosHoje, setNotificacaoVencimentosHoje] = useState<{
    quantidade: number
    totalValor: number
    texto: string
  } | null>(null)

  const carregarNotificacoes = useCallback(async () => {
    if (!user) return
    try {
      setCarregandoNotif(true)
      const lista = await listNotificacoesSistemaLimite(false, 20).catch(() => [])
      setNotificacoes(lista)

      // Se o usuário tem perfil Financeiro ou Admin, verifica parcelas/despesas que vencem no dia
      if (isAdmin || perfil === 'Financeiro' || can('despesas', 'visualizar')) {
        const hojeIso = new Date().toISOString().slice(0, 10)
        try {
          const parcelasHoje = await pb.collection('despesas_parcelas').getFullList({
            filter: `status = 'Pendente' && data_vencimento = '${hojeIso}'`,
          })
          if (parcelasHoje.length > 0) {
            const total = parcelasHoje.reduce((acc: number, p: any) => acc + (p.valor || 0), 0)
            setNotificacaoVencimentosHoje({
              quantidade: parcelasHoje.length,
              totalValor: total,
              texto: `${parcelasHoje.length} despesa(s)/parcela(s) com vencimento hoje totalizando R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
            })
          } else {
            setNotificacaoVencimentosHoje(null)
          }
        } catch {
          setNotificacaoVencimentosHoje(null)
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar notificações do sistema:', e)
    } finally {
      setCarregandoNotif(false)
    }
  }, [user, isAdmin, perfil, can])

  useEffect(() => {
    carregarNotificacoes()

    // Atualização periódica (mínimo 60s) e realtime para notificações.
    // Pausa quando a aba está em background (document.visibilityState) para não
    // disputar banda com telas pesadas — realtime segue ativo mesmo em background.
    const INTERVALO_POLLING_MS = 60000
    let intervalo: ReturnType<typeof setInterval> | null = setInterval(
      carregarNotificacoes,
      INTERVALO_POLLING_MS,
    )

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        carregarNotificacoes()
        if (!intervalo) {
          intervalo = setInterval(carregarNotificacoes, INTERVALO_POLLING_MS)
        }
      } else if (intervalo) {
        clearInterval(intervalo)
        intervalo = null
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    let unsub: (() => void) | undefined
    try {
      pb.collection('notificacoes')
        .subscribe('*', () => {
          if (document.visibilityState === 'visible') {
            carregarNotificacoes()
          }
        })
        .then((u) => {
          unsub = u
        })
        .catch(() => {})
    } catch {
      /* intentionally ignored */
    }

    return () => {
      if (intervalo) clearInterval(intervalo)
      document.removeEventListener('visibilitychange', handleVisibility)
      if (unsub) unsub()
    }
  }, [carregarNotificacoes])

  const naoLidas = notificacoes.filter((n) => !n.lida)
  const contagemNaoLidas = naoLidas.length + (notificacaoVencimentosHoje ? 1 : 0)

  const handleMarcarLida = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    try {
      await marcarNotificacaoComoLida(id)
      setNotificacoes((prev) => prev.map((n) => (n.id === id ? { ...n, lida: true } : n)))
    } catch (err) {
      console.warn('Erro ao marcar notificação como lida:', err)
    }
  }

  const handleMarcarTodasLidas = async () => {
    try {
      await marcarTodasNotificacoesComoLidas()
      setNotificacoes((prev) => prev.map((n) => ({ ...n, lida: true })))
    } catch (err) {
      console.warn('Erro ao marcar todas notificações como lidas:', err)
    }
  }

  const handleAbrirNotificacao = async (n: any) => {
    if (!n.lida) {
      await marcarNotificacaoComoLida(n.id).catch(() => {})
      setNotificacoes((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, lida: true } : item)),
      )
    }
    if (n.link) {
      navigate(n.link)
    }
  }

  const isActive = (path: string) => location.pathname === path

  // Ramo de loja: somente perfis operacionais de loja (ehPerfilLojaOuGerente) ou
  // usuário de 1 loja SEM perfil definido. Perfis de escritório (Compras/Logística,
  // Compras, customizados etc.) seguem exclusivamente a matriz via can(), mesmo com 1 loja.
  const isPerfilLojaOuGerente =
    !isAdmin && (ehPerfilLojaOuGerente(perfil) || (!perfil && lojasAutorizadas.length === 1))

  // Pode trocar de loja no seletor global: multiloja de escritório (canAccessAllStores —
  // grupo inteiro) OU perfil PERSONALIZADO com mais de 1 vínculo ativo
  // (podeTrocarEntreVinculos — troca somente ENTRE AS SUAS lojas autorizadas).
  const podeTrocarLojaGlobal = canAccessAllStores || podeTrocarEntreVinculos

  // Código normalizado da loja ativa (ex.: "L06") — usado nos gates de módulos
  // restritos a lojas específicas (Perdas: apenas L06 e L11).
  const codigoLojaAtivaNorm = (() => {
    const codigo = (lojaAtiva?.codigo || '').trim().toUpperCase().replace(/\D/g, '')
    return codigo ? `L${codigo.padStart(2, '0')}` : ''
  })()
  const lojaPodeVerPerdas = ['L06', 'L11'].includes(codigoLojaAtivaNorm)

  // Módulo Fornecedor / Pix Fornecedor só existe na loja que tem modulo_fornecedor=true
  // (L06 e L11). O gate é pela LOJA ATIVA do seletor global (lojaAtiva), nunca pelo
  // perfil — vale também para Admin/Financeiro com a L01 ativa.
  const lojaPodeVerFornecedor = lojaAtiva?.modulo_fornecedor === true

  // Perfil Cozinha (pseudo-loja COZ — Doceria e Cafeteria): não tem tela Início
  // (a loja não possui faturamento) nem Caixinha. Alimenta apenas o Mercado
  // Semanal. O mesmo teste do guard de rotas em App.tsx — perfil 'Cozinha' ou
  // vínculo ATIVO com a pseudo-loja COZ (ehSessaoCozinha, do AuthContext) — oculta
  // os itens no menu em todas as ramificações. NUNCA pela lojaAtiva do seletor
  // global: a loja salva no localStorage persiste entre logins no mesmo
  // navegador e um Financeiro com 'COZ' de teste anterior não pode perder
  // Caixinha/Início por isso.
  const ehPerfilCozinha =
    (perfil || user?.perfil || '').trim().toLowerCase() === 'cozinha' || ehSessaoCozinha
  const deveOcultarInicioCaixinha = !isAdmin && ehPerfilCozinha

  const deveOcultarItem = (label: string) =>
    deveOcultarInicioCaixinha && ['Início', 'Caixinha'].includes(label)

  const navFinanceiro = isPerfilLojaOuGerente
    ? [
        {
          label: 'Início',
          path: '/',
          icon: Store,
          visible: !deveOcultarItem('Início'),
        },
        {
          label: 'Fechamento Diário',
          path: '/fechamento/novo',
          icon: Receipt,
          visible: can('fechamentos', 'visualizar'),
        },
        {
          label: 'Histórico de Fechamentos',
          path: '/fechamentos',
          icon: Receipt,
          visible: can('historico_fechamentos', 'visualizar'),
        },
        {
          label: 'Caixinha',
          path: '/caixinha',
          icon: Wallet,
          visible: can('caixinha', 'visualizar') && !deveOcultarItem('Caixinha'),
        },
        {
          label: 'Metas',
          path: '/metas',
          icon: Target,
          visible: can('metas', 'visualizar'),
        },
      ].filter((item) => item.visible !== false)
    : [
        { label: 'Início', path: '/', icon: Store, visible: !deveOcultarItem('Início') },
        {
          label: 'Fechamento Diário',
          path: '/fechamento/novo',
          icon: Receipt,
          // Mesma can() da matriz que a rota exige (App.tsx): entrada por
          // 'visualizar', botão "Iniciar Fechamento" dentro decide por 'criar'.
          visible: can('fechamentos', 'visualizar'),
        },
        {
          label: 'Histórico de Fechamentos',
          path: '/fechamentos',
          icon: Receipt,
          visible: can('historico_fechamentos', 'visualizar'),
        },
        {
          label: 'Auditoria Cacau Show',
          path: '/fechamento-auditoria',
          icon: CheckCircle2,
          visible: canConciliate || isAdmin,
        },
        {
          label: 'Caixinha',
          path: '/caixinha',
          icon: Wallet,
          // Mesma can() da matriz que a rota exige (App.tsx)
          visible: (can('caixinha', 'visualizar') || isAdmin) && !deveOcultarItem('Caixinha'),
        },
        {
          label: 'Envelopes / Depósitos',
          path: '/envelopes',
          icon: Mail,
          // Mesma can() da matriz que a rota exige (App.tsx)
          visible: can('envelopes', 'visualizar') || isAdmin,
        },
        {
          label: 'Metas',
          path: '/metas',
          icon: Target,
          visible: can('metas', 'visualizar') || isAdmin,
        },
        {
          label: 'Impostos',
          path: '/impostos',
          icon: Building2,
          visible: can('impostos', 'visualizar') || isAdmin,
        },
        {
          label: 'Contratos',
          path: '/contratos',
          icon: FileText,
          visible: can('contratos_locacao', 'visualizar') || isAdmin,
        },
        {
          label: 'Despesas e Fornecedores',
          path: '/despesas',
          icon: Wallet,
          visible: can('despesas', 'visualizar') || isAdmin || perfil === 'Financeiro',
        },
        {
          label: 'Salários',
          path: '/salarios',
          icon: Banknote,
          visible: can('salarios_mensal', 'visualizar') || isAdmin || perfil === 'Financeiro',
        },
        {
          label: 'Pix Fornecedor',
          path: '/pix-fornecedor',
          icon: QrCode,
          // Módulo restrito às lojas L06 e L11 (mesma regra do gate de rota em App.tsx):
          // só aparece quando a LOJA ATIVA tem modulo_fornecedor=true.
          visible:
            (isAdmin || ['Financeiro', 'Auxiliar Financeiro'].includes(perfil || '')) &&
            lojaPodeVerFornecedor,
        },
        {
          label: 'Fornecedor',
          path: '/fornecedores-base',
          icon: NotebookText,
          // Módulo restrito às lojas L06 e L11 (mesma regra do gate de rota em App.tsx):
          // só aparece quando a LOJA ATIVA tem modulo_fornecedor=true.
          visible:
            (isAdmin || ['Financeiro', 'Auxiliar Financeiro'].includes(perfil || '')) &&
            lojaPodeVerFornecedor,
        },
        {
          label: 'Cartão da Empresa',
          path: '/cartao-empresa',
          icon: CreditCard,
          visible:
            !isPerfilLojaOuGerente &&
            (can('cartao_empresa', 'visualizar') || isAdmin || perfil === 'Financeiro'),
        },
        {
          label: 'Importações',
          path: '/importacoes',
          icon: UploadCloud,
          visible: can('importacoes', 'visualizar') || isAdmin,
        },
      ].filter((item) => item.visible !== false)

  // Submódulo Manutenção (e Compras/Logística para admin/financeiro/compras/logística)
  // Mercado Semanal e Limpeza e Descartável Mensal são gated pelos submódulos
  // próprios no REGISTRO_MODULOS (src/lib/permissoes.ts) — as 11 lojas e os
  // perfis de compras mantêm o acesso pelos padrões do registro.
  const navComprasLogisticaMnt = isPerfilLojaOuGerente
    ? [
        {
          label: 'Mercado Semanal',
          path: '/mercado-semanal',
          icon: ShoppingCart,
          // Gate pelo submódulo próprio no registro central; lojas L01/L06/L11
          // mantêm o acesso que tinham via 'compras' (preservação de acesso)
          visible: can('mercado_semanal', 'visualizar'),
        },
        {
          label: 'Limpeza e Descartável Mensal',
          path: '/limpeza-mensal',
          icon: SprayCan,
          visible: can('limpeza_mensal', 'visualizar'),
        },
        {
          label: 'Perdas',
          path: '/perdas',
          icon: PackageMinus,
          // Módulo restrito às lojas L06 e L11 (mesma regra do gate de rota em App.tsx)
          visible: can('perdas', 'visualizar') && lojaPodeVerPerdas,
        },
        {
          label: 'Pix Fornecedor',
          path: '/pix-fornecedor',
          icon: QrCode,
          // Módulo restrito às lojas L06 e L11 (mesma regra do gate de rota em App.tsx):
          // só aparece quando a LOJA ATIVA tem modulo_fornecedor=true.
          visible:
            can('pix_fornecedor', 'visualizar') && lojaPodeVerPerdas && lojaPodeVerFornecedor,
        },
        {
          label: 'Fornecedor',
          path: '/fornecedores-base',
          icon: NotebookText,
          // Módulo restrito às lojas L06 e L11 (mesma regra do gate de rota em App.tsx):
          // só aparece quando a LOJA ATIVA tem modulo_fornecedor=true.
          visible:
            can('fornecedor_base', 'visualizar') && lojaPodeVerPerdas && lojaPodeVerFornecedor,
        },
        {
          label: 'Manutenção',
          path: '/manutencao',
          icon: Wrench,
          visible: can('manutencao', 'visualizar'),
        },
      ].filter((item) => item.visible !== false)
    : [
        {
          label: 'Mercado Semanal',
          path: '/mercado-semanal',
          icon: ShoppingBag,
          visible: can('mercado_semanal', 'visualizar'),
        },
        {
          label: 'Limpeza e Descartável Mensal',
          path: '/limpeza-mensal',
          icon: SprayCan,
          visible: can('limpeza_mensal', 'visualizar'),
        },
        {
          label: 'Perdas',
          path: '/perdas',
          icon: PackageMinus,
          // Módulo restrito às lojas L06 e L11 (mesma regra do gate de rota em App.tsx);
          // perfis de escritório (Admin/Financeiro/Auxiliar) mantêm o acesso.
          // A matriz decide (can('perdas','visualizar')) e a condição de
          // loja/papel fica como restrição adicional — sem isso, perfis
          // personalizados da matriz com perdas=false viam o item.
          visible:
            can('perdas', 'visualizar') &&
            (!isPerfilLojaOuGerente ||
              lojaPodeVerPerdas ||
              isAdmin ||
              ['Financeiro', 'Auxiliar Financeiro'].includes(perfil || '')),
        },
        {
          label: 'Compras',
          path: '/compras',
          icon: ShoppingCart,
          visible: can('compras', 'visualizar') || isAdmin || perfil === 'Financeiro',
        },
        {
          label: 'Logística',
          path: '/logistica',
          icon: Package,
          visible: can('logistica', 'visualizar') || isAdmin || perfil === 'Financeiro',
        },
        {
          label: 'Manutenção',
          path: '/manutencao',
          icon: Wrench,
          visible: can('manutencao', 'visualizar') || isAdmin || perfil === 'Financeiro',
        },
      ].filter((item) => item.visible !== false)

  const navRH = isPerfilLojaOuGerente
    ? [
        {
          label: 'Folha de Ponto',
          path: '/rh/folhas-ponto',
          icon: Clock,
          visible: can('ponto', 'visualizar'),
        },
        {
          label: 'Holerite',
          path: '/rh/holerites',
          icon: FileText,
          visible: can('holerites', 'visualizar'),
        },
      ].filter((item) => item.visible !== false)
    : hasAccessRH
      ? [
          {
            label: 'Colaboradores',
            path: '/rh/colaboradores',
            icon: UserCheck,
            visible:
              can('colaboradores', 'visualizar') || can('contratos', 'visualizar') || isAdmin,
          },
          {
            label: 'Modelos e Documentos',
            path: '/rh/modelos-documentos',
            icon: FileText,
            visible: can('documentos', 'visualizar') || isAdmin,
          },
          {
            label: 'Folhas de Ponto',
            path: '/rh/folhas-ponto',
            icon: Clock,
            visible: can('ponto', 'visualizar') || isAdmin,
          },
          {
            label: 'Holerite',
            path: '/rh/holerites',
            icon: FileText,
            visible: can('holerites', 'visualizar') || isAdmin || perfil === 'RH',
          },
          {
            label: 'Política Salarial',
            path: '/rh/politica-salarial',
            icon: Sliders,
            visible: can('politica_salarial', 'visualizar') || isAdmin,
          },
          {
            label: 'Resumo para Contabilidade',
            path: '/rh/resumo-contabilidade',
            icon: FileSpreadsheet,
            visible: can('resumo_contabilidade', 'visualizar') || isAdmin,
          },
          {
            label: 'Relatório de Gestão',
            path: '/rh/relatorios',
            icon: BarChart3,
            visible: can('relatorio_gestao', 'visualizar') || isAdmin,
          },
          {
            label: 'Controle de Folgas',
            path: '/rh/folgas',
            icon: CalendarCheck,
            visible: can('folgas', 'visualizar') || isAdmin,
          },
          {
            label: 'Férias (Períodos)',
            path: '/rh/ferias',
            icon: Palmtree,
            visible: can('ferias', 'visualizar') || isAdmin,
          },
          {
            label: 'Mapa de Férias',
            path: '/rh/mapa-ferias',
            icon: CalendarDays,
            visible: can('mapa_ferias', 'visualizar') || isAdmin,
          },
          {
            label: 'Administração RH',
            path: '/rh/administracao',
            icon: Sliders,
            visible: can('administracao_rh', 'visualizar') || isAdmin,
          },
        ].filter((item) => item.visible !== false)
      : []

  const navDashboards = isPerfilLojaOuGerente
    ? []
    : [
        { label: 'Dashboard da Loja', path: '/dashboard-loja', icon: LayoutDashboard },
        ...(podeTrocarLojaGlobal
          ? [
              { label: 'Dashboard Financeiro', path: '/dashboard-financeiro', icon: TrendingUp },
              { label: 'Dashboard Executivo', path: '/dashboard-executivo', icon: BarChart3 },
            ]
          : []),
      ]

  const isLoja = perfil === 'Loja'
  const navAdmin =
    !isPerfilLojaOuGerente &&
    !isLoja &&
    (canConfigure || isAdmin || can('cadastros_gerais', 'visualizar'))
      ? [
          {
            label: 'Cadastros e Regras',
            path: '/admin/cadastros',
            icon: Settings,
            visible: can('cadastros_gerais', 'visualizar') || isAdmin,
          },
          {
            label: 'Usuários e Perfis',
            path: '/admin/usuarios',
            icon: Users,
            visible: isAdmin || canConfigure,
          },
          {
            label: 'Aparência',
            path: '/admin/aparencia',
            icon: Palette,
            visible: isAdmin,
          },
          {
            label: 'Trilha de Auditoria',
            path: '/admin/auditoria',
            icon: ShieldCheck,
            visible: isAdmin || canConfigure,
          },
        ].filter((item) => item.visible !== false)
      : []

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <div
      className="min-h-screen flex flex-col md:flex-row font-sans"
      style={{
        backgroundColor: 'var(--theme-page-bg, #f8fafc)',
        color: 'hsl(var(--foreground))',
      }}
    >
      {/* Sidebar Desktop */}
      <aside
        className="hidden md:flex flex-col w-64 border-r shrink-0"
        style={{
          backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
          color: 'var(--theme-sidebar-text, #e2e8f0)',
          borderColor: 'rgba(255, 255, 255, 0.08)',
        }}
      >
        <div
          className="p-3 border-b flex items-center justify-between gap-1.5"
          style={{ borderColor: 'rgba(255, 255, 255, 0.08)' }}
        >
          <Link
            to="/"
            className="flex items-center gap-2 font-bold text-sm hover:opacity-80 transition-opacity truncate"
            style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
            title="Gestão Grupo MeC"
          >
            <Building2
              className="w-5 h-5 shrink-0"
              style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
            />
            <span className="truncate">Gestão Grupo MeC</span>
          </Link>

          <div className="flex items-center gap-1 shrink-0">
            {/* Atalho Topo: Dashboards */}
            {navDashboards.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-7 w-7 rounded transition-colors ${
                      navDashboards.some((item) => isActive(item.path))
                        ? 'bg-white/20 ring-1 ring-white/30'
                        : 'hover:bg-white/10'
                    }`}
                    style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                    title="Dashboards"
                  >
                    <BarChart3 className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-52 border text-slate-200"
                  style={{
                    backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
                    color: 'var(--theme-sidebar-text, #e2e8f0)',
                    borderColor: 'rgba(255, 255, 255, 0.15)',
                  }}
                >
                  <DropdownMenuLabel
                    className="text-xs font-semibold uppercase tracking-wider opacity-70"
                    style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                  >
                    Dashboards
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-white/10" />
                  {navDashboards.map((item) => {
                    const Icon = item.icon
                    const active = isActive(item.path)
                    return (
                      <DropdownMenuItem
                        key={item.path}
                        onClick={() => navigate(item.path)}
                        className={`text-xs cursor-pointer flex items-center gap-2 ${
                          active ? 'bg-white/20 font-semibold' : 'hover:bg-white/10'
                        }`}
                        style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Atalho Topo: Administração */}
            {navAdmin.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-7 w-7 rounded transition-colors ${
                      navAdmin.some((item) => isActive(item.path))
                        ? 'bg-white/20 ring-1 ring-white/30'
                        : 'hover:bg-white/10'
                    }`}
                    style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                    title="Administração"
                  >
                    <Settings className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-52 border text-slate-200"
                  style={{
                    backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
                    color: 'var(--theme-sidebar-text, #e2e8f0)',
                    borderColor: 'rgba(255, 255, 255, 0.15)',
                  }}
                >
                  <DropdownMenuLabel
                    className="text-xs font-semibold uppercase tracking-wider opacity-70"
                    style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                  >
                    Administração
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-white/10" />
                  {navAdmin.map((item) => {
                    const Icon = item.icon
                    const active = isActive(item.path)
                    return (
                      <DropdownMenuItem
                        key={item.path}
                        onClick={() => navigate(item.path)}
                        className={`text-xs cursor-pointer flex items-center gap-2 ${
                          active ? 'bg-white/20 font-semibold' : 'hover:bg-white/10'
                        }`}
                        style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <span
              className="text-[10px] px-1.5 py-0.5 rounded border font-medium"
              style={{
                color: 'var(--theme-sidebar-text, #e2e8f0)',
                borderColor: 'rgba(255, 255, 255, 0.25)',
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
              }}
              title={`Perfil: ${perfil}`}
            >
              {perfil}
            </span>
          </div>
        </div>

        {/* Loja Selector */}
        <div
          className="p-3 border-b"
          style={{
            borderColor: 'rgba(255, 255, 255, 0.08)',
            backgroundColor: 'rgba(0, 0, 0, 0.2)',
          }}
        >
          <div className="text-xs font-medium mb-1 flex items-center justify-between opacity-80">
            <span>Loja Ativa:</span>
            {podeTrocarLojaGlobal && lojasAutorizadas.length > 1 && (
              <span className="text-[10px] font-semibold opacity-90">
                {canAccessAllStores ? 'Multiloja' : 'Minhas lojas'}
              </span>
            )}
            {lojasAutorizadas.length <= 1 && (
              <span className="text-[10px] opacity-75">Loja Fixa</span>
            )}
          </div>
          {podeTrocarLojaGlobal && lojasAutorizadas.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-between text-xs h-8 border"
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.05)',
                    borderColor: 'rgba(255, 255, 255, 0.15)',
                    color: 'var(--theme-sidebar-text, #e2e8f0)',
                  }}
                >
                  <span className="truncate">
                    {lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : 'Selecione a Loja'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 ml-1 opacity-70 shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-60 max-h-72 overflow-y-auto border"
                style={{
                  backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
                  borderColor: 'rgba(255, 255, 255, 0.15)',
                  color: 'var(--theme-sidebar-text, #e2e8f0)',
                }}
              >
                <DropdownMenuLabel className="text-xs opacity-75">Trocar de Loja</DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-white/10" />
                {lojasAutorizadas.map((l) => (
                  <DropdownMenuItem
                    key={l.id}
                    onClick={() => setLojaAtiva(l)}
                    className={`text-xs cursor-pointer ${
                      lojaAtiva?.id === l.id ? 'bg-white/20 font-semibold' : 'hover:bg-white/10'
                    }`}
                    style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                  >
                    <div className="flex flex-col">
                      <span>
                        {l.codigo} - {l.nome}
                      </span>
                      <span className="text-[10px] opacity-70">
                        {l.segmento} ({l.cidade})
                      </span>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div
              className="text-xs font-semibold p-2 rounded border"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                borderColor: 'rgba(255, 255, 255, 0.1)',
                color: 'var(--theme-sidebar-text, #e2e8f0)',
              }}
            >
              {lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : 'Nenhuma loja vinculada'}
            </div>
          )}
        </div>

        {/* Navigation Items */}
        <div className="flex-1 overflow-y-auto py-2 px-3 space-y-4">
          {navFinanceiro.length > 0 && (
            <div>
              <div
                className="px-2 mb-1 text-[11px] font-semibold tracking-wider uppercase opacity-70"
                style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
              >
                Financeiro
              </div>
              <div className="space-y-0.5">
                {navFinanceiro.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors"
                      style={{
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.15)' : 'transparent',
                        borderLeft: active
                          ? '3px solid rgba(255, 255, 255, 0.8)'
                          : '3px solid transparent',
                      }}
                    >
                      <Icon className="w-4 h-4 shrink-0 opacity-90" />
                      <span className={active ? 'font-semibold' : 'opacity-90'}>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          {navComprasLogisticaMnt.length > 0 && (
            <div>
              <div
                className="px-2 mb-1 text-[11px] font-semibold tracking-wider uppercase flex items-center justify-between opacity-70"
                style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
              >
                <span>Compras / Logística / Mnt</span>
              </div>
              <div className="space-y-0.5">
                {navComprasLogisticaMnt.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors"
                      style={{
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.15)' : 'transparent',
                        borderLeft: active
                          ? '3px solid rgba(255, 255, 255, 0.8)'
                          : '3px solid transparent',
                      }}
                    >
                      <Icon className="w-4 h-4 shrink-0 opacity-90" />
                      <span className={active ? 'font-semibold' : 'opacity-90'}>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          {navRH.length > 0 && (
            <div>
              <div
                className="px-2 mb-1 text-[11px] font-semibold tracking-wider uppercase flex items-center justify-between opacity-70"
                style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
              >
                <span>Recursos Humanos (RH)</span>
                <span className="text-[9px] px-1 py-0.2 rounded font-mono border border-white/20">
                  RH
                </span>
              </div>
              <div className="space-y-0.5">
                {navRH.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors"
                      style={{
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.15)' : 'transparent',
                        borderLeft: active
                          ? '3px solid rgba(255, 255, 255, 0.8)'
                          : '3px solid transparent',
                      }}
                    >
                      <Icon className="w-4 h-4 shrink-0 opacity-90" />
                      <span className={active ? 'font-semibold' : 'opacity-90'}>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* User Footer */}
        <div
          className="p-3 border-t flex items-center justify-between"
          style={{
            borderColor: 'rgba(255, 255, 255, 0.08)',
            backgroundColor: 'rgba(0, 0, 0, 0.25)',
          }}
        >
          <div className="flex flex-col truncate pr-2">
            <span
              className="text-xs font-medium truncate"
              style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
            >
              {user?.name || user?.email}
            </span>
            <span className="text-[10px] opacity-70 truncate">{user?.email}</span>
            {!matrizVemDoBanco() && (
              <span
                className="text-[10px] text-amber-400 truncate"
                title="A matriz de permissões mostrada veio do cache local porque o banco esteve inacessível no último carregamento — pode estar defasada."
              >
                Matriz em modo local (pode estar defasada)
              </span>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            className="hover:text-red-400 h-8 w-8 shrink-0 hover:bg-white/10"
            style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
          >
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden text-slate-700"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </Button>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-800 text-sm hidden sm:inline">
                Sistema Integrado Grupo MeC
              </span>
              <span
                className="text-[11px] text-slate-400 font-mono select-none"
                title="Versão do bundle com data/hora do build"
              >
                {getAppVersion()}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={atualizarVersaoForcada}
                disabled={atualizandoVersao}
                className="h-6 px-2 text-[11px] text-slate-500 hover:text-slate-800 hover:bg-slate-100 gap-1"
                title="Limpa caches, busca a versão publicada e recarrega o aplicativo"
              >
                <RefreshCw className={`w-3 h-3 ${atualizandoVersao ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Atualizar versão</span>
              </Button>
              {lojaAtiva && (
                <Badge
                  variant="secondary"
                  className="bg-amber-50 text-amber-800 border-amber-200 text-xs font-normal"
                >
                  {lojaAtiva.codigo} • {lojaAtiva.segmento}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Botão de Paleta de Cores dos Títulos (Admin e RH) */}
            {(isAdmin ||
              perfil === 'RH' ||
              perfil === 'Administrador' ||
              can('administracao_rh', 'visualizar')) && <SeletorCorCabecalho />}

            {/* Sino de Notificações com Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative text-slate-600 hover:text-slate-900 focus-visible:ring-0"
                  title="Notificações do sistema"
                >
                  <Bell className="w-4 h-4" />
                  {contagemNaoLidas > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow">
                      {contagemNaoLidas > 99 ? '99+' : contagemNaoLidas}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-80 sm:w-96 p-0 shadow-lg border-slate-200"
              >
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-amber-600" />
                    <span className="text-xs font-bold text-slate-800">Notificações</span>
                    {contagemNaoLidas > 0 && (
                      <Badge className="bg-red-500 hover:bg-red-600 text-white text-[10px] h-4 px-1.5">
                        {contagemNaoLidas} nova{contagemNaoLidas > 1 ? 's' : ''}
                      </Badge>
                    )}
                  </div>
                  {contagemNaoLidas > 0 && (
                    <button
                      type="button"
                      onClick={handleMarcarTodasLidas}
                      className="text-[11px] text-amber-700 hover:text-amber-800 hover:underline font-medium"
                    >
                      Marcar todas como lidas
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {/* Item especial: Alerta de vencimentos do dia para Financeiro/Admin */}
                  {notificacaoVencimentosHoje && (
                    <div
                      onClick={() => navigate('/despesas')}
                      className="p-3 text-xs cursor-pointer transition-colors flex items-start gap-2.5 bg-amber-50 hover:bg-amber-100/70 border-b border-amber-200"
                    >
                      <span className="mt-0.5 w-2 h-2 rounded-full shrink-0 bg-amber-600 ring-2 ring-amber-300" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className="font-bold text-amber-950 text-xs truncate">
                            Contas a Pagar — Vencimento Hoje (
                            {notificacaoVencimentosHoje.quantidade})
                          </p>
                          <span className="text-[10px] text-amber-800 font-mono font-semibold">
                            Hoje
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-900 mt-0.5">
                          {notificacaoVencimentosHoje.texto}
                        </p>
                        <span className="inline-flex items-center gap-1 text-[10px] text-amber-900 font-bold mt-1">
                          Abrir agenda em /despesas <ExternalLink className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </div>
                  )}

                  {carregandoNotif && notificacoes.length === 0 && !notificacaoVencimentosHoje ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      Carregando notificações...
                    </div>
                  ) : notificacoes.length === 0 && !notificacaoVencimentosHoje ? (
                    <div className="p-6 text-center">
                      <p className="text-xs text-slate-500 font-medium">
                        Nenhuma notificação no momento
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Novos pré-cadastros de admissão e avisos aparecerão aqui.
                      </p>
                    </div>
                  ) : (
                    notificacoes.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => handleAbrirNotificacao(item)}
                        className={`p-3 text-xs cursor-pointer transition-colors flex items-start gap-2.5 ${
                          !item.lida
                            ? 'bg-amber-50/50 hover:bg-amber-100/60'
                            : 'hover:bg-slate-50 opacity-80'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${
                            !item.lida ? 'bg-amber-600 ring-2 ring-amber-200' : 'bg-transparent'
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <p className="font-semibold text-slate-800 text-xs truncate">
                              {item.titulo}
                            </p>
                            <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                              {formatarDataBR(item.created || '')}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                            {item.mensagem || item.descricao}
                          </p>
                          {item.link && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 font-medium mt-1">
                              Acessar detalhes <ExternalLink className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        {!item.lida && (
                          <button
                            type="button"
                            onClick={(e) => handleMarcarLida(e, item.id)}
                            title="Marcar como lida"
                            className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-white shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="p-2 bg-slate-50 border-t border-slate-200 text-center">
                  <Link
                    to="/rh/colaboradores?aba=pendentes"
                    className="text-[11px] text-amber-800 hover:text-amber-900 font-semibold"
                  >
                    Ver Pré-cadastros de Admissão →
                  </Link>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-2 text-xs font-medium text-slate-700"
                >
                  <span className="w-6 h-6 rounded-full bg-amber-700 text-white flex items-center justify-center font-bold text-[10px]">
                    {user?.name?.[0]?.toUpperCase() || 'U'}
                  </span>
                  <span className="hidden sm:inline truncate max-w-[120px]">
                    {user?.name || 'Usuário'}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>
                  <p className="font-medium text-xs text-slate-800 truncate">
                    {user?.name || 'Usuário'}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
                  <Badge className="mt-1 text-[10px] bg-slate-100 text-slate-700 hover:bg-slate-100 font-normal">
                    {perfil}
                  </Badge>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-red-600 cursor-pointer text-xs"
                >
                  <LogOut className="w-3.5 h-3.5 mr-2" />
                  Sair do Sistema
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="md:hidden border-b p-4 space-y-4"
            style={{
              backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
              color: 'var(--theme-sidebar-text, #e2e8f0)',
              borderColor: 'rgba(255, 255, 255, 0.08)',
            }}
          >
            {/* Topo no mobile com Dashboards e Administração */}
            <div
              className="flex items-center justify-between pb-3 border-b"
              style={{ borderColor: 'rgba(255, 255, 255, 0.08)' }}
            >
              <span
                className="font-bold text-sm"
                style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
              >
                Gestão Grupo MeC
              </span>
              <div className="flex items-center gap-1.5">
                {/* Dashboards mobile dropdown */}
                {navDashboards.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className={`h-7 px-2 text-xs flex items-center gap-1 ${
                          navDashboards.some((item) => isActive(item.path))
                            ? 'bg-white/20'
                            : 'hover:bg-white/10'
                        }`}
                        style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>Dashboards</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-48 border text-slate-200"
                      style={{
                        backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        borderColor: 'rgba(255, 255, 255, 0.15)',
                      }}
                    >
                      {navDashboards.map((item) => (
                        <DropdownMenuItem
                          key={item.path}
                          onClick={() => {
                            setMobileMenuOpen(false)
                            navigate(item.path)
                          }}
                          className={`text-xs cursor-pointer ${
                            isActive(item.path) ? 'bg-white/20 font-semibold' : 'hover:bg-white/10'
                          }`}
                          style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                        >
                          {item.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}

                {/* Administração mobile dropdown */}
                {navAdmin.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className={`h-7 px-2 text-xs flex items-center gap-1 ${
                          navAdmin.some((item) => isActive(item.path))
                            ? 'bg-white/20'
                            : 'hover:bg-white/10'
                        }`}
                        style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Admin</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-48 border text-slate-200"
                      style={{
                        backgroundColor: 'var(--theme-sidebar-bg, #0f172a)',
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        borderColor: 'rgba(255, 255, 255, 0.15)',
                      }}
                    >
                      {navAdmin.map((item) => (
                        <DropdownMenuItem
                          key={item.path}
                          onClick={() => {
                            setMobileMenuOpen(false)
                            navigate(item.path)
                          }}
                          className={`text-xs cursor-pointer ${
                            isActive(item.path) ? 'bg-white/20 font-semibold' : 'hover:bg-white/10'
                          }`}
                          style={{ color: 'var(--theme-sidebar-text, #e2e8f0)' }}
                        >
                          {item.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>

            {navFinanceiro.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase opacity-70">Financeiro</p>
                {navFinanceiro.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-2 px-2 py-1.5 text-xs rounded transition-colors"
                      style={{
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.15)' : 'transparent',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            )}

            {navComprasLogisticaMnt.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase opacity-70">
                  Compras / Logística / Mnt
                </p>
                {navComprasLogisticaMnt.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-2 px-2 py-1.5 text-xs rounded transition-colors"
                      style={{
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.15)' : 'transparent',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            )}

            {navRH.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase opacity-70">Recursos Humanos (RH)</p>
                {navRH.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-2 px-2 py-1.5 text-xs rounded transition-colors"
                      style={{
                        color: 'var(--theme-sidebar-text, #e2e8f0)',
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.15)' : 'transparent',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 p-4 md:p-6 overflow-y-auto shadow-[0px_0px_6px_0px_#000000]">
          {children}
        </main>
      </div>
    </div>
  )
}
export default Layout
