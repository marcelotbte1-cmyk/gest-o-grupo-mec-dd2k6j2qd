import pb from '@/lib/pocketbase/client'
import type {
  Cargo,
  Colaborador,
  ContratoTrabalho,
  DocumentoColaborador,
  FeriasEvento,
  FeriasPeriodo,
  FolgaMovimento,
  ParametroRh,
  SituacaoFeriasPeriodo,
  ColaboradorMovimentacao,
  TipoColaboradorMovimentacao,
} from '@/types'

// ==========================================
// PARÂMETROS RH (Configuráveis)
// ==========================================

export async function getParametrosRh(): Promise<Record<string, string>> {
  try {
    const list = await pb.collection('parametros_rh').getFullList<ParametroRh>()
    const map: Record<string, string> = {
      ferias_meses_aquisitivo: '12',
      ferias_meses_concessao: '12',
      ferias_dias_padrao: '30',
      ferias_alerta_dias_limite: '60',
    }
    for (const item of list) {
      map[item.chave] = item.valor
    }
    return map
  } catch (err) {
    console.warn('Erro ao carregar parametros_rh, usando padrões:', err)
    return {
      ferias_meses_aquisitivo: '12',
      ferias_meses_concessao: '12',
      ferias_dias_padrao: '30',
      ferias_alerta_dias_limite: '60',
    }
  }
}

// ==========================================
// CARGOS
// ==========================================

export async function listCargos(): Promise<Cargo[]> {
  return pb.collection('cargos').getFullList<Cargo>({
    sort: 'nome',
    filter: 'ativo = true',
  })
}

export async function createCargo(nome: string): Promise<Cargo> {
  return pb.collection('cargos').create<Cargo>({
    nome: nome.trim(),
    ativo: true,
  })
}

export async function getOrCreateCargo(nome: string): Promise<Cargo> {
  const trimmed = nome.trim()
  try {
    const existing = await pb.collection('cargos').getFirstListItem<Cargo>(`nome ~ "${trimmed}"`)
    return existing
  } catch (_) {
    return createCargo(trimmed)
  }
}

// ==========================================
// COLABORADORES
// ==========================================

export interface ListColaboradoresFilter {
  lojaId?: string
  situacao?: string
  cargoId?: string
  busca?: string
}

export async function listColaboradores(filter?: ListColaboradoresFilter): Promise<Colaborador[]> {
  const parts: string[] = []
  if (filter?.lojaId && filter.lojaId !== 'all') {
    parts.push(`(loja_atuante_id = '${filter.lojaId}' || loja_registro_id = '${filter.lojaId}')`)
  }
  if (filter?.situacao && filter.situacao !== 'all') {
    parts.push(`situacao = '${filter.situacao}'`)
  }
  if (filter?.cargoId && filter.cargoId !== 'all') {
    parts.push(`cargo_id = '${filter.cargoId}'`)
  }
  if (filter?.busca && filter.busca.trim()) {
    const b = filter.busca.trim().replace(/'/g, "\\'")
    parts.push(`(nome_completo ~ '${b}' || cpf ~ '${b}' || email ~ '${b}')`)
  }

  return pb.collection('colaboradores').getFullList<Colaborador>({
    sort: 'nome_completo',
    filter: parts.length > 0 ? parts.join(' && ') : undefined,
    expand: 'cargo_id,loja_atuante_id,loja_registro_id',
  })
}

export async function getColaboradorById(id: string): Promise<Colaborador> {
  return pb.collection('colaboradores').getOne<Colaborador>(id, {
    expand: 'cargo_id,loja_atuante_id,loja_registro_id',
  })
}

export async function createColaborador(data: Partial<Colaborador>): Promise<Colaborador> {
  return pb.collection('colaboradores').create<Colaborador>(data)
}

export async function updateColaborador(
  id: string,
  data: Partial<Colaborador>,
): Promise<Colaborador> {
  return pb.collection('colaboradores').update<Colaborador>(id, data)
}

// ==========================================
// CONTRATOS DE TRABALHO
// ==========================================

export async function listContratosByColaborador(
  colaboradorId: string,
): Promise<ContratoTrabalho[]> {
  return pb.collection('contratos_trabalho').getFullList<ContratoTrabalho>({
    filter: `colaborador_id = '${colaboradorId}'`,
    sort: '-data_inicio',
    expand: 'colaborador_id',
  })
}

export async function createContrato(data: Partial<ContratoTrabalho>): Promise<ContratoTrabalho> {
  return pb.collection('contratos_trabalho').create<ContratoTrabalho>(data)
}

export async function updateContrato(
  id: string,
  data: Partial<ContratoTrabalho>,
): Promise<ContratoTrabalho> {
  return pb.collection('contratos_trabalho').update<ContratoTrabalho>(id, data)
}

export async function deleteContrato(id: string): Promise<boolean> {
  return pb.collection('contratos_trabalho').delete(id)
}

// ==========================================
// FOLGAS E MOVIMENTAÇÕES (Cálculo de Saldo)
// ==========================================

export async function listFolgasByColaborador(colaboradorId: string): Promise<FolgaMovimento[]> {
  return pb.collection('folgas_movimentos').getFullList<FolgaMovimento>({
    filter: `colaborador_id = '${colaboradorId}'`,
    sort: '-data',
    expand: 'colaborador_id,responsavel_id',
  })
}

export async function listAllFolgas(lojaId?: string): Promise<FolgaMovimento[]> {
  return pb.collection('folgas_movimentos').getFullList<FolgaMovimento>({
    sort: '-data',
    expand: 'colaborador_id,colaborador_id.loja_atuante_id,colaborador_id.cargo_id,responsavel_id',
  })
}

export async function createFolgaMovimento(data: Partial<FolgaMovimento>): Promise<FolgaMovimento> {
  return pb.collection('folgas_movimentos').create<FolgaMovimento>(data)
}

export async function deleteFolgaMovimento(id: string): Promise<boolean> {
  return pb.collection('folgas_movimentos').delete(id)
}

/**
 * Saldo de folgas:
 * Crédito / Ajuste positivo somam
 * Concessão desconta
 * Cancelamento estorna
 */
export function calcularSaldoFolgas(movimentos: FolgaMovimento[]): {
  saldoTotal: number
  totalCreditos: number
  totalConcessoes: number
  totalAjustes: number
  totalCancelamentos: number
} {
  let totalCreditos = 0
  let totalConcessoes = 0
  let totalAjustes = 0
  let totalCancelamentos = 0

  for (const m of movimentos) {
    const val = Number(m.qtd_dias) || 0
    switch (m.tipo) {
      case 'Crédito de folga':
        totalCreditos += Math.abs(val)
        break
      case 'Concessão':
        totalConcessoes += Math.abs(val)
        break
      case 'Ajuste':
        totalAjustes += val // pode ser positivo ou negativo
        break
      case 'Cancelamento':
        totalCancelamentos += Math.abs(val)
        break
    }
  }

  const saldoTotal = totalCreditos + totalAjustes - totalConcessoes + totalCancelamentos

  return {
    saldoTotal,
    totalCreditos,
    totalConcessoes,
    totalAjustes,
    totalCancelamentos,
  }
}

// ==========================================
// FÉRIAS — PERÍODOS E EVENTOS
// ==========================================

export async function listFeriasPeriodosByColaborador(
  colaboradorId: string,
): Promise<FeriasPeriodo[]> {
  return pb.collection('ferias_periodos').getFullList<FeriasPeriodo>({
    filter: `colaborador_id = '${colaboradorId}'`,
    sort: '-inicio_aquisitivo',
    expand: 'colaborador_id',
  })
}

export async function listAllFeriasPeriodos(): Promise<FeriasPeriodo[]> {
  return pb.collection('ferias_periodos').getFullList<FeriasPeriodo>({
    sort: 'limite_concessao',
    expand: 'colaborador_id,colaborador_id.loja_atuante_id,colaborador_id.cargo_id',
  })
}

export async function createFeriasPeriodo(data: Partial<FeriasPeriodo>): Promise<FeriasPeriodo> {
  return pb.collection('ferias_periodos').create<FeriasPeriodo>(data)
}

export async function updateFeriasPeriodo(
  id: string,
  data: Partial<FeriasPeriodo>,
): Promise<FeriasPeriodo> {
  return pb.collection('ferias_periodos').update<FeriasPeriodo>(id, data)
}

export async function listFeriasEventos(periodoId?: string): Promise<FeriasEvento[]> {
  return pb.collection('ferias_eventos').getFullList<FeriasEvento>({
    filter: periodoId ? `periodo_id = '${periodoId}'` : undefined,
    sort: '-inicio_planejado',
    expand:
      'periodo_id,periodo_id.colaborador_id,periodo_id.colaborador_id.loja_atuante_id,periodo_id.colaborador_id.cargo_id',
  })
}

export async function createFeriasEvento(data: Partial<FeriasEvento>): Promise<FeriasEvento> {
  return pb.collection('ferias_eventos').create<FeriasEvento>(data)
}

export async function updateFeriasEvento(
  id: string,
  data: Partial<FeriasEvento>,
): Promise<FeriasEvento> {
  return pb.collection('ferias_eventos').update<FeriasEvento>(id, data)
}

export async function deleteFeriasEvento(id: string): Promise<boolean> {
  return pb.collection('ferias_eventos').delete(id)
}

/**
 * Derivação da situação do período de férias com base em parâmetros configuráveis
 */
export function derivarSituacaoFeriasPeriodo(
  periodo: FeriasPeriodo,
  eventos: FeriasEvento[],
  diasAlertaLimite = 60,
): SituacaoFeriasPeriodo {
  const totalDiasUsufruidos = eventos
    .filter((e) => e.periodo_id === periodo.id && (e.dias_realizados || 0) > 0)
    .reduce((acc, curr) => acc + (curr.dias_realizados || 0) + (curr.venda_abono_dias || 0), 0)

  const diasDireito = periodo.dias_direito || 30
  if (totalDiasUsufruidos >= diasDireito) {
    return 'Usufruído'
  }

  const temProgramado = eventos.some(
    (e) =>
      e.periodo_id === periodo.id &&
      e.inicio_planejado &&
      (!e.inicio_realizado || !e.dias_realizados),
  )
  if (temProgramado) {
    return 'Programado'
  }

  if (!periodo.limite_concessao) return 'Dentro do prazo'

  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  const limite = new Date(periodo.limite_concessao)

  const diffMs = limite.getTime() - hoje.getTime()
  const diffDias = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

  if (diffDias < 0) {
    return 'Vencido'
  } else if (diffDias <= diasAlertaLimite) {
    return 'A vencer'
  }

  return 'Dentro do prazo'
}

// ==========================================
// DOCUMENTOS
// ==========================================

export async function listDocumentosByColaborador(
  colaboradorId: string,
): Promise<DocumentoColaborador[]> {
  return pb.collection('documentos_colaborador').getFullList<DocumentoColaborador>({
    filter: `colaborador_id = '${colaboradorId}'`,
    sort: '-created',
  })
}

export async function uploadDocumento(
  colaboradorId: string,
  file: File,
  descricao?: string,
  tipo?: DocumentoColaborador['tipo'],
): Promise<DocumentoColaborador> {
  const formData = new FormData()
  formData.append('colaborador_id', colaboradorId)
  formData.append('arquivo', file)
  if (descricao) formData.append('descricao', descricao)
  if (tipo) formData.append('tipo', tipo)

  return pb.collection('documentos_colaborador').create<DocumentoColaborador>(formData)
}

export async function deleteDocumento(id: string): Promise<boolean> {
  return pb.collection('documentos_colaborador').delete(id)
}

// ==========================================
// HISTÓRICO DE MOVIMENTAÇÕES DO COLABORADOR
// ==========================================

export interface ListMovimentacoesFilter {
  tipo?: string
  dataInicio?: string
  dataFim?: string
}

export async function listMovimentacoesByColaborador(
  colaboradorId: string,
  filtro?: ListMovimentacoesFilter,
): Promise<ColaboradorMovimentacao[]> {
  const parts: string[] = [`colaborador_id = '${colaboradorId}'`]

  if (filtro?.tipo && filtro.tipo !== 'all') {
    parts.push(`tipo = '${filtro.tipo}'`)
  }
  if (filtro?.dataInicio) {
    parts.push(`data_vigencia >= '${filtro.dataInicio}'`)
  }
  if (filtro?.dataFim) {
    parts.push(`data_vigencia <= '${filtro.dataFim}'`)
  }

  return pb.collection('colaborador_movimentacoes').getFullList<ColaboradorMovimentacao>({
    filter: parts.join(' && '),
    sort: '-data_vigencia,-created',
    expand:
      'colaborador_id,cnpj_anterior_id,cnpj_novo_id,loja_registro_anterior_id,loja_registro_nova_id,loja_atuante_anterior_id,loja_atuante_nova_id,cargo_anterior_id,cargo_novo_id,documento_id,responsavel_id',
  })
}

export async function createColaboradorMovimentacao(
  data: Partial<ColaboradorMovimentacao>,
  sincronizarCadastro = true,
): Promise<ColaboradorMovimentacao> {
  // 1. Criar a movimentação no histórico
  const movimentacao = await pb
    .collection('colaborador_movimentacoes')
    .create<ColaboradorMovimentacao>(data)

  // 2. Se solicitado, sincronizar os dados ATUAIS do cadastro-mestre colaboradores
  if (sincronizarCadastro && data.colaborador_id) {
    const colaboradorId = data.colaborador_id
    const updates: Partial<Colaborador> = {}

    switch (data.tipo) {
      case 'Alteração de cargo/função':
      case 'Promoção':
        if (data.cargo_novo_id) {
          updates.cargo_id = data.cargo_novo_id
        }
        break

      case 'Transferência de Loja Atuante':
        if (data.loja_atuante_nova_id) {
          updates.loja_atuante_id = data.loja_atuante_nova_id
        }
        break

      case 'Transferência de Loja de Registro':
        if (data.loja_registro_nova_id) {
          updates.loja_registro_id = data.loja_registro_nova_id
        }
        break

      case 'Transferência entre CNPJs':
        // Se houver loja de registro vinculada à nova empresa ou loja de registro nova
        if (data.loja_registro_nova_id) {
          updates.loja_registro_id = data.loja_registro_nova_id
        }
        break

      case 'Admissão':
      case 'Recontratação':
        updates.situacao = 'Ativo'
        if (data.cargo_novo_id) updates.cargo_id = data.cargo_novo_id
        if (data.loja_atuante_nova_id) updates.loja_atuante_id = data.loja_atuante_nova_id
        if (data.loja_registro_nova_id) updates.loja_registro_id = data.loja_registro_nova_id
        if (data.data_vigencia && data.tipo === 'Admissão') {
          updates.data_admissao = data.data_vigencia
        }
        break

      case 'Rescisão':
        updates.situacao = 'Inativo'
        break

      case 'Afastamento':
        // Pode marcar inativo temporariamente se desejado, mantendo a integridade
        break

      case 'Retorno de afastamento':
        updates.situacao = 'Ativo'
        break

      default:
        // Outros tipos podem não alterar diretamente os campos cadastrais existentes
        break
    }

    if (Object.keys(updates).length > 0) {
      await updateColaborador(colaboradorId, updates)
    }
  }

  return movimentacao
}

export async function deleteColaboradorMovimentacao(id: string): Promise<boolean> {
  return pb.collection('colaborador_movimentacoes').delete(id)
}
