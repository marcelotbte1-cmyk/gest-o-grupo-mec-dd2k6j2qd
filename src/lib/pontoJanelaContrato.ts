import type { PontoLancamentoDiario, Colaborador } from '@/types'

/**
 * JANELA DE CONTRATO na folha de ponto (dia < admissão ou dia > rescisão):
 * - Dias fora da janela NÃO podem ser preenchidos/editados (frontend e servidor).
 * - Tratamento 'fora do contrato': sem batidas, saldo_dia 0 e destaque visual na
 *   grade, com aviso 'antes da admissão (dd/mm)' / 'após a rescisão (dd/mm)'.
 * - Reabertura por RH NÃO autoriza dia fora do contrato (a janela não tem prazo).
 * - Fonte de verdade: data_admissao/data_rescisao do colaborador; fallback para a
 *   janela do contrato de trabalho (contratos_trabalho) quando o campo estiver vazio.
 *
 * RECONTRATAÇÃO: a data_rescisao só vale se vier do CONTRATO VIGENTE
 * (situacao Ativo/Prorrogado/Efetivado). Colaborador recontratado tem um contrato
 * antigo Rescindido/Inativo com data_rescisao e um contrato novo Ativo SEM
 * data_rescisao — a rescisão do antigo não pode bloquear a folha do atual. Se
 * existe contrato vigente, a rescisão dos contratos antigos é IGNORADA e vale
 * apenas a do vigente (ou nenhuma). Sem contrato vigente, mantém o comportamento
 * anterior (primeira rescisão encontrada no -data_inicio).
 */

export interface JanelaContrato {
  admissao: string // 'YYYY-MM-DD' ou ''
  rescisao: string // 'YYYY-MM-DD' ou ''
}

const soData = (v?: string | null): string => (v ? String(v).split(/[T\s]/)[0] : '')

const SITUACOES_VIGENTES = ['Ativo', 'Prorrogado', 'Efetivado']

/**
 * Aplica a regra de recontratação na lista de contratos (ordenada por -data_inicio):
 * rescisão considerada = a do contrato vigente; contratos antigos sem vigente
 * mantêm o comportamento legado.
 */
export function resolverRescisaoContratos(
  contratos: Array<{ situacao?: string | null; data_rescisao?: string | null }>,
): string {
  let vigente = false
  let rescisaoVigente = ''
  for (const c of contratos || []) {
    const sit = String(c?.situacao || '').trim()
    if (SITUACOES_VIGENTES.includes(sit)) {
      vigente = true
      if (!rescisaoVigente) rescisaoVigente = soData(c?.data_rescisao)
    }
  }
  if (vigente) return rescisaoVigente
  for (const c of contratos || []) {
    const fim = soData(c?.data_rescisao)
    if (fim) return fim
  }
  return ''
}

/**
 * Resolve a janela de contrato a partir do colaborador (expandido) da folha.
 * Fallback: contratos_trabalho do colaborador (data_inicio / data_rescisao).
 */
export async function obterJanelaContratoColaborador(
  colabId?: string,
  colab?: Colaborador | null,
): Promise<JanelaContrato> {
  const janela: JanelaContrato = {
    admissao: soData(colab?.data_admissao),
    rescisao: soData(colab?.data_rescisao),
  }

  if (janela.admissao && janela.rescisao) return janela
  if (!colabId) return janela

  try {
    const pb = (await import('@/lib/pocketbase/client')).default
    const contratos = await pb
      .collection('contratos_trabalho')
      .getFullList<any>({
        filter: `colaborador_id = '${colabId}' && excluido_em = ''`,
        sort: '-data_inicio',
      })
      .catch(() => [])
    for (const c of contratos || []) {
      const ini = soData(c.data_inicio)
      if (!janela.admissao && ini) janela.admissao = ini
    }
    if (!janela.rescisao) {
      janela.rescisao = resolverRescisaoContratos(contratos)
    }
  } catch {
    // fail-open: sem contrato legível, mantém o que o colaborador tem
  }

  return janela
}

/**
 * Dia fora da janela de contrato? ('' em admissao/rescisao = limite aberto)
 */
export function diaForaDaJanelaContrato(dataIso: string, janela: JanelaContrato): boolean {
  const d = soData(dataIso)
  if (!d) return false
  if (janela.admissao && d < janela.admissao) return true
  if (janela.rescisao && d > janela.rescisao) return true
  return false
}

export function rotuloAvisoJanela(dataIso: string, janela: JanelaContrato): string {
  const d = soData(dataIso)
  const fmt = (iso: string) => {
    const p = iso.split('-')
    return p.length === 3 ? `${p[2]}/${p[1]}` : iso
  }
  if (janela.admissao && d && d < janela.admissao) {
    return `Fora do contrato: antes da admissão (${fmt(janela.admissao)})`
  }
  if (janela.rescisao && d && d > janela.rescisao) {
    return `Fora do contrato: após a rescisão (${fmt(janela.rescisao)})`
  }
  return ''
}

/**
 * Aplica o tratamento 'fora do contrato' nos lançamentos: zera batidas e
 * saldos (equivalente ao tipo 'afastado'), marca justificativa e aviso.
 * Mutação local (front) — o servidor repete a mesma normalização no hook.
 */
export function normalizarLancamentosForaDaJanela(
  lancamentos: PontoLancamentoDiario[],
  janela: JanelaContrato,
): { lancamentos: PontoLancamentoDiario[]; houveMudanca: boolean } {
  let houveMudanca = false
  const out = lancamentos.map((l) => {
    if (!diaForaDaJanelaContrato(l.data || '', janela)) return l

    const jaFora =
      l.tipo_dia === 'afastado' && (l.justificativa || '').startsWith('Fora do contrato')
    if (!jaFora) houveMudanca = true

    return {
      ...l,
      tipo_dia: 'afastado' as const,
      eh_folga: false,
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
      justificativa: rotuloAvisoJanela(l.data || '', janela) || 'Fora do contrato',
    }
  })
  return { lancamentos: out, houveMudanca }
}

/**
 * Bloqueio server-side espelhado no front: função pura para validar os payloads
 * enviados a salvarGradePonto — recusa (erro) se algum dia FORA da janela
 * tentar gravar batidas.
 */
export function validarGradeDentroDaJanela(
  lancamentos: PontoLancamentoDiario[],
  janela: JanelaContrato,
): void {
  for (const l of lancamentos) {
    if (!diaForaDaJanelaContrato(l.data || '', janela)) continue
    const temBatida = [
      l.entrada,
      l.saida,
      l.intervalo1_saida,
      l.intervalo1_retorno,
      l.intervalo2_saida,
      l.intervalo2_retorno,
    ].some((v) => Boolean(v && String(v).trim() !== ''))
    if (temBatida) {
      throw new Error(
        `DIA FORA DO CONTRATO: ${soData(l.data)} não pode ser preenchido${
          janela.admissao && soData(l.data) < janela.admissao
            ? ` — antes da admissão (${janela.admissao.split('-').reverse().slice(0, 2).join('/')})`
            : ` — após a rescisão (${janela.rescisao.split('-').reverse().slice(0, 2).join('/')})`
        }.`,
      )
    }
  }
}
