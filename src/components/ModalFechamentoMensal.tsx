import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  FileCheck2,
  Calendar,
  DollarSign,
  ArrowRight,
  User,
  Building2,
  AlertCircle,
  Clock,
  Sparkles,
} from 'lucide-react'
import type { PontoFolha, PontoLancamentoDiario, DecisaoSaldoRH, TipoJornadaPonto } from '@/types'
import { minutosParaHora } from '@/lib/pontoCalculos'
import {
  validarIntervalosCLTGrade,
  montarMensagemBloqueioIntervalos,
} from '@/lib/pontoIntervaloCLT'
import { formatarDataDDMMAA } from '@/lib/formatters'
import { fecharFolhaPonto, resolverEscala5x2Loja } from '@/services/ponto'
import { listarLancamentosFolha } from '@/services/ponto'
import { toast } from 'sonner'

interface ModalFechamentoMensalProps {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  folha: PontoFolha | null
  usuarioId?: string
  usuarioNome?: string
  isAdmin?: boolean
  onSucesso: (folhaAtualizada: PontoFolha) => void
}

export function ModalFechamentoMensal({
  aberto,
  onOpenChange,
  folha,
  usuarioId,
  usuarioNome,
  isAdmin = false,
  onSucesso,
}: ModalFechamentoMensalProps) {
  // BASE DA DESTINAÇÃO = TOTAL ASSINADO (mesma régua do card "Banco de Horas" do
  // cabeçalho da grade): soma dos saldos dos dias do mês (por banco_tipo) +
  // acumulado anterior (saldo_inicial_*). folha.saldo_normal_minutos sozinho já
  // ficou dessincronizado da soma dos dias (caso real 2:38 contra 2:53) — por
  // isso o total é recalculado aqui dos lançamentos atuais.
  const [lancamentosModal, setLancamentosModal] = useState<PontoLancamentoDiario[]>([])
  const [saldosCarregados, setSaldosCarregados] = useState<boolean>(false)

  useEffect(() => {
    if (!aberto || !folha?.id) {
      setLancamentosModal([])
      setSaldosCarregados(false)
      return
    }
    let vivo = true
    setSaldosCarregados(false)
    listarLancamentosFolha(folha.id)
      .then((ls) => {
        if (vivo) {
          setLancamentosModal(ls)
          setSaldosCarregados(true)
        }
      })
      .catch(() => {
        if (vivo) setSaldosCarregados(true)
      })
    return () => {
      vivo = false
    }
    // folha?.saldo_*_minutos nas dependências: se a grade for recalculada/ajustada
    // com o modal aberto, os saldos vêm da folha persistida e a base do repasse
    // é atualizada (nunca fica presa ao estado de quando o modal foi aberto).
  }, [aberto, folha?.id, folha?.saldo_normal_minutos, folha?.saldo_feriado_minutos])

  const acumuladoNormalMinutos = folha?.saldo_inicial_normal_minutos || 0
  const acumuladoFeriadoMinutos = folha?.saldo_inicial_feriado_minutos || 0
  let mesNormalMinutos = 0
  let mesFeriadoMinutos = 0
  for (const item of lancamentosModal) {
    const saldoDia = item.saldo_dia_minutos || 0
    if (!saldoDia) continue
    if (item.banco_tipo === 'feriado') {
      mesFeriadoMinutos += saldoDia
    } else {
      mesNormalMinutos += saldoDia
    }
  }
  const saldoNormal = saldosCarregados
    ? mesNormalMinutos + acumuladoNormalMinutos
    : folha?.saldo_normal_minutos || 0
  const saldoFeriado = saldosCarregados
    ? mesFeriadoMinutos + acumuladoFeriadoMinutos
    : folha?.saldo_feriado_minutos || 0

  // Decisão para Saldo Normal
  const [decisaoNormal, setDecisaoNormal] = useState<DecisaoSaldoRH>('repassar_integral')
  const [horasRepassarNormalStr, setHorasRepassarNormalStr] = useState<string>('')
  const [horasPagarNormalStr, setHorasPagarNormalStr] = useState<string>('')

  // Decisão para Saldo Feriado / Domingo
  const [decisaoFeriado, setDecisaoFeriado] = useState<DecisaoSaldoRH>('pagar_integral')
  const [horasRepassarFeriadoStr, setHorasRepassarFeriadoStr] = useState<string>('')
  const [horasPagarFeriadoStr, setHorasPagarFeriadoStr] = useState<string>('')

  // Justificativa obrigatória caso seja escolhido "zerar" (descartar saldo)
  const [justificativaDescarte, setJustificativaDescarte] = useState<string>('')

  const [observacoes, setObservacoes] = useState<string>('')
  const [salvando, setSalvando] = useState<boolean>(false)

  // Inicializar valores quando a folha abre
  useEffect(() => {
    if (folha) {
      if (folha.dados_fechamento) {
        setDecisaoNormal(folha.dados_fechamento.decisao_normal || 'repassar_integral')
        setDecisaoFeriado(folha.dados_fechamento.decisao_feriado || 'pagar_integral')
        setHorasRepassarNormalStr(
          folha.dados_fechamento.repassado_normal_minutos !== undefined
            ? (folha.dados_fechamento.repassado_normal_minutos / 60).toFixed(1)
            : '',
        )
        setHorasPagarNormalStr(
          folha.dados_fechamento.pago_normal_minutos !== undefined
            ? (folha.dados_fechamento.pago_normal_minutos / 60).toFixed(1)
            : '',
        )
        setHorasRepassarFeriadoStr(
          folha.dados_fechamento.repassado_feriado_minutos !== undefined
            ? (folha.dados_fechamento.repassado_feriado_minutos / 60).toFixed(1)
            : '',
        )
        setHorasPagarFeriadoStr(
          folha.dados_fechamento.pago_feriado_minutos !== undefined
            ? (folha.dados_fechamento.pago_feriado_minutos / 60).toFixed(1)
            : '',
        )
        setObservacoes(folha.dados_fechamento.observacoes || '')
      } else {
        // Padrão do Grupo MeC: banco normal geralmente repassa integral, feriado 100% vai para pagamento
        setDecisaoNormal('repassar_integral')
        setDecisaoFeriado('pagar_integral')
        setHorasRepassarNormalStr(Math.max(0, saldoNormal / 60).toFixed(1))
        setHorasPagarNormalStr('0')
        setHorasRepassarFeriadoStr('0')
        setHorasPagarFeriadoStr(Math.max(0, saldoFeriado / 60).toFixed(1))
        setObservacoes('')
        setJustificativaDescarte('')
      }
    }
  }, [folha, saldoNormal, saldoFeriado])

  // Lógica de cálculo automático para repasse parcial (Normal)
  const handleMudarRepasseNormal = (valorRepasse: string) => {
    setHorasRepassarNormalStr(valorRepasse)
    const saldoTotalHoras = saldoNormal / 60
    const repasseNum = Number.parseFloat(valorRepasse.replace(',', '.'))
    if (!Number.isNaN(repasseNum)) {
      const diferenca = saldoTotalHoras - repasseNum
      // Para manter a precisão de 1 casa decimal ou 2
      const difFormatada = Number(diferenca.toFixed(2)).toString()
      setHorasPagarNormalStr(difFormatada)
    }
  }

  // Lógica de cálculo automático para repasse parcial (Domingo / Feriado)
  const handleMudarRepasseFeriado = (valorRepasse: string) => {
    setHorasRepassarFeriadoStr(valorRepasse)
    const saldoTotalHoras = saldoFeriado / 60
    const repasseNum = Number.parseFloat(valorRepasse.replace(',', '.'))
    if (!Number.isNaN(repasseNum)) {
      const diferenca = saldoTotalHoras - repasseNum
      const difFormatada = Number(diferenca.toFixed(2)).toString()
      setHorasPagarFeriadoStr(difFormatada)
    }
  }

  // Calcular parcelas em minutos
  const calcularMinutos = (
    decisao: DecisaoSaldoRH,
    saldoTotal: number,
    repassarStr: string,
    pagarStr: string,
  ) => {
    if (decisao === 'repassar_integral') {
      return { repassado: saldoTotal, pago: 0 }
    }
    if (decisao === 'pagar_integral') {
      return { repassado: 0, pago: saldoTotal }
    }
    if (decisao === 'zerar') {
      return { repassado: 0, pago: 0 }
    }
    // Parcial
    const rH = Number.parseFloat(repassarStr.replace(',', '.')) || 0
    const pH = Number.parseFloat(pagarStr.replace(',', '.')) || 0
    return {
      repassado: Math.round(rH * 60),
      pago: Math.round(pH * 60),
    }
  }

  const { repassado: repNormalMin, pago: pagNormalMin } = calcularMinutos(
    decisaoNormal,
    saldoNormal,
    horasRepassarNormalStr,
    horasPagarNormalStr,
  )

  const { repassado: repFerMin, pago: pagFerMin } = calcularMinutos(
    decisaoFeriado,
    saldoFeriado,
    horasRepassarFeriadoStr,
    horasPagarFeriadoStr,
  )

  if (!folha) return null

  const temDescarte = decisaoNormal === 'zerar' || decisaoFeriado === 'zerar'

  const handleConfirmarFechamento = async () => {
    if (!usuarioId) {
      toast.error('Usuário não autenticado para registrar o fechamento.')
      return
    }

    if (temDescarte && !isAdmin) {
      toast.error('Apenas o Administrador pode descartar saldos de folha.')
      return
    }

    if (temDescarte && !justificativaDescarte.trim()) {
      toast.error(
        'Justificativa obrigatória: informe o motivo do descarte de horas para a auditoria.',
      )
      return
    }

    // Validação matemática na divisão parcial: repasse + pagamento = saldo total
    if (decisaoNormal === 'repassar_parcial') {
      const somaNormal = repNormalMin + pagNormalMin
      if (Math.abs(somaNormal - saldoNormal) > 1) {
        toast.error(
          `A soma de repasse (${minutosParaHora(repNormalMin)}) + pagamento (${minutosParaHora(pagNormalMin)}) normal deve fechar exatamente com o saldo (${minutosParaHora(saldoNormal)}).`,
        )
        return
      }
    }

    if (decisaoFeriado === 'repassar_parcial') {
      const somaFer = repFerMin + pagFerMin
      if (Math.abs(somaFer - saldoFeriado) > 1) {
        toast.error(
          `A soma de repasse (${minutosParaHora(repFerMin)}) + pagamento (${minutosParaHora(pagFerMin)}) de dom/fer deve fechar exatamente com o saldo (${minutosParaHora(saldoFeriado)}).`,
        )
        return
      }
    }

    // VALIDAÇÃO CLT DE INTERVALO INTRAJORNADA (bloqueia o fechamento com a mensagem exata por dia)
    try {
      const lancamentosFolha = await listarLancamentosFolha(folha.id)
      // Exceção 6h: o tipo de jornada vem do cadastro do colaborador da folha
      // (expandido); fallback: o da folha.
      const tjColab = String(
        (folha.expand?.colaborador_id as any)?.tipo_jornada || folha.tipo_jornada || '8h',
      ).trim()
      const tipoJornadaFech = (
        tjColab === '6h' || tjColab === '4h' ? tjColab : '8h'
      ) as TipoJornadaPonto
      // VIGÊNCIA 5x2 (14/12/2026): fim do lanche de 30 min na 6h pós-vigência —
      // a validação do modal conhece a escala da loja atuante da folha.
      const bloqueiosIntervalo = validarIntervalosCLTGrade(
        lancamentosFolha,
        tipoJornadaFech,
        resolverEscala5x2Loja(loja as any) ? '5x2' : '12x36',
      )
      if (bloqueiosIntervalo.length > 0) {
        toast.error(
          `BLOQUEIO CLT — INTERVALO INTRAJORNADA INSUFICIENTE: ${montarMensagemBloqueioIntervalos(bloqueiosIntervalo)}`,
          { duration: 10000 },
        )
        return
      }
    } catch (errValid) {
      toast.error(
        (errValid as Error)?.message ||
          'Falha ao carregar lançamentos para validação de intervalo CLT.',
      )
      return
    }

    setSalvando(true)
    try {
      const obsFinal = temDescarte
        ? `[DESCARTE DE SALDO]: ${justificativaDescarte.trim()}${observacoes ? ` | ${observacoes}` : ''}`
        : observacoes

      const atualizada = await fecharFolhaPonto({
        folhaId: folha.id,
        usuarioId,
        usuarioNome: usuarioNome || 'Usuário RH',
        decisaoNormal,
        decisaoFeriado,
        saldoNormalMinutos: saldoNormal,
        saldoFeriadoMinutos: saldoFeriado,
        repassadoNormalMinutos: repNormalMin,
        pagoNormalMinutos: pagNormalMin,
        repassadoFeriadoMinutos: repFerMin,
        pagoFeriadoMinutos: pagFerMin,
        observacoes: obsFinal,
      })

      toast.success(
        'Fechamento mensal registrado com sucesso! Decisão gravada e saldos preparados para o mês seguinte.',
      )
      onSucesso(atualizada)
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao fechar folha:', err)
      toast.error(err.message || 'Falha ao realizar o fechamento mensal da folha.')
    } finally {
      setSalvando(false)
    }
  }

  const colab = folha.expand?.colaborador_id
  const loja = folha.expand?.loja_atuante_id
  const isLojaShopping = loja?.local_tipo === 'Loja de Shopping'

  return (
    <Dialog open={aberto} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base md:text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-amber-600" />
            <span>Passo 2 — Fechamento Mensal da Folha (Ciclo 26 a 25)</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Encerramento do período e destinação dos saldos acumulados de banco de horas (decisão
            exclusiva do RH).
          </DialogDescription>
        </DialogHeader>

        {/* Resumo do Colaborador e Competência */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-xs">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="font-bold text-slate-900 text-sm">
              {colab?.nome_completo || 'Colaborador'}
            </div>
            <div className="font-mono text-slate-600">
              Período: {formatarDataDDMMAA(folha.periodo_inicio)} a{' '}
              {formatarDataDDMMAA(folha.periodo_fim)}
            </div>
          </div>
          <div className="flex items-center gap-3 text-slate-600 flex-wrap">
            <span>
              Cargo: <strong>{colab?.expand?.cargo_id?.nome || 'Não informado'}</strong>
            </span>
            <span>•</span>
            <span>
              Loja:{' '}
              <strong>
                {loja?.codigo} - {loja?.nome}
              </strong>
            </span>
            <span>•</span>
            <span>
              Jornada: <strong>{folha.tipo_jornada}</strong>
            </span>
          </div>
        </div>

        <div className="space-y-5 py-2">
          {/* 1. SEÇÃO SALDO NORMAL */}
          <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  1. Saldo de Horas Normais (Banco Regular)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Horas de seg-sáb decorrentes da jornada padrão contratual
                </p>
              </div>
              <div
                className={`text-base font-bold font-mono ${
                  saldoNormal > 0
                    ? 'text-emerald-600'
                    : saldoNormal < 0
                      ? 'text-red-600'
                      : 'text-slate-600'
                }`}
              >
                {minutosParaHora(saldoNormal, true)} ({((saldoNormal || 0) / 60).toFixed(1)}h)
              </div>
            </div>

            {saldosCarregados && (
              <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2 font-mono">
                Detalhamento — dias do mês {minutosParaHora(mesNormalMinutos, true)} + acumulado
                anterior {minutosParaHora(acumuladoNormalMinutos, true)} = total{' '}
                {minutosParaHora(saldoNormal, true)}
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Decisão do RH:</Label>
              <RadioGroup
                value={decisaoNormal}
                onValueChange={(val) => setDecisaoNormal(val as DecisaoSaldoRH)}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs"
              >
                <div className="flex items-center space-x-2 border rounded-md p-2 hover:bg-slate-50 cursor-pointer">
                  <RadioGroupItem value="repassar_integral" id="r_norm_int" />
                  <label htmlFor="r_norm_int" className="text-xs font-medium cursor-pointer">
                    Repassar <strong>INTEGRAL</strong> p/ mês seguinte
                  </label>
                </div>

                <div className="flex items-center space-x-2 border rounded-md p-2 hover:bg-slate-50 cursor-pointer">
                  <RadioGroupItem value="pagar_integral" id="p_norm_int" />
                  <label htmlFor="p_norm_int" className="text-xs font-medium cursor-pointer">
                    Contabilidade:{' '}
                    <strong>{saldoNormal < 0 ? 'DESCONTAR INTEGRAL' : 'PAGAR INTEGRAL'}</strong>{' '}
                    {saldoNormal < 0 ? '(zera saldo, não entra na folha seguinte)' : '(Zera saldo)'}
                  </label>
                </div>

                <div className="flex items-center space-x-2 border rounded-md p-2 hover:bg-slate-50 cursor-pointer">
                  <RadioGroupItem value="repassar_parcial" id="r_norm_parc" />
                  <label htmlFor="r_norm_parc" className="text-xs font-medium cursor-pointer">
                    Divisão: <strong>Repasse Parcial + Pagamento Parcial</strong>
                  </label>
                </div>

                {/* Opção Zerar/Descartar Saldo restrita EXCLUSIVAMENTE ao Administrador */}
                {isAdmin && (
                  <div className="flex items-center space-x-2 border border-red-200 bg-red-50/40 rounded-md p-2 hover:bg-red-50 cursor-pointer">
                    <RadioGroupItem value="zerar" id="z_norm" />
                    <label
                      htmlFor="z_norm"
                      className="text-xs font-medium cursor-pointer text-red-900"
                    >
                      Descartar saldo (correção/acordo externo)
                      <span className="block text-[10px] text-red-700 font-normal">
                        Exclusivo Administrador • As horas deixarão de existir
                      </span>
                    </label>
                  </div>
                )}
              </RadioGroup>
            </div>

            {/* Aviso explicativo se o Administrador escolher Descartar saldo */}
            {decisaoNormal === 'zerar' && isAdmin && (
              <div className="p-2.5 bg-red-50 border border-red-300 rounded text-xs text-red-900 space-y-1">
                <strong>Atenção Administrador:</strong> As horas do saldo normal deixarão de existir
                sem destino (não serão repassadas nem pagas). A justificativa abaixo é obrigatória e
                será gravada de forma permanente na auditoria.
              </div>
            )}

            {/* Aviso explicativo quando o saldo normal é NEGATIVO e o RH escolhe
                descontar (mesmo value 'pagar_integral' — rótulo muda conforme o sinal) */}
            {decisaoNormal === 'pagar_integral' && saldoNormal < 0 && (
              <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-xs text-amber-900 space-y-1">
                <strong>Desconto em salário:</strong> o saldo negativo de{' '}
                {minutosParaHora(saldoNormal)} será DESCONTADO do salário pela contabilidade, junto
                com as Horas a Descontar (faltas injustificadas). O saldo é zerado e NÃO é repassado
                para a folha seguinte (evita desconto duplo).
              </div>
            )}

            {/* Campos se for Parcial */}
            {decisaoNormal === 'repassar_parcial' && (
              <div className="space-y-2 pt-2 bg-slate-50 p-3 rounded-md border border-slate-200">
                <div className="text-[11px] text-slate-600">
                  Ao digitar as horas a repassar, o saldo a pagar é calculado automaticamente para
                  que repasse + pagamento feche exatamente com o saldo total. As folgas futuras são
                  repassadas ao mês seguinte normalmente. Em saldo negativo, informe valores
                  negativos — a parte negativa resta como desconto parcial em salário.
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Horas a REPASSAR (mês seguinte):
                    </Label>
                    <div className="flex items-center gap-1 mt-1">
                      <Input
                        type="number"
                        step="0.1"
                        value={horasRepassarNormalStr}
                        onChange={(e) => handleMudarRepasseNormal(e.target.value)}
                        placeholder="Ex: 5.0"
                        className="h-8 text-xs font-mono"
                      />
                      <span className="text-xs text-slate-500">horas</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Equivale a {minutosParaHora(repNormalMin)}
                    </div>
                  </div>

                  <div>
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Horas a PAGAR/DESCONTAR (contabilidade):
                    </Label>
                    <div className="flex items-center gap-1 mt-1">
                      <Input
                        type="number"
                        step="0.1"
                        value={horasPagarNormalStr}
                        onChange={(e) => setHorasPagarNormalStr(e.target.value)}
                        placeholder="Ex: 7.0"
                        className="h-8 text-xs font-mono bg-white"
                      />
                      <span className="text-xs text-slate-500">horas</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Equivale a {minutosParaHora(pagNormalMin)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded flex items-center justify-between">
              <span>
                Resultado: Repassar <strong>{minutosParaHora(repNormalMin)}</strong> |{' '}
                {pagNormalMin < 0 ? (
                  <>
                    Descontar <strong>{minutosParaHora(-pagNormalMin)}</strong>
                  </>
                ) : (
                  <>
                    Pagar <strong>{minutosParaHora(pagNormalMin)}</strong>
                  </>
                )}
              </span>
              <span className="font-mono text-slate-400">
                Total:{' '}
                {minutosParaHora(decisaoNormal === 'zerar' ? 0 : repNormalMin + pagNormalMin)}
              </span>
            </div>
          </div>

          {/* 2. SEÇÃO SALDO DOMINGO / FERIADO */}
          <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                  <span>
                    {isLojaShopping
                      ? '2. Saldo Feriados (Banco 100%)'
                      : '2. Saldo Domingos e Feriados (Banco 100%)'}
                  </span>
                  <span className="text-[10px] text-indigo-600 font-semibold">• Separado</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  {isLojaShopping
                    ? 'Horas trabalhadas em feriados (adicional 100%)'
                    : 'Horas trabalhadas em domingos da escala e feriados (adicional 100%)'}
                </p>
              </div>
              <div
                className={`text-base font-bold font-mono ${
                  saldoFeriado > 0
                    ? 'text-indigo-600'
                    : saldoFeriado < 0
                      ? 'text-red-600'
                      : 'text-slate-600'
                }`}
              >
                {minutosParaHora(saldoFeriado, true)} ({((saldoFeriado || 0) / 60).toFixed(1)}h)
              </div>
            </div>

            {saldosCarregados && (
              <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2 font-mono">
                Detalhamento — dias do mês {minutosParaHora(mesFeriadoMinutos, true)} + acumulado
                anterior {minutosParaHora(acumuladoFeriadoMinutos, true)} = total{' '}
                {minutosParaHora(saldoFeriado, true)}
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Decisão do RH:</Label>
              <RadioGroup
                value={decisaoFeriado}
                onValueChange={(val) => setDecisaoFeriado(val as DecisaoSaldoRH)}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs"
              >
                <div className="flex items-center space-x-2 border rounded-md p-2 hover:bg-slate-50 cursor-pointer">
                  <RadioGroupItem value="pagar_integral" id="p_fer_int" />
                  <label htmlFor="p_fer_int" className="text-xs font-medium cursor-pointer">
                    Contabilidade:{' '}
                    <strong>{saldoFeriado < 0 ? 'DESCONTAR INTEGRAL' : 'PAGAR INTEGRAL'}</strong>{' '}
                    {saldoFeriado < 0
                      ? '(zera saldo, não entra na folha seguinte)'
                      : '(Recomendado 100%)'}
                  </label>
                </div>

                <div className="flex items-center space-x-2 border rounded-md p-2 hover:bg-slate-50 cursor-pointer">
                  <RadioGroupItem value="repassar_integral" id="r_fer_int" />
                  <label htmlFor="r_fer_int" className="text-xs font-medium cursor-pointer">
                    Repassar <strong>INTEGRAL</strong> p/ mês seguinte
                  </label>
                </div>

                <div className="flex items-center space-x-2 border rounded-md p-2 hover:bg-slate-50 cursor-pointer">
                  <RadioGroupItem value="repassar_parcial" id="r_fer_parc" />
                  <label htmlFor="r_fer_parc" className="text-xs font-medium cursor-pointer">
                    Divisão: <strong>Repasse Parcial + Pagamento Parcial</strong>
                  </label>
                </div>

                {/* Opção Zerar/Descartar Saldo restrita EXCLUSIVAMENTE ao Administrador */}
                {isAdmin && (
                  <div className="flex items-center space-x-2 border border-red-200 bg-red-50/40 rounded-md p-2 hover:bg-red-50 cursor-pointer">
                    <RadioGroupItem value="zerar" id="z_fer" />
                    <label
                      htmlFor="z_fer"
                      className="text-xs font-medium cursor-pointer text-red-900"
                    >
                      Descartar saldo (correção/acordo externo)
                      <span className="block text-[10px] text-red-700 font-normal">
                        Exclusivo Administrador • As horas deixarão de existir
                      </span>
                    </label>
                  </div>
                )}
              </RadioGroup>
            </div>

            {/* Aviso explicativo se o Administrador escolher Descartar saldo */}
            {decisaoFeriado === 'zerar' && isAdmin && (
              <div className="p-2.5 bg-red-50 border border-red-300 rounded text-xs text-red-900 space-y-1">
                <strong>Atenção Administrador:</strong> As horas do saldo de domingos/feriados
                deixarão de existir sem destino (não serão repassadas nem pagas). A justificativa
                abaixo é obrigatória e será gravada de forma permanente na auditoria.
              </div>
            )}

            {/* Aviso explicativo quando o saldo dom/feriado é NEGATIVO */}
            {decisaoFeriado === 'pagar_integral' && saldoFeriado < 0 && (
              <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-xs text-amber-900 space-y-1">
                <strong>Desconto em salário:</strong> o saldo negativo de{' '}
                {minutosParaHora(saldoFeriado)} será DESCONTADO do salário pela contabilidade, junto
                com as Horas a Descontar. O saldo é zerado e NÃO é repassado para a folha seguinte
                (evita desconto duplo).
              </div>
            )}

            {/* Campos se for Parcial */}
            {decisaoFeriado === 'repassar_parcial' && (
              <div className="space-y-2 pt-2 bg-slate-50 p-3 rounded-md border border-slate-200">
                <div className="text-[11px] text-slate-600">
                  Ao digitar as horas a repassar, o saldo a pagar é calculado automaticamente para
                  que repasse + pagamento feche exatamente com o saldo total. As folgas futuras são
                  repassadas ao mês seguinte normalmente. Em saldo negativo, informe valores
                  negativos — a parte negativa resta como desconto parcial em salário.
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Horas a REPASSAR (mês seguinte):
                    </Label>
                    <div className="flex items-center gap-1 mt-1">
                      <Input
                        type="number"
                        step="0.1"
                        value={horasRepassarFeriadoStr}
                        onChange={(e) => handleMudarRepasseFeriado(e.target.value)}
                        placeholder="Ex: 4.0"
                        className="h-8 text-xs font-mono"
                      />
                      <span className="text-xs text-slate-500">horas</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Equivale a {minutosParaHora(repFerMin)}
                    </div>
                  </div>

                  <div>
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Horas a PAGAR/DESCONTAR (contabilidade 100%):
                    </Label>
                    <div className="flex items-center gap-1 mt-1">
                      <Input
                        type="number"
                        step="0.1"
                        value={horasPagarFeriadoStr}
                        onChange={(e) => setHorasPagarFeriadoStr(e.target.value)}
                        placeholder="Ex: 8.0"
                        className="h-8 text-xs font-mono bg-white"
                      />
                      <span className="text-xs text-slate-500">horas</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Equivale a {minutosParaHora(pagFerMin)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded flex items-center justify-between">
              <span>
                Resultado: Repassar <strong>{minutosParaHora(repFerMin)}</strong> |{' '}
                {pagFerMin < 0 ? (
                  <>
                    Descontar <strong>{minutosParaHora(-pagFerMin)}</strong>
                  </>
                ) : (
                  <>
                    Pagar <strong>{minutosParaHora(pagFerMin)}</strong>
                  </>
                )}
              </span>
              <span className="font-mono text-slate-400">
                Total: {minutosParaHora(decisaoFeriado === 'zerar' ? 0 : repFerMin + pagFerMin)}
              </span>
            </div>
          </div>

          {/* Campo obrigatório de justificativa de descarte se Admin escolheu zerar */}
          {temDescarte && isAdmin && (
            <div className="p-3 bg-red-50 border border-red-300 rounded-md space-y-1.5">
              <Label className="text-xs font-bold text-red-900 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-red-600" />
                <span>Justificativa Obrigatória para Descarte de Saldo (Auditoria Imutável) *</span>
              </Label>
              <Textarea
                rows={2}
                value={justificativaDescarte}
                onChange={(e) => setJustificativaDescarte(e.target.value)}
                placeholder="Informe detalhadamente por que este saldo está sendo descartado (ex.: correção de batidas incorretas, acordo coletivo externo, etc.)..."
                className="text-xs border-red-300 bg-white"
                required
              />
              <p className="text-[10px] text-red-700">
                Esta justificativa será vinculada ao registro imutável na collection de auditoria.
              </p>
            </div>
          )}

          {/* 3. OBSERVAÇÕES & AUDITORIA */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Observações do Fechamento:
            </Label>
            <Textarea
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Descreva eventuais acordos de compensação, alinhamentos com o colaborador ou instruções contábeis..."
              className="text-xs"
            />
            <p className="text-[10px] text-slate-400">
              Esta ação será auditada na collection <code className="font-mono">auditoria</code> com
              o usuário responsável (<strong className="text-slate-600">{usuarioNome}</strong>) e
              data-hora exata.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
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
            type="button"
            size="sm"
            disabled={salvando}
            onClick={handleConfirmarFechamento}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs flex items-center gap-1.5"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>{salvando ? 'Fechando Folha...' : 'Efetivar Fechamento Mensal'}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
