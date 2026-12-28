import { describe, it, expect } from 'vitest'
import {
  gerarDatasPeriodo,
  formatarTituloFolha,
  horaParaMinutos,
  minutosParaHora,
  calcularHorasTrabalhadasDia,
  recalcularEValidarGrade,
  obterJornadaDiariaPrevistaMinutos,
} from './pontoCalculos'
import { validarIntervalosCLTGrade } from './pontoIntervaloCLT'
import { formatarDataDDMMAA, extrairApenasDataISO } from './formatters'
import type { PontoLancamentoDiario, PontoLojaHorario, PontoCampanha } from '@/types'

describe('Cálculos e Regras de Folha de Ponto', () => {
  it('deve gerar corretamente o ciclo de 26/mês_ant a 25/mês_atual', () => {
    // Exemplo: Outubro/2026 -> 26/09/2026 a 25/10/2026
    const dias = gerarDatasPeriodo(2026, 10)
    expect(dias[0].dataIso).toBe('2026-09-26')
    expect(dias[dias.length - 1].dataIso).toBe('2026-10-25')
    expect(formatarTituloFolha(2026, 10)).toBe('Folha de Ponto de 26/09 a 25/10')

    // Virada de ano: Janeiro/2027 -> 26/12/2026 a 25/01/2027
    const diasJan = gerarDatasPeriodo(2027, 1)
    expect(diasJan[0].dataIso).toBe('2026-12-26')
    expect(diasJan[diasJan.length - 1].dataIso).toBe('2027-01-25')
    expect(formatarTituloFolha(2027, 1)).toBe('Folha de Ponto de 26/12 a 25/01')
  })

  it('deve calcular jornada prevista para shopping (7h20/dia na prática para 8h) e 6h (6h/dia)', () => {
    // 8h Shopping: 7:20 = 440 minutos
    const prev8hShopping = obterJornadaDiariaPrevistaMinutos('8h', 'SEG', true)
    expect(prev8hShopping).toBe(440)

    // 6h Shopping ou Rua: 6:00 = 360 minutos
    const prev6h = obterJornadaDiariaPrevistaMinutos('6h', 'TER', true)
    expect(prev6h).toBe(360)

    // 8h Rua: Seg a sex 8h (480m) e Sábado reduzido 4h (240m)
    const prev8hRuaSeg = obterJornadaDiariaPrevistaMinutos('8h', 'SEG', false)
    expect(prev8hRuaSeg).toBe(480)
    const prev8hRuaSab = obterJornadaDiariaPrevistaMinutos('8h', 'SAB', false)
    expect(prev8hRuaSab).toBe(240)
  })

  it('deve calcular horas trabalhadas e intervalos (incluindo almoço dividido 2x30min)', () => {
    // 8h com 2 intervalos de 30min: 10:00 as 19:20 com 13:00-13:30 e 16:00-16:30
    const calc = calcularHorasTrabalhadasDia({
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:30',
      intervalo2_saida: '16:00',
      intervalo2_retorno: '16:30',
      saida: '19:20',
    })
    // Bruto: 9h20 (560 min) - 60 min intervalos = 500 min (8h20)
    expect(calc.trabalhadoMinutos).toBe(500)
    expect(calc.intervaloTotalMinutos).toBe(60)
  })

  it('deve acionar validação vermelha para horas extras acima de 2h/dia (>120min)', () => {
    // Shopping 8h (previsto 440min). Se trabalhar 580 min -> crédito de 140 min (>120min limite CLT)
    const lancamentoMock: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '09:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '14:00',
      saida: '19:40', // 10h40 bruto - 1h int = 9h40 trab = 580 min
    }

    const { lancamentosAtualizados, totalAlertasVermelhos } = recalcularEValidarGrade(
      [lancamentoMock],
      '8h',
      true,
    )

    expect(totalAlertasVermelhos).toBeGreaterThan(0)
    const alertas = lancamentosAtualizados[0].inconsistencias || []
    expect(alertas.some((a) => a.tipo === 'extra_excessiva')).toBe(true)
  })

  it('deve aceitar intervalo de 15min em jornada 6h e em turno menor que 6h (mínimo obrigatório é 15min)', () => {
    // Jornada 6h com 15min de intervalo: NÃO deve acusar intervalo_curto
    const lancamento6h: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-02',
      dia_semana: 'SEX',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:15', // 15min de intervalo em regime 6h
      saida: '16:15',
    }
    const res6h = recalcularEValidarGrade([lancamento6h], '6h', true)
    const alertas6h = res6h.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas6h.some((a) => a.tipo === 'intervalo_curto')).toBe(false)

    // Funcionário 8h que trabalhou 4 horas com 15min de intervalo: NÃO deve acusar (turno < 6h, mínimo 15min)
    const lancamentoMenor6hFunc8h: PontoLancamentoDiario = {
      id: '2',
      folha_id: 'f2',
      data: '2026-10-03',
      dia_semana: 'SAB',
      dia_ordem: 2,
      eh_folga: false,
      entrada: '09:00',
      intervalo1_saida: '11:00',
      intervalo1_retorno: '11:15', // 15 minutos de intervalo (mínimo cumprido)
      saida: '13:15', // 4 horas trabalhadas
    }
    const res8h = recalcularEValidarGrade([lancamentoMenor6hFunc8h], '8h', false)
    const alertas8h = res8h.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas8h.some((a) => a.tipo === 'intervalo_curto')).toBe(false)
  })

  it('deve acusar intervalo_curto quando intervalo for menor que 15min (ex: 10min) em jornada curta', () => {
    // Jornada 6h com apenas 10min de intervalo
    const lancamento6h10min: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-02',
      dia_semana: 'SEX',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:10', // apenas 10min de intervalo
      saida: '16:15',
    }
    const res6h = recalcularEValidarGrade([lancamento6h10min], '6h', true)
    const alertas6h = res6h.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas6h.some((a) => a.tipo === 'intervalo_curto')).toBe(true)
    const msg6h = alertas6h.find((a) => a.tipo === 'intervalo_curto')?.mensagem || ''
    expect(msg6h).toBe('Jornada acima de 4 horas: obrigatório pelo menos 15 minutos de intervalo')

    // Funcionário 8h em turno menor que 6h com apenas 10min de intervalo
    const lancamentoMenor6hFunc8h10min: PontoLancamentoDiario = {
      id: '2',
      folha_id: 'f2',
      data: '2026-10-03',
      dia_semana: 'SAB',
      dia_ordem: 2,
      eh_folga: false,
      entrada: '09:00',
      intervalo1_saida: '11:00',
      intervalo1_retorno: '11:10', // apenas 10min de intervalo
      saida: '13:15',
    }
    const res8h = recalcularEValidarGrade([lancamentoMenor6hFunc8h10min], '8h', false)
    const alertas8h = res8h.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas8h.some((a) => a.tipo === 'intervalo_curto')).toBe(true)
  })

  it('deve manter mínimo de 1h (60min) de intervalo para jornada 8h com trabalho de 6h ou mais', () => {
    // 8h com apenas 30min de intervalo (trabalho >= 6h): continua acusando
    const lancamento8h: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-02',
      dia_semana: 'SEX',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:30', // só 30min em regime 8h
      saida: '18:20',
    }

    const res8h = recalcularEValidarGrade([lancamento8h], '8h', true)
    const alertas8h = res8h.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas8h.some((a) => a.tipo === 'intervalo_curto')).toBe(true)
    const msg8h = alertas8h.find((a) => a.tipo === 'intervalo_curto')?.mensagem || ''
    expect(msg8h).toBe('Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo')
  })

  it('jornada de até 4 horas (3h30) sem intervalo NÃO gera validação (regra CLT: até 4h não há intervalo obrigatório)', () => {
    const lancamentoMenor6hSemIntervalo: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-03',
      dia_semana: 'SAB',
      dia_ordem: 2,
      eh_folga: false,
      entrada: '10:00',
      saida: '13:30', // 3h30 trabalhadas e 0min de intervalo
    }
    const res6h = recalcularEValidarGrade([lancamentoMenor6hSemIntervalo], '6h', false)
    const alertas6h = res6h.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas6h.some((a) => a.tipo === 'intervalo_curto')).toBe(false)
  })

  it('EXCEÇÃO 6h: dia de 6h15 trabalhadas com 30min de intervalo NÃO acusa 1h de almoço (caso L01)', () => {
    // Prova do usuário: L01, colaborador 6h, 09:45-16:30 com 11:30-12:00.
    // 6h15 trabalhadas (dia até 7h) + intervalo 30min (>= 15): SEM alerta.
    const lancProva: PontoLancamentoDiario = {
      id: 'p1',
      folha_id: 'f1',
      data: '2026-11-24',
      dia_semana: 'TER',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '09:45',
      intervalo1_saida: '11:30',
      intervalo1_retorno: '12:00',
      saida: '16:30',
    }
    const res = recalcularEValidarGrade([lancProva], '6h', false)
    const alertas = res.lancamentosAtualizados[0].inconsistencias || []
    expect(alertas.some((a) => a.tipo === 'intervalo_curto')).toBe(false)
  })

  it('EXCEÇÃO 6h: dia de 7h30 com 30min de intervalo CONTINUA acusando 1h de almoço', () => {
    // 6h + 30min lanche + 1h extra = 7h30 (acima de 7h): exige 1h de intervalo.
    const lanc7h30: PontoLancamentoDiario = {
      id: 'p2',
      folha_id: 'f1',
      data: '2026-11-25',
      dia_semana: 'QUA',
      dia_ordem: 2,
      eh_folga: false,
      entrada: '09:45',
      intervalo1_saida: '11:30',
      intervalo1_retorno: '12:00',
      saida: '18:00',
    }
    const res = recalcularEValidarGrade([lanc7h30], '6h', false)
    const alertas = res.lancamentosAtualizados[0].inconsistencias || []
    const msg = alertas.find((a) => a.tipo === 'intervalo_curto')?.mensagem || ''
    expect(alertas.some((a) => a.tipo === 'intervalo_curto')).toBe(true)
    expect(msg).toBe('Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo')
  })

  it('deve computar saldos de horas normalmente com intervalo de 15min (impacto natural no saldo)', () => {
    // Jornada 6h: 10:00-16:15 com 15min de intervalo = 6h trabalhadas = saldo 0
    const lanc6h15min: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-02',
      dia_semana: 'SEX',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:15',
      saida: '16:15',
    }
    const res = recalcularEValidarGrade([lanc6h15min], '6h', true)
    const dia = res.lancamentosAtualizados[0]
    expect(dia.horas_trabalhadas_minutos).toBe(360)
    expect(dia.credito_minutos).toBe(0)
    expect(dia.debito_minutos).toBe(0)
    expect(dia.saldo_dia_minutos).toBe(0)

    // Mesma jornada com intervalo maior (30min) = menos horas trabalhadas = débito natural de 15min
    const lanc6h30min: PontoLancamentoDiario = {
      ...lanc6h15min,
      id: '2',
      intervalo1_retorno: '13:30',
      saida: '16:30',
    }
    const res2 = recalcularEValidarGrade([lanc6h30min], '6h', true)
    const dia2 = res2.lancamentosAtualizados[0]
    expect(dia2.horas_trabalhadas_minutos).toBe(360)
    expect(dia2.saldo_dia_minutos).toBe(0)
  })

  it('deve acionar validação vermelha para descanso interjornada menor que 11h', () => {
    const dia1: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '13:00',
      intervalo1_saida: '17:00',
      intervalo1_retorno: '18:00',
      saida: '22:30', // sai às 22h30
    }
    const dia2: PontoLancamentoDiario = {
      id: '2',
      folha_id: 'f1',
      data: '2026-10-02',
      dia_semana: 'SEX',
      dia_ordem: 2,
      eh_folga: false,
      entrada: '08:00', // entra às 08h00 -> descanso = 1h30 + 8h = 9h30 (< 11h)
      intervalo1_saida: '12:00',
      intervalo1_retorno: '13:00',
      saida: '16:20',
    }

    const { lancamentosAtualizados } = recalcularEValidarGrade([dia1, dia2], '8h', true)
    const alertasDia2 = lancamentosAtualizados[1].inconsistencias || []
    expect(alertasDia2.some((a) => a.tipo === 'descanso_interjornada_curto')).toBe(true)
  })

  it('deve acionar validação vermelha se loja de rua abrir domingo/feriado sem campanha', () => {
    const diaDomRua: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-04',
      dia_semana: 'DOM',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '09:00',
      saida: '14:00',
    }

    const { lancamentosAtualizados } = recalcularEValidarGrade(
      [diaDomRua],
      '8h',
      false, // Loja de Rua
      null,
      [], // Sem campanha cadastrada
    )

    const alertas = lancamentosAtualizados[0].inconsistencias || []
    expect(alertas.some((a) => a.tipo === 'rua_dom_sem_campanha')).toBe(true)
  })

  it('BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga deve bloquear a folha', () => {
    // 7 dias consecutivos com trabalho
    const seteDias: PontoLancamentoDiario[] = Array.from({ length: 7 }).map((_, i) => ({
      id: String(i + 1),
      folha_id: 'f1',
      data: `2026-10-0${i + 1}`,
      dia_semana: ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM'][i],
      dia_ordem: i + 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '14:00',
      saida: '18:20',
    }))

    const resultado = recalcularEValidarGrade(seteDias, '8h', true)
    expect(resultado.temBloqueio7Dias).toBe(true)
    expect(resultado.errosBloqueio.length).toBeGreaterThan(0)
  })

  it('deve acumular saldo normal e saldo de domingos/feriados separadamente', () => {
    const diaNormal: PontoLancamentoDiario = {
      id: '1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:20', // trabalhado = 8h20 (500 min). Previsto shopping = 440 min. Crédito = +60 min
    }

    const diaFeriado: PontoLancamentoDiario = {
      id: '2',
      folha_id: 'f1',
      data: '2026-10-12', // 12 de outubro = N. Sra Aparecida
      dia_semana: 'SEG',
      dia_ordem: 2,
      eh_feriado: true,
      eh_folga: false,
      entrada: '12:30',
      intervalo1_saida: '15:00',
      intervalo1_retorno: '16:00',
      saida: '20:00', // trabalhado = 6h30 (390 min)
    }

    const res = recalcularEValidarGrade([diaNormal, diaFeriado], '8h', true)
    expect(res.saldoNormalMinutos).toBe(60) // Crédito normal de +1h
    expect(res.saldoFeriadoMinutos).toBeDefined()
    expect(res.saldoNormalMinutos).not.toBe(res.saldoFeriadoMinutos)
  })

  it('Falta Injustificada: desconta o dia e soma horas para compensar ao CNPJ', () => {
    // Shopping 8h (previsto 440m)
    const diaFaltaInjust: PontoLancamentoDiario = {
      id: 'falta1',
      folha_id: 'f1',
      data: '2026-10-05',
      dia_semana: 'SEG',
      dia_ordem: 1,
      tipo_dia: 'falta_injustificada',
      eh_folga: false,
    }

    const res = recalcularEValidarGrade([diaFaltaInjust], '8h', true)
    const atualizado = res.lancamentosAtualizados[0]
    expect(atualizado.horas_trabalhadas_minutos).toBe(0)
    expect(atualizado.debito_minutos).toBe(440)
    // REGRA DEFINITIVA: falta injustificada NUNCA entra no Banco de Horas
    // (saldo_dia 0) — fica isolada em 'Horas a Descontar'.
    expect(atualizado.saldo_dia_minutos).toBe(0)
    expect(atualizado.horas_compensar_minutos).toBe(440)
    expect(res.saldoNormalMinutos).toBe(0)
    expect(res.saldoHorasCompensarMinutos).toBe(440)
  })

  it('Dia não preenchido não gera débito: futuro, hoje em andamento e hoje em branco ficam zerados com destaque', () => {
    const hoje = new Date()
    const pad2 = (n: number) => String(n).padStart(2, '0')
    const hojeIso = `${hoje.getFullYear()}-${pad2(hoje.getMonth() + 1)}-${pad2(hoje.getDate())}`
    const amanha = new Date(hoje)
    amanha.setDate(amanha.getDate() + 1)
    const amanhaIso = `${amanha.getFullYear()}-${pad2(amanha.getMonth() + 1)}-${pad2(amanha.getDate())}`
    const ontem = new Date(hoje)
    ontem.setDate(ontem.getDate() - 1)
    const ontemIso = `${ontem.getFullYear()}-${pad2(ontem.getMonth() + 1)}-${pad2(ontem.getDate())}`

    // 1) Dia FUTURO: saldo 0 + 'aguardando_preenchimento'
    const resFuturo = recalcularEValidarGrade(
      [
        {
          id: 'fut',
          folha_id: 'f1',
          data: amanhaIso,
          dia_semana: 'SEG',
          dia_ordem: 1,
          tipo_dia: 'trabalho',
          eh_folga: false,
        },
      ],
      '8h',
      true,
    )
    const diaFuturo = resFuturo.lancamentosAtualizados[0]
    expect(diaFuturo.saldo_dia_minutos).toBe(0)
    expect(diaFuturo.debito_minutos).toBe(0)
    expect(
      diaFuturo.inconsistencias?.some(
        (a) => a.tipo === 'aguardando_preenchimento' && a.severidade === 'info',
      ),
    ).toBe(true)
    expect(resFuturo.saldoNormalMinutos).toBe(0)
    expect(resFuturo.saldoHorasCompensarMinutos).toBe(0)

    // 2) HOJE em andamento (entrada batida, saída vazia): saldo 0 + destaque
    const resAndamento = recalcularEValidarGrade(
      [
        {
          id: 'and',
          folha_id: 'f1',
          data: hojeIso,
          dia_semana: 'SEG',
          dia_ordem: 2,
          tipo_dia: 'trabalho',
          eh_folga: false,
          entrada: '09:36',
        },
      ],
      '8h',
      true,
    )
    const diaAndamento = resAndamento.lancamentosAtualizados[0]
    expect(diaAndamento.saldo_dia_minutos).toBe(0)
    expect(diaAndamento.debito_minutos).toBe(0)
    expect(diaAndamento.inconsistencias?.some((a) => a.tipo === 'aguardando_preenchimento')).toBe(
      true,
    )
    expect(resAndamento.saldoNormalMinutos).toBe(0)

    // 3) HOJE em branco (nenhuma batida): saldo 0 + destaque
    const resBranco = recalcularEValidarGrade(
      [
        {
          id: 'brk',
          folha_id: 'f1',
          data: hojeIso,
          dia_semana: 'SEG',
          dia_ordem: 3,
          tipo_dia: 'trabalho',
          eh_folga: false,
        },
      ],
      '8h',
      true,
    )
    const diaBranco = resBranco.lancamentosAtualizados[0]
    expect(diaBranco.saldo_dia_minutos).toBe(0)
    expect(diaBranco.inconsistencias?.some((a) => a.tipo === 'aguardando_preenchimento')).toBe(true)

    // 4) Dia JÁ PASSADO em branco: débito integral isolado em 'Horas a Descontar'
    // (saldo_dia 0 fora do Banco de Horas + alerta vermelho)
    const resVencido = recalcularEValidarGrade(
      [
        {
          id: 'venc',
          folha_id: 'f1',
          data: ontemIso,
          dia_semana: 'SEG',
          dia_ordem: 4,
          tipo_dia: 'trabalho',
          eh_folga: false,
        },
      ],
      '8h',
      true,
    )
    const diaVencido = resVencido.lancamentosAtualizados[0]
    expect(diaVencido.saldo_dia_minutos).toBe(0)
    expect(diaVencido.debito_minutos).toBe(440)
    expect(diaVencido.horas_compensar_minutos).toBe(440)
    expect(
      diaVencido.inconsistencias?.some((a) => a.tipo === 'dia_vencido_sem_preenchimento'),
    ).toBe(true)
    expect(resVencido.saldoNormalMinutos).toBe(0)
    expect(resVencido.saldoHorasCompensarMinutos).toBe(440)
  })

  it('Falta Justificada (Atestado) integral ou parcial por horas: soma trabalhadas + justificadas', () => {
    // Shopping 8h - dia inteiro justificado (prevista 440min em shopping terça-feira, horas_justificadas = 440)
    const diaFaltaJust: PontoLancamentoDiario = {
      id: 'atestado1',
      folha_id: 'f1',
      data: '2026-10-06',
      dia_semana: 'TER',
      dia_ordem: 2,
      tipo_dia: 'falta_justificada',
      tipo_atestado: 'Médico',
      horas_justificadas_minutos: 440,
      atestado_referencia: 'CRM 123456/SP',
      eh_folga: false,
    }

    const res = recalcularEValidarGrade([diaFaltaJust], '8h', true)
    const atualizado = res.lancamentosAtualizados[0]
    expect(atualizado.horas_trabalhadas_minutos).toBe(0)
    expect(atualizado.horas_justificadas_minutos).toBe(440)
    expect(atualizado.debito_minutos).toBe(0)
    expect(atualizado.saldo_dia_minutos).toBe(0)
    expect(atualizado.horas_compensar_minutos).toBe(0)
    expect(res.saldoNormalMinutos).toBe(0)
    expect(res.totalJustificadoMinutos).toBe(440)

    // Falta Justificada PARCIAL: trabalhou 4h (240m) + 4h justificadas (240m) em loja de rua 8h (prevista 480m)
    // 4h trabalhadas + 4h justificadas = 8h completas => saldo 0
    const diaParcial: PontoLancamentoDiario = {
      id: 'atestado_parcial',
      folha_id: 'f1',
      data: '2026-10-07',
      dia_semana: 'QUA',
      dia_ordem: 3,
      tipo_dia: 'falta_justificada',
      tipo_atestado: 'Médico Consulta',
      horas_justificadas_minutos: 240, // 4h justificadas
      entrada: '09:00',
      intervalo1_saida: '11:00',
      intervalo1_retorno: '11:30',
      saida: '13:30', // 4h trabalhadas (240 min)
      eh_folga: false,
    }

    const resParcial = recalcularEValidarGrade([diaParcial], '8h', false)
    const atualizadoParcial = resParcial.lancamentosAtualizados[0]
    expect(atualizadoParcial.horas_trabalhadas_minutos).toBe(240)
    expect(atualizadoParcial.horas_justificadas_minutos).toBe(240)
    expect(atualizadoParcial.debito_minutos).toBe(0)
    expect(atualizadoParcial.credito_minutos).toBe(0)
    expect(atualizadoParcial.saldo_dia_minutos).toBe(0)
    expect(resParcial.saldoNormalMinutos).toBe(0)
    expect(resParcial.totalTrabalhadoMinutos).toBe(240)
    expect(resParcial.totalJustificadoMinutos).toBe(240)
  })

  it('para loja de shopping, domingo trabalhado comum deve ter banco normal e abater folgas normais', () => {
    const lancamentos: PontoLancamentoDiario[] = [
      {
        id: '1',
        folha_id: 'f1',
        data: '2026-10-04T12:00:00.000Z',
        dia_semana: 'DOM',
        dia_ordem: 9,
        eh_feriado: false,
        eh_folga: false,
        entrada: '14:00',
        saida: '21:20',
        intervalo1_saida: '17:00',
        intervalo1_retorno: '18:00',
      },
    ]

    const resShopping = recalcularEValidarGrade(lancamentos, '8h', true)
    expect(resShopping.lancamentosAtualizados[0].banco_tipo).toBe('normal')
    expect(resShopping.saldoNormalMinutos).toBe(-60) // 6h20 trabalhadas (380m) - prevista 7h20 (440m) = -60m
    expect(resShopping.saldoFeriadoMinutos).toBe(0)

    // Para loja de rua na 12/36 (normalização do legado: default vira 12/36),
    // domingo continua banco "feriado" (regra antiga da rua mantida)
    const resRua = recalcularEValidarGrade(lancamentos, '8h', false, null, [
      { id: 'c1', loja_id: 'l1', ano: 2026, data: '2026-10-04', nome_campanha: 'Especial' },
    ])
    expect(resRua.lancamentosAtualizados[0].banco_tipo).toBe('feriado')
    expect(resRua.saldoFeriadoMinutos).not.toBe(0)
    expect(resRua.saldoNormalMinutos).toBe(0)

    // FASE 2 (v0.0.979): na 5x2, domingo trabalhado em loja de RUA é dia COMUM —
    // banco normal, saldo compõe saldoNormalMinutos (igual ao shopping)
    const resRua5x2 = recalcularEValidarGrade(
      lancamentos,
      '8h',
      false,
      null,
      [{ id: 'c1', loja_id: 'l1', ano: 2026, data: '2026-10-04', nome_campanha: 'Especial' }],
      false,
      false,
      undefined,
      '5x2',
    )
    expect(resRua5x2.lancamentosAtualizados[0].banco_tipo).toBe('normal')
    expect(resRua5x2.saldoNormalMinutos).toBe(-60)
    expect(resRua5x2.saldoFeriadoMinutos).toBe(0)
  })

  it('para loja de shopping, feriado trabalhado vai para banco feriado 100%', () => {
    const lancamentos: PontoLancamentoDiario[] = [
      {
        id: '1',
        folha_id: 'f1',
        data: '2026-10-12T12:00:00.000Z',
        dia_semana: 'SEG',
        dia_ordem: 17,
        eh_feriado: true,
        nome_feriado: 'Nossa Senhora Aparecida',
        eh_folga: false,
        entrada: '14:00',
        saida: '22:20',
        intervalo1_saida: '18:00',
        intervalo1_retorno: '19:00',
      },
    ]

    const resShopping = recalcularEValidarGrade(lancamentos, '8h', true)
    expect(resShopping.lancamentosAtualizados[0].banco_tipo).toBe('feriado')
    expect(resShopping.saldoFeriadoMinutos).toBe(0)
    expect(resShopping.saldoNormalMinutos).toBe(0)
  })

  it('para loja de shopping, domingo trabalhado comum gera banco_tipo "normal" e compõe saldoNormalMinutos (não saldoFeriadoMinutos)', () => {
    // Exemplo: Domingo comum trabalhado 8h (480min) numa jornada prevista de 7h20 (440min)
    const domingoShopping: PontoLancamentoDiario = {
      id: 'dom1',
      folha_id: 'f1',
      data: '2026-10-18',
      dia_semana: 'DOM',
      dia_ordem: 23,
      eh_feriado: false,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:00', // 8h trabalhadas (480m)
    }

    const resultado = recalcularEValidarGrade([domingoShopping], '8h', true)
    expect(resultado.lancamentosAtualizados[0].banco_tipo).toBe('normal')
    // 480 min trabalhados - 440 min previstos = +40 min no saldoNormalMinutos
    expect(resultado.saldoNormalMinutos).toBe(40)
    expect(resultado.saldoFeriadoMinutos).toBe(0)
  })

  it('para loja de shopping, feriado trabalhado gera banco_tipo "feriado", jornada prevista 0 e todo tempo trabalhado vira crédito', () => {
    // Feriado trabalhado 8h (480min): banco_tipo 'feriado', prevista = 0, credito = 480, saldo = +480
    const feriadoShopping: PontoLancamentoDiario = {
      id: 'fer1',
      folha_id: 'f1',
      data: '2026-10-12',
      dia_semana: 'SEG',
      dia_ordem: 17,
      eh_feriado: true,
      nome_feriado: 'Nossa Senhora Aparecida',
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:00', // 8h trabalhadas (480m)
    }

    const resultado = recalcularEValidarGrade([feriadoShopping], '8h', true)
    expect(resultado.lancamentosAtualizados[0].banco_tipo).toBe('feriado')
    expect(resultado.lancamentosAtualizados[0].jornada_prevista_minutos).toBe(0)
    expect(resultado.lancamentosAtualizados[0].credito_minutos).toBe(480)
    expect(resultado.lancamentosAtualizados[0].debito_minutos).toBe(0)
    expect(resultado.lancamentosAtualizados[0].saldo_dia_minutos).toBe(480)
    expect(resultado.saldoFeriadoMinutos).toBe(480)
    expect(resultado.saldoNormalMinutos).toBe(0)
  })

  it('para domingo ou feriado trabalhado com menos horas que a jornada cheia, saldo é positivo (sem sinal invertido)', () => {
    // Exemplo: Domingo trabalhado em loja de rua (banco_tipo: feriado) por apenas 4h (240min).
    // Antes gerava 240 - 480 = -240 (sinal invertido). Agora prevista = 0, credito = 240, debito = 0, saldo = +240.
    const campanhas = [
      {
        id: 'c1',
        loja_id: 'l1',
        data: '2026-10-11',
        descricao: 'Campanha',
        ano: 2026,
        nome_campanha: 'Campanha Especial',
      },
    ]
    const domingoTrabalhadoCurto: PontoLancamentoDiario = {
      id: 'dom_curto',
      folha_id: 'f1',
      data: '2026-10-11',
      dia_semana: 'DOM',
      dia_ordem: 16,
      eh_feriado: false,
      eh_folga: false,
      tipo_dia: 'trabalho',
      entrada: '10:00',
      intervalo1_saida: '12:00',
      intervalo1_retorno: '12:30',
      saida: '14:30', // 4h trabalhadas (240m)
    }

    // 12/36 (default normalizado): regra antiga da rua mantida
    const resultado = recalcularEValidarGrade(
      [domingoTrabalhadoCurto],
      '8h',
      false,
      null,
      campanhas,
    )
    const lanc = resultado.lancamentosAtualizados[0]
    expect(lanc.banco_tipo).toBe('feriado')

    // FASE 2 (v0.0.979): na 5x2, domingo de rua é dia COMUM —
    // banco normal, prevista 7h20 (440min), 4h trabalhadas geram DÉBITO de 3h20
    const resultado5x2 = recalcularEValidarGrade(
      [domingoTrabalhadoCurto],
      '8h',
      false,
      null,
      campanhas,
      false,
      false,
      undefined,
      '5x2',
    )
    const lanc5x2 = resultado5x2.lancamentosAtualizados[0]
    expect(lanc5x2.banco_tipo).toBe('normal')
    expect(lanc5x2.jornada_prevista_minutos).toBe(440)
    expect(lanc5x2.horas_trabalhadas_minutos).toBe(240)
    expect(lanc5x2.credito_minutos).toBe(0)
    expect(lanc5x2.debito_minutos).toBe(200)
    expect(lanc5x2.saldo_dia_minutos).toBe(-200)
    expect(resultado5x2.saldoFeriadoMinutos).toBe(0)
    expect(resultado5x2.saldoNormalMinutos).toBe(-200)
    expect(lanc.jornada_prevista_minutos).toBe(0)
    expect(lanc.horas_trabalhadas_minutos).toBe(240)
    expect(lanc.credito_minutos).toBe(240)
    expect(lanc.debito_minutos).toBe(0)
    expect(lanc.saldo_dia_minutos).toBe(240)
    expect(resultado.saldoFeriadoMinutos).toBe(240)
    expect(resultado.saldoNormalMinutos).toBe(0)
  })

  it('FASE 2: na 5x2, FERIADO trabalhado em loja de RUA continua 100% (banco feriado, prevista 0, crédito integral)', () => {
    const feriadoRua: PontoLancamentoDiario = {
      id: 'fer_rua',
      folha_id: 'f1',
      data: '2026-10-12',
      dia_semana: 'SEG',
      dia_ordem: 17,
      eh_feriado: true,
      nome_feriado: 'Nossa Senhora Aparecida',
      eh_folga: false,
      tipo_dia: 'trabalho',
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:00', // 8h trabalhadas (480min)
    }

    const resultado = recalcularEValidarGrade(
      [feriadoRua],
      '8h',
      false,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    const lanc = resultado.lancamentosAtualizados[0]
    expect(lanc.banco_tipo).toBe('feriado')
    expect(lanc.jornada_prevista_minutos).toBe(0)
    expect(lanc.credito_minutos).toBe(480)
    expect(lanc.saldo_dia_minutos).toBe(480)
    expect(resultado.saldoFeriadoMinutos).toBe(480)
    expect(resultado.saldoNormalMinutos).toBe(0)
  })

  it('Folga Compensatória (abate horas): zera horas trabalhadas, debita jornada prevista e conta como dia sem trabalho no bloqueio de 7 dias', () => {
    const lancamentoFolgaComp: PontoLancamentoDiario = {
      id: 'fc1',
      folha_id: 'f1',
      data: '2026-10-06',
      dia_semana: 'TER',
      dia_ordem: 11,
      tipo_dia: 'folga_compensatoria',
      eh_folga: false,
    }

    // Para jornada 8h em loja de rua na terça-feira: prevista = 480min (8h)
    const resultado = recalcularEValidarGrade([lancamentoFolgaComp], '8h', false)
    const lanc = resultado.lancamentosAtualizados[0]
    expect(lanc.tipo_dia).toBe('folga_compensatoria')
    expect(lanc.horas_trabalhadas_minutos).toBe(0)
    expect(lanc.jornada_prevista_minutos).toBe(480)
    expect(lanc.credito_minutos).toBe(0)
    expect(lanc.debito_minutos).toBe(480)
    expect(lanc.saldo_dia_minutos).toBe(-480)
    expect(lanc.horas_compensar_minutos).toBe(0)
    expect(lanc.inconsistencias?.length).toBe(0)
    expect(resultado.saldoNormalMinutos).toBe(-480)

    // Verifica que zera o contador de 7 dias consecutivos
    const dias7ComFolgaComp: PontoLancamentoDiario[] = [
      {
        id: 'd1',
        folha_id: 'f1',
        data: '2026-10-01',
        dia_semana: 'QUI',
        dia_ordem: 6,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '18:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
      },
      {
        id: 'd2',
        folha_id: 'f1',
        data: '2026-10-02',
        dia_semana: 'SEX',
        dia_ordem: 7,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '18:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
      },
      {
        id: 'd3',
        folha_id: 'f1',
        data: '2026-10-03',
        dia_semana: 'SAB',
        dia_ordem: 8,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '14:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '12:30',
      },
      // Dia 4: folga compensatória
      {
        id: 'd4',
        folha_id: 'f1',
        data: '2026-10-04',
        dia_semana: 'DOM',
        dia_ordem: 9,
        tipo_dia: 'folga_compensatoria',
      },
      {
        id: 'd5',
        folha_id: 'f1',
        data: '2026-10-05',
        dia_semana: 'SEG',
        dia_ordem: 10,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '18:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
      },
      {
        id: 'd6',
        folha_id: 'f1',
        data: '2026-10-06',
        dia_semana: 'TER',
        dia_ordem: 11,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '18:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
      },
      {
        id: 'd7',
        folha_id: 'f1',
        data: '2026-10-07',
        dia_semana: 'QUA',
        dia_ordem: 12,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '18:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
      },
      {
        id: 'd8',
        folha_id: 'f1',
        data: '2026-10-08',
        dia_semana: 'QUI',
        dia_ordem: 13,
        tipo_dia: 'trabalho',
        entrada: '09:00',
        saida: '18:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
      },
    ]
    const resBloqueio = recalcularEValidarGrade(dias7ComFolgaComp, '8h', false)
    expect(resBloqueio.temBloqueio7Dias).toBe(false)
  })

  it('escala L6 com folga extra na semana seguinte ao domingo folgado não deve alertar como irregular', () => {
    // Simula ciclo com 5 folgas no mês para funcionário de shopping (incluindo folga extra em dia de semana)
    // Folga extra marcada como eh_folga=true
    const lancamentosMes: PontoLancamentoDiario[] = [
      // Domingo folga
      {
        id: '1',
        folha_id: 'f1',
        data: '2026-10-04',
        dia_semana: 'DOM',
        dia_ordem: 9,
        eh_folga: true,
      },
      // Quarta-feira folga extra na semana seguinte
      {
        id: '2',
        folha_id: 'f1',
        data: '2026-10-07',
        dia_semana: 'QUA',
        dia_ordem: 12,
        eh_folga: true,
      },
    ]

    const resultado = recalcularEValidarGrade(lancamentosMes, '8h', true)
    const inconsistencias = resultado.lancamentosAtualizados.flatMap((l) => l.inconsistencias || [])
    expect(inconsistencias.length).toBe(0)
    expect(resultado.temBloqueio7Dias).toBe(false)
  })

  it('FASE 2b: dois domingos seguidos trabalhados geram alerta domingo sim/domingo não citando a data', () => {
    // Domingos 20/12 e 27/12/2026 (ambos APÓS a vigência da 5x2 em 14/12),
    // ambos TRABALHADOS: o segundo (27/12) quebra a alternância — alerta
    // amarelo no dia 27/12, com a data; alerta em alertaFolgas5x2 e
    // alertasEscalaPorDia; NÃO bloqueia nem gera vermelho.
    const dom13: PontoLancamentoDiario = {
      id: 'dom13',
      folha_id: 'f1',
      data: '2026-12-20',
      dia_semana: 'DOM',
      dia_ordem: 25,
      tipo_dia: 'trabalho',
      eh_folga: false,
      entrada: '09:00',
      saida: '17:00',
    }
    const dom20: PontoLancamentoDiario = {
      id: 'dom20',
      folha_id: 'f1',
      data: '2026-12-27',
      dia_semana: 'DOM',
      dia_ordem: 32,
      tipo_dia: 'trabalho',
      eh_folga: false,
      entrada: '09:00',
      saida: '17:00',
    }

    const res = recalcularEValidarGrade(
      [dom13, dom20],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )

    const mensagens = res.alertaFolgas5x2.filter((m) => m.includes('Domingo sim/domingo não'))
    expect(mensagens.length).toBe(1)
    expect(mensagens[0]).toContain('27/12')

    const porDia = res.alertasEscalaPorDia['2026-12-27'] || []
    expect(porDia.some((m) => m.includes('Domingo sim/domingo não') && m.includes('27/12'))).toBe(
      true,
    )
    // Nada no domingo anterior (a quebra é acusada no segundo)
    expect(
      (res.alertasEscalaPorDia['2026-12-20'] || []).some((m) => m.includes('Domingo sim')),
    ).toBe(false)

    // Aviso amarelo: sem inconsistência vermelha nova de domingo
    const incDom20 = res.lancamentosAtualizados[1].inconsistencias || []
    expect(incDom20.some((i) => i.tipo === 'bloqueio_7_dias')).toBe(false)
  })

  it('FASE 2b: domingos alternados (um trabalhado, um de folga) NÃO geram alerta', () => {
    const dom13: PontoLancamentoDiario = {
      id: 'dom13',
      folha_id: 'f1',
      data: '2026-12-20',
      dia_semana: 'DOM',
      dia_ordem: 25,
      tipo_dia: 'trabalho',
      eh_folga: false,
      entrada: '09:00',
      saida: '17:00',
    }
    const dom20: PontoLancamentoDiario = {
      id: 'dom20',
      folha_id: 'f1',
      data: '2026-12-27',
      dia_semana: 'DOM',
      dia_ordem: 32,
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }

    const res = recalcularEValidarGrade(
      [dom13, dom20],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    expect(res.alertaFolgas5x2.filter((m) => m.includes('Domingo sim/domingo não')).length).toBe(0)
  })

  it('FASE 2b: dois domingos seguidos de folga também quebram a alternância', () => {
    const dom13: PontoLancamentoDiario = {
      id: 'dom13',
      folha_id: 'f1',
      data: '2026-12-20',
      dia_semana: 'DOM',
      dia_ordem: 25,
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }
    const dom20: PontoLancamentoDiario = {
      id: 'dom20',
      folha_id: 'f1',
      data: '2026-12-27',
      dia_semana: 'DOM',
      dia_ordem: 32,
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }

    const res = recalcularEValidarGrade(
      [dom13, dom20],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    const mensagens = res.alertaFolgas5x2.filter((m) => m.includes('Domingo sim/domingo não'))
    expect(mensagens.length).toBe(1)
    expect(mensagens[0]).toContain('27/12')
    expect(mensagens[0]).toContain('de folga')
  })

  it('VIGÊNCIA 14/12/2026: antes dela ainda valia a 6x1 — a 5x2 não acusa "exige 2 folgas" em semanas anteriores, nem alterna domingos', () => {
    // Semanas ANTERIORES à vigência (23/11 e 30/11/2026): semanas de 6x1 com
    // uma só folga — NÃO devem gerar alerta "exige 2 folgas". Domingos 29/11 e
    // 06/12, ambos trabalhados (padrão 6x1), NÃO devem gerar alerta de
    // domingo sim/domingo não. A semana 07–13/12 termina em 13/12 (véspera da
    // vigência): também não acusa. A semana de 14/12 (após a vigência) com uma
    // única folga CONTINUA acusando "exige 2 folgas".
    const mk = (id: string, data: string, diaOrdem: number): PontoLancamentoDiario => {
      const d = new Date(`${data}T12:00:00Z`)
      const diasSemana = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']
      return {
        id,
        folha_id: 'f1',
        data,
        dia_semana: diasSemana[d.getUTCDay()],
        dia_ordem: diaOrdem,
        tipo_dia: 'trabalho' as const,
        eh_folga: false,
      }
    }
    const folga1: PontoLancamentoDiario = {
      ...mk('f1', '2026-11-24', 5),
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }
    const folga2: PontoLancamentoDiario = {
      ...mk('f2', '2026-12-02', 12),
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }
    const folga3: PontoLancamentoDiario = {
      ...mk('f3', '2026-12-09', 15),
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }
    const res = recalcularEValidarGrade(
      [
        // Semana 23–29/11: 1 folga (era 6x1)
        mk('a1', '2026-11-23', 4),
        folga1,
        mk('a3', '2026-11-25', 6),
        // Semana 30/11–06/12: 1 folga (era 6x1)
        mk('b1', '2026-11-30', 7),
        folga2,
        mk('b3', '2026-12-02', 12),
        // Semana 07–13/12: 1 folga (véspera da vigência)
        mk('c1', '2026-12-07', 15),
        folga3,
        mk('c3', '2026-12-09', 17),
        // Semana 14–20/12: APÓS a vigência, 1 folga = acusar "exige 2 folgas"
        mk('d1', '2026-12-14', 21),
        mk('d2', '2026-12-16', 23),
      ],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    // Somente a semana pós-vigência (14/12) acusa
    const acusacoes = res.alertaFolgas5x2.filter((m) => m.includes('exige 2 folgas'))
    expect(acusacoes.length).toBe(1)
    expect(acusacoes[0]).toContain('14/12/2026')
    // Domingos 29/11 e 06/12, ambos trabalhados: SEM alerta de alternância
    expect(res.alertaFolgas5x2.filter((m) => m.includes('Domingo sim/domingo não')).length).toBe(0)
  })

  it('deve formatar data DD/MM/AA sem artefatos de hora (item 1)', () => {
    // Caso clássico do PocketBase retornado com espaço ou T
    expect(formatarDataDDMMAA('2026-10-26 00:00:00.000Z')).toBe('26/10/26')
    expect(formatarDataDDMMAA('2026-09-26T00:00:00.000Z')).toBe('26/09/26')
    expect(formatarDataDDMMAA('2026-10-25')).toBe('25/10/26')
    expect(formatarDataDDMMAA(new Date(Date.UTC(2026, 9, 26)))).toBe('26/10/26')

    // Deve extrair a data ISO sem artefato
    expect(extrairApenasDataISO('2026-10-26 00:00:00.000Z')).toBe('2026-10-26')
    expect(extrairApenasDataISO('2026-09-26T00:00:00.000Z')).toBe('2026-09-26')
  })

  it('funcionário com 8h positivas + folga extra = saldo reduz em 8h', () => {
    // Cenário:
    // Dia 1 (Segunda-feira): trabalhou 16h no dia (jornada prevista 8h = 480min, crédito = +480min, ou seja, +8h positivas)
    // Dia 2 (Terça-feira): folga EXTRA lançada pelo gerente (tipo_dia 'folga' em dia de semana escalado)
    // Esperado: no Dia 2 a folga consome 8h da jornada escalada (-480min),
    // reduzindo o saldo acumulado da folha de +8h (480min) para 0h (0min).
    const lancamentos: PontoLancamentoDiario[] = [
      {
        id: 'd1',
        folha_id: 'f1',
        data: '2026-10-05',
        dia_semana: 'SEG',
        dia_ordem: 1,
        tipo_dia: 'trabalho',
        entrada: '08:00',
        saida: '00:00', // 16h = 960min (sem intervalo aqui p/ cálculo direto)
        horas_trabalhadas_minutos: 960,
      },
      {
        id: 'd2',
        folha_id: 'f1',
        data: '2026-10-06',
        dia_semana: 'TER',
        dia_ordem: 2,
        tipo_dia: 'folga', // folga extra em dia escalado
      },
    ]

    const resultado = recalcularEValidarGrade(lancamentos, '8h', false)
    const dia1 = resultado.lancamentosAtualizados[0]
    const dia2 = resultado.lancamentosAtualizados[1]

    // Dia 1: trabalhou 16h (960 min) contra 8h prevista (480 min) => saldo dia = +480 min (+8h)
    expect(dia1.jornada_prevista_minutos).toBe(480)
    expect(dia1.saldo_dia_minutos).toBe(480)

    // Dia 2: folga extra consome a jornada escalada do dia => saldo dia = -480 min (-8h)
    expect(dia2.jornada_prevista_minutos).toBe(480)
    expect(dia2.debito_minutos).toBe(480)
    expect(dia2.saldo_dia_minutos).toBe(-480)

    // Saldo acumulado: 480 - 480 = 0 (reduz exatamente em 8h na mesma atualização)
    expect(resultado.saldoNormalMinutos).toBe(0)
  })

  it('Três tipos de folga: folga semanal (não abate nada), folga banco horas (abate normal) e folga feriado (abate feriado)', () => {
    const lancamentos: PontoLancamentoDiario[] = [
      // 1. Folga semanal (DSR / descanso previsto na escala): não abate nada
      {
        id: 'f_sem',
        folha_id: 'f1',
        data: '2026-10-06',
        dia_semana: 'TER',
        dia_ordem: 11,
        tipo_dia: 'folga_semanal',
      },
      // 2. Folga banco de horas: abate jornada prevista do banco NORMAL
      {
        id: 'f_banco',
        folha_id: 'f1',
        data: '2026-10-07',
        dia_semana: 'QUA',
        dia_ordem: 12,
        tipo_dia: 'folga_banco_horas',
      },
      // 3. Folga feriado: abate jornada prevista do banco de FERIADOS
      {
        id: 'f_fer',
        folha_id: 'f1',
        data: '2026-10-08',
        dia_semana: 'QUI',
        dia_ordem: 13,
        tipo_dia: 'folga_feriado',
      },
    ]

    const resultado = recalcularEValidarGrade(lancamentos, '8h', false)
    const [lSemanal, lBanco, lFeriado] = resultado.lancamentosAtualizados

    // Folga semanal: saldo zero
    expect(lSemanal.tipo_dia).toBe('folga_semanal')
    expect(lSemanal.eh_folga).toBe(true)
    expect(lSemanal.jornada_prevista_minutos).toBe(0)
    expect(lSemanal.debito_minutos).toBe(0)
    expect(lSemanal.saldo_dia_minutos).toBe(0)

    // Folga banco horas: abate do banco normal (-480min)
    expect(lBanco.tipo_dia).toBe('folga_banco_horas')
    expect(lBanco.eh_folga).toBe(true)
    expect(lBanco.banco_tipo).toBe('normal')
    expect(lBanco.jornada_prevista_minutos).toBe(480)
    expect(lBanco.debito_minutos).toBe(480)
    expect(lBanco.saldo_dia_minutos).toBe(-480)

    // Folga feriado: abate do banco de feriados (-480min)
    expect(lFeriado.tipo_dia).toBe('folga_feriado')
    expect(lFeriado.eh_folga).toBe(true)
    expect(lFeriado.banco_tipo).toBe('feriado')
    expect(lFeriado.jornada_prevista_minutos).toBe(480)
    expect(lFeriado.debito_minutos).toBe(480)
    expect(lFeriado.saldo_dia_minutos).toBe(-480)

    // Saldos consolidados da folha
    expect(resultado.saldoNormalMinutos).toBe(-480)
    expect(resultado.saldoFeriadoMinutos).toBe(-480)
  })

  it('Feriado não trabalhado: prevista 00:00, sem trabalhado, sem crédito/débito, saldo 0 e fora de Horas a Descontar', () => {
    const lancamentos: PontoLancamentoDiario[] = [
      // Dia útil de trabalho normal para dar contraste na semana
      {
        id: 'd1',
        folha_id: 'f1',
        data: '2026-12-23',
        dia_semana: 'QUA',
        dia_ordem: 3,
        tipo_dia: 'trabalho',
        entrada: '10:00',
        intervalo1_saida: '14:00',
        intervalo1_retorno: '15:00',
        saida: '19:00',
      },
      // 25/12: loja de shopping fechada — feriado não trabalhado, sem batidas
      {
        id: 'fnt',
        folha_id: 'f1',
        data: '2026-12-25',
        dia_semana: 'SEX',
        dia_ordem: 5,
        eh_feriado: true,
        nome_feriado: 'Natal',
        tipo_dia: 'feriado_nao_trabalhado',
        feriado_opcao: 'pagar_100',
      },
      // Folga semanal na mesma semana (não interfere no feriado)
      {
        id: 'fs',
        folha_id: 'f1',
        data: '2026-12-27',
        dia_semana: 'DOM',
        dia_ordem: 7,
        tipo_dia: 'folga_semanal',
      },
    ]

    const resultado = recalcularEValidarGrade(lancamentos, '8h', false)
    const diaFeriado = resultado.lancamentosAtualizados.find((l) => l.id === 'fnt')!

    expect(diaFeriado.tipo_dia).toBe('feriado_nao_trabalhado')
    expect(diaFeriado.eh_folga).toBe(false)
    expect(diaFeriado.jornada_prevista_minutos).toBe(0)
    expect(diaFeriado.horas_trabalhadas_minutos).toBe(0)
    expect(diaFeriado.credito_minutos).toBe(0)
    expect(diaFeriado.debito_minutos).toBe(0)
    expect(diaFeriado.saldo_dia_minutos).toBe(0)
    expect(diaFeriado.horas_compensar_minutos).toBe(0)
    expect(diaFeriado.inconsistencias || []).toEqual([])

    // Folha: nada de crédito/débito do dia do feriado nos consolidados
    expect(resultado.totalHorasJustificadasMinutos).toBe(0)
  })

  it('FASE 2c: feriado trabalhado com feriado_opcao folga_extra = folga extra (saldo 0, sem débito, sem inconsistência, conta como folga na semana 5x2)', () => {
    // Feriado TRABALHADO (batidas reais) com escolha 'folga_extra':
    // a folga entra ALÉM das 2 semanais — o dia não exige jornada (saldo 0,
    // sem débito) e a semana NÃO acusa "exige 2 folgas" com apenas 1 folga
    // semanal marcada.
    const feriadoFolgaExtra: PontoLancamentoDiario = {
      id: 'fer_fe',
      folha_id: 'f1',
      data: '2026-10-12',
      dia_semana: 'SEG',
      dia_ordem: 17,
      eh_feriado: true,
      nome_feriado: 'Nossa Senhora Aparecida',
      tipo_dia: 'trabalho',
      eh_folga: false,
      feriado_opcao: 'folga_extra',
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:00',
    }
    // Mesma semana seg–dom (05/10 a 11/10? não — 12/10 é seg da semana 12–18).
    // Companheira de semana: QUARTA 14/10 como ÚNICA folga semanal.
    const folgaSemanal: PontoLancamentoDiario = {
      id: 'fs1',
      folha_id: 'f1',
      data: '2026-10-14',
      dia_semana: 'QUA',
      dia_ordem: 19,
      tipo_dia: 'folga_semanal',
      eh_folga: true,
    }

    const resultado = recalcularEValidarGrade(
      [feriadoFolgaExtra, folgaSemanal],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    const lanc = resultado.lancamentosAtualizados[0]

    // (a) Folga extra: jornada NÃO exigida — saldo 0, sem débito/crédito
    expect(lanc.horas_trabalhadas_minutos).toBe(0)
    expect(lanc.jornada_prevista_minutos).toBe(0)
    expect(lanc.credito_minutos).toBe(0)
    expect(lanc.debito_minutos).toBe(0)
    expect(lanc.saldo_dia_minutos).toBe(0)
    expect(lanc.horas_compensar_minutos).toBe(0)
    expect(lanc.inconsistencias || []).toHaveLength(0)
    // Preserva a escolha gravada
    expect(lanc.feriado_opcao).toBe('folga_extra')
    // Semanas sem alerta de folgas (1 semanal + 1 extra = 2)
    expect(resultado.alertaFolgas5x2.filter((m) => m.includes('exige 2 folgas'))).toHaveLength(0)
    expect(resultado.saldoFeriadoMinutos).toBe(0)
    expect(resultado.saldoNormalMinutos).toBe(0)
    expect(resultado.temBloqueio7Dias).toBe(false)
  })

  it('FASE 2c: feriado trabalhado com feriado_opcao pagar_100 (default) mantém hora diferenciada de feriado (100%)', () => {
    // Mesma batida do teste de folga_extra, mas com a escolha 'pagar_100':
    // o dia segue no cálculo NORMAL do feriado trabalhado — banco 'feriado',
    // jornada prevista 0, crédito integral, saldo +480 no banco de feriados.
    const feriadoPagar: PontoLancamentoDiario = {
      id: 'fer_p100',
      folha_id: 'f1',
      data: '2026-10-12',
      dia_semana: 'SEG',
      dia_ordem: 17,
      eh_feriado: true,
      nome_feriado: 'Nossa Senhora Aparecida',
      tipo_dia: 'trabalho',
      eh_folga: false,
      feriado_opcao: 'pagar_100',
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:00',
    }

    const comOpcao = recalcularEValidarGrade(
      [feriadoPagar],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    const lancOpcao = comOpcao.lancamentosAtualizados[0]
    expect(lancOpcao.banco_tipo).toBe('feriado')
    expect(lancOpcao.jornada_prevista_minutos).toBe(0)
    expect(lancOpcao.credito_minutos).toBe(480)
    expect(lancOpcao.saldo_dia_minutos).toBe(480)
    expect(comOpcao.saldoFeriadoMinutos).toBe(480)

    // SEM a opção gravada (registros antigos): comportamento idêntico ao default
    const { feriado_opcao, ...semOpcao } = feriadoPagar
    void feriado_opcao
    const sem = recalcularEValidarGrade(
      [semOpcao as PontoLancamentoDiario],
      '8h',
      true,
      null,
      [],
      false,
      false,
      undefined,
      '5x2',
    )
    expect(sem.lancamentosAtualizados[0].banco_tipo).toBe('feriado')
    expect(sem.lancamentosAtualizados[0].credito_minutos).toBe(480)
    expect(sem.lancamentosAtualizados[0].saldo_dia_minutos).toBe(480)
    expect(sem.saldoFeriadoMinutos).toBe(480)
  })

  describe('VIGÊNCIA ESCALA 5x2 (14/12/2026) — jornada prevista', () => {
    it('5x2 pós-vigência: jornada 8h prevê 504min (8h24) em QUALQUER dia da semana, inclusive sábado', () => {
      for (const diaSemana of ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM']) {
        // Dia da vigência e dias após
        expect(
          obterJornadaDiariaPrevistaMinutos(
            '8h',
            diaSemana,
            false,
            false,
            false,
            false,
            '5x2',
            '2026-12-14',
          ),
        ).toBe(504)
        expect(
          obterJornadaDiariaPrevistaMinutos(
            '8h',
            diaSemana,
            false,
            false,
            false,
            false,
            '5x2',
            '2026-12-20',
          ),
        ).toBe(504)
        // Sem exceção de sábado: também em shopping
        expect(
          obterJornadaDiariaPrevistaMinutos(
            '8h',
            diaSemana,
            true,
            false,
            false,
            false,
            '5x2',
            '2026-12-15',
          ),
        ).toBe(504)
      }
    })

    it('5x2 pós-vigência: jornada 6h prevê 432min (7h12) em qualquer dia da semana', () => {
      for (const diaSemana of ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM']) {
        expect(
          obterJornadaDiariaPrevistaMinutos(
            '6h',
            diaSemana,
            false,
            false,
            false,
            false,
            '5x2',
            '2026-12-15',
          ),
        ).toBe(432)
        expect(
          obterJornadaDiariaPrevistaMinutos(
            '6h',
            diaSemana,
            true,
            false,
            false,
            false,
            '5x2',
            '2026-12-20',
          ),
        ).toBe(432)
      }
    })

    it('5x2 pré-vigência: mantém a régua antiga da 6x1 (480 dia útil rua / 240 sábado / 440 shopping / 360 para 6h)', () => {
      const dataPre = '2026-12-13' // véspera da vigência
      // 8h loja de rua: dia útil 480 e sábado reduzido 240
      expect(
        obterJornadaDiariaPrevistaMinutos('8h', 'SEG', false, false, false, false, '5x2', dataPre),
      ).toBe(480)
      expect(
        obterJornadaDiariaPrevistaMinutos('8h', 'SAB', false, false, false, false, '5x2', dataPre),
      ).toBe(240)
      // 8h shopping: 440
      expect(
        obterJornadaDiariaPrevistaMinutos('8h', 'SEG', true, false, false, false, '5x2', dataPre),
      ).toBe(440)
      // 6h: 360 (qualquer loja/dia)
      expect(
        obterJornadaDiariaPrevistaMinutos('6h', 'TER', false, false, false, false, '5x2', dataPre),
      ).toBe(360)
      expect(
        obterJornadaDiariaPrevistaMinutos('6h', 'SAB', true, false, false, false, '5x2', dataPre),
      ).toBe(360)
    })

    it('12x36: jornada prevista 720min (12h) inalterada pela vigência da 5x2 (via motor)', () => {
      const dia12x36: PontoLancamentoDiario = {
        id: 'd1236',
        folha_id: 'f1',
        data: '2026-12-20',
        dia_semana: 'DOM',
        dia_ordem: 25,
        tipo_dia: 'trabalho',
        eh_folga: false,
        entrada: '08:00',
        intervalo1_saida: '12:00',
        intervalo1_retorno: '13:00',
        saida: '21:00', // 13h bruto - 1h intervalo = 12h trabalhadas (720min)
      }
      const res = recalcularEValidarGrade(
        [dia12x36],
        '8h',
        false,
        null,
        [],
        false,
        false,
        undefined,
        '12x36',
      )
      const dia = res.lancamentosAtualizados[0]
      expect(dia.jornada_prevista_minutos).toBe(720)
      expect(dia.horas_trabalhadas_minutos).toBe(720)
      expect(dia.credito_minutos).toBe(0)
      expect(dia.debito_minutos).toBe(0)
      expect(dia.saldo_dia_minutos).toBe(0)
    })

    it('motor 5x2 pós-vigência: dia 8h com 8h24 trabalhadas fecha em zero (prevista 504)', () => {
      const dia8h24: PontoLancamentoDiario = {
        id: 'd824',
        folha_id: 'f1',
        data: '2026-12-15',
        dia_semana: 'TER',
        dia_ordem: 20,
        tipo_dia: 'trabalho',
        eh_folga: false,
        entrada: '09:00',
        intervalo1_saida: '13:00',
        intervalo1_retorno: '14:00',
        saida: '18:24', // 9h24 bruto - 1h intervalo = 8h24 (504min)
      }
      const res = recalcularEValidarGrade(
        [dia8h24],
        '8h',
        true,
        null,
        [],
        false,
        false,
        undefined,
        '5x2',
      )
      const dia = res.lancamentosAtualizados[0]
      expect(dia.jornada_prevista_minutos).toBe(504)
      expect(dia.horas_trabalhadas_minutos).toBe(504)
      expect(dia.credito_minutos).toBe(0)
      expect(dia.debito_minutos).toBe(0)
      expect(dia.saldo_dia_minutos).toBe(0)
    })

    it('motor 5x2 pré-vigência: mesmo dia trabalhado 8h24 em sábado de shopping prevê 440 (crédito 64, régua antiga)', () => {
      const diaSabado: PontoLancamentoDiario = {
        id: 'dsab',
        folha_id: 'f1',
        data: '2026-12-12',
        dia_semana: 'SAB',
        dia_ordem: 17,
        tipo_dia: 'trabalho',
        eh_folga: false,
        entrada: '09:00',
        intervalo1_saida: '13:00',
        intervalo1_retorno: '14:00',
        saida: '18:24', // 8h24 trabalhadas
      }
      const res = recalcularEValidarGrade(
        [diaSabado],
        '8h',
        true,
        null,
        [],
        false,
        false,
        undefined,
        '5x2',
      )
      const dia = res.lancamentosAtualizados[0]
      expect(dia.jornada_prevista_minutos).toBe(440)
      expect(dia.credito_minutos).toBe(64)
      expect(dia.saldo_dia_minutos).toBe(64)
    })

    it('motor 5x2 pós-vigência: dia de 6h com 7h12 trabalhadas e 30min de intervalo ACUSA exigência de 1h de almoço', () => {
      // Pós 14/12/2026 a exceção do lanche 15–30min morre na 5x2: a prevista da 6h
      // passa a 7:12 (432min); dia com 7h12 trabalhadas + 30min de lanche cai na
      // faixa "acima de 6h" (7h12 > 7h) e exige 1h de almoço.
      const dia6hLanche: PontoLancamentoDiario = {
        id: 'd6h',
        folha_id: 'f1',
        data: '2026-12-16',
        dia_semana: 'QUA',
        dia_ordem: 21,
        tipo_dia: 'trabalho',
        eh_folga: false,
        entrada: '10:00',
        intervalo1_saida: '13:00',
        intervalo1_retorno: '13:30',
        saida: '18:12', // 8h12 bruto - 30min intervalo = 7h12 trabalhadas (432min)
      }
      const res = recalcularEValidarGrade(
        [dia6hLanche],
        '6h',
        false,
        null,
        [],
        false,
        false,
        undefined,
        '5x2',
      )
      const alertas = res.lancamentosAtualizados[0].inconsistencias || []
      const curto = alertas.find((a) => a.tipo === 'intervalo_curto')
      expect(curto?.severidade).toBe('vermelho')
      expect(curto?.mensagem).toBe(
        'Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo',
      )

      // Mesma validação pelo caminho dos serviços (validarIntervalosCLTGrade),
      // que deriva a data de cada lançamento e passa a escala:
      const bloqueios = validarIntervalosCLTGrade([dia6hLanche], '6h', '5x2')
      expect(bloqueios).toHaveLength(1)
      expect(bloqueios[0].data).toBe('2026-12-16')
      expect(bloqueios[0].mensagem).toBe(
        'Jornada acima de 6 horas: obrigatório no mínimo 1 hora de intervalo',
      )
    })
  })
})
