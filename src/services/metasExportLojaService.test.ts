import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  sanitizarNomeLojaArquivo,
  gerarNomeArquivoXlsxLoja,
  formatarMoedaPtBr,
  formatarPorcentagemPtBr,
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

  const lojaHavaianas: Loja = {
    id: 'loja_4',
    codigo: 'L04',
    nome: 'Havaianas Taubaté Shopping',
    segmento: 'Havaianas',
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

  it('formatadores monetários e de porcentagem pt-BR', () => {
    expect(formatarMoedaPtBr(1500.5)).toMatch(/R\$\s?1\.500,50/)
    expect(formatarMoedaPtBr(0)).toMatch(/R\$\s?0,00/)
    expect(formatarPorcentagemPtBr(100)).toBe('100,0%')
    expect(formatarPorcentagemPtBr(98.76)).toBe('98,8%')
    expect(formatarPorcentagemPtBr(0)).toBe('0,0%')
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

  it('montarLinhasDistribuicao com dados vazios deve gerar todos os dias do mês com valores zerados sem quebrar', () => {
    // Novembro tem 30 dias
    const linhas = montarLinhasDistribuicao('2026-11', [], lojaCacau)
    expect(linhas).toHaveLength(30)
    expect(linhas[0].dia).toBe('01/11/2026')
    expect(linhas[0].meta).toBe(0)
    expect(linhas[0].realizado).toBe(0)
    expect(linhas[0].diferenca).toBe(0)
    expect(linhas[0].atingimento).toBe(0)
    expect(linhas[29].dia).toBe('30/11/2026')
  })

  it('montarLinhasDistribuicao com dados preenchidos deve mapear dia, meta, realizado, diferença e % de atingimento', () => {
    const distribuicao: MetaDistribuicaoDiaria[] = [
      {
        id: 'd1',
        loja_id: lojaCacau.id,
        competencia: '2026-11',
        data: '2026-11-01',
        dia_mes: 1,
        meta_mec_dia: 5000,
        realizado_faturamento_dia: 6000,
      } as unknown as MetaDistribuicaoDiaria,
      {
        id: 'd2',
        loja_id: lojaCacau.id,
        competencia: '2026-11',
        data: '2026-11-02',
        dia_mes: 2,
        meta_mec_dia: 5000,
        realizado_faturamento_dia: 4000,
      } as unknown as MetaDistribuicaoDiaria,
    ]

    const linhas = montarLinhasDistribuicao('2026-11', distribuicao, lojaCacau)
    expect(linhas).toHaveLength(30)

    // Dia 1
    expect(linhas[0].dia).toBe('01/11/2026')
    expect(linhas[0].meta).toBe(5000)
    expect(linhas[0].realizado).toBe(6000)
    expect(linhas[0].diferenca).toBe(1000)
    expect(linhas[0].atingimento).toBe(120)

    // Dia 2
    expect(linhas[1].dia).toBe('02/11/2026')
    expect(linhas[1].meta).toBe(5000)
    expect(linhas[1].realizado).toBe(4000)
    expect(linhas[1].diferenca).toBe(-1000)
    expect(linhas[1].atingimento).toBe(80)

    // Dia 3 (não informado -> zerado)
    expect(linhas[2].dia).toBe('03/11/2026')
    expect(linhas[2].meta).toBe(0)
    expect(linhas[2].realizado).toBe(0)
  })

  it('gerarMetasLojaXlsxBytes deve retornar um Uint8Array de um arquivo XLSX válido com colunas e totais', () => {
    const distribuicao: MetaDistribuicaoDiaria[] = [
      {
        id: 'd1',
        loja_id: lojaCacau.id,
        competencia: '2026-11',
        data: '2026-11-01',
        dia_mes: 1,
        meta_mec_dia: 10000,
        realizado_faturamento_dia: 11000,
      } as unknown as MetaDistribuicaoDiaria,
    ]

    const bytes = gerarMetasLojaXlsxBytes({
      loja: lojaCacau,
      competencia: '2026-11',
      distribuicao,
    })

    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(100)

    // Ler de volta com XLSX para validar estrutura das células
    const workbook = XLSX.read(bytes, { type: 'array' })
    expect(workbook.SheetNames).toContain('Distribuição Diária')

    const sheet = workbook.Sheets['Distribuição Diária']
    const jsonAoa = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })

    // Validação do cabeçalho
    expect(jsonAoa[0][0]).toBe('DISTRIBUIÇÃO DIÁRIA DE METAS')
    expect(jsonAoa[1][0]).toBe('Loja:')
    expect(jsonAoa[2][0]).toBe('Competência:')

    // Linha de cabeçalho das colunas (linha index 4)
    expect(jsonAoa[4]).toEqual([
      'Dia (data)',
      'Meta do Dia',
      'Realizado do Dia',
      'Diferença',
      '% de atingimento',
    ])

    // Linha de dia 01
    expect(jsonAoa[5][0]).toBe('01/11/2026')
    expect(jsonAoa[5][1]).toMatch(/R\$\s?10\.000,00/)
    expect(jsonAoa[5][2]).toMatch(/R\$\s?11\.000,00/)
    expect(jsonAoa[5][3]).toMatch(/R\$\s?1\.000,00/)
    expect(jsonAoa[5][4]).toBe('110,0%')

    // Última linha: TOTAL DO MÊS
    const ultimaLinha = jsonAoa[jsonAoa.length - 1]
    expect(ultimaLinha[0]).toBe('TOTAL DO MÊS')
    expect(ultimaLinha[1]).toMatch(/R\$\s?10\.000,00/)
    expect(ultimaLinha[2]).toMatch(/R\$\s?11\.000,00/)
    expect(ultimaLinha[3]).toMatch(/R\$\s?1\.000,00/)
    expect(ultimaLinha[4]).toBe('110,0%')
  })

  it('exportarTodasLojasZip deve rejeitar se a lista de lojas for vazia', async () => {
    await expect(exportarTodasLojasZip([], '2026-11')).rejects.toThrow(
      'Nenhuma loja disponível para exportação.',
    )
  })
})
