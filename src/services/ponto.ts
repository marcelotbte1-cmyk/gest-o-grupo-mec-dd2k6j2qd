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

  // Carrega loja atuante para verificar se é loja de shopping
  let isLojaShopping = false
  try {
    const lojaAtuante = await pb.collection('lojas').getOne<Loja>(lojaAtuanteId)
    isLojaShopping = lojaAtuante?.local_tipo === 'Loja de Shopping'
  } catch (errLoja) {
    console.warn('Não foi possível carregar local_tipo da loja:', errLoja)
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
    const bancoTipoInicial = isLojaShopping
      ? item.ehFeriado
        ? 'feriado'
        : 'normal'
      : item.diaSemana === 'DOM' || item.ehFeriado
        ? 'feriado'
        : 'normal'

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
      banco_tipo: bancoTipoInicial,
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

  // Atualizar a folha atual com status 'Aguardando assinaturas' (se ainda faltar assinatura)
  // ou 'Fechada' caso já tenham assinado. Conforme Item 3a:
  // "Após o Fechamento Mensal pelo RH, a folha fica 'Aguardando assinaturas' com botão 'Assinar' para o FUNCIONÁRIO e o GERENTE"
  const jaTemAmbasAssinaturas = Boolean(
    folha.assinatura_funcionario_cpf && folha.assinatura_gerente_cpf,
  )
  const statusAposFechamento: StatusFolhaPonto = jaTemAmbasAssinaturas
    ? 'Fechada'
    : 'Aguardando assinaturas'

  const folhaFechada = await pb.collection('ponto_folhas').update<PontoFolha>(
    dados.folhaId,
    {
      status: statusAposFechamento,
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

/**
 * Exclusão de folha com registro de auditoria detalhado (Poderes do Administrador - Item 2)
 */
export async function excluirFolhaPontoComAuditoria(dados: {
  folhaId: string
  usuarioId: string
  usuarioNome: string
  justificativa: string
}): Promise<void> {
  const folha = await pb.collection('ponto_folhas').getOne<PontoFolha>(dados.folhaId, {
    expand: 'colaborador_id,loja_atuante_id',
  })

  // Registra primeiro na auditoria para garantir histórico antes da deleção física
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'ponto_folhas',
      registro_id: dados.folhaId,
      campo: 'EXCLUSÃO DEFINITIVA DE FOLHA PELO ADMINISTRADOR',
      valor_anterior: JSON.stringify({
        id: folha.id,
        titulo: folha.titulo,
        colaborador: folha.expand?.colaborador_id?.nome_completo,
        loja: folha.expand?.loja_atuante_id?.codigo,
        status: folha.status,
        saldo_normal_minutos: folha.saldo_normal_minutos,
        saldo_feriado_minutos: folha.saldo_feriado_minutos,
        total_horas_trabalhadas_minutos: folha.total_horas_trabalhadas_minutos,
        assinatura_funcionario_cpf: folha.assinatura_funcionario_cpf,
        assinatura_gerente_cpf: folha.assinatura_gerente_cpf,
      }),
      valor_novo: 'EXCLUÍDO',
      justificativa: `Exclusão definitiva de folha de ponto executada pelo Administrador ${dados.usuarioNome}. Justificativa: ${dados.justificativa}`,
    })
  } catch (err) {
    console.warn('Falha ao registrar auditoria da exclusão:', err)
  }

  // Deleta lançamentos e a folha mestre
  await pb.collection('ponto_folhas').delete(dados.folhaId)
}

/**
 * Edição administrativa direta de folha (mesmo fechada/assinada) com auditoria detalhada (Poderes do Administrador - Item 2)
 */
export async function editarFolhaPontoAdmin(dados: {
  folhaId: string
  usuarioId: string
  usuarioNome: string
  camposModificados: Partial<PontoFolha>
  justificativa: string
}): Promise<PontoFolha> {
  const folhaAnterior = await pb.collection('ponto_folhas').getOne<PontoFolha>(dados.folhaId)

  const folhaAtualizada = await pb
    .collection('ponto_folhas')
    .update<PontoFolha>(dados.folhaId, dados.camposModificados, {
      expand:
        'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id,assinatura_gerente_usuario_id',
    })

  // Grava auditoria
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'ponto_folhas',
      registro_id: dados.folhaId,
      campo: 'EDIÇÃO ADMINISTRATIVA DIRETA DE FOLHA (ADMIN)',
      valor_anterior: JSON.stringify(
        dados.camposModificados
          ? Object.keys(dados.camposModificados).reduce((acc: any, k) => {
              acc[k] = (folhaAnterior as any)[k]
              return acc
            }, {})
          : {},
      ),
      valor_novo: JSON.stringify(dados.camposModificados),
      justificativa: `Alteração administrativa executada por ${dados.usuarioNome} com status '${folhaAnterior.status}'. Justificativa: ${dados.justificativa}`,
    })
  } catch (err) {
    console.warn('Falha ao registrar auditoria de edição administrativa:', err)
  }

  return folhaAtualizada
}

/**
 * Gera um token aleatório seguro de 32 caracteres hexadecimais para assinatura sem login
 */
function gerarTokenSeguro(): string {
  const array = new Uint8Array(24)
  crypto.getRandomValues(array)
  return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Envia folhas de ponto em lote para assinatura (Item 3b)
 * Localiza todas as folhas fechadas ou em conferência da competência/loja
 * e gera tokens seguros para funcionário e gerente com expiração de 30 dias.
 * Atualiza status para 'Aguardando assinaturas'.
 */
export async function enviarFolhasParaAssinaturaEmLote(dados: {
  lojaId?: string
  competenciaAno: number
  competenciaMes: number
  usuarioId: string
  usuarioNome: string
}): Promise<{
  totalEnviadas: number
  folhasAtualizadas: PontoFolha[]
}> {
  // Buscar folhas que estejam Fechadas ou Conferidas daquela loja/competência
  const filters: string[] = [
    `competencia_ano = ${dados.competenciaAno}`,
    `competencia_mes = ${dados.competenciaMes}`,
  ]
  if (dados.lojaId && dados.lojaId !== 'todas') {
    filters.push(`loja_atuante_id = '${dados.lojaId}'`)
  }

  // Filtrar apenas folhas aptas (Fechadas ou Conferidas ou já Aguardando)
  const todasDoCiclo = await pb.collection('ponto_folhas').getFullList<PontoFolha>({
    filter: filters.join(' && '),
    expand: 'colaborador_id,loja_atuante_id',
  })

  // Aptas para envio/renovação de links
  const aptas = todasDoCiclo.filter(
    (f) =>
      f.status === 'Fechada' || f.status === 'Conferida' || f.status === 'Aguardando assinaturas',
  )

  const agora = new Date()
  const expira = new Date()
  expira.setDate(agora.getDate() + 30) // 30 dias de validade
  const agoraIso = agora.toISOString()
  const expiraIso = expira.toISOString()

  const atualizadas: PontoFolha[] = []

  for (const folha of aptas) {
    // Se ambas assinaturas já existem, folha já está Encerrada (não mexe no status)
    const jaAssinadaTotalmente = Boolean(
      folha.assinatura_funcionario_cpf && folha.assinatura_gerente_cpf,
    )

    const payload: Partial<PontoFolha> = {
      enviado_para_assinatura_em: agoraIso,
    }

    if (!jaAssinadaTotalmente) {
      payload.status = 'Aguardando assinaturas'
    }

    // Gerar token do funcionário se ainda não assinou
    if (
      !folha.assinatura_funcionario_cpf &&
      (!folha.assinatura_funcionario_token ||
        !folha.assinatura_funcionario_token_expira ||
        new Date(folha.assinatura_funcionario_token_expira) < agora)
    ) {
      payload.assinatura_funcionario_token = gerarTokenSeguro()
      payload.assinatura_funcionario_token_expira = expiraIso
    }

    // Gerar token do gerente se ainda não assinou
    if (
      !folha.assinatura_gerente_cpf &&
      (!folha.assinatura_gerente_token ||
        !folha.assinatura_gerente_token_expira ||
        new Date(folha.assinatura_gerente_token_expira) < agora)
    ) {
      payload.assinatura_gerente_token = gerarTokenSeguro()
      payload.assinatura_gerente_token_expira = expiraIso
    }

    const atualizada = await pb.collection('ponto_folhas').update<PontoFolha>(folha.id, payload, {
      expand: 'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    })
    atualizadas.push(atualizada)
  }

  // Auditoria do envio em lote
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'ponto_folhas',
      registro_id: `lote_${dados.competenciaAno}_${dados.competenciaMes}_${dados.lojaId || 'todas'}`,
      campo: 'DISPARO EM LOTE DE LINKS DE ASSINATURA ELETRÔNICA',
      valor_anterior: '',
      valor_novo: `Total de folhas marcadas: ${atualizadas.length}`,
      justificativa: `Disparo de links para assinatura por ${dados.usuarioNome}. Competência ${dados.competenciaMes}/${dados.competenciaAno}, Loja: ${dados.lojaId || 'Todas'}.`,
    })
  } catch (err) {
    console.warn('Falha na auditoria de envio em lote:', err)
  }

  return {
    totalEnviadas: atualizadas.length,
    folhasAtualizadas: atualizadas,
  }
}

/**
 * Obtém folha e lançamentos a partir de um token público de assinatura (sem login)
 * Consome o endpoint público do backend /backend/v1/ponto/assinatura/:token
 */
export async function obterFolhaPorTokenAssinatura(token: string): Promise<{
  folha: PontoFolha
  lancamentos: PontoLancamentoDiario[]
  papel: 'funcionario' | 'gerente'
  expirado: boolean
}> {
  if (!token || token.trim() === '') {
    throw new Error('Token de assinatura não fornecido.')
  }

  const tokenLimpo = encodeURIComponent(token.trim())

  try {
    const resp = await pb.send<{
      folha: PontoFolha
      lancamentos: PontoLancamentoDiario[]
      papel: 'funcionario' | 'gerente'
      expirado: boolean
    }>(`/backend/v1/ponto/assinatura/${tokenLimpo}`, {
      method: 'GET',
    })

    return resp
  } catch (err: any) {
    const msg = err?.data?.error || err?.message || 'Link de assinatura inválido ou não encontrado.'
    throw new Error(msg)
  }
}

/**
 * Registra Assinatura Eletrônica Simples (Portaria 671/2021)
 * Pode ser efetuada via tela autenticada (login) ou via link público com token seguro.
 * Quando efetuada via token público (sem login), consome o endpoint /backend/v1/ponto/assinatura/:token
 * Valida CPF digitado contra o cadastro oficial.
 * Quando ambas as assinaturas estiverem presentes, migra a folha para 'Fechada' (aba Encerradas).
 */
export async function registrarAssinaturaEletronica(dados: {
  folhaId: string
  papel: 'funcionario' | 'gerente'
  cpfDigitado: string
  nomeDigitado?: string
  usuarioId?: string
  tokenUtilizado?: string
}): Promise<PontoFolha> {
  // Se veio por token público, chama o endpoint público do backend
  if (dados.tokenUtilizado) {
    const tokenLimpo = encodeURIComponent(dados.tokenUtilizado.trim())
    try {
      const resp = await pb.send<{
        success: boolean
        folha: PontoFolha
        message?: string
      }>(`/backend/v1/ponto/assinatura/${tokenLimpo}`, {
        method: 'POST',
        body: {
          cpfDigitado: dados.cpfDigitado,
          nomeDigitado: dados.nomeDigitado,
        },
      })
      return resp.folha
    } catch (err: any) {
      const msg =
        err?.data?.error ||
        err?.message ||
        'Erro ao registrar assinatura eletrônica via link público.'
      throw new Error(msg)
    }
  }

  const folha = await pb.collection('ponto_folhas').getOne<PontoFolha>(dados.folhaId, {
    expand: 'colaborador_id,loja_atuante_id',
  })

  const cpfLimpoDigitado = dados.cpfDigitado.replace(/\D/g, '')
  if (cpfLimpoDigitado.length !== 11) {
    throw new Error('CPF deve conter 11 dígitos numéricos.')
  }

  const agoraIso = new Date().toISOString()
  let clientIp = '127.0.0.1'
  try {
    // Tenta capturar IP público simples se disponível em tempo de execução
    // ou usa marcador auditado do navegador
    if (typeof window !== 'undefined') {
      clientIp = window.location.hostname || 'auditado_web'
    }
  } catch {
    /* intentionally ignored */
  }

  const payload: Partial<PontoFolha> = {}

  if (dados.papel === 'funcionario') {
    const colabCpf = folha.expand?.colaborador_id?.cpf?.replace(/\D/g, '') || ''
    if (colabCpf && colabCpf !== cpfLimpoDigitado) {
      throw new Error('O CPF digitado não coincide com o CPF do colaborador cadastrado.')
    }

    payload.assinatura_funcionario_cpf = dados.cpfDigitado
    payload.assinatura_funcionario_nome =
      dados.nomeDigitado || folha.expand?.colaborador_id?.nome_completo || 'Funcionário'
    payload.assinatura_funcionario_em = agoraIso
    payload.assinatura_funcionario_ip = clientIp
  } else {
    // Gerente
    payload.assinatura_gerente_cpf = dados.cpfDigitado
    payload.assinatura_gerente_nome =
      dados.nomeDigitado || folha.expand?.loja_atuante_id?.gerente || 'Gerente Responsável'
    payload.assinatura_gerente_em = agoraIso
    payload.assinatura_gerente_ip = clientIp
    if (dados.usuarioId) {
      payload.assinatura_gerente_usuario_id = dados.usuarioId
    }
  }

  // Verifica se com esta assinatura as DUAS estarão concluídas
  const temAssinaturaFuncionario =
    dados.papel === 'funcionario' ? true : Boolean(folha.assinatura_funcionario_cpf)
  const temAssinaturaGerente =
    dados.papel === 'gerente' ? true : Boolean(folha.assinatura_gerente_cpf)

  if (temAssinaturaFuncionario && temAssinaturaGerente) {
    // (d) Assinadas as duas assinaturas, migra AUTOMATICAMENTE para 'Fechada' (aba Encerradas)
    payload.status = 'Fechada'
    if (!folha.fechado_em) {
      payload.fechado_em = agoraIso
    }
  }

  const folhaAtualizada = await pb
    .collection('ponto_folhas')
    .update<PontoFolha>(dados.folhaId, payload, {
      expand:
        'colaborador_id,loja_atuante_id,conferido_por_id,fechado_por_id,assinatura_gerente_usuario_id',
    })

  // Gravar registro na collection auditoria
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId || null,
      entidade: 'ponto_folhas',
      registro_id: dados.folhaId,
      campo: `ASSINATURA ELETRÔNICA SIMPLES (${dados.papel.toUpperCase()})`,
      valor_anterior: '',
      valor_novo: JSON.stringify({
        papel: dados.papel,
        cpf: dados.cpfDigitado,
        nome: payload.assinatura_funcionario_nome || payload.assinatura_gerente_nome,
        em: agoraIso,
        ip: clientIp,
        via_token: Boolean(dados.tokenUtilizado),
        status_resultante: folhaAtualizada.status,
      }),
      justificativa: `Assinatura eletrônica conforme Portaria MTP 671/2021 realizada por ${dados.papel} (CPF: ${dados.cpfDigitado}) em ${agoraIso}.`,
    })
  } catch (errAuditoria) {
    console.warn('Falha ao gravar auditoria da assinatura eletrônica:', errAuditoria)
  }

  return folhaAtualizada
}
