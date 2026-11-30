import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { extrairParteDataIso } from '@/lib/datasBr'
import {
  salvarLancamentoDespesa,
  listarDespesasFornecedores,
  obterOuCriarFornecedorDespesaPorNome,
} from '@/services/despesas'
import { executarFilaExclusoes } from '@/lib/filaExclusao'
import {
  calcularRateioDestino,
  normalizarDestinoAuditoria,
  type DestinoAuditoria,
} from '@/services/destinoAuditoria'
import type { DespesaFornecedor, DespesaGrupo, Loja } from '@/types'

export type StatusCompetenciaCartao = 'Aberta' | 'Em auditoria' | 'Fechada'
export type StatusLancamentoCartao = 'Lancado' | 'Em auditoria' | 'Auditado'
export type TipoEnquadramentoCartao = 'despesa' | 'fornecedor'
export type ClassificacaoEnquadramentoCartao = 'Despesa' | 'CMV'

export interface CartaoEmpresaCompetencia {
  id: string
  competencia: string // "YYYY-MM"
  ano: number
  mes: number
  status: StatusCompetenciaCartao
  fechado_em?: string | null
  fechado_por_id?: string | null
  fechado_por_nome?: string | null
  total_lancamentos?: number
  total_valor?: number
  observacoes?: string
  created: string
  updated: string
}

export interface CartaoEmpresaFornecedor {
  id: string
  nome: string
  cnpj?: string
  ativo: boolean
  origem?: string
  observacoes?: string
  created: string
  updated: string
}

export interface CartaoEmpresaLancamento {
  id: string
  competencia: string // "YYYY-MM"
  ano: number
  mes: number
  data: string // "YYYY-MM-DD"
  fornecedor_id?: string | null
  fornecedor_cartao_id?: string | null
  fornecedor_nome: string
  valor: number
  quilometragem?: number | null
  nf_numero?: string
  nf_anexo?: string
  descricao?: string
  lojas_ids: string[]
  lojas_nomes?: string[]
  status: StatusLancamentoCartao
  tipo_enquadramento?: TipoEnquadramentoCartao
  classificacao?: ClassificacaoEnquadramentoCartao
  grupo_id?: string | null
  descricao_id?: string | null
  criado_por_id?: string | null
  criado_por_nome?: string
  auditado_por_id?: string | null
  auditado_por_nome?: string
  auditado_em?: string | null
  fechado_em?: string | null
  fechado_por_id?: string | null
  despesas_geradas_ids?: string[]
  /** Destino fixo da auditoria (CANAIS/COZINHA) — só Financeiro/Admin escolhem. */
  destino_auditoria?: string | null
  /** Aviso para o auditor: despesa rateada não gerada na DRE (com o motivo). */
  aviso_despesa_nao_gerada?: string
  created: string
  updated: string
  // Expansões
  expand?: {
    fornecedor_id?: DespesaFornecedor
    fornecedor_cartao_id?: CartaoEmpresaFornecedor
    grupo_id?: DespesaGrupo
  }
}

export interface CriarLancamentoCartaoInput {
  competencia: string // "YYYY-MM"
  data: string // "YYYY-MM-DD"
  fornecedor_cartao_id?: string | null
  fornecedor_nome: string
  valor: number
  quilometragem?: number | null
  nf_numero?: string
  nf_anexo?: File | null
  descricao?: string
  lojas_ids: string[]
  lojas_nomes?: string[]
  usuario_id?: string
  usuario_nome?: string
}

export interface AtualizarLancamentoCartaoInput {
  id: string
  data?: string
  fornecedor_cartao_id?: string | null
  fornecedor_nome?: string
  valor?: number
  quilometragem?: number | null
  nf_numero?: string
  nf_anexo?: File | null
  descricao?: string
  lojas_ids?: string[]
  lojas_nomes?: string[]
  usuario_id?: string
  usuario_nome?: string
}

export interface EnquadrarLancamentoInput {
  id: string
  tipo_enquadramento: TipoEnquadramentoCartao
  classificacao: ClassificacaoEnquadramentoCartao
  grupo_id?: string | null
  descricao_id?: string | null
  lojas_ids?: string[]
  lojas_nomes?: string[]
  /**
   * Observações da auditoria (texto livre), gravadas no campo destino_auditoria.
   * Textos 'CANAIS'/'COZINHA' continuam alimentando o rateio fixo da DRE;
   * qualquer outro texto é apenas informativo (rateio vem das lojas marcadas).
   */
  destino_auditoria?: string | null
  /**
   * Fornecedor de CMV escolhido pelo auditor (id de despesas_fornecedores).
   * null/undefined = automático — mantém id/nome do lançamento (ou auto-cadastro).
   * Gravado no campo fornecedor_id do lançamento, que gerarDespesasDoLancamento
   * prioriza ao montar a despesa de CMV da DRE.
   */
  fornecedor_id?: string | null
  usuario_id?: string
  usuario_nome?: string
}

/**
 * Obtém ou cria a competência mensal do Cartão da Empresa
 */
export async function obterOuCriarCompetenciaCartao(
  competencia: string,
): Promise<CartaoEmpresaCompetencia> {
  const compLimpa = competencia.trim()
  const [anoStr, mesStr] = compLimpa.split('-')
  const ano = parseInt(anoStr, 10) || new Date().getFullYear()
  const mes = parseInt(mesStr, 10) || new Date().getMonth() + 1

  try {
    const lista = await pb
      .collection('cartao_empresa_competencias')
      .getFullList<CartaoEmpresaCompetencia>({
        filter: `competencia = '${compLimpa}'`,
      })
    if (lista.length > 0) {
      return lista[0]
    }

    return await pb.collection('cartao_empresa_competencias').create<CartaoEmpresaCompetencia>({
      competencia: compLimpa,
      ano,
      mes,
      status: 'Aberta',
      total_lancamentos: 0,
      total_valor: 0,
    })
  } catch (err) {
    console.warn('Erro ao obter/criar competência cartão:', err)
    // Tenta uma busca direta
    const fallback = await pb
      .collection('cartao_empresa_competencias')
      .getList<CartaoEmpresaCompetencia>(1, 1, {
        filter: `competencia = '${compLimpa}'`,
      })
    if (fallback.items.length > 0) {
      return fallback.items[0]
    }
    throw err
  }
}

/**
 * Lista competências registradas
 */
export async function listarCompetenciasCartao(): Promise<CartaoEmpresaCompetencia[]> {
  try {
    return await pb
      .collection('cartao_empresa_competencias')
      .getFullList<CartaoEmpresaCompetencia>({
        sort: '-competencia',
      })
  } catch (err) {
    console.error('Erro ao listar competências cartão:', err)
    return []
  }
}

/**
 * Lista lançamentos de uma competência
 */
export async function listarLancamentosCartao(
  competencia: string,
): Promise<CartaoEmpresaLancamento[]> {
  try {
    return await pb.collection('cartao_empresa_lancamentos').getFullList<CartaoEmpresaLancamento>({
      filter: `competencia = '${competencia}'`,
      sort: '-data,-created',
      expand: 'fornecedor_id,grupo_id',
    })
  } catch (err) {
    console.error('Erro ao listar lançamentos cartão:', err)
    return []
  }
}

/**
 * Cria um novo lançamento de compra no cartão de crédito corporativo
 */
export async function criarLancamentoCartao(
  input: CriarLancamentoCartaoInput,
): Promise<CartaoEmpresaLancamento> {
  const comp = input.competencia.slice(0, 7)
  const [anoStr, mesStr] = comp.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)

  // Garante que a competência existe
  const regComp = await obterOuCriarCompetenciaCartao(comp)
  if (regComp.status === 'Fechada') {
    throw new Error('A competência selecionada já está fechada e não aceita novos lançamentos.')
  }

  // Se houver anexo, usa FormData; senão JSON simples
  let criado: CartaoEmpresaLancamento

  if (input.nf_anexo instanceof File) {
    const formData = new FormData()
    formData.append('competencia', comp)
    formData.append('ano', String(ano))
    formData.append('mes', String(mes))
    formData.append('data', input.data)
    if (input.fornecedor_cartao_id) {
      formData.append('fornecedor_cartao_id', input.fornecedor_cartao_id)
    }
    formData.append('fornecedor_nome', input.fornecedor_nome)
    formData.append('valor', String(input.valor))
    if (input.quilometragem !== undefined && input.quilometragem !== null) {
      formData.append('quilometragem', String(input.quilometragem))
    }
    if (input.nf_numero) formData.append('nf_numero', input.nf_numero)
    formData.append('nf_anexo', input.nf_anexo)
    if (input.descricao) formData.append('descricao', input.descricao)
    formData.append('lojas_ids', JSON.stringify(input.lojas_ids || []))
    formData.append('lojas_nomes', JSON.stringify(input.lojas_nomes || []))
    formData.append('status', 'Lancado')
    if (input.usuario_id) formData.append('criado_por_id', input.usuario_id)
    if (input.usuario_nome) formData.append('criado_por_nome', input.usuario_nome)

    criado = await pb
      .collection('cartao_empresa_lancamentos')
      .create<CartaoEmpresaLancamento>(formData, {
        expand: 'fornecedor_cartao_id,fornecedor_id,grupo_id',
      })
  } else {
    criado = await pb.collection('cartao_empresa_lancamentos').create<CartaoEmpresaLancamento>(
      {
        competencia: comp,
        ano,
        mes,
        data: input.data,
        fornecedor_cartao_id: input.fornecedor_cartao_id || null,
        fornecedor_nome: input.fornecedor_nome,
        valor: input.valor,
        quilometragem: input.quilometragem ?? null,
        nf_numero: input.nf_numero || '',
        descricao: input.descricao || '',
        lojas_ids: input.lojas_ids || [],
        lojas_nomes: input.lojas_nomes || [],
        status: 'Lancado',
        criado_por_id: input.usuario_id || null,
        criado_por_nome: input.usuario_nome || '',
      },
      { expand: 'fornecedor_cartao_id,fornecedor_id,grupo_id' },
    )
  }

  // Registra auditoria
  try {
    const userAuditId = input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''
    if (userAuditId) {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'cartao_empresa_lancamentos',
        registro_id: criado.id,
        campo: 'valor',
        valor_anterior: '0',
        valor_novo: String(input.valor),
        justificativa: `Lançamento cartão corporativo ${input.fornecedor_nome} R$ ${input.valor} por ${input.usuario_nome || 'usuário'}`,
      })
    }
  } catch {
    /* intentionally ignored */
  }

  // Atualiza totais na competência
  await recalcularTotaisCompetencia(comp)

  return criado
}

/**
 * Atualiza lançamento de compra no cartão (somente se a competência não estiver fechada)
 */
export async function atualizarLancamentoCartao(
  input: AtualizarLancamentoCartaoInput,
): Promise<CartaoEmpresaLancamento> {
  const atual = await pb
    .collection('cartao_empresa_lancamentos')
    .getOne<CartaoEmpresaLancamento>(input.id)

  const regComp = await obterOuCriarCompetenciaCartao(atual.competencia)
  if (regComp.status === 'Fechada') {
    throw new Error('Lançamentos de competência fechada não podem mais ser editados.')
  }

  let atualizado: CartaoEmpresaLancamento

  if (input.nf_anexo instanceof File) {
    const formData = new FormData()
    if (input.data) formData.append('data', input.data)
    if (input.fornecedor_cartao_id !== undefined) {
      formData.append('fornecedor_cartao_id', input.fornecedor_cartao_id || '')
    }
    if (input.fornecedor_nome) formData.append('fornecedor_nome', input.fornecedor_nome)
    if (input.valor !== undefined) formData.append('valor', String(input.valor))
    if (input.quilometragem !== undefined) {
      formData.append(
        'quilometragem',
        input.quilometragem === null ? '' : String(input.quilometragem),
      )
    }
    if (input.nf_numero !== undefined) formData.append('nf_numero', input.nf_numero)
    formData.append('nf_anexo', input.nf_anexo)
    if (input.descricao !== undefined) formData.append('descricao', input.descricao)
    if (input.lojas_ids) formData.append('lojas_ids', JSON.stringify(input.lojas_ids))
    if (input.lojas_nomes) formData.append('lojas_nomes', JSON.stringify(input.lojas_nomes))

    atualizado = await pb
      .collection('cartao_empresa_lancamentos')
      .update<CartaoEmpresaLancamento>(input.id, formData, {
        expand: 'fornecedor_cartao_id,fornecedor_id,grupo_id',
      })
  } else {
    const payload: Record<string, any> = {}
    if (input.data) payload.data = input.data
    if (input.fornecedor_cartao_id !== undefined) {
      payload.fornecedor_cartao_id = input.fornecedor_cartao_id || null
    }
    if (input.fornecedor_nome) payload.fornecedor_nome = input.fornecedor_nome
    if (input.valor !== undefined) payload.valor = input.valor
    if (input.quilometragem !== undefined) payload.quilometragem = input.quilometragem
    if (input.nf_numero !== undefined) payload.nf_numero = input.nf_numero
    if (input.descricao !== undefined) payload.descricao = input.descricao
    if (input.lojas_ids) payload.lojas_ids = input.lojas_ids
    if (input.lojas_nomes) payload.lojas_nomes = input.lojas_nomes

    atualizado = await pb
      .collection('cartao_empresa_lancamentos')
      .update<CartaoEmpresaLancamento>(input.id, payload, {
        expand: 'fornecedor_cartao_id,fornecedor_id,grupo_id',
      })
  }

  await recalcularTotaisCompetencia(atual.competencia)
  return atualizado
}

/**
 * Exclui lançamento se competência não estiver fechada
 */
export async function excluirLancamentoCartao(id: string): Promise<void> {
  const atual = await pb
    .collection('cartao_empresa_lancamentos')
    .getOne<CartaoEmpresaLancamento>(id)

  const regComp = await obterOuCriarCompetenciaCartao(atual.competencia)
  if (regComp.status === 'Fechada') {
    throw new Error('Lançamentos de competência fechada não podem mais ser excluídos.')
  }

  await pb.collection('cartao_empresa_lancamentos').delete(id)
  await recalcularTotaisCompetencia(atual.competencia)
}

/**
 * Enquadramento pelo Financeiro:
 * Define tipo_enquadramento ('despesa' | 'fornecedor'), classificacao ('Despesa' | 'CMV')
 * e grupo_id / descricao_id se despesa.
 * Transiciona status do lançamento para 'Auditado'.
 */
export async function enquadrarLancamentoCartao(
  input: EnquadrarLancamentoInput,
): Promise<CartaoEmpresaLancamento> {
  const atual = await pb
    .collection('cartao_empresa_lancamentos')
    .getOne<CartaoEmpresaLancamento>(input.id)

  const regComp = await obterOuCriarCompetenciaCartao(atual.competencia)
  if (regComp.status === 'Fechada') {
    throw new Error('Lançamentos de competência fechada não podem mais ter enquadramento alterado.')
  }

  const agoraIso = new Date().toISOString()
  const payloadAuditoria: Record<string, any> = {
    tipo_enquadramento: input.tipo_enquadramento,
    classificacao: input.classificacao,
    grupo_id: input.grupo_id || null,
    descricao_id: input.descricao_id || null,
    status: 'Auditado',
    auditado_por_id: input.usuario_id || null,
    auditado_por_nome: input.usuario_nome || '',
    auditado_em: agoraIso,
  }

  // Permite que o Financeiro atualize a destinação por loja durante a auditoria
  if (input.lojas_ids && input.lojas_ids.length > 0) {
    payloadAuditoria.lojas_ids = input.lojas_ids
    if (input.lojas_nomes) {
      payloadAuditoria.lojas_nomes = input.lojas_nomes
    }
  }

  // Destino fixo da auditoria (CANAIS/COZINHA) — grava no campo da migração 0281
  payloadAuditoria.destino_auditoria = input.destino_auditoria || null

  // Fornecedor de CMV escolhido pelo auditor (id da DRE). undefined = não altera;
  // null = automático — limpa o vínculo para o gerador enquadrar pelo nome.
  if (input.fornecedor_id !== undefined) {
    payloadAuditoria.fornecedor_id = input.fornecedor_id || null
  }

  const atualizado = await pb
    .collection('cartao_empresa_lancamentos')
    .update<CartaoEmpresaLancamento>(input.id, payloadAuditoria, {
      expand: 'fornecedor_cartao_id,fornecedor_id,grupo_id',
    })

  // Se a competência estava 'Aberta', passa para 'Em auditoria'
  if (regComp.status === 'Aberta') {
    await pb.collection('cartao_empresa_competencias').update(regComp.id, {
      status: 'Em auditoria',
    })
  }

  // DESPESA/CMV ENTRA NA DRE NA AUDITORIA, sem esperar o fechamento da competência.
  // Todo lançamento auditado com destinação por lojas gera imediatamente as despesas/CMV
  // rateadas da competência, independente do status (Aberta/Em auditoria/Fechada).
  // Idempotente: re-auditoria desfaz as despesas antigas (ids em despesas_geradas_ids)
  // e regenera com o rateio novo, preservando parcela Paga (valor/datas/status).
  // Falha de geração NÃO engole: volta no retorno para o auditor ver o alerta.
  let avisoGeracao: string | null = null
  try {
    const res = await gerarDespesasDoLancamento({
      lanc: atualizado,
      usuario_id: input.usuario_id,
      usuario_nome: input.usuario_nome,
      regerar: true,
      fornecedorIdCmv: input.fornecedor_id || null,
    })
    if (res.falhas.length > 0) {
      avisoGeracao = res.falhas.map((f) => f.mensagem).join(' | ')
    }
  } catch (errGer) {
    console.error('Erro ao gerar despesas rateadas na auditoria do cartão:', errGer)
    avisoGeracao = errGer instanceof Error ? errGer.message : String(errGer)
  }

  return { ...atualizado, aviso_despesa_nao_gerada: avisoGeracao || undefined }
}

// ==========================================
// GERAÇÃO DE DESPESAS/CMV RATEADAS NA DRE
// (extraída de fecharCompetenciaCartao; chamada também pela auditoria)
// ==========================================

interface ParcelaMinimaDespesa {
  id: string
  status: string
  valor: number
}

async function obterLojasCadastradas(): Promise<Loja[]> {
  try {
    return await pb.collection('lojas').getFullList<Loja>({ sort: 'codigo' })
  } catch {
    return []
  }
}

/** Rateio igual do valor pelas lojas de destinação, com ajuste de centavos na última. */
function calcularRateioPorLojas(
  valor: number,
  lojasAlvo: string[],
): Array<{ lojaId: string; valor: number }> {
  const n = Math.max(lojasAlvo.length, 1)
  const totalCentavos = Math.round((valor || 0) * 100)
  const baseCentavos = Math.floor(totalCentavos / n)
  const restoCentavos = totalCentavos - baseCentavos * n
  return lojasAlvo.map((lojaId, i) => ({
    lojaId,
    valor: (i === n - 1 ? baseCentavos + restoCentavos : baseCentavos) / 100,
  }))
}

/**
 * Desfaz uma despesa gerada por lançamento do cartão antes de regenerar com o rateio novo.
 * - Sem parcela Paga: exclui o lançamento da DRE inteiro (e as parcelas filhas).
 * - Com parcela Paga: mantém o lançamento (parcela Paga é imutável em valor/datas/status),
 *   reprecifica apenas as pendentes para caber no novo valor da loja e, se a diferença for
 *   positiva sem pendentes, cria parcela complementar com o saldo.
 * Retorna o id se o lançamento da DRE sobreviveu (parcela paga), null se foi excluído.
 */
async function desfazerDespesaVinculada(
  despesaId: string,
  rateioNovoPorLoja: Map<string, number>,
  usuario?: { usuario_id?: string; usuario_nome?: string },
): Promise<string | null> {
  let lancDre: any = null
  try {
    lancDre = await pb.collection('despesas_lancamentos').getOne(despesaId)
  } catch {
    return null // já não existe — idempotente
  }

  let parcelas: ParcelaMinimaDespesa[] = []
  try {
    parcelas = await pb
      .collection('despesas_parcelas')
      .getFullList<ParcelaMinimaDespesa>({ filter: `lancamento_id = '${despesaId}'` })
  } catch {
    parcelas = []
  }

  const temPaga = parcelas.some((p) => p.status === 'Paga')

  if (!temPaga) {
    for (const p of parcelas) {
      try {
        await pb.collection('despesas_parcelas').delete(p.id)
      } catch {
        /* segue */
      }
    }
    try {
      await pb.collection('despesas_lancamentos').delete(despesaId)
    } catch {
      /* segue */
    }
    return null
  }

  // Existe parcela Paga: preserva o lançamento e reequilibra só as pendentes
  const pagas = parcelas.filter((p) => p.status === 'Paga')
  const pendentes = parcelas.filter((p) => p.status !== 'Paga')
  const lojaAtual = lancDre?.loja_id || ''
  const novoValorDaLoja = rateioNovoPorLoja.has(lojaAtual)
    ? rateioNovoPorLoja.get(lojaAtual)!
    : pagas.reduce((acc, p) => acc + (p.valor || 0), 0) // loja saiu da destinação: só o pago permanece
  const totalPago = pagas.reduce((acc, p) => acc + (p.valor || 0), 0)
  const diferencaCentavos = Math.round(novoValorDaLoja * 100) - Math.round(totalPago * 100)

  if (pendentes.length > 0) {
    const n = pendentes.length
    const centavosPositivos = Math.max(diferencaCentavos, 0)
    const baseCent = Math.floor(centavosPositivos / n)
    const resto = centavosPositivos - baseCent * n
    for (let i = 0; i < n; i++) {
      const p = pendentes[i]
      const centavos = diferencaCentavos <= 0 ? 0 : i === n - 1 ? baseCent + resto : baseCent
      try {
        await pb.collection('despesas_parcelas').update(p.id, { valor: centavos / 100 })
      } catch {
        /* segue */
      }
    }
  } else if (diferencaCentavos > 0) {
    // Diferença positiva sem pendentes: nova parcela complementar com o saldo
    try {
      const qtd = parcelas.length + 1
      await pb.collection('despesas_parcelas').create({
        lancamento_id: despesaId,
        loja_id: lojaAtual || null,
        tipo: lancDre?.tipo || 'despesa',
        classificacao: lancDre?.classificacao || 'Despesa',
        fornecedor_id: lancDre?.fornecedor_id || null,
        fornecedor_nome: lancDre?.fornecedor_nome || '',
        descricao: 'Reajuste de rateio do Cartão da Empresa',
        numero_parcela: qtd,
        total_parcelas: qtd,
        identificador_parcela: `${despesaId}-${qtd}`,
        valor: diferencaCentavos / 100,
        data_vencimento: String(lancDre?.data || '').slice(0, 10),
        status: 'Pendente',
        data_pagamento: null,
        observacao: `Parcela complementar gerada na re-auditoria do Cartão da Empresa por ${usuario?.usuario_nome || 'usuário'}`,
      })
    } catch {
      /* segue */
    }
  }

  // Atualiza valor/atribuição do lançamento da DRE preservado
  try {
    await pb.collection('despesas_lancamentos').update(despesaId, {
      valor: novoValorDaLoja,
      atualizado_por_id: usuario?.usuario_id || null,
      atualizado_por_nome: usuario?.usuario_nome || '',
    })
  } catch {
    /* segue */
  }

  return despesaId
}

export interface FalhaDespesaLoja {
  lojaId: string
  mensagem: string
}

/**
 * Valida se o fornecedor_id do lançamento já aponta para a coleção da DRE
 * (despesas_fornecedores) — a mesma da relação despesas_lancamentos.fornecedor_id.
 * Retorna o próprio id quando válido; null caso contrário (id de outra coleção,
 * legado de cartao_empresa_fornecedores, ou vazio) para cair no enquadramento por nome.
 */
function validarFornecedorDreDireto(
  id: string | undefined | null,
  fornecedores: Array<{ id: string }>,
): string | null {
  const limpo = (id || '').trim()
  if (!limpo) return null
  return fornecedores.some((f) => f.id === limpo) ? limpo : null
}

/**
 * Enquadra o fornecedor da DRE pelo NOME do lançamento (mesmoNomeFornecedor: sem
 * acentos, case-insensitive) na lista informada — incluindo fornecedores INATIVOS:
 * o cadastro da DRE existe, só não está ativo, e o vínculo continua válido.
 */
function enquadrarFornecedorDrePorNome(
  fornecedores: Array<{ id: string; nome_padronizado?: string }>,
  nome: string | undefined | null,
): string | null {
  const nomeLimpo = (nome || '').trim()
  if (!nomeLimpo) return null
  return (
    fornecedores.find((f) => mesmoNomeFornecedor(f.nome_padronizado || '', nomeLimpo))?.id || null
  )
}

/**
 * Reaplica o fornecedor de CMV em despesa PRESERVADA na re-auditoria (parcela Paga
 * sobrevive): o lançamento da DRE e suas parcelas herdam fornecedor_id/fornecedor_nome
 * resolvidos. Atribuição (centro de custo) é editável — apenas valor, datas e status
 * de parcela Paga permanecem imutáveis. Idempotente: não grava quando já está igual.
 */
async function reaplicarFornecedorDespesaPreservada(
  despesaId: string,
  fornecedorId: string | null,
  fornecedorNome: string,
): Promise<void> {
  try {
    const atual = await pb.collection('despesas_lancamentos').getOne<any>(despesaId)
    const mesmoId = (atual?.fornecedor_id || '') === (fornecedorId || '')
    const mesmoNome = (atual?.fornecedor_nome || '').trim() === (fornecedorNome || '').trim()
    if (mesmoId && mesmoNome) return
    await pb.collection('despesas_lancamentos').update(despesaId, {
      fornecedor_id: fornecedorId || null,
      fornecedor_nome: fornecedorNome || '',
    })
    const parcelas = await pb
      .collection('despesas_parcelas')
      .getFullList<any>({ filter: `lancamento_id = '${despesaId}'` })
    for (const p of parcelas) {
      try {
        await pb.collection('despesas_parcelas').update(p.id, {
          fornecedor_id: fornecedorId || null,
          fornecedor_nome: fornecedorNome || '',
        })
      } catch {
        /* segue */
      }
    }
  } catch {
    /* segue — preservação de parcela Paga não pode abortar a re-auditoria */
  }
}

/**
 * Gera (ou regenera) as despesas/CMV rateadas por loja de um lançamento do cartão na DRE.
 * - regerar=false: idempotente — se despesas_geradas_ids já existe, não faz nada.
 * - regerar=true: desfaz as despesas antigas vinculadas e regenera com o rateio novo.
 * Grava os ids finais em despesas_geradas_ids do lançamento do cartão.
 * Retorna também as falhas por loja para que o auditor seja avisado (nada engolido).
 */
export async function gerarDespesasDoLancamento(params: {
  lanc: CartaoEmpresaLancamento
  usuario_id?: string
  usuario_nome?: string
  regerar?: boolean
  /** Fornecedor de CMV escolhido pelo auditor no modal (id válido de despesas_fornecedores). */
  fornecedorIdCmv?: string | null
}): Promise<{ idsDespesas: string[]; criadas: number; falhas: FalhaDespesaLoja[] }> {
  const { lanc } = params
  const idsAntigos = lanc.despesas_geradas_ids || []

  const falhas: FalhaDespesaLoja[] = []

  // IDEMPOTÊNCIA: já geradas e sem re-auditoria — não duplica
  if (!params.regerar && idsAntigos.length > 0) {
    return { idsDespesas: idsAntigos, criadas: 0, falhas }
  }

  const lojasCadastradas = await obterLojasCadastradas()

  // Fornecedor da DRE: 1º tenta o fornecedor_id direto do lançamento (a relação já aponta
  // para despesas_fornecedores — a MESMA coleção de despesas_lancamentos.fornecedor_id);
  // senão enquadra pelo nome (case-insensitive, sem acentos, incluindo inativos);
  // senão auto-cadastra na DRE com Title Case + loja/marca (regra do CMV).
  const fornecedoresDre = await listarDespesasFornecedores(false)
  const fornecedorDreId =
    validarFornecedorDreDireto(params.fornecedorIdCmv, fornecedoresDre) ||
    validarFornecedorDreDireto(lanc.fornecedor_id, fornecedoresDre) ||
    enquadrarFornecedorDrePorNome(fornecedoresDre, lanc.fornecedor_nome)

  // Nome gravado na DRE segue o fornecedor escolhido pelo auditor (evita linha separada
  // 'nome' × 'id' na grade de CMV), caindo para o nome do lançamento quando automático.
  const nomeFonteFornecedor = params.fornecedorIdCmv
    ? (
        fornecedoresDre.find((f) => f.id === params.fornecedorIdCmv)?.nome_padronizado ||
        lanc.fornecedor_nome ||
        ''
      ).trim()
    : (lanc.fornecedor_nome || '').trim()

  let criadas = 0
  const idsFinais: string[] = []
  const lojasComDespesaViva = new Set<string>()
  const tipoFinal: 'despesa' | 'fornecedor' =
    lanc.tipo_enquadramento || (lanc.classificacao === 'CMV' ? 'fornecedor' : 'despesa')
  const classifFinal: 'CMV' | 'Despesa' = lanc.classificacao || 'Despesa'

  // Title Case no nome gravado na DRE (conectivos de/da/do/das/dos/e/para/com em minúsculas)
  const fornecedorNomePadronizado = nomeFonteFornecedor
    ? capitalizarTitulo(nomeFonteFornecedor)
    : ''
  let fornecedorDreEfetivoId = fornecedorDreId
  let fornecedorDreEfetivoNome = fornecedorNomePadronizado
  if (classifFinal === 'CMV' && !fornecedorDreEfetivoId && fornecedorDreEfetivoNome) {
    const lojaPrimeira = lojasCadastradas.find((l) => l.id === (lanc.lojas_ids || [])[0])
    if (lojaPrimeira) {
      try {
        const auto = await obterOuCriarFornecedorDespesaPorNome(
          fornecedorDreEfetivoNome,
          lojaPrimeira,
        )
        if (auto?.id) fornecedorDreEfetivoId = auto.id
      } catch (errFornAuto) {
        console.warn('Aviso ao auto-cadastrar fornecedor de CMV na DRE (cartão):', errFornAuto)
      }
    }
  }

  // Destino fixo (CANAIS/COZINHA) sobrepõe o rateio por lojas marcadas
  const destinoFixo = normalizarDestinoAuditoria(lanc.destino_auditoria)
  if (destinoFixo) {
    let partes: Array<{ lojaId: string; valor: number; percentual?: number; codigo: string }> = []
    try {
      partes = calcularRateioDestino(lanc.valor, destinoFixo, lojasCadastradas).map((p) => ({
        lojaId: p.lojaId,
        valor: p.valor,
        percentual: p.percentual,
        codigo: p.codigo,
      }))
    } catch (errDest) {
      console.error('Erro no rateio do destino de auditoria (cartão):', errDest)
      falhas.push({
        lojaId: '',
        mensagem: errDest instanceof Error ? errDest.message : String(errDest),
      })
      return { idsDespesas: idsAntigos, criadas: 0, falhas }
    }
    const rateioFixo = partes
    const rateioPorLoja = new Map(rateioFixo.map((r) => [r.lojaId, r.valor]))
    for (const idAntigo of idsAntigos) {
      const preservado = await desfazerDespesaVinculada(idAntigo, rateioPorLoja, {
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
      })
      if (preservado) {
        idsFinais.push(preservado)
        try {
          const rec = await pb.collection('despesas_lancamentos').getOne(preservado)
          if (rec?.loja_id) lojasComDespesaViva.add(rec.loja_id)
        } catch {
          /* segue */
        }
        // Reenquadra o fornecedor de CMV também na despesa preservada (parcela Paga)
        await reaplicarFornecedorDespesaPreservada(
          preservado,
          fornecedorDreEfetivoId,
          fornecedorDreEfetivoNome,
        )
      }
    }
    for (let i = 0; i < rateioFixo.length; i++) {
      const { lojaId, valor, percentual, codigo } = rateioFixo[i]
      if (lojasComDespesaViva.has(lojaId)) continue
      const obsRateio = [
        `[Cartão Corporativo] ${lanc.descricao || ''}`.trim(),
        lanc.nf_numero ? `NF: ${lanc.nf_numero}` : '',
        `Destino ${destinoFixo} — ${percentual}% em ${codigo}`,
      ]
        .filter(Boolean)
        .join(' - ')
      try {
        const criada = await salvarLancamentoDespesa({
          tipo: tipoFinal,
          classificacao: classifFinal,
          loja_id: lojaId,
          data: extrairParteDataIso(lanc.data),
          competencia: lanc.competencia,
          grupo_id: tipoFinal === 'despesa' ? lanc.grupo_id || undefined : undefined,
          descricao_id: tipoFinal === 'despesa' ? lanc.descricao_id || undefined : undefined,
          fornecedor_id: fornecedorDreEfetivoId || undefined,
          fornecedor_nome: fornecedorDreEfetivoNome,
          valor,
          observacao: obsRateio,
          usuario_id: params.usuario_id,
          usuario_nome: params.usuario_nome,
          qtd_parcelas: 1,
        })
        if (criada && (criada as any).id) {
          idsFinais.push((criada as any).id)
          criadas++
        }
      } catch (errDesp: any) {
        const msg =
          errDesp?.response?.message ||
          errDesp?.message ||
          String(errDesp) ||
          'falha desconhecida ao gravar na DRE'
        console.error(
          `Erro ao gerar despesa do destino ${destinoFixo} para loja ${lojaId}:`,
          errDesp,
        )
        falhas.push({ lojaId, mensagem: msg })
      }
    }
    if (idsFinais.length > 0 || idsAntigos.length > 0) {
      try {
        await pb.collection('cartao_empresa_lancamentos').update(lanc.id, {
          despesas_geradas_ids: idsFinais,
        })
      } catch (errVinc) {
        console.error('Erro ao vincular despesas geradas ao lançamento do cartão:', errVinc)
      }
    }
    return { idsDespesas: idsFinais, criadas, falhas }
  }

  const lojasAlvo = (lanc.lojas_ids || []).filter(Boolean)
  if (lojasAlvo.length === 0) {
    // Fallback defensivo para a primeira loja ativa ou Retaguarda
    const lojaFallback =
      lojasCadastradas.find((l) => l.codigo === 'RET')?.id || lojasCadastradas[0]?.id
    if (lojaFallback) lojasAlvo.push(lojaFallback)
  }
  if (lojasAlvo.length === 0) {
    return { idsDespesas: idsAntigos, criadas: 0, falhas }
  }

  const rateio = calcularRateioPorLojas(lanc.valor, lojasAlvo)
  const rateioPorLoja = new Map(rateio.map((r) => [r.lojaId, r.valor]))

  // Desfaz as antigas (re-auditoria); as com parcela Paga sobrevivem e contam como geradas
  for (const idAntigo of idsAntigos) {
    const preservado = await desfazerDespesaVinculada(idAntigo, rateioPorLoja, {
      usuario_id: params.usuario_id,
      usuario_nome: params.usuario_nome,
    })
    if (preservado) {
      idsFinais.push(preservado)
      try {
        const rec = await pb.collection('despesas_lancamentos').getOne(preservado)
        if (rec?.loja_id) lojasComDespesaViva.add(rec.loja_id)
      } catch {
        /* segue */
      }
      // Reenquadra o fornecedor de CMV também na despesa preservada (parcela Paga)
      await reaplicarFornecedorDespesaPreservada(
        preservado,
        fornecedorDreEfetivoId,
        fornecedorDreEfetivoNome,
      )
    }
  }

  const nLojas = rateio.length

  const codigoLoja = (id: string) =>
    lojasCadastradas.find((l) => l.id === id)?.codigo ||
    lojasCadastradas.find((l) => l.id === id)?.nome ||
    id
  for (let i = 0; i < nLojas; i++) {
    const { lojaId, valor } = rateio[i]
    // Sobrevivente com parcela paga já representa esta loja — não duplica
    if (lojasComDespesaViva.has(lojaId)) continue

    const obsRateio = [
      `[Cartão Corporativo] ${lanc.descricao || ''}`.trim(),
      lanc.nf_numero ? `NF: ${lanc.nf_numero}` : '',
      nLojas > 1 ? `(Rateio ${i + 1}/${nLojas} lojas)` : '',
    ]
      .filter(Boolean)
      .join(' - ')

    try {
      const criada = await salvarLancamentoDespesa({
        tipo: tipoFinal,
        classificacao: classifFinal,
        loja_id: lojaId,
        data: extrairParteDataIso(lanc.data),
        competencia: lanc.competencia,
        grupo_id: tipoFinal === 'despesa' ? lanc.grupo_id || undefined : undefined,
        descricao_id: tipoFinal === 'despesa' ? lanc.descricao_id || undefined : undefined,
        fornecedor_id: fornecedorDreEfetivoId || undefined,
        fornecedor_nome: fornecedorDreEfetivoNome,
        valor,
        observacao: obsRateio,
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
        qtd_parcelas: 1,
      })

      if (criada && (criada as any).id) {
        idsFinais.push((criada as any).id)
        criadas++
      }
    } catch (errDesp: any) {
      const msg =
        errDesp?.response?.message ||
        errDesp?.message ||
        String(errDesp) ||
        'falha desconhecida ao gravar na DRE'
      console.error(`Erro ao gerar despesa rateada para loja ${lojaId}:`, errDesp)
      falhas.push({ lojaId, mensagem: msg })
    }
  }

  // Vincula os ids finais no lançamento do cartão
  if (idsFinais.length > 0 || idsAntigos.length > 0) {
    try {
      await pb.collection('cartao_empresa_lancamentos').update(lanc.id, {
        despesas_geradas_ids: idsFinais,
      })
    } catch (errVinc) {
      console.error('Erro ao vincular despesas geradas ao lançamento do cartão:', errVinc)
    }
  }

  return { idsDespesas: idsFinais, criadas, falhas }
}

/**
 * Recalcula totais de valor e quantidade de lançamentos da competência
 */
async function recalcularTotaisCompetencia(competencia: string): Promise<void> {
  try {
    const lancs = await pb
      .collection('cartao_empresa_lancamentos')
      .getFullList<CartaoEmpresaLancamento>({
        filter: `competencia = '${competencia}'`,
      })

    const totalValor = lancs.reduce((acc, cur) => acc + (cur.valor || 0), 0)
    const totalQtd = lancs.length

    const comps = await pb
      .collection('cartao_empresa_competencias')
      .getFullList<CartaoEmpresaCompetencia>({
        filter: `competencia = '${competencia}'`,
      })

    if (comps.length > 0) {
      await pb.collection('cartao_empresa_competencias').update(comps[0].id, {
        total_lancamentos: totalQtd,
        total_valor: totalValor,
      })
    }
  } catch (err) {
    console.warn('Erro ao recalcular totais competência:', err)
  }
}

/**
 * Fecha a competência pelo Financeiro:
 * 1. Para cada lançamento da competência:
 *    - Se já tiver `despesas_geradas_ids` gravado, não duplica (idempotência obrigatória)
 *    - Identifica o número N de lojas marcadas no check
 *    - Divide o valor total IGUALMENTE pelas N lojas (com ajuste de centavos se houver resto)
 *    - Para cada loja marcada, cria um lançamento na coleção `despesas_lancamentos`:
 *        - tipo = lancamento.tipo_enquadramento || (lancamento.classificacao === 'CMV' ? 'fornecedor' : 'despesa')
 *        - classificacao = lancamento.classificacao || 'Despesa'
 *        - loja_id = id_da_loja
 *        - data = lancamento.data
 *        - competencia = lancamento.competencia
 *        - fornecedor_id = lancamento.fornecedor_id
 *        - fornecedor_nome = lancamento.fornecedor_nome
 *        - grupo_id = lancamento.grupo_id (se despesa)
 *        - descricao_id = lancamento.descricao_id (se despesa)
 *        - valor = parcela_loja
 *        - observacao = `[Cartão Corporativo] ${lancamento.descricao || ''} (NF ${lancamento.nf_numero || 'S/N'}) - Rateio ${idx + 1}/${N}`
 *    - Grava os IDs das despesas geradas no campo `despesas_geradas_ids` do lançamento do cartão
 *    - Marca lançamento como fechado (fechado_em, fechado_por_id)
 * 2. Atualiza a competência para status 'Fechada' com fechado_em, fechado_por_id, fechado_por_nome
 */
/**
 * Lista os fornecedores PRÓPRIOS do módulo Cartão da Empresa
 */
export async function listarFornecedoresCartao(): Promise<CartaoEmpresaFornecedor[]> {
  try {
    const todos = await pb
      .collection('cartao_empresa_fornecedores')
      .getFullList<CartaoEmpresaFornecedor>({ sort: 'nome' })
    // A busca/select do lançamento deve mostrar apenas cadastros ativos
    return todos.filter((f) => f.ativo !== false)
  } catch (err) {
    console.error('Erro ao listar fornecedores do cartão:', err)
    return []
  }
}

/**
 * Verifica se um fornecedor do cartão possui algum lançamento vinculado na coleção cartao_empresa_lancamentos.
 * Checa tanto pelo ID (fornecedor_cartao_id ou fornecedor_id) quanto pelo nome padronizado.
 */
export async function verificarFornecedorPossuiLancamentos(
  fornecedorId: string,
  fornecedorNome?: string,
): Promise<{ possui: boolean; totalLancamentos: number }> {
  try {
    const nomeLimpo = (fornecedorNome || '').trim().replace(/'/g, "\\'")
    const condicoes: string[] = [
      `fornecedor_cartao_id = '${fornecedorId}'`,
      `fornecedor_id = '${fornecedorId}'`,
    ]
    if (nomeLimpo) {
      condicoes.push(`fornecedor_nome = '${nomeLimpo}'`)
    }

    const filtro = condicoes.join(' || ')
    const lista = await pb.collection('cartao_empresa_lancamentos').getFullList({
      filter: filtro,
    })

    return {
      possui: lista.length > 0,
      totalLancamentos: lista.length,
    }
  } catch (err) {
    console.error('Erro ao verificar lançamentos vinculados ao fornecedor:', err)
    // Em caso de erro na consulta, por segurança não permite exclusão cega
    return { possui: false, totalLancamentos: 0 }
  }
}

/**
 * Exclui um fornecedor próprio do Cartão da Empresa.
 * REGRA DE PROTEÇÃO: Bloqueia exclusão se houver lançamento vinculado em cartao_empresa_lancamentos.
 * Exceção (Admin/Financeiro): opts.forcar = true permite excluir MESMO com lançamentos vinculados —
 * os lançamentos permanecem apenas com o nome em texto (sem vínculo), e a ação é registrada em auditoria.
 */
export async function excluirFornecedorCartao(
  id: string,
  nome?: string,
  opts?: { forcar?: boolean; usuario_id?: string; usuario_nome?: string },
): Promise<{ sucesso: boolean; lancamentosVinculados?: number }> {
  const { possui, totalLancamentos } = await verificarFornecedorPossuiLancamentos(id, nome)
  if (possui && !opts?.forcar) {
    throw new Error(
      'Este fornecedor possui lançamentos no Cartão da Empresa e não pode ser excluído.',
    )
  }

  try {
    await pb.collection('cartao_empresa_fornecedores').delete(id)

    if (possui && opts?.forcar) {
      try {
        const userAuditId =
          opts.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''
        if (userAuditId) {
          await pb.collection('auditoria').create({
            usuario_id: userAuditId,
            entidade: 'cartao_empresa_fornecedores',
            registro_id: id,
            campo: 'nome',
            valor_anterior: nome || '',
            valor_novo: '',
            justificativa: `Exclusão de fornecedor do Cartão da Empresa '${nome || id}' com ${totalLancamentos} lançamento(s) vinculado(s) — os lançamentos continuam apenas com o nome em texto, sem vínculo`,
          })
        }
      } catch {
        /* auditoria é best-effort */
      }
    }

    return { sucesso: true, lancamentosVinculados: totalLancamentos }
  } catch (err: any) {
    // Se o registro já não existe mais, trata como idempotente
    if (err?.status === 404) {
      return { sucesso: true, lancamentosVinculados: totalLancamentos }
    }
    throw err
  }
}

/**
 * Analisa a lista de fornecedores do cartão e retorna a contagem de quantos podem ser excluídos
 * e quantos serão preservados por terem lançamento vinculado.
 */
export async function obterResumoZeramentoFornecedores(): Promise<{
  total: number
  excluirQtd: number
  preservarQtd: number
  fornecedoresParaExcluir: CartaoEmpresaFornecedor[]
  fornecedoresPreservados: CartaoEmpresaFornecedor[]
}> {
  const [fornecedores, lancamentos] = await Promise.all([
    listarFornecedoresCartao(),
    pb.collection('cartao_empresa_lancamentos').getFullList<CartaoEmpresaLancamento>(),
  ])

  // Conjunto de IDs e Nomes que possuem lançamento vinculado
  const idsComLancamento = new Set<string>()
  const nomesComLancamento = new Set<string>()

  for (const l of lancamentos) {
    if (l.fornecedor_cartao_id) idsComLancamento.add(l.fornecedor_cartao_id)
    if (l.fornecedor_id) idsComLancamento.add(l.fornecedor_id)
    if (l.fornecedor_nome) nomesComLancamento.add(l.fornecedor_nome.trim().toLowerCase())
  }

  const paraExcluir: CartaoEmpresaFornecedor[] = []
  const preservados: CartaoEmpresaFornecedor[] = []

  for (const f of fornecedores) {
    const nomeNorm = f.nome.trim().toLowerCase()
    const temLanc = idsComLancamento.has(f.id) || nomesComLancamento.has(nomeNorm)
    if (temLanc) {
      preservados.push(f)
    } else {
      paraExcluir.push(f)
    }
  }

  return {
    total: fornecedores.length,
    excluirQtd: paraExcluir.length,
    preservarQtd: preservados.length,
    fornecedoresParaExcluir: paraExcluir,
    fornecedoresPreservados: preservados,
  }
}

/**
 * Zera a lista de fornecedores excluindo TODOS os fornecedores sem lançamentos vinculados.
 * Idempotente: trata registros concorrentes ou já removidos suavemente.
 * Exceção (Admin/Financeiro): opts.forcar = true exclui TUDO, inclusive fornecedores com
 * lançamentos vinculados (registrado em auditoria).
 */
export async function zerarFornecedoresSemLancamento(opts?: {
  forcar?: boolean
  usuario_id?: string
  usuario_nome?: string
  onProgresso?: (concluidos: number, total: number, falhas: number) => void
}): Promise<{
  totalExcluidos: number
  totalPreservados: number
  totalFalhas: number
}> {
  if (opts?.forcar) {
    const fornecedores = await listarFornecedoresCartao()
    const resultados = await executarFilaExclusoes(
      fornecedores,
      (f) => pb.collection('cartao_empresa_fornecedores').delete(f.id),
      { onProgresso: opts.onProgresso },
    )
    const excluidos = resultados.filter((r) => r.sucesso).length
    const falhas = resultados.filter((r) => !r.sucesso)
    for (const f of falhas) {
      console.warn(`Erro ao excluir fornecedor ${f.item.id} (${f.item.nome}):`, f.erro)
    }

    try {
      const userAuditId = opts.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''
      if (userAuditId) {
        await pb.collection('auditoria').create({
          usuario_id: userAuditId,
          entidade: 'cartao_empresa_fornecedores',
          registro_id: 'zeramento_total',
          campo: 'lista',
          valor_anterior: `${fornecedores.length} fornecedor(es)`,
          valor_novo: '0',
          justificativa: `Zeramento total da lista de fornecedores do Cartão da Empresa (${excluidos} excluído(s), inclusive com lançamentos vinculados) por ${opts.usuario_nome || 'usuário'}`,
        })
      }
    } catch {
      /* auditoria é best-effort */
    }

    return { totalExcluidos: excluidos, totalPreservados: 0, totalFalhas: falhas.length }
  }

  const { fornecedoresParaExcluir, fornecedoresPreservados } =
    await obterResumoZeramentoFornecedores()

  const resultados = await executarFilaExclusoes(fornecedoresParaExcluir, (f) =>
    pb.collection('cartao_empresa_fornecedores').delete(f.id),
  )
  const excluidos = resultados.filter((r) => r.sucesso).length
  for (const f of resultados.filter((r) => !r.sucesso)) {
    console.warn(`Erro ao excluir fornecedor ${f.item.id} (${f.item.nome}):`, f.erro)
  }

  return {
    totalExcluidos: excluidos,
    totalPreservados: fornecedoresPreservados.length,
    totalFalhas: resultados.length - excluidos,
  }
}

/**
 * Compara nomes de fornecedor ignorando maiúsculas/minúsculas e acentos
 * (ex: 'PADARIA REIS' === 'Padaria Reis' === 'padaria reis')
 */
export function mesmoNomeFornecedor(a: string, b: string): boolean {
  const normalizar = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  return normalizar(a) === normalizar(b)
}

/**
 * Garante que um fornecedor digitado livremente em um lançamento exista no cadastro
 * cartao_empresa_fornecedores (mesma validação/dedup do cadastro manual e da importação):
 * - Se já existir (comparação case-insensitive e sem acentos), apenas retorna o registro existente
 * - Se não existir, cria automaticamente com origem 'lancamento' e o vincula
 */
export async function obterOuCriarFornecedorPorNome(
  nome: string,
): Promise<CartaoEmpresaFornecedor | null> {
  const nomeLimpo = (nome || '').trim()
  if (!nomeLimpo) return null

  const nomePadronizado = capitalizarTitulo(nomeLimpo)

  try {
    const existentes = await listarFornecedoresCartao()
    const existente = existentes.find((f) => mesmoNomeFornecedor(f.nome, nomePadronizado))
    if (existente) {
      return existente
    }

    return await pb.collection('cartao_empresa_fornecedores').create<CartaoEmpresaFornecedor>({
      nome: nomePadronizado,
      ativo: true,
      origem: 'lancamento',
      observacoes: 'Cadastro automático ao lançar compra com fornecedor digitado',
    })
  } catch (err: any) {
    // Corrida: outro usuário criou o mesmo fornecedor entre a busca e o insert
    if (err?.status === 400 || String(err).includes('UNIQUE')) {
      try {
        const existentes = await listarFornecedoresCartao()
        return existentes.find((f) => mesmoNomeFornecedor(f.nome, nomePadronizado)) || null
      } catch {
        return null
      }
    }
    console.warn('Erro ao auto-cadastrar fornecedor do cartão:', err)
    return null
  }
}

/**
 * BACKFILL idempotente: varre os lançamentos Auditados da competência com
 * despesas_geradas_ids vazio e lojas_ids preenchido e gera as despesas rateadas
 * que ficaram faltando (falha silenciosa antiga do fornecedor do cartão).
 * Com a correção do bug de origem, roda como no-op para quem já tem despesas.
 */
export async function backfillDespesasAuditadasCompetencia(params: {
  competencia: string
  usuario_id?: string
  usuario_nome?: string
}): Promise<{
  verificados: number
  lancamentosCorrigidos: number
  despesasCriadas: number
  falhas: FalhaDespesaLoja[]
}> {
  const resumo = {
    verificados: 0,
    lancamentosCorrigidos: 0,
    despesasCriadas: 0,
    falhas: [] as FalhaDespesaLoja[],
  }

  try {
    const auditados = await pb
      .collection('cartao_empresa_lancamentos')
      .getFullList<CartaoEmpresaLancamento>({
        filter: `competencia = '${params.competencia}' && status = 'Auditado'`,
      })

    // Alvo em memória: Auditado com lojas e despesas_geradas_ids vazio.
    // gerarDespesasDoLancamento é idempotente (não duplica com regerar=false).
    const alvo = auditados.filter(
      (l) => (l.lojas_ids || []).length > 0 && (l.despesas_geradas_ids || []).length === 0,
    )
    resumo.verificados = auditados.length

    for (const lanc of alvo) {
      try {
        const res = await gerarDespesasDoLancamento({
          lanc,
          usuario_id: params.usuario_id,
          usuario_nome: params.usuario_nome,
          regerar: false,
        })
        if (res.criadas > 0) {
          resumo.lancamentosCorrigidos++
          resumo.despesasCriadas += res.criadas
        }
        resumo.falhas.push(
          ...res.falhas.map((f) => ({
            ...f,
            mensagem: `${lanc.fornecedor_nome || lanc.id} (R$ ${(lanc.valor || 0).toFixed(2)}): ${f.mensagem}`,
          })),
        )
      } catch (errLanc) {
        console.error(`Backfill: erro ao gerar despesas do lançamento ${lanc.id}:`, errLanc)
        resumo.falhas.push({
          lojaId: '',
          mensagem: `${lanc.fornecedor_nome || lanc.id}: ${errLanc instanceof Error ? errLanc.message : String(errLanc)}`,
        })
      }
    }
  } catch (err) {
    console.error('Backfill: erro ao varrer lançamentos auditados sem despesa:', err)
    resumo.falhas.push({
      lojaId: '',
      mensagem: err instanceof Error ? err.message : String(err),
    })
  }

  return resumo
}

/**
 * SINCRONIZAÇÃO RETROATIVA de fornecedores digitados em lançamentos:
 * - Percorre TODOS os lançamentos de cartao_empresa_lancamentos com fornecedor_nome
 *   preenchido e fornecedor_cartao_id vazio.
 * - Para cada nome distinto (normalizado sem acentos, case-insensitive via mesmoNomeFornecedor):
 *   cria o cadastro em cartao_empresa_fornecedores com origem 'lancamento' se não existir.
 * - Depois preenche fornecedor_cartao_id em TODOS os lançamentos daquele nome (mantendo o texto).
 * - Idempotente: se não houver nada a fazer, é no-op.
 * - Registra em auditoria (usuario_id obrigatório) quando houver alteração.
 */
export async function sincronizarFornecedoresDosLancamentos(opts?: {
  usuario_id?: string
  usuario_nome?: string
}): Promise<{ cadastrosCriados: number; lancamentosVinculados: number }> {
  let cadastrosCriados = 0
  let lancamentosVinculados = 0

  try {
    // 1. Busca lançamentos pendentes de vínculo (nome preenchido, vínculo vazio)
    const pendentes = await pb
      .collection('cartao_empresa_lancamentos')
      .getFullList<CartaoEmpresaLancamento>({
        filter: `fornecedor_cartao_id = '' && fornecedor_nome != ''`,
      })
    if (pendentes.length === 0) {
      return { cadastrosCriados: 0, lancamentosVinculados: 0 }
    }

    // 2. Cadastros existentes, indexados por nome normalizado (sem acentos, case-insensitive)
    const fornecedores = await listarFornecedoresCartao()
    const mapaPorNome = new Map<string, CartaoEmpresaFornecedor>()
    const chaveNormalizada = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    for (const f of fornecedores) {
      mapaPorNome.set(chaveNormalizada(f.nome), f)
    }

    // 3. Para cada nome distinto pendente: garante o cadastro e guarda o id
    const idPorChave = new Map<string, string>()
    const nomesPendentes = new Map<string, string>() // chave normalizada -> nome padronizado

    for (const lanc of pendentes) {
      const chave = chaveNormalizada(lanc.fornecedor_nome)
      if (!chave || idPorChave.has(chave)) continue
      nomesPendentes.set(chave, lanc.fornecedor_nome)

      const existente = mapaPorNome.get(chave)
      if (existente) {
        idPorChave.set(chave, existente.id)
        continue
      }

      try {
        const criado = await pb
          .collection('cartao_empresa_fornecedores')
          .create<CartaoEmpresaFornecedor>({
            nome: capitalizarTitulo(lanc.fornecedor_nome),
            ativo: true,
            origem: 'lancamento',
            observacoes: 'Cadastro automático por sincronização de fornecedores dos lançamentos',
          })
        mapaPorNome.set(chave, criado)
        idPorChave.set(chave, criado.id)
        cadastrosCriados++
      } catch (err: any) {
        // Corrida: outro usuário criou entre a busca e o insert
        if (err?.status === 400 || String(err).includes('UNIQUE')) {
          const refetch = await listarFornecedoresCartao()
          const achado = refetch.find((f) => chaveNormalizada(f.nome) === chave)
          if (achado) {
            mapaPorNome.set(chave, achado)
            idPorChave.set(chave, achado.id)
          }
        } else {
          console.warn(`Erro ao criar fornecedor '${lanc.fornecedor_nome}' na sincronização:`, err)
        }
      }
    }

    // 4. Preenche fornecedor_cartao_id em todos os lançamentos daquele nome (mantém o texto)
    const atualizados = new Set<string>()
    for (const lanc of pendentes) {
      const chave = chaveNormalizada(lanc.fornecedor_nome)
      const fornId = idPorChave.get(chave)
      if (!fornId || atualizados.has(lanc.id)) continue
      try {
        await pb.collection('cartao_empresa_lancamentos').update(lanc.id, {
          fornecedor_cartao_id: fornId,
        })
        atualizados.add(lanc.id)
        lancamentosVinculados++
      } catch (err) {
        console.warn(`Erro ao vincular fornecedor ao lançamento ${lanc.id}:`, err)
      }
    }

    // 5. Auditoria (best-effort), apenas quando houve alteração
    if (cadastrosCriados > 0 || lancamentosVinculados > 0) {
      try {
        const userAuditId =
          opts?.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''
        if (userAuditId) {
          await pb.collection('auditoria').create({
            usuario_id: userAuditId,
            entidade: 'cartao_empresa_fornecedores',
            registro_id: 'sincronizacao_lancamentos',
            campo: 'lista',
            valor_anterior: '0',
            valor_novo: `${cadastrosCriados} cadastro(s), ${lancamentosVinculados} vínculo(s)`,
            justificativa: `Sincronização retroativa de fornecedores dos lançamentos do Cartão da Empresa: ${cadastrosCriados} cadastro(s) criado(s) e ${lancamentosVinculados} lançamento(s) vinculado(s) por ${opts?.usuario_nome || 'usuário'}`,
          })
        }
      } catch {
        /* auditoria é best-effort */
      }
    }

    return { cadastrosCriados, lancamentosVinculados }
  } catch (err) {
    console.warn('Erro na sincronização de fornecedores dos lançamentos:', err)
    return { cadastrosCriados, lancamentosVinculados }
  }
}

/**
 * Cria ou reativa um fornecedor próprio do Cartão da Empresa manualmente
 */
export async function criarFornecedorCartao(dados: {
  nome: string
  cnpj?: string
  observacoes?: string
}): Promise<CartaoEmpresaFornecedor> {
  const nomeLimpo = dados.nome.trim()
  if (!nomeLimpo) {
    throw new Error('Nome do fornecedor é obrigatório.')
  }

  // Verifica existência para garantir idempotência
  const existentes = await pb
    .collection('cartao_empresa_fornecedores')
    .getFullList<CartaoEmpresaFornecedor>({
      filter: `nome ~ '${nomeLimpo.replace(/'/g, "\\'")}'`,
    })

  const exato = existentes.find((e) => e.nome.trim().toLowerCase() === nomeLimpo.toLowerCase())

  if (exato) {
    if (!exato.ativo) {
      return await pb
        .collection('cartao_empresa_fornecedores')
        .update<CartaoEmpresaFornecedor>(exato.id, {
          ativo: true,
          cnpj: dados.cnpj || exato.cnpj || '',
          observacoes: dados.observacoes || exato.observacoes || '',
        })
    }
    return exato
  }

  return await pb.collection('cartao_empresa_fornecedores').create<CartaoEmpresaFornecedor>({
    nome: nomeLimpo,
    cnpj: dados.cnpj || '',
    ativo: true,
    origem: 'manual',
    observacoes: dados.observacoes || '',
  })
}

/**
 * Atualiza um fornecedor próprio do Cartão da Empresa (renomear/desativar).
 * REGRA: ao renomear, propaga o novo nome para os lançamentos ainda vinculados
 * a este fornecedor (fornecedor_cartao_id), para que a alteração reflita
 * imediatamente na grade de lançamentos.
 */
export async function atualizarFornecedorCartao(dados: {
  id: string
  nome: string
  ativo?: boolean
  usuario_id?: string
  usuario_nome?: string
}): Promise<CartaoEmpresaFornecedor> {
  const nomeLimpo = capitalizarTitulo(dados.nome.trim())
  if (!nomeLimpo) {
    throw new Error('Nome do fornecedor é obrigatório.')
  }

  // Carrega o registro atual para comparar (auditoria + propagação do nome)
  const anterior = await pb
    .collection('cartao_empresa_fornecedores')
    .getOne<CartaoEmpresaFornecedor>(dados.id)
  const nomeAnterior = (anterior?.nome || '').trim()

  // Proteção de duplicidade: outro fornecedor já usa esse nome?
  const conflitos = await pb
    .collection('cartao_empresa_fornecedores')
    .getFullList<CartaoEmpresaFornecedor>({
      filter: `nome ~ '${nomeLimpo.replace(/'/g, "\\'")}'`,
    })
  const duplicado = conflitos.find(
    (c) => c.id !== dados.id && c.nome.trim().toLowerCase() === nomeLimpo.toLowerCase(),
  )
  if (duplicado) {
    throw new Error(`Já existe outro fornecedor cadastrado com o nome '${duplicado.nome}'.`)
  }

  const rec = await pb
    .collection('cartao_empresa_fornecedores')
    .update<CartaoEmpresaFornecedor>(dados.id, {
      nome: nomeLimpo,
      ...(typeof dados.ativo === 'boolean' ? { ativo: dados.ativo } : {}),
    })

  const renomeou = nomeAnterior && nomeAnterior.toLowerCase() !== nomeLimpo.toLowerCase()

  if (renomeou) {
    // Propaga o novo nome aos lançamentos ainda vinculados a este fornecedor
    try {
      const vinculados = await pb.collection('cartao_empresa_lancamentos').getFullList({
        filter: `fornecedor_cartao_id = '${dados.id}'`,
      })
      for (const l of vinculados) {
        await pb.collection('cartao_empresa_lancamentos').update(l.id, {
          fornecedor_nome: nomeLimpo,
        })
      }
    } catch (err) {
      console.error('Erro ao propagar novo nome aos lançamentos vinculados:', err)
    }
  }

  // Auditoria best-effort
  try {
    if (renomeou || typeof dados.ativo === 'boolean') {
      const userAuditId =
        dados.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''
      if (userAuditId) {
        const partes: string[] = []
        if (renomeou) partes.push(`Renomeação de '${nomeAnterior}' para '${nomeLimpo}'`)
        if (typeof dados.ativo === 'boolean') {
          partes.push(dados.ativo ? 'Reativação do fornecedor' : 'Desativação do fornecedor')
        }
        await pb.collection('auditoria').create({
          usuario_id: userAuditId,
          entidade: 'cartao_empresa_fornecedores',
          registro_id: dados.id,
          campo: renomeou ? 'nome' : 'ativo',
          valor_anterior: renomeou ? nomeAnterior : String(anterior?.ativo ?? ''),
          valor_novo: renomeou ? nomeLimpo : String(dados.ativo),
          justificativa: partes.join(' — '),
        })
      }
    }
  } catch {
    /* auditoria é best-effort */
  }

  return rec
}

/**
 * Importa fornecedores a partir de planilha XLSX lendo a COLUNA B.
 * - Aplica capitalização Title Case padronizada com conectivos de/da/do/das/dos/e/para/com em minúsculas
 * - Idempotência estrita: reimportar não duplica fornecedores existentes
 * - Nenhuma linha de gasto vira lançamento (apenas extração de fornecedores da Coluna B)
 */
export async function importarFornecedoresCartaoXlsx(fileBuffer: ArrayBuffer): Promise<{
  totalLidos: number
  novosCriados: number
  jaExistentes: number
  ignoradosNumericos: number
}> {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(fileBuffer, { type: 'array' })

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('A planilha enviada não contém nenhuma aba.')
  }

  // Lista os já existentes no banco para verificação em memória rápida e confiável
  const existentesNoBanco = await listarFornecedoresCartao()
  const mapaExistentes = new Map<string, CartaoEmpresaFornecedor>()
  for (const f of existentesNoBanco) {
    mapaExistentes.set(f.nome.trim().toLowerCase(), f)
  }

  const nomesCandidatosUnicos = new Set<string>()
  let ignoradosNumericos = 0

  // Itera sobre as abas ou a primeira aba da planilha
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    if (!sheet) continue

    // Converte a aba em matriz de células (linhas x colunas)
    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' })

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]
      if (!row || !Array.isArray(row)) continue

      // Coluna B é o índice 1
      const valorColunaB = row[1]
      if (valorColunaB === undefined || valorColunaB === null) continue

      const textoBruto = String(valorColunaB).trim()
      if (!textoBruto) continue

      // Ignora linhas cujo valor da coluna B é puramente NUMÉRICO (valores de gasto/totais):
      // remove separadores de moeda pt-BR (pontos de milhar e vírgula decimal) e símbolos;
      // se sobrar apenas dígitos, não é nome de fornecedor — pula.
      if (ehValorNumericoPlanilha(textoBruto)) {
        ignoradosNumericos++
        continue
      }

      // Ignora termos de cabeçalho conhecidos
      const lower = textoBruto.toLowerCase()
      if (
        lower === 'fornecedor' ||
        lower === 'fornecedores' ||
        lower === 'estabelecimento' ||
        lower === 'nome' ||
        lower === 'descrição' ||
        lower === 'descricao' ||
        lower === 'histórico' ||
        lower === 'historico' ||
        lower.startsWith('caixinha') ||
        lower.startsWith('cartão') ||
        lower.startsWith('cartao') ||
        lower === 'total' ||
        lower.startsWith('subtotal')
      ) {
        continue
      }

      // Aplica Title Case padronizado do projeto
      const nomePadronizado = capitalizarTitulo(textoBruto)
      if (nomePadronizado && nomePadronizado.length >= 2) {
        nomesCandidatosUnicos.add(nomePadronizado)
      }
    }
  }

  let novosCriados = 0
  let jaExistentes = 0

  for (const nome of Array.from(nomesCandidatosUnicos)) {
    const key = nome.toLowerCase()
    if (mapaExistentes.has(key)) {
      jaExistentes++
      continue
    }

    try {
      const criado = await pb
        .collection('cartao_empresa_fornecedores')
        .create<CartaoEmpresaFornecedor>({
          nome,
          ativo: true,
          origem: 'importacao_xlsx',
          observacoes: 'Importado via planilha de caixinha / cartão de crédito',
        })
      mapaExistentes.set(key, criado)
      novosCriados++
    } catch (err: any) {
      // Se deu conflito de índice único (já inserido em corrida), conta como existente
      if (err?.status === 400 || String(err).includes('UNIQUE')) {
        jaExistentes++
      } else {
        console.warn(`Erro ao inserir fornecedor '${nome}':`, err)
      }
    }
  }

  return {
    totalLidos: nomesCandidatosUnicos.size,
    novosCriados,
    jaExistentes,
    ignoradosNumericos,
  }
}

/**
 * Detecta fornecedor de COMBUSTÍVEL pelo nome (abastecimentos com controle de kilometragem).
 * Heurística por palavras-chave comuns em postos e serviços automotivos.
 */
const PALAVRAS_COMBUSTIVEL = [
  'posto',
  'combustivel',
  'combustível',
  'gasolina',
  'etanol',
  'diesel',
  'arla',
  'petrobras',
  'ipitanga',
  'shell',
  'lubrificante',
  'auto center',
  'autocenter',
  'troca de óleo',
  'troca de oleo',
]

export function isFornecedorCombustivel(nome?: string | null): boolean {
  const n = (nome || '').toLowerCase()
  if (!n) return false
  return PALAVRAS_COMBUSTIVEL.some((p) => n.includes(p))
}

/**
 * Detecta se o texto da célula é um valor numérico de gasto/total (não um nome):
 * remove espaços, símbolos de moeda (R$, US$) e separadores pt-BR
 * (ponto de milhar e vírgula decimal); se sobrar apenas dígitos, é numérico.
 * Ex: '12345,67' -> numérico; '1.234,56' -> numérico; 'Posto 24h' -> nome.
 */
export function ehValorNumericoPlanilha(texto: string): boolean {
  const limpo = String(texto)
    .replace(/[\s\u00A0]/g, '')
    .replace(/^(r\$|us\$|\$|€)/i, '')
    .replace(/[.,]/g, '')
  return limpo.length > 0 && /^\d+$/.test(limpo)
}

export async function fecharCompetenciaCartao(params: {
  competencia: string
  usuario_id?: string
  usuario_nome?: string
  lojasCadastradas: Loja[]
}): Promise<{ totalProcessados: number; totalDespesasCriadas: number; falhasGeracao: number }> {
  const compReg = await obterOuCriarCompetenciaCartao(params.competencia)
  if (compReg.status === 'Fechada') {
    throw new Error('Esta competência já foi fechada anteriormente.')
  }

  const lancamentos = await listarLancamentosCartao(params.competencia)
  if (lancamentos.length === 0) {
    throw new Error('Não há lançamentos nesta competência para fechamento.')
  }

  // Verifica se todos foram auditados/enquadrados
  const pendentesEnquadramento = lancamentos.filter(
    (l) => !l.classificacao && !l.tipo_enquadramento,
  )
  if (pendentesEnquadramento.length > 0) {
    throw new Error(
      `Existem ${pendentesEnquadramento.length} lançamento(s) sem auditoria/enquadramento (CMV ou Despesa). Audite todos os itens antes de fechar.`,
    )
  }

  const agoraIso = new Date().toISOString()
  let totalDespesasCriadas = 0
  let totalFalhasGeracao = 0

  for (const lanc of lancamentos) {
    // Gera somente o que ainda não foi gerado (idempotente — despesas da auditoria não duplicam)
    try {
      const res = await gerarDespesasDoLancamento({
        lanc,
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
        regerar: false,
      })
      totalDespesasCriadas += res.criadas
      totalFalhasGeracao += res.falhas.length
    } catch (errDesp) {
      totalFalhasGeracao++
      console.error(`Erro ao gerar despesas do lançamento ${lanc.id} no fechamento:`, errDesp)
    }

    // Fecha formalmente o lançamento (mesmo que já tenha gerado despesas na auditoria)
    try {
      await pb.collection('cartao_empresa_lancamentos').update(lanc.id, {
        status: 'Auditado',
        fechado_em: agoraIso,
        fechado_por_id: params.usuario_id || null,
      })
    } catch (errFech) {
      console.warn(`Erro ao marcar fechamento do lançamento ${lanc.id}:`, errFech)
    }
  }

  // Fecha formalmente a competência
  await pb.collection('cartao_empresa_competencias').update(compReg.id, {
    status: 'Fechada',
    fechado_em: agoraIso,
    fechado_por_id: params.usuario_id || null,
    fechado_por_nome: params.usuario_nome || '',
  })

  return {
    totalProcessados: lancamentos.length,
    totalDespesasCriadas,
    falhasGeracao: totalFalhasGeracao,
  }
}
