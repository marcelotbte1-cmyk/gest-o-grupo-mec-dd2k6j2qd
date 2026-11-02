import pb from '@/lib/pocketbase/client'
import { salvarLancamentoDespesa } from '@/services/despesas'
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

export interface CartaoEmpresaLancamento {
  id: string
  competencia: string // "YYYY-MM"
  ano: number
  mes: number
  data: string // "YYYY-MM-DD"
  fornecedor_id?: string | null
  fornecedor_nome: string
  valor: number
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
  created: string
  updated: string
  // Expansões
  expand?: {
    fornecedor_id?: DespesaFornecedor
    grupo_id?: DespesaGrupo
  }
}

export interface CriarLancamentoCartaoInput {
  competencia: string // "YYYY-MM"
  data: string // "YYYY-MM-DD"
  fornecedor_id?: string | null
  fornecedor_nome: string
  valor: number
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
  fornecedor_id?: string | null
  fornecedor_nome?: string
  valor?: number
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
    if (input.fornecedor_id) formData.append('fornecedor_id', input.fornecedor_id)
    formData.append('fornecedor_nome', input.fornecedor_nome)
    formData.append('valor', String(input.valor))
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
      .create<CartaoEmpresaLancamento>(formData, { expand: 'fornecedor_id,grupo_id' })
  } else {
    criado = await pb.collection('cartao_empresa_lancamentos').create<CartaoEmpresaLancamento>(
      {
        competencia: comp,
        ano,
        mes,
        data: input.data,
        fornecedor_id: input.fornecedor_id || null,
        fornecedor_nome: input.fornecedor_nome,
        valor: input.valor,
        nf_numero: input.nf_numero || '',
        descricao: input.descricao || '',
        lojas_ids: input.lojas_ids || [],
        lojas_nomes: input.lojas_nomes || [],
        status: 'Lancado',
        criado_por_id: input.usuario_id || null,
        criado_por_nome: input.usuario_nome || '',
      },
      { expand: 'fornecedor_id,grupo_id' },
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
    if (input.fornecedor_id !== undefined)
      formData.append('fornecedor_id', input.fornecedor_id || '')
    if (input.fornecedor_nome) formData.append('fornecedor_nome', input.fornecedor_nome)
    if (input.valor !== undefined) formData.append('valor', String(input.valor))
    if (input.nf_numero !== undefined) formData.append('nf_numero', input.nf_numero)
    formData.append('nf_anexo', input.nf_anexo)
    if (input.descricao !== undefined) formData.append('descricao', input.descricao)
    if (input.lojas_ids) formData.append('lojas_ids', JSON.stringify(input.lojas_ids))
    if (input.lojas_nomes) formData.append('lojas_nomes', JSON.stringify(input.lojas_nomes))

    atualizado = await pb
      .collection('cartao_empresa_lancamentos')
      .update<CartaoEmpresaLancamento>(input.id, formData, {
        expand: 'fornecedor_id,grupo_id',
      })
  } else {
    const payload: Record<string, any> = {}
    if (input.data) payload.data = input.data
    if (input.fornecedor_id !== undefined) payload.fornecedor_id = input.fornecedor_id || null
    if (input.fornecedor_nome) payload.fornecedor_nome = input.fornecedor_nome
    if (input.valor !== undefined) payload.valor = input.valor
    if (input.nf_numero !== undefined) payload.nf_numero = input.nf_numero
    if (input.descricao !== undefined) payload.descricao = input.descricao
    if (input.lojas_ids) payload.lojas_ids = input.lojas_ids
    if (input.lojas_nomes) payload.lojas_nomes = input.lojas_nomes

    atualizado = await pb
      .collection('cartao_empresa_lancamentos')
      .update<CartaoEmpresaLancamento>(input.id, payload, {
        expand: 'fornecedor_id,grupo_id',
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
  const atualizado = await pb
    .collection('cartao_empresa_lancamentos')
    .update<CartaoEmpresaLancamento>(
      input.id,
      {
        tipo_enquadramento: input.tipo_enquadramento,
        classificacao: input.classificacao,
        grupo_id: input.grupo_id || null,
        descricao_id: input.descricao_id || null,
        status: 'Auditado',
        auditado_por_id: input.usuario_id || null,
        auditado_por_nome: input.usuario_nome || '',
        auditado_em: agoraIso,
      },
      { expand: 'fornecedor_id,grupo_id' },
    )

  // Se a competência estava 'Aberta', passa para 'Em auditoria'
  if (regComp.status === 'Aberta') {
    await pb.collection('cartao_empresa_competencias').update(regComp.id, {
      status: 'Em auditoria',
    })
  }

  return atualizado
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
export async function fecharCompetenciaCartao(params: {
  competencia: string
  usuario_id?: string
  usuario_nome?: string
  lojasCadastradas: Loja[]
}): Promise<{ totalProcessados: number; totalDespesasCriadas: number }> {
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

  for (const lanc of lancamentos) {
    // IDEMPOTÊNCIA: Se já foram geradas despesas para este lançamento, ignora a criação
    if (lanc.despesas_geradas_ids && lanc.despesas_geradas_ids.length > 0) {
      continue
    }

    const lojasAlvo = (lanc.lojas_ids || []).filter(Boolean)
    if (lojasAlvo.length === 0) {
      // Se nenhuma loja foi marcada, fallback defensivo para a primeira loja ativa ou Retaguarda
      const lojaFallback =
        params.lojasCadastradas.find((l) => l.codigo === 'RET')?.id ||
        params.lojasCadastradas[0]?.id
      if (lojaFallback) {
        lojasAlvo.push(lojaFallback)
      }
    }

    const nLojas = lojasAlvo.length
    const totalCentavos = Math.round((lanc.valor || 0) * 100)
    const baseCentavos = Math.floor(totalCentavos / nLojas)
    const restoCentavos = totalCentavos - baseCentavos * nLojas

    const idsDespesasGeradas: string[] = []

    for (let i = 0; i < nLojas; i++) {
      const lojaId = lojasAlvo[i]
      const centavosDestaLoja = i === nLojas - 1 ? baseCentavos + restoCentavos : baseCentavos
      const valorLoja = centavosDestaLoja / 100

      const tipoFinal: 'despesa' | 'fornecedor' =
        lanc.tipo_enquadramento || (lanc.classificacao === 'CMV' ? 'fornecedor' : 'despesa')
      const classifFinal: 'CMV' | 'Despesa' = lanc.classificacao || 'Despesa'

      const obsRateio = [
        `[Cartão Corporativo] ${lanc.descricao || ''}`.trim(),
        lanc.nf_numero ? `NF: ${lanc.nf_numero}` : '',
        nLojas > 1 ? `(Rateio 1/${nLojas} lojas)` : '',
      ]
        .filter(Boolean)
        .join(' - ')

      try {
        const criada = await salvarLancamentoDespesa({
          tipo: tipoFinal,
          classificacao: classifFinal,
          loja_id: lojaId,
          data: lanc.data,
          competencia: lanc.competencia,
          grupo_id: tipoFinal === 'despesa' ? lanc.grupo_id || undefined : undefined,
          descricao_id: tipoFinal === 'despesa' ? lanc.descricao_id || undefined : undefined,
          fornecedor_id: lanc.fornecedor_id || undefined,
          fornecedor_nome: lanc.fornecedor_nome,
          valor: valorLoja,
          observacao: obsRateio,
          usuario_id: params.usuario_id,
          usuario_nome: params.usuario_nome,
          qtd_parcelas: 1,
        })

        if (criada && (criada as any).id) {
          idsDespesasGeradas.push((criada as any).id)
          totalDespesasCriadas++
        }
      } catch (errDesp) {
        console.error(`Erro ao gerar despesa rateada para loja ${lojaId}:`, errDesp)
      }
    }

    // Atualiza lançamento do cartão vinculando as despesas geradas e marcando como auditado/fechado
    await pb.collection('cartao_empresa_lancamentos').update(lanc.id, {
      status: 'Auditado',
      despesas_geradas_ids: idsDespesasGeradas,
      fechado_em: agoraIso,
      fechado_por_id: params.usuario_id || null,
    })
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
  }
}
