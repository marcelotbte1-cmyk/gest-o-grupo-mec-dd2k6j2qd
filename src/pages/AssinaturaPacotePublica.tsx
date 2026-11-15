import { useEffect, useState, useRef } from 'react'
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
  ClipboardList,
  ExternalLink,
} from 'lucide-react'
import {
  type RespostaPacotePublico,
  type ItemPacotePublico,
  obterPacotePublicoPorToken,
  assinarPacotePublico,
} from '@/services/pacotesAssinatura'
import { baixarArquivoSimples } from '@/services/holeriteDownloadService'
import { carimbarRubricaEmPdf, bytesParaBase64 } from '@/lib/pdfTexto'

const limparCpf = (v: string) => (v || '').replace(/\D/g, '')

/**
 * Página pública de assinatura conjunta de documentos RH (pacote).
 * O colaborador vê a lista de documentos do pacote e rubrica UMA vez;
 * a rubrica é carimbada em TODOS os PDFs no navegador (pdf-lib) e cada
 * PDF assinado vai para o prontuário (documentos_colaborador) via hook.
 */
export function AssinaturaPacotePublica() {
  const { token } = useParams<{ token: string }>()

  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [pacote, setPacote] = useState<RespostaPacotePublico | null>(null)

  const [cpf, setCpf] = useState('')
  const [nome, setNome] = useState('')
  const [concordo, setConcordo] = useState(false)
  const [temDesenho, setTemDesenho] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [progresso, setProgresso] = useState<string>('')
  const [sucesso, setSucesso] = useState(false)
  const [dadosSucesso, setDadosSucesso] = useState<{
    assinado_em: string
    ip_assinatura: string
    anexados: number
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
        const res = await obterPacotePublicoPorToken(token)
        setPacote(res)
        if (res.pacote.status === 'assinado') {
          setSucesso(true)
          setDadosSucesso({
            assinado_em: res.pacote.assinado_em || '',
            ip_assinatura: res.pacote.ip_assinatura || '',
            anexados: res.itens.filter((i) => i.status === 'assinado').length,
          })
        }
        if (res.pacote.colaborador?.nome_completo) {
          setNome(res.pacote.colaborador.nome_completo)
        }
      } catch (err: any) {
        setErro(err.message || 'Falha ao carregar pacote de assinatura.')
      } finally {
        setCarregando(false)
      }
    }
    carregar()
  }, [token])

  // Setup Canvas
  useEffect(() => {
    if (carregando || erro || sucesso) return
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
  }, [carregando, erro, sucesso])

  const getCoordinates = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    if ('touches' in e) {
      const touch = e.touches[0]
      return { x: touch.clientX - rect.left, y: touch.clientY - rect.top }
    }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    e.preventDefault()
    isDrawing.current = true
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = getCoordinates(e)
    ctx.beginPath()
    ctx.moveTo(x, y)
    setTemDesenho(true)
  }

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing.current) return
    e.preventDefault()
    const ctx = canvasRef.current?.getContext('2d')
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

  const pendentes: ItemPacotePublico[] = pacote?.itens.filter((i) => i.status === 'pendente') || []
  const assinadosItens: ItemPacotePublico[] =
    pacote?.itens.filter((i) => i.status === 'assinado') || []

  const handleAssinar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token || !pacote) return

    const cpfLimpo = limparCpf(cpf)
    if (cpfLimpo.length !== 11) {
      setErro('Informe seu CPF completo (11 dígitos numéricos).')
      return
    }
    if (!concordo) {
      setErro('Você deve concordar com o recebimento e conferência dos documentos.')
      return
    }
    if (!temDesenho) {
      setErro('Faça sua assinatura ou rubrica no quadro antes de confirmar.')
      return
    }
    if (!pendentes.length) {
      setErro('Nenhum documento pendente neste pacote.')
      return
    }

    const canvas = canvasRef.current
    const imagemBase64 = canvas ? canvas.toDataURL('image/png') : ''

    setSalvando(true)
    setErro(null)

    try {
      // 1. Baixa e carimba a rubrica em CADA PDF pendente (no navegador)
      const linhas = [
        `Assinado por: ${nome.trim() || pacote.pacote.colaborador?.nome_completo || 'Colaborador'}`,
        `CPF: ${cpfLimpo.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')}`,
        `Data/Hora: ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} | Sistema Gestão Grupo MeC`,
      ]

      const assinados: Array<{ item_id: string; pdf_base64: string; titulo: string }> = []
      let processados = 0
      for (const item of pendentes) {
        processados++
        setProgresso(`Carimbando documento ${processados} de ${pendentes.length}: ${item.titulo}`)
        if (!item.pdf_original_url) continue
        const resp = await fetch(item.pdf_original_url)
        if (!resp.ok) throw new Error(`Falha ao baixar o PDF do documento "${item.titulo}".`)
        const bytes = new Uint8Array(await resp.arrayBuffer())
        const carimbado = await carimbarRubricaEmPdf(bytes.buffer, imagemBase64, linhas)
        assinados.push({
          item_id: item.id,
          pdf_base64: bytesParaBase64(carimbado),
          titulo: item.titulo,
        })
      }

      if (!assinados.length) {
        throw new Error('Nenhum PDF pôde ser preparado para assinatura.')
      }

      // 2. Envia tudo de uma vez ao hook (rubrica única para todos)
      setProgresso('Registrando assinatura no servidor...')
      const res = await assinarPacotePublico(token, {
        cpf: cpfLimpo,
        nome: nome.trim(),
        imagem_base64: imagemBase64,
        assinados,
      })

      const falhasReais = (res.falhas || []).length
      setSucesso(true)
      setDadosSucesso({
        assinado_em: res.assinado_em || new Date().toISOString(),
        ip_assinatura: res.ip_assinatura || '',
        anexados: res.documentos_anexados ?? assinados.length - falhasReais,
      })
    } catch (err: any) {
      setErro(err.message || 'Erro ao processar assinatura eletrônica.')
    } finally {
      setSalvando(false)
      setProgresso('')
    }
  }

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-slate-700 mx-auto" />
          <p className="text-sm text-slate-600">Carregando documentos para assinatura...</p>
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
          <p className="text-xs text-slate-600">Assinatura Eletrônica Conjunta de Documentos</p>
        </div>

        {erro && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">{erro}</div>
          </div>
        )}

        {sucesso && pacote && (
          <Card className="border-emerald-200 bg-white">
            <CardHeader className="p-4 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
              <CardTitle className="text-base font-bold text-slate-900">
                Documentos Assinados com Sucesso!
              </CardTitle>
              <CardDescription className="text-xs text-slate-600">
                Sua rubrica foi aplicada a todos os documentos e as vias assinadas foram arquivadas
                no sistema da empresa.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 space-y-3 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 rounded-md border space-y-1.5 font-mono text-[11px]">
                <div>
                  <strong className="text-slate-900">Colaborador:</strong>{' '}
                  {pacote.pacote.colaborador?.nome_completo || nome}
                </div>
                <div>
                  <strong className="text-slate-900">Documentos assinados:</strong>{' '}
                  {assinadosItens.length}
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

              {/* Rubrica registrada */}
              {(pacote.pacote.assinatura_imagem_url || true) && (
                <div className="p-3 bg-slate-50 rounded-md border space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-700">
                    <span className="font-medium text-slate-900">Rubrica registrada:</span>
                    <span className="text-emerald-700 font-medium flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> Aplicada a todos os documentos
                    </span>
                  </div>
                  <div className="bg-white border rounded p-2 flex items-center justify-center max-h-24">
                    <img
                      src={pacote.pacote.assinatura_imagem_url || ''}
                      alt="Rubrica do colaborador"
                      className="max-h-20 max-w-full object-contain"
                    />
                  </div>
                </div>
              )}

              {/* Itens assinados com download */}
              <div className="space-y-2 pt-1">
                {assinadosItens.map((item) =>
                  item.pdf_assinado_url ? (
                    <div
                      key={item.id}
                      className="p-2.5 bg-slate-50 border rounded-md flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-[11px] text-slate-800 truncate">{item.titulo}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          asChild
                          className="h-7 text-[11px]"
                        >
                          <a href={item.pdf_assinado_url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="w-3 h-3 mr-1" />
                            Ver PDF
                          </a>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[11px] px-2 text-slate-600 hover:text-slate-900"
                          title="Baixar PDF assinado"
                          onClick={() => {
                            if (item.pdf_assinado_url)
                              baixarArquivoSimples(item.pdf_assinado_url, `${item.titulo}.pdf`)
                          }}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : null,
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {!sucesso && pacote && (
          <form onSubmit={handleAssinar}>
            <Card className="bg-white border-slate-200">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-amber-600" />
                  Pacote de Documentos para Assinatura
                </CardTitle>
                <CardDescription className="text-xs text-slate-600">
                  {pacote.pacote.criado_por_nome
                    ? `Enviado por ${pacote.pacote.criado_por_nome}. `
                    : ''}
                  Você assinará {pendentes.length} documento(s) com UMA única rubrica.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-4 space-y-4">
                {/* Lista de documentos do pacote */}
                <div className="space-y-1.5">
                  {pacote.itens.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-md border flex items-center justify-between gap-2 ${
                        item.status === 'assinado'
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {item.status === 'assinado' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-800 truncate">
                            {item.titulo}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {item.status === 'assinado'
                              ? `Assinado${
                                  item.assinado_em
                                    ? ' em ' + new Date(item.assinado_em).toLocaleString('pt-BR')
                                    : ''
                                }`
                              : 'Pendente de assinatura'}
                          </p>
                        </div>
                      </div>
                      {item.pdf_original_url && item.status === 'pendente' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          asChild
                          className="h-7 text-[11px] shrink-0"
                        >
                          <a href={item.pdf_original_url} target="_blank" rel="noopener noreferrer">
                            <FileText className="w-3 h-3 mr-1" />
                            Conferir
                          </a>
                        </Button>
                      )}
                    </div>
                  ))}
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
                      Assine ou faça sua rubrica UMA vez — vale para todos os documentos acima:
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
                      Declaro para os devidos fins que conferi e recebi todos os documentos listados
                      acima. Concordo que minha rubrica seja aplicada a cada um deles e com o
                      registro do meu IP e carimbo eletrônico de data/hora para validade desta
                      assinatura.
                    </span>
                  </label>
                </div>

                {salvando && progresso && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-800 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    {progresso}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={salvando || !concordo || !temDesenho || pendentes.length === 0}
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
                      Confirmar e Assinar Todos os Documentos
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

export default AssinaturaPacotePublica
