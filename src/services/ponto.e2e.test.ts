import { describe, it, expect, afterAll } from 'vitest'
import pb from '@/lib/pocketbase/client'
import {
  criarFolhaPonto,
  listarLancamentosFolha,
  salvarGradePonto,
  fecharFolhaPonto,
  obterFolhaPonto,
  excluirFolhaPonto,
  gerarFolhasCiclo,
} from '@/services/ponto'
import { recalcularEValidarGrade } from '@/lib/pontoCalculos'
import type { Loja, PontoLancamentoDiario } from '@/types'

describe('Validação Prática E2E (L6 8h e L1 6h, Alertas Vermelhos, Bloqueio 7 dias e Saldos Separados)', () => {
  // Lojas cadastradas no banco:
  // L6 = cmgrvzs3knq4jfg (Loja 06 - Pingo Doce Taubate Shopping - Shopping)
  // L1 = dy6oazr7q797mcx (Loja 01 - Cacau Show Taubaté Shopping - Shopping)
  // Loja 02 / Rua = ntw4a5iaer4dvcg (Cacau Show Centro I - Loja de Rua)
  const loja6Shopping: Loja = {
    id: 'cmgrvzs3knq4jfg',
    codigo: 'Loja 06',
    nome: 'Pingo Doce Taubate Shopping',
    local_tipo: 'Loja de Shopping',
    empresa_id: '5tcwvejvne1y12h',
    segmento: 'Doceria e Cafeteria',
    cidade: 'Taubaté/SP',
    gerente: 'Claudia',
    created: '2026-09-08',
    updated: '2026-09-21',
  }

  const loja1Shopping: Loja = {
    id: 'dy6oazr7q797mcx',
    codigo: 'Loja 01',
    nome: 'Cacau Show Taubaté Shopping',
    local_tipo: 'Loja de Shopping',
    empresa_id: 'u0lecxgizkbqkpd',
    segmento: 'Franquia Cacau Show',
    cidade: 'Taubaté/SP',
    gerente: 'Cesar',
    created: '2026-09-08',
    updated: '2026-09-21',
  }

  const loja2Rua: Loja = {
    id: 'ntw4a5iaer4dvcg',
    codigo: 'Loja 02',
    nome: 'Cacau Show Centro I',
    local_tipo: 'Loja de Rua',
    empresa_id: 'wo1frdgphe7ja78',
    segmento: 'Franquia Cacau Show',
    cidade: 'Taubaté/SP',
    gerente: 'Vinicius',
    created: '2026-09-08',
    updated: '2026-09-21',
  }

  const folhasCriadasParaLimpeza: string[] = []

  afterAll(async () => {
    // Limpar as folhas criadas durante o teste
    for (const folhaId of folhasCriadasParaLimpeza) {
      try {
        await excluirFolhaPonto(folhaId)
      } catch {
        // Ignora se já excluído
      }
    }
  })

  it('1. Validação Folha 8h na L6 (Shopping): virada 25→26 (26/09 a 25/10), jornada 7h20 diária e persistência', async () => {
    // Colaboradora da L6: Letícia Beatriz (3trxsmyqw2zj1wf) ou Ana Carolina (qhqp2h3vy4dpbqk)
    const folhaL6 = await criarFolhaPonto({
      colaboradorId: '3trxsmyqw2zj1wf',
      competenciaAno: 2026,
      competenciaMes: 10,
      tipoJornada: '8h',
    })
    folhasCriadasParaLimpeza.push(folhaL6.id)

    expect(folhaL6.id).toBeDefined()
    expect(folhaL6.titulo).toBe('Folha de Ponto de 26/09 a 25/10')
    expect(folhaL6.tipo_jornada).toBe('8h')
    expect(folhaL6.loja_atuante_id).toBe('cmgrvzs3knq4jfg')
    expect(folhaL6.periodo_inicio).toBe('2026-09-26')
    expect(folhaL6.periodo_fim).toBe('2026-10-25')

    // Verificar os lançamentos criados
    const lancamentos = await listarLancamentosFolha(folhaL6.id)
    expect(lancamentos.length).toBe(30) // 26/09 a 25/10 tem 30 dias
    expect(lancamentos[0].data.split('T')[0]).toBe('2026-09-26')
    expect(lancamentos[lancamentos.length - 1].data.split('T')[0]).toBe('2026-10-25')

    // Configurar dia regular: 10:00 as 18:20 com 1h de almoço (14:00 - 15:00) -> 7h20 trab (440 min)
    lancamentos[0].eh_folga = false
    lancamentos[0].entrada = '10:00'
    lancamentos[0].intervalo1_saida = '14:00'
    lancamentos[0].intervalo1_retorno = '15:00'
    lancamentos[0].saida = '18:20'

    const salvamento = await salvarGradePonto(
      folhaL6.id,
      lancamentos,
      '8h',
      loja6Shopping,
      'Em preenchimento',
    )

    expect(salvamento.folha.total_horas_trabalhadas_minutos).toBe(440)
    expect(salvamento.saldoNormalMinutos).toBe(0) // previsto 440m - trabalhado 440m = 0
  })

  it('2. Validação Folha 6h na L1 (Shopping): virada 25→26, jornada 6h diária, intervalo 30min e conclusão/conferência', async () => {
    // Colaboradora da L1: Beatriz Amanda (aw0haisyyuzf1lp)
    const folhaL1 = await criarFolhaPonto({
      colaboradorId: 'aw0haisyyuzf1lp',
      competenciaAno: 2026,
      competenciaMes: 10,
      tipoJornada: '6h',
    })
    folhasCriadasParaLimpeza.push(folhaL1.id)

    expect(folhaL1.id).toBeDefined()
    expect(folhaL1.titulo).toBe('Folha de Ponto de 26/09 a 25/10')
    expect(folhaL1.tipo_jornada).toBe('6h')
    expect(folhaL1.loja_atuante_id).toBe('dy6oazr7q797mcx')

    const lancamentos = await listarLancamentosFolha(folhaL1.id)
    expect(lancamentos.length).toBe(30)

    // Jornada 6h: 10:00 as 16:30 com 30min de intervalo (13:00 - 13:30) -> 6h trab (360 min)
    lancamentos[0].eh_folga = false
    lancamentos[0].entrada = '10:00'
    lancamentos[0].intervalo1_saida = '13:00'
    lancamentos[0].intervalo1_retorno = '13:30'
    lancamentos[0].saida = '16:30'

    const salvamento = await salvarGradePonto(
      folhaL1.id,
      lancamentos,
      '6h',
      loja1Shopping,
      'Conferida',
      'user_test_gestor',
    )

    expect(salvamento.folha.status).toBe('Conferida')
    expect(salvamento.folha.total_horas_trabalhadas_minutos).toBe(360)
    expect(salvamento.saldoNormalMinutos).toBe(0)
  })

  it('3. Validação Vermelha: Extras > 2h/dia (>120min de crédito)', () => {
    // 8h Shopping previsto = 440m. Se trabalhar 580m -> crédito = 140m (>120m limite CLT)
    const lanc: PontoLancamentoDiario = {
      id: 'd1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '08:00',
      intervalo1_saida: '12:00',
      intervalo1_retorno: '13:00',
      saida: '18:40', // 10h40 bruto - 1h int = 9h40 trab = 580 min (+140 min extra)
    }

    const { lancamentosAtualizados, totalAlertasVermelhos } = recalcularEValidarGrade(
      [lanc],
      '8h',
      true,
    )
    expect(totalAlertasVermelhos).toBeGreaterThan(0)
    const inconsistencias = lancamentosAtualizados[0].inconsistencias || []
    expect(inconsistencias.some((i) => i.tipo === 'extra_excessiva')).toBe(true)
  })

  it('4. Validação Vermelha: Intervalo menor que 1h em jornada 8h (>= 6h trabalhadas); jornada 6h e turnos < 6h aceitam 15min', () => {
    // Caso 8h com intervalo de apenas 30min (trabalho >= 6h): continua acusando
    const lanc8h: PontoLancamentoDiario = {
      id: 'd1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:30', // 30min apenas
      saida: '18:20',
    }
    const res8h = recalcularEValidarGrade([lanc8h], '8h', true)
    const incs8h = res8h.lancamentosAtualizados[0].inconsistencias || []
    expect(incs8h.some((i) => i.tipo === 'intervalo_curto')).toBe(true)

    // Caso 6h com intervalo de apenas 15min: mínimo é 15min, NÃO deve acusar
    const lanc6h: PontoLancamentoDiario = {
      id: 'd2',
      folha_id: 'f2',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:15', // 15min apenas (mínimo cumprido)
      saida: '16:15',
    }
    const res6h = recalcularEValidarGrade([lanc6h], '6h', true)
    const incs6h = res6h.lancamentosAtualizados[0].inconsistencias || []
    expect(incs6h.some((i) => i.tipo === 'intervalo_curto')).toBe(false)

    // Caso jornada 6h com apenas 10min de intervalo: deve acusar (mínimo 15min)
    const lanc6h10min: PontoLancamentoDiario = {
      id: 'd3',
      folha_id: 'f2',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '10:00',
      intervalo1_saida: '13:00',
      intervalo1_retorno: '13:10', // apenas 10min
      saida: '16:15',
    }
    const res6h10 = recalcularEValidarGrade([lanc6h10min], '6h', true)
    const incs6h10 = res6h10.lancamentosAtualizados[0].inconsistencias || []
    expect(incs6h10.some((i) => i.tipo === 'intervalo_curto')).toBe(true)
    const msg = incs6h10.find((i) => i.tipo === 'intervalo_curto')?.mensagem || ''
    expect(msg).toContain('15min')
  })

  it('5. Validação Vermelha: Descanso interjornada < 11h entre a saída de um dia e a entrada do dia seguinte', () => {
    const dia1: PontoLancamentoDiario = {
      id: 'd1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      entrada: '13:00',
      intervalo1_saida: '17:00',
      intervalo1_retorno: '18:00',
      saida: '22:30', // Saiu às 22h30
    }
    const dia2: PontoLancamentoDiario = {
      id: 'd2',
      folha_id: 'f1',
      data: '2026-10-02',
      dia_semana: 'SEX',
      dia_ordem: 2,
      eh_folga: false,
      entrada: '08:00', // Entrou às 08h00 -> Descanso = 1h30 + 8h = 9h30 (<11h exigido pela CLT)
      intervalo1_saida: '12:00',
      intervalo1_retorno: '13:00',
      saida: '16:20',
    }

    const { lancamentosAtualizados } = recalcularEValidarGrade([dia1, dia2], '8h', true)
    const incsDia2 = lancamentosAtualizados[1].inconsistencias || []
    expect(incsDia2.some((i) => i.tipo === 'descanso_interjornada_curto')).toBe(true)
  })

  it('6. Validação Vermelha: Loja de rua em domingo ou feriado sem campanha cadastrada', () => {
    const diaDom: PontoLancamentoDiario = {
      id: 'd1',
      folha_id: 'f1',
      data: '2026-10-04',
      dia_semana: 'DOM',
      dia_ordem: 9,
      eh_folga: false,
      entrada: '09:00',
      intervalo1_saida: '12:00',
      intervalo1_retorno: '13:00',
      saida: '15:00',
    }

    // Passa isLojaShopping = false (loja de rua) e campanhas = []
    const resSemCampanha = recalcularEValidarGrade([diaDom], '8h', false, null, [])
    const incsSemCampanha = resSemCampanha.lancamentosAtualizados[0].inconsistencias || []
    expect(incsSemCampanha.some((i) => i.tipo === 'rua_dom_sem_campanha')).toBe(true)

    // Se tiver campanha cadastrada na data, a validação vermelha NÃO deve ser disparada
    const resComCampanha = recalcularEValidarGrade([diaDom], '8h', false, null, [
      {
        id: 'c1',
        loja_id: 'loja2',
        ano: 2026,
        data: '2026-10-04',
        nome_campanha: 'Dia dos Pais',
        horario_abertura: '09:00',
        horario_fechamento: '15:00',
        created: '2026-01-01',
        updated: '2026-01-01',
      },
    ])
    const incsComCampanha = resComCampanha.lancamentosAtualizados[0].inconsistencias || []
    expect(incsComCampanha.some((i) => i.tipo === 'rua_dom_sem_campanha')).toBe(false)
  })

  it('7. BLOQUEIO ABSOLUTO de 7º dia consecutivo sem folga (não salva e rejeita no service)', async () => {
    // Criar uma folha no banco para testar o bloqueio de salvamento
    const folhaTeste = await criarFolhaPonto({
      colaboradorId: '3trxsmyqw2zj1wf',
      competenciaAno: 2026,
      competenciaMes: 11,
      tipoJornada: '8h',
    })
    folhasCriadasParaLimpeza.push(folhaTeste.id)

    const lancamentos = await listarLancamentosFolha(folhaTeste.id)

    // 7 dias consecutivos com batida sem folga
    for (let i = 0; i < 7; i++) {
      lancamentos[i].eh_folga = false
      lancamentos[i].entrada = '10:00'
      lancamentos[i].intervalo1_saida = '14:00'
      lancamentos[i].intervalo1_retorno = '15:00'
      lancamentos[i].saida = '18:20'
    }

    // Validar com recalcularEValidarGrade
    const validacao = recalcularEValidarGrade(lancamentos, '8h', true)
    expect(validacao.temBloqueio7Dias).toBe(true)
    expect(validacao.errosBloqueio.length).toBeGreaterThan(0)
    expect(validacao.errosBloqueio[0]).toContain('BLOQUEIO ABSOLUTO: 7º dia consecutivo sem folga')

    // Tentar persistir via salvarGradePonto deve dar reject
    await expect(salvarGradePonto(folhaTeste.id, lancamentos, '8h', loja6Shopping)).rejects.toThrow(
      /BLOQUEIO ABSOLUTO/,
    )
  })

  it('8. Separação de Saldos: saldo normal e saldo de domingo/feriado acumulam SEPARADOS', () => {
    // Dia 1: Quinta (dia normal) com hora extra (+1h = +60min)
    const dia1Normal: PontoLancamentoDiario = {
      id: 'd1',
      folha_id: 'f1',
      data: '2026-10-01',
      dia_semana: 'QUI',
      dia_ordem: 1,
      eh_folga: false,
      eh_feriado: false,
      entrada: '10:00',
      intervalo1_saida: '14:00',
      intervalo1_retorno: '15:00',
      saida: '19:20', // trabalhado = 8h20 (500m), previsto = 440m -> saldo = +60m normal
    }

    // Dia 2: Domingo com batidas
    const dia2Domingo: PontoLancamentoDiario = {
      id: 'd2',
      folha_id: 'f1',
      data: '2026-10-04',
      dia_semana: 'DOM',
      dia_ordem: 4,
      eh_folga: false,
      eh_feriado: false,
      entrada: '13:00',
      intervalo1_saida: '16:00',
      intervalo1_retorno: '17:00',
      saida: '19:00', // trabalhado = 5h (300m), previsto shopping = 440m -> saldo = -140m feriado
    }

    // Dia 3: 12 de Outubro (Feriado Nacional - N. Sra Aparecida)
    const dia3Feriado: PontoLancamentoDiario = {
      id: 'd3',
      folha_id: 'f1',
      data: '2026-10-12',
      dia_semana: 'SEG',
      dia_ordem: 12,
      eh_folga: false,
      eh_feriado: true,
      entrada: '12:00',
      intervalo1_saida: '15:00',
      intervalo1_retorno: '16:00',
      saida: '20:20', // trabalhado = 7h20 (440m), previsto = 440m -> saldo = 0m feriado
    }

    const resultado = recalcularEValidarGrade([dia1Normal, dia2Domingo, dia3Feriado], '8h', true)

    // Conferir que saldo normal e saldo de feriado acumulam separados
    expect(resultado.saldoNormalMinutos).toBe(60) // Apenas o dia normal
    expect(resultado.saldoFeriadoMinutos).toBe(-140) // Acúmulo de domingos e feriados
    expect(resultado.saldoNormalMinutos).not.toBe(resultado.saldoFeriadoMinutos)
  })

  it('9. Criação automática da próxima folha na batida do dia 25 e atualização de saldo inicial no fechamento mensal', async () => {
    // Colaborador da L6: Letícia Beatriz (3trxsmyqw2zj1wf)
    // Usaremos competência 2025/11 (26/10/2025 a 25/11/2025) para não colidir
    const folhaAtual = await criarFolhaPonto({
      colaboradorId: '3trxsmyqw2zj1wf',
      competenciaAno: 2025,
      competenciaMes: 11,
      tipoJornada: '8h',
    })
    folhasCriadasParaLimpeza.push(folhaAtual.id)

    const lancamentos = await listarLancamentosFolha(folhaAtual.id)
    const ultimoIdx = lancamentos.length - 1

    // Preenche saída do dia 25 (último dia da folha)
    lancamentos[ultimoIdx].eh_folga = false
    lancamentos[ultimoIdx].entrada = '10:00'
    lancamentos[ultimoIdx].intervalo1_saida = '14:00'
    lancamentos[ultimoIdx].intervalo1_retorno = '15:00'
    lancamentos[ultimoIdx].saida = '18:20'

    // Salva a grade: deve disparar a criação automática da folha da competência seguinte (2025/12)
    const resp = await salvarGradePonto(
      folhaAtual.id,
      lancamentos,
      '8h',
      loja6Shopping,
      'Em preenchimento',
    )
    expect(resp.folha.id).toBe(folhaAtual.id)

    // Busca se a folha do ciclo seguinte (2025/12) foi criada automaticamente
    const folhaSeguinte = await pb
      .collection('ponto_folhas')
      .getFirstListItem<any>(
        "colaborador_id = '3trxsmyqw2zj1wf' && competencia_ano = 2025 && competencia_mes = 12",
      )
    expect(folhaSeguinte).toBeDefined()
    expect(folhaSeguinte.status).toBe('Em preenchimento')
    expect(folhaSeguinte.saldo_inicial_normal_minutos).toBe(0)
    folhasCriadasParaLimpeza.push(folhaSeguinte.id)

    // Agora o RH realiza o fechamento mensal da folha atual (2025/11)
    // Decidindo repassar 120min de saldo normal e 60min de saldo feriado
    await fecharFolhaPonto({
      folhaId: folhaAtual.id,
      usuarioId: 'user_rh_teste',
      usuarioNome: 'Gestor RH Teste',
      decisaoNormal: 'repassar_parcial',
      decisaoFeriado: 'repassar_parcial',
      saldoNormalMinutos: 120,
      saldoFeriadoMinutos: 60,
      repassadoNormalMinutos: 120,
      pagoNormalMinutos: 0,
      repassadoFeriadoMinutos: 60,
      pagoFeriadoMinutos: 0,
      observacoes: 'Fechamento com repasse aplicado na folha já existente',
    })

    // Verifica que a folha seguinte (2025/12) teve seus saldos iniciais atualizados SEM duplicar
    const folhaSeguinteAtualizada = await pb
      .collection('ponto_folhas')
      .getOne<any>(folhaSeguinte.id)

    expect(folhaSeguinteAtualizada.saldo_inicial_normal_minutos).toBe(120)
    expect(folhaSeguinteAtualizada.saldo_inicial_feriado_minutos).toBe(60)

    // Garante que não existem folhas duplicadas para a mesma competência
    const todas202512 = await pb.collection('ponto_folhas').getFullList({
      filter:
        "colaborador_id = '3trxsmyqw2zj1wf' && competencia_ano = 2025 && competencia_mes = 12",
    })
    expect(todas202512.length).toBe(1)
  })

  it('10. Geração em Lote das folhas do ciclo (gerarFolhasCiclo / Botão RH): idempotência, shopping e auditoria', async () => {
    // Testamos a geração para a loja 06 (Shopping) na competência de teste 2025/08 (26/07 a 25/08)
    const compAno = 2025
    const compMes = 8

    // 1ª Execução: cria as folhas faltantes para os colaboradores elegíveis da L6
    const resultado1 = await gerarFolhasCiclo({
      lojaId: 'cmgrvzs3knq4jfg', // Loja 06
      competenciaAno: compAno,
      competenciaMes: compMes,
      usuarioId: 'teste_rh_id',
      usuarioNome: 'RH Teste Automacao',
    })

    expect(resultado1.success).toBe(true)
    expect(resultado1.competencia_ano).toBe(compAno)
    expect(resultado1.competencia_mes).toBe(compMes)
    expect(resultado1.total_criadas).toBeGreaterThan(0)

    // Coletar IDs das folhas criadas para limpeza posterior
    const folhasL6 = await pb.collection('ponto_folhas').getFullList<any>({
      filter: `loja_atuante_id = 'cmgrvzs3knq4jfg' && competencia_ano = ${compAno} && competencia_mes = ${compMes}`,
    })
    for (const f of folhasL6) {
      folhasCriadasParaLimpeza.push(f.id)
    }

    // Validar regras da folha criada:
    // - Loja 06 (Shopping) deve ter jornada 8h
    // - Domingo trabalhado deve ser dia comum ('normal') e feriado 'feriado'
    const primeiraFolha = folhasL6[0]
    expect(primeiraFolha.tipo_jornada).toBe('8h')
    expect(primeiraFolha.status).toBe('Em preenchimento')

    const lancamentos = await listarLancamentosFolha(primeiraFolha.id)
    expect(lancamentos.length).toBeGreaterThan(27)
    // Um domingo qualquer na folha da L6 (Shopping) deve ter banco_tipo 'normal'
    const lancamentoDomingo = lancamentos.find((l) => l.dia_semana === 'DOM' && !l.eh_feriado)
    if (lancamentoDomingo) {
      expect(lancamentoDomingo.banco_tipo).toBe('normal')
    }

    // 2ª Execução (IDEMPOTÊNCIA): rodar novamente para o mesmo ciclo e loja
    // Deve pular TODAS as folhas já criadas, criando ZERO duplicidades
    const resultado2 = await gerarFolhasCiclo({
      lojaId: 'cmgrvzs3knq4jfg',
      competenciaAno: compAno,
      competenciaMes: compMes,
      usuarioId: 'teste_rh_id',
      usuarioNome: 'RH Teste Automacao',
    })

    expect(resultado2.total_criadas).toBe(0)
    expect(resultado2.total_puladas).toBeGreaterThan(0)

    // Confirmar no banco que não há nenhuma folha duplicada por colaborador
    const colabsContados: Record<string, number> = {}
    const folhasChecadas = await pb.collection('ponto_folhas').getFullList<any>({
      filter: `loja_atuante_id = 'cmgrvzs3knq4jfg' && competencia_ano = ${compAno} && competencia_mes = ${compMes}`,
    })
    for (const f of folhasChecadas) {
      colabsContados[f.colaborador_id] = (colabsContados[f.colaborador_id] || 0) + 1
      expect(colabsContados[f.colaborador_id]).toBe(1)
    }
  })
})
