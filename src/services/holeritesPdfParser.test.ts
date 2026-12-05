import { describe, it, expect } from 'vitest'
import {
  normalizarTexto,
  limparCnpj,
  limparCpf,
  limparNomeExtraido,
  distanciaLevenshtein,
  similaridadeTexto,
  normalizarRazaoSocial,
  extrairCompetenciaDeTexto,
  extrairMetadadosPaginaHolerite,
  casarColaboradorPorNome,
  casarLojaPorEmpresa,
  nomeBateComColaborador,
  LOJA_ID_CANAIS_VIRTUAL,
  LOJA_ID_RETAGUARDA_VIRTUAL,
} from './holeritesPdfParser'
import type { Colaborador, Loja } from '@/types'

describe('holeritesPdfParser - Funções de Parsing e Heurísticas', () => {
  it('limparNomeExtraido remove rótulos colados Código e Nome do Funcionário', () => {
    expect(limparNomeExtraido('Código MARIA LAURA LOBO DA SILVA Nome do Funcionári')).toBe(
      'MARIA LAURA LOBO DA SILVA',
    )
    expect(limparNomeExtraido('CC: 170 MARIA LAURA LOBO DA SILVA')).toBe(
      'MARIA LAURA LOBO DA SILVA',
    )
    expect(limparNomeExtraido('Nome do Funcionário: ANA CAROLINA DA SILVA Cargo Atendente')).toBe(
      'ANA CAROLINA DA SILVA',
    )
  })

  it('similaridadeTexto e Levenshtein medem proximidade de nomes com precisão', () => {
    expect(similaridadeTexto('Maria Laura Lobo da Silva', 'Maria Laura Lobo da Silva')).toBe(1)
    expect(
      similaridadeTexto('Maria Laura Lobo Silva', 'Maria Laura Lobo da Silva'),
    ).toBeGreaterThan(0.85)
    expect(distanciaLevenshtein('Cesar', 'César')).toBe(1)
  })
  it('normalizarTexto remove acentos, múltiplos espaços e caixa alta', () => {
    expect(normalizarTexto('  ANA   CAROLINA DA SÍLVA  ')).toBe('ana carolina da silva')
    expect(normalizarTexto('Flávia Talita dos Santos Costa')).toBe('flavia talita dos santos costa')
  })

  it('limparCnpj remove formatação e caracteres', () => {
    expect(limparCnpj('15.380.688/0001-50')).toBe('15380688000150')
    expect(limparCnpj(null)).toBe('')
  })

  it('normalizarRazaoSocial remove sufixos empresariais', () => {
    const raw = 'Chococentro Comércio de Produtos Alimentícios Ltda. ME.'
    const norm = normalizarRazaoSocial(raw)
    expect(norm).toContain('chococentro')
    expect(norm).toContain('comercio de produtos alimenticios')
    expect(norm).not.toContain('ltda')
  })

  it('extrairCompetenciaDeTexto extrai de formatos variados', () => {
    expect(extrairCompetenciaDeTexto('Folha Mensal / Outubro de 2026')).toBe('2026-10')
    expect(extrairCompetenciaDeTexto('RECIBO DE PAGAMENTO DE SALÁRIO - Novembro de 2026')).toBe(
      '2026-11',
    )
    expect(extrairCompetenciaDeTexto('Competência: 10/2026')).toBe('2026-10')
    expect(extrairCompetenciaDeTexto('09/2025')).toBe('2025-09')
  })

  it('extrairMetadadosPaginaHolerite captura dados de texto simulado', () => {
    const sample = `
      CHOCOCENTRO COMERCIO DE PRODUTOS ALIMENTICIOS LTDA - ME
      CNPJ: 15.380.688/0001-50
      RECIBO DE PAGAMENTO DE SALÁRIO
      Folha Mensal / Outubro de 2026
      CC: 0012 ANA CAROLINA DA SILVA
      Cargo: Atendente de Loja
      CBO: 5211-10
      Salário Base: 1.650,00
      Total Vencimentos: 1.650,00
      Total Descontos: 132,00
      Líquido: 1.518,00
      1ª Via do Empregado
    `
    const meta = extrairMetadadosPaginaHolerite(sample, 1)
    expect(meta.cnpj).toBe('15380688000150')
    expect(meta.competencia).toBe('2026-10')
    expect(meta.codigoFuncionario).toBe('0012')
    expect(meta.nomeFuncionario).toBe('ANA CAROLINA DA SILVA')
    expect(meta.cargo).toBe('Atendente de Loja')
    expect(meta.via).toBe(1)
  })

  it('casarColaboradorPorNome encontra colaborador ativo ignorando acentos', () => {
    const colaboradores = [
      {
        id: 'c1',
        nome_completo: 'Ana Carolina da Silva',
        situacao: 'Ativo',
        loja_atuante_id: 'l_atuante',
        loja_registro_id: 'l_reg',
      } as Colaborador,
      {
        id: 'c2',
        nome_completo: 'César Felipe Teixeira Castro',
        situacao: 'Ativo',
        loja_atuante_id: 'l_atuante_2',
      } as Colaborador,
      {
        id: 'c3',
        nome_completo: 'Antigo Funcionario Inativo',
        situacao: 'Inativo',
      } as Colaborador,
    ]

    const casado = casarColaboradorPorNome('ANA CAROLINA DA SILVA', colaboradores)
    expect(casado?.id).toBe('c1')

    const casado2 = casarColaboradorPorNome('Cesar Felipe Teixeira Castro', colaboradores)
    expect(casado2?.id).toBe('c2')

    // Inativo não deve casar
    const casadoInativo = casarColaboradorPorNome('Antigo Funcionario Inativo', colaboradores)
    expect(casadoInativo).toBeNull()
  })

  it('casarColaboradorPorNome casa com rótulos de cabeçalhos colados', () => {
    const colaboradores = [
      {
        id: 'c_ml',
        nome_completo: 'Maria Laura Lobo da Silva',
        situacao: 'Ativo',
        loja_atuante_id: 'ntw4a5iaer4dvcg',
        cpf: '123.456.789-00',
      } as Colaborador,
    ]

    // Formato que falhava na rodada anterior
    const casadoSujo = casarColaboradorPorNome(
      'Código MARIA LAURA LOBO DA SILVA Nome do Funcionári',
      colaboradores,
    )
    expect(casadoSujo?.id).toBe('c_ml')

    // Formato com CC
    const casadoCc = casarColaboradorPorNome('CC: 170 MARIA LAURA LOBO DA SILVA', colaboradores)
    expect(casadoCc?.id).toBe('c_ml')
  })

  it('casarColaboradorPorNome prioriza casamento por CPF', () => {
    const colaboradores = [
      {
        id: 'c_cpf',
        nome_completo: 'Maria L. L. Silva',
        situacao: 'Ativo',
        loja_atuante_id: 'ntw4a5iaer4dvcg',
        cpf: '555.444.333-22',
      } as Colaborador,
    ]

    const casado = casarColaboradorPorNome('Nome Desconhecido', colaboradores, '555.444.333-22')
    expect(casado?.id).toBe('c_cpf')
  })

  it('casarLojaPorEmpresa encontra por CNPJ e Razão Social', () => {
    const empresas = [
      {
        id: 'emp1',
        razao_social: 'Chococentro Comércio de Produtos Alimentícios Ltda. ME.',
        cnpj: '15.380.688/0001-50',
      },
    ]
    const lojas = [
      {
        id: 'loja2',
        empresa_id: 'emp1',
        codigo: 'Loja 02',
        nome: 'Cacau Show Centro I',
      } as Loja,
    ]

    const res = casarLojaPorEmpresa('Chococentro Ltda', '15.380.688/0001-50', empresas, lojas)
    expect(res.loja?.id).toBe('loja2')
    expect(res.empresa?.id).toBe('emp1')
  })

  it('nomeBateComColaborador bloqueia nome divergente (caso Vinicius/Flavia)', () => {
    const vinicius = {
      id: 'colab_vinicius',
      nome_completo: 'Vinicius Cursino de Souza',
      situacao: 'Ativo',
    } as Colaborador

    // Nome lido no bloco = nome do colaborador → passa
    expect(nomeBateComColaborador('Vinicius Cursino de Souza', vinicius.nome_completo)).toBe(true)
    expect(nomeBateComColaborador('VINICIUS CURSINO DE SOUZA', 'Vinicius Cursino')).toBe(true)

    // Nome lido no bloco = outra pessoa → não pode vincular
    expect(nomeBateComColaborador('Flavia Talita dos Santos Costa', vinicius.nome_completo)).toBe(
      false,
    )
    expect(nomeBateComColaborador('', vinicius.nome_completo)).toBe(false)
    expect(nomeBateComColaborador('Vinicius Cursino', '')).toBe(false)
  })

  it('colaborador com loja_atuante Canais ou Retaguarda preserva a loja como destino válido', () => {
    const colabCanais = {
      id: 'colab_canais_1',
      nome_completo: 'Operador Canais Corporativo',
      situacao: 'Ativo',
      loja_atuante_id: LOJA_ID_CANAIS_VIRTUAL,
      cpf: '111.222.333-44',
    } as Colaborador

    const colabRetaguarda = {
      id: 'colab_retaguarda_1',
      nome_completo: 'Analista Central Retaguarda',
      situacao: 'Ativo',
      loja_atuante_id: LOJA_ID_RETAGUARDA_VIRTUAL,
      cpf: '555.666.777-88',
    } as Colaborador

    const colaboradores = [colabCanais, colabRetaguarda]

    const casadoCanais = casarColaboradorPorNome('Operador Canais Corporativo', colaboradores)
    expect(casadoCanais?.id).toBe('colab_canais_1')
    expect(casadoCanais?.loja_atuante_id).toBe(LOJA_ID_CANAIS_VIRTUAL)

    const casadoRetaguarda = casarColaboradorPorNome('Analista Central Retaguarda', colaboradores)
    expect(casadoRetaguarda?.id).toBe('colab_retaguarda_1')
    expect(casadoRetaguarda?.loja_atuante_id).toBe(LOJA_ID_RETAGUARDA_VIRTUAL)
  })
})
