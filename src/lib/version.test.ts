import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import packageJson from '../../package.json'
import {
  normalizarVersao,
  isVersaoDiferente,
  consultarVersaoPublicada,
  APP_RAW_VERSION,
} from './version'

describe('version.ts', () => {
  it('normaliza versões com ou sem v inicial', () => {
    expect(normalizarVersao('v0.0.286')).toBe('0.0.286')
    expect(normalizarVersao('0.0.286')).toBe('0.0.286')
    expect(normalizarVersao(' V0.0.286 ')).toBe('0.0.286')
    expect(normalizarVersao('')).toBe('')
    expect(normalizarVersao(null)).toBe('')
    expect(normalizarVersao(undefined)).toBe('')
  })

  it('identifica corretamente quando a versão remota é diferente da versão local', () => {
    expect(isVersaoDiferente('0.0.288', '0.0.287')).toBe(true)
    expect(isVersaoDiferente('v0.0.288', '0.0.287')).toBe(true)
    expect(isVersaoDiferente('0.0.288', '0.0.288')).toBe(false)
    expect(isVersaoDiferente('v0.0.288', '0.0.288')).toBe(false)
    expect(isVersaoDiferente(null, '0.0.288')).toBe(false)
    expect(isVersaoDiferente('', '0.0.288')).toBe(false)
  })

  it('APP_RAW_VERSION reflete a versão atual da aplicação vinda do package.json', () => {
    expect(APP_RAW_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
    expect(APP_RAW_VERSION).toBe(packageJson.version)
  })

  describe('consultarVersaoPublicada', () => {
    const originalFetch = globalThis.fetch

    beforeEach(() => {
      vi.restoreAllMocks()
    })

    afterEach(() => {
      globalThis.fetch = originalFetch
    })

    it('retorna os dados de versão quando a resposta for ok', async () => {
      const mockPayload = { version: '0.0.286', buildTime: '2026-04-18T18:00:00.000Z' }
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockPayload,
      } as unknown as Response)

      const result = await consultarVersaoPublicada()
      expect(result).toEqual(mockPayload)
      expect(globalThis.fetch).toHaveBeenCalled()
      const [url, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0]
      expect(url).toContain('/version.json')
      expect(init?.cache).toBe('no-store')
    })

    it('retorna null se a resposta não for ok ou falhar na rede', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      } as unknown as Response)

      const result = await consultarVersaoPublicada()
      expect(result).toBeNull()
    })

    it('retorna null silenciosamente se fetch lançar erro de rede', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network offline'))

      const result = await consultarVersaoPublicada()
      expect(result).toBeNull()
    })
  })
})
