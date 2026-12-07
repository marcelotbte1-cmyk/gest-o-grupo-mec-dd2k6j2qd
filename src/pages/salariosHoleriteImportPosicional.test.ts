// Testes da LEITURA POSICIONAL ligada à importação de holerites (Financeiro).
// O parser posicional (holeritesPdfParserPosicional.ts) reconstrói linhas por
// y e escolhe o valor pela coluna (Vencimentos/Descontos) — resolve os valores
// trocados do parser linear (TROCO lido no lugar de alimentação etc.).
// Ambiente node: pdfLibLoader e o cliente PocketBase são mockados.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { getDocumentMock } = vi.hoisted(() => ({ getDocumentMock: vi.fn() }))

vi.mock('@/lib/pdfLibLoader', () => ({
  obterPdfJs: async () => ({ getDocument: (...args: unknown[]) => getDocumentMock(...args) }),
}))

vi.mock('@/lib/pocketbase/client', () => ({
  default: {
    collection: (nome: string) => ({
      getFullList: async () => {
        if (nome === 'empresas')
          return [
            {
              id: 'emp_mctau',
              razao_social: 'MCTau Comércio de Calçados Ltda. ME.',
              nome_fantasia: 'Havaianas Shopping Patio Pinda',
              cnpj: '39.780.915/0001-00',
            },
          ]
        if (nome === 'lojas') return [{ id: 'loja10', codigo: 'Loja 10', empresa_id: 'emp_mctau' }]
        return []
      },
      filter: () => '',
    }),
  },
}))

import { extrairHoleritesDoPdf } from './salariosHoleriteImport'
import {
  extrairReciboDeLinhas,
  extrairReciboDeItens,
} from '@/services/holeritesPdfParserPosicional'

// Celula simplificada: str + transform [a,b,c,d,x,y]
const c = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] })

// Página sintética NO LAYOUT REAL: nome vem na linha ANTES do rótulo
// 'Nome do Funcionário', código na linha acima do nome, cabeçalho de colunas
// 'Código Descrição Referência Vencimentos Descontos', e a dupla via carbonada
// repete o recibo na página seguinte.
const itensPaginaHolerite = (nome: string, código: string, via = 1) => {
  const l = (células: ReturnType<typeof c>[], y: number) => células.map((cl) => ({ ...cl, y }))
  return [
    ...l([c('MCTAU COMERCIO DE CALCADOS LTDA ME', 40, 0)], 780),
    ...l([c(`CNPJ: 39.780.915/0001-00`, 40, 0)], 765),
    ...l([c('RECIBO DE PAGAMENTO DE SALARIO', 40, 0)], 750),
    ...l([c('Folha Mensal', 40, 0), c('Novembro de 2026', 300, 0)], 735),
    ...l([c(código, 40, 0)], 720),
    ...l([c('Código', 40, 0)], 705),
    ...l([c(nome, 40, 0)], 690),
    ...l([c('Nome do Funcionário', 40, 0), c('CBO', 400, 0)], 675),
    ...l([c('Cargo', 40, 0), c('AUXILIAR DE LOGISTICA', 100, 0)], 660),
    ...l(
      [
        c('Código', 60, 0),
        c('Descrição', 200, 0),
        c('Referência', 320, 0),
        c('Vencimentos', 420, 0),
        c('Descontos', 540, 0),
      ],
      645,
    ),
    ...l([c('241', 60, 0), c('AUXILIO ALIMENTACAO', 200, 0), c('580,80', 420, 0)], 630),
    ...l([c('361', 60, 0), c('AUXILIO COMBUSTIVEL', 200, 0), c('400,00', 420, 0)], 615),
    ...l([c('294', 60, 0), c('VALE TRANSPORTE PAG', 200, 0), c('0,00', 420, 0)], 600),
    ...l([c('981', 60, 0), c('DESC.ADIANT.SALARIAL', 200, 0), c('791,20', 540, 0)], 585),
    ...l([c('992', 60, 0), c('TROCO DO MES', 200, 0), c('992,00', 420, 0)], 570),
    ...l([c('871', 60, 0), c('DESC. TROCO ADTO. SAL.', 200, 0), c('871,00', 540, 0)], 555),
    ...l([c('998', 60, 0), c('INSS', 200, 0), c('185,40', 540, 0)], 540),
    ...l([c('203', 60, 0), c('CONTRIBUICAO ASSISTENCIAL %', 200, 0), c('29,67', 540, 0)], 525),
    ...l([c('8781', 60, 0), c('DIAS NORMAIS', 200, 0), c('30', 320, 0)], 510),
    ...l([c('217', 60, 0), c('VALE TRANSPORTE 6%', 200, 0), c('6,00', 320, 0)], 495),
    ...l([c('Total Vencimentos', 60, 0), c('4.100,80', 420, 0)], 480),
    ...l([c('Total Descontos', 60, 0), c('1.676,27', 540, 0)], 465),
    ...l([c('Valor Líquido', 60, 0), c('2.654,00', 540, 0)], 450),
    ...(via === 2 ? l([c('2ª Via do Empregado', 40, 0)], 435) : []),
  ].map(({ str, transform, y }: any) => ({ str, transform: [1, 0, 0, 1, transform[4], y] }))
}

const itensPaginaComunicado = () =>
  ['Comunicado sobre Desconto de Empréstimo', 'Prezado(a) FULANO DE TAL'].map((s, i) => ({
    str: s,
    transform: [1, 0, 0, 1, 40, 300 - i * 20],
  }))

function pdfFalso(paginas: unknown[][]): any {
  return {
    numPages: paginas.length,
    getPage: async (i: number) => ({
      getTextContent: async () => ({ items: paginas[i - 1] }),
    }),
  }
}

describe('holeritesPdfParserPosicional - leitura por linhas e colunas', () => {
  it('lê rubricas pela COLUNA certa e ignora trocos/INSS/assistencial/dias', () => {
    const r = extrairReciboDeLinhas(
      [
        'MCTAU COMERCIO DE CALCADOS LTDA ME',
        'CNPJ: 39.780.915/0001-00',
        '162',
        'Código',
        'ABRAAO SILVA DE JESUS',
        'Nome do Funcionário CBO',
        'Cargo AUXILIAR DE LOGISTICA',
        'Código Descrição Referência Vencimentos Descontos',
        '241 AUXILIO ALIMENTACAO 580,80',
        '361 AUXILIO COMBUSTIVEL 400,00',
        '294 VALE TRANSPORTE PAG 0,00',
        '981 DESC.ADIANT.SALARIAL 791,20',
        '992 TROCO DO MES 992,00',
        '871 DESC. TROCO ADTO. SAL. 871,00',
        '998 INSS 185,40',
        '203 CONTRIBUICAO ASSISTENCIAL % 29,67',
        '8781 DIAS NORMAIS 30',
        '217 VALE TRANSPORTE 6% 6,00',
        'Valor Líquido 2.654,00',
      ],
      1,
    )
    expect(r?.meta.nomeFuncionario).toBe('ABRAAO SILVA DE JESUS')
    expect(r?.meta.codigoFuncionario).toBe('162')
    expect(r?.meta.cnpj).toBe('39780915000100')
    expect(r?.valores.alimentacao).toBe(580.8)
    expect(r?.valores.combustivel).toBe(400)
    expect(r?.valores.adiantamento).toBe(791.2)
    expect(r?.valores.salario_liquido).toBe(2654)
    expect(r?.valores.vale_transporte).toBeUndefined() // 294 veio 0,00; 217 é referência
  })

  it('nome não vira cargo (AUXILIAR DE LOGISTICA) nem MENSALISTA', () => {
    const r = extrairReciboDeLinhas(
      [
        '162',
        'Código',
        'AUXILIAR DE LOGISTICA',
        'MENSALISTA',
        'Nome do Funcionário CBO',
        'Código Descrição Referência Vencimentos Descontos',
        '241 AUXILIO ALIMENTACAO 580,80',
        'Valor Líquido 580,80',
      ],
      1,
    )
    // cargos descartados: nenhum nome reconhecido → recibo nulo (página ignorada)
    expect(r).toBeNull()
  })
})

describe('salariosHoleriteImport - importação via parser posicional', () => {
  beforeEach(() => getDocumentMock.mockReset())

  it('Abraão sai com alimentação 580,80 / combustível 400,00 / adiantamento 791,20 / líquido 2.654,00 e loja L10', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(pdfFalso([itensPaginaHolerite('ABRAAO SILVA DE JESUS', '162')])),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    const r = (await extrairHoleritesDoPdf(arquivo)) as any
    expect(r.holerites.length).toBe(1)
    const h = r.holerites[0]
    expect(h.nome).toBe('ABRAAO SILVA DE JESUS')
    expect(h.valores.alimentacao).toBe(580.8)
    expect(h.valores.combustivel).toBe(400)
    expect(h.valores.adiantamento).toBe(791.2)
    expect(h.valores.salario_liquido).toBe(2654)
    // CNPJ 39.780.915 → empresas → lojas.empresa_id → Loja 10 (L10)
    expect(h.registroLojaCodigo).toBe('Loja 10')
  })

  it('dupla via carbonada: dedup por código+nome+competência, sem linha repetida', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(
        pdfFalso([
          itensPaginaHolerite('ABRAAO SILVA DE JESUS', '162', 1),
          itensPaginaHolerite('ABRAAO SILVA DE JESUS', '162', 2),
        ]),
      ),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    const r = (await extrairHoleritesDoPdf(arquivo)) as any
    expect(r.holerites.length).toBe(1)
    expect(r.paginasLidas).toBe(2)
  })

  it('página sem recibo (comunicado) é ignorada silenciosamente', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(pdfFalso([itensPaginaComunicado()])),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    const r = (await extrairHoleritesDoPdf(arquivo)) as any
    expect(r.length === 0 || (r.holerites && r.holerites.length === 0)).toBe(true)
  })

  it('itens SEM transform caem no caminho antigo por texto (fallback)', async () => {
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(
        pdfFalso([
          [
            { str: 'MCTAU COMERCIO DE CALCADOS LTDA ME' },
            { str: 'CNPJ: 39.780.915/0001-00' },
            { str: '162' },
            { str: 'Código' },
            { str: 'ABRAAO SILVA DE JESUS' },
            { str: 'Nome do Funcionário CBO' },
            { str: '580,80AUXILIO ALIMENTACAO241' },
            { str: 'Valor Líquido' },
            { str: '2.654,00' },
          ],
        ]),
      ),
    })
    const arquivo = new File(['x'], 'holerites.pdf')
    const r = (await extrairHoleritesDoPdf(arquivo)) as any
    const h = (r.holerites || r)[0]
    expect(h.nome).toBe('ABRAAO SILVA DE JESUS')
    expect(h.valores.alimentacao).toBe(580.8)
    expect(h.registroLojaCodigo).toBe('Loja 10')
  })
})
