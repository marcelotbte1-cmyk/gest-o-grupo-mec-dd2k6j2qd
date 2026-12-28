import type { PontoLancamentoDiario } from '@/types'
import pb from '@/lib/pocketbase/client'
import { comRetry429 } from '@/lib/pontoAutosave'
import { aplicarLimiteExtrasSaida } from '@/lib/pontoLimiteExtras'

/**
 * LIMITE DURO DE 2H EXTRAS DIÁRIAS (v0.0.1002) — rede de segurança nos SERVIÇOS
 * INTERNOS (salvarGradePonto, fecharFolhaPonto, editarFolhaPontoAdmin). O
 * truncamento ao vivo já acontece no autosave da grade (pontoAntosave.ts);
 * aqui aplicamos a MESMA régua ANTES de gravar no banco — sem toast (não é
 * interação ao vivo). Reusa o utilitário único pontoLimiteExtras.ts.
 */

/** HH:MM → minutos do dia; devolve null quando inválido/ausente. */
function horaParaMinutosSeguro(v: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim())
  if (!m) return null
  const minutos = Number(m[1]) * 60 + Number(m[2])
  return minutos >= 0 && minutos < 24 * 60 ? minutos : null
}

/** Diferença em minutos entre dois HH:MM (negativa vira 0). */
function diffIntervaloServ(saida?: string, retorno?: string): number {
  const s = horaParaMinutosSeguro(saida)
  const r = horaParaMinutosSeguro(retorno)
  if (s === null || r === null) return 0
  return Math.max(0, r - s)
}

/**
 * Aplica o limite de 2h extras em lote, MESMA régua do autosave
 * (aplicarLimiteExtrasNoLote em pontoAutosave.ts): trabalhado > prevista + 120
 * ⇒ saída truncada + totais do dia recalculados; dia dentro do limite (ou
 * feriado 'folga_extra') volta INTACTO (mesma referência). Não muta o item.
 */
export function aplicarLimiteExtrasNoLoteServicos(
  itens: PontoLancamentoDiario[],
): PontoLancamentoDiario[] {
  return itens.map((item) => {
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
    const i1 = diffIntervaloServ(ajustado.intervalo1_saida, ajustado.intervalo1_retorno)
    const i2 = diffIntervaloServ(ajustado.intervalo2_saida, ajustado.intervalo2_retorno)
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
}

/**
 * Grava SOMENTE os dias alterados pelo truncamento (update dia a dia, mesmo
 * retry 429 do autosave). Devolve a lista final: dias não truncados intactos,
 * dias truncados como o banco os confirmou. Nunca lança: falha de gravação de
 * um dia truncado mantém o valor ajustado em memória (a régua do fechamento/
 * recálculo continua limitada) e registra o aviso no console.
 */
export async function gravarDiasTruncadosExtras(
  itensAposLimite: PontoLancamentoDiario[],
  itensOriginais: PontoLancamentoDiario[],
): Promise<PontoLancamentoDiario[]> {
  const originaisPorId = new Map(itensOriginais.map((i) => [i.id as string, i]))
  const alterados = itensAposLimite.filter((item) => {
    if (!item?.id) return false
    const orig = originaisPorId.get(item.id as string)
    if (!orig) return false
    return String(orig.saida || '') !== String(item.saida || '')
  })
  if (alterados.length === 0) return itensOriginais

  const resultados = await Promise.all(
    alterados.map(async (item) => {
      try {
        return await comRetry429(() =>
          pb
            .collection('ponto_lancamentos_diarios')
            .update<PontoLancamentoDiario>(item.id as string, {
              saida: item.saida || '',
              horas_trabalhadas_minutos: item.horas_trabalhadas_minutos || 0,
              credito_minutos: item.credito_minutos || 0,
              debito_minutos: item.debito_minutos || 0,
              saldo_dia_minutos: item.saldo_dia_minutos || 0,
            }),
        )
      } catch (err) {
        console.warn(
          `Falha ao gravar o dia ${item.data || item.id} com saída truncada (limite 2h extras):`,
          err,
        )
        return item
      }
    }),
  )

  const porId = new Map(
    resultados.map((r) => [(r as PontoLancamentoDiario).id as string, r as PontoLancamentoDiario]),
  )
  return itensAposLimite.map(
    (item) => porId.get(item.id as string) || (item as PontoLancamentoDiario),
  )
}
