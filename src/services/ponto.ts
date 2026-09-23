import pb from '@/lib/pocketbase/client'
import type {
  PontoFolha,
  PontoLancamentoDiario,
  PontoLojaHorario,
  PontoCampanha,
  TipoJornadaPonto,
  StatusFolhaPonto,
  DecisaoSaldoRH,
  DadosFechamentoPonto,
  Colaborador,
  Loja,
} from '@/types'
import { formatarDataDDMMAA } from '@/lib/formatters'
import {
  gerarDatasPeriodo,
  formatarTituloFolha,
  recalcularEValidarGrade,
} from '@/lib/pontoCalculos'

/**
 * Carrega a lista de folhas de ponto de uma loja e competência
 */
export async function listarFolhasPontoPorLoja(
  lojaId?: string,
  competenciaAno?: number,
  competenciaMes?: number,
  colaboradorId?: string,
): Promise<PontoFolha[]> {
  const filters: string[] = []
  if (lojaId && lojaId !== 'todas') {
    filters.push(`loja_atuante_id = '${lojaId}'`)
  }
  if (competenciaAno) {
    filters.push(`competencia_ano = ${competenciaAno}`)
  }
  if (competenciaMes) {
    filters.push(`competencia_mes = ${competenciaMes}`)
  }
  if (colaboradorId) {
    filters.push(`colaborador_id = '${colaboradorId}'`)
  }

  const filter = filters.length > 0 ? filters.join(' && ') : '1 = 1'

  const records = await pb.collection('ponto_folhas').getFullList<PontoFolha>({
    filter,
    sort: '-competencia_ano,-competencia_mes,colaborador_id.nome_completo',
    expand: 'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id',
  })

  return records
}

/**
 * Busca o colaborador vinculado ao usuário logado (pelo email do usuário ou nome)
 */
export async function obterColaboradorDoUsuario(
  usuarioEmail?: string,
  usuarioNome?: string,
): Promise<Colaborador | null> {
  if (!usuarioEmail) return null
  try {
    const limpo = usuarioEmail.trim().toLowerCase()
    const registro = await pb
      .collection('colaboradores')
      .getFirstListItem<Colaborador>(`email = '${limpo}'`)
      .catch(() => null)
    if (registro) return registro

    if (usuarioNome) {
      const porNome = await pb
        .collection('colaboradores')
        .getFirstListItem<Colaborador>(`nome_completo ~ '${usuarioNome.trim()}'`)
        .catch(() => null)
      if (porNome) return porNome
    }
    return null
  } catch {
    return null
  }
}

/**
 * Carrega uma folha de ponto por ID
 */
export async function obterFolhaPonto(id: string): Promise<PontoFolha> {
  return await pb.collection('ponto_folhas').getOne<PontoFolha>(id, {
    expand: 'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id',
  })
}

/**
 * Carrega os lançamentos diários de uma folha (ordenados por dia_ordem)
 */
export async function listarLancamentosFolha(folhaId: string): Promise<PontoLancamentoDiario[]> {
  return await pb.collection('ponto_lancamentos_diarios').getFullList<PontoLancamentoDiario>({
    filter: `folha_id = '${folhaId}'`,
    sort: 'dia_ordem,data',
  })
}

/**
 * Carrega os horários configurados de uma loja
 */
export async function obterHorarioLoja(lojaId: string): Promise<PontoLojaHorario | null> {
  try {
    return await pb
      .collection('ponto_loja_horarios')
      .getFirstListItem<PontoLojaHorario>(`loja_id = '${lojaId}'`, {
        expand: 'loja_id',
      })
  } catch {
    return null
  }
}

/**
 * Carrega todos os horários configurados de todas as lojas
 */
export async function listarTodosHorariosLojas(): Promise<PontoLojaHorario[]> {
  return await pb.collection('ponto_loja_horarios').getFullList<PontoLojaHorario>({
    sort: 'loja_id.codigo',
    expand: 'loja_id',
  })
}

/**
 * Salva ou atualiza a configuração de horários de uma loja
 */
export async function salvarHorarioLoja(
  dados: Partial<PontoLojaHorario> & { loja_id: string; escala_tipo: string },
): Promise<PontoLojaHorario> {
  const existente = await obterHorarioLoja(dados.loja_id)
  if (existente?.id) {
    return await pb.collection('ponto_loja_horarios').update<PontoLojaHorario>(existente.id, dados)
  }
  return await pb.collection('ponto_loja_horarios').create<PontoLojaHorario>(dados)
}

/**
 * Carrega as campanhas cadastradas para uma loja ou geral
 */
export async function listarCampanhas(lojaId?: string, ano?: number): Promise<PontoCampanha[]> {
  const filters: string[] = []
  if (lojaId && lojaId !== 'todas') {
    filters.push(`loja_id = '${lojaId}'`)
  }
  if (ano) {
    filters.push(`ano = ${ano}`)
  }
  const filter = filters.length > 0 ? filters.join(' && ') : '1 = 1'

  return await pb.collection('ponto_campanhas').getFullList<PontoCampanha>({
    filter,
    sort: 'data,nome_campanha',
    expand: 'loja_id',
  })
}

/**
 * Cria ou atualiza uma campanha de loja
 */
export async function salvarCampanha(
  dados: Partial<PontoCampanha> & {
    loja_id: string
    ano: number
    data: string
    nome_campanha: string
  },
): Promise<PontoCampanha> {
  if (dados.id) {
    return await pb.collection('ponto_campanhas').update<PontoCampanha>(dados.id, dados)
  }
  return await pb.collection('ponto_campanhas').create<PontoCampanha>(dados)
}

/**
 * Exclui uma campanha
 */
export async function excluirCampanha(id: string): Promise<void> {
  await pb.collection('ponto_campanhas').delete(id)
}

/**
 * Obtém os colaboradores elegíveis para folha de ponto em uma loja:
 * - Apenas colaboradores ativos
 * - Loja atuante igual à loja fornecida (ou todas)
 * - Exclui GERENTES (conforme requisito: "gerentes NÃO têm folha")
 */
export async function listarColaboradoresElegiveisPonto(lojaId?: string): Promise<Colaborador[]> {
  const filters = ["situacao = 'Ativo'"]
  if (lojaId && lojaId !== 'todas') {
    filters.push(`loja_atuante_id = '${lojaId}'`)
  }

  const colabs = await pb.collection('colaboradores').getFullList<Colaborador>({
    filter: filters.join(' && '),
    sort: 'nome_completo',
    expand: 'cargo_id,loja_atuante_id,loja_registro_id',
  })

  // Filtrar gerentes
  return colabs.filter((c) => {
    const nomeCargo = (c.expand?.cargo_id?.nome || '').toLowerCase().trim()
    return !nomeCargo.includes('gerente')
  })
}

/**
 * Cria uma nova folha de ponto e popula os lançamentos do período (26 a 25)
 */
export async function criarFolhaPonto(dados: {
  colaboradorId: string
  competenciaAno: number
  competenciaMes: number
  tipoJornada: TipoJornadaPonto
  observacoes?: string
}): Promise<PontoFolha> {
  // Carrega colaborador para saber a loja atuante
  const colab = await pb.collection('colaboradores').getOne<Colaborador>(dados.colaboradorId, {
    expand: 'cargo_id,loja_atuante_id',
  })

  const cargoNome = (colab.expand?.cargo_id?.nome || '').toLowerCase().trim()
  if (cargoNome.includes('gerente')) {
    throw new Error('Gerentes não possuem folha de ponto conforme diretriz do Grupo MeC.')
  }

  const lojaAtuanteId = colab.loja_atuante_id
  if (!lojaAtuanteId) {
    throw new Error('Colaborador não possui loja atuante definida no cadastro.')
  }

  // Verifica se já existe folha para este colaborador nesta competência
  try {
    const existente = await pb
      .collection('ponto_folhas')
      .getFirstListItem(
        `colaborador_id = '${dados.colaboradorId}' && competencia_ano = ${dados.competenciaAno} && competencia_mes = ${dados.competenciaMes}`,
      )
    if (existente?.id) {
      throw new Error(
        'Já existe uma folha de ponto cadastrada para este colaborador nesta competência.',
      )
    }
  } catch (err: any) {
    if (err.message && err.message.includes('Já existe')) {
      throw err
    }
    // Não existe, prosseguir
  }

  // Identificar mês anterior para buscar saldos repassados
  let mesAnterior = dados.competenciaMes - 1
  let anoAnterior = dados.competenciaAno
  if (mesAnterior === 0) {
    mesAnterior = 12
    anoAnterior -= 1
  }

  let saldoInicialNormal = 0
  let saldoInicialFeriado = 0

  try {
    const folhaAnterior = await pb
      .collection('ponto_folhas')
      .getFirstListItem<PontoFolha>(
        `colaborador_id = '${dados.colaboradorId}' && competencia_ano = ${anoAnterior} && competencia_mes = ${mesAnterior}`,
      )
      .catch(() => null)

    if (folhaAnterior) {
      // Se a folha anterior foi fechada com saldo repassado
      if (folhaAnterior.saldo_repassado_normal_minutos !== undefined) {
        saldoInicialNormal = folhaAnterior.saldo_repassado_normal_minutos
      }
      if (folhaAnterior.saldo_repassado_feriado_minutos !== undefined) {
        saldoInicialFeriado = folhaAnterior.saldo_repassado_feriado_minutos
      }
    }
  } catch (e) {
    console.warn('Não foi possível verificar folha do mês anterior:', e)
  }

  // Gerar datas 26/mês_ant a 25/mês_atual
  const datasGrade = gerarDatasPeriodo(dados.competenciaAno, dados.competenciaMes)
  const dtInicio = datasGrade[0].dataIso
  const dtFim = datasGrade[datasGrade.length - 1].dataIso
  const titulo = formatarTituloFolha(dados.competenciaAno, dados.competenciaMes)

  // Criar registro da folha com os saldos iniciais herdados
  const folha = await pb.collection('ponto_folhas').create<PontoFolha>({
    colaborador_id: dados.colaboradorId,
    loja_atuante_id: lojaAtuanteId,
    competencia_ano: dados.competenciaAno,
    competencia_mes: dados.competenciaMes,
    periodo_inicio: dtInicio,
    periodo_fim: dtFim,
    titulo,
    tipo_jornada: dados.tipoJornada,
    status: 'Em preenchimento',
    saldo_inicial_normal_minutos: saldoInicialNormal,
    saldo_inicial_feriado_minutos: saldoInicialFeriado,
    saldo_normal_minutos: saldoInicialNormal,
    saldo_feriado_minutos: saldoInicialFeriado,
    total_horas_trabalhadas_minutos: 0,
    observacoes: dados.observacoes || '',
  })

  // Criar os lançamentos diários vazios
  for (const item of datasGrade) {
    await pb.collection('ponto_lancamentos_diarios').create({
      folha_id: folha.id,
      data: item.dataIso,
      dia_semana: item.diaSemana,
      dia_ordem: item.diaOrdem,
      eh_feriado: item.ehFeriado,
      nome_feriado: item.nomeFeriado || '',
      eh_folga: item.diaSemana === 'DOM', // sugestão inicial: domingo como folga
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
      banco_tipo: item.diaSemana === 'DOM' || item.ehFeriado ? 'feriado' : 'normal',
      inconsistencias: [],
      justificativa: '',
    })
  }

  return folha
}

/**
 * Salva a grade de lançamentos após validações:
 * - Se houver BLOQUEIO ABSOLUTO (7 dias seguidos sem folga), REJEITA e não salva
 * - Recalcula saldos e atualiza a folha mestre
 */
export async function salvarGradePonto(
  folhaId: string,
  lancamentos: PontoLancamentoDiario[],
  tipoJornada: TipoJornadaPonto,
  loja: Loja | null,
  status?: StatusFolhaPonto,
  usuarioId?: string,
): Promise<{
  folha: PontoFolha
  lancamentos: PontoLancamentoDiario[]
  saldoNormalMinutos: number
  saldoFeriadoMinutos: number
  totalTrabalhadoMinutos: number
}> {
  const isShopping = loja?.local_tipo === 'Loja de Shopping'
  const horarioLoja = loja ? await obterHorarioLoja(loja.id) : null
  const campanhas = loja ? await listarCampanhas(loja.id) : []

  // Recalcular e validar
  const resultado = recalcularEValidarGrade(
    lancamentos,
    tipoJornada,
    isShopping,
    horarioLoja,
    campanhas,
  )

  if (resultado.temBloqueio7Dias) {
    throw new Error(
      `BLOQUEIO ABSOLUTO DE CONFORMIDADE: ${resultado.errosBloqueio.join(' | ')}. É proibido gravar folhas com 7 ou mais dias consecutivos sem folga.`,
    )
  }

  // Persistir cada lançamento no PocketBase (incluindo eh_feriado e nome_feriado para feriados manuais/municipais)
  const persistidos: PontoLancamentoDiario[] = []
  for (const item of resultado.lancamentosAtualizados) {
    if (item.id) {
      const atualizado = await pb
        .collection('ponto_lancamentos_diarios')
        .update<PontoLancamentoDiario>(item.id, {
          eh_feriado: Boolean(item.eh_feriado),
          nome_feriado: item.nome_feriado || '',
          eh_folga: Boolean(item.eh_folga),
          entrada: item.entrada || '',
          intervalo1_saida: item.intervalo1_saida || '',
          intervalo1_retorno: item.intervalo1_retorno || '',
          intervalo2_saida: item.intervalo2_saida || '',
          intervalo2_retorno: item.intervalo2_retorno || '',
          saida: item.saida || '',
          horas_trabalhadas_minutos: item.horas_trabalhadas_minutos || 0,
          jornada_prevista_minutos: item.jornada_prevista_minutos || 0,
          credito_minutos: item.credito_minutos || 0,
          debito_minutos: item.debito_minutos || 0,
          saldo_dia_minutos: item.saldo_dia_minutos || 0,
          banco_tipo: item.banco_tipo || 'normal',
          inconsistencias: item.inconsistencias || [],
          justificativa: item.justificativa || '',
        })
      persistidos.push(atualizado)
    }
  }

  // Atualizar a folha mestre
  // Incorpora o saldo inicial carregado (se houver)
  const folhaAtual = await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)
  const saldoInicialNormal = folhaAtual.saldo_inicial_normal_minutos || 0
  const saldoInicialFeriado = folhaAtual.saldo_inicial_feriado_minutos || 0

  const saldoNormalFinalCalculado = resultado.saldoNormalMinutos + saldoInicialNormal
  const saldoFeriadoFinalCalculado = resultado.saldoFeriadoMinutos + saldoInicialFeriado

  const updatePayload: Record<string, any> = {
    saldo_normal_minutos: saldoNormalFinalCalculado,
    saldo_feriado_minutos: saldoFeriadoFinalCalculado,
    total_horas_trabalhadas_minutos: resultado.totalTrabalhadoMinutos,
  }

  if (status) {
    updatePayload.status = status
    if (status === 'Conferida') {
      updatePayload.conferido_por_id = usuarioId || null
      updatePayload.conferido_em = new Date().toISOString()
    }
  }

  const folhaAtualizada = await pb
    .collection('ponto_folhas')
    .update<PontoFolha>(folhaId, updatePayload, {
      expand: 'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    })

  // REGRA (2): CRIAÇÃO AUTOMÁTICA DA PRÓXIMA FOLHA
  // Quando o funcionário preencher a saída do último dia do período (dia 25),
  // o sistema cria automaticamente a folha do próximo ciclo (26/mês_atual a 25/mês_seguinte),
  // já em status "Em preenchimento", para continuar no dia seguinte sem esperar o RH.
  await garantirProximaFolhaCriadaSeUltimoDiaPreenchido(folhaAtualizada, persistidos)

  return {
    folha: folhaAtualizada,
    lancamentos: persistidos,
    saldoNormalMinutos: resultado.saldoNormalMinutos,
    saldoFeriadoMinutos: resultado.saldoFeriadoMinutos,
    totalTrabalhadoMinutos: resultado.totalTrabalhadoMinutos,
  }
}

/**
 * Verifica se o último dia da grade (dia 25) teve a batida de saída preenchida
 * (ou dia marcado como folga com expediente concluído) e garante que a folha
 * da competência seguinte já exista em status "Em preenchimento".
 */
export async function garantirProximaFolhaCriadaSeUltimoDiaPreenchido(
  folha: PontoFolha,
  lancamentos: PontoLancamentoDiario[],
): Promise<PontoFolha | null> {
  if (!folha || !lancamentos || lancamentos.length === 0) return null

  // Identifica o último lançamento do ciclo (último dia, dia 25)
  const ultimoLancamento = lancamentos[lancamentos.length - 1]
  if (!ultimoLancamento) return null

  // Condição para criar próxima folha: saída do dia 25 preenchida (ex.: '18:00')
  const saidaPreenchida = Boolean(ultimoLancamento.saida && ultimoLancamento.saida.trim() !== '')

  if (!saidaPreenchida) {
    return null
  }

  // Próxima competência
  let proxMes = folha.competencia_mes + 1
  let proxAno = folha.competencia_ano
  if (proxMes > 12) {
    proxMes = 1
    proxAno += 1
  }

  try {
    // Verifica se a folha do próximo mês já existe
    const existente = await pb
      .collection('ponto_folhas')
      .getFirstListItem<PontoFolha>(
        `colaborador_id = '${folha.colaborador_id}' && competencia_ano = ${proxAno} && competencia_mes = ${proxMes}`,
      )
      .catch(() => null)

    if (existente) {
      return existente
    }

    // Cria automaticamente a folha do próximo mês já em status "Em preenchimento"
    const novaFolha = await criarFolhaPonto({
      colaboradorId: folha.colaborador_id,
      competenciaAno: proxAno,
      competenciaMes: proxMes,
      tipoJornada: folha.tipo_jornada,
      observacoes: 'Criada automaticamente após preenchimento da saída do dia 25.',
    })

    return novaFolha
  } catch (err: any) {
    console.warn('Não foi possível criar automaticamente a próxima folha:', err?.message || err)
    return null
  }
}

/**
 * Exclui uma folha de ponto e seus lançamentos
 */
export async function excluirFolhaPonto(id: string): Promise<void> {
  await pb.collection('ponto_folhas').delete(id)
}

/**
 * Executa o Fechamento Mensal da Folha de Ponto (Passo 2):
 * - Saldos finais normal e feriado/domingo separados.
 * - Para cada tipo, o RH decide repassar integral/parcial ou pagar integral/parcial.
 * - Parcela paga zera o saldo daquele valor.
 * - Parcela repassada é gravada para carregar automaticamente no próximo período.
 * - Registra evento na collection 'auditoria' com campo entidade='ponto_folhas' (conforme requisito).
 * - Se a folha do mês seguinte já tiver sido criada, atualiza os saldos iniciais dela retroativamente.
 */
export async function fecharFolhaPonto(dados: {
  folhaId: string
  usuarioId: string
  usuarioNome: string
  decisaoNormal: DecisaoSaldoRH
  decisaoFeriado: DecisaoSaldoRH
  saldoNormalMinutos: number
  saldoFeriadoMinutos: number
  repassadoNormalMinutos: number
  pagoNormalMinutos: number
  repassadoFeriadoMinutos: number
  pagoFeriadoMinutos: number
  observacoes?: string
}): Promise<PontoFolha> {
  const folha = await pb.collection('ponto_folhas').getOne<PontoFolha>(dados.folhaId, {
    expand: 'colaborador_id,loja_atuante_id',
  })

  const agoraIso = new Date().toISOString()
  const payloadDadosFechamento: DadosFechamentoPonto = {
    fechado_por_id: dados.usuarioId,
    fechado_por_nome: dados.usuarioNome,
    fechado_em: agoraIso,
    decisao_normal: dados.decisaoNormal,
    decisao_feriado: dados.decisaoFeriado,
    saldo_final_normal_minutos: dados.saldoNormalMinutos,
    saldo_final_feriado_minutos: dados.saldoFeriadoMinutos,
    repassado_normal_minutos: dados.repassadoNormalMinutos,
    pago_normal_minutos: dados.pagoNormalMinutos,
    repassado_feriado_minutos: dados.repassadoFeriadoMinutos,
    pago_feriado_minutos: dados.pagoFeriadoMinutos,
    observacoes: dados.observacoes,
  }

  // Atualizar a folha atual com status 'Fechada' e os saldos decididos
  const folhaFechada = await pb.collection('ponto_folhas').update<PontoFolha>(
    dados.folhaId,
    {
      status: 'Fechada',
      saldo_repassado_normal_minutos: dados.repassadoNormalMinutos,
      saldo_repassado_feriado_minutos: dados.repassadoFeriadoMinutos,
      saldo_pago_normal_minutos: dados.pagoNormalMinutos,
      saldo_pago_feriado_minutos: dados.pagoFeriadoMinutos,
      fechado_por_id: dados.usuarioId,
      fechado_em: agoraIso,
      dados_fechamento: payloadDadosFechamento,
    },
    {
      expand: 'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    },
  )

  // Registrar na collection 'auditoria' (campo real: entidade)
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'ponto_folhas',
      registro_id: dados.folhaId,
      campo: 'FECHAMENTO MENSAL PONTO_FOLHAS',
      valor_anterior: JSON.stringify({
        status: folha.status,
        saldo_normal_minutos: folha.saldo_normal_minutos,
        saldo_feriado_minutos: folha.saldo_feriado_minutos,
      }),
      valor_novo: JSON.stringify({
        status: 'Fechada',
        decisao_normal: dados.decisaoNormal,
        decisao_feriado: dados.decisaoFeriado,
        repassado_normal_minutos: dados.repassadoNormalMinutos,
        pago_normal_minutos: dados.pagoNormalMinutos,
        repassado_feriado_minutos: dados.repassadoFeriadoMinutos,
        pago_feriado_minutos: dados.pagoFeriadoMinutos,
      }),
      justificativa: `Fechamento do ciclo por ${dados.usuarioNome} em ${agoraIso}. Normal: repasse=${dados.repassadoNormalMinutos}m, pago=${dados.pagoNormalMinutos}m. Dom/Fer: repasse=${dados.repassadoFeriadoMinutos}m, pago=${dados.pagoFeriadoMinutos}m.${dados.observacoes ? ' Obs: ' + dados.observacoes : ''}`,
    })
  } catch (errAuditoria) {
    console.warn('Falha ao gravar registro de auditoria do fechamento de ponto:', errAuditoria)
  }

  // REGRA (2): Virada / Fechamento Mensal
  // Aplica os saldos repassados (normal x feriado, integral/parcial) como saldo inicial
  // na folha seguinte JÁ EXISTENTE (atualizar o saldo inicial dela, não criar outra folha).
  // Se a folha seguinte ainda não existir por algum motivo, cria normalmente com estes saldos.
  let proxMes = folha.competencia_mes + 1
  let proxAno = folha.competencia_ano
  if (proxMes > 12) {
    proxMes = 1
    proxAno += 1
  }

  try {
    const folhaSeguinte = await pb
      .collection('ponto_folhas')
      .getFirstListItem<PontoFolha>(
        `colaborador_id = '${folha.colaborador_id}' && competencia_ano = ${proxAno} && competencia_mes = ${proxMes}`,
      )
      .catch(() => null)

    if (folhaSeguinte) {
      // Atualizar saldos iniciais e também recalcular saldo_normal e saldo_feriado da folha seguinte
      // saldo_normal = horas calculadas dos lançamentos da folha seguinte + novo saldo inicial repassado
      const saldoInicialAntigoNormal = folhaSeguinte.saldo_inicial_normal_minutos || 0
      const saldoInicialAntigoFeriado = folhaSeguinte.saldo_inicial_feriado_minutos || 0

      const deltaNormal = dados.repassadoNormalMinutos - saldoInicialAntigoNormal
      const deltaFeriado = dados.repassadoFeriadoMinutos - saldoInicialAntigoFeriado

      const novoSaldoNormal = (folhaSeguinte.saldo_normal_minutos || 0) + deltaNormal
      const novoSaldoFeriado = (folhaSeguinte.saldo_feriado_minutos || 0) + deltaFeriado

      await pb.collection('ponto_folhas').update(folhaSeguinte.id, {
        saldo_inicial_normal_minutos: dados.repassadoNormalMinutos,
        saldo_inicial_feriado_minutos: dados.repassadoFeriadoMinutos,
        saldo_normal_minutos: novoSaldoNormal,
        saldo_feriado_minutos: novoSaldoFeriado,
      })
    } else {
      // Se não existir, criar normalmente já com os saldos repassados
      await criarFolhaPonto({
        colaboradorId: folha.colaborador_id,
        competenciaAno: proxAno,
        competenciaMes: proxMes,
        tipoJornada: folha.tipo_jornada,
        observacoes: 'Criada no fechamento mensal do ciclo anterior.',
      })
    }
  } catch (e) {
    console.warn('Não foi possível sincronizar saldos na folha seguinte:', e)
  }

  return folhaFechada
}

/**
 * Reabre uma folha fechada para edição pelo RH/Admin
 */
export async function reabrirFolhaPonto(
  folhaId: string,
  usuarioId: string,
  usuarioNome: string,
  justificativa: string,
): Promise<PontoFolha> {
  const folha = await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)

  const atualizada = await pb.collection('ponto_folhas').update<PontoFolha>(
    folhaId,
    {
      status: 'Em preenchimento',
      fechado_por_id: null,
      fechado_em: null,
    },
    {
      expand: 'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    },
  )

  // Grava na auditoria
  try {
    await pb.collection('auditoria').create({
      usuario_id: usuarioId,
      entidade: 'ponto_folhas',
      registro_id: folhaId,
      campo: 'REABERTURA PONTO_FOLHAS',
      valor_anterior: JSON.stringify({ status: folha.status }),
      valor_novo: JSON.stringify({ status: 'Em preenchimento' }),
      justificativa: `Folha reaberta por ${usuarioNome}. Motivo: ${justificativa || 'Reabertura autorizada'}`,
    })
  } catch (errAuditoria) {
    console.warn('Falha ao registrar auditoria de reabertura:', errAuditoria)
  }

  return atualizada
}
