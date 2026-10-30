import React, { useState } from 'react'
import {
  KeyRound,
  ShieldCheck,
  UserCheck,
  AlertCircle,
  ArrowRight,
  RefreshCw,
  Lock,
} from 'lucide-react'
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
import { useAuth } from '@/contexts/AuthContext'
import { toast } from '@/hooks/use-toast'
import { formatarCpf, limparCpf } from '@/lib/capitalizacao'
import {
  buscarColaboradorPorCpfParaPonto,
  cadastrarPinPrimeiroAcesso,
  autenticarColaboradorPin,
  ColaboradorPinInfo,
} from '@/services/pontoPinService'

interface ModalIdentificacaoColaboradorLojaProps {
  aberto: boolean
  lojaId?: string
  lojaNome?: string
  onColaboradorAutenticado: (colaborador: ColaboradorPinInfo) => void
  onCancelar?: () => void
}

export const ModalIdentificacaoColaboradorLoja: React.FC<
  ModalIdentificacaoColaboradorLojaProps
> = ({ aberto, lojaId, lojaNome, onColaboradorAutenticado, onCancelar }) => {
  const { user } = useAuth()
  const [etapa, setEtapa] = useState<'cpf' | 'primeiro_acesso' | 'pin'>('cpf')
  const [cpf, setCpf] = useState('')
  const [pin, setPin] = useState('')
  const [pinConfirmacao, setPinConfirmacao] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [colaboradorEncontrado, setColaboradorEncontrado] = useState<ColaboradorPinInfo | null>(
    null,
  )
  const [erroMsg, setErroMsg] = useState<string | null>(null)

  const handleConsultarCpf = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setErroMsg(null)
    const cpfLimpo = limparCpf(cpf)
    if (!cpfLimpo || cpfLimpo.length !== 11) {
      setErroMsg('Digite os 11 números do seu CPF.')
      return
    }

    setCarregando(true)
    try {
      const res = await buscarColaboradorPorCpfParaPonto(cpfLimpo, lojaId)
      if (!res.encontrado || !res.colaborador) {
        setErroMsg(res.mensagemErro || 'Colaborador não localizado nesta loja.')
        return
      }

      setColaboradorEncontrado(res.colaborador)
      if (!res.colaborador.temPin) {
        // PRIMEIRO ACESSO: Sem PIN cadastrado
        setEtapa('primeiro_acesso')
        setPin('')
        setPinConfirmacao('')
      } else {
        // Segundo acesso em diante: Digitar PIN
        setEtapa('pin')
        setPin('')
      }
    } catch (err: unknown) {
      console.error('[MODAL IDENTIFICACAO] Erro ao consultar CPF:', err)
      setErroMsg('Erro ao consultar colaborador. Verifique o CPF ou procure o Gerente.')
    } finally {
      setCarregando(false)
    }
  }

  const handleCriarPinPrimeiroAcesso = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!colaboradorEncontrado) return
    setErroMsg(null)

    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setErroMsg('O PIN deve conter exatamente 4 dígitos numéricos.')
      return
    }

    if (pin !== pinConfirmacao) {
      setErroMsg('A confirmação do PIN não confere com o PIN digitado.')
      return
    }

    setCarregando(true)
    try {
      const res = await cadastrarPinPrimeiroAcesso(
        colaboradorEncontrado.id,
        colaboradorEncontrado.cpf,
        pin,
        pinConfirmacao,
        user?.id,
      )

      if (res.success) {
        toast({
          title: 'PIN criado com sucesso!',
          description:
            'Seu PIN pessoal de 4 dígitos foi registrado. Acessando sua folha de ponto...',
        })
        onColaboradorAutenticado({ ...colaboradorEncontrado, temPin: true })
      } else {
        setErroMsg(res.mensagem || 'Falha ao cadastrar PIN. Procure o Gerente.')
      }
    } catch (err: unknown) {
      console.error('[MODAL IDENTIFICACAO] Erro ao cadastrar PIN:', err)
      setErroMsg('Falha ao cadastrar PIN. Procure o Gerente.')
    } finally {
      setCarregando(false)
    }
  }

  const handleAutenticarPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!colaboradorEncontrado) return
    setErroMsg(null)

    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setErroMsg('O PIN deve conter 4 dígitos numéricos.')
      return
    }

    setCarregando(true)
    try {
      const res = await autenticarColaboradorPin(
        colaboradorEncontrado.id,
        colaboradorEncontrado.cpf,
        pin,
      )

      if (res.autenticado) {
        onColaboradorAutenticado(colaboradorEncontrado)
      } else {
        setErroMsg(res.mensagem || 'PIN incorreto. Tente novamente.')
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setErroMsg(`Erro ao validar PIN: ${msg}`)
    } finally {
      setCarregando(false)
    }
  }

  const handleVoltar = () => {
    setEtapa('cpf')
    setPin('')
    setPinConfirmacao('')
    setErroMsg(null)
  }

  return (
    <Dialog open={aberto} onOpenChange={() => {}}>
      <DialogContent
        className="max-w-md [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-slate-900">
                Ponto Eletrônico — Computador da Loja
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                {lojaNome
                  ? `${lojaNome} • Identificação pessoal`
                  : 'Identificação pessoal do colaborador'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="py-2 text-xs space-y-4">
          {erroMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="leading-tight">{erroMsg}</div>
            </div>
          )}

          {etapa === 'cpf' && (
            <form onSubmit={handleConsultarCpf} className="space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 leading-relaxed">
                Digite seu <span className="font-semibold text-slate-900">CPF</span> para acessar
                sua folha de ponto. No primeiro acesso, você criará seu PIN pessoal de 4 dígitos.
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="input-cpf" className="text-xs font-semibold text-slate-800">
                  CPF do Colaborador *
                </Label>
                <Input
                  id="input-cpf"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  placeholder="000.000.000-00"
                  value={cpf}
                  onChange={(e) => setCpf(formatarCpf(e.target.value))}
                  maxLength={14}
                  className="text-sm font-mono tracking-wider text-center h-10"
                />
              </div>

              <Button
                type="submit"
                disabled={carregando || limparCpf(cpf).length !== 11}
                className="w-full text-xs h-9 bg-slate-900 hover:bg-slate-800 text-white"
              >
                {carregando ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 mr-2 animate-spin" />
                    Consultando...
                  </>
                ) : (
                  <>
                    Continuar
                    <ArrowRight className="w-3.5 h-3.5 ml-2" />
                  </>
                )}
              </Button>
            </form>
          )}

          {etapa === 'primeiro_acesso' && colaboradorEncontrado && (
            <form onSubmit={handleCriarPinPrimeiroAcesso} className="space-y-4">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded text-blue-900 leading-relaxed">
                <div className="font-semibold flex items-center gap-1.5 mb-1 text-blue-950">
                  <UserCheck className="w-4 h-4 text-blue-700" />
                  <span>Primeiro acesso: Crie seu PIN de 4 dígitos</span>
                </div>
                Olá, <span className="font-semibold">{colaboradorEncontrado.nome_completo}</span>!
                Crie um PIN numérico pessoal de 4 dígitos para proteger e abrir somente a sua folha.
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="input-pin-novo" className="text-xs font-semibold text-slate-800">
                    PIN (4 dígitos) *
                  </Label>
                  <Input
                    id="input-pin-novo"
                    type="password"
                    inputMode="numeric"
                    autoFocus
                    placeholder="••••"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    maxLength={4}
                    className="text-base font-mono tracking-widest text-center h-10"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="input-pin-conf" className="text-xs font-semibold text-slate-800">
                    Confirme o PIN *
                  </Label>
                  <Input
                    id="input-pin-conf"
                    type="password"
                    inputMode="numeric"
                    placeholder="••••"
                    value={pinConfirmacao}
                    onChange={(e) =>
                      setPinConfirmacao(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    maxLength={4}
                    className="text-base font-mono tracking-widest text-center h-10"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleVoltar}
                  disabled={carregando}
                  className="w-1/3 text-xs"
                >
                  Voltar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={carregando || pin.length !== 4 || pinConfirmacao.length !== 4}
                  className="w-2/3 text-xs bg-slate-900 hover:bg-slate-800 text-white"
                >
                  {carregando ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Gravando PIN...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                      Confirmar e Acessar
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}

          {etapa === 'pin' && colaboradorEncontrado && (
            <form onSubmit={handleAutenticarPin} className="space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-700 leading-relaxed">
                <div>
                  <span className="font-semibold text-slate-900">Colaborador:</span>{' '}
                  {colaboradorEncontrado.nome_completo}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  CPF: {formatarCpf(colaboradorEncontrado.cpf)}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="input-pin" className="text-xs font-semibold text-slate-800">
                    PIN Pessoal (4 dígitos) *
                  </Label>
                  <span className="text-[11px] text-slate-500">Esqueceu? Solicite ao Gerente</span>
                </div>
                <Input
                  id="input-pin"
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  placeholder="••••"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  maxLength={4}
                  className="text-base font-mono tracking-widest text-center h-10"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleVoltar}
                  disabled={carregando}
                  className="w-1/3 text-xs"
                >
                  Trocar CPF
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={carregando || pin.length !== 4}
                  className="w-2/3 text-xs bg-slate-900 hover:bg-slate-800 text-white"
                >
                  {carregando ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Validando...
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                      Acessar Minha Folha
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
