/**
 * Centralizador de formatação de datas no padrão brasileiro DD/MM/AAAA para o módulo RH.
 * Trata strings ISO (YYYY-MM-DD...), Date objects e valores parciais.
 * Se houver horário no banco, descarta para a visualização na interface (Requisito 3).
 */

/**
 * Extrai puramente a porção de data YYYY-MM-DD descartando qualquer horário,
 * mesmo quando o PocketBase retorna 'YYYY-MM-DD HH:mm:ss.sssZ' ou 'YYYY-MM-DDTHH:mm:ss.sssZ'.
 */
export function extrairApenasDataISO(data?: string | Date | null): string {
  if (!data) return ''
  if (data instanceof Date) {
    if (isNaN(data.getTime())) return ''
    const y = data.getFullYear()
    const m = String(data.getMonth() + 1).padStart(2, '0')
    const d = String(data.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  const str = String(data).trim()
  if (!str) return ''

  // Corta em espaço OU 'T' para eliminar qualquer artefato de hora
  const soData = str.split(/[T\s]/)[0]
  if (/^\d{4}-\d{2}-\d{2}$/.test(soData)) {
    return soData
  }

  // Se estiver no formato DD/MM/AAAA
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(soData)) {
    const [d, m, y] = soData.split('/')
    return `${y}-${m}-${d}`
  }

  return soData
}

/**
 * Formata qualquer valor de data no padrão DD/MM/AA (ex.: "26/10/26").
 * Normaliza strings cortando em espaço OU "T" (/[T\s]/), extraindo apenas ano-mês-dia
 * e garantindo que NENHUM artefato de hora ("00:00:00.000Z") apareça.
 */
export function formatarDataDDMMAA(data?: string | Date | null): string {
  if (!data) return '-'

  try {
    if (data instanceof Date) {
      if (isNaN(data.getTime())) return '-'
      const dia = String(data.getDate()).padStart(2, '0')
      const mes = String(data.getMonth() + 1).padStart(2, '0')
      const ano2 = String(data.getFullYear()).slice(-2)
      return `${dia}/${mes}/${ano2}`
    }

    const str = String(data).trim()
    if (!str) return '-'

    // Corta no primeiro T ou espaço em branco
    const primeiraParte = str.split(/[T\s]/)[0]

    // Formato DD/MM/AA ou DD/MM/AAAA já existente
    if (/^\d{2}\/\d{2}\/\d{2,4}$/.test(primeiraParte)) {
      const [d, m, y] = primeiraParte.split('/')
      return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y.slice(-2)}`
    }

    // Formato YYYY-MM-DD
    const partes = primeiraParte.split('-')
    if (partes.length === 3) {
      const [ano, mes, dia] = partes
      if (ano && mes && dia && ano.length === 4) {
        return `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${ano.slice(-2)}`
      }
    }

    // Fallback Date parse
    const parsed = new Date(str)
    if (!isNaN(parsed.getTime())) {
      const dia = String(parsed.getUTCDate()).padStart(2, '0')
      const mes = String(parsed.getUTCMonth() + 1).padStart(2, '0')
      const ano2 = String(parsed.getUTCFullYear()).slice(-2)
      return `${dia}/${mes}/${ano2}`
    }

    return primeiraParte
  } catch (_) {
    return String(data)
  }
}

export function formatarDataBR(data?: string | Date | null): string {
  if (!data) return '-'

  try {
    if (data instanceof Date) {
      if (isNaN(data.getTime())) return '-'
      const dia = String(data.getDate()).padStart(2, '0')
      const mes = String(data.getMonth() + 1).padStart(2, '0')
      const ano = data.getFullYear()
      return `${dia}/${mes}/${ano}`
    }

    const str = String(data).trim()
    if (!str) return '-'

    // Se já estiver em DD/MM/AAAA
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
      return str
    }

    // Corta em espaço OU 'T'
    const isoDatePart = str.split(/[T\s]/)[0]
    const parts = isoDatePart.split('-')
    if (parts.length === 3) {
      const [ano, mes, dia] = parts
      if (ano && mes && dia && ano.length === 4) {
        return `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${ano}`
      }
    }

    const parsed = new Date(str)
    if (!isNaN(parsed.getTime())) {
      const dia = String(parsed.getUTCDate()).padStart(2, '0')
      const mes = String(parsed.getUTCMonth() + 1).padStart(2, '0')
      const ano = parsed.getUTCFullYear()
      return `${dia}/${mes}/${ano}`
    }

    return str
  } catch (_) {
    return String(data)
  }
}

/**
 * Converte data em DD/MM/AAAA ou ISO para valor YYYY-MM-DD aceito pelo input type="date"
 */
/**
 * Extrai o nome curto da loja (ex.: "Loja 02", "Loja 06").
 * Prioriza o campo codigo (se houver, ex.: "Loja 02"). Se não houver, extrai do nome.
 */
export function getNomeCurtoLoja(loja?: { codigo?: string; nome?: string } | null): string {
  if (!loja) return '-'
  const codigo = (loja.codigo || '').trim()
  if (codigo) {
    if (codigo.toUpperCase() === 'RET') {
      return 'Retaguarda'
    }
    return codigo
  }
  const nome = (loja.nome || '').trim()
  if (nome.toUpperCase() === 'RET') {
    return 'Retaguarda'
  }
  const match = nome.match(/^(Loja\s*\d+)/i)
  if (match) {
    return match[1]
  }
  return nome || '-'
}

/**
 * Retorna apenas o 1º e 2º nome de uma pessoa (ex.: "MARCELO SANTOS" a partir de "MARCELO SANTOS REIS").
 */
export function formatarPrimeiroESegundoNome(nomeCompleto?: string | null): string {
  if (!nomeCompleto) return '-'
  const partes = nomeCompleto.trim().split(/\s+/).filter(Boolean)
  if (partes.length <= 2) {
    return partes.join(' ')
  }
  return `${partes[0]} ${partes[1]}`
}

/**
 * Helper único e centralizado para converter qualquer formato de data do PocketBase/Skip Cloud
 * (ex.: "2026-06-01 00:00:00.000", "2026-06-01T00:00:00.000", "2026-06-01", "01/06/2026", Date)
 * no formato YYYY-MM-DD aceito por inputs HTML <input type="date">.
 * Evita que modais reabram vazios ou dados salvos sejam sobrescritos por erro de formatação.
 */
export function paraDataInput(valor?: string | Date | null): string {
  if (!valor) return ''
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return ''
    const ano = valor.getFullYear()
    const mes = String(valor.getMonth() + 1).padStart(2, '0')
    const dia = String(valor.getDate()).padStart(2, '0')
    return `${ano}-${mes}-${dia}`
  }

  const str = String(valor).trim()
  if (!str) return ''

  // Formato ISO ou PocketBase: "YYYY-MM-DD..." com T ou espaço ou apenas data
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }

  // Formato brasileiro "DD/MM/AAAA"
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split('/')
    return `${y}-${m}-${d}`
  }

  try {
    const parsed = new Date(str)
    if (!isNaN(parsed.getTime())) {
      const ano = parsed.getUTCFullYear()
      const mes = String(parsed.getUTCMonth() + 1).padStart(2, '0')
      const dia = String(parsed.getUTCDate()).padStart(2, '0')
      return `${ano}-${mes}-${dia}`
    }
  } catch {
    /* fallback silencioso */
  }

  return ''
}

/**
 * Formata um número para o padrão monetário brasileiro R$ 0,00
 */
export function formatarMoeda(valor?: number | null): string {
  if (valor === undefined || valor === null || isNaN(valor)) return 'R$ 0,00'
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

// Alias retrocompatível
export const toInputDate = paraDataInput
