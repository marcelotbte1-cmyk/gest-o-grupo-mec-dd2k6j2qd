import {
  proporPesosComBase2025,
  salvarPesosDiarios2025,
  obterPesosDiarios2025,
  type ResultadoProposta2025,
} from './metasPesos2025'

/**
 * Pesos 2025 automáticos: quando a loja NÃO tem o registro 'pesos_diarios_2025'
 * em configuracoes_loja, mas TEM base 2025 própria em metas_distribuicao_diaria
 * (competência 2025-MM com realizado dia a dia), o gerador calcula os pesos
 * automaticamente e GRAVA o registro — o mesmo resultado do botão "Propor pesos
 * com base 2025". Depois disso o gerador usa o registro normalmente: o
 * Recalcular mantém os pesos VARIÁVEIS (fim do chapado por dia da semana).
 *
 * - Lojas que JÁ têm pesos gravados: nunca recalcula (motivo 'ja_tem_pesos').
 * - Loja SEM base 2025 diária (ex.: L11, média do realizado próprio dos últimos
 *   3 meses — migração 0242): motivo 'sem_base_2025', fallback de rua intacto.
 * - FALHA EXPLÍCITA: erro de rede/leitura/gravação NÃO é engolido — é relançado
 *   com mensagem clara para o chamador abortar (nunca fallback chapado silencioso).
 * - Gravação com 1 retentativa + conferência por releitura pós-gravação.
 * - Idempotente: gravar e reler devolve o mesmo conjunto de pesos.
 */

export interface PesosAuto2025Resultado {
  gerado: boolean
  motivo: 'ja_tem_pesos' | 'gerado' | 'sem_base_2025' | 'erro'
  pesos?: Record<string, number>
}

const mensagemMotivo = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export async function garantirPesosDiarios2025(
  lojaId: string,
  competencia: string, // YYYY-MM (define a competência-fonte 2025-MM)
): Promise<PesosAuto2025Resultado | null> {
  try {
    const existentes = await obterPesosDiarios2025(lojaId, competencia)
    if (existentes && Object.keys(existentes.pesos || {}).length > 0) {
      if (existentes.competencia === competencia) {
        return { gerado: false, motivo: 'ja_tem_pesos', pesos: existentes.pesos }
      }
      // Registro existe, mas aponta para OUTRA competência (ex.: 2026-11 gravado
      // ao gerar 2026-12): regenerar para a competência pedida. salvarPesosDiarios2025
      // atualiza o MESMO registro (1 por loja/chave) — nunca duplica em configuracoes_loja.
      console.warn(
        `[pesos2025] loja ${lojaId}: pesos_diarios_2025 é da competência ` +
          `${existentes.competencia}, não ${competencia} — regenerando.`,
      )
    }
  } catch (errVerif) {
    // Falha ao VERIFICAR a configuração é falha de rede/infra: propaga com motivo claro.
    throw new Error(
      `Não foi possível verificar os pesos com base 2025 da loja — motivo: ${mensagemMotivo(errVerif)}`,
    )
  }

  let proposta: ResultadoProposta2025
  try {
    proposta = await proporPesosComBase2025(lojaId, competencia)
  } catch (errProposta) {
    // Falha ao LER a base 2025 é falha de rede/infra: propaga com motivo claro.
    throw new Error(
      `Não foi possível gerar os pesos com base 2025 — motivo: ${mensagemMotivo(errProposta)}`,
    )
  }

  if (proposta.semDadoDiario2025) {
    // SEM base 2025 diária (ex.: L11 — média do realizado próprio dos últimos 3
    // meses, migração 0242): caso legítimo, o fallback de rua segue intacto.
    return { gerado: false, motivo: 'sem_base_2025' }
  }

  const diasComPeso = proposta.dias.filter((d) => !d.fechado && d.peso > 0)
  if (diasComPeso.length === 0 || !(proposta.total2025 > 0)) {
    // Base existe mas está vazia/zerada: tratar como sem base (fallback legítimo),
    // registrado em log para diagnóstico.
    console.warn(
      `[pesos2025] loja ${lojaId} ${competencia}: base 2025 sem realizado aproveitável ` +
        `(total2025=${proposta.total2025}). Seguindo sem pesos específicos.`,
    )
    return { gerado: false, motivo: 'sem_base_2025' }
  }

  // Gravação: 1 tentativa direta + 1 retentativa explícita.
  let ultimoErroGravacao: unknown = null
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      await salvarPesosDiarios2025(lojaId, proposta)

      // Releitura pós-gravação: o registro TEM que estar lá. Se não estiver,
      // a gravação falhou silenciosamente — abortar com erro claro.
      const conferencia = await obterPesosDiarios2025(lojaId, competencia)
      if (!conferencia || Object.keys(conferencia.pesos || {}).length === 0) {
        throw new Error('o registro pesos_diarios_2025 não foi encontrado após a gravação')
      }

      return { gerado: true, motivo: 'gerado', pesos: conferencia.pesos }
    } catch (errGravar) {
      ultimoErroGravacao = errGravar
      console.warn(
        `[pesos2025] tentativa ${tentativa} de gravação dos pesos_diarios_2025 falhou:`,
        errGravar,
      )
    }
  }

  // Duas tentativas falharam: ABORTAR com erro claro — nunca cair no fallback
  // chapado por dia da semana em silêncio.
  throw new Error(
    `Não foi possível gerar os pesos com base 2025 — motivo: ${mensagemMotivo(ultimoErroGravacao)}`,
  )
}
