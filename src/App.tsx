import React, { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import Layout from '@/components/Layout'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as SonnerToaster } from '@/components/ui/sonner'
import { toast } from '@/hooks/use-toast'

// Páginas
import Login from '@/pages/Login'
import Index from '@/pages/Index'
import FechamentoForm from '@/pages/FechamentoForm'
import FechamentoDetalhe from '@/pages/FechamentoDetalhe'
import FechamentosLista from '@/pages/FechamentosLista'
import Caixinha from '@/pages/Caixinha'
import Envelopes from '@/pages/Envelopes'
import Ocorrencias from '@/pages/Ocorrencias'
import Metas from '@/pages/Metas'
import Impostos from '@/pages/Impostos'
import Contratos from '@/pages/Contratos'
import Despesas from '@/pages/Despesas'
import CartaoEmpresa from '@/pages/CartaoEmpresa'
import Compras from '@/pages/Compras'
import Perdas from '@/pages/Perdas'
const PixFornecedor = lazy(() => import('@/pages/PixFornecedor'))
const FornecedorBase = lazy(() => import('@/pages/FornecedorBase'))

// Wrappers que resolvem a loja ativa do AuthContext para páginas que recebem lojaId
const PixFornecedorRota: React.FC = () => {
  const { lojaAtiva } = useAuth()
  return <PixFornecedor lojaId={lojaAtiva?.id || ''} />
}
const FornecedorBaseRota: React.FC = () => {
  const { lojaAtiva } = useAuth()
  return <FornecedorBase lojaId={lojaAtiva?.id || ''} />
}

const CarregandoPagina = () => (
  <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">
    Carregando...
  </div>
)
import ComprasSemanais from '@/pages/ComprasSemanais'
import LimpezaMensal from '@/pages/LimpezaMensal'
import Logistica from '@/pages/Logistica'
import Manutencao from '@/pages/Manutencao'
import AuditoriaFechamentoCacau from '@/pages/AuditoriaFechamentoCacau'
import Importacoes from '@/pages/Importacoes'
import DashboardLoja from '@/pages/DashboardLoja'
import DashboardFinanceiro from '@/pages/DashboardFinanceiro'
import DashboardExecutivo from '@/pages/DashboardExecutivo'
import AdminCadastros from '@/pages/AdminCadastros'
import AdminUsuarios from '@/pages/AdminUsuarios'
import AdminAuditoria from '@/pages/AdminAuditoria'
import AdminAparencia from '@/pages/AdminAparencia'
import { AparenciaProvider } from '@/contexts/AparenciaContext'
import { CorCabecalhoProvider } from '@/contexts/CorCabecalhoContext'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import BannerNovaVersao from '@/components/BannerNovaVersao'
import { ModalTrocaSenhaObrigatoria } from '@/components/ModalTrocaSenhaObrigatoria'
import { ColaboradoresLista } from '@/pages/ColaboradoresLista'
import { ColaboradorDetalhe } from '@/pages/ColaboradorDetalhe'
import { FolgasControle } from '@/pages/FolgasControle'
import { FolhasPontoLista } from '@/pages/FolhasPontoLista'
import { FolhaPontoGrade } from '@/pages/FolhaPontoGrade'
import { FeriasPeriodos } from '@/pages/FeriasPeriodos'
import { MapaFerias } from '@/pages/MapaFerias'
import { ImportacaoRH } from '@/pages/ImportacaoRH'
import AdminRH from '@/pages/AdminRH'
import { ModelosDocumentosRH } from '@/pages/ModelosDocumentosRH'
import { RelatorioGestaoColaboradores } from '@/pages/RelatorioGestaoColaboradores'
import { FormularioAdmissao } from '@/pages/FormularioAdmissao'
import { AssinaturaFolhaPontoPublica } from '@/pages/AssinaturaFolhaPontoPublica'
import { AssinaturaHoleritePublica } from '@/pages/AssinaturaHoleritePublica'
import { AssinaturaPacotePublica } from '@/pages/AssinaturaPacotePublica'
import { HoleritesPage } from '@/pages/Holerites'
import { PoliticaSalarial } from '@/pages/PoliticaSalarial'
import { ResumoContabilidade } from '@/pages/ResumoContabilidade'
import SalariosMensal from '@/pages/SalariosMensal'
import NotFound from '@/pages/NotFound'

import {
  type SubmoduloPermissao,
  type AcoesPermissao,
  ehPerfilLojaOuGerente,
  submoduloDaRota,
} from '@/lib/permissoes'
import { useLocation } from 'react-router-dom'

interface ProtectedRouteProps {
  children: React.ReactNode
  submodulo?: SubmoduloPermissao
  acao?: keyof AcoesPermissao
  requireAdmin?: boolean
  requireFinanceiro?: boolean
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  submodulo,
  acao = 'visualizar',
  requireAdmin = false,
  requireFinanceiro = false,
}) => {
  const {
    user,
    perfil,
    isLoading,
    isAdmin,
    canConciliate,
    can,
    loadUserData,
    lojaAtiva,
    ehSessaoCozinha,
  } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-amber-500 font-sans text-sm">
        Carregando Sistema Grupo MeC...
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  // Perfil Cozinha (pseudo-loja COZ — Doceria e Cafeteria): o usuário preenche
  // APENAS o Mercado Semanal. Não tem tela Início (não possui faturamento da
  // loja) nem Caixinha — o redirect na raiz leva direto ao Mercado Semanal e a
  // Caixinha é bloqueada mesmo por URL direta, independentemente da matriz.
  // A detecção usa SOMENTE o PERFIL do usuário (com o perfil efetivo dos vínculos
  // em usuarios_lojas) — nunca user.loja_codigo (congelado no loadUserData e
  // semeado pela loja salva no localStorage, que persiste entre logins no mesmo
  // navegador) nem a lojaAtiva do seletor global: um Financeiro com 'COZ' no
  // localStorage de um teste anterior não pode cair neste guard.
  const ehPerfilCozinhaSessao =
    (perfil || user?.perfil || '').trim().toLowerCase() === 'cozinha' || ehSessaoCozinha
  if (!isAdmin && ehPerfilCozinhaSessao) {
    if (location.pathname === '/' || location.pathname === '') {
      return <Navigate to="/mercado-semanal" replace />
    }
    if (location.pathname === '/caixinha') {
      toast({
        title: 'Acesso Restrito',
        description: 'O módulo Caixinha não está disponível para o perfil Cozinha.',
        variant: 'destructive',
      })
      return <Navigate to="/mercado-semanal" replace />
    }
  }

  // Isolamento estrito por rota para usuários de loja e gerentes:
  // FONTE ÚNICA — a matriz viva de permissões (parametros_rh + perfil_permissoes)
  // decide a entrada da rota via can(submoduloDaRota(pathname), 'visualizar').
  // Não existe mais lista estática paralela de rotas permitidas: o que o menu
  // gata por can(modulo,'visualizar') é exatamente o que a rota exige, então o
  // caso "item visível no menu mas Acesso Restrito na rota" não ocorre. Botões
  // internos (ex.: 'Iniciar Fechamento') continuam exigindo 'criar'/'editar'.
  if (!isAdmin && ehPerfilLojaOuGerente(perfil || user?.perfil)) {
    const submoduloRota = submoduloDaRota(location.pathname)
    if (submoduloRota && !can(submoduloRota, 'visualizar')) {
      toast({
        title: 'Acesso Restrito',
        description: 'Você não tem permissão para acessar este módulo.',
        variant: 'destructive',
      })
      return <Navigate to="/" replace />
    }

    // Regra específica da rota /perdas para usuários de loja/gerente:
    // Apenas lojas L06 e L11 têm permissão. Demais lojas são bloqueadas mesmo se tentarem acessar diretamente pela URL.
    if (location.pathname === '/perdas') {
      const codigoLojaUsuario = (user?.loja_codigo || '').trim().toUpperCase().replace(/\D/g, '')
      const codigoNorm = codigoLojaUsuario ? `L${codigoLojaUsuario.padStart(2, '0')}` : ''
      const lojasPermitidasPerdas = ['L06', 'L11']
      if (!lojasPermitidasPerdas.includes(codigoNorm)) {
        toast({
          title: 'Acesso Restrito',
          description: 'O módulo Perdas está disponível apenas para as lojas L06 e L11.',
          variant: 'destructive',
        })
        return <Navigate to="/" replace />
      }
    }

    // Regra específica da rota /mercado-semanal para usuários de loja/gerente:
    // Apenas lojas L01, L06 e L11 têm permissão. L02 e demais são bloqueadas mesmo se tentarem acessar diretamente pela URL.
    // Exceção: a pseudo-loja COZ (perfil Cozinha), que preenche o pedido semanal —
    // o código 'COZ' não é numérico e antes caía no bloqueio genérico.
    if (location.pathname === '/mercado-semanal') {
      const codigoLojaUsuario = (user?.loja_codigo || '').trim().toUpperCase()
      const codigoNormNumerico = codigoLojaUsuario.replace(/\D/g, '')
      const codigoNorm = codigoNormNumerico ? `L${codigoNormNumerico.padStart(2, '0')}` : ''
      const lojasPermitidas = ['L01', 'L06', 'L11']
      const ehCozinha = ehPerfilCozinhaSessao
      if (!lojasPermitidas.includes(codigoNorm) && !ehCozinha) {
        toast({
          title: 'Acesso Restrito',
          description:
            'O módulo Mercado Semanal está disponível apenas para as lojas L01, L06, L11 e COZ.',
          variant: 'destructive',
        })
        return <Navigate to="/" replace />
      }
    }
  }

  // Regra específica das rotas /pix-fornecedor e /fornecedores-base:
  // vale para TODOS os perfis (inclusive Admin/Financeiro) e segue a LOJA ATIVA
  // do seletor global (lojaAtiva.modulo_fornecedor — L06 e L11), nunca
  // user.loja_codigo, que fica congelado no loadUserData e não acompanha o
  // seletor global. Loja sem o módulo é bloqueada mesmo via URL direta.
  if (['/pix-fornecedor', '/fornecedores-base'].includes(location.pathname)) {
    if (lojaAtiva?.modulo_fornecedor !== true) {
      toast({
        title: 'Acesso Restrito',
        description:
          'Os módulos Pix Fornecedor e Fornecedor estão disponíveis apenas para as lojas L06 e L11.',
        variant: 'destructive',
      })
      return <Navigate to="/" replace />
    }
  }

  if (requireAdmin && !isAdmin) {
    toast({
      title: 'Acesso Restrito',
      description: 'Você não tem permissão para acessar este módulo.',
      variant: 'destructive',
    })
    return <Navigate to="/" replace />
  }

  if (requireFinanceiro && !isAdmin && !canConciliate) {
    toast({
      title: 'Acesso Restrito',
      description: 'Você não tem permissão para acessar este módulo.',
      variant: 'destructive',
    })
    return <Navigate to="/" replace />
  }

  if (submodulo && !isAdmin && !can(submodulo, acao)) {
    toast({
      title: 'Acesso Restrito',
      description: 'Você não tem permissão para acessar este módulo.',
      variant: 'destructive',
    })
    return <Navigate to="/" replace />
  }

  const precisaTrocarSenha = Boolean(user?.trocar_senha_proximo_login)

  return (
    <>
      {precisaTrocarSenha && (
        <ModalTrocaSenhaObrigatoria
          open={true}
          userId={user.id}
          userEmail={user.email}
          onSenhaAlterada={() => {
            loadUserData()
          }}
        />
      )}
      <Layout>{children}</Layout>
    </>
  )
}

export function App() {
  // O AuthProvider PRECISA estar dentro do BrowserRouter: o AuthContext usa
  // useLocation() (gatilho de recarga da matriz de permissões a cada troca de
  // rota) e hooks de rota fora do Router lançam erro fatal — tela branca na raiz.
  return (
    <BrowserRouter>
      <AuthProvider>
        <AparenciaProvider>
          <CorCabecalhoProvider>
            {/* Banner no nível raiz da aplicação para cobrir rotas públicas e autenticadas */}
            <BannerNovaVersao className="fixed top-0 left-0 right-0 z-50" />
            <ErrorBoundary>
              <Routes>
                {/* Rotas Públicas (Sem login / Sem ProtectedRoute) */}
                <Route path="/login" element={<Login />} />
                <Route path="/admissao" element={<FormularioAdmissao />} />
                <Route path="/admissao/:token" element={<FormularioAdmissao />} />
                <Route path="/assinar-ponto/:token" element={<AssinaturaFolhaPontoPublica />} />
                <Route path="/assinar/:token" element={<AssinaturaFolhaPontoPublica />} />
                <Route path="/assinar-holerite/:token" element={<AssinaturaHoleritePublica />} />
                <Route path="/assinar-pacote/:token" element={<AssinaturaPacotePublica />} />

                {/* Rotas Autenticadas */}
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <Index />
                    </ProtectedRoute>
                  }
                />

                {/* Operação */}
                <Route
                  path="/fechamento/novo"
                  element={
                    <ProtectedRoute submodulo="fechamentos" acao="criar">
                      <FechamentoForm />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/fechamento/editar/:id"
                  element={
                    <ProtectedRoute submodulo="fechamentos" acao="editar">
                      <FechamentoForm />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/fechamento/:id"
                  element={
                    <ProtectedRoute submodulo="fechamentos" acao="visualizar">
                      <FechamentoDetalhe />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/fechamentos"
                  element={
                    <ProtectedRoute submodulo="historico_fechamentos" acao="visualizar">
                      <FechamentosLista />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/fechamento-auditoria"
                  element={
                    <ProtectedRoute requireFinanceiro>
                      <AuditoriaFechamentoCacau />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/caixinha"
                  element={
                    <ProtectedRoute submodulo="caixinha" acao="visualizar">
                      <Caixinha />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/envelopes"
                  element={
                    <ProtectedRoute submodulo="envelopes" acao="visualizar">
                      <Envelopes />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/ocorrencias"
                  element={
                    <ProtectedRoute submodulo="ocorrencias" acao="visualizar">
                      <Ocorrencias />
                    </ProtectedRoute>
                  }
                />

                {/* Gestão */}
                <Route
                  path="/metas"
                  element={
                    <ProtectedRoute submodulo="metas" acao="visualizar">
                      <Metas />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/impostos"
                  element={
                    <ProtectedRoute submodulo="impostos" acao="visualizar">
                      <Impostos />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/contratos"
                  element={
                    <ProtectedRoute submodulo="contratos_locacao" acao="visualizar">
                      <Contratos />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/despesas"
                  element={
                    <ProtectedRoute submodulo="despesas" acao="visualizar">
                      <Despesas />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/salarios"
                  element={
                    <ProtectedRoute submodulo="salarios_mensal" acao="visualizar">
                      <SalariosMensal />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/cartao-empresa"
                  element={
                    <ProtectedRoute submodulo="cartao_empresa" acao="visualizar">
                      <CartaoEmpresa />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/compras"
                  element={
                    <ProtectedRoute submodulo="compras" acao="visualizar">
                      <Compras />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/mercado-semanal"
                  element={
                    <ProtectedRoute submodulo="mercado_semanal" acao="visualizar">
                      <ComprasSemanais />
                    </ProtectedRoute>
                  }
                />
                {/* Redirecionamento: rota antiga /compras-semanais → /mercado-semanal */}
                <Route
                  path="/compras-semanais"
                  element={<Navigate to="/mercado-semanal" replace />}
                />
                {/* Limpeza e Descartável Mensal — pedido mensal com fornecedor, vale para as 11 lojas */}
                <Route
                  path="/limpeza-mensal"
                  element={
                    <ProtectedRoute submodulo="limpeza_mensal" acao="visualizar">
                      <LimpezaMensal />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/perdas"
                  element={
                    <ProtectedRoute submodulo="perdas" acao="visualizar">
                      <Perdas />
                    </ProtectedRoute>
                  }
                />
                {/* Pix Fornecedor e Fornecedor — módulos restritos às lojas L06 e L11 */}
                <Route
                  path="/pix-fornecedor"
                  element={
                    <ProtectedRoute submodulo="pix_fornecedor" acao="visualizar">
                      <Suspense fallback={<CarregandoPagina />}>
                        <PixFornecedorRota />
                      </Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/fornecedores-base"
                  element={
                    <ProtectedRoute submodulo="fornecedor_base" acao="visualizar">
                      <Suspense fallback={<CarregandoPagina />}>
                        <FornecedorBaseRota />
                      </Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/logistica"
                  element={
                    <ProtectedRoute submodulo="logistica" acao="visualizar">
                      <Logistica />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/manutencao"
                  element={
                    <ProtectedRoute submodulo="manutencao" acao="visualizar">
                      <Manutencao />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/importacoes"
                  element={
                    <ProtectedRoute submodulo="importacoes" acao="visualizar">
                      <Importacoes />
                    </ProtectedRoute>
                  }
                />
                {/* /fornecedor → módulo Fornecedor (o guard de lojaAtiva.modulo_fornecedor
                    em /fornecedores-base bloqueia e avisa quando a loja ativa não tem o módulo) */}
                <Route path="/fornecedor" element={<Navigate to="/fornecedores-base" replace />} />
                {/* Redirecionamentos para rotas descontinuadas substituídas pela Auditoria */}
                <Route
                  path="/conciliacao/diaria"
                  element={<Navigate to="/fechamento-auditoria" replace />}
                />
                <Route
                  path="/conciliacao-pdv"
                  element={<Navigate to="/fechamento-auditoria" replace />}
                />
                <Route
                  path="/recebiveis"
                  element={<Navigate to="/fechamento-auditoria" replace />}
                />

                {/* Recursos Humanos (RH) — Módulo Aditivo */}
                <Route
                  path="/rh/colaboradores"
                  element={
                    <ProtectedRoute submodulo="colaboradores" acao="visualizar">
                      <ColaboradoresLista />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/rh/colaboradores/:id"
                  element={
                    <ProtectedRoute submodulo="colaboradores" acao="visualizar">
                      <ColaboradorDetalhe />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/rh/folgas"
                  element={
                    <ProtectedRoute submodulo="folgas" acao="visualizar">
                      <FolgasControle />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/rh/ferias"
                  element={
                    <ProtectedRoute submodulo="ferias" acao="visualizar">
                      <FeriasPeriodos />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/rh/mapa-ferias"
                  element={
                    <ProtectedRoute submodulo="mapa_ferias" acao="visualizar">
                      <MapaFerias />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/rh/importacao"
                  element={
                    <ProtectedRoute submodulo="colaboradores" acao="criar">
                      <ImportacaoRH />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/modelos-documentos"
                  element={
                    <ProtectedRoute submodulo="documentos" acao="visualizar">
                      <ModelosDocumentosRH />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/relatorios"
                  element={
                    <ProtectedRoute submodulo="relatorio_gestao" acao="visualizar">
                      <RelatorioGestaoColaboradores />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/folhas-ponto"
                  element={
                    <ProtectedRoute submodulo="ponto" acao="visualizar">
                      <FolhasPontoLista />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/rh/folhas-ponto/:id"
                  element={
                    <ProtectedRoute submodulo="ponto" acao="visualizar">
                      <FolhaPontoGrade />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/holerites"
                  element={
                    <ProtectedRoute submodulo="holerites" acao="visualizar">
                      <HoleritesPage />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/politica-salarial"
                  element={
                    <ProtectedRoute submodulo="politica_salarial" acao="visualizar">
                      <PoliticaSalarial />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/resumo-contabilidade"
                  element={
                    <ProtectedRoute submodulo="resumo_contabilidade" acao="visualizar">
                      <ResumoContabilidade />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/rh/administracao"
                  element={
                    <ProtectedRoute submodulo="administracao_rh" acao="visualizar">
                      <AdminRH />
                    </ProtectedRoute>
                  }
                />

                {/* Dashboards */}
                <Route
                  path="/dashboard-loja"
                  element={
                    <ProtectedRoute>
                      <DashboardLoja />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard-financeiro"
                  element={
                    <ProtectedRoute>
                      <DashboardFinanceiro />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/dashboard-executivo"
                  element={
                    <ProtectedRoute>
                      <DashboardExecutivo />
                    </ProtectedRoute>
                  }
                />

                {/* Administração */}
                <Route
                  path="/admin/cadastros"
                  element={
                    <ProtectedRoute submodulo="cadastros_gerais" acao="visualizar">
                      <AdminCadastros />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/usuarios"
                  element={
                    <ProtectedRoute requireAdmin>
                      <AdminUsuarios />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/auditoria"
                  element={
                    <ProtectedRoute requireAdmin>
                      <AdminAuditoria />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/aparencia"
                  element={
                    <ProtectedRoute requireAdmin>
                      <AdminAparencia />
                    </ProtectedRoute>
                  }
                />

                {/* 404 */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </ErrorBoundary>
            <Toaster />
            <SonnerToaster richColors position="top-right" />
          </CorCabecalhoProvider>
        </AparenciaProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
