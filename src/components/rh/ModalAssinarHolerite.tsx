import React, { useRef, useState, useEffect } from 'react'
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
import { Loader2, Eraser, CheckCircle2, ShieldCheck, Download, AlertTriangle } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  type Holerite,
  assinarHoleritePorToken,
  limparCpf,
  getUrlArquivoHolerite,
} from '@/services/holerites'

interface ModalAssinarHoleriteProps {
  aberto: boolean
  onClose: () => void
  holerite: Holerite | null
  onAssinadoSucesso: () => void
}

export function ModalAssinarHolerite({
  aberto,
  onClose,
  holerite,
  onAssinadoSucesso,
}: ModalAssinarHoleriteProps) {
  const { toast } = useToast()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isDrawing = useRef(false)

  const [nome, setNome] = useState('')
  const [cpf, setCpf] = useState('')
  const [concordo, setConcordo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [temDesenho, setTemDesenho] = useState(false)

  useEffect(() => {
    if (holerite) {
      setNome(holerite.expand?.colaborador?.nome_completo || '')
      setCpf(holerite.expand?.colaborador?.cpf || '')
      setConcordo(false)
      setTemDesenho(false)
      limparCanvas()
    }
  }, [holerite, aberto])

  // Inicializar canvas e listeners
  useEffect(() => {
    if (!aberto) return
    const timer = setTimeout(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      // Ajustar resolução para nitidez
      const rect = canvas.getBoundingClientRect()
      canvas.width = rect.width * 2
      canvas.height = rect.height * 2
      ctx.scale(2, 2)
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }, 100)
    return () => clearTimeout(timer)
  }, [aberto])

  const getCoordinates = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    if ('touches' in e) {
      const touch = e.touches[0]
      return {
        x: touch.clientX - rect.left,
        y: touch.clientY - rect.top,
      }
    }
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    }
  }

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    e.preventDefault()
    isDrawing.current = true
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { x, y } = getCoordinates(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
    setTemDesenho(true)
  }

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing.current) return
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { x, y } = getCoordinates(e)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const stopDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    e.preventDefault()
    isDrawing.current = false
  }

  const limparCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setTemDesenho(false)
  }

  const handleSalvarAssinatura = async () => {
    if (!holerite) return

    const cpfLimpo = limparCpf(cpf)
    if (cpfLimpo.length !== 11) {
      toast({
        title: 'CPF inválido',
        description: 'Digite o CPF com 11 dígitos para confirmar sua identidade.',
        variant: 'destructive',
      })
      return
    }

    if (!concordo) {
      toast({
        title: 'Declaração obrigatória',
        description: 'Marque a opção confirmando o recebimento e conferência do holerite.',
        variant: 'destructive',
      })
      return
    }

    if (!temDesenho) {
      toast({
        title: 'Assinatura obrigatória',
        description: 'Faça sua assinatura ou rubrica no quadro antes de confirmar.',
        variant: 'destructive',
      })
      return
    }

    const canvas = canvasRef.current
    const imagemBase64 = canvas ? canvas.toDataURL('image/png') : ''

    setSalvando(true)
    try {
      if (!holerite.token_assinatura) {
        throw new Error('Holerite sem token de assinatura. Reenvie o holerite para assinatura.')
      }

      await assinarHoleritePorToken({
        token: holerite.token_assinatura,
        cpf: cpfLimpo,
        nome: nome.trim(),
        imagemBase64,
      })

      toast({
        title: 'Holerite assinado com sucesso!',
        description: 'Sua assinatura eletrônica e o registro de IP foram vinculados ao documento.',
      })

      onAssinadoSucesso()
      onClose()
    } catch (err: any) {
      toast({
        title: 'Erro ao assinar holerite',
        description: err.message || 'Falha ao processar assinatura eletrônica.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  if (!holerite) return null

  const arquivoUrl = getUrlArquivoHolerite(holerite)
  const colabNome = holerite.expand?.colaborador?.nome_completo || 'Colaborador'

  return (
    <Dialog open={aberto} onOpenChange={(open) => !salvando && !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <div className="flex items-center gap-2 text-slate-900">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <DialogTitle className="text-base font-semibold">
              Assinatura Eletrônica do Holerite
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-600">
            {colabNome} — Competência {holerite.competencia}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1 text-xs">
          {/* Visualização rápida do PDF */}
          <div className="p-3 bg-slate-50 border rounded-md flex items-center justify-between">
            <div>
              <p className="font-medium text-slate-800">Documento de Holerite (PDF)</p>
              <p className="text-slate-500 text-[11px]">
                {holerite.arquivo || 'Arquivo vinculado'}
              </p>
            </div>
            {arquivoUrl && (
              <Button
                variant="outline"
                size="sm"
                asChild
                className="h-8 text-xs flex items-center gap-1.5"
              >
                <a href={arquivoUrl} target="_blank" rel="noopener noreferrer" download>
                  <Download className="w-3.5 h-3.5" />
                  Abrir PDF
                </a>
              </Button>
            )}
          </div>

          {/* Dados do Colaborador */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-slate-700">Nome completo</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Seu nome completo"
                className="mt-1 h-8 text-xs"
                disabled={salvando}
              />
            </div>
            <div>
              <Label className="text-xs text-slate-700">CPF do colaborador</Label>
              <Input
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="mt-1 h-8 text-xs"
                disabled={salvando}
              />
            </div>
          </div>

          {/* Quadro de Assinatura */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-xs font-medium text-slate-800">
                Assine ou rubrique no quadro abaixo:
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={limparCanvas}
                disabled={salvando || !temDesenho}
                className="h-6 px-2 text-[11px] text-slate-500 hover:text-slate-900"
              >
                <Eraser className="w-3 h-3 mr-1" />
                Limpar
              </Button>
            </div>

            <div className="border-2 border-slate-300 rounded-md bg-white overflow-hidden touch-none relative h-40">
              <canvas
                ref={canvasRef}
                className="w-full h-full cursor-crosshair block"
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
              />
              {!temDesenho && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center text-slate-300 text-xs select-none">
                  Faça sua assinatura aqui
                </div>
              )}
            </div>
          </div>

          {/* Declaração de aceite */}
          <div className="p-3 bg-slate-50 border rounded-md">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={concordo}
                onChange={(e) => setConcordo(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
                disabled={salvando}
              />
              <span className="text-[11px] text-slate-700 leading-relaxed select-none">
                Declaro que conferi e recebi o demonstrativo de pagamento referente à competência{' '}
                <strong className="text-slate-900 font-semibold">{holerite.competencia}</strong>.
                Estou ciente de que esta assinatura eletrônica registra data, hora e endereço de IP
                para comprovação legal.
              </span>
            </label>
          </div>
        </div>

        <DialogFooter className="pt-2 border-t flex flex-row items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={salvando}
            className="text-xs"
          >
            Cancelar
          </Button>

          <Button
            type="button"
            onClick={handleSalvarAssinatura}
            disabled={salvando || !concordo || !temDesenho}
            className="text-xs bg-slate-900 hover:bg-slate-800 text-white"
          >
            {salvando ? (
              <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 mr-2" />
            )}
            Confirmar Assinatura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
