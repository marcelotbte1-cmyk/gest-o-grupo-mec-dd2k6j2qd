import { describe, it, expect, beforeAll } from 'vitest'
import pb from '@/lib/pocketbase/client'
import { salvarContratoLocacao } from './contratosLocacao'
import { toInputDate } from '@/lib/formatters'
import type { ContratoLocacao } from '@/types'

describe('Validação E2E de Persistência de Contratos de Locação', () => {
  let contratos: ContratoLocacao[] = []

  beforeAll(async () => {
    // Busca 3 contratos reais do banco
    contratos = await pb.collection('contratos_locacao').getFullList<ContratoLocacao>({
      sort: 'loja_id',
    })
  })

  it('salva alterações de datas em 3 contratos diferentes e valida persistência', async () => {
    expect(contratos.length).toBeGreaterThanOrEqual(3)

    const c1 = contratos[0]
    const c2 = contratos[1]
    const c3 = contratos[2]

    // 1. Edição do contrato 1 (vencimento e renovatória)
    const dataVenc1Original = c1.data_vencimento
    const novaDataVenc1 = '2027-11-15'
    const salvo1 = await salvarContratoLocacao({
      id: c1.id,
      loja_id: c1.loja_id,
      data_vencimento: novaDataVenc1,
    })
    expect(salvo1.data_vencimento).toContain('2027-11-15')

    // 2. Edição do contrato 2
    const dataVenc2Original = c2.data_vencimento
    const novaDataVenc2 = '2032-08-20'
    const salvo2 = await salvarContratoLocacao({
      id: c2.id,
      loja_id: c2.loja_id,
      data_vencimento: novaDataVenc2,
    })
    expect(salvo2.data_vencimento).toContain('2032-08-20')

    // 3. Edição do contrato 3
    const dataNeg3Original = c3.data_negociacao_renovatoria
    const novaDataNeg3 = '2028-05-10'
    const salvo3 = await salvarContratoLocacao({
      id: c3.id,
      loja_id: c3.loja_id,
      data_negociacao_renovatoria: novaDataNeg3,
    })
    expect(salvo3.data_negociacao_renovatoria).toContain('2028-05-10')

    // 4. Recarregar do banco (semelhante ao reload da página) e conferir que as 3 gravações persistiram
    const check1 = await pb.collection('contratos_locacao').getOne<ContratoLocacao>(c1.id)
    const check2 = await pb.collection('contratos_locacao').getOne<ContratoLocacao>(c2.id)
    const check3 = await pb.collection('contratos_locacao').getOne<ContratoLocacao>(c3.id)

    expect(check1.data_vencimento).toContain('2027-11-15')
    expect(check2.data_vencimento).toContain('2032-08-20')
    expect(check3.data_negociacao_renovatoria).toContain('2028-05-10')

    // 5. Restaurar valores originais
    await salvarContratoLocacao({
      id: c1.id,
      loja_id: c1.loja_id,
      data_vencimento: dataVenc1Original,
    })
    await salvarContratoLocacao({
      id: c2.id,
      loja_id: c2.loja_id,
      data_vencimento: dataVenc2Original,
    })
    await salvarContratoLocacao({
      id: c3.id,
      loja_id: c3.loja_id,
      data_negociacao_renovatoria: dataNeg3Original,
    })

    const rest1 = await pb.collection('contratos_locacao').getOne<ContratoLocacao>(c1.id)
    const rest2 = await pb.collection('contratos_locacao').getOne<ContratoLocacao>(c2.id)
    const rest3 = await pb.collection('contratos_locacao').getOne<ContratoLocacao>(c3.id)

    expect(rest1.data_vencimento).toBe(dataVenc1Original)
    expect(rest2.data_vencimento).toBe(dataVenc2Original)
    expect(rest3.data_negociacao_renovatoria).toBe(dataNeg3Original)
  })

  it('valida que toInputDate normaliza corretamente datas com espaço do PocketBase', () => {
    // PocketBase salva com espaço: "2029-07-01 00:00:00.000Z"
    const dataPbComEspaco = '2029-07-01 00:00:00.000Z'
    // split('T')[0] falhava e retornava a string inteira "2029-07-01 00:00:00.000Z" (inválida para input type="date")
    expect(dataPbComEspaco.split('T')[0]).toBe('2029-07-01 00:00:00.000Z')

    // toInputDate corta corretamente em '2029-07-01'
    expect(toInputDate(dataPbComEspaco)).toBe('2029-07-01')
    expect(toInputDate('2026-06-30 00:00:00.000Z')).toBe('2026-06-30')
    expect(toInputDate('2028-11-02T00:00:00.000Z')).toBe('2028-11-02')
  })
})
