import { describe, it, expect, vi, beforeEach } from 'vitest'
import { marcarParcelasComoPagasEmBloco, salvarLancamentoDespesa } from './despesas'
import pb from '@/lib/pocketbase/client'

describe('Melhorias em /despesas: Performance de gravação e Pagamento em bloco', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('marcarParcelasComoPagaEmBloco deve usar pb.createBatch() e enviar atualizações em lote', async () => {
    const mockBatchSend = vi.fn().mockResolvedValue([
      { status: 200, body: { id: 'parc1', status: 'Paga', data_pagamento: '2026-03-25' } },
      { status: 200, body: { id: 'parc2', status: 'Paga', data_pagamento: '2026-03-25' } },
    ])
    const mockBatchUpdate = vi.fn()
    const mockCreateBatch = vi.fn().mockReturnValue({
      collection: () => ({
        update: mockBatchUpdate,
      }),
      send: mockBatchSend,
    })

    vi.spyOn(pb, 'createBatch').mockImplementation(mockCreateBatch as any)

    const resultado = await marcarParcelasComoPagasEmBloco({
      parcelaIds: ['parc1', 'parc2'],
      dataPagamento: '2026-03-25',
      usuarioId: 'user123',
      usuarioNome: 'Admin Financeiro',
    })

    expect(mockCreateBatch).toHaveBeenCalled()
    expect(mockBatchUpdate).toHaveBeenCalledTimes(2)
    expect(mockBatchSend).toHaveBeenCalled()
    expect(resultado.sucesso).toBe(true)
    expect(resultado.total).toBe(2)
    expect(resultado.atualizadas).toHaveLength(2)
  })

  it('salvarLancamentoDespesa deve criar parcelas filhas via lote (batch) e retorná-las anexadas', async () => {
    const mockLancCriado = {
      id: 'lanc100',
      tipo: 'despesa',
      classificacao: 'Despesa',
      valor: 300,
      loja_id: 'loja1',
      competencia: '2026-03',
      data: '2026-03-10',
    }

    vi.spyOn(pb, 'collection').mockImplementation((collName: string) => {
      if (collName === 'despesas_lancamentos') {
        return {
          create: vi.fn().mockResolvedValue(mockLancCriado),
        } as any
      }
      return {} as any
    })

    const mockBatchSend = vi.fn().mockResolvedValue([
      { status: 200, body: { id: 'parc101', valor: 100, status: 'Pendente' } },
      { status: 200, body: { id: 'parc102', valor: 100, status: 'Pendente' } },
      { status: 200, body: { id: 'parc103', valor: 100, status: 'Pendente' } },
    ])
    const mockBatchCreate = vi.fn()
    vi.spyOn(pb, 'createBatch').mockReturnValue({
      collection: () => ({
        create: mockBatchCreate,
      }),
      send: mockBatchSend,
    } as any)

    const lancSalvo = await salvarLancamentoDespesa({
      tipo: 'despesa',
      loja_id: 'loja1',
      data: '2026-03-10',
      competencia: '2026-03',
      valor: 300,
      qtd_parcelas: 3,
      periodicidade: 'mensal',
    })

    expect(lancSalvo.id).toBe('lanc100')
    expect(mockBatchCreate).toHaveBeenCalledTimes(3)
    expect(mockBatchSend).toHaveBeenCalledTimes(1)
    expect((lancSalvo as any).parcelasGeradas).toHaveLength(3)
  })
})
