import pb from '@/lib/pocketbase/client'
import type { PontoFolha, PontoLancamentoDiario } from '@/types'
import { recalcularEValidarGrade } from '@/lib/pontoCalculos'
import {
  autoMarcarFeriasNaGrade,
  obterPeriodosFeriasColaborador,
  type PeriodoFerias,
} from '@/lib/pontoDiaFuturoFerias'
import { obterHorarioLoja, listarCampanhas, resolverTipoJornadaFolha } from '@/services/ponto'
import { obterJanelaContratoColaborador } from '@/lib/pontoJanelaContrato'

/**
 * SINCRONIA REVERSA DE FÉRIAS (remove/editar período → folhas existentes):
 * desde a 0.0.780 marcar férias grava tipo_dia='ferias' nas folhas (carga,
 * recálculo e gerador de ciclo), mas REMOVER ou EDITAR um período deixava os
 * dias 'ferias' persistidos fora de todo período vigente (caso real: Mayara
 * L02 — período removido/reagendado para 2027/2028 e dias 'ferias' órfãos em
 * folhas de 2026).
 *
 * Dado o colaborador, recalcula TODAS as folhas 'Em preenchimento' cujo
 * intervalo (periodo_inicio..periodo_fim) se sobrepõe a qualquer janela
 * informada (período antigo e/ou novo):
 * - dias hoje gravados 'ferias' que caíram FORA de todo período vigente voltam
 *   para 'trabalho' com jornada prevista e débito recalculados pelo motor —
 *   EXCETO se tiverem batida real (entrada E saída), que se preserva;
 * - dias dentro de período vigente viram 'ferias' (regra da 0.0.780, mesma do
 *   carga/recálculo/gerador — reutiliza autoMarcarFeriasNaGrade);
 * - saldos da folha são regravados com o MESMO critério do salvarGradePonto;
 * - folhas fechadas/assinadas NÃO são tocadas (mesma regra do backfill 0.0.780).
 */

const soData = (v?: string | null): string => (v ? String(v).split(/[T\s]/)[0] : '')

const TEM_BATIDA_REAL = (l: PontoLancamentoDiario): boolean =>
  Boolean(l.entrada && String(l.entrada).trim() !== '' && l.saida && String(l.saida).trim() !== '')

/** Interseção entre o intervalo da folha e qualquer janela [ini,fim]. */
export function folhaSobrepoeJanelas(
  folha: Pick<PontoFolha, 'periodo_inicio' | 'periodo_fim'>,
  janelas: Array<{ inicio: string; fim: string } | null | undefined>,
): boolean {
  const iniFolha = soData(folha.periodo_inicio)
  const fimFolha = soData(folha.periodo_fim)
  if (!iniFolha || !fimFolha) return false
  for (const j of janelas) {
    if (!j) continue
    const ini = soData(j.inicio)
    const fim = soData(j.fim)
    if (!ini || !fim) continue
    if (iniFolha <= fim && ini <= fimFolha) return true
  }
  return false
}

export interface ResultadoSincroniaFerias {
  folhasRecalculadas: number
  diasRevertidos: number
  folhas: Array<{ folhaId: string; competencia: string; diasRevertidos: number }>
  erros: string[]
}

/**
 * Recalcula as folhas 'Em preenchimento' do colaborador que se sobrepõem às
 * janelas informadas (períodos antigos e/ou novo). Se nenhuma janela for
 * passada, recalcula TODAS as folhas 'Em preenchimento' do colaborador.
 * Falhas individuais são acumuladas em `erros` — nunca abortam o lote.
 */
export async function recalcularFolhasAposMudancaFerias(params: {
  colaboradorId: string
  janelasAfetadas?: Array<{ inicio: string; fim: string }>
  usuarioId?: string
}): Promise<ResultadoSincroniaFerias> {
  const resultado: ResultadoSincroniaFerias = {
    folhasRecalculadas: 0,
    diasRevertidos: 0,
    folhas: [],
    erros: [],
  }
  const { colaboradorId, janelasAfetadas, usuarioId } = params
  if (!colaboradorId) return resultado

  // Períodos VIGENTES do banco (pós-mudança) — fonte única da marcação.
  let periodosVigentes: PeriodoFerias[] = []
  try {
    periodosVigentes = await obterPeriodosFeriasColaborador(colaboradorId)
  } catch (errFerias) {
    console.warn('Sincronia de férias: falha ao obter períodos vigentes:', errFerias)
  }

  // Folhas-alvo: SOMENTE 'Em preenchimento' (fechadas/assinadas NÃO tocar).
  const folhas = await pb
    .collection('ponto_folhas')
    .getFullList<PontoFolha>({
      filter: `colaborador_id = '${colaboradorId}' && status = 'Em preenchimento'`,
      expand: 'loja_atuante_id,colaborador_id',
      sort: '-competencia_ano,-competencia_mes',
    })
    .catch(() => [] as PontoFolha[])

  for (const folha of folhas) {
    try {
      // Sem janela informada (ex.: exclusão cujas datas não foram preservadas),
      // toda folha em aberto do colaborador é candidata; com janelas, só as que
      // se sobrepõem ao período antigo e/ou ao novo.
      if (janelasAfetadas && janelasAfetadas.length > 0) {
        const relevantes = janelasAfetadas.filter(
          (j) => j && soData(j.inicio) && soData(j.fim) && soData(j.fim) >= soData(j.inicio),
        )
        if (relevantes.length > 0 && !folhaSobrepoeJanelas(folha, relevantes)) {
          continue
        }
      }

      const lancamentos = await pb
        .collection('ponto_lancamentos_diarios')
        .getFullList<PontoLancamentoDiario>({
          filter: `folha_id = '${folha.id}'`,
          sort: 'dia_ordem,data',
        })
      if (lancamentos.length === 0) continue

      // (1) REVERTE 'ferias' ÓRFÃO: dias gravados 'ferias' que caíram FORA de
      // todo período vigente voltam para 'trabalho' (com dia de domingo →
      // folga semanal, padrão do gerador) — exceto se tiverem batida real
      // (entrada E saída), que se preserva.
      const revertidos: PontoLancamentoDiario[] = []
      let diasRevertidosFolha = 0
      const normalizados = lancamentos.map((l) => {
        if (l.tipo_dia !== 'ferias') return l
        const data = soData(l.data)
        const emPeriodoVigente = periodosVigentes.some(
          (p) => p.inicio && p.fim && data >= p.inicio && data <= p.fim,
        )
        if (emPeriodoVigente) return l
        diasRevertidosFolha++
        if (TEM_BATIDA_REAL(l)) {
          // Trabalhou no dia órfão: preserva as batidas, só limpa o rótulo.
          revertidos.push({
            ...l,
            tipo_dia: 'trabalho',
            eh_folga: false,
            justificativa: '',
          })
          return revertidos[revertidos.length - 1]
        }
        const ehDomingo = l.dia_semana === 'DOM'
        revertidos.push({
          ...l,
          tipo_dia: ehDomingo ? 'folga_semanal' : 'trabalho',
          eh_folga: ehDomingo,
          justificativa: '',
        })
        return revertidos[revertidos.length - 1]
      })

      // (2) REGRA DA 0.0.780 reutilizada: dias dentro de período vigente viram
      // 'ferias' (preservando batida real entrada E saída).
      const { lancamentos: comFerias } = autoMarcarFeriasNaGrade(normalizados, periodosVigentes)

      // (3) MOTOR EXISTENTE recalcula jornada/débito/saldos (mesma cadeia da
      // carga/recálculo da grade).
      const lojaId = folha.loja_atuante_id || ''
      const isShopping = folha.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping'
      const [horario, campanhas, tipoJornada, janelaContratoSync] = await Promise.all([
        lojaId ? obterHorarioLoja(lojaId) : Promise.resolve(null),
        lojaId ? listarCampanhas(lojaId, folha.competencia_ano) : Promise.resolve([]),
        resolverTipoJornadaFolha(folha.id),
        obterJanelaContratoColaborador(
          folha.colaborador_id || '',
          folha.expand?.colaborador_id ?? null,
        ),
      ])
      const recalc = recalcularEValidarGrade(
        comFerias,
        tipoJornada,
        isShopping,
        horario,
        campanhas,
        Boolean(folha.expand?.loja_atuante_id?.ponto_sabado_sem_limite),
        Boolean(folha.expand?.loja_atuante_id?.ponto_jornada_440),
        // JANELA DE CONTRATO: dia fora do contrato nunca recalcado como falta.
        janelaContratoSync,
      )

      // (4) PERSISTE apenas os dias que mudaram (revertidos e/ou viraram férias).
      const porId = new Map(recalc.lancamentosAtualizados.map((l) => [l.id as string, l]))
      let gravouAlgo = false
      for (const original of lancamentos) {
        const novo = porId.get(original.id as string)
        if (!novo) continue
        const mudou =
          (novo.tipo_dia || '') !== (original.tipo_dia || '') ||
          (novo.eh_folga || false) !== (original.eh_folga || false) ||
          (novo.jornada_prevista_minutos || 0) !== (original.jornada_prevista_minutos || 0) ||
          (novo.credito_minutos || 0) !== (original.credito_minutos || 0) ||
          (novo.debito_minutos || 0) !== (original.debito_minutos || 0) ||
          (novo.saldo_dia_minutos || 0) !== (original.saldo_dia_minutos || 0) ||
          (novo.justificativa || '') !== (original.justificativa || '')
        if (!mudou) continue
        gravouAlgo = true
        await pb.collection('ponto_lancamentos_diarios').update(novo.id as string, {
          tipo_dia: novo.tipo_dia || 'trabalho',
          eh_folga:
            novo.tipo_dia === 'folga' ||
            novo.tipo_dia === 'folga_semanal' ||
            novo.tipo_dia === 'folga_banco_horas' ||
            novo.tipo_dia === 'folga_feriado' ||
            novo.tipo_dia === 'folga_compensatoria',
          entrada: novo.entrada || '',
          intervalo1_saida: novo.intervalo1_saida || '',
          intervalo1_retorno: novo.intervalo1_retorno || '',
          intervalo2_saida: novo.intervalo2_saida || '',
          intervalo2_retorno: novo.intervalo2_retorno || '',
          saida: novo.saida || '',
          horas_trabalhadas_minutos: novo.horas_trabalhadas_minutos || 0,
          jornada_prevista_minutos: novo.jornada_prevista_minutos || 0,
          credito_minutos: novo.credito_minutos || 0,
          debito_minutos: novo.debito_minutos || 0,
          saldo_dia_minutos: novo.saldo_dia_minutos || 0,
          horas_justificadas_minutos: novo.horas_justificadas_minutos || 0,
          horas_compensar_minutos: novo.horas_compensar_minutos || 0,
          inconsistencias: novo.inconsistencias || [],
          justificativa: novo.justificativa || '',
        })
      }

      // (5) REGRAVA OS SALDOS da folha com o MESMO critério do salvarGradePonto.
      if (gravouAlgo) {
        let normalMes = 0
        let feriadoMes = 0
        let compensar = 0
        let trabalhado = 0
        let justificado = 0
        for (const item of recalc.lancamentosAtualizados) {
          const sd = item.saldo_dia_minutos || 0
          if ((item.banco_tipo || 'normal') === 'feriado') feriadoMes += sd
          else normalMes += sd
          compensar += item.horas_compensar_minutos || 0
          trabalhado += item.horas_trabalhadas_minutos || 0
          justificado += item.horas_justificadas_minutos || 0
        }
        await pb.collection('ponto_folhas').update(folha.id, {
          saldo_normal_minutos: normalMes + (folha.saldo_inicial_normal_minutos || 0),
          saldo_feriado_minutos: feriadoMes + (folha.saldo_inicial_feriado_minutos || 0),
          saldo_horas_compensar_minutos: compensar,
          total_horas_trabalhadas_minutos: trabalhado,
          total_horas_justificadas_minutos: justificado,
        })

        resultado.folhasRecalculadas++
        resultado.diasRevertidos += diasRevertidosFolha
        resultado.folhas.push({
          folhaId: folha.id,
          competencia: `${folha.competencia_mes}/${folha.competencia_ano}`,
          diasRevertidos: diasRevertidosFolha,
        })

        try {
          const respId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || null
          await pb.collection('auditoria').create({
            usuario_id: respId,
            entidade: 'ponto_folhas',
            registro_id: folha.id,
            campo: 'SINCRONIA REVERSA DE FÉRIAS',
            valor_anterior: '',
            valor_novo: JSON.stringify({
              dias_revertidos: diasRevertidosFolha,
              periodos_vigentes: periodosVigentes,
            }),
            justificativa: `Férias sincronizadas após remoção/edição de período: folha ${folha.competencia_mes}/${folha.competencia_ano} recalculada (${diasRevertidosFolha} dia(s) de 'ferias' fora de período vigente revertido(s)).`,
          })
        } catch (errAud) {
          console.warn('Falha na auditoria da sincronia de férias:', errAud)
        }
      }
    } catch (errFolha: any) {
      resultado.erros.push(
        `Folha ${folha.competencia_mes}/${folha.competencia_ano}: ${String(
          errFolha?.message || errFolha || 'falha ao recalcular',
        )}`,
      )
    }
  }

  return resultado
}
