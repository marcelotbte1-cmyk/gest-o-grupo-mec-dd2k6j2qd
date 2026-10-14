import pb from '@/lib/pocketbase/client'
import type {
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  HistoricoAuditoriaLancamento,
  Loja,
  MarcaDespesa,
  TipoDespesaLancamento,
} from '@/types'

/**
 * Normaliza o segmento ou código da loja para o nome canônico de marca
 */
export function identificarMarcaLoja(loja: Partial<Loja> | null | undefined): MarcaDespesa {
  if (!loja) return 'Cacau Show'
  const cod = (loja.codigo || '').toUpperCase()
  const nome = (loja.nome || '').toUpperCase()
  const seg = (loja.segmento || '').toUpperCase()

  if (cod === 'CANAIS' || nome.includes('CANAIS')) return 'Cacau Show'
  if (seg.includes('CACAU') || nome.includes('CACAU')) return 'Cacau Show'
  if (seg.includes('HAVAIANAS') || nome.includes('HAVAIANAS')) return 'Havaianas'
  if (seg.includes('DOCERIA') || nome.includes('PINGO')) return 'Pingo Doce'
  if (seg.includes('MULTIMARCAS') || nome.includes('UNDER')) return 'Under Down'

  return 'Cacau Show'
}

/**
 * Converte o código da loja para a sigla da planilha (ex: "Loja 01" -> "L1")
 */
export function normalizarCodigoLojaParaSigla(codigo: string): string {
  if (!codigo) return ''
  const limpo = codigo.trim().toUpperCase()
  if (limpo === 'CANAIS') return 'CANAIS'
  const match = limpo.match(/(?:LOJA|L)\s*0*([0-9]+)/i)
  if (match) {
    return `L${parseInt(match[1], 10)}`
  }
  return limpo
}

// ==========================================
// CRUD: GRUPOS DE DESPESAS
// ==========================================

export async function listarDespesasGrupos(marcaFiltro?: MarcaDespesa): Promise<DespesaGrupo[]> {
  try {
    const filters: string[] = []
    if (marcaFiltro && marcaFiltro !== 'Todas') {
      filters.push(`(marca = '${marcaFiltro}' || marca = 'Todas')`)
    }
    const filter = filters.length > 0 ? filters.join(' && ') : ''
    return await pb.collection('despesas_grupos').getFullList<DespesaGrupo>({
      filter,
      sort: 'nome',
    })
  } catch (err) {
    console.error('Erro ao listar grupos de despesas:', err)
    return []
  }
}

export async function criarDespesaGrupo(dados: Partial<DespesaGrupo>): Promise<DespesaGrupo> {
  return await pb.collection('despesas_grupos').create<DespesaGrupo>({
    nome: dados.nome?.trim(),
    marca: dados.marca || 'Cacau Show',
    ativo: dados.ativo ?? true,
    ordem: dados.ordem ?? 0,
    observacoes: dados.observacoes?.trim() || '',
  })
}

export async function atualizarDespesaGrupo(
  id: string,
  dados: Partial<DespesaGrupo>,
): Promise<DespesaGrupo> {
  return await pb.collection('despesas_grupos').update<DespesaGrupo>(id, dados)
}

export async function excluirDespesaGrupo(id: string): Promise<boolean> {
  try {
    await pb.collection('despesas_grupos').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao excluir grupo de despesas:', err)
    throw err
  }
}

// ==========================================
// CRUD: DESCRIÇÕES DE DESPESAS
// ==========================================

export async function listarDespesasDescricoes(grupoId?: string): Promise<DespesaDescricao[]> {
  try {
    const filter = grupoId ? `grupo_id = '${grupoId}'` : ''
    return await pb.collection('despesas_descricoes').getFullList<DespesaDescricao>({
      filter,
      sort: 'descricao_padronizada',
      expand: 'grupo_id',
    })
  } catch (err) {
    console.error('Erro ao listar descrições de despesas:', err)
    return []
  }
}

export async function criarDespesaDescricao(
  dados: Partial<DespesaDescricao>,
): Promise<DespesaDescricao> {
  return await pb.collection('despesas_descricoes').create<DespesaDescricao>({
    descricao_padronizada: dados.descricao_padronizada?.trim(),
    grupo_id: dados.grupo_id || null,
    grupos_nomes: dados.grupos_nomes || [],
    marcas: dados.marcas || [],
    lojas_codigos: dados.lojas_codigos || [],
    codigos_originais: dados.codigos_originais?.trim() || '',
    variacoes_encontradas: dados.variacoes_encontradas?.trim() || '',
    ativo: dados.ativo ?? true,
    observacoes: dados.observacoes?.trim() || '',
  })
}

export async function atualizarDespesaDescricao(
  id: string,
  dados: Partial<DespesaDescricao>,
): Promise<DespesaDescricao> {
  return await pb.collection('despesas_descricoes').update<DespesaDescricao>(id, dados)
}

export async function excluirDespesaDescricao(id: string): Promise<boolean> {
  try {
    await pb.collection('despesas_descricoes').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao excluir descrição de despesa:', err)
    throw err
  }
}

// ==========================================
// CRUD: FORNECEDORES
// ==========================================

export async function listarDespesasFornecedores(): Promise<DespesaFornecedor[]> {
  try {
    return await pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>({
      sort: 'nome_padronizado',
    })
  } catch (err) {
    console.error('Erro ao listar fornecedores de despesas:', err)
    return []
  }
}

export async function criarDespesaFornecedor(
  dados: Partial<DespesaFornecedor>,
): Promise<DespesaFornecedor> {
  return await pb.collection('despesas_fornecedores').create<DespesaFornecedor>({
    nome_padronizado: dados.nome_padronizado?.trim(),
    cnpj: dados.cnpj?.trim() || '',
    contato: dados.contato?.trim() || '',
    marcas: dados.marcas || [],
    lojas_codigos: dados.lojas_codigos || [],
    variacoes_encontradas: dados.variacoes_encontradas?.trim() || '',
    ativo: dados.ativo ?? true,
    observacoes: dados.observacoes?.trim() || '',
  })
}

export async function atualizarDespesaFornecedor(
  id: string,
  dados: Partial<DespesaFornecedor>,
): Promise<DespesaFornecedor> {
  return await pb.collection('despesas_fornecedores').update<DespesaFornecedor>(id, dados)
}

export async function excluirDespesaFornecedor(id: string): Promise<boolean> {
  try {
    await pb.collection('despesas_fornecedores').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao excluir fornecedor de despesas:', err)
    throw err
  }
}

// ==========================================
// LANÇAMENTOS MENSAIS E GRADE MÊS × LOJA
// ==========================================

export interface SalvarLancamentoInput {
  id?: string
  tipo?: TipoDespesaLancamento // 'despesa' ou 'fornecedor'
  loja_id: string
  data: string // "YYYY-MM-DD" — obrigatória
  competencia?: string // opcional; se não informada ou mesmo se informada, pode ser derivada da data "YYYY-MM"
  grupo_id?: string
  descricao_id?: string
  fornecedor_id?: string
  fornecedor_nome?: string
  valor: number
  observacao?: string
  usuario_id?: string
  usuario_nome?: string
  motivo_auditoria?: string
}

export async function listarLancamentosDespesas(
  competencia?: string,
  lojaId?: string,
  tipoFiltro?: TipoDespesaLancamento,
): Promise<DespesaLancamento[]> {
  try {
    const filters: string[] = []
    if (competencia) {
      filters.push(`competencia = '${competencia}'`)
    }
    if (lojaId) {
      filters.push(`loja_id = '${lojaId}'`)
    }
    if (tipoFiltro) {
      if (tipoFiltro === 'despesa') {
        filters.push(`(tipo = 'despesa' || tipo = '' || tipo = null)`)
      } else {
        filters.push(`tipo = '${tipoFiltro}'`)
      }
    }
    const filter = filters.length > 0 ? filters.join(' && ') : ''

    return await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
      filter,
      sort: '-created',
      expand: 'loja_id,grupo_id,descricao_id,fornecedor_id',
    })
  } catch (err) {
    console.error('Erro ao listar lançamentos de despesas:', err)
    return []
  }
}

export async function salvarLancamentoDespesa(
  input: SalvarLancamentoInput,
): Promise<DespesaLancamento> {
  // A competência é derivada diretamente do dia do lançamento (data YYYY-MM-DD)
  // Exemplo: lançamento em 2026-10-03 -> competência "2026-10", ano 2026, mes 10
  const dataLimpa = (input.data || '').trim().slice(0, 10)
  if (!dataLimpa || !/^\d{4}-\d{2}-\d{2}$/.test(dataLimpa)) {
    throw new Error('A data do lançamento (dia) é obrigatória no formato AAAA-MM-DD.')
  }
  const [anoStr, mesStr] = dataLimpa.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  const competencia = `${anoStr}-${mesStr}`
  const agoraIso = new Date().toISOString()

  const tipoFinal: TipoDespesaLancamento =
    input.tipo || (input.fornecedor_id && !input.grupo_id ? 'fornecedor' : 'despesa')

  const labelTipo = tipoFinal === 'fornecedor' ? 'fornecedor (CMV)' : 'despesa (DRE)'

  if (input.id) {
    // Edição com trilha de auditoria
    const atual = await pb.collection('despesas_lancamentos').getOne<DespesaLancamento>(input.id)

    const historicoAtual = Array.isArray(atual.historico_auditoria)
      ? [...atual.historico_auditoria]
      : []

    const entradaAuditoria: HistoricoAuditoriaLancamento = {
      data: agoraIso,
      usuario_id: input.usuario_id,
      usuario_nome: input.usuario_nome,
      valor_anterior: atual.valor,
      valor_novo: input.valor,
      acao: 'edicao',
      detalhes:
        input.motivo_auditoria ||
        `Valor de ${labelTipo} alterado de R$ ${atual.valor.toFixed(2)} para R$ ${input.valor.toFixed(2)}`,
    }
    historicoAtual.push(entradaAuditoria)

    // Também registra na auditoria geral
    try {
      await pb.collection('auditoria').create({
        usuario_id: input.usuario_id || null,
        entidade: 'despesas_lancamentos',
        registro_id: input.id,
        campo: 'valor',
        valor_anterior: String(atual.valor),
        valor_novo: String(input.valor),
        justificativa:
          input.motivo_auditoria ||
          `Edição de ${labelTipo} em ${competencia} por ${input.usuario_nome || 'usuário'}`,
      })
    } catch (e) {
      console.warn('Aviso ao registrar auditoria geral:', e)
    }

    return await pb.collection('despesas_lancamentos').update<DespesaLancamento>(input.id, {
      tipo: tipoFinal,
      loja_id: input.loja_id,
      data: dataLimpa,
      competencia,
      ano,
      mes,
      grupo_id: input.grupo_id || null,
      descricao_id: input.descricao_id || null,
      fornecedor_id: input.fornecedor_id || null,
      fornecedor_nome: input.fornecedor_nome?.trim() || '',
      valor: input.valor,
      observacao: input.observacao?.trim() || '',
      atualizado_por_id: input.usuario_id || null,
      atualizado_por_nome: input.usuario_nome || '',
      historico_auditoria: historicoAtual,
    })
  }

  // Criação
  const entradaAuditoria: HistoricoAuditoriaLancamento = {
    data: agoraIso,
    usuario_id: input.usuario_id,
    usuario_nome: input.usuario_nome,
    valor_novo: input.valor,
    acao: 'criacao',
    detalhes: `Lançamento de ${labelTipo} criado por ${input.usuario_nome || 'usuário'} (data: ${dataLimpa})`,
  }

  const criado = await pb.collection('despesas_lancamentos').create<DespesaLancamento>({
    tipo: tipoFinal,
    loja_id: input.loja_id,
    data: dataLimpa,
    competencia,
    ano,
    mes,
    grupo_id: input.grupo_id || null,
    descricao_id: input.descricao_id || null,
    fornecedor_id: input.fornecedor_id || null,
    fornecedor_nome: input.fornecedor_nome?.trim() || '',
    valor: input.valor,
    observacao: input.observacao?.trim() || '',
    criado_por_id: input.usuario_id || null,
    criado_por_nome: input.usuario_nome || '',
    atualizado_por_id: input.usuario_id || null,
    atualizado_por_nome: input.usuario_nome || '',
    historico_auditoria: [entradaAuditoria],
  })

  try {
    await pb.collection('auditoria').create({
      usuario_id: input.usuario_id || null,
      entidade: 'despesas_lancamentos',
      registro_id: criado.id,
      campo: 'valor',
      valor_anterior: '0',
      valor_novo: String(input.valor),
      justificativa: `Criação de ${labelTipo} em ${dataLimpa} (competência ${competencia}) por ${input.usuario_nome || 'usuário'}`,
    })
  } catch {
    /* intentionally ignored */
  }

  return criado
}

export async function excluirLancamentoDespesa(
  id: string,
  usuarioId?: string,
  usuarioNome?: string,
  justificativa?: string,
): Promise<boolean> {
  try {
    const atual = await pb
      .collection('despesas_lancamentos')
      .getOne<DespesaLancamento>(id)
      .catch(() => null)

    if (atual) {
      try {
        await pb.collection('auditoria').create({
          usuario_id: usuarioId || null,
          entidade: 'despesas_lancamentos',
          registro_id: id,
          campo: 'exclusao',
          valor_anterior: String(atual.valor),
          valor_novo: '0',
          justificativa:
            justificativa ||
            `Exclusão de despesa no valor de R$ ${atual.valor.toFixed(2)} por ${usuarioNome || 'usuário'}`,
        })
      } catch {
        /* intentionally ignored */
      }
    }

    await pb.collection('despesas_lancamentos').delete(id)
    return true
  } catch (err) {
    console.error('Erro ao excluir lançamento de despesa:', err)
    throw err
  }
}

// ==========================================
// FILTROS VÁLIDOS POR MARCA / GRUPO DE LOJAS
// Regra central: só aparecem os grupos, descrições e fornecedores
// válidos para a MARCA/GRUPO DE LOJAS da loja selecionada
// ==========================================

export function filtrarItensParaLoja<T extends { marcas?: string[]; lojas_codigos?: string[] }>(
  itens: T[],
  loja: Loja | null | undefined,
): T[] {
  if (!loja) return itens
  const marcaLoja = identificarMarcaLoja(loja)
  const siglaLoja = normalizarCodigoLojaParaSigla(loja.codigo)

  return itens.filter((item) => {
    // 1. Se tem lojas_codigos explicitamente
    if (item.lojas_codigos && item.lojas_codigos.length > 0) {
      const matchLoja = item.lojas_codigos.some((c) => {
        const norm = normalizarCodigoLojaParaSigla(c)
        return norm === siglaLoja || c.toUpperCase() === loja.codigo.toUpperCase()
      })
      if (matchLoja) return true
    }

    // 2. Se tem marcas vinculadas
    if (item.marcas && item.marcas.length > 0) {
      const matchMarca = item.marcas.some((m) => {
        const normM = m.trim().toLowerCase()
        if (normM === 'todas') return true
        if (marcaLoja === 'Cacau Show' && normM.includes('cacau')) return true
        if (marcaLoja === 'Havaianas' && normM.includes('havaianas')) return true
        if (marcaLoja === 'Pingo Doce' && normM.includes('pingo')) return true
        if (marcaLoja === 'Under Down' && normM.includes('under')) return true
        return false
      })
      if (matchMarca) return true
    }

    // Se não tiver restrição nem de loja nem de marca, considera aplicável
    if (
      (!item.lojas_codigos || item.lojas_codigos.length === 0) &&
      (!item.marcas || item.marcas.length === 0)
    ) {
      return true
    }

    return false
  })
}

// ==========================================
// FONTE DE DADOS PARA IMPOSTOS
// Soma das despesas por CNPJ / competência
// ==========================================

export interface ResumoDespesasPorCnpjCompetencia {
  cnpj: string
  competencia: string
  ano: number
  mes: number
  totalDespesas: number
  quantidadeLancamentos: number
  lojasCodigos: string[]
}

export async function obterTotalDespesasPorCnpjCompetencia(
  competencia: string,
  cnpjAlvo?: string,
): Promise<ResumoDespesasPorCnpjCompetencia[]> {
  try {
    // Carrega lojas com seus vínculos de empresa
    const lojas = await pb.collection('lojas').getFullList<Loja>({
      expand: 'empresa_id',
    })
    const lojaMap = new Map<string, Loja>()
    for (const l of lojas) {
      lojaMap.set(l.id, l)
    }

    // Carrega lançamentos da competência apenas do fluxo DE DESPESAS (DRE), desconsiderando CMV (fornecedor)
    // Conforme regra (5): nos IMPOSTOS, a soma de despesas por CNPJ/competência considera apenas o fluxo DE DESPESAS (não o CMV).
    const todosLancamentos = await listarLancamentosDespesas(competencia)
    const lancamentos = todosLancamentos.filter((l) => l.tipo !== 'fornecedor')

    // Agrupa por CNPJ
    const mapaCnpj = new Map<
      string,
      {
        total: number
        qtd: number
        lojas: Set<string>
      }
    >()

    const [anoStr, mesStr] = competencia.split('-')
    const ano = parseInt(anoStr, 10) || 0
    const mes = parseInt(mesStr, 10) || 0

    for (const lanc of lancamentos) {
      const lj = lojaMap.get(lanc.loja_id)
      const cnpj = lj?.expand?.empresa_id?.cnpj || 'SEM_CNPJ'

      if (cnpjAlvo && cnpj !== cnpjAlvo) continue

      if (!mapaCnpj.has(cnpj)) {
        mapaCnpj.set(cnpj, { total: 0, qtd: 0, lojas: new Set() })
      }
      const item = mapaCnpj.get(cnpj)!
      item.total += lanc.valor || 0
      item.qtd += 1
      if (lj?.codigo) item.lojas.add(lj.codigo)
    }

    const resultado: ResumoDespesasPorCnpjCompetencia[] = []
    for (const [cnpj, dados] of mapaCnpj.entries()) {
      resultado.push({
        cnpj,
        competencia,
        ano,
        mes,
        totalDespesas: Math.round(dados.total * 100) / 100,
        quantidadeLancamentos: dados.qtd,
        lojasCodigos: Array.from(dados.lojas),
      })
    }

    return resultado
  } catch (err) {
    console.error('Erro ao calcular total de despesas por CNPJ:', err)
    return []
  }
}
