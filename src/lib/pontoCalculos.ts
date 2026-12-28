import type {
  PontoLancamentoDiario,
  PontoInconsistencia,
  TipoJornadaPonto,
  PontoLojaHorario,
  PontoCampanha,
} from '@/types'
import { validarIntervaloCLT, MSG_INTERVALO_ABAIXO_MINIMO_CLT } from './pontoIntervaloCLT'
import {
  diaForaDaJanelaContrato,
  rotuloAvisoJanela,
  normalizarLancamentosForaDaJanela,
  type JanelaContrato,
} from './pontoJanelaContrato'

/**
 * Feriados nacionais e estaduais (SP) fixos e móveis comuns
 */
export const FERIADOS_NACIONAIS_FIXOS: Record<string, string> = {
  '01-01': 'Confraternização Universal',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '07-09': 'Revolução Constitucionalista (Feriado Estadual SP)',
  '09-07': 'Independência do Brasil',
  '10-12': 'Nossa Senhora Aparecida (Padroeira do Brasil)',
  '11-02': 'Finados',
  '11-15': 'Proclamação da República',
  '11-20': 'Dia Nacional de Zumbi e da Consciência Negra',
  '12-25': 'Natal',
}

/**
 * Converte string 'HH:mm' para total de minutos desde a meia-noite
 */
export function horaParaMinutos(hora?: string | null): number | null {
  if (!hora || typeof hora !== 'string') return null
  const partes = hora.trim().split(':')
  if (partes.length < 2) return null
  const h = Number.parseInt(partes[0], 10)
  const m = Number.parseInt(partes[1], 10)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

/**
 * Converte minutos para string formatada '±HH:mm' ou 'HH:mm'
 */
export function minutosParaHora(minutos?: number | null, comSinal = false): string {
  if (minutos === null || minutos === undefined) return '00:00'
  const negativo = minutos < 0
  const abs = Math.abs(minutos)
  const horas = Math.floor(abs / 60)
  const mins = abs % 60
  const formatted = `${String(horas).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
  if (comSinal) {
    if (negativo) return `-${formatted}`
    if (minutos > 0) return `+${formatted}`
    return formatted
  }

  return negativo ? `-${formatted}` : formatted
}

/**
 * Feriados móveis de um ano (Páscoa, Carnaval, Sexta-feira Santa, Corpus Christi)
 */
export function obterFeriadosMoveisAno(ano: number): Record<string, string> {
  // Cálculo da Páscoa (algoritmo de Meeus/Jones/Butcher)
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mesPascoa = Math.floor((h + l - 7 * m + 114) / 31) // 3 = Março, 4 = Abril
  const diaPascoa = ((h + l - 7 * m + 114) % 31) + 1

  const pascoaMs = Date.UTC(ano, mesPascoa - 1, diaPascoa, 12, 0, 0)
  const diaMs = 24 * 60 * 60 * 1000

  // Carnaval: terça-feira (-47 dias da Páscoa)
  const carnavalDate = new Date(pascoaMs - 47 * diaMs)
  // Sexta-feira Santa: Paixão de Cristo (-2 dias da Páscoa)
  const sextaSantaDate = new Date(pascoaMs - 2 * diaMs)
  // Corpus Christi: (+60 dias da Páscoa)
  const corpusDate = new Date(pascoaMs + 60 * diaMs)

  const toIso = (d: Date) => {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const dia = String(d.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${dia}`
  }

  return {
    [toIso(carnavalDate)]: 'Carnaval (Feriado/Ponto Facultativo)',
    [toIso(sextaSantaDate)]: 'Sexta-feira Santa (Paixão de Cristo)',
    [toIso(new Date(pascoaMs))]: 'Páscoa',
    [toIso(corpusDate)]: 'Corpus Christi',
  }
}

/**
 * Retorna se a data é feriado (nacional fixo/móvel ou estadual de SP)
 */
export function obterFeriado(dataIso: string): string | null {
  const partes = dataIso.split('-')
  if (partes.length < 3) return null
  const ano = Number.parseInt(partes[0], 10)
  const mesDia = `${partes[1]}-${partes[2]}`

  if (FERIADOS_NACIONAIS_FIXOS[mesDia]) {
    return FERIADOS_NACIONAIS_FIXOS[mesDia]
  }

  if (!Number.isNaN(ano)) {
    const moveis = obterFeriadosMoveisAno(ano)
    if (moveis[dataIso]) {
      return moveis[dataIso]
    }
  }

  return null
}

/**
 * Gera as datas do período de competência 26/mês_anterior até 25/mês_atual.
 * Exemplo: competenciaAno = 2026, competenciaMes = 10 -> 26/09/2026 a 25/10/2026
 */
export function gerarDatasPeriodo(
  competenciaAno: number,
  competenciaMes: number,
): {
  dataIso: string
  diaSemana: string
  diaOrdem: number
  ehFeriado: boolean
  nomeFeriado?: string
}[] {
  const diasDaSemanaAbrev = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB']

  // Mês anterior
  let anoInicio = competenciaAno
  let mesInicio = competenciaMes - 1
  if (mesInicio === 0) {
    mesInicio = 12
    anoInicio -= 1
  }

  const dtInicio = new Date(Date.UTC(anoInicio, mesInicio - 1, 26, 12, 0, 0))
  const dtFim = new Date(Date.UTC(competenciaAno, competenciaMes - 1, 25, 12, 0, 0))

  const resultado: {
    dataIso: string
    diaSemana: string
    diaOrdem: number
    ehFeriado: boolean
    nomeFeriado?: string
  }[] = []

  let cursor = new Date(dtInicio.getTime())
  let ordem = 1

  while (cursor.getTime() <= dtFim.getTime()) {
    const y = cursor.getUTCFullYear()
    const m = String(cursor.getUTCMonth() + 1).padStart(2, '0')
    const d = String(cursor.getUTCDate()).padStart(2, '0')
    const dataIso = `${y}-${m}-${d}`
    const diaSemanaIndex = cursor.getUTCDay()
    const feriado = obterFeriado(dataIso)

    resultado.push({
      dataIso,
      diaSemana: diasDaSemanaAbrev[diaSemanaIndex],
      diaOrdem: ordem++,
      ehFeriado: Boolean(feriado),
      nomeFeriado: feriado || undefined,
    })

    cursor = new Date(cursor.getTime() + 24 * 60 * 60 * 1000)
  }

  return resultado
}

/**
 * Formata o título da folha de ponto no padrão exigido: "Folha de Ponto 26/MM a 25/MM"
 */
export function formatarTituloFolha(
  competenciaAno: number,
  competenciaMes: number,
  diaInicio: number = 26,
  diaFim: number = 25,
): string {
  let mesAnterior = competenciaMes - 1
  if (mesAnterior === 0) mesAnterior = 12
  const mmAnt = String(mesAnterior).padStart(2, '0')
  const mmAtual = String(competenciaMes).padStart(2, '0')
  return `Folha de Ponto de ${String(diaInicio).padStart(2, '0')}/${mmAnt} a ${String(diaFim).padStart(2, '0')}/${mmAtual}`
}

/**
 * Determina a jornada diária padrão prevista em minutos para o dia
 *
 * Conforme requisitos:
 * - 8h (44h/sem):
 *   * shopping: na prática 7h20 por dia (440 min) compensando o sábado
 *   * rua: seg-sex 8h (480 min) e sábado reduzido 4h (240 min) = total 44h
 *   * rua com ponto_jornada_440 (ex.: L08): 7h20 (440 min) em TODOS os dias
 *     seg–sáb — 6 × 440 = 2640 = 44h semanais. Sobrepõe a regra de rua e a
 *     exceção de sábado sem limite (ponto_sabado_sem_limite deixa de ser usado
 *     para jornada na loja com esta flag).
 * - 6h (36h/sem): 6h por dia (360 min)
 */
export function obterJornadaDiariaPrevistaMinutos(
  tipoJornada: TipoJornadaPonto,
  diaSemana: string,
  ehShopping: boolean,
  ehFolgaOuFeriadoSemEscala = false,
  sabadoSemLimite4h = false,
  jornada440 = false,
  escala?: EscalaPonto,
  dataIso?: string,
): number {
  if (ehFolgaOuFeriadoSemEscala) return 0

  // ESCALA 5x2 (vigência 14/12/2026): 42h semanais ÷ 5 dias = 8:24 (504 min)
  // para jornada '8h' e 36h ÷ 5 = 7:12 (432 min) para jornada '6h', em QUALQUER
  // dia da semana (as folgas da 5x2 rotacionam — sem exceção de sábado).
  // Datas ANTERIORES à vigência mantêm a régua antiga da 6x1 mesmo em folha 5x2;
  // a 12/36 (720 min) é tratada antes pelo motor e não passa por aqui.
  const dataApenas = (dataIso || '').split(/[T\s]/)[0]
  if (normalizarEscalaPonto(escala) === '5x2' && dataApenas && dataApenas >= VIGENCIA_ESCALA_5X2) {
    if (tipoJornada === '6h') return JORNADA_DIARIA_5X2_6H_MINUTOS
    if (tipoJornada === '8h') return JORNADA_DIARIA_5X2_8H_MINUTOS
    // demais (ex.: '4h'): mantém a régua antiga
  }

  if (tipoJornada === '6h') {
    return 6 * 60 // 360 min
  }

  // 8h — loja de rua com jornada 440 (ex.: L08): 7h20/dia seg–sáb, em todos os
  // dias úteis da escala (segunda a sábado), sem exceção de sábado.
  if (jornada440 && !ehShopping) {
    return 7 * 60 + 20 // 440 min
  }

  // 8h
  if (ehShopping) {
    // Shopping 8h trabalha na prática 7:20/dia (440 min)
    return 7 * 60 + 20 // 440 min
  }

  // Loja de rua 8h: sábado reduzido (4h = 240m), seg a sex 8h (480m).
  // Exceção configurável (ponto_sabado_sem_limite na loja, ex.: L08 que abre
  // sábado até 21h): sábado com jornada cheia de 8h (480 min), sem redução.
  if (diaSemana === 'SAB') {
    return sabadoSemLimite4h ? 8 * 60 : 4 * 60
  }
  return 8 * 60 // 480 min
}

/**
 * Calcula tempo trabalhado em minutos a partir das batidas do dia
 */
export function calcularHorasTrabalhadasDia(lanc: Partial<PontoLancamentoDiario>): {
  trabalhadoMinutos: number
  intervaloTotalMinutos: number
  incompleto: boolean
} {
  const e = horaParaMinutos(lanc.entrada)
  const s = horaParaMinutos(lanc.saida)

  if (e === null || s === null) {
    return { trabalhadoMinutos: 0, intervaloTotalMinutos: 0, incompleto: Boolean(e || s) }
  }

  let brutoMinutos = s - e
  if (brutoMinutos < 0) {
    // Virada de noite (ex: 22h até 02h)
    brutoMinutos += 24 * 60
  }

  let intervaloMinutos = 0

  // Intervalo 1
  const i1s = horaParaMinutos(lanc.intervalo1_saida)
  const i1r = horaParaMinutos(lanc.intervalo1_retorno)
  if (i1s !== null && i1r !== null) {
    let dur = i1r - i1s
    if (dur < 0) dur += 24 * 60
    intervaloMinutos += dur
  }

  // Intervalo 2 (para almoço dividido em 2 períodos de 30min)
  const i2s = horaParaMinutos(lanc.intervalo2_saida)
  const i2r = horaParaMinutos(lanc.intervalo2_retorno)
  if (i2s !== null && i2r !== null) {
    let dur = i2r - i2s
    if (dur < 0) dur += 24 * 60
    intervaloMinutos += dur
  }

  const trabalhado = Math.max(0, brutoMinutos - intervaloMinutos)
  return {
    trabalhadoMinutos: trabalhado,
    intervaloTotalMinutos: intervaloMinutos,
    incompleto: false,
  }
}

/**
 * Validação completa de uma grade mensal de lançamentos diários:
 * - Validações VERMELHAS:
 *   * Mais de 2h extras no dia (> prevista + 120min)
 *   * Intervalo menor que 1h (8h) ou 30min (6h) em dias trabalhados
 *   * Descanso interjornada menor que 11h entre a saída de um dia e a entrada do seguinte
 *   * Loja de rua com batidas em domingo/feriado sem campanha cadastrada
 * - BLOQUEIO ABSOLUTO PARCIAL:
 *   * a partir do 7º dia consecutivo sem folga: o dia em diante fica TRANCADO
 *     (não salva), mas os dias ANTERIORES ao 7º consecutivo seguem salvando
 *     normalmente — o bloqueio nunca impede o salvamento da folha inteira.
 */
/**
 * Tipos de escala da folha de ponto por loja (vigência 14/12/2026).
 * - '5x2': 42h/semana, 8h24/dia (jornada 8h), 07:12/dia (jornada 6h), semana
 *   contada de SEGUNDA a DOMINGO com 2 folgas e máximo 5 dias diretos. FASE 2
 *   (v0.0.979, vigência 14/12/26): FERIADO é o ÚNICO dia com hora 100%, tanto em
 *   loja de RUA quanto de shopping — domingo trabalhado de loja de rua é DIA
 *   COMUM (regra antiga rua = domingo + feriado revogada).
 * - '12x36': jornada de 12h com folga no dia seguinte (3 dias numa semana, 4 na
 *   outra; janela de 2 semanas = 84h, média 42h semanais). Domingo e feriado são
 *   DIA COMUM — sem hora extra 100% nem folga compensatória, mesmo em loja de rua.
 * - '6x1': DEIXOU DE EXISTIR como opção de escala da folha — mantido apenas como
 *   valor legado em chamadas antigas e SEMPRE tratado como '12x36'.
 */
export type EscalaPonto = '5x2' | '6x1' | '12x36'

/** Semana da 5x2 é contada de SEGUNDA a DOMINGO. SEG=1 ... DOM=0 (getDay). */
export const DIAS_SEMANA_5X2 = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM'] as const

/** 42h semanais em minutos. */
export const JORNADA_SEMANAL_5X2_MINUTOS = 42 * 60
/** 8h24 diárias em minutos (42h ÷ 5). */
export const JORNADA_DIARIA_5X2_8H_MINUTOS = 504
/** 07:12 diárias em minutos (36h ÷ 5, jornada 6h na 5x2). */
export const JORNADA_DIARIA_5X2_6H_MINUTOS = 432
/** Máximo de dias diretos na 5x2 (do 6º dia em diante é bloqueio). */
export const MAX_DIAS_DIRETOS_5X2 = 5
/** Folgas obrigatórias por semana seg–dom na 5x2. */
export const FOLGAS_SEMANAIS_5X2 = 2
/** Data (YYYY-MM-DD) em que a escala 5x2 entra em vigor: antes disso valia a
 *  6x1 (1 folga semanal), logo as regras da 5x2 NÃO se aplicam a dias anteriores. */
export const VIGENCIA_ESCALA_5X2 = '2026-12-14'

/** Jornada diária cheia da 12/36: 12h (720 min). */
export const JORNADA_DIARIA_12X36_MINUTOS = 12 * 60
/** Janela de contagem da 12/36: 2 semanas (14 dias) = 84h (7 jornadas de 12h). */
export const JANELA_12X36_DIAS = 14
export const JANELA_12X36_TOTAL_MINUTOS = 84 * 60
/** Almoço da 12/36: mínimo 1h (CLT) e máximo 2h. */
export const ALMOCO_MAX_12X36_MINUTOS = 2 * 60

/**
 * Normaliza a escala da folha: '6x1' (legado — a escala deixou de existir em
 * 14/12/2026) e valores vazios/ausentes viram '12x36' (padrão das lojas sem
 * escala marcada). Somente '5x2' permanece distinto.
 */
export function normalizarEscalaPonto(escala?: string | null): '5x2' | '12x36' {
  return escala === '5x2' ? '5x2' : '12x36'
}

/** True quando a data ISO (YYYY-MM-DD) cai num domingo. */
export function ehDomingoIso(dataIso: string): boolean {
  const partes = (dataIso || '').split('-')
  if (partes.length < 3) return false
  const d = new Date(Date.UTC(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]), 12))
  return d.getUTCDay() === 0
}

/** True quando a data ISO (YYYY-MM-DD) cai num domingo: usado pela 5x2 (mulheres: domingo sim, domingo não). */
export function ehDomingoDataIso(dataIso: string): boolean {
  return ehDomingoIso(dataIso)
}

/** Identifica se a data é um domingo (5x2) a partir da data ISO da grade. */
export function ehDomingo5x2(dataIso: string): boolean {
  return ehDomingoIso(dataIso)
}

/** Semana seg–dom que contém a data ISO: retorna {inicio,fim} em YYYY-MM-DD.
 *  Aceita também datetime ('YYYY-MM-DDTHH:mm:ss...' ou 'YYYY-MM-DD HH:mm'),
 *  truncando o sufixo de hora antes de validar — data vazia/inválida devolve
 *  null e TODO chamador trata (nunca lança). */
export function semanaSegDomDe(dataIso: string): { inicio: string; fim: string } | null {
  const partes = (dataIso || '').split(/[T\s]/)[0].split('-')
  if (partes.length < 3) return null
  const d = new Date(Date.UTC(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]), 12))
  // GUARDA de formatação (não altera cálculo): data inválida/vazia não pode
  // chegar a toISOString() — lançaria RangeError 'Invalid time value' e
  // derrubaria a folha inteira. Devolve null e o chamador trata.
  if (isNaN(d.getTime())) return null
  const desloc = (d.getUTCDay() + 6) % 7 // 0=seg ... 6=dom
  const inicio = new Date(d.getTime() - desloc * 24 * 60 * 60 * 1000)
  const fim = new Date(inicio.getTime() + 6 * 24 * 60 * 60 * 1000)
  const iso = (x: Date) => x.toISOString().split('T')[0]
  return { inicio: iso(inicio), fim: iso(fim) }
}

/**
 * FASE 2c (regra 3, parte 2): dia de FERIADO TRABALHADO cujo feriado_opcao é
 * 'folga_extra' vira FOLGA EXTRA no motor — conta como folga nas regras semanais
 * da 5x2 (não acusa excesso de dias) e não exige jornada naquele dia (saldo 0).
 * A opção 'pagar_100' (default) mantém o dia no cálculo normal do feriado
 * trabalhado com hora diferenciada (banco 'feriado', 100%).
 */
export function ehFolgaExtraFeriadoDe(item: PontoLancamentoDiario): boolean {
  return Boolean(item.eh_feriado) && !item.eh_folga && item.feriado_opcao === 'folga_extra'
}

/**
 * Regras da semana seg–dom da escala 5x2 sobre a grade:
 * - 2 folgas OBRIGATÓRIAS dentro da semana seg–dom;
 * - máximo 5 dias diretos (6º dia direto é bloqueio);
 * - DOMINGO SIM / DOMINGO NÃO (FASE 2b): o padrão de domingos deve ALTERNAR —
 *   um domingo trabalhado, o próximo de folga. Dois domingos seguidos
 *   trabalhados ou dois seguidos de folga geram alerta citando a data do
 *   domingo que quebra o padrão.
 * Lançamentos anteriores à vigência da 5x2 (VIGENCIA_ESCALA_5X2) são IGNORADOS:
 * antes de 14/12/2026 ainda valia a 6x1 (1 folga semanal).
 * Retorna os avisos (severidade 'aviso' — alerta amarelo) para anexar na grade.
 */
export function validarRegrasSemanais5x2(
  lancamentos: PontoLancamentoDiario[],
  sexoColaborador?: string | null,
): { dia: PontoLancamentoDiario; mensagem: string }[] {
  const avisos: { dia: PontoLancamentoDiario; mensagem: string }[] = []
  if (!lancamentos || lancamentos.length === 0) return avisos

  // VIGÊNCIA DA 5x2 (14/12/2026): antes dessa data ainda valia a 6x1 (1 folga
  // semanal), então lançamentos anteriores à vigência NÃO participam das regras
  // da 5x2 — nem na contagem de folgas por semana nem no padrão de domingos.
  // Semana parcial na fronteira: só os dias a partir de 14/12 contam.
  const lancamentosVigencia = lancamentos.filter((item) => {
    const data = item.data ? String(item.data).split(/[T\s]/)[0] : ''
    return Boolean(data) && data >= VIGENCIA_ESCALA_5X2
  })
  if (lancamentosVigencia.length === 0) return avisos

  // agrupa por semana seg–dom
  const semanas = new Map<string, PontoLancamentoDiario[]>()
  for (const item of lancamentosVigencia) {
    const data = item.data ? String(item.data).split(/[T\s]/)[0] : ''
    if (!data) continue
    const sem = semanaSegDomDe(data)
    if (!sem) continue
    const lista = semanas.get(sem.inicio) || []
    lista.push(item)
    semanas.set(sem.inicio, lista)
  }

  void sexoColaborador

  for (const [inicioSemana, dias] of semanas) {
    // FASE 2c (regra 3, parte 2): dia de FERIADO TRABALHADO com escolha
    // 'folga_extra' entra como folga EXTRA — além das 2 semanais obrigatórias.
    // A semana com essa folga extra deixa de acusar "exige 2 folgas" (a folga
    // extra soma na contagem) e o dia não é exigido como jornada (já é folga).
    const folgas = dias.filter(
      (d) => d.eh_folga || d.tipo_dia === 'folga_semanal' || ehFolgaExtraFeriadoDe(d),
    )
    if (folgas.length < FOLGAS_SEMANAIS_5X2) {
      const alvo = dias[0]
      if (alvo) {
        // Rótulo da semana: usa a CHAVE do agrupamento (inicio ISO já calculado e
        // validado) — NUNCA recalcula a semana a partir de alvo.data bruto, que
        // pode carregar sufixo de hora (ex.: '2026-12-15T03:00:00.000Z') e
        // devolver null → 'a semana de undefined exige 2 folgas'. Fallback: as
        // datas reais dos dias da semana; se nada for determinável, omite o
        // trecho em vez de imprimir 'undefined'.
        const semAlvo = semanaSegDomDe(inicioSemana)
        const inicioFmt =
          (semAlvo?.inicio || '').split('-').reverse().join('/') ||
          (alvo.data || '').split(/[T\s]/)[0].split('-').reverse().join('/')
        const trechoSemana = inicioFmt ? ` a semana de ${inicioFmt}` : ' a semana'
        avisos.push({
          dia: alvo,
          mensagem: `Escala 5x2:${trechoSemana} exige 2 folgas (encontradas: ${folgas.length}).`,
        })
        void DIAS_SEMANA_5X2
      }
    }
  }

  // DOMINGO SIM / DOMINGO NÃO (FASE 2b): compara cada domingo com o domingo
  // anterior da grade (ambos PRESENTES na folha). Estado de cada domingo:
  // 'folga' (eh_folga/tipo folga_semanal) ou 'trabalhado' (batidas/horas) —
  // domingo sem marcação definível (em branco/aguardando) NÃO participa, para
  // não acusar quebra onde ainda não há informação. Dois domingos consecutivos
  // no MESMO estado quebram a alternância: avisa no SEGUNDO deles, citando a
  // data (DD/MM) — alerta amarelo, sem bloquear o salvamento.
  const domingosOrdenados = [...lancamentosVigencia]
    .filter((d) => ehDomingo5x2(d.data || ''))
    .sort((a, b) =>
      String(a.data).split(/[T\s]/)[0].localeCompare(String(b.data).split(/[T\s]/)[0]),
    )
  const estadoDomingo = (d: PontoLancamentoDiario): 'folga' | 'trabalhado' | null => {
    if (d.eh_folga || d.tipo_dia === 'folga_semanal') return 'folga'
    if (
      d.tipo_dia === 'trabalho' &&
      !d.eh_folga &&
      ((d.horas_trabalhadas_minutos || 0) > 0 || (d.entrada && d.saida))
    ) {
      return 'trabalhado'
    }
    return null
  }
  for (let i = 1; i < domingosOrdenados.length; i++) {
    const anterior = estadoDomingo(domingosOrdenados[i - 1])
    const atual = estadoDomingo(domingosOrdenados[i])
    if (!anterior || !atual || anterior !== atual) continue
    const dataDom = String(domingosOrdenados[i].data).split(/[T\s]/)[0]
    const partes = dataDom.split('-')
    const dataFmt = partes.length >= 3 ? `${partes[2]}/${partes[1]}` : dataDom
    avisos.push({
      dia: domingosOrdenados[i],
      mensagem: `Domingo sim/domingo não: o domingo ${dataFmt} quebra o padrão alternado (dois domingos seguidos ${atual === 'trabalhado' ? 'trabalhados' : 'de folga'}).`,
    })
  }

  return avisos
}

/**
 * Valida as janelas de 2 semanas da escala 12/36 sobre a grade mensal.
 * Cada janela completa de 14 dias (alinhada ao início da semana seg–dom da
 * grade) deve ter 7 jornadas de 12h marcadas (84h: 3 numa semana e 4 na outra).
 * Retorna apenas AVISOS (não bloqueiam salvamento) para anexar à grade.
 */
export function validarJanela14Dias12x36(lancamentos: PontoLancamentoDiario[]): string[] {
  const alertas: string[] = []
  if (!lancamentos || lancamentos.length === 0) return alertas

  const datas = lancamentos
    .map((l) => (l.data ? String(l.data).split(/[T\s]/)[0] : ''))
    .filter(Boolean)
  if (datas.length === 0) return alertas

  const porData = new Map<string, PontoLancamentoDiario[]>()
  for (const item of lancamentos) {
    const data = item.data ? String(item.data).split(/[T\s]/)[0] : ''
    if (!data) continue
    const lista = porData.get(data) || []
    lista.push(item)
    porData.set(data, lista)
  }
  datas.sort()
  const primeiraSemana = semanaSegDomDe(datas[0])
  if (!primeiraSemana) return alertas

  const msDia = 24 * 60 * 60 * 1000
  const iso = (d: Date) => d.toISOString().split('T')[0]
  const inicioJanela = new Date(`${primeiraSemana.inicio}T12:00:00Z`).getTime()
  const fimGrade = new Date(`${datas[datas.length - 1]}T12:00:00Z`).getTime()

  for (let t = inicioJanela; t <= fimGrade; t += JANELA_12X36_DIAS * msDia) {
    const iniIso = iso(new Date(t))
    const fimIso = iso(new Date(t + (JANELA_12X36_DIAS - 1) * msDia))
    // só avalia janelas COMPLETAS dentro da grade (bordas cortadas não avisam)
    if (!porData.has(iniIso) || !porData.has(fimIso)) continue

    let diasTrabalho = 0
    for (let d = 0; d < JANELA_12X36_DIAS; d++) {
      const dias = porData.get(iso(new Date(t + d * msDia))) || []
      for (const item of dias) {
        const marcadoTrabalho =
          item.tipo_dia === 'trabalho' &&
          !item.eh_folga &&
          ((item.entrada && item.saida) ||
            (item.horas_trabalhadas_minutos || 0) > 0 ||
            (item.jornada_prevista_minutos || 0) > 0)
        if (marcadoTrabalho) diasTrabalho++
      }
    }
    if (diasTrabalho !== JANELA_12X36_DIAS / 2) {
      alertas.push(
        `Escala 12/36: a janela de 2 semanas de ${iniIso.split('-').reverse().join('/')} a ${fimIso.split('-').reverse().join('/')} tem ${diasTrabalho} dia(s) de trabalho marcados (esperado 7 = 84h: 3 jornadas numa semana e 4 na outra).`,
      )
    }
  }
  return alertas
}

export function recalcularEValidarGrade(
  lancamentos: PontoLancamentoDiario[],
  tipoJornada: TipoJornadaPonto,
  isLojaShopping: boolean,
  horarioConfigLoja?: PontoLojaHorario | null,
  campanhasLoja: PontoCampanha[] = [],
  sabadoSemLimite4h = false,
  jornada440 = false,
  janelaContrato?: JanelaContrato | null,
  escala: EscalaPonto = '6x1',
  sexoColaborador?: string | null,
): {
  lancamentosAtualizados: PontoLancamentoDiario[]
  saldoNormalMinutos: number
  saldoFeriadoMinutos: number
  saldoHorasCompensarMinutos: number
  totalTrabalhadoMinutos: number
  totalJustificadoMinutos: number
  temBloqueio7Dias: boolean
  errosBloqueio: string[]
  totalAlertasVermelhos: number
  indicesBloqueados7Dias: number[]
  alertaFolgas5x2: string[]
  alertasEscala: string[]
  /** Mensagens de escala 5x2 por data ISO (para a coluna Alertas do dia na grade). */
  alertasEscalaPorDia: Record<string, string[]>
} {
  const escalaEfetiva = normalizarEscalaPonto(escala)
  const campanhasDatasSet = new Set(
    campanhasLoja.map((c) => (c.data ? c.data.split(/[T\s]/)[0] : '')),
  )

  // REGRA FORA DO CONTRATO (janela de contrato) prevalece em TODOS os caminhos
  // do motor: quando a janela vem do chamador, os dias fora dela (anterior à
  // admissão ou posterior à rescisão do contrato vigente) já entram zerados e
  // bloqueados (tipo 'afastado', aviso 'Fora do contrato: ...') ANTES do
  // cálculo — nunca falta nem débito, mesmo que o tipo tenha sido mudado depois.
  let gradeEntrada = lancamentos
  if (janelaContrato) {
    gradeEntrada = normalizarLancamentosForaDaJanela(lancamentos, janelaContrato).lancamentos
  }

  // 1. Primeiro passo: cálculo individual de cada dia
  const atualizados: PontoLancamentoDiario[] = gradeEntrada.map((item) => {
    const clone: PontoLancamentoDiario = { ...item, inconsistencias: [] }
    const inconsistencias: PontoInconsistencia[] = []

    const dataApenas = clone.data ? clone.data.split(/[T\s]/)[0] : ''
    // NORMALIZAÇÃO DE DATA (bug do autosave em TODAS as folhas): a data pode
    // chegar do banco com sufixo de hora ('2026-12-15T03:00:00.000Z') e esse
    // valor BRUTO fluía para fora do motor — chave de Map/comparador/agrupamento
    // semanal e a própria linha devolvida ao chamador (autosave, saldos,
    // alertasEscalaPorDia) recebiam a data com hora. Grava de volta na linha a
    // parte só da data (YYYY-MM-DD), com guarda de validade: mesmo dia, sem
    // mudar regra, motor de escala, saldos nem bloqueios.
    if (/^\d{4}-\d{2}-\d{2}$/.test(dataApenas)) {
      clone.data = dataApenas
    }
    const ehDomingo = clone.dia_semana === 'DOM'
    const ehFeriado = Boolean(clone.eh_feriado)
    const ehDomingoOuFeriado = ehDomingo || ehFeriado

    // Normalizar tipo_dia e eh_folga para compatibilidade bidirecional
    let tipoDia = clone.tipo_dia
    if (!tipoDia) {
      tipoDia = clone.eh_folga ? 'folga_semanal' : 'trabalho'
    }
    clone.tipo_dia = tipoDia
    const ehQualquerFolga =
      tipoDia === 'folga' ||
      tipoDia === 'folga_semanal' ||
      tipoDia === 'folga_banco_horas' ||
      tipoDia === 'folga_feriado' ||
      tipoDia === 'folga_compensatoria'
    clone.eh_folga = ehQualquerFolga

    // (A.0) FORA DO CONTRATO — a regra da janela prevalece SOBRE qualquer tipo
    // gravado: dia anterior à admissão ou posterior à rescisão (ou dia que ainda
    // está 'trabalho' carregando o aviso 'Fora do contrato' de um caminho antigo
    // que aplicava o aviso sem converter o tipo) vira 'afastado' com jornada 0,
    // débito 0, horas_compensar 0 e SEM inconsistência de falta — em nenhum
    // caminho do motor (carga, recálculo ao vivo, reabertura RH/Admin, troca de
    // tipo) um dia fora do contrato gera falta injustificada.
    const foraContrato =
      (janelaContrato && diaForaDaJanelaContrato(dataApenas, janelaContrato)) ||
      (tipoDia !== 'afastado' && (clone.justificativa || '').startsWith('Fora do contrato'))
    if (foraContrato) {
      clone.tipo_dia = 'afastado'
      clone.eh_folga = false
      clone.entrada = ''
      clone.intervalo1_saida = ''
      clone.intervalo1_retorno = ''
      clone.intervalo2_saida = ''
      clone.intervalo2_retorno = ''
      clone.saida = ''
      clone.horas_trabalhadas_minutos = 0
      clone.jornada_prevista_minutos = 0
      clone.credito_minutos = 0
      clone.debito_minutos = 0
      clone.saldo_dia_minutos = 0
      clone.horas_justificadas_minutos = 0
      clone.horas_compensar_minutos = 0
      clone.inconsistencias = []
      clone.justificativa = janelaContrato
        ? rotuloAvisoJanela(dataApenas, janelaContrato) || 'Fora do contrato'
        : clone.justificativa || 'Fora do contrato'
      return clone
    }

    // Determinar banco_tipo padrão para o dia
    // ESCALA 12/36: domingo e feriado são DIA COMUM — trabalho neles NÃO gera
    // hora extra 100% nem folga compensatória (banco normal sempre), também em
    // loja de rua (premissa 12/36 nº 4 vence as regras de rua do 5x2).
    // FASE 2 (v0.0.979, vigência 14/12/26): na 5x2 o FERIADO é o ÚNICO dia com
    // 100% — tanto em loja de shopping quanto em loja de RUA. Domingo trabalhado
    // em loja de rua deixa de ser dia diferenciado e passa a ser DIA COMUM
    // (regra antiga rua = domingo + feriado revogada). A 12/36 não muda nada.
    let bancoTipo: 'normal' | 'feriado' = 'normal'
    if (escalaEfetiva === '12x36') {
      bancoTipo = 'normal'
    } else {
      bancoTipo = ehFeriado ? 'feriado' : 'normal'
    }
    clone.banco_tipo = bancoTipo

    // Jornada prevista padrão caso fosse dia trabalhado comum.
    // Na 12/36 todo dia trabalhado prevê 12h (720 min), independentemente do
    // tipo de loja ou dia da semana; a janela de 2 semanas soma 84h.
    const previstaPadrao =
      escalaEfetiva === '12x36'
        ? JORNADA_DIARIA_12X36_MINUTOS
        : obterJornadaDiariaPrevistaMinutos(
            tipoJornada,
            clone.dia_semana,
            isLojaShopping,
            false,
            sabadoSemLimite4h,
            jornada440,
            // ESCALA 5x2 + DATA: régua 8:24/7:12 só a partir da vigência 14/12/2026.
            escalaEfetiva,
            clone.data,
          )

    // (A) TRÊS TIPOS DE FOLGA + LEGADOS:
    // 1. Folga semanal ('folga_semanal' ou legado 'folga' regular): descanso previsto na escala, NÃO abate nada (saldo zero).
    // 2. Folga banco horas ('folga_banco_horas' ou legado 'folga_compensatoria' / folga extra): abate da jornada prevista do banco NORMAL de horas (-previstaPadrao, banco_tipo='normal').
    // 3. Folga feriado ('folga_feriado'): folga concedida compensando feriado trabalhado, abate da jornada prevista do banco de FERIADOS (-previstaPadrao, banco_tipo='feriado').
    if (ehQualquerFolga) {
      clone.horas_trabalhadas_minutos = 0
      clone.horas_compensar_minutos = 0
      clone.inconsistencias = []

      const ehDomingoOuSemEscala = ehDomingo || previstaPadrao === 0

      // Se for explicitamente 'folga_banco_horas' OU 'folga_compensatoria'
      if (tipoDia === 'folga_banco_horas' || tipoDia === 'folga_compensatoria') {
        const jornadaAbate = previstaPadrao > 0 ? previstaPadrao : tipoJornada === '6h' ? 360 : 480
        clone.banco_tipo = 'normal'
        clone.jornada_prevista_minutos = jornadaAbate
        clone.credito_minutos = 0
        clone.debito_minutos = jornadaAbate
        clone.saldo_dia_minutos = -jornadaAbate
        return clone
      }

      // Se for explicitamente 'folga_feriado'
      if (tipoDia === 'folga_feriado') {
        const jornadaAbate = previstaPadrao > 0 ? previstaPadrao : tipoJornada === '6h' ? 360 : 480
        clone.banco_tipo = 'feriado'
        clone.jornada_prevista_minutos = jornadaAbate
        clone.credito_minutos = 0
        clone.debito_minutos = jornadaAbate
        clone.saldo_dia_minutos = -jornadaAbate
        return clone
      }

      // Se for 'folga_semanal' ou legado 'folga'
      if (tipoDia === 'folga_semanal') {
        // Folga semanal é descanso previsto: NÃO abate nada do saldo
        clone.jornada_prevista_minutos = 0
        clone.credito_minutos = 0
        clone.debito_minutos = 0
        clone.saldo_dia_minutos = 0
        return clone
      }

      // Legado tipo_dia === 'folga':
      // Se era dia regular sem escala ou domingo, saldo zero; se era dia de trabalho marcado com folga, abatia banco normal.
      if (ehDomingoOuSemEscala) {
        clone.jornada_prevista_minutos = 0
        clone.credito_minutos = 0
        clone.debito_minutos = 0
        clone.saldo_dia_minutos = 0
      } else {
        clone.banco_tipo = 'normal'
        clone.jornada_prevista_minutos = previstaPadrao
        clone.credito_minutos = 0
        clone.debito_minutos = previstaPadrao
        clone.saldo_dia_minutos = -previstaPadrao
      }

      return clone
    }

    // (A.1) AFASTADO (recurso RH: saldo = 0, sem jornada prevista, sem banco de horas, sem inconsistências)
    if (tipoDia === 'afastado') {
      clone.horas_trabalhadas_minutos = 0
      clone.jornada_prevista_minutos = 0
      clone.credito_minutos = 0
      clone.debito_minutos = 0
      clone.saldo_dia_minutos = 0
      clone.horas_compensar_minutos = 0
      clone.inconsistencias = []
      return clone
    }

    // (A.2) FASE 2c — FERIADO TRABALHADO com escolha 'folga_extra' (regra 3, parte 2):
    // o feriado trabalhado vira FOLGA EXTRA — além das 2 folgas semanais
    // obrigatórias. A jornada daquele dia NÃO é exigida: sem batidas exigidas,
    // sem débito, sem saldo, sem inconsistências (tipo_dia continua 'trabalho' e
    // eh_folga continua false, preservando a escolha gravada).
    if (ehFolgaExtraFeriadoDe(clone)) {
      clone.horas_trabalhadas_minutos = 0
      clone.horas_justificadas_minutos = 0
      clone.jornada_prevista_minutos = 0
      clone.credito_minutos = 0
      clone.debito_minutos = 0
      clone.saldo_dia_minutos = 0
      clone.horas_compensar_minutos = 0
      clone.inconsistencias = []
      return clone
    }

    // (B) FALTA JUSTIFICADA POR HORAS (Item 2 do pacote)
    // Permite abono parcial ou integral por horas (ex: 4h trabalhadas + 4h justificadas = 8h completas).
    // Se horas_justificadas_minutos não estiver definido, o padrão é o dia todo (previstaPadrao).
    if (tipoDia === 'falta_justificada') {
      const horasJustificadas =
        clone.horas_justificadas_minutos !== undefined
          ? clone.horas_justificadas_minutos
          : previstaPadrao
      clone.horas_justificadas_minutos = horasJustificadas

      const { trabalhadoMinutos, incompleto } = calcularHorasTrabalhadasDia(clone)
      clone.horas_trabalhadas_minutos = trabalhadoMinutos

      if (incompleto && trabalhadoMinutos > 0) {
        inconsistencias.push({
          tipo: 'horario_incompleto',
          mensagem: 'Horário incompleto (falta entrada ou saída).',
          severidade: 'vermelho',
        })
      }

      // Soma efetivamente trabalhadas + horas justificadas para compor a jornada do dia
      const horasTotaisComposta = trabalhadoMinutos + horasJustificadas
      const jornadaPrevistaCalculada = bancoTipo === 'feriado' ? 0 : previstaPadrao
      clone.jornada_prevista_minutos = jornadaPrevistaCalculada

      if (bancoTipo === 'feriado') {
        clone.credito_minutos = horasTotaisComposta
        clone.debito_minutos = 0
        clone.saldo_dia_minutos = horasTotaisComposta
      } else {
        const diferenca = horasTotaisComposta - jornadaPrevistaCalculada
        if (diferenca >= 0) {
          clone.credito_minutos = diferenca
          clone.debito_minutos = 0
        } else {
          clone.credito_minutos = 0
          clone.debito_minutos = Math.abs(diferenca)
        }
        clone.saldo_dia_minutos = diferenca
      }

      clone.horas_compensar_minutos = 0
      clone.inconsistencias = inconsistencias
      return clone
    }

    // (B.1) FERIADO NÃO TRABALHADO (loja fechada no feriado — shopping 25/12 e
    // 01/01, rua sem campanha): dia sem trabalho que NÃO conta como NADA —
    // sem previsto, sem trabalhado, sem saldo, SEM abatimento de Banco de Horas
    // e SEM gerar 'Horas a Descontar' (diferente de Folga semanal, que tem
    // prevista 6h/8h, e de Compensação de feriado, que abate do banco).
    if (tipoDia === 'feriado_nao_trabalhado') {
      clone.horas_trabalhadas_minutos = 0
      clone.horas_justificadas_minutos = 0
      clone.jornada_prevista_minutos = 0
      clone.credito_minutos = 0
      clone.debito_minutos = 0
      clone.saldo_dia_minutos = 0
      clone.horas_compensar_minutos = 0
      clone.inconsistencias = []
      return clone
    }

    // (B.2) FÉRIAS PROGRAMADAS (tipo_dia 'ferias', migração 0224):
    // dia de férias NÃO é falta e NÃO movimenta saldo de horas —
    // horas zeradas, sem crédito/débito, sem banco de horas, sem inconsistências.
    if (tipoDia === 'ferias') {
      clone.horas_trabalhadas_minutos = 0
      clone.horas_justificadas_minutos = 0
      clone.jornada_prevista_minutos = 0
      clone.credito_minutos = 0
      clone.debito_minutos = 0
      clone.saldo_dia_minutos = 0
      clone.horas_compensar_minutos = 0
      clone.inconsistencias = []
      return clone
    }

    // (C) FALTA INJUSTIFICADA
    // horas_trabalhadas = 0; desconta o dia (debito = jornada prevista; saldo_dia = -jornada prevista);
    // soma a jornada prevista ao saldo_horas_compensar_minutos (crédito de horas para o CNPJ).
    // REGRA DEFINITIVA DO USUÁRIO: a falta INJUSTIFICADA NUNCA entra no Banco de Horas.
    // Ela fica isolada em horas_compensar_minutos ('Horas a Descontar', repassada à
    // contabilidade para desconto em salário) e o saldo_dia NÃO compõe o Banco de Horas —
    // por isso o saldo_dia fica em 0 e o débito integral só mora em debito_minutos/horas_compensar.
    if (tipoDia === 'falta_injustificada') {
      clone.horas_trabalhadas_minutos = 0
      clone.jornada_prevista_minutos = previstaPadrao
      clone.credito_minutos = 0
      clone.debito_minutos = previstaPadrao
      clone.saldo_dia_minutos = 0
      clone.horas_compensar_minutos = previstaPadrao
      clone.inconsistencias = []
      return clone
    }
    // (C.1) DIA NÃO PREENCHIDO NÃO GERA DÉBITO (regra definitiva do usuário):
    // dia FUTURO, dia de HOJE em andamento (entrada batida mas sem saída) ou dia de
    // HOJE em BRANCO (nenhuma batida): saldo_dia = 0 e inconsistência informativa
    // 'aguardando_preenchimento' (destaque visual, severidade info — não conta como
    // alerta vermelho nem bloqueia salvamento). O débito integral da jornada só
    // acontece quando o dia JÁ PASSOU inteiro sem preenchimento — nesse caso vira
    // débito em 'Horas a Descontar' (ver (D)), não entra no Banco de Horas.
    const agoraAvaliacao = new Date()
    const pad2 = (n: number) => String(n).padStart(2, '0')
    const hojeIso = `${agoraAvaliacao.getFullYear()}-${pad2(agoraAvaliacao.getMonth() + 1)}-${pad2(
      agoraAvaliacao.getDate(),
    )}`
    const temBatidaEntrada = Boolean(clone.entrada && clone.entrada.trim() !== '')
    const temBatidaSaida = Boolean(clone.saida && clone.saida.trim() !== '')
    // Batida parcial: UMA batida somente (só entrada ou só saída) + intervalos vazios —
    // o dia de HOJE nessa situação é 'em andamento' (a saída ainda vai ser batida),
    // não 'em branco'.
    const temBatidaParcial =
      temBatidaEntrada !== temBatidaSaida &&
      !clone.intervalo1_saida &&
      !clone.intervalo1_retorno &&
      !clone.intervalo2_saida &&
      !clone.intervalo2_retorno
    const diaFuturo = dataApenas > hojeIso
    const diaHoje = dataApenas === hojeIso

    if (tipoDia === 'trabalho' && !ehQualquerFolga) {
      const diaEmAndamento = diaHoje && (temBatidaEntrada || temBatidaParcial) && !temBatidaSaida
      // Dia em branco só é 'aguardando' se ainda NÃO passou (hoje/futuro): o dia
      // JÁ PASSADO em branco segue para (D) e vira débito (Horas a Descontar).
      const diaEmBranco = diaHoje && !temBatidaEntrada && !temBatidaSaida && !temBatidaParcial

      if (diaFuturo || diaEmAndamento || diaEmBranco) {
        const motivo = diaFuturo
          ? 'Dia futuro aguardando preenchimento.'
          : diaEmAndamento
            ? 'Dia de hoje em andamento (saída ainda não batida): saldo aguardando preenchimento.'
            : 'Dia de hoje em branco aguardando preenchimento.'
        clone.horas_trabalhadas_minutos = 0
        clone.jornada_prevista_minutos = previstaPadrao
        clone.credito_minutos = 0
        clone.debito_minutos = 0
        clone.saldo_dia_minutos = 0
        clone.horas_compensar_minutos = 0
        clone.inconsistencias = [
          {
            tipo: 'aguardando_preenchimento',
            mensagem: motivo,
            severidade: 'info',
          },
        ]
        return clone
      }
    }

    // (D) DIA DE TRABALHO NORMAL
    clone.horas_compensar_minutos = 0

    const { trabalhadoMinutos, intervaloTotalMinutos, incompleto } =
      calcularHorasTrabalhadasDia(clone)
    clone.horas_trabalhadas_minutos = trabalhadoMinutos

    // Batida parcial (uma batida só) em dia JÁ PASSADO: permanece alerta vermelho.
    if (incompleto) {
      inconsistencias.push({
        tipo: 'horario_incompleto',
        mensagem: 'Horário incompleto (falta entrada ou saída).',
        severidade: 'vermelho',
      })
    }

    // Regra loja de rua em domingo/feriado sem campanha — NÃO se aplica na 12/36,
    // onde domingo/feriado são dia comum e a loja de rua opera naturalmente neles.
    if (
      escalaEfetiva !== '12x36' &&
      !isLojaShopping &&
      ehDomingoOuFeriado &&
      trabalhadoMinutos > 0
    ) {
      const temCampanha = campanhasDatasSet.has(dataApenas)
      if (!temCampanha) {
        inconsistencias.push({
          tipo: 'rua_dom_sem_campanha',
          mensagem: 'Loja de rua trabalhou em domingo/feriado sem campanha cadastrada.',
          severidade: 'vermelho',
        })
      }
    }

    // Jornada prevista do dia e tratamento de Domingo/Feriado 100% (banco_tipo === 'feriado')
    // Regra: quando banco_tipo === 'feriado' e o dia é trabalho, jornada prevista = 0
    // e saldo_dia = +horas trabalhadas (credito_minutos = trabalhado, debito 0)
    // para evitar sinal invertido quando se trabalha menos que a jornada cheia (multiplicador 1x).
    // Shopping em domingo comum permanece banco normal com previstaPadrao como antes.
    const ehBancoFeriadoTrabalho = bancoTipo === 'feriado'
    const jornadaPrevistaCalculada = ehBancoFeriadoTrabalho ? 0 : previstaPadrao

    clone.jornada_prevista_minutos = jornadaPrevistaCalculada
    const prevista = jornadaPrevistaCalculada

    // Crédito e débito
    if (trabalhadoMinutos > 0) {
      if (ehBancoFeriadoTrabalho) {
        clone.credito_minutos = trabalhadoMinutos
        clone.debito_minutos = 0
        clone.saldo_dia_minutos = trabalhadoMinutos
      } else {
        const diferenca = trabalhadoMinutos - prevista
        if (diferenca >= 0) {
          clone.credito_minutos = diferenca
          clone.debito_minutos = 0
        } else {
          clone.credito_minutos = 0
          clone.debito_minutos = Math.abs(diferenca)
        }
        clone.saldo_dia_minutos = diferenca
      }

      // Validação Vermelha: mais de 2h extras por dia (>120min de crédito além da prevista padrão em dias comuns)
      // Em domingo/feriado trabalhado, o limite de 2h extras comuns não deve acusar jornada regular
      const creditoReferenciaExtras = ehBancoFeriadoTrabalho
        ? Math.max(0, trabalhadoMinutos - previstaPadrao)
        : clone.credito_minutos
      if (creditoReferenciaExtras > 120) {
        inconsistencias.push({
          tipo: 'extra_excessiva',
          mensagem: `Mais de 2h extras no dia (+${minutosParaHora(creditoReferenciaExtras)} excedentes). Limite CLT é 2h.`,
          severidade: 'vermelho',
        })
      }

      // Validação Vermelha de Intervalo INTRAJORNADA conforme CLT (regra do usuário):
      // 1) Jornada do dia ATÉ 4h: não há intervalo obrigatório (NUNCA valida/bloqueia).
      // 2) Jornada do dia acima de 4h até 6h: mínimo obrigatório de 15 minutos.
      // 3) Jornada do dia acima de 6h: mínimo obrigatório de 1 hora.
      // EXCEÇÃO JORNADA 6h (colaborador com tipo_jornada '6h'): dia de até 7h
      // aceita intervalo de 15 a 30 min (1h extra com lanche); acima de 7h, 1h.
      // Delegada à função compartilhada validarIntervaloCLT — a MESMA regra dos
      // serviços (salvarGradePonto / fecharFolhaPonto / editarFolhaPontoAdmin)
      // e da validação de fechamento; a cópia inline ANTIGA não conhecia o tipo
      // de jornada e acusava 1h indevidamente em dia de 6h15 com 30 min.
      const validIntervalo = validarIntervaloCLT(clone, tipoJornada, escalaEfetiva, clone.data)
      if (validIntervalo.bloqueado) {
        inconsistencias.push({
          tipo: 'intervalo_curto',
          mensagem: validIntervalo.mensagem,
          severidade: 'vermelho',
        })
      } else if (validIntervalo.aviso) {
        // REGRA DO USUÁRIO: dia com justificativa (falta_justificada/atestado/horas
        // abonadas) NUNCA bloqueia o salvamento — o intervalo abaixo do mínimo CLT
        // vira AVISO AMARELO na coluna de Alertas; a batida real grava normalmente.
        // Demais avisos (dia de até 4h sem intervalo) seguem informativos em azul.
        const avisoAmareloJustificado = validIntervalo.aviso === MSG_INTERVALO_ABAIXO_MINIMO_CLT
        inconsistencias.push({
          tipo: 'intervalo_curto',
          mensagem: validIntervalo.aviso,
          severidade: avisoAmareloJustificado ? 'aviso' : 'info',
        })
      }

      // ESCALA 12/36: almoço entre 1h e 2h. Abaixo de 1h o mínimo CLT (regra
      // acima) já acusa vermelho; acima de 2h vira aviso amarelo.
      if (escalaEfetiva === '12x36' && intervaloTotalMinutos > ALMOCO_MAX_12X36_MINUTOS) {
        inconsistencias.push({
          tipo: 'intervalo_curto',
          mensagem: `Escala 12/36: intervalo de almoço de ${minutosParaHora(intervaloTotalMinutos)} (máximo permitido é 2h).`,
          severidade: 'aviso',
        })
      }
    } else {
      // Dia útil sem batida e sem marcação de folga, JÁ PASSADO (o corrente/futuro
      // já caiu na regra 'aguardando preenchimento'): débito integral e destaque
      // de dia vencido sem preenchimento — o gerente/RH converte em falta
      // injustificada, que vai para 'Horas a Descontar'.
      clone.credito_minutos = 0
      clone.debito_minutos = prevista
      clone.saldo_dia_minutos = 0
      clone.horas_compensar_minutos = prevista
      inconsistencias.push({
        tipo: 'dia_vencido_sem_preenchimento',
        mensagem: 'Dia passado sem preenchimento: gerar falta injustificada (Horas a Descontar).',
        severidade: 'vermelho',
      })
    }

    clone.inconsistencias = inconsistencias
    return clone
  })

  // 2. Segundo passo: descanso interjornada entre dias subsequentes (< 11h)
  for (let i = 0; i < atualizados.length - 1; i++) {
    const diaAtual = atualizados[i]
    const diaSeguinte = atualizados[i + 1]

    // Feriado não trabalhado não tem jornada: nunca participa da checagem de
    // descanso interjornada (o tipo é zerado pelo motor antes de aqui chegar).
    const diaAtualTrabalho =
      diaAtual.tipo_dia === 'trabalho' &&
      diaAtual.tipo_dia !== 'feriado_nao_trabalhado' &&
      !diaAtual.eh_folga
    const diaSeguinteTrabalho =
      diaSeguinte.tipo_dia === 'trabalho' &&
      diaSeguinte.tipo_dia !== 'feriado_nao_trabalhado' &&
      !diaSeguinte.eh_folga

    if (diaAtualTrabalho && diaSeguinteTrabalho && diaAtual.saida && diaSeguinte.entrada) {
      const sMinutos = horaParaMinutos(diaAtual.saida)
      const eMinutos = horaParaMinutos(diaSeguinte.entrada)

      if (sMinutos !== null && eMinutos !== null) {
        // descanso = (24h - sMinutos) + eMinutos
        const descansoMinutos = 24 * 60 - sMinutos + eMinutos
        if (descansoMinutos < 11 * 60) {
          diaSeguinte.inconsistencias = diaSeguinte.inconsistencias || []
          diaSeguinte.inconsistencias.push({
            tipo: 'descanso_interjornada_curto',
            mensagem: `Descanso interjornada de ${minutosParaHora(descansoMinutos)} (mínimo obrigatório CLT é 11h entre as jornadas).`,
            severidade: 'vermelho',
          })
        }
      }
    }
  }

  // 3. Terceiro passo: BLOQUEIO PARCIAL — 7º dia consecutivo sem folga
  // A CLT (art. 67) e CF art. 7º proíbem trabalhar 7 dias seguidos sem DSR.
  // O bloqueio NÃO impede o salvamento da folha inteira: apenas os dias A
  // PARTIR do 7º consecutivo ficam trancados (não gravam), e os dias anteriores
  // seguem salvando normalmente. Ao tentar salvar dia do 7º em diante, o front
  // mostra toast com o motivo (errosBloqueio).
  let diasConsecutivosSemFolga = 0
  let temBloqueio7Dias = false
  const indicesBloqueados7Dias: number[] = []
  const errosBloqueio: string[] = []

  for (let i = 0; i < atualizados.length; i++) {
    const item = atualizados[i]
    // FASE 2c: feriado com 'folga_extra' é folga — reinicia a contagem de dias
    // diretos como qualquer folga.
    const trabalhou =
      item.tipo_dia === 'trabalho' &&
      !item.eh_folga &&
      !ehFolgaExtraFeriadoDe(item) &&
      ((item.horas_trabalhadas_minutos || 0) > 0 || (item.entrada && item.saida))

    if (trabalhou) {
      diasConsecutivosSemFolga++
      if (diasConsecutivosSemFolga >= 7) {
        temBloqueio7Dias = true
        item.inconsistencias = item.inconsistencias || []
        const dataFormatadaBloqueio = item.data ? item.data.split(/[T\s]/)[0] : ''
        const msg = `BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga atingido em ${dataFormatadaBloqueio} (${item.dia_semana}). Este dia e os seguintes não podem ser salvos.`
        item.inconsistencias.push({
          tipo: 'bloqueio_7_dias',
          mensagem: msg,
          severidade: 'bloqueio',
        })
        errosBloqueio.push(msg)
        indicesBloqueados7Dias.push(i)
      }
    } else {
      diasConsecutivosSemFolga = 0
    }
  }

  // 4. Totais e Saldos Acumulados Separados (normal x feriado x horas compensar)
  // REGRA DEFINITIVA DO USUÁRIO (Banco de Horas assinado):
  // - saldoNormalMinutos/saldoFeriadoMinutos = BANCO DE HORAS: soma POSITIVOS e
  //   NEGATIVOS dos dias trabalhadOS e preenchidos + faltas JUSTIFICADAS + saídas
  //   antecipadas. FALTA INJUSTIFICADA e dia passado sem preenchimento NUNCA
  //   entram aqui (horas_compensar_minutos já os exclui do saldo_dia — ver C e D).
  // - saldoHorasCompensarMinutos = HORAS A DESCONTAR: faltas injustificadas e
  //   dias vencidos sem preenchimento, repassadas à contabilidade (desconto em
  //   salário), separadas do Banco de Horas.
  // - aguardandoPreenchimentoMinutos = informativo de dias ainda não preenchidos.
  let saldoNormalMinutos = 0
  let saldoFeriadoMinutos = 0
  let saldoHorasCompensarMinutos = 0
  let totalTrabalhadoMinutos = 0
  let totalJustificadoMinutos = 0
  let totalAlertasVermelhos = 0

  for (const item of atualizados) {
    totalTrabalhadoMinutos += item.horas_trabalhadas_minutos || 0
    totalJustificadoMinutos += item.horas_justificadas_minutos || 0
    const saldoDia = item.saldo_dia_minutos || 0
    saldoHorasCompensarMinutos += item.horas_compensar_minutos || 0

    if (item.banco_tipo === 'feriado') {
      saldoFeriadoMinutos += saldoDia
    } else {
      saldoNormalMinutos += saldoDia
    }

    if (item.inconsistencias) {
      for (const inc of item.inconsistencias) {
        if (inc.severidade === 'vermelho') {
          totalAlertasVermelhos++
        }
      }
    }
  }

  // ALERTAS DE ESCALA: na 5x2, avisos das regras semanais (2 folgas obrigatórias
  // na semana seg–dom, máx. 5 dias diretos) + FASE 2b: padrão de domingos
  // alternado (domingo sim/domingo não) para TODOS os colaboradores da 5x2;
  // na 12/36, avisos das janelas de 2 semanas (7 jornadas de 12h = 84h por janela).
  const alertaFolgas5x2 =
    escalaEfetiva === '5x2'
      ? validarRegrasSemanais5x2(atualizados, sexoColaborador).map((a) => a.mensagem)
      : []
  const alertas12x36 = escalaEfetiva === '12x36' ? validarJanela14Dias12x36(atualizados) : []
  const alertasEscalaPorDia: Record<string, string[]> = {}
  if (escalaEfetiva === '5x2') {
    for (const av of validarRegrasSemanais5x2(atualizados, sexoColaborador)) {
      const chave = (av.dia?.data || '').split(/[T\s]/)[0]
      if (!chave) continue
      const lista = alertasEscalaPorDia[chave] || []
      lista.push(av.mensagem)
      alertasEscalaPorDia[chave] = lista
    }
  }

  return {
    lancamentosAtualizados: atualizados,
    saldoNormalMinutos,
    saldoFeriadoMinutos,
    saldoHorasCompensarMinutos,
    totalTrabalhadoMinutos,
    totalJustificadoMinutos,
    temBloqueio7Dias,
    errosBloqueio,
    totalAlertasVermelhos,
    indicesBloqueados7Dias,
    alertaFolgas5x2,
    alertasEscala: escalaEfetiva === '5x2' ? alertaFolgas5x2 : alertas12x36,
    alertasEscalaPorDia,
  }
}
