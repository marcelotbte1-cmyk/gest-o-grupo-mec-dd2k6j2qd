import { describe, it, expect } from 'vitest'
import {
  calcularPesosHistoricosDiasSemana,
  calcularDistribuicaoFuturaPura,
  calcularCompetenciaAnoAnterior,
  determinarTipoLocalLoja,
  extrairMetasMensaisParaDistribuicao,
} from './metasDistribuicaoService'

describe('metasDistribuicaoService — Cálculo de distribuição diária por peso histórico', () => {
  it('deve calcular a competência do ano anterior corretamente', () => {
    expect(calcularCompetenciaAnoAnterior('2026-10')).toBe('2025-10')
    expect(calcularCompetenciaAnoAnterior('2026-01')).toBe('2025-01')
    expect(calcularCompetenciaAnoAnterior('2027-12')).toBe('2026-12')
  })

  it('deve classificar loja de rua vs shopping conforme regra do projeto', () => {
    expect(determinarTipoLocalLoja({ codigo: 'Loja 01', local_tipo: 'Loja de Shopping' })).toBe(
      'shopping',
    )
    expect(determinarTipoLocalLoja({ codigo: 'Loja 02', local_tipo: 'Loja de Rua' })).toBe('rua')
    expect(determinarTipoLocalLoja({ codigo: 'L07' })).toBe('rua')
    expect(determinarTipoLocalLoja({ codigo: 'L08' })).toBe('rua')
    expect(determinarTipoLocalLoja({ codigo: 'L09' })).toBe('rua')
    expect(determinarTipoLocalLoja({ codigo: 'L11' })).toBe('rua')
    expect(determinarTipoLocalLoja({ codigo: 'L03' })).toBe('shopping')
    expect(determinarTipoLocalLoja({ codigo: 'L04' })).toBe('shopping')
    expect(determinarTipoLocalLoja({ codigo: 'L05' })).toBe('shopping')
    expect(determinarTipoLocalLoja({ codigo: 'L06' })).toBe('shopping')
    expect(determinarTipoLocalLoja({ codigo: 'L10' })).toBe('shopping')
  })

  it('deve extrair metas mensais conforme os 3 layouts (LAYOUT_A, LAYOUT_B com PE 95%, LAYOUT_C)', () => {
    // Layout A (Cacau Show: MEC + Cacau)
    const extraidoA = extrairMetasMensaisParaDistribuicao(
      { meta_mec: 100000, meta_cacau: 120000 },
      'LAYOUT_A',
    )
    expect(extraidoA.metaMecMensal).toBe(100000)
    expect(extraidoA.metaCacauMensal).toBe(120000)
    expect(extraidoA.metaFaturamentoMensal).toBe(100000)

    // Layout B (Under Down / Havaianas: PE = 95% da meta 1, meta 1, meta 2, meta 3)
    const extraidoB = extrairMetasMensaisParaDistribuicao(
      { meta_1: 100000, meta_2: 110000, meta_3: 120000 },
      'LAYOUT_B',
    )
    expect(extraidoB.meta1Mensal).toBe(100000)
    expect(extraidoB.metaPeMensal).toBe(95000)
    expect(extraidoB.meta2Mensal).toBe(110000)
    expect(extraidoB.meta3Mensal).toBe(120000)

    // Layout C (Pingo Doce: meta 1 + meta 2)
    const extraidoC = extrairMetasMensaisParaDistribuicao(
      { meta_1: 50000, meta_2: 55000 },
      'LAYOUT_C',
    )
    expect(extraidoC.meta1Mensal).toBe(50000)
    expect(extraidoC.meta2Mensal).toBe(55000)
  })

  it('deve calcular pesos históricos por dia da semana com equivalência de dias existentes', () => {
    // Criar um histórico sintético para um mês de 30 dias (ex.: nov/25)
    // Supondo: Dom=1000, Seg=2000, Ter=2000, Qua=2000, Qui=2000, Sex=3000, Sab=4000
    // Total por semana típica = 16.000
    const historico = [
      { data: '2025-11-02', realizado_faturamento_dia: 1000 }, // Dom (0)
      { data: '2025-11-03', realizado_faturamento_dia: 2000 }, // Seg (1)
      { data: '2025-11-04', realizado_faturamento_dia: 2000 }, // Ter (2)
      { data: '2025-11-05', realizado_faturamento_dia: 2000 }, // Qua (3)
      { data: '2025-11-06', realizado_faturamento_dia: 2000 }, // Qui (4)
      { data: '2025-11-07', realizado_faturamento_dia: 3000 }, // Sex (5)
      { data: '2025-11-08', realizado_faturamento_dia: 4000 }, // Sab (6)
    ]

    const res = calcularPesosHistoricosDiasSemana(historico, 30)
    expect(res.temBaseHistorica).toBe(true)
    expect(res.totalVendasHistorico).toBe(16000)
    // Sábado: 4000 / 16000 = 0.25 (25%)
    expect(res.pesosPorDiaSemana[6].pesoHistoricoBruto).toBeCloseTo(0.25, 4)
    // Domingo: 1000 / 16000 = 0.0625 (6.25%)
    expect(res.pesosPorDiaSemana[0].pesoHistoricoBruto).toBeCloseTo(0.0625, 4)
    // Sexta: 3000 / 16000 = 0.1875 (18.75%)
    expect(res.pesosPorDiaSemana[5].pesoHistoricoBruto).toBeCloseTo(0.1875, 4)
  })

  it('deve lidar com dia da semana sem histórico aplicando o peso médio', () => {
    // Domingo sem venda
    const historico = [
      { data: '2025-11-02', realizado_faturamento_dia: 0 }, // Dom sem venda
      { data: '2025-11-03', realizado_faturamento_dia: 2000 },
      { data: '2025-11-04', realizado_faturamento_dia: 2000 },
      { data: '2025-11-05', realizado_faturamento_dia: 2000 },
      { data: '2025-11-06', realizado_faturamento_dia: 2000 },
      { data: '2025-11-07', realizado_faturamento_dia: 3000 },
      { data: '2025-11-08', realizado_faturamento_dia: 4000 },
    ]

    const res = calcularPesosHistoricosDiasSemana(historico, 30)
    expect(res.temBaseHistorica).toBe(true)
    expect(res.pesosPorDiaSemana[0].semHistorico).toBe(true)
    // Domingo deve receber peso positivo baseado na média, não zero nem NaN
    expect(res.pesosPorDiaSemana[0].pesoHistoricoBruto).toBeGreaterThan(0)
    // A soma dos pesos de todos os dias da semana normalizados deve ser ~ 1.0
    const somaPesos = Object.values(res.pesosPorDiaSemana).reduce(
      (acc, d) => acc + d.pesoHistoricoBruto,
      0,
    )
    expect(somaPesos).toBeCloseTo(1.0, 4)
  })

  it('deve aplicar peso médio histórico no dia 31 quando o mês anterior tem 30 dias (regra de borda dia 31 vs 30)', () => {
    // Outubro tem 31 dias. Se o histórico fosse de um mês com 30 dias (ex.: setembro = 30 dias),
    // o dia 31 recebe o peso médio por dia do mês anterior.
    const pesosSemanaMock = {
      0: {
        diaSemanaNum: 0,
        diaSemanaNome: 'Domingo',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      1: {
        diaSemanaNum: 1,
        diaSemanaNome: 'Segunda',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      2: {
        diaSemanaNum: 2,
        diaSemanaNome: 'Terça',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      3: {
        diaSemanaNum: 3,
        diaSemanaNome: 'Quarta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      4: {
        diaSemanaNum: 4,
        diaSemanaNome: 'Quinta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      5: {
        diaSemanaNum: 5,
        diaSemanaNome: 'Sexta',
        qtdOcorrencias: 4,
        totalVendas: 8000,
        pesoHistoricoBruto: 0.2,
        semHistorico: false,
      },
      6: {
        diaSemanaNum: 6,
        diaSemanaNome: 'Sábado',
        qtdOcorrencias: 4,
        totalVendas: 12000,
        pesoHistoricoBruto: 0.3,
        semHistorico: false,
      },
    }

    // Supondo cálculo de distribuição para 2026-10 (31 dias) usando base de 2025-09 (30 dias)
    const calc = calcularDistribuicaoFuturaPura({
      competenciaFutura: '2026-10',
      competenciaHistorica: '2025-09',
      loja: { id: 'l1', codigo: 'Loja 01', nome: 'Cacau Shopping', local_tipo: 'Loja de Shopping' },
      layout: 'LAYOUT_A',
      metas: { metaFaturamentoMensal: 310000, metaMecMensal: 310000, metaCacauMensal: 330000 },
      pesosPorDiaSemana: pesosSemanaMock,
      temBaseHistorica: true,
      totalVendasHistorico: 40000,
      diasHistoricoEncontrados: 30,
    })

    expect(calc.dias.length).toBe(31)
    const dia31 = calc.dias.find((d) => d.dia === 31)
    expect(dia31).toBeDefined()
    expect(dia31?.aviso).toContain('não existia em 2025-09')
    // Peso base do dia 31 deve ser 1/30 = 0.03333...
    expect(dia31?.pesoBase).toBeCloseTo(1 / 30, 4)
    // O dia 31 deve ter meta positiva calculada
    expect(dia31?.metaFaturamentoDia).toBeGreaterThan(0)
  })

  it('deve atribuir peso zero para dias fechados em lojas de rua e redistribuir proporcionalmente entre dias abertos', () => {
    // Loja de rua: fecha aos domingos (e feriados)
    const pesosSemanaMock = {
      0: {
        diaSemanaNum: 0,
        diaSemanaNome: 'Domingo',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      1: {
        diaSemanaNum: 1,
        diaSemanaNome: 'Segunda',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      2: {
        diaSemanaNum: 2,
        diaSemanaNome: 'Terça',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      3: {
        diaSemanaNum: 3,
        diaSemanaNome: 'Quarta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      4: {
        diaSemanaNum: 4,
        diaSemanaNome: 'Quinta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      5: {
        diaSemanaNum: 5,
        diaSemanaNome: 'Sexta',
        qtdOcorrencias: 4,
        totalVendas: 8000,
        pesoHistoricoBruto: 0.2,
        semHistorico: false,
      },
      6: {
        diaSemanaNum: 6,
        diaSemanaNome: 'Sábado',
        qtdOcorrencias: 4,
        totalVendas: 12000,
        pesoHistoricoBruto: 0.3,
        semHistorico: false,
      },
    }

    const calc = calcularDistribuicaoFuturaPura({
      competenciaFutura: '2026-10',
      competenciaHistorica: '2025-10',
      loja: { id: 'l2', codigo: 'Loja 02', nome: 'Centro I', local_tipo: 'Loja de Rua' },
      layout: 'LAYOUT_A',
      metas: { metaFaturamentoMensal: 200000, metaMecMensal: 200000, metaCacauMensal: 210000 },
      pesosPorDiaSemana: pesosSemanaMock,
      temBaseHistorica: true,
      totalVendasHistorico: 40000,
      diasHistoricoEncontrados: 31,
      campanhasDatas: [], // sem campanha em domingo/feriado
    })

    expect(calc.tipoLocal).toBe('rua')
    expect(calc.diasFechados).toBeGreaterThan(0)

    // Todos os domingos devem ter peso 0 e meta 0
    const domingos = calc.dias.filter((d) => d.diaSemanaNum === 0)
    for (const dom of domingos) {
      expect(dom.aberto).toBe(false)
      expect(dom.pesoFinalPct).toBe(0)
      expect(dom.metaFaturamentoDia).toBe(0)
      expect(dom.metaMecDia).toBe(0)
      expect(dom.motivoFechado).toContain('Loja de Rua fechada')
    }

    // A soma das metas dos dias abertos deve ser aproximadamente igual à meta mensal total
    const somaMetaAbertos = calc.dias.reduce((acc, d) => acc + d.metaFaturamentoDia, 0)
    expect(somaMetaAbertos).toBeCloseTo(200000, -1) // tolerância de centavos de arredondamento

    // A soma dos pesos percentuais dos dias abertos deve ser ~ 100%
    const somaPesosPct = calc.dias.reduce((acc, d) => acc + d.pesoFinalPct, 0)
    expect(somaPesosPct).toBeCloseTo(100, 0)
  })

  it('deve distribuir cada tipo de meta pelo mesmo peso conforme layout da loja', () => {
    // Layout B (Under Down / Havaianas): PE (95k), Meta 1 (100k), Meta 2 (110k), Meta 3 (120k)
    const pesosSemanaMock = {
      0: {
        diaSemanaNum: 0,
        diaSemanaNome: 'Domingo',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      1: {
        diaSemanaNum: 1,
        diaSemanaNome: 'Segunda',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      2: {
        diaSemanaNum: 2,
        diaSemanaNome: 'Terça',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      3: {
        diaSemanaNum: 3,
        diaSemanaNome: 'Quarta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      4: {
        diaSemanaNum: 4,
        diaSemanaNome: 'Quinta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      5: {
        diaSemanaNum: 5,
        diaSemanaNome: 'Sexta',
        qtdOcorrencias: 4,
        totalVendas: 8000,
        pesoHistoricoBruto: 0.2,
        semHistorico: false,
      },
      6: {
        diaSemanaNum: 6,
        diaSemanaNome: 'Sábado',
        qtdOcorrencias: 4,
        totalVendas: 12000,
        pesoHistoricoBruto: 0.3,
        semHistorico: false,
      },
    }

    const calc = calcularDistribuicaoFuturaPura({
      competenciaFutura: '2026-10',
      competenciaHistorica: '2025-10',
      loja: { id: 'l3', codigo: 'Loja 03', nome: 'Under Down', local_tipo: 'Loja de Shopping' },
      layout: 'LAYOUT_B',
      metas: {
        metaFaturamentoMensal: 100000,
        meta1Mensal: 100000,
        metaPeMensal: 95000,
        meta2Mensal: 110000,
        meta3Mensal: 120000,
      },
      pesosPorDiaSemana: pesosSemanaMock,
      temBaseHistorica: true,
      totalVendasHistorico: 40000,
      diasHistoricoEncontrados: 31,
    })

    const diaAberto = calc.dias[0]
    expect(diaAberto.proporcaoFinal).toBeGreaterThan(0)

    // O ratio entre PE e Meta 1 em qualquer dia deve ser exatamente 0.95
    expect(diaAberto.metaPeDia / diaAberto.meta1Dia).toBeCloseTo(0.95, 2)
    // O ratio entre Meta 2 e Meta 1 em qualquer dia deve ser exatamente 1.10
    expect(diaAberto.meta2Dia / diaAberto.meta1Dia).toBeCloseTo(1.1, 2)
    // O ratio entre Meta 3 e Meta 1 em qualquer dia deve ser exatamente 1.20
    expect(diaAberto.meta3Dia / diaAberto.meta1Dia).toBeCloseTo(1.2, 2)
  })

  it('deve manter domingos e feriados ABERTOS para Loja de Shopping com horário cadastrado', () => {
    const pesosSemanaMock = {
      0: {
        diaSemanaNum: 0,
        diaSemanaNome: 'Domingo',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      1: {
        diaSemanaNum: 1,
        diaSemanaNome: 'Segunda',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      2: {
        diaSemanaNum: 2,
        diaSemanaNome: 'Terça',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      3: {
        diaSemanaNum: 3,
        diaSemanaNome: 'Quarta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      4: {
        diaSemanaNum: 4,
        diaSemanaNome: 'Quinta',
        qtdOcorrencias: 4,
        totalVendas: 4000,
        pesoHistoricoBruto: 0.1,
        semHistorico: false,
      },
      5: {
        diaSemanaNum: 5,
        diaSemanaNome: 'Sexta',
        qtdOcorrencias: 4,
        totalVendas: 8000,
        pesoHistoricoBruto: 0.2,
        semHistorico: false,
      },
      6: {
        diaSemanaNum: 6,
        diaSemanaNome: 'Sábado',
        qtdOcorrencias: 4,
        totalVendas: 12000,
        pesoHistoricoBruto: 0.3,
        semHistorico: false,
      },
    }

    // 2025-11 da L03 (Under Down): dia 30/11/2025 é Domingo
    const calc = calcularDistribuicaoFuturaPura({
      competenciaFutura: '2025-11',
      competenciaHistorica: '2024-11',
      loja: {
        id: 'krnegjs5pl95f3u',
        codigo: 'L03',
        nome: 'Under Down',
        local_tipo: 'Loja de Shopping',
      },
      layout: 'LAYOUT_B',
      metas: {
        metaFaturamentoMensal: 100000,
        meta1Mensal: 100000,
        metaPeMensal: 95000,
        meta2Mensal: 110000,
        meta3Mensal: 120000,
      },
      pesosPorDiaSemana: pesosSemanaMock,
      temBaseHistorica: true,
      totalVendasHistorico: 40000,
      diasHistoricoEncontrados: 30,
      horariosFuncionamento: {
        abre_dom_fer: '13:00',
        fecha_dom_fer: '20:00',
      },
    })

    expect(calc.tipoLocal).toBe('shopping')
    const dia30 = calc.dias.find((d) => d.dia === 30)
    expect(dia30).toBeDefined()
    expect(dia30?.diaSemanaNome).toBe('Domingo')
    expect(dia30?.aberto).toBe(true)
    expect(dia30?.motivoFechado).toBeUndefined()
    expect(dia30?.pesoFinalPct).toBeGreaterThan(0)
    expect(dia30?.metaFaturamentoDia).toBeGreaterThan(0)

    // Todos os domingos de novembro de 2025 (dias 2, 9, 16, 23, 30) e feriados (dia 2 Feriado Finados, dia 15 Proclamação da República, dia 20 Zumbi) devem estar abertos
    const domingosEFeriados = calc.dias.filter(
      (d) => d.diaSemanaNum === 0 || d.aviso?.includes('Feriado'),
    )
    for (const d of domingosEFeriados) {
      expect(d.aberto).toBe(true)
      expect(d.pesoFinalPct).toBeGreaterThan(0)
      expect(d.metaFaturamentoDia).toBeGreaterThan(0)
    }
  })

  it('deve usar pesos posicionais 2025 (pesosPropostosPorData) com fator e fechar a soma com a meta mensal', () => {
    // Cenário L05 dez/2026: pesos por data vindos da base 2025 (venda do dia
    // posicionalmente equivalente). 01/12/2026 (1ª terça) reflete a venda de
    // 02/12/2025 (R$ 6.835,80); 08/12/2026 (2ª terça) reflete outra venda.
    const pesosPorData: Record<string, number> = {}
    for (let d = 1; d <= 31; d++) {
      const data = `2026-12-${String(d).padStart(2, '0')}`
      pesosPorData[data] = d === 1 ? 6835.8 : d === 8 ? 16931.95 : 10000
    }

    const calc = calcularDistribuicaoFuturaPura({
      competenciaFutura: '2026-12',
      competenciaHistorica: '2025-12',
      loja: {
        id: 'ngh7bbs5ztc0dpx',
        codigo: 'L05',
        nome: 'Loja 05',
        local_tipo: 'Loja de Shopping',
      },
      layout: 'LAYOUT_A',
      metas: { metaFaturamentoMensal: 400000, metaMecMensal: 400000, metaCacauMensal: 498476 },
      pesosPorDiaSemana: {},
      temBaseHistorica: true,
      totalVendasHistorico: 0,
      diasHistoricoEncontrados: 0,
      pesosPropostosPorData: pesosPorData,
      fatorPesosPropostos: 1.1175,
      gravadoEmPesosPropostos: '2026-12-08T10:00:00.000Z',
      horariosFuncionamento: {
        abre_dom_fer: '13:00',
        fecha_dom_fer: '20:00',
      },
    })

    expect(calc.origemPesos).toBe('pesos_propostos_2025')
    expect(calc.fatorPesosPropostos).toBe(1.1175)

    const dia1 = calc.dias.find((d) => d.dia === 1)
    const dia8 = calc.dias.find((d) => d.dia === 8)
    expect(dia1?.metaFaturamentoDia).toBe(Math.round(6835.8 * 1.1175 * 100) / 100)
    // A 1ª terça NÃO pode ficar igual à 2ª terça (régua chapada por dia da semana)
    expect(dia8?.metaFaturamentoDia).not.toBe(dia1?.metaFaturamentoDia)
    expect(dia8?.metaFaturamentoDia).toBe(Math.round(16931.95 * 1.1175 * 100) / 100)

    // Soma das metas diárias de faturamento fecha centavo a centavo com a meta mensal
    const somaFaturamento =
      Math.round(calc.dias.reduce((acc, d) => acc + d.metaFaturamentoDia, 0) * 100) / 100
    expect(somaFaturamento).toBe(400000)
  })
})
