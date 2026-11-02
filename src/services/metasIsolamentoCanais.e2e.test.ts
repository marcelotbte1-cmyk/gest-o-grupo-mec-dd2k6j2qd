import { describe, it, expect, beforeAll } from 'vitest'
import PocketBase from 'pocketbase'

const PB_URL = 'https://gestao-operacional-grupo-mec-be3ab.shrd03.internal.goskip.dev'

describe('Isolamento de Lojas e Exceção Canais na API (0.0.344 / 0196)', () => {
  let adminClient: PocketBase
  let gerenteL01Client: PocketBase
  let gerenteL02Client: PocketBase
  let gerenteL03Client: PocketBase

  beforeAll(async () => {
    adminClient = new PocketBase(PB_URL)
    gerenteL01Client = new PocketBase(PB_URL)
    gerenteL02Client = new PocketBase(PB_URL)
    gerenteL03Client = new PocketBase(PB_URL)

    await Promise.all([
      adminClient.collection('users').authWithPassword('marcelotbte1@gmail.com', 'Skip@Pass'),
      gerenteL01Client
        .collection('users')
        .authWithPassword('gerente.loja1@grupomec.com.br', 'Skip@Pass'),
      gerenteL02Client
        .collection('users')
        .authWithPassword('gerente.loja2@grupomec.com.br', 'Skip@Pass'),
      gerenteL03Client
        .collection('users')
        .authWithPassword('gerente.loja3@grupomec.com.br', 'Skip@Pass'),
    ])
  })

  it('Administrador lista todas as lojas (incluindo L01, L02, L03 e CANAIS)', async () => {
    const lojas = await adminClient.collection('lojas').getFullList()
    expect(lojas.length).toBeGreaterThanOrEqual(11)
    const codigos = lojas.map((l) => l.codigo)
    expect(codigos).toContain('Loja 01')
    expect(codigos).toContain('Loja 02')
    expect(codigos).toContain('Loja 03')
    expect(codigos).toContain('CANAIS')
  })

  it('Gerente Loja 01 vê APENAS Loja 01 (NÃO vê L02, L03 nem CANAIS)', async () => {
    const lojas = await gerenteL01Client.collection('lojas').getFullList()
    const codigos = lojas.map((l) => l.codigo)
    expect(codigos).toContain('Loja 01')
    expect(codigos).not.toContain('Loja 02')
    expect(codigos).not.toContain('Loja 03')
    expect(codigos).not.toContain('CANAIS')
    expect(lojas.length).toBe(1)
  })

  it('Gerente Loja 03 vê APENAS Loja 03 (NÃO vê L01, L02 nem CANAIS)', async () => {
    const lojas = await gerenteL03Client.collection('lojas').getFullList()
    const codigos = lojas.map((l) => l.codigo)
    expect(codigos).toContain('Loja 03')
    expect(codigos).not.toContain('Loja 01')
    expect(codigos).not.toContain('Loja 02')
    expect(codigos).not.toContain('CANAIS')
    expect(lojas.length).toBe(1)
  })

  it('Gerente Loja 02 vê Loja 02 e EXCLUSIVAMENTE a exceção CANAIS (NÃO vê L01 nem L03)', async () => {
    const lojas = await gerenteL02Client.collection('lojas').getFullList()
    const codigos = lojas.map((l) => l.codigo)
    expect(codigos).toContain('Loja 02')
    expect(codigos).toContain('CANAIS')
    expect(codigos).not.toContain('Loja 01')
    expect(codigos).not.toContain('Loja 03')
    expect(lojas.length).toBe(2)
  })

  it('Metas mensais / config: Gerente L01 não vê metas da L02 nem de CANAIS', async () => {
    const metasL01 = await gerenteL01Client.collection('metas_mensais').getFullList()
    for (const m of metasL01) {
      expect(m.loja_id).not.toBe('ntw4a5iaer4dvcg') // L02 ID
      expect(m.loja_id).not.toBe('lasdb60j4uujslt') // CANAIS ID
    }
  })

  it('Metas lojas config: Gerente L02 vê config da L02 e da CANAIS', async () => {
    const configsL02 = await gerenteL02Client.collection('metas_lojas_config').getFullList()
    const lojaIds = configsL02.map((c) => c.loja_id)
    expect(lojaIds).toContain('lasdb60j4uujslt') // CANAIS
  })
})
