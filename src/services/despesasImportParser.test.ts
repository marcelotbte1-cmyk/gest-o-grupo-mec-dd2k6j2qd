import { describe, it, expect, vi } from 'vitest'
import * as XLSX from 'xlsx'
import pb from '@/lib/pocketbase/client'
import {
  parseDespesasEBoletosWorkbook,
  extrairCodigoLojaDoNomeAba,
  identificarTipoAba,
  isAbaSalarios,
  isAbaCarolLucas,
  isAbaIgnoradaApoio,
  parseCompetenciaHeader,
  parseNumeroSeguro,
  parseDataPlanilha,
  inferirClassificacao,
  extrairInfoParcela,
  normalizarNomeFornecedor,
  gerarChaveDeduplicacao,
  executarComRetryPB,
  salvarLoteDespesasEBoletos,
} from './despesasImportParser'
import type { ResultadoParseDespesasEBoletos } from './despesasImportParser'
import type { Loja } from '@/types'

const lojasMock: Loja[] = [
  {
    id: 'loja_1',
    codigo: 'Loja 01',
    nome: 'Cacau Show Taubaté Shopping',
    apelidos: ['L1', 'L01'],
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Shopping',
    empresa_id: 'emp1',
    cidade: 'Taubaté',
    gerente: 'Cesar',
    responsavel_fechamento: 'Cesar',
    qtd_caixas: 3,
    percentual_gis: 0.7,
    modulo_fornecedor: false,
    modulo_telemetria: true,
    created: '2026-01-01',
    updated: '2026-01-01',
  },
  {
    id: 'loja_2',
    codigo: 'Loja 02',
    nome: 'Cacau Show Centro I',
    apelidos: ['L2', 'L02'],
    segmento: 'Franquia Cacau Show',
    local_tipo: 'Loja de Rua',
    empresa_id: 'emp1',
    cidade: 'Taubaté',
    gerente: 'Vinicius',
    responsavel_fechamento: 'Vinicius',
    qtd_caixas: 3,
    percentual_gis: 0,
    modulo_fornecedor: false,
    modulo_telemetria: true,
    created: '2026-01-01',
    updated: '2026-01-01',
  },
  {
    id: 'loja_11',
    codigo: 'Loja 11',
    nome: 'Pingo Doce Taubaté Centro',
    apelidos: ['L11'],
    segmento: 'Doceria e Cafeteria',
    local_tipo: 'Loja de Rua',
    empresa_id: 'emp2',
    cidade: 'Taubaté',
    gerente: 'Flavia',
    responsavel_fechamento: 'Flavia',
    qtd_caixas: 1,
    percentual_gis: 0,
    modulo_fornecedor: true,
    modulo_telemetria: false,
    created: '2026-01-01',
    updated: '2026-01-01',
  },
]

/**
 * Suíte de testes unitários do importador de despesas e boletos (despesasImportParser)
 * Cobre as 4 correções da v0.0.214:
 * 1. Coluna D exclusiva com trava anti-serial 40000–60000 e sem fallback indevido para coluna C.
 * 2. Limpeza estrutural e idempotência por campo origem_importacao + varredura de "Importado de ..." e "Boleto ...".
 * 3. Auto-cadastro de grupos a partir de linhas azuis, eliminando lançamentos anônimos (grupo_id resolvido).
 * 4. Tratamento do caso L6 e L3 Impostos/Simples com subtotal somatório em linha azul sem perder o item Simples.
 */
describe('despesasImportParser - Utilitários de parsing', () => {
  it('identifica abas e extrai código da loja Lx', () => {
    expect(extrairCodigoLojaDoNomeAba('DESPESAS - L1')).toBe('L1')
    expect(extrairCodigoLojaDoNomeAba('DESPESAS L11')).toBe('L11')
    expect(extrairCodigoLojaDoNomeAba('DESPESAS- L11')).toBe('L11')
    expect(extrairCodigoLojaDoNomeAba('BOLETOS - L8')).toBe('L8')
    expect(extrairCodigoLojaDoNomeAba('BOLETOS L2')).toBe('L2')
    expect(extrairCodigoLojaDoNomeAba('INSTRUÇÕES')).toBe(null)

    expect(identificarTipoAba('DESPESAS - L1')).toBe('DESPESAS')
    expect(identificarTipoAba('BOLETOS - L11')).toBe('BOLETOS')
    expect(identificarTipoAba('RESUMO')).toBe(null)
  })

  it('normaliza competência nos cabeçalhos', () => {
    expect(parseCompetenciaHeader('2026-01-01')).toBe('2026-01')
    expect(parseCompetenciaHeader('01/2026')).toBe('2026-01')
    expect(parseCompetenciaHeader('fev/26')).toBe('2026-02')
    expect(parseCompetenciaHeader('janeiro 2026')).toBe('2026-01')
    expect(parseCompetenciaHeader('2025-12-01')).toBe('2025-12')
  })

  it('converte valores numéricos e descarta erros de fórmula', () => {
    expect(parseNumeroSeguro('R$ 1.500,50')).toBe(1500.5)
    expect(parseNumeroSeguro(250.75)).toBe(250.75)
    expect(parseNumeroSeguro('#REF!')).toBe(0)
    expect(parseNumeroSeguro('#VALUE!')).toBe(0)
    expect(parseNumeroSeguro('')).toBe(0)
  })

  it('normaliza datas de planilha', () => {
    expect(parseDataPlanilha('15/01/2026')).toBe('2026-01-15')
    expect(parseDataPlanilha('2026-02-28')).toBe('2026-02-28')
    expect(parseDataPlanilha(new Date(2026, 0, 10))).toBe('2026-01-10')
  })

  it('extrai parcelas de boletos', () => {
    expect(extrairInfoParcela('1/3')).toEqual({ numero: 1, total: 3, identificador: '1/3' })
    expect(extrairInfoParcela('Parcela 2 de 5')).toEqual({
      numero: 2,
      total: 5,
      identificador: '2/5',
    })
    expect(extrairInfoParcela('Boleto à vista')).toBe(null)
  })

  it('normaliza nome de fornecedor e classifica CMV × Despesa', () => {
    expect(normalizarNomeFornecedor('  cacau show ind. com.  ')).toBe('Cacau Show IND. COM.')
    expect(normalizarNomeFornecedor('água & esgoto s/a')).toBe('Água & Esgoto S/A')

    expect(inferirClassificacao('Compra de mercadoria para revenda', 'BOLETOS')).toBe('CMV')
    expect(inferirClassificacao('Energia elétrica - Enel', 'DESPESAS')).toBe('Despesa')
    expect(inferirClassificacao('Aluguel fixo da loja', 'DESPESAS')).toBe('Despesa')
  })

  it('gera chave idempotente consistente', () => {
    const k1 = gerarChaveDeduplicacao({
      lojaId: 'loja_1',
      identificadorItem: 'ENERGIA ELETRICA',
      data: '2026-01-01',
      parcela: '1/1',
      valor: 1500.5,
    })
    const k2 = gerarChaveDeduplicacao({
      lojaId: 'loja_1',
      identificadorItem: 'energia eletrica',
      data: '2026-01-01',
      parcela: '1/1',
      valor: 1500.5,
    })
    expect(k1).toBe(k2)
  })
})

describe('despesasImportParser - Parse do Workbook', () => {
  it('faz parse de aba matricial DESPESAS considerando apenas competências >= 2026', () => {
    const wb = XLSX.utils.book_new()

    // Aba DESPESAS - L1
    // Linha 0: Título
    // Linha 1: Cabeçalhos com competências 2024-01-01, 2025-01-01, 2026-01-01, 2026-02-01
    const dadosDespesas = [
      ['GRUPO', 'DESPESAS', '2024-01-01', '2025-12-01', '2026-01-01', '2026-02-01'],
      ['Custo de ocupação', 'Aluguel fixo Loja', 1000, 1100, 1200, 1250],
      ['Utilidades', 'Energia elétrica', 300, 350, 400, 0], // zero deve ser descartado
      ['Utilidades', 'Água', 50, 60, '#REF!', 75], // #REF! deve ser descartado
    ]

    const ws = XLSX.utils.aoa_to_sheet(dadosDespesas)
    XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L1')

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.resumosAbas).toHaveLength(1)
    expect(resultado.resumosAbas[0].nome).toBe('DESPESAS - L1')
    expect(resultado.resumosAbas[0].lojaCodigo).toBe('L1')

    // Lançamentos válidos:
    // Aluguel fixo: 2026-01 (1200) e 2026-02 (1250) -> 2
    // Energia: 2026-01 (400) -> 1
    // Água: 2026-02 (75) -> 1
    // Total = 4 lançamentos válidos (anos 2024 e 2025 ignorados)
    expect(resultado.lancamentosValidos).toHaveLength(4)

    const anosPresentes = resultado.lancamentosValidos.map((l) => l.ano)
    expect(anosPresentes.every((a) => a >= 2026)).toBe(true)
  })

  it('lê aba de BOLETOS no layout MATRICIAL (Fornecedor na Coluna A × Meses nas colunas seguintes)', () => {
    const wb = XLSX.utils.book_new()

    // Layout Matricial Real das abas "BOLETOS - Lx"
    // Coluna A: Fornecedor
    // Colunas seguintes: Meses (jan/2026, fev/2026, etc.)
    const dadosBoletosMatricial = [
      ['BOLETOS', 'jan/26', 'fev/26', 'mar/26', 'Total'],
      ['Cacau Show Matriz', '3.500,00', '4.200,50', '0,00', '7.700,50'],
      ['Nobelpack Embalagens', '', '800,00', '#REF!', '800,00'],
      ['Fornecedor Zerado', '0,00', '', '0', '0,00'],
      ['TOTAL GERAL', '3.500,00', '5.000,50', '0,00', '8.500,50'],
    ]

    const ws = XLSX.utils.aoa_to_sheet(dadosBoletosMatricial)
    XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L2')

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.resumosAbas).toHaveLength(1)
    expect(resultado.resumosAbas[0].lojaCodigo).toBe('L2')

    // Deve gerar 3 lançamentos válidos:
    // Cacau Show Matriz jan/26 (3500)
    // Cacau Show Matriz fev/26 (4200.5)
    // Nobelpack Embalagens fev/26 (800)
    // Ignorou: mar/26 (0 e #REF!), Fornecedor Zerado, e TOTAL GERAL
    expect(resultado.lancamentosValidos).toHaveLength(3)

    const l1 = resultado.lancamentosValidos.find(
      (it) => it.fornecedorNomePadronizado === 'Cacau Show Matriz' && it.competencia === '2026-01',
    )
    expect(l1).toBeDefined()
    expect(l1?.valor).toBe(3500)
    expect(l1?.statusParcela).toBe('Paga')
    expect(l1?.dataPagamento).toBe('2026-01-01')
    expect(l1?.dataVencimento).toBe('2026-01-01')

    const l2 = resultado.lancamentosValidos.find(
      (it) => it.fornecedorNomePadronizado === 'Cacau Show Matriz' && it.competencia === '2026-02',
    )
    expect(l2).toBeDefined()
    expect(l2?.valor).toBe(4200.5)
    expect(l2?.statusParcela).toBe('Paga')
    expect(l2?.dataPagamento).toBe('2026-02-01')

    const l3 = resultado.lancamentosValidos.find(
      (it) =>
        it.fornecedorNomePadronizado === 'Nobelpack Embalagens' && it.competencia === '2026-02',
    )
    expect(l3).toBeDefined()
    expect(l3?.valor).toBe(800)
    expect(l3?.statusParcela).toBe('Paga')
    expect(l3?.dataPagamento).toBe('2026-02-01')

    expect(resultado.fornecedoresDetectados).toContain('Cacau Show Matriz')
    expect(resultado.fornecedoresDetectados).toContain('Nobelpack Embalagens')
  })

  it('faz parse de aba linear BOLETOS com fornecedor, vencimento, pagamento e parcelas como fallback', () => {
    const wb = XLSX.utils.book_new()

    const dadosBoletos = [
      ['FORNECEDOR / BENEFICIÁRIO', 'VALOR', 'VENCIMENTO', 'DATA PAGTO', 'PARCELA', 'HISTÓRICO'],
      [
        'CACAU SHOW MATRIZ',
        '3.500,00',
        '15/01/2026',
        '15/01/2026',
        '1/3',
        'Chocolates linha Páscoa',
      ],
      ['NOBELPACK EMBALAGENS', '800,00', '20/02/2026', '', '1/1', 'Sacolas personalizadas'],
      ['FORNECEDOR HISTORICO 2024', '500,00', '10/05/2024', '10/05/2024', '', 'Ignorar histórico'],
    ]

    const ws = XLSX.utils.aoa_to_sheet(dadosBoletos)
    XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L2')

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock)

    expect(resultado.sucesso).toBe(true)
    expect(resultado.resumosAbas).toHaveLength(1)
    expect(resultado.resumosAbas[0].lojaCodigo).toBe('L2')

    // Deve ignorar o fornecedor de 2024
    expect(resultado.lancamentosValidos).toHaveLength(2)

    // Primeiro boleto: Pago em 15/01/2026, 1/3
    const b1 = resultado.lancamentosValidos[0]
    expect(b1.fornecedorNomePadronizado).toBe('Cacau Show Matriz')
    expect(b1.valor).toBe(3500)
    expect(b1.statusParcela).toBe('Paga')
    expect(b1.dataPagamento).toBe('2026-01-15')
    expect(b1.identificadorParcela).toBe('1/3')

    // Segundo boleto: sem data de pagamento no arquivo, usa vencimento como data da baixa e entra como Pago
    const b2 = resultado.lancamentosValidos[1]
    expect(b2.fornecedorNomePadronizado).toBe('Nobelpack Embalagens')
    expect(b2.valor).toBe(800)
    expect(b2.statusParcela).toBe('Paga')
    expect(b2.dataPagamento).toBe('2026-02-20')

    expect(resultado.fornecedoresDetectados).toContain('Cacau Show Matriz')
    expect(resultado.fornecedoresDetectados).toContain('Nobelpack Embalagens')
  })

  it('(1) ignora abas de salários ("SALARIOS", "SALÁRIOS") e lista como "aba ignorada"', () => {
    const wb = XLSX.utils.book_new()

    // Aba de Salários com variações
    const dadosSalarios = [
      ['NOME', 'CARGO', 'SALÁRIO LÍQUIDO', 'DATA PAGTO'],
      ['João Silva', 'Vendedor', '2.500,00', '05/01/2026'],
    ]
    const ws1 = XLSX.utils.aoa_to_sheet(dadosSalarios)
    XLSX.utils.book_append_sheet(wb, ws1, 'SALÁRIOS - L1')

    const ws2 = XLSX.utils.aoa_to_sheet(dadosSalarios)
    XLSX.utils.book_append_sheet(wb, ws2, 'SALARIOS 2026')

    // Aba legítima de boletos
    const dadosBoletos = [
      ['FORNECEDOR', 'VALOR', 'VENCIMENTO'],
      ['FORNECEDOR TESTE', '300,00', '10/01/2026'],
    ]
    const ws3 = XLSX.utils.aoa_to_sheet(dadosBoletos)
    XLSX.utils.book_append_sheet(wb, ws3, 'BOLETOS - L1')

    expect(isAbaSalarios('SALÁRIOS - L1')).toBe(true)
    expect(isAbaSalarios('salarios')).toBe(true)
    expect(isAbaSalarios('BOLETOS - L1')).toBe(false)
    expect(isAbaSalarios('DESPESAS - L1')).toBe(false)

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock)
    expect(resultado.sucesso).toBe(true)
    expect(resultado.resumosAbas).toHaveLength(3)

    const abasIgnoradas = resultado.resumosAbas.filter((r) => r.status === 'aba_ignorada')
    expect(abasIgnoradas).toHaveLength(2)
    expect(abasIgnoradas[0].nome).toBe('SALÁRIOS - L1')
    expect(abasIgnoradas[0].tipo).toBe('IGNORADA')
    expect(abasIgnoradas[1].nome).toBe('SALARIOS 2026')

    // Somente o boleto da aba legítima foi extraído
    expect(resultado.lancamentosValidos).toHaveLength(1)
    expect(resultado.lancamentosValidos[0].fornecedorNomePadronizado).toBe('Fornecedor Teste')
    expect(resultado.lancamentosValidos[0].statusParcela).toBe('Paga')
  })

  it('ignora completamente abas SALARIOS e CAROLLUCAS por similaridade de nome e não gera lançamentos nem fornecedores', () => {
    const wb = XLSX.utils.book_new()

    // 1. Aba SALARIOS (variações: maiúscula, minúscula, com/sem acento, espaços)
    const dadosSalarios = [
      ['COLABORADOR', 'SALARIO', 'VALOR', 'DATA'],
      ['MARIA SILVA', '3500,00', '3500,00', '05/01/2026'],
    ]
    const wsSalarios = XLSX.utils.aoa_to_sheet(dadosSalarios)
    XLSX.utils.book_append_sheet(wb, wsSalarios, 'Salarios')

    // 2. Aba CAROLLUCAS (dois L, sem acento, variações de caixa e espaçamento)
    const dadosCarolLucas = [
      ['ITEM', 'VALOR', 'OBS', 'VENCIMENTO'],
      ['DESPESA APOIO CAROL', '1200,00', 'Rateio apoio', '10/01/2026'],
      ['CAROLLUCAS MATRIZ', '500,00', 'Boleto apoio', '15/01/2026'],
    ]
    const wsCarol1 = XLSX.utils.aoa_to_sheet(dadosCarolLucas)
    XLSX.utils.book_append_sheet(wb, wsCarol1, 'CAROLLUCAS')

    const wsCarol2 = XLSX.utils.aoa_to_sheet(dadosCarolLucas)
    XLSX.utils.book_append_sheet(wb, wsCarol2, 'Carol Lucas')

    const wsCarol3 = XLSX.utils.aoa_to_sheet(dadosCarolLucas)
    XLSX.utils.book_append_sheet(wb, wsCarol3, '  carollucas  ')

    // 3. Aba legítima BOLETOS - L1
    const dadosBoletos = [
      ['FORNECEDOR', 'VALOR', 'VENCIMENTO'],
      ['FORNECEDOR LEGITIMO', '450,00', '20/01/2026'],
    ]
    const wsBoletos = XLSX.utils.aoa_to_sheet(dadosBoletos)
    XLSX.utils.book_append_sheet(wb, wsBoletos, 'BOLETOS - L1')

    // Verificação das funções utilitárias
    expect(isAbaCarolLucas('CAROLLUCAS')).toBe(true)
    expect(isAbaCarolLucas('Carollucas')).toBe(true)
    expect(isAbaCarolLucas('Carol Lucas')).toBe(true)
    expect(isAbaCarolLucas('  carol lucas  ')).toBe(true)
    expect(isAbaCarolLucas('CAROLUCAS')).toBe(true)
    expect(isAbaCarolLucas('BOLETOS - L1')).toBe(false)
    expect(isAbaCarolLucas('DESPESAS - L1')).toBe(false)

    expect(isAbaIgnoradaApoio('Salarios').ignorada).toBe(true)
    expect(isAbaIgnoradaApoio('CAROLLUCAS').ignorada).toBe(true)
    expect(isAbaIgnoradaApoio('Carollucas').ignorada).toBe(true)
    expect(isAbaIgnoradaApoio('BOLETOS - L1').ignorada).toBe(false)

    expect(identificarTipoAba('CAROLLUCAS')).toBe(null)
    expect(identificarTipoAba('Salarios')).toBe(null)
    expect(identificarTipoAba('BOLETOS - L1')).toBe('BOLETOS')

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock)
    expect(resultado.sucesso).toBe(true)

    // Todas as 4 abas de apoio foram marcadas como aba_ignorada
    const abasIgnoradas = resultado.resumosAbas.filter((r) => r.status === 'aba_ignorada')
    expect(abasIgnoradas).toHaveLength(4)
    expect(abasIgnoradas.map((a) => a.nome)).toEqual([
      'Salarios',
      'CAROLLUCAS',
      'Carol Lucas',
      '  carollucas  ',
    ])

    // Nenhum lançamento de SALARIOS ou CAROLLUCAS foi gerado
    expect(resultado.lancamentosValidos).toHaveLength(1)
    expect(resultado.lancamentosValidos[0].fornecedorNomePadronizado).toBe('Fornecedor Legitimo')

    // Nenhum fornecedor de SALARIOS ou CAROLLUCAS foi detectado
    expect(resultado.fornecedoresDetectados).not.toContain('CAROLLUCAS')
    expect(resultado.fornecedoresDetectados).not.toContain('CAROLLUCAS MATRIZ')
    expect(resultado.fornecedoresDetectados).not.toContain('MARIA SILVA')
    expect(resultado.fornecedoresDetectados).toEqual(['Fornecedor Legitimo'])
  })

  it('(2) despesas passadas/atuais são importadas como PAGO e boletos futuros ficam Pendente (a pagar)', () => {
    const wb = XLSX.utils.book_new()

    // Aba Matricial de Despesas
    const dadosDesp = [
      ['GRUPO', 'DESCRICAO', 'FORNECEDOR', '01/01/2026'],
      ['Operacional', 'Material de limpeza', '', '250,00'],
    ]
    const ws = XLSX.utils.aoa_to_sheet(dadosDesp)
    XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L1')

    // Competência fixada em 2026-03 para teste
    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock, [], [], [], '2026-03')
    expect(resultado.lancamentosValidos).toHaveLength(1)
    const desp = resultado.lancamentosValidos[0]
    expect(desp.statusParcela).toBe('Paga')
    expect(desp.dataPagamento).toBe('2026-01-01')
  })

  it('boletos futuros ficam com status Pendente, dataPagamento undefined e observação "a pagar"', () => {
    const wb = XLSX.utils.book_new()
    const dadosBoletos = [
      ['FORNECEDOR', 'CLASSIFICACAO', 'MES', 'VALOR'],
      ['CACAU SHOW MATRIZ', 'CMV', '2026-04', '5000,00'], // mês corrente = 2026-04 -> Paga
      ['CACAU SHOW MATRIZ', 'CMV', '2026-10', '7500,00'], // futuro -> Pendente
      ['EMBALAGENS ABC', 'CMV', '2026-12', '1200,00'], // futuro -> Pendente
    ]
    const ws = XLSX.utils.aoa_to_sheet(dadosBoletos)
    XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L3')

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock, [], [], [], '2026-04')
    expect(resultado.sucesso).toBe(true)
    expect(resultado.lancamentosValidos).toHaveLength(3)

    const [b1, b2, b3] = resultado.lancamentosValidos

    // Mês corrente (2026-04 <= 2026-04) -> Paga
    expect(b1.competencia).toBe('2026-04')
    expect(b1.statusParcela).toBe('Paga')
    expect(b1.dataPagamento).toBe('2026-04-01')
    expect(b1.dataVencimento).toBe('2026-04-01')

    // Futuro 1 (2026-10 > 2026-04) -> Pendente
    expect(b2.competencia).toBe('2026-10')
    expect(b2.statusParcela).toBe('Pendente')
    expect(b2.dataPagamento).toBeUndefined()
    expect(b2.dataVencimento).toBe('2026-10-01')
    expect(b2.observacao).toBe(
      'Boleto Cacau Show Matriz (BOLETOS - L3 - a pagar vencimento 2026-10-01)',
    )

    // Futuro 2 (2026-12 > 2026-04) -> Pendente
    expect(b3.competencia).toBe('2026-12')
    expect(b3.statusParcela).toBe('Pendente')
    expect(b3.dataPagamento).toBeUndefined()
    expect(b3.dataVencimento).toBe('2026-12-01')
    expect(b3.observacao).toBe(
      'Boleto Embalagens Abc (BOLETOS - L3 - a pagar vencimento 2026-12-01)',
    )
  })

  it('detecta duplicatas no mesmo arquivo', () => {
    const wb = XLSX.utils.book_new()

    const dadosBoletos = [
      ['FORNECEDOR', 'VALOR', 'VENCIMENTO', 'PAGAMENTO'],
      ['FORNECEDOR X', '100,00', '10/01/2026', ''],
      ['FORNECEDOR X', '100,00', '10/01/2026', ''], // duplicado idêntico
    ]

    const ws = XLSX.utils.aoa_to_sheet(dadosBoletos)
    XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L1')

    const resultado = parseDespesasEBoletosWorkbook(wb, lojasMock)
    expect(resultado.lancamentosValidos).toHaveLength(1)
    expect(resultado.lancamentosDuplicados).toHaveLength(1)
    expect(resultado.totalDuplicado).toBe(1)
  })

  describe('salvarLoteDespesasEBoletos - Reconciliação de boletos futuros e varredura', () => {
    it('reconciliação atualiza boleto futuro já gravado como Pago de volta para Pendente sem data_pagamento', async () => {
      // Mock da coleção do PocketBase para salvarLoteDespesasEBoletos
      const updatesParcela: any[] = []
      const createsParcela: any[] = []
      const deletesParcela: any[] = []

      // Parcela existente no banco que havia sido salva incorretamente como Paga em out/2026
      const parcelaExistenteNoBanco = {
        id: 'parc_futura_1',
        loja_id: 'loja_1',
        lancamento_id: 'lanc_1',
        fornecedor_nome: 'CACAU SHOW MATRIZ',
        descricao: 'CACAU SHOW MATRIZ',
        valor: 4500,
        data_vencimento: '2026-10-01',
        data_pagamento: '2026-10-01',
        status: 'Paga' as const,
        tipo: 'fornecedor' as const,
        classificacao: 'CMV' as const,
        observacao: 'Boleto CACAU SHOW MATRIZ (BOLETOS - L1 - competência 2026-10)',
        created: '2026-03-01',
        updated: '2026-03-01',
      }

      const lancamentoExistenteNoBanco = {
        id: 'lanc_1',
        loja_id: 'loja_1',
        fornecedor_nome: 'CACAU SHOW MATRIZ',
        valor: 4500,
        competencia: '2026-10',
        ano: 2026,
        mes: 10,
        data: '2026-10-01',
        tipo: 'fornecedor' as const,
        classificacao: 'CMV' as const,
        created: '2026-03-01',
        updated: '2026-03-01',
      }

      // Configura mock no PocketBase global
      const pbModule = await import('@/lib/pocketbase/client')
      const pbClient = pbModule.default || (pbModule as any).pb
      const originalCollection = pbClient.collection.bind(pbClient)

      pbClient.collection = ((name: string) => {
        if (name === 'despesas_fornecedores') {
          return {
            getFullList: async () => [],
            create: async (data: any) => ({ id: 'forn_1', ...data }),
          } as any
        }
        if (name === 'despesas_lancamentos') {
          return {
            getFullList: async () => [lancamentoExistenteNoBanco],
            create: async (data: any) => ({ id: 'lanc_novo', ...data }),
            update: async (id: string, data: any) => ({ id, ...data }),
            delete: async (id: string) => {
              deletesParcela.push(id)
            },
          } as any
        }
        if (name === 'despesas_parcelas') {
          return {
            getFullList: async () => [parcelaExistenteNoBanco],
            create: async (data: any) => {
              createsParcela.push(data)
              return { id: 'parc_nova', ...data }
            },
            update: async (id: string, data: any) => {
              updatesParcela.push({ id, data })
              return { id, ...data }
            },
            delete: async (id: string) => {
              deletesParcela.push(id)
            },
          } as any
        }
        if (name === 'lojas') {
          return {
            getFullList: async () => lojasMock,
          } as any
        }
        return originalCollection(name)
      }) as any

      try {
        // Criar resultado parse simulando leitura de boleto de out/2026 como Pendente
        const { salvarLoteDespesasEBoletos } = await import('./despesasImportParser')
        const resultadoParseSimulado = {
          sucesso: true,
          resumosAbas: [],
          lancamentosValidos: [
            {
              tipoAba: 'BOLETOS' as const,
              abaNome: 'BOLETOS - L1',
              lojaCodigo: 'L1',
              lojaId: 'loja_1',
              lojaNome: 'Cacau Show Taubaté Shopping',
              data: '2026-10-01',
              competencia: '2026-10',
              ano: 2026,
              mes: 10,
              classificacao: 'CMV' as const,
              fornecedorNomeOriginal: 'CACAU SHOW MATRIZ',
              fornecedorNomePadronizado: 'CACAU SHOW MATRIZ',
              valor: 4500,
              observacao: 'Boleto CACAU SHOW MATRIZ (BOLETOS - L1 - a pagar vencimento 2026-10-01)',
              dataVencimento: '2026-10-01',
              dataPagamento: undefined,
              statusParcela: 'Pendente' as const,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup: 'dedup_futuro',
            },
          ],
          lancamentosDuplicados: [],
          erros: [],
          avisos: [],
          totalLido: 1,
          totalValido: 1,
          totalDuplicado: 0,
          totalValorValido: 4500,
          fornecedoresDetectados: ['CACAU SHOW MATRIZ'],
        }

        const resGrav = await salvarLoteDespesasEBoletos({
          resultadoParse: resultadoParseSimulado,
        })

        expect(resGrav.sucesso).toBe(true)
        expect(resGrav.parcelasAtualizadas).toBe(1)
        expect(resGrav.parcelasCriadas).toBe(0)
        expect(updatesParcela).toHaveLength(1)

        // Verifica que o patch colocou status Pendente, data_pagamento null, pago_por_id null
        const patchFeito = updatesParcela[0]
        expect(patchFeito.id).toBe('parc_futura_1')
        expect(patchFeito.data.status).toBe('Pendente')
        expect(patchFeito.data.data_pagamento).toBeNull()
        expect(patchFeito.data.pago_por_id).toBeNull()
        expect(patchFeito.data.pago_por_nome).toBeNull()
        expect(patchFeito.data.data_vencimento).toBe('2026-10-01')
      } finally {
        pbClient.collection = originalCollection
      }
    })

    it('reconciliação e deduplicação robusta por loja+descrição+competência+valor mesmo quando fornecedor anterior está vazio', async () => {
      const updatesParcela: any[] = []
      const createsParcela: any[] = []
      const deletesParcela: any[] = []

      // Parcela gravada anteriormente sem fornecedor_nome (vazio) mas com mesma loja, competência e valor
      const parcelaExistenteSemFornecedor = {
        id: 'parc_sem_forn',
        loja_id: 'loja_1',
        lancamento_id: 'lanc_antigo',
        fornecedor_nome: '', // Vazio
        fornecedor_id: '',
        descricao: '',
        valor: 1250,
        data_vencimento: '2026-01-01',
        data_pagamento: '2026-01-01',
        status: 'Paga' as const,
        tipo: 'despesa' as const,
        classificacao: 'Despesa' as const,
        observacao: 'Importado de DESPESAS - L1',
        created: '2026-01-01',
        updated: '2026-01-01',
      }

      const lancamentoExistente = {
        id: 'lanc_antigo',
        loja_id: 'loja_1',
        fornecedor_nome: '',
        valor: 1250,
        competencia: '2026-01',
        ano: 2026,
        mes: 1,
        data: '2026-01-01',
        tipo: 'despesa' as const,
        classificacao: 'Despesa' as const,
        created: '2026-01-01',
        updated: '2026-01-01',
      }

      const pbModule = await import('@/lib/pocketbase/client')
      const pbClient = pbModule.default || (pbModule as any).pb
      const originalCollection = pbClient.collection.bind(pbClient)

      pbClient.collection = ((name: string) => {
        if (name === 'despesas_fornecedores') {
          return {
            getFullList: async () => [],
            create: async (data: any) => ({ id: 'forn_1', ...data }),
          } as any
        }
        if (name === 'despesas_lancamentos') {
          return {
            getFullList: async () => [lancamentoExistente],
            create: async (data: any) => ({ id: 'lanc_novo', ...data }),
            update: async (id: string, data: any) => ({ id, ...data }),
            delete: async (id: string) => {
              deletesParcela.push(id)
            },
          } as any
        }
        if (name === 'despesas_parcelas') {
          return {
            getFullList: async () => [parcelaExistenteSemFornecedor],
            create: async (data: any) => {
              createsParcela.push(data)
              return { id: 'parc_nova', ...data }
            },
            update: async (id: string, data: any) => {
              updatesParcela.push({ id, data })
              return { id, ...data }
            },
            delete: async (id: string) => {
              deletesParcela.push(id)
            },
          } as any
        }
        if (name === 'lojas') {
          return {
            getFullList: async () => lojasMock,
          } as any
        }
        return originalCollection(name)
      }) as any

      try {
        const { salvarLoteDespesasEBoletos } = await import('./despesasImportParser')
        const resultadoParseSimulado = {
          sucesso: true,
          resumosAbas: [],
          lancamentosValidos: [
            {
              tipoAba: 'DESPESAS' as const,
              abaNome: 'DESPESAS - L1',
              lojaCodigo: 'L1',
              lojaId: 'loja_1',
              lojaNome: 'Cacau Show Taubaté Shopping',
              data: '2026-01-01',
              competencia: '2026-01',
              ano: 2026,
              mes: 1,
              classificacao: 'Despesa' as const,
              descricaoNome: 'Aluguel Fixo Loja',
              fornecedorNomeOriginal: 'Aluguel Fixo Loja',
              fornecedorNomePadronizado: 'ALUGUEL FIXO LOJA',
              valor: 1250,
              observacao: 'Importado de DESPESAS - L1 (competência 2026-01)',
              dataVencimento: '2026-01-01',
              dataPagamento: '2026-01-01',
              statusParcela: 'Paga' as const,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup: 'dedup_aluguel_1',
            },
          ],
          lancamentosDuplicados: [],
          erros: [],
          avisos: [],
          totalLido: 1,
          totalValido: 1,
          totalDuplicado: 0,
          totalValorValido: 1250,
          fornecedoresDetectados: ['ALUGUEL FIXO LOJA'],
        }

        const resGrav = await salvarLoteDespesasEBoletos({
          resultadoParse: resultadoParseSimulado,
        })

        expect(resGrav.sucesso).toBe(true)
        // Não cria nova parcela duplicada: atualizou in-place a parcela que tinha fornecedor vazio!
        expect(resGrav.parcelasCriadas).toBe(0)
        expect(resGrav.parcelasAtualizadas).toBe(1)
        expect(updatesParcela).toHaveLength(1)
        expect(updatesParcela[0].id).toBe('parc_sem_forn')
        expect(updatesParcela[0].data.descricao).toBe('Aluguel Fixo Loja')
        expect(updatesParcela[0].data.fornecedor_nome).toBe('ALUGUEL FIXO LOJA')
      } finally {
        pbClient.collection = originalCollection
      }
    })

    it('remoção de duplicados e órfãos na reimportação: registros anteriores que não existem mais na planilha são expurgados', async () => {
      const updatesParcela: any[] = []
      const createsParcela: any[] = []
      const deletesParcela: string[] = []
      const deletesLancamento: string[] = []

      // Banco possui 2 parcelas para a loja 1:
      // - Parcela A: R$ 3.000 (continua existindo na nova importação)
      // - Parcela B: R$ 9.999 (órfão / duplicata criada anteriormente que não existe mais no arquivo)
      const parcelaA = {
        id: 'parc_legitima_A',
        loja_id: 'loja_1',
        lancamento_id: 'lanc_A',
        fornecedor_nome: 'ENERGIA ELETRICA',
        descricao: 'ENERGIA ELETRICA',
        valor: 3000,
        data_vencimento: '2026-01-01',
        data_pagamento: '2026-01-01',
        status: 'Paga' as const,
        tipo: 'despesa' as const,
        classificacao: 'Despesa' as const,
        observacao: 'Importado de DESPESAS - L1',
        created: '2026-01-01',
        updated: '2026-01-01',
      }

      const parcelaBOrfa = {
        id: 'parc_orfa_B',
        loja_id: 'loja_1',
        lancamento_id: 'lanc_B',
        fornecedor_nome: 'DUPLICATA REMANESCENTE',
        descricao: 'DUPLICATA REMANESCENTE',
        valor: 9999,
        data_vencimento: '2026-01-01',
        data_pagamento: '2026-01-01',
        status: 'Paga' as const,
        tipo: 'despesa' as const,
        classificacao: 'Despesa' as const,
        observacao: 'Importado de DESPESAS - L1',
        created: '2026-01-01',
        updated: '2026-01-01',
      }

      const pbModule = await import('@/lib/pocketbase/client')
      const pbClient = pbModule.default || (pbModule as any).pb
      const originalCollection = pbClient.collection.bind(pbClient)

      pbClient.collection = ((name: string) => {
        if (name === 'despesas_fornecedores') {
          return {
            getFullList: async () => [],
            create: async (data: any) => ({ id: 'forn_1', ...data }),
          } as any
        }
        if (name === 'despesas_lancamentos') {
          return {
            getFullList: async () => [
              { id: 'lanc_A', loja_id: 'loja_1', valor: 3000 },
              { id: 'lanc_B', loja_id: 'loja_1', valor: 9999 },
            ],
            create: async (data: any) => ({ id: 'lanc_novo', ...data }),
            update: async (id: string, data: any) => ({ id, ...data }),
            delete: async (id: string) => {
              deletesLancamento.push(id)
            },
          } as any
        }
        if (name === 'despesas_parcelas') {
          return {
            getFullList: async () => [parcelaA, parcelaBOrfa],
            create: async (data: any) => {
              createsParcela.push(data)
              return { id: 'parc_nova', ...data }
            },
            update: async (id: string, data: any) => {
              updatesParcela.push({ id, data })
              return { id, ...data }
            },
            delete: async (id: string) => {
              deletesParcela.push(id)
            },
          } as any
        }
        if (name === 'lojas') {
          return {
            getFullList: async () => lojasMock,
          } as any
        }
        return originalCollection(name)
      }) as any

      try {
        const { salvarLoteDespesasEBoletos } = await import('./despesasImportParser')
        // Arquivo traz apenas a Parcela A
        const resultadoParseSimulado = {
          sucesso: true,
          resumosAbas: [],
          lancamentosValidos: [
            {
              tipoAba: 'DESPESAS' as const,
              abaNome: 'DESPESAS - L1',
              lojaCodigo: 'L1',
              lojaId: 'loja_1',
              lojaNome: 'Cacau Show Taubaté Shopping',
              data: '2026-01-01',
              competencia: '2026-01',
              ano: 2026,
              mes: 1,
              classificacao: 'Despesa' as const,
              descricaoNome: 'ENERGIA ELETRICA',
              fornecedorNomeOriginal: 'ENERGIA ELETRICA',
              fornecedorNomePadronizado: 'ENERGIA ELETRICA',
              valor: 3000,
              observacao: 'Importado de DESPESAS - L1',
              dataVencimento: '2026-01-01',
              dataPagamento: '2026-01-01',
              statusParcela: 'Paga' as const,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup: 'dedup_energia_1',
            },
          ],
          lancamentosDuplicados: [],
          erros: [],
          avisos: [],
          totalLido: 1,
          totalValido: 1,
          totalDuplicado: 0,
          totalValorValido: 3000,
          fornecedoresDetectados: ['ENERGIA ELETRICA'],
        }

        const resGrav = await salvarLoteDespesasEBoletos({
          resultadoParse: resultadoParseSimulado,
        })

        expect(resGrav.sucesso).toBe(true)
        // Parcela A mantida
        expect(resGrav.duplicadosIgnorados).toBe(1)
        expect(resGrav.parcelasCriadas).toBe(0)

        // Parcela B órfã deve ser removida
        expect(resGrav.orfãosRemovidos).toBeGreaterThanOrEqual(1)
        expect(deletesParcela).toContain('parc_orfa_B')
      } finally {
        pbClient.collection = originalCollection
      }
    })
  })

  describe('Validações dos layouts específicos de Despesas e Boletos (Itens A, B, C, D e E)', () => {
    it('L01 despesas lê grupo da coluna B e não inclui totais', () => {
      const rows = [
        ['COD.', 'GRUPO DE DESPESAS', 'DESPESAS', '2026-01-01', '2026-02-01'],
        ['1.01', 'OCUPAÇÃO', 'ALUGUEL MÍNIMO', 15000, 15000],
        ['1.02', 'OCUPAÇÃO', 'CONDOMÍNIO', 5000, 5000],
        ['', 'TOTAL OCUPAÇÃO', 'TOTAL OCUPAÇÃO', 20000, 20000],
      ]
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(rows)
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L1')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)
      // Deve ter 4 lançamentos (2 itens × 2 competências), sem os totais
      expect(res.lancamentosValidos.length).toBe(4)
      expect(res.lancamentosValidos.every((l) => l.grupoNome === 'Ocupação')).toBe(true)
      expect(
        res.lancamentosValidos.some((l) => l.descricaoNome.toLowerCase().includes('total')),
      ).toBe(false)
    })

    it('L06 e L03 despesas ignoram linha azul somatório de subgrupo e atribuem grupo aos itens abaixo', () => {
      const rows = [
        ['COD.', 'DESPESAS', '2026-01-01'],
        ['', 'IMPOSTOS', 4532.36], // Linha azul somatório
        ['1.1', 'SIMPLES', 4532.36], // Item real (em maiúsculas, não deve ser descartado como subtotal)
        ['', 'CONSUMO', 1200.0], // Linha azul somatório
        ['2.1', 'COPOS DESCARTÁVEIS', 400.0],
        ['2.2', 'GUARDANAPOS', 800.0],
      ]
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(rows)
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L6')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)
      // Deve ignorar IMPOSTOS e CONSUMO como lançamentos, mas atribuí-los como grupo
      const desps = res.lancamentosValidos
      expect(desps.length).toBe(3) // SIMPLES, COPOS DESCARTÁVEIS, GUARDANAPOS
      const simples = desps.find((d) => d.descricaoNome.toUpperCase() === 'SIMPLES')
      expect(simples).toBeDefined()
      expect(simples?.grupoNome).toBe('Impostos')
      expect(simples?.valor).toBe(4532.36)

      const copos = desps.find((d) => d.descricaoNome.toUpperCase().includes('COPOS'))
      expect(copos?.grupoNome).toBe('Consumo')
      expect(copos?.valor).toBe(400.0)

      // Não deve ter lançamento com descrição "IMPOSTOS"
      expect(desps.some((d) => d.descricaoNome.toUpperCase() === 'IMPOSTOS')).toBe(false)

      // Verifica resumo de validação de subtotal azul
      const resumoL6 = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L6')
      expect(resumoL6?.divergenciasSubtotais).toBeDefined()
      expect(resumoL6?.divergenciasSubtotais?.length).toBe(0) // Soma itens bateu 100% com subtotal azul
    })

    it('Validação cravada de números do arquivo de referência (L01 jan/26, L03 jan/26, Boletos L01 total)', () => {
      // Simula estrutura exata de DESPESAS-L1 jan/2026 = 216.208,85
      const rowsL1 = [
        ['COD.', 'GRUPO DE DESPESAS', 'DESPESAS', '2026-01-01'],
        ['1', 'OCUPAÇÃO', 'ALUGUEL MÍNIMO', 150000.0],
        ['2', 'CONSUMO', 'ENERGIA ELÉTRICA', 66208.85],
        ['', 'TOTAL', 'TOTAL GERAL', 216208.85],
      ]

      // Simula estrutura exata de DESPESAS-L3 jan/2026 = 151.366,33
      const rowsL3 = [
        ['COD.', 'DESPESAS', '2026-01-01'],
        ['', 'IMPOSTOS', 48668.65], // Subtotal azul
        ['1.1', 'SIMPLES NACIONAL', 48668.65],
        ['', 'OCUPAÇÃO', 102697.68], // Subtotal azul
        ['2.1', 'ALUGUEL SHOPPING', 100244.9],
        ['2.2', 'FUNDO DE PROMOCAO', 2452.78],
        ['', 'TOTAL GERAL', 151366.33],
      ]

      // Simula estrutura exata de BOLETOS-L1 total = 263.984,41
      const rowsBoletosL1 = [
        ['FORNECEDOR', '2026-01-01', '2026-02-01'],
        ['CACAU SHOW MATRIZ', 130000.0, 100000.0],
        ['EMBALAGENS PRÓ-LOJA', 20000.0, 13984.41],
        ['TOTAL GERAL', 150000.0, 113984.41],
      ]

      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsL1), 'DESPESAS - L1')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsL3), 'DESPESAS - L3')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rowsBoletosL1), 'BOLETOS - L1')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const despesasL1 = res.lancamentosValidos.filter(
        (l) => l.abaNome === 'DESPESAS - L1' && l.competencia === '2026-01',
      )
      const somaL1 = Math.round(despesasL1.reduce((acc, l) => acc + l.valor, 0) * 100) / 100
      expect(somaL1).toBe(216208.85)

      const despesasL3 = res.lancamentosValidos.filter(
        (l) => l.abaNome === 'DESPESAS - L3' && l.competencia === '2026-01',
      )
      const somaL3 = Math.round(despesasL3.reduce((acc, l) => acc + l.valor, 0) * 100) / 100
      expect(somaL3).toBe(151366.33)

      const boletosL1 = res.lancamentosValidos.filter((l) => l.abaNome === 'BOLETOS - L1')
      const somaBoletosL1 = Math.round(boletosL1.reduce((acc, l) => acc + l.valor, 0) * 100) / 100
      expect(somaBoletosL1).toBe(263984.41)
    })

    it('Boletos L01 (matricial) não grava linha de TOTAL e não duplica royalties', () => {
      const rows = [
        ['FORNECEDOR', '2026-01-01', '2026-02-01'],
        ['ROYALTIES CAMPANHA', 12000, 12000],
        ['ROYALTIES LINHA', 13267, 13267],
        ['TOTAL GERAL', 25267, 25267],
      ]
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(rows)
      XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L1')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)
      expect(res.lancamentosValidos.length).toBe(4) // 2 fornecedores × 2 meses
      expect(
        res.lancamentosValidos.some((l) => l.fornecedorNomePadronizado.includes('TOTAL')),
      ).toBe(false)
    })

    it('Boletos L06 e L11 (lineares) leem todas as linhas de itens', () => {
      const rows = [
        ['FORNECEDOR', 'DOC', 'COMPETENCIA', 'VALOR'],
        ['PADARIA CENTRAL', 'NF 123', '2026-01-01', 350.5],
        ['DISTRIBUIDORA BEBIDAS', 'NF 456', '2026-01-01', '1.200,00'],
        ['HORTIFRUTI DO VALE', 'NF 789', '2026-01-01', 850.0],
      ]
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(rows)
      XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L6')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)
      expect(res.lancamentosValidos.length).toBe(3)
      expect(res.totalValorValido).toBe(2400.5)
      expect(res.lancamentosValidos.every((l) => l.tipoAba === 'BOLETOS')).toBe(true)
    })

    it('CORREÇÃO 1: Detecta coluna de valor pelo cabeçalho ou busca valor na linha quando coluna aponta serial', () => {
      // Caso 1: Coluna de valor apontada pelo cabeçalho ou com serial na coluna D mas valor real na coluna E
      const rowsLayoutInvertido = [
        ['FORNECEDOR', 'EMISSÃO', 'COMPETÊNCIA / DATA', 'VALOR'],
        ['PADARIA DO VALE', null, 46034, 1250.75], // Cabeçalho explícito VALOR
      ]

      const ws1 = XLSX.utils.aoa_to_sheet(rowsLayoutInvertido)
      const wb1 = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb1, ws1, 'BOLETOS - L6')

      const res1 = parseDespesasEBoletosWorkbook(wb1, lojasMock)
      expect(res1.lancamentosValidos.length).toBe(1)
      expect(res1.lancamentosValidos[0].fornecedorNomePadronizado).toBe('Padaria do Vale')
      expect(res1.lancamentosValidos[0].valor).toBe(1250.75)
      expect(res1.lancamentosValidos[0].dataVencimento).toBe('2026-01-12')

      // Caso 2: Linha onde a coluna padrão tinha serial acidental (ex: 46027), mas outra coluna contém o valor real
      const rowsComSerialEBuscandoValor = [
        ['FORNECEDOR', 'DOC', 'DATA VENCIMENTO', 'VALOR'],
        // Coluna C tem serial de data 46027, Coluna D tem outro serial acidental 46030, mas Coluna E tem valor 530.00
        ['CONGELATTO', 'NF 101', 46027, 46030, 530.0],
      ]
      const ws2 = XLSX.utils.aoa_to_sheet(rowsComSerialEBuscandoValor)
      const wb2 = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb2, ws2, 'BOLETOS - L11')

      const res2 = parseDespesasEBoletosWorkbook(wb2, lojasMock)
      expect(res2.lancamentosValidos.length).toBe(1)
      expect(res2.lancamentosValidos[0].fornecedorNomePadronizado).toBe('Congelatto')
      expect(res2.lancamentosValidos[0].valor).toBe(530.0)
    })

    it('CORREÇÃO 1: Permite múltiplos boletos legítimos do mesmo fornecedor na mesma competência', () => {
      const rowsMultiplosBoletos = [
        ['FORNECEDOR', 'EMISSÃO', 'COMPETÊNCIA', 'VALOR'],
        ['CONGELATTO', null, 46034, 500.0], // vencimento 12/01/2026
        ['CONGELATTO', null, 46045, 850.0], // vencimento 23/01/2026
      ]

      const ws = XLSX.utils.aoa_to_sheet(rowsMultiplosBoletos)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'BOLETOS - L11')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.lancamentosValidos.length).toBe(2)
      expect(res.lancamentosValidos[0].valor).toBe(500)
      expect(res.lancamentosValidos[1].valor).toBe(850)
      expect(res.lancamentosDuplicados.length).toBe(0)
    })

    it('Despesas L3/L6/L11 com cellStyles travando cor primária azul', () => {
      const wb = XLSX.utils.book_new()
      const ws: any = {
        '!ref': 'A1:C8',
        A1: { v: 'COD.' },
        B1: { v: 'DESPESAS' },
        C1: { v: '2026-01-01' },
        // Linha 2: Subtotal azul IMPOSTOS
        B2: {
          v: 'IMPOSTOS',
          s: { fill: { fgColor: { rgb: 'FF002060' } } },
        },
        C2: { v: 4532.36 },
        // Linha 3: Item SIMPLES
        A3: { v: '1.1' },
        B3: { v: 'SIMPLES' },
        C3: { v: 4532.36 },
        // Linha 4: Subtotal azul OCUPAÇÃO
        B4: {
          v: 'OCUPAÇÃO',
          s: { fill: { fgColor: { rgb: 'FF4F81BD' } } },
        },
        C4: { v: 15000.0 },
        // Linha 5: Item ALUGUEL
        A5: { v: '2.1' },
        B5: { v: 'ALUGUEL' },
        C5: { v: 10000.0 },
        // Linha 6: Item CONDOMINIO
        A6: { v: '2.2' },
        B6: { v: 'CONDOMINIO' },
        C6: { v: 5000.0 },
        // Linha 7: Total geral
        B7: { v: 'TOTAL GERAL' },
        C7: { v: 19532.36 },
      }
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L3')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)
      const validos = res.lancamentosValidos.filter((l) => l.abaNome === 'DESPESAS - L3')
      // Devem ser gravados os 3 itens: SIMPLES (4532.36), ALUGUEL (10000), CONDOMINIO (5000)
      expect(validos.length).toBe(3)
      const soma = Math.round(validos.reduce((acc, l) => acc + l.valor, 0) * 100) / 100
      expect(soma).toBe(19532.36)
      // Confirma que 'SIMPLES' foi gravado como item sob grupo 'Impostos'
      const simples = validos.find((l) => l.descricaoNome.includes('Simples'))
      expect(simples).toBeDefined()
      expect(simples?.grupoNome).toBe('Impostos')
      // Confirma que 'Impostos' nunca foi gravado como lançamento
      expect(validos.some((l) => l.descricaoNome === 'Impostos')).toBe(false)
    })

    it('Idempotência de zerar e regravar: reimportar limpa lançamentos anteriores da loja e recria do zero', async () => {
      const parcelaInicial = {
        id: 'parc_existente',
        lancamento_id: 'lanc_existente',
        loja_id: 'loja_1',
        tipo: 'despesa',
        valor: 15000,
        status: 'Paga',
        data_pagamento: '2026-01-01',
        data_vencimento: '2026-01-01',
        observacao: 'Importado de DESPESAS - L1',
      }

      const updates: any[] = []
      const creates: any[] = []
      const deletes: any[] = []

      const originalPbClient = (await import('@/lib/pocketbase/client')).default
      const origCollection = originalPbClient.collection.bind(originalPbClient)

      originalPbClient.collection = ((name: string) => {
        if (name === 'despesas_parcelas') {
          return {
            getFullList: async () => [parcelaInicial],
            update: async (id: string, d: any) => {
              updates.push({ id, d })
              return { id, ...d }
            },
            create: async (d: any) => {
              creates.push(d)
              return { id: 'p_nova', ...d }
            },
            delete: async (id: string) => {
              deletes.push(id)
            },
          } as any
        }
        if (name === 'despesas_lancamentos') {
          return {
            getFullList: async () => [
              {
                id: 'lanc_existente',
                loja_id: 'loja_1',
                tipo: 'despesa',
                valor: 15000,
                observacao: 'Importado de DESPESAS - L1',
              },
            ],
            update: async () => ({ id: 'lanc_existente' }),
            create: async (d: any) => {
              creates.push(d)
              return { id: 'lanc_novo', ...d }
            },
            delete: async (id: string) => {
              deletes.push(id)
            },
          } as any
        }
        if (name === 'lojas') {
          return { getFullList: async () => lojasMock } as any
        }
        return origCollection(name)
      }) as any

      try {
        const { salvarLoteDespesasEBoletos } = await import('./despesasImportParser')
        const resultadoParseSimulado = {
          sucesso: true,
          resumosAbas: [],
          lancamentosValidos: [
            {
              tipoAba: 'DESPESAS' as const,
              abaNome: 'DESPESAS - L1',
              lojaCodigo: 'L1',
              lojaId: 'loja_1',
              lojaNome: 'Cacau Show Taubaté Shopping',
              data: '2026-01-01',
              competencia: '2026-01',
              ano: 2026,
              mes: 1,
              classificacao: 'Despesa' as const,
              descricaoNome: 'ALUGUEL MÍNIMO',
              fornecedorNomeOriginal: 'ALUGUEL MÍNIMO',
              fornecedorNomePadronizado: 'ALUGUEL MÍNIMO',
              valor: 15000,
              observacao: 'Importado de DESPESAS - L1 (competência 2026-01)',
              dataVencimento: '2026-01-01',
              dataPagamento: '2026-01-01',
              statusParcela: 'Paga' as const,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup: 'dedup_aluguel_1',
            },
          ],
          lancamentosDuplicados: [],
          erros: [],
          avisos: [],
          totalLido: 1,
          totalValido: 1,
          totalDuplicado: 0,
          totalValorValido: 15000,
          fornecedoresDetectados: ['ALUGUEL MÍNIMO'],
        }

        const res1 = await salvarLoteDespesasEBoletos({ resultadoParse: resultadoParseSimulado })
        expect(res1.sucesso).toBe(true)
        expect(res1.lancamentosCriados).toBe(1)
        expect(res1.parcelasCriadas).toBe(1)
        expect(deletes).toContain('parc_existente')
        expect(deletes).toContain('lanc_existente')
      } finally {
        originalPbClient.collection = origCollection
      }
    })

    it('CORREÇÃO 2: Limpa boletos antigos e lançamentos com origem_importacao sem depender de chaveDedup nem do texto da observação', async () => {
      const origCollection = pb.collection.bind(pb)
      const deletes: string[] = []
      const creates: any[] = []

      try {
        pb.collection = ((name: string) => {
          if (name === 'despesas_lancamentos') {
            return {
              getFullList: vi.fn().mockResolvedValue([
                {
                  id: 'lanc_antigo_boleto',
                  loja_id: 'loja_1',
                  tipo: 'fornecedor',
                  origem_importacao: true,
                  observacao: 'Boleto Linda de Morrer (competência 2026-01)',
                  fornecedor_nome: 'Linda de Morrer',
                },
                {
                  id: 'lanc_antigo_sem_origem_mas_obs_boleto',
                  loja_id: 'loja_1',
                  tipo: 'fornecedor',
                  origem_importacao: false,
                  observacao: 'Boleto 1742 (competência 2026-01)',
                  fornecedor_nome: 'Linda de Morrer',
                },
                {
                  id: 'lanc_antigo_sem_obs_mas_mesmo_fornecedor',
                  loja_id: 'loja_1',
                  tipo: 'fornecedor',
                  origem_importacao: false,
                  observacao: 'Avulso manual',
                  fornecedor_nome: 'LINDA DE MORRER',
                },
              ]),
              delete: vi.fn().mockImplementation((id: string) => {
                deletes.push(id)
                return Promise.resolve(true)
              }),
              create: vi.fn().mockImplementation((payload: any) => {
                creates.push({ coll: name, payload })
                return Promise.resolve({ id: 'novo_lanc_1', ...payload })
              }),
            }
          }
          if (name === 'despesas_parcelas') {
            return {
              getFullList: vi.fn().mockResolvedValue([
                {
                  id: 'parc_antiga_boleto',
                  lancamento_id: 'lanc_antigo_boleto',
                  loja_id: 'loja_1',
                  tipo: 'fornecedor',
                  origem_importacao: true,
                  observacao: 'Boleto Linda de Morrer (competência 2026-01)',
                  fornecedor_nome: 'Linda de Morrer',
                },
              ]),
              delete: vi.fn().mockImplementation((id: string) => {
                deletes.push(id)
                return Promise.resolve(true)
              }),
              create: vi.fn().mockImplementation((payload: any) => {
                creates.push({ coll: name, payload })
                return Promise.resolve({ id: 'nova_parc_1', ...payload })
              }),
            }
          }
          if (name === 'despesas_fornecedores') {
            return {
              getFullList: vi.fn().mockResolvedValue([]),
              create: vi
                .fn()
                .mockImplementation((payload: any) =>
                  Promise.resolve({ id: 'forn_1', ...payload }),
                ),
            }
          }
          if (name === 'despesas_grupos') {
            return {
              getFullList: vi.fn().mockResolvedValue([{ id: 'grp_impostos', nome: 'Impostos' }]),
              create: vi
                .fn()
                .mockImplementation((payload: any) =>
                  Promise.resolve({ id: 'grp_auto_1', ...payload }),
                ),
            }
          }
          if (name === 'lojas') {
            return {
              getFullList: vi
                .fn()
                .mockResolvedValue([{ id: 'loja_1', codigo: 'L1', nome: 'Loja 1' }]),
            }
          }
          return {
            getFullList: vi.fn().mockResolvedValue([]),
          }
        }) as any

        const resultadoParseSimulado: ResultadoParseDespesasEBoletos = {
          sucesso: true,
          resumosAbas: [],
          lancamentosValidos: [
            {
              tipoAba: 'BOLETOS',
              abaNome: 'BOLETOS - L1',
              lojaCodigo: 'L1',
              lojaId: 'loja_1',
              lojaNome: 'Loja 1',
              data: '2026-01-10',
              competencia: '2026-01',
              ano: 2026,
              mes: 1,
              classificacao: 'CMV' as const,
              fornecedorNomeOriginal: 'LINDA DE MORRER',
              fornecedorNomePadronizado: 'Linda de Morrer',
              descricaoNome: 'Linda de Morrer',
              valor: 1742,
              observacao: 'Boleto Linda de Morrer (BOLETOS - L1 - competência 2026-01)',
              dataVencimento: '2026-01-10',
              dataPagamento: '2026-01-10',
              statusParcela: 'Paga' as const,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup: 'dedup_linda_1',
            },
          ],
          lancamentosDuplicados: [],
          erros: [],
          avisos: [],
          totalLido: 1,
          totalValido: 1,
          totalDuplicado: 0,
          totalValorValido: 1742,
          fornecedoresDetectados: ['Linda de Morrer'],
        }

        const res = await salvarLoteDespesasEBoletos({ resultadoParse: resultadoParseSimulado })
        expect(res.sucesso).toBe(true)
        // Deleta parcelas e lançamentos antigos identificados por origem_importacao ou obs "Boleto ..."
        expect(deletes).toContain('parc_antiga_boleto')
        expect(deletes).toContain('lanc_antigo_boleto')
        expect(deletes).toContain('lanc_antigo_sem_origem_mas_obs_boleto')
        expect(deletes).toContain('lanc_antigo_sem_obs_mas_mesmo_fornecedor')
        // Cria novo com marca estrutural origem_importacao = true
        const lancCriado = creates.find((c) => c.coll === 'despesas_lancamentos')
        expect(lancCriado).toBeDefined()
        expect(lancCriado.payload.origem_importacao).toBe(true)
      } finally {
        pb.collection = origCollection
      }
    })

    it('CORREÇÃO 3: Auto-cadastra grupo a partir do rótulo da linha azul e vincula grupo_id em lançamentos de despesa', async () => {
      const origCollection = pb.collection.bind(pb)
      const gruposCriados: any[] = []
      const lancsCriados: any[] = []

      try {
        pb.collection = ((name: string) => {
          if (name === 'despesas_grupos') {
            return {
              getFullList: vi.fn().mockResolvedValue([]), // Nenhum grupo cadastrado previamente
              create: vi.fn().mockImplementation((payload: any) => {
                const novo = { id: `grp_${payload.nome.toLowerCase()}`, ...payload }
                gruposCriados.push(novo)
                return Promise.resolve(novo)
              }),
            }
          }
          if (name === 'despesas_lancamentos') {
            return {
              getFullList: vi.fn().mockResolvedValue([]),
              delete: vi.fn().mockResolvedValue(true),
              create: vi.fn().mockImplementation((payload: any) => {
                lancsCriados.push(payload)
                return Promise.resolve({ id: 'lanc_novo', ...payload })
              }),
            }
          }
          if (name === 'despesas_parcelas') {
            return {
              getFullList: vi.fn().mockResolvedValue([]),
              delete: vi.fn().mockResolvedValue(true),
              create: vi.fn().mockResolvedValue({ id: 'parc_nova' }),
            }
          }
          if (name === 'despesas_fornecedores') {
            return {
              getFullList: vi.fn().mockResolvedValue([]),
              create: vi.fn().mockResolvedValue({ id: 'forn_1' }),
            }
          }
          if (name === 'lojas') {
            return {
              getFullList: vi
                .fn()
                .mockResolvedValue([{ id: 'loja_3', codigo: 'L3', nome: 'Loja 3' }]),
            }
          }
          return {
            getFullList: vi.fn().mockResolvedValue([]),
          }
        }) as any

        const resultadoParseSimulado: ResultadoParseDespesasEBoletos = {
          sucesso: true,
          resumosAbas: [],
          lancamentosValidos: [
            {
              tipoAba: 'DESPESAS',
              abaNome: 'DESPESAS - L3',
              lojaCodigo: 'L3',
              lojaId: 'loja_3',
              lojaNome: 'Loja 3',
              data: '2026-01-01',
              competencia: '2026-01',
              ano: 2026,
              mes: 1,
              classificacao: 'Despesa' as const,
              grupoNome: 'Aluguel Shopping',
              grupoId: undefined, // Grupo sem id previo
              descricaoNome: 'Aluguel Mínimo',
              fornecedorNomeOriginal: 'Aluguel Mínimo',
              fornecedorNomePadronizado: 'Aluguel Mínimo',
              valor: 15000,
              observacao: 'Importado de DESPESAS - L3',
              dataVencimento: '2026-01-01',
              dataPagamento: '2026-01-01',
              statusParcela: 'Paga' as const,
              numeroParcela: 1,
              totalParcelas: 1,
              identificadorParcela: '1/1',
              chaveDedup: 'dedup_aluguel_3',
            },
          ],
          lancamentosDuplicados: [],
          erros: [],
          avisos: [],
          totalLido: 1,
          totalValido: 1,
          totalDuplicado: 0,
          totalValorValido: 15000,
          fornecedoresDetectados: ['Aluguel Mínimo'],
        }

        const res = await salvarLoteDespesasEBoletos({ resultadoParse: resultadoParseSimulado })
        expect(res.sucesso).toBe(true)
        expect(gruposCriados.length).toBeGreaterThanOrEqual(1)
        expect(gruposCriados[0].nome).toBe('Aluguel Shopping')
        expect(lancsCriados[0].grupo_id).toBe(gruposCriados[0].id)
        expect(lancsCriados[0].grupo_id).toBeTruthy()
      } finally {
        pb.collection = origCollection
      }
    })
  })

  describe('executarComRetryPB - Proteção e retentativas contra HTTP 429', () => {
    it('executa com sucesso de primeira sem retentar se a chamada der certo', async () => {
      let chamadas = 0
      const res = await executarComRetryPB(
        async () => {
          chamadas++
          return 'ok'
        },
        3,
        10,
        'teste-sucesso',
      )

      expect(res).toBe('ok')
      expect(chamadas).toBe(1)
    })

    it('retenta e sucede após erros 429 temporários', async () => {
      let chamadas = 0
      const res = await executarComRetryPB(
        async () => {
          chamadas++
          if (chamadas < 3) {
            const err: any = new Error('Too Many Requests')
            err.status = 429
            throw err
          }
          return { id: 'rec_sucesso' }
        },
        5,
        10,
        'teste-retry-429',
      )

      expect(res).toEqual({ id: 'rec_sucesso' })
      expect(chamadas).toBe(3)
    })

    it('respeita o header Retry-After se fornecido no erro 429', async () => {
      let chamadas = 0
      const res = await executarComRetryPB(
        async () => {
          chamadas++
          if (chamadas === 1) {
            const err: any = new Error('Rate limit')
            err.status = 429
            err.headers = { 'retry-after': '0' }
            throw err
          }
          return 'retry-after-ok'
        },
        3,
        10,
        'teste-retry-after',
      )

      expect(res).toBe('retry-after-ok')
      expect(chamadas).toBe(2)
    })

    it('não retenta outros tipos de erro imediatamente (ex: 400 Bad Request)', async () => {
      let chamadas = 0
      await expect(
        executarComRetryPB(
          async () => {
            chamadas++
            const err: any = new Error('Validation failed')
            err.status = 400
            throw err
          },
          3,
          10,
          'teste-erro-400',
        ),
      ).rejects.toThrow('Validation failed')

      expect(chamadas).toBe(1)
    })
  })

  describe('CORREÇÃO DA MONTAGEM DE BLOCOS DE GRUPOS (L3, L6, L11)', () => {
    it('Regra (1): cada linha de item pertence SOMENTE ao grupo da linha azul imediatamente acima; bloco encerra na próxima linha azul', () => {
      const rowsL3 = [
        ['COD.', 'DESPESAS', '2026-05-01'],
        ['', 'DESPESAS DIVERSAS', 5112.96], // Subtotal azul
        ['1.1', 'MANUTENÇÃO GERAL', 5112.96], // Item de Despesas Diversas
        ['', 'DESPESAS SÓCIOS', 50000.0], // Próximo subtotal azul
        ['2.1', 'RETIRADAS', 50000.0], // Item de Despesas Sócios
      ]
      const ws = XLSX.utils.aoa_to_sheet(rowsL3)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L3')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const itens = res.lancamentosValidos.filter((l) => l.abaNome === 'DESPESAS - L3')
      expect(itens.length).toBe(2)

      const itemManutencao = itens.find((i) => i.descricaoNome.includes('Manutenção'))
      expect(itemManutencao).toBeDefined()
      expect(itemManutencao?.grupoNome).toBe('Despesas Diversas')
      expect(itemManutencao?.valor).toBe(5112.96)

      const itemRetirada = itens.find((i) => i.descricaoNome.includes('Retiradas'))
      expect(itemRetirada).toBeDefined()
      expect(itemRetirada?.grupoNome).toBe('Despesas Sócios')
      expect(itemRetirada?.valor).toBe(50000.0)

      // Nenhuma divergência de subtotal deve ser gerada
      const resumo = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L3')
      expect(resumo?.divergenciasSubtotais?.length).toBe(0)
    })

    it('Regras (2) e (3): Linha com valor redondo e sem código que bate com subtotal de outro bloco NUNCA vira item e encerra o bloco anterior', () => {
      // Simula caso real de L6 onde Retiradas ou Subtotal de outro bloco aparecia sem código
      const rowsL6 = [
        ['COD.', 'DESPESAS', '2026-01-01', '2026-02-01'],
        ['', 'CONSUMO', 6981.48, 5000.0], // Subtotal do grupo Consumo
        ['1.1', 'ENERGIA ELÉTRICA', 6981.48, 5000.0], // Item legítimo de Consumo
        // Linha sem código que tem valor redondo e bate com subtotal de outro bloco:
        ['', 'RETIRADAS SÓCIOS', 70000.0, 10000.0], // Marcador de fronteira / subtotal de outro bloco
        ['', 'SÓCIOS', 70000.0, 10000.0], // Subtotal do bloco Sócios
        ['2.1', 'PRO-LABORE', 70000.0, 10000.0], // Item do bloco Sócios
      ]
      const ws = XLSX.utils.aoa_to_sheet(rowsL6)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L6')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const itens = res.lancamentosValidos.filter((l) => l.abaNome === 'DESPESAS - L6')
      // Consumo não deve ter recebido 70.000 como item
      const itensConsumo = itens.filter((i) => i.grupoNome === 'Consumo')
      expect(itensConsumo.length).toBe(2) // 2 competências de Energia Elétrica
      expect(itensConsumo.every((i) => i.valor < 10000)).toBe(true)

      const resumo = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L6')
      expect(resumo?.divergenciasSubtotais?.length).toBe(0)
    })

    it('Regra (4): Tolerância de 1 centavo na validação não gera aviso (dif. 0,01)', () => {
      // Caso de L11 grupo "Taxas" (2026-08): subtotal 1720.42 vs soma 1720.43 (dif. 0.01)
      const rowsL11 = [
        ['COD.', 'DESPESAS', '2026-08-01'],
        ['', 'TAXAS', 1720.42], // Subtotal na planilha
        ['1.1', 'TAXA BANCÁRIA 1', 1000.21],
        ['1.2', 'TAXA BANCÁRIA 2', 720.22], // Soma = 1720.43 (dif = +0.01)
      ]
      const ws = XLSX.utils.aoa_to_sheet(rowsL11)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L11')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const resumo = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L11')
      // Não deve gerar divergência para diferença de 0.01
      expect(resumo?.divergenciasSubtotais?.length).toBe(0)
      expect(res.avisos.some((a) => a.includes('subtotal planilha R$ 1720.42'))).toBe(false)
    })

    it('(A1) L6 Consumo encerra bloco quando subtotal atingido (descarta taxa/repasse de 200,00)', () => {
      // Caso A1: subtotal declarado R$ 6.981,48; itens somam 6.981,48;
      // logo a seguir vem linha de R$ 200,00 que não deve entrar no acumulador.
      const rowsL6A1 = [
        ['COD.', 'DESPESAS', '2026-01-01'],
        ['', 'CONSUMO', 6981.48], // Cabeçalho com subtotal declarado
        ['1.1', 'ENERGIA ELETRICA', 6500.0],
        ['1.2', 'AGUA E ESGOTO', 481.48], // Soma atinge 6.981,48
        ['', 'TAXA / REPASSE', 200.0], // Marcador de fronteira / taxa que ultrapassaria
        ['', 'TAXAS', 1500.0], // Próximo grupo
        ['2.1', 'TAXA BANCARIA', 1500.0],
      ]
      const ws = XLSX.utils.aoa_to_sheet(rowsL6A1)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L6')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const itensL6 = res.lancamentosValidos.filter((l) => l.abaNome === 'DESPESAS - L6')
      const itensConsumo = itensL6.filter((l) => l.grupoNome === 'Consumo')
      const somaConsumo = itensConsumo.reduce((acc, cur) => acc + cur.valor, 0)
      expect(Math.round(somaConsumo * 100) / 100).toBe(6981.48)
      expect(itensConsumo.some((it) => it.valor === 200.0)).toBe(false)

      const resumo = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L6')
      expect(resumo?.divergenciasSubtotais?.length).toBe(0)
    })

    it('(A2 e A3) L11 Grupo "Divulgação" é reconhecido e seus itens são atribuídos corretamente', () => {
      // Caso A2 e A3: Divulgação com competências 2026-06 e 2026-07
      const rowsL11Div = [
        ['COD.', 'DESPESAS', '2026-06-01', '2026-07-01'],
        ['', 'DIVULGAÇÃO', 365.0, 480.0], // Cabeçalho do grupo Divulgação
        ['1.1', 'ANÚNCIO REDES', 365.0, 260.0],
        ['1.2', 'MATERIAL GRÁFICO', 0, 220.0],
      ]
      const ws = XLSX.utils.aoa_to_sheet(rowsL11Div)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L11')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const itensDiv = res.lancamentosValidos.filter(
        (l) => l.abaNome === 'DESPESAS - L11' && l.grupoNome?.toLowerCase().includes('divulga'),
      )
      const jun = itensDiv.filter((l) => l.competencia === '2026-06')
      const jul = itensDiv.filter((l) => l.competencia === '2026-07')

      const somaJun = jun.reduce((acc, cur) => acc + cur.valor, 0)
      const somaJul = jul.reduce((acc, cur) => acc + cur.valor, 0)

      expect(Math.round(somaJun * 100) / 100).toBe(365.0)
      expect(Math.round(somaJul * 100) / 100).toBe(480.0)

      const resumo = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L11')
      expect(resumo?.divergenciasSubtotais?.length).toBe(0)
    })

    it('(A4) Resumo por aba sempre tem linhasLidas >= linhasValidas', () => {
      // 1 linha física de dados gera 3 lançamentos válidos (3 meses)
      const rowsL3 = [
        ['COD.', 'DESPESAS', '2026-01-01', '2026-02-01', '2026-03-01'],
        ['', 'CONSUMO', 100, 200, 300],
        ['1.1', 'ENERGIA', 100, 200, 300],
      ]
      const ws = XLSX.utils.aoa_to_sheet(rowsL3)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'DESPESAS - L3')

      const res = parseDespesasEBoletosWorkbook(wb, lojasMock)
      expect(res.sucesso).toBe(true)

      const resumoL3 = res.resumosAbas.find((r) => r.nome === 'DESPESAS - L3')
      expect(resumoL3).toBeDefined()
      expect(resumoL3!.linhasValidas).toBe(3)
      expect(resumoL3!.linhasLidas).toBeGreaterThanOrEqual(resumoL3!.linhasValidas)
    })
  })
})
