// Testes de tolerância a travamento da importação de holerites (Financeiro):
// página cuja leitura NUNCA resolve (worker morto) deve virar ilegível (tempo)
// e as demais páginas seguem; regex linear não trava contra o texto real do
// PDF ('118,686,00VALE TRANSPORTE 6%217').
// Ambiente node: pdfLibLoader e o cliente PocketBase são mockados.
import { describe, it, expect, vi } from 'vitest'

const { getDocumentMock } = vi.hoisted(() => ({ getDocumentMock: vi.fn() }))

vi.mock('@/lib/pdfLibLoader', () => ({
  obterPdfJs: async () => ({ getDocument: (...args: unknown[]) => getDocumentMock(...args) }),
}))

vi.mock('@/lib/pocketbase/client', () => ({
  default: {
    collection: () => ({ getFullList: async () => [] }),
    filter: () => '',
  },
}))

import { extrairValoresDeTexto } from './salariosHoleriteImport'
import {
  extrairHoleritesDoPdf,
  TIMEOUT_PADRAO_PAGINA_MS,
  ErroTimeoutPagina,
} from './salariosHoleriteImport'

// Página sintética no layout real do PDF do usuário (valores duplicados antes
// da descrição da rubrica), já validada em holeritesPdfParser.test.ts.
const PAGINA_RECEBO = (nome: string, codigo: string) =>
  [
    'CHOCOCENTRO COMERCIO DE PRODUTOS ALIMENTICIOS LTDA ME',
    '15.380.688/0001-50CNPJ: CC:',
    codigo,
    'Código',
    nome,
    'Nome do Funcionário CBO',
    'Folha Mensal',
    'Novembro de 2026',
    '118,686,00VALE TRANSPORTE 6%217',
    '791,20791,20DESC.ADIANT.SALARIAL981',
    '1.094,15',
    '1.138,00',
    'Valor Líquido',
  ].join('\n')

function pdfFalso(paginas: (() => Promise<unknown>)[]): any {
  return {
    numPages: paginas.length,
    getPage: (i: number) => paginas[i - 1](),
  }
}

function paginaComTexto(texto: string): () => Promise<unknown> {
  return async () => ({
    getTextContent: async () => ({ items: texto.split('\n').map((s) => ({ str: s })) }),
  })
}

describe('salariosHoleriteImport - tolerância a travamento', () => {
  it('página cuja promessa nunca resolve vira ilegível (tempo) e as demais seguem', async () => {
    const nuncaResolve = (): Promise<unknown> => new Promise(() => {}) // worker morto
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(
        pdfFalso([
          nuncaResolve,
          paginaComTexto(PAGINA_RECEBO('MARIA LAURA LOBO DA SILVA', '170')),
          paginaComTexto(PAGINA_RECEBO('BIANCA PEREIRA BAPTISTA', '167')),
        ]),
      ),
    })
    const arquivo = new File(['x'], 'holerites.pdf')

    const início = Date.now()
    const r = (await extrairHoleritesDoPdf(arquivo, { timeoutPaginaMs: 80 })) as any
    const decorrido = Date.now() - início

    expect(Array.isArray(r)).toBe(false)
    expect(r.paginasIlegiveis).toEqual([1])
    expect(r.paginasTempo).toEqual([1]) // anotada como estouro de tempo
    expect(r.paginasLidas).toBe(2)
    expect(r.holerites.length).toBe(2) // páginas 2 e 3 seguem sendo processadas
    const nomes = r.holerites.map((h: any) => h.nome).sort()
    expect(nomes).toEqual(['BIANCA PEREIRA BAPTISTA', 'MARIA LAURA LOBO DA SILVA'])
    // 80ms de timeout — se o race não funcionasse, a chamada nunca retornaria
    expect(decorrido).toBeLessThan(5000)
  })

  it('progresso é reportado página a página (aoProgresso) com total correto', async () => {
    const progresso: string[] = []
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(
        pdfFalso([
          paginaComTexto(PAGINA_RECEBO('MARIA LAURA LOBO DA SILVA', '170')),
          paginaComTexto(PAGINA_RECEBO('BIANCA PEREIRA BAPTISTA', '167')),
        ]),
      ),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    await extrairHoleritesDoPdf(arquivo, {
      timeoutPaginaMs: 1000,
      aoProgresso: (atual, total) => progresso.push(`${atual}/${total}`),
    })
    expect(progresso).toEqual(['1/2', '2/2'])
  })

  it('timeout padrão é 15s e o erro de tempo é identificado', () => {
    expect(TIMEOUT_PADRAO_PAGINA_MS).toBe(15000)
    const e = new ErroTimeoutPagina(15000)
    expect(e instanceof ErroTimeoutPagina).toBe(true)
    expect(e.message).toContain('15000')
  })

  it('erro de abertura do documento não fica pendurado: sobe para o chamador', async () => {
    getDocumentMock.mockReturnValue({ promise: Promise.reject(new Error('worker morto')) })
    const arquivo = new File(['x'], 'holerites.pdf')
    await expect(extrairHoleritesDoPdf(arquivo, { timeoutPaginaMs: 50 })).rejects.toThrow()
  })

  it('abertura que nunca resolve também estoura tempo e não trava a chamada', async () => {
    getDocumentMock.mockReturnValue({ promise: new Promise(() => {}) })
    const arquivo = new File(['x'], 'holerites.pdf')
    const início = Date.now()
    await expect(extrairHoleritesDoPdf(arquivo, { timeoutPaginaMs: 60 })).rejects.toThrow(
      ErroTimeoutPagina,
    )
    expect(Date.now() - início).toBeLessThan(5000)
  })
})

describe('salariosHoleriteImport - regex lineares contra o texto real do PDF', () => {
  it('extrai valores dos padrões colados reais sem retrocesso catastrófico', () => {
    const início = Date.now()
    const v = extrairValoresDeTexto(
      [
        '118,686,00VALE TRANSPORTE 6%217',
        '791,20791,20DESC.ADIANT.SALARIAL981',
        '29,671,50CONTRIBUICAO ASSISTENCIAL %203',
        '0,740,74TROCO MES ANTERIOR993',
        'Valor Líquido',
      ].join('\n'),
    )
    const decorrido = Date.now() - início
    expect(v.vale_transporte).toBe(118.68)
    expect(v.adiantamento).toBe(791.2)
    // regex lineares: milissegundos, nunca segundos
    expect(decorrido).toBeLessThan(2000)
  })

  it('layout CACAUS: nome = linha do campo Nome (Beatriz), competência do título Folha Mensal', async () => {
    // 1ª página real do PDF 'CACAUS HOLERITES 11' (65 páginas, todas
    // 'Folha Mensal — Novembro de 2026').
    const texto = [
      'CHOCOCENTRO COMERCIO DE PRODUTOS ALIMENTICIOS LTDA ME',
      'CNPJ: 15.380.688/0001-50',
      'RECIBO DE PAGAMENTO DE SALARIO',
      'Folha Mensal',
      'Novembro de 2026',
      '001',
      'Código',
      'BEATRIZ AMANDA ANTUNES PIRES',
      'Nome do Funcionário CBO',
      'Cargo Atendente de Loja',
      'Código Descrição Referência Vencimentos Descontos',
      '118,686,00VALE TRANSPORTE 6%217',
      '791,20791,20DESC.ADIANT.SALARIAL981',
      'Total Vencimentos: 4.500,00',
      'Total Descontos: 700,00',
      'Valor Líquido: 2.654,00',
    ].join('\n')
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(pdfFalso([paginaComTexto(texto)])),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    const r = (await extrairHoleritesDoPdf(arquivo, { timeoutPaginaMs: 500 })) as any
    const h = (Array.isArray(r) ? r : r.holerites)[0]
    // nome do FUNCIONÁRIO, nunca a razão social da página
    expect(h.nome).toBe('BEATRIZ AMANDA ANTUNES PIRES')
    expect(h.nome).not.toContain('CHOCOCENTRO')
    // competência do título 'Folha Mensal / Novembro de 2026'
    expect(h.competencia).toBe('2026-11')
    // líquido e rubricas da página
    expect(h.valores.salario_liquido).toBe(2654)
    expect(h.valores.adiantamento).toBe(791.2)
    expect(h.valores.vale_transporte).toBe(118.68)
    // página legível → nenhuma ilegível
    expect(Array.isArray(r) || r.paginasIlegiveis.length === 0).toBe(true)
  })

  it('layout CACAUS: nome que casar com razão social vira ILEGÍVEL com motivo, nunca bloco', async () => {
    // Página onde a linha lida como nome É a razão social (o bug do 0.0.885).
    const texto = [
      'CHOCOCENTRO COMERCIO DE PRODUTOS ALIMENTICIOS LTDA ME',
      'CNPJ: 15.380.688/0001-50',
      'RECIBO de PAGAMENTO DE SALARIO',
      'Folha Mensal',
      'Novembro de 2026',
      'CHOCOCENTRO COMERCIO DE PRODUTOS ALIMENTICIOS LTDA ME', // linha lida como nome
      'Nome do Funcionário CBO',
      '118,686,00VALE TRANSPORTE 6%217',
      'Valor Líquido: 2.654,00',
    ].join('\n')
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(pdfFalso([paginaComTexto(texto)])),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    const r = (await extrairHoleritesDoPdf(arquivo, { timeoutPaginaMs: 500 })) as any
    expect(Array.isArray(r)).toBe(false)
    expect(r.holerites.length).toBe(0)
    expect(r.paginasIlegiveis).toEqual([1])
    // o MOTIVO aparece para o usuário, não um bloco com nome de empresa
    expect(r.motivosIlegiveis[1]).toContain('razão social')
    expect(r.motivosIlegiveis[1]).toContain('CHOCOCENTRO')
  })

  it('página do comunicado de empréstimo (p. 66) não produz holerite nem erro', () => {
    const v = extrairValoresDeTexto(
      [
        'Comunicado sobre Desconto de Empréstimo – Crédito do Trabalhador',
        'Prezado(a) VINICIUS RAUAN CURSINO',
        'Valor da parcela: R$ 237,71',
        'Valor descontado na folha mensal: R$ 145,01',
        'CNPJ: 15.380.688/0001-50',
        'VINICIUS RAUAN CURSINO',
      ].join('\n'),
    )
    // sem âncora de rubrica (VT/alimentação/981/líquido), nenhum campo preenchido
    const campos = Object.values(v).filter((x) => x != null && x > 0).length
    expect(campos).toBe(0)
  })
})
