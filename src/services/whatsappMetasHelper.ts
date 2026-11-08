/**
 * Utilitários para tratamento e validação de números de WhatsApp para envio de metas.
 * Aceita múltiplos números separados por vírgula (ex.: gerente da loja e supervisor).
 */

export interface NumeroWhatsAppValidado {
  /** Número limpo apenas com dígitos */
  rawDigits: string
  /** Número formatado para wa.me com DDI 55 (ex.: 5512988880330) */
  waPhone: string
  /** Se possui entre 10 e 13 dígitos válidos no padrão brasileiro */
  valido: boolean
  /** Mensagem de inconsistência quando inválido */
  motivoInvalido?: string
}

/**
 * Normaliza e valida um número individual para o formato aceito pelo WhatsApp.
 * - 10 dígitos: DDD + 8 dígitos (ex. telefone fixo 1234321004) -> waPhone: 551234321004
 * - 11 dígitos: DDD + 9 dígitos (ex. celular 12988661305) -> waPhone: 5512988661305
 * - 12 dígitos: DDI 55 + DDD + 8 dígitos (ex. 551234321004) -> waPhone: 551234321004
 * - 13 dígitos: DDI 55 + DDD + 9 dígitos (ex. 5512988661305) -> waPhone: 5512988661305
 */
export function normalizarNumeroWhatsApp(numeroBruto: string): NumeroWhatsAppValidado {
  const digits = (numeroBruto || '').replace(/\D/g, '')

  if (!digits) {
    return {
      rawDigits: '',
      waPhone: '',
      valido: false,
      motivoInvalido: 'vazio',
    }
  }

  // Comprimento aceito: 10 a 13 dígitos
  if (digits.length < 10) {
    return {
      rawDigits: digits,
      waPhone: '',
      valido: false,
      motivoInvalido: 'menos_10_digitos',
    }
  }

  if (digits.length > 13) {
    return {
      rawDigits: digits,
      waPhone: '',
      valido: false,
      motivoInvalido: 'mais_13_digitos',
    }
  }

  // Monta o waPhone com DDI 55
  let waPhone = digits
  if (digits.length === 10 || digits.length === 11) {
    waPhone = `55${digits}`
  } else if (digits.length === 12 || digits.length === 13) {
    if (!digits.startsWith('55')) {
      // Se não começa com 55 mas tem 12 ou 13 dígitos, aceita usando os dígitos como estão
      waPhone = digits
    }
  }

  return {
    rawDigits: digits,
    waPhone,
    valido: true,
  }
}

/**
 * Faz o parsing de uma string que pode conter múltiplos números separados por vírgula (ou ponto e vírgula).
 * Retorna a lista de números analisados.
 */
export function extrairNumerosWhatsApp(campo: string | undefined | null): NumeroWhatsAppValidado[] {
  if (!campo || !campo.trim()) {
    return []
  }

  // Divide por vírgula ou ponto e vírgula
  const partes = campo
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean)

  return partes.map(normalizarNumeroWhatsApp)
}

/**
 * Valida os números cadastrados para o formulário de Cadastros Gerais.
 * Retorna se há algum número inválido ou com menos de 10 dígitos.
 */
export function validarCampoWhatsAppCadastros(campo: string | undefined | null): {
  temNumeros: boolean
  numerosValidos: NumeroWhatsAppValidado[]
  numerosCurtos: string[]
  numerosInvalidos: string[]
} {
  const lista = extrairNumerosWhatsApp(campo)
  const numerosValidos = lista.filter((n) => n.valido)
  const numerosCurtos = lista
    .filter((n) => !n.valido && n.motivoInvalido === 'menos_10_digitos')
    .map((n) => n.rawDigits)
  const numerosInvalidos = lista
    .filter((n) => !n.valido && n.motivoInvalido !== 'menos_10_digitos')
    .map((n) => n.rawDigits)

  return {
    temNumeros: lista.length > 0,
    numerosValidos,
    numerosCurtos,
    numerosInvalidos,
  }
}
