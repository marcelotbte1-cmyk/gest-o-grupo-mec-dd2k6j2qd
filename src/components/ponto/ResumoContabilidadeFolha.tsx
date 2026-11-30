import { useMemo } from 'react'
import type { PontoFolha, PontoLancamentoDiario } from '@/types'
import { minutosParaHora } from '@/lib/pontoCalculos'
import { formatarDataBR } from '@/lib/formatters'

/**
 * Rótulo do tipo de dia para o detalhamento do resumo contábil (texto linear).
 */
function rotuloTipoDia(item: PontoLancamentoDiario): string {
  if (item.tipo_dia === 'falta_injustificada') return 'Falta injustificada'
  return 'Dia sem preenchimento'
}

/**
 * Rótulo da batida parcial (uma batida somente, sem intervalos) para o
 * detalhamento: indica qual batida falta, ex. "entrada 13:40 sem saída".
 */
function rotuloBatidaParcial(item: PontoLancamentoDiario): string {
  const temEntrada = Boolean((item.entrada || '').trim())
  const batida = temEntrada
    ? `entrada ${item.entrada} sem saída`
    : `saída ${item.saida} sem entrada`
  return `Dia passado com batida incompleta — ${batida}`
}

/**
 * Detecta batida PARCIAL (uma batida somente, sem intervalos) — mesmo critério
 * do motor (recalcularEValidarGrade): exatamente uma das batidas entrada/saída
 * preenchida, com todos os intervalos vazios.
 */
function temBatidaParcial(item: PontoLancamentoDiario): boolean {
  const temEntrada = Boolean((item.entrada || '').trim())
  const temSaida = Boolean((item.saida || '').trim())
  return (
    temEntrada !== temSaida &&
    !item.intervalo1_saida &&
    !item.intervalo1_retorno &&
    !item.intervalo2_saida &&
    !item.intervalo2_retorno
  )
}

interface ResumoContabilidadeFolhaProps {
  folha: PontoFolha
  lancamentos: PontoLancamentoDiario[]
  /** HORAS A DESCONTAR do recálculo atual da grade (saldoHorasCompensarMinutos). */
  saldoHorasCompensarMinutos: number
  /** Nome do colaborador (fallback: nome no cadastro expandido). */
  colaboradorNome: string
  /** Código da loja atuante (ex.: 'L04'). */
  lojaCodigo: string
  /** Nome da loja atuante. */
  lojaNome: string
}

/**
 * BLOCO "RESUMO PARA A CONTABILIDADE" — fim da grade da folha de ponto e rodapé
 * da versão impressa (mesmo elemento: no print o CSS compacta o bloco).
 *
 * Lê SEMPRE do saldoHorasCompensarMinutos do recálculo atual (após reabertura ou
 * ajuste o valor reflete automaticamente). Detalha por dia os lançamentos que
 * compõem o total: tipo_dia 'falta_injustificada', dias JÁ PASSADOS em branco e
 * dias JÁ PASSADOS com BATIDA PARCIAL (entrada sem saída, ou saída sem entrada)
 * — o motor também debita a jornada cheia nessas situações
 * (horas_compensar_minutos > 0 do motor). Não altera motor de cálculo, Banco de
 * Horas, repasse do fechamento, prazo de 3 dias, férias nem assinaturas — é
 * somente leitura, texto linear.
 */
export function ResumoContabilidadeFolha({
  folha,
  lancamentos,
  saldoHorasCompensarMinutos,
  colaboradorNome,
  lojaCodigo,
  lojaNome,
}: ResumoContabilidadeFolhaProps) {
  const hojeIso = useMemo(() => {
    const agora = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`
  }, [])

  // Detalhamento por dia: faltas injustificadas, dias passados em branco e dias
  // passados com batida parcial — todos com débito a compensar estampado pelo
  // motor (horas_compensar_minutos > 0).
  const diasDetalhe = useMemo(() => {
    const detalhes: { data: string; diaSemana: string; tipo: string; minutos: number }[] = []
    for (const item of lancamentos) {
      const minutos = item.horas_compensar_minutos || 0
      if (minutos <= 0) continue
      if (item.tipo_dia === 'falta_injustificada') {
        detalhes.push({
          data: item.data || '',
          diaSemana: item.dia_semana || '',
          tipo: rotuloTipoDia(item),
          minutos,
        })
        continue
      }
      // Dia em branco ou com batida parcial só entra quando JÁ PASSOU (dia
      // futuro/hoje em branco ou em andamento é 'aguardando preenchimento' e
      // não é debitável).
      const soData = String(item.data || '').split(/[T\s]/)[0]
      if (soData && soData < hojeIso) {
        detalhes.push({
          data: item.data || '',
          diaSemana: item.dia_semana || '',
          tipo: temBatidaParcial(item) ? rotuloBatidaParcial(item) : rotuloTipoDia(item),
          minutos,
        })
      }
    }
    return detalhes
  }, [lancamentos, hojeIso])

  const temFechamento = Boolean(folha.dados_fechamento)

  // Banco de Horas repassado e saldo pago do fechamento (quando houver).
  const repNormal =
    folha.saldo_repassado_normal_minutos ?? folha.dados_fechamento?.repassado_normal_minutos ?? 0
  const repFeriado =
    folha.saldo_repassado_feriado_minutos ?? folha.dados_fechamento?.repassado_feriado_minutos ?? 0
  const pagNormal =
    folha.saldo_pago_normal_minutos ?? folha.dados_fechamento?.pago_normal_minutos ?? 0
  const pagFeriado =
    folha.saldo_pago_feriado_minutos ?? folha.dados_fechamento?.pago_feriado_minutos ?? 0

  const totalDetalhe = diasDetalhe.reduce((acc, d) => acc + d.minutos, 0)

  return (
    <div
      className="bg-slate-50 border border-slate-300 rounded-lg p-2.5 space-y-1 text-xs text-slate-800 print:space-y-0.5 folha-ponto-resumo-contabilidade"
      data-testid="resumo-contabilidade"
    >
      <div className="font-bold uppercase tracking-wide text-slate-900 border-b border-slate-200 pb-1.5 print:pb-1 text-[13px] print:text-[10px]">
        Resumo para a Contabilidade
      </div>

      {/* Competência (26 a 25) e colaborador + loja */}
      <div className="leading-relaxed print:text-[9px]">
        <span className="font-bold text-slate-900">Competência (26 a 25): </span>
        <span>
          26/{String(folha.competencia_mes === 1 ? 12 : folha.competencia_mes - 1).padStart(2, '0')}
          /{folha.competencia_mes === 1 ? folha.competencia_ano - 1 : folha.competencia_ano} a 25/
          {String(folha.competencia_mes).padStart(2, '0')}/{folha.competencia_ano}
        </span>
      </div>
      <div className="leading-relaxed print:text-[9px]">
        <span className="font-bold text-slate-900">Colaborador: </span>
        <span>{colaboradorNome}</span>
        <span className="font-bold text-slate-900"> • Loja: </span>
        <span>
          {lojaCodigo}
          {lojaNome ? ` — ${lojaNome}` : ''}
        </span>
      </div>

      {/* Horas a Descontar — lê SEMPRE do recálculo atual */}
      <div className="leading-relaxed print:text-[9px]">
        <span className="font-bold text-slate-900">Horas a Descontar: </span>
        <span className="font-mono font-bold">{minutosParaHora(saldoHorasCompensarMinutos)}</span>
      </div>

      {/* Detalhamento por dia (quando há minutos a descontar) */}
      {diasDetalhe.length > 0 && (
        <div className="pt-0.5 print:text-[8.5px]">
          <span className="font-semibold text-slate-900">Detalhamento por dia: </span>
          <span className="block pl-3">
            {diasDetalhe.map((d, i) => (
              <span key={`${d.data}-${i}`} className="block leading-snug">
                {formatarDataBR(d.data)} ({d.diaSemana}) — {d.tipo} — {minutosParaHora(d.minutos)}
              </span>
            ))}
            <span className="block font-semibold pt-0.5">
              Total detalhado: {minutosParaHora(totalDetalhe)}
            </span>
          </span>
        </div>
      )}
      {diasDetalhe.length === 0 && saldoHorasCompensarMinutos > 0 && (
        <div className="pt-0.5 print:text-[8.5px] text-slate-600">
          Sem lançamentos individuais a detalhar — valor consolidado no fechamento da folha.
        </div>
      )}

      {/* Texto fixo exigido */}
      <div className="pt-0.5 text-[11px] print:text-[8.5px] italic text-slate-700 leading-snug">
        Valor já descontado do salário pela contabilidade — NÃO repassar para o Banco de Horas nem
        para a competência seguinte.
      </div>

      {/* Banco de Horas repassado e saldo pago — somente quando houver fechamento */}
      {temFechamento && (
        <div className="pt-1 border-t border-slate-200 space-y-0.5 print:text-[9px]">
          <div className="leading-relaxed">
            <span className="font-bold text-slate-900">Banco de Horas repassado: </span>
            <span className="font-mono font-bold">{minutosParaHora(repNormal, true)}</span>
            <span className="text-slate-600">
              {' '}
              (normal){' '}
              {repFeriado > 0 && (
                <>
                  • <span className="font-mono font-bold">{minutosParaHora(repFeriado, true)}</span>{' '}
                  (dom/feriado)
                </>
              )}
            </span>
          </div>
          {pagNormal < 0 && (
            <div className="leading-relaxed">
              <span className="font-bold text-slate-900">Desconto banco de horas: </span>
              <span className="font-mono font-bold">{minutosParaHora(-pagNormal)}</span>
              <span className="text-slate-600">
                {' '}
                (normal — descontado do salário pela contabilidade)
              </span>
            </div>
          )}
          {pagFeriado < 0 && (
            <div className="leading-relaxed">
              <span className="font-bold text-slate-900">Desconto banco de horas: </span>
              <span className="font-mono font-bold">{minutosParaHora(-pagFeriado)}</span>
              <span className="text-slate-600">
                {' '}
                (dom/feriado — descontado do salário pela contabilidade)
              </span>
            </div>
          )}
          {(pagNormal > 0 || pagFeriado > 0) && (
            <div className="leading-relaxed">
              <span className="font-bold text-slate-900">Saldo pago: </span>
              <span className="font-mono font-bold">{minutosParaHora(pagNormal, true)}</span>
              <span className="text-slate-600">
                {' '}
                (normal){' '}
                {pagFeriado > 0 && (
                  <>
                    •{' '}
                    <span className="font-mono font-bold">{minutosParaHora(pagFeriado, true)}</span>{' '}
                    (dom/feriado)
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
