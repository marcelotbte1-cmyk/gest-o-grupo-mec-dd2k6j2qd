import React, { useEffect, useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  FileText,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Download,
  Eraser,
  Loader2,
  Clock,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import {
  type Holerite,
  obterHoleritePorToken,
  assinarHoleritePorToken,
  limparCpf,
  getUrlArquivoHolerite,
} from '@/services/holerites'
import {
  formatarNomeDownloadHolerite,
  baixarArquivoSimples,
  baixarHoleriteComAssinatura,
} from '@/services/holeriteDownloadService'

/**
 * Resolve qualquer URL (relativa ou absoluta) contra a base do PocketBase
 */
function resolverUrlPocketBase(url?: string | null): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  const base = (pb.baseUrl || '').replace(/\/+$/, '')
  const caminho = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${base}${caminho}`
}

export function AssinaturaHoleritePublica() {
  const { token } = useParams<{ token: string }>()

  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [expirado, setExpirado] = useState(false)
  const [holerite, setHolerite] = useState<
    (Holerite & { arquivo_url?: string | null; assinatura_imagem_url?: string | null }) | null
  >(null)
  const [baixandoPdf, setBaixandoPdf] = useState(false)

  const [cpf, setCpf] = useState('')
  const [nome, setNome] = useState('')
  const [concordo, setConcordo] = useState(false)
  const [temDesenho, setTemDesenho] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [sucesso, setSucesso] = useState(false)
  const [dadosSucesso, setDadosSucesso] = useState<{
    assinado_em: string
    ip_assinatura: string
  } | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isDrawing = useRef(false)

  useEffect(() => {
    if (!token) {
      setErro('Token de assinatura não fornecido.')
      setCarregando(false)
      return
    }

    const carregar = async () => {
      setCarregando(true)
      setErro(null)
      try {
        const res = await obterHoleritePorToken(token)
        const h = res.holerite
        if (h) {
          // Garantir URLs resolvidas contra a base URL do cliente PocketBase
          const resolvedArquivo = getUrlArquivoHolerite(h) || resolverUrlPocketBase(h.arquivo_url)
          const resolvedAssinatura =
            resolverUrlPocketBase(h.assinatura_imagem_url) ||
            (h.assinatura_imagem && h.id ? pb.files.getUrl(h, h.assinatura_imagem) : null)

          h.arquivo_url = resolvedArquivo
          h.assinatura_imagem_url = resolvedAssinatura
        }
        setHolerite(h)
        setExpirado(res.expirado)
        if (res.holerite?.expand?.colaborador?.nome_completo) {
          setNome(res.holerite.expand.colaborador.nome_completo)
        }
        if (res.holerite?.status === 'assinado') {
          setSucesso(true)
          setDadosSucesso({
            assinado_em: res.holerite.assinado_em || '',
            ip_assinatura: res.holerite.ip_assinatura || '',
          })
        }
      } catch (err: any) {
        setErro(err.message || 'Falha ao carregar holerite. Link inválido ou expirado.')
      } finally {
        setCarregando(false)
      }
    }

    carregar()
  }, [token])

  // Setup Canvas
  useEffect(() => {
    if (carregando || erro || expirado || sucesso) return
    const timer = setTimeout(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const rect = canvas.getBoundingClientRect()
      canvas.width = rect.width * 2
      canvas.height = rect.height * 2
      ctx.scale(2, 2)
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
    }, 150)
    return () => clearTimeout(timer)
  }, [carregando, erro, expirado, sucesso])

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

  const handleAssinar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return

    const cpfLimpo = limparCpf(cpf)
    if (cpfLimpo.length !== 11) {
      setErro('Informe seu CPF completo (11 dígitos numéricos).')
      return
    }

    if (!concordo) {
      setErro('Você deve concordar com o recebimento e conferência do holerite.')
      return
    }

    if (!temDesenho) {
      setErro('Faça sua assinatura ou rubrica no quadro antes de confirmar.')
      return
    }

    const canvas = canvasRef.current
    const imagemBase64 = canvas ? canvas.toDataURL('image/png') : ''

    setSalvando(true)
    setErro(null)

    try {
      const res = await assinarHoleritePorToken({
        token,
        cpf: cpfLimpo,
        nome: nome.trim(),
        imagemBase64,
      })

      // Atualizar objeto local de holerite com o novo status
      if (holerite) {
        setHolerite({
          ...holerite,
          status: 'assinado',
          assinado_em: res.assinado_em,
          ip_assinatura: res.ip_assinatura,
          assinatura_nome: nome.trim(),
          assinatura_cpf: cpfLimpo.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
          assinatura_imagem_url: imagemBase64 || holerite.assinatura_imagem_url,
        })
      }

      setSucesso(true)
      setDadosSucesso({
        assinado_em: res.assinado_em,
        ip_assinatura: res.ip_assinatura,
      })
    } catch (err: any) {
      setErro(err.message || 'Erro ao processar assinatura eletrônica.')
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-slate-700 mx-auto" />
          <p className="text-sm text-slate-600">Carregando holerite para assinatura...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center">
      <div className="w-full max-w-lg space-y-4">
        {/* Cabeçalho */}
        <div className="text-center space-y-1">
          <div className="flex items-center justify-center gap-2">
            <ShieldCheck className="w-6 h-6 text-emerald-600" />
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Gestão Grupo MeC</h1>
          </div>
          <p className="text-xs text-slate-600">Assinatura Eletrônica de Holerite / Contracheque</p>
        </div>

        {erro && !sucesso && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">{erro}</div>
          </div>
        )}

        {expirado && !sucesso && (
          <Card className="border-amber-200 bg-amber-50">
            <CardHeader className="p-4 text-center">
              <Clock className="w-8 h-8 text-amber-600 mx-auto mb-2" />
              <CardTitle className="text-sm font-semibold text-amber-900">
                Link de assinatura expirado
              </CardTitle>
              <CardDescription className="text-xs text-amber-700">
                Este link perdeu a validade. Entre em contato com o RH da sua loja para solicitar o
                reenvio do holerite.
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        {sucesso && holerite && (
          <Card className="border-emerald-200 bg-white">
            <CardHeader className="p-4 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
              <CardTitle className="text-base font-bold text-slate-900">
                Holerite Assinado com Sucesso!
              </CardTitle>
              <CardDescription className="text-xs text-slate-600">
                Sua via foi devidamente arquivada no sistema da empresa.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-3 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 rounded-md border space-y-1.5 font-mono text-[11px]">
                <div>
                  <strong className="text-slate-900">Colaborador:</strong>{' '}
                  {holerite.expand?.colaborador?.nome_completo || nome}
                </div>
                <div>
                  <strong className="text-slate-900">Competência:</strong> {holerite.competencia}
                </div>
                <div>
                  <strong className="text-slate-900">Data e Hora:</strong>{' '}
                  {dadosSucesso?.assinado_em
                    ? new Date(dadosSucesso.assinado_em).toLocaleString('pt-BR')
                    : new Date().toLocaleString('pt-BR')}
                </div>
                <div>
                  <strong className="text-slate-900">Endereço IP:</strong>{' '}
                  {dadosSucesso?.ip_assinatura || 'Registrado no servidor'}
                </div>
                <div>
                  <strong className="text-slate-900">Status:</strong> Arquivado e imutável
                </div>
              </div>

              {/* Imagem da assinatura capturada (rubrica) */}
              {holerite.assinatura_imagem_url && (
                <div className="p-3 bg-slate-50 rounded-md border space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-700">
                    <span className="font-medium text-slate-900">Rubrica registrada:</span>
                    <span className="text-emerald-700 font-medium flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> Autenticada
                    </span>
                  </div>
                  <div className="bg-white border rounded p-2 flex items-center justify-center max-h-24">
                    <img
                      src={holerite.assinatura_imagem_url}
                      alt="Rubrica do colaborador"
                      className="max-h-20 max-w-full object-contain"
                    />
                  </div>
                </div>
              )}

              {/* Botões de Ação na tela de sucesso: Ver PDF e Baixar PDF */}
              <div className="space-y-2 pt-1">
                {holerite.arquivo_url && (
                  <Button type="button" variant="outline" className="w-full text-xs h-9" asChild>
                    <a href={holerite.arquivo_url} target="_blank" rel="noopener noreferrer">
                      <FileText className="w-3.5 h-3.5 mr-2" />
                      Ver PDF do Holerite
                    </a>
                  </Button>
                )}

                {holerite.arquivo_url && (
                  <Button
                    type="button"
                    className="w-full text-xs h-9 bg-slate-900 hover:bg-slate-800 text-white"
                    disabled={baixandoPdf}
                    onClick={async () => {
                      if (!holerite.arquivo_url) return
                      setBaixandoPdf(true)
                      try {
                        await baixarHoleriteComAssinatura({
                          holerite,
                          colaborador: holerite.expand?.colaborador,
                          arquivoUrl: holerite.arquivo_url,
                          assinaturaUrl: holerite.assinatura_imagem_url,
                        })
                      } catch (err) {
                        console.warn('Falha no download avançado com carimbo, usando direto:', err)
                        const nomeDoc = formatarNomeDownloadHolerite(
                          holerite,
                          holerite.expand?.colaborador,
                        )
                        await baixarArquivoSimples(holerite.arquivo_url, nomeDoc)
                      } finally {
                        setBaixandoPdf(false)
                      }
                    }}
                  >
                    {baixandoPdf ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                        Preparando PDF...
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 mr-2" />
                        Baixar Holerite (PDF)
                      </>
                    )}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {!sucesso && !expirado && holerite && (
          <form onSubmit={handleAssinar}>
            <Card className="bg-white border-slate-200">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900">
                  Holerite da Competência {holerite.competencia}
                </CardTitle>
                <CardDescription className="text-xs text-slate-600">
                  Loja: {holerite.expand?.loja?.nome || holerite.expand?.loja?.codigo || 'Empresa'}
                </CardDescription>
              </CardHeader>

              <CardContent className="p-4 space-y-4">
                {/* Visualizar holerite */}
                <div className="p-3 bg-slate-50 border rounded-md flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-5 h-5 text-slate-500 shrink-0" />
                    <div>
                      <p className="text-xs font-medium text-slate-800">
                        {holerite.arquivo || 'Holerite.pdf'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Abra o arquivo para conferir seus proventos e descontos
                      </p>
                    </div>
                  </div>
                  {holerite.arquivo_url && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        asChild
                        className="h-8 text-xs"
                      >
                        <a href={holerite.arquivo_url} target="_blank" rel="noopener noreferrer">
                          <FileText className="w-3.5 h-3.5 mr-1" />
                          Ver PDF
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs px-2 text-slate-600 hover:text-slate-900"
                        title="Baixar arquivo PDF"
                        disabled={baixandoPdf}
                        onClick={async () => {
                          if (!holerite.arquivo_url) return
                          setBaixandoPdf(true)
                          try {
                            const nomeDoc = formatarNomeDownloadHolerite(
                              holerite,
                              holerite.expand?.colaborador,
                            )
                            await baixarArquivoSimples(holerite.arquivo_url, nomeDoc)
                          } finally {
                            setBaixandoPdf(false)
                          }
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Identificação */}
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-700">Seu Nome Completo</Label>
                    <Input
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Nome do colaborador"
                      className="mt-1 h-8 text-xs"
                      disabled={salvando}
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-medium text-slate-700">
                      Seu CPF (confirmação de identidade)
                    </Label>
                    <Input
                      value={cpf}
                      onChange={(e) => setCpf(e.target.value)}
                      placeholder="000.000.000-00"
                      className="mt-1 h-8 text-xs font-mono"
                      disabled={salvando}
                      required
                    />
                  </div>
                </div>

                {/* Quadro de assinatura */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label className="text-xs font-medium text-slate-800">
                      Assine ou faça sua rubrica no quadro abaixo:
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

                  <div className="border-2 border-slate-300 rounded-md bg-white overflow-hidden touch-none relative h-44">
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

                {/* Termo e Aceite */}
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
                      Declaro para os devidos fins que conferi e recebi o valor e os detalhes
                      constantes no holerite da competência{' '}
                      <strong className="text-slate-900">{holerite.competencia}</strong>. Concordo
                      com o registro do meu IP e carimbo eletrônico de data/hora para validade desta
                      assinatura.
                    </span>
                  </label>
                </div>

                <Button
                  type="submit"
                  disabled={salvando || !concordo || !temDesenho}
                  className="w-full h-10 text-xs bg-slate-900 hover:bg-slate-800 text-white font-medium"
                >
                  {salvando ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Gravando assinatura eletrônica...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      Confirmar e Assinar Holerite
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </form>
        )}

        <div className="text-center text-[11px] text-slate-500">
          Gestão Grupo MeC • Plataforma Segura de Recursos Humanos
        </div>
      </div>
    </div>
  )
}
