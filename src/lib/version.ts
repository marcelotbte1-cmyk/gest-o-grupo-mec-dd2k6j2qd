/**
 * Informações de versão e build da aplicação.
 * Derivada do build/bundle atual para comprovar qual bundle está rodando no cliente.
 * Atualizado a cada build de produção / ciclo de versionamento.
 */

import packageJson from '../../package.json'
import { GENERATED_BUILD_TIME, GENERATED_APP_VERSION } from './buildTime.generated'

// Timestamp do bundle atualizado para este ciclo
// 1) Se __BUILD_TIME__ for injetado pelo bundler define, usa-o
// 2) Caso contrário, usa GENERATED_BUILD_TIME gravado em prebuild (scripts/generate-version.mjs)
// 3) Fallback em caso extremo: data do momento do carregamento
export const APP_BUILD_TIME =
  typeof __BUILD_TIME__ !== 'undefined' && __BUILD_TIME__
    ? __BUILD_TIME__
    : typeof GENERATED_BUILD_TIME !== 'undefined' && GENERATED_BUILD_TIME
      ? GENERATED_BUILD_TIME
      : new Date().toISOString()
export const BUILD_TIME = APP_BUILD_TIME

// Versão da aplicação obtida do buildTime.generated / package.json para nunca mais dessincronizar
export const APP_RAW_VERSION =
  typeof GENERATED_APP_VERSION !== 'undefined' && GENERATED_APP_VERSION
    ? GENERATED_APP_VERSION
    : (packageJson && typeof packageJson.version === 'string' && packageJson.version) || '0.0.331'
export const APP_BASE_VERSION = `v${APP_RAW_VERSION}`

export interface ServerVersionInfo {
  version: string
  buildTime?: string
}

/**
 * Normaliza strings de versão removendo 'v' inicial e espaços para comparação robusta
 * Ex: 'v0.0.286' e '0.0.286' são consideradas iguais.
 */
export function normalizarVersao(v?: string | null): string {
  if (!v) return ''
  return String(v).trim().replace(/^v/i, '')
}

/**
 * Compara se a versão remota é diferente da versão atualmente em execução.
 * Retorna true se houver nova versão identificada.
 */
export function isVersaoDiferente(
  versaoRemota?: string | null,
  versaoLocal: string = APP_RAW_VERSION,
): boolean {
  const normRemota = normalizarVersao(versaoRemota)
  const normLocal = normalizarVersao(versaoLocal)
  if (!normRemota) return false
  return normRemota !== normLocal
}

/**
 * Consulta o arquivo estático /version.json com cache no-store
 */
export async function consultarVersaoPublicada(): Promise<ServerVersionInfo | null> {
  try {
    const timestamp = Date.now()
    // Força tanto o cabeçalho no-store quanto querystring com timestamp para furar qualquer cache intermediário
    const res = await fetch(`/version.json?_t=${timestamp}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    })
    if (!res.ok) {
      return null
    }
    const data = await res.json()
    if (data && typeof data.version === 'string') {
      return data as ServerVersionInfo
    }
    return null
  } catch (err) {
    // Falhas de rede transitórias não devem quebrar o app
    console.debug('[VersionCheck] Falha ao verificar version.json:', err)
    return null
  }
}

/**
 * Força recarga completa da aplicação para carregar o bundle atualizado
 */
export function recarregarAppCompleto(): void {
  try {
    if (typeof window !== 'undefined') {
      // reload com forceReload se suportado em browsers legados ou reload simples
      const loc = window.location as unknown as {
        reload: (forceReload?: boolean) => void
        replace: (url: string) => void
      }
      if (typeof loc.reload === 'function') {
        try {
          loc.reload(true)
          return
        } catch {
          loc.reload()
          return
        }
      }
      if (typeof loc.replace === 'function') {
        loc.replace(window.location.pathname + window.location.search)
      }
    }
  } catch {
    if (typeof window !== 'undefined') {
      window.location.reload()
    }
  }
}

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
