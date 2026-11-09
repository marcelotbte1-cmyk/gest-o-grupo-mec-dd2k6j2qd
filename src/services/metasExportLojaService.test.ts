import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  sanitizarNomeLojaArquivo,
  gerarNomeArquivoXlsxLoja,
  formatarMoedaPtBr,
  formatarPorcentagemPtBr,
  formatarNumeroInteiro,
  identificarPerfilLoja,
  resolverColunasMetasLoja,
  obterMetaDiaLoja,
  montarLinhasDistribuicao,
  gerarMetasLojaXlsxBytes,
  exportarTodasLojasZip,
} from './metasExportLojaService'
import type { Loja, MetaDistribuicaoDiaria } from '@/types'

describe('metasExportLojaService', () => {
  const lojaCacau: Loja = {
    id: 'loja_1',
    codigo: 'LOJA 01',
    nome: 'Cacau Show Taubaté Shopping',
    segmento: 'Cacau Show',
  } as unknown as Loja

  const lojaPingoDoce: Loja = {
    id: 'loja_6',
    codigo: 'LOJA 06',
    nome: 'Pingo Doce Taubaté',
    segmento: 'Pingo Doce',
  } as unknown as Loja

  const lojaHavaianas: Loja = {
    id: 'loja_4',
    codigo: 'L04',
    nome: 'Havaianas Taubaté Shopping',
    segmento: 'Havaianas',
  } as unknown as Loja

  const lojaUnderDown: Loja = {
    id: 'loja_3',
    codigo: 'LOJA 03',
    nome: 'Under Down Taubaté',
    segmento: 'Under Down',
  } as unknown as Loja

  it('sanitizarNomeLojaArquivo deve remover acentos, espaços e caracteres especiais', () => {
    expect(sanitizarNomeLojaArquivo('LOJA 01')).toBe('LOJA-01')
    expect(sanitizarNomeLojaArquivo('Cacau Show Taubaté Shopping')).toBe(
      'Cacau-Show-Taubate-Shopping',
    )
    expect(sanitizarNomeLojaArquivo('Pátio Pinda / São Paulo')).toBe('Patio-Pinda--Sao-Paulo')
  })

  it('gerarNomeArquivoXlsxLoja deve gerar no formato exato Metas-Diarias-<loja>-<competência>.xlsx', () => {
    const nome = gerarNomeArquivoXlsxLoja(lojaCacau, '2026-11')
    expect(nome).toBe('Metas-Diarias-LOJA-01-2026-11.xlsx')

    const lojaSemCodigo: Loja = {
      id: 'l_teste',
      nome: 'Taubaté Centro II',
    } as unknown as Loja
    expect(gerarNomeArquivoXlsxLoja(lojaSemCodigo, '2026-05')).toBe(
      'Metas-Diarias-Taubate-Centro-II-2026-05.xlsx',
    )
  })

  it('formatadores monetários, inteiros e de porcentagem pt-BR', () => {
    expect(formatarMoedaPtBr(1500.5)).toMatch(/R\$\s?1\.500,50/)
    expect(formatarMoedaPtBr(0)).toMatch(/R\$\s?0,00/)
    expect(formatarNumeroInteiro(1250)).toBe('1.250')
    expect(formatarPorcentagemPtBr(100)).toBe('100,0%')
    expect(formatarPorcentagemPtBr(98.76)).toBe('98,8%')
    expect(formatarPorcentagemPtBr(0)).toBe('0,0%')
  })

  it('identificarPerfilLoja detecta corretamente Cacau Show, Pingo Doce, Under Down e Havaianas', () => {
    expect(identificarPerfilLoja(lojaCacau).ehCacauShow).toBe(true)
    expect(identificarPerfilLoja(lojaPingoDoce).ehPingoDoce).toBe(true)
    expect(identificarPerfilLoja(lojaUnderDown).ehUnderDown).toBe(true)
    expect(identificarPerfilLoja(lojaHavaianas).ehHavaianas).toBe(true)
  })

  it('resolverColunasMetasLoja para Cacau Show com MeC e Cacau gera "Meta MeC" e "Meta Cacau"', () => {
    const dist: MetaDistribuicaoDiaria[] = [
      {
        meta_mec_dia: 5000,
        meta_cacau_dia: 6000,
      } as unknown as MetaDistribuicaoDiaria,
    ]
    const colunas = resolverColunasMetasLoja(lojaCacau, dist)
    expect(colunas.map((c) => c.header)).toEqual(['Meta MeC', 'Meta Cacau'])
  })

  it('resolverColunasMetasLoja se Cacau Show só tiver Meta MeC, não traz Meta Cacau zerada', () => {
    const dist: MetaDistribuicaoDiaria[] = [
      {
        meta_mec_dia: 5000,
        meta_cacau_dia: 0,
      } as unknown as MetaDistribuicaoDiaria,
    ]
    const colunas = resolverColunasMetasLoja(lojaCacau, dist)
    expect(colunas.map((c) => c.header)).toEqual(['Meta MeC'])
  })

  it('resolverColunasMetasLoja para Pingo Doce com Meta 1 e Meta 2 gera "Meta 1" e "Meta 2"', () => {
    const dist: MetaDistribuicaoDiaria[] = [
      {
        meta_1_dia: 4000,
        meta_2_dia: 5000,
      } as unknown as MetaDistribuicaoDiaria,
    ]
    const colunas = resolverColunasMetasLoja(lojaPingoDoce, dist)
    expect(colunas.map((c) => c.header)).toEqual(['Meta 1', 'Meta 2'])
  })

  it('resolverColunasMetasLoja para Havaianas / Under Down gera M1, M2 e M3 (e PE se presente)', () => {
    const dist: MetaDistribuicaoDiaria[] = [
      {
        meta_pe_dia: 1000,
        meta_1_dia: 2000,
        meta_2_dia: 3000,
        meta_3_dia: 4000,
      } as unknown as MetaDistribuicaoDiaria,
    ]
    const colunas = resolverColunasMetasLoja(lojaHavaianas, dist)
    expect(colunas.map((c) => c.header)).toEqual(['PE', 'M1', 'M2', 'M3'])
  })

  it('obterMetaDiaLoja deve identificar a meta de referência conforme segmento da loja', () => {
    // Loja Cacau Show
    const itemCacau: Partial<MetaDistribuicaoDiaria> = {
      meta_mec_dia: 10000,
      meta_cacau_dia: 12000,
    }
    expect(obterMetaDiaLoja(itemCacau, lojaCacau)).toBe(10000)

    // Loja Havaianas
    const itemHavaianas: Partial<MetaDistribuicaoDiaria> = {
      meta_1_dia: 8000,
      meta_pe_dia: 9000,
      meta_2_dia: 10000,
    }
    expect(obterMetaDiaLoja(itemHavaianas, lojaHavaianas)).toBe(8000)
  })

  it('montarLinhasDistribuicao com dados preenchidos mapeia dia, tickets e TM', () => {
    const distribuicao: MetaDistribuicaoDiaria[] = [
      {
        id: 'd1',
        loja_id: lojaCacau.id,
        competencia: '2026-11',
        data: '2026-11-01',
        dia_mes: 1,
        dia_semana: 'Domingo',
        peso_dia: 3.5,
        meta_mec_dia: 5000,
        meta_cacau_dia: 6000,
        realizado_faturamento_dia: 6000,
        meta_tm_dia: 45.5,
        realizado_tm_dia: 48.0,
        meta_tickets_dia: 110,
        realizado_tickets_dia: 125,
      } as unknown as MetaDistribuicaoDiaria,
    ]

    const linhas = montarLinhasDistribuicao('2026-11', distribuicao, lojaCacau)
    expect(linhas).toHaveLength(30)

    // Dia 1
    expect(linhas[0].dia).toBe('01/11/2026')
    expect(linhas[0].diaSemana).toBe('Domingo')
    expect(linhas[0].pesoDia).toBe(3.5)
    expect(linhas[0].metaMec).toBe(5000)
    expect(linhas[0].metaCacau).toBe(6000)
    expect(linhas[0].realizado).toBe(6000)
    expect(linhas[0].metaTm).toBe(45.5)
    expect(linhas[0].realizadoTm).toBe(48.0)
    expect(linhas[0].metaTickets).toBe(110)
    expect(linhas[0].realizadoTickets).toBe(125)
  })

  it('gerarMetasLojaXlsxBytes para loja Cacau Show inclui Meta MeC, Meta Cacau, Meta TM e Meta Tickets', () => {
    const distribuicao: MetaDistribuicaoDiaria[] = [
      {
        id: 'd1',
        loja_id: lojaCacau.id,
        competencia: '2026-11',
        data: '2026-11-01',
        dia_mes: 1,
        dia_semana: 'Domingo',
        peso_dia: 3.5,
        meta_mec_dia: 10000,
        meta_cacau_dia: 12000,
        realizado_faturamento_dia: 11000,
        meta_tm_dia: 50.0,
        realizado_tm_dia: 55.0,
        meta_tickets_dia: 200,
        realizado_tickets_dia: 200,
      } as unknown as MetaDistribuicaoDiaria,
    ]

    const bytes = gerarMetasLojaXlsxBytes({
      loja: lojaCacau,
      competencia: '2026-11',
      distribuicao,
    })

    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(100)

    const workbook = XLSX.read(bytes, { type: 'array' })
    expect(workbook.SheetNames).toContain('Distribuição Diária')

    const sheet = workbook.Sheets['Distribuição Diária']
    const jsonAoa = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })

    // Linha de cabeçalho das colunas (linha index 4)
    expect(jsonAoa[4]).toEqual([
      'Data',
      'Dia Semana',
      'Peso %',
      'Meta MeC',
      'Meta Cacau',
      'Realizado Fat.',
      '% Ating.',
      'Meta TM',
      'TM Real.',
      'Meta Tickets',
      'Tickets Real.',
      'Observações',
    ])

    // Linha do dia 01
    expect(jsonAoa[5][0]).toBe('01/11/2026')
    expect(jsonAoa[5][1]).toBe('Domingo')
    expect(jsonAoa[5][2]).toBe('3.5%')
    expect(jsonAoa[5][3]).toMatch(/R\$\s?10\.000,00/) // Meta MeC
    expect(jsonAoa[5][4]).toMatch(/R\$\s?12\.000,00/) // Meta Cacau
    expect(jsonAoa[5][5]).toMatch(/R\$\s?11\.000,00/) // Realizado Fat.
    expect(jsonAoa[5][6]).toBe('110,0%') // % Ating.
    expect(jsonAoa[5][7]).toMatch(/R\$\s?50,00/) // Meta TM
    expect(jsonAoa[5][8]).toMatch(/R\$\s?55,00/) // TM Real.
    expect(jsonAoa[5][9]).toBe('200') // Meta Tickets
    expect(jsonAoa[5][10]).toBe('200') // Tickets Real.

    // Última linha: TOTAL DO MÊS
    const ultimaLinha = jsonAoa[jsonAoa.length - 1]
    expect(ultimaLinha[0]).toBe('TOTAL DO MÊS')
    expect(ultimaLinha[3]).toMatch(/R\$\s?10\.000,00/) // Total Meta MeC
    expect(ultimaLinha[4]).toMatch(/R\$\s?12\.000,00/) // Total Meta Cacau
    expect(ultimaLinha[5]).toMatch(/R\$\s?11\.000,00/) // Total Realizado Fat.
  })

  it('gerarMetasLojaXlsxBytes para loja Havaianas com M1, M2 e M3', () => {
    const distribuicao: MetaDistribuicaoDiaria[] = [
      {
        id: 'd1',
        loja_id: lojaHavaianas.id,
        competencia: '2026-11',
        data: '2026-11-01',
        dia_mes: 1,
        dia_semana: 'Domingo',
        meta_1_dia: 5000,
        meta_2_dia: 6000,
        meta_3_dia: 7000,
        realizado_faturamento_dia: 5500,
        meta_tm_dia: 80.0,
        realizado_tm_dia: 82.0,
        meta_tickets_dia: 62,
        realizado_tickets_dia: 67,
      } as unknown as MetaDistribuicaoDiaria,
    ]

    const bytes = gerarMetasLojaXlsxBytes({
      loja: lojaHavaianas,
      competencia: '2026-11',
      distribuicao,
    })

    const workbook = XLSX.read(bytes, { type: 'array' })
    const sheet = workbook.Sheets['Distribuição Diária']
    const jsonAoa = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })

    // Cabeçalho deve conter M1, M2, M3
    expect(jsonAoa[4]).toEqual([
      'Data',
      'Dia Semana',
      'Peso %',
      'M1',
      'M2',
      'M3',
      'Realizado Fat.',
      '% Ating.',
      'Meta TM',
      'TM Real.',
      'Meta Tickets',
      'Tickets Real.',
      'Observações',
    ])
  })

  it('gerarMetasLojaXlsxBytes para Pingo Doce com Meta 1 e Meta 2', () => {
    const distribuicao: MetaDistribuicaoDiaria[] = [
      {
        id: 'd1',
        loja_id: lojaPingoDoce.id,
        competencia: '2026-11',
        data: '2026-11-01',
        dia_mes: 1,
        dia_semana: 'Domingo',
        meta_1_dia: 4000,
        meta_2_dia: 5000,
        realizado_faturamento_dia: 4500,
        meta_tm_dia: 30.0,
        realizado_tm_dia: 31.0,
        meta_tickets_dia: 133,
        realizado_tickets_dia: 145,
      } as unknown as MetaDistribuicaoDiaria,
    ]

    const bytes = gerarMetasLojaXlsxBytes({
      loja: lojaPingoDoce,
      competencia: '2026-11',
      distribuicao,
    })

    const workbook = XLSX.read(bytes, { type: 'array' })
    const sheet = workbook.Sheets['Distribuição Diária']
    const jsonAoa = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })

    // Cabeçalho deve conter Meta 1 e Meta 2
    expect(jsonAoa[4]).toEqual([
      'Data',
      'Dia Semana',
      'Peso %',
      'Meta 1',
      'Meta 2',
      'Realizado Fat.',
      '% Ating.',
      'Meta TM',
      'TM Real.',
      'Meta Tickets',
      'Tickets Real.',
      'Observações',
    ])
  })

  it('exportarTodasLojasZip deve rejeitar se a lista de lojas for vazia', async () => {
    await expect(exportarTodasLojasZip([], '2026-11')).rejects.toThrow(
      'Nenhuma loja disponível para exportação.',
    )
  })
})
