/**
 * Informações de versão e build da aplicação.
 * Derivada do build/bundle atual para comprovar qual bundle está rodando no cliente.
 * Atualizado a cada build de produção / ciclo de versionamento.
 */

// Timestamp do bundle atualizado para este ciclo
export const BUILD_TIME = '2026-04-05T14:45:00.000Z'
export const APP_BASE_VERSION = 'v0.0.227'

/**
 * Retorna o rótulo linear da versão com data/hora do build para conferência no header
 * Ex: "v0.0.227 • 05/04/2026 14:45"
 */
export function getAppVersion(): string {
  try {
    const d = new Date(BUILD_TIME)
    if (isNaN(d.getTime())) return APP_BASE_VERSION
    const dia = String(d.getUTCDate()).padStart(2, '0')
    const mes = String(d.getUTCMonth() + 1).padStart(2, '0')
    const ano = d.getUTCFullYear()
    const hora = String(d.getUTCHours()).padStart(2, '0')
    const min = String(d.getUTCMinutes()).padStart(2, '0')
    return `${APP_BASE_VERSION} (${dia}/${mes}/${ano} ${hora}:${min} UTC)`
  } catch {
    return APP_BASE_VERSION
  }
}
