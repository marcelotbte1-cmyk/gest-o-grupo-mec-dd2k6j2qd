import pb from '@/lib/pocketbase/client'
import type { FormaPagamentoAdicional } from '@/types'

/**
 * Normaliza o nome da forma para matching exato/flexível com a planilha
 */
export function normalizarNomeFormaRelatorio(nome: string): string {
  if (!nome) return ''
  return String(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/rotativo/g, 'rot')
    .replace(/avista/g, 'vista')
    .replace(/parc/g, 'parc')
    .trim()
}

/**
 * Lista as formas adicionais cadastradas para uma loja ou todas as lojas
 */
export async function listarFormasPagamentoAdicionais(
  lojaId?: string,
): Promise<FormaPagamentoAdicional[]> {
  try {
    const filter = lojaId ? `loja_id = "${lojaId}" && ativo = true` : `ativo = true`
    return await pb
      .collection('loja_formas_pagamento_adicionais')
      .getFullList<FormaPagamentoAdicional>({
        filter,
        sort: 'nome_relatorio',
        expand: 'loja_id',
      })
  } catch (err) {
    console.warn('Erro ao listar formas de pagamento adicionais:', err)
    return []
  }
}

/**
 * Lista todas as formas adicionais (incluindo inativas) para gestão no Admin
 */
export async function listarTodasFormasPagamentoAdicionais(
  lojaId?: string,
): Promise<FormaPagamentoAdicional[]> {
  try {
    const filter = lojaId && lojaId !== 'todas' ? `loja_id = "${lojaId}"` : ''
    return await pb
      .collection('loja_formas_pagamento_adicionais')
      .getFullList<FormaPagamentoAdicional>({
        filter: filter || undefined,
        sort: 'loja_id,nome_relatorio',
        expand: 'loja_id',
      })
  } catch (err) {
    console.warn('Erro ao listar todas formas de pagamento adicionais:', err)
    return []
  }
}

/**
 * Cria ou atualiza uma forma de pagamento adicional da loja
 */
export async function salvarFormaPagamentoAdicional(dados: {
  id?: string
  loja_id: string
  nome_relatorio: string
  tipo: 'cartao' | 'dinheiro' | 'eletronico' | 'outro'
  categoria?: string
  conta_faturamento?: boolean
  bandeiras?: string[]
  ativo?: boolean
  observacoes?: string
}): Promise<FormaPagamentoAdicional> {
  const chaveNormalizada = normalizarNomeFormaRelatorio(dados.nome_relatorio)
  const payload = {
    loja_id: dados.loja_id,
    nome_relatorio: dados.nome_relatorio.trim(),
    chave_normalizada: chaveNormalizada,
    tipo: dados.tipo,
    categoria: dados.categoria || (dados.tipo === 'cartao' ? 'Cartões' : 'Outro'),
    conta_faturamento: dados.conta_faturamento !== false,
    bandeiras: Array.isArray(dados.bandeiras) ? dados.bandeiras : [],
    ativo: dados.ativo !== false,
    observacoes: dados.observacoes?.trim() || '',
  }

  if (dados.id) {
    return await pb
      .collection('loja_formas_pagamento_adicionais')
      .update<FormaPagamentoAdicional>(dados.id, payload)
  }

  return await pb
    .collection('loja_formas_pagamento_adicionais')
    .create<FormaPagamentoAdicional>(payload)
}

/**
 * Exclui permanentemente ou desativa uma forma de pagamento adicional
 */
export async function excluirFormaPagamentoAdicional(id: string): Promise<boolean> {
  try {
    await pb.collection('loja_formas_pagamento_adicionais').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao excluir forma adicional:', err)
    throw err
  }
}
