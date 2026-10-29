import React, { useState } from 'react'
import { KeyRound, ShieldAlert, CheckCircle, RefreshCw } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/hooks/use-toast'
import { resetarPinColaborador } from '@/services/pontoPinService'
import { useAuth } from '@/contexts/AuthContext'

interface ModalResetPinColaboradorProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  colaboradorId: string
  colaboradorNome: string
  colaboradorCpf: string
  onSucesso?: () => void
}

export const ModalResetPinColaborador: React.FC<ModalResetPinColaboradorProps> = ({
  aberto,
  onOpenChange,
  colaboradorId,
  colaboradorNome,
  colaboradorCpf,
  onSucesso,
}) => {
  const { user, perfil } = useAuth()
  const [justificativa, setJustificativa] = useState('')
  const [salvando, setSalvando] = useState(false)

  const handleConfirmarReset = async () => {
    if (!justificativa.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description: 'Informe o motivo do reset de PIN para registro na trilha de auditoria.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      const res = await resetarPinColaborador(
        colaboradorId,
        user?.id || '',
        user?.name || user?.email || 'Usuário Responsável',
        perfil,
        justificativa.trim(),
      )

      if (res.success) {
        toast({
          title: 'PIN resetado com sucesso',
          description: `O colaborador ${colaboradorNome} criará um novo PIN de 4 dígitos no próximo acesso ao computador da loja. Registro gravado na auditoria.`,
        })
        setJustificativa('')
        onOpenChange(false)
        if (onSucesso) onSucesso()
      } else {
        toast({
          title: 'Erro ao resetar PIN',
          description: res.mensagem || 'Falha na operação.',
          variant: 'destructive',
        })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      toast({
        title: 'Erro inesperado',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <KeyRound className="w-5 h-5 text-amber-600" />
            <span>Reset de PIN do Colaborador</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 leading-relaxed">
            <div className="font-semibold flex items-center gap-1.5 mb-1">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              <span>Atenção: Ação Auditada</span>
            </div>
            O reset desfaz o PIN atual do colaborador. No próximo acesso no computador da loja, ele
            será guiado automaticamente pelo fluxo de primeiro acesso para cadastrar um novo PIN
            pessoal de 4 dígitos.
          </div>

          <div className="space-y-1 bg-slate-50 p-2.5 rounded border border-slate-200 text-slate-700">
            <div>
              <span className="font-semibold text-slate-900">Colaborador:</span> {colaboradorNome}
            </div>
            <div>
              <span className="font-semibold text-slate-900">CPF:</span> {colaboradorCpf}
            </div>
            <div>
              <span className="font-semibold text-slate-900">Responsável:</span>{' '}
              {user?.name || user?.email} ({perfil})
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="justificativa-reset" className="text-xs font-semibold text-slate-800">
              Justificativa do Reset (Obrigatória) *
            </Label>
            <Textarea
              id="justificativa-reset"
              rows={3}
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              placeholder="Ex.: Colaborador esqueceu o PIN pessoal e solicitou a redefinição com o gerente."
              className="text-xs resize-none"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={salvando}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirmarReset}
            disabled={salvando || !justificativa.trim()}
            className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
          >
            {salvando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                Resetando...
              </>
            ) : (
              <>
                <CheckCircle className="w-3.5 h-3.5 mr-1.5" />
                Confirmar Reset de PIN
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
