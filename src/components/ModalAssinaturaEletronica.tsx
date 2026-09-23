import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { FileCheck, ShieldCheck } from 'lucide-react'
import { formatarCpf, validarCpf } from '@/lib/capitalizacao'
import { registrarAssinaturaEletronica } from '@/services/ponto'
import { toast } from 'sonner'
import type { PontoFolha } from '@/types'

interface ModalAssinaturaEletronicaProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  folha: PontoFolha
  papel: 'funcionario' | 'gerente'
  nomePadrao?: string
  cpfPadrao?: string
  usuarioId?: string
  tokenUtilizado?: string
  onSucesso: (folhaAtualizada: PontoFolha) => void
}

export function ModalAssinaturaEletronica({
  aberto,
  onOpenChange,
  folha,
  papel,
  nomePadrao = '',
  cpfPadrao = '',
  usuarioId,
  tokenUtilizado,
  onSucesso,
}: ModalAssinaturaEletronicaProps) {
  const [cpf, setCpf] = useState<string>(cpfPadrao ? formatarCpf(cpfPadrao) : '')
  const [nome, setNome] = useState<string>(nomePadrao)
  const [concordou, setConcordou] = useState<boolean>(false)
  const [salvando, setSalvando] = useState<boolean>(false)

  const ehFuncionario = papel === 'funcionario'
  const termoLegal = ehFuncionario
    ? 'Atesto que as informações registradas nesta folha de ponto, foram preenchidas por mim, sendo de minha inteira responsabilidade. Declaro estar ciente da destinação dos saldos descrita acima.'
    : 'Atesto que as informações registradas nesta folha de ponto, assim como o cálculo das horas foram conferidas por mim. Declaro estar ciente da destinação dos saldos descrita acima.'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const cpfLimpo = cpf.replace(/\D/g, '')
    if (cpfLimpo.length !== 11 || !validarCpf(cpfLimpo)) {
      toast.error('Informe um CPF válido com 11 dígitos.')
      return
    }

    if (!concordou) {
      toast.error('Você deve concordar com o termo de atesto e veracidade para assinar.')
      return
    }

    setSalvando(true)
    try {
      const atualizada = await registrarAssinaturaEletronica({
        folhaId: folha.id,
        papel,
        cpfDigitado: formatarCpf(cpfLimpo),
        nomeDigitado: nome.trim() || undefined,
        usuarioId,
        tokenUtilizado,
      })

      toast.success(
        ehFuncionario
          ? 'Folha assinada com sucesso pelo funcionário!'
          : 'Folha conferida e assinada com sucesso pelo gerente!',
      )
      onSucesso(atualizada)
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro na assinatura eletrônica:', err)
      toast.error(err.message || 'Falha ao registrar assinatura eletrônica.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-700" />
              <span>Assinatura Eletrônica Simples</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Conformidade com a Portaria MTP nº 671/2021 (Art. 83) • {folha.titulo}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3 text-xs">
            {/* Bloco de Termo e Atesto Legal */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
              <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wide block">
                {ehFuncionario ? 'Atestado do Funcionário' : 'Atestado do Gerente'}
              </span>
              <p className="italic text-slate-700 text-xs leading-relaxed bg-white p-2.5 rounded border border-slate-200">
                "{termoLegal}"
              </p>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Nome Completo do Signatário
              </Label>
              <Input
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Seu nome completo"
                className="h-8 text-xs font-medium"
                required
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                Confirmação de CPF (somente números ou formatado) *
              </Label>
              <Input
                type="text"
                maxLength={14}
                value={cpf}
                onChange={(e) => setCpf(formatarCpf(e.target.value))}
                placeholder="000.000.000-00"
                className="h-8 text-xs font-mono font-medium"
                required
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                O CPF digitado será validado e gravado no log de auditoria permanente.
              </span>
            </div>

            <div className="flex items-start gap-2 pt-1">
              <Checkbox
                id="concordo-termo"
                checked={concordou}
                onCheckedChange={(v) => setConcordou(Boolean(v))}
                className="mt-0.5"
              />
              <Label
                htmlFor="concordo-termo"
                className="text-[11px] text-slate-600 leading-tight cursor-pointer"
              >
                Declaro que li e concordo com o atesto acima, confirmando a autenticidade de todos
                os registros e cálculos desta folha de ponto.
              </Label>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={salvando || !concordou}
              className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs flex items-center gap-1.5"
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>{salvando ? 'Gravando...' : 'Confirmar e Assinar Folha'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
