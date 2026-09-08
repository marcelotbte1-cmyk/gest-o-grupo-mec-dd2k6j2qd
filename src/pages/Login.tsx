import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Building2, Lock, Mail, ArrowRight, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const Login: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Por favor, informe seu e-mail e senha de acesso.',
        variant: 'destructive',
      })
      return
    }

    try {
      setLoading(true)
      await login(email, password)
      toast({
        title: 'Bem-vindo ao Grupo MeC',
        description: 'Autenticação realizada com sucesso.',
      })
      navigate('/')
    } catch (err: any) {
      toast({
        title: 'Erro de autenticação',
        description: err.message || 'Credenciais inválidas. Verifique seu e-mail e senha.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleQuickLogin = (quickEmail: string) => {
    setEmail(quickEmail)
    setPassword('Skip@Pass')
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 shadow-xl mb-1">
            <Building2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Grupo MeC</h1>
          <p className="text-xs text-slate-400">
            Sistema Integrado de Fechamento, Conciliação e Gestão Multiloja
          </p>
        </div>

        <Card className="border-slate-800 bg-slate-900/90 text-slate-100 shadow-2xl backdrop-blur-md">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-lg font-semibold text-slate-100">Acesse sua conta</CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Informe suas credenciais autorizadas para entrar no sistema
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" /> E-mail
                </label>
                <Input
                  type="email"
                  placeholder="exemplo@grupomec.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500 text-xs h-9"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-400" /> Senha
                  </label>
                </div>
                <Input
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500 text-xs h-9"
                  required
                />
              </div>
            </CardContent>

            <CardFooter className="flex flex-col gap-3 pt-2">
              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs h-9 shadow-lg shadow-amber-900/40"
              >
                {loading ? 'Entrando...' : 'Entrar no Sistema'}
                <ArrowRight className="w-3.5 h-3.5 ml-2" />
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Atalhos para Validação do MVP */}
        <div className="p-3 bg-slate-900/60 border border-slate-800 rounded-lg text-slate-400 text-xs space-y-2">
          <div className="flex items-center gap-1.5 font-medium text-amber-400 text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5" /> Acessos para teste (Senha padrão: Skip@Pass)
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => handleQuickLogin('marcelotbte1@gmail.com')}
              className="p-1.5 text-left rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              👑 <strong className="text-amber-300">Administrador</strong> (Marcelo)
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('financeiro@grupomec.com.br')}
              className="p-1.5 text-left rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              💼 <strong className="text-blue-300">Financeiro</strong> (Geral)
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('gerente.loja1@grupomec.com.br')}
              className="p-1.5 text-left rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              🏪 <strong className="text-emerald-300">Gerente</strong> (Loja 01)
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('gerente.loja6@grupomec.com.br')}
              className="p-1.5 text-left rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              🍰 <strong className="text-pink-300">Gerente</strong> (Loja 06)
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
export default Login
