// Service do cadastro global de fornecedores/pré-descrições da Caixinha
// Coleção: caixinha_fornecedores (global — todas as lojas usam a mesma lista)
import pb from '@/lib/pocketbase/client'

// Lista fixa oficial de pré-descrições cadastradas da Caixinha (valores exatos,
// semeados na migração 0209 da coleção caixinha_fornecedores — mantida como
// referência/documentação e usada por testes).
export const DESCRICOES_CAIXINHA_PADRAO = [
  'Água não vendável',
  'Água vendável',
  'Alimentação Funcionário',
  'Aquamix',
  'Bonificação Eventual',
  'Brindes',
  'Cartório',
  'Combustível',
  'Compras São Paulo',
  'Coquetel',
  'Correio',
  'Costureira',
  'Devolução Clientes',
  'Dobra Funcionários',
  'Entrada',
  'Moedas',
  'Estacionamento',
  'Exame Médico Funcionários',
  'Frutas Fondue',
  'Gráfica',
  'Lavanderia',
  'Manutenção Loja',
  'Material de Escritório',
  'Material de Informática',
  'Material de Limpeza',
  'Material Descartável',
  'Transporte',
  'MKT',
  'Pagamento de Fixo',
  'Pagamento de Temporário',
  'Pedágio',
  'Produtos Cafeteria',
  'Uber/99 entregas',
  'Uniformes',
  'Vale Transporte',
  'Viagem SP',
  'VR Domingo / Feriado',
]

export interface FornecedorCaixinha {
  id: string
  descricao: string
  ativo: boolean
  ordem: number
  created: string
  updated: string
}

export interface RegistroAuditoriaCaixinha {
  usuarioId: string | undefined
  entidade: string
  registroId: string
  campo: string
  valorAnterior?: string
  valorNovo?: string
  justificativa?: string
}

// Registra trilha de auditoria (usuario_id é obrigatório na coleção auditoria)
export async function registrarAuditoriaCaixinha(dados: RegistroAuditoriaCaixinha): Promise<void> {
  if (!dados.usuarioId) return
  try {
    await pb.collection('auditoria').create({
      usuario_id: dados.usuarioId,
      entidade: dados.entidade,
      registro_id: dados.registroId,
      campo: dados.campo,
      valor_anterior: dados.valorAnterior ?? '',
      valor_novo: dados.valorNovo ?? '',
      justificativa: dados.justificativa ?? '',
    })
  } catch (err) {
    // Auditoria nunca deve quebrar o fluxo principal
    console.error('Erro ao registrar auditoria de caixinha:', err)
  }
}

const mapearFornecedor = (r: any): FornecedorCaixinha => ({
  id: r.id,
  descricao: r.descricao || '',
  ativo: r.ativo !== false,
  ordem: typeof r.ordem === 'number' ? r.ordem : 0,
  created: r.created || '',
  updated: r.updated || '',
})

// Lista todos os cadastros (ativos e inativos) ordenados por ordem e descrição
export async function listarFornecedoresCaixinha(): Promise<FornecedorCaixinha[]> {
  const records = await pb.collection('caixinha_fornecedores').getFullList({
    sort: 'ordem,descricao',
  })
  return records.map(mapearFornecedor)
}

// Descrições ativas para o datalist do lançamento
export async function listarDescricoesAtivasCaixinha(): Promise<string[]> {
  const registros = await pb.collection('caixinha_fornecedores').getFullList({
    filter: 'ativo = true',
    sort: 'ordem,descricao',
  })
  return registros.map((r: any) => (r.descricao || '').trim()).filter((d: string) => d.length > 0)
}

export interface SalvarFornecedorInput {
  descricao: string
  ativo?: boolean
  ordem?: number
}

export async function criarFornecedorCaixinha(
  dados: SalvarFornecedorInput,
  usuarioId?: string,
): Promise<FornecedorCaixinha> {
  const descLimpa = dados.descricao.trim()
  const rec = await pb.collection('caixinha_fornecedores').create({
    descricao: descLimpa,
    ativo: dados.ativo !== false,
    ordem: typeof dados.ordem === 'number' ? dados.ordem : 0,
  })
  await registrarAuditoriaCaixinha({
    usuarioId,
    entidade: 'caixinha_fornecedores',
    registroId: rec.id,
    campo: 'descricao',
    valorNovo: descLimpa,
    justificativa: 'Inclusão de fornecedor da caixinha',
  })
  return mapearFornecedor(rec)
}

export async function atualizarFornecedorCaixinha(
  id: string,
  dados: SalvarFornecedorInput,
  usuarioId?: string,
): Promise<FornecedorCaixinha> {
  const anterior = await pb.collection('caixinha_fornecedores').getOne(id)
  const descNova = dados.descricao.trim()
  const rec = await pb.collection('caixinha_fornecedores').update(id, {
    descricao: descNova,
    ativo: dados.ativo !== false,
    ...(typeof dados.ordem === 'number' ? { ordem: dados.ordem } : {}),
  })
  const descAnterior = (anterior?.descricao || '').trim()
  if (descAnterior !== descNova) {
    await registrarAuditoriaCaixinha({
      usuarioId,
      entidade: 'caixinha_fornecedores',
      registroId: id,
      campo: 'descricao',
      valorAnterior: descAnterior,
      valorNovo: descNova,
      justificativa: 'Renomeação de fornecedor da caixinha',
    })
  }
  return mapearFornecedor(rec)
}

export async function excluirFornecedorCaixinha(id: string, usuarioId?: string): Promise<void> {
  let descricao = ''
  try {
    const rec = await pb.collection('caixinha_fornecedores').getOne(id)
    descricao = rec?.descricao || ''
  } catch {
    // segue para exclusão mesmo sem conseguir ler
  }
  await pb.collection('caixinha_fornecedores').delete(id)
  await registrarAuditoriaCaixinha({
    usuarioId,
    entidade: 'caixinha_fornecedores',
    registroId: id,
    campo: 'descricao',
    valorAnterior: descricao,
    valorNovo: '(excluído)',
    justificativa: 'Exclusão de fornecedor da caixinha',
  })
}

// Conta lançamentos do livro que usam a descrição (para avisar que eles mantêm o texto)
export async function contarLancamentosPorDescricao(descricao: string): Promise<number> {
  const alvo = descricao.trim().replace(/"/g, '\\"')
  if (!alvo) return 0
  try {
    const res = await pb.collection('caixinha_movimentos').getList(1, 1, {
      filter: `descricao = "${alvo}"`,
    })
    return res.totalItems || 0
  } catch {
    return 0
  }
}
