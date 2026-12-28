import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import type { Loja, PerfilUsuario, UsuarioLoja } from '@/types'
import type { PerfilInfo } from '@/lib/permissoes'
import {
  type SubmoduloPermissao,
  type AcoesPermissao,
  type MatrizPermissoes,
  PERMISSOES_PADRAO,
  getMatrizPermissoes,
  getPerfisCustomizados,
  salvarMatrizPermissoes,
  verificarPermissaoSync,
  ehPerfilLojaOuGerente,
  getPerfisCustomizadosCache,
} from '@/lib/permissoes'

/** true quando o nome do perfil corresponde a um perfil PERSONALIZADO (perfis_customizados). */
const ehNomePerfilPersonalizado = (
  nomePerfil: string | null | undefined,
  customizados: PerfilInfo[],
): boolean => {
  const alvo = (nomePerfil || '').trim().toLowerCase()
  if (!alvo) return false
  return customizados.some(
    (c) =>
      (c.key || '').trim().toLowerCase() === alvo || (c.nome || '').trim().toLowerCase() === alvo,
  )
}

interface AuthContextType {
  user: any | null
  lojasAutorizadas: Loja[]
  lojaAtiva: Loja | null
  perfil: PerfilUsuario
  setLojaAtiva: (loja: Loja) => void
  isLoading: boolean
  login: (email: string, pass: string) => Promise<void>
  logout: () => void
  canAccessAllStores: boolean
  /** Perfil PERSONALIZADO com mais de 1 vínculo ativo: pode trocar de loja ENTRE AS SUAS
   *  lojas autorizadas (lojasAutorizadas), sem enxergar o grupo inteiro (canAccessAllStores). */
  podeTrocarEntreVinculos: boolean
  canApprove: boolean
  canConciliate: boolean
  canConfigure: boolean
  canCorrect: boolean
  isAdmin: boolean
  // Módulo RH
  hasAccessRH: boolean
  canViewSensibleRHData: boolean
  setRhOverride?: (hasAccess: boolean) => void
  // Permissões Granulares
  matrizPermissoes: MatrizPermissoes
  can: (submodulo: SubmoduloPermissao, acao: keyof AcoesPermissao) => boolean
  atualizarMatrizPermissoes: (novaMatriz: MatrizPermissoes) => Promise<void>
  carregarPermissoes: () => Promise<void>
  loadUserData: () => Promise<void>
  // Sessão Cozinha: vínculo ATIVO com a pseudo-loja COZ (não confundir com
  // user.loja_codigo ou lojaAtiva, que seguem o seletor global).
  ehSessaoCozinha: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<any | null>(pb.authStore.model)
  const [lojasAutorizadas, setLojasAutorizadas] = useState<Loja[]>([])
  const [lojaAtiva, setLojaAtivaState] = useState<Loja | null>(null)
  const [perfil, setPerfil] = useState<PerfilUsuario>('Funcionário')
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [matrizPermissoes, setMatrizPermissoes] = useState<MatrizPermissoes>(PERMISSOES_PADRAO)

  // Último loja_codigo calculado em loadUserData (sempre um vínculo real de
  // usuarios_lojas — nunca a loja do localStorage). O seletor global de loja
  // (setLojaAtiva) sincroniza a partir dele: quando o usuário troca de loja no
  // seletor, user.loja_codigo passa a refletir a loja ativa da sessão (mantém
  // os gates que leem user.loja_codigo coerentes com o seletor); quando ele
  // volta para a loja do vínculo principal, restaura o valor original.
  const userLojaCodigoSessaoRef = useRef<string>('')

  // Sessão Cozinha: o usuário logado tem vínculo ATIVO em usuarios_lojas com a
  // pseudo-loja COZ (Doceria e Cafeteria). Fonte de verdade do guard — o perfil
  // no cadastro do Cozinha é 'Loja' (vínculo da pseudo-loja define o papel), e o
  // loja_codigo congelado / lojaAtiva do seletor global NUNCA devem alimentar
  // esta flag (um Financeiro com 'COZ' salvo no localStorage de um teste
  // anterior não pode cair no guard).
  const [ehSessaoCozinha, setEhSessaoCozinha] = useState<boolean>(false)

  const carregarPermissoes = async () => {
    try {
      const matriz = await getMatrizPermissoes()
      setMatrizPermissoes(matriz)
    } catch (err) {
      console.warn('Erro ao carregar permissões granulares:', err)
    }
  }

  const atualizarMatrizPermissoes = async (novaMatriz: MatrizPermissoes) => {
    await salvarMatrizPermissoes(novaMatriz)
    setMatrizPermissoes(novaMatriz)
  }

  const loadUserData = async () => {
    if (!pb.authStore.isValid || !pb.authStore.model) {
      setUser(null)
      setLojasAutorizadas([])
      setLojaAtivaState(null)
      setPerfil('Funcionário')
      setEhSessaoCozinha(false)
      userLojaCodigoSessaoRef.current = ''
      setIsLoading(false)
      return
    }

    try {
      setIsLoading(true)
      const currentUser = pb.authStore.model
      setUser(currentUser)

      // Cache de perfis customizados e matriz precisam estar carregados ANTES de
      // definir o perfil e liberar a UI: ehPerfilLojaOuGerente/normalizarPerfil dependem
      // do cache para não tratar perfis de escritório (ex.: 'Compras/MNT') como de loja.
      const perfisCustomizados = await getPerfisCustomizados().catch(() => [] as PerfilInfo[])
      await carregarPermissoes()

      // Buscar vínculos em usuarios_lojas
      const userLojas = await pb.collection('usuarios_lojas').getFullList<UsuarioLoja>({
        filter: `usuario_id = '${currentUser.id}' && ativo = true`,
        expand: 'loja_id,loja_id.empresa_id',
      })

      // Perfil pode vir direto de currentUser.perfil ou do primeiro vínculo usuarios_lojas
      let userPerfil = (currentUser.perfil as PerfilUsuario) || ''
      if (!userPerfil && userLojas.length > 0) {
        userPerfil = userLojas[0].perfil
      }
      // Gerente real cadastrado com users.perfil 'Funcionário' (texto livre em
      // /admin/usuarios): o vínculo ATIVO de gerência em usuarios_lojas define o
      // papel efetivo — a migração 0290 já autoriza o servidor por vínculo. Sem
      // esta promoção o front trataria o gerente como funcionário e esconderia
      // o menu, a rota, a lista e os botões do histórico de folhas de ponto.
      // Funcionário comum (vínculo não gerencial ou sem vínculo) continua com
      // perfil 'Funcionário' — somente as próprias folhas, em modo leitura.
      if (['funcionário', 'funcionario'].includes((userPerfil || '').trim().toLowerCase())) {
        const vinculoGerencial = userLojas.find((ul) =>
          (ul.perfil || '').trim().toLowerCase().includes('gerente'),
        )
        if (vinculoGerencial) {
          userPerfil = 'Gerente de Loja'
        }
      }
      if (!userPerfil) {
        userPerfil =
          currentUser.email === 'marcelotbte1@gmail.com' ? 'Administrador' : 'Gerente de Loja'
      }
      setPerfil(userPerfil)

      // Sessão Cozinha = perfil 'Cozinha' OU vínculo ATIVO com a pseudo-loja COZ
      // (código 'COZ') em um perfil OPERACIONAL de loja (ehPerfilLojaOuGerente —
      // Loja/Gerente/Funcionário, o caso real do usuário Cozinha, cujo cadastro
      // tem perfil 'Loja'). Perfis de escritório (Financeiro, Auxiliar financeiro,
      // Administrador e similares) NUNCA caem no guard pelo vínculo nem pela loja:
      // o guard é só para a sessão restrita do Cozinha.
      const codigoVinculoCozinha = (ul: UsuarioLoja) => {
        const codigo = ((ul.expand?.loja_id as Loja | undefined)?.codigo || '').trim().toUpperCase()
        return codigo === 'COZ'
      }
      const perfilNome = (userPerfil || '').trim().toLowerCase()
      setEhSessaoCozinha(
        perfilNome === 'cozinha' ||
          (ehPerfilLojaOuGerente(userPerfil) && userLojas.some(codigoVinculoCozinha)),
      )

      // PERFIL PERSONALIZADO (ex.: 'Canais' da matriz): NÃO é exceção de escritório.
      // Enxerga SOMENTE as lojas dos vínculos ativos em usuarios_lojas — a exceção
      // "escritório vê o grupo inteiro" vale apenas para perfis de escritório PADRÃO
      // (Administrador, Financeiro, Auxiliar financeiro e fixos como Compras/MNT).
      const ehPersonalizado = ehNomePerfilPersonalizado(userPerfil, perfisCustomizados)

      let lojas: Loja[] = []
      // Perfis de ESCRITÓRIO PADRÃO (ex.: 'Compras/MNT' — classificação centralizada
      // em ehPerfilLojaOuGerente) enxergam o grupo inteiro mesmo com 1 ou 0 vínculos em
      // usuarios_lojas; perfis operacionais de loja (Gerente/Loja/Funcionário) e perfis
      // PERSONALIZADOS continuam carregando apenas as lojas dos seus vínculos ativos.
      // É só filtro/seletor do frontend: o isolamento de dados por loja nas regras de
      // API do backend (0.0.336/0.0.337) não muda.
      const restritoAosVinculos =
        !['Administrador', 'Financeiro', 'Auxiliar financeiro'].includes(userPerfil) &&
        userLojas.length > 0 &&
        (ehPerfilLojaOuGerente(userPerfil) || ehPersonalizado)
      if (!restritoAosVinculos) {
        lojas = await pb.collection('lojas').getFullList<Loja>({
          sort: 'codigo',
          expand: 'empresa_id',
        })
      } else {
        lojas = userLojas.map((ul) => ul.expand?.loja_id).filter(Boolean) as Loja[]
      }

      // Ordenar lojas de modo que unidades virtuais/sem colaboradores (CANAIS, RET) fiquem por último,
      // mantendo lojas reais ('Loja 01' em diante) no topo.
      const UNIDADES_VIRTUAIS = ['CANAIS', 'RET']
      const ehVirtual = (cod?: string) =>
        UNIDADES_VIRTUAIS.includes((cod || '').trim().toUpperCase())

      lojas.sort((a, b) => {
        const aVirt = ehVirtual(a.codigo)
        const bVirt = ehVirtual(b.codigo)
        if (aVirt && !bVirt) return 1
        if (!aVirt && bVirt) return -1
        return (a.codigo || '').localeCompare(b.codigo || '', 'pt-BR', { numeric: true })
      })

      setLojasAutorizadas(lojas)

      // Recuperar loja ativa selecionada pelo usuário ou default:
      // se a loja salva for inválida ou unidade virtual (CANAIS ou RET), usar a primeira loja real.
      // EXCEÇÃO: perfil PERSONALIZADO com vínculo ativo — a loja do vínculo É a loja ativa
      // inicial, mesmo sendo unidade virtual (ex.: CANAIS — Vendas Corporativas).
      const savedLojaId = localStorage.getItem('grupomec_loja_ativa_id')
      const found = lojas.find((l) => l.id === savedLojaId)
      const primeiraLojaReal = lojas.find((l) => !ehVirtual(l.codigo)) || lojas[0] || null

      if (found && (!ehVirtual(found.codigo) || ehPersonalizado)) {
        setLojaAtivaState(found)
      } else if (ehPersonalizado && userLojas.length > 0 && userLojas[0]?.expand?.loja_id) {
        const lojaDoVinculo = userLojas[0].expand!.loja_id as Loja
        setLojaAtivaState(lojaDoVinculo)
        localStorage.setItem('grupomec_loja_ativa_id', lojaDoVinculo.id)
      } else if (primeiraLojaReal) {
        setLojaAtivaState(primeiraLojaReal)
        // Se havia uma loja salva virtual (ou inválida), atualiza o localStorage para a loja real
        if (savedLojaId && (!found || ehVirtual(found?.codigo))) {
          localStorage.setItem('grupomec_loja_ativa_id', primeiraLojaReal.id)
        }
      }

      // Código da loja do usuário (usado pelas verificações de rota/módulo que leem user.loja_codigo):
      // SEMPRE derivado de um vínculo real (usuarios_lojas) — NUNCA da loja salva no
      // localStorage (grupomec_loja_ativa_id). A chave do localStorage persiste entre
      // logins de usuários diferentes no MESMO navegador (ex.: teste do login Cozinha
      // antes do Financeiro) e semeava 'COZ' congelado na sessão de escritório, o que
      // ativava o guard do perfil Cozinha em App.tsx/Layout.tsx com o Financeiro logado.
      // Perfis de escritório (Financeiro, Auxiliar financeiro, Administrador e similares,
      // classificados por ehPerfilLojaOuGerente=false): usam APENAS vínculo principal ou
      // primeira loja real dos vínculos — não a loja do seletor salvo em localStorage.
      // Escritório sem vínculo: vazio — e o seletor global (lojaAtiva) continua
      // funcionando por conta própria, sem virar identidade de sessão do usuário.
      const ehLojaValida = (loja?: Loja | null) => Boolean(loja && !ehVirtual(loja.codigo))
      // Vínculo principal da sessão: quando o vínculo marcado como loja_principal está
      // ausente ou desativado (ativo=false — já filtrado fora da busca), o fallback
      // NÃO pode cair em qualquer vínculo: unidades virtuais (CANAIS/RET) deixariam a
      // sessão sem loja válida (caso real: supervisor02 com L06 desativado caindo em
      // CANAIS). Preferência: vínculo principal REAL → primeira loja REAL entre os
      // vínculos ativos → loja virtual apenas se não houver nenhuma real.
      const expandLoja = (ul?: UsuarioLoja) => ul?.expand?.loja_id as Loja | undefined
      const lojaPrincipalMarcada = expandLoja(userLojas.find((ul) => ul.loja_principal))
      const lojaVinculoPrincipal =
        (lojaPrincipalMarcada && ehLojaValida(lojaPrincipalMarcada)
          ? lojaPrincipalMarcada
          : null) ||
        expandLoja(userLojas.find((ul) => ehLojaValida(expandLoja(ul)))) ||
        lojaPrincipalMarcada ||
        expandLoja(userLojas[0])
      const codigoLojaPrincipal = ehLojaValida(lojaVinculoPrincipal as Loja | null | undefined)
        ? (lojaVinculoPrincipal as Loja).codigo
        : ''
      const codigoLojaSessao = codigoLojaPrincipal || currentUser.loja_codigo || ''
      setUser({ ...currentUser, loja_codigo: codigoLojaSessao })
      userLojaCodigoSessaoRef.current = codigoLojaSessao
    } catch (err) {
      console.error('Erro ao carregar dados do usuário:', err)
    } finally {
      setIsLoading(false)
    }
  }

  // MATRIZ VIVA: a matriz de permissões não pode ficar presa ao carregamento do
  // login. Ela é recarregada do banco (fonte de verdade) em três gatilhos:
  //   1. ganho de foco da janela (usuário voltou de outra aba/aplicativo);
  //   2. a cada 60 segundos;
  //   3. a cada troca de rota.
  // Assim, uma alteração salva na tela Usuários e Permissões chega a todas as
  // sessões já abertas (ex.: gerente com o menu aberto) sem F5. O foco/intervalo
  // só vigiam quando há usuário autenticado — na tela de login nada recarrega.
  const locationAuth = useLocation()

  useEffect(() => {
    loadUserData()
    const unsubscribe = pb.authStore.onChange(() => {
      loadUserData()
    })
    return () => {
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    carregarPermissoes()
  }, [locationAuth.pathname])

  useEffect(() => {
    if (!pb.authStore.isValid) return
    const recarregar = () => {
      if (document.visibilityState === 'visible') {
        carregarPermissoes()
      }
    }
    window.addEventListener('focus', recarregar)
    const intervalo = setInterval(recarregar, 60_000)
    return () => {
      window.removeEventListener('focus', recarregar)
      clearInterval(intervalo)
    }
  }, [])

  const setLojaAtiva = (loja: Loja) => {
    setLojaAtivaState(loja)
    localStorage.setItem('grupomec_loja_ativa_id', loja.id)
    // Sincroniza user.loja_codigo com o seletor global (opcional/complementar da
    // correção: o código nunca fica congelado numa loja antiga). Ao voltar para
    // a loja do vínculo principal, restaura o valor derivado dos vínculos.
    if (user) {
      const codigoLoja = (loja?.codigo || '').trim().toUpperCase()
      setUser((prev: any) =>
        prev ? { ...prev, loja_codigo: codigoLoja || userLojaCodigoSessaoRef.current } : prev,
      )
    }
  }

  const login = async (email: string, pass: string) => {
    await pb.collection('users').authWithPassword(email, pass)
    await loadUserData()
  }

  const logout = () => {
    pb.authStore.clear()
    setUser(null)
    setLojasAutorizadas([])
    setLojaAtivaState(null)
    setPerfil('Funcionário')
    setEhSessaoCozinha(false)
    userLojaCodigoSessaoRef.current = ''
    localStorage.removeItem('grupomec_loja_ativa_id')
  }

  // Permissões por módulo: RH / Financeiro / Ambos / Administrador
  // Administrador tem acesso total a ambos os módulos.
  // Financeiro / Auxiliar têm acesso ao Financeiro e RH (ou RH pode ser liberado por configuração/perfil).
  // Funcionário/Gerente comuns não têm acesso aos dados pessoais de RH nem aos menus confidenciais de RH.
  const isAdmin = perfil === 'Administrador' || user?.email === 'marcelotbte1@gmail.com'

  // Acesso a todas as lojas: Admin sempre; perfis de ESCRITÓRIO PADRÃO (não operacionais
  // de loja, ex.: 'Compras/MNT' — classificação centralizada em ehPerfilLojaOuGerente) com
  // mais de uma loja vinculada também podem filtrar todas as lojas; perfis de loja
  // (Gerente/Loja/Funcionário) e perfis PERSONALIZADOS (ex.: 'Canais', mesmo com 1 vínculo
  // só) continuam restritos à loja ativa / aos vínculos.
  const ehPersonalizadoSessao = ehNomePerfilPersonalizado(perfil, getPerfisCustomizadosCache())
  const canAccessAllStores =
    isAdmin ||
    (!ehPerfilLojaOuGerente(perfil) && !ehPersonalizadoSessao && lojasAutorizadas.length > 1)

  // Perfil PERSONALIZADO com MAIS DE 1 vínculo ativo: pode trocar de loja ENTRE AS SUAS
  // lojas autorizadas (ex.: manutencao@grupomec.com.br, 14 vínculos 'Compras/Mnt'). Não é
  // canAccessAllStores — o grupo inteiro continua fechado; é liberdade só dentro dos vínculos.
  // Perfil de loja (Gerente/Loja/Funcionário) e personalizado com 1 vínculo (ex.: 'Canais')
  // continuam restritos à sua loja.
  const podeTrocarEntreVinculos =
    ehPersonalizadoSessao && !canAccessAllStores && lojasAutorizadas.length > 1

  const canApprove = ['Administrador', 'Financeiro'].includes(perfil)
  const canConciliate = ['Administrador', 'Financeiro'].includes(perfil)
  const canConfigure = perfil === 'Administrador'
  const canCorrect = ['Administrador', 'Financeiro', 'Gerente', 'Auxiliar financeiro'].includes(
    perfil,
  )

  // Helper can(submodulo, acao)
  const can = (submodulo: SubmoduloPermissao, acao: keyof AcoesPermissao): boolean => {
    if (isAdmin) return true
    return verificarPermissaoSync(matrizPermissoes, perfil, submodulo, acao, isAdmin)
  }

  const hasAccessRH =
    isAdmin ||
    ['Financeiro', 'Auxiliar financeiro', 'Auxiliar Financeiro', 'RH'].includes(perfil) ||
    can('colaboradores', 'visualizar') ||
    can('contratos', 'visualizar') ||
    can('ferias', 'visualizar') ||
    can('folgas', 'visualizar') ||
    can('documentos', 'visualizar') ||
    can('ponto', 'visualizar') ||
    can('politica_salarial', 'visualizar') ||
    can('resumo_contabilidade', 'visualizar') ||
    can('relatorio_gestao', 'visualizar') ||
    can('mapa_ferias', 'visualizar') ||
    can('administracao_rh', 'visualizar')

  const canViewSensibleRHData =
    isAdmin || perfil === 'Financeiro' || perfil === 'RH' || can('colaboradores', 'editar')

  return (
    <AuthContext.Provider
      value={{
        user,
        lojasAutorizadas,
        lojaAtiva,
        perfil,
        setLojaAtiva,
        isLoading,
        login,
        logout,
        canAccessAllStores,
        podeTrocarEntreVinculos,
        canApprove,
        canConciliate,
        canConfigure,
        canCorrect,
        isAdmin,
        hasAccessRH,
        canViewSensibleRHData,
        matrizPermissoes,
        can,
        atualizarMatrizPermissoes,
        carregarPermissoes,
        loadUserData,
        ehSessaoCozinha,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
