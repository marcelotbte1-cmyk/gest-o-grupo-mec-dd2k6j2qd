import { describe, it, expect } from 'vitest'
import type { LinhaGradeImpostosView } from './impostos'

describe('regras de cálculo de impostos e alíquotas', () => {
  it('calcula alíquota média ponderada SOMENTE sobre meses fechados (teste objetivo L2 2026: 6,43%)', () => {
    // Dados reais da Loja 02 (Cacau Centro I) para 2026 gravados na planilha:
    // Jan: fat 76.200,26 / imp 4.777,02 (~6,27%)
    // Fev: fat 81.459,26 / imp 5.233,91 (~6,43%)
    // Mar: fat 309.742,63 / imp 19.504,40 (~6,30%)
    // Abr: fat 295.625,04 / imp 19.183,85 (~6,49%)
    // Mai: fat 125.129,92 / imp 8.072,84 (~6,45%)
    // Jun: fat 135.284,19 / imp 8.863,23 (~6,55%)
    // Jul: fat 102.457,16 / imp 6.780,15 (~6,62%)
    // Ago..Dez: em aberto (faturamento 0 / impostos 0)

    const linhasL2_2026: Partial<LinhaGradeImpostosView>[] = [
      { competencia: '2026-01', faturamento: 76200.26, impostos: 4777.02, mesFechado: true },
      { competencia: '2026-02', faturamento: 81459.26, impostos: 5233.91, mesFechado: true },
      { competencia: '2026-03', faturamento: 309742.63, impostos: 19504.4, mesFechado: true },
      { competencia: '2026-04', faturamento: 295625.04, impostos: 19183.85, mesFechado: true },
      { competencia: '2026-05', faturamento: 125129.92, impostos: 8072.84, mesFechado: true },
      { competencia: '2026-06', faturamento: 135284.19, impostos: 8863.23, mesFechado: true },
      { competencia: '2026-07', faturamento: 102457.16, impostos: 6780.15, mesFechado: true },
      { competencia: '2026-08', faturamento: 0, impostos: 0, mesFechado: false },
      { competencia: '2026-09', faturamento: 0, impostos: 0, mesFechado: false },
      { competencia: '2026-10', faturamento: 0, impostos: 0, mesFechado: false },
      { competencia: '2026-11', faturamento: 0, impostos: 0, mesFechado: false },
      { competencia: '2026-12', faturamento: 0, impostos: 0, mesFechado: false },
    ]

    const mesesFechados = linhasL2_2026.filter((l) => l.mesFechado)
    expect(mesesFechados.length).toBe(7)

    // Valores exatos do DARF L2 2026:
    // Impostos: 4.777,02 + 5.233,91 + 19.504,40 + 19.183,85 + 8.072,84 + 8.863,23 + 6.780,15 = 72.415,40
    // Faturamento: 76.200,26 + 81.459,26 + 309.742,63 + 295.625,04 + 125.129,92 + 135.284,19 + 102.457,16 = 1.125.898,46
    const somaFat = mesesFechados.reduce((acc, curr) => acc + (curr.faturamento || 0), 0)
    const somaImp = mesesFechados.reduce((acc, curr) => acc + (curr.impostos || 0), 0)

    expect(somaFat.toFixed(2)).toBe('1125898.46')
    expect(somaImp.toFixed(2)).toBe('72415.40')

    const aliquotaMedia = (somaImp / somaFat) * 100
    // Alíquota média ponderada: 72.415,40 / 1.125.898,46 = 6,43178...% -> 6,43%
    // Mensais entre 6,27% e 6,62%
    expect(aliquotaMedia.toFixed(2)).toBe('6.43')

    // Alíquotas mensais pontuais:
    const aliquotasMensais = mesesFechados.map(
      (m) => ((m.impostos || 0) / (m.faturamento || 1)) * 100,
    )
    const minAliq = Math.min(...aliquotasMensais)
    const maxAliq = Math.max(...aliquotasMensais)
    expect(minAliq.toFixed(2)).toBe('6.27') // jan/2026
    expect(maxAliq.toFixed(2)).toBe('6.62') // jul/2026
  })

  it('alíquota não é afetada pela fonte_faturamento configurada (independência entre DARF e metas/fechamentos)', () => {
    // Mesmo se a meta for muito maior ou menor, a alíquota usa o faturamento fiscal do DARF
    const faturamentoFiscalDarf = 100000
    const impostosDarf = 6430
    const faturamentoMetas = 150000 // diferente do DARF

    // Cálculo da alíquota deve ignorar faturamentoMetas:
    const aliquota = (impostosDarf / faturamentoFiscalDarf) * 100
    expect(aliquota.toFixed(2)).toBe('6.43')
    expect(aliquota).not.toBe((impostosDarf / faturamentoMetas) * 100)
  })

  it('RBT12 na L2 com filtro até jul/2026 bate com valor gravado na planilha: R$ 1.894.979,20', () => {
    // Janela ago/2025 até jul/2026 (12 meses)
    const fatJanela12M = [
      100179.5, // 2025-08
      88229.78, // 2025-09
      100709.62, // 2025-10
      106537.23, // 2025-11
      373424.61, // 2025-12
      76200.26, // 2026-01
      81459.26, // 2026-02
      309742.63, // 2026-03
      295625.04, // 2026-04
      125129.92, // 2026-05
      135284.19, // 2026-06
      102457.16, // 2026-07
    ]

    const totalRbt12 = fatJanela12M.reduce((acc, val) => acc + val, 0)
    expect(totalRbt12.toFixed(2)).toBe('1894979.20')
  })

  it('calcularImpostosManual: soma dos 5 tributos quando preenchidos e derivação da alíquota', async () => {
    const { calcularImpostosManual } = await import('./impostos')
    const res = calcularImpostosManual({
      faturamento_base: 100000,
      valor_pis: 650,
      valor_cofins: 3000,
      valor_cpp: 4000,
      valor_irpj: 1200,
      valor_csll: 800,
    })

    // Soma = 650 + 3000 + 4000 + 1200 + 800 = 9650
    expect(res.valor_impostos).toBe(9650)
    expect(res.usouSomaParcelas).toBe(true)
    // Alíquota = 9650 / 100000 * 100 = 9,65%
    expect(res.aliquota_efetiva).toBe(9.65)
  })

  it('calcularImpostosManual: usa valor_impostos direto quando não detalhou parcelas', async () => {
    const { calcularImpostosManual } = await import('./impostos')
    const res = calcularImpostosManual({
      faturamento_base: 80000,
      valor_impostos: 5120,
    })

    expect(res.valor_impostos).toBe(5120)
    expect(res.usouSomaParcelas).toBe(false)
    // Alíquota = 5120 / 80000 * 100 = 6,40%
    expect(res.aliquota_efetiva).toBe(6.4)
  })

  it('calcularImpostosManual: exceção L01 soma valor_icms_dif + PIS + COFINS + IRPJ + CSLL (não o DAS)', async () => {
    const { calcularImpostosManual } = await import('./impostos')
    const res = calcularImpostosManual({
      faturamento_base: 150000,
      valor_icms_dif: 2100.5,
      valor_pis: 975,
      valor_cofins: 4500,
      valor_irpj: 1800,
      valor_csll: 1200,
      eh_loja_01: true,
    })

    // Soma L01 = 2100.50 + 975 + 4500 + 1800 + 1200 = 10575.50
    expect(res.valor_impostos).toBe(10575.5)
    expect(res.usouSomaParcelas).toBe(true)
    // Alíquota = 10575.50 / 150000 * 100 = 7.050333... -> 7.05%
    expect(res.aliquota_efetiva).toBe(7.05)
  })

  it('calcularImpostosManual: alíquota cruza DARF da competência com faturamento da própria competência (regra L02 jan: 4777,02 / 89996,64 = 5,31%)', async () => {
    const { calcularImpostosManual, obterCompetenciaAnterior } = await import('./impostos')

    expect(obterCompetenciaAnterior('2026-07')).toBe('2026-06')
    expect(obterCompetenciaAnterior('2026-01')).toBe('2025-12')

    // Caso real L02 jan/2026: DARF 4.777,02 sobre faturamento 89.996,64 de jan (faturamento dez anterior era 418.235,33)
    const resL02Jan = calcularImpostosManual({
      faturamento_base: 89996.64,
      faturamento_mes_anterior: 418235.33,
      valor_impostos: 4777.02,
    })

    expect(resL02Jan.valor_impostos).toBe(4777.02)
    // Alíquota da própria competência: 4777.02 / 89996.64 * 100 = 5.308% -> 5.31% (não 1.14% que dividia por dez)
    expect(resL02Jan.aliquota_efetiva.toFixed(2)).toBe('5.31')

    // Fallback caso faturamento_base seja 0 e faturamento_mes_anterior esteja preenchido:
    const resFallback = calcularImpostosManual({
      faturamento_base: 0,
      faturamento_mes_anterior: 100000,
      valor_impostos: 6000,
    })
    expect(resFallback.aliquota_efetiva).toBe(6.0)
  })

  it('sugerirVencimentoDarf: sugere dia 20 do mês seguinte à competência', async () => {
    const { sugerirVencimentoDarf } = await import('./impostos')

    // Competência 2026-07 -> vencimento 2026-08-20, pagto 2026-08
    const jul = sugerirVencimentoDarf('2026-07')
    expect(jul.data_vencimento).toBe('2026-08-20')
    expect(jul.mes_pagamento).toBe('2026-08')

    // Competência 2026-12 -> virada de ano 2027-01-20, pagto 2027-01
    const dez = sugerirVencimentoDarf('2026-12')
    expect(dez.data_vencimento).toBe('2027-01-20')
    expect(dez.mes_pagamento).toBe('2027-01')
  })

  it('obterCompetenciaProxima: calcula competência C+1 com virada de ano correta', async () => {
    const { obterCompetenciaProxima } = await import('./impostos')
    expect(obterCompetenciaProxima('2026-09')).toBe('2026-10')
    expect(obterCompetenciaProxima('2026-12')).toBe('2027-01')
    expect(obterCompetenciaProxima('2025-01')).toBe('2025-02')
  })

  it('defasagem de despesas C+1 -> C: despesa do grupo Impostos de 2026-10 alimenta coluna de 2026-09', async () => {
    const { GRUPO_DESPESAS_IMPOSTOS_ID, obterCompetenciaProxima } = await import('./impostos')
    expect(GRUPO_DESPESAS_IMPOSTOS_ID).toBe('ogbwvjdfea9zzvn')

    // Simulação da regra de apuração implementada em carregarGradeCompletaImpostosLoja:
    // Competência analisada: 2026-09
    const compAnalise = '2026-09'
    const compSeguinte = obterCompetenciaProxima(compAnalise)
    expect(compSeguinte).toBe('2026-10')

    const mapaDespesas = new Map<string, { total: number; count: number }>()
    mapaDespesas.set('2026-10', { total: 12450.8, count: 2 })

    // Se não há darf importado da planilha_simples nem ajuste manual:
    const despesa = mapaDespesas.get(compSeguinte)
    const darfExistente = null as { origem_dados?: string; valor_impostos?: number } | null

    let valorColuna = 0
    let origemLinear = ''

    if (darfExistente && darfExistente.origem_dados === 'planilha_simples') {
      valorColuna = darfExistente.valor_impostos || 0
      origemLinear = 'planilha_simples'
    } else if (despesa && despesa.total > 0) {
      valorColuna = despesa.total
      origemLinear = 'Despesas — grupo Impostos'
    }

    expect(valorColuna).toBe(12450.8)
    expect(origemLinear).toBe('Despesas — grupo Impostos')
  })

  it('prevalência da planilha sobre despesas: se houver DARF planilha_simples no mesmo mês, prevalece a planilha', async () => {
    const compAnalise = '2026-09'
    const darfExistente = {
      origem_dados: 'planilha_simples',
      valor_impostos: 15320.45,
    }
    const despesasCompSeguinte = { total: 12450.8, count: 2 }

    let valorColuna = 0
    let origemLinear = ''

    if (
      darfExistente &&
      darfExistente.origem_dados === 'planilha_simples' &&
      darfExistente.valor_impostos > 0
    ) {
      valorColuna = darfExistente.valor_impostos
      origemLinear = 'planilha_simples'
    } else if (despesasCompSeguinte && despesasCompSeguinte.total > 0) {
      valorColuna = despesasCompSeguinte.total
      origemLinear = 'Despesas — grupo Impostos'
    }

    expect(valorColuna).toBe(15320.45)
    expect(origemLinear).toBe('planilha_simples')
  })

  it('ehDespesaSimplesNacional: inclui apenas Simples Nacional e exclui Outros (Impostos), ISS, DARF avulso e GARE', async () => {
    const { ehDespesaSimplesNacional } = await import('./impostos')

    // Caso L02 - competência 2026-09 (dados reais do banco):
    // 1) Fornecedor SIMPLES (6647,33) -> DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'SIMPLES',
        descricao_padronizada: 'SIMPLES',
        observacao: 'Importado de DESPESAS - L2 (competência 2026-09)',
      }),
    ).toBe(true)

    // 2) Outros (Impostos) (23,43) -> NÃO DEVE ENTRAR (é a diferença que inflava para 6670,76)
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Outros (Impostos)',
        descricao_padronizada: 'Outros (Impostos)',
        observacao: 'Importado de DESPESAS - L2 (competência 2026-09)',
      }),
    ).toBe(false)

    // 3) ISS -> NÃO DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Iss',
        descricao_padronizada: 'Iss',
        observacao: 'Importado de DESPESAS - L3 (competência 2026-09)',
      }),
    ).toBe(false)

    // 4) GARE / Gare Dif Icms -> NÃO DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Gare Dif Icms',
        descricao_padronizada: 'Gare Dif Icms',
        observacao: 'Importado de DESPESAS - L3 (competência 2026-09)',
      }),
    ).toBe(false)

    // 5) Irrpj (DARF) -> NÃO DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Irrpj (DARF)',
        descricao_padronizada: 'Irrpj (DARF)',
        observacao: 'Importado de DESPESAS - L4 (competência 2026-09)',
      }),
    ).toBe(false)

    // 6) DARF avulso sem Simples -> NÃO DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Receita Federal',
        descricao_padronizada: 'DARF',
        observacao: 'DARF avulso',
      }),
    ).toBe(false)

    // 7) Darf( SIMPLES ) da L03 -> DEVE ENTRAR (é o DAS da loja 03)
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Darf( SIMPLES )',
        descricao_padronizada: 'DARF',
        observacao: 'Importado de DESPESAS - L3 (competência 2026-09)',
      }),
    ).toBe(true)

    // 8) Descrição "Simples Nacional" criada pela coordenação financeira na comp 2026-10 -> DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: '',
        descricao_padronizada: 'Simples Nacional',
        observacao: '',
      }),
    ).toBe(true)

    // 9) Observação contendo 'Simples Nacional' ou 'Simples' -> DEVE ENTRAR
    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Receita Federal',
        descricao_padronizada: 'DARF',
        observacao: 'Simples Nacional 10/2026',
      }),
    ).toBe(true)
  })

  it('validação L02 agosto: simulação com despesas reais de 2026-09 resulta em 6.647,33 (não 6.670,76)', async () => {
    const { ehDespesaSimplesNacional } = await import('./impostos')

    // Lançamentos reais do grupo Impostos para L02 na competência 2026-09:
    const lancamentosL02Comp202609 = [
      {
        id: '4w9xlotyxou5e88',
        fornecedor_nome: 'SIMPLES',
        descricao_padronizada: 'SIMPLES',
        observacao: 'Importado de DESPESAS - L2 (competência 2026-09)',
        valor: 6647.33,
      },
      {
        id: '8gzx7z4koa4nzk4',
        fornecedor_nome: 'Outros (Impostos)',
        descricao_padronizada: 'Outros (Impostos)',
        observacao: 'Importado de DESPESAS - L2 (competência 2026-09)',
        valor: 23.43,
      },
    ]

    // Agregação com a regra de filtro
    let totalSimples = 0
    let totalBrutoSemFiltro = 0

    for (const l of lancamentosL02Comp202609) {
      totalBrutoSemFiltro += l.valor
      if (ehDespesaSimplesNacional(l)) {
        totalSimples += l.valor
      }
    }

    // Antes da correção dava 6.670,76
    expect(totalBrutoSemFiltro.toFixed(2)).toBe('6670.76')

    // Com a correção: exatamente 6.647,33
    expect(totalSimples.toFixed(2)).toBe('6647.33')
  })

  it('ehDespesaSimplesNacional com exceção L01: tributos individuais (PIS, COFINS, Difal, etc.) entram na coluna Simples Federal sem exigir a palavra "simples"', async () => {
    const { ehDespesaSimplesNacional } = await import('./impostos')

    // Cenário L01 com ehLoja01 = true
    // 1) COFINS -> DEVE ENTRAR na L01
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'COFINS',
          descricao_padronizada: 'COFINS',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(true)

    // 2) PIS -> DEVE ENTRAR na L01
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'PIS',
          descricao_padronizada: 'PIS',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(true)

    // 3) Diferença de Alíquota do Icms (Difal) -> DEVE ENTRAR na L01
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'Diferença de Alíquota do Icms (Difal)',
          descricao_padronizada: 'Diferença de Alíquota do Icms',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(true)

    // 4) CSLL -> DEVE ENTRAR na L01
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'CSLL',
          descricao_padronizada: 'CSLL',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(true)

    // 5) IRPJ / IRRPJ -> DEVE ENTRAR na L01
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'Irrpj (DARF)',
          descricao_padronizada: 'IRPJ (DARF)',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(true)

    // 6) Outros (Impostos) na L01 -> CONTINUA FORA (exclusão explícita permanente)
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'Outros (Impostos)',
          descricao_padronizada: 'Outros (Impostos)',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(false)

    // 7) ISS na L01 -> CONTINUA FORA
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'Iss',
          descricao_padronizada: 'Iss',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(false)

    // 8) GARE na L01 -> CONTINUA FORA
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'GARE',
          descricao_padronizada: 'GARE',
          observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        },
        true,
      ),
    ).toBe(false)

    // 9) Loja NÃO-L01 (ehLoja01 = false ou undefined) sem a palavra 'simples' continua FORA
    expect(
      ehDespesaSimplesNacional(
        {
          fornecedor_nome: 'COFINS',
          descricao_padronizada: 'COFINS',
          observacao: 'Importado de DESPESAS - L2 (competência 2026-09)',
        },
        false,
      ),
    ).toBe(false)

    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'PIS',
        descricao_padronizada: 'PIS',
        observacao: 'Importado de DESPESAS - L3 (competência 2026-09)',
      }),
    ).toBe(false)

    expect(
      ehDespesaSimplesNacional({
        fornecedor_nome: 'Diferença de Alíquota do Icms (Difal)',
        descricao_padronizada: 'Diferença de Alíquota do Icms',
        observacao: 'Importado de DESPESAS - L2 (competência 2026-09)',
      }),
    ).toBe(false)
  })

  it('validação L01 setembro: lançamentos COFINS (8943,56) + PIS (1937,77) + Difal (6866,63) somam 17.747,96 e Outros (42,16) fica fora', async () => {
    const { ehDespesaSimplesNacional } = await import('./impostos')

    // Lançamentos da L01 na competência 2026-09 (alimentam Simples Federal da competência 2026-08 via defasagem C+1 -> C):
    const lancamentosL01Comp202609 = [
      {
        id: '1',
        fornecedor_nome: 'COFINS',
        descricao_padronizada: 'COFINS',
        observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        valor: 8943.56,
      },
      {
        id: '2',
        fornecedor_nome: 'PIS',
        descricao_padronizada: 'PIS',
        observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        valor: 1937.77,
      },
      {
        id: '3',
        fornecedor_nome: 'Diferença de Alíquota do Icms (Difal)',
        descricao_padronizada: 'Diferença de Alíquota do Icms',
        observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        valor: 6866.63,
      },
      {
        id: '4',
        fornecedor_nome: 'Outros (Impostos)',
        descricao_padronizada: 'Outros (Impostos)',
        observacao: 'Importado de DESPESAS - L1 (competência 2026-09)',
        valor: 42.16,
      },
    ]

    let totalSimplesL01 = 0
    let totalNaoL01 = 0

    for (const l of lancamentosL01Comp202609) {
      if (ehDespesaSimplesNacional(l, true)) {
        totalSimplesL01 += l.valor
      }
      if (ehDespesaSimplesNacional(l, false)) {
        totalNaoL01 += l.valor
      }
    }

    // Para a L01: exatamente 17.747,96 (COFINS 8.943,56 + PIS 1.937,77 + Difal 6.866,63)
    // Outros (Impostos) 42,16 permanece rigorosamente FORA
    expect(totalSimplesL01).toBeCloseTo(17747.96, 2)
    expect(totalSimplesL01.toFixed(2)).toBe('17747.96')

    // Para loja não-L01: sem a palavra 'simples', nenhum lançamento entra (total = 0)
    expect(totalNaoL01).toBe(0)
  })

  it('consolidarResumosImpostos: soma exatamente faturamento e impostos de todas as lojas por competência sem distorções', async () => {
    const { consolidarResumosImpostos } = await import('./impostos')

    const loja1: any = {
      lojaId: 'l01',
      lojaCodigo: 'L01',
      lojaNome: 'Loja 01 Shopping',
      metaFiscal2026: 100000,
      tetoRbt12: 4800000,
      fonteFaturamento: 'fechamentos',
      rbt12Atual: 1200000,
      percentualTetoUtilizado: 25,
      totalFaturamentoPeriodo: 200000,
      totalImpostosPeriodo: 12000,
      aliquotaMediaPeriodo: 6,
      mesesSemDadosFonteCount: 0,
      linhas: [
        {
          competencia: '2026-01',
          ano: 2026,
          mes: 1,
          faturamento: 100000,
          impostos: 6000,
          darfMesAnteriorFat: 90000,
          darfMesAnteriorComp: '2025-12',
          percentualImpostos: 6.67,
          rbt12Acumulado: 600000,
          mediaMovel12Meses: 6.67,
          mesFechado: true,
        },
        {
          competencia: '2026-02',
          ano: 2026,
          mes: 2,
          faturamento: 100000,
          impostos: 6000,
          darfMesAnteriorFat: 100000,
          darfMesAnteriorComp: '2026-01',
          percentualImpostos: 6.0,
          rbt12Acumulado: 600000,
          mediaMovel12Meses: 6.32,
          mesFechado: true,
        },
      ],
    }

    const loja2: any = {
      lojaId: 'l02',
      lojaCodigo: 'L02',
      lojaNome: 'Loja 02 Centro I',
      metaFiscal2026: 80000,
      tetoRbt12: 4800000,
      fonteFaturamento: 'fechamentos',
      rbt12Atual: 900000,
      percentualTetoUtilizado: 18.75,
      totalFaturamentoPeriodo: 150000,
      totalImpostosPeriodo: 10500,
      aliquotaMediaPeriodo: 7,
      mesesSemDadosFonteCount: 0,
      linhas: [
        {
          competencia: '2026-01',
          ano: 2026,
          mes: 1,
          faturamento: 70000,
          impostos: 4900,
          darfMesAnteriorFat: 65000,
          darfMesAnteriorComp: '2025-12',
          percentualImpostos: 7.54,
          rbt12Acumulado: 450000,
          mediaMovel12Meses: 7.54,
          mesFechado: true,
        },
        {
          competencia: '2026-02',
          ano: 2026,
          mes: 2,
          faturamento: 80000,
          impostos: 5600,
          darfMesAnteriorFat: 70000,
          darfMesAnteriorComp: '2026-01',
          percentualImpostos: 8.0,
          rbt12Acumulado: 450000,
          mediaMovel12Meses: 7.78,
          mesFechado: true,
        },
      ],
    }

    const consolidado = consolidarResumosImpostos([loja1, loja2])

    expect(consolidado.lojaId).toBe('all')
    expect(consolidado.lojaCodigo).toBe('TODAS')
    expect(consolidado.totalFaturamentoPeriodo).toBe(350000)
    expect(consolidado.totalImpostosPeriodo).toBe(22500)
    // Alíquota média consolidada: 22.500 / 350.000 = 6,42857%
    expect(consolidado.aliquotaMediaPeriodo.toFixed(2)).toBe('6.43')

    // Competência 2026-01: Fat = 100k + 70k = 170k, Imp = 6k + 4.9k = 10.9k
    const c01 = consolidado.linhas.find((l) => l.competencia === '2026-01')
    expect(c01).toBeDefined()
    expect(c01?.faturamento).toBe(170000)
    expect(c01?.impostos).toBe(10900)
    // Alíquota da própria competência: 10.900 / 170.000 = 6,4117% -> 6.41%
    expect(c01?.darfMesAnteriorFat).toBe(155000)
    expect(c01?.percentualImpostos).toBe(6.41)

    // Competência 2026-02: Fat = 100k + 80k = 180k, Imp = 6k + 5.6k = 11.6k
    const c02 = consolidado.linhas.find((l) => l.competencia === '2026-02')
    expect(c02).toBeDefined()
    expect(c02?.faturamento).toBe(180000)
    expect(c02?.impostos).toBe(11600)
    // Alíquota da própria competência: 11.600 / 180.000 = 6,4444% -> 6.44%
    expect(c02?.darfMesAnteriorFat).toBe(170000)
    expect(c02?.percentualImpostos).toBe(6.44)

    // Média móvel da janela dos 2 meses (10.900 + 11.600) / (170.000 + 180.000) = 22.500 / 350.000 = 6,43%
    expect(c02?.mediaMovel12Meses).toBe(6.43)

    // Detalhes por loja preservados
    expect(consolidado.detalhesPorLoja?.length).toBe(2)
    expect(consolidado.detalhesPorLoja?.[0].lojaCodigo).toBe('L01')
    expect(consolidado.detalhesPorLoja?.[1].lojaCodigo).toBe('L02')
  })

  it('acumulado de faturamento fiscal soma TODOS os meses com faturamento, enquanto impostos soma apenas meses com DARF', async () => {
    const { consolidarResumosImpostos } = await import('./impostos')

    // Cenário L01 real: faturamento existe em jan-out (10 meses), mas DARFs lançados só até jul (7 meses)
    // Meses com realizado jan..jul (DARF > 0) + ago..out (faturamento > 0, DARF = 0)
    const linhasL01Simuladas: any[] = [
      {
        competencia: '2026-01',
        ano: 2026,
        mes: 1,
        faturamento: 280000,
        impostos: 18000,
        mesFechado: true,
      },
      {
        competencia: '2026-02',
        ano: 2026,
        mes: 2,
        faturamento: 310000,
        impostos: 20000,
        mesFechado: true,
      },
      {
        competencia: '2026-03',
        ano: 2026,
        mes: 3,
        faturamento: 450000,
        impostos: 30000,
        mesFechado: true,
      },
      {
        competencia: '2026-04',
        ano: 2026,
        mes: 4,
        faturamento: 420000,
        impostos: 28000,
        mesFechado: true,
      },
      {
        competencia: '2026-05',
        ano: 2026,
        mes: 5,
        faturamento: 390000,
        impostos: 25000,
        mesFechado: true,
      },
      {
        competencia: '2026-06',
        ano: 2026,
        mes: 6,
        faturamento: 400000,
        impostos: 26000,
        mesFechado: true,
      },
      {
        competencia: '2026-07',
        ano: 2026,
        mes: 7,
        faturamento: 380000,
        impostos: 24000,
        mesFechado: true,
      },
      // ago, set, out: meses com realizado mas sem DARF
      {
        competencia: '2026-08',
        ano: 2026,
        mes: 8,
        faturamento: 370000,
        impostos: 0,
        mesFechado: false,
      },
      {
        competencia: '2026-09',
        ano: 2026,
        mes: 9,
        faturamento: 380000,
        impostos: 0,
        mesFechado: false,
      },
      {
        competencia: '2026-10',
        ano: 2026,
        mes: 10,
        faturamento: 410292,
        impostos: 0,
        mesFechado: false,
      },
    ]

    const lojaL01: any = {
      lojaId: 'dy6oazr7q797mcx',
      lojaCodigo: 'L01',
      lojaNome: 'Loja 01 Shopping',
      metaFiscal2026: 4500000,
      tetoRbt12: 4800000,
      fonteFaturamento: 'fechamentos',
      rbt12Atual: 3790292,
      percentualTetoUtilizado: 78.96,
      linhas: linhasL01Simuladas,
    }

    const consolidado = consolidarResumosImpostos([lojaL01])

    // (1) Faturamento fiscal acumulado DEVE SOMAR todos os 10 meses (jan-out)
    // 280k+310k+450k+420k+390k+400k+380k + 370k+380k+410.292 = 3.790.292,00
    expect(consolidado.totalFaturamentoPeriodo).toBe(3790292)

    // (2) Impostos DEVE SOMAR apenas meses com DARF (jan-jul: 18k+20k+30k+28k+25k+26k+24k = 171k)
    expect(consolidado.totalImpostosPeriodo).toBe(171000)

    // (3) % Efetiva acumulada: soma impostos (meses fechados) ÷ soma faturamento da MESMA competência desses meses fechados
    // Fat jan-jul = 2.630.000. Aliq = 171.000 / 2.630.000 * 100 = 6,5019...%
    const fatMesesFechados = 280000 + 310000 + 450000 + 420000 + 390000 + 400000 + 380000
    expect(fatMesesFechados).toBe(2630000)
    expect(consolidado.aliquotaMediaPeriodo.toFixed(2)).toBe('6.50')
  })
})
