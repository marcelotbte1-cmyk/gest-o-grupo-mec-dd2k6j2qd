import pb from '@/lib/pocketbase/client'
import type { PontoLancamentoDiario } from '@/types'

/**
 * DIA FUTURO + FÉRIAS na folha de ponto (espelha o padrão de pontoJanelaContrato):
 * - Dia com data > hoje NÃO pode ser preenchido (campo bloqueado na grade,
 *   recusa 400 no hook ponto_bloqueio.js e erro no serviço): nasce/permanece
 *   sem batidas e sem saldo.
 * - Dia dentro de período de férias (ferias_eventos inicio_realizado/fim_realizado;
 *   fallback ferias_periodos periodo1/2/3 com datas gravadas) nasce tipo_dia 'ferias',
 *   sem batidas, jornada_prevista/saldo 0 e campo BLOQUEADO para todos os
 *   perfis (funcionário, gerente, RH e Admin) — mesmo tratamento de 'afastado'.
 */

export interface PeriodoFerias {
  inicio: string // 'YYYY-MM-DD'
  fim: string // 'YYYY-MM-DD'
  origem: 'evento' | 'periodo'
}

export const ROTULO_DIA_FUTURO = 'Dia futuro: só é possível preencher hoje ou dias passados'

const soData = (v?: string | null): string => (v ? String(v).split(/[T\s]/)[0] : '')
const fmt = (iso: string) => {
  const p = iso.split('-')
  return p.length === 3 ? `${p[2]}/${p[1]}` : iso
}

/** Data de HOJE no fuso local, 'YYYY-MM-DD' */
export function hojeIso(): string {
  const h = new Date()
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(
    h.getDate(),
  ).padStart(2, '0')}`
}

/** Dia com data estritamente futura? */
export function diaFuturo(dataIso: string): boolean {
  const d = soData(dataIso)
  return Boolean(d) && d > hojeIso()
}

export function rotuloAvisoDiaFuturo(): string {
  return ROTULO_DIA_FUTURO
}

export function rotuloAvisoFerias(p: PeriodoFerias): string {
  return `Férias (${fmt(p.inicio)} a ${fmt(p.fim)})`
}

/** Aviso do período de férias que contém a data ('' se não está em férias). */
export function diaEmFerias(dataIso: string, periodos: PeriodoFerias[]): string {
  const d = soData(dataIso)
  if (!d) return ''
  for (const p of periodos) {
    if (p.inicio && p.fim && d >= p.inicio && d <= p.fim) return rotuloAvisoFerias(p)
  }
  return ''
}

/**
 * Períodos de férias do colaborador: ferias_eventos (inicio_realizado/fim_realizado),
 * com fallback para ferias_periodos (periodo1/2/3_inicio/fim) sempre que não houver
 * evento — independente da situação do período (caso real: 'Dentro do prazo' com
 * férias 16-30/11 gravadas e NENHUM evento em ferias_eventos).
 */
export async function obterPeriodosFeriasColaborador(colabId?: string): Promise<PeriodoFerias[]> {
  if (!colabId) return []
  const periodos: PeriodoFerias[] = []

  try {
    // ferias_eventos NÃO tem colaborador_id (campo de ferias_periodos): resolve
    // pelos períodos do colaborador e depois consulta os eventos por periodo_id
    // IN (...). PocketBase não aceita IN com lista vazia — pula a consulta quando
    // o colaborador não tem períodos. Falha da busca não quebra a folha (fail-open).
    const periodosColab = await pb
      .collection('ferias_periodos')
      .getFullList<{ id: string }>({
        filter: `colaborador_id = '${colabId}'`,
        sort: 'periodo1_inicio',
      })
      .catch(() => [])
    const idsPeriodos = (periodosColab || []).map((p) => p.id).filter(Boolean)
    if (idsPeriodos.length === 0) return []
    const eventos = await pb
      .collection('ferias_eventos')
      .getFullList<any>({
        filter: `(${idsPeriodos.map((id) => `periodo_id = '${id}'`).join(' || ')})`,
        sort: 'inicio_realizado',
      })
      .catch(() => [])
    for (const ev of eventos || []) {
      const ini = soData(ev.inicio_realizado)
      const fim = soData(ev.fim_realizado)
      if (ini && fim && fim >= ini) periodos.push({ inicio: ini, fim, origem: 'evento' })
    }
  } catch {
    /* fail-open */
  }

  if (periodos.length > 0) return periodos

  try {
    const regs = await pb
      .collection('ferias_periodos')
      .getFullList<any>({
        filter: `colaborador_id = '${colabId}'`,
        sort: 'periodo1_inicio',
      })
      .catch(() => [])
    for (const p of regs || []) {
      for (let i = 1; i <= 3; i++) {
        const ini = soData(p[`periodo${i}_inicio`])
        const fim = soData(p[`periodo${i}_fim`])
        if (ini && fim && fim >= ini) periodos.push({ inicio: ini, fim, origem: 'periodo' })
      }
    }
  } catch {
    /* fail-open */
  }

  return periodos
}

const temBatidaLancamento = (l: PontoLancamentoDiario): boolean =>
  [
    l.entrada,
    l.saida,
    l.intervalo1_saida,
    l.intervalo1_retorno,
    l.intervalo2_saida,
    l.intervalo2_retorno,
  ].some((v) => Boolean(v && String(v).trim() !== ''))

/** Zera batidas/saldos do lançamento (mutação local, padrão 'afastado'). */
export function zerarBatidasLancamento(
  l: PontoLancamentoDiario,
  justificativa: string,
): PontoLancamentoDiario {
  return {
    ...l,
    entrada: '',
    intervalo1_saida: '',
    intervalo1_retorno: '',
    intervalo2_saida: '',
    intervalo2_retorno: '',
    saida: '',
    horas_trabalhadas_minutos: 0,
    jornada_prevista_minutos: 0,
    credito_minutos: 0,
    debito_minutos: 0,
    saldo_dia_minutos: 0,
    horas_justificadas_minutos: 0,
    horas_compensar_minutos: 0,
    inconsistencias: [],
    justificativa,
  }
}

/**
 * ITEM 3 — FÉRIAS POR PERÍODO AUTO-MARCADAS NA FOLHA (0.0.766):
 * todo dia dentro de um período de férias (início/fim inclusivos) vira
 * tipo_dia 'ferias' AUTOMATICAMENTE na carga/recálculo — dia em branco, sem
 * débito e sem falta, mesmo que o dia já esteja gravado como
 * falta_injustificada ("dia passado sem preenchimento"). SOBRESCREVE o
 * tipo existente. EXCEÇÃO: dia que JÁ TEM entrada E saída reais preserva as
 * batidas (trabalhou nas férias) e volta na lista de revisão.
 * O cálculo do tipo 'ferias' NÃO muda (já correto no motor, migração 0224).
 */
export function autoMarcarFeriasNaGrade(
  lancamentos: PontoLancamentoDiario[],
  periodosFerias: PeriodoFerias[],
): { lancamentos: PontoLancamentoDiario[]; alterados: boolean; diasTrabalhadosFerias: string[] } {
  let alterados = false
  const diasTrabalhadosFerias: string[] = []

  // SINCRONIA REVERSA: reflete SEMPRE os períodos vigentes carregados do banco
  // naquela carga — se o período foi removido/editado, dias 'ferias' órfãos
  // (fora de todo período vigente) voltam a 'trabalho'/'folga_semanal' ao
  // recarregar, preservando batida real (entrada E saída). Com NENHUM período
  // vigente, todo 'ferias' persistido é órfão.
  if (periodosFerias.length === 0) {
    const revertido = lancamentos.map((l) => {
      if (l.tipo_dia !== 'ferias') return l
      const temEntrada = Boolean(l.entrada && String(l.entrada).trim() !== '')
      const temSaida = Boolean(l.saida && String(l.saida).trim() !== '')
      if (temEntrada && temSaida) {
        // Trabalhou no dia órfão: preserva as batidas, só limpa o rótulo.
        alterados = true
        return { ...l, tipo_dia: 'trabalho' as const, eh_folga: false, justificativa: '' }
      }
      const ehDomingo = l.dia_semana === 'DOM'
      alterados = true
      return {
        ...l,
        tipo_dia: (ehDomingo ? 'folga_semanal' : 'trabalho') as PontoLancamentoDiario['tipo_dia'],
        eh_folga: ehDomingo,
        justificativa: '',
      }
    })
    return { lancamentos: revertido, alterados, diasTrabalhadosFerias }
  }

  const out = lancamentos.map((l) => {
    const aviso = diaEmFerias(l.data || '', periodosFerias)
    if (!aviso) {
      // Dia 'ferias' fora de todo período vigente: órfão — reverte (regra acima),
      // preservando batida real (entrada E saída).
      if (l.tipo_dia === 'ferias') {
        const temEntrada = Boolean(l.entrada && String(l.entrada).trim() !== '')
        const temSaida = Boolean(l.saida && String(l.saida).trim() !== '')
        if (temEntrada && temSaida) {
          alterados = true
          diasTrabalhadosFerias.push(soData(l.data))
          return { ...l, tipo_dia: 'trabalho' as const, eh_folga: false, justificativa: '' }
        }
        const ehDomingo = l.dia_semana === 'DOM'
        alterados = true
        return {
          ...l,
          tipo_dia: (ehDomingo ? 'folga_semanal' : 'trabalho') as PontoLancamentoDiario['tipo_dia'],
          eh_folga: ehDomingo,
          justificativa: '',
        }
      }
      return l
    }
    if (l.tipo_dia === 'ferias') return l
    const temEntrada = Boolean(l.entrada && String(l.entrada).trim() !== '')
    const temSaida = Boolean(l.saida && String(l.saida).trim() !== '')
    if (temEntrada && temSaida) {
      // Trabalhou durante as férias: preserva as batidas e alerta para revisão
      diasTrabalhadosFerias.push(soData(l.data))
      return l
    }
    alterados = true
    return {
      ...zerarBatidasLancamento(l, aviso),
      tipo_dia: 'ferias' as const,
      eh_folga: true,
      inconsistencias: [],
    }
  })
  return { lancamentos: out, alterados, diasTrabalhadosFerias }
}

/**
 * Normaliza a grade local: dias futuros perdem batidas (sem justificativa de
 * estado novo — o dia permanece do tipo que estava, apenas vazio); dias de
 * férias viram tipo 'ferias' zerados com o aviso 'Férias (dd/mm a dd/mm)'.
 * Retorna a grade normalizada e o erro a recusar, se alguma batida foi enviada
 * para dia futuro ou dia de férias (o front mostra e o servidor repete).
 */
export function normalizarLancamentosDiaFuturoEFerias(
  lancamentos: PontoLancamentoDiario[],
  periodosFerias: PeriodoFerias[],
  recusarBatidas: boolean,
): { lancamentos: PontoLancamentoDiario[]; erro: string } {
  let erro = ''
  const out = lancamentos.map((l) => {
    const avisoFerias = diaEmFerias(l.data || '', periodosFerias)
    if (avisoFerias) {
      const jaFerias = l.tipo_dia === 'ferias' && !temBatidaLancamento(l)
      if (!jaFerias) {
        if (recusarBatidas && temBatidaLancamento(l) && !erro) {
          erro = `DIA EM PERÍODO DE FÉRIAS: ${soData(l.data)} — ${avisoFerias}. O dia não pode ser preenchido.`
        }
        return {
          ...zerarBatidasLancamento(l, avisoFerias),
          tipo_dia: 'ferias' as const,
          eh_folga: true,
        }
      }
      return l
    }
    if (diaFuturo(l.data || '')) {
      if (temBatidaLancamento(l)) {
        if (recusarBatidas && !erro) {
          erro = `DIA FUTURO: ${soData(l.data)} — ${ROTULO_DIA_FUTURO}.`
        }
        return zerarBatidasLancamento(l, l.justificativa || '')
      }
    }
    return l
  })
  return { lancamentos: out, erro }
}
