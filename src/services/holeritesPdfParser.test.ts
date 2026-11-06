import { describe, it, expect } from 'vitest'
import {
  normalizarTexto,
  limparCnpj,
  normalizarRazaoSocial,
  extrairCompetenciaDeTexto,
  extrairMetadadosPaginaHolerite,
  casarColaboradorPorNome,
  casarLojaPorEmpresa,
} from './holeritesPdfParser'
import type { Colaborador, Loja } from '@/types'

describe('holeritesPdfParser - Funções de Parsing e Heurísticas', () => {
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
})
