import pb from '@/lib/pocketbase/client'
import { extrairParteDataIso } from '@/lib/datasBr'
import { salvarLancamentoDespesa } from '@/services/despesas'
import type { Loja } from '@/types'

// Auditoria financeira do Caixinha — mesma mecânica do Cartão Empresa
// (enquadramento item a item + encerramento que gera despesas por loja/grupo na DRE).
// Regra do usuário: ENTRADAS são apenas AUDITADAS (quem/quando) — sem grupo de despesas,
// sem loja de destino; somente SAÍDAS recebem enquadramento e geram despesa ao encerrar.

export type StatusAuditoriaCaixinha = 'Lancado' | 'Auditado'
export type ClassificacaoEnquadramentoCaixinha = 'Despesa' | 'CMV'
export type TipoEnquadramentoCaixinha = 'despesa' | 'fornecedor'

export interface MovimentoCaixinhaAuditoria {
  id: string
  loja_id?: string
  mes_ref?: string
  data: string // "YYYY-MM-DD"
  descricao: string
  credito: number
  debito: number
  valor?: number
  tipo?: string // "Entrada" | "Saída" | "Saldo Inicial"
  status_auditoria?: StatusAuditoriaCaixinha
  classificacao?: ClassificacaoEnquadramentoCaixinha
  grupo_id?: string | null
  descricao_id?: string | null
  loja_destino_id?: string | null
  auditado_por_id?: string | null
  auditado_por_nome?: string
  auditado_em?: string | null
  auditoria_fechada_em?: string | null
  despesas_geradas_ids?: string[]
  created?: string
  expand?: {
    loja_destino_id?: Loja
    grupo_id?: { id: string; nome: string }
  }
}

export interface EnquadrarMovimentoCaixinhaInput {
  id: string
  tipo?: 'Entrada' | 'Saída' // Entrada = auditoria simples (sem enquadramento)
  classificacao?: ClassificacaoEnquadramentoCaixinha
  tipo_enquadramento?: TipoEnquadramentoCaixinha
  grupo_id?: string | null
  descricao_id?: string | null
  loja_destino_id?: string | null
  usuario_id?: string
  usuario_nome?: string
}

/**
 * Auditoria de um movimento pelo Financeiro:
 * - ENTRADA: apenas carimba a auditoria (status Auditado + quem/quando). Nunca grava
 *   classificação/grupo/loja de destino — entradas não são classificadas em grupo de despesas.
 * - SAÍDA: enquadramento completo (Despesa/CMV + grupo + descrição + loja de destino)
 *   junto com os carimbos de auditoria.
 */
export async function enquadrarMovimentoCaixinha(
  input: EnquadrarMovimentoCaixinhaInput,
): Promise<MovimentoCaixinhaAuditoria> {
  const agoraIso = new Date().toISOString()
  const isEntrada = input.tipo === 'Entrada'

  const dados: Record<string, unknown> = {
    status_auditoria: 'Auditado',
    auditado_por_id: input.usuario_id || null,
    auditado_por_nome: input.usuario_nome || '',
    auditado_em: agoraIso,
  }

  if (!isEntrada) {
    dados.classificacao = input.classificacao || 'Despesa'
    dados.grupo_id =
      (input.classificacao || 'Despesa') === 'Despesa' ? input.grupo_id || null : null
    dados.descricao_id =
      (input.classificacao || 'Despesa') === 'Despesa' ? input.descricao_id || null : null
    dados.loja_destino_id = input.loja_destino_id || null
  }

  const atualizado = await pb
    .collection('caixinha_movimentos')
    .update<MovimentoCaixinhaAuditoria>(input.id, dados)
  return atualizado
}

/**
 * Encerramento da auditoria do caixinha:
 * - Para cada movimento SAÍDA auditado e ainda não processado (idempotência via
 *   despesas_geradas_ids), cria uma despesa por loja/grupo na DRE do módulo Despesas
 *   (valor integral na loja de destino — o enquadramento é item a item).
 * - ENTRADAS auditadas NUNCA geram despesa: são apenas carimbadas com auditoria_fechada_em.
 * - Carimba auditoria_fechada_em em cada movimento processado.
 * - Idempotente: se despesas_geradas_ids já existir, o movimento é ignorado.
 */
export async function encerrarAuditoriaCaixinha(params: {
  movimentos: MovimentoCaixinhaAuditoria[]
  usuario_id?: string
  usuario_nome?: string
}): Promise<{ totalProcessados: number; totalDespesasCriadas: number }> {
  const agoraIso = new Date().toISOString()
  let totalDespesasCriadas = 0
  let totalProcessados = 0

  for (const mov of params.movimentos) {
    // IDEMPOTÊNCIA: já processado nesta ou em outra execução
    if (mov.despesas_geradas_ids && mov.despesas_geradas_ids.length > 0) continue

    // ENTRADA: nunca gera despesa — apenas carimba o encerramento (fica marcada como auditada)
    const isEntrada =
      mov.tipo === 'Entrada' ||
      (!(mov.debito > 0) && (mov.credito || 0) > 0 && mov.tipo !== 'Saída')
    const valor = mov.debito > 0 ? mov.debito : mov.credito || 0

    if (isEntrada || valor <= 0 || !mov.classificacao) {
      // Entrada auditada, movimento sem valor ou saída auditada sem enquadramento
      // legado: apenas carimba o encerramento, sem gerar despesa.
      await pb.collection('caixinha_movimentos').update(mov.id, {
        auditoria_fechada_em: agoraIso,
      })
      totalProcessados++
      continue
    }

    const tipoFinal: TipoEnquadramentoCaixinha =
      mov.classificacao === 'CMV' ? 'fornecedor' : 'despesa'

    const lojaDestinoId = mov.loja_destino_id || mov.loja_id
    if (!lojaDestinoId) continue

    const obsRateio = `[Caixinha] ${mov.descricao || ''}`.trim()

    try {
      const criada = await salvarLancamentoDespesa({
        tipo: tipoFinal,
        classificacao: mov.classificacao || 'Despesa',
        loja_id: lojaDestinoId,
        data: extrairParteDataIso(mov.data),
        grupo_id: tipoFinal === 'despesa' ? mov.grupo_id || undefined : undefined,
        descricao_id: tipoFinal === 'despesa' ? mov.descricao_id || undefined : undefined,
        valor,
        observacao: obsRateio,
        usuario_id: params.usuario_id,
        usuario_nome: params.usuario_nome,
        qtd_parcelas: 1,
      })

      const idsGerados = Array.isArray(mov.despesas_geradas_ids) ? mov.despesas_geradas_ids : []
      if (criada && (criada as any).id) {
        idsGerados.push((criada as any).id)
        totalDespesasCriadas++
      }

      await pb.collection('caixinha_movimentos').update(mov.id, {
        status_auditoria: 'Auditado',
        despesas_geradas_ids: idsGerados,
        auditoria_fechada_em: agoraIso,
      })
      totalProcessados++
    } catch (errDesp) {
      console.error(`Erro ao gerar despesa do caixinha para o movimento ${mov.id}:`, errDesp)
      throw errDesp
    }
  }

  return { totalProcessados, totalDespesasCriadas }
}
