import React, { useState } from 'react'
import { CheckSquare, ShieldCheck, RefreshCw, AlertCircle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import { pb } from '@/lib/pocketbase/client'
import { formatarCpf, limparCpf, validarCpf } from '@/lib/capitalizacao'
import { PontoFolha } from '@/services/ponto'
import { useAuth } from '@/contexts/AuthContext'

interface ModalAssinaturaLoteGerenteProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  folhas: PontoFolha[]
  lojaNome: string
  competenciaMes: number
  competenciaAno: number
  onSucesso: () => void
}

export const ModalAssinaturaLoteGerente: React.FC<ModalAssinaturaLoteGerenteProps> = ({
  aberto,
  onOpenChange,
  folhas,
  lojaNome,
  competenciaMes,
  competenciaAno,
  onSucesso,
}) => {
  const { user, perfil } = useAuth()
  const [cpf, setCpf] = useState('')
  const [nome, setNome] = useState(user?.name || '')
  const [termoAceito, setTermoAceito] = useState(false)
  const [assinando, setAssinando] = useState(false)

  // Filtrar apenas folhas que estão 'Aguardando assinaturas' e sem assinatura do gerente ainda
  const folhasElegiveis = folhas.filter(
    (f) => f.status === 'Aguardando assinaturas' && !f.assinatura_gerente_cpf,
  )

  const handleAssinarEmLote = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const cpfLimpo = limparCpf(cpf)
    if (!validarCpf(cpfLimpo)) {
      toast({
        title: 'CPF inválido',
        description: 'Digite um CPF válido para assinar eletronicamente.',
        variant: 'destructive',
      })
      return
    }

    if (!nome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe seu nome completo.',
        variant: 'destructive',
      })
      return
    }

    if (!termoAceito) {
      toast({
        title: 'Termo obrigatório',
        description: 'Você precisa declarar ciência do termo de atestado e conferência.',
        variant: 'destructive',
      })
      return
    }

    setAssinando(true)
    try {
      const agoraIso = new Date().toISOString()
      let totalAssinadas = 0

      for (const f of folhasElegiveis) {
        // Se o funcionário já assinou, ao assinar o gerente a folha transita para 'Fechada'
        const novoStatus = f.assinatura_funcionario_cpf ? 'Fechada' : 'Aguardando assinaturas'

        await pb.collection('ponto_folhas').update(f.id, {
          assinatura_gerente_cpf: formatarCpf(cpfLimpo),
          assinatura_gerente_nome: nome.trim(),
          assinatura_gerente_em: agoraIso,
          assinatura_gerente_ip: 'Assinatura em Lote (Gerência da Loja)',
          status: novoStatus,
        })

        // Gravar auditoria para cada folha assinada
        await pb.collection('auditoria').create({
          usuario_id: user?.id || '',
          entidade: 'ponto_folhas',
          registro_id: f.id,
          campo: 'ASSINATURA ELETRÔNICA EM LOTE DO GERENTE (PORTARIA 671/2021)',
          valor_anterior: 'Pendente Gerente',
          valor_novo: `Assinado por ${nome.trim()} (CPF ${formatarCpf(cpfLimpo)}) em ${agoraIso}`,
          justificativa: `Assinatura eletrônica em lote conferida e homologada pelo Gerente de Loja ${nome.trim()} em ${agoraIso} para o ciclo ${competenciaMes}/${competenciaAno}.`,
        })

        totalAssinadas++
      }

      toast({
        title: 'Assinatura em lote concluída!',
        description: `${totalAssinadas} folha(s) de ponto da loja ${lojaNome} foram assinadas com registro formal de auditoria.`,
      })

      onOpenChange(false)
      onSucesso()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      toast({
        title: 'Erro ao assinar em lote',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setAssinando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <CheckSquare className="w-5 h-5 text-indigo-700" />
            <span>Assinatura Eletrônica em Lote — Gerente de Loja</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Conferência e assinatura em lote das folhas da loja para a competência {competenciaMes}/
            {competenciaAno} (Portaria MTP nº 671/2021).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleAssinarEmLote} className="space-y-4 py-2 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1 text-slate-700">
            <div>
              <span className="font-semibold text-slate-900">Loja:</span> {lojaNome}
            </div>
            <div>
              <span className="font-semibold text-slate-900">Ciclo / Competência:</span>{' '}
              {competenciaMes}/{competenciaAno}
            </div>
            <div>
              <span className="font-semibold text-slate-900">
                Folhas elegíveis para assinatura:
              </span>{' '}
              <strong className="text-indigo-700">{folhasElegiveis.length} folha(s)</strong>
            </div>
          </div>

          {folhasElegiveis.length === 0 ? (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                Não há folhas com status &apos;Aguardando assinaturas&apos; pendentes da assinatura
                do gerente nesta loja e competência.
              </div>
            </div>
          ) : (
            <>
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded text-indigo-950 italic leading-relaxed">
                &quot;Atesto que as informações registradas nas folhas de ponto desta loja, assim
                como o cálculo das horas e a destinação de saldos foram conferidos por mim. Declaro
                ciência integral dos termos legais da Portaria MTP nº 671/2021.&quot;
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="nome-gerente-lote"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Nome Completo do Gerente *
                  </Label>
                  <Input
                    id="nome-gerente-lote"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Seu nome completo"
                    className="text-xs h-9"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="cpf-gerente-lote"
                    className="text-xs font-semibold text-slate-800"
                  >
                    CPF do Gerente *
                  </Label>
                  <Input
                    id="cpf-gerente-lote"
                    value={cpf}
                    onChange={(e) => setCpf(formatarCpf(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="text-xs font-mono h-9"
                    required
                  />
                </div>
              </div>

              <div className="flex items-start gap-2 pt-1">
                <input
                  type="checkbox"
                  id="termo-gerente-lote"
                  checked={termoAceito}
                  onChange={(e) => setTermoAceito(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <Label
                  htmlFor="termo-gerente-lote"
                  className="text-[11px] text-slate-700 leading-tight cursor-pointer"
                >
                  Confirmo que conferi todas as folhas de ponto acima listadas e aceito assinar
                  eletronicamente em lote com gravação de meu CPF, usuário, data e hora na trilha de
                  auditoria.
                </Label>
              </div>
            </>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={assinando}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                assinando ||
                folhasElegiveis.length === 0 ||
                !termoAceito ||
                !validarCpf(cpf) ||
                !nome.trim()
              }
              className="text-xs bg-indigo-700 hover:bg-indigo-800 text-white"
            >
              {assinando ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Assinando lote...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                  Assinar {folhasElegiveis.length} Folha(s) em Lote
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
