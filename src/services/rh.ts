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
  TipoDocumentoRH,
  ModeloDocumentoRH,
  CategoriaModeloDocumento,
  Loja,
  Empresa,
} from '@/types'

export type { TipoDocumentoRH, ModeloDocumentoRH, CategoriaModeloDocumento }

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
// AUDITORIA RH AUXILIAR
// ==========================================

export async function registrarAuditoriaRH(
  acao:
    | 'CRIAR'
    | 'EDITAR'
    | 'EXCLUIR'
    | 'INATIVAR'
    | 'REATIVAR_CORRECAO'
    | 'RECONTRATACAO'
    | 'APROVAR_PRE_CADASTRO'
    | 'REJEITAR_PRE_CADASTRO',
  entidade: string,
  registroId: string,
  detalhes: Record<string, any>,
  usuarioNome?: string,
): Promise<void> {
  try {
    const authModel = pb.authStore.model
    const usuarioId = authModel?.id
    if (!usuarioId) {
      // Se não há usuário logado, tenta pegar o primeiro usuário do sistema para satisfazer a relation
      const firstUser = await pb
        .collection('users')
        .getFirstListItem('')
        .catch(() => null)
      if (firstUser) {
        await pb.collection('auditoria').create({
          usuario_id: firstUser.id,
          entidade,
          registro_id: registroId,
          campo: `${acao} ${entidade.toUpperCase()}`,
          valor_anterior: detalhes.anterior ? JSON.stringify(detalhes.anterior) : null,
          valor_novo: detalhes.novo ? JSON.stringify(detalhes.novo) : null,
          justificativa:
            detalhes.motivo || detalhes.tipo || (usuarioNome ? `Ação por: ${usuarioNome}` : null),
        })
      }
      return
    }

    await pb.collection('auditoria').create({
      usuario_id: usuarioId,
      entidade,
      registro_id: registroId,
      campo: `${acao} ${entidade.toUpperCase()}`,
      valor_anterior: detalhes.anterior ? JSON.stringify(detalhes.anterior) : null,
      valor_novo: detalhes.novo ? JSON.stringify(detalhes.novo) : null,
      justificativa:
        detalhes.motivo || detalhes.tipo || (usuarioNome ? `Ação por: ${usuarioNome}` : null),
    })
  } catch (err) {
    console.warn('Falha ao registrar auditoria RH:', err)
  }
}

// ==========================================
// CADASTROS AUXILIARES ADMINISTRÁVEIS DO RH
// (Cargos, Situações Colaborador, Situações Contrato, Tipos Movimentação)
// ==========================================

export interface AuxiliarRHItem {
  id: string
  nome: string
  ativo: boolean
  created?: string
  updated?: string
}

export async function listCargos(apenasAtivos = true): Promise<Cargo[]> {
  return pb.collection('cargos').getFullList<Cargo>({
    sort: 'nome',
    filter: apenasAtivos ? 'ativo = true' : undefined,
  })
}

import { capitalizarCargo } from '@/lib/capitalizacao'
import { executarFilaExclusoes } from '@/lib/filaExclusao'

export async function createCargo(nome: string): Promise<Cargo> {
  const nomeFormatado = capitalizarCargo(nome.trim())
  const res = await pb.collection('cargos').create<Cargo>({
    nome: nomeFormatado,
    ativo: true,
  })
  await registrarAuditoriaRH('CRIAR', 'cargos', res.id, { novo: res })
  return res
}

export async function updateCargo(id: string, data: Partial<Cargo>): Promise<Cargo> {
  const ant = await pb
    .collection('cargos')
    .getOne<Cargo>(id)
    .catch(() => null)
  const payload = { ...data }
  if (payload.nome) {
    payload.nome = capitalizarCargo(payload.nome.trim())
  }
  const res = await pb.collection('cargos').update<Cargo>(id, payload)
  await registrarAuditoriaRH('EDITAR', 'cargos', id, { anterior: ant, novo: res })

  // Se o nome do cargo foi alterado e o cargo possui vínculo com perfil da política salarial,
  // sincroniza em lote a coluna perfil_nome em rh_politica_loja_perfil
  if (payload.nome && (res.perfil_politica_chave || ant?.perfil_politica_chave)) {
    const chavePerfil = res.perfil_politica_chave || ant?.perfil_politica_chave
    try {
      const politicasVinculadas = await pb
        .collection('rh_politica_loja_perfil')
        .getFullList<{ id: string; perfil_nome: string }>({
          filter: `perfil_chave = "${chavePerfil}"`,
        })

      for (const pol of politicasVinculadas) {
        if (pol.perfil_nome !== payload.nome) {
          await pb.collection('rh_politica_loja_perfil').update(pol.id, {
            perfil_nome: payload.nome,
          })
          await registrarAuditoriaRH('EDITAR', 'rh_politica_loja_perfil', pol.id, {
            motivo: `Sincronização automática do nome do perfil a partir do cargo ${payload.nome}`,
            anterior: pol.perfil_nome,
            novo: payload.nome,
          })
        }
      }
    } catch (errSync) {
      console.warn(
        'Aviso: falha na sincronização de perfil_nome em rh_politica_loja_perfil:',
        errSync,
      )
    }
  }

  return res
}

export async function getOrCreateCargo(nome: string): Promise<Cargo> {
  const nomeFormatado = capitalizarCargo(nome.trim())
  try {
    const existing = await pb
      .collection('cargos')
      .getFirstListItem<Cargo>(`nome = "${nomeFormatado}" || nome ~ "${nomeFormatado}"`)
    return existing
  } catch (_) {
    return createCargo(nomeFormatado)
  }
}

/**
 * Checa integridade antes de exclusão de cargo:
 * Se houver colaborador ou movimentação vinculada, NÃO permite exclusão física.
 */
export async function verificarUsoCargo(
  cargoId: string,
): Promise<{ emUso: boolean; totalUso: number; motivo?: string }> {
  try {
    const colabs = await pb.collection('colaboradores').getList(1, 1, {
      filter: `cargo_id = '${cargoId}'`,
    })
    if (colabs.totalItems > 0) {
      return {
        emUso: true,
        totalUso: colabs.totalItems,
        motivo: `${colabs.totalItems} colaborador(es) associado(s)`,
      }
    }
    const movs = await pb.collection('colaborador_movimentacoes').getList(1, 1, {
      filter: `cargo_anterior_id = '${cargoId}' || cargo_novo_id = '${cargoId}'`,
    })
    if (movs.totalItems > 0) {
      return {
        emUso: true,
        totalUso: movs.totalItems,
        motivo: `${movs.totalItems} movimentação(ões) no histórico associada(s)`,
      }
    }
    return { emUso: false, totalUso: 0 }
  } catch (_) {
    return { emUso: false, totalUso: 0 }
  }
}

export async function excluirOuInativarCargo(
  cargoId: string,
): Promise<{ acao: 'inativado' | 'excluido'; mensagem: string }> {
  const checagem = await verificarUsoCargo(cargoId)
  if (checagem.emUso) {
    await updateCargo(cargoId, { ativo: false })
    await registrarAuditoriaRH('INATIVAR', 'cargos', cargoId, { motivo: checagem.motivo })
    return {
      acao: 'inativado',
      mensagem: `Cargo está em uso por ${checagem.motivo}. Ele foi inativado para preservar o histórico.`,
    }
  }
  const ant = await pb
    .collection('cargos')
    .getOne<Cargo>(cargoId)
    .catch(() => null)
  await pb.collection('cargos').delete(cargoId)
  await registrarAuditoriaRH('EXCLUIR', 'cargos', cargoId, { anterior: ant })
  return { acao: 'excluido', mensagem: 'Cargo excluído com sucesso.' }
}

// ---------------- SITUAÇÕES DO COLABORADOR ----------------
export async function listSituacoesColaborador(apenasAtivos = true): Promise<AuxiliarRHItem[]> {
  try {
    return await pb.collection('rh_situacoes_colaborador').getFullList<AuxiliarRHItem>({
      sort: 'nome',
      filter: apenasAtivos ? 'ativo = true' : undefined,
    })
  } catch (_) {
    return [
      { id: '1', nome: 'Ativo', ativo: true },
      { id: '2', nome: 'Inativo', ativo: true },
      { id: '3', nome: 'Afastado', ativo: true },
      { id: '4', nome: 'Em Férias', ativo: true },
    ]
  }
}

export async function createSituacaoColaborador(nome: string): Promise<AuxiliarRHItem> {
  const res = await pb.collection('rh_situacoes_colaborador').create<AuxiliarRHItem>({
    nome: nome.trim(),
    ativo: true,
  })
  await registrarAuditoriaRH('CRIAR', 'rh_situacoes_colaborador', res.id, { novo: res })
  return res
}

export async function updateSituacaoColaborador(
  id: string,
  data: Partial<AuxiliarRHItem>,
): Promise<AuxiliarRHItem> {
  const ant = await pb
    .collection('rh_situacoes_colaborador')
    .getOne<AuxiliarRHItem>(id)
    .catch(() => null)
  const res = await pb.collection('rh_situacoes_colaborador').update<AuxiliarRHItem>(id, data)
  await registrarAuditoriaRH('EDITAR', 'rh_situacoes_colaborador', id, { anterior: ant, novo: res })
  return res
}

export async function verificarUsoSituacaoColaborador(
  nome: string,
): Promise<{ emUso: boolean; totalUso: number; motivo?: string }> {
  try {
    const colabs = await pb.collection('colaboradores').getList(1, 1, {
      filter: `situacao = '${nome}'`,
    })
    if (colabs.totalItems > 0) {
      return {
        emUso: true,
        totalUso: colabs.totalItems,
        motivo: `${colabs.totalItems} colaborador(es) com esta situação`,
      }
    }
    return { emUso: false, totalUso: 0 }
  } catch (_) {
    return { emUso: false, totalUso: 0 }
  }
}

export async function excluirOuInativarSituacaoColaborador(
  id: string,
  nome: string,
): Promise<{ acao: 'inativado' | 'excluido'; mensagem: string }> {
  const checagem = await verificarUsoSituacaoColaborador(nome)
  if (checagem.emUso) {
    await updateSituacaoColaborador(id, { ativo: false })
    await registrarAuditoriaRH('INATIVAR', 'rh_situacoes_colaborador', id, {
      motivo: checagem.motivo,
    })
    return {
      acao: 'inativado',
      mensagem: `Situação está em uso por ${checagem.motivo}. Ela foi inativada para preservar o histórico.`,
    }
  }
  const ant = await pb
    .collection('rh_situacoes_colaborador')
    .getOne<AuxiliarRHItem>(id)
    .catch(() => null)
  await pb.collection('rh_situacoes_colaborador').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_situacoes_colaborador', id, { anterior: ant })
  return { acao: 'excluido', mensagem: 'Situação excluída com sucesso.' }
}

// ---------------- SITUAÇÕES DO CONTRATO ----------------
export async function listSituacoesContrato(apenasAtivos = true): Promise<AuxiliarRHItem[]> {
  try {
    return await pb.collection('rh_situacoes_contrato').getFullList<AuxiliarRHItem>({
      sort: 'nome',
      filter: apenasAtivos ? 'ativo = true' : undefined,
    })
  } catch (_) {
    return [
      { id: '1', nome: 'Ativo', ativo: true },
      { id: '2', nome: 'Prorrogado', ativo: true },
      { id: '3', nome: 'Efetivado', ativo: true },
      { id: '4', nome: 'Rescindido', ativo: true },
    ]
  }
}

export async function createSituacaoContrato(nome: string): Promise<AuxiliarRHItem> {
  const res = await pb.collection('rh_situacoes_contrato').create<AuxiliarRHItem>({
    nome: nome.trim(),
    ativo: true,
  })
  await registrarAuditoriaRH('CRIAR', 'rh_situacoes_contrato', res.id, { novo: res })
  return res
}

export async function updateSituacaoContrato(
  id: string,
  data: Partial<AuxiliarRHItem>,
): Promise<AuxiliarRHItem> {
  const ant = await pb
    .collection('rh_situacoes_contrato')
    .getOne<AuxiliarRHItem>(id)
    .catch(() => null)
  const res = await pb.collection('rh_situacoes_contrato').update<AuxiliarRHItem>(id, data)
  await registrarAuditoriaRH('EDITAR', 'rh_situacoes_contrato', id, { anterior: ant, novo: res })
  return res
}

export async function verificarUsoSituacaoContrato(
  nome: string,
): Promise<{ emUso: boolean; totalUso: number; motivo?: string }> {
  try {
    const contratos = await pb.collection('contratos_trabalho').getList(1, 1, {
      filter: `situacao = '${nome}'`,
    })
    if (contratos.totalItems > 0) {
      return {
        emUso: true,
        totalUso: contratos.totalItems,
        motivo: `${contratos.totalItems} contrato(s) com esta situação`,
      }
    }
    return { emUso: false, totalUso: 0 }
  } catch (_) {
    return { emUso: false, totalUso: 0 }
  }
}

export async function excluirOuInativarSituacaoContrato(
  id: string,
  nome: string,
): Promise<{ acao: 'inativado' | 'excluido'; mensagem: string }> {
  const checagem = await verificarUsoSituacaoContrato(nome)
  if (checagem.emUso) {
    await updateSituacaoContrato(id, { ativo: false })
    await registrarAuditoriaRH('INATIVAR', 'rh_situacoes_contrato', id, { motivo: checagem.motivo })
    return {
      acao: 'inativado',
      mensagem: `Situação está em uso por ${checagem.motivo}. Ela foi inativada para preservar o histórico.`,
    }
  }
  const ant = await pb
    .collection('rh_situacoes_contrato')
    .getOne<AuxiliarRHItem>(id)
    .catch(() => null)
  await pb.collection('rh_situacoes_contrato').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_situacoes_contrato', id, { anterior: ant })
  return { acao: 'excluido', mensagem: 'Situação de contrato excluída com sucesso.' }
}

// ---------------- TIPOS DE MOVIMENTAÇÃO ----------------
export async function listTiposMovimentacaoRH(apenasAtivos = true): Promise<AuxiliarRHItem[]> {
  try {
    return await pb.collection('rh_tipos_movimentacao').getFullList<AuxiliarRHItem>({
      sort: 'nome',
      filter: apenasAtivos ? 'ativo = true' : undefined,
    })
  } catch (_) {
    return [
      { id: '1', nome: 'Admissão', ativo: true },
      { id: '2', nome: 'Alteração de cargo/função', ativo: true },
      { id: '3', nome: 'Promoção', ativo: true },
      { id: '4', nome: 'Transferência de Loja Atuante', ativo: true },
      { id: '5', nome: 'Transferência de Loja de Registro', ativo: true },
      { id: '6', nome: 'Transferência entre CNPJs', ativo: true },
      { id: '7', nome: 'Alteração salarial', ativo: true },
      { id: '8', nome: 'Alteração de jornada/carga horária', ativo: true },
      { id: '9', nome: 'Afastamento', ativo: true },
      { id: '10', nome: 'Retorno de afastamento', ativo: true },
      { id: '11', nome: 'Rescisão', ativo: true },
      { id: '12', nome: 'Recontratação', ativo: true },
      { id: '13', nome: 'Alteração contratual', ativo: true },
      { id: '14', nome: 'Outro', ativo: true },
    ]
  }
}

export async function createTipoMovimentacaoRH(nome: string): Promise<AuxiliarRHItem> {
  const res = await pb.collection('rh_tipos_movimentacao').create<AuxiliarRHItem>({
    nome: nome.trim(),
    ativo: true,
  })
  await registrarAuditoriaRH('CRIAR', 'rh_tipos_movimentacao', res.id, { novo: res })
  return res
}

export async function updateTipoMovimentacaoRH(
  id: string,
  data: Partial<AuxiliarRHItem>,
): Promise<AuxiliarRHItem> {
  const ant = await pb
    .collection('rh_tipos_movimentacao')
    .getOne<AuxiliarRHItem>(id)
    .catch(() => null)
  const res = await pb.collection('rh_tipos_movimentacao').update<AuxiliarRHItem>(id, data)
  await registrarAuditoriaRH('EDITAR', 'rh_tipos_movimentacao', id, { anterior: ant, novo: res })
  return res
}

export async function verificarUsoTipoMovimentacao(
  nome: string,
): Promise<{ emUso: boolean; totalUso: number; motivo?: string }> {
  try {
    const movs = await pb.collection('colaborador_movimentacoes').getList(1, 1, {
      filter: `tipo = '${nome}'`,
    })
    if (movs.totalItems > 0) {
      return {
        emUso: true,
        totalUso: movs.totalItems,
        motivo: `${movs.totalItems} movimentação(ões) com este tipo`,
      }
    }
    return { emUso: false, totalUso: 0 }
  } catch (_) {
    return { emUso: false, totalUso: 0 }
  }
}

export async function excluirOuInativarTipoMovimentacao(
  id: string,
  nome: string,
): Promise<{ acao: 'inativado' | 'excluido'; mensagem: string }> {
  const checagem = await verificarUsoTipoMovimentacao(nome)
  if (checagem.emUso) {
    await updateTipoMovimentacaoRH(id, { ativo: false })
    await registrarAuditoriaRH('INATIVAR', 'rh_tipos_movimentacao', id, { motivo: checagem.motivo })
    return {
      acao: 'inativado',
      mensagem: `Tipo está em uso por ${checagem.motivo}. Ele foi inativado para preservar o histórico.`,
    }
  }
  const ant = await pb
    .collection('rh_tipos_movimentacao')
    .getOne<AuxiliarRHItem>(id)
    .catch(() => null)
  await pb.collection('rh_tipos_movimentacao').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_tipos_movimentacao', id, { anterior: ant })
  return { acao: 'excluido', mensagem: 'Tipo de movimentação excluído com sucesso.' }
}

// ==========================================
// COLABORADORES
// ==========================================

export interface ListColaboradoresFilter {
  lojaId?: string
  lojaRegistroId?: string
  lojaAtuanteId?: string
  situacao?: string
  cargoId?: string
  busca?: string
}

export async function listPreCadastrosPendentes(): Promise<Colaborador[]> {
  return pb.collection('colaboradores').getFullList<Colaborador>({
    sort: '-created',
    filter: `situacao = 'Pré-cadastro pendente de aprovação'`,
    expand: 'cargo_id,loja_atuante_id,loja_registro_id',
  })
}

export async function listColaboradores(filter?: ListColaboradoresFilter): Promise<Colaborador[]> {
  const parts: string[] = []
  // Filtro específico por Loja de Registro
  if (filter?.lojaRegistroId && filter.lojaRegistroId !== 'all') {
    parts.push(`loja_registro_id = '${filter.lojaRegistroId}'`)
  }
  // Filtro específico por Loja Atuante
  if (filter?.lojaAtuanteId && filter.lojaAtuanteId !== 'all') {
    parts.push(`loja_atuante_id = '${filter.lojaAtuanteId}'`)
  }
  // Compatibilidade com filtro combinado legado
  if (
    filter?.lojaId &&
    filter.lojaId !== 'all' &&
    !filter?.lojaRegistroId &&
    !filter?.lojaAtuanteId
  ) {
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

function sanitizarPayloadDatas<T extends Record<string, any>>(data: T, camposData: string[]): T {
  const limpo: any = { ...data }
  for (const campo of camposData) {
    if (campo in limpo) {
      const val = limpo[campo]
      if (val === '' || val === null || val === undefined) {
        limpo[campo] = null
      } else if (typeof val === 'string') {
        const trimmed = val.trim()
        if (!trimmed) {
          limpo[campo] = null
        } else if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
          limpo[campo] = trimmed.substring(0, 10)
        } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
          const [d, m, y] = trimmed.split('/')
          limpo[campo] = `${y}-${m}-${d}`
        }
      }
    }
  }
  return limpo
}

export async function createColaborador(data: Partial<Colaborador>): Promise<Colaborador> {
  const payload = sanitizarPayloadDatas(data, ['data_admissao', 'data_rescisao', 'data_nascimento'])
  // Se estado_civil for vazio ou não fornecido, passar '' no PocketBase
  if (!payload.estado_civil) {
    ;(payload as any).estado_civil = ''
  }
  const res = await pb.collection('colaboradores').create<Colaborador>(payload)
  await registrarAuditoriaRH('CRIAR', 'colaboradores', res.id, { novo: res })
  return res
}

export async function updateColaborador(
  id: string,
  data: Partial<Colaborador>,
): Promise<Colaborador> {
  // Prevenção: ao editar colaborador definindo 'Ativo', limpar data_rescisao explicitamente se não foi informada
  const dadosAjustados = { ...data }
  if (dadosAjustados.situacao === 'Ativo' && !dadosAjustados.data_rescisao) {
    dadosAjustados.data_rescisao = '' as any
  }

  const payload = sanitizarPayloadDatas(dadosAjustados, [
    'data_admissao',
    'data_rescisao',
    'data_nascimento',
  ])
  // Se estado_civil for vazio ou nulo explicitamente
  if (!payload.estado_civil) {
    ;(payload as any).estado_civil = ''
  }
  const ant = await pb
    .collection('colaboradores')
    .getOne<Colaborador>(id)
    .catch(() => null)
  const res = await pb.collection('colaboradores').update<Colaborador>(id, payload)
  await registrarAuditoriaRH('EDITAR', 'colaboradores', id, { anterior: ant, novo: res })

  // Auditoria específica quando cargo_confianca mudar (sem usar movimentações)
  if (
    ant &&
    payload.cargo_confianca !== undefined &&
    Boolean(ant.cargo_confianca) !== Boolean(payload.cargo_confianca)
  ) {
    try {
      const userConfId = pb.authStore.record?.id || pb.authStore.model?.id || ''
      if (userConfId) {
        await pb.collection('auditoria').create({
          usuario_id: userConfId,
          entidade: 'colaboradores',
          registro_id: id,
          campo: 'cargo_confianca',
          valor_anterior: ant.cargo_confianca ? 'Sim' : 'Não',
          valor_novo: payload.cargo_confianca ? 'Sim' : 'Não',
          justificativa: `Alteração de cargo de confiança no cadastro do colaborador: de ${ant.cargo_confianca ? 'Sim' : 'Não'} para ${payload.cargo_confianca ? 'Sim' : 'Não'}.`,
        })
      }
    } catch (errAuditoriaConfianca) {
      console.warn('Erro ao gravar auditoria de cargo_confianca:', errAuditoriaConfianca)
    }
  }

  // Prevenção permanente: se a loja atuante foi alterada e o colaborador está ativo,
  // alinhar imediatamente folhas em status 'Em preenchimento' com auditoria
  if (
    payload.loja_atuante_id &&
    ant?.loja_atuante_id &&
    payload.loja_atuante_id !== ant.loja_atuante_id &&
    (res.situacao === 'Ativo' || (!res.situacao && ant?.situacao === 'Ativo'))
  ) {
    try {
      const { alinharFolhasEmPreenchimentoColaborador } = await import('@/services/ponto')
      await alinharFolhasEmPreenchimentoColaborador({
        colaboradorId: id,
        novaLojaId: payload.loja_atuante_id,
        motivoAcao: 'Edição direta da loja atuante no cadastro do colaborador',
      })
    } catch (errAlin) {
      console.warn('Erro ao alinhar folhas em preenchimento após edição do colaborador:', errAlin)
    }
  }

  return res
}

/**
 * FONTE ÚNICA DE VERDADE DO STATUS DO COLABORADOR
 * Consumida por TODAS as telas (cabeçalho, listagens, edição, relatórios).
 * Regra: se o colaborador está marcado como Inativo, ou se o contrato vigente estiver
 * Inativo / Rescindido / com data de rescisão, o status final é 'Inativo'.
 */
export function derivarStatusColaborador(
  colaborador?: Partial<Colaborador> | null,
  contratoVigente?: Partial<ContratoTrabalho> | null,
): {
  situacao: 'Ativo' | 'Inativo'
  isInativo: boolean
  isAtivo: boolean
  dataRescisao?: string
} {
  const dataRescisao =
    colaborador?.data_rescisao?.trim() || contratoVigente?.data_rescisao?.trim() || undefined

  const sitColab = colaborador?.situacao
  const sitContrato = contratoVigente?.situacao

  const isInativo =
    sitColab === 'Inativo' ||
    sitContrato === 'Inativo' ||
    sitContrato === 'Rescindido' ||
    Boolean(dataRescisao)

  const situacao: 'Ativo' | 'Inativo' = isInativo ? 'Inativo' : 'Ativo'

  return {
    situacao,
    isInativo,
    isAtivo: !isInativo,
    dataRescisao,
  }
}

export interface AfastamentoAbertoInfo {
  aberto: boolean
  motivo?: string
  dataVigencia?: string
}

/**
 * Identifica se o colaborador possui um afastamento funcional aberto.
 * Regra: possui movimentação tipo 'Afastamento' sem movimentação posterior 'Retorno de afastamento'
 * (comparado por data_vigencia, desconsiderando excluídas logicamente).
 */
export function obterAfastamentoAberto(
  movimentacoes?: ColaboradorMovimentacao[] | null,
): AfastamentoAbertoInfo {
  const movs = (movimentacoes || []).filter(
    (m) => !m.excluido_em && (m.tipo === 'Afastamento' || m.tipo === 'Retorno de afastamento'),
  )

  if (movs.length === 0) {
    return { aberto: false }
  }

  // Ordena cronologicamente por data_vigencia e created
  const ordenadas = [...movs].sort((a, b) => {
    const dataA = (a.data_vigencia || '').split(/[T\s]/)[0]
    const dataB = (b.data_vigencia || '').split(/[T\s]/)[0]
    if (dataA !== dataB) return dataA.localeCompare(dataB)
    const crA = a.created || ''
    const crB = b.created || ''
    return crA.localeCompare(crB)
  })

  let afastamentoDataVig: string | null = null
  let afastamentoMotivo = ''

  for (const mv of ordenadas) {
    const vig = (mv.data_vigencia || '').split(/[T\s]/)[0]
    if (mv.tipo === 'Afastamento') {
      afastamentoDataVig = vig
      afastamentoMotivo = mv.motivo || ''
    } else if (mv.tipo === 'Retorno de afastamento') {
      if (afastamentoDataVig && vig >= afastamentoDataVig) {
        afastamentoDataVig = null
        afastamentoMotivo = ''
      }
    }
  }

  if (afastamentoDataVig) {
    return {
      aberto: true,
      motivo: afastamentoMotivo.trim() || undefined,
      dataVigencia: afastamentoDataVig,
    }
  }

  return { aberto: false }
}

/**
 * SERVIÇO CENTRALIZADO: Inativar Colaborador
 * 1. Valida data de rescisão obrigatória
 * 2. Atualiza colaborador (situacao: 'Inativo', data_rescisao)
 * 3. Atualiza contrato vigente ativo (situacao: 'Inativo', data_rescisao)
 * 4. Registra movimentação do tipo 'Rescisão'
 * 5. Registra auditoria
 */
export async function inativarColaborador(
  colaboradorId: string,
  dataRescisao: string,
  opcoes?: {
    motivo?: string
    observacoes?: string
    responsavelId?: string
  },
): Promise<{
  colaborador: Colaborador
  contrato?: ContratoTrabalho
  movimentacao: ColaboradorMovimentacao
}> {
  const dataLimpa = dataRescisao
    ? sanitizarPayloadDatas({ data_rescisao: dataRescisao }, ['data_rescisao']).data_rescisao
    : null
  if (!dataLimpa) {
    throw new Error('Data de Rescisão é obrigatória para inativar o colaborador.')
  }

  // 1. Atualizar o cadastro-mestre colaborador
  const colaboradorAtualizado = await updateColaborador(colaboradorId, {
    situacao: 'Inativo',
    data_rescisao: dataLimpa,
  })

  // 2. Buscar e atualizar o contrato vigente que ainda não esteja inativo/rescindido
  let contratoAtualizado: ContratoTrabalho | undefined
  const contratos = await listContratosByColaborador(colaboradorId, false)
  const contratoVigente =
    contratos.find(
      (c) => !c.excluido_em && c.situacao !== 'Inativo' && c.situacao !== 'Rescindido',
    ) || contratos[0]

  if (contratoVigente) {
    contratoAtualizado = await updateContrato(contratoVigente.id, {
      situacao: 'Inativo',
      data_rescisao: dataLimpa,
    })
  }

  // 3. Registrar movimentação funcional do tipo Rescisão (com sincronizarCadastro=false pois já fizemos)
  const movimentacao = await createColaboradorMovimentacao(
    {
      colaborador_id: colaboradorId,
      tipo: 'Rescisão',
      data_vigencia: dataLimpa,
      motivo: opcoes?.motivo || 'Desligamento / Rescisão contratual',
      observacoes:
        opcoes?.observacoes ||
        (contratoVigente ? `Contrato rescindido em ${dataLimpa}` : 'Rescisão registrada'),
      responsavel_id: opcoes?.responsavelId || pb.authStore.record?.id,
      cargo_anterior_id: colaboradorAtualizado.cargo_id,
      loja_atuante_anterior_id: colaboradorAtualizado.loja_atuante_id,
      loja_registro_anterior_id: colaboradorAtualizado.loja_registro_id,
    },
    false,
  )

  await registrarAuditoriaRH('INATIVAR', 'colaboradores', colaboradorId, {
    data_rescisao: dataLimpa,
    contrato_id: contratoAtualizado?.id,
    movimentacao_id: movimentacao.id,
    motivo: opcoes?.motivo,
  })

  return {
    colaborador: colaboradorAtualizado,
    contrato: contratoAtualizado,
    movimentacao,
  }
}

/**
 * SERVIÇO CENTRALIZADO: Reativar Colaborador
 * Suporta dois cenários obrigatórios:
 * A) Correção de engano: limpa data_rescisao explicitamente em colaborador e contrato, volta a 'Ativo'
 * B) Recontratação: preserva contrato anterior e rescisão no histórico, cria novo vínculo contratual ativo
 */
export async function reativarColaborador(
  colaboradorId: string,
  params: {
    tipoReativacao: 'correcao' | 'recontratacao'
    motivo?: string
    observacoes?: string
    dataVigencia?: string
    novoContrato?: {
      data_inicio: string
      primeira_prorrogacao?: string
      segunda_prorrogacao?: string
      contrato_experiencia?: boolean
      observacoes?: string
    }
    novoCargoId?: string
    novaLojaAtuanteId?: string
    novaLojaRegistroId?: string
    responsavelId?: string
  },
): Promise<{
  colaborador: Colaborador
  contrato?: ContratoTrabalho
  movimentacao: ColaboradorMovimentacao
}> {
  const dataHoje = new Date().toISOString().split('T')[0]
  const dataVig = params.dataVigencia
    ? sanitizarPayloadDatas({ d: params.dataVigencia }, ['d']).d || dataHoje
    : dataHoje
  const respId = params.responsavelId || pb.authStore.record?.id

  let colaboradorAtualizado: Colaborador
  let contratoRetornado: ContratoTrabalho | undefined

  if (params.tipoReativacao === 'correcao') {
    // CORREÇÃO: Limpar explicitamente data_rescisao (passando null/'' para remover do PB)
    colaboradorAtualizado = await updateColaborador(colaboradorId, {
      situacao: 'Ativo',
      data_rescisao: '' as any,
    })

    // Sincronizar o contrato mais recente do colaborador
    const contratos = await listContratosByColaborador(colaboradorId, false)
    const ultimoContrato = contratos[0]
    if (ultimoContrato) {
      contratoRetornado = await updateContrato(ultimoContrato.id, {
        situacao: 'Ativo',
        data_rescisao: '' as any,
      })
    }

    // Registrar movimentação de correção
    const mov = await createColaboradorMovimentacao(
      {
        colaborador_id: colaboradorId,
        tipo: 'Alteração contratual',
        data_vigencia: dataVig,
        motivo: params.motivo || 'Correção de cadastro inativado indevidamente',
        observacoes:
          params.observacoes || 'Status revertido para Ativo e data de rescisão removida.',
        responsavel_id: respId,
        cargo_anterior_id: colaboradorAtualizado.cargo_id,
        cargo_novo_id: colaboradorAtualizado.cargo_id,
        loja_atuante_anterior_id: colaboradorAtualizado.loja_atuante_id,
        loja_atuante_nova_id: colaboradorAtualizado.loja_atuante_id,
      },
      false,
    )

    await registrarAuditoriaRH('REATIVAR_CORRECAO', 'colaboradores', colaboradorId, {
      motivo: params.motivo,
      movimentacao_id: mov.id,
    })

    return {
      colaborador: colaboradorAtualizado,
      contrato: contratoRetornado,
      movimentacao: mov,
    }
  } else {
    // RECONTRATAÇÃO:
    // Preserva histórico anterior intacto e inicia novo vínculo
    const updatesColab: Partial<Colaborador> = {
      situacao: 'Ativo',
      data_rescisao: '' as any,
    }
    if (params.novoCargoId) updatesColab.cargo_id = params.novoCargoId
    if (params.novaLojaAtuanteId) updatesColab.loja_atuante_id = params.novaLojaAtuanteId
    if (params.novaLojaRegistroId) updatesColab.loja_registro_id = params.novaLojaRegistroId

    colaboradorAtualizado = await updateColaborador(colaboradorId, updatesColab)

    // Criar NOVO contrato de trabalho para a recontratação (novo contrato nasce sempre situacao='Ativo' e data_rescisao vazia)
    const dadosContrato = params.novoContrato || {
      data_inicio: dataVig,
      contrato_experiencia: false,
      observacoes: 'Novo contrato por recontratação',
    }

    contratoRetornado = await createContrato({
      colaborador_id: colaboradorId,
      data_inicio: dadosContrato.data_inicio,
      primeira_prorrogacao: dadosContrato.primeira_prorrogacao,
      segunda_prorrogacao: dadosContrato.segunda_prorrogacao,
      contrato_experiencia: dadosContrato.contrato_experiencia ?? false,
      situacao: 'Ativo',
      data_rescisao: '' as any,
      observacoes: dadosContrato.observacoes || 'Contrato de recontratação',
    })

    // Registrar movimentação funcional de Recontratação
    const mov = await createColaboradorMovimentacao(
      {
        colaborador_id: colaboradorId,
        tipo: 'Recontratação',
        data_vigencia: dataVig,
        motivo: params.motivo || 'Recontratação de colaborador',
        observacoes: params.observacoes || `Novo contrato iniciado em ${dadosContrato.data_inicio}`,
        responsavel_id: respId,
        cargo_novo_id: params.novoCargoId || colaboradorAtualizado.cargo_id,
        loja_atuante_nova_id: params.novaLojaAtuanteId || colaboradorAtualizado.loja_atuante_id,
        loja_registro_nova_id: params.novaLojaRegistroId || colaboradorAtualizado.loja_registro_id,
      },
      false,
    )

    await registrarAuditoriaRH('RECONTRATACAO', 'colaboradores', colaboradorId, {
      novo_contrato_id: contratoRetornado.id,
      movimentacao_id: mov.id,
      motivo: params.motivo,
    })

    return {
      colaborador: colaboradorAtualizado,
      contrato: contratoRetornado,
      movimentacao: mov,
    }
  }
}

// ==========================================
// CONTRATOS DE TRABALHO
// ==========================================

export async function listContratosByColaborador(
  colaboradorId: string,
  incluirExcluidos = false,
): Promise<ContratoTrabalho[]> {
  const parts = [`colaborador_id = '${colaboradorId}'`]
  if (!incluirExcluidos) {
    // Sem os parênteses, o OU vaza do escopo do colaborador: o filtro vira
    // "colaborador_id = X && excluido_em = '' OU excluido_em = null", devolvendo
    // contratos de QUALQUER colaborador (causa do bug de rescisão no contrato errado).
    parts.push(`(excluido_em = '' || excluido_em = null)`)
  }
  return pb.collection('contratos_trabalho').getFullList<ContratoTrabalho>({
    filter: parts.join(' && '),
    sort: '-data_inicio',
    expand: 'colaborador_id',
  })
}

export async function listAllContratosAtivos(): Promise<ContratoTrabalho[]> {
  return pb.collection('contratos_trabalho').getFullList<ContratoTrabalho>({
    filter: `(excluido_em = '' || excluido_em = null)`,
    sort: '-data_inicio,-created',
    expand: 'colaborador_id,colaborador_id.loja_atuante_id,colaborador_id.cargo_id',
  })
}

export async function createContrato(data: Partial<ContratoTrabalho>): Promise<ContratoTrabalho> {
  // Prevenção permanente: contrato novo nasce sempre situacao='Ativo' e data_rescisao vazia/null,
  // nunca herdando data_rescisao nem situacao 'Inativo'/'Rescindido' do contrato anterior.
  const dadosHigienizados: Partial<ContratoTrabalho> = {
    ...data,
    situacao: 'Ativo',
    data_rescisao: '' as any,
  }

  const payload = sanitizarPayloadDatas(dadosHigienizados, [
    'data_inicio',
    'primeira_prorrogacao',
    'segunda_prorrogacao',
    'data_rescisao',
    'excluido_em',
  ])
  const res = await pb.collection('contratos_trabalho').create<ContratoTrabalho>(payload)
  await registrarAuditoriaRH('CRIAR', 'contratos_trabalho', res.id, { novo: res })
  return res
}

export async function updateContrato(
  id: string,
  data: Partial<ContratoTrabalho>,
): Promise<ContratoTrabalho> {
  // Ao editar contrato definindo 'Ativo' (ou status ativo similar), limpar data_rescisao explicitamente
  const dadosAjustados = { ...data }
  if (
    dadosAjustados.situacao === 'Ativo' ||
    dadosAjustados.situacao === 'Efetivado' ||
    dadosAjustados.situacao === 'Prorrogado'
  ) {
    dadosAjustados.data_rescisao = '' as any
  }

  const payload = sanitizarPayloadDatas(dadosAjustados, [
    'data_inicio',
    'primeira_prorrogacao',
    'segunda_prorrogacao',
    'data_rescisao',
    'excluido_em',
  ])
  const ant = await pb
    .collection('contratos_trabalho')
    .getOne<ContratoTrabalho>(id)
    .catch(() => null)
  const res = await pb.collection('contratos_trabalho').update<ContratoTrabalho>(id, payload)
  await registrarAuditoriaRH('EDITAR', 'contratos_trabalho', id, { anterior: ant, novo: res })
  return res
}

/**
 * REQUISITO 9: Soft delete de contrato (exclusão lógica) com auditoria.
 * Se não for possível usar excluido_em, usa delete físico com auditoria.
 */
export async function deleteContrato(id: string, softDelete = true): Promise<boolean> {
  const ant = await pb
    .collection('contratos_trabalho')
    .getOne<ContratoTrabalho>(id)
    .catch(() => null)
  if (softDelete) {
    try {
      await pb.collection('contratos_trabalho').update(id, {
        excluido_em: new Date().toISOString(),
      })
      await registrarAuditoriaRH('EXCLUIR', 'contratos_trabalho', id, {
        tipo: 'soft_delete',
        anterior: ant,
      })
      return true
    } catch (e) {
      console.warn('Soft delete falhou, tentando delete físico:', e)
    }
  }
  const ok = await pb.collection('contratos_trabalho').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'contratos_trabalho', id, {
    tipo: 'fisica',
    anterior: ant,
  })
  return ok
}

/**
 * REQUISITO (4): EXCLUSÃO DEFINITIVA (Hard Delete Real)
 * O administrador pode excluir registros do RH com hard delete real.
 * Não cria cópia nem registro de auditoria no banco.
 * Remove também registros dependentes (contratos, folgas, férias, movimentações, documentos)
 * para garantir integridade referencial física.
 */
export async function hardDeleteColaborador(id: string): Promise<boolean> {
  try {
    // 1. Apagar registros dependentes sem auditoria
    const [contratos, folgas, ferias, movs, docs] = await Promise.all([
      pb
        .collection('contratos_trabalho')
        .getFullList({ filter: `colaborador_id = '${id}'` })
        .catch(() => []),
      pb
        .collection('folgas_movimentos')
        .getFullList({ filter: `colaborador_id = '${id}'` })
        .catch(() => []),
      pb
        .collection('ferias_periodos')
        .getFullList({ filter: `colaborador_id = '${id}'` })
        .catch(() => []),
      pb
        .collection('colaborador_movimentacoes')
        .getFullList({ filter: `colaborador_id = '${id}'` })
        .catch(() => []),
      pb
        .collection('documentos_colaborador')
        .getFullList({ filter: `colaborador_id = '${id}'` })
        .catch(() => []),
    ])

    await executarFilaExclusoes(docs, (d) => pb.collection('documentos_colaborador').delete(d.id), {
      concurrency: 3,
      delayMs: 150,
    })
    await executarFilaExclusoes(
      movs,
      (m) => pb.collection('colaborador_movimentacoes').delete(m.id),
      { concurrency: 3, delayMs: 150 },
    )
    await executarFilaExclusoes(folgas, (f) => pb.collection('folgas_movimentos').delete(f.id), {
      concurrency: 3,
      delayMs: 150,
    })
    for (const fp of ferias) {
      const eventos = await pb
        .collection('ferias_eventos')
        .getFullList({ filter: `periodo_id = '${fp.id}'` })
        .catch(() => [])
      await executarFilaExclusoes(eventos, (ev) => pb.collection('ferias_eventos').delete(ev.id), {
        concurrency: 3,
        delayMs: 150,
      })
      await pb
        .collection('ferias_periodos')
        .delete(fp.id)
        .catch(() => {})
    }
    await executarFilaExclusoes(
      contratos,
      (c) => pb.collection('contratos_trabalho').delete(c.id),
      { concurrency: 3, delayMs: 150 },
    )

    // 2. Hard delete do registro principal de colaboradores (SEM registrar na coleção de auditoria)
    await pb.collection('colaboradores').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao executar hard delete de colaborador:', err)
    throw err
  }
}

/**
 * REQUISITO (2): DEDUPLICAÇÃO DE REGISTROS GÊMEOS NO BANCO
 * Localiza colaboradores com o mesmo CPF normalizado (apenas dígitos), mantendo apenas o mais recente
 * (por data de criação `created`) e reatribuindo contratos/folgas/férias para o registro mantido,
 * apagando o registro duplicado mais antigo sem auditoria.
 */
export async function deduplicarColaboradoresBanco(): Promise<{
  deduplicados: number
  detalhes: string[]
}> {
  try {
    const todos = await pb.collection('colaboradores').getFullList<Colaborador>({
      sort: '-created', // mais recentes primeiro
    })

    const agrupadosPorCpf = new Map<string, Colaborador[]>()
    for (const colab of todos) {
      const cpfDigitos = (colab.cpf || '').replace(/\D/g, '')
      if (cpfDigitos.length === 11) {
        const list = agrupadosPorCpf.get(cpfDigitos) || []
        list.push(colab)
        agrupadosPorCpf.set(cpfDigitos, list)
      }
    }

    let deduplicados = 0
    const detalhes: string[] = []

    for (const [cpf, lista] of agrupadosPorCpf.entries()) {
      if (lista.length > 1) {
        // O primeiro é o mais recente devido à ordenação `-created`
        const [maisRecente, ...duplicadosAntigos] = lista

        for (const antigo of duplicadosAntigos) {
          // Reatribuir dependências para o mais recente
          const [contratos, folgas, ferias, movs, docs] = await Promise.all([
            pb
              .collection('contratos_trabalho')
              .getFullList({ filter: `colaborador_id = '${antigo.id}'` })
              .catch(() => []),
            pb
              .collection('folgas_movimentos')
              .getFullList({ filter: `colaborador_id = '${antigo.id}'` })
              .catch(() => []),
            pb
              .collection('ferias_periodos')
              .getFullList({ filter: `colaborador_id = '${antigo.id}'` })
              .catch(() => []),
            pb
              .collection('colaborador_movimentacoes')
              .getFullList({ filter: `colaborador_id = '${antigo.id}'` })
              .catch(() => []),
            pb
              .collection('documentos_colaborador')
              .getFullList({ filter: `colaborador_id = '${antigo.id}'` })
              .catch(() => []),
          ])

          for (const c of contratos) {
            await pb
              .collection('contratos_trabalho')
              .update(c.id, { colaborador_id: maisRecente.id })
              .catch(() => {})
          }
          for (const f of folgas) {
            await pb
              .collection('folgas_movimentos')
              .update(f.id, { colaborador_id: maisRecente.id })
              .catch(() => {})
          }
          for (const fp of ferias) {
            await pb
              .collection('ferias_periodos')
              .update(fp.id, { colaborador_id: maisRecente.id })
              .catch(() => {})
          }
          for (const m of movs) {
            await pb
              .collection('colaborador_movimentacoes')
              .update(m.id, { colaborador_id: maisRecente.id })
              .catch(() => {})
          }
          for (const d of docs) {
            await pb
              .collection('documentos_colaborador')
              .update(d.id, { colaborador_id: maisRecente.id })
              .catch(() => {})
          }

          // Excluir o registro gêmeo antigo
          await pb.collection('colaboradores').delete(antigo.id)
          deduplicados++
          detalhes.push(
            `Colaborador ${antigo.nome_completo} (CPF ${cpf}, id antigo ${antigo.id}) unificado no id ${maisRecente.id}`,
          )
        }
      }
    }

    return { deduplicados, detalhes }
  } catch (err) {
    console.error('Erro na deduplicação de colaboradores:', err)
    return { deduplicados: 0, detalhes: [] }
  }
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
  // Prevenção de duplicidade: não criar se já houver período com mesmo colaborador_id + inicio_aquisitivo
  if (data.colaborador_id && data.inicio_aquisitivo) {
    const dataIni = data.inicio_aquisitivo.substring(0, 10)
    try {
      const existentes = await pb.collection('ferias_periodos').getList<FeriasPeriodo>(1, 1, {
        filter: `colaborador_id = '${data.colaborador_id}' && inicio_aquisitivo ~ '${dataIni}'`,
      })
      if (existentes.items.length > 0) {
        console.warn(
          `[PREVENÇÃO] Período aquisitivo já existe para colaborador ${data.colaborador_id} em ${dataIni}. Retornando registro existente.`,
        )
        return existentes.items[0]
      }
    } catch (errCheck) {
      console.warn('Aviso ao checar duplicidade de período aquisitivo:', errCheck)
    }
  }
  return pb.collection('ferias_periodos').create<FeriasPeriodo>(data)
}

export async function updateFeriasPeriodo(
  id: string,
  data: Partial<FeriasPeriodo>,
): Promise<FeriasPeriodo> {
  return pb.collection('ferias_periodos').update<FeriasPeriodo>(id, data)
}

export async function deleteFeriasPeriodo(id: string): Promise<boolean> {
  return pb.collection('ferias_periodos').delete(id)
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
  eventos: FeriasEvento[] = [],
  diasAlertaLimite = 60,
): SituacaoFeriasPeriodo {
  const diasDireito = periodo.dias_direito || 30
  const p1 = Number(periodo.periodo1_dias) || 0
  const p2 = Number(periodo.periodo2_dias) || 0
  const p3 = Number(periodo.periodo3_dias) || 0
  const ab = Number(periodo.abono_pecuniario_dias) || 0
  const totalUtilizado = p1 + p2 + p3 + ab

  // Último período com dias agendados (P1/P2/P3): define se o gozo já terminou
  let ultimoFimAgendado: string | null = null
  if (p1 > 0 && periodo.periodo1_fim) ultimoFimAgendado = periodo.periodo1_fim
  if (p2 > 0 && periodo.periodo2_fim) ultimoFimAgendado = periodo.periodo2_fim
  if (p3 > 0 && periodo.periodo3_fim) ultimoFimAgendado = periodo.periodo3_fim

  const hojeComparacao = new Date()
  hojeComparacao.setHours(0, 0, 0, 0)

  // Somatório fecha o direito, mas o gozo agendado ainda é futuro: é Programado,
  // não Usufruído — só consideramos Usufruído quando o último agendado já terminou
  // (ou quando o consumo vem só de eventos realizados, sem datas futuras).
  if (totalUtilizado >= diasDireito) {
    const abonoCobre = ab > 0 && ab >= diasDireito - (p1 + p2 + p3) && p1 + p2 + p3 === 0
    if (abonoCobre) {
      // Direito consumido somente via abono/venda de dias: realizado por natureza
      return 'Usufruído'
    }
    if (ultimoFimAgendado) {
      const fim = new Date(ultimoFimAgendado)
      fim.setHours(0, 0, 0, 0)
      if (fim >= hojeComparacao) {
        return 'Programado'
      }
    }
    return 'Usufruído'
  }

  if (p1 > 0 || p2 > 0 || p3 > 0) {
    return 'Programado'
  }

  // Retrocompatibilidade caso haja apenas em eventos antigos
  const totalDiasEventos = eventos
    .filter((e) => e.periodo_id === periodo.id && (e.dias_realizados || 0) > 0)
    .reduce((acc, curr) => acc + (curr.dias_realizados || 0) + (curr.venda_abono_dias || 0), 0)

  if (totalDiasEventos >= diasDireito) {
    return 'Usufruído'
  }

  const temProgramadoEvento = eventos.some(
    (e) =>
      e.periodo_id === periodo.id &&
      e.inicio_planejado &&
      (!e.inicio_realizado || !e.dias_realizados),
  )
  if (temProgramadoEvento) {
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
    expand: 'tipo_documento_id',
  })
}

export async function uploadDocumento(
  colaboradorId: string,
  file: File,
  descricao?: string,
  tipo?: string,
  tipoDocumentoId?: string,
): Promise<DocumentoColaborador> {
  // Se o tipo textual não foi fornecido ou veio genérico, tentar resolver pelo tipoDocumentoId
  let tipoResolvido = tipo?.trim() || ''
  if ((!tipoResolvido || tipoResolvido === 'Outro') && tipoDocumentoId) {
    try {
      const tipoDocObj = await pb
        .collection('rh_tipos_documentos')
        .getOne<TipoDocumentoRH>(tipoDocumentoId)
      if (tipoDocObj?.nome) {
        tipoResolvido = tipoDocObj.nome
      }
    } catch {
      /* intentionally ignored */
    }
  }
  if (!tipoResolvido) {
    tipoResolvido = 'Outro'
  }

  const formData = new FormData()
  formData.append('colaborador_id', colaboradorId)
  formData.append('arquivo', file)
  if (descricao) formData.append('descricao', descricao)
  formData.append('tipo', tipoResolvido)
  if (tipoDocumentoId) formData.append('tipo_documento_id', tipoDocumentoId)

  const res = await pb.collection('documentos_colaborador').create<DocumentoColaborador>(formData)
  await registrarAuditoriaRH('CRIAR', 'documentos_colaborador', res.id, {
    novo: {
      id: res.id,
      colaborador_id: colaboradorId,
      arquivo: res.arquivo,
      descricao,
      tipo: tipoResolvido,
      tipo_documento_id: tipoDocumentoId,
    },
  })
  return res
}

export async function updateDocumentoColaborador(
  id: string,
  dados: {
    tipo_documento_id?: string
    tipo?: string
    descricao?: string
  },
  novoArquivo?: File | null,
): Promise<DocumentoColaborador> {
  const ant = await pb
    .collection('documentos_colaborador')
    .getOne<DocumentoColaborador>(id)
    .catch(() => null)

  let res: DocumentoColaborador
  if (novoArquivo) {
    const formData = new FormData()
    if (dados.tipo_documento_id !== undefined) {
      formData.append('tipo_documento_id', dados.tipo_documento_id)
    }
    if (dados.tipo !== undefined) {
      formData.append('tipo', dados.tipo)
    }
    if (dados.descricao !== undefined) {
      formData.append('descricao', dados.descricao)
    }
    formData.append('arquivo', novoArquivo)

    res = await pb.collection('documentos_colaborador').update<DocumentoColaborador>(id, formData)
    await registrarAuditoriaRH('EDITAR', 'documentos_colaborador', id, {
      acao: 'substituir_arquivo',
      arquivo_anterior: ant?.arquivo || '',
      arquivo_novo: novoArquivo.name,
      campos_alterados: {
        descricao: { anterior: ant?.descricao, novo: dados.descricao },
        tipo_documento_id: { anterior: ant?.tipo_documento_id, novo: dados.tipo_documento_id },
      },
    })
  } else {
    res = await pb.collection('documentos_colaborador').update<DocumentoColaborador>(id, dados)
    await registrarAuditoriaRH('EDITAR', 'documentos_colaborador', id, {
      anterior: ant,
      novo: res,
    })
  }

  return res
}

export async function deleteDocumento(id: string): Promise<boolean> {
  const ant = await pb
    .collection('documentos_colaborador')
    .getOne<DocumentoColaborador>(id)
    .catch(() => null)
  const ok = await pb.collection('documentos_colaborador').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'documentos_colaborador', id, { anterior: ant })
  return ok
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
  incluirExcluidas = false,
): Promise<ColaboradorMovimentacao[]> {
  const parts: string[] = [`colaborador_id = '${colaboradorId}'`]

  if (!incluirExcluidas) {
    parts.push(`(excluido_em = '' || excluido_em = null)`)
  }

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

  await registrarAuditoriaRH('CRIAR', 'colaborador_movimentacoes', movimentacao.id, {
    novo: movimentacao,
  })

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
        break

      case 'Retorno de afastamento':
        updates.situacao = 'Ativo'
        break

      default:
        break
    }

    if (Object.keys(updates).length > 0) {
      await updateColaborador(colaboradorId, updates)
    }

    // Prevenção permanente: quando registrar 'Transferência de Loja Atuante',
    // alinhar automaticamente folhas em status 'Em preenchimento' à nova loja atuante
    if (data.tipo === 'Transferência de Loja Atuante' && data.loja_atuante_nova_id) {
      try {
        const { alinharFolhasEmPreenchimentoColaborador } = await import('@/services/ponto')
        await alinharFolhasEmPreenchimentoColaborador({
          colaboradorId,
          novaLojaId: data.loja_atuante_nova_id,
          motivoAcao: 'Transferência de Loja Atuante (movimentação funcional)',
          usuarioId: data.responsavel_id,
        })
      } catch (errAlin) {
        console.warn('Erro ao alinhar folhas em preenchimento na transferência de loja:', errAlin)
      }
    }
  }

  return movimentacao
}

/**
 * REQUISITO 14: Permitir editar movimentação funcional existente com auditoria detalhada
 * (usuário, data/hora, campos alterados, valor anterior, valor novo).
 */
export async function updateColaboradorMovimentacao(
  id: string,
  data: Partial<ColaboradorMovimentacao>,
): Promise<ColaboradorMovimentacao> {
  const ant = await pb
    .collection('colaborador_movimentacoes')
    .getOne<ColaboradorMovimentacao>(id)
    .catch(() => null)
  const res = await pb
    .collection('colaborador_movimentacoes')
    .update<ColaboradorMovimentacao>(id, data)

  // Identifica campos modificados
  const camposAlterados: Record<string, { anterior: any; novo: any }> = {}
  if (ant) {
    for (const [k, v] of Object.entries(data)) {
      if ((ant as any)[k] !== v) {
        camposAlterados[k] = { anterior: (ant as any)[k], novo: v }
      }
    }
  }

  await registrarAuditoriaRH('EDITAR', 'colaborador_movimentacoes', id, {
    campos_alterados: camposAlterados,
    anterior: ant,
    novo: res,
  })

  return res
}

export interface ExcluirMovimentacaoOptions {
  justificativa: string
  responsavelId?: string
  softDelete?: boolean
}

export interface ReversaoCadastroResultado {
  revertido: boolean
  camposRevertidos: string[]
  valoresRestaurados: Partial<Colaborador>
}

/**
 * Exclusão lógica no padrão usado em deleteContrato:
 * Registro mantido no banco para auditoria; grava registrarAuditoriaRH('EXCLUIR', 'colaborador_movimentacoes', movId, { justificativa, anterior: mov, responsavel: user?.id }).
 * Reversão do cadastro-mestre: se a movimentação excluída era a mais recente refletida no colaborador
 * (cargo_id, loja_atuante_id, loja_registro_id, jornada), localiza nas movimentações restantes (ordenadas decrescentes)
 * o estado anterior correspondente e atualiza o registro em colaboradores via updateColaborador.
 */
export async function deleteColaboradorMovimentacao(
  id: string,
  options?: ExcluirMovimentacaoOptions,
): Promise<{ ok: boolean; reversao: ReversaoCadastroResultado }> {
  const ant = await pb
    .collection('colaborador_movimentacoes')
    .getOne<ColaboradorMovimentacao>(id, {
      expand:
        'cargo_anterior_id,cargo_novo_id,loja_atuante_anterior_id,loja_atuante_nova_id,loja_registro_anterior_id,loja_registro_nova_id',
    })
    .catch(() => null)

  const softDelete = options?.softDelete !== false

  if (softDelete) {
    try {
      await pb.collection('colaborador_movimentacoes').update(id, {
        excluido_em: new Date().toISOString(),
      })
    } catch (e) {
      console.warn('Soft delete de movimentação falhou, tentando delete físico:', e)
      await pb.collection('colaborador_movimentacoes').delete(id)
    }
  } else {
    await pb.collection('colaborador_movimentacoes').delete(id)
  }

  await registrarAuditoriaRH('EXCLUIR', 'colaborador_movimentacoes', id, {
    justificativa: options?.justificativa || '',
    anterior: ant,
    responsavel: options?.responsavelId || pb.authStore.record?.id || pb.authStore.model?.id,
    tipo: softDelete ? 'soft_delete' : 'fisica',
  })

  const reversao: ReversaoCadastroResultado = {
    revertido: false,
    camposRevertidos: [],
    valoresRestaurados: {},
  }

  if (ant?.colaborador_id) {
    try {
      const colabAtual = await getColaboradorById(ant.colaborador_id)

      // Buscar movimentações ativas restantes ordenadas decrescentes por vigência/created
      const restantes = await pb
        .collection('colaborador_movimentacoes')
        .getFullList<ColaboradorMovimentacao>({
          filter: `colaborador_id = '${ant.colaborador_id}' && id != '${id}' && (excluido_em = '' || excluido_em = null)`,
          sort: '-data_vigencia,-created',
          expand:
            'cargo_anterior_id,cargo_novo_id,loja_atuante_anterior_id,loja_atuante_nova_id,loja_registro_anterior_id,loja_registro_nova_id',
        })

      const updatesColab: Partial<Colaborador> = {}

      // 1. Cargo: se a movimentação excluída alterou cargo_novo_id e era o cargo atual do colaborador
      if (ant.cargo_novo_id && colabAtual.cargo_id === ant.cargo_novo_id) {
        // Encontra o cargo mais recente nas movimentações restantes ou usa o anterior desta
        let cargoRestaurarId = ant.cargo_anterior_id
        let cargoRestaurarNome = ant.expand?.cargo_anterior_id?.nome

        const movCargoRecente = restantes.find((m) => !!m.cargo_novo_id)
        if (movCargoRecente) {
          cargoRestaurarId = movCargoRecente.cargo_novo_id
          cargoRestaurarNome = movCargoRecente.expand?.cargo_novo_id?.nome
        }

        if (cargoRestaurarId && cargoRestaurarId !== colabAtual.cargo_id) {
          updatesColab.cargo_id = cargoRestaurarId
          reversao.camposRevertidos.push(
            `Cargo revertido para ${cargoRestaurarNome || 'cargo anterior'}`,
          )
          reversao.valoresRestaurados.cargo_id = cargoRestaurarId
        }
      }

      // 2. Loja Atuante: se a movimentação excluída definiu loja_atuante_nova_id e era a atual
      if (ant.loja_atuante_nova_id && colabAtual.loja_atuante_id === ant.loja_atuante_nova_id) {
        let lojaAtuanteRestaurarId = ant.loja_atuante_anterior_id
        let lojaAtuanteRestaurarNome = ant.expand?.loja_atuante_anterior_id?.nome

        const movLojaAtuRecente = restantes.find((m) => !!m.loja_atuante_nova_id)
        if (movLojaAtuRecente) {
          lojaAtuanteRestaurarId = movLojaAtuRecente.loja_atuante_nova_id
          lojaAtuanteRestaurarNome = movLojaAtuRecente.expand?.loja_atuante_nova_id?.nome
        }

        if (lojaAtuanteRestaurarId && lojaAtuanteRestaurarId !== colabAtual.loja_atuante_id) {
          updatesColab.loja_atuante_id = lojaAtuanteRestaurarId
          reversao.camposRevertidos.push(
            `Loja Atuante revertida para ${lojaAtuanteRestaurarNome || 'loja anterior'}`,
          )
          reversao.valoresRestaurados.loja_atuante_id = lojaAtuanteRestaurarId
        }
      }

      // 3. Loja Registro: se a movimentação excluída alterou loja_registro_nova_id e era a atual
      if (ant.loja_registro_nova_id && colabAtual.loja_registro_id === ant.loja_registro_nova_id) {
        let lojaRegistroRestaurarId = ant.loja_registro_anterior_id
        let lojaRegistroRestaurarNome = ant.expand?.loja_registro_anterior_id?.nome

        const movLojaRegRecente = restantes.find((m) => !!m.loja_registro_nova_id)
        if (movLojaRegRecente) {
          lojaRegistroRestaurarId = movLojaRegRecente.loja_registro_nova_id
          lojaRegistroRestaurarNome = movLojaRegRecente.expand?.loja_registro_nova_id?.nome
        }

        if (lojaRegistroRestaurarId && lojaRegistroRestaurarId !== colabAtual.loja_registro_id) {
          updatesColab.loja_registro_id = lojaRegistroRestaurarId
          reversao.camposRevertidos.push(
            `Loja de Registro revertida para ${lojaRegistroRestaurarNome || 'loja de registro anterior'}`,
          )
          reversao.valoresRestaurados.loja_registro_id = lojaRegistroRestaurarId
        }
      }

      // 4. Jornada: se a movimentação excluída alterou jornada_nova
      if (ant.jornada_nova) {
        let jornadaRestaurar = ant.jornada_anterior
        const movJornadaRecente = restantes.find((m) => !!m.jornada_nova)
        if (movJornadaRecente) {
          jornadaRestaurar = movJornadaRecente.jornada_nova
        }
        if (jornadaRestaurar) {
          reversao.camposRevertidos.push(`Jornada revertida para ${jornadaRestaurar}`)
        }
      }

      if (Object.keys(updatesColab).length > 0) {
        await updateColaborador(ant.colaborador_id, updatesColab)
        reversao.revertido = true
      }
    } catch (revErr) {
      console.warn('Erro ao verificar reversão de cadastro do colaborador:', revErr)
    }
  }

  return { ok: true, reversao }
}

// ==========================================
// REQUISITO 7: TIPOS DE DOCUMENTO (rh_tipos_documentos)
// ==========================================

export async function listTiposDocumentos(apenasAtivos = false): Promise<TipoDocumentoRH[]> {
  const filter = apenasAtivos ? 'ativo = true' : undefined
  return pb.collection('rh_tipos_documentos').getFullList<TipoDocumentoRH>({
    filter,
    sort: 'nome',
  })
}

export async function createTipoDocumento(
  data: Partial<TipoDocumentoRH>,
): Promise<TipoDocumentoRH> {
  const res = await pb.collection('rh_tipos_documentos').create<TipoDocumentoRH>({
    nome: data.nome,
    descricao: data.descricao || '',
    ativo: data.ativo ?? true,
  })
  await registrarAuditoriaRH('CRIAR', 'rh_tipos_documentos', res.id, { novo: res })
  return res
}

export async function updateTipoDocumento(
  id: string,
  data: Partial<TipoDocumentoRH>,
): Promise<TipoDocumentoRH> {
  const ant = await pb
    .collection('rh_tipos_documentos')
    .getOne<TipoDocumentoRH>(id)
    .catch(() => null)
  const res = await pb.collection('rh_tipos_documentos').update<TipoDocumentoRH>(id, data)
  await registrarAuditoriaRH('EDITAR', 'rh_tipos_documentos', id, { anterior: ant, novo: res })
  return res
}

export async function verificarUsoTipoDocumento(nomeTipo: string): Promise<number> {
  if (!nomeTipo) return 0
  const docs = await pb.collection('documentos_colaborador').getList(1, 1, {
    filter: `tipo = '${nomeTipo.replace(/'/g, "\\'")}'`,
  })
  return docs.totalItems
}

/**
 * Exclusão física se não houver vínculos em documentos_colaborador.
 * Caso haja vínculo, bloqueia e inativa logicamente para preservar a integridade.
 */
export async function deleteTipoDocumento(
  id: string,
): Promise<{ tipo: 'fisica' | 'inativado'; count: number }> {
  const item = await pb.collection('rh_tipos_documentos').getOne<TipoDocumentoRH>(id)
  const uso = await verificarUsoTipoDocumento(item.nome)
  if (uso > 0) {
    await pb.collection('rh_tipos_documentos').update(id, { ativo: false })
    await registrarAuditoriaRH('EDITAR', 'rh_tipos_documentos', id, {
      motivo: 'Inativação automática por existência de vínculos',
      vinculos: uso,
    })
    return { tipo: 'inativado', count: uso }
  }
  await pb.collection('rh_tipos_documentos').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_tipos_documentos', id, { anterior: item })
  return { tipo: 'fisica', count: 0 }
}

// ==========================================
// REQUISITO 6: MODELOS E DOCUMENTOS DE RH (rh_modelos_documentos)
// ==========================================

export async function listModelosDocumentos(filtro?: {
  categoria?: string
  tipoDocumentoId?: string
}): Promise<ModeloDocumentoRH[]> {
  const parts: string[] = []
  if (filtro?.categoria && filtro.categoria !== 'all') {
    parts.push(`categoria = '${filtro.categoria.replace(/'/g, "\\'")}'`)
  }
  if (filtro?.tipoDocumentoId && filtro.tipoDocumentoId !== 'all') {
    parts.push(`tipo_documento_id = '${filtro.tipoDocumentoId.replace(/'/g, "\\'")}'`)
  }
  return pb.collection('rh_modelos_documentos').getFullList<ModeloDocumentoRH>({
    filter: parts.length > 0 ? parts.join(' && ') : undefined,
    sort: 'nome',
    expand: 'usuario_id,tipo_documento_id',
  })
}

export async function getModeloDocumentoById(id: string): Promise<ModeloDocumentoRH> {
  return pb.collection('rh_modelos_documentos').getOne<ModeloDocumentoRH>(id, {
    expand: 'usuario_id,tipo_documento_id',
  })
}

export async function createModeloDocumento(
  data: Partial<ModeloDocumentoRH>,
  file?: File | null,
): Promise<ModeloDocumentoRH> {
  let res: ModeloDocumentoRH
  const nomeGarantido = (data.nome && data.nome.trim()) || 'Modelo de Documento RH'
  const usuarioId =
    data.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || undefined

  if (file) {
    const formData = new FormData()
    formData.append('nome', nomeGarantido)
    if (data.categoria) formData.append('categoria', data.categoria)
    if (data.tipo_documento_id && data.tipo_documento_id.trim()) {
      formData.append('tipo_documento_id', data.tipo_documento_id.trim())
    }
    if (data.descricao !== undefined && data.descricao !== null) {
      formData.append('descricao', data.descricao)
    }
    if (data.conteudo_modelo !== undefined && data.conteudo_modelo !== null) {
      formData.append('conteudo_modelo', data.conteudo_modelo)
    }
    if (data.versao) formData.append('versao', data.versao)
    formData.append('ativo', String(data.ativo ?? true))
    if (usuarioId && usuarioId.trim()) {
      formData.append('usuario_id', usuarioId.trim())
    }
    formData.append('arquivo', file)
    res = await pb.collection('rh_modelos_documentos').create<ModeloDocumentoRH>(formData)
  } else {
    // Atenção: nunca enviar o campo 'arquivo' quando não houver anexo
    const payloadJson: Record<string, any> = {
      nome: nomeGarantido,
      categoria: data.categoria || '',
      descricao: data.descricao || '',
      conteudo_modelo: data.conteudo_modelo || '',
      versao: data.versao || '1.0',
      ativo: data.ativo ?? true,
    }
    if (data.tipo_documento_id && data.tipo_documento_id.trim()) {
      payloadJson.tipo_documento_id = data.tipo_documento_id.trim()
    }
    if (usuarioId && usuarioId.trim()) {
      payloadJson.usuario_id = usuarioId.trim()
    }
    res = await pb.collection('rh_modelos_documentos').create<ModeloDocumentoRH>(payloadJson)
  }
  await registrarAuditoriaRH('CRIAR', 'rh_modelos_documentos', res.id, { novo: res })
  return res
}

export async function updateModeloDocumento(
  id: string,
  data: Partial<ModeloDocumentoRH>,
): Promise<ModeloDocumentoRH> {
  const ant = await pb
    .collection('rh_modelos_documentos')
    .getOne<ModeloDocumentoRH>(id)
    .catch(() => null)

  // Higieniza payload para nunca enviar 'arquivo' indevidamente nem campos de sistema ou expand
  const cleanData: Record<string, any> = {}
  if (data.nome !== undefined) cleanData.nome = data.nome.trim()
  if (data.categoria !== undefined) cleanData.categoria = data.categoria
  if (data.tipo_documento_id !== undefined) {
    cleanData.tipo_documento_id = data.tipo_documento_id?.trim()
      ? data.tipo_documento_id.trim()
      : ''
  }
  if (data.descricao !== undefined) cleanData.descricao = data.descricao
  if (data.conteudo_modelo !== undefined) cleanData.conteudo_modelo = data.conteudo_modelo
  if (data.versao !== undefined) cleanData.versao = data.versao
  if (data.ativo !== undefined) cleanData.ativo = data.ativo
  if (data.usuario_id !== undefined && data.usuario_id && data.usuario_id.trim()) {
    cleanData.usuario_id = data.usuario_id.trim()
  }

  const res = await pb.collection('rh_modelos_documentos').update<ModeloDocumentoRH>(id, cleanData)
  await registrarAuditoriaRH('EDITAR', 'rh_modelos_documentos', id, { anterior: ant, novo: res })
  return res
}

export async function substituirArquivoModelo(id: string, file: File): Promise<ModeloDocumentoRH> {
  const formData = new FormData()
  formData.append('arquivo', file)
  const res = await pb.collection('rh_modelos_documentos').update<ModeloDocumentoRH>(id, formData)
  await registrarAuditoriaRH('EDITAR', 'rh_modelos_documentos', id, {
    acao: 'substituir_arquivo',
    arquivo_nome: file.name,
  })
  return res
}

export async function deleteModeloDocumento(id: string): Promise<boolean> {
  const ant = await pb
    .collection('rh_modelos_documentos')
    .getOne<ModeloDocumentoRH>(id)
    .catch(() => null)
  const ok = await pb.collection('rh_modelos_documentos').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_modelos_documentos', id, { anterior: ant })
  return ok
}

/**
 * Preenche placeholders reais de um modelo de documento com base no colaborador, loja e empresa atuais.
 */
export function verificarCamposObrigatoriosModelo(
  texto: string,
  dados: {
    colaborador: Colaborador
    lojaAtuante?: Loja | null
    lojaRegistro?: Loja | null
    empresa?: Empresa | null
  },
): string[] {
  if (!texto) return []
  const { colaborador, lojaAtuante, lojaRegistro, empresa } = dados
  const faltantes: string[] = []

  const checar = (tag: string, valor: any, rotulo: string) => {
    if (
      texto.includes(tag) &&
      (!valor || String(valor).trim() === '' || String(valor).trim() === '-')
    ) {
      faltantes.push(rotulo)
    }
  }

  checar('{{colaborador.nome}}', colaborador.nome_completo, 'Nome do Colaborador')
  checar('{{colaborador.nacionalidade}}', colaborador.nacionalidade, 'Nacionalidade do Colaborador')
  checar('{{colaborador.estado_civil}}', colaborador.estado_civil, 'Estado Civil do Colaborador')
  checar(
    '{{colaborador.profissao}}',
    colaborador.profissao || colaborador.expand?.cargo_id?.nome,
    'Profissão do Colaborador',
  )
  checar('{{colaborador.cpf}}', colaborador.cpf, 'CPF')
  checar('{{colaborador.rg}}', colaborador.rg, 'RG / Cédula de Identidade')
  checar('{{colaborador.ctps}}', colaborador.ctps || colaborador.ctps_numero, 'CTPS')
  checar('{{colaborador.ctps_numero}}', colaborador.ctps_numero || colaborador.ctps, 'CTPS Nº')
  checar('{{colaborador.ctps_serie}}', colaborador.ctps_serie, 'CTPS Série')
  checar('{{colaborador.endereco}}', colaborador.endereco, 'Endereço (Logradouro)')
  checar('{{colaborador.endereco_numero}}', colaborador.endereco_numero, 'Número do Endereço')
  checar('{{colaborador.bairro}}', colaborador.bairro, 'Bairro')
  checar('{{colaborador.cidade}}', colaborador.cidade, 'Cidade / Município do Colaborador')
  checar('{{colaborador.cep}}', colaborador.cep, 'CEP')
  checar('{{colaborador.cargo}}', colaborador.expand?.cargo_id?.nome, 'Cargo')
  checar('{{colaborador.data_admissao}}', colaborador.data_admissao, 'Data de Admissão')
  checar('{{colaborador.data_nascimento}}', colaborador.data_nascimento, 'Data de Nascimento')
  checar(
    '{{empresa.razao_social}}',
    empresa?.razao_social || empresa?.nome_fantasia,
    'Razão Social da Empregadora',
  )
  checar('{{empresa.nome}}', empresa?.nome_fantasia || empresa?.razao_social, 'Nome da Empresa')
  checar('{{loja.nome}}', lojaAtuante?.nome || lojaRegistro?.nome, 'Nome da Loja')
  checar('{{loja.atuante}}', lojaAtuante?.codigo || lojaAtuante?.nome, 'Loja Atuante')
  checar('{{loja.registro}}', lojaRegistro?.codigo || lojaRegistro?.nome, 'Loja Registro')
  checar('{{empresa.cnpj}}', empresa?.cnpj, 'CNPJ da Empresa')

  return Array.from(new Set(faltantes))
}

/**
 * Preenche placeholders reais de um modelo de documento com base no colaborador, loja e empresa atuais.
 */
export function preencherPlaceholdersModelo(
  texto: string,
  dados: {
    colaborador: Colaborador
    lojaAtuante?: Loja | null
    lojaRegistro?: Loja | null
    empresa?: Empresa | null
  },
): string {
  if (!texto) return ''
  const { colaborador, lojaAtuante, lojaRegistro, empresa } = dados

  const formatarData = (d?: string | null) => {
    if (!d) return '-'
    const s = d.split('T')[0].split(' ')[0]
    const p = s.split('-')
    if (p.length === 3) return `${p[2]}/${p[1]}/${p[0]}`
    return d
  }

  const profissaoColab = colaborador.profissao || colaborador.expand?.cargo_id?.nome || '-'

  const ctpsNum = colaborador.ctps_numero || colaborador.ctps || '-'
  const ctpsSer = colaborador.ctps_serie || '-'

  const mapa: Record<string, string> = {
    '{{colaborador.nome}}': colaborador.nome_completo || '-',
    '{{colaborador.nacionalidade}}': colaborador.nacionalidade || 'Brasileira',
    '{{colaborador.estado_civil}}': colaborador.estado_civil || '-',
    '{{colaborador.profissao}}': profissaoColab,
    '{{colaborador.cpf}}': colaborador.cpf || '-',
    '{{colaborador.rg}}': colaborador.rg || '-',
    '{{colaborador.ctps}}': ctpsNum,
    '{{colaborador.ctps_numero}}': ctpsNum,
    '{{colaborador.ctps_serie}}': ctpsSer,
    '{{colaborador.nascimento}}': formatarData(colaborador.data_nascimento),
    '{{colaborador.data_nascimento}}': formatarData(colaborador.data_nascimento),
    '{{colaborador.endereco}}': colaborador.endereco || '-',
    '{{colaborador.endereco_numero}}': colaborador.endereco_numero || 'S/N',
    '{{colaborador.complemento}}': colaborador.complemento || '',
    '{{colaborador.bairro}}': colaborador.bairro || '-',
    '{{colaborador.cidade}}': colaborador.cidade || '-',
    '{{colaborador.cep}}': colaborador.cep || '-',
    '{{colaborador.pis}}': colaborador.pis || '-',
    '{{colaborador.cargo}}': colaborador.expand?.cargo_id?.nome || '-',
    '{{colaborador.data_admissao}}': formatarData(colaborador.data_admissao),
    '{{colaborador.data_rescisao}}': formatarData(colaborador.data_rescisao),
    '{{empresa.razao_social}}': empresa?.razao_social || empresa?.nome_fantasia || '-',
    '{{empresa.nome_fantasia}}': empresa?.nome_fantasia || empresa?.razao_social || '-',
    '{{empresa.nome}}': empresa?.nome_fantasia || empresa?.razao_social || '-',
    '{{empresa.cnpj}}': empresa?.cnpj || '-',
    '{{loja.nome}}': lojaAtuante?.nome || lojaRegistro?.nome || '-',
    '{{loja.atuante}}': lojaAtuante ? `${lojaAtuante.codigo} - ${lojaAtuante.nome}` : '-',
    '{{loja.registro}}': lojaRegistro ? `${lojaRegistro.codigo} - ${lojaRegistro.nome}` : '-',
    '{{loja.cidade}}': lojaAtuante?.cidade || lojaRegistro?.cidade || 'Taubaté',
    '{{data_atual}}': new Date().toLocaleDateString('pt-BR'),
    '{{data.extenso}}': (() => {
      const hoje = new Date()
      return hoje.toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    })(),
    '{{data.dia}}': String(new Date().getDate()),
    '{{data.mes}}': new Date().toLocaleDateString('pt-BR', { month: 'long' }).toLowerCase(),
    '{{data.ano}}': String(new Date().getFullYear()),
  }

  let resultado = texto
  for (const [tag, valor] of Object.entries(mapa)) {
    // substitui todas as ocorrências
    resultado = resultado.split(tag).join(valor)
  }
  return resultado
}

// ==========================================
// PRÉ-CADASTRO E ADMISSÃO PÚBLICA
// ==========================================

export interface PreCadastroPayload {
  token?: string
  nome_completo: string
  cpf: string
  rg?: string
  ctps_numero?: string
  ctps_serie?: string
  pis?: string
  data_nascimento?: string
  nacionalidade?: string
  estado_civil?: string
  nome_mae?: string
  possui_filhos?: boolean
  qtd_filhos?: number
  celular?: string
  email?: string
  contato_emergencia?: string
  telefone_emergencia?: string
  endereco?: string
  endereco_numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  cep?: string
  cargo_id?: string
  cargo_pretendido_nome?: string
  loja_id: string
}

/**
 * Cria ou busca token de admissão configurado para a loja.
 * Fallback para o id da loja se token_admissao não existir no schema ou estiver vazio.
 */
export async function getLojaTokenAdmissao(lojaId: string): Promise<string> {
  try {
    const loja = await pb.collection('lojas').getOne<Loja>(lojaId)
    if (loja.token_admissao && loja.token_admissao.trim()) {
      return loja.token_admissao.trim()
    }
    // Se não tiver token_admissao, checa configuracoes_loja
    try {
      const config = await pb
        .collection('configuracoes_loja')
        .getFirstListItem<{ valor: string }>(`loja_id = '${lojaId}' && chave = 'token_admissao'`)
      if (config.valor?.trim()) return config.valor.trim()
    } catch {
      /* intentionally ignored */
    }

    const codLimpo = (loja.codigo || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const token = codLimpo ? `${codLimpo}-${loja.id.substring(0, 4)}` : loja.id
    return token
  } catch (e) {
    return lojaId
  }
}

/**
 * Busca a loja pelo token de admissão público.
 */
export async function getLojaPorTokenAdmissao(token: string): Promise<Loja | null> {
  const tokenLimpo = token.trim()
  if (!tokenLimpo) return null

  // 1. Tentar endpoint público do backend (pb_hooks /backend/v1/admissao/catalogo),
  // que resolve o token mesmo sem autenticação do usuário.
  // Resolve com URL absoluta (${baseUrl}/backend/v1/...) para funcionar no preview (*.goskip.app).
  try {
    const baseUrl = (pb.baseUrl || '').replace(/\/+$/, '')
    const url = `${baseUrl}/backend/v1/admissao/catalogo?token=${encodeURIComponent(tokenLimpo)}`
    let res: { lojaSelecionada?: Loja | null; lojas?: Loja[] } | null = null

    try {
      const fetchResp = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
      if (fetchResp.ok) {
        res = await fetchResp.json()
      }
    } catch (_) {
      // Fallback para pb.send com URL absoluta
      res = await pb
        .send<{
          lojaSelecionada?: Loja | null
          lojas?: Loja[]
        }>(url, { method: 'GET' })
        .catch(() => null)
    }

    if (res?.lojaSelecionada) {
      return res.lojaSelecionada
    }
    if (res?.lojas && Array.isArray(res.lojas)) {
      const encontrada = res.lojas.find((l) => {
        const codLimpo = (l.codigo || '').toLowerCase().replace(/[^a-z0-9]/g, '')
        const tokenGerado = codLimpo ? `${codLimpo}-${l.id.substring(0, 4)}` : l.id
        return tokenGerado.toLowerCase() === tokenLimpo.toLowerCase() || l.id === tokenLimpo
      })
      if (encontrada) return encontrada
    }
  } catch (_) {
    /* fallback para consultas diretas caso o endpoint falhe */
  }

  // 2. Tentar por token_admissao no schema lojas se usuário tiver permissão
  try {
    const loja = await pb
      .collection('lojas')
      .getFirstListItem<Loja>(`token_admissao = '${tokenLimpo}'`)
    if (loja) return loja
  } catch {
    /* intentionally ignored */
  }

  // 3. Tentar por id direto
  try {
    const loja = await pb.collection('lojas').getOne<Loja>(tokenLimpo)
    if (loja) return loja
  } catch {
    /* intentionally ignored */
  }

  // 4. Tentar por configuracoes_loja
  try {
    const config = await pb
      .collection('configuracoes_loja')
      .getFirstListItem<{ loja_id: string }>(`chave = 'token_admissao' && valor = '${tokenLimpo}'`)
    if (config?.loja_id) {
      return await pb.collection('lojas').getOne<Loja>(config.loja_id)
    }
  } catch {
    /* intentionally ignored */
  }

  // 5. Fallback: comparar pelo código normalizado
  try {
    const todas = await pb.collection('lojas').getFullList<Loja>()
    const encontrada = todas.find((l) => {
      const codLimpo = (l.codigo || '').toLowerCase().replace(/[^a-z0-9]/g, '')
      const tokenGerado = codLimpo ? `${codLimpo}-${l.id.substring(0, 4)}` : l.id
      return tokenGerado.toLowerCase() === tokenLimpo.toLowerCase() || l.id === tokenLimpo
    })
    return encontrada || null
  } catch (_) {
    return null
  }
}

/**
 * Salva ou atualiza o token de admissão de uma loja (no configuracoes_loja e se possível em lojas).
 */
export async function setLojaTokenAdmissao(lojaId: string, novoToken: string): Promise<string> {
  const token = novoToken
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '')
  if (!token) throw new Error('Token inválido. Use apenas letras, números e traços.')

  // Atualizar configuracoes_loja
  try {
    const config = await pb
      .collection('configuracoes_loja')
      .getFirstListItem<{ id: string }>(`loja_id = '${lojaId}' && chave = 'token_admissao'`)
    await pb.collection('configuracoes_loja').update(config.id, { valor: token })
  } catch (_) {
    await pb.collection('configuracoes_loja').create({
      loja_id: lojaId,
      chave: 'token_admissao',
      valor: token,
      descricao: 'Token único da loja para link de pré-cadastro/admissão',
    })
  }

  // Tentar atualizar lojas.token_admissao se o campo existir
  try {
    await pb.collection('lojas').update(lojaId, { token_admissao: token })
  } catch {
    /* intentionally ignored */
  }

  return token
}

/**
 * Envia o formulário de admissão (PÚBLICO).
 * 1. Compara CPF normalizado (só dígitos) contra a base existente. Se existir, lança erro avisando duplicidade.
 * 2. Limpa telefone e CEP.
 * 3. Cria o colaborador com situação 'Pré-cadastro pendente de aprovação'.
 * 4. Dispara notificação no sistema para o perfil de RH.
 */
export async function submeterPreCadastro(payload: PreCadastroPayload): Promise<Colaborador> {
  const { limparCpf, formatarCpf, limparTelefone, limparCep, capitalizarNome, capitalizarCargo } =
    await import('@/lib/capitalizacao')

  const cpfDigitos = limparCpf(payload.cpf)
  if (!cpfDigitos || cpfDigitos.length !== 11) {
    throw new Error('CPF inválido. Informe um CPF completo e válido com 11 dígitos.')
  }

  if (!payload.loja_id) {
    throw new Error('Loja pretendida é obrigatória. Selecione a unidade onde deseja trabalhar.')
  }

  // 1. Checagem preventiva de CPF na base inteira (somente para CPF completo com 11 dígitos)
  const todosColabs = await pb.collection('colaboradores').getFullList<Colaborador>({
    fields: 'id,nome_completo,cpf,situacao',
    sort: '-created',
  })
  const colabExistente = todosColabs.find((c) => {
    const cDigitos = limparCpf(c.cpf)
    return cDigitos.length === 11 && cDigitos === cpfDigitos
  })

  const ehPendente =
    colabExistente && colabExistente.situacao === 'Pré-cadastro pendente de aprovação'

  if (colabExistente && !ehPendente) {
    throw new Error(
      `O CPF informado já possui cadastro no sistema (${colabExistente.nome_completo} — Situação: ${colabExistente.situacao}). Por favor, entre em contato diretamente com o setor de RH.`,
    )
  }

  // 2. Resolver cargo
  let cargoIdFinal = payload.cargo_id
  if (!cargoIdFinal && payload.cargo_pretendido_nome?.trim()) {
    const cargoNomeCapitalizado = capitalizarCargo(payload.cargo_pretendido_nome.trim())
    const cargoObj = await getOrCreateCargo(cargoNomeCapitalizado)
    cargoIdFinal = cargoObj.id
  }

  // 3. Montar dados limpos e capitalizados
  const nomeCompletoFormatado = capitalizarNome(payload.nome_completo.trim())
  const nomeMaeFormatado = payload.nome_mae ? capitalizarNome(payload.nome_mae.trim()) : ''
  const enderecoFormatado = payload.endereco ? capitalizarNome(payload.endereco.trim()) : ''
  const bairroFormatado = payload.bairro ? capitalizarNome(payload.bairro.trim()) : ''
  const cidadeFormatada = payload.cidade ? capitalizarNome(payload.cidade.trim()) : ''

  const novoColaboradorData: Record<string, any> = {
    nome_completo: nomeCompletoFormatado,
    situacao: 'Pré-cadastro pendente de aprovação',
    cargo_id: cargoIdFinal || null,
    loja_atuante_id: payload.loja_id,
    loja_registro_id: payload.loja_id,
    data_admissao: null,
    data_nascimento: payload.data_nascimento ? payload.data_nascimento.substring(0, 10) : null,
    cpf: formatarCpf(cpfDigitos),
    rg: payload.rg?.trim() || '',
    ctps_numero: payload.ctps_numero?.trim() || '',
    ctps_serie: payload.ctps_serie?.trim() || '',
    pis: payload.pis?.trim() || '',
    nacionalidade: payload.nacionalidade?.trim() || 'Brasileira',
    estado_civil: payload.estado_civil?.trim() || 'Solteiro(a)',
    nome_mae: nomeMaeFormatado,
    possui_filhos: Boolean(payload.possui_filhos),
    qtd_filhos: Number(payload.qtd_filhos) || 0,
    celular: limparTelefone(payload.celular),
    email: payload.email?.trim().toLowerCase() || '',
    contato_emergencia: payload.contato_emergencia?.trim() || '',
    telefone_emergencia: limparTelefone(payload.telefone_emergencia),
    endereco: enderecoFormatado,
    endereco_numero: payload.endereco_numero?.trim() || '',
    complemento: payload.complemento?.trim() || '',
    bairro: bairroFormatado,
    cidade: cidadeFormatada,
    cep: limparCep(payload.cep),
  }

  // 3.1. Se houver endpoint backend dedicado (pb_hooks /backend/v1/admissao/submeter), tentar submeter por ele
  // garantindo resolução segura da loja via token no backend e criação de vínculo em usuarios_lojas.
  // Resolve com URL absoluta (${baseUrl}/backend/v1/...) para funcionar no preview (*.goskip.app).
  try {
    const baseUrl = (pb.baseUrl || '').replace(/\/+$/, '')
    const urlSubmeter = `${baseUrl}/backend/v1/admissao/submeter`
    const bodyEnvio = {
      token: payload.token || undefined,
      ...novoColaboradorData,
    }

    let res: any = null
    try {
      const resp = await fetch(urlSubmeter, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(bodyEnvio),
      })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok) {
        const msg = data?.error || data?.message || `Erro ${resp.status} no servidor de admissão.`
        throw new Error(msg)
      }
      res = data
    } catch (errFetch: any) {
      if (errFetch?.message && !errFetch.message.includes('fetch')) {
        throw errFetch
      }
      // Tentar pb.send com URL absoluta
      res = await pb.send(urlSubmeter, {
        method: 'POST',
        body: bodyEnvio,
      })
    }

    if (res && (res.colaborador || res.id)) {
      return (res.colaborador || res) as Colaborador
    }
  } catch (errBackend: any) {
    // Se o backend retornou mensagem de erro de validação (ex: CPF já cadastrado, loja não encontrada), propaga o erro
    if (errBackend?.message && !errBackend.message.includes('fetch')) {
      throw errBackend
    }
    if (
      errBackend?.status &&
      errBackend.status !== 404 &&
      (errBackend.data?.message || errBackend.data?.error)
    ) {
      throw new Error(errBackend.data.error || errBackend.data.message)
    }
    console.warn(
      'Endpoint /backend/v1/admissao/submeter indisponível, usando fallback de gravação direta:',
      errBackend,
    )
  }

  let registroResultado: Colaborador

  if (ehPendente && colabExistente) {
    // Atualizar o pré-cadastro existente em vez de duplicar
    const colabAnt = await pb
      .collection('colaboradores')
      .getOne<Colaborador>(colabExistente.id)
      .catch(() => null)

    const atualizado = await pb
      .collection('colaboradores')
      .update<Colaborador>(colabExistente.id, novoColaboradorData)

    registroResultado = atualizado

    await registrarAuditoriaRH(
      'EDITAR',
      'colaboradores',
      colabExistente.id,
      {
        motivo:
          'Reenvio do formulário público de admissão (mesmo CPF pendente - dados atualizados)',
        anterior: colabAnt,
        novo: atualizado,
      },
      'Admissão Pública (Candidato)',
    )
  } else {
    // Criar novo pré-cadastro
    registroResultado = await pb
      .collection('colaboradores')
      .create<Colaborador>(novoColaboradorData)

    await registrarAuditoriaRH(
      'CRIAR',
      'colaboradores',
      registroResultado.id,
      {
        motivo: 'Envio inicial do formulário público de admissão',
        novo: registroResultado,
      },
      'Admissão Pública (Candidato)',
    )
  }

  // Se gravado diretamente e tivermos loja_id, garantir vinculo preventivo em usuarios_lojas se aplicável
  if (registroResultado?.id && payload.loja_id) {
    try {
      // Verificar se vínculo já existe
      const vinculoExistente = await pb
        .collection('usuarios_lojas')
        .getFirstListItem(`usuario = '${registroResultado.id}'`)
        .catch(() => null)

      if (vinculoExistente) {
        await pb.collection('usuarios_lojas').update(vinculoExistente.id, {
          loja_id: payload.loja_id,
          ativo: true,
        })
      } else {
        await pb.collection('usuarios_lojas').create({
          usuario: registroResultado.id,
          loja_id: payload.loja_id,
          perfil: 'Colaborador',
          loja_principal: true,
          ativo: true,
        })
      }
    } catch {
      /* intentionally ignored - caso a regra de tabela não permita ao usuário anônimo gravar direto */
    }
  }

  // 4. Criar notificação para o RH
  try {
    const tituloNotif = ehPendente
      ? 'Pré-cadastro de Colaborador Atualizado'
      : 'Novo Pré-cadastro de Colaborador'
    const descNotif = ehPendente
      ? `${nomeCompletoFormatado} reenviou seus dados de admissão com novas informações.`
      : `${nomeCompletoFormatado} completou o formulário de admissão para a loja.`

    await pb.collection('notificacoes').create({
      titulo: tituloNotif,
      descricao: descNotif,
      perfil_alvo: 'RH',
      lida: false,
      link: '/rh/colaboradores?aba=pendentes',
    })
  } catch (errNotif) {
    console.warn('Aviso: Não foi possível registrar a notificação automática:', errNotif)
  }

  return registroResultado
}

/**
 * Aprova um pré-cadastro de colaborador:
 * Muda a situação para 'Ativo', define data de admissão e cria contrato inicial.
 */
export async function aprovarPreCadastro(
  colaboradorId: string,
  dadosAprovacao: {
    data_admissao: string
    loja_atuante_id?: string
    loja_registro_id?: string
    cargo_id?: string
    cargo_confianca?: boolean
    contrato_experiencia?: boolean
    primeira_prorrogacao?: string
    segunda_prorrogacao?: string
    observacoes?: string
  },
): Promise<Colaborador> {
  const colab = await pb.collection('colaboradores').getOne<Colaborador>(colaboradorId)
  if (!colab) throw new Error('Colaborador não encontrado.')

  const updates: Partial<Colaborador> = {
    situacao: 'Ativo',
    data_admissao: dadosAprovacao.data_admissao,
  }
  if (dadosAprovacao.loja_atuante_id) updates.loja_atuante_id = dadosAprovacao.loja_atuante_id
  if (dadosAprovacao.loja_registro_id) updates.loja_registro_id = dadosAprovacao.loja_registro_id
  if (dadosAprovacao.cargo_id) updates.cargo_id = dadosAprovacao.cargo_id
  if (dadosAprovacao.cargo_confianca !== undefined)
    updates.cargo_confianca = dadosAprovacao.cargo_confianca

  const atualizado = await updateColaborador(colaboradorId, updates)

  // Criar contrato inicial de admissão
  await createContrato({
    colaborador_id: colaboradorId,
    data_inicio: dadosAprovacao.data_admissao,
    contrato_experiencia: dadosAprovacao.contrato_experiencia ?? true,
    primeira_prorrogacao: dadosAprovacao.primeira_prorrogacao || undefined,
    segunda_prorrogacao: dadosAprovacao.segunda_prorrogacao || undefined,
    situacao: 'Ativo',
    observacoes: dadosAprovacao.observacoes || 'Contrato inicial aprovado via pré-cadastro',
  })

  // Registrar movimentação funcional de admissão
  await createColaboradorMovimentacao(
    {
      colaborador_id: colaboradorId,
      tipo: 'Admissão',
      data_vigencia: dadosAprovacao.data_admissao,
      motivo: 'Admissão aprovada pelo RH após pré-cadastro',
      observacoes: 'Colaborador efetivado no sistema a partir do pré-cadastro.',
      responsavel_id: pb.authStore.record?.id,
      cargo_novo_id: atualizado.cargo_id,
      loja_atuante_nova_id: atualizado.loja_atuante_id,
      loja_registro_nova_id: atualizado.loja_registro_id,
    },
    false,
  )

  await registrarAuditoriaRH('APROVAR_PRE_CADASTRO', 'colaboradores', colaboradorId, {
    novo: atualizado,
  })

  return atualizado
}

/**
 * Rejeita um pré-cadastro de colaborador:
 * Muda a situação para 'Inativo' (ou remove o registro) registrando o motivo da rejeição.
 */
export async function rejeitarPreCadastro(colaboradorId: string, motivo: string): Promise<void> {
  if (!motivo?.trim()) {
    throw new Error('Informe o motivo da rejeição do pré-cadastro.')
  }

  const ant = await pb
    .collection('colaboradores')
    .getOne<Colaborador>(colaboradorId)
    .catch(() => null)
  await updateColaborador(colaboradorId, {
    situacao: 'Inativo',
  })

  await registrarAuditoriaRH('REJEITAR_PRE_CADASTRO', 'colaboradores', colaboradorId, {
    anterior: ant,
    motivo: motivo.trim(),
  })
}

// ==========================================
// NOTIFICAÇÕES DO SISTEMA
// ==========================================

export async function listNotificacoesSistema(apenasNaoLidas = false): Promise<any[]> {
  const parts: string[] = []
  if (apenasNaoLidas) {
    parts.push('lida = false')
  }
  return pb.collection('notificacoes').getFullList({
    sort: '-created',
    filter: parts.length > 0 ? parts.join(' && ') : undefined,
  })
}

/**
 * Lista as notificações mais recentes com perPage limitado (para o sino do Layout).
 * O painel mostra poucos itens e o polling roda em background: buscar tudo (getFullList
 * paginando 1000 em 1000) disputava banda com telas pesadas como /despesas.
 */
export async function listNotificacoesSistemaLimite(
  apenasNaoLidas = false,
  perPage = 20,
): Promise<any[]> {
  const parts: string[] = []
  if (apenasNaoLidas) {
    parts.push('lida = false')
  }
  return pb
    .collection('notificacoes')
    .getList(1, perPage, {
      sort: '-created',
      filter: parts.length > 0 ? parts.join(' && ') : undefined,
    })
    .then((r) => r.items)
}

export async function marcarNotificacaoComoLida(id: string): Promise<void> {
  await pb.collection('notificacoes').update(id, { lida: true })
}

export async function marcarTodasNotificacoesComoLidas(): Promise<void> {
  const naoLidas = await pb.collection('notificacoes').getFullList({ filter: 'lida = false' })
  for (const n of naoLidas) {
    await pb
      .collection('notificacoes')
      .update(n.id, { lida: true })
      .catch(() => null)
  }
}
