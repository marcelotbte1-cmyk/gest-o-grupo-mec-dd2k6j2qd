import pb from '@/lib/pocketbase/client'
import type {
  PontoFolha,
  PontoLancamentoDiario,
  PontoLojaHorario,
  PontoCampanha,
  TipoCampanhaPonto,
  TipoJornadaPonto,
  TipoDiaPonto,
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
  normalizarEscalaPonto,
} from '@/lib/pontoCalculos'
import {
  validarIntervalosCLTGrade,
  montarMensagemBloqueioIntervalos,
} from '@/lib/pontoIntervaloCLT'
import { diaEditavelFuncionario } from '@/services/pontoBloqueio'
import {
  obterJanelaContratoColaborador,
  diaForaDaJanelaContrato,
  rotuloAvisoJanela,
  normalizarLancamentosForaDaJanela,
  validarGradeDentroDaJanela,
  type JanelaContrato,
} from '@/lib/pontoJanelaContrato'
import {
  obterPeriodosFeriasColaborador,
  diaEmFerias,
  diaFuturo,
  rotuloAvisoDiaFuturo,
  normalizarLancamentosDiaFuturoEFerias,
} from '@/lib/pontoDiaFuturoFerias'
import { comEstampaPreenchidoEm, comRetry429 } from '@/lib/pontoAutosave'
import {
  aplicarLimiteExtrasNoLoteServicos,
  gravarDiasTruncadosExtras,
} from '@/lib/pontoLimiteExtrasServicos'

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
    sort: '-competencia_ano,-competencia_mes,-created',
    expand:
      'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
  })

  // REGRAS DE EXIBIÇÃO: a listagem nunca mostra folha de colaborador que
  // (a) não esteja com situação 'Ativo' (inativo não pertence mais ao grupo,
  // mesmo com rescisão no meio do ciclo) nem de (b) cargo de confiança / cargo
  // fora de funcionario/confeiteira (gerentes, supervisores e áreas usam
  // Controle de Folgas). Exceção: o próprio funcionário vendo a própria folha
  // (colaboradorId informado), que deve sempre aparecer.
  const visiveis = records.filter((f) => {
    if (colaboradorId) return true
    const colab = f.expand?.colaborador_id as Colaborador | undefined
    if (!colab) return true
    if ((colab.situacao || '') !== 'Ativo') return false
    return cargoTemFolhaPonto(colab)
  })

  // Ordenação client-side por nome do colaborador para evitar dependência de campo aninhado no sort do backend
  visiveis.sort((a, b) => {
    const nomeA = a.expand?.colaborador_id?.nome_completo || ''
    const nomeB = b.expand?.colaborador_id?.nome_completo || ''
    return nomeA.localeCompare(nomeB, 'pt-BR', { sensitivity: 'base' })
  })

  return visiveis
}

/** True quando a loja usa a escala 5x2 (lojas.escala_5x2); false = 12/36. */
export function resolverEscala5x2Loja(loja?: { escala_5x2?: boolean } | null): boolean {
  return Boolean(loja?.escala_5x2)
}

/**
 * Sexo do colaborador (colaboradores.sexo) para a regra 5x2 "domingo sim,
 * domingo não". Indisponível resolve vazio — nunca bloqueia o fluxo.
 */
export async function resolverSexoFolhaId(colaboradorId: string): Promise<string | null> {
  if (!colaboradorId) return null
  try {
    const colab = await pb.collection('colaboradores').getOne<any>(colaboradorId)
    return String(colab?.sexo || '').trim() || null
  } catch {
    return null
  }
}

/**
 * Resolve a escala (EscalaPonto) e o sexo do colaborador de uma folha a partir
 * do banco — usados como parâmetros do motor de cálculo em TODOS os caminhos
 * de recálculo/gravação (5x2 vs 12/36 + regra domingo sim/não).
 * Falha resolve padrão (12/36, sexo indefinido) — nunca bloqueia o fluxo.
 */
export async function resolverEscalaESexoFolha(
  folha: PontoFolha,
): Promise<{ escala: '5x2' | '12x36'; sexoColaborador?: string | null }> {
  const escala = normalizarEscalaPonto(
    (folha.expand?.loja_atuante_id as Loja | undefined)?.escala_5x2 === true ? '5x2' : undefined,
  )
  let sexoColaborador: string | null = null
  const colabId = String((folha as any).colaborador_id || '')
  if (colabId) {
    try {
      const colab = await pb.collection('colaboradores').getOne<any>(colabId)
      sexoColaborador = String(colab?.sexo || '').trim() || null
    } catch {
      /* colaborador indisponível — sexo indefinido */
    }
  }
  return { escala, sexoColaborador }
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
    expand:
      'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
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
 * Exceção 6h: resolve o tipo de jornada de uma folha (colaborador > contrato >
 * folha). O cadastro do colaborador é a fonte de verdade; folha e contrato são
 * fallback (folhas antigas). Falha resolve '8h' — nunca bloqueia o fluxo.
 */
export async function resolverTipoJornadaFolha(folhaId: string): Promise<TipoJornadaPonto> {
  try {
    const folha = await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)
    const colabId = String((folha as any).colaborador_id || '')
    if (colabId) {
      try {
        const colab = await pb.collection('colaboradores').getOne<any>(colabId)
        const tj = String(colab?.tipo_jornada || '').trim()
        if (tj === '6h' || tj === '8h' || tj === '4h') return tj as TipoJornadaPonto
      } catch {
        /* colaborador indisponível — tenta o contrato */
      }
      try {
        const contratos = await pb.collection('contratos_trabalho').getFullList<any>({
          filter: `colaborador_id = '${colabId}' && excluido_em = ''`,
          sort: '-data_inicio',
        })
        for (const c of contratos) {
          const tj = String(c?.tipo_jornada || '').trim()
          if (tj === '6h' || tj === '8h' || tj === '4h') return tj as TipoJornadaPonto
        }
      } catch {
        /* contrato indisponível — cai na folha */
      }
    }
    const tjFolha = String((folha as any)?.tipo_jornada || '').trim()
    if (tjFolha === '6h' || tjFolha === '8h' || tjFolha === '4h') {
      return tjFolha as TipoJornadaPonto
    }
  } catch {
    /* folha indisponível — fallback */
  }
  return '8h' as TipoJornadaPonto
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
    // expand garantido no retorno: a grade substitui a linha pelo registro salvo
    // e depende de expand.loja_id para exibir código/nome da loja
    return await pb
      .collection('ponto_loja_horarios')
      .update<PontoLojaHorario>(existente.id, dados, {
        expand: 'loja_id',
      })
  }
  return await pb
    .collection('ponto_loja_horarios')
    .create<PontoLojaHorario>(dados, { expand: 'loja_id' })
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
    tipo?: TipoCampanhaPonto
  },
): Promise<PontoCampanha> {
  if (dados.id) {
    return await pb.collection('ponto_campanhas').update<PontoCampanha>(dados.id, dados)
  }
  return await pb
    .collection('ponto_campanhas')
    .create<PontoCampanha>({ tipo: 'abertura', ...dados })
}

/**
 * Exclui uma campanha
 */
export async function excluirCampanha(id: string): Promise<void> {
  await pb.collection('ponto_campanhas').delete(id)
}

/**
 * PERFIS COM FOLHA DE PONTO — fonte de verdade do Grupo MeC.
 * Só colaborador de loja tem folha: cargo com cargos.perfil_politica_chave
 * 'funcionario' ou 'confeiteira'. Gerente, supervisores, áreas e escritório
 * (cargo de confiança) NÃO têm folha de ponto — usam Controle de Folgas.
 * Colaborador sem cargo definido mantém o comportamento anterior (elegível).
 */
export function cargoTemFolhaPonto(colaborador: {
  cargo_confianca?: boolean
  expand?: { cargo_id?: { perfil_politica_chave?: string | null; nome?: string } | null } | null
}): boolean {
  if (colaborador.cargo_confianca === true) return false
  const cargo = colaborador.expand?.cargo_id
  if (!cargo) return true
  const perfil = (cargo.perfil_politica_chave || '').trim()
  if (!perfil) {
    // Fallback defensivo: cargo sem perfil_politica_chave gravado segue a regra
    // antiga (só gerente por nome é excluído) para não derrubar folhas legítimas.
    const nomeCargo = (cargo.nome || '').toLowerCase().trim()
    return !nomeCargo.includes('gerente')
  }
  return perfil === 'funcionario' || perfil === 'confeiteira'
}

/**
 * Colaboradores elegíveis para folha de ponto em uma loja:
 * - Situação 'Ativo' (inativo não pertence mais ao grupo, mesmo com rescisão no meio do ciclo)
 * - Cargo de confiança e cargos sem perfil funcionario/confeiteira NÃO têm folha
 * - Loja atuante igual à loja fornecida (ou todas)
 */
export async function listarColaboradoresElegiveisPonto(lojaId?: string): Promise<Colaborador[]> {
  const filters = ["situacao = 'Ativo'", 'cargo_confianca != true']
  if (lojaId && lojaId !== 'todas') {
    filters.push(`loja_atuante_id = '${lojaId}'`)
  }

  const colabs = await pb.collection('colaboradores').getFullList<Colaborador>({
    filter: filters.join(' && '),
    sort: 'nome_completo',
    expand: 'cargo_id,loja_atuante_id,loja_registro_id',
  })

  return colabs.filter((c) => cargoTemFolhaPonto(c))
}

/**
 * Resposta da geração em lote das folhas do ciclo
 */
export interface ResultadoGeracaoCiclo {
  success: boolean
  competencia_ano: number
  competencia_mes: number
  total_criadas: number
  total_puladas: number
  resumo_por_loja: Record<string, { criadas: number; puladas: number }>
}

/**
 * DIAS FORA DA JANELA DE CONTRATO: no fallback client-side (gerarFolhasCiclo),
 * colaborador admitido DEPOIS do início do ciclo não ganha o dia — a janela
 * só nasce quando criarFolhaPonto encontra data_admissao (helpers de
 * pontoJanelaContrato.ts) e marca 'Fora do contrato: antes da admissão (dd/mm)'.
 * Dispara a geração de folhas de ponto do ciclo 26->25 para todos os colaboradores elegíveis
 * de uma loja específica ou de todas as lojas ativas.
 * Pode ser acionado pelo botão "Gerar folhas do ciclo" do RH na tela /rh/folhas-ponto.
 *
 * Utiliza o endpoint de backend `/backend/v1/ponto/gerar-ciclo` (com fallback client-side seguro).
 * Pula quem já tem folha no ciclo (idempotente), preservando folhas prévias ou repasses.
 */
export async function gerarFolhasCiclo(dados: {
  lojaId?: string
  competenciaAno: number
  competenciaMes: number
  usuarioId?: string
  usuarioNome?: string
}): Promise<ResultadoGeracaoCiclo> {
  // 1. Tenta acionar via endpoint nativo do backend
  try {
    const resp = await pb.send<ResultadoGeracaoCiclo>('/backend/v1/ponto/gerar-ciclo', {
      method: 'POST',
      body: {
        loja_id: dados.lojaId,
        competencia_ano: dados.competenciaAno,
        competencia_mes: dados.competenciaMes,
        origem: 'manual_rh',
      },
    })
    if (resp && resp.success) {
      return resp
    }
  } catch (errBackend: any) {
    console.warn(
      'Endpoint do backend /backend/v1/ponto/gerar-ciclo falhou, acionando gerador client-side de contingência:',
      errBackend?.message || errBackend,
    )
  }

  // 2. Fallback client-side com PocketBase SDK
  // Carrega todos ativos para poder contabilizar com precisão os pulados por 'cargo de confiança'
  const filterTodosAtivos = ["situacao = 'Ativo'"]
  if (dados.lojaId && dados.lojaId !== 'todas') {
    filterTodosAtivos.push(`loja_atuante_id = '${dados.lojaId}'`)
  }
  const colabsAtivos = await pb.collection('colaboradores').getFullList<Colaborador>({
    filter: filterTodosAtivos.join(' && '),
    sort: 'nome_completo',
    expand: 'cargo_id,loja_atuante_id,loja_registro_id',
  })
  const todasLojas = await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
  const mapaLojas = new Map(todasLojas.map((l) => [l.id, l]))

  let criadas = 0
  let puladas = 0
  const puladosMotivos: Array<{ colaborador_id: string; nome: string; motivo: string }> = []
  const resumoPorLoja: Record<string, { criadas: number; puladas: number }> = {}

  for (const c of colabsAtivos) {
    if (!c.loja_atuante_id) continue
    const lojaObj = mapaLojas.get(c.loja_atuante_id)
    const lojaRotulo = lojaObj ? `${lojaObj.codigo} - ${lojaObj.nome}` : 'Loja'
    if (!resumoPorLoja[lojaRotulo]) {
      resumoPorLoja[lojaRotulo] = { criadas: 0, puladas: 0 }
    }

    const cargoNome = (c.expand?.cargo_id?.nome || '').toLowerCase().trim()
    if (!cargoTemFolhaPonto(c)) {
      puladas++
      resumoPorLoja[lojaRotulo].puladas++
      puladosMotivos.push({
        colaborador_id: c.id,
        nome: c.nome_completo,
        motivo:
          c.cargo_confianca === true
            ? 'cargo de confiança'
            : `cargo sem folha de ponto (${cargoNome || 'não identificado'})`,
      })
      continue
    }

    // Verificar se já existe
    try {
      const existente = await pb
        .collection('ponto_folhas')
        .getFirstListItem(
          `colaborador_id = '${c.id}' && competencia_ano = ${dados.competenciaAno} && competencia_mes = ${dados.competenciaMes}`,
        )
        .catch(() => null)

      if (existente?.id) {
        puladas++
        resumoPorLoja[lojaRotulo].puladas++
        continue
      }
    } catch {
      /* intentionally ignored */
    }

    // Definir jornada: L3, L4, L5, L6 = estritamente 8h
    const codigoLoja = lojaObj?.codigo || ''
    const apenas8h = [
      'L03',
      'L04',
      'L05',
      'L3',
      'L4',
      'L5',
      'L6',
      'L06',
      'Loja 03',
      'Loja 04',
      'Loja 05',
      'Loja 06',
    ].some((prefix) => codigoLoja.toUpperCase().includes(prefix.toUpperCase()))
    let tipoJornada: TipoJornadaPonto = '8h'

    if (!apenas8h) {
      // Tenta buscar da folha anterior
      let mesAnt = dados.competenciaMes - 1
      let anoAnt = dados.competenciaAno
      if (mesAnt === 0) {
        mesAnt = 12
        anoAnt -= 1
      }
      const folhaAnt = await pb
        .collection('ponto_folhas')
        .getFirstListItem<PontoFolha>(
          `colaborador_id = '${c.id}' && competencia_ano = ${anoAnt} && competencia_mes = ${mesAnt}`,
        )
        .catch(() => null)

      if (folhaAnt?.tipo_jornada) {
        tipoJornada = folhaAnt.tipo_jornada
      }
    }

    await criarFolhaPonto({
      colaboradorId: c.id,
      competenciaAno: dados.competenciaAno,
      competenciaMes: dados.competenciaMes,
      tipoJornada,
      observacoes: `Folha gerada no lote do ciclo ${dados.competenciaMes}/${dados.competenciaAno}.`,
    })

    criadas++
    resumoPorLoja[lojaRotulo].criadas++
  }

  // Registrar auditoria
  try {
    const userAuditId = dados.usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''

    if (userAuditId) {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'ponto_folhas',
        registro_id: `lote_ciclo_${dados.competenciaAno}_${dados.competenciaMes}`,
        campo: 'GERAÇÃO MANUAL DE FOLHAS DO CICLO',
        valor_anterior: '',
        valor_novo: JSON.stringify({
          total_criadas: criadas,
          total_puladas: puladas,
          pulados_motivos: puladosMotivos,
          loja_filtro: dados.lojaId || 'todas',
          resumo_por_loja: resumoPorLoja,
        }),
        justificativa: `RH gerou folhas faltantes do ciclo ${dados.competenciaMes}/${dados.competenciaAno}: ${criadas} criada(s), ${puladas} já existente(s).`,
      })
    }
  } catch (errAudit) {
    console.warn('Falha na auditoria de geração manual do ciclo:', errAudit)
  }

  // Registrar notificação no painel de pendências/notificações
  try {
    await pb.collection('notificacoes').create({
      titulo: `Folhas de Ponto do Ciclo ${dados.competenciaMes}/${dados.competenciaAno} Geradas`,
      descricao: `Geração concluída: ${criadas} folha(s) criada(s) e ${puladas} folha(s) existente(s) preservada(s).`,
      perfil_alvo: 'Administrador,RH',
      lida: false,
      link: `/rh/folhas-ponto?ano=${dados.competenciaAno}&mes=${dados.competenciaMes}`,
    })
  } catch (errNotif) {
    console.warn('Falha na notificacao de geracao:', errNotif)
  }

  return {
    success: true,
    competencia_ano: dados.competenciaAno,
    competencia_mes: dados.competenciaMes,
    total_criadas: criadas,
    total_puladas: puladas,
    resumo_por_loja: resumoPorLoja,
  }
}

/**
 * JANELA DE CONTRATO: a folha só fica disponível para preenchimento a partir
 * da data de início do contrato (data_admissao) e é igualmente bloqueada na
 * data de rescisão — dias fora da janela NASCEM vazios/bloqueados (tipo_dia
 * 'afastado', aviso 'Fora do contrato: ...'), gerente e RH também bloqueados,
 * reabertura por RH NÃO autoriza dia fora do contrato.
 * DIA FUTURO + FÉRIAS: dias > hoje nascem SEM horário padrão (só é possível
 * preencher hoje ou dias passados) e dias dentro de período de férias
 * (ferias_eventos inicio/fim_realizado; fallback ferias_periodos em gozo)
 * nascem tipo_dia 'ferias', vazios e bloqueados — mesmo tratamento de 'afastado'.
 * Cria uma nova folha de ponto e popula os lançamentos do período (26 a 25)
 */
export async function criarFolhaPonto(dados: {
  colaboradorId: string
  competenciaAno: number
  competenciaMes: number
  tipoJornada: TipoJornadaPonto
  observacoes?: string
  abertaPorFuncionario?: boolean
}): Promise<PontoFolha> {
  // Carrega colaborador para saber a loja atuante
  const colab = await pb.collection('colaboradores').getOne<Colaborador>(dados.colaboradorId, {
    expand: 'cargo_id,loja_atuante_id',
  })

  // ELEGIBILIDADE: cargo de confiança, cargo fora de funcionario/confeiteira e
  // colaborador inativo NÃO têm folha de ponto (inativo não pertence mais ao
  // grupo — mesmo com rescisão no meio do ciclo).
  if (colab.cargo_confianca === true) {
    throw new Error(
      'Colaborador com cargo de confiança não possui folha de ponto conforme diretriz do Grupo MeC.',
    )
  }

  if (!cargoTemFolhaPonto(colab)) {
    throw new Error(
      'Cargo sem folha de ponto conforme diretriz do Grupo MeC (somente perfis funcionário e confeiteira possuem folha).',
    )
  }

  if ((colab.situacao || '') !== 'Ativo') {
    throw new Error(
      'Colaborador inativo não recebe nova folha de ponto (não pertence mais ao grupo).',
    )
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

  // Carrega loja atuante para verificar se é loja de shopping e a escala (5x2)
  let isLojaShopping = false
  let escala5x2Loja = false
  try {
    const lojaAtuante = await pb.collection('lojas').getOne<Loja>(lojaAtuanteId)
    isLojaShopping = lojaAtuante?.local_tipo === 'Loja de Shopping'
    // FASE 2 (v0.0.979): na 5x2 o FERIADO é o único dia com 100% — domingo de
    // loja de RUA é dia comum, igual ao shopping (12/36 não muda).
    escala5x2Loja = resolverEscala5x2Loja(lojaAtuante)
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
    aberta_por_funcionario: Boolean(dados.abertaPorFuncionario),
    saldo_inicial_normal_minutos: saldoInicialNormal,
    saldo_inicial_feriado_minutos: saldoInicialFeriado,
    saldo_normal_minutos: saldoInicialNormal,
    saldo_feriado_minutos: saldoInicialFeriado,
    total_horas_trabalhadas_minutos: 0,
    observacoes: dados.observacoes || '',
  })

  // Verificar se há afastamento aberto para o colaborador
  let afastamentoDataVig: string | null = null
  let afastamentoMotivo = ''
  try {
    const movs = await pb.collection('colaborador_movimentacoes').getFullList({
      filter: `colaborador_id = '${dados.colaboradorId}' && (tipo = 'Afastamento' || tipo = 'Retorno de afastamento')`,
      sort: 'data_vigencia,created',
    })
    for (const mv of movs) {
      const vig = (mv.data_vigencia || '').split(/[T\s]/)[0]
      if (mv.tipo === 'Afastamento') {
        afastamentoDataVig = vig
        afastamentoMotivo = mv.motivo || ''
      } else if (mv.tipo === 'Retorno de afastamento') {
        if (vig >= (afastamentoDataVig || '')) {
          afastamentoDataVig = null
          afastamentoMotivo = ''
        }
      }
    }
  } catch {
    /* intentionally ignored */
  }

  // JANELA DE CONTRATO: resolve admissão/rescisão (colaborador ou contratos_trabalho)
  // para marcar na criação os dias fora da janela como vazios/bloqueados
  let janelaContrato: JanelaContrato | null = null
  try {
    janelaContrato = await obterJanelaContratoColaborador(dados.colaboradorId)
  } catch (errJanela) {
    console.warn('Falha ao resolver janela de contrato na criação da folha:', errJanela)
  }

  // DIA FUTURO + FÉRIAS: resolve os períodos de férias do colaborador para
  // marcar na criação os dias em gozo como 'ferias' (vazios e bloqueados) e
  // NÃO gravar horário padrão em dias > hoje.
  let periodosFeriasCriacao: Awaited<ReturnType<typeof obterPeriodosFeriasColaborador>> = []
  try {
    periodosFeriasCriacao = await obterPeriodosFeriasColaborador(dados.colaboradorId)
  } catch (errFerias) {
    console.warn('Falha ao resolver períodos de férias na criação da folha:', errFerias)
  }
  const hojeIsoCriacao = (() => {
    const h = new Date()
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(
      h.getDate(),
    ).padStart(2, '0')}`
  })()

  // Criar os lançamentos diários vazios
  for (const item of datasGrade) {
    // FASE 2 (v0.0.979): 5x2 — só FERIADO vai para banco 'feriado' (100%),
    // domingo de rua é dia comum; 12/36 mantém a regra antiga de rua.
    const bancoTipoInicial = !escala5x2Loja
      ? isLojaShopping
        ? item.ehFeriado
          ? 'feriado'
          : 'normal'
        : item.diaSemana === 'DOM' || item.ehFeriado
          ? 'feriado'
          : 'normal'
      : item.ehFeriado
        ? 'feriado'
        : 'normal'

    const ehAfastado = Boolean(afastamentoDataVig) && item.dataIso > (afastamentoDataVig || '')
    const foraJanela = janelaContrato
      ? diaForaDaJanelaContrato(item.dataIso, janelaContrato)
      : false
    const motivoFora =
      foraJanela && janelaContrato ? rotuloAvisoJanela(item.dataIso, janelaContrato) : ''
    const avisoFeriasCriacao = diaEmFerias(item.dataIso, periodosFeriasCriacao)
    const ehDiaFerias = Boolean(avisoFeriasCriacao) && !ehAfastado && !foraJanela
    const ehDiaFuturo = item.dataIso > hojeIsoCriacao
    // Dia futuro e dia de férias NUNCA nascem com folga/horário padrão.
    const ehFolgaInicial =
      !ehAfastado && !foraJanela && !ehDiaFerias && !ehDiaFuturo && item.diaSemana === 'DOM'
    const tipoDiaInicial: TipoDiaPonto = ehDiaFerias
      ? 'ferias'
      : ehAfastado || foraJanela
        ? 'afastado'
        : ehFolgaInicial
          ? 'folga'
          : 'trabalho'

    await pb.collection('ponto_lancamentos_diarios').create({
      folha_id: folha.id,
      data: item.dataIso,
      dia_semana: item.diaSemana,
      dia_ordem: item.diaOrdem,
      eh_feriado: item.ehFeriado,
      nome_feriado: item.nomeFeriado || '',
      feriado_opcao: 'pagar_100',
      tipo_dia: tipoDiaInicial,
      eh_folga: ehFolgaInicial, // sugestão inicial: domingo como folga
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
      horas_compensar_minutos: 0,
      banco_tipo: bancoTipoInicial,
      inconsistencias: [],
      justificativa: foraJanela
        ? motivoFora || 'Fora do contrato'
        : ehDiaFerias
          ? avisoFeriasCriacao
          : ehAfastado
            ? afastamentoMotivo
              ? `Afastamento: ${afastamentoMotivo}`
              : 'Afastamento'
            : '',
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
  papelUsuario?: string,
): Promise<{
  folha: PontoFolha
  lancamentos: PontoLancamentoDiario[]
  saldoNormalMinutos: number
  saldoFeriadoMinutos: number
  totalTrabalhadoMinutos: number
  falhados: { id: string; mensagem: string }[]
}> {
  const isShopping = loja?.local_tipo === 'Loja de Shopping'
  // ESCALA POR LOJA (Fase 2): deriva a escala de lojas.escala_5x2
  // (true=5x2, false/vazio=12/36) para o motor — nunca mais o default.
  const escalaLoja: '5x2' | '12x36' = resolverEscala5x2Loja(loja) ? '5x2' : '12x36'
  const jornada440 = Boolean(loja?.ponto_jornada_440)
  const sabadoSemLimite = jornada440 ? false : Boolean(loja?.ponto_sabado_sem_limite)
  const horarioLoja = loja ? await obterHorarioLoja(loja.id) : null
  const campanhas = loja ? await listarCampanhas(loja.id) : []

  // JANELA DE CONTRATO: resolve a janela UMA vez pela folha; dias fora dela
  // voltam ao estado vazios/bloqueados — gerente e RH também bloqueados,
  // reabertura por RH NÃO autoriza dia fora do contrato (servidor revalida).
  let janelaContratoSave: JanelaContrato | null = null
  try {
    const folhaJanela = await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)
    if (folhaJanela.colaborador_id) {
      janelaContratoSave = await obterJanelaContratoColaborador(folhaJanela.colaborador_id)
    }
  } catch (errJanela) {
    console.warn('Falha ao resolver janela de contrato no salvamento da grade:', errJanela)
  }
  let lancamentosJanela = lancamentos
  if (janelaContratoSave) {
    // Dias fora da janela voltam vazios/bloqueados ANTES de qualquer recálculo;
    // batida enviada neles (gerente, RH e Admin inclusos — reabertura por RH
    // NÃO autoriza dia fora do contrato) é recusada com erro claro.
    const { lancamentos: janelada } = normalizarLancamentosForaDaJanela(
      lancamentos,
      janelaContratoSave,
    )
    lancamentosJanela = janelada
    validarGradeDentroDaJanela(lancamentos, janelaContratoSave)
  }

  // DIA FUTURO + FÉRIAS: dias > hoje e dias dentro de período de férias voltam
  // vazios/bloqueados ANTES do recálculo; batida enviada neles é recusada com
  // erro claro — gerente e RH também bloqueados (o hook ponto_bloqueio.js
  // revalida cada dia no servidor).
  try {
    let colabIdFeriasSave = ''
    try {
      colabIdFeriasSave =
        (await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)).colaborador_id || ''
    } catch {
      /* intentionally ignored */
    }
    if (colabIdFeriasSave) {
      const periodosFeriasSave = await obterPeriodosFeriasColaborador(colabIdFeriasSave)
      const normFuturo = normalizarLancamentosDiaFuturoEFerias(
        lancamentosJanela,
        periodosFeriasSave,
        true,
      )
      if (normFuturo.erro) {
        throw new Error(`BLOQUEIO — ${normFuturo.erro}`)
      }
      lancamentosJanela = normFuturo.lancamentos
    }
  } catch (errFuturo) {
    if (errFuturo instanceof Error && errFuturo.message.startsWith('BLOQUEIO')) throw errFuturo
    console.warn('Falha ao validar dia futuro/férias no salvamento da grade:', errFuturo)
  }

  // Recalcular e validar (sobre a grade JÁ JANELADA) — a janela vai ao motor
  // (9º parâmetro) para que dia fora do contrato nunca gere falta, em linha com
  // os demais caminhos (FolhaPontoGrade, sincronia de férias, folha seguinte).
  // SEXO DO COLABORADOR (Fase 2): para a regra 5x2 "domingo sim, domingo não".
  let sexoColabSave: string | null = null
  try {
    sexoColabSave = await resolverSexoFolhaId(
      String(
        (await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)).colaborador_id || '',
      ),
    )
  } catch {
    /* sexo indisponível — regra de domingo não se aplica */
  }

  const resultado = recalcularEValidarGrade(
    lancamentosJanela,
    tipoJornada,
    isShopping,
    horarioLoja,
    campanhas,
    sabadoSemLimite,
    jornada440,
    janelaContratoSave,
    // ESCALA POR LOJA (Fase 2): 5x2 ou 12/36 de lojas.escala_5x2 + sexo do
    // colaborador da folha (regra domingo sim/não).
    escalaLoja,
    sexoColabSave,
  )

  if (resultado.temBloqueio7Dias) {
    throw new Error(
      `BLOQUEIO ABSOLUTO DE CONFORMIDADE: ${resultado.errosBloqueio.join(' | ')}. É proibido gravar folhas com 7 ou mais dias consecutivos sem folga.`,
    )
  }

  // LIMITE DURO DE 2H EXTRAS DIÁRIAS (v0.0.1002) — rede de segurança nos serviços
  // internos: o truncamento ao vivo já acontece no autosave da grade
  // (pontoAutosave.ts); aqui NENHUM dia sai da gravação em lote com mais de 2h
  // extras — mesma régua, sem toast (não é interação ao vivo). Reusa o
  // utilitário único pontoLimiteExtras.ts. Feriado 'folga_extra' é poupado.
  // A iteração de gravação abaixo parte desta lista JÁ truncada (saída e totais
  // do dia limitados são o payload gravado no banco).
  const lancamentosGravados = aplicarLimiteExtrasNoLoteServicos(resultado.lancamentosAtualizados)

  // VALIDAÇÃO CLT DE INTERVALO INTRAJORNADA (bloqueia salvamento com mensagem exata)
  // Exceção 6h: passa o tipo de jornada do colaborador (dia até 7h aceita 15–30 min).
  const bloqueiosIntervalo = validarIntervalosCLTGrade(lancamentosJanela, tipoJornada, escalaLoja)
  if (bloqueiosIntervalo.length > 0) {
    throw new Error(
      `BLOQUEIO CLT — INTERVALO INTRAJORNADA INSUFICIENTE: ${montarMensagemBloqueioIntervalos(bloqueiosIntervalo)}`,
    )
  }

  // BLOQUEIO POR 3 DIAS CORRIDOS PELO PREENCHIMENTO (front, autoridade no backend via
  // ponto_bloqueio.js): o pulo do dia trancado (prazo vencido) vale SOMENTE para
  // o FUNCIONÁRIO comum. RH e Administrador NÃO pulam: o dia é enviado
  // normalmente e o servidor valida o papel (ponto_bloqueio.js aceita
  // rh/administrador em dia trancado); recusa volta em 'falhados' com o motivo —
  // nunca falha em silêncio. Chamadores sem papel explícito mantêm a detecção
  // antiga pelo perfil do usuário.
  const papelNorm = String(papelUsuario || '')
    .trim()
    .toLowerCase()
  const isFuncionarioComum = papelNorm
    ? papelNorm === 'funcionario'
    : usuarioId
      ? await (async () => {
          try {
            const u = await pb.collection('users').getOne<any>(usuarioId)
            return String(u.perfil || '') === 'Funcionário'
          } catch {
            return false
          }
        })()
      : false

  // Persistir cada lançamento no PocketBase (incluindo tipo_dia, atestados e horas_compensar).
  // JANELA DE CONTRATO: dias fora da janela já voltaram vazios/bloqueados em
  // lancamentosJanela, e o recálculo roda sobre ela — nada de batida sobrevive.
  const persistidos: PontoLancamentoDiario[] = []
  // Dias recusados pelo servidor (400 do ponto_bloqueio.js) com o motivo, para o
  // chamador exibir toast — nunca falhar em silêncio nem abortar o restante.
  const falhados: { id: string; mensagem: string }[] = []
  // Fonte da gravação = lista JÁ truncada pelo limite de 2h extras (dias
  // truncados retornam do banco com saída/totais limitados; os demais intactos).
  for (const item of lancamentosGravados) {
    if (item.id) {
      if (isFuncionarioComum) {
        try {
          const registroAtual = await pb
            .collection('ponto_lancamentos_diarios')
            .getOne<PontoLancamentoDiario>(item.id)
          const agora = new Date()
          if (!diaEditavelFuncionario(registroAtual, status || 'Em preenchimento', agora)) {
            // Trancado: mantém os valores atuais (não envia update do dia)
            persistidos.push(registroAtual)
            continue
          }
        } catch {
          // se falhar a leitura, segue com update (backend recusa se preciso)
        }
      }
      const tipoDiaNormalizado = item.tipo_dia || (item.eh_folga ? 'folga' : 'trabalho')
      // ESTAMPA preenchido_em: o hook ponto_bloqueio.js NÃO consegue persistir
      // set() feito dentro dele nesta JSVM (nenhuma linha da base tinha a
      // estampa) — o front passa a enviar o valor: quando o item já tem estampa
      // reenvia intacta; quando o dia tem batida e está sem estampa, estampa
      // com AGORA (o servidor/gravação individual nunca sobrescreve a estampa
      // existente — ver ponto_batch.js e 0264).
      const comEstampa = comEstampaPreenchidoEm(item)
      try {
        const atualizado = await comRetry429(() =>
          pb
            .collection('ponto_lancamentos_diarios')
            .update<PontoLancamentoDiario>(item.id as string, {
              tipo_dia: tipoDiaNormalizado,
              tipo_atestado: item.tipo_atestado || '',
              atestado_dias: item.atestado_dias || 0,
              atestado_referencia: item.atestado_referencia || '',
              horas_justificadas_minutos: item.horas_justificadas_minutos || 0,
              horas_compensar_minutos: item.horas_compensar_minutos || 0,
              eh_feriado: Boolean(item.eh_feriado),
              nome_feriado: item.nome_feriado || '',
              feriado_opcao: item.feriado_opcao || 'pagar_100',
              eh_folga: tipoDiaNormalizado === 'folga',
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
              preenchido_em: comEstampa.preenchido_em || '',
            }),
        )
        persistidos.push(atualizado)
      } catch (erroDia: any) {
        // Recusa do servidor (ponto_bloqueio.js — Dia trancado, janela de
        // contrato, dia futuro, férias): o dia entra em 'falhados' com o motivo
        // e os DEMAIS dias continuam sendo gravados; o chamador mostra o toast
        // com o motivo de cada dia recusado.
        falhados.push({
          id: item.id as string,
          mensagem: String(erroDia?.message || erroDia || 'Falha ao gravar o dia.'),
        })
      }
    }
  }

  // Atualizar a folha mestre
  // Incorpora o saldo inicial carregado (se houver)
  const folhaAtual = await pb.collection('ponto_folhas').getOne<PontoFolha>(folhaId)
  const saldoInicialNormal = folhaAtual.saldo_inicial_normal_minutos || 0
  const saldoInicialFeriado = folhaAtual.saldo_inicial_feriado_minutos || 0

  // REGRAVA OS SALDOS DA FOLHA com o MESMO critério do card Banco de Horas:
  // soma dos saldo_dia_minutos dos lançamentos por banco_tipo + saldo_inicial
  // (acumulado anterior). Usa os valores CONFIRMADOS pelo servidor (persistidos,
  // que para o funcionário comum inclui os dias pulados com o estado do banco);
  // dias recusados pelo servidor NÃO entram na soma.
  let normalMesPersistido = 0
  let feriadoMesPersistido = 0
  let compensarPersistido = 0
  let trabalhadoPersistido = 0
  let justificadoPersistido = 0
  for (const p of persistidos) {
    const sd = p.saldo_dia_minutos || 0
    if ((p.banco_tipo || 'normal') === 'feriado') feriadoMesPersistido += sd
    else normalMesPersistido += sd
    compensarPersistido += p.horas_compensar_minutos || 0
    trabalhadoPersistido += p.horas_trabalhadas_minutos || 0
    justificadoPersistido += p.horas_justificadas_minutos || 0
  }

  const saldoNormalFinalCalculado = normalMesPersistido + saldoInicialNormal
  const saldoFeriadoFinalCalculado = feriadoMesPersistido + saldoInicialFeriado

  const updatePayload: Record<string, any> = {
    saldo_normal_minutos: saldoNormalFinalCalculado,
    saldo_feriado_minutos: saldoFeriadoFinalCalculado,
    saldo_horas_compensar_minutos: compensarPersistido,
    total_horas_trabalhadas_minutos: trabalhadoPersistido,
    total_horas_justificadas_minutos: justificadoPersistido,
  }

  if (status) {
    updatePayload.status = status
    if (status === 'Conferida' || status === 'Concluída pelo gerente') {
      updatePayload.conferido_por_id = usuarioId || null
      updatePayload.conferido_em = new Date().toISOString()
    }
  }

  const folhaAtualizada = await pb
    .collection('ponto_folhas')
    .update<PontoFolha>(folhaId, updatePayload, {
      expand:
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    })

  // ITEM (6) NOTIFICAÇÃO AO RH:
  // Quando a folha é concluída/conferida pelo gerente, notificar o RH para fechamento mensal
  if (status === 'Concluída pelo gerente' || status === 'Conferida') {
    try {
      const colabNome = folhaAtualizada.expand?.colaborador_id?.nome_completo || 'Colaborador'
      const lojaNome = folhaAtualizada.expand?.loja_atuante_id?.codigo || 'Loja'
      const comp = `${folhaAtualizada.competencia_mes}/${folhaAtualizada.competencia_ano}`
      await pb.collection('notificacoes').create({
        titulo: 'Folha conferida pelo gerente',
        descricao: `Folha de ${colabNome} (${lojaNome} - ${comp}) foi conferida pelo gerente e aguarda fechamento mensal pelo RH.`,
        perfil_alvo: 'RH',
        lida: false,
        link: `/rh/folhas-ponto/${folhaId}`,
      })
    } catch (errNotif) {
      console.warn('Falha ao criar notificação de conferência de folha para o RH:', errNotif)
    }
  }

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
    falhados,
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
    expand: 'colaborador_id,colaborador_id.cargo_id,loja_atuante_id',
  })

  // VALIDAÇÃO CLT DE INTERVALO INTRAJORNADA (bloqueia o fechamento com mensagem exata)
  let lancamentosFolha = await listarLancamentosFolha(dados.folhaId)
  // Exceção 6h: o tipo de jornada vem do cadastro do colaborador da folha.
  const tipoJornadaFech = await resolverTipoJornadaFolha(dados.folhaId)
  const bloqueiosIntervalo = validarIntervalosCLTGrade(
    lancamentosFolha,
    tipoJornadaFech,
    // VIGÊNCIA 5x2 (14/12/2026): fim do lanche de 30 min na 6h — a validação do
    // fechamento conhece a escala da loja atuante da folha.
    resolverEscala5x2Loja(folha.expand?.loja_atuante_id as any) ? '5x2' : '12x36',
  )
  if (bloqueiosIntervalo.length > 0) {
    throw new Error(
      `BLOQUEIO CLT — INTERVALO INTRAJORNADA INSUFICIENTE: ${montarMensagemBloqueioIntervalos(bloqueiosIntervalo)}`,
    )
  }

  // LIMITE DURO DE 2H EXTRAS DIÁRIAS (v0.0.1002) — rede de segurança: o
  // truncamento ao vivo já acontece no autosave da grade (pontoAutosave.ts);
  // aqui nenhum dia PERSISTE no fechamento com mais de 2h extras — mesma régua,
  // sem toast (não é interação ao vivo). Reusa o utilitário único
  // pontoLimiteExtras.ts; feriado 'folga_extra' é poupado. Os dias alterados
  // são gravados ANTES da leitura de saldos abaixo (que parte da lista já
  // truncada) e dias dentro do limite não são tocados.
  const itensAposLimiteFech = aplicarLimiteExtrasNoLoteServicos(lancamentosFolha)
  // Substitui a régua do fechamento pela lista já truncada (saldos de repasse e
  // totais passam a somar SEM o excedente acima de 2h extras/dia).
  lancamentosFolha = await gravarDiasTruncadosExtras(itensAposLimiteFech, lancamentosFolha)

  // JANELA DE CONTRATO: fechamento recusa dia com batida fora da janela
  // (admissão/rescisão do colaborador da folha) — gerente e RH também bloqueados.
  try {
    if (folha.colaborador_id) {
      const janelaFech = await obterJanelaContratoColaborador(folha.colaborador_id)
      const ofensor = lancamentosFolha.find(
        (l) =>
          l.data &&
          diaForaDaJanelaContrato(l.data, janelaFech) &&
          ((l.entrada && l.entrada.trim() !== '') || (l.saida && l.saida.trim() !== '')),
      )
      if (ofensor) {
        throw new Error(
          `BLOQUEIO — JANELA DE CONTRATO: ${rotuloAvisoJanela(ofensor.data, janelaFech)}. O fechamento exige a grade sem batidas fora do contrato.`,
        )
      }
    }
  } catch (errJanelaFech) {
    if (errJanelaFech instanceof Error && errJanelaFech.message.startsWith('BLOQUEIO'))
      throw errJanelaFech
    console.warn('Falha ao validar janela de contrato no fechamento:', errJanelaFech)
  }

  // DIA FUTURO + FÉRIAS: o fechamento recusa dia com batida > hoje ou dentro
  // de período de férias — gerente e RH também bloqueados (o hook revalida).
  try {
    if (folha.colaborador_id) {
      const periodosFech = await obterPeriodosFeriasColaborador(folha.colaborador_id)
      const ofensorFuturo = lancamentosFolha.find(
        (l) =>
          l.data &&
          (diaFuturo(l.data) || Boolean(diaEmFerias(l.data, periodosFech))) &&
          ((l.entrada && l.entrada.trim() !== '') || (l.saida && l.saida.trim() !== '')),
      )
      if (ofensorFuturo) {
        const avisoFeriasFech = diaEmFerias(ofensorFuturo.data, periodosFech)
        throw new Error(
          `BLOQUEIO — ${avisoFeriasFech ? 'FÉRIAS: ' + avisoFeriasFech : 'DIA FUTURO: ' + rotuloAvisoDiaFuturo()}. O fechamento exige a grade sem batidas em dia futuro ou em férias.`,
        )
      }
    }
  } catch (errFuturoFech) {
    if (errFuturoFech instanceof Error && errFuturoFech.message.startsWith('BLOQUEIO'))
      throw errFuturoFech
    console.warn('Falha ao validar dia futuro/férias no fechamento:', errFuturoFech)
  }

  // REPASSE SEMPRE DO SALDO ATUAL: as decisões de repasse (integral/parcial) são
  // recalculadas a partir da grade PERSISTIDA lida agora (mesma régua do Banco de
  // Horas: soma assinada de saldo_dia por banco_tipo + saldo_inicial), nunca do
  // estado antigo do modal — que pode ter sido aberto antes de ajustes/recálculo.
  const ehRepasseNormal =
    dados.decisaoNormal === 'repassar_integral' || dados.decisaoNormal === 'repassar_parcial'
  const ehRepasseFeriado =
    dados.decisaoFeriado === 'repassar_integral' || dados.decisaoFeriado === 'repassar_parcial'
  let repassadoNormalMinutos = dados.repassadoNormalMinutos
  let pagoNormalMinutos = dados.pagoNormalMinutos
  let repassadoFeriadoMinutos = dados.repassadoFeriadoMinutos
  let pagoFeriadoMinutos = dados.pagoFeriadoMinutos
  let saldoNormalMinutos = dados.saldoNormalMinutos
  let saldoFeriadoMinutos = dados.saldoFeriadoMinutos
  if (ehRepasseNormal || ehRepasseFeriado) {
    let mesNormal = 0
    let mesFeriado = 0
    for (const lanc of lancamentosFolha) {
      const saldoDia = Number(lanc.saldo_dia_minutos) || 0
      if (String((lanc as any).banco_tipo || 'normal') === 'feriado') {
        mesFeriado += saldoDia
      } else {
        mesNormal += saldoDia
      }
    }
    const saldoRealNormal = mesNormal + (Number(folha.saldo_inicial_normal_minutos) || 0)
    const saldoRealFeriado = mesFeriado + (Number(folha.saldo_inicial_feriado_minutos) || 0)
    if (ehRepasseNormal) {
      if (dados.decisaoNormal === 'repassar_integral') {
        repassadoNormalMinutos = saldoRealNormal
        pagoNormalMinutos = 0
      } else {
        // parcial: repasse + pagamento = saldo real da folha AGORA
        pagoNormalMinutos = saldoRealNormal - repassadoNormalMinutos
      }
      saldoNormalMinutos = saldoRealNormal
    }
    if (ehRepasseFeriado) {
      if (dados.decisaoFeriado === 'repassar_integral') {
        repassadoFeriadoMinutos = saldoRealFeriado
        pagoFeriadoMinutos = 0
      } else {
        pagoFeriadoMinutos = saldoRealFeriado - repassadoFeriadoMinutos
      }
      saldoFeriadoMinutos = saldoRealFeriado
    }
    console.log(
      '[fecharFolhaPonto] Repasse recalculado do saldo atual: normal ' +
        dados.saldoNormalMinutos +
        ' → ' +
        saldoNormalMinutos +
        ', feriado ' +
        dados.saldoFeriadoMinutos +
        ' → ' +
        saldoFeriadoMinutos,
    )
  }

  const agoraIso = new Date().toISOString()
  const payloadDadosFechamento: DadosFechamentoPonto = {
    fechado_por_id: dados.usuarioId,
    fechado_por_nome: dados.usuarioNome,
    fechado_em: agoraIso,
    decisao_normal: dados.decisaoNormal,
    decisao_feriado: dados.decisaoFeriado,
    saldo_final_normal_minutos: saldoNormalMinutos,
    saldo_final_feriado_minutos: saldoFeriadoMinutos,
    repassado_normal_minutos: repassadoNormalMinutos,
    pago_normal_minutos: pagoNormalMinutos,
    repassado_feriado_minutos: repassadoFeriadoMinutos,
    pago_feriado_minutos: pagoFeriadoMinutos,
    observacoes: dados.observacoes,
  }

  // Atualizar a folha atual com status 'Aguardando assinaturas' (se ainda faltar assinatura)
  // ou 'Fechada' caso já tenham assinado. Conforme Item 2:
  // "APÓS a distribuição, o sistema GERA um LINK de assinatura para o celular do gerente e de cada funcionário
  // (página pública/leve de assinatura por token, sem login, abrindo a folha finalizada para conferir e assinar)"
  const jaTemAmbasAssinaturas = Boolean(
    folha.assinatura_funcionario_cpf && folha.assinatura_gerente_cpf,
  )
  const statusAposFechamento: StatusFolhaPonto = jaTemAmbasAssinaturas
    ? 'Fechada'
    : 'Aguardando assinaturas'

  const expiraData = new Date()
  expiraData.setDate(expiraData.getDate() + 30)
  const expiraIso = expiraData.toISOString()

  const payloadUpdate: Record<string, any> = {
    status: statusAposFechamento,
    saldo_repassado_normal_minutos: repassadoNormalMinutos,
    saldo_repassado_feriado_minutos: repassadoFeriadoMinutos,
    saldo_pago_normal_minutos: pagoNormalMinutos,
    saldo_pago_feriado_minutos: pagoFeriadoMinutos,
    fechado_por_id: dados.usuarioId,
    fechado_em: agoraIso,
    dados_fechamento: payloadDadosFechamento,
    enviado_para_assinatura_em: agoraIso,
  }

  // Gera token público para o funcionário caso não tenha ou esteja vencido
  if (
    !folha.assinatura_funcionario_cpf &&
    (!folha.assinatura_funcionario_token ||
      !folha.assinatura_funcionario_token_expira ||
      new Date(folha.assinatura_funcionario_token_expira) < new Date())
  ) {
    payloadUpdate.assinatura_funcionario_token = gerarTokenSeguro()
    payloadUpdate.assinatura_funcionario_token_expira = expiraIso
  }

  // Gera token público para o gerente caso não tenha ou esteja vencido
  if (
    !folha.assinatura_gerente_cpf &&
    (!folha.assinatura_gerente_token ||
      !folha.assinatura_gerente_token_expira ||
      new Date(folha.assinatura_gerente_token_expira) < new Date())
  ) {
    payloadUpdate.assinatura_gerente_token = gerarTokenSeguro()
    payloadUpdate.assinatura_gerente_token_expira = expiraIso
  }

  const folhaFechada = await pb
    .collection('ponto_folhas')
    .update<PontoFolha>(dados.folhaId, payloadUpdate, {
      expand:
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    })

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
        repassado_normal_minutos: repassadoNormalMinutos,
        pago_normal_minutos: pagoNormalMinutos,
        repassado_feriado_minutos: repassadoFeriadoMinutos,
        pago_feriado_minutos: pagoFeriadoMinutos,
        // Saldo negativo com 'pagar_integral' = DESCONTAR: a contabilidade
        // desconta o valor absoluto do salário (junto das Horas a Descontar)
        // e o saldo é zerado — não carrega para a folha seguinte.
        ...(pagoNormalMinutos < 0 ? { desconto_normal_minutos: Math.abs(pagoNormalMinutos) } : {}),
        ...(pagoFeriadoMinutos < 0
          ? { desconto_feriado_minutos: Math.abs(pagoFeriadoMinutos) }
          : {}),
      }),
      justificativa: `Fechamento do ciclo por ${dados.usuarioNome} em ${agoraIso}. Normal: repasse=${repassadoNormalMinutos}m, ${pagoNormalMinutos < 0 ? `descontar=${Math.abs(pagoNormalMinutos)}m (decisão 'descontar')` : `pago=${pagoNormalMinutos}m`}. Dom/Fer: repasse=${repassadoFeriadoMinutos}m, ${pagoFeriadoMinutos < 0 ? `descontar=${Math.abs(pagoFeriadoMinutos)}m (decisão 'descontar')` : `pago=${pagoFeriadoMinutos}m`}.${dados.observacoes ? ' Obs: ' + dados.observacoes : ''}`,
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

    // REGRA DO BANCO DE HORAS ASSINADO: o repasse (saldo_inicial da folha seguinte)
    // já nasce do ciclo do RH (repassadoNormalMinutos), que por definição não inclui
    // falta injustificada (ela vai para 'Horas a Descontar' e é descontada em
    // salário pela contabilidade). Ao sincronizar a folha seguinte, os saldos devem
    // ser RECALCULADOS a partir dos lançamentos reais dela + o saldo inicial novo —
    // nunca somados por delta sobre um saldo anterior que pudesse conter falta
    // injustificada (que não pertence ao Banco de Horas).
    if (folhaSeguinte && folhaSeguinte.status === 'Em preenchimento') {
      try {
        const lancSeguinte = await pb
          .collection('ponto_lancamentos_diarios')
          .getFullList<PontoLancamentoDiario>({
            filter: `folha_id = '${folhaSeguinte.id}'`,
            sort: 'dia_ordem',
          })
        // Exceção 6h: tipo de jornada do COLABORADOR, não da folha antiga.
        // JANELA DE CONTRATO: passada ao motor para que dia fora do contrato
        // (anterior à admissão / posterior à rescisão) nunca gere falta — o
        // motor converte para 'afastado' antes do cálculo dos saldos.
        const recalc = recalcularEValidarGrade(
          lancSeguinte,
          await resolverTipoJornadaFolha(folhaSeguinte.id),
          folhaSeguinte.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping',
          null,
          [],
          Boolean(folhaSeguinte.expand?.loja_atuante_id?.ponto_sabado_sem_limite),
          Boolean(folhaSeguinte.expand?.loja_atuante_id?.ponto_jornada_440),
          await obterJanelaContratoColaborador(
            folhaSeguinte.colaborador_id,
            folhaSeguinte.expand?.colaborador_id,
          ),
          // ESCALA POR LOJA (Fase 2): 5x2/12x36 da loja atuante da folha
          // seguinte + sexo do colaborador (regra domingo sim/não).
          normalizarEscalaPonto(
            resolverEscala5x2Loja(folhaSeguinte.expand?.loja_atuante_id) ? '5x2' : undefined,
          ),
          await resolverSexoFolhaId(String(folhaSeguinte.colaborador_id || '')),
        )
        await pb.collection('ponto_folhas').update(folhaSeguinte.id, {
          saldo_inicial_normal_minutos: repassadoNormalMinutos,
          saldo_inicial_feriado_minutos: repassadoFeriadoMinutos,
          saldo_normal_minutos: recalc.saldoNormalMinutos + repassadoNormalMinutos,
          saldo_feriado_minutos: recalc.saldoFeriadoMinutos + repassadoFeriadoMinutos,
          saldo_horas_compensar_minutos: recalc.saldoHorasCompensarMinutos,
          total_horas_trabalhadas_minutos: recalc.totalTrabalhadoMinutos,
          total_horas_justificadas_minutos: recalc.totalJustificadoMinutos,
        })
        return
      } catch (errRecalc) {
        console.warn(
          'Falha ao recalcular folha seguinte com regra Banco de Horas; usando delta simples:',
          errRecalc,
        )
      }
    }
    // IMPORTANTE: o recalc acima usa `return` — nunca cair aqui em 'Em preenchimento'.

    if (folhaSeguinte) {
      // Atualizar saldos iniciais e também recalcular saldo_normal e saldo_feriado da folha seguinte
      // saldo_normal = horas calculadas dos lançamentos da folha seguinte + novo saldo inicial repassado
      const saldoInicialAntigoNormal = folhaSeguinte.saldo_inicial_normal_minutos || 0
      const saldoInicialAntigoFeriado = folhaSeguinte.saldo_inicial_feriado_minutos || 0

      const deltaNormal = repassadoNormalMinutos - saldoInicialAntigoNormal
      const deltaFeriado = repassadoFeriadoMinutos - saldoInicialAntigoFeriado

      const novoSaldoNormal = (folhaSeguinte.saldo_normal_minutos || 0) + deltaNormal
      const novoSaldoFeriado = (folhaSeguinte.saldo_feriado_minutos || 0) + deltaFeriado

      await pb.collection('ponto_folhas').update(folhaSeguinte.id, {
        saldo_inicial_normal_minutos: repassadoNormalMinutos,
        saldo_inicial_feriado_minutos: repassadoFeriadoMinutos,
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
/**
 * LIMPEZA DE FECHAMENTO CONGELADO — toda folha que volta para 'Em preenchimento'
 * (reabertura RH, solicitação de correção, edição admin, salvar grade reaberta)
 * NÃO pode manter a decisão do fechamento anterior: limpa dados_fechamento,
 * fechado_em, fechado_por_id, enviado_para_assinatura_em e zera os saldos
 * repassados. Idempotente: folha sem rastro de fechamento não é tocada.
 */
export async function limparFechamentoSeReaberta(folha: PontoFolha): Promise<PontoFolha> {
  const status = String(folha.status || '')
  if (status !== 'Em preenchimento' && status !== 'Conferência') return folha
  const temFechamento =
    Boolean(folha.dados_fechamento) ||
    Boolean((folha as any).fechado_em) ||
    Boolean((folha as any).enviado_para_assinatura_em) ||
    ((folha as any).saldo_repassado_normal_minutos ?? 0) !== 0 ||
    ((folha as any).saldo_repassado_feriado_minutos ?? 0) !== 0
  if (!temFechamento) return folha
  try {
    return await pb.collection('ponto_folhas').update<PontoFolha>(
      folha.id,
      {
        dados_fechamento: null,
        fechado_em: null,
        fechado_por_id: null,
        enviado_para_assinatura_em: null,
        saldo_repassado_normal_minutos: 0,
        saldo_repassado_feriado_minutos: 0,
      } as any,
      {
        expand:
          'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
      },
    )
  } catch (err) {
    console.warn('Falha ao limpar dados de fechamento da folha reaberta:', err)
    return folha
  }
}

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
      dados_fechamento: null,
      fechado_por_id: null,
      fechado_em: null,
      enviado_para_assinatura_em: null,
      saldo_repassado_normal_minutos: 0,
      saldo_repassado_feriado_minutos: 0,
    } as any,
    {
      expand:
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
    },
  )

  // Limpa o fechamento congelado (dados_fechamento, saldos repassados etc.) e
  // devolve a folha limpa para o preenchimento.
  const atualizadaLimpa = await limparFechamentoSeReaberta(atualizada)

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

  return atualizadaLimpa
}

/**
 * REABERTURA DIRETA DE DIA TRANCADO — SOMENTE RH/ADMIN (B3), com justificativa
 * OBRIGATÓRIA e registro na auditoria (usuario_id = quem reabriu).
 * Estampa reaberto_ate = 23:59 do 3º DIA CORRIDO após a reabertura: o dia volta
 * a ser editável pelo FUNCIONÁRIO (CPF+PIN) até esse prazo (mesmo prazo de 3
 * dias corridos da estampa do preenchimento). O backend (ponto_reabertura.js) é a autoridade:
 * recusa a reabertura sem RH/Admin e sem justificativa, e grava a auditoria.
 */
export async function reabrirDiaPontoRHAdmin(dados: {
  lancamentoId: string
  usuarioId: string
  usuarioNome: string
  justificativa: string
}): Promise<PontoLancamentoDiario> {
  const texto = String(dados.justificativa || '').trim()
  if (!texto) {
    throw new Error('Justificativa obrigatória para reabrir o dia (auditoria).')
  }
  const prazo = new Date()
  prazo.setDate(prazo.getDate() + 3)
  const pad = (n: number) => String(n).padStart(2, '0')
  const reabertoAte = `${prazo.getFullYear()}-${pad(prazo.getMonth() + 1)}-${pad(
    prazo.getDate(),
  )} 23:59:59.000Z`

  return pb.collection('ponto_lancamentos_diarios').update<PontoLancamentoDiario>(
    dados.lancamentoId,
    {
      reaberto_ate: reabertoAte,
      // justificativa_reabertura não é campo da coleção — o hook lê do body
      // via e.requestInfo() e usa na auditoria (ponto_reabertura.js).
      justificativa_reabertura: texto,
    } as any,
    { requestKey: null },
  )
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
    expand: 'colaborador_id,colaborador_id.cargo_id,loja_atuante_id',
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
  const folhaAnterior = await pb
    .collection('ponto_folhas')
    .getOne<PontoFolha>(dados.folhaId, { expand: 'loja_atuante_id' })

  // VALIDAÇÃO CLT DE INTERVALO INTRAJORNADA (edição administrativa não pode gravar dia com intervalo abaixo do mínimo)
  if (dados.camposModificados && 'status' in dados.camposModificados) {
    const lancamentosFolha = await listarLancamentosFolha(dados.folhaId)
    // Exceção 6h: o tipo de jornada vem do cadastro do colaborador da folha.
    const tipoJornadaAdmin = await resolverTipoJornadaFolha(dados.folhaId)
    const bloqueiosIntervalo = validarIntervalosCLTGrade(
      lancamentosFolha,
      tipoJornadaAdmin,
      // VIGÊNCIA 5x2 (14/12/2026): fim do lanche de 30 min na 6h — a validação da
      // edição administrativa conhece a escala da loja atuante da folha.
      resolverEscala5x2Loja(folhaAnterior.expand?.loja_atuante_id as any) ? '5x2' : '12x36',
    )
    if (bloqueiosIntervalo.length > 0) {
      throw new Error(
        `BLOQUEIO CLT — INTERVALO INTRAJORNADA INSUFICIENTE: ${montarMensagemBloqueioIntervalos(bloqueiosIntervalo)}`,
      )
    }
    // JANELA DE CONTRATO: editarFolhaPontoAdmin não fecha/altera folha com
    // batida em dia fora da janela — reabertura por RH NÃO autoriza dia fora
    // do contrato (o hook ponto_bloqueio.js revalida cada dia no servidor).
    try {
      const colabIdAdmin = String((folhaAnterior as any).colaborador_id || '')
      if (colabIdAdmin) {
        const janelaAdmin = await obterJanelaContratoColaborador(colabIdAdmin)
        const ofensorAdmin = lancamentosFolha.find(
          (l) =>
            l.data &&
            diaForaDaJanelaContrato(l.data, janelaAdmin) &&
            ((l.entrada && l.entrada.trim() !== '') || (l.saida && l.saida.trim() !== '')),
        )
        if (ofensorAdmin) {
          throw new Error(
            `BLOQUEIO — JANELA DE CONTRATO: ${rotuloAvisoJanela(ofensorAdmin.data, janelaAdmin)}. Zere o dia fora da janela antes de alterar a folha.`,
          )
        }
      }
    } catch (errJanelaAdmin) {
      if (errJanelaAdmin instanceof Error && errJanelaAdmin.message.startsWith('BLOQUEIO'))
        throw errJanelaAdmin
      console.warn('Falha ao validar janela de contrato na edição administrativa:', errJanelaAdmin)
    }
    // DIA FUTURO + FÉRIAS: edição administrativa não grava dia > hoje nem dia
    // de férias (mesmo padrão da janela de contrato; o hook revalida no servidor).
    try {
      const colabIdAdminFerias = String((folhaAnterior as any).colaborador_id || '')
      if (colabIdAdminFerias) {
        const periodosAdminFerias = await obterPeriodosFeriasColaborador(colabIdAdminFerias)
        const ofensorFuturoAdmin = lancamentosFolha.find(
          (l) =>
            l.data &&
            (diaFuturo(l.data) || Boolean(diaEmFerias(l.data, periodosAdminFerias))) &&
            ((l.entrada && l.entrada.trim() !== '') || (l.saida && l.saida.trim() !== '')),
        )
        if (ofensorFuturoAdmin) {
          const avisoFeriasAdmin = diaEmFerias(ofensorFuturoAdmin.data, periodosAdminFerias)
          throw new Error(
            `BLOQUEIO — ${avisoFeriasAdmin ? 'FÉRIAS: ' + avisoFeriasAdmin : 'DIA FUTURO: ' + rotuloAvisoDiaFuturo()}. Zere o dia antes de alterar a folha.`,
          )
        }
      }
    } catch (errFuturoAdmin) {
      if (errFuturoAdmin instanceof Error && errFuturoAdmin.message.startsWith('BLOQUEIO'))
        throw errFuturoAdmin
      console.warn('Falha ao validar dia futuro/férias na edição administrativa:', errFuturoAdmin)
    }
  }

  // LIMITE DURO DE 2H EXTRAS DIÁRIAS (v0.0.1002) — rede de segurança: o
  // truncamento ao vivo já acontece no autosave da grade (pontoAutosave.ts);
  // aqui nenhum dia PERSISTE com mais de 2h extras — mesma régua, sem toast
  // (não é interação ao vivo). Reusa o utilitário único pontoLimiteExtras.ts;
  // feriado 'folga_extra' é poupado. Grava ANTES do recálculo de saldos abaixo
  // (que lê do banco os dias JÁ truncados); dias dentro do limite não mudam.
  const lancFolhaAdmin = await listarLancamentosFolha(dados.folhaId)
  const itensAposLimiteAdmin = aplicarLimiteExtrasNoLoteServicos(lancFolhaAdmin)
  await gravarDiasTruncadosExtras(itensAposLimiteAdmin, lancFolhaAdmin)

  // REGRA DO BANCO DE HORAS ASSINADO + DIA NÃO PREENCHIDO NÃO GERA DÉBITO:
  // quando a edição administrativa altera saldos da folha em 'Em preenchimento',
  // os saldos são RECALCULADOS pelos lançamentos reais com a regra nova (dia
  // futuro/hoje em andamento = saldo 0; falta injustificada fora do Banco de
  // Horas), aplicando o saldo_inicial carregado — em vez de confiar nos valores
  // enviados pelo painel, que podem conter débito fantasma de dia não preenchido.
  let camposParaGravar: Partial<PontoFolha> | Record<string, any> = dados.camposModificados || {}
  if (
    (folhaAnterior.status as string) === 'Em preenchimento' &&
    camposParaGravar &&
    ('saldo_normal_minutos' in camposParaGravar ||
      'saldo_horas_compensar_minutos' in camposParaGravar ||
      'total_horas_trabalhadas_minutos' in camposParaGravar)
  ) {
    try {
      const lancFolha = await pb
        .collection('ponto_lancamentos_diarios')
        .getFullList<PontoLancamentoDiario>({
          filter: `folha_id = '${dados.folhaId}'`,
          sort: 'dia_ordem',
        })
      // Exceção 6h: tipo de jornada do COLABORADOR (fonte de verdade), não o
      // da folha antiga.
      const recalc = recalcularEValidarGrade(
        lancFolha,
        await resolverTipoJornadaFolha(dados.folhaId),
        folhaAnterior.expand?.loja_atuante_id?.local_tipo === 'Loja de Shopping',
        null,
        [],
        Boolean(folhaAnterior.expand?.loja_atuante_id?.ponto_sabado_sem_limite),
        Boolean(folhaAnterior.expand?.loja_atuante_id?.ponto_jornada_440),
        await obterJanelaContratoColaborador(
          String((folhaAnterior as any).colaborador_id || ''),
          folhaAnterior.expand?.colaborador_id,
        ),
        // ESCALA POR LOJA (Fase 2): 5x2/12x36 da loja atuante + sexo do
        // colaborador (regra domingo sim/não).
        normalizarEscalaPonto(
          resolverEscala5x2Loja(folhaAnterior.expand?.loja_atuante_id) ? '5x2' : undefined,
        ),
        await resolverSexoFolhaId(String((folhaAnterior as any).colaborador_id || '')),
      )
      camposParaGravar = {
        ...camposParaGravar,
        saldo_normal_minutos:
          recalc.saldoNormalMinutos + (folhaAnterior.saldo_inicial_normal_minutos || 0),
        saldo_feriado_minutos:
          recalc.saldoFeriadoMinutos + (folhaAnterior.saldo_inicial_feriado_minutos || 0),
        saldo_horas_compensar_minutos: recalc.saldoHorasCompensarMinutos,
        total_horas_trabalhadas_minutos: recalc.totalTrabalhadoMinutos,
        total_horas_justificadas_minutos: recalc.totalJustificadoMinutos,
      }
    } catch (errRecalc) {
      console.warn('Falha ao recalcular saldos na edição administrativa da folha:', errRecalc)
    }
  }

  const folhaAtualizadaBruta = await pb
    .collection('ponto_folhas')
    .update<PontoFolha>(dados.folhaId, camposParaGravar, {
      expand:
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id,assinatura_gerente_usuario_id',
    })

  // Folha devolvida para 'Em preenchimento' por edição administrativa: limpa o
  // fechamento congelado (dados_fechamento, saldos repassados etc.).
  const folhaAtualizada = await limparFechamentoSeReaberta(folhaAtualizadaBruta)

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

export interface DivergenciaLojaAtuanteFolha {
  colaboradorId: string
  colaboradorNome: string
  folhaId: string
  competencia: string
  lojaAnteriorId: string
  lojaAnteriorNome: string
  lojaNovaId: string
  lojaNovaNome: string
}

/**
 * Alinha folhas em status 'Em preenchimento' de um colaborador ativo à sua nova loja atuante.
 * Grava auditoria completa na entidade ponto_folhas com campo 'ALINHAMENTO LOJA ATUANTE'.
 */
export async function alinharFolhasEmPreenchimentoColaborador(params: {
  colaboradorId: string
  novaLojaId: string
  motivoAcao?: string
  usuarioId?: string
}): Promise<{
  totalAlinhadas: number
  folhasAlinhadas: DivergenciaLojaAtuanteFolha[]
}> {
  const { colaboradorId, novaLojaId, motivoAcao, usuarioId } = params
  if (!colaboradorId || !novaLojaId) {
    return { totalAlinhadas: 0, folhasAlinhadas: [] }
  }

  const [colab, novaLoja, folhasEmAberto] = await Promise.all([
    pb
      .collection('colaboradores')
      .getOne<Colaborador>(colaboradorId)
      .catch(() => null),
    pb
      .collection('lojas')
      .getOne<Loja>(novaLojaId)
      .catch(() => null),
    pb.collection('ponto_folhas').getFullList<PontoFolha>({
      filter: `colaborador_id = '${colaboradorId}' && status = 'Em preenchimento'`,
      expand: 'loja_atuante_id,colaborador_id',
    }),
  ])

  const colabNome = colab?.nome_completo || 'Colaborador'
  const lojaNovaNome = novaLoja ? `${novaLoja.codigo} - ${novaLoja.nome}` : novaLojaId
  const respId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || null

  const folhasAlinhadas: DivergenciaLojaAtuanteFolha[] = []

  for (const folha of folhasEmAberto) {
    if (folha.loja_atuante_id !== novaLojaId) {
      const lojaAnt = folha.expand?.loja_atuante_id
      const lojaAnteriorNome = lojaAnt
        ? `${lojaAnt.codigo} - ${lojaAnt.nome}`
        : folha.loja_atuante_id
      const comp = `${folha.competencia_mes}/${folha.competencia_ano}`

      await pb.collection('ponto_folhas').update(folha.id, {
        loja_atuante_id: novaLojaId,
      })

      try {
        await pb.collection('auditoria').create({
          usuario_id: respId,
          entidade: 'ponto_folhas',
          registro_id: folha.id,
          campo: 'ALINHAMENTO LOJA ATUANTE',
          valor_anterior: lojaAnteriorNome,
          valor_novo: lojaNovaNome,
          justificativa: `Alinhamento de loja atuante (${motivoAcao || 'Transferência funcional'}): Folha ${comp} de ${colabNome} transferida de ${lojaAnteriorNome} para ${lojaNovaNome}.`,
        })
      } catch (errAud) {
        console.warn('Erro ao gravar auditoria de alinhamento de folha:', errAud)
      }

      folhasAlinhadas.push({
        colaboradorId,
        colaboradorNome: colabNome,
        folhaId: folha.id,
        competencia: comp,
        lojaAnteriorId: folha.loja_atuante_id,
        lojaAnteriorNome,
        lojaNovaId: novaLojaId,
        lojaNovaNome,
      })
    }
  }

  return {
    totalAlinhadas: folhasAlinhadas.length,
    folhasAlinhadas,
  }
}

/**
 * Varre todos os colaboradores com situacao='Ativo' e compara a loja_atuante_id do cadastro
 * com a loja_atuante_id das folhas de ponto AINDA EM status 'Em preenchimento'.
 */
export async function verificarDivergenciasLojaAtuante(): Promise<DivergenciaLojaAtuanteFolha[]> {
  const [colabsAtivos, todasLojas, folhasEmPreenchimento] = await Promise.all([
    pb.collection('colaboradores').getFullList<Colaborador>({
      filter: "situacao = 'Ativo'",
    }),
    pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' }),
    pb.collection('ponto_folhas').getFullList<PontoFolha>({
      filter: "status = 'Em preenchimento'",
      sort: '-competencia_ano,-competencia_mes',
    }),
  ])

  const mapaLojas = new Map<string, string>()
  for (const l of todasLojas) {
    mapaLojas.set(l.id, `${l.codigo} - ${l.nome}`.trim())
  }

  const mapaColabAtuante = new Map<string, { nome: string; lojaAtuanteId: string }>()
  for (const c of colabsAtivos) {
    if (c.loja_atuante_id) {
      mapaColabAtuante.set(c.id, {
        nome: c.nome_completo,
        lojaAtuanteId: c.loja_atuante_id,
      })
    }
  }

  const divergencias: DivergenciaLojaAtuanteFolha[] = []

  for (const f of folhasEmPreenchimento) {
    const colabInfo = mapaColabAtuante.get(f.colaborador_id)
    if (!colabInfo) continue // Não é colaborador ativo ou sem loja atuante no cadastro

    if (f.loja_atuante_id !== colabInfo.lojaAtuanteId) {
      divergencias.push({
        colaboradorId: f.colaborador_id,
        colaboradorNome: colabInfo.nome,
        folhaId: f.id,
        competencia: `${f.competencia_mes}/${f.competencia_ano}`,
        lojaAnteriorId: f.loja_atuante_id,
        lojaAnteriorNome: mapaLojas.get(f.loja_atuante_id) || f.loja_atuante_id,
        lojaNovaId: colabInfo.lojaAtuanteId,
        lojaNovaNome: mapaLojas.get(colabInfo.lojaAtuanteId) || colabInfo.lojaAtuanteId,
      })
    }
  }

  return divergencias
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
    expand: 'colaborador_id,colaborador_id.cargo_id,loja_atuante_id',
  })

  // Aptas para envio/renovação de links (apenas folhas após fechamento RH: Em fechamento RH, Aguardando assinaturas, Fechada)
  const aptas = todasDoCiclo.filter(
    (f) =>
      f.status === 'Fechada' ||
      f.status === 'Aguardando assinaturas' ||
      f.status === 'Em fechamento RH' ||
      f.status === 'Conferida',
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
      expand:
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id',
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
/**
 * Arquiva a folha de ponto pelo RH/Admin após as assinaturas (fase final: 'Fechada/Arquivada')
 */
export async function arquivarFolhaPonto(dados: {
  folhaId: string
  usuarioId: string
  usuarioNome: string
  justificativa?: string
}): Promise<PontoFolha> {
  const folha = await pb.collection('ponto_folhas').getOne<PontoFolha>(dados.folhaId)
  const agoraIso = new Date().toISOString()

  const atualizada = await pb.collection('ponto_folhas').update<PontoFolha>(
    dados.folhaId,
    {
      status: 'Fechada/Arquivada',
      arquivado_em: agoraIso,
      arquivado_por_id: dados.usuarioId,
    },
    {
      expand:
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id,arquivado_por_id',
    },
  )

  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: 'ponto_folhas',
      registro_id: dados.folhaId,
      campo: 'ARQUIVAMENTO DE FOLHA DE PONTO PELO RH',
      valor_anterior: folha.status,
      valor_novo: 'Fechada/Arquivada',
      justificativa: `Folha assinada arquivada pelo RH (${dados.usuarioNome}) em ${agoraIso}.${dados.justificativa ? ' Obs: ' + dados.justificativa : ''}`,
    })
  } catch (err) {
    console.warn('Falha na auditoria de arquivamento:', err)
  }

  return atualizada
}

export async function registrarAssinaturaEletronica(dados: {
  folhaId: string
  papel: 'funcionario' | 'gerente'
  cpfDigitado: string
  nomeDigitado?: string
  usuarioId?: string
  tokenUtilizado?: string
  imagemBase64?: string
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
          imagem_base64: dados.imagemBase64,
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
    expand: 'colaborador_id,colaborador_id.cargo_id,loja_atuante_id',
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
        'colaborador_id,colaborador_id.cargo_id,loja_atuante_id,conferido_por_id,fechado_por_id,assinatura_gerente_usuario_id',
    })

  // Gravar registro na collection auditoria
  try {
    const userAuditId = dados.usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''

    if (userAuditId) {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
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
    }
  } catch (errAuditoria) {
    console.warn('Falha ao gravar auditoria da assinatura eletrônica:', errAuditoria)
  }

  return folhaAtualizada
}
