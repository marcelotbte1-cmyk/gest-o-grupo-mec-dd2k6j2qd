import { describe, it, expect, vi } from 'vitest'
import {
  calcularProximaData,
  classificarPrazoPreventiva,
  normalizarPeriodicidade,
  normalizarPrioridadeCorretiva,
  normalizarSituacaoCorretiva,
  obterMesConclusao,
  formatarMesConclusaoMmAa,
  extrairCompetenciaMmAa,
  formatarDataIso,
  parseDataLocal,
  formatarDataExcel,
  isErro429,
  formatarMensagemErroAmigavel,
  executarComThrottleERetry,
  encontrarLojaPorTexto,
  importarPreventivaXlsx,
  importarCorretivaXlsx,
  importarManutencaoXlsx,
} from '@/services/manutencaoService'
import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import type { Loja } from '@/types'

describe('manutencaoService - Cálculos e Normalizações', () => {
  it('normaliza corretamente strings de periodicidade', () => {
    expect(normalizarPeriodicidade('Anual')).toBe('Anual')
    expect(normalizarPeriodicidade('semestral')).toBe('Semestral')
    expect(normalizarPeriodicidade('Trimestral')).toBe('Trimestral')
    expect(normalizarPeriodicidade('Bimestral')).toBe('Bimestral')
    expect(normalizarPeriodicidade('Mensal')).toBe('Mensal')
    expect(normalizarPeriodicidade('Quinzenal')).toBe('Quinzenal')
    expect(normalizarPeriodicidade('Semanal')).toBe('Semanal')
    expect(normalizarPeriodicidade('Livre')).toBe('Livre')
    expect(normalizarPeriodicidade('Avulso')).toBe('Livre')
    expect(normalizarPeriodicidade('')).toBe('Mensal')
  })

  it('normaliza prioridade e situação de corretiva', () => {
    expect(normalizarPrioridadeCorretiva('Alta')).toBe('Alta')
    expect(normalizarPrioridadeCorretiva('urgente')).toBe('Alta')
    expect(normalizarPrioridadeCorretiva('crítico')).toBe('Alta')
    expect(normalizarPrioridadeCorretiva('baixa')).toBe('Baixa')
    expect(normalizarPrioridadeCorretiva('')).toBe('Média')

    expect(normalizarSituacaoCorretiva('Resolvido')).toBe('Resolvido')
    expect(normalizarSituacaoCorretiva('concluído')).toBe('Resolvido')
    expect(normalizarSituacaoCorretiva('Feito')).toBe('Resolvido')
    expect(normalizarSituacaoCorretiva('Pendente')).toBe('Pendente')
    expect(normalizarSituacaoCorretiva('')).toBe('Pendente')
  })

  it('calcula próxima data a ser feita por periodicidade', () => {
    expect(calcularProximaData('2025-01-15', 'Anual')).toBe('2026-01-15')
    expect(calcularProximaData('2025-01-15', 'Semestral')).toBe('2025-07-15')
    expect(calcularProximaData('2025-01-15', 'Trimestral')).toBe('2025-04-15')
    expect(calcularProximaData('2025-01-15', 'Bimestral')).toBe('2025-03-15')
    expect(calcularProximaData('2025-01-15', 'Mensal')).toBe('2025-02-15')
    expect(calcularProximaData('2025-01-01', 'Quinzenal')).toBe('2025-01-16')
    expect(calcularProximaData('2025-01-01', 'Semanal')).toBe('2025-01-08')
    expect(calcularProximaData('2025-01-01', 'Livre', 45)).toBe('2025-02-15')
  })

  it('classifica status de prazo (vencida, a vencer 30 dias, em dia)', () => {
    const hoje = '2025-05-10'
    expect(classificarPrazoPreventiva('2025-05-09', hoje)).toBe('vencida')
    expect(classificarPrazoPreventiva('2025-04-10', hoje)).toBe('vencida')
    expect(classificarPrazoPreventiva('2025-05-10', hoje)).toBe('a_vencer')
    expect(classificarPrazoPreventiva('2025-05-25', hoje)).toBe('a_vencer')
    expect(classificarPrazoPreventiva('2025-06-09', hoje)).toBe('a_vencer')
    expect(classificarPrazoPreventiva('2025-06-15', hoje)).toBe('em_dia')
    expect(classificarPrazoPreventiva('2025-12-01', hoje)).toBe('em_dia')
    expect(classificarPrazoPreventiva(undefined, hoje)).toBe('indefinida')
  })

  it('obtém mês de conclusão por extenso em português', () => {
    expect(obterMesConclusao('2025-01-15')).toBe('Janeiro')
    expect(obterMesConclusao('2025-06-20')).toBe('Junho')
    expect(obterMesConclusao('2025-12-31')).toBe('Dezembro')
  })

  it('formata mês de conclusão estritamente em MM/AA isolando texto residual', () => {
    // Casos puros MM/AA ou MM/AAAA
    expect(formatarMesConclusaoMmAa('11/26')).toEqual({ mmAa: '11/26', textoResidual: '' })
    expect(formatarMesConclusaoMmAa('05/2027')).toEqual({ mmAa: '05/27', textoResidual: '' })

    // Nome por extenso + data
    expect(formatarMesConclusaoMmAa('Setembro', '2026-09-15')).toEqual({
      mmAa: '09/26',
      textoResidual: '',
    })

    // Data por extenso salva anteriormente (ex: Date string do JS)
    const resLongo = formatarMesConclusaoMmAa(
      'Fri Dec 12 2025 00:00:00 GMT-0300 (Horário Padrão de Brasília)',
      '2026-12-20',
    )
    expect(resLongo.mmAa).toBe('12/25')
    expect(resLongo.textoResidual).toContain('Fri Dec 12 2025')

    // Somente data a ser feita
    expect(formatarMesConclusaoMmAa('', '2027-04-27')).toEqual({
      mmAa: '04/27',
      textoResidual: '',
    })
  })

  it('extrai competência estrita MM/AA a partir de datas YYYY-MM-DD ou ISO', () => {
    expect(extrairCompetenciaMmAa('2026-11-15')).toBe('11/26')
    expect(extrairCompetenciaMmAa('2025-01-01')).toBe('01/25')
    expect(extrairCompetenciaMmAa('2027-12-31T12:00:00Z')).toBe('12/27')
    expect(extrairCompetenciaMmAa('')).toBe('')
    expect(extrairCompetenciaMmAa(undefined)).toBe('')
  })

  it('formata datas vindas do Excel (serial number ou string)', () => {
    expect(formatarDataExcel('15/03/2025')).toBe('2025-03-15')
    expect(formatarDataExcel('2025-03-15')).toBe('2025-03-15')
    expect(formatarDataExcel(undefined)).toBeUndefined()
  })

  it('encontra loja correspondente por código, nome ou apelido', () => {
    const lojas = [
      { id: 'l1', codigo: 'L01', nome: 'Loja 01 Centro', apelidos: ['L1', 'Centro'] },
      { id: 'l2', codigo: 'L02', nome: 'Loja 02 Shopping', apelidos: ['L2', 'Shopping'] },
    ] as Loja[]

    expect(encontrarLojaPorTexto('L01', lojas)?.id).toBe('l1')
    expect(encontrarLojaPorTexto('Loja 02', lojas)?.id).toBe('l2')
    expect(encontrarLojaPorTexto('Shopping', lojas)?.id).toBe('l2')
    expect(encontrarLojaPorTexto('Inexistente', lojas)).toBeUndefined()
  })
})

describe('manutencaoService - Tratamento de 429, Throttle e Retry', () => {
  it('detecta erro 429 Too Many Requests de diferentes formatos de SDK/HTTP', () => {
    expect(isErro429({ status: 429 })).toBe(true)
    expect(isErro429({ response: { status: 429 } })).toBe(true)
    expect(isErro429({ statusCode: 429 })).toBe(true)
    expect(isErro429({ message: 'Too Many Requests.' })).toBe(true)
    expect(isErro429({ data: { message: 'Too Many Requests' } })).toBe(true)
    expect(isErro429({ status: 400, message: 'Invalid field' })).toBe(false)
  })

  it('formata erros amigavelmente em português nunca exibindo 429 cru', () => {
    const err429 = { status: 429, message: 'Too Many Requests.' }
    const formatado429 = formatarMensagemErroAmigavel(err429)
    expect(formatado429).not.toContain('Too Many Requests')
    expect(formatado429).toContain('Limite de requisições excedido')

    const err400 = { status: 400, message: 'Dados inválidos' }
    expect(formatarMensagemErroAmigavel(err400)).toBe('Dados inválidos')
  })

  it('executa retry com backoff quando operação retorna 429 e conclui com sucesso', async () => {
    let chamadas = 0
    const op = vi.fn().mockImplementation(async () => {
      chamadas++
      if (chamadas < 3) {
        const err: any = new Error('Too Many Requests.')
        err.status = 429
        throw err
      }
      return { ok: true }
    })

    const res = await executarComThrottleERetry(op, {
      delayThrottleMs: 1,
      maxTentativas: 4,
      backoffBaseMs: 5,
    })

    expect(res).toEqual({ ok: true })
    expect(chamadas).toBe(3)
  })

  it('lança erro se tentativas de retry estourarem o limite máximo', async () => {
    const op = vi.fn().mockImplementation(async () => {
      const err: any = new Error('Too Many Requests.')
      err.status = 429
      throw err
    })

    await expect(
      executarComThrottleERetry(op, {
        delayThrottleMs: 1,
        maxTentativas: 3,
        backoffBaseMs: 5,
      }),
    ).rejects.toThrow('Too Many Requests')

    expect(op).toHaveBeenCalledTimes(3)
  })
})

describe('manutencaoService - Importação Preventiva e Corretiva com Idempotência', () => {
  it('importa aba corretiva reconhecendo colunas e salvando na coleção de corretiva', async () => {
    // Monta workbook em memória com aba PREVENTIVA e aba CORRETIVA
    const dadosPrev = [
      [
        'Loja',
        'Nr',
        'Atividade',
        'Prazo',
        'Data Realização',
        'Data a ser feita',
        'Mês',
        'Observação',
      ],
      [
        'L01',
        1,
        'Troca do filtro de água',
        'Mensal',
        '2025-01-10',
        '2025-02-10',
        'Fevereiro',
        'Ok',
      ],
      [
        'L01',
        2,
        'Limpeza do ar condicionado',
        'Bimestral',
        '2025-01-10',
        '2025-03-10',
        'Março',
        'Ok',
      ],
    ]
    const dadosCorr = [
      [
        'Data',
        'Loja',
        'Atividade / Serviço',
        'Prioridade',
        'Situação',
        'Responsável',
        'Local',
        'Comprar',
        'Observação',
      ],
      [
        '2025-02-01',
        'L01',
        'Conserto do motor do freezer',
        'Alta',
        'Pendente',
        'Técnico João',
        'Cozinha',
        'Gás R134a',
        'Vazamento',
      ],
      [
        '2025-02-03',
        'L01',
        'Troca de lâmpada LED',
        'Baixa',
        'Resolvido',
        'Zelador',
        'Salão',
        '',
        'Concluído',
      ],
    ]

    const wb = XLSX.utils.book_new()
    const wsPrev = XLSX.utils.aoa_to_sheet(dadosPrev)
    const wsCorr = XLSX.utils.aoa_to_sheet(dadosCorr)
    XLSX.utils.book_append_sheet(wb, wsPrev, 'PREVENTIVA')
    XLSX.utils.book_append_sheet(wb, wsCorr, 'CORRETIVA')

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    // Mock pb.collection
    const mockLojas = [{ id: 'loja-1', codigo: 'L01', nome: 'Loja 01 Centro' }]
    const criadosPrev: any[] = []
    const criadosCorr: any[] = []

    const originalCollection = pb.collection.bind(pb)
    const spyCollection = vi.spyOn(pb, 'collection').mockImplementation((nome: string) => {
      if (nome === 'lojas') {
        return {
          getFullList: vi.fn().mockResolvedValue(mockLojas),
        } as any
      }
      if (nome === 'manutencao_preventiva') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
          create: vi.fn().mockImplementation((payload) => {
            const item = { id: `prev-${criadosPrev.length + 1}`, ...payload }
            criadosPrev.push(item)
            return Promise.resolve(item)
          }),
          update: vi.fn().mockResolvedValue({}),
        } as any
      }
      if (nome === 'manutencao_corretiva') {
        return {
          getFullList: vi.fn().mockResolvedValue([]),
          create: vi.fn().mockImplementation((payload) => {
            const item = { id: `corr-${criadosCorr.length + 1}`, ...payload }
            criadosCorr.push(item)
            return Promise.resolve(item)
          }),
          update: vi.fn().mockResolvedValue({}),
        } as any
      }
      return originalCollection(nome)
    })

    try {
      const resultado = await importarManutencaoXlsx(buf, 'loja-1')

      expect(resultado.preventiva.totalLido).toBe(2)
      expect(resultado.preventiva.criados).toBe(2)
      expect(resultado.corretiva.totalLido).toBe(2)
      expect(resultado.corretiva.criados).toBe(2)
      expect(resultado.totalLido).toBe(4)
      expect(resultado.criados).toBe(4)
      expect(resultado.erros).toHaveLength(0)

      expect(criadosCorr[0].atividade_servico).toContain('Conserto Do Motor Do Freezer')
      expect(criadosCorr[0].prioridade).toBe('Alta')
      expect(criadosCorr[0].situacao).toBe('Pendente')
      expect(criadosCorr[0].responsavel).toBe('Técnico João')
      expect(criadosCorr[0].comprar).toBe('Gás R134a')
    } finally {
      spyCollection.mockRestore()
    }
  })

  it('mantém idempotência: reimportar atualiza pendentes e ignora registros idênticos sem duplicar', async () => {
    const dados = [
      [
        'Loja',
        'Nr',
        'Atividade',
        'Prazo',
        'Data Realização',
        'Data a ser feita',
        'Mês',
        'Observação',
      ],
      [
        'L01',
        1,
        'Troca do filtro de água',
        'Mensal',
        '2025-01-10',
        '2025-02-10',
        'Fevereiro',
        'Observação antiga',
      ],
    ]
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet(dados)
    XLSX.utils.book_append_sheet(wb, ws, 'PREVENTIVA')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })

    const mockLojas = [{ id: 'loja-1', codigo: 'L01', nome: 'Loja 01 Centro' }]
    const existente = {
      id: 'prev-existente-1',
      loja_id: 'loja-1',
      numero: 1,
      atividade: 'Troca Do Filtro De Água',
      periodicidade: 'Mensal',
      data_realizacao: '2025-01-10',
      data_a_ser_feita: '2025-02-10',
      mes_conclusao: 'Fevereiro',
      observacao: 'Observação diferente', // vai gerar atualização
      chave_dedup: 'loja-1_1_troca do filtro de água',
    }

    let atualizadosCount = 0
    let criadosCount = 0

    const spyCollection = vi.spyOn(pb, 'collection').mockImplementation((nome: string) => {
      if (nome === 'lojas') {
        return {
          getFullList: vi.fn().mockResolvedValue(mockLojas),
        } as any
      }
      if (nome === 'manutencao_preventiva') {
        return {
          getFullList: vi.fn().mockResolvedValue([existente]),
          create: vi.fn().mockImplementation((payload) => {
            criadosCount++
            return Promise.resolve({ id: 'novo', ...payload })
          }),
          update: vi.fn().mockImplementation((id, payload) => {
            atualizadosCount++
            return Promise.resolve({ id, ...payload })
          }),
        } as any
      }
      return {
        getFullList: vi.fn().mockResolvedValue([]),
      } as any
    })

    try {
      const res = await importarPreventivaXlsx(buf, 'loja-1')
      expect(res.totalLido).toBe(1)
      expect(res.criados).toBe(0)
      expect(res.atualizados).toBe(1)
      expect(res.ignorados).toBe(0)
      expect(atualizadosCount).toBe(1)
      expect(criadosCount).toBe(0)
    } finally {
      spyCollection.mockRestore()
    }
  })
})
