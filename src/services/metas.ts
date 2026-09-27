import pb from '@/lib/pocketbase/client'
import type {
  MetaModeloOperacao,
  MetaLojaConfig,
  MetaMensal,
  MetaDistribuicaoDiaria,
  Fechamento,
  CodigoModeloOperacao,
} from '@/types'

/**
 * Listar modelos de operação cadastrados
 */
export async function listarModelosOperacao(): Promise<MetaModeloOperacao[]> {
  try {
    return await pb.collection('metas_modelos_operacao').getFullList<MetaModeloOperacao>({
      filter: 'ativo = true',
      sort: 'codigo',
    })
  } catch (err) {
    console.warn('Erro ao listar modelos de operação:', err)
    return []
  }
}

/**
 * Obter ou criar vínculo de configuração de modelo de uma loja
 */
export async function obterOuCriarConfigLoja(lojaId: string): Promise<MetaLojaConfig | null> {
  try {
    const list = await pb.collection('metas_lojas_config').getFullList<MetaLojaConfig>({
      filter: `loja_id = '${lojaId}'`,
      expand: 'modelo_id,loja_id',
    })

    if (list.length > 0) {
      return list[0]
    }

    // Se não existir, descobre o modelo padrão pela loja
    const loja = await pb.collection('lojas').getOne(lojaId)
    const cod = (loja.codigo || '').toUpperCase()
    const seg = (loja.segmento || '').toLowerCase()

    let codModelo: CodigoModeloOperacao = 'cacau_pingo'
    if (cod.includes('03') || cod.includes('UNDER') || seg.includes('multimarcas')) {
      codModelo = 'under_down'
    } else if (
      cod.includes('04') ||
      cod.includes('09') ||
      cod.includes('10') ||
      seg.includes('havaianas')
    ) {
      codModelo = 'havaianas'
    }

    const modRec = await pb
      .collection('metas_modelos_operacao')
      .getFirstListItem(`codigo = '${codModelo}'`)

    const novo = await pb.collection('metas_lojas_config').create<MetaLojaConfig>({
      loja_id: lojaId,
      modelo_id: modRec.id,
      observacoes: 'Vínculo automático criado',
    })

    return await pb.collection('metas_lojas_config').getOne<MetaLojaConfig>(novo.id, {
      expand: 'modelo_id,loja_id',
    })
  } catch (err) {
    console.error('Erro ao obter/criar config de loja de metas:', err)
    return null
  }
}

/**
 * Atualizar modelo de operação vinculado à loja
 */
export async function atualizarConfigLoja(
  configId: string,
  modeloId: string,
  observacoes?: string,
  usuarioId?: string,
): Promise<MetaLojaConfig> {
  const antigo = await pb
    .collection('metas_lojas_config')
    .getOne(configId)
    .catch(() => null)
  const res = await pb.collection('metas_lojas_config').update<MetaLojaConfig>(
    configId,
    {
      modelo_id: modeloId,
      observacoes: observacoes ?? '',
    },
    {
      expand: 'modelo_id,loja_id',
    },
  )

  if (usuarioId && antigo && antigo.modelo_id !== modeloId) {
    try {
      await pb.collection('auditoria').create({
        usuario_id: usuarioId,
        entidade: 'metas_lojas_config',
        registro_id: configId,
        campo: 'modelo_id',
        valor_anterior: antigo.modelo_id,
        valor_novo: modeloId,
        justificativa: 'Alteração do modelo de operação da loja',
      })
    } catch (e) {
      console.warn('Erro ao registrar auditoria:', e)
    }
  }

  return res
}

/**
 * Listar metas mensais de uma loja em um determinado ano (ou anos)
 */
export async function listarMetasMensaisLoja(
  lojaId: string,
  ano: number,
): Promise<{ atual: MetaMensal[]; anterior: MetaMensal[] }> {
  try {
    const atual = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && ano = ${ano}`,
      sort: 'mes',
    })

    const anterior = await pb.collection('metas_mensais').getFullList<MetaMensal>({
      filter: `loja_id = '${lojaId}' && ano = ${ano - 1}`,
      sort: 'mes',
    })

    return { atual, anterior }
  } catch (err) {
    console.warn('Erro ao carregar metas mensais da loja:', err)
    return { atual: [], anterior: [] }
  }
}

/**
 * Buscar resumo sugerido dos fechamentos diários para uma loja e competência
 */
export async function buscarRealizadoSugeridoFechamentos(
  lojaId: string,
  competencia: string, // 'YYYY-MM'
): Promise<{
  faturamentoTotal: number
  totalTickets: number
  ticketMedio: number
  diasComFechamento: number
}> {
  try {
    const inicio = `${competencia}-01`
    const fim = `${competencia}-31`

    const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
      filter: `loja_id = '${lojaId}' && data >= '${inicio}' && data <= '${fim}'`,
    })

    let faturamentoTotal = 0
    let totalTickets = 0
    let diasComFechamento = 0

    for (const f of fechamentos) {
      faturamentoTotal += f.total_dia || 0
      totalTickets += f.quantidade_tickets || 0
      if ((f.total_dia || 0) > 0 || (f.quantidade_tickets || 0) > 0) {
        diasComFechamento++
      }
    }

    const ticketMedio = totalTickets > 0 ? faturamentoTotal / totalTickets : 0

    return {
      faturamentoTotal,
      totalTickets,
      ticketMedio: Math.round(ticketMedio * 100) / 100,
      diasComFechamento,
    }
  } catch (err) {
    console.warn('Erro ao buscar fechamentos para sugestão:', err)
    return {
      faturamentoTotal: 0,
      totalTickets: 0,
      ticketMedio: 0,
      diasComFechamento: 0,
    }
  }
}

/**
 * Salvar (criar ou atualizar) registro de meta mensal com auditoria
 */
export async function salvarMetaMensal(
  dados: Partial<MetaMensal> & { loja_id: string; ano: number; mes: number },
  usuarioId?: string,
): Promise<MetaMensal> {
  const competencia = `${dados.ano}-${String(dados.mes).padStart(2, '0')}`
  const payload = {
    ...dados,
    competencia,
  }

  // Verificar se já existe registro para a competência
  let existente: MetaMensal | null = null
  try {
    existente = await pb
      .collection('metas_mensais')
      .getFirstListItem<MetaMensal>(
        `loja_id = '${dados.loja_id}' && competencia = '${competencia}'`,
      )
  } catch (_) {
    existente = null
  }

  let res: MetaMensal
  if (existente?.id) {
    res = await pb.collection('metas_mensais').update<MetaMensal>(existente.id, payload)
    if (usuarioId) {
      try {
        await pb.collection('auditoria').create({
          usuario_id: usuarioId,
          entidade: 'metas_mensais',
          registro_id: existente.id,
          campo: 'geral',
          valor_anterior: JSON.stringify(existente),
          valor_novo: JSON.stringify(res),
          justificativa: `Atualização de meta/realizado para ${competencia}`,
        })
      } catch (e) {
        console.warn('Erro ao registrar auditoria:', e)
      }
    }
  } else {
    res = await pb.collection('metas_mensais').create<MetaMensal>(payload)
    if (usuarioId) {
      try {
        await pb.collection('auditoria').create({
          usuario_id: usuarioId,
          entidade: 'metas_mensais',
          registro_id: res.id,
          campo: 'criacao',
          valor_anterior: '',
          valor_novo: JSON.stringify(res),
          justificativa: `Criação inicial de meta para ${competencia}`,
        })
      } catch (e) {
        console.warn('Erro ao registrar auditoria:', e)
      }
    }
  }

  return res
}

/**
 * Listar distribuição diária de uma competência
 */
export async function listarDistribuicaoDiaria(
  lojaId: string,
  competencia: string, // 'YYYY-MM'
): Promise<MetaDistribuicaoDiaria[]> {
  try {
    return await pb.collection('metas_distribuicao_diaria').getFullList<MetaDistribuicaoDiaria>({
      filter: `loja_id = '${lojaId}' && competencia = '${competencia}'`,
      sort: 'data',
    })
  } catch (err) {
    console.warn('Erro ao listar distribuição diária:', err)
    return []
  }
}

/**
 * Calcular pesos dos dias da semana com base no histórico de fechamentos da loja
 * Retorna pesos normalizados por dia da semana (0: Domingo, 1: Segunda, ..., 6: Sábado)
 */
export async function calcularPesosDiasSemana(lojaId: string): Promise<Record<number, number>> {
  // Padrão de fallback equilibrado para varejo/shopping
  const pesosDefault: Record<number, number> = {
    0: 0.16, // Domingo (forte em shopping)
    1: 0.1, // Segunda
    2: 0.11, // Terça
    3: 0.12, // Quarta
    4: 0.14, // Quinta
    5: 0.18, // Sexta
    6: 0.19, // Sábado
  }

  try {
    // Buscar até 100 últimos fechamentos com faturamento da loja
    const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
      filter: `loja_id = '${lojaId}' && total_dia > 0`,
      sort: '-data',
      limit: 100,
    })

    if (fechamentos.length < 14) {
      return pesosDefault
    }

    const totaisPorDia: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }
    const contagemPorDia: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }

    for (const f of fechamentos) {
      if (!f.data) continue
      const dataStr = f.data.substring(0, 10)
      const parts = dataStr.split('-')
      if (parts.length < 3) continue
      const dt = new Date(
        parseInt(parts[0], 10),
        parseInt(parts[1], 10) - 1,
        parseInt(parts[2], 10),
        12,
      )
      const day = dt.getDay()
      totaisPorDia[day] += f.total_dia || 0
      contagemPorDia[day]++
    }

    // Média por dia da semana
    const medias: Record<number, number> = {}
    let somaMedias = 0
    for (let d = 0; d <= 6; d++) {
      const media = contagemPorDia[d] > 0 ? totaisPorDia[d] / contagemPorDia[d] : 1
      medias[d] = media
      somaMedias += media
    }

    if (somaMedias <= 0) return pesosDefault

    const pesosCalculados: Record<number, number> = {}
    for (let d = 0; d <= 6; d++) {
      pesosCalculados[d] = Math.round((medias[d] / somaMedias) * 1000) / 1000
    }

    return pesosCalculados
  } catch (err) {
    console.warn('Falha ao calcular pesos dinâmicos de dia da semana:', err)
    return pesosDefault
  }
}

const NOMES_DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

/**
 * Gerar ou recalcular a distribuição diária de um mês
 */
export async function gerarDistribuicaoDiaria(
  lojaId: string,
  competencia: string, // 'YYYY-MM'
  metaFaturamentoMensal: number,
  metaMecMensal?: number,
  metaCacauMensal?: number,
  metaTmMensal?: number,
  metaTicketsMensal?: number,
): Promise<MetaDistribuicaoDiaria[]> {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  const totalDiasMes = new Date(ano, mes, 0).getDate()

  const pesosSemana = await calcularPesosDiasSemana(lojaId)

  // 1. Montar os dias do mês e somar o peso total do mês
  interface DiaInfo {
    dia: number
    dataStr: string
    diaSemanaNum: number
    diaSemanaNome: string
    pesoBruto: number
  }

  const dias: DiaInfo[] = []
  let somaPesosMes = 0

  for (let dia = 1; dia <= totalDiasMes; dia++) {
    const dt = new Date(ano, mes - 1, dia, 12)
    const diaSemanaNum = dt.getDay()
    const diaSemanaNome = NOMES_DIAS_SEMANA[diaSemanaNum]
    const pesoBruto = pesosSemana[diaSemanaNum] || 0.14
    somaPesosMes += pesoBruto

    const dataStr = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    dias.push({
      dia,
      dataStr,
      diaSemanaNum,
      diaSemanaNome,
      pesoBruto,
    })
  }

  // 2. Buscar fechamentos reais já existentes no mês para preencher realizado diário
  const fechamentos = await pb.collection('fechamentos').getFullList<Fechamento>({
    filter: `loja_id = '${lojaId}' && data >= '${competencia}-01' && data <= '${competencia}-${String(totalDiasMes).padStart(2, '0')}'`,
  })

  const fechamentosPorData = new Map<string, Fechamento>()
  for (const f of fechamentos) {
    if (f.data) {
      fechamentosPorData.set(f.data.substring(0, 10), f)
    }
  }

  // 3. Buscar distribuição já existente para preservar ajustes manuais caso existam
  const existentes = await listarDistribuicaoDiaria(lojaId, competencia)
  const existentesMap = new Map<string, MetaDistribuicaoDiaria>()
  for (const e of existentes) {
    if (e.data) {
      existentesMap.set(e.data.substring(0, 10), e)
    }
  }

  const resultados: MetaDistribuicaoDiaria[] = []

  for (const d of dias) {
    const proporcao = somaPesosMes > 0 ? d.pesoBruto / somaPesosMes : 1 / totalDiasMes
    const metaFatDia = Math.round(metaFaturamentoMensal * proporcao * 100) / 100
    const metaMecDia = metaMecMensal ? Math.round(metaMecMensal * proporcao * 100) / 100 : 0
    const metaCacauDia = metaCacauMensal ? Math.round(metaCacauMensal * proporcao * 100) / 100 : 0
    const metaTmDia = metaTmMensal || 0
    const metaTicketsDia =
      metaTmDia > 0
        ? Math.round(metaFatDia / metaTmDia)
        : metaTicketsMensal
          ? Math.round(metaTicketsMensal * proporcao)
          : 0

    const fReal = fechamentosPorData.get(d.dataStr)
    const jaExiste = existentesMap.get(d.dataStr)

    const payload: Partial<MetaDistribuicaoDiaria> = {
      loja_id: lojaId,
      data: `${d.dataStr} 00:00:00.000Z`,
      competencia,
      dia_mes: d.dia,
      dia_semana: d.diaSemanaNome,
      peso_dia: Math.round(proporcao * 10000) / 100, // em %
      meta_faturamento_dia: metaFatDia,
      meta_mec_dia: metaMecDia,
      meta_cacau_dia: metaCacauDia,
      meta_tm_dia: metaTmDia,
      meta_tickets_dia: metaTicketsDia,
    }

    // Se houver realizado no fechamento e não houver realizado manual prevalecendo
    if (fReal) {
      payload.realizado_faturamento_dia = fReal.total_dia || 0
      payload.realizado_tickets_dia = fReal.quantidade_tickets || 0
      payload.realizado_tm_dia = fReal.ticket_medio || 0
    } else if (jaExiste?.realizado_faturamento_dia !== undefined) {
      payload.realizado_faturamento_dia = jaExiste.realizado_faturamento_dia
      payload.realizado_tickets_dia = jaExiste.realizado_tickets_dia
      payload.realizado_tm_dia = jaExiste.realizado_tm_dia
    }

    if (jaExiste?.id) {
      const atualizado = await pb
        .collection('metas_distribuicao_diaria')
        .update<MetaDistribuicaoDiaria>(jaExiste.id, payload)
      resultados.push(atualizado)
    } else {
      const criado = await pb
        .collection('metas_distribuicao_diaria')
        .create<MetaDistribuicaoDiaria>(payload)
      resultados.push(criado)
    }
  }

  return resultados
}

/**
 * Atualizar um dia específico da distribuição diária manualmente
 */
export async function atualizarDiaDistribuicao(
  id: string,
  dados: Partial<MetaDistribuicaoDiaria>,
): Promise<MetaDistribuicaoDiaria> {
  return await pb.collection('metas_distribuicao_diaria').update<MetaDistribuicaoDiaria>(id, dados)
}
