import { describe, it } from 'vitest'
import { inspecionarConciliacao } from './conciliacaoInspecaoReal'

describe('Inspecao conciliacao real', () => {
  it('inspeciona ifood', async () => {
    const data = await inspecionarConciliacao('ifood')
    const resumo: any = {}
    for (const name of data.sheetNames) {
      resumo[name] = data.sheets[name].slice(0, 5)
    }
    throw new Error('DUMP_IFOOD: ' + JSON.stringify(resumo))
  }, 30000)

  it('inspeciona cielo', async () => {
    try {
      const data = await inspecionarConciliacao('cielo')
      console.log('CIELO SHEETS:', data.sheetNames)
      for (const name of data.sheetNames) {
        console.log(`CIELO SHEET [${name}] row 0:`, JSON.stringify(data.sheets[name][0]))
        console.log(`CIELO SHEET [${name}] row 1:`, JSON.stringify(data.sheets[name][1]))
        console.log(`CIELO SHEET [${name}] row 2:`, JSON.stringify(data.sheets[name][2]))
        console.log(`CIELO SHEET [${name}] row 3:`, JSON.stringify(data.sheets[name][3]))
      }
    } catch (e: any) {
      console.error('ERRO CIELO:', e.message)
    }
  }, 30000)

  it('inspeciona alelo', async () => {
    try {
      const data = await inspecionarConciliacao('alelo')
      console.log('ALELO SHEETS:', data.sheetNames)
      for (const name of data.sheetNames) {
        console.log(`ALELO SHEET [${name}] row 0:`, JSON.stringify(data.sheets[name][0]))
        console.log(`ALELO SHEET [${name}] row 1:`, JSON.stringify(data.sheets[name][1]))
        console.log(`ALELO SHEET [${name}] row 2:`, JSON.stringify(data.sheets[name][2]))
        console.log(`ALELO SHEET [${name}] row 3:`, JSON.stringify(data.sheets[name][3]))
      }
    } catch (e: any) {
      console.error('ERRO ALELO:', e.message)
    }
  }, 30000)
})
