import React, { useState } from 'react'
import { Undo2, AlertCircle, RefreshCw } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/contexts/AuthContext'

interface ModalSolicitarAjusteFolhaProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  folhaId: string
  colaboradorNome: string
  lojaId?: string
  lojaNome?: string
  onSucesso?: () => void
}

export const ModalSolicitarAjusteFolha: React.FC<ModalSolicitarAjusteFolhaProps> = ({
  aberto,
  onOpenChange,
  folhaId,
  colaboradorNome,
  lojaId,
  lojaNome,
  onSucesso,
}) => {
  const { user, perfil } = useAuth()
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)

  const handleConfirmarSolicitacao = async () => {
    if (!motivo.trim()) {
      toast({
        title: 'Observação obrigatória',
        description: 'Descreva o que precisa ser ajustado na folha pelo colaborador.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      const agoraIso = new Date().toISOString()
      const usuarioNome = user?.name || user?.email || 'Gerente de Loja'

      // 1. Atualizar a folha de ponto para 'Em preenchimento' — limpando qualquer
      // fechamento anterior congelado (dados_fechamento, saldos repassados etc.),
      // para que a nova destinação parta da base recalculada.
      await pb.collection('ponto_folhas').update(folhaId, {
        status: 'Em preenchimento',
        motivo_solicitacao_ajuste: motivo.trim(),
        solicitado_ajuste_em: agoraIso,
        solicitado_ajuste_por: `${usuarioNome} (${perfil})`,
        dados_fechamento: null,
        fechado_em: null,
        fechado_por_id: null,
        enviado_para_assinatura_em: null,
        saldo_repassado_normal_minutos: 0,
        saldo_repassado_feriado_minutos: 0,
      } as any)

      // 2. Notificar o login da Loja e o RH
      await pb.collection('notificacoes').create({
        titulo: `Ajuste Solicitado na Folha: ${colaboradorNome}`,
        descricao: `O Gerente solicitou ajuste na folha de ponto de ${colaboradorNome} (${lojaNome || 'Loja'}): "${motivo.trim()}". O colaborador deve realizar o ajuste no computador da loja.`,
        perfil_alvo: 'Loja,RH,Administrador',
        lida: false,
        link: `/rh/folhas-ponto/${folhaId}`,
      })

      // 3. Registrar na trilha de auditoria
      await pb.collection('auditoria').create({
        usuario_id: user?.id || '',
        entidade: 'ponto_folhas',
        registro_id: folhaId,
        campo: 'SOLICITAÇÃO DE AJUSTE NA FOLHA PELO GERENTE',
        valor_anterior: 'Conferida / Em preenchimento',
        valor_novo: 'Em preenchimento (Ajuste Solicitado)',
        justificativa: `Solicitado ajuste por ${usuarioNome} (${perfil}) em ${agoraIso}: ${motivo.trim()}. O ajuste deve ser realizado no computador fixo da loja.`,
      })

      toast({
        title: 'Ajuste solicitado com sucesso',
        description: `A folha retornou para 'Em preenchimento'. O login da Loja foi notificado para que o ajuste seja feito no computador da loja.`,
      })

      setMotivo('')
      onOpenChange(false)
      if (onSucesso) onSucesso()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      toast({
        title: 'Erro ao solicitar ajuste',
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
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Undo2 className="w-5 h-5 text-amber-600" />
            <span>Solicitar Ajuste na Folha de Ponto</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            A folha retornará para o status &apos;Em preenchimento&apos; para ser corrigida no
            computador da loja.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 leading-relaxed">
            <div className="font-semibold flex items-center gap-1.5 mb-1">
              <AlertCircle className="w-4 h-4 text-amber-700" />
              <span>Regra de Operação da Loja</span>
            </div>
            O preenchimento e os ajustes ocorrem{' '}
            <span className="font-semibold">SEMPRE no computador fixo da loja</span> pelo
            colaborador com seu CPF + PIN pessoal. O celular é usado exclusivamente para a
            assinatura digital.
          </div>

          <div className="space-y-1 bg-slate-50 p-2.5 rounded border border-slate-200 text-slate-700">
            <div>
              <span className="font-semibold text-slate-900">Colaborador:</span> {colaboradorNome}
            </div>
            {lojaNome && (
              <div>
                <span className="font-semibold text-slate-900">Loja:</span> {lojaNome}
              </div>
            )}
            <div>
              <span className="font-semibold text-slate-900">Solicitante:</span>{' '}
              {user?.name || user?.email} ({perfil})
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="motivo-ajuste" className="text-xs font-semibold text-slate-800">
              Observação / Motivo do Ajuste (Obrigatório) *
            </Label>
            <Textarea
              id="motivo-ajuste"
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: Corrigir batida de saída do dia 12/10 que ficou em branco e justificar falta do dia 15."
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
            onClick={handleConfirmarSolicitacao}
            disabled={salvando || !motivo.trim()}
            className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
          >
            {salvando ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                Enviando solicitação...
              </>
            ) : (
              <>
                <Undo2 className="w-3.5 h-3.5 mr-1.5" />
                Confirmar e Notificar Loja
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
