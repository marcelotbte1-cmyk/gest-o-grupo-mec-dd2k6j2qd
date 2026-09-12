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
/**
 * Extrai o nome curto da loja (ex.: "Loja 02", "Loja 06").
 * Prioriza o campo codigo (se houver, ex.: "Loja 02"). Se não houver, extrai do nome.
 */
export function getNomeCurtoLoja(loja?: { codigo?: string; nome?: string } | null): string {
  if (!loja) return '-'
  if (loja.codigo && loja.codigo.trim()) {
    return loja.codigo.trim()
  }
  const nome = (loja.nome || '').trim()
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
