import React, { useState } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { KeyRound, AlertCircle, CheckCircle2, Lock } from 'lucide-react'

interface ModalTrocaSenhaObrigatoriaProps {
  open: boolean
  userId: string
  userEmail: string
  onSenhaAlterada: () => void
}

export const ModalTrocaSenhaObrigatoria: React.FC<ModalTrocaSenhaObrigatoriaProps> = ({
  open,
  userId,
  userEmail,
  onSenhaAlterada,
}) => {
  const [senhaAtual, setSenhaAtual] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmarSenha, setConfirmarSenha] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro(null)

    if (!senhaAtual) {
      setErro('Informe sua senha atual/provisória.')
      return
    }

    if (!novaSenha || novaSenha.length < 8) {
      setErro('A nova senha deve ter no mínimo 8 caracteres.')
      return
    }

    if (novaSenha === senhaAtual) {
      setErro('A nova senha deve ser diferente da senha atual.')
      return
    }

    if (novaSenha !== confirmarSenha) {
      setErro('A confirmação não coincide com a nova senha digitada.')
      return
    }

    try {
      setSalvando(true)

      // Atualizar no PocketBase enviando oldPassword, password, passwordConfirm e desmarcando a flag
      await pb.collection('users').update(userId, {
        oldPassword: senhaAtual,
        password: novaSenha,
        passwordConfirm: confirmarSenha,
        trocar_senha_proximo_login: false,
      })

      // Reautenticar para renovar token e authStore com os dados atualizados
      await pb.collection('users').authWithPassword(userEmail, novaSenha)

      setSucesso(true)
      setTimeout(() => {
        onSenhaAlterada()
      }, 1000)
    } catch (err: any) {
      console.error('Erro ao trocar senha obrigatória:', err)
      const msg =
        err?.data?.data?.oldPassword?.message ||
        err?.data?.data?.password?.message ||
        err?.message ||
        'Não foi possível alterar a senha. Verifique a senha atual e tente novamente.'
      setErro(msg)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open}>
      <DialogContent
        className="sm:max-w-md [&>button]:hidden border-amber-300 shadow-2xl"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader className="text-left space-y-1">
          <div className="flex items-center gap-2 text-amber-600 font-bold text-base">
            <Lock className="w-5 h-5 text-amber-600" />
            <DialogTitle className="text-slate-900 font-bold text-base">
              Troca de Senha Obrigatória
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-600">
            Esta conta está configurada com senha provisória. Por segurança operacional do Grupo
            MeC, defina sua senha definitiva pessoal para prosseguir.
          </DialogDescription>
        </DialogHeader>

        {sucesso ? (
          <div className="py-6 flex flex-col items-center justify-center text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-600" />
            <p className="text-sm font-semibold text-slate-900">Senha alterada com sucesso!</p>
            <p className="text-xs text-slate-500">Liberando acesso ao sistema...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            {erro && (
              <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{erro}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Senha atual / provisória
              </Label>
              <Input
                type="password"
                required
                value={senhaAtual}
                onChange={(e) => setSenhaAtual(e.target.value)}
                placeholder="Digite a senha provisória recebida"
                className="text-xs h-9"
                disabled={salvando}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Nova senha definitiva (mínimo 8 caracteres)
              </Label>
              <Input
                type="password"
                required
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                placeholder="Digite sua nova senha pessoal"
                className="text-xs h-9"
                disabled={salvando}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Confirme a nova senha</Label>
              <Input
                type="password"
                required
                value={confirmarSenha}
                onChange={(e) => setConfirmarSenha(e.target.value)}
                placeholder="Repita a nova senha para confirmação"
                className="text-xs h-9"
                disabled={salvando}
              />
            </div>

            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                disabled={salvando}
                className="w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs h-9"
              >
                <KeyRound className="w-4 h-4 mr-1.5" />
                {salvando ? 'Salvando nova senha...' : 'Confirmar e salvar nova senha'}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
export default ModalTrocaSenhaObrigatoria
