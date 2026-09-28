import { describe, it } from 'vitest'
import { inspecionarTudo } from './metasInspecaoReal'

describe('dump da planilha real', () => {
  it('imprime estrutura das abas L03, L04, L09, L10', async () => {
    const data = await inspecionarTudo()
    const out: Record<string, any[]> = {}
    for (const [k, v] of Object.entries(data)) {
      if (/L0?3|L0?4|L0?9|L10/i.test(k)) {
        out[k] = (v as any[]).slice(0, 10)
      }
    }
    throw new Error('DUMP_REAL:\n' + JSON.stringify(out, null, 2))
  }, 30000)
})
