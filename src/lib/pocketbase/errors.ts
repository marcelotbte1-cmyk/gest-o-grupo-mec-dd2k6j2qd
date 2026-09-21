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

export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ClientResponseError)) {
    return error instanceof Error ? error.message : 'An unexpected error occurred.'
  }
  const msgs = Object.values(extractFieldErrors(error))
  return msgs.length > 0 ? msgs.join(' ') : error.message || 'An unexpected error occurred.'
}

export function formatDetailedErrorMessage(
  error: unknown,
  fallbackMessage = 'Ocorreu um erro ao processar a requisição.',
): string {
  if (!error) return fallbackMessage

  if (error instanceof ClientResponseError) {
    const fieldErrors = extractFieldErrors(error)
    const fieldEntries = Object.entries(fieldErrors)

    if (fieldEntries.length > 0) {
      const detalhes = fieldEntries.map(([field, msg]) => `• ${field}: ${msg}`).join('\n')
      return `${error.message || fallbackMessage}\n${detalhes}`
    }

    if (error.message) {
      return error.message
    }
  }

  if (error instanceof Error) {
    return error.message || fallbackMessage
  }

  if (typeof error === 'string') {
    return error
  }

  return fallbackMessage
}
