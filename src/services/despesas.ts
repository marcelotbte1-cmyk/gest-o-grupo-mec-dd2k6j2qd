import pb from '@/lib/pocketbase/client'
import type {
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  HistoricoAuditoriaLancamento,
  Loja,
  MarcaDespesa,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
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
  qtd_parcelas?: number
  periodicidade?: string
  intervalo_dias?: number
  parcelas_customizadas?: PreviewParcelaItem[]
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

  // Criação das parcelas (filhas do lançamento)
  const qtdParcelas = Math.min(Math.max(input.qtd_parcelas || 1, 1), 5)
  const parcelasParaGravar: PreviewParcelaItem[] =
    input.parcelas_customizadas && input.parcelas_customizadas.length === qtdParcelas
      ? input.parcelas_customizadas
      : gerarParcelasAutomaticas({
          valorTotal: input.valor,
          qtdParcelas,
          dataPrimeiroVencimento: dataLimpa,
          periodicidade: (input.periodicidade as PeriodicidadeParcelamento) || 'mensal',
          intervaloDias: input.intervalo_dias,
        })

  // Obtém descrição textual se for despesa
  let descTexto = input.observacao?.trim() || ''
  if (!descTexto && input.descricao_id) {
    try {
      const dRecord = await pb.collection('despesas_descricoes').getOne(input.descricao_id)
      descTexto = (dRecord as any).descricao_padronizada || ''
    } catch {
      /* intentionally ignored */
    }
  }

  for (const p of parcelasParaGravar) {
    try {
      await pb.collection('despesas_parcelas').create<DespesaParcela>({
        lancamento_id: criado.id,
        loja_id: input.loja_id,
        tipo: tipoFinal,
        fornecedor_id: input.fornecedor_id || null,
        fornecedor_nome: input.fornecedor_nome?.trim() || '',
        descricao: descTexto || (tipoFinal === 'fornecedor' ? 'Conta de fornecedor' : 'Despesa'),
        numero_parcela: p.numero,
        total_parcelas: p.totalParcelas,
        identificador_parcela: p.identificador,
        valor: p.valor,
        data_vencimento: p.dataVencimento,
        status: p.status || 'Pendente',
        data_pagamento: p.status === 'Paga' ? dataLimpa : null,
        pago_por_id: p.status === 'Paga' ? input.usuario_id || null : null,
        pago_por_nome: p.status === 'Paga' ? input.usuario_nome || '' : '',
        observacao: input.observacao?.trim() || '',
      })
    } catch (errParc) {
      console.warn('Erro ao criar parcela da despesa:', errParc)
    }
  }

  return criado
}

// ==========================================
// FUNÇÕES AUXILIARES DE PARCELAMENTO
// ==========================================

export interface GerarParcelasParams {
  valorTotal: number
  qtdParcelas: number
  dataPrimeiroVencimento: string // "YYYY-MM-DD"
  periodicidade: PeriodicidadeParcelamento
  intervaloDias?: number
}

/**
 * Calcula a data somando N meses ou N dias mantendo formato YYYY-MM-DD
 */
export function somarDataVencimento(
  dataBaseISO: string,
  parcelaIndex: number, // 0 = 1ª parcela, 1 = 2ª, etc.
  periodicidade: PeriodicidadeParcelamento,
  intervaloDias?: number,
): string {
  if (parcelaIndex === 0) return dataBaseISO.slice(0, 10)

  const [anoStr, mesStr, diaStr] = dataBaseISO.slice(0, 10).split('-')
  const diaOriginal = parseInt(diaStr, 10)
  const mesOriginal = parseInt(mesStr, 10) - 1 // 0-based
  const anoOriginal = parseInt(anoStr, 10)

  if (periodicidade === 'personalizado_dias' && intervaloDias && intervaloDias > 0) {
    const dataObj = new Date(anoOriginal, mesOriginal, diaOriginal)
    dataObj.setDate(dataObj.getDate() + parcelaIndex * intervaloDias)
    const y = dataObj.getFullYear()
    const m = String(dataObj.getMonth() + 1).padStart(2, '0')
    const d = String(dataObj.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // Periodicidade mensal: soma N meses ajustando para o último dia caso o mês não tenha o dia
  const targetYear = anoOriginal + Math.floor((mesOriginal + parcelaIndex) / 12)
  const targetMonth = (mesOriginal + parcelaIndex) % 12
  const ultimoDiaDoMes = new Date(targetYear, targetMonth + 1, 0).getDate()
  const targetDay = Math.min(diaOriginal, ultimoDiaDoMes)

  const y = targetYear
  const m = String(targetMonth + 1).padStart(2, '0')
  const d = String(targetDay).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Gera parcelas automáticas dividindo com exatidão e jogando o resto de centavos na última parcela
 */
export function gerarParcelasAutomaticas(params: GerarParcelasParams): PreviewParcelaItem[] {
  const n = Math.min(Math.max(params.qtdParcelas || 1, 1), 5)
  const total = Math.max(params.valorTotal || 0, 0)
  const totalCentavos = Math.round(total * 100)

  const centavosBase = Math.floor(totalCentavos / n)
  const restoCentavos = totalCentavos - centavosBase * n

  const resultado: PreviewParcelaItem[] = []

  for (let i = 1; i <= n; i++) {
    // A última parcela recebe o resto dos centavos para fechar o total exato
    const centavosDestaParcela = i === n ? centavosBase + restoCentavos : centavosBase
    const valorDestaParcela = centavosDestaParcela / 100

    const dataVenc = somarDataVencimento(
      params.dataPrimeiroVencimento,
      i - 1,
      params.periodicidade,
      params.intervaloDias,
    )

    resultado.push({
      numero: i,
      totalParcelas: n,
      identificador: `${i}/${n}`,
      dataVencimento: dataVenc,
      valor: valorDestaParcela,
      status: 'Pendente',
    })
  }

  return resultado
}

// ==========================================
// AGENDA DE PRÓXIMOS PAGAMENTOS (PARCELAS)
// ==========================================

export async function listarParcelasDespesas(filtros?: {
  lojaId?: string
  status?: StatusDespesaParcela
  fornecedorId?: string
}): Promise<DespesaParcela[]> {
  try {
    const parts: string[] = []
    if (filtros?.lojaId && filtros.lojaId !== 'todas') {
      parts.push(`loja_id = '${filtros.lojaId}'`)
    }
    if (filtros?.status) {
      parts.push(`status = '${filtros.status}'`)
    }
    if (filtros?.fornecedorId) {
      parts.push(`fornecedor_id = '${filtros.fornecedorId}'`)
    }
    const filter = parts.length > 0 ? parts.join(' && ') : ''

    return await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
      filter,
      sort: 'data_vencimento',
      expand: 'lancamento_id,loja_id,fornecedor_id',
    })
  } catch (err) {
    console.error('Erro ao listar parcelas de despesas:', err)
    return []
  }
}

export async function listarParcelasPorLancamento(lancamentoId: string): Promise<DespesaParcela[]> {
  try {
    return await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
      filter: `lancamento_id = '${lancamentoId}'`,
      sort: 'numero_parcela',
    })
  } catch (err) {
    console.error('Erro ao listar parcelas por lançamento:', err)
    return []
  }
}

export async function marcarParcelaComoPaga(params: {
  parcelaId: string
  dataPagamento?: string // "YYYY-MM-DD"
  usuarioId?: string
  usuarioNome?: string
}): Promise<DespesaParcela> {
  const dataHoje = params.dataPagamento || new Date().toISOString().slice(0, 10)
  return await pb.collection('despesas_parcelas').update<DespesaParcela>(params.parcelaId, {
    status: 'Paga',
    data_pagamento: dataHoje,
    pago_por_id: params.usuarioId || null,
    pago_por_nome: params.usuarioNome || '',
  })
}

export async function reabrirParcela(parcelaId: string): Promise<DespesaParcela> {
  return await pb.collection('despesas_parcelas').update<DespesaParcela>(parcelaId, {
    status: 'Pendente',
    data_pagamento: null,
    pago_por_id: null,
    pago_por_nome: '',
  })
}

// ==========================================
// TOTAL EM ABERTO POR FORNECEDOR (Módulo de Fornecedores)
// ==========================================

export async function obterTotaisEmAbertoPorFornecedor(): Promise<
  Map<string, { totalEmAberto: number; qtdParcelas: number }>
> {
  const mapa = new Map<string, { totalEmAberto: number; qtdParcelas: number }>()
  try {
    const parcelasPendentes = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
      filter: `status = 'Pendente'`,
    })

    for (const p of parcelasPendentes) {
      if (p.fornecedor_id) {
        const atual = mapa.get(p.fornecedor_id) || { totalEmAberto: 0, qtdParcelas: 0 }
        atual.totalEmAberto += p.valor || 0
        atual.qtdParcelas += 1
        mapa.set(p.fornecedor_id, atual)
      }
    }
  } catch (err) {
    console.error('Erro ao calcular totais em aberto por fornecedor:', err)
  }
  return mapa
}

// ==========================================
// VENCIMENTOS DO DIA (Notificações / Sino do Header)
// ==========================================

export interface ResumoVencimentosDoDia {
  dataHoje: string
  totalValor: number
  quantidade: number
  parcelas: DespesaParcela[]
}

export async function obterVencimentosDoDia(dataRef?: string): Promise<ResumoVencimentosDoDia> {
  const dataHoje = dataRef || new Date().toISOString().slice(0, 10)
  try {
    const parcelas = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
      filter: `status = 'Pendente' && data_vencimento = '${dataHoje}'`,
      sort: 'data_vencimento',
      expand: 'loja_id,fornecedor_id,lancamento_id',
    })

    const totalValor = parcelas.reduce((acc, p) => acc + (p.valor || 0), 0)
    return {
      dataHoje,
      totalValor,
      quantidade: parcelas.length,
      parcelas,
    }
  } catch (err) {
    console.error('Erro ao buscar vencimentos do dia:', err)
    return {
      dataHoje,
      totalValor: 0,
      quantidade: 0,
      parcelas: [],
    }
  }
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
