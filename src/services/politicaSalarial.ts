import pb from '@/lib/pocketbase/client'
import {
  BeneficioTipo,
  Sindicato,
  PoliticaLojaPerfil,
  PoliticaBeneficioPadrao,
  PerfilPoliticaChave,
  MetaSequencialConfig,
  TipoValorBonus,
} from '@/types'
import { registrarAuditoriaRH } from '@/services/rh'

// ==========================================
// CONSTANTES E METADADOS
// ==========================================

export const PERFIS_POLITICA: {
  chave: PerfilPoliticaChave
  nome: string
  categoria: 'loja' | 'lideranca' | 'area'
}[] = [
  { chave: 'funcionario', nome: 'Funcionário / Atendente / Vendedor', categoria: 'loja' },
  { chave: 'gerente', nome: 'Gerente de Loja', categoria: 'lideranca' },
  { chave: 'confeiteira', nome: 'Confeiteira / Cozinha', categoria: 'loja' },
  { chave: 'supervisor_1', nome: 'Supervisor 1', categoria: 'lideranca' },
  { chave: 'supervisor_2', nome: 'Supervisor 2', categoria: 'lideranca' },
  { chave: 'area_financeiro', nome: 'Área: Financeiro', categoria: 'area' },
  { chave: 'area_comercial', nome: 'Área: Comercial', categoria: 'area' },
  { chave: 'area_marketing', nome: 'Área: Marketing', categoria: 'area' },
  { chave: 'area_logistica_manutencao', nome: 'Área: Logística e Manutenção', categoria: 'area' },
  { chave: 'area_compras_ti', nome: 'Área: Compras e TI', categoria: 'area' },
  { chave: 'area_aux_escritorio', nome: 'Área: Auxiliar de Escritório', categoria: 'area' },
]

export const TIPOS_CALCULO_BENEFICIO = [
  {
    valor: 'fixo_mensal',
    rotulo: 'Valor fixo mensal',
    descricao:
      'Valor monetário invariável pago por mês (ex: Cesta básica R$ 150,00, ajuda de custo fixa).',
  },
  {
    valor: 'percentual_faturamento',
    rotulo: '% do faturamento (Metas 1/2/3, PE, Premium)',
    descricao:
      '% sobre faturamento (Meta 1, 2, 3, PE = 95% da Meta 1, Premium = Meta 3 por 3 meses consecutivos).',
  },
  {
    valor: 'por_dia_trabalhado',
    rotulo: 'Por dia trabalhado',
    descricao:
      'Multiplicado pelos dias efetivamente trabalhados na escala (ex: VR diário R$ 25,00/dia, VT).',
  },
  {
    valor: 'por_loja_gerenciada',
    rotulo: 'Por loja gerenciada / faturamento agregado',
    descricao:
      'Para supervisores e lideranças com rateio ou percentual acumulado sobre lojas coordenadas.',
  },
] as const

export const TIPOS_INCIDENCIA = [
  {
    valor: 'por_dentro',
    rotulo: 'Por dentro do holerite',
    descricao: 'Entra na folha de pagamento oficial, sujeito a encargos de INSS, FGTS e IRRF.',
  },
  {
    valor: 'por_fora',
    rotulo: 'Por fora do holerite',
    descricao:
      'Pago como verba indenizatória, benefício ou premiação, sem incidência de INSS/FGTS.',
  },
] as const

// Regra de negócio: Bônus PE das lojas 04, 09 e 10 é fixo R$ 100,00
export const LOJAS_BONUS_PE_FIXO = ['Loja 04', 'Loja 09', 'Loja 10']
export const VALOR_BONUS_PE_FIXO = 100.0

// Lojas vinculadas ao sindicato SINHORES (Pingo Doce: L6 / Loja 06 e L11 / Loja 11)
export const LOJAS_SINHORES_OBRIGATORIAS = ['06', '6', '11', 'L06', 'L6', 'L11']

/**
 * Identifica se a loja pertence ao sindicato SINHORES (L06 / L11 - Pingo Doce)
 */
export function isLojaSinhores(codigoLoja?: string, nomeLoja?: string): boolean {
  if (!codigoLoja && !nomeLoja) return false
  const cod = (codigoLoja || '').toUpperCase().trim()
  const nome = (nomeLoja || '').toLowerCase()

  // Match por código exato ou sufixo
  if (
    cod === 'L06' ||
    cod === 'L6' ||
    cod === '06' ||
    cod === 'LOJA 06' ||
    cod === 'LOJA 6' ||
    cod.endsWith('06') ||
    cod.endsWith(' 06') ||
    cod === 'L11' ||
    cod === '11' ||
    cod === 'LOJA 11' ||
    cod.endsWith('11') ||
    cod.endsWith(' 11')
  ) {
    return true
  }

  // Match por nome (Pingo Doce)
  if (nome.includes('pingo doce')) {
    return true
  }

  return false
}

/**
 * Metas sequenciais padrão (exemplo fornecido pelo usuário: L4 tem PE, M1, M2, M3 e Meta Premium)
 */
export const METAS_SEQUENCIAIS_PADRAO: MetaSequencialConfig[] = [
  {
    numero: 1,
    nome: 'PE (Ponto de Equilíbrio)',
    tipo: 'valor_fixo',
    valor: 100,
    regra: 'PE atingido na competência',
  },
  { numero: 2, nome: 'Meta 1 (M1)', tipo: 'percentual', valor: 1.0, regra: '100% da Meta 1' },
  { numero: 3, nome: 'Meta 2 (M2)', tipo: 'percentual', valor: 1.5, regra: 'Superação Meta 2' },
  { numero: 4, nome: 'Meta 3 (M3)', tipo: 'percentual', valor: 2.0, regra: 'Superação Meta 3' },
  {
    numero: 5,
    nome: 'Meta Premium',
    tipo: 'valor_fixo',
    valor: 300,
    regra: 'Superação contínua / Meta Premium',
  },
  { numero: 6, nome: 'Meta 6', tipo: 'percentual', valor: 2.5, regra: 'Superação adicional 6' },
  {
    numero: 7,
    nome: 'Meta 7',
    tipo: 'percentual',
    valor: 3.0,
    regra: 'Superação extraordinária 7',
  },
]

// ==========================================
// 1. CATÁLOGO DE BENEFÍCIOS / REMUNERAÇÃO
// ==========================================

export async function listBeneficiosTipos(apenasAtivos = false): Promise<BeneficioTipo[]> {
  try {
    return await pb.collection('rh_beneficios_tipos').getFullList<BeneficioTipo>({
      sort: 'codigo',
      filter: apenasAtivos ? 'ativo = true' : undefined,
    })
  } catch (err) {
    console.warn('Erro ao listar rh_beneficios_tipos:', err)
    return []
  }
}

export async function createBeneficioTipo(
  data: Omit<BeneficioTipo, 'id' | 'created' | 'updated'>,
): Promise<BeneficioTipo> {
  const payload = {
    ...data,
    codigo: data.codigo.trim().toUpperCase(),
    nome: data.nome.trim(),
    ativo: data.ativo ?? true,
  }
  const res = await pb.collection('rh_beneficios_tipos').create<BeneficioTipo>(payload)
  await registrarAuditoriaRH('CRIAR', 'rh_beneficios_tipos', res.id, { novo: res })
  return res
}

export async function updateBeneficioTipo(
  id: string,
  data: Partial<BeneficioTipo>,
): Promise<BeneficioTipo> {
  const ant = await pb
    .collection('rh_beneficios_tipos')
    .getOne<BeneficioTipo>(id)
    .catch(() => null)
  const payload = { ...data }
  if (payload.codigo) payload.codigo = payload.codigo.trim().toUpperCase()
  if (payload.nome) payload.nome = payload.nome.trim()
  const res = await pb.collection('rh_beneficios_tipos').update<BeneficioTipo>(id, payload)
  await registrarAuditoriaRH('EDITAR', 'rh_beneficios_tipos', id, { anterior: ant, novo: res })
  return res
}

export async function deleteBeneficioTipo(id: string): Promise<void> {
  const ant = await pb
    .collection('rh_beneficios_tipos')
    .getOne<BeneficioTipo>(id)
    .catch(() => null)
  await pb.collection('rh_beneficios_tipos').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_beneficios_tipos', id, { anterior: ant })
}

// ==========================================
// 2. CADASTRO DE SINDICATOS E CLÁUSULAS
// ==========================================

export async function listSindicatos(apenasAtivos = false): Promise<Sindicato[]> {
  try {
    return await pb.collection('rh_sindicatos').getFullList<Sindicato>({
      sort: 'nome',
      filter: apenasAtivos ? 'ativo = true' : undefined,
    })
  } catch (err) {
    console.warn('Erro ao listar rh_sindicatos:', err)
    return []
  }
}

export async function createSindicato(
  data: Omit<Sindicato, 'id' | 'created' | 'updated'>,
): Promise<Sindicato> {
  const payload = {
    ...data,
    nome: data.nome.trim(),
    ativo: data.ativo ?? true,
  }
  const res = await pb.collection('rh_sindicatos').create<Sindicato>(payload)
  await registrarAuditoriaRH('CRIAR', 'rh_sindicatos', res.id, { novo: res })
  return res
}

export async function updateSindicato(id: string, data: Partial<Sindicato>): Promise<Sindicato> {
  const ant = await pb
    .collection('rh_sindicatos')
    .getOne<Sindicato>(id)
    .catch(() => null)
  const payload = { ...data }
  if (payload.nome) payload.nome = payload.nome.trim()
  const res = await pb.collection('rh_sindicatos').update<Sindicato>(id, payload)
  await registrarAuditoriaRH('EDITAR', 'rh_sindicatos', id, { anterior: ant, novo: res })
  return res
}

export async function deleteSindicato(id: string): Promise<void> {
  const ant = await pb
    .collection('rh_sindicatos')
    .getOne<Sindicato>(id)
    .catch(() => null)
  await pb.collection('rh_sindicatos').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_sindicatos', id, { anterior: ant })
}

// ==========================================
// 3. PARÂMETROS POR LOJA + PERFIL
// ==========================================

export async function listPoliticasLojaPerfil(lojaId?: string): Promise<PoliticaLojaPerfil[]> {
  try {
    const filter = lojaId ? `loja_id = "${lojaId}"` : undefined
    return await pb.collection('rh_politica_loja_perfil').getFullList<PoliticaLojaPerfil>({
      sort: 'loja_id.codigo,perfil_nome',
      filter,
      expand: 'loja_id,sindicato_id,ultima_alteracao_usuario_id',
    })
  } catch (err) {
    console.warn('Erro ao listar rh_politica_loja_perfil:', err)
    return []
  }
}

export async function getPoliticaLojaPerfil(id: string): Promise<PoliticaLojaPerfil | null> {
  try {
    return await pb.collection('rh_politica_loja_perfil').getOne<PoliticaLojaPerfil>(id, {
      expand: 'loja_id,sindicato_id,ultima_alteracao_usuario_id',
    })
  } catch {
    return null
  }
}

/**
 * Busca a política salarial correspondente para um colaborador pela sua loja atuante e cargo/perfil.
 * Permite herdar parâmetros salariais (piso 6h/8h, adicional de confiança, VT, bônus PE, metas).
 */
export async function findPoliticaPorLojaEPerfil(
  lojaId: string,
  perfilChave: PerfilPoliticaChave,
): Promise<PoliticaLojaPerfil | null> {
  if (!lojaId || !perfilChave) return null
  try {
    const list = await pb.collection('rh_politica_loja_perfil').getFullList<PoliticaLojaPerfil>({
      filter: `loja_id = "${lojaId}" && perfil_chave = "${perfilChave}" && ativo = true`,
      expand: 'loja_id,sindicato_id,ultima_alteracao_usuario_id',
      sort: '-created',
    })
    return list[0] || null
  } catch (err) {
    console.warn('Erro ao buscar política loja+perfil:', err)
    return null
  }
}

export async function createPoliticaLojaPerfil(
  data: Omit<PoliticaLojaPerfil, 'id' | 'created' | 'updated'>,
  descricaoAlteracao?: string,
): Promise<PoliticaLojaPerfil> {
  // Ajuste automático caso seja cargo com % de confiança padrão
  const percentualConfianca =
    data.percentual_cargo_confianca !== undefined
      ? data.percentual_cargo_confianca
      : data.perfil_chave === 'gerente'
        ? 40
        : 0

  const authUser = pb.authStore.model
  const agoraIso = new Date().toISOString()
  const resumo = descricaoAlteracao || 'Criação inicial da política'

  const payload = {
    ...data,
    percentual_cargo_confianca: percentualConfianca,
    ativo: data.ativo ?? true,
    ultima_alteracao_data: agoraIso,
    ultima_alteracao_usuario_id: authUser?.id || undefined,
    ultima_alteracao_resumo: resumo,
  }
  const res = await pb.collection('rh_politica_loja_perfil').create<PoliticaLojaPerfil>(payload)
  await registrarAuditoriaRH('CRIAR', 'rh_politica_loja_perfil', res.id, {
    novo: res,
    motivo: resumo,
  })
  return res
}

export async function updatePoliticaLojaPerfil(
  id: string,
  data: Partial<PoliticaLojaPerfil>,
  descricaoAlteracao?: string,
): Promise<PoliticaLojaPerfil> {
  const ant = await pb
    .collection('rh_politica_loja_perfil')
    .getOne<PoliticaLojaPerfil>(id)
    .catch(() => null)

  const authUser = pb.authStore.model
  const agoraIso = new Date().toISOString()
  const resumo = descricaoAlteracao || data.ultima_alteracao_resumo || 'Atualização de parâmetros'

  const payload = {
    ...data,
    ultima_alteracao_data: agoraIso,
    ultima_alteracao_usuario_id: authUser?.id || ant?.ultima_alteracao_usuario_id,
    ultima_alteracao_resumo: resumo,
  }

  const res = await pb.collection('rh_politica_loja_perfil').update<PoliticaLojaPerfil>(id, payload)
  await registrarAuditoriaRH('EDITAR', 'rh_politica_loja_perfil', id, {
    anterior: ant,
    novo: res,
    motivo: resumo,
  })
  return res
}

export async function deletePoliticaLojaPerfil(id: string): Promise<void> {
  const ant = await pb
    .collection('rh_politica_loja_perfil')
    .getOne<PoliticaLojaPerfil>(id)
    .catch(() => null)
  await pb.collection('rh_politica_loja_perfil').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_politica_loja_perfil', id, { anterior: ant })
}

// ==========================================
// 4. BENEFÍCIOS PADRÃO DA POLÍTICA
// ==========================================

export async function listBeneficiosPadraoPorPolitica(
  politicaId: string,
): Promise<PoliticaBeneficioPadrao[]> {
  try {
    return await pb
      .collection('rh_politica_beneficios_padrao')
      .getFullList<PoliticaBeneficioPadrao>({
        sort: 'created,beneficio_tipo_id.codigo',
        filter: `politica_id = "${politicaId}"`,
        expand: 'beneficio_tipo_id',
      })
  } catch (err) {
    console.warn('Erro ao listar rh_politica_beneficios_padrao:', err)
    return []
  }
}

/**
 * Busca histórico de auditoria para um registro da política salarial
 */
export async function listAuditoriaPolitica(registroId: string): Promise<any[]> {
  if (!registroId) return []
  try {
    return await pb.collection('auditoria').getFullList({
      filter: `entidade = "rh_politica_loja_perfil" && registro_id = "${registroId}"`,
      sort: '-created',
      expand: 'usuario_id',
    })
  } catch (err) {
    console.warn('Erro ao listar auditoria da política:', err)
    return []
  }
}

export async function createBeneficioPadrao(
  data: Omit<PoliticaBeneficioPadrao, 'id' | 'created' | 'updated'>,
): Promise<PoliticaBeneficioPadrao> {
  const res = await pb
    .collection('rh_politica_beneficios_padrao')
    .create<PoliticaBeneficioPadrao>(data)
  await registrarAuditoriaRH('CRIAR', 'rh_politica_beneficios_padrao', res.id, { novo: res })
  return res
}

export async function updateBeneficioPadrao(
  id: string,
  data: Partial<PoliticaBeneficioPadrao>,
): Promise<PoliticaBeneficioPadrao> {
  const ant = await pb
    .collection('rh_politica_beneficios_padrao')
    .getOne<PoliticaBeneficioPadrao>(id)
    .catch(() => null)
  const res = await pb
    .collection('rh_politica_beneficios_padrao')
    .update<PoliticaBeneficioPadrao>(id, data)
  await registrarAuditoriaRH('EDITAR', 'rh_politica_beneficios_padrao', id, {
    anterior: ant,
    novo: res,
  })
  return res
}

export async function deleteBeneficioPadrao(id: string): Promise<void> {
  const ant = await pb
    .collection('rh_politica_beneficios_padrao')
    .getOne<PoliticaBeneficioPadrao>(id)
    .catch(() => null)
  await pb.collection('rh_politica_beneficios_padrao').delete(id)
  await registrarAuditoriaRH('EXCLUIR', 'rh_politica_beneficios_padrao', id, { anterior: ant })
}

// ==========================================
// CÁLCULOS AUXILIARES CONFORME POLÍTICA DO GRUPO
// ==========================================

/**
 * Calcula o adicional de cargo de confiança (padrão 40%) sobre o piso salarial.
 * Decisão do usuário: Percentual CALCULADO pelo sistema sobre o piso, não digitado manualmente.
 */
export function calcularAdicionalConfianca(
  piso: number | undefined,
  percentual: number = 40,
): {
  adicional: number
  totalComAdicional: number
} {
  const p = Number(piso) || 0
  const perc = Number(percentual) || 0
  const adicional = Number(((p * perc) / 100).toFixed(2))
  const totalComAdicional = Number((p + adicional).toFixed(2))
  return { adicional, totalComAdicional }
}

/**
 * Identifica se a loja tem a regra especial de Bônus PE fixo de R$ 100,00.
 */
export function isLojaBonusPeFixo(codigoLoja?: string): boolean {
  if (!codigoLoja) return false
  const norm = codigoLoja.trim()
  return LOJAS_BONUS_PE_FIXO.some(
    (l) =>
      norm.toLowerCase().includes(l.toLowerCase()) ||
      norm.endsWith('04') ||
      norm.endsWith('09') ||
      norm.endsWith('10'),
  )
}
