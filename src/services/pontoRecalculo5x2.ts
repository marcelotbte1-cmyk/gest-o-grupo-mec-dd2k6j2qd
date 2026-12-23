import pb from '@/lib/pocketbase/client'
import type { Loja, PontoFolha, PontoLancamentoDiario, TipoJornadaPonto } from '@/types'
import { normalizarEscalaPonto, recalcularEValidarGrade } from '@/lib/pontoCalculos'
import { obterHorarioLoja, listarCampanhas } from '@/services/ponto'
import { obterJanelaContratoColaborador } from '@/lib/pontoJanelaContrato'
import { aplicarLimiteExtrasNoLoteServicos } from '@/lib/pontoLimiteExtrasServicos'
import { comRetry429, esperar } from '@/lib/pontoAutosave'

/**
 * RECALCULO EM LOTE DAS FOLHAS 5x2 (v0.0.1010):
 * para CADA folha de ponto cuja loja atuante é 5x2, recalcula os lançamentos
 * a partir das BATIDAS JÁ GRAVADAS (não altera batidas) com o mesmo motor
 * recalcularEValidarGrade dos caminhos de gravação — a régua vigente por DATA:
 * dias >= 14/12/2026 usam a prevista nova (504min na 8h / 432min na 6h, com
 * intervalo mínimo de 1h na 6h); dias anteriores mantêm a régua antiga
 * (480/240/440/360 e lanche 15–30min). Aplica o truncamento de 2h extras
 * (pontoLimiteExtras) e regava os totais da folha e o Banco de Horas
 * (soma assinada de saldo_dia por banco_tipo + saldo_inicial).
 *
 * PRESERVA em todos os dias: tipos de dia, batidas, justificativas, tipo de
 * atestado, marcações de auditoria — só gravam os campos DERIVADOS que
 * realmente mudaram (prevista, trabalhadas, crédito, débito, saldo, banco,
 * inconsistências). Folhas FECHADAS continuam fechadas: a folha só tem os
 * campos de saldo/total atualizados — status nunca é tocado.
 *
 * Processa folha a folha (uma chamada de leitura + updates só dos dias
 * alterados, com retry 429) para não estourar timeout nem rate limit.
 */

export interface ResumoRecalculo5x2 {
  folhasRecalculadas: number
  folhasSemMudanca: number
  diasAlterados: number
  folhasComErro: { colaborador: string; loja: string; competencia: string; erro: string }[]
}

interface CacheLoja {
  isShopping: boolean
  jornada440: boolean
  sabadoSemLimite: boolean
  horario: Awaited<ReturnType<typeof obterHorarioLoja>>
  campanhas: Awaited<ReturnType<typeof listarCampanhas>>
}

const CAMPOS_NUMERICO_DIA = [
  'jornada_prevista_minutos',
  'horas_trabalhadas_minutos',
  'credito_minutos',
  'debito_minutos',
  'saldo_dia_minutos',
  'horas_justificadas_minutos',
  'horas_compensar_minutos',
] as const

/** Compara o dia recalculado com o gravado: mudou algo da régua numérica? */
function diaMudou(orig: PontoLancamentoDiario, rec: PontoLancamentoDiario): boolean {
  for (const campo of CAMPOS_NUMERICO_DIA) {
    if ((Number(orig[campo]) || 0) !== (Number(rec[campo]) || 0)) return true
  }
  return String(orig.banco_tipo || 'normal') !== String(rec.banco_tipo || 'normal')
}

/** Totais da folha pela MESMA régua do card Banco de Horas / salvarGradePonto. */
function totaisDaGrade(lancamentos: PontoLancamentoDiario[]) {
  let normalMes = 0
  let feriadoMes = 0
  let compensar = 0
  let trabalhado = 0
  let justificado = 0
  for (const p of lancamentos) {
    const sd = Number(p.saldo_dia_minutos) || 0
    if (String(p.banco_tipo || 'normal') === 'feriado') feriadoMes += sd
    else normalMes += sd
    compensar += Number(p.horas_compensar_minutos) || 0
    trabalhado += Number(p.horas_trabalhadas_minutos) || 0
    justificado += Number(p.horas_justificadas_minutos) || 0
  }
  return { normalMes, feriadoMes, compensar, trabalhado, justificado }
}

/**
 * Executa o recálculo em lote. `aoProgresso` é chamado após cada folha
 * (processadas, total, rótulo atual) para alimentar a barra de progresso do
 * modal. Nunca lança por folha: falhas de uma folha entram em folhasComErro e
 * o lote segue.
 */
export async function recalcularFolhas5x2EmLote(opts?: {
  aoProgresso?: (processadas: number, total: number, atual: string) => void
}): Promise<ResumoRecalculo5x2> {
  const resumo: ResumoRecalculo5x2 = {
    folhasRecalculadas: 0,
    folhasSemMudanca: 0,
    diasAlterados: 0,
    folhasComErro: [],
  }

  // 1. Lojas 5x2 (fonte da escala) — folha não tem campo de escala.
  const lojas5x2 = await pb.collection('lojas').getFullList<Loja>({ filter: 'escala_5x2 = true' })
  const lojasPorId = new Map(lojas5x2.map((l) => [l.id as string, l]))
  if (lojas5x2.length === 0) return resumo

  // 2. TODAS as folhas dessas lojas (qualquer competência/status).
  const filtroFolhas = lojas5x2.map((l) => `loja_atuante_id = '${l.id}'`).join(' || ')
  const folhas = await pb.collection('ponto_folhas').getFullList<PontoFolha>({
    filter: filtroFolhas,
    expand: 'colaborador_id,loja_atuante_id',
  })

  const caches = new Map<string, CacheLoja>()
  const cacheJanela = new Map<string, Awaited<ReturnType<typeof obterJanelaContratoColaborador>>>()

  const total = folhas.length
  for (let i = 0; i < total; i++) {
    const folha = folhas[i]
    const colab = folha.expand?.colaborador_id
    const lojaId = String(folha.loja_atuante_id || '')
    const rotulo = `${colab?.nome_completo || folha.titulo || 'Folha'}`
    opts?.aoProgresso?.(i, total, rotulo)

    try {
      let cache = caches.get(lojaId)
      if (!cache) {
        const loja = lojasPorId.get(lojaId)
        if (!loja || !loja.escala_5x2) {
          caches.set(lojaId, {
            isShopping: false,
            jornada440: false,
            sabadoSemLimite: false,
            horario: null,
            campanhas: [],
          })
          continue
        }
        const jornada440 = Boolean(loja.ponto_jornada_440)
        cache = {
          isShopping: loja.local_tipo === 'Loja de Shopping',
          jornada440,
          sabadoSemLimite: jornada440 ? false : Boolean(loja.ponto_sabado_sem_limite),
          horario: await obterHorarioLoja(loja.id as string),
          campanhas: await listarCampanhas(loja.id as string),
        }
        caches.set(lojaId, cache)
      }
      if (!lojasPorId.has(lojaId)) continue

      const lancamentos = await pb
        .collection('ponto_lancamentos_diarios')
        .getFullList<PontoLancamentoDiario>({
          filter: `folha_id = '${folha.id}'`,
          sort: 'dia_ordem,data',
        })
      if (lancamentos.length === 0) {
        resumo.folhasSemMudanca++
        continue
      }

      const escala = normalizarEscalaPonto('5x2')
      const tjRaw = String((colab as any)?.tipo_jornada || folha.tipo_jornada || '8h').trim()
      const tipoJornada = (['6h', '8h', '4h'].includes(tjRaw) ? tjRaw : '8h') as TipoJornadaPonto

      // Janela de contrato (admissão/rescisão) por colaborador, em cache.
      const colabId = String(folha.colaborador_id || '')
      let janela = cacheJanela.get(colabId)
      if (!janela) {
        janela = await obterJanelaContratoColaborador(colabId, colab)
        cacheJanela.set(colabId, janela)
      }
      const sexo = String((colab as any)?.sexo || '').trim() || null

      // MESMO MOTOR dos caminhos de gravação — régua vigente por data.
      const resultado = recalcularEValidarGrade(
        lancamentos,
        tipoJornada,
        cache.isShopping,
        cache.horario,
        cache.campanhas,
        cache.sabadoSemLimite,
        cache.jornada440,
        janela,
        escala,
        sexo,
      )

      // LIMITE DE 2H EXTRAS: mesma régua do autosave/serviços, sem toast.
      const comLimite = aplicarLimiteExtrasNoLoteServicos(resultado.lancamentosAtualizados)

      // Grava SOMENTE os dias cujos campos derivados mudaram (batidas intactas).
      const origPorId = new Map(lancamentos.map((l) => [l.id as string, l] as const))
      const updates: { id: string; payload: Record<string, any> }[] = []
      for (const rec of comLimite) {
        if (!rec?.id) continue
        const orig = origPorId.get(rec.id as string)
        if (!orig) continue
        if (!diaMudou(orig, rec)) continue
        updates.push({
          id: rec.id as string,
          payload: {
            jornada_prevista_minutos: Number(rec.jornada_prevista_minutos) || 0,
            horas_trabalhadas_minutos: Number(rec.horas_trabalhadas_minutos) || 0,
            credito_minutos: Number(rec.credito_minutos) || 0,
            debito_minutos: Number(rec.debito_minutos) || 0,
            saldo_dia_minutos: Number(rec.saldo_dia_minutos) || 0,
            horas_justificadas_minutos: Number(rec.horas_justificadas_minutos) || 0,
            horas_compensar_minutos: Number(rec.horas_compensar_minutos) || 0,
            banco_tipo: rec.banco_tipo || 'normal',
            inconsistencias: rec.inconsistencias || [],
          },
        })
      }

      if (updates.length > 0) {
        await Promise.all(
          updates.map((u) =>
            comRetry429(() =>
              pb.collection('ponto_lancamentos_diarios').update(u.id, u.payload),
            ).catch((err) => {
              console.warn(`Recalculo 5x2: falha ao gravar o dia da folha ${folha.id}:`, err)
            }),
          ),
        )
        resumo.diasAlterados += updates.length
      }

      // Totais da folha (Banco de Horas acumulado = soma assinada + saldo inicial).
      const t = totaisDaGrade(comLimite)
      const saldoNormalNovo = t.normalMes + (Number(folha.saldo_inicial_normal_minutos) || 0)
      const saldoFeriadoNovo = t.feriadoMes + (Number(folha.saldo_inicial_feriado_minutos) || 0)
      const payloadFolha: Record<string, any> = {}
      if ((Number(folha.saldo_normal_minutos) || 0) !== saldoNormalNovo)
        payloadFolha.saldo_normal_minutos = saldoNormalNovo
      if ((Number(folha.saldo_feriado_minutos) || 0) !== saldoFeriadoNovo)
        payloadFolha.saldo_feriado_minutos = saldoFeriadoNovo
      if ((Number(folha.saldo_horas_compensar_minutos) || 0) !== t.compensar)
        payloadFolha.saldo_horas_compensar_minutos = t.compensar
      if ((Number(folha.total_horas_trabalhadas_minutos) || 0) !== t.trabalhado)
        payloadFolha.total_horas_trabalhadas_minutos = t.trabalhado
      if ((Number(folha.total_horas_justificadas_minutos) || 0) !== t.justificado)
        payloadFolha.total_horas_justificadas_minutos = t.justificado
      if (Object.keys(payloadFolha).length > 0) {
        await comRetry429(() =>
          pb.collection('ponto_folhas').update(folha.id as string, payloadFolha),
        )
      }

      if (updates.length > 0 || Object.keys(payloadFolha).length > 0) resumo.folhasRecalculadas++
      else resumo.folhasSemMudanca++
    } catch (err: any) {
      resumo.folhasComErro.push({
        colaborador: rotulo,
        loja: String((folha.expand?.loja_atuante_id as Loja | undefined)?.codigo || ''),
        competencia: `${String(folha.competencia_mes || '').padStart(2, '0')}/${folha.competencia_ano || ''}`,
        erro: String(err?.message || err || 'Falha desconhecida'),
      })
    }

    // Respiro entre folhas para não estourar o rate limit do PocketBase.
    if (i < total - 1) await esperar(150)
  }

  opts?.aoProgresso?.(total, total, '')
  return resumo
}
