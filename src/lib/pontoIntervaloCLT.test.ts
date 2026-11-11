import { describe, it, expect } from 'vitest'
import type { PontoLancamentoDiario } from '@/types'
import { validarIntervalosCLTGrade, montarMensagemBloqueioIntervalos } from './pontoIntervaloCLT'

function dia(parcial: Partial<PontoLancamentoDiario>): PontoLancamentoDiario {
  return {
    id: '',
    folha_id: '',
    data: '2026-11-10',
    tipo_dia: 'trabalho',
    eh_folga: false,
    eh_feriado: false,
    nome_feriado: '',
    tipo_atestado: '',
    atestado_dias: 0,
    atestado_referencia: '',
    horas_justificadas_minutos: 0,
    horas_compensar_minutos: 0,
    entrada: '',
    intervalo1_saida: '',
    intervalo1_retorno: '',
    intervalo2_saida: '',
    intervalo2_retorno: '',
    saida: '',
    horas_trabalhadas_minutos: 0,
    jornada_prevista_minutos: 0,
    credito_minutos: 0,
    debito_minutos: 0,
    saldo_dia_minutos: 0,
    banco_tipo: 'normal',
    inconsistencias: [],
    justificativa: '',
    ...parcial,
  } as PontoLancamentoDiario
}

describe('validarIntervalosCLTGrade', () => {
  it('dia com 4h sem intervalo salva sem bloqueio (nenhum erro)', () => {
    const r = validarIntervalosCLTGrade([
      dia({
        entrada: '09:00',
        saida: '13:00',
        horas_trabalhadas_minutos: 240,
        jornada_prevista_minutos: 240,
      }),
    ])
    expect(r).toHaveLength(0)
  })

  it('dia com 5h sem intervalo bloqueia com a mensagem de 15 minutos', () => {
    const r = validarIntervalosCLTGrade([
      dia({
        entrada: '09:00',
        saida: '14:00',
        horas_trabalhadas_minutos: 300,
        jornada_prevista_minutos: 300,
      }),
    ])
    expect(r).toHaveLength(1)
    expect(r[0].mensagem).toBe(
      'Jornada acima de 4 horas: obrigatório pelo menos 15 minutos de intervalo',
    )
  })

  it('dia com 8h com intervalo de 30min bloqueia com a mensagem de 1 hora', () => {
    const r = validarIntervalosCLTGrade([
      dia({
        entrada: '08:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '12:30',
        saida: '17:00',
        horas_trabalhadas_minutos: 450,
        jornada_prevista_minutos: 480,
      }),
    ])
    expect(r).toHaveLength(1)
    expect(r[0].mensagem).toBe(
      'Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo',
    )
  })

  it('dia com 8h e 1h de intervalo salva normalmente', () => {
    const r = validarIntervalosCLTGrade([
      dia({
        entrada: '08:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
        saida: '17:00',
        horas_trabalhadas_minutos: 480,
        jornada_prevista_minutos: 480,
      }),
    ])
    expect(r).toHaveLength(0)
  })

  it('jornada exatamente 4h15 com intervalo de 15min não bloqueia', () => {
    const r = validarIntervalosCLTGrade([
      dia({
        entrada: '09:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '12:15',
        saida: '14:15',
        horas_trabalhadas_minutos: 255,
        jornada_prevista_minutos: 255,
      }),
    ])
    expect(r).toHaveLength(0)
  })

  it('folga / falta / dia sem entrada e saída não é avaliado', () => trabalhoNaoAvaliado())

  function trabalhoNaoAvaliado() {
    const casos: Partial<PontoLancamentoDiario>[] = [
      { tipo_dia: 'folga', eh_folga: true, entrada: '09:00', saida: '18:00' },
      { tipo_dia: 'falta_injustificada', entrada: '09:00', saida: '18:00' },
      { entrada: '', saida: '', horas_trabalhadas_minutos: 0 },
    ]
    for (const c of casos) {
      expect(validarIntervalosCLTGrade([dia(c)])).toHaveLength(0)
    }
  }

  it('montarMensagemBloqueioIntervalos lista dia e mensagem exata', () => {
    const msg = montarMensagemBloqueioIntervalos(
      validarIntervalosCLTGrade([
        dia({
          data: '2026-11-10',
          entrada: '09:00',
          saida: '14:00',
          horas_trabalhadas_minutos: 300,
          jornada_prevista_minutos: 300,
        }),
      ]),
    )
    expect(msg).toContain('10/11/2026')
    expect(msg).toContain(
      'Jornada acima de 4 horas: obrigatório pelo menos 15 minutos de intervalo',
    )
  })
})
