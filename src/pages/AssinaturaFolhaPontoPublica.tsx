import React, { useState, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import {
  Clock,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Eraser,
  Download,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import pb from '@/lib/pocketbase/client'
import type { PontoFolha, PontoLancamentoDiario } from '@/types'
import { obterFolhaPorTokenAssinatura, registrarAssinaturaEletronica } from '@/services/ponto'
import { formatarDataDDMMAA } from '@/lib/formatters'
import { minutosParaHora } from '@/lib/pontoCalculos'
import { formatarCpf, validarCpf } from '@/lib/capitalizacao'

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

export function AssinaturaFolhaPontoPublica() {
  const { token } = useParams<{ token: string }>()

  const [folha, setFolha] = useState<PontoFolha | null>(null)
  const [lancamentos, setLancamentos] = useState<PontoLancamentoDiario[]>([])
  const [papel, setPapel] = useState<'funcionario' | 'gerente'>('funcionario')
  const [expirado, setExpirado] = useState<boolean>(false)
  const [carregando, setCarregando] = useState<boolean>(true)
  const [erro, setErro] = useState<string | null>(null)

  // Formulário de assinatura
  const [cpf, setCpf] = useState<string>('')
  const [nome, setNome] = useState<string>('')
  const [concordou, setConcordou] = useState<boolean>(false)
  const [temDesenho, setTemDesenho] = useState<boolean>(false)
  const [salvando, setSalvando] = useState<boolean>(false)
  const [sucessoAssinatura, setSucessoAssinatura] = useState<boolean>(false)

  // Canvas para desenhar a rubrica / assinatura manuscrita
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isDrawing = useRef<boolean>(false)

  useEffect(() => {
    async function carregar() {
      if (!token) {
        setErro('Link de assinatura incompleto.')
        setCarregando(false)
        return
      }

      try {
        setCarregando(true)
        const resp = await obterFolhaPorTokenAssinatura(token)
        const f = resp.folha
        if (f) {
          // Resolver URLs de imagem contra pb.baseUrl para evitar rotas relativas
          if (f.assinatura_funcionario_imagem && !f.assinatura_funcionario_imagem_url) {
            f.assinatura_funcionario_imagem_url = pb.files.getUrl(
              f,
              f.assinatura_funcionario_imagem,
            )
          } else if (f.assinatura_funcionario_imagem_url) {
            f.assinatura_funcionario_imagem_url = resolverUrlPocketBase(
              f.assinatura_funcionario_imagem_url,
            )
          }

          if (f.assinatura_gerente_imagem && !f.assinatura_gerente_imagem_url) {
            f.assinatura_gerente_imagem_url = pb.files.getUrl(f, f.assinatura_gerente_imagem)
          } else if (f.assinatura_gerente_imagem_url) {
            f.assinatura_gerente_imagem_url = resolverUrlPocketBase(f.assinatura_gerente_imagem_url)
          }
        }

        setFolha(f)
        setLancamentos(resp.lancamentos)
        setPapel(resp.papel)
        setExpirado(resp.expirado)

        if (resp.papel === 'funcionario') {
          setNome(resp.folha.expand?.colaborador_id?.nome_completo || '')
        } else {
          setNome(resp.folha.expand?.loja_atuante_id?.gerente || '')
        }
      } catch (err: any) {
        setErro(err.message || 'Link inválido ou folha não encontrada.')
      } finally {
        setCarregando(false)
      }
    }

    carregar()
  }, [token])

  const jaAssinou =
    papel === 'funcionario'
      ? Boolean(folha?.assinatura_funcionario_cpf)
      : Boolean(folha?.assinatura_gerente_cpf)

  // Setup do Canvas (mouse + touch)
  useEffect(() => {
    if (carregando || erro || expirado || jaAssinou || sucessoAssinatura) return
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
  }, [carregando, erro, expirado, jaAssinou, sucessoAssinatura])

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

  const termoLegal =
    papel === 'funcionario'
      ? 'Atesto que as informações registradas nesta folha de ponto, foram preenchidas por mim, sendo de minha inteira responsabilidade. Declaro estar ciente da destinação dos saldos descrita acima.'
      : 'Atesto que as informações registradas nesta folha de ponto, assim como o cálculo das horas foram conferidas por mim. Declaro estar ciente da destinação dos saldos descrita acima.'

  const handleAssinar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!folha) return

    const cpfLimpo = cpf.replace(/\D/g, '')
    if (cpfLimpo.length !== 11 || !validarCpf(cpfLimpo)) {
      toast.error('Informe um CPF válido com 11 dígitos.')
      return
    }

    if (!concordou) {
      toast.error('Você deve concordar com o termo de atesto e veracidade para assinar.')
      return
    }

    if (!temDesenho) {
      toast.error('Faça sua assinatura ou rubrica no quadro antes de confirmar.')
      return
    }

    const canvas = canvasRef.current
    const imagemBase64 = canvas ? canvas.toDataURL('image/png') : ''

    setSalvando(true)
    try {
      const atualizada = await registrarAssinaturaEletronica({
        folhaId: folha.id,
        papel,
        cpfDigitado: formatarCpf(cpfLimpo),
        nomeDigitado: nome.trim() || undefined,
        tokenUtilizado: token,
        imagemBase64: imagemBase64 || undefined,
      })

      // Resolver URLs de imagens na folha atualizada
      if (atualizada) {
        if (
          atualizada.assinatura_funcionario_imagem &&
          !atualizada.assinatura_funcionario_imagem_url
        ) {
          atualizada.assinatura_funcionario_imagem_url = pb.files.getUrl(
            atualizada,
            atualizada.assinatura_funcionario_imagem,
          )
        } else if (atualizada.assinatura_funcionario_imagem_url) {
          atualizada.assinatura_funcionario_imagem_url = resolverUrlPocketBase(
            atualizada.assinatura_funcionario_imagem_url,
          )
        }

        if (atualizada.assinatura_gerente_imagem && !atualizada.assinatura_gerente_imagem_url) {
          atualizada.assinatura_gerente_imagem_url = pb.files.getUrl(
            atualizada,
            atualizada.assinatura_gerente_imagem,
          )
        } else if (atualizada.assinatura_gerente_imagem_url) {
          atualizada.assinatura_gerente_imagem_url = resolverUrlPocketBase(
            atualizada.assinatura_gerente_imagem_url,
          )
        }

        // Se a resposta ainda não refletiu a URL imediata, usar o base64 capturado localmente
        if (
          papel === 'funcionario' &&
          !atualizada.assinatura_funcionario_imagem_url &&
          imagemBase64
        ) {
          atualizada.assinatura_funcionario_imagem_url = imagemBase64
        }
        if (papel === 'gerente' && !atualizada.assinatura_gerente_imagem_url && imagemBase64) {
          atualizada.assinatura_gerente_imagem_url = imagemBase64
        }
      }

      setFolha(atualizada)
      setSucessoAssinatura(true)
      toast.success('Assinatura eletrônica e rubrica registradas com sucesso!')
    } catch (err: any) {
      toast.error(err.message || 'Erro ao registrar assinatura eletrônica.')
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center text-xs text-slate-500">
          <Clock className="w-8 h-8 text-indigo-600 animate-spin mx-auto mb-2" />
          Carregando espelho da folha de ponto...
        </div>
      </div>
    )
  }

  if (erro || !folha) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-slate-200 shadow-sm bg-white text-center p-6 space-y-3">
          <AlertTriangle className="w-10 h-10 text-red-500 mx-auto" />
          <h2 className="text-sm font-bold text-slate-800">Não foi possível abrir a folha</h2>
          <p className="text-xs text-slate-500">{erro || 'Link de acesso inválido.'}</p>
        </Card>
      </div>
    )
  }

  if (expirado && !jaAssinou) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-slate-200 shadow-sm bg-white text-center p-6 space-y-3">
          <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="text-sm font-bold text-slate-800">Link Expirado</h2>
          <p className="text-xs text-slate-500">
            Este link seguro de assinatura expirou (validade máxima de 30 dias). Solicite um novo
            link ao setor de Recursos Humanos.
          </p>
        </Card>
      </div>
    )
  }

  const colab = folha.expand?.colaborador_id
  const loja = folha.expand?.loja_atuante_id
  const isLojaShopping = loja?.local_tipo === 'Loja de Shopping'

  const rubricaFuncionarioUrl =
    folha.assinatura_funcionario_imagem_url ||
    (folha.assinatura_funcionario_imagem && folha.id
      ? pb.files.getUrl(folha, folha.assinatura_funcionario_imagem)
      : null)

  const rubricaGerenteUrl =
    folha.assinatura_gerente_imagem_url ||
    (folha.assinatura_gerente_imagem && folha.id
      ? pb.files.getUrl(folha, folha.assinatura_gerente_imagem)
      : null)

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-3 sm:px-6 print:bg-white print:p-0">
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Cabeçalho Topo */}
        <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 print:border-none print:shadow-none print:p-0">
          <div>
            <div className="text-[11px] font-bold text-indigo-700 uppercase tracking-wide">
              Grupo MeC • Recursos Humanos
            </div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
              Assinatura Eletrônica de Folha de Ponto
            </h1>
            <p className="text-xs text-slate-500">
              {folha.titulo} • Portaria MTP nº 671/2021 (Art. 83)
            </p>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="text-xs flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir Espelho
            </Button>
          </div>
        </div>

        {/* Dados do Colaborador - Texto Linear sem balões */}
        <div className="bg-white p-4 rounded-lg border border-slate-200 text-xs space-y-1">
          <div className="font-bold text-slate-900 text-sm">
            {colab?.nome_completo || 'Colaborador'}
          </div>
          <div className="text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              CPF: <strong className="text-slate-700">{colab?.cpf || '---'}</strong>
            </span>
            <span>•</span>
            <span>
              Cargo:{' '}
              <strong className="text-slate-700">
                {colab?.expand?.cargo_id?.nome || 'Não informado'}
              </strong>
            </span>
            <span>•</span>
            <span>
              Loja:{' '}
              <strong className="text-slate-700">
                {loja?.codigo} - {loja?.nome}
              </strong>
            </span>
            <span>•</span>
            <span>
              Jornada:{' '}
              <strong className="text-slate-700">
                {folha.tipo_jornada === '8h' ? '8h / 44h semanais' : '6h / 36h semanais'}
              </strong>
            </span>
          </div>
        </div>

        {/* Grade do Espelho de Ponto (Sem coluna Dia, com Data/Sem) */}
        <Card className="border-slate-200 bg-white shadow-sm overflow-hidden">
          <CardHeader className="p-3 border-b border-slate-100">
            <CardTitle className="text-xs font-bold text-slate-800">
              Espelho das Marcações Diárias (26 a 25)
            </CardTitle>
            <CardDescription className="text-[11px] text-slate-500">
              Confira os horários de entrada, intervalos e saída de cada dia do período.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-semibold text-[10px]">
                    <th className="py-2 px-2">Data/Sem</th>
                    <th className="py-2 px-2 text-center">Entrada</th>
                    <th className="py-2 px-2 text-center">1º Int. S</th>
                    <th className="py-2 px-2 text-center">1º Int. R</th>
                    {folha.tipo_jornada === '8h' && (
                      <>
                        <th className="py-2 px-2 text-center">2º Int. S</th>
                        <th className="py-2 px-2 text-center">2º Int. R</th>
                      </>
                    )}
                    <th className="py-2 px-2 text-center">Saída</th>
                    <th className="py-2 px-2 text-right">Trab.</th>
                    <th className="py-2 px-2 text-right">Prev.</th>
                    <th className="py-2 px-2 text-right">Saldo</th>
                    <th className="py-2 px-2 text-center">Banco</th>
                    <th className="py-2 px-2">Ocorrências / Feriado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lancamentos.map((item, idx) => {
                    const saldoDia = item.saldo_dia_minutos || 0
                    const ehFeriadoNaoTrab = item.tipo_dia === 'feriado_nao_trabalhado'
                    const ehSemHoras =
                      item.eh_folga || item.tipo_dia === 'afastado' || ehFeriadoNaoTrab
                    return (
                      <tr
                        key={item.id || idx}
                        className={
                          item.eh_folga || ehFeriadoNaoTrab
                            ? 'bg-slate-50/80 text-slate-400'
                            : idx % 2 === 0
                              ? 'bg-white'
                              : 'bg-slate-50/40'
                        }
                      >
                        <td className="py-1.5 px-2 font-mono">
                          {formatarDataDDMMAA(item.data)}{' '}
                          <span className="font-bold text-slate-700">{item.dia_semana}</span>
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono">
                          {item.tipo_dia === 'afastado'
                            ? 'AFASTADO'
                            : ehFeriadoNaoTrab
                              ? 'FERIADO'
                              : item.eh_folga
                                ? 'FOLGA'
                                : item.entrada || '--:--'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 font-mono">
                          {item.tipo_dia === 'afastado'
                            ? '--:--'
                            : item.intervalo1_saida || '--:--'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 font-mono">
                          {item.tipo_dia === 'afastado'
                            ? '--:--'
                            : item.intervalo1_retorno || '--:--'}
                        </td>
                        {folha.tipo_jornada === '8h' && (
                          <>
                            <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 font-mono">
                              {item.tipo_dia === 'afastado'
                                ? '--:--'
                                : item.intervalo2_saida || '--:--'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 font-mono">
                              {item.tipo_dia === 'afastado'
                                ? '--:--'
                                : item.intervalo2_retorno || '--:--'}
                            </td>
                          </>
                        )}
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-mono font-medium text-slate-900">
                          {item.tipo_dia === 'afastado'
                            ? 'AFASTADO'
                            : ehFeriadoNaoTrab
                              ? 'FERIADO'
                              : item.eh_folga
                                ? 'FOLGA'
                                : item.saida || '--:--'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-700">
                          {ehSemHoras ? '-' : minutosParaHora(item.horas_trabalhadas_minutos)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-500">
                          {ehSemHoras ? '-' : minutosParaHora(item.jornada_prevista_minutos)}
                        </td>
                        <td
                          className={`border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold ${
                            ehSemHoras
                              ? 'text-slate-400'
                              : saldoDia > 0
                                ? 'text-emerald-700'
                                : saldoDia < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-600'
                          }`}
                        >
                          {ehSemHoras ? '-' : minutosParaHora(saldoDia, true)}
                        </td>
                        <td className="py-1.5 px-2 text-center text-[10px]">
                          {item.banco_tipo === 'feriado'
                            ? isLojaShopping
                              ? 'Feriado'
                              : 'Dom/Fer'
                            : 'Normal'}
                        </td>
                        <td className="py-1.5 px-2 text-[10px] text-slate-500">
                          {item.nome_feriado ? `★ ${item.nome_feriado} ` : ''}
                          {item.justificativa || ''}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Resumo dos Bancos */}
        <div className="bg-white p-3.5 rounded-lg border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            Total Trabalhado:{' '}
            <strong className="font-mono text-slate-900">
              {minutosParaHora(folha.total_horas_trabalhadas_minutos || 0)}
            </strong>
          </div>
          <div>
            Saldo Banco Normal:{' '}
            <strong
              className={`font-mono ${
                (folha.saldo_normal_minutos || 0) >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {minutosParaHora(folha.saldo_normal_minutos || 0, true)}
            </strong>
          </div>
          <div>
            {isLojaShopping ? 'Saldo Feriados (100%): ' : 'Saldo Domingos/Feriados (100%): '}
            {/* FASE 2 (v0.0.979): na 5x2 só feriado gera 100% também em loja de rua; o rótulo é o nome do banco, não a regra do dia */}
            <strong className="font-mono text-indigo-700">
              {minutosParaHora(folha.saldo_feriado_minutos || 0, true)}
            </strong>
          </div>
        </div>

        {/* Bloco de Destinação dos Saldos — Fechamento: ANTES das mensagens de atesto */}
        {(folha.status === 'Fechada' ||
          folha.status === 'Aguardando assinaturas' ||
          Boolean(folha.dados_fechamento) ||
          Boolean(folha.fechado_em)) && (
          <div className="bg-white p-4 rounded-lg border border-slate-200 text-xs space-y-2">
            <div className="font-bold uppercase tracking-wide text-slate-900 border-b border-slate-200 pb-1.5 flex items-center justify-between flex-wrap gap-2">
              <span>Destinação dos Saldos — Fechamento</span>
              <span className="text-[11px] font-normal text-slate-600">
                Data do Fechamento:{' '}
                <strong>
                  {folha.dados_fechamento?.fechado_em || folha.fechado_em
                    ? new Date(
                        folha.dados_fechamento?.fechado_em || folha.fechado_em || '',
                      ).toLocaleString('pt-BR')
                    : '---'}
                </strong>{' '}
                • Decidido por:{' '}
                <strong>
                  {folha.dados_fechamento?.fechado_por_nome ||
                    folha.expand?.fechado_por_id?.name ||
                    folha.expand?.conferido_por_id?.name ||
                    'RH / Administrador'}
                </strong>
              </span>
            </div>

            <div className="space-y-1.5 pt-0.5 leading-relaxed">
              <div>
                <span className="font-bold text-slate-900">Saldo Normal: </span>
                <span>
                  Final de{' '}
                  <strong className="font-mono">
                    {minutosParaHora(
                      folha.dados_fechamento?.saldo_final_normal_minutos !== undefined
                        ? folha.dados_fechamento.saldo_final_normal_minutos
                        : folha.saldo_normal_minutos || 0,
                      true,
                    )}
                  </strong>{' '}
                  — Destino:{' '}
                  {(() => {
                    const rep =
                      folha.saldo_repassado_normal_minutos ??
                      folha.dados_fechamento?.repassado_normal_minutos ??
                      0
                    const pag =
                      folha.saldo_pago_normal_minutos ??
                      folha.dados_fechamento?.pago_normal_minutos ??
                      0
                    const dec = folha.dados_fechamento?.decisao_normal

                    const partes: string[] = []
                    if (rep > 0) partes.push(`repassado ${minutosParaHora(rep)}`)
                    if (pag > 0) partes.push(`pago ${minutosParaHora(pag)}`)
                    // Saldo negativo pago = DESCONTADO do salário pela
                    // contabilidade (não carrega para a folha seguinte).
                    if (pag < 0) partes.push(`descontado ${minutosParaHora(-pag)}`)
                    if (dec === 'zerar' || (rep === 0 && pag === 0)) {
                      partes.push('descartado (saldo zerado)')
                    }
                    return partes.join(' / ') || 'sem destinação registrada'
                  })()}
                </span>
              </div>

              <div>
                <span className="font-bold text-slate-900">
                  {isLojaShopping ? 'Saldo Feriados (100%): ' : 'Saldo Domingos e Feriados: '}
                </span>
                <span>
                  Final de{' '}
                  <strong className="font-mono">
                    {minutosParaHora(
                      folha.dados_fechamento?.saldo_final_feriado_minutos !== undefined
                        ? folha.dados_fechamento.saldo_final_feriado_minutos
                        : folha.saldo_feriado_minutos || 0,
                      true,
                    )}
                  </strong>{' '}
                  — Destino:{' '}
                  {(() => {
                    const rep =
                      folha.saldo_repassado_feriado_minutos ??
                      folha.dados_fechamento?.repassado_feriado_minutos ??
                      0
                    const pag =
                      folha.saldo_pago_feriado_minutos ??
                      folha.dados_fechamento?.pago_feriado_minutos ??
                      0
                    const dec = folha.dados_fechamento?.decisao_feriado

                    const partes: string[] = []
                    if (rep > 0) partes.push(`repassado ${minutosParaHora(rep)}`)
                    if (pag > 0) partes.push(`pago ${minutosParaHora(pag)}`)
                    if (pag < 0) partes.push(`descontado ${minutosParaHora(-pag)}`)
                    if (dec === 'zerar' || (rep === 0 && pag === 0)) {
                      partes.push('descartado (saldo zerado)')
                    }
                    return partes.join(' / ') || 'sem destinação registrada'
                  })()}
                </span>
              </div>

              {(folha.dados_fechamento?.observacoes || folha.observacoes) && (
                <div className="pt-1 text-[11px] text-slate-700 leading-normal border-t border-slate-200">
                  <span className="font-semibold text-slate-900">
                    Justificativa / Observações:{' '}
                  </span>
                  <span>{folha.dados_fechamento?.observacoes || folha.observacoes}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Situação Atual das Assinaturas com exibição das Rubricas Manuscritas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-white p-3.5 rounded-lg border border-slate-200 text-xs space-y-2">
            <span className="font-bold text-slate-800 block">1. Assinatura do Funcionário:</span>
            {folha.assinatura_funcionario_cpf ? (
              <div className="space-y-1.5">
                <div className="text-emerald-700 font-semibold">Assinado Eletronicamente</div>
                <div className="text-[11px] text-slate-600">
                  Nome: {folha.assinatura_funcionario_nome} • CPF:{' '}
                  {folha.assinatura_funcionario_cpf}
                </div>
                <div className="text-[10px] text-slate-500">
                  Data: {new Date(folha.assinatura_funcionario_em || '').toLocaleString('pt-BR')}
                </div>
                {rubricaFuncionarioUrl && (
                  <div className="pt-1 border-t border-slate-100">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block mb-1">
                      Rubrica Manuscrita:
                    </span>
                    <div className="p-2 bg-slate-50 rounded border border-slate-200 flex items-center justify-between gap-2">
                      <img
                        src={rubricaFuncionarioUrl}
                        alt="Rubrica do Funcionário"
                        className="max-h-14 max-w-[180px] object-contain"
                      />
                      <a
                        href={rubricaFuncionarioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Ver
                      </a>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-amber-700 font-medium">Pendente de assinatura</div>
            )}
          </div>

          <div className="bg-white p-3.5 rounded-lg border border-slate-200 text-xs space-y-2">
            <span className="font-bold text-slate-800 block">2. Assinatura da Gerência:</span>
            {folha.assinatura_gerente_cpf ? (
              <div className="space-y-1.5">
                <div className="text-emerald-700 font-semibold">Assinado Eletronicamente</div>
                <div className="text-[11px] text-slate-600">
                  Nome: {folha.assinatura_gerente_nome} • CPF: {folha.assinatura_gerente_cpf}
                </div>
                <div className="text-[10px] text-slate-500">
                  Data: {new Date(folha.assinatura_gerente_em || '').toLocaleString('pt-BR')}
                </div>
                {rubricaGerenteUrl && (
                  <div className="pt-1 border-t border-slate-100">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block mb-1">
                      Rubrica Manuscrita:
                    </span>
                    <div className="p-2 bg-slate-50 rounded border border-slate-200 flex items-center justify-between gap-2">
                      <img
                        src={rubricaGerenteUrl}
                        alt="Rubrica do Gerente"
                        className="max-h-14 max-w-[180px] object-contain"
                      />
                      <a
                        href={rubricaGerenteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Ver
                      </a>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-amber-700 font-medium">Pendente de assinatura</div>
            )}
          </div>
        </div>

        {/* Bloco de Assinatura Se Pendente */}
        {jaAssinou || sucessoAssinatura ? (
          <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-5 text-center text-xs space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <h3 className="text-sm font-bold text-emerald-900">
              Sua assinatura foi registrada com sucesso!
            </h3>
            <p className="text-emerald-700 max-w-md mx-auto">
              Obrigado pela confirmação. Sua rubrica e os dados de auditoria foram vinculados de
              forma definitiva à folha de ponto conforme a legislação vigente.
            </p>
          </div>
        ) : (
          <Card className="border-indigo-200 bg-white shadow-md print:hidden">
            <CardHeader className="p-4 border-b border-slate-100">
              <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-700" />
                <span>
                  Confirmar e Assinar Eletronicamente como{' '}
                  {papel === 'funcionario' ? 'Funcionário' : 'Gerente'}
                </span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                A assinatura eletrônica simples acompanhada de rubrica tem validade jurídica e
                dispensa papel.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <form onSubmit={handleAssinar} className="space-y-4 text-xs">
                {/* Termo Legal de Atesto */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1">
                  <span className="font-bold text-slate-800 text-[11px] uppercase">
                    Atesto de Conformidade
                  </span>
                  <p className="italic text-slate-700 text-xs leading-relaxed bg-white p-2.5 rounded border border-slate-200">
                    "{termoLegal}"
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                      Nome Completo *
                    </Label>
                    <Input
                      type="text"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Nome completo do signatário"
                      className="h-8 text-xs font-medium"
                      required
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-slate-700 mb-1 block">
                      Confirmação do CPF (digite seu CPF) *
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
                  </div>
                </div>

                {/* Quadro de Assinatura / Rubrica Manuscrita */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">
                      Desenhe sua assinatura ou rubrica (obrigatório) *
                    </Label>
                    {temDesenho && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={limparCanvas}
                        className="h-6 px-2 text-[11px] text-slate-500 hover:text-red-600 flex items-center gap-1"
                      >
                        <Eraser className="w-3 h-3" />
                        Limpar
                      </Button>
                    )}
                  </div>
                  <div className="border-2 border-dashed border-slate-300 rounded-lg p-1 bg-white focus-within:border-indigo-500">
                    <canvas
                      ref={canvasRef}
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={startDrawing}
                      onTouchMove={draw}
                      onTouchEnd={stopDrawing}
                      className="w-full h-32 touch-none cursor-crosshair rounded bg-slate-50/50"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Use o dedo no celular ou o mouse no computador para desenhar sua rubrica.
                  </p>
                </div>

                <div className="flex items-start gap-2 pt-1">
                  <Checkbox
                    id="concordo-publico"
                    checked={concordou}
                    onCheckedChange={(v) => setConcordou(Boolean(v))}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor="concordo-publico"
                    className="text-[11px] text-slate-600 leading-tight cursor-pointer"
                  >
                    Declaro que li e concordo com o atesto acima, confirmando a autenticidade de
                    todos os registros e cálculos desta folha de ponto.
                  </Label>
                </div>

                <Button
                  type="submit"
                  disabled={salvando || !concordou || !temDesenho}
                  className="w-full sm:w-auto bg-indigo-700 hover:bg-indigo-800 text-white text-xs px-6 h-9"
                >
                  <ShieldCheck className="w-4 h-4 mr-1.5" />
                  {salvando ? 'Registrando assinatura...' : 'Assinar Folha de Ponto'}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
