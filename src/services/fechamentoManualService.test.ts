import { describe, it, expect, vi, beforeEach } from 'vitest'
import pb from '@/lib/pocketbase/client'
import { persistirFechamentoManual } from './fechamentoManualService'
import {
  calcularLinhaRecebimento,
  calcularTotaisRecebimentos,
  LinhaRecebimentoForm,
} from '@/types/fechamentoRecebimentos'

vi.mock('@/lib/pocketbase/client', () => {
  const getFullListMock = vi.fn().mockResolvedValue([])
  const createMock = vi.fn().mockResolvedValue({ id: 'fech_123' })
  const updateMock = vi.fn().mockResolvedValue({ id: 'fech_123' })
  const getOneMock = vi.fn().mockResolvedValue({ id: 'fech_123' })

  return {
    default: {
      collection: vi.fn((name: string) => {
        return {
          getFullList: getFullListMock,
          create: createMock,
          update: updateMock,
          getOne: getOneMock,
        }
      }),
    },
  }
})

describe('persistirFechamentoManual', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('deve sincronizar com caixinha_movimentos ESTRITAMENTE a sangria em dinheiro, excluindo sangria de cancelamentos', async () => {
    const linhas: LinhaRecebimentoForm[] = [
      calcularLinhaRecebimento({
        id: 'dinheiro',
        tipoRecebimento: 'Dinheiro',
        valor: 1000.0,
        deposito: 500.0,
        sangria: 120.0, // sangria em dinheiro para caixinha
        taxa: 0,
        real: 1380.0,
        moedas: 15.0,
      }),
      calcularLinhaRecebimento({
        id: 'tef_cred_rot',
        tipoRecebimento: 'CARTAO CREDITO-TEF Credito-Rotativo',
        valor: 2000.0,
        deposito: 0,
        sangria: 80.0, // sangria em TEF = cancelamento de vendas
        taxa: 20.0,
        real: 1900.0,
      }),
    ]

    const totais = calcularTotaisRecebimentos(linhas)

    // Verifica que totais refletem a separação
    expect(totais.sangriaDinheiro).toBe(120.0)
    expect(totais.sangriaCancelamentos).toBe(80.0)
    expect(totais.vendaLiquidaDia).toBe(3000.0 - 20.0 - 80.0) // 2900.00
    expect(totais.envelopeDinheiro).toBe(1380.0 - 500.0 - 15.0) // 865.00

    const mockCollection = vi.mocked(pb.collection)
    const mockCaixinhaCreate = vi.fn().mockResolvedValue({ id: 'cx_1' })
    const mockFechamentoCreate = vi.fn().mockResolvedValue({ id: 'fech_456' })

    mockCollection.mockImplementation((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
          create: mockFechamentoCreate,
          update: vi.fn(),
          getOne: vi.fn(),
        } as any
      }
      if (name === 'caixinha_movimentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
          create: mockCaixinhaCreate,
          update: vi.fn(),
        } as any
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 'mock' }),
        update: vi.fn(),
      } as any
    })

    const result = await persistirFechamentoManual({
      lojaId: 'loja_1',
      dataIso: '2026-09-16',
      responsavelNome: 'Operador Teste',
      temperaturaLoja: 23,
      temperaturaEstoque: 22.5,
      quantidadeTickets: 50,
      ticketMedio: 58.0,
      observacoes: 'Teste unitário',
      linhas,
      totais,
      fundoFixoLoja: 500,
    })

    expect(result.id).toBe('fech_456')

    // 1. Verifica payload do fechamento
    expect(mockFechamentoCreate).toHaveBeenCalledTimes(1)
    const fechamentoPayload = mockFechamentoCreate.mock.calls[0][0]
    expect(fechamentoPayload.total_sangria).toBe(200.0) // soma geral
    expect(fechamentoPayload.total_sangria_caixinha).toBe(120.0) // ESTRITAMENTE dinheiro
    expect(fechamentoPayload.total_cancelamentos).toBe(80.0) // cancelamentos de outras formas
    expect(fechamentoPayload.total_envelope).toBe(865.0)
    expect(fechamentoPayload.total_dia).toBe(2900.0)
    expect(fechamentoPayload.detalhes_conciliacao.total_sangria_caixinha).toBe(120.0)
    expect(fechamentoPayload.detalhes_conciliacao.total_cancelamentos).toBe(80.0)
    expect(fechamentoPayload.detalhes_conciliacao.cancelamentos_por_forma).toEqual([
      { formaId: 'tef_cred_rot', formaNome: 'CARTAO CREDITO-TEF Credito-Rotativo', valor: 80.0 },
    ])

    // 2. Verifica caixinha_movimentos: chamada de sangria deve usar valor 120.00 (nunca 200.00)
    const caixinhaCalls = mockCaixinhaCreate.mock.calls
    const sangriaCall = caixinhaCalls.find(
      (call: any[]) => call[0].descricao && call[0].descricao.includes('Sangria do Caixa'),
    )
    expect(sangriaCall).toBeDefined()
    expect(sangriaCall[0].valor).toBe(120.0) // ESTRITAMENTE 120.00, NÃO 200.00
    expect(sangriaCall[0].credito).toBe(120.0)

    // 3. Verifica moedas no caixinha: valor 15.00
    const moedasCall = caixinhaCalls.find(
      (call: any[]) => call[0].descricao && call[0].descricao.includes('Entrada de Moedas'),
    )
    expect(moedasCall).toBeDefined()
    expect(moedasCall[0].valor).toBe(15.0)
  })
})
