/**
 * Informações de versão e build da aplicação.
 * Derivada do build/bundle atual para comprovar qual bundle está rodando no cliente.
 * Atualizado a cada build de produção / ciclo de versionamento.
 */

import packageJson from '../../package.json'

// Timestamp do bundle atualizado para este ciclo
// BUILD_TIME gravado no momento da geração do bundle (build estático) ou constante
// fallback caso __BUILD_TIME__ não seja injetado
// Se __BUILD_TIME__ não for injetado pelo bundler, utilizamos a data do momento do carregamento deste módulo
// ou a data/hora gerada no build
export const BUILD_TIME =
  typeof __BUILD_TIME__ !== 'undefined' && __BUILD_TIME__
    ? __BUILD_TIME__
    : '2026-04-06T20:30:00.000Z'
export const APP_BASE_VERSION = `v${packageJson.version}`

/**
 * Retorna o rótulo linear da versão com data/hora do build para conferência no header
 * Ex: "v0.0.243 (06/04/2026 20:30 UTC)"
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
