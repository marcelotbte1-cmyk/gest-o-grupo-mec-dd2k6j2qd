// Testes da decisão de preenchimento da linha da matriz por holerites:
// linha zerada com despesa_lancada=true é preenchida e desbloqueada;
// linha com valores reais e despesa_lancada=true continua bloqueada, com motivo.
import { describe, it, expect } from 'vitest'
import type { SalarioMensalItem } from '@/types/salarios'
import { decisãoAplicaçãoHolerite, linhaSalarioZerada } from './salariosMensalUtil'

function linha(parcial: Partial<SalarioMensalItem>): SalarioMensalItem {
  return {
    id: 'r1',
    mes_pagto: '2026-12',
    registro_loja: 'L06',
    loja_atuante: 'L06',
    nome: 'Abraão Silva de Jesus',
    salario_liquido: 0,
    por_fora: 0,
    comissoes: 0,
    vales: 0,
    adiantamento: 0,
    decimo_terceiro: 0,
    vale_transporte: 0,
    cred_pingo: 0,
    alimentacao: 0,
    combustivel: 0,
    pagamento: 0,
    status_pagamento: 'Pendente',
    ratear_retaguarda: false,
    despesa_lancada: false,
    ...parcial,
  }
}

describe('linhaSalarioZerada', () => {
  it('linha toda em 0 é zerada', () => {
    expect(linhaSalarioZerada(linha({}))).toBe(true)
  })

  it('qualquer campo com valor real tira a linha de zerada', () => {
    expect(linhaSalarioZerada(linha({ adiantamento: 9750 }))).toBe(false)
    expect(linhaSalarioZerada(linha({ vale_transporte: 871 }))).toBe(false)
    expect(linhaSalarioZerada(linha({ pagamento: 2654 }))).toBe(false)
  })
})

describe('decisãoAplicaçãoHolerite', () => {
  it('linha sem despesa lançada: sempre permite', () => {
    const d = decisãoAplicaçãoHolerite(linha({ despesa_lancada: false, pagamento: 3000 }))
    expect(d.permitir).toBe(true)
    expect(d.desbloquear).toBeFalsy()
  })

  it('CASO REAL: despesa_lancada=true com linha ZERADA é preenchida e desbloqueada', () => {
    const d = decisãoAplicaçãoHolerite(
      linha({
        despesa_lancada: true,
        despesa_lancada_em: '2026-12-05 19:49:00.000Z',
      }),
    )
    expect(d.permitir).toBe(true)
    expect(d.desbloquear).toBe(true)
    expect(d.motivo).toBeTruthy()
  })

  it('despesa_lancada=true com valores reais continua BLOQUEADA, com motivo', () => {
    const d = decisãoAplicaçãoHolerite(
      linha({
        despesa_lancada: true,
        pagamento: 3200,
        salario_liquido: 2900,
      }),
    )
    expect(d.permitir).toBe(false)
    expect(d.motivo).toContain('despesa já lançada')
  })

  it('valores sujos de imports antigos (adiantamento 9750) também bloqueiam', () => {
    const d = decisãoAplicaçãoHolerite(
      linha({
        despesa_lancada: true,
        adiantamento: 9750,
        vale_transporte: 871,
      }),
    )
    expect(d.permitir).toBe(false)
    expect(d.motivo).toBeTruthy()
  })

  it('despesa_lancada=true com SOMENTE pagamento sujo real bloqueia', () => {
    const d = decisãoAplicaçãoHolerite(
      linha({
        despesa_lancada: true,
        pagamento: 0.01,
      }),
    )
    expect(d.permitir).toBe(false)
  })
})
