import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  calcularDreIloMes,
  carregarDadosDreGradeAno,
  carregarDadosDreCompetencias,
  apurarDreIloEmMemoria,
} from './despesas'
import pb from '@/lib/pocketbase/client'
import type { Loja } from '@/types'

vi.mock('@/lib/pocketbase/client', () => {
  return {
    default: {
      collection: vi.fn(),
    },
  }
})

describe('calcularDreIloMes - Fonte de Faturamento e decomposição do ILO', () => {
  const mockLojas = [
    {
      id: 'loja1',
      codigo: 'Loja 01',
      nome: 'Cacau Show Taubaté Shopping',
      segmento: 'Franquia Cacau Show',
      cidade: 'Taubaté',
      local_tipo: 'Loja de Shopping',
      gerente: 'Cesar',
      qtd_caixas: 3,
      responsavel_fechamento: 'Funcionário',
      percentual_gis: 0.7,
      modulo_telemetria: true,
      modulo_fornecedor: false,
      empresa_id: 'emp1',
      d_plus_deposito: 0,
      created: '2025-01-01',
      updated: '2025-01-01',
    },
    {
      id: 'loja4',
      codigo: 'Loja 04',
      nome: 'Havaianas Taubaté Shopping',
      segmento: 'Franquia da Havaianas',
      cidade: 'Taubaté',
      local_tipo: 'Loja de Shopping',
      gerente: 'Mariana',
      qtd_caixas: 2,
      responsavel_fechamento: 'Funcionário',
      percentual_gis: 0.7,
      modulo_telemetria: false,
      modulo_fornecedor: false,
      empresa_id: 'emp2',
      d_plus_deposito: 0,
      created: '2025-01-01',
      updated: '2025-01-01',
    },
  ] as Loja[]

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('quando NÃO houver fechamentos diários, deve usar o realizado importado de metas_distribuicao_diaria', async () => {
    const mockCollection = vi.fn().mockImplementation((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm1',
              competencia: '2026-01',
              loja_id: 'loja1',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 41,
            },
            {
              id: 'm2',
              competencia: '2026-01',
              loja_id: 'loja4',
              operacao_codigo: 'havaianas',
              margem_cmv_percentual: 58,
            },
          ]),
        }
      }
      if (name === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'p1',
              loja_id: 'loja1',
              tipo: 'despesa',
              classificacao: 'Despesa',
              descricao: 'Aluguel fixo',
              valor: 5000,
              data_pagamento: '2026-01-10',
              status: 'Paga',
            },
          ]),
        }
      }
      if (name === 'metas_distribuicao_diaria') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'dist1',
              loja_id: 'loja1',
              competencia: '2026-01',
              data: '2026-01-02 00:00:00.000Z',
              dia_mes: 2,
              realizado_faturamento_dia: 10000,
            },
            {
              id: 'dist2',
              loja_id: 'loja4',
              competencia: '2026-01',
              data: '2026-01-03 00:00:00.000Z',
              dia_mes: 3,
              realizado_faturamento_dia: 20000,
            },
          ]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const resultado = await calcularDreIloMes({
      competencia: '2026-01',
      lojas: mockLojas,
    })

    // Fonte deve ser metas_distribuicao_diaria
    expect(resultado.fonteFaturamento).toBe('metas_distribuicao_diaria')
    expect(resultado.fonteFaturamentoDescricao).toBe(
      'Faturamento do realizado importado das planilhas de fechamento',
    )

    // Faturamento total = 10.000 (Cacau Show) + 20.000 (Havaianas) = 30.000
    expect(resultado.faturamentoTotal).toBe(30000)

    // Despesas operacionais em caixa = 5000
    expect(resultado.despesasOperacionaisCaixa).toBe(5000)

    // CMV = faturamento * (100 - margem%) / 100
    // Cacau: 10.000 * (100 - 41) / 100 = 10.000 * 0.59 = 5.900
    // Havaianas: 20.000 * (100 - 58) / 100 = 20.000 * 0.42 = 8.400
    // CMV Total = 5.900 + 8.400 = 14.300
    expect(resultado.cmvTotal).toBe(14300)

    // ILO = 30.000 - 5.000 - 14.300 = 10.700
    expect(resultado.resultadoIlo).toBe(10700)
    expect(resultado.iloMargemPct).toBeCloseTo((10700 / 30000) * 100, 1)

    // Operações detalhadas
    const opCacau = resultado.operacoes.find((o) => o.operacaoCodigo === 'cacau_show')
    expect(opCacau?.faturamento).toBe(10000)
    expect(opCacau?.valorCmv).toBe(5900)

    const opHav = resultado.operacoes.find((o) => o.operacaoCodigo === 'havaianas')
    expect(opHav?.faturamento).toBe(20000)
    expect(opHav?.valorCmv).toBe(8400)
  })

  it('quando HOUVER fechamentos diários, eles devem prevalecer', async () => {
    const mockCollection = vi.fn().mockImplementation((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'fech1',
              loja_id: 'loja1',
              data: '2026-01-02 00:00:00.000Z',
              total_dia: 15000,
            },
          ]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm1',
              competencia: '2026-01',
              loja_id: 'loja1',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 41,
            },
          ]),
        }
      }
      if (name === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
        }
      }
      if (name === 'metas_distribuicao_diaria') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'dist1',
              loja_id: 'loja1',
              competencia: '2026-01',
              data: '2026-01-02 00:00:00.000Z',
              realizado_faturamento_dia: 99999, // não deve ser usado porque fechamentos prevalecem
            },
          ]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const resultado = await calcularDreIloMes({
      competencia: '2026-01',
      lojaId: 'loja1',
      lojas: mockLojas,
    })

    expect(resultado.fonteFaturamento).toBe('fechamentos')
    expect(resultado.fonteFaturamentoDescricao).toBe('Faturamento dos fechamentos diários')
    expect(resultado.faturamentoTotal).toBe(15000)
    // CMV = 15000 * (100 - 41) / 100 = 15000 * 0.59 = 8850
    expect(resultado.cmvTotal).toBe(15000 * 0.59)
  })

  it('deve carregar grade DRE anual para FechamentoMesLojaTab com 4 linhas empilhadas', async () => {
    const { carregarDadosDreGradeAno } = await import('./despesas')
    const mockCollection = vi.fn().mockImplementation((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'fech1',
              loja_id: 'loja1',
              data: '2026-01-05 00:00:00.000Z',
              total_dia: 10000,
            },
          ]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm1',
              competencia: '2026-01',
              loja_id: 'loja1',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 40,
            },
          ]),
        }
      }
      if (name === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'p1',
              loja_id: 'loja1',
              tipo: 'despesa',
              classificacao: 'Despesa',
              descricao: 'Luz',
              valor: 1000,
              data_pagamento: '2026-01-10',
              status: 'Paga',
            },
          ]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const gradeAno = await carregarDadosDreGradeAno({
      ano: 2026,
      lojas: mockLojas,
    })

    expect(gradeAno.mapaCelula).toBeDefined()
    expect(gradeAno.mapaTotalLoja).toBeDefined()
    expect(gradeAno.mapaTotalMes).toBeDefined()
    expect(gradeAno.totalGeral).toBeDefined()

    const celulaJanL1 = gradeAno.mapaCelula.get('1_2026-01')
    expect(celulaJanL1).toBeDefined()
    expect(celulaJanL1?.faturamento).toBe(10000)
    expect(celulaJanL1?.despesas).toBe(1000)
    // CMV = 10.000 * (100 - 40) / 100 = 6.000
    // Resultado = 10.000 - 1.000 - 6.000 = 3.000
    expect(celulaJanL1?.cmv).toBe(6000)
    expect(celulaJanL1?.resultado).toBe(3000)
  })

  it('carregarDadosDreCompetencias deve carregar dados usando fallback de metas_distribuicao_diaria quando não há fechamentos e agregar por loja', async () => {
    const mockCollection = vi.fn((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
        }
      }
      if (name === 'metas_distribuicao_diaria') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'mdd1',
              competencia: '2026-01',
              loja_id: 'loja1',
              realizado_faturamento_dia: 12000,
              data: '2026-01-05',
            },
            {
              id: 'mdd2',
              competencia: '2026-01',
              loja_id: 'loja2',
              realizado_faturamento_dia: 8000,
              data: '2026-01-06',
            },
          ]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm1',
              competencia: '2026-01',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 40,
            },
          ]),
        }
      }
      if (name === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'p1',
              loja_id: 'loja1',
              tipo: 'despesa',
              classificacao: 'Despesa',
              descricao: 'Aluguel',
              valor: 2000,
              data_pagamento: '2026-01-10',
              status: 'Paga',
            },
          ]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const resultadoMulti = await carregarDadosDreCompetencias({
      competencias: ['2026-01'],
      lojas: mockLojas,
    })

    const l1 = resultadoMulti.mapaPorLojaId.get('loja1')
    expect(l1?.faturamento).toBe(12000)
    expect(l1?.despesas).toBe(2000)
    // CMV = 12000 * (100 - 40) / 100 = 7200
    expect(l1?.cmv).toBe(7200)
    expect(l1?.resultado).toBe(12000 - 2000 - 7200) // 2800

    const l2 = resultadoMulti.mapaPorLojaId.get('loja2')
    expect(l2?.faturamento).toBe(8000)
    expect(l2?.despesas).toBe(0)
    // CMV = 8000 * (100 - 40) / 100 = 4800
    expect(l2?.cmv).toBe(4800)
    expect(l2?.resultado).toBe(8000 - 0 - 4800) // 3200

    expect(resultadoMulti.totalConsolidado.faturamento).toBe(20000)
    expect(resultadoMulti.totalConsolidado.despesas).toBe(2000)
    expect(resultadoMulti.totalConsolidado.cmv).toBe(12000)
    expect(resultadoMulti.totalConsolidado.resultado).toBe(6000)
  })

  it('carregarDadosDreCompetencias deve consolidar faturamento, despesas, cmv e resultado por loja para múltiplas competências', async () => {
    const mockCollection = vi.fn((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'f1',
              loja_id: 'loja1',
              data: '2026-01-05',
              total_dia: 10000,
            },
          ]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm1',
              competencia: '2026-01',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 40,
            },
          ]),
        }
      }
      if (name === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'p1',
              loja_id: 'loja1',
              tipo: 'despesa',
              classificacao: 'Despesa',
              descricao: 'Luz',
              valor: 1000,
              data_pagamento: '2026-01-10',
              status: 'Paga',
            },
          ]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const resultadoMulti = await carregarDadosDreCompetencias({
      competencias: ['2026-01'],
      lojas: mockLojas,
    })

    expect(resultadoMulti.mapaPorLojaId).toBeDefined()
    const loja1Dados = resultadoMulti.mapaPorLojaId.get('loja1')
    expect(loja1Dados).toBeDefined()
    expect(loja1Dados?.faturamento).toBe(10000)
    expect(loja1Dados?.despesas).toBe(1000)
    // CMV = 10000 * (100 - 40) / 100 = 6000
    expect(loja1Dados?.cmv).toBe(6000)
    expect(loja1Dados?.resultado).toBe(3000)
    expect(resultadoMulti.totalConsolidado.resultado).toBe(3000)
  })

  it('validação obrigatória do usuário: L01, competência 2026-01, faturamento 273.325,27 × margem 38,57% → CMV = 273.325,27 × 61,43% = R$ 167.903,71', async () => {
    const mockCollection = vi.fn((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'f_l01',
              loja_id: 'loja1',
              data: '2026-01-15',
              total_dia: 273325.27,
            },
          ]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm_l01',
              competencia: '2026-01',
              loja_id: 'loja1',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 38.57,
              updated: '2026-01-20 12:00:00.000Z',
            },
          ]),
        }
      }
      if (name === 'despesas_parcelas') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const resultado = await calcularDreIloMes({
      competencia: '2026-01',
      lojaId: 'loja1',
      lojas: mockLojas,
    })

    expect(resultado.faturamentoTotal).toBeCloseTo(273325.27, 2)
    // 273.325,27 * (100 - 38.57) / 100 = 273.325,27 * 0.6143 = 167.903,713361
    expect(resultado.cmvTotal).toBeCloseTo(167903.71, 2)
    expect(resultado.resultadoIlo).toBeCloseTo(273325.27 - 0 - 167903.71, 2)
  })

  it('no consolidado se houver margens divergentes na mesma operação prevalece a mais recente', async () => {
    const mockCollection = vi.fn((name: string) => {
      if (name === 'fechamentos') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'f_l01',
              loja_id: 'loja1',
              data: '2026-01-10',
              total_dia: 100000,
            },
          ]),
        }
      }
      if (name === 'dre_margens_cmv') {
        return {
          getFullList: vi.fn().mockResolvedValue([
            {
              id: 'm_antiga',
              competencia: '2026-01',
              loja_id: 'loja1',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 30, // antiga
              updated: '2026-01-01 10:00:00.000Z',
            },
            {
              id: 'm_nova',
              competencia: '2026-01',
              loja_id: 'loja2',
              operacao_codigo: 'cacau_show',
              margem_cmv_percentual: 40, // mais recente deve prevalecer no consolidado
              updated: '2026-01-15 15:00:00.000Z',
            },
          ]),
        }
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      }
    })

    vi.mocked(pb.collection).mockImplementation(mockCollection as any)

    const resultado = await calcularDreIloMes({
      competencia: '2026-01',
      lojas: mockLojas,
    })

    // Deve usar margem 40% (mais recente), portanto CMV = 100.000 * (100 - 40) / 100 = 60.000
    expect(resultado.cmvTotal).toBe(60000)
    const opCacau = resultado.operacoes.find((o) => o.operacaoCodigo === 'cacau_show')
    expect(opCacau?.margemCmvPercentual).toBe(40)
    expect(opCacau?.valorCmv).toBe(60000)
  })

  it('exclui parcelas de grupos com excluir_dre=true da apuração de despesas operacionais do DRE', () => {
    const dadosBrutos = {
      competencia: '2026-01',
      fechamentos: [],
      metasDistribuicao: [],
      margens: [],
      gruposExcluidosDreIds: ['68iktz24aimd7x1'],
      parcelasCaixa: [
        // Despesa comum L01 (R$ 5.000) - entra no DRE
        {
          id: 'p1',
          lancamentoId: 'l1',
          lojaId: 'loja1',
          tipo: 'despesa' as const,
          classificacao: 'Despesa' as const,
          grupoId: 'grp_operacional',
          fornecedorNome: 'Luz e Força',
          descricao: 'Energia',
          valor: 5000,
          dataPosicionada: '2026-01-05',
          diaDoMes: 5,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-05',
          dataVencimento: '2026-01-05',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
        // 4 parcelas do grupo Despesas de Sócios (68iktz24aimd7x1) na L01 totalizando R$ 8.000 - NÃO devem entrar no DRE
        {
          id: 'p_socio1',
          lancamentoId: 'l_socio1',
          lojaId: 'loja1',
          tipo: 'despesa' as const,
          classificacao: 'Despesa' as const,
          grupoId: '68iktz24aimd7x1',
          fornecedorNome: '',
          descricao: 'Lucas 10-13/01',
          valor: 1000,
          dataPosicionada: '2026-01-10',
          diaDoMes: 10,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-10',
          dataVencimento: '2026-01-10',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
        {
          id: 'p_socio2',
          lancamentoId: 'l_socio2',
          lojaId: 'loja1',
          tipo: 'despesa' as const,
          classificacao: 'Despesa' as const,
          grupoId: '68iktz24aimd7x1',
          fornecedorNome: '',
          descricao: 'Marcio 13/01',
          valor: 4000,
          dataPosicionada: '2026-01-13',
          diaDoMes: 13,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-13',
          dataVencimento: '2026-01-13',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
        {
          id: 'p_socio3',
          lancamentoId: 'l_socio3',
          lojaId: 'loja1',
          tipo: 'despesa' as const,
          classificacao: 'Despesa' as const,
          grupoId: '68iktz24aimd7x1',
          fornecedorNome: '',
          descricao: 'Marcio 19/01',
          valor: 2000,
          dataPosicionada: '2026-01-19',
          diaDoMes: 19,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-19',
          dataVencimento: '2026-01-19',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
        {
          id: 'p_socio4',
          lancamentoId: 'l_socio4',
          lojaId: 'loja1',
          tipo: 'despesa' as const,
          classificacao: 'Despesa' as const,
          grupoId: '68iktz24aimd7x1',
          fornecedorNome: '',
          descricao: 'Lucas 20-23/01',
          valor: 1000,
          dataPosicionada: '2026-01-20',
          diaDoMes: 20,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-20',
          dataVencimento: '2026-01-20',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
      ],
    }

    // Sem filtro de excluir_dre (passando lista vazia): despesas = 5000 + 8000 = 13000
    const semExclusao = apurarDreIloEmMemoria({
      competencia: '2026-01',
      lojaId: 'loja1',
      lojas: mockLojas,
      dadosBrutos,
      gruposExcluidosDreIds: [],
    })
    expect(semExclusao.despesasOperacionaisCaixa).toBe(13000)

    // Com filtro ativo para '68iktz24aimd7x1': Desp da L01 cai exatamente R$ 8.000 ficando em 5.000
    const comExclusao = apurarDreIloEmMemoria({
      competencia: '2026-01',
      lojaId: 'loja1',
      lojas: mockLojas,
      dadosBrutos,
      gruposExcluidosDreIds: ['68iktz24aimd7x1'],
    })
    expect(comExclusao.despesasOperacionaisCaixa).toBe(5000)
    expect(semExclusao.despesasOperacionaisCaixa - comExclusao.despesasOperacionaisCaixa).toBe(8000)
    expect(comExclusao.itensDespesasCaixa).toHaveLength(1)
    expect(comExclusao.itensDespesasCaixa[0].id).toBe('p1')
  })

  it('exclui parcelas de tipo="fornecedor" do Desp/despesasOperacionaisCaixa (boletos ficam só no caixa/grade dia a dia)', () => {
    const dadosBrutos = {
      competencia: '2026-01',
      fechamentos: [],
      metasDistribuicao: [],
      margens: [],
      gruposExcluidosDreIds: [],
      parcelasCaixa: [
        // Despesa comum tipo='despesa', classificacao='Despesa'
        {
          id: 'p_desp',
          lancamentoId: 'l_desp',
          lojaId: 'loja1',
          tipo: 'despesa' as const,
          classificacao: 'Despesa' as const,
          grupoId: 'grp1',
          fornecedorNome: 'Luz',
          descricao: 'Energia',
          valor: 5000,
          dataPosicionada: '2026-01-05',
          diaDoMes: 5,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-05',
          dataVencimento: '2026-01-05',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
        // Parcela de boleto tipo='fornecedor', mas classificacao='Despesa' (ex.: boleto Água R$ 696,70 pago no caixa)
        {
          id: 'p_forn_desp',
          lancamentoId: 'l_forn',
          lojaId: 'loja1',
          tipo: 'fornecedor' as const,
          classificacao: 'Despesa' as const,
          grupoId: 'grp_agua',
          fornecedorNome: 'Água',
          descricao: 'Boleto Água',
          valor: 696.7,
          dataPosicionada: '2026-01-05',
          diaDoMes: 5,
          usouFallbackVencimento: false,
          dataPagamento: '2026-01-05',
          dataVencimento: '2026-01-05',
          numeroParcela: 1,
          totalParcelas: 1,
          identificadorParcela: '1/1',
        },
      ],
    }

    const resultado = apurarDreIloEmMemoria({
      competencia: '2026-01',
      lojaId: 'loja1',
      lojas: mockLojas,
      dadosBrutos,
      gruposExcluidosDreIds: [],
    })

    // Desp deve contar SOMENTE p_desp (5000), excluindo o boleto tipo='fornecedor' (696.70)
    expect(resultado.despesasOperacionaisCaixa).toBe(5000)
    expect(resultado.itensDespesasCaixa).toHaveLength(1)
    expect(resultado.itensDespesasCaixa[0].id).toBe('p_desp')
  })
})
