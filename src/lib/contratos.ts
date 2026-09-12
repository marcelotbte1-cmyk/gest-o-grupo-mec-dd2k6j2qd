import type { Colaborador, ContratoTrabalho } from '@/types'

/**
 * Normaliza uma data para início do dia (00:00:00.000 local)
 */
export function normalizarDataZeroHora(dataStrOrDate: string | Date): Date | null {
  if (!dataStrOrDate) return null
  try {
    if (dataStrOrDate instanceof Date) {
      const d = new Date(dataStrOrDate)
      d.setHours(0, 0, 0, 0)
      return d
    }
    const str = String(dataStrOrDate).trim()
    const isoPart = str.split('T')[0].split(' ')[0]
    const parts = isoPart.split('-')
    if (parts.length === 3) {
      const ano = parseInt(parts[0], 10)
      const mes = parseInt(parts[1], 10) - 1
      const dia = parseInt(parts[2], 10)
      return new Date(ano, mes, dia, 0, 0, 0, 0)
    }
    const d = new Date(str)
    if (!isNaN(d.getTime())) {
      d.setHours(0, 0, 0, 0)
      return d
    }
    return null
  } catch {
    return null
  }
}

/**
 * Calcula a diferença em dias corridos entre dataFim e dataInicio (dataFim - dataInicio)
 */
export function diferencaEmDias(dataFim: Date, dataInicio: Date): number {
  const msPorDia = 1000 * 60 * 60 * 24
  const diffMs = dataFim.getTime() - dataInicio.getTime()
  return Math.round(diffMs / msPorDia)
}

export type TipoVinculoCalculado = 'Experiência' | 'Efetivo'

export interface StatusExperienciaCalculado {
  tipoVinculo: TipoVinculoCalculado
  descricao: string // Ex: "Experiência | 18 dias para 1ª prorrogação", "Efetivo"
  diasRestantes?: number
  faseExperiencia?: '1a_prorrogacao' | '2a_prorrogacao' | 'termino'
  dataAlvo?: string
  proximoTerminoEmDias?: number // se faltarem dias para o término final (2ª prorrogação)
  emAlertaTermino: boolean // true se faltarem <= 10 dias e >= 0 para 2ª prorrogação
  semDatasDefinidas?: boolean
}

/**
 * REQUISITOS 4, 8, 11, 17 e 18:
 * Centraliza o comportamento do contrato de trabalho e períodos de experiência.
 *
 * Regras:
 * - Se colaborador for Inativo/Rescindido: vínculo mantém status ou Efetivo, sem alerta de término.
 * - Sem contrato de experiência (ou contrato_experiencia === false): Efetivo.
 * - Contrato de experiência:
 *    - Se colaborador Ativo, contrato marcado como experiência, existir 2ª prorrogação e hoje > 2ª prorrogação -> AUTOMATICAMENTE Efetivo (sem contagem negativa).
 *    - Se hoje <= término:
 *        - Se houver 1ª prorrogação e hoje < 1ª prorrogação -> (1ª prorrogação - hoje) dias para 1ª prorrogação.
 *        - Se hoje >= 1ª prorrogação e <= 2ª prorrogação -> (2ª prorrogação - hoje) dias para término da experiência.
 *        - Se não houver 1ª mas houver 2ª: se hoje <= 2ª -> (2ª prorrogação - hoje) dias para término.
 *        - Se nenhuma data estiver definida: "Experiência | Data de prorrogação não definida".
 * - Alerta de término: faltam <= 10 dias para 2ª prorrogação/término e colaborador ativo e não rescindido.
 */
export function calcularStatusContrato(
  contrato?: ContratoTrabalho | null,
  colaborador?: Colaborador | null,
  dataReferencia: Date = new Date(),
): StatusExperienciaCalculado {
  const hoje = normalizarDataZeroHora(dataReferencia) || new Date()
  hoje.setHours(0, 0, 0, 0)

  if (!contrato) {
    return {
      tipoVinculo: 'Efetivo',
      descricao: 'Efetivo',
      emAlertaTermino: false,
    }
  }

  // Se colaborador estiver inativo/rescindido ou contrato inativo/rescindido/excluído
  const isColaboradorInativo = colaborador?.situacao === 'Inativo'
  const isContratoRescindido = contrato.situacao === 'Rescindido'
  const isContratoInativo = contrato.situacao === 'Inativo' || !!contrato.excluido_em

  // Se já foi rescindido, inativado ou colaborador está inativo, não calcula experiência nem gera alerta
  if (isContratoRescindido || isContratoInativo || isColaboradorInativo) {
    let desc = 'Inativo'
    if (isContratoRescindido) desc = 'Rescindido'
    else if (isContratoInativo) desc = 'Inativo'
    else if (isColaboradorInativo) desc = 'Inativo'

    return {
      tipoVinculo: 'Efetivo',
      descricao: desc,
      emAlertaTermino: false,
    }
  }

  // Se contrato não for de experiência
  if (!contrato.contrato_experiencia) {
    return {
      tipoVinculo: 'Efetivo',
      descricao: 'Efetivo',
      emAlertaTermino: false,
    }
  }

  // Datas de prorrogação
  const dP1 = contrato.primeira_prorrogacao
    ? normalizarDataZeroHora(contrato.primeira_prorrogacao)
    : null
  const dP2 = contrato.segunda_prorrogacao
    ? normalizarDataZeroHora(contrato.segunda_prorrogacao)
    : null

  // Se nenhuma data foi definida
  if (!dP1 && !dP2) {
    return {
      tipoVinculo: 'Experiência',
      descricao: 'Experiência | Data de prorrogação não definida',
      emAlertaTermino: false,
      semDatasDefinidas: true,
    }
  }

  // Determinar data final da experiência: dP2 se existir, senão dP1
  const dataFinal = dP2 || dP1

  // REQUISITO 8: se existir data de 2ª prorrogação/término e data atual posterior a essa data -> AUTOMATICAMENTE EFETIVO
  if (dataFinal && hoje.getTime() > dataFinal.getTime()) {
    return {
      tipoVinculo: 'Efetivo',
      descricao: 'Efetivo',
      emAlertaTermino: false,
    }
  }

  // Está dentro do período de experiência:
  // Se existir 1ª prorrogação e hoje < 1ª prorrogação
  if (dP1 && hoje.getTime() < dP1.getTime()) {
    const dias = Math.max(0, diferencaEmDias(dP1, hoje))
    const textoDias = dias === 1 ? '1 dia' : `${dias} dias`

    // Verifica se também já está a <= 10 dias da 2ª prorrogação (caso intervalo curto)
    let emAlerta = false
    let proximoTerminoEmDias: number | undefined
    if (dP2) {
      proximoTerminoEmDias = diferencaEmDias(dP2, hoje)
      if (proximoTerminoEmDias <= 10 && proximoTerminoEmDias >= 0) {
        emAlerta = true
      }
    }

    return {
      tipoVinculo: 'Experiência',
      descricao: `Experiência | ${textoDias} para 1ª prorrogação`,
      diasRestantes: dias,
      faseExperiencia: '1a_prorrogacao',
      dataAlvo: contrato.primeira_prorrogacao,
      proximoTerminoEmDias,
      emAlertaTermino: emAlerta,
    }
  }

  // Se já passou ou está no dia da 1ª prorrogação (hoje >= dP1) e temos dP2
  if (dP2) {
    const dias = Math.max(0, diferencaEmDias(dP2, hoje))
    const textoDias = dias === 1 ? '1 dia' : `${dias} dias`
    const emAlerta = dias <= 10 && dias >= 0

    return {
      tipoVinculo: 'Experiência',
      descricao: `Experiência | ${textoDias} para término da experiência`,
      diasRestantes: dias,
      faseExperiencia: '2a_prorrogacao',
      dataAlvo: contrato.segunda_prorrogacao,
      proximoTerminoEmDias: dias,
      emAlertaTermino: emAlerta,
    }
  }

  // Caso só tenha dP1 e hoje <= dP1
  if (dP1 && hoje.getTime() <= dP1.getTime()) {
    const dias = Math.max(0, diferencaEmDias(dP1, hoje))
    const textoDias = dias === 1 ? '1 dia' : `${dias} dias`
    const emAlerta = dias <= 10 && dias >= 0

    return {
      tipoVinculo: 'Experiência',
      descricao: `Experiência | ${textoDias} para término da experiência`,
      diasRestantes: dias,
      faseExperiencia: 'termino',
      dataAlvo: contrato.primeira_prorrogacao,
      proximoTerminoEmDias: dias,
      emAlertaTermino: emAlerta,
    }
  }

  // Fallback seguro
  return {
    tipoVinculo: 'Efetivo',
    descricao: 'Efetivo',
    emAlertaTermino: false,
  }
}
