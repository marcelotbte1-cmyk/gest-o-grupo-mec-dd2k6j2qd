import { ClientResponseError } from 'pocketbase'

export type FieldErrors = Record<string, string>

export function extractFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ClientResponseError)) return {}
  const data = error.response?.data
  if (!data || typeof data !== 'object') return {}
  const errors: FieldErrors = {}
  for (const [field, detail] of Object.entries(data)) {
    if (
      detail &&
      typeof detail === 'object' &&
      'message' in detail &&
      typeof (detail as { message: unknown }).message === 'string'
    ) {
      errors[field] = (detail as { message: string }).message
    }
  }
  return errors
}

export function formatDetailedErrorMessage(
  error: unknown,
  fallbackMessage = 'Ocorreu um erro na requisição.',
): string {
  if (!(error instanceof ClientResponseError)) {
    if (error && typeof error === 'object') {
      const anyErr = error as any
      const rawData = anyErr?.response?.data || anyErr?.data?.data || anyErr?.data
      if (rawData && typeof rawData === 'object') {
        const parts = Object.entries(rawData)
          .map(([k, v]: [string, any]) => {
            const msg = typeof v === 'string' ? v : v?.message ? v.message : JSON.stringify(v)
            return `${k}: ${msg}`
          })
          .filter(Boolean)
        if (parts.length > 0) {
          const base = anyErr?.response?.message || anyErr?.message || fallbackMessage
          return `${base} (${parts.join(', ')})`
        }
      }
      return anyErr?.message || fallbackMessage
    }
    return error instanceof Error ? error.message : fallbackMessage
  }

  const fieldErrors = extractFieldErrors(error)
  const entries = Object.entries(fieldErrors)
  if (entries.length > 0) {
    const details = entries.map(([campo, msg]) => `${campo}: ${msg}`).join(', ')
    const mainMsg = error.message || 'Falha na validação dos dados'
    return `${mainMsg} (${details})`
  }

  return error.message || fallbackMessage
}

export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ClientResponseError)) {
    return error instanceof Error ? error.message : 'Ocorreu um erro inesperado.'
  }
  const msgs = Object.values(extractFieldErrors(error))
  return msgs.length > 0 ? msgs.join(' ') : error.message || 'Ocorreu um erro inesperado.'
}
