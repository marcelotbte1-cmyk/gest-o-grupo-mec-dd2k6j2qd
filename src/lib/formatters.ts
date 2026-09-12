/**
 * Centralizador de formatação de datas no padrão brasileiro DD/MM/AAAA para o módulo RH.
 * Trata strings ISO (YYYY-MM-DD...), Date objects e valores parciais.
 * Se houver horário no banco, descarta para a visualização na interface (Requisito 3).
 */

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

    // Se começar com YYYY-MM-DD
    const isoDatePart = str.split('T')[0].split(' ')[0]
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
export function toInputDate(data?: string | null): string {
  if (!data) return ''
  const str = String(data).trim()
  if (!str) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.substring(0, 10)
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split('/')
    return `${y}-${m}-${d}`
  }
  try {
    const d = new Date(str)
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0]
    }
  } catch {
    /* intentionally ignored */
  }
  return ''
}
