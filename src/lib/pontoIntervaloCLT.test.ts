import { describe, it, expect } from 'vitest'
import type { PontoLancamentoDiario } from '@/types'
import {
  validarIntervaloCLT,
  validarIntervalosCLTGrade,
  montarMensagemBloqueioIntervalos,
  MSG_INTERVALO_ABAIXO_MINIMO_CLT,
} from './pontoIntervaloCLT'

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

  it('dia com Falta Just. e intervalo de 90min (jornada líquida 5h30) NÃO bloqueia — só aviso amarelo', () => {
    // Caso real: Ana Clara (L11), 02/12 — odontológico abonado 01:30 dentro do intervalo.
    const r = validarIntervaloCLT(
      dia({
        tipo_dia: 'falta_justificada',
        entrada: '08:00',
        intervalo1_saida: '11:00',
        intervalo1_retorno: '12:30',
        saida: '13:30',
        horas_trabalhadas_minutos: 330,
        jornada_prevista_minutos: 360,
        horas_justificadas_minutos: 90,
        tipo_atestado: 'Odontológico',
      }),
      '8h',
    )
    expect(r.bloqueado).toBe(false)
    expect(r.mensagem).toBe('')
    expect(r.aviso).toBe(MSG_INTERVALO_ABAIXO_MINIMO_CLT)
    // Pela grade (o caminho que handleSalvar e o autosave usam): nenhum dia bloqueado.
    const lancJustificado = dia({
      tipo_dia: 'falta_justificada',
      entrada: '08:00',
      intervalo1_saida: '11:00',
      intervalo1_retorno: '12:30',
      saida: '13:30',
      horas_trabalhadas_minutos: 330,
      jornada_prevista_minutos: 360,
      horas_justificadas_minutos: 90,
      tipo_atestado: 'Odontológico',
    })
    expect(validarIntervalosCLTGrade([lancJustificado], '8h')).toHaveLength(0)
  })

  it('dia com atestado e intervalo zero abaixo do mínimo devolve aviso e não bloqueia', () => {
    const r = validarIntervaloCLT(
      dia({
        tipo_dia: 'trabalho',
        tipo_atestado: 'Consulta médica',
        horas_justificadas_minutos: 60,
        entrada: '09:00',
        saida: '14:00',
        horas_trabalhadas_minutos: 300,
        jornada_prevista_minutos: 360,
      }),
      '8h',
    )
    expect(r.bloqueado).toBe(false)
    expect(r.aviso).toBe(MSG_INTERVALO_ABAIXO_MINIMO_CLT)
  })

  it('dia SEM justificativa com jornada acima de 6h e intervalo curto CONTINUA bloqueando', () => {
    const r = validarIntervaloCLT(
      dia({
        tipo_dia: 'trabalho',
        entrada: '08:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '12:30',
        saida: '17:00',
        horas_trabalhadas_minutos: 450,
        jornada_prevista_minutos: 480,
      }),
      '8h',
    )
    expect(r.bloqueado).toBe(true)
    expect(r.mensagem).toBe('Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo')
    expect(r.aviso).toBeNull()
  })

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

describe('ESCALA 5x2 — intervalo intrajornada (regra permanente)', () => {
  it('5x2 caso real 19/12/2026 (15:00–22:30, 30min de intervalo): NÃO bloqueia', () => {
    const lanc = dia({
      data: '2026-12-19',
      entrada: '15:00',
      intervalo1_saida: '19:00',
      intervalo1_retorno: '19:30',
      saida: '22:30',
      horas_trabalhadas_minutos: 420,
      jornada_prevista_minutos: 432,
    })
    const r = validarIntervaloCLT(lanc, '6h', '5x2', '2026-12-19')
    expect(r.bloqueado).toBe(false)
    expect(r.mensagem).toBe('')
    expect(validarIntervalosCLTGrade([lanc], '6h', '5x2')).toHaveLength(0)
  })

  it('5x2 com mais de 7h trabalhadas e intervalo de 30min: continua bloqueado (1h obrigatória)', () => {
    const r = validarIntervaloCLT(
      dia({
        data: '2026-12-19',
        entrada: '15:00',
        intervalo1_saida: '19:00',
        intervalo1_retorno: '19:30',
        saida: '23:00',
        horas_trabalhadas_minutos: 450,
        jornada_prevista_minutos: 432,
      }),
      '6h',
      '5x2',
      '2026-12-19',
    )
    expect(r.bloqueado).toBe(true)
    expect(r.mensagem).toBe('Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo')
  })

  it('jornada 6h em 5x2 pós-vigência: dia com 7h12 trabalhadas e 30min de intervalo ACUSA exigência de 1h de almoço', () => {
    // Pós 14/12/2026 a exceção do lanche 15–30min morre na 5x2: a prevista da 6h
    // passa a 7:12 e o dia com 7h12 trabalhadas cai na faixa "acima de 6h"
    // (7h12 > 7h), exigindo o mínimo CLT geral de 1h de almoço.
    const r = validarIntervaloCLT(
      dia({
        data: '2026-12-16',
        entrada: '10:00',
        intervalo1_saida: '13:00',
        intervalo1_retorno: '13:30',
        saida: '18:12', // 8h12 bruto - 30min intervalo = 7h12 trabalhadas
        horas_trabalhadas_minutos: 432,
        jornada_prevista_minutos: 432,
      }),
      '6h',
      '5x2',
      '2026-12-16',
    )
    expect(r.bloqueado).toBe(true)
    expect(r.mensagem).toBe('Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo')
    expect(r.aviso).toBeNull()

    // Pela grade (caminho dos serviços): o dia entra bloqueado com a mensagem exata
    const bloqueios = validarIntervalosCLTGrade(
      [
        dia({
          data: '2026-12-16',
          entrada: '10:00',
          intervalo1_saida: '13:00',
          intervalo1_retorno: '13:30',
          saida: '18:12',
          horas_trabalhadas_minutos: 432,
          jornada_prevista_minutos: 432,
        }),
      ],
      '6h',
      '5x2',
    )
    expect(bloqueios).toHaveLength(1)
    expect(bloqueios[0].data).toBe('2026-12-16')
    expect(bloqueios[0].mensagem).toBe(
      'Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo',
    )
  })

  it('jornada 6h em 5x2 pós-vigência: com 1h de almoço o dia de 7h12 NÃO bloqueia', () => {
    const r = validarIntervaloCLT(
      dia({
        data: '2026-12-16',
        entrada: '10:00',
        intervalo1_saida: '13:00',
        intervalo1_retorno: '14:00',
        saida: '18:42', // 8h42 bruto - 1h intervalo = 7h42 trabalhadas
        horas_trabalhadas_minutos: 462,
        jornada_prevista_minutos: 432,
      }),
      '6h',
      '5x2',
      '2026-12-16',
    )
    expect(r.bloqueado).toBe(false)
    expect(r.mensagem).toBe('')
  })

  it('jornada 6h em 5x2 PRÉ-vigência: dia de 6h15 com lanche de 30min continua ACEITO (exceção 15–30min ativa)', () => {
    // Mesmo formato do caso real L01 (09:45-16:30 com 11:30-12:00), com data
    // ANTERIOR a 14/12/2026 (mesmo em folha 5x2): a exceção do lanche 15–30min
    // segue ativa para dias de até 7h e NÃO bloqueia.
    const r = validarIntervaloCLT(
      dia({
        data: '2026-11-24',
        entrada: '09:45',
        intervalo1_saida: '11:30',
        intervalo1_retorno: '12:00',
        saida: '16:30', // 6h45 bruto - 30min intervalo = 6h15 trabalhadas
        horas_trabalhadas_minutos: 375,
        jornada_prevista_minutos: 360,
      }),
      '6h',
      '5x2',
      '2026-11-24',
    )
    expect(r.bloqueado).toBe(false)
    expect(r.mensagem).toBe('')

    // E pela grade (caminho dos serviços): nenhum bloqueio
    const bloqueios = validarIntervalosCLTGrade(
      [
        dia({
          data: '2026-11-24',
          entrada: '09:45',
          intervalo1_saida: '11:30',
          intervalo1_retorno: '12:00',
          saida: '16:30',
          horas_trabalhadas_minutos: 375,
          jornada_prevista_minutos: 360,
        }),
      ],
      '6h',
      '5x2',
    )
    expect(bloqueios).toHaveLength(0)
  })
})
