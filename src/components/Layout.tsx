import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import {
  Building2,
  Store,
  Receipt,
  Wallet,
  Mail,
  Truck,
  AlertTriangle,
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
  LogOut,
  Menu,
  X,
  ChevronDown,
  Bell,
  UserCheck,
  CalendarCheck,
  Palmtree,
  CalendarDays,
  FileSpreadsheet,
  Sliders,
  FileText,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
    canConfigure,
    hasAccessRH,
    isAdmin,
    can,
  } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isActive = (path: string) => location.pathname === path

  const navOperacao = [
    { label: 'Início', path: '/', icon: Store, visible: true },
    {
      label: 'Fechamento Diário',
      path: '/fechamento/novo',
      icon: Receipt,
      visible: can('fechamentos', 'criar') || can('fechamentos', 'visualizar'),
    },
    {
      label: 'Histórico Fechamentos',
      path: '/fechamentos',
      icon: Receipt,
      visible: can('fechamentos', 'visualizar'),
    },
    {
      label: 'Caixinha',
      path: '/caixinha',
      icon: Wallet,
      visible: can('fechamentos', 'visualizar') || isAdmin,
    },
    {
      label: 'Envelopes / Depósitos',
      path: '/envelopes',
      icon: Mail,
      visible: can('fechamentos', 'visualizar') || isAdmin,
    },
    ...(lojaAtiva?.modulo_fornecedor
      ? [{ label: 'Fornecedor', path: '/fornecedor', icon: Truck, visible: true }]
      : []),
    { label: 'Ocorrências', path: '/ocorrencias', icon: AlertTriangle, visible: true },
  ].filter((item) => item.visible !== false)

  const navGestao = [
    { label: 'Metas', path: '/metas', icon: Target },
    { label: 'Conciliação PDV', path: '/conciliacao-pdv', icon: ArrowLeftRight },
    { label: 'Importações PDV', path: '/importacoes', icon: UploadCloud },
    { label: 'Recebíveis', path: '/recebiveis', icon: CreditCard },
  ]

  const navRH = hasAccessRH
    ? [
        {
          label: 'Colaboradores',
          path: '/rh/colaboradores',
          icon: UserCheck,
          visible: can('colaboradores', 'visualizar') || can('contratos', 'visualizar'),
        },
        {
          label: 'Modelos e Documentos',
          path: '/rh/modelos-documentos',
          icon: FileText,
          visible: can('documentos', 'visualizar'),
        },
        {
          label: 'Relatório de Gestão',
          path: '/rh/relatorios',
          icon: BarChart3,
          visible: can('colaboradores', 'visualizar') || can('contratos', 'visualizar'),
        },
        {
          label: 'Controle de Folgas',
          path: '/rh/folgas',
          icon: CalendarCheck,
          visible: can('folgas', 'visualizar'),
        },
        {
          label: 'Férias (Períodos)',
          path: '/rh/ferias',
          icon: Palmtree,
          visible: can('ferias', 'visualizar'),
        },
        {
          label: 'Mapa de Férias',
          path: '/rh/mapa-ferias',
          icon: CalendarDays,
          visible: can('ferias', 'visualizar'),
        },
        {
          label: 'Importação de Planilha RH',
          path: '/rh/importacao',
          icon: FileSpreadsheet,
          visible: can('colaboradores', 'criar') || isAdmin,
        },
        {
          label: 'Administração RH',
          path: '/rh/administracao',
          icon: Sliders,
          visible: isAdmin || canConfigure,
        },
      ].filter((item) => item.visible !== false)
    : []

  const navDashboards = [
    { label: 'Dashboard da Loja', path: '/dashboard-loja', icon: LayoutDashboard },
    ...(canAccessAllStores
      ? [
          { label: 'Dashboard Financeiro', path: '/dashboard-financeiro', icon: TrendingUp },
          { label: 'Dashboard Executivo', path: '/dashboard-executivo', icon: BarChart3 },
        ]
      : []),
  ]

  const navAdmin =
    canConfigure || isAdmin || can('cadastros_gerais', 'visualizar')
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
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-900 font-sans">
      {/* Sidebar Desktop */}
      <aside className="hidden md:flex flex-col w-64 bg-slate-900 text-slate-200 border-r border-slate-800 shrink-0">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-lg text-amber-500">
            <Building2 className="w-6 h-6 text-amber-500" />
            <span>Grupo MeC</span>
          </Link>
          <Badge
            variant="outline"
            className="text-xs text-amber-400 border-amber-600 bg-amber-950/40"
          >
            {perfil}
          </Badge>
        </div>

        {/* Loja Selector */}
        <div className="p-3 border-b border-slate-800 bg-slate-950/60">
          <div className="text-xs font-medium text-slate-400 mb-1 flex items-center justify-between">
            <span>Loja Ativa:</span>
            {canAccessAllStores && <span className="text-[10px] text-amber-400">Multiloja</span>}
          </div>
          {canAccessAllStores && lojasAutorizadas.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-between bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-white text-xs h-8"
                >
                  <span className="truncate">
                    {lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : 'Selecione a Loja'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 ml-1 opacity-70 shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-60 max-h-72 overflow-y-auto bg-slate-900 border-slate-800 text-slate-200">
                <DropdownMenuLabel className="text-xs text-slate-400">
                  Trocar de Loja
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-slate-800" />
                {lojasAutorizadas.map((l) => (
                  <DropdownMenuItem
                    key={l.id}
                    onClick={() => setLojaAtiva(l)}
                    className={`text-xs cursor-pointer ${lojaAtiva?.id === l.id ? 'bg-amber-600/30 text-amber-300 font-semibold' : 'hover:bg-slate-800'}`}
                  >
                    <div className="flex flex-col">
                      <span>
                        {l.codigo} - {l.nome}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {l.segmento} ({l.cidade})
                      </span>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div className="text-xs font-semibold text-slate-100 bg-slate-900/80 p-2 rounded border border-slate-800">
              {lojaAtiva ? `${lojaAtiva.codigo} - ${lojaAtiva.nome}` : 'Nenhuma loja vinculada'}
            </div>
          )}
        </div>

        {/* Navigation Items */}
        <div className="flex-1 overflow-y-auto py-2 px-3 space-y-4">
          <div>
            <div className="px-2 mb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Operação
            </div>
            <div className="space-y-0.5">
              {navOperacao.map((item) => {
                const Icon = item.icon
                const active = isActive(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-amber-600/20 text-amber-400 border-l-2 border-amber-500'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </div>

          <div>
            <div className="px-2 mb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Gestão
            </div>
            <div className="space-y-0.5">
              {navGestao.map((item) => {
                const Icon = item.icon
                const active = isActive(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-amber-600/20 text-amber-400 border-l-2 border-amber-500'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </div>

          {navRH.length > 0 && (
            <div>
              <div className="px-2 mb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase flex items-center justify-between">
                <span>Recursos Humanos (RH)</span>
                <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1 py-0.2 rounded font-mono">
                  Novo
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
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        active
                          ? 'bg-amber-600/20 text-amber-400 border-l-2 border-amber-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          <div>
            <div className="px-2 mb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Dashboards
            </div>
            <div className="space-y-0.5">
              {navDashboards.map((item) => {
                const Icon = item.icon
                const active = isActive(item.path)
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-amber-600/20 text-amber-400 border-l-2 border-amber-500'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>
          </div>

          {navAdmin.length > 0 && (
            <div>
              <div className="px-2 mb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Administração
              </div>
              <div className="space-y-0.5">
                {navAdmin.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.path)
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        active
                          ? 'bg-amber-600/20 text-amber-400 border-l-2 border-amber-500'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex flex-col truncate pr-2">
            <span className="text-xs font-medium text-slate-200 truncate">
              {user?.name || user?.email}
            </span>
            <span className="text-[10px] text-slate-400 truncate">{user?.email}</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            className="text-slate-400 hover:text-red-400 h-8 w-8 shrink-0"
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
            <Link to="/ocorrencias">
              <Button
                variant="ghost"
                size="icon"
                className="relative text-slate-600 hover:text-slate-900"
              >
                <Bell className="w-4 h-4" />
              </Button>
            </Link>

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
          <div className="md:hidden bg-slate-900 text-slate-200 border-b border-slate-800 p-4 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate-400">Operação</p>
              {navOperacao.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-2 py-1.5 text-xs text-slate-300 hover:text-white rounded"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate-400">Gestão</p>
              {navGestao.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-2 py-1.5 text-xs text-slate-300 hover:text-white rounded"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            {navRH.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase text-slate-400">
                  Recursos Humanos (RH)
                </p>
                {navRH.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-2 py-1.5 text-xs text-slate-300 hover:text-white rounded"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase text-slate-400">Dashboards</p>
              {navDashboards.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-2 py-1.5 text-xs text-slate-300 hover:text-white rounded"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            {navAdmin.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase text-slate-400">Administração</p>
                {navAdmin.map((item) => (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-2 py-1.5 text-xs text-slate-300 hover:text-white rounded"
                  >
                    {item.label}
                  </Link>
                ))}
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
