/**
 * Máscara e validação de datas em formato brasileiro (dd/mm/aaaa) para campos de texto,
 * substituindo o <input type="date"> nativo (cujo formato exibido depende do idioma do navegador).
 *
 * Convenção da página: o estado do formulário guarda o texto VISÍVEL "dd/mm/aaaa";
 * a conversão para ISO "aaaa-mm-dd" acontece apenas no salvamento.
 */

/**
 * Aplica a máscara dd/mm/aaaa sobre o que o usuário digitou (ou colou).
 * - Aceita apenas dígitos, no máximo 8
 * - Insere as barras automaticamente (digitação e colagem: "15012026" -> "15/01/2026")
 * - Aceita entrada parcial (ex: "15/" ou "15/01/")
 */
export function aplicarMascaraDataBr(valor: string): string {
  const digitos = String(valor ?? '')
    .replace(/\D/g, '')
    .slice(0, 8)
  let resultado = ''
  if (digitos.length > 0) {
    resultado += digitos.slice(0, 2)
  }
  if (digitos.length > 2) {
    resultado += '/' + digitos.slice(2, 4)
  }
  if (digitos.length > 4) {
    resultado += '/' + digitos.slice(4, 8)
  }
  return resultado
}

/**
 * Normaliza qualquer entrada solta (colada) para o formato visível dd/mm/aaaa.
 * Aceita: dd/mm/aaaa, aaaa-mm-dd, dd-mm-aaaa, ddmmaaaa.
 * Retorna '' se não for reconhecível.
 */
export function normalizarEntradaDataBr(valor: string): string {
  const bruto = String(valor ?? '').trim()
  if (!bruto) return ''

  // ISO: aaaa-mm-dd (com ou sem hora) -> dd/mm/aaaa
  const iso = bruto.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`
  }

  // dd-mm-aaaa ou dd.mm.aaaa -> dd/mm/aaaa
  const hifen = bruto.match(/^(\d{2})[-.](\d{2})[-.](\d{4})$/)
  if (hifen) {
    return `${hifen[1]}/${hifen[2]}/${hifen[3]}`
  }

  // Qualquer outra coisa: aplica a máscara sobre os dígitos
  return aplicarMascaraDataBr(bruto)
}

/**
 * Valida se o texto é uma data REAL dd/mm/aaaa (rejeita 31/02, 00/00 e datas incompletas).
 */
export function validarDataBr(valor: string): boolean {
  const m = String(valor ?? '')
    .trim()
    .match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return false
  const dia = Number(m[1])
  const mes = Number(m[2])
  const ano = Number(m[3])

  if (ano < 1900 || ano > 2100) return false
  if (mes < 1 || mes > 12) return false
  if (dia < 1) return false

  const diasNoMes = new Date(ano, mes, 0).getDate()
  return dia <= diasNoMes
}

/**
 * Formata uma data vinda do banco (ISO "aaaa-mm-dd" com ou sem hora — ex:
 * "2026-11-10T00:00:00.000Z" ou "2026-11-10 00:00:00.000Z") para o texto
 * visível dd/mm/aaaa. Extrai somente os 10 primeiros caracteres (aaaa-mm-dd),
 * ignorando o separador de hora (T ou espaço). Retorna '—' se vier vazio.
 */
export function formatarDataIsoParaBr(valor: string | null | undefined): string {
  const bruto = String(valor ?? '').trim()
  if (!bruto) return '—'
  const iso = bruto.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!iso) return '—'
  return `${iso[3]}/${iso[2]}/${iso[1]}`
}

/**
 * Extrai somente a parte de data (aaaa-mm-dd) de um valor ISO que pode vir
 * com hora (separador T ou espaço). Retorna '' se não reconhecer.
 */
export function extrairParteDataIso(valor: string | null | undefined): string {
  const bruto = String(valor ?? '').trim()
  if (!bruto) return ''
  const iso = bruto.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : ''
}

/**
 * Converte uma data validada dd/mm/aaaa para o formato ISO "aaaa-mm-dd" gravado no banco.
 * Ex: "15/01/2026" -> "2026-01-15"
 */
export function converterDataBrParaIso(valor: string): string {
  if (!validarDataBr(valor)) return ''
  const [dia, mes, ano] = String(valor).trim().split('/')
  return `${ano}-${mes}-${dia}`
}
