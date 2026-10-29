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

  it('salvarLancamentoDespesa na edição deve propagar atribuição (loja) para parcelas Pagas preservando valor, datas e status', async () => {
    const lancExistente = {
      id: 'lanc_condo',
      tipo: 'despesa',
      classificacao: 'Despesa',
      valor: 10950.53,
      loja_id: 'loja_l01',
      competencia: '2026-10',
      data: '2026-10-05',
      historico_auditoria: [],
    }

    const parcelaPagaExistente = {
      id: 'parc_condo_1',
      lancamento_id: 'lanc_condo',
      loja_id: 'loja_canais', // divergente em relação ao lançamento / input
      tipo: 'despesa',
      classificacao: 'Despesa',
      valor: 10950.53,
      data_vencimento: '2026-10-05',
      data_pagamento: '2026-10-29',
      status: 'Paga',
      numero_parcela: 1,
      total_parcelas: 1,
      identificador_parcela: '1/1',
    }

    const auditoriaCreateMock = vi.fn().mockResolvedValue({})
    const lancUpdateMock = vi.fn().mockResolvedValue({
      ...lancExistente,
      loja_id: 'loja_l01',
    })

    vi.spyOn(pb, 'collection').mockImplementation((collName: string) => {
      if (collName === 'despesas_lancamentos') {
        return {
          getOne: vi.fn().mockResolvedValue(lancExistente),
          update: lancUpdateMock,
        } as any
      }
      if (collName === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([parcelaPagaExistente]),
        } as any
      }
      if (collName === 'auditoria') {
        return {
          create: auditoriaCreateMock,
        } as any
      }
      return {} as any
    })

    const batchUpdateMock = vi.fn()
    const batchSendMock = vi.fn().mockResolvedValue([
      {
        status: 200,
        body: {
          ...parcelaPagaExistente,
          loja_id: 'loja_l01',
        },
      },
    ])
    vi.spyOn(pb, 'createBatch').mockReturnValue({
      collection: () => ({
        update: batchUpdateMock,
      }),
      send: batchSendMock,
    } as any)

    // Salvar sem mudar nada do lançamento (ambos loja_l01), mas a parcela estava com loja_canais -> autorrepara
    const resultado = await salvarLancamentoDespesa({
      id: 'lanc_condo',
      tipo: 'despesa',
      classificacao: 'Despesa',
      loja_id: 'loja_l01',
      data: '2026-10-05',
      competencia: '2026-10',
      valor: 10950.53,
      usuario_id: 'user_fin',
      usuario_nome: 'Coordenação Financeira',
      motivo_auditoria: 'Salvar sem alteração para autorreparo de centro de custo',
    })

    // Batch deve ser chamado para atualizar a parcela paga
    expect(batchUpdateMock).toHaveBeenCalledWith('parc_condo_1', {
      tipo: 'despesa',
      classificacao: 'Despesa',
      loja_id: 'loja_l01',
      fornecedor_id: null,
      fornecedor_nome: '',
    })
    expect(batchSendMock).toHaveBeenCalledTimes(1)

    // Parcela paga deve ter recebido loja nova preservando valor, datas e status
    const parcelasRetorno = (resultado as any).parcelasGeradas
    expect(parcelasRetorno).toHaveLength(1)
    expect(parcelasRetorno[0].loja_id).toBe('loja_l01')
    expect(parcelasRetorno[0].status).toBe('Paga')
    expect(parcelasRetorno[0].valor).toBe(10950.53)
    expect(parcelasRetorno[0].data_pagamento).toBe('2026-10-29')
    expect(parcelasRetorno[0].data_vencimento).toBe('2026-10-05')

    // Auditoria específica de parcelas pagas deve ter sido chamada
    const auditoriaPagasCall = auditoriaCreateMock.mock.calls.find(
      (c) => c[0]?.campo === 'atribuicao_parcelas_pagas',
    )
    expect(auditoriaPagasCall).toBeDefined()
    expect(auditoriaPagasCall[0].justificativa).toContain('loja de loja_canais para loja_l01')
  })
})
