import React, { createContext, useContext, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { Loja, PerfilUsuario, UsuarioLoja } from '@/types'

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
  canApprove: boolean
  canConciliate: boolean
  canConfigure: boolean
  canCorrect: boolean
  // Módulo RH
  hasAccessRH: boolean
  canViewSensibleRHData: boolean
  setRhOverride?: (hasAccess: boolean) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<any | null>(pb.authStore.model)
  const [lojasAutorizadas, setLojasAutorizadas] = useState<Loja[]>([])
  const [lojaAtiva, setLojaAtivaState] = useState<Loja | null>(null)
  const [perfil, setPerfil] = useState<PerfilUsuario>('Funcionário')
  const [isLoading, setIsLoading] = useState<boolean>(true)

  const loadUserData = async () => {
    if (!pb.authStore.isValid || !pb.authStore.model) {
      setUser(null)
      setLojasAutorizadas([])
      setLojaAtivaState(null)
      setPerfil('Funcionário')
      setIsLoading(false)
      return
    }

    try {
      setIsLoading(true)
      const currentUser = pb.authStore.model
      setUser(currentUser)

      // Buscar vínculos em usuarios_lojas
      const userLojas = await pb.collection('usuarios_lojas').getFullList<UsuarioLoja>({
        filter: `usuario_id = '${currentUser.id}' && ativo = true`,
        expand: 'loja_id,loja_id.empresa_id',
      })

      // Se for admin ou financeiro sem vínculos pontuais, carregar todas as lojas
      const userPerfil = userLojas.length > 0 ? userLojas[0].perfil : 'Administrador'
      setPerfil(userPerfil)

      let lojas: Loja[] = []
      if (
        ['Administrador', 'Financeiro', 'Auxiliar financeiro'].includes(userPerfil) ||
        userLojas.length === 0
      ) {
        lojas = await pb.collection('lojas').getFullList<Loja>({
          sort: 'codigo',
          expand: 'empresa_id',
        })
      } else {
        lojas = userLojas.map((ul) => ul.expand?.loja_id).filter(Boolean) as Loja[]
      }

      setLojasAutorizadas(lojas)

      // Recuperar loja ativa selecionada pelo usuário ou default
      const savedLojaId = localStorage.getItem('grupomec_loja_ativa_id')
      const found = lojas.find((l) => l.id === savedLojaId)
      if (found) {
        setLojaAtivaState(found)
      } else if (lojas.length > 0) {
        setLojaAtivaState(lojas[0])
      }
    } catch (err) {
      console.error('Erro ao carregar dados do usuário:', err)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadUserData()
    const unsubscribe = pb.authStore.onChange(() => {
      loadUserData()
    })
    return () => {
      unsubscribe()
    }
  }, [])

  const setLojaAtiva = (loja: Loja) => {
    setLojaAtivaState(loja)
    localStorage.setItem('grupomec_loja_ativa_id', loja.id)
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
    localStorage.removeItem('grupomec_loja_ativa_id')
  }

  const canAccessAllStores = ['Administrador', 'Financeiro', 'Auxiliar financeiro'].includes(perfil)
  const canApprove = ['Administrador', 'Financeiro'].includes(perfil)
  const canConciliate = ['Administrador', 'Financeiro'].includes(perfil)
  const canConfigure = perfil === 'Administrador'
  const canCorrect = ['Administrador', 'Financeiro', 'Gerente', 'Auxiliar financeiro'].includes(
    perfil,
  )

  // Permissões por módulo: RH / Financeiro / Ambos / Administrador
  // Administrador tem acesso total a ambos os módulos.
  // Financeiro / Auxiliar têm acesso ao Financeiro e RH (ou RH pode ser liberado por configuração/perfil).
  // Funcionário/Gerente comuns não têm acesso aos dados pessoais de RH nem aos menus confidenciais de RH.
  const isMasterOrAdmin = perfil === 'Administrador' || user?.email === 'marcelotbte1@gmail.com'
  const hasAccessRH = isMasterOrAdmin || ['Financeiro', 'Auxiliar financeiro'].includes(perfil)
  const canViewSensibleRHData = isMasterOrAdmin || perfil === 'Financeiro'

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
        canApprove,
        canConciliate,
        canConfigure,
        canCorrect,
        hasAccessRH,
        canViewSensibleRHData,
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
