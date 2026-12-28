import pb from '@/lib/pocketbase/client'
import type { PontoLancamentoDiario } from '@/types'
import { aplicarLimiteExtrasSaida, type ResultadoTruncamentoExtras } from '@/lib/pontoLimiteExtras'

/** 'HH:MM' → minutos do dia; inválido/vazio = null. */
const horaParaMinutosSeguro = (v: string | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** Duração de um intervalo (saída→retorno, com virada de meia-noite); 0 se incompleto. */
const diffIntervalo = (saida?: string, retorno?: string): number => {
  const s = horaParaMinutosSeguro(saida)
  const r = horaParaMinutosSeguro(retorno)
  if (s === null || r === null) return 0
  let dur = r - s
  if (dur < 0) dur += 24 * 60
  return dur
}

/**
 * Autosave da folha de ponto — utilitários de debounce/coalescing e retry 429.
 *
 * Contexto: com a folha aberta em várias máquinas ao mesmo tempo, o autosave
 * antigo gravava TODOS os registros da grade a cada disparo e estourava o rate
 * limit do PocketBase (429 Too Many Requests), recusando gravações sem feedback
 * ("preenchi e não salvou"). Aqui ficam:
 * - a detecção de registros REALMENTE alterados desde a última gravação
 *   (coalescing por registro: muitas digitações viram um único update);
 * - o retry automático com backoff (1s, 3s, 8s) quando o servidor responde 429.
 */

/** Campos que disparam gravação do registro (os derivados são recalculados deles). */
const CAMPOS_COMPARAVEIS: (keyof PontoLancamentoDiario)[] = [
  'tipo_dia',
  'tipo_atestado',
  'atestado_dias',
  'atestado_referencia',
  'horas_justificadas_minutos',
  'horas_compensar_minutos',
  'eh_feriado',
  'nome_feriado',
  'feriado_opcao',
  'eh_folga',
  'entrada',
  'intervalo1_saida',
  'intervalo1_retorno',
  'intervalo2_saida',
  'intervalo2_retorno',
  'saida',
]

const igual = (a: unknown, b: unknown) => {
  const va = a === undefined || a === null ? '' : a
  const vb = b === undefined || b === null ? '' : b
  return va === vb
}

/**
 * Ids dos lançamentos cujo conteúdo difere do snapshot da última gravação
 * bem-sucedida. Registros sem id (ainda não criados) são ignorados — o fluxo
 * atual sempre cria a grade completa ao abrir a folha.
 */
export function idsLancamentosAlterados(
  atuais: PontoLancamentoDiario[],
  base: PontoLancamentoDiario[],
): string[] {
  const mapaBase = new Map<string, PontoLancamentoDiario>()
  for (const b of base) {
    if (b?.id) mapaBase.set(b.id, b)
  }
  const ids: string[] = []
  for (const item of atuais) {
    if (!item?.id) continue
    const ref = mapaBase.get(item.id)
    if (!ref) {
      ids.push(item.id)
      continue
    }
    const mudou = CAMPOS_COMPARAVEIS.some((campo) => !igual(item[campo], ref[campo]))
    if (mudou) ids.push(item.id)
  }
  return ids
}

/** Atrasos entre tentativas quando o servidor recusa com 429 (rate limit). */
export const ATRASOS_RETRY_429_MS = [1000, 3000, 8000]

export function ehErro429(erro: unknown): boolean {
  const e = erro as any
  const status = Number(e?.status || e?.response?.status || 0)
  if (status === 429) return true
  return /\b429\b|too many requests/i.test(String(e?.message || e?.response?.message || ''))
}

export function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Executa a operação repetindo em 1s, 3s e 8s enquanto o erro for 429.
 * Outros erros (400 Dia trancado, validações CLT, rede fora etc.) NÃO são
 * retentados — sobem imediatamente para o tratamento existente.
 */
export async function comRetry429<T>(
  fn: () => Promise<T>,
  aoRetentar?: (tentativa: number) => void,
): Promise<T> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await fn()
    } catch (erro) {
      if (tentativa >= ATRASOS_RETRY_429_MS.length || !ehErro429(erro)) throw erro
      aoRetentar?.(tentativa + 1)
      await esperar(ATRASOS_RETRY_429_MS[tentativa])
    }
  }
}

/**
 * Payload de um dia da grade para o endpoint de lote (mesmos campos do update
 * individual — o hook ponto_bloqueio.js valida cada gravação no servidor).
 */
export function payloadDiaLote(item: PontoLancamentoDiario): Record<string, any> {
  const comEstampa = comEstampaPreenchidoEm(item)
  const tipoDiaNormalizado = comEstampa.tipo_dia || (comEstampa.eh_folga ? 'folga' : 'trabalho')
  return {
    id: item.id,
    tipo_dia: tipoDiaNormalizado,
    tipo_atestado: item.tipo_atestado || '',
    atestado_dias: item.atestado_dias || 0,
    atestado_referencia: item.atestado_referencia || '',
    horas_justificadas_minutos: item.horas_justificadas_minutos || 0,
    horas_compensar_minutos: item.horas_compensar_minutos || 0,
    eh_feriado: Boolean(item.eh_feriado),
    nome_feriado: item.nome_feriado || '',
    feriado_opcao: item.feriado_opcao || 'pagar_100',
    eh_folga: tipoDiaNormalizado === 'folga',
    entrada: item.entrada || '',
    intervalo1_saida: item.intervalo1_saida || '',
    intervalo1_retorno: item.intervalo1_retorno || '',
    intervalo2_saida: item.intervalo2_saida || '',
    intervalo2_retorno: item.intervalo2_retorno || '',
    saida: item.saida || '',
    horas_trabalhadas_minutos: item.horas_trabalhadas_minutos || 0,
    jornada_prevista_minutos: item.jornada_prevista_minutos || 0,
    credito_minutos: item.credito_minutos || 0,
    debito_minutos: item.debito_minutos || 0,
    saldo_dia_minutos: item.saldo_dia_minutos || 0,
    banco_tipo: item.banco_tipo || 'normal',
    inconsistencias: item.inconsistencias || [],
    justificativa: item.justificativa || '',
    preenchido_em: comEstampa.preenchido_em || '',
  }
}

const TEM_BATIDA = (item: PontoLancamentoDiario): boolean =>
  Boolean(
    (item.entrada || '').trim() ||
    (item.saida || '').trim() ||
    (item.intervalo1_saida || '').trim() ||
    (item.intervalo1_retorno || '').trim() ||
    (item.intervalo2_saida || '').trim() ||
    (item.intervalo2_retorno || '').trim(),
  )

/**
 * ESTAMPA preenchido_em do dia: o campo é a base do prazo de 3 dias corridos (ponto_bloqueio.js).
 * O set do servidor dentro do onRecordUpdate NÃO persiste nesta JSVM (prova
 * real: nenhuma linha da base tinha preenchido_em) — por isso o FRONT passa a
 * enviar a estampa no payload na primeira gravação em que o dia ganha batida.
 * - estampa já existente no item: reenviada intacta (o servidor nunca sobrescreve);
 * - dia com batida e SEM estampa: estampado com AGORA (primeiro preenchimento);
 * - dia sem batida: sem estampa (só batida marca preenchimento).
 */
export function comEstampaPreenchidoEm(
  item: PontoLancamentoDiario,
  agora: Date = new Date(),
): PontoLancamentoDiario {
  if (!item?.id) return item
  const estampa = String(item.preenchido_em || '').trim()
  if (estampa) return item
  if (!TEM_BATIDA(item)) return item
  return { ...item, preenchido_em: agora.toISOString() }
}

/** Resultado do endpoint de lote: ids gravados + dias recusados com motivo. */
export interface ResultadoLotePonto {
  ok: boolean
  gravados: { id: string }[]
  falhados: { id: string; mensagem: string }[]
}

/**
 * LIMITE DURO DE 2H EXTRAS DIÁRIAS (v0.0.1000) — integrado SOMENTE no autosave
 * da grade (preenchimento ao vivo). Antes de gravar, cada dia do lote é medido
 * pelo critério do motor (batidas − intervalos, banco_tipo 'feriado' compara
 * contra a prevista PADRÃO como na validação 'extra_excessiva' de
 * pontoCalculos.ts): trabalhado > prevista + 120min ⇒ a SAÍDA é truncada para o
 * horário exato de 2h extras (relativa às batidas reais do dia, preservando os
 * intervalos), e o item devolvido já vai com os totais do dia recalculados
 * (horas_trabalhadas/credito/debito/saldo) para o banco nunca registrar mais de
 * 2h extras. Feriado com destino 'folga_extra' é poupado (descanso remunerado
 * é outra regra). Os dias NÃO alterados aqui passam intactos.
 * Usado por FolhaPontoGrade no autosave e no retry manual.
 */
export function aplicarLimiteExtrasNoLote(itens: PontoLancamentoDiario[]): {
  itens: PontoLancamentoDiario[]
  avisos: Map<string, ResultadoTruncamentoExtras>
} {
  const avisos = new Map<string, ResultadoTruncamentoExtras>()
  const novos = itens.map((item) => {
    if (!item || !item.id) return item
    // Feriado não trabalhado: dia zerado (sem batidas, sem jornada) — nada a truncar.
    if (item.tipo_dia === 'feriado_nao_trabalhado') return item
    // Feriado trabalhado com folga extra não tem limite de extras (o dia é
    // descanso remunerado — o motor trata como banco 'feriado' com crédito integral).
    if (item.feriado_opcao === 'folga_extra') return item
    const prevista = Number(item.jornada_prevista_minutos || 0)
    const trabalhado = Number(item.horas_trabalhadas_minutos || 0)
    const resultado = aplicarLimiteExtrasSaida(item, prevista, trabalhado)
    if (!resultado?.truncado) return item
    const ajustado: PontoLancamentoDiario = { ...item, saida: resultado.saida }
    const eMin = horaParaMinutosSeguro(ajustado.entrada)
    const sMin = horaParaMinutosSeguro(ajustado.saida)
    const i1 = diffIntervalo(ajustado.intervalo1_saida, ajustado.intervalo1_retorno)
    const i2 = diffIntervalo(ajustado.intervalo2_saida, ajustado.intervalo2_retorno)
    if (eMin !== null && sMin !== null) {
      let bruto = sMin - eMin
      if (bruto < 0) bruto += 24 * 60
      const trabalhadoAjustado = Math.max(0, bruto - i1 - i2)
      ajustado.horas_trabalhadas_minutos = trabalhadoAjustado
      if (prevista > 0 && trabalhadoAjustado > 0) {
        const diferenca = trabalhadoAjustado - prevista
        ajustado.credito_minutos = Math.max(0, diferenca)
        ajustado.debito_minutos = diferenca < 0 ? Math.abs(diferenca) : 0
        ajustado.saldo_dia_minutos = diferenca
      }
    }
    return ajustado
  })
  return { itens: novos, avisos }
}

/** Gravação individual de um dia (fallback quando a rota de lote não existe). */
export function gravarDiaIndividual(item: PontoLancamentoDiario): Promise<PontoLancamentoDiario> {
  return pb
    .collection('ponto_lancamentos_diarios')
    .update<PontoLancamentoDiario>(item.id as string, payloadDiaLote(item))
}

/**
 * SALVAR EM LOTE: envia TODOS os dias alterados de uma folha numa ÚNICA
 * requisição (POST {baseUrl}/backend/v1/ponto/batch), com retry exponencial
 * (1s, 3s, 8s) quando o servidor recusa com 429 (rate limit). No servidor cada
 * dia passa pelos hooks ponto_bloqueio.js (janela de contrato, dia futuro,
 * férias, tranca 3 dias corridos); um dia recusado NÃO aborta o lote — volta no array
 * 'falhados' com {id, mensagem} e os demais são gravados (resposta 200). Se a
 * rota de lote não responder (404 ou rede), cai no fallback de gravação dia a
 * dia, também com retry 429 — e uma recusa de bloqueio num dia do fallback não
 * aborta os demais: o dia entra em 'falhados' com a mensagem do servidor.
 */
export async function salvarDiasEmLote(
  folhaId: string,
  itens: PontoLancamentoDiario[],
  aoRetentar?: (tentativa: number) => void,
): Promise<ResultadoLotePonto> {
  if (!folhaId || itens.length === 0) return { ok: true, gravados: [], falhados: [] }

  const viaEndpoint = async (): Promise<ResultadoLotePonto> => {
    const token = pb.authStore.token || ''
    const resp = await fetch(`${pb.baseUrl}/backend/v1/ponto/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token,
      },
      body: JSON.stringify({
        folha_id: folhaId,
        dias: itens.map(payloadDiaLote),
      }),
    })
    if (!resp.ok) {
      let msg = `Falha ao salvar o lote de dias (HTTP ${resp.status})`
      try {
        const corpo = await resp.json()
        if (corpo?.message) msg = String(corpo.message)
      } catch {
        /* corpo sem JSON — mantém a mensagem padrão */
      }
      const erro: any = new Error(msg)
      erro.status = resp.status
      throw erro
    }
    const dados = (await resp.json()) as Partial<ResultadoLotePonto> | null
    return {
      ok: Boolean(dados?.ok),
      gravados: Array.isArray(dados?.gravados) ? dados!.gravados! : [],
      falhados: Array.isArray(dados?.falhados) ? dados!.falhados! : [],
    }
  }

  try {
    return await comRetry429(viaEndpoint, aoRetentar)
  } catch (erro) {
    const status = Number((erro as any)?.status || 0)
    const falhaRede = erro instanceof TypeError || status === 0
    if (status === 404 || falhaRede) {
      // Rota de lote indisponível (ou rede fora no POST): fallback dia a dia,
      // cada PATCH com o mesmo retry 429. Recusa de bloqueio em um dia entra
      // em 'falhados' e NÃO aborta os demais.
      const gravados: { id: string }[] = []
      const falhados: { id: string; mensagem: string }[] = []
      for (const item of itens) {
        try {
          await comRetry429(() => gravarDiaIndividual(item), aoRetentar)
          gravados.push({ id: item.id as string })
        } catch (erroDia: any) {
          falhados.push({
            id: item.id as string,
            mensagem: String(erroDia?.message || erroDia || 'Falha ao gravar o dia.'),
          })
        }
      }
      return { ok: true, gravados, falhados }
    }
    throw erro
  }
}
