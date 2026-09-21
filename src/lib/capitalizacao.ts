/**
 * Funções centralizadas de capitalização e normalização de texto para o módulo de RH e todo o sistema.
 * Regra: 1ª letra de cada palavra maiúscula, conectivos em minúsculo (de, da, do, dos, das, e).
 * Aplicável a nomes de pessoas, nomes de cargos, bairros, cidades, etc.
 */

const CONECTIVOS_PADRAO = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])

/**
 * Capitaliza nomes próprios e termos gerais:
 * 1ª maiúscula por palavra, conectivos minúsculos (de, da, do, dos, das, e) exceto no início.
 * Exemplo: "OPERADOR DE CAIXA" -> "Operador de Caixa"
 *          "auxiliar administrativo" -> "Auxiliar Administrativo"
 *          "joão da silva" -> "João da Silva"
 */
export function capitalizarNome(texto: string): string {
  if (!texto) return ''
  const palavras = texto.trim().split(/\s+/)
  return palavras
    .map((palavra, idx) => {
      const lower = palavra.toLowerCase()
      // Se for conectivo e não for a primeira palavra, mantém minúsculo
      if (idx > 0 && CONECTIVOS_PADRAO.has(lower)) {
        return lower
      }
      // Se for apenas números ou abreviações numéricas, mantém
      if (/^[0-9]+$/.test(palavra)) return palavra
      // Tratar siglas comuns ou palavras com ponto
      if (palavra.includes('.') && palavra.length <= 4) {
        return palavra.toUpperCase()
      }
      // Se contiver hífen (ex: vice-presidente)
      if (lower.includes('-')) {
        return lower
          .split('-')
          .map((sub, sIdx) => {
            if (sIdx > 0 && CONECTIVOS_PADRAO.has(sub)) return sub
            return sub.charAt(0).toUpperCase() + sub.slice(1)
          })
          .join('-')
      }
      // Se contiver barra (ex: vendedor/caixa)
      if (lower.includes('/')) {
        return lower
          .split('/')
          .map((sub, sIdx) => {
            if (sIdx > 0 && CONECTIVOS_PADRAO.has(sub)) return sub
            return sub.charAt(0).toUpperCase() + sub.slice(1)
          })
          .join('/')
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

/**
 * Capitaliza especificamente nomes de cargos, aplicando as regras de primeira letra maiúscula
 * e conectivos minúsculos (ex: "OPERADOR DE CAIXA" -> "Operador de Caixa", "auxiliar administrativo" -> "Auxiliar Administrativo").
 */
export function capitalizarCargo(texto: string): string {
  return capitalizarNome(texto)
}

/**
 * Capitaliza a parte do nome em strings como "Maria Silva (12) 99999-9999" ou "João de Souza - 11988887777"
 * sem estragar os números de telefone da mesma célula.
 */
export function capitalizarNomeComTelefone(texto: string): string {
  if (!texto) return ''
  const match = texto.match(/^([^\d(]+)(.*)$/)
  if (match) {
    const parteNome = match[1]
    const parteResto = match[2]
    return `${capitalizarNome(parteNome.trim())} ${parteResto.trim()}`.trim()
  }
  return capitalizarNome(texto)
}

/**
 * Limpa e normaliza CPF retornando apenas dígitos (até 11 dígitos), sem completar com zeros.
 */
export function limparCpf(cpf: string | null | undefined): string {
  if (!cpf) return ''
  return String(cpf).replace(/\D/g, '').slice(0, 11)
}

/**
 * Formata CPF de maneira progressiva conforme a pessoa digita (sem auto-preencher com zeros).
 * Ex: "123" -> "123"
 *     "1234" -> "123.4"
 *     "123456" -> "123.456"
 *     "1234567" -> "123.456.7"
 *     "123456789" -> "123.456.789-"
 *     "1234567890" -> "123.456.789-0"
 *     "12345678900" -> "123.456.789-00"
 */
export function formatarCpf(cpf: string | null | undefined): string {
  const digits = limparCpf(cpf)
  if (!digits) return ''
  if (digits.length <= 3) {
    return digits
  }
  if (digits.length <= 6) {
    return `${digits.slice(0, 3)}.${digits.slice(3)}`
  }
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`
}

/**
 * Validação algorítmica de CPF (dígitos verificadores).
 */
export function validarCpf(cpf: string | null | undefined): boolean {
  if (!cpf) return false
  const clean = String(cpf).replace(/\D/g, '')
  if (clean.length !== 11) return false
  // Rejeita sequências conhecidas de dígitos iguais
  if (/^(\d)\1{10}$/.test(clean)) return false

  let soma = 0
  for (let i = 0; i < 9; i++) {
    soma += parseInt(clean.charAt(i), 10) * (10 - i)
  }
  let resto = (soma * 10) % 11
  if (resto === 10 || resto === 11) resto = 0
  if (resto !== parseInt(clean.charAt(9), 10)) return false

  soma = 0
  for (let i = 0; i < 10; i++) {
    soma += parseInt(clean.charAt(i), 10) * (11 - i)
  }
  resto = (soma * 10) % 11
  if (resto === 10 || resto === 11) resto = 0
  if (resto !== parseInt(clean.charAt(10), 10)) return false

  return true
}

/**
 * Limpa telefone mantendo apenas números (ex: 12988887777).
 */
export function limparTelefone(tel: string | null | undefined): string {
  if (!tel) return ''
  return String(tel)
    .replace(/[\u200B-\u200F\uFEFF\u202A-\u202E\u00A0\u2060]/g, '')
    .replace(/\D/g, '')
}

/**
 * Formata telefone para (XX) XXXXX-XXXX ou (XX) XXXX-XXXX
 */
export function formatarTelefone(tel: string | null | undefined): string {
  const digits = limparTelefone(tel)
  if (!digits) return ''
  if (digits.length <= 10) {
    return digits.replace(/^(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
  }
  return digits.replace(/^(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
}

/**
 * Limpa CEP mantendo apenas números (8 dígitos).
 */
export function limparCep(cep: string | null | undefined): string {
  if (!cep) return ''
  return String(cep).replace(/\D/g, '').slice(0, 8)
}

/**
 * Formata CEP para 00000-000
 */
export function formatarCep(cep: string | null | undefined): string {
  const digits = limparCep(cep)
  if (digits.length <= 5) return digits
  return `${digits.slice(0, 5)}-${digits.slice(5, 8)}`
}
