import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'

// Cache em memória dos IDs de grupos com excluir_dre=true
let cacheGruposExcluidosDre: { ids: string[]; timestamp: number } | null = null

export function invalidarCacheGruposExcluidosDre(): void {
  cacheGruposExcluidosDre = null
}

// Cache curto + deduplicação da consulta pesada de parcelas PAGAS (status='Paga',
// usada pela Grade Dia a Dia, cards DRE e fechamento mês × loja). Sem isso, múltiplos
// efeitos disparam a MESMA consulta em rajada (várias vezes por segundo), saturando o
// rate limit do backend (429 Too Many Requests) e fazendo o POST de salvamento falhar.
// A consulta em voo é compartilhada (Promise única) e o resultado é reutilizado por 30s;
// recargas explícitas pós-mutação chamam invalidarCacheParcelasPagas().
// Cache é chaveado pelo filtro exato da consulta (com ou sem loja específica), para que
// chamadas com lojaId específica também tenham cache + dedup — não só a consulta "todas".
const cacheParcelasPagasPorFiltro = new Map<
  string,
  { dados: DespesaParcela[]; timestamp: number }
>()
const promessasEmVooParcelasPagas = new Map<string, Promise<DespesaParcela[]>>()
const TTL_CACHE_PARCELAS_PAGAS_MS = 30000

export function invalidarCacheParcelasPagas(): void {
  cacheParcelasPagasPorFiltro.clear()
  promessasEmVooParcelasPagas.clear()
  // Limpa também o cache por lançamento (modal de edição): uma mutação de parcelas
  // precisa ser visível na próxima leitura, mesmo dentro do TTL.
  cacheParcelasPorLancamento.clear()
  promessasEmVooParcelasPorLancamento.clear()
}

export async function listarIdsGruposExcluirDre(forcarRecarga = false): Promise<string[]> {
  const agora = Date.now()
  if (
    !forcarRecarga &&
    cacheGruposExcluidosDre &&
    agora - cacheGruposExcluidosDre.timestamp < 30000
  ) {
    return cacheGruposExcluidosDre.ids
  }
  try {
    const res = await comRetry(
      () =>
        pb.collection('despesas_grupos').getFullList<DespesaGrupo>({
          filter: 'excluir_dre = true',
        }),
      2,
      300,
      'despesas_grupos excluir_dre',
    )
    const ids = res.map((g) => g.id)
    cacheGruposExcluidosDre = { ids, timestamp: agora }
    return ids
  } catch (err) {
    console.error('Erro ao buscar grupos com excluir_dre:', err)
    return cacheGruposExcluidosDre?.ids || []
  }
}

/**
 * Normaliza o segmento ou código da loja para o nome canônico de marca
 */
export interface MesDisponivelItem {
  chave: string // "YYYY-MM"
  label: string // "Jan/26"
  ano: number
  mes: number
}

export const MESES_ABREV_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
]

/**
 * Gera os meses disponíveis para o filtro de competências a partir de Jan/2026 em ordem cronológica.
 * Ex.: 2026-01 ("Jan/26") até 2026-12 ("Dez/26") mais o ano seguinte INTEIRO, para permitir
 * lançamentos com data futura (a lista é só filtro: meses distantes demais não atrapalham).
 */
export function gerarMesesDisponiveisDesde2026(): MesDisponivelItem[] {
  const anoAtual = new Date().getFullYear()
  const anoFim = Math.max(2026, anoAtual + 1)
  const lista: MesDisponivelItem[] = []
  for (let ano = 2026; ano <= anoFim; ano++) {
    for (let mes = 1; mes <= 12; mes++) {
      const mesNum = String(mes).padStart(2, '0')
      const chave = `${ano}-${mesNum}`
      const label = `${MESES_ABREV_PT[mes - 1]}/${String(ano).slice(-2)}`
      lista.push({ chave, label, ano, mes })
    }
  }
  return lista
}

/**
 * Converte valor digitado ou armazenado em formato pt-BR ou número puro para number seguro.
 * Exemplos:
 *  - "1.500,50" -> 1500.5
 *  - "1500.50"  -> 1500.5
 *  - "1500,50"  -> 1500.5
 *  - 1500.5     -> 1500.5
 */
export function normalizarValorPtBR(valor: string | number | null | undefined): number {
  if (valor === null || valor === undefined) return 0
  if (typeof valor === 'number') {
    return isNaN(valor) ? 0 : valor
  }
  const limpo = String(valor).trim()
  if (!limpo) return 0

  // Se tiver vírgula (padrão pt-BR com ou sem pontos de milhar, ex: "1.500,50" ou "1500,50")
  if (limpo.includes(',')) {
    const num = parseFloat(limpo.replace(/\./g, '').replace(',', '.'))
    return isNaN(num) ? 0 : num
  }

  // Se não tem vírgula, pode ser número puro "1500.50" ou inteiro "1500"
  const num = parseFloat(limpo)
  return isNaN(num) ? 0 : num
}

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
    const filters: string[] = ['ativo = true']
    if (marcaFiltro && marcaFiltro !== 'Todas') {
      filters.push(`(marca = '${marcaFiltro}' || marca = 'Todas')`)
    }
    const filter = filters.join(' && ')
    const lista = await pb.collection('despesas_grupos').getFullList<DespesaGrupo>({
      filter,
      sort: 'nome',
    })
    return [...lista].sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' }),
    )
  } catch (err) {
    console.error('Erro ao listar grupos de despesas:', err)
    return []
  }
}

export async function criarDespesaGrupo(dados: Partial<DespesaGrupo>): Promise<DespesaGrupo> {
  invalidarCacheGruposExcluidosDre()
  return await pb.collection('despesas_grupos').create<DespesaGrupo>({
    nome: dados.nome?.trim(),
    marca: dados.marca || 'Cacau Show',
    ativo: dados.ativo ?? true,
    ordem: dados.ordem ?? 0,
    observacoes: dados.observacoes?.trim() || '',
    excluir_dre: dados.excluir_dre ?? false,
  })
}

export async function atualizarDespesaGrupo(
  id: string,
  dados: Partial<DespesaGrupo>,
): Promise<DespesaGrupo> {
  invalidarCacheGruposExcluidosDre()
  return await pb.collection('despesas_grupos').update<DespesaGrupo>(id, dados)
}

export async function excluirDespesaGrupo(id: string): Promise<boolean> {
  try {
    invalidarCacheGruposExcluidosDre()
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

export async function listarDespesasDescricoes(
  grupoId?: string,
  apenasAtivas: boolean = true,
): Promise<DespesaDescricao[]> {
  try {
    const parts: string[] = []
    if (apenasAtivas) parts.push('ativo = true')
    if (grupoId) parts.push(`grupo_id = '${grupoId}'`)
    const filter = parts.join(' && ')
    const lista = await pb.collection('despesas_descricoes').getFullList<DespesaDescricao>({
      filter,
      sort: 'descricao_padronizada',
      expand: 'grupo_id',
    })
    return [...lista].sort((a, b) =>
      (a.descricao_padronizada || '').localeCompare(b.descricao_padronizada || '', 'pt-BR', {
        sensitivity: 'base',
      }),
    )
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

export async function listarDespesasFornecedores(
  apenasAtivos: boolean = true,
): Promise<DespesaFornecedor[]> {
  try {
    const filter = apenasAtivos ? 'ativo = true' : ''
    const lista = await pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>({
      filter,
      sort: 'nome_padronizado',
    })
    return [...lista].sort((a, b) =>
      (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR', {
        sensitivity: 'base',
      }),
    )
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

/**
 * Normaliza um nome de fornecedor para comparação dedup: minúsculas, sem acentos,
 * espaços colapsados (ex: 'PADARIA REIS' === 'Padaria Reis' === 'padaria  reis')
 */
function chaveNormalizadaFornecedor(nome: string): string {
  return (nome || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * AUTO-CADASTRO de fornecedor digitado livremente em lançamento (padrão do cartão da
 * empresa): procura em despesas_fornecedores por nome normalizado (case-insensitive,
 * sem acentos); se não existir, cria com Title Case (conectivos minúsculos), marca da
 * loja e loja da lançamento; se já existir mas sem vínculo com a loja/marca, adiciona.
 * Lança erro em falha de rede/validação (o chamador decide continuar ou abortar).
 */
export async function obterOuCriarFornecedorDespesaPorNome(
  nome: string,
  loja: Loja | null | undefined,
): Promise<DespesaFornecedor | null> {
  const nomeLimpo = (nome || '').trim()
  if (!nomeLimpo || !loja) return null

  const nomePadronizado = capitalizarTitulo(nomeLimpo)
  const marcaLoja = identificarMarcaLoja(loja)
  const siglaLoja = normalizarCodigoLojaParaSigla(loja.codigo)
  const chaveBusca = chaveNormalizadaFornecedor(nomePadronizado)

  try {
    const existentes = await comRetry(
      () => pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>(),
      2,
      300,
      'despesas_fornecedores (auto-cadastro)',
    )
    const existente = existentes.find(
      (f) => chaveNormalizadaFornecedor(f.nome_padronizado) === chaveBusca,
    )
    if (existente) {
      // Enriquecer vínculos se o cadastro antigo não cobrir a loja/marca atual
      const marcasNorm = normalizarArrayStrings(existente.marcas)
      const lojasNorm = normalizarArrayStrings(existente.lojas_codigos)
      const precisaMarca =
        marcasNorm.length === 0 ||
        !marcasNorm.some((m) => {
          const nm = m.trim().toLowerCase()
          return nm === 'todas' || nm.includes(marcaLoja.toLowerCase().split(' ')[0])
        })
      const precisaLoja =
        lojasNorm.length === 0 ||
        !lojasNorm.some((c) => normalizarCodigoLojaParaSigla(c) === siglaLoja)

      if (precisaMarca || precisaLoja) {
        const novasMarcas = precisaMarca ? [...marcasNorm, marcaLoja] : marcasNorm
        const novasLojas = precisaLoja ? [...lojasNorm, siglaLoja] : lojasNorm
        try {
          return await pb
            .collection('despesas_fornecedores')
            .update<DespesaFornecedor>(existente.id, {
              marcas: Array.from(new Set(novasMarcas)),
              lojas_codigos: Array.from(new Set(novasLojas)),
            })
        } catch (eUpd) {
          console.warn('Aviso ao enriquecer vínculos do fornecedor existente:', eUpd)
          return existente
        }
      }
      return existente
    }

    return await pb.collection('despesas_fornecedores').create<DespesaFornecedor>({
      nome_padronizado: nomePadronizado,
      marcas: [marcaLoja],
      lojas_codigos: siglaLoja ? [siglaLoja] : [],
      ativo: true,
      observacoes: 'Cadastro automático ao lançar CMV com fornecedor digitado',
    })
  } catch (err: any) {
    // Corrida: outro usuário criou o mesmo fornecedor entre a busca e o insert
    if (err?.status === 400 || String(err).includes('UNIQUE')) {
      try {
        const existentes = await pb
          .collection('despesas_fornecedores')
          .getFullList<DespesaFornecedor>()
        return (
          existentes.find((f) => chaveNormalizadaFornecedor(f.nome_padronizado) === chaveBusca) ||
          null
        )
      } catch {
        return null
      }
    }
    console.warn('Erro ao auto-cadastrar fornecedor de despesas:', err)
    return null
  }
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
  classificacao?: ClassificacaoDespesa // 'CMV' | 'Despesa'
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
  rateio_id?: string
}

/**
 * Lista todos os lançamentos que pertencem ao mesmo lote de rateio
 * (mesmo rateio_id), incluindo o próprio lançamento informado.
 */
export async function listarLancamentosPorRateioId(rateioId: string): Promise<DespesaLancamento[]> {
  const idLimpo = (rateioId || '').trim()
  if (!idLimpo) return []
  try {
    return await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
      filter: `rateio_id = '${idLimpo}'`,
      sort: 'created',
      expand: 'loja_id,grupo_id,descricao_id,fornecedor_id',
    })
  } catch (err) {
    console.error('Erro ao listar lançamentos do rateio:', err)
    return []
  }
}

export async function listarLancamentosDespesas(
  competencia?: string | string[],
  lojaId?: string,
  tipoFiltro?: TipoDespesaLancamento,
  classificacaoFiltro?: ClassificacaoDespesa,
): Promise<DespesaLancamento[]> {
  try {
    const filters: string[] = []
    if (Array.isArray(competencia)) {
      if (competencia.length > 0) {
        const orComps = competencia.map((c) => `competencia = '${c}'`).join(' || ')
        filters.push(`(${orComps})`)
      } else {
        filters.push(`id = '__nenhum__'`)
      }
    } else if (competencia) {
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
    if (classificacaoFiltro) {
      filters.push(`classificacao = '${classificacaoFiltro}'`)
    }
    const filter = filters.length > 0 ? filters.join(' && ') : ''

    const lista = await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
      filter,
      sort: '-created',
      expand: 'loja_id,grupo_id,descricao_id,fornecedor_id',
    })

    // Backfill defensivo de expand/descrições/fornecedores caso faltem no expand
    // Coleta IDs que precisam de enriquecimento
    const missingFornIds = new Set<string>()
    const missingDescIds = new Set<string>()

    for (const item of lista) {
      if (item.fornecedor_id && (!item.expand?.fornecedor_id || !item.fornecedor_nome)) {
        missingFornIds.add(item.fornecedor_id)
      }
      if (item.descricao_id && !item.expand?.descricao_id) {
        missingDescIds.add(item.descricao_id)
      }
    }

    const mapaForn = new Map<string, DespesaFornecedor>()
    const mapaDesc = new Map<string, DespesaDescricao>()

    if (missingFornIds.size > 0) {
      try {
        const forns = await pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>()
        for (const f of forns) mapaForn.set(f.id, f)
      } catch (eForn) {
        console.warn('Aviso ao carregar fornecedores auxiliares:', eForn)
      }
    }

    if (missingDescIds.size > 0) {
      try {
        const descs = await pb.collection('despesas_descricoes').getFullList<DespesaDescricao>({
          expand: 'grupo_id',
        })
        for (const d of descs) mapaDesc.set(d.id, d)
      } catch (eDesc) {
        console.warn('Aviso ao carregar descrições auxiliares:', eDesc)
      }
    }

    for (const item of lista) {
      if (item.fornecedor_id && mapaForn.has(item.fornecedor_id)) {
        const f = mapaForn.get(item.fornecedor_id)!
        if (!item.expand) item.expand = {}
        if (!item.expand.fornecedor_id) item.expand.fornecedor_id = f
        if (!item.fornecedor_nome) item.fornecedor_nome = f.nome_padronizado
      }
      if (item.descricao_id && mapaDesc.has(item.descricao_id)) {
        const d = mapaDesc.get(item.descricao_id)!
        if (!item.expand) item.expand = {}
        if (!item.expand.descricao_id) item.expand.descricao_id = d
      }
    }

    return lista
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

  const classificacaoFinal: ClassificacaoDespesa =
    input.classificacao || (tipoFinal === 'fornecedor' ? 'CMV' : 'Despesa')

  const labelTipo = `${tipoFinal === 'fornecedor' ? 'fornecedor' : 'despesa'} [${classificacaoFinal}]`

  if (input.id) {
    // Edição com trilha de auditoria
    const atual = await pb.collection('despesas_lancamentos').getOne<DespesaLancamento>(input.id)

    const historicoAtual = Array.isArray(atual.historico_auditoria)
      ? [...atual.historico_auditoria]
      : []

    const valorMudou = Math.abs((atual.valor || 0) - input.valor) >= 0.005
    const lojaMudou = (atual.loja_id || '') !== (input.loja_id || '')
    const fornecedorMudou =
      (atual.fornecedor_id || null) !== (input.fornecedor_id || null) ||
      (atual.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim()
    const classificacaoMudou = (atual.classificacao || '') !== classificacaoFinal
    const tipoMudou = (atual.tipo || '') !== tipoFinal

    const entradaAuditoria: HistoricoAuditoriaLancamento = {
      data: agoraIso,
      usuario_id: input.usuario_id,
      usuario_nome: input.usuario_nome,
      valor_anterior: atual.valor,
      valor_novo: input.valor,
      acao: 'edicao',
      detalhes:
        input.motivo_auditoria ||
        (lojaMudou
          ? `Loja de ${labelTipo} alterada de ${atual.loja_id} para ${input.loja_id}`
          : `Valor de ${labelTipo} alterado de R$ ${atual.valor.toFixed(2)} para R$ ${input.valor.toFixed(2)}`),
    }
    historicoAtual.push(entradaAuditoria)

    // Também registra na auditoria geral
    try {
      const userAuditId =
        input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

      if (userAuditId) {
        await pb.collection('auditoria').create({
          usuario_id: userAuditId,
          entidade: 'despesas_lancamentos',
          registro_id: input.id,
          campo: lojaMudou ? 'loja_id' : valorMudou ? 'valor' : 'edicao',
          valor_anterior: lojaMudou ? String(atual.loja_id) : String(atual.valor),
          valor_novo: lojaMudou ? String(input.loja_id) : String(input.valor),
          justificativa:
            input.motivo_auditoria ||
            `Edição de ${labelTipo} em ${competencia} por ${input.usuario_nome || 'usuário'}`,
        })
      }
    } catch (e) {
      console.warn('Aviso ao registrar auditoria geral:', e)
    }

    // Buscar SEMPRE as parcelas existentes para sincronizar vencimento (se a data mudou),
    // reprecificar valor (se o valor mudou) e propagar ATRIBUIÇÃO (loja/fornecedor/classificação/tipo)
    // para TODAS as parcelas do lançamento, INCLUSIVE as 'Paga'.
    // Imutáveis em parcela 'Paga' continuam: valor, data_vencimento, data_pagamento e status.
    let parcelasAtualizadasRetorno: DespesaParcela[] = []
    let qtdParcelasReais = 0
    const dataAnteriorLimpa = (atual.data || '').trim().slice(0, 10)
    const dataMudou = dataAnteriorLimpa && dataAnteriorLimpa !== dataLimpa
    const deltaDias = dataMudou ? calcularDeltaDias(dataLimpa, dataAnteriorLimpa) : 0

    try {
      const parcelasExistentes = await listarParcelasPorLancamento(input.id)
      qtdParcelasReais = parcelasExistentes.length
      const parcelasPendentes = parcelasExistentes.filter((p) => p.status === 'Pendente')

      // Verifica se qualquer parcela existente (Pendente ou Paga) diverge em atribuição do input
      // (autorrepara casos já divergentes, mesmo sem alteração de campos no lançamento pai)
      const algumaParcelaDivergeAtribuicao = parcelasExistentes.some(
        (p) =>
          (p.loja_id || '') !== (input.loja_id || '') ||
          (p.fornecedor_id || null) !== (input.fornecedor_id || null) ||
          (p.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim() ||
          (p.classificacao || '') !== classificacaoFinal ||
          (p.tipo || '') !== tipoFinal,
      )

      const dispararSincronizacao =
        (parcelasPendentes.length > 0 && (valorMudou || (dataMudou && deltaDias !== 0))) ||
        lojaMudou ||
        fornecedorMudou ||
        classificacaoMudou ||
        tipoMudou ||
        algumaParcelaDivergeAtribuicao

      if (parcelasExistentes.length > 0 && dispararSincronizacao) {
        // Se o valor mudou, calcula a reprecificação apenas das pendentes
        const reprecificadas =
          valorMudou && parcelasPendentes.length > 0
            ? calcularReprecificacaoParcelasPendentes(parcelasPendentes, input.valor)
            : []
        const mapaNovosValores = new Map(reprecificadas.map((r) => [r.id, r.valorNovo]))

        // Mapeia atualizações para parcelas pendentes e pagas
        const mudancasParcelas: Array<{
          parcela: DespesaParcela
          payload: Partial<DespesaParcela>
          vencimentoAnterior?: string
          vencimentoNovo?: string
          valorAnterior?: number
          valorNovo?: number
          pagamentoAnterior?: string
          pagamentoNovo?: string
          ehPaga: boolean
          lojaAnterior?: string
          lojaNova?: string
        }> = []

        for (const p of parcelasExistentes) {
          const ehPaga = p.status === 'Paga'

          // Payload de ATRIBUIÇÃO (centro de custo) comum a todas
          const payload: any = {
            tipo: tipoFinal,
            classificacao: classificacaoFinal,
            loja_id: input.loja_id,
            fornecedor_id: input.fornecedor_id || null,
            fornecedor_nome: input.fornecedor_nome?.trim() || '',
          }

          let mudouCampo = false
          let vAnterior: number | undefined
          let vNovo: number | undefined
          let vencAnt: string | undefined
          let vencNov: string | undefined

          // Se for Pendente, aplica também reprecificação de valor e deslocamento de vencimento
          if (!ehPaga) {
            if (valorMudou && mapaNovosValores.has(p.id)) {
              vAnterior = p.valor || 0
              vNovo = mapaNovosValores.get(p.id)!
              payload.valor = vNovo
              mudouCampo = true
            }

            if (dataMudou && deltaDias !== 0 && p.data_vencimento) {
              vencAnt = p.data_vencimento.slice(0, 10)
              vencNov = somarDiasISO(vencAnt, deltaDias)
              payload.data_vencimento = vencNov
              mudouCampo = true
            }
          }

          // PAGA: propaga SOMENTE a data de pagamento pelo mesmo delta da data do
          // lançamento (autorização explícita do usuário: data de parcela Paga é
          // editável; valor, status e data de vencimento permanecem imutáveis). Sem
          // data de pagamento gravada, nada é inventado.
          let pagAnt: string | undefined
          let pagNov: string | undefined
          if (ehPaga && dataMudou && deltaDias !== 0 && p.data_pagamento) {
            pagAnt = p.data_pagamento.slice(0, 10)
            pagNov = somarDiasISO(pagAnt, deltaDias)
            if (pagNov !== pagAnt) {
              payload.data_pagamento = pagNov
              mudouCampo = true
            }
          }

          // Se loja, fornecedor, classificação ou tipo divergirem da parcela existente
          const divergeLoja = (p.loja_id || '') !== (input.loja_id || '')
          const divergeFornecedor =
            (p.fornecedor_id || null) !== (input.fornecedor_id || null) ||
            (p.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim()
          const divergeClassificacao = (p.classificacao || '') !== classificacaoFinal
          const divergeTipo = (p.tipo || '') !== tipoFinal

          if (divergeLoja || divergeFornecedor || divergeClassificacao || divergeTipo) {
            mudouCampo = true
          }

          if (mudouCampo) {
            mudancasParcelas.push({
              parcela: p,
              payload,
              vencimentoAnterior: vencAnt,
              vencimentoNovo: vencNov,
              valorAnterior: vAnterior,
              valorNovo: vNovo,
              ehPaga,
              pagamentoAnterior: pagAnt,
              pagamentoNovo: pagNov,
              lojaAnterior: p.loja_id || '',
              lojaNova: input.loja_id || '',
            })
          }
        }

        if (mudancasParcelas.length > 0) {
          try {
            const batch = pb.createBatch()
            for (const item of mudancasParcelas) {
              batch.collection('despesas_parcelas').update(item.parcela.id, item.payload)
            }
            const batchRes = await batch.send()
            for (const item of batchRes) {
              if ((item as any)?.body) {
                parcelasAtualizadasRetorno.push((item as any).body as DespesaParcela)
              }
            }
          } catch (errBatch) {
            console.warn(
              'Erro ao atualizar parcelas via batch, usando fallback individual:',
              errBatch,
            )
            for (const item of mudancasParcelas) {
              try {
                const at = await pb
                  .collection('despesas_parcelas')
                  .update<DespesaParcela>(item.parcela.id, item.payload)
                parcelasAtualizadasRetorno.push(at)
              } catch (errSingle) {
                console.error(`Erro ao atualizar parcela ${item.parcela.id}:`, errSingle)
              }
            }
          }

          // Se o batch retornou menos que o total, mescla com as existentes atualizadas
          if (parcelasAtualizadasRetorno.length < mudancasParcelas.length) {
            const mapaAtualizadas = new Map(parcelasAtualizadasRetorno.map((p) => [p.id, p]))
            parcelasAtualizadasRetorno = mudancasParcelas.map((m) => {
              if (mapaAtualizadas.has(m.parcela.id)) {
                return mapaAtualizadas.get(m.parcela.id)!
              }
              return { ...m.parcela, ...m.payload } as DespesaParcela
            })
          }

          // Auditoria de mudança de data de vencimento (apenas pendentes)
          const mudancasData = mudancasParcelas.filter(
            (m) => !m.ehPaga && m.vencimentoAnterior && m.vencimentoNovo,
          )
          if (mudancasData.length > 0) {
            const detalhesVenc = mudancasData
              .map(
                (m) =>
                  `parcela ${m.parcela.identificador_parcela || m.parcela.numero_parcela || m.parcela.id}: vencimento de ${m.vencimentoAnterior} para ${m.vencimentoNovo}`,
              )
              .join('; ')

            const entradaAuditoriaData: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              data_anterior: dataAnteriorLimpa,
              data_nova: dataLimpa,
              acao: 'edicao',
              detalhes: `Vencimento de parcelas pendentes ajustado (${mudancasData.length} parcela(s), delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesVenc}`,
            }
            historicoAtual.push(entradaAuditoriaData)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'data_vencimento_parcelas_pendentes',
                  valor_anterior: dataAnteriorLimpa,
                  valor_novo: dataLimpa,
                  justificativa:
                    input.motivo_auditoria ||
                    `Ajuste de vencimento de ${mudancasData.length} parcela(s) pendente(s) após alteração da data do lançamento de ${dataAnteriorLimpa} para ${dataLimpa} (delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesVenc}`,
                })
              }
            } catch (eDataAud) {
              console.warn('Aviso ao registrar auditoria de parcelas data:', eDataAud)
            }
          }

          // Auditoria da mudança de data de pagamento das parcelas PAGAS (só a data)
          const mudancasPagasData = mudancasParcelas.filter(
            (m) => m.ehPaga && m.pagamentoAnterior && m.pagamentoNovo,
          )
          if (mudancasPagasData.length > 0) {
            const detalhesPagasData = mudancasPagasData
              .map(
                (m) =>
                  `parcela ${m.parcela.identificador_parcela || m.parcela.numero_parcela || m.parcela.id}: pagamento de ${m.pagamentoAnterior} para ${m.pagamentoNovo}`,
              )
              .join('; ')

            const entradaAuditoriaPagasData: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              data_anterior: dataAnteriorLimpa,
              data_nova: dataLimpa,
              acao: 'edicao',
              detalhes: `Data de pagamento de parcelas Pagas reposicionada (${mudancasPagasData.length} parcela(s), delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesPagasData} (valor e status preservados)`,
            }
            historicoAtual.push(entradaAuditoriaPagasData)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'data_pagamento_parcelas_pagas',
                  valor_anterior: dataAnteriorLimpa,
                  valor_novo: dataLimpa,
                  justificativa:
                    input.motivo_auditoria ||
                    `Reposicionamento da data de pagamento de ${mudancasPagasData.length} parcela(s) Paga(s) após alteração da data do lançamento de ${dataAnteriorLimpa} para ${dataLimpa} (delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesPagasData} — valor e status preservados`,
                })
              }
            } catch (ePagasDataAud) {
              console.warn(
                'Aviso ao registrar auditoria de data de pagamento das pagas:',
                ePagasDataAud,
              )
            }
          }

          // Auditoria de reprecificação (se valor mudou)
          if (valorMudou && reprecificadas.length > 0) {
            const detalhesReprecificacao = reprecificadas
              .map(
                (r) =>
                  `parcela ${r.id}: de R$ ${r.valorAnterior.toFixed(2)} para R$ ${r.valorNovo.toFixed(2)}`,
              )
              .join('; ')

            const entradaAuditoriaParcelas: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              valor_anterior: atual.valor,
              valor_novo: input.valor,
              acao: 'edicao',
              detalhes: `Parcelas pendentes reprecificadas (${reprecificadas.length} parcela(s)): ${detalhesReprecificacao}`,
            }
            historicoAtual.push(entradaAuditoriaParcelas)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'valor_parcelas_pendentes',
                  valor_anterior: String(atual.valor),
                  valor_novo: String(input.valor),
                  justificativa: `Reprecificação automática de ${reprecificadas.length} parcela(s) pendente(s) após edição do valor do lançamento para R$ ${input.valor.toFixed(2)} por ${input.usuario_nome || 'usuário'}: ${detalhesReprecificacao}`,
                })
              }
            } catch (eParcAud) {
              console.warn('Aviso ao registrar auditoria de parcelas reprecificadas:', eParcAud)
            }
          }

          // Auditoria de mudança de loja / fornecedor / classificação / tipo nas parcelas PENDENTES
          const mudancasPendentes = mudancasParcelas.filter((m) => !m.ehPaga)
          if (
            mudancasPendentes.length > 0 &&
            (lojaMudou ||
              fornecedorMudou ||
              classificacaoMudou ||
              tipoMudou ||
              algumaParcelaDivergeAtribuicao)
          ) {
            const motivosLojas: string[] = []
            if (lojaMudou || mudancasPendentes.some((m) => m.lojaAnterior !== m.lojaNova))
              motivosLojas.push(`loja alterada para ${input.loja_id}`)
            if (fornecedorMudou)
              motivosLojas.push(
                `fornecedor alterado para ${input.fornecedor_nome || input.fornecedor_id || 'vazio'}`,
              )
            if (classificacaoMudou)
              motivosLojas.push(`classificação alterada para ${classificacaoFinal}`)
            if (tipoMudou) motivosLojas.push(`tipo alterado para ${tipoFinal}`)
            const textoMudanca = motivosLojas.join(', ')

            const entradaAuditoriaLoja: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              acao: 'edicao',
              detalhes: `Parcelas pendentes sincronizadas (${mudancasPendentes.length} parcela(s)): ${textoMudanca}`,
            }
            historicoAtual.push(entradaAuditoriaLoja)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: lojaMudou
                    ? 'loja_id_parcelas_pendentes'
                    : 'sincronizacao_parcelas_pendentes',
                  valor_anterior: String(atual.loja_id || ''),
                  valor_novo: String(input.loja_id || ''),
                  justificativa: `Sincronização de ${mudancasPendentes.length} parcela(s) pendente(s) após edição do lançamento: ${textoMudanca} por ${input.usuario_nome || 'usuário'}`,
                })
              }
            } catch (eLojaAud) {
              console.warn('Aviso ao registrar auditoria de parcelas loja/fornecedor:', eLojaAud)
            }
          }

          // Auditoria explícita das parcelas PAGAS alteradas em atribuição
          const mudancasPagas = mudancasParcelas.filter((m) => m.ehPaga)
          if (mudancasPagas.length > 0) {
            const detalhesPagas = mudancasPagas
              .map((m) => {
                const rotuloParc =
                  m.parcela.identificador_parcela ||
                  (m.parcela.numero_parcela
                    ? `${m.parcela.numero_parcela}/${m.parcela.total_parcelas || 1}`
                    : m.parcela.id)
                const partesAtr: string[] = []
                if (m.lojaAnterior !== m.lojaNova) {
                  partesAtr.push(`loja de ${m.lojaAnterior || 'vazia'} para ${m.lojaNova}`)
                }
                if (
                  (m.parcela.fornecedor_id || null) !== (input.fornecedor_id || null) ||
                  (m.parcela.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim()
                ) {
                  partesAtr.push(
                    `fornecedor para ${input.fornecedor_nome || input.fornecedor_id || 'vazio'}`,
                  )
                }
                if ((m.parcela.classificacao || '') !== classificacaoFinal) {
                  partesAtr.push(
                    `classificação de ${m.parcela.classificacao || 'vazia'} para ${classificacaoFinal}`,
                  )
                }
                if ((m.parcela.tipo || '') !== tipoFinal) {
                  partesAtr.push(`tipo de ${m.parcela.tipo || 'vazio'} para ${tipoFinal}`)
                }
                return `parcela ${rotuloParc}: ${partesAtr.join(', ')}`
              })
              .join('; ')

            const entradaAuditoriaPagas: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              acao: 'edicao',
              detalhes: `Parcelas pagas atualizadas em atribuição (${mudancasPagas.length} parcela(s)): ${detalhesPagas}`,
            }
            historicoAtual.push(entradaAuditoriaPagas)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'atribuicao_parcelas_pagas',
                  valor_anterior: String(atual.loja_id || ''),
                  valor_novo: String(input.loja_id || ''),
                  justificativa: `Propagação de atribuição para ${mudancasPagas.length} parcela(s) Paga(s): ${detalhesPagas} por ${input.usuario_nome || 'usuário'}`,
                })
              }
            } catch (ePagasAud) {
              console.warn('Aviso ao registrar auditoria de parcelas pagas:', ePagasAud)
            }
          }
        }
      }
    } catch (errParcs) {
      console.error('Erro ao reprocessar parcelas na edição:', errParcs)
    }

    // Nunca zerar qtd_parcelas no cabeçalho: deriva do total REAL de parcelas em
    // despesas_parcelas; só cai para o input/cabeçalho anterior quando não há parcelas.
    const qtdParcelasEdicao = Math.min(
      Math.max(
        qtdParcelasReais || (input as any).qtd_parcelas || (atual as any).qtd_parcelas || 1,
        1,
      ),
      6,
    )

    const atualizado = await pb
      .collection('despesas_lancamentos')
      .update<DespesaLancamento>(input.id, {
        tipo: tipoFinal,
        classificacao: classificacaoFinal,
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
        rateio_id: input.rateio_id?.trim() || '',
        qtd_parcelas: qtdParcelasEdicao,
        periodicidade:
          qtdParcelasReais > 1
            ? (input.periodicidade as string) || (atual as any).periodicidade || 'mensal'
            : (input.periodicidade as string) || (atual as any).periodicidade || '',
        intervalo_dias: (input as any).intervalo_dias ?? (atual as any).intervalo_dias ?? null,
        atualizado_por_id: input.usuario_id || null,
        atualizado_por_nome: input.usuario_nome || '',
        historico_auditoria: historicoAtual,
      })

    return {
      ...atualizado,
      parcelasGeradas:
        parcelasAtualizadasRetorno.length > 0 ? parcelasAtualizadasRetorno : undefined,
    } as DespesaLancamento & { parcelasGeradas?: DespesaParcela[] }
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

  const qtdParcelasFinal = Math.min(Math.max(input.qtd_parcelas || 1, 1), 6)
  const periodicidadeFinal =
    qtdParcelasFinal > 1
      ? (input.periodicidade as string) || 'mensal'
      : (input.periodicidade as string) || ''

  const criado = await pb.collection('despesas_lancamentos').create<DespesaLancamento>({
    tipo: tipoFinal,
    classificacao: classificacaoFinal,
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
    rateio_id: input.rateio_id?.trim() || '',
    qtd_parcelas: qtdParcelasFinal,
    periodicidade: periodicidadeFinal,
    intervalo_dias: (input as any).intervalo_dias ?? null,
    criado_por_id: input.usuario_id || null,
    criado_por_nome: input.usuario_nome || '',
    atualizado_por_id: input.usuario_id || null,
    atualizado_por_nome: input.usuario_nome || '',
    historico_auditoria: [entradaAuditoria],
  })

  try {
    const userAuditId = input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

    if (userAuditId) {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'despesas_lancamentos',
        registro_id: criado.id,
        campo: 'valor',
        valor_anterior: '0',
        valor_novo: String(input.valor),
        justificativa: `Criação de ${labelTipo} em ${dataLimpa} (competência ${competencia}) por ${input.usuario_nome || 'usuário'}`,
      })
    }
  } catch {
    /* intentionally ignored */
  }

  // Criação das parcelas (filhas do lançamento)
  const parcelasParaGravar: PreviewParcelaItem[] =
    input.parcelas_customizadas && input.parcelas_customizadas.length === qtdParcelasFinal
      ? input.parcelas_customizadas
      : gerarParcelasAutomaticas({
          valorTotal: input.valor,
          qtdParcelas: qtdParcelasFinal,
          dataPrimeiroVencimento: dataLimpa,
          periodicidade: (input.periodicidade as PeriodicidadeParcelamento) || 'mensal',
          intervaloDias: input.intervalo_dias,
        })
  // Nunca gravar cabeçalho menor que o total REAL de parcelas geradas
  const qtdParcelas = Math.max(qtdParcelasFinal, parcelasParaGravar.length, 1)
  const periodicidadeGravacao = ((input.periodicidade as string) || 'mensal') as string
  const intervaloDiasGravacao = (input as any).intervalo_dias ?? null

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

  // Gravação em lote (batch) das parcelas geradas
  const parcelasCriadas: DespesaParcela[] = []
  try {
    const batch = pb.createBatch()
    for (const p of parcelasParaGravar) {
      batch.collection('despesas_parcelas').create({
        lancamento_id: criado.id,
        loja_id: input.loja_id,
        tipo: tipoFinal,
        classificacao: classificacaoFinal,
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
    }
    const batchRes = await batch.send()
    for (const item of batchRes) {
      if ((item as any)?.body) {
        parcelasCriadas.push((item as any).body as DespesaParcela)
      }
    }
  } catch (errBatch) {
    console.warn('Erro ao criar parcelas via batch, tentando fallback individual:', errBatch)
    for (const p of parcelasParaGravar) {
      try {
        const criada = await pb.collection('despesas_parcelas').create<DespesaParcela>({
          lancamento_id: criado.id,
          loja_id: input.loja_id,
          tipo: tipoFinal,
          classificacao: classificacaoFinal,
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
        parcelasCriadas.push(criada)
      } catch (errParc) {
        console.warn('Erro ao criar parcela da despesa (fallback):', errParc)
      }
    }
  }

  // Cabeçalho nunca diverge do total real de parcelas: regrava qtd_parcelas/periodicidade/
  // intervalo_dias derivados das parcelas efetivamente criadas.
  if (parcelasCriadas.length !== (criado as any).qtd_parcelas) {
    try {
      await pb.collection('despesas_lancamentos').update(criado.id, {
        qtd_parcelas: parcelasCriadas.length,
        periodicidade: parcelasCriadas.length > 1 ? periodicidadeGravacao : '',
        intervalo_dias: parcelasCriadas.length > 1 ? intervaloDiasGravacao : null,
      })
    } catch (eHeaderFix) {
      console.warn('Aviso ao regravar qtd_parcelas no cabeçalho:', eHeaderFix)
    }
  }

  return {
    ...criado,
    qtd_parcelas: parcelasCriadas.length || qtdParcelasFinal,
    periodicidade: parcelasCriadas.length > 1 ? periodicidadeGravacao : '',
    parcelasGeradas: parcelasCriadas,
  } as DespesaLancamento & { parcelasGeradas?: DespesaParcela[] }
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
/**
 * Converte string YYYY-MM-DD em Date UTC à meia-noite (evita problemas de timezone).
 */
export function parseDataISOUtc(dataISO: string): Date {
  const [ano, mes, dia] = dataISO.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1))
}

/**
 * Formata Date UTC para YYYY-MM-DD.
 */
export function formatarDataISOUtc(d: Date): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dia = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${dia}`
}

/**
 * Calcula a diferença em dias corridos entre duas datas YYYY-MM-DD (dataNova - dataAnterior).
 */
export function calcularDeltaDias(dataNovaISO: string, dataAnteriorISO: string): number {
  const dNova = parseDataISOUtc(dataNovaISO)
  const dAnt = parseDataISOUtc(dataAnteriorISO)
  const diffMs = dNova.getTime() - dAnt.getTime()
  return Math.round(diffMs / (1000 * 60 * 60 * 24))
}

/**
 * Adiciona deltaDias a uma data YYYY-MM-DD retornando YYYY-MM-DD em UTC.
 */
export function somarDiasISO(dataISO: string, deltaDias: number): string {
  if (!deltaDias) return dataISO.slice(0, 10)
  const d = parseDataISOUtc(dataISO)
  d.setUTCDate(d.getUTCDate() + deltaDias)
  return formatarDataISOUtc(d)
}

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
  const n = Math.min(Math.max(params.qtdParcelas || 1, 1), 6)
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

/**
 * Rateio: escala as parcelas do lançamento original para o VALOR RATEADO de uma loja,
 * mantendo as datas/vencimentos e distribuindo proporcionalmente aos centavos das
 * parcelas originais (ajuste do resto na última). As parcelas geradas para cada loja
 * do rateio somam exatamente o valor do cabeçalho daquela loja — nunca o total do rateio.
 */
export function escalarParcelasParaValorRateado(
  parcelas: PreviewParcelaItem[],
  valorRateado: number,
): PreviewParcelaItem[] {
  const n = parcelas.length
  if (n === 0) return []

  const totalCentavos = Math.max(0, Math.round(valorRateado * 100))
  const somaOriginal = parcelas.reduce((acc, p) => acc + Math.round((p.valor || 0) * 100), 0)

  if (somaOriginal <= 0) {
    // Fallback: divide igualmente entre as parcelas, ajustando o resto na última
    const base = Math.floor(totalCentavos / n)
    const resto = totalCentavos - base * n
    return parcelas.map((p, i) => ({
      ...p,
      valor: (i === n - 1 ? base + resto : base) / 100,
    }))
  }

  const resultado: PreviewParcelaItem[] = []
  let acumulado = 0
  for (let i = 0; i < n; i++) {
    const original = Math.round((parcelas[i].valor || 0) * 100)
    let centavos: number
    if (i === n - 1) {
      centavos = totalCentavos - acumulado
    } else {
      centavos = Math.round((totalCentavos * original) / somaOriginal)
      acumulado += centavos
    }
    resultado.push({ ...parcelas[i], valor: centavos / 100 })
  }
  return resultado
}

/**
 * Calcula os novos valores das parcelas pendentes distribuindo o valor novo igualmente
 * e ajustando os centavos na última parcela pendente (mesmo critério de gerarParcelasAutomaticas).
 * Retorna lista de { id, valorNovo, valorAnterior } para as parcelas pendentes.
 */
export function calcularReprecificacaoParcelasPendentes(
  parcelasPendentes: DespesaParcela[],
  valorNovoTotal: number,
): Array<{ id: string; valorNovo: number; valorAnterior: number }> {
  const n = parcelasPendentes.length
  if (n === 0) return []

  const totalCentavos = Math.max(0, Math.round(valorNovoTotal * 100))
  const centavosBase = Math.floor(totalCentavos / n)
  const restoCentavos = totalCentavos - centavosBase * n

  // Ordena por numero_parcela para garantir que a última parcela receba o ajuste de centavos
  const ordenadas = [...parcelasPendentes].sort(
    (a, b) => (a.numero_parcela || 0) - (b.numero_parcela || 0),
  )

  return ordenadas.map((p, idx) => {
    const ehUltima = idx === n - 1
    const centavosDesta = ehUltima ? centavosBase + restoCentavos : centavosBase
    const valorNovo = centavosDesta / 100
    return {
      id: p.id,
      valorNovo,
      valorAnterior: p.valor || 0,
    }
  })
}

// ==========================================
// AGENDA DE PRÓXIMOS PAGAMENTOS (PARCELAS)
// ==========================================

/**
 * Busca todas as parcelas de despesas uma única vez do backend,
 * sem filtro de status (traz Pendente e Paga), com sort e expand completos.
 * Usada para deduplicação no carregamento da tela /despesas.
 */
export async function carregarTodasParcelasUmaVez(): Promise<DespesaParcela[]> {
  try {
    return await comRetry(
      () =>
        pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
          sort: 'data_vencimento',
          expand: 'lancamento_id,loja_id,fornecedor_id,lancamento_id.descricao_id',
        }),
      2,
      300,
      'despesas_parcelas carga unica',
    )
  } catch (err) {
    console.error('Erro ao carregar todas as parcelas de despesas:', err)
    return []
  }
}

export async function listarParcelasDespesas(
  filtros?: {
    lojaId?: string
    status?: StatusDespesaParcela
    fornecedorId?: string
  },
  parcelasPrecarregadas?: DespesaParcela[],
): Promise<DespesaParcela[]> {
  try {
    if (parcelasPrecarregadas) {
      let lista = parcelasPrecarregadas
      if (filtros?.lojaId && filtros.lojaId !== 'todas') {
        lista = lista.filter((p) => p.loja_id === filtros.lojaId)
      }
      if (filtros?.status) {
        lista = lista.filter((p) => p.status === filtros.status)
      }
      if (filtros?.fornecedorId) {
        lista = lista.filter((p) => p.fornecedor_id === filtros.fornecedorId)
      }
      return [...lista].sort((a, b) =>
        (a.data_vencimento || '').localeCompare(b.data_vencimento || ''),
      )
    }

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
      expand: 'lancamento_id,loja_id,fornecedor_id,lancamento_id.descricao_id',
    })
  } catch (err) {
    console.error('Erro ao listar parcelas de despesas:', err)
    return []
  }
}

// Cache curto + dedup por lançamento (modal de edição): abre o lápis N vezes seguidas
// sem disparar N requisições iguais em rajada.
const cacheParcelasPorLancamento = new Map<string, { dados: DespesaParcela[]; timestamp: number }>()
const promessasEmVooParcelasPorLancamento = new Map<string, Promise<DespesaParcela[]>>()

export function listarParcelasPorLancamento(lancamentoId: string): Promise<DespesaParcela[]> {
  const agora = Date.now()
  const cache = cacheParcelasPorLancamento.get(lancamentoId)
  if (cache && agora - cache.timestamp < TTL_CACHE_PARCELAS_PAGAS_MS) {
    return Promise.resolve(cache.dados)
  }
  const emVoo = promessasEmVooParcelasPorLancamento.get(lancamentoId)
  if (emVoo) return emVoo
  const busca = pb
    .collection('despesas_parcelas')
    .getFullList<DespesaParcela>({
      filter: `lancamento_id = '${lancamentoId}'`,
      sort: 'numero_parcela',
    })
    .then((res) => {
      cacheParcelasPorLancamento.set(lancamentoId, { dados: res, timestamp: Date.now() })
      return res
    })
    .catch((err) => {
      console.error('Erro ao listar parcelas por lançamento:', err)
      return [] as DespesaParcela[]
    })
    .finally(() => {
      promessasEmVooParcelasPorLancamento.delete(lancamentoId)
    })
  promessasEmVooParcelasPorLancamento.set(lancamentoId, busca)
  return busca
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

/**
 * Grava status 'Paga' + data_pagamento informada em lote para múltiplas parcelas (Item 3).
 * Utiliza pb.createBatch() para uma única requisição atômica em bloco.
 */
export async function marcarParcelasComoPagasEmBloco(params: {
  parcelaIds: string[]
  dataPagamento: string // "YYYY-MM-DD"
  usuarioId?: string
  usuarioNome?: string
}): Promise<{ sucesso: boolean; atualizadas: DespesaParcela[]; total: number }> {
  const { parcelaIds, dataPagamento, usuarioId, usuarioNome } = params
  if (!parcelaIds || parcelaIds.length === 0) {
    return { sucesso: true, atualizadas: [], total: 0 }
  }

  const payload = {
    status: 'Paga',
    data_pagamento: dataPagamento,
    pago_por_id: usuarioId || null,
    pago_por_nome: usuarioNome || '',
  }

  const atualizadas: DespesaParcela[] = []

  try {
    const batch = pb.createBatch()
    for (const id of parcelaIds) {
      batch.collection('despesas_parcelas').update(id, payload)
    }
    const res = await batch.send()
    for (const item of res) {
      if ((item as any)?.body) {
        atualizadas.push((item as any).body as DespesaParcela)
      }
    }
    return { sucesso: true, atualizadas, total: atualizadas.length }
  } catch (errBatch) {
    console.warn('Erro ao atualizar parcelas em lote via batch, tentando fallback:', errBatch)
    // Fallback sequencial caso o endpoint de batch do backend apresente inconsistência
    for (const id of parcelaIds) {
      try {
        const at = await pb.collection('despesas_parcelas').update<DespesaParcela>(id, payload)
        atualizadas.push(at)
      } catch (errSingle) {
        console.error(`Erro ao atualizar parcela ${id}:`, errSingle)
      }
    }
    return { sucesso: atualizadas.length > 0, atualizadas, total: atualizadas.length }
  }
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

export async function obterTotaisEmAbertoPorFornecedor(
  parcelasPrecarregadas?: DespesaParcela[],
): Promise<Map<string, { totalEmAberto: number; qtdParcelas: number }>> {
  const mapa = new Map<string, { totalEmAberto: number; qtdParcelas: number }>()
  try {
    const parcelasPendentes = parcelasPrecarregadas
      ? parcelasPrecarregadas.filter((p) => p.status === 'Pendente')
      : await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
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

/**
 * Altera a loja de um lançamento existente e propaga a nova loja para TODAS as parcelas
 * vinculadas (inclusive parcelas com status 'Paga'), em loop de updates atômicos/sequenciais.
 * Registra auditoria com usuario_id obrigatório (relação users), loja_anterior e loja_nova.
 */
export async function obterLancamentoDespesaPorId(id: string): Promise<DespesaLancamento | null> {
  try {
    return await pb.collection('despesas_lancamentos').getOne<DespesaLancamento>(id, {
      expand: 'loja_id,fornecedor_id,descricao_id,grupo_id',
    })
  } catch (err) {
    console.warn(`Erro ao carregar lançamento ${id}:`, err)
    return null
  }
}

export async function alterarLojaLancamento(
  id: string,
  novaLojaId: string,
  usuarioId?: string,
  motivo?: string,
): Promise<{ lancamento: DespesaLancamento; totalParcelasAtualizadas: number }> {
  const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''
  if (!userAuditId) {
    throw new Error(
      'Usuário autenticado é obrigatório para registrar a alteração de loja na auditoria.',
    )
  }
  if (!novaLojaId) {
    throw new Error('Loja de destino não informada.')
  }

  // 1. Carrega lançamento atual
  const lancAtual = await pb
    .collection('despesas_lancamentos')
    .getOne<DespesaLancamento>(id, { expand: 'loja_id' })

  const lojaAnteriorId = lancAtual.loja_id
  if (lojaAnteriorId === novaLojaId) {
    return { lancamento: lancAtual, totalParcelasAtualizadas: 0 }
  }

  // Busca lojas para obter identificação legível na justificativa
  const [lojaAntObj, lojaNovaObj] = await Promise.all([
    lojaAnteriorId
      ? pb
          .collection('lojas')
          .getOne<Loja>(lojaAnteriorId)
          .catch(() => null)
      : null,
    pb
      .collection('lojas')
      .getOne<Loja>(novaLojaId)
      .catch(() => null),
  ])

  const labelAnt = lojaAntObj?.codigo
    ? `${lojaAntObj.codigo} (${lojaAntObj.nome})`
    : lojaAnteriorId || 'vazio'
  const labelNova = lojaNovaObj?.codigo ? `${lojaNovaObj.codigo} (${lojaNovaObj.nome})` : novaLojaId
  const agoraIso = new Date().toISOString()

  // 2. Busca todas as parcelas do lançamento (incluindo Pagas e Pendentes)
  const parcelas = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
    filter: `lancamento_id = '${id}'`,
  })

  // 3. Atualiza todas as parcelas em loop
  let parcelasAtualizadasCount = 0
  for (const p of parcelas) {
    await pb.collection('despesas_parcelas').update(p.id, {
      loja_id: novaLojaId,
    })
    parcelasAtualizadasCount++
  }

  // 4. Monta trilha no historico_auditoria do lançamento
  const historicoAtual = Array.isArray(lancAtual.historico_auditoria)
    ? [...lancAtual.historico_auditoria]
    : []

  const usuarioNome =
    pb.authStore.record?.name ||
    pb.authStore.record?.email ||
    pb.authStore.model?.name ||
    pb.authStore.model?.email ||
    'Usuário'

  const justificativaTexto =
    motivo?.trim() ||
    `Troca de centro de custo de ${labelAnt} para ${labelNova} propagada para todas as ${parcelas.length} parcela(s) (incl. Pagas)`

  const entradaAuditoria: HistoricoAuditoriaLancamento = {
    data: agoraIso,
    usuario_id: userAuditId,
    usuario_nome: usuarioNome,
    acao: 'edicao',
    detalhes: justificativaTexto,
  }
  historicoAtual.push(entradaAuditoria)

  // 5. Atualiza o lançamento principal
  const lancamentoAtualizado = await pb
    .collection('despesas_lancamentos')
    .update<DespesaLancamento>(id, {
      loja_id: novaLojaId,
      atualizado_por_id: userAuditId,
      atualizado_por_nome: usuarioNome,
      historico_auditoria: historicoAtual,
    })

  // 6. Registra auditoria obrigatória na coleção 'auditoria' (com usuario_id relation users)
  try {
    await pb.collection('auditoria').create({
      usuario_id: userAuditId,
      entidade: 'despesas_lancamentos',
      registro_id: id,
      campo: 'loja_id',
      valor_anterior: String(lojaAnteriorId || ''),
      valor_novo: String(novaLojaId),
      justificativa: justificativaTexto,
    })
  } catch (eAudit) {
    console.warn('Aviso ao registrar auditoria de troca de loja:', eAudit)
  }

  return {
    lancamento: lancamentoAtualizado,
    totalParcelasAtualizadas: parcelasAtualizadasCount,
  }
}

/**
 * Altera SOMENTE a data de pagamento de uma parcela (autorização explícita do
 * usuário: data de parcela Paga é editável; valor, vencimento e status são
 * imutáveis). Ao mover uma parcela Paga, a data do lançamento pai é reposicionada
 * para a MENOR data de pagamento entre as parcelas Pagas (mantém o lançamento na
 * competência do regime de caixa), com trilha em historico_auditoria e registro
 * na coleção 'auditoria'. A Grade Dia a Dia lê data_pagamento da parcela, então
 * o reload pós-salvamento reposiciona a linha no novo dia imediatamente.
 */
export async function alterarDataPagamentoParcela(
  parcelaId: string,
  novaData: string,
  usuarioId?: string,
  usuarioNome?: string,
): Promise<DespesaParcela> {
  const dataLimpa = (novaData || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataLimpa)) {
    throw new Error('Data de pagamento inválida.')
  }

  const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''
  if (!userAuditId) {
    throw new Error('Usuário autenticado é obrigatório para registrar a alteração na auditoria.')
  }

  const parcela = await pb.collection('despesas_parcelas').getOne<DespesaParcela>(parcelaId)
  if (!parcela) throw new Error('Parcela não encontrada.')
  if (parcela.status !== 'Paga') {
    throw new Error('Só parcelas com status Paga têm data de pagamento para alterar.')
  }
  if (!parcela.data_pagamento) {
    throw new Error('Parcela Paga sem data de pagamento gravada.')
  }
  const dataAnterior = String(parcela.data_pagamento).slice(0, 10)
  if (dataAnterior === dataLimpa) {
    return parcela // nada a fazer
  }

  await pb.collection('despesas_parcelas').update(parcelaId, {
    data_pagamento: dataLimpa,
  })
  const parcelaAtualizada = { ...parcela, data_pagamento: dataLimpa }

  // Reposiciona o lançamento pai para a menor data de pagamento entre as Pagas
  let lancamentoAtualizado: DespesaLancamento | null = null
  try {
    const todas = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
      filter: `lancamento_id = '${parcela.lancamento_id}'`,
    })
    const datasPagas = todas
      .filter((p) => p.status === 'Paga' && p.data_pagamento)
      .map((p) => String(p.data_pagamento).slice(0, 10))
      .sort()
    const novaDataLanc = datasPagas.length > 0 ? datasPagas[0] : null

    const lanc = await pb
      .collection('despesas_lancamentos')
      .getOne<DespesaLancamento>(parcela.lancamento_id)
      .catch(() => null)
    if (lanc && novaDataLanc && String(lanc.data || '').slice(0, 10) !== novaDataLanc) {
      const historicoAtual = Array.isArray(lanc.historico_auditoria)
        ? [...lanc.historico_auditoria]
        : []
      historicoAtual.push({
        data: new Date().toISOString(),
        usuario_id: userAuditId,
        usuario_nome: usuarioNome || 'Usuário',
        acao: 'edicao',
        detalhes: `Data de pagamento da parcela ${parcela.numero_parcela}/${parcela.total_parcelas || 1} alterada de ${dataAnterior} para ${dataLimpa}; data do lançamento reposicionada de ${String(lanc.data || '').slice(0, 10)} para ${novaDataLanc} (valor e status preservados).`,
      })
      lancamentoAtualizado = await pb
        .collection('despesas_lancamentos')
        .update<DespesaLancamento>(parcela.lancamento_id, {
          data: novaDataLanc,
          atualizado_por_id: userAuditId,
          atualizado_por_nome: usuarioNome || 'Usuário',
          historico_auditoria: historicoAtual,
        })
    }

    try {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'despesas_parcelas',
        registro_id: parcelaId,
        campo: 'data_pagamento',
        valor_anterior: dataAnterior,
        valor_novo: dataLimpa,
        justificativa: `Alteração da data de pagamento da parcela ${parcela.numero_parcela}/${parcela.total_parcelas || 1} (Paga) de ${dataAnterior} para ${dataLimpa} por ${usuarioNome || 'Usuário'}; valor e status preservados.`,
      })
    } catch (eAudit) {
      console.warn('Aviso ao registrar auditoria de data de pagamento:', eAudit)
    }
  } catch (eRepos) {
    console.warn('Aviso ao reposicionar lançamento/data de auditoria:', eRepos)
  }

  return parcelaAtualizada
}

export async function excluirLancamentoDespesa(
  id: string,
  usuarioId?: string,
  usuarioNome?: string,
  justificativa?: string,
): Promise<boolean> {
  const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''
  if (!userAuditId) {
    throw new Error('Usuário autenticado é obrigatório para registrar a exclusão na auditoria.')
  }

  try {
    const atual = await pb
      .collection('despesas_lancamentos')
      .getOne<DespesaLancamento>(id, { expand: 'loja_id,fornecedor_id,descricao_id,grupo_id' })
      .catch(() => null)

    // 1. Busca todas as parcelas do lançamento (Pagas, Pendentes, Vencidas)
    const parcelas = await pb
      .collection('despesas_parcelas')
      .getFullList<DespesaParcela>({
        filter: `lancamento_id = '${id}'`,
      })
      .catch(() => [])

    // 2. Exclusão em cascata explícita de todas as parcelas vinculadas (garantia de zero parcelas órfãs)
    for (const p of parcelas) {
      await pb
        .collection('despesas_parcelas')
        .delete(p.id)
        .catch((eParc) => {
          console.warn(`Aviso ao excluir parcela ${p.id} em cascata:`, eParc)
        })
    }

    // 3. Auditoria obrigatória na coleção 'auditoria' (usuario_id relation users)
    const valorAtual = atual?.valor || 0
    const lojaNome = atual?.expand?.loja_id?.codigo
      ? `${atual.expand.loja_id.codigo} — ${atual.expand.loja_id.nome}`
      : atual?.loja_id || 'Loja não informada'
    const descTexto =
      atual?.fornecedor_nome ||
      atual?.expand?.fornecedor_id?.nome_padronizado ||
      atual?.expand?.descricao_id?.descricao_padronizada ||
      atual?.expand?.grupo_id?.nome ||
      atual?.observacao ||
      'Lançamento'

    const auditJustificativa =
      justificativa?.trim() ||
      `Exclusão em cascata do boleto (${descTexto}) no valor de R$ ${valorAtual.toFixed(2)} [${lojaNome}] e suas ${parcelas.length} parcelas por ${usuarioNome || 'Usuário'}`

    try {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'despesas_lancamentos',
        registro_id: id,
        campo: 'exclusao',
        valor_anterior: String(valorAtual),
        valor_novo: '0',
        justificativa: auditJustificativa,
      })
    } catch (eAudit) {
      console.warn('Aviso ao registrar auditoria de exclusão de lançamento:', eAudit)
    }

    // 4. Exclui o lançamento pai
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

/**
 * Normaliza qualquer valor recebido para array de strings limpas e não vazias de forma defensiva:
 * - Se já for array: extrai apenas strings válidas (ou tenta converter array de char codes / JSON se aplicável).
 * - Se for string: tenta JSON.parse (caso seja array serializado como "[...]") ou separa por vírgula.
 * - Desconsidera qualquer elemento não-texto ou vazio.
 * - Nunca lança erro com dado malformado.
 */
export function normalizarArrayStrings(dado: unknown): string[] {
  if (!dado) return []

  // Caso 1: String única ou serializada
  if (typeof dado === 'string') {
    const limpa = dado.trim()
    if (!limpa) return []
    if (limpa.startsWith('[') && limpa.endsWith(']')) {
      try {
        const parsed = JSON.parse(limpa)
        return normalizarArrayStrings(parsed)
      } catch {
        // Se falhar o parse JSON, segue como string comum
      }
    }
    return limpa
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
  }

  // Caso 2: Array de itens
  if (Array.isArray(dado)) {
    const resultado: string[] = []

    // Verifica se é um array de números representando char codes (ex: [91, 57, ...])
    const todosNumeros = dado.length > 0 && dado.every((item) => typeof item === 'number')
    if (todosNumeros) {
      try {
        const decoded = String.fromCharCode(...(dado as number[]))
        const resDecoded = normalizarArrayStrings(decoded)
        if (resDecoded.length > 0) return resDecoded
      } catch {
        // Fallback se não decodificar
      }
    }

    for (const item of dado) {
      if (typeof item === 'string') {
        const sLimpa = item.trim()
        if (sLimpa.length > 0) {
          if (sLimpa.startsWith('[') && sLimpa.endsWith(']')) {
            resultado.push(...normalizarArrayStrings(sLimpa))
          } else if (sLimpa.includes(',')) {
            resultado.push(...normalizarArrayStrings(sLimpa))
          } else {
            resultado.push(sLimpa)
          }
        }
      } else if (typeof item === 'number') {
        // Descarta números isolados que não fazem parte de string de marca
        continue
      } else if (Array.isArray(item)) {
        resultado.push(...normalizarArrayStrings(item))
      }
    }

    // Deduplica mantendo ordem
    return Array.from(new Set(resultado))
  }

  return []
}

export function filtrarItensParaLoja<T extends { marcas?: any; lojas_codigos?: any }>(
  itens: T[],
  loja: Loja | null | undefined,
): T[] {
  if (!loja) return itens
  const marcaLoja = identificarMarcaLoja(loja)
  const siglaLoja = normalizarCodigoLojaParaSigla(loja.codigo)

  return itens.filter((item) => {
    const lojasNorm = normalizarArrayStrings(item?.lojas_codigos)
    const marcasNorm = normalizarArrayStrings(item?.marcas)

    // 1. Se tem lojas_codigos explicitamente
    if (lojasNorm.length > 0) {
      const matchLoja = lojasNorm.some((c) => {
        const norm = normalizarCodigoLojaParaSigla(c)
        return norm === siglaLoja || c.toUpperCase() === loja.codigo.toUpperCase()
      })
      if (matchLoja) return true
    }

    // 2. Se tem marcas vinculadas
    if (marcasNorm.length > 0) {
      const matchMarca = marcasNorm.some((m) => {
        if (typeof m !== 'string') return false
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
    if (lojasNorm.length === 0 && marcasNorm.length === 0) {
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
    const lancamentos = todosLancamentos.filter(
      (l) => l.classificacao !== 'CMV' && l.tipo !== 'fornecedor',
    )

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

// ==========================================
// REGIME DE CAIXA NA GRADE DIA A DIA (ITEM A)
// ==========================================

export interface ParcelaCaixaGradeItem {
  id: string
  lancamentoId: string
  lojaId: string
  tipo: TipoDespesaLancamento
  classificacao: ClassificacaoDespesa
  grupoId?: string
  fornecedorNome: string
  descricao: string
  valor: number
  dataPosicionada: string // "YYYY-MM-DD"
  diaDoMes: number
  usouFallbackVencimento: boolean
  dataPagamento?: string
  dataVencimento: string
  numeroParcela: number
  totalParcelas: number
  identificadorParcela: string
}

export interface ResultadoCaixaLojaItem {
  despesas: number
  cmv: number
  foraDre: number
}

export interface ResultadoGradeCaixaMes {
  competencia: string | string[]
  parcelasCaixa: ParcelaCaixaGradeItem[]
  temAvisoFallback: boolean
  qtdFallback: number
  totalDespesasCaixa: number
  totalCmvCaixa: number
  totalGeralCaixa: number
  totalForaDre: number
  porLoja: Map<string, ResultadoCaixaLojaItem>
  gruposExcluidosDreIds?: string[]
}

/**
 * Filtra e posiciona parcelas PAGAS na competência alvo usando o Regime de Caixa:
 * 1. Somente parcelas com status 'Paga' entram na grade.
 * 2. Posicionadas na DATA DA BAIXA (data_pagamento).
 * 3. Se não houver data_pagamento registrada na parcela paga, fallback para data_vencimento
 *    com marcação explicita de aviso ("baixa não registrada — usando vencimento").
 * 4. Parcelas 'Pendente' NUNCA entram na grade.
 */
export async function carregarParcelasCaixaMes(
  competencia: string | string[],
  lojaId?: string,
  parcelasPrecarregadas?: DespesaParcela[],
): Promise<ResultadoGradeCaixaMes> {
  const compsArray = Array.isArray(competencia) ? competencia : [competencia]

  let parcelasPagas: DespesaParcela[]
  if (parcelasPrecarregadas) {
    parcelasPagas = parcelasPrecarregadas.filter((p) => {
      if (p.status !== 'Paga') return false
      if (lojaId && lojaId !== 'todas' && p.loja_id !== lojaId) return false
      return true
    })
  } else {
    const filterParts: string[] = ["status = 'Paga'"]
    if (lojaId && lojaId !== 'todas') {
      filterParts.push(`loja_id = '${lojaId}'`)
    }
    const filterFinal = filterParts.join(' && ')
    // Cache + dedup chaveados pelo filtro exato (todas as lojas OU loja específica):
    // chamadas simultâneas com o MESMO filtro compartilham a requisição em voo e o
    // resultado é reutilizado por 30s — evita rajada que satura o rate limit (429).
    const chaveCache = `parcelas:${filterFinal}`
    const agora = Date.now()
    const cacheFiltro = cacheParcelasPagasPorFiltro.get(chaveCache)
    if (cacheFiltro && agora - cacheFiltro.timestamp < TTL_CACHE_PARCELAS_PAGAS_MS) {
      parcelasPagas = cacheFiltro.dados
    } else {
      const fetchBusca = async (): Promise<DespesaParcela[]> => {
        const res = await comRetry(
          () =>
            pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
              filter: filterFinal,
              sort: 'data_pagamento,data_vencimento',
              expand: 'lancamento_id,loja_id,fornecedor_id',
            }),
          2,
          300,
          `despesas_parcelas caixa (${compsArray.join(',')})`,
        )
        cacheParcelasPagasPorFiltro.set(chaveCache, { dados: res, timestamp: Date.now() })
        return res
      }
      let emVoo = promessasEmVooParcelasPagas.get(chaveCache)
      if (!emVoo) {
        emVoo = fetchBusca().finally(() => {
          promessasEmVooParcelasPagas.delete(chaveCache)
        })
        promessasEmVooParcelasPagas.set(chaveCache, emVoo)
      }
      parcelasPagas = await emVoo
    }
  }

  const parcelasCaixa: ParcelaCaixaGradeItem[] = []
  let qtdFallback = 0

  for (const p of parcelasPagas) {
    let dataEfetiva = (p.data_pagamento || '').slice(0, 10)
    let usouFallback = false

    if (!dataEfetiva || !/^\d{4}-\d{2}-\d{2}$/.test(dataEfetiva)) {
      dataEfetiva = (p.data_vencimento || '').slice(0, 10)
      usouFallback = true
    }

    const pertence = compsArray.some((c) => dataEfetiva.startsWith(c))
    if (!pertence) {
      // Se a data efetiva (baixa ou fallback) não cai em nenhuma das competências selecionadas
      continue
    }

    if (usouFallback) {
      qtdFallback += 1
    }

    const diaDoMes = parseInt(dataEfetiva.slice(8, 10), 10) || 1
    const lancExpand = p.expand?.lancamento_id

    const tipoFinal: TipoDespesaLancamento =
      p.tipo || lancExpand?.tipo || (p.fornecedor_id ? 'fornecedor' : 'despesa')

    const classFinal: ClassificacaoDespesa =
      p.classificacao ||
      lancExpand?.classificacao ||
      (tipoFinal === 'fornecedor' ? 'CMV' : 'Despesa')

    const fornNome =
      p.fornecedor_nome ||
      p.expand?.fornecedor_id?.nome_padronizado ||
      lancExpand?.fornecedor_nome ||
      lancExpand?.expand?.fornecedor_id?.nome_padronizado ||
      ''

    const descNome =
      p.descricao ||
      lancExpand?.observacao ||
      lancExpand?.expand?.descricao_id?.descricao_padronizada ||
      (classFinal === 'CMV' ? 'Compra / CMV' : 'Despesa')

    const grpIdFinal = (p as any).grupo_id || lancExpand?.grupo_id || undefined

    parcelasCaixa.push({
      id: p.id,
      lancamentoId: p.lancamento_id,
      lojaId: p.loja_id,
      tipo: tipoFinal,
      classificacao: classFinal,
      grupoId: grpIdFinal,
      fornecedorNome: fornNome,
      descricao: descNome,
      valor: p.valor || 0,
      dataPosicionada: dataEfetiva,
      diaDoMes,
      usouFallbackVencimento: usouFallback,
      dataPagamento: p.data_pagamento,
      dataVencimento: p.data_vencimento,
      numeroParcela: p.numero_parcela,
      totalParcelas: p.total_parcelas,
      identificadorParcela: p.identificador_parcela || `${p.numero_parcela}/${p.total_parcelas}`,
    })
  }

  const gruposExcluidosDreIds = await listarIdsGruposExcluirDre()
  const setExcluidos = new Set(gruposExcluidosDreIds)

  let totDesp = 0
  let totCmv = 0
  let totForaDre = 0
  const porLoja = new Map<string, ResultadoCaixaLojaItem>()

  for (const item of parcelasCaixa) {
    const ljId = item.lojaId
    if (ljId && !porLoja.has(ljId)) {
      porLoja.set(ljId, { despesas: 0, cmv: 0, foraDre: 0 })
    }
    const lojaAcc = ljId ? porLoja.get(ljId)! : undefined

    if (item.classificacao === 'CMV') {
      totCmv += item.valor
      if (lojaAcc) {
        lojaAcc.cmv += item.valor
      }
    } else {
      const estaForaDre = Boolean(item.grupoId && setExcluidos.has(item.grupoId))
      if (estaForaDre) {
        totForaDre += item.valor
        if (lojaAcc) {
          lojaAcc.foraDre += item.valor
        }
      } else {
        // Alinhamento Desp: exclui parcelas de lançamentos tipo='fornecedor' (boletos ficam só no caixa/grade dia a dia)
        if (item.tipo !== 'fornecedor') {
          totDesp += item.valor
          if (lojaAcc) {
            lojaAcc.despesas += item.valor
          }
        }
      }
    }
  }

  return {
    competencia,
    parcelasCaixa,
    temAvisoFallback: qtdFallback > 0,
    qtdFallback,
    totalDespesasCaixa: totDesp,
    totalCmvCaixa: totCmv,
    totalGeralCaixa: totDesp + totCmv,
    totalForaDre: totForaDre,
    porLoja,
    gruposExcluidosDreIds,
  }
}

// ==========================================
// MÓDULO DRE/ILO (ITEM D)
// ==========================================

export function identificarOperacaoCodigoLoja(loja: Loja): { codigo: string; nome: string } {
  const seg = (loja.segmento || '').toLowerCase()
  const nome = (loja.nome || '').toLowerCase()
  const cod = (loja.codigo || '').toUpperCase()

  if (seg.includes('cacau') || nome.includes('cacau') || cod === 'CANAIS') {
    return { codigo: 'cacau_show', nome: 'Cacau Show' }
  }
  if (seg.includes('havaianas') || nome.includes('havaianas')) {
    return { codigo: 'havaianas', nome: 'Havaianas' }
  }
  if (seg.includes('pingo') || nome.includes('pingo') || seg.includes('doceria')) {
    return { codigo: 'pingo_doce', nome: 'Pingo Doce' }
  }
  if (seg.includes('under') || nome.includes('under') || seg.includes('vestuário')) {
    return { codigo: 'under_down', nome: 'Under Down' }
  }
  return { codigo: 'cacau_show', nome: 'Cacau Show' }
}

/**
 * Executa uma operação assíncrona com retry e espera exponencial leve
 */
async function comRetry<T>(
  fn: () => Promise<T>,
  tentativas = 2,
  esperaBaseMs = 300,
  contextoDesc = 'consulta',
): Promise<T> {
  let ultimoErro: any = null
  for (let t = 1; t <= tentativas; t++) {
    try {
      return await fn()
    } catch (err) {
      ultimoErro = err
      console.warn(`[DRE/ILO] Tentativa ${t}/${tentativas} falhou para ${contextoDesc}:`, err)
      if (t < tentativas) {
        await new Promise((resolve) => setTimeout(resolve, esperaBaseMs * t))
      }
    }
  }
  throw ultimoErro
}

export async function listarMargensDRE(competencia: string): Promise<DreMargemCmv[]> {
  return await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia = '${competencia}'`,
      }),
    2,
    300,
    `dre_margens_cmv (${competencia})`,
  )
}

/**
 * Salva a margem de lucro bruto especificamente para UMA loja x operação x competência.
 * Quando loja_id está presente, busca se já existe registro para essa loja+competencia+operacao.
 * Se existir, atualiza; senão, cria o registro apenas com o loja_id daquela loja, SEM alterar as demais.
 */
export async function salvarMargemLojaOperacao(input: {
  competencia: string
  loja_id: string
  operacao_codigo: string
  operacao_nome: string
  margem_cmv_percentual: number
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
}): Promise<DreMargemCmv> {
  const existentes = await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia = '${input.competencia}' && loja_id = '${input.loja_id}' && operacao_codigo = '${input.operacao_codigo}'`,
        sort: '-updated,-created',
      }),
    2,
    300,
    `dre_margens_cmv loja ${input.loja_id} ${input.competencia}`,
  ).catch(() => [] as DreMargemCmv[])

  if (existentes.length > 0) {
    const atualizado = await pb
      .collection('dre_margens_cmv')
      .update<DreMargemCmv>(existentes[0].id, {
        margem_cmv_percentual: input.margem_cmv_percentual,
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao:
          input.observacao || `Ajuste da margem de lucro bruto da loja ${input.competencia}`,
      })

    // Se porventura houver duplicatas legadas do mesmo par loja+operacao, exclui para manter a tabela limpa
    if (existentes.length > 1) {
      for (let i = 1; i < existentes.length; i++) {
        await pb
          .collection('dre_margens_cmv')
          .delete(existentes[i].id)
          .catch(async (err: any) => {
            if (err?.status === 429) {
              await comRetry429(() => pb.collection('dre_margens_cmv').delete(existentes[i].id))
            } else {
              // Ignora: limpeza de duplicatas é best-effort
            }
          })
      }
    }

    return atualizado
  }

  return await pb.collection('dre_margens_cmv').create<DreMargemCmv>({
    competencia: input.competencia,
    loja_id: input.loja_id,
    operacao_codigo: input.operacao_codigo,
    operacao_nome: input.operacao_nome,
    margem_cmv_percentual: input.margem_cmv_percentual,
    ajustado_por_id: input.ajustado_por_id || null,
    ajustado_por_nome: input.ajustado_por_nome || '',
    observacao: input.observacao || `Margem de lucro bruto da loja ${input.competencia}`,
  })
}

export async function salvarMargemDRE(input: {
  competencia: string
  loja_id?: string
  operacao_codigo: string
  operacao_nome: string
  margem_cmv_percentual: number
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
}): Promise<DreMargemCmv> {
  if (input.loja_id && input.loja_id !== 'todas') {
    return salvarMargemLojaOperacao({
      competencia: input.competencia,
      loja_id: input.loja_id,
      operacao_codigo: input.operacao_codigo,
      operacao_nome: input.operacao_nome,
      margem_cmv_percentual: input.margem_cmv_percentual,
      ajustado_por_id: input.ajustado_por_id,
      ajustado_por_nome: input.ajustado_por_nome,
      observacao: input.observacao,
    })
  }

  const registros = await salvarMargemOperacaoGrupo({
    competencia: input.competencia,
    operacao_codigo: input.operacao_codigo,
    operacao_nome: input.operacao_nome,
    margem_cmv_percentual: input.margem_cmv_percentual,
    ajustado_por_id: input.ajustado_por_id,
    ajustado_por_nome: input.ajustado_por_nome,
    observacao: input.observacao,
  })

  return registros[0] || ({} as DreMargemCmv)
}

/**
 * Grava a margem de lucro bruto para TODO o grupo de lojas da operação na competência informada.
 * Atualiza todos os registros existentes das lojas daquela operação e cria para as que faltarem,
 * mantendo o grupo 100% homogêneo.
 */
export async function salvarMargemOperacaoGrupo(input: {
  competencia: string
  operacao_codigo: string
  operacao_nome: string
  margem_cmv_percentual: number
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
}): Promise<DreMargemCmv[]> {
  // 1. Carrega todas as lojas para identificar quais pertencem a esta operação
  const todasLojas = await comRetry(
    () => pb.collection('lojas').getFullList<Loja>(),
    2,
    300,
    'listar lojas salvarMargemOperacaoGrupo',
  ).catch(() => [] as Loja[])

  const lojasDaOperacao = todasLojas.filter(
    (l) => identificarOperacaoCodigoLoja(l).codigo === input.operacao_codigo,
  )

  // 2. Busca registros existentes de dre_margens_cmv para esta competência e operação
  const existentes = await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia = '${input.competencia}' && operacao_codigo = '${input.operacao_codigo}'`,
        sort: '-updated,-created',
      }),
    2,
    300,
    `dre_margens_cmv ${input.competencia} ${input.operacao_codigo}`,
  ).catch(() => [] as DreMargemCmv[])

  const mapaExistentesPorLoja = new Map<string, DreMargemCmv>()
  const duplicatasParaRemover: string[] = []
  for (const ex of existentes) {
    if (ex.loja_id) {
      if (!mapaExistentesPorLoja.has(ex.loja_id)) {
        mapaExistentesPorLoja.set(ex.loja_id, ex)
      } else {
        duplicatasParaRemover.push(ex.id)
      }
    }
  }

  // Remove duplicatas em segundo plano/segurança (fila com retry para 429)
  await executarFilaExclusoes(duplicatasParaRemover, (dupId) =>
    pb.collection('dre_margens_cmv').delete(dupId),
  )

  const resultados: DreMargemCmv[] = []

  // Se não houver lojas cadastradas na base para a operação, atualiza os registros órfãos ou cria um
  if (lojasDaOperacao.length === 0) {
    if (existentes.length > 0) {
      for (const ex of existentes) {
        const atualizado = await pb.collection('dre_margens_cmv').update<DreMargemCmv>(ex.id, {
          margem_cmv_percentual: input.margem_cmv_percentual,
          operacao_nome: input.operacao_nome,
          ajustado_por_id: input.ajustado_por_id || null,
          ajustado_por_nome: input.ajustado_por_nome || '',
          observacao: input.observacao || 'Atualizado por operação (grupo)',
        })
        resultados.push(atualizado)
      }
    } else {
      const criado = await pb.collection('dre_margens_cmv').create<DreMargemCmv>({
        competencia: input.competencia,
        loja_id: '',
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        margem_cmv_percentual: input.margem_cmv_percentual,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao: input.observacao || 'Cadastrado por operação (grupo)',
      })
      resultados.push(criado)
    }
    return resultados
  }

  // 3. Atualiza ou cria para cada loja da operação
  for (const lj of lojasDaOperacao) {
    const ex = mapaExistentesPorLoja.get(lj.id)
    if (ex) {
      const atualizado = await pb.collection('dre_margens_cmv').update<DreMargemCmv>(ex.id, {
        margem_cmv_percentual: input.margem_cmv_percentual,
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao: input.observacao || 'Atualizado por operação (grupo homogêneo)',
      })
      resultados.push(atualizado)
    } else {
      const criado = await pb.collection('dre_margens_cmv').create<DreMargemCmv>({
        competencia: input.competencia,
        loja_id: lj.id,
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        margem_cmv_percentual: input.margem_cmv_percentual,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao: input.observacao || 'Criado para loja do grupo da operação',
      })
      resultados.push(criado)
    }
  }

  return resultados
}

/**
 * Retorna as margens sugeridas do mês anterior (se existirem)
 */
export async function buscarMargensSugeridasMesAnterior(
  competenciaAtual: string,
): Promise<DreMargemCmv[]> {
  try {
    const [anoStr, mesStr] = competenciaAtual.split('-')
    const ano = parseInt(anoStr, 10)
    const mes = parseInt(mesStr, 10)
    let anoAnt = ano
    let mesAnt = mes - 1
    if (mesAnt === 0) {
      mesAnt = 12
      anoAnt -= 1
    }
    const compAnterior = `${anoAnt}-${String(mesAnt).padStart(2, '0')}`
    return await listarMargensDRE(compAnterior)
  } catch (err) {
    console.error('Erro ao buscar margens anteriores:', err)
    return []
  }
}

/**
 * Replicar margens do mês anterior para a competência destino informada.
 * Aplica o modelo homogêneo por operação para todas as lojas da operação na competência destino.
 */
export async function replicarMargensMesAnterior(params: {
  competenciaDestino: string
  usuarioId?: string
  usuarioNome?: string
}): Promise<{ totalCriados: number; registros: DreMargemCmv[] }> {
  const margensAnteriores = await buscarMargensSugeridasMesAnterior(params.competenciaDestino)
  if (margensAnteriores.length === 0) {
    return { totalCriados: 0, registros: [] }
  }

  // Agrupa margens anteriores por operacao_codigo (prevalecendo o registro mais recente)
  const mapaPorOperacao = new Map<string, DreMargemCmv>()
  for (const m of margensAnteriores) {
    const anterior = mapaPorOperacao.get(m.operacao_codigo)
    if (!anterior) {
      mapaPorOperacao.set(m.operacao_codigo, m)
    } else {
      const dtM = m.updated || m.created || ''
      const dtAnt = anterior.updated || anterior.created || ''
      if (dtM >= dtAnt) {
        mapaPorOperacao.set(m.operacao_codigo, m)
      }
    }
  }

  const criados: DreMargemCmv[] = []
  for (const m of mapaPorOperacao.values()) {
    const salvos = await salvarMargemOperacaoGrupo({
      competencia: params.competenciaDestino,
      operacao_codigo: m.operacao_codigo,
      operacao_nome: m.operacao_nome,
      margem_cmv_percentual: m.margem_cmv_percentual,
      ajustado_por_id: params.usuarioId,
      ajustado_por_nome: params.usuarioNome,
      observacao: `Replicado do mês anterior para ${params.competenciaDestino}`,
    })
    criados.push(...salvos)
  }

  return { totalCriados: criados.length, registros: criados }
}

/**
 * Replicar margens de janeiro do ano informado para todos os meses do mesmo ano
 * que ainda não possuam nenhuma margem cadastrada.
 * Retorna a quantidade de registros criados e os meses preenchidos.
 */
export async function replicarMargensAnoInteiro(params: {
  ano: number
  usuarioId?: string
  usuarioNome?: string
}): Promise<{
  mesesReplicados: string[]
  totalRegistrosCriados: number
  margensJaneiroQtd: number
}> {
  const compJaneiro = `${params.ano}-01`
  const margensJaneiro = await listarMargensDRE(compJaneiro)
  if (margensJaneiro.length === 0) {
    return { mesesReplicados: [], totalRegistrosCriados: 0, margensJaneiroQtd: 0 }
  }

  // Agrupa janeiro por operacao_codigo (prevalecendo o mais recente)
  const operacoesJaneiro = new Map<string, DreMargemCmv>()
  for (const base of margensJaneiro) {
    const anterior = operacoesJaneiro.get(base.operacao_codigo)
    if (!anterior) {
      operacoesJaneiro.set(base.operacao_codigo, base)
    } else {
      const dtB = base.updated || base.created || ''
      const dtAnt = anterior.updated || anterior.created || ''
      if (dtB >= dtAnt) {
        operacoesJaneiro.set(base.operacao_codigo, base)
      }
    }
  }

  // Busca todas as margens do ano para saber quais meses já têm margem cadastrada
  const todasMargensAno = await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia >= '${params.ano}-01' && competencia <= '${params.ano}-12'`,
      }),
    2,
    300,
    `dre_margens_cmv ano ${params.ano}`,
  )

  const mesesComMargem = new Set<string>()
  for (const m of todasMargensAno) {
    mesesComMargem.add(m.competencia)
  }

  const mesesReplicados: string[] = []
  let totalRegistrosCriados = 0

  for (let m = 2; m <= 12; m++) {
    const compMes = `${params.ano}-${String(m).padStart(2, '0')}`
    if (!mesesComMargem.has(compMes)) {
      mesesReplicados.push(compMes)
      for (const base of operacoesJaneiro.values()) {
        const salvos = await salvarMargemOperacaoGrupo({
          competencia: compMes,
          operacao_codigo: base.operacao_codigo,
          operacao_nome: base.operacao_nome,
          margem_cmv_percentual: base.margem_cmv_percentual,
          ajustado_por_id: params.usuarioId,
          ajustado_por_nome: params.usuarioNome,
          observacao: `Replicado de ${compJaneiro} para o ano ${params.ano}`,
        })
        totalRegistrosCriados += salvos.length
      }
    }
  }

  return {
    mesesReplicados,
    totalRegistrosCriados,
    margensJaneiroQtd: operacoesJaneiro.size,
  }
}
export interface DadosBrutosDreCompetencia {
  competencia: string
  fechamentos: Fechamento[]
  metasDistribuicao: MetaDistribuicaoDiaria[]
  margens: DreMargemCmv[]
  parcelasCaixa: ParcelaCaixaGradeItem[]
  gruposExcluidosDreIds?: string[]
}

/**
 * Busca de uma só vez (sem fan-out por loja) todos os dados brutos de uma competência:
 * - fechamentos diários do mês
 * - metas_distribuicao_diaria (se não houver fechamentos)
 * - dre_margens_cmv da competência
 * - despesas_parcelas em regime de caixa
 * Em caso de erro temporário, tenta com retry (2 tentativas). Persistindo a falha,
 * propaga o erro para a camada superior exibir aviso explícito sem zerar silenciosamente.
 */
export async function carregarDadosBrutosDreMes(
  competencia: string,
  parcelasPrecarregadas?: DespesaParcela[],
  fechamentosPrecarregados?: Fechamento[],
): Promise<DadosBrutosDreCompetencia> {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  const ultimoDia = new Date(ano, mes, 0).getDate()
  const dataInicio = `${competencia}-01`
  const dataFim = `${competencia}-${String(ultimoDia).padStart(2, '0')}`

  // 1. Busca fechamentos (ou filtra em memória se pré-carregados), margens e parcelas de caixa
  const buscaFechamentos = async (): Promise<Fechamento[]> => {
    if (fechamentosPrecarregados) {
      return fechamentosPrecarregados.filter((f) => {
        const d = (f.data || '').slice(0, 10)
        return d >= dataInicio && d <= dataFim
      })
    }
    return await comRetry(
      () =>
        pb.collection('fechamentos').getFullList<Fechamento>({
          filter: `data >= '${dataInicio}' && data <= '${dataFim}'`,
          expand: 'loja_id',
        }),
      2,
      300,
      `fechamentos (${competencia})`,
    )
  }

  const [fechamentos, margens, caixaResumo, gruposExcluidos] = await Promise.all([
    buscaFechamentos(),
    listarMargensDRE(competencia),
    carregarParcelasCaixaMes(competencia, 'todas', parcelasPrecarregadas),
    listarIdsGruposExcluirDre(),
  ])

  // 2. Se NÃO houver fechamentos diários no mês, busca metas_distribuicao_diaria UMA vez para a competência inteira
  let metasDistribuicao: MetaDistribuicaoDiaria[] = []
  if (fechamentos.length === 0) {
    metasDistribuicao = await comRetry(
      () =>
        pb.collection('metas_distribuicao_diaria').getFullList<MetaDistribuicaoDiaria>({
          filter: `competencia = '${competencia}'`,
          sort: 'data',
        }),
      2,
      300,
      `metas_distribuicao_diaria (${competencia})`,
    )
  }

  return {
    competencia,
    fechamentos,
    metasDistribuicao,
    margens,
    parcelasCaixa: caixaResumo.parcelasCaixa,
    gruposExcluidosDreIds:
      gruposExcluidos && gruposExcluidos.length > 0
        ? gruposExcluidos
        : caixaResumo.gruposExcluidosDreIds || [],
  }
}

/**
 * Função pura e unificada que apura o DRE / ILO a partir dos dados brutos em memória:
 * Garante apuração centavo a centavo estritamente idêntica para o DRE individual da loja
 * e para a consolidação de múltiplas lojas/competências.
 */
export function apurarDreIloEmMemoria(params: {
  competencia: string
  lojaId?: string // 'todas' ou id específico
  lojas: Loja[]
  dadosBrutos: DadosBrutosDreCompetencia
  gruposExcluidosDreIds?: string[]
}): DreCompetenciaResumo {
  const { competencia, lojaId, lojas, dadosBrutos } = params
  const { fechamentos, metasDistribuicao, margens, parcelasCaixa } = dadosBrutos

  const listaExcluidos =
    params.gruposExcluidosDreIds ||
    dadosBrutos.gruposExcluidosDreIds ||
    cacheGruposExcluidosDre?.ids ||
    []
  const setGruposExcluidos = new Set(listaExcluidos)

  // Mapeia lojas
  const lojaMap = new Map<string, Loja>()
  for (const l of lojas) lojaMap.set(l.id, l)

  // Itens de faturamento detalhados
  const itensFaturamento: LinhaDreItem[] = []
  const faturamentoPorOperacao = new Map<
    string,
    {
      nome: string
      total: number
      lojasIds: Set<string>
      itens: Array<{ lojaId: string; valor: number }>
    }
  >()

  // Inicializa as 4 operações padrão
  const operacoesPadrao: { codigo: string; nome: string }[] = [
    { codigo: 'cacau_show', nome: 'Cacau Show' },
    { codigo: 'havaianas', nome: 'Havaianas' },
    { codigo: 'pingo_doce', nome: 'Pingo Doce' },
    { codigo: 'under_down', nome: 'Under Down' },
  ]
  for (const op of operacoesPadrao) {
    faturamentoPorOperacao.set(op.codigo, {
      nome: op.nome,
      total: 0,
      lojasIds: new Set(),
      itens: [],
    })
  }

  let fonteFaturamento: FonteFaturamentoDre = 'fechamentos'
  let fonteFaturamentoDescricao = 'Faturamento dos fechamentos diários'

  if (fechamentos.length > 0) {
    fonteFaturamento = 'fechamentos'
    fonteFaturamentoDescricao = 'Faturamento dos fechamentos diários'

    for (const f of fechamentos) {
      if (lojaId && lojaId !== 'todas' && f.loja_id !== lojaId) {
        continue
      }

      const lj = lojaMap.get(f.loja_id) || f.expand?.loja_id
      if (!lj) continue
      const opInfo = identificarOperacaoCodigoLoja(lj)
      const valFat = f.total_dia || f.total_pdv || 0

      if (!faturamentoPorOperacao.has(opInfo.codigo)) {
        faturamentoPorOperacao.set(opInfo.codigo, {
          nome: opInfo.nome,
          total: 0,
          lojasIds: new Set(),
          itens: [],
        })
      }
      const bucket = faturamentoPorOperacao.get(opInfo.codigo)!
      bucket.total += valFat
      bucket.lojasIds.add(lj.id)
      bucket.itens.push({ lojaId: lj.id, valor: valFat })

      itensFaturamento.push({
        id: f.id,
        data: f.data.slice(0, 10),
        descricao: `Fechamento diário — ${lj.codigo} (${lj.nome})`,
        lojaCodigo: lj.codigo,
        operacaoCodigo: opInfo.codigo,
        operacaoNome: opInfo.nome,
        valor: valFat,
        origem: 'fechamentos',
        tipo: 'faturamento',
      })
    }
  } else {
    fonteFaturamento = 'metas_distribuicao_diaria'
    fonteFaturamentoDescricao = 'Faturamento do realizado importado das planilhas de fechamento'

    for (const item of metasDistribuicao) {
      if (lojaId && lojaId !== 'todas' && item.loja_id !== lojaId) {
        continue
      }

      const valFat = Number(item.realizado_faturamento_dia) || 0
      if (valFat <= 0) continue

      const lj = lojaMap.get(item.loja_id)
      const opInfo = lj
        ? identificarOperacaoCodigoLoja(lj)
        : { codigo: 'cacau_show', nome: 'Cacau Show' }

      if (!faturamentoPorOperacao.has(opInfo.codigo)) {
        faturamentoPorOperacao.set(opInfo.codigo, {
          nome: opInfo.nome,
          total: 0,
          lojasIds: new Set(),
          itens: [],
        })
      }
      const bucket = faturamentoPorOperacao.get(opInfo.codigo)!
      bucket.total += valFat
      if (lj?.id) {
        bucket.lojasIds.add(lj.id)
        bucket.itens.push({ lojaId: lj.id, valor: valFat })
      }

      const dataDia =
        (item.data || '').slice(0, 10) || `${competencia}-${String(item.dia_mes).padStart(2, '0')}`

      itensFaturamento.push({
        id: item.id,
        data: dataDia,
        descricao: `Realizado importado — ${lj?.codigo || 'Loja'} (${lj?.nome || 'Operação'})`,
        lojaCodigo: lj?.codigo || '—',
        operacaoCodigo: opInfo.codigo,
        operacaoNome: opInfo.nome,
        valor: valFat,
        origem: 'metas_distribuicao_diaria',
        tipo: 'faturamento',
      })
    }
  }

  // Despesas operacionais do mês em regime de caixa (classificacao !== 'CMV' e grupo não marcado como excluir_dre)
  const itensDespesasCaixa: LinhaDreItem[] = []
  let despesasOperacionaisCaixa = 0

  for (const p of parcelasCaixa) {
    if (lojaId && lojaId !== 'todas' && p.lojaId !== lojaId) {
      continue
    }

    const lancExpand = (p as any).expand?.lancamento_id
    const classif =
      p.classificacao ||
      lancExpand?.classificacao ||
      (p.tipo === 'fornecedor' || lancExpand?.tipo === 'fornecedor' ? 'CMV' : 'Despesa')
    if (classif === 'CMV') continue

    // Alinhamento Desp / DRE: exclui parcelas de lançamentos tipo='fornecedor'
    const tipoEfetivo =
      p.tipo || lancExpand?.tipo || ((p as any).fornecedor_id ? 'fornecedor' : 'despesa')
    if (tipoEfetivo === 'fornecedor') continue

    const grpId = p.grupoId || (p as any).grupo_id || lancExpand?.grupo_id
    if (grpId && setGruposExcluidos.has(grpId)) {
      continue
    }

    despesasOperacionaisCaixa += p.valor || 0
    const lj = lojaMap.get(p.lojaId)
    const opInfo = lj
      ? identificarOperacaoCodigoLoja(lj)
      : { codigo: 'outras', nome: 'Operacional' }
    itensDespesasCaixa.push({
      id: p.id,
      data: p.dataPosicionada,
      descricao: `${p.descricao} (${p.identificadorParcela})`,
      lojaCodigo: lj?.codigo || '—',
      operacaoCodigo: opInfo.codigo,
      operacaoNome: opInfo.nome,
      valor: p.valor,
      origem: 'despesas_parcelas (caixa)',
      tipo: 'despesa',
    })
  }

  // Mapa de margens por operação x loja, com fallback para operação:
  // (a) Se lojaId for específico: busca margem exata daquela loja para a operação; se não houver, cai para margem geral da operação
  // (b) Se consolidado ('todas'): calcula o CMV loja a loja usando a margem de cada loja (ou fallback da operação para aquela loja),
  // e agrega no bloco da operação.
  // Mapa de margem específica por [loja_id, operacao_codigo] (prevalecendo o registro mais recente)
  const mapaMargemLojaOperacao = new Map<string, number>()
  const mapaTimestampLojaOperacao = new Map<string, string>()
  // Mapa de margem fallback por operacao_codigo (mais recente ou sem loja_id)
  const mapaMargemOperacaoFallback = new Map<string, number>()
  const mapaTimestampOperacaoFallback = new Map<string, string>()

  for (const m of margens) {
    const tsM = m.updated || m.created || ''
    if (m.loja_id) {
      const chaveLojaOp = `${m.loja_id}_${m.operacao_codigo}`
      const tsLojaAtual = mapaTimestampLojaOperacao.get(chaveLojaOp) || ''
      if (!mapaMargemLojaOperacao.has(chaveLojaOp) || tsM >= tsLojaAtual) {
        mapaMargemLojaOperacao.set(chaveLojaOp, m.margem_cmv_percentual)
        mapaTimestampLojaOperacao.set(chaveLojaOp, tsM)
      }
    }
    // Para fallback da operação
    const tsAtual = mapaTimestampOperacaoFallback.get(m.operacao_codigo) || ''
    if (!mapaMargemOperacaoFallback.has(m.operacao_codigo) || tsM >= tsAtual) {
      mapaMargemOperacaoFallback.set(m.operacao_codigo, m.margem_cmv_percentual)
      mapaTimestampOperacaoFallback.set(m.operacao_codigo, tsM)
    }
  }

  // Função auxiliar para resolver a margem de uma loja em uma operação
  const obterMargemLojaOperacao = (ljId: string | undefined, opCod: string): number | undefined => {
    if (ljId && mapaMargemLojaOperacao.has(`${ljId}_${opCod}`)) {
      return mapaMargemLojaOperacao.get(`${ljId}_${opCod}`)
    }
    return mapaMargemOperacaoFallback.get(opCod)
  }

  const operacoesBlocos: DreOperacaoBloco[] = []
  let faturamentoTotal = 0
  let cmvTotal = 0
  let temAlgumaMargemDefinida = false

  for (const [opCod, dados] of faturamentoPorOperacao.entries()) {
    faturamentoTotal += dados.total

    if (lojaId && lojaId !== 'todas') {
      // Loja específica: prioriza a margem da loja, cai no fallback da operação
      const margemDef = obterMargemLojaOperacao(lojaId, opCod)
      const temMargem = margemDef !== undefined && margemDef !== null

      if (temMargem) {
        temAlgumaMargemDefinida = true
        // O percentual cadastrado em dre_margens_cmv é a MARGEM DE LUCRO BRUTO.
        // CMV = faturamento × (100 − margem%) / 100.
        const valCmv = dados.total * ((100 - margemDef) / 100)
        cmvTotal += valCmv
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: margemDef,
          valorCmv: valCmv,
          temMargemDefinida: true,
        })
      } else {
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: undefined,
          valorCmv: 0,
          temMargemDefinida: false,
        })
      }
    } else {
      // Consolidado ('todas'): apura CMV somando o CMV estimado por cada item de faturamento da operação
      // com a margem da respectiva loja (ou fallback da operação)
      let cmvOperacaoConsolidado = 0
      let temMargemConsolidada = false
      let somaPonderadaMargem = 0
      let somaFatComMargem = 0

      for (const item of dados.itens) {
        const margemItem = obterMargemLojaOperacao(item.lojaId, opCod)
        if (margemItem !== undefined && margemItem !== null) {
          temMargemConsolidada = true
          const cmvItem = item.valor * ((100 - margemItem) / 100)
          cmvOperacaoConsolidado += cmvItem
          somaPonderadaMargem += margemItem * item.valor
          somaFatComMargem += item.valor
        }
      }

      // Se nenhum item individual teve loja associada ou não houve vendas, tenta fallback geral
      if (!temMargemConsolidada) {
        const margemFallback = mapaMargemOperacaoFallback.get(opCod)
        if (margemFallback !== undefined && margemFallback !== null) {
          temMargemConsolidada = true
          cmvOperacaoConsolidado = dados.total * ((100 - margemFallback) / 100)
          somaPonderadaMargem = margemFallback * dados.total
          somaFatComMargem = dados.total
        }
      }

      const margemMediaOperacao =
        somaFatComMargem > 0
          ? somaPonderadaMargem / somaFatComMargem
          : mapaMargemOperacaoFallback.get(opCod)

      if (temMargemConsolidada) {
        temAlgumaMargemDefinida = true
        cmvTotal += cmvOperacaoConsolidado
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: margemMediaOperacao,
          valorCmv: cmvOperacaoConsolidado,
          temMargemDefinida: true,
        })
      } else {
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: undefined,
          valorCmv: 0,
          temMargemDefinida: false,
        })
      }
    }
  }

  const cmvTotalFinal = temAlgumaMargemDefinida ? cmvTotal : 0
  const resultadoIlo = faturamentoTotal - despesasOperacionaisCaixa - cmvTotalFinal
  const iloMargemPct = faturamentoTotal > 0 ? (resultadoIlo / faturamentoTotal) * 100 : 0

  return {
    competencia,
    lojaId: lojaId || 'todas',
    faturamentoTotal,
    fonteFaturamento,
    fonteFaturamentoDescricao,
    operacoes: operacoesBlocos,
    despesasOperacionaisCaixa,
    cmvTotal: cmvTotalFinal,
    resultadoIlo,
    iloMargemPct,
    temAlgumaMargemDefinida,
    itensFaturamento,
    itensDespesasCaixa,
  }
}

/**
 * Computa o DRE / ILO do mês para a loja selecionada (ou consolidado 'todas'):
 * - Carrega os dados brutos da competência UMA vez
 * - Apura os valores usando apurarDreIloEmMemoria
 */
export async function calcularDreIloMes(params: {
  competencia: string
  lojaId?: string // 'todas' ou id específico
  lojas: Loja[]
}): Promise<DreCompetenciaResumo> {
  const dadosBrutos = await carregarDadosBrutosDreMes(params.competencia)
  return apurarDreIloEmMemoria({
    competencia: params.competencia,
    lojaId: params.lojaId,
    lojas: params.lojas,
    dadosBrutos,
  })
}

export interface CelulaDreIloGrade {
  faturamento: number
  despesas: number
  cmv: number
  resultado: number
  temMargem: boolean
}

/**
 * Calcula os dados de DRE/ILO (Faturamento, Despesas de Caixa, CMV e Resultado) para todo o ano
 * de todas as lojas e consolidados mensais e anuais, reutilizando as mesmas regras de calcularDreIloMes.
 */
export async function carregarDadosDreGradeAno(params: { ano: number; lojas: Loja[] }): Promise<{
  mapaCelula: Map<string, CelulaDreIloGrade> // chave: `${lojaNumero}_${competencia}`
  mapaTotalLoja: Map<number, CelulaDreIloGrade> // chave: lojaNumero (1..11)
  mapaTotalMes: Map<string, CelulaDreIloGrade> // chave: competencia YYYY-MM
  totalGeral: CelulaDreIloGrade
}> {
  const { ano, lojas } = params
  const competencias: string[] = []
  for (let m = 1; m <= 12; m++) {
    competencias.push(`${ano}-${String(m).padStart(2, '0')}`)
  }

  // Prepara mapeamento de lojas
  const lojaMap = new Map<string, Loja>()
  const lojaIdParaNumero = new Map<string, number>()
  for (const l of lojas) {
    lojaMap.set(l.id, l)
    const num = parseInt(l.codigo.replace(/\D/g, ''), 10)
    if (!isNaN(num) && num >= 1 && num <= 11) {
      lojaIdParaNumero.set(l.id, num)
    }
  }

  // Executa em paralelo ou em lote por competência chamando calcularDreIloMes para 'todas' e para cada loja
  // Para máxima performance e consistência 100% idêntica ao DRE, para cada mês chamamos calcularDreIloMes
  // tanto para cada loja individual quanto para 'todas' (consolidado do mês).
  const mapaCelula = new Map<string, CelulaDreIloGrade>()
  const mapaTotalLoja = new Map<number, CelulaDreIloGrade>()
  const mapaTotalMes = new Map<string, CelulaDreIloGrade>()
  const totalGeral: CelulaDreIloGrade = {
    faturamento: 0,
    despesas: 0,
    cmv: 0,
    resultado: 0,
    temMargem: false,
  }

  for (let num = 1; num <= 11; num++) {
    mapaTotalLoja.set(num, {
      faturamento: 0,
      despesas: 0,
      cmv: 0,
      resultado: 0,
      temMargem: false,
    })
  }

  // Processa os 12 meses buscando os dados brutos UMA vez por competência (sem fan-out de requisições por loja)
  await Promise.all(
    competencias.map(async (comp) => {
      const dadosBrutos = await carregarDadosBrutosDreMes(comp)

      // 1. DRE consolidado do mês ('todas') calculado em memória
      const dreMesConsolidado = apurarDreIloEmMemoria({
        competencia: comp,
        lojaId: 'todas',
        lojas,
        dadosBrutos,
      })

      mapaTotalMes.set(comp, {
        faturamento: dreMesConsolidado.faturamentoTotal,
        despesas: dreMesConsolidado.despesasOperacionaisCaixa,
        cmv: dreMesConsolidado.cmvTotal,
        resultado: dreMesConsolidado.resultadoIlo,
        temMargem: dreMesConsolidado.temAlgumaMargemDefinida,
      })

      // 2. DRE individual de cada loja no mês calculado em memória a partir dos mesmos dados brutos
      for (const l of lojas) {
        const num = lojaIdParaNumero.get(l.id)
        if (!num) continue

        const dreLoja = apurarDreIloEmMemoria({
          competencia: comp,
          lojaId: l.id,
          lojas,
          dadosBrutos,
        })

        const celula: CelulaDreIloGrade = {
          faturamento: dreLoja.faturamentoTotal,
          despesas: dreLoja.despesasOperacionaisCaixa,
          cmv: dreLoja.cmvTotal,
          resultado: dreLoja.resultadoIlo,
          temMargem: dreLoja.temAlgumaMargemDefinida,
        }

        mapaCelula.set(`${num}_${comp}`, celula)
      }
    }),
  )

  // Agora acumula os totais por loja (soma dos 12 meses daquela loja) e total geral
  for (let num = 1; num <= 11; num++) {
    const tLoja = mapaTotalLoja.get(num)!
    for (const comp of competencias) {
      const cel = mapaCelula.get(`${num}_${comp}`)
      if (cel) {
        tLoja.faturamento += cel.faturamento
        tLoja.despesas += cel.despesas
        tLoja.cmv += cel.cmv
        tLoja.resultado += cel.resultado
        if (cel.temMargem) tLoja.temMargem = true
      }
    }
  }

  for (const comp of competencias) {
    const tMes = mapaTotalMes.get(comp)
    if (tMes) {
      totalGeral.faturamento += tMes.faturamento
      totalGeral.despesas += tMes.despesas
      totalGeral.cmv += tMes.cmv
      totalGeral.resultado += tMes.resultado
      if (tMes.temMargem) totalGeral.temMargem = true
    }
  }

  return {
    mapaCelula,
    mapaTotalLoja,
    mapaTotalMes,
    totalGeral,
  }
}

/**
 * Carrega e consolida os dados de DRE/ILO (Faturamento, Despesas de Caixa, CMV e Resultado)
 * para uma lista arbitrária de competências e uma loja opcional (ou 'todas'),
 * reutilizando exatamente as mesmas apurações de calcularDreIloMes.
 * Retorna um mapa por lojaId contendo o acumulado de todas as competências informadas,
 * além do consolidado geral.
 */
export async function carregarDadosDreCompetencias(params: {
  competencias: string[]
  lojas: Loja[]
  lojaId?: string
  parcelasPrecarregadas?: DespesaParcela[]
}): Promise<{
  mapaPorLojaId: Map<string, CelulaDreIloGrade>
  totalConsolidado: CelulaDreIloGrade
}> {
  const { competencias, lojas, lojaId, parcelasPrecarregadas } = params

  const mapaPorLojaId = new Map<string, CelulaDreIloGrade>()
  for (const l of lojas) {
    mapaPorLojaId.set(l.id, {
      faturamento: 0,
      despesas: 0,
      cmv: 0,
      resultado: 0,
      temMargem: false,
    })
  }

  const totalConsolidado: CelulaDreIloGrade = {
    faturamento: 0,
    despesas: 0,
    cmv: 0,
    resultado: 0,
    temMargem: false,
  }

  if (competencias.length === 0) {
    return { mapaPorLojaId, totalConsolidado }
  }

  const lojasParaCalcular =
    lojaId && lojaId !== 'todas' ? lojas.filter((l) => l.id === lojaId) : lojas

  // Ordena competências para determinar o intervalo total [primeira-01, última-último-dia]
  const compsOrdenadas = [...competencias].sort()
  const primeiraComp = compsOrdenadas[0]
  const ultimaComp = compsOrdenadas[compsOrdenadas.length - 1]
  const [ultAnoStr, ultMesStr] = ultimaComp.split('-')
  const ultAno = parseInt(ultAnoStr, 10)
  const ultMes = parseInt(ultMesStr, 10)
  const ultDia = new Date(ultAno, ultMes, 0).getDate()
  const dataInicioTotal = `${primeiraComp}-01`
  const dataFimTotal = `${ultimaComp}-${String(ultDia).padStart(2, '0')}`

  // Busca os fechamentos UMA vez para o intervalo total das competências selecionadas
  let fechamentosTodos: Fechamento[] = []
  try {
    fechamentosTodos = await comRetry(
      () =>
        pb.collection('fechamentos').getFullList<Fechamento>({
          filter: `data >= '${dataInicioTotal}' && data <= '${dataFimTotal}'`,
          expand: 'loja_id',
        }),
      2,
      300,
      `fechamentos intervalo (${dataInicioTotal} a ${dataFimTotal})`,
    )
  } catch (err) {
    console.error('Erro ao buscar fechamentos consolidado DRE:', err)
  }

  await Promise.all(
    competencias.map(async (comp) => {
      // Repassa as parcelas pré-carregadas e o lote de fechamentos para agrupar em memória
      const dadosBrutos = await carregarDadosBrutosDreMes(
        comp,
        parcelasPrecarregadas,
        fechamentosTodos,
      )

      // 1. Apuração por loja individual da competência (em memória) garantindo todas as lojas mapeadas
      for (const l of lojas) {
        const dreLoja = apurarDreIloEmMemoria({
          competencia: comp,
          lojaId: l.id,
          lojas,
          dadosBrutos,
        })

        const acc = mapaPorLojaId.get(l.id)
        if (acc) {
          acc.faturamento += dreLoja.faturamentoTotal
          acc.despesas += dreLoja.despesasOperacionaisCaixa
          acc.cmv += dreLoja.cmvTotal
          acc.resultado += dreLoja.resultadoIlo
          if (dreLoja.temAlgumaMargemDefinida) {
            acc.temMargem = true
          }
        }
      }
    }),
  )

  // 2. Total consolidado apurado exatamente a partir da mesma fonte (soma das lojas)
  const lojasParaConsolidar =
    lojaId && lojaId !== 'todas' ? lojas.filter((l) => l.id === lojaId) : lojas

  for (const l of lojasParaConsolidar) {
    const dadosLoja = mapaPorLojaId.get(l.id)
    if (dadosLoja) {
      totalConsolidado.faturamento += dadosLoja.faturamento
      totalConsolidado.despesas += dadosLoja.despesas
      totalConsolidado.cmv += dadosLoja.cmv
      totalConsolidado.resultado += dadosLoja.resultado
      if (dadosLoja.temMargem) {
        totalConsolidado.temMargem = true
      }
    }
  }

  return {
    mapaPorLojaId,
    totalConsolidado,
  }
}
=======


export async function alterarLojaLancamento(
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======


=======

=======


export async function alterarLojaLancamento(
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'
=======

=======


=======

=======


export async function alterarLojaLancamento(
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======

=======
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'



=======
import pb from '@/lib/pocketbase/client'
=======
import pb from '@/lib/pocketbase/client'
=======


=======
import pb from '@/lib/pocketbase/client'
=======
import pb from '@/lib/pocketbase/client'
=======


export async function alterarLojaLancamento(
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======

=======
import pb from '@/lib/pocketbase/client'
=======
import pb from '@/lib/pocketbase/client'
=======


export async function alterarLojaLancamento(import pb from '@/lib/pocketbase/client'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import type {
  ClassificacaoDespesa,
  DespesaGrupo,
  DespesaDescricao,
  DespesaFornecedor,
  DespesaLancamento,
  DespesaParcela,
  DreCompetenciaResumo,
  DreMargemCmv,
  DreOperacaoBloco,
  Fechamento,
  FonteFaturamentoDre,
  HistoricoAuditoriaLancamento,
  LinhaDreItem,
  Loja,
  MarcaDespesa,
  MetaDistribuicaoDiaria,
  PeriodicidadeParcelamento,
  PreviewParcelaItem,
  StatusDespesaParcela,
  TipoDespesaLancamento,
} from '@/types'
import { comRetry429, executarFilaExclusoes } from '@/lib/filaExclusao'

// Cache em memória dos IDs de grupos com excluir_dre=true
let cacheGruposExcluidosDre: { ids: string[]; timestamp: number } | null = null

export function invalidarCacheGruposExcluidosDre(): void {
  cacheGruposExcluidosDre = null
}

// Cache curto + deduplicação da consulta pesada de parcelas PAGAS (status='Paga',
// usada pela Grade Dia a Dia, cards DRE e fechamento mês × loja). Sem isso, múltiplos
// efeitos disparam a MESMA consulta em rajada (várias vezes por segundo), saturando o
// rate limit do backend (429 Too Many Requests) e fazendo o POST de salvamento falhar.
// A consulta em voo é compartilhada (Promise única) e o resultado é reutilizado por 30s;
// recargas explícitas pós-mutação chamam invalidarCacheParcelasPagas().
// Cache é chaveado pelo filtro exato da consulta (com ou sem loja específica), para que
// chamadas com lojaId específica também tenham cache + dedup — não só a consulta "todas".
const cacheParcelasPagasPorFiltro = new Map<
  string,
  { dados: DespesaParcela[]; timestamp: number }
>()
const promessasEmVooParcelasPagas = new Map<string, Promise<DespesaParcela[]>>()
const TTL_CACHE_PARCELAS_PAGAS_MS = 30000

export function invalidarCacheParcelasPagas(): void {
  cacheParcelasPagasPorFiltro.clear()
  promessasEmVooParcelasPagas.clear()
  // Limpa também o cache por lançamento (modal de edição): uma mutação de parcelas
  // precisa ser visível na próxima leitura, mesmo dentro do TTL.
  cacheParcelasPorLancamento.clear()
  promessasEmVooParcelasPorLancamento.clear()
}

export async function listarIdsGruposExcluirDre(forcarRecarga = false): Promise<string[]> {
  const agora = Date.now()
  if (
    !forcarRecarga &&
    cacheGruposExcluidosDre &&
    agora - cacheGruposExcluidosDre.timestamp < 30000
  ) {
    return cacheGruposExcluidosDre.ids
  }
  try {
    const res = await comRetry(
      () =>
        pb.collection('despesas_grupos').getFullList<DespesaGrupo>({
          filter: 'excluir_dre = true',
        }),
      2,
      300,
      'despesas_grupos excluir_dre',
    )
    const ids = res.map((g) => g.id)
    cacheGruposExcluidosDre = { ids, timestamp: agora }
    return ids
  } catch (err) {
    console.error('Erro ao buscar grupos com excluir_dre:', err)
    return cacheGruposExcluidosDre?.ids || []
  }
}

/**
 * Normaliza o segmento ou código da loja para o nome canônico de marca
 */
export interface MesDisponivelItem {
  chave: string // "YYYY-MM"
  label: string // "Jan/26"
  ano: number
  mes: number
}

export const MESES_ABREV_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
]

/**
 * Gera os meses disponíveis para o filtro de competências a partir de Jan/2026 em ordem cronológica.
 * Ex.: 2026-01 ("Jan/26") até 2026-12 ("Dez/26") mais o ano seguinte INTEIRO, para permitir
 * lançamentos com data futura (a lista é só filtro: meses distantes demais não atrapalham).
 */
export function gerarMesesDisponiveisDesde2026(): MesDisponivelItem[] {
  const anoAtual = new Date().getFullYear()
  const anoFim = Math.max(2026, anoAtual + 1)
  const lista: MesDisponivelItem[] = []
  for (let ano = 2026; ano <= anoFim; ano++) {
    for (let mes = 1; mes <= 12; mes++) {
      const mesNum = String(mes).padStart(2, '0')
      const chave = `${ano}-${mesNum}`
      const label = `${MESES_ABREV_PT[mes - 1]}/${String(ano).slice(-2)}`
      lista.push({ chave, label, ano, mes })
    }
  }
  return lista
}

/**
 * Converte valor digitado ou armazenado em formato pt-BR ou número puro para number seguro.
 * Exemplos:
 *  - "1.500,50" -> 1500.5
 *  - "1500.50"  -> 1500.5
 *  - "1500,50"  -> 1500.5
 *  - 1500.5     -> 1500.5
 */
export function normalizarValorPtBR(valor: string | number | null | undefined): number {
  if (valor === null || valor === undefined) return 0
  if (typeof valor === 'number') {
    return isNaN(valor) ? 0 : valor
  }
  const limpo = String(valor).trim()
  if (!limpo) return 0

  // Se tiver vírgula (padrão pt-BR com ou sem pontos de milhar, ex: "1.500,50" ou "1500,50")
  if (limpo.includes(',')) {
    const num = parseFloat(limpo.replace(/\./g, '').replace(',', '.'))
    return isNaN(num) ? 0 : num
  }

  // Se não tem vírgula, pode ser número puro "1500.50" ou inteiro "1500"
  const num = parseFloat(limpo)
  return isNaN(num) ? 0 : num
}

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
    const filters: string[] = ['ativo = true']
    if (marcaFiltro && marcaFiltro !== 'Todas') {
      filters.push(`(marca = '${marcaFiltro}' || marca = 'Todas')`)
    }
    const filter = filters.join(' && ')
    const lista = await pb.collection('despesas_grupos').getFullList<DespesaGrupo>({
      filter,
      sort: 'nome',
    })
    return [...lista].sort((a, b) =>
      (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' }),
    )
  } catch (err) {
    console.error('Erro ao listar grupos de despesas:', err)
    return []
  }
}

export async function criarDespesaGrupo(dados: Partial<DespesaGrupo>): Promise<DespesaGrupo> {
  invalidarCacheGruposExcluidosDre()
  return await pb.collection('despesas_grupos').create<DespesaGrupo>({
    nome: dados.nome?.trim(),
    marca: dados.marca || 'Cacau Show',
    ativo: dados.ativo ?? true,
    ordem: dados.ordem ?? 0,
    observacoes: dados.observacoes?.trim() || '',
    excluir_dre: dados.excluir_dre ?? false,
  })
}

export async function atualizarDespesaGrupo(
  id: string,
  dados: Partial<DespesaGrupo>,
): Promise<DespesaGrupo> {
  invalidarCacheGruposExcluidosDre()
  return await pb.collection('despesas_grupos').update<DespesaGrupo>(id, dados)
}

export async function excluirDespesaGrupo(id: string): Promise<boolean> {
  try {
    invalidarCacheGruposExcluidosDre()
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

export async function listarDespesasDescricoes(
  grupoId?: string,
  apenasAtivas: boolean = true,
): Promise<DespesaDescricao[]> {
  try {
    const parts: string[] = []
    if (apenasAtivas) parts.push('ativo = true')
    if (grupoId) parts.push(`grupo_id = '${grupoId}'`)
    const filter = parts.join(' && ')
    const lista = await pb.collection('despesas_descricoes').getFullList<DespesaDescricao>({
      filter,
      sort: 'descricao_padronizada',
      expand: 'grupo_id',
    })
    return [...lista].sort((a, b) =>
      (a.descricao_padronizada || '').localeCompare(b.descricao_padronizada || '', 'pt-BR', {
        sensitivity: 'base',
      }),
    )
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

export async function listarDespesasFornecedores(
  apenasAtivos: boolean = true,
): Promise<DespesaFornecedor[]> {
  try {
    const filter = apenasAtivos ? 'ativo = true' : ''
    const lista = await pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>({
      filter,
      sort: 'nome_padronizado',
    })
    return [...lista].sort((a, b) =>
      (a.nome_padronizado || '').localeCompare(b.nome_padronizado || '', 'pt-BR', {
        sensitivity: 'base',
      }),
    )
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

/**
 * Normaliza um nome de fornecedor para comparação dedup: minúsculas, sem acentos,
 * espaços colapsados (ex: 'PADARIA REIS' === 'Padaria Reis' === 'padaria  reis')
 */
function chaveNormalizadaFornecedor(nome: string): string {
  return (nome || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

/**
 * AUTO-CADASTRO de fornecedor digitado livremente em lançamento (padrão do cartão da
 * empresa): procura em despesas_fornecedores por nome normalizado (case-insensitive,
 * sem acentos); se não existir, cria com Title Case (conectivos minúsculos), marca da
 * loja e loja da lançamento; se já existir mas sem vínculo com a loja/marca, adiciona.
 * Lança erro em falha de rede/validação (o chamador decide continuar ou abortar).
 */
export async function obterOuCriarFornecedorDespesaPorNome(
  nome: string,
  loja: Loja | null | undefined,
): Promise<DespesaFornecedor | null> {
  const nomeLimpo = (nome || '').trim()
  if (!nomeLimpo || !loja) return null

  const nomePadronizado = capitalizarTitulo(nomeLimpo)
  const marcaLoja = identificarMarcaLoja(loja)
  const siglaLoja = normalizarCodigoLojaParaSigla(loja.codigo)
  const chaveBusca = chaveNormalizadaFornecedor(nomePadronizado)

  try {
    const existentes = await comRetry(
      () => pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>(),
      2,
      300,
      'despesas_fornecedores (auto-cadastro)',
    )
    const existente = existentes.find(
      (f) => chaveNormalizadaFornecedor(f.nome_padronizado) === chaveBusca,
    )
    if (existente) {
      // Enriquecer vínculos se o cadastro antigo não cobrir a loja/marca atual
      const marcasNorm = normalizarArrayStrings(existente.marcas)
      const lojasNorm = normalizarArrayStrings(existente.lojas_codigos)
      const precisaMarca =
        marcasNorm.length === 0 ||
        !marcasNorm.some((m) => {
          const nm = m.trim().toLowerCase()
          return nm === 'todas' || nm.includes(marcaLoja.toLowerCase().split(' ')[0])
        })
      const precisaLoja =
        lojasNorm.length === 0 ||
        !lojasNorm.some((c) => normalizarCodigoLojaParaSigla(c) === siglaLoja)

      if (precisaMarca || precisaLoja) {
        const novasMarcas = precisaMarca ? [...marcasNorm, marcaLoja] : marcasNorm
        const novasLojas = precisaLoja ? [...lojasNorm, siglaLoja] : lojasNorm
        try {
          return await pb
            .collection('despesas_fornecedores')
            .update<DespesaFornecedor>(existente.id, {
              marcas: Array.from(new Set(novasMarcas)),
              lojas_codigos: Array.from(new Set(novasLojas)),
            })
        } catch (eUpd) {
          console.warn('Aviso ao enriquecer vínculos do fornecedor existente:', eUpd)
          return existente
        }
      }
      return existente
    }

    return await pb.collection('despesas_fornecedores').create<DespesaFornecedor>({
      nome_padronizado: nomePadronizado,
      marcas: [marcaLoja],
      lojas_codigos: siglaLoja ? [siglaLoja] : [],
      ativo: true,
      observacoes: 'Cadastro automático ao lançar CMV com fornecedor digitado',
    })
  } catch (err: any) {
    // Corrida: outro usuário criou o mesmo fornecedor entre a busca e o insert
    if (err?.status === 400 || String(err).includes('UNIQUE')) {
      try {
        const existentes = await pb
          .collection('despesas_fornecedores')
          .getFullList<DespesaFornecedor>()
        return (
          existentes.find((f) => chaveNormalizadaFornecedor(f.nome_padronizado) === chaveBusca) ||
          null
        )
      } catch {
        return null
      }
    }
    console.warn('Erro ao auto-cadastrar fornecedor de despesas:', err)
    return null
  }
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
  classificacao?: ClassificacaoDespesa // 'CMV' | 'Despesa'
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
  rateio_id?: string
}

/**
 * Lista todos os lançamentos que pertencem ao mesmo lote de rateio
 * (mesmo rateio_id), incluindo o próprio lançamento informado.
 */
export async function listarLancamentosPorRateioId(rateioId: string): Promise<DespesaLancamento[]> {
  const idLimpo = (rateioId || '').trim()
  if (!idLimpo) return []
  try {
    return await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
      filter: `rateio_id = '${idLimpo}'`,
      sort: 'created',
      expand: 'loja_id,grupo_id,descricao_id,fornecedor_id',
    })
  } catch (err) {
    console.error('Erro ao listar lançamentos do rateio:', err)
    return []
  }
}

export async function listarLancamentosDespesas(
  competencia?: string | string[],
  lojaId?: string,
  tipoFiltro?: TipoDespesaLancamento,
  classificacaoFiltro?: ClassificacaoDespesa,
): Promise<DespesaLancamento[]> {
  try {
    const filters: string[] = []
    if (Array.isArray(competencia)) {
      if (competencia.length > 0) {
        const orComps = competencia.map((c) => `competencia = '${c}'`).join(' || ')
        filters.push(`(${orComps})`)
      } else {
        filters.push(`id = '__nenhum__'`)
      }
    } else if (competencia) {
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
    if (classificacaoFiltro) {
      filters.push(`classificacao = '${classificacaoFiltro}'`)
    }
    const filter = filters.length > 0 ? filters.join(' && ') : ''

    const lista = await pb.collection('despesas_lancamentos').getFullList<DespesaLancamento>({
      filter,
      sort: '-created',
      expand: 'loja_id,grupo_id,descricao_id,fornecedor_id',
    })

    // Backfill defensivo de expand/descrições/fornecedores caso faltem no expand
    // Coleta IDs que precisam de enriquecimento
    const missingFornIds = new Set<string>()
    const missingDescIds = new Set<string>()

    for (const item of lista) {
      if (item.fornecedor_id && (!item.expand?.fornecedor_id || !item.fornecedor_nome)) {
        missingFornIds.add(item.fornecedor_id)
      }
      if (item.descricao_id && !item.expand?.descricao_id) {
        missingDescIds.add(item.descricao_id)
      }
    }

    const mapaForn = new Map<string, DespesaFornecedor>()
    const mapaDesc = new Map<string, DespesaDescricao>()

    if (missingFornIds.size > 0) {
      try {
        const forns = await pb.collection('despesas_fornecedores').getFullList<DespesaFornecedor>()
        for (const f of forns) mapaForn.set(f.id, f)
      } catch (eForn) {
        console.warn('Aviso ao carregar fornecedores auxiliares:', eForn)
      }
    }

    if (missingDescIds.size > 0) {
      try {
        const descs = await pb.collection('despesas_descricoes').getFullList<DespesaDescricao>({
          expand: 'grupo_id',
        })
        for (const d of descs) mapaDesc.set(d.id, d)
      } catch (eDesc) {
        console.warn('Aviso ao carregar descrições auxiliares:', eDesc)
      }
    }

    for (const item of lista) {
      if (item.fornecedor_id && mapaForn.has(item.fornecedor_id)) {
        const f = mapaForn.get(item.fornecedor_id)!
        if (!item.expand) item.expand = {}
        if (!item.expand.fornecedor_id) item.expand.fornecedor_id = f
        if (!item.fornecedor_nome) item.fornecedor_nome = f.nome_padronizado
      }
      if (item.descricao_id && mapaDesc.has(item.descricao_id)) {
        const d = mapaDesc.get(item.descricao_id)!
        if (!item.expand) item.expand = {}
        if (!item.expand.descricao_id) item.expand.descricao_id = d
      }
    }

    return lista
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

  const classificacaoFinal: ClassificacaoDespesa =
    input.classificacao || (tipoFinal === 'fornecedor' ? 'CMV' : 'Despesa')

  const labelTipo = `${tipoFinal === 'fornecedor' ? 'fornecedor' : 'despesa'} [${classificacaoFinal}]`

  if (input.id) {
    // Edição com trilha de auditoria
    const atual = await pb.collection('despesas_lancamentos').getOne<DespesaLancamento>(input.id)

    const historicoAtual = Array.isArray(atual.historico_auditoria)
      ? [...atual.historico_auditoria]
      : []

    const valorMudou = Math.abs((atual.valor || 0) - input.valor) >= 0.005
    const lojaMudou = (atual.loja_id || '') !== (input.loja_id || '')
    const fornecedorMudou =
      (atual.fornecedor_id || null) !== (input.fornecedor_id || null) ||
      (atual.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim()
    const classificacaoMudou = (atual.classificacao || '') !== classificacaoFinal
    const tipoMudou = (atual.tipo || '') !== tipoFinal

    const entradaAuditoria: HistoricoAuditoriaLancamento = {
      data: agoraIso,
      usuario_id: input.usuario_id,
      usuario_nome: input.usuario_nome,
      valor_anterior: atual.valor,
      valor_novo: input.valor,
      acao: 'edicao',
      detalhes:
        input.motivo_auditoria ||
        (lojaMudou
          ? `Loja de ${labelTipo} alterada de ${atual.loja_id} para ${input.loja_id}`
          : `Valor de ${labelTipo} alterado de R$ ${atual.valor.toFixed(2)} para R$ ${input.valor.toFixed(2)}`),
    }
    historicoAtual.push(entradaAuditoria)

    // Também registra na auditoria geral
    try {
      const userAuditId =
        input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

      if (userAuditId) {
        await pb.collection('auditoria').create({
          usuario_id: userAuditId,
          entidade: 'despesas_lancamentos',
          registro_id: input.id,
          campo: lojaMudou ? 'loja_id' : valorMudou ? 'valor' : 'edicao',
          valor_anterior: lojaMudou ? String(atual.loja_id) : String(atual.valor),
          valor_novo: lojaMudou ? String(input.loja_id) : String(input.valor),
          justificativa:
            input.motivo_auditoria ||
            `Edição de ${labelTipo} em ${competencia} por ${input.usuario_nome || 'usuário'}`,
        })
      }
    } catch (e) {
      console.warn('Aviso ao registrar auditoria geral:', e)
    }

    // Buscar SEMPRE as parcelas existentes para sincronizar vencimento (se a data mudou),
    // reprecificar valor (se o valor mudou) e propagar ATRIBUIÇÃO (loja/fornecedor/classificação/tipo)
    // para TODAS as parcelas do lançamento, INCLUSIVE as 'Paga'.
    // Imutáveis em parcela 'Paga' continuam: valor, data_vencimento, data_pagamento e status.
    let parcelasAtualizadasRetorno: DespesaParcela[] = []
    let qtdParcelasReais = 0
    const dataAnteriorLimpa = (atual.data || '').trim().slice(0, 10)
    const dataMudou = dataAnteriorLimpa && dataAnteriorLimpa !== dataLimpa
    const deltaDias = dataMudou ? calcularDeltaDias(dataLimpa, dataAnteriorLimpa) : 0

    try {
      const parcelasExistentes = await listarParcelasPorLancamento(input.id)
      qtdParcelasReais = parcelasExistentes.length
      const parcelasPendentes = parcelasExistentes.filter((p) => p.status === 'Pendente')

      // Verifica se qualquer parcela existente (Pendente ou Paga) diverge em atribuição do input
      // (autorrepara casos já divergentes, mesmo sem alteração de campos no lançamento pai)
      const algumaParcelaDivergeAtribuicao = parcelasExistentes.some(
        (p) =>
          (p.loja_id || '') !== (input.loja_id || '') ||
          (p.fornecedor_id || null) !== (input.fornecedor_id || null) ||
          (p.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim() ||
          (p.classificacao || '') !== classificacaoFinal ||
          (p.tipo || '') !== tipoFinal,
      )

      const dispararSincronizacao =
        (parcelasPendentes.length > 0 && (valorMudou || (dataMudou && deltaDias !== 0))) ||
        lojaMudou ||
        fornecedorMudou ||
        classificacaoMudou ||
        tipoMudou ||
        algumaParcelaDivergeAtribuicao

      if (parcelasExistentes.length > 0 && dispararSincronizacao) {
        // Se o valor mudou, calcula a reprecificação apenas das pendentes
        const reprecificadas =
          valorMudou && parcelasPendentes.length > 0
            ? calcularReprecificacaoParcelasPendentes(parcelasPendentes, input.valor)
            : []
        const mapaNovosValores = new Map(reprecificadas.map((r) => [r.id, r.valorNovo]))

        // Mapeia atualizações para parcelas pendentes e pagas
        const mudancasParcelas: Array<{
          parcela: DespesaParcela
          payload: Partial<DespesaParcela>
          vencimentoAnterior?: string
          vencimentoNovo?: string
          valorAnterior?: number
          valorNovo?: number
          pagamentoAnterior?: string
          pagamentoNovo?: string
          ehPaga: boolean
          lojaAnterior?: string
          lojaNova?: string
        }> = []

        for (const p of parcelasExistentes) {
          const ehPaga = p.status === 'Paga'

          // Payload de ATRIBUIÇÃO (centro de custo) comum a todas
          const payload: any = {
            tipo: tipoFinal,
            classificacao: classificacaoFinal,
            loja_id: input.loja_id,
            fornecedor_id: input.fornecedor_id || null,
            fornecedor_nome: input.fornecedor_nome?.trim() || '',
          }

          let mudouCampo = false
          let vAnterior: number | undefined
          let vNovo: number | undefined
          let vencAnt: string | undefined
          let vencNov: string | undefined

          // Se for Pendente, aplica também reprecificação de valor e deslocamento de vencimento
          if (!ehPaga) {
            if (valorMudou && mapaNovosValores.has(p.id)) {
              vAnterior = p.valor || 0
              vNovo = mapaNovosValores.get(p.id)!
              payload.valor = vNovo
              mudouCampo = true
            }

            if (dataMudou && deltaDias !== 0 && p.data_vencimento) {
              vencAnt = p.data_vencimento.slice(0, 10)
              vencNov = somarDiasISO(vencAnt, deltaDias)
              payload.data_vencimento = vencNov
              mudouCampo = true
            }
          }

          // PAGA: propaga SOMENTE a data de pagamento pelo mesmo delta da data do
          // lançamento (autorização explícita do usuário: data de parcela Paga é
          // editável; valor, status e data de vencimento permanecem imutáveis). Sem
          // data de pagamento gravada, nada é inventado.
          let pagAnt: string | undefined
          let pagNov: string | undefined
          if (ehPaga && dataMudou && deltaDias !== 0 && p.data_pagamento) {
            pagAnt = p.data_pagamento.slice(0, 10)
            pagNov = somarDiasISO(pagAnt, deltaDias)
            if (pagNov !== pagAnt) {
              payload.data_pagamento = pagNov
              mudouCampo = true
            }
          }

          // Se loja, fornecedor, classificação ou tipo divergirem da parcela existente
          const divergeLoja = (p.loja_id || '') !== (input.loja_id || '')
          const divergeFornecedor =
            (p.fornecedor_id || null) !== (input.fornecedor_id || null) ||
            (p.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim()
          const divergeClassificacao = (p.classificacao || '') !== classificacaoFinal
          const divergeTipo = (p.tipo || '') !== tipoFinal

          if (divergeLoja || divergeFornecedor || divergeClassificacao || divergeTipo) {
            mudouCampo = true
          }

          if (mudouCampo) {
            mudancasParcelas.push({
              parcela: p,
              payload,
              vencimentoAnterior: vencAnt,
              vencimentoNovo: vencNov,
              valorAnterior: vAnterior,
              valorNovo: vNovo,
              ehPaga,
              pagamentoAnterior: pagAnt,
              pagamentoNovo: pagNov,
              lojaAnterior: p.loja_id || '',
              lojaNova: input.loja_id || '',
            })
          }
        }

        if (mudancasParcelas.length > 0) {
          try {
            const batch = pb.createBatch()
            for (const item of mudancasParcelas) {
              batch.collection('despesas_parcelas').update(item.parcela.id, item.payload)
            }
            const batchRes = await batch.send()
            for (const item of batchRes) {
              if ((item as any)?.body) {
                parcelasAtualizadasRetorno.push((item as any).body as DespesaParcela)
              }
            }
          } catch (errBatch) {
            console.warn(
              'Erro ao atualizar parcelas via batch, usando fallback individual:',
              errBatch,
            )
            for (const item of mudancasParcelas) {
              try {
                const at = await pb
                  .collection('despesas_parcelas')
                  .update<DespesaParcela>(item.parcela.id, item.payload)
                parcelasAtualizadasRetorno.push(at)
              } catch (errSingle) {
                console.error(`Erro ao atualizar parcela ${item.parcela.id}:`, errSingle)
              }
            }
          }

          // Se o batch retornou menos que o total, mescla com as existentes atualizadas
          if (parcelasAtualizadasRetorno.length < mudancasParcelas.length) {
            const mapaAtualizadas = new Map(parcelasAtualizadasRetorno.map((p) => [p.id, p]))
            parcelasAtualizadasRetorno = mudancasParcelas.map((m) => {
              if (mapaAtualizadas.has(m.parcela.id)) {
                return mapaAtualizadas.get(m.parcela.id)!
              }
              return { ...m.parcela, ...m.payload } as DespesaParcela
            })
          }

          // Auditoria de mudança de data de vencimento (apenas pendentes)
          const mudancasData = mudancasParcelas.filter(
            (m) => !m.ehPaga && m.vencimentoAnterior && m.vencimentoNovo,
          )
          if (mudancasData.length > 0) {
            const detalhesVenc = mudancasData
              .map(
                (m) =>
                  `parcela ${m.parcela.identificador_parcela || m.parcela.numero_parcela || m.parcela.id}: vencimento de ${m.vencimentoAnterior} para ${m.vencimentoNovo}`,
              )
              .join('; ')

            const entradaAuditoriaData: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              data_anterior: dataAnteriorLimpa,
              data_nova: dataLimpa,
              acao: 'edicao',
              detalhes: `Vencimento de parcelas pendentes ajustado (${mudancasData.length} parcela(s), delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesVenc}`,
            }
            historicoAtual.push(entradaAuditoriaData)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'data_vencimento_parcelas_pendentes',
                  valor_anterior: dataAnteriorLimpa,
                  valor_novo: dataLimpa,
                  justificativa:
                    input.motivo_auditoria ||
                    `Ajuste de vencimento de ${mudancasData.length} parcela(s) pendente(s) após alteração da data do lançamento de ${dataAnteriorLimpa} para ${dataLimpa} (delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesVenc}`,
                })
              }
            } catch (eDataAud) {
              console.warn('Aviso ao registrar auditoria de parcelas data:', eDataAud)
            }
          }

          // Auditoria da mudança de data de pagamento das parcelas PAGAS (só a data)
          const mudancasPagasData = mudancasParcelas.filter(
            (m) => m.ehPaga && m.pagamentoAnterior && m.pagamentoNovo,
          )
          if (mudancasPagasData.length > 0) {
            const detalhesPagasData = mudancasPagasData
              .map(
                (m) =>
                  `parcela ${m.parcela.identificador_parcela || m.parcela.numero_parcela || m.parcela.id}: pagamento de ${m.pagamentoAnterior} para ${m.pagamentoNovo}`,
              )
              .join('; ')

            const entradaAuditoriaPagasData: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              data_anterior: dataAnteriorLimpa,
              data_nova: dataLimpa,
              acao: 'edicao',
              detalhes: `Data de pagamento de parcelas Pagas reposicionada (${mudancasPagasData.length} parcela(s), delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesPagasData} (valor e status preservados)`,
            }
            historicoAtual.push(entradaAuditoriaPagasData)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'data_pagamento_parcelas_pagas',
                  valor_anterior: dataAnteriorLimpa,
                  valor_novo: dataLimpa,
                  justificativa:
                    input.motivo_auditoria ||
                    `Reposicionamento da data de pagamento de ${mudancasPagasData.length} parcela(s) Paga(s) após alteração da data do lançamento de ${dataAnteriorLimpa} para ${dataLimpa} (delta ${deltaDias >= 0 ? '+' : ''}${deltaDias} dias): ${detalhesPagasData} — valor e status preservados`,
                })
              }
            } catch (ePagasDataAud) {
              console.warn(
                'Aviso ao registrar auditoria de data de pagamento das pagas:',
                ePagasDataAud,
              )
            }
          }

          // Auditoria de reprecificação (se valor mudou)
          if (valorMudou && reprecificadas.length > 0) {
            const detalhesReprecificacao = reprecificadas
              .map(
                (r) =>
                  `parcela ${r.id}: de R$ ${r.valorAnterior.toFixed(2)} para R$ ${r.valorNovo.toFixed(2)}`,
              )
              .join('; ')

            const entradaAuditoriaParcelas: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              valor_anterior: atual.valor,
              valor_novo: input.valor,
              acao: 'edicao',
              detalhes: `Parcelas pendentes reprecificadas (${reprecificadas.length} parcela(s)): ${detalhesReprecificacao}`,
            }
            historicoAtual.push(entradaAuditoriaParcelas)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'valor_parcelas_pendentes',
                  valor_anterior: String(atual.valor),
                  valor_novo: String(input.valor),
                  justificativa: `Reprecificação automática de ${reprecificadas.length} parcela(s) pendente(s) após edição do valor do lançamento para R$ ${input.valor.toFixed(2)} por ${input.usuario_nome || 'usuário'}: ${detalhesReprecificacao}`,
                })
              }
            } catch (eParcAud) {
              console.warn('Aviso ao registrar auditoria de parcelas reprecificadas:', eParcAud)
            }
          }

          // Auditoria de mudança de loja / fornecedor / classificação / tipo nas parcelas PENDENTES
          const mudancasPendentes = mudancasParcelas.filter((m) => !m.ehPaga)
          if (
            mudancasPendentes.length > 0 &&
            (lojaMudou ||
              fornecedorMudou ||
              classificacaoMudou ||
              tipoMudou ||
              algumaParcelaDivergeAtribuicao)
          ) {
            const motivosLojas: string[] = []
            if (lojaMudou || mudancasPendentes.some((m) => m.lojaAnterior !== m.lojaNova))
              motivosLojas.push(`loja alterada para ${input.loja_id}`)
            if (fornecedorMudou)
              motivosLojas.push(
                `fornecedor alterado para ${input.fornecedor_nome || input.fornecedor_id || 'vazio'}`,
              )
            if (classificacaoMudou)
              motivosLojas.push(`classificação alterada para ${classificacaoFinal}`)
            if (tipoMudou) motivosLojas.push(`tipo alterado para ${tipoFinal}`)
            const textoMudanca = motivosLojas.join(', ')

            const entradaAuditoriaLoja: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              acao: 'edicao',
              detalhes: `Parcelas pendentes sincronizadas (${mudancasPendentes.length} parcela(s)): ${textoMudanca}`,
            }
            historicoAtual.push(entradaAuditoriaLoja)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: lojaMudou
                    ? 'loja_id_parcelas_pendentes'
                    : 'sincronizacao_parcelas_pendentes',
                  valor_anterior: String(atual.loja_id || ''),
                  valor_novo: String(input.loja_id || ''),
                  justificativa: `Sincronização de ${mudancasPendentes.length} parcela(s) pendente(s) após edição do lançamento: ${textoMudanca} por ${input.usuario_nome || 'usuário'}`,
                })
              }
            } catch (eLojaAud) {
              console.warn('Aviso ao registrar auditoria de parcelas loja/fornecedor:', eLojaAud)
            }
          }

          // Auditoria explícita das parcelas PAGAS alteradas em atribuição
          const mudancasPagas = mudancasParcelas.filter((m) => m.ehPaga)
          if (mudancasPagas.length > 0) {
            const detalhesPagas = mudancasPagas
              .map((m) => {
                const rotuloParc =
                  m.parcela.identificador_parcela ||
                  (m.parcela.numero_parcela
                    ? `${m.parcela.numero_parcela}/${m.parcela.total_parcelas || 1}`
                    : m.parcela.id)
                const partesAtr: string[] = []
                if (m.lojaAnterior !== m.lojaNova) {
                  partesAtr.push(`loja de ${m.lojaAnterior || 'vazia'} para ${m.lojaNova}`)
                }
                if (
                  (m.parcela.fornecedor_id || null) !== (input.fornecedor_id || null) ||
                  (m.parcela.fornecedor_nome || '').trim() !== (input.fornecedor_nome || '').trim()
                ) {
                  partesAtr.push(
                    `fornecedor para ${input.fornecedor_nome || input.fornecedor_id || 'vazio'}`,
                  )
                }
                if ((m.parcela.classificacao || '') !== classificacaoFinal) {
                  partesAtr.push(
                    `classificação de ${m.parcela.classificacao || 'vazia'} para ${classificacaoFinal}`,
                  )
                }
                if ((m.parcela.tipo || '') !== tipoFinal) {
                  partesAtr.push(`tipo de ${m.parcela.tipo || 'vazio'} para ${tipoFinal}`)
                }
                return `parcela ${rotuloParc}: ${partesAtr.join(', ')}`
              })
              .join('; ')

            const entradaAuditoriaPagas: HistoricoAuditoriaLancamento = {
              data: agoraIso,
              usuario_id: input.usuario_id,
              usuario_nome: input.usuario_nome,
              acao: 'edicao',
              detalhes: `Parcelas pagas atualizadas em atribuição (${mudancasPagas.length} parcela(s)): ${detalhesPagas}`,
            }
            historicoAtual.push(entradaAuditoriaPagas)

            try {
              const userAuditId =
                input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

              if (userAuditId) {
                await pb.collection('auditoria').create({
                  usuario_id: userAuditId,
                  entidade: 'despesas_parcelas',
                  registro_id: input.id,
                  campo: 'atribuicao_parcelas_pagas',
                  valor_anterior: String(atual.loja_id || ''),
                  valor_novo: String(input.loja_id || ''),
                  justificativa: `Propagação de atribuição para ${mudancasPagas.length} parcela(s) Paga(s): ${detalhesPagas} por ${input.usuario_nome || 'usuário'}`,
                })
              }
            } catch (ePagasAud) {
              console.warn('Aviso ao registrar auditoria de parcelas pagas:', ePagasAud)
            }
          }
        }
      }
    } catch (errParcs) {
      console.error('Erro ao reprocessar parcelas na edição:', errParcs)
    }

    // Nunca zerar qtd_parcelas no cabeçalho: deriva do total REAL de parcelas em
    // despesas_parcelas; só cai para o input/cabeçalho anterior quando não há parcelas.
    const qtdParcelasEdicao = Math.min(
      Math.max(
        qtdParcelasReais || (input as any).qtd_parcelas || (atual as any).qtd_parcelas || 1,
        1,
      ),
      6,
    )

    const atualizado = await pb
      .collection('despesas_lancamentos')
      .update<DespesaLancamento>(input.id, {
        tipo: tipoFinal,
        classificacao: classificacaoFinal,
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
        rateio_id: input.rateio_id?.trim() || '',
        qtd_parcelas: qtdParcelasEdicao,
        periodicidade:
          qtdParcelasReais > 1
            ? (input.periodicidade as string) || (atual as any).periodicidade || 'mensal'
            : (input.periodicidade as string) || (atual as any).periodicidade || '',
        intervalo_dias: (input as any).intervalo_dias ?? (atual as any).intervalo_dias ?? null,
        atualizado_por_id: input.usuario_id || null,
        atualizado_por_nome: input.usuario_nome || '',
        historico_auditoria: historicoAtual,
      })

    return {
      ...atualizado,
      parcelasGeradas:
        parcelasAtualizadasRetorno.length > 0 ? parcelasAtualizadasRetorno : undefined,
    } as DespesaLancamento & { parcelasGeradas?: DespesaParcela[] }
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

  const qtdParcelasFinal = Math.min(Math.max(input.qtd_parcelas || 1, 1), 6)
  const periodicidadeFinal =
    qtdParcelasFinal > 1
      ? (input.periodicidade as string) || 'mensal'
      : (input.periodicidade as string) || ''

  const criado = await pb.collection('despesas_lancamentos').create<DespesaLancamento>({
    tipo: tipoFinal,
    classificacao: classificacaoFinal,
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
    rateio_id: input.rateio_id?.trim() || '',
    qtd_parcelas: qtdParcelasFinal,
    periodicidade: periodicidadeFinal,
    intervalo_dias: (input as any).intervalo_dias ?? null,
    criado_por_id: input.usuario_id || null,
    criado_por_nome: input.usuario_nome || '',
    atualizado_por_id: input.usuario_id || null,
    atualizado_por_nome: input.usuario_nome || '',
    historico_auditoria: [entradaAuditoria],
  })

  try {
    const userAuditId = input.usuario_id || pb.authStore.record?.id || pb.authStore.model?.id || ''

    if (userAuditId) {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'despesas_lancamentos',
        registro_id: criado.id,
        campo: 'valor',
        valor_anterior: '0',
        valor_novo: String(input.valor),
        justificativa: `Criação de ${labelTipo} em ${dataLimpa} (competência ${competencia}) por ${input.usuario_nome || 'usuário'}`,
      })
    }
  } catch {
    /* intentionally ignored */
  }

  // Criação das parcelas (filhas do lançamento)
  const parcelasParaGravar: PreviewParcelaItem[] =
    input.parcelas_customizadas && input.parcelas_customizadas.length === qtdParcelasFinal
      ? input.parcelas_customizadas
      : gerarParcelasAutomaticas({
          valorTotal: input.valor,
          qtdParcelas: qtdParcelasFinal,
          dataPrimeiroVencimento: dataLimpa,
          periodicidade: (input.periodicidade as PeriodicidadeParcelamento) || 'mensal',
          intervaloDias: input.intervalo_dias,
        })
  // Nunca gravar cabeçalho menor que o total REAL de parcelas geradas
  const qtdParcelas = Math.max(qtdParcelasFinal, parcelasParaGravar.length, 1)
  const periodicidadeGravacao = ((input.periodicidade as string) || 'mensal') as string
  const intervaloDiasGravacao = (input as any).intervalo_dias ?? null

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

  // Gravação em lote (batch) das parcelas geradas
  const parcelasCriadas: DespesaParcela[] = []
  try {
    const batch = pb.createBatch()
    for (const p of parcelasParaGravar) {
      batch.collection('despesas_parcelas').create({
        lancamento_id: criado.id,
        loja_id: input.loja_id,
        tipo: tipoFinal,
        classificacao: classificacaoFinal,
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
    }
    const batchRes = await batch.send()
    for (const item of batchRes) {
      if ((item as any)?.body) {
        parcelasCriadas.push((item as any).body as DespesaParcela)
      }
    }
  } catch (errBatch) {
    console.warn('Erro ao criar parcelas via batch, tentando fallback individual:', errBatch)
    for (const p of parcelasParaGravar) {
      try {
        const criada = await pb.collection('despesas_parcelas').create<DespesaParcela>({
          lancamento_id: criado.id,
          loja_id: input.loja_id,
          tipo: tipoFinal,
          classificacao: classificacaoFinal,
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
        parcelasCriadas.push(criada)
      } catch (errParc) {
        console.warn('Erro ao criar parcela da despesa (fallback):', errParc)
      }
    }
  }

  // Cabeçalho nunca diverge do total real de parcelas: regrava qtd_parcelas/periodicidade/
  // intervalo_dias derivados das parcelas efetivamente criadas.
  if (parcelasCriadas.length !== (criado as any).qtd_parcelas) {
    try {
      await pb.collection('despesas_lancamentos').update(criado.id, {
        qtd_parcelas: parcelasCriadas.length,
        periodicidade: parcelasCriadas.length > 1 ? periodicidadeGravacao : '',
        intervalo_dias: parcelasCriadas.length > 1 ? intervaloDiasGravacao : null,
      })
    } catch (eHeaderFix) {
      console.warn('Aviso ao regravar qtd_parcelas no cabeçalho:', eHeaderFix)
    }
  }

  return {
    ...criado,
    qtd_parcelas: parcelasCriadas.length || qtdParcelasFinal,
    periodicidade: parcelasCriadas.length > 1 ? periodicidadeGravacao : '',
    parcelasGeradas: parcelasCriadas,
  } as DespesaLancamento & { parcelasGeradas?: DespesaParcela[] }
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
/**
 * Converte string YYYY-MM-DD em Date UTC à meia-noite (evita problemas de timezone).
 */
export function parseDataISOUtc(dataISO: string): Date {
  const [ano, mes, dia] = dataISO.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1))
}

/**
 * Formata Date UTC para YYYY-MM-DD.
 */
export function formatarDataISOUtc(d: Date): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dia = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${dia}`
}

/**
 * Calcula a diferença em dias corridos entre duas datas YYYY-MM-DD (dataNova - dataAnterior).
 */
export function calcularDeltaDias(dataNovaISO: string, dataAnteriorISO: string): number {
  const dNova = parseDataISOUtc(dataNovaISO)
  const dAnt = parseDataISOUtc(dataAnteriorISO)
  const diffMs = dNova.getTime() - dAnt.getTime()
  return Math.round(diffMs / (1000 * 60 * 60 * 24))
}

/**
 * Adiciona deltaDias a uma data YYYY-MM-DD retornando YYYY-MM-DD em UTC.
 */
export function somarDiasISO(dataISO: string, deltaDias: number): string {
  if (!deltaDias) return dataISO.slice(0, 10)
  const d = parseDataISOUtc(dataISO)
  d.setUTCDate(d.getUTCDate() + deltaDias)
  return formatarDataISOUtc(d)
}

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
  const n = Math.min(Math.max(params.qtdParcelas || 1, 1), 6)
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

/**
 * Rateio: escala as parcelas do lançamento original para o VALOR RATEADO de uma loja,
 * mantendo as datas/vencimentos e distribuindo proporcionalmente aos centavos das
 * parcelas originais (ajuste do resto na última). As parcelas geradas para cada loja
 * do rateio somam exatamente o valor do cabeçalho daquela loja — nunca o total do rateio.
 */
export function escalarParcelasParaValorRateado(
  parcelas: PreviewParcelaItem[],
  valorRateado: number,
): PreviewParcelaItem[] {
  const n = parcelas.length
  if (n === 0) return []

  const totalCentavos = Math.max(0, Math.round(valorRateado * 100))
  const somaOriginal = parcelas.reduce((acc, p) => acc + Math.round((p.valor || 0) * 100), 0)

  if (somaOriginal <= 0) {
    // Fallback: divide igualmente entre as parcelas, ajustando o resto na última
    const base = Math.floor(totalCentavos / n)
    const resto = totalCentavos - base * n
    return parcelas.map((p, i) => ({
      ...p,
      valor: (i === n - 1 ? base + resto : base) / 100,
    }))
  }

  const resultado: PreviewParcelaItem[] = []
  let acumulado = 0
  for (let i = 0; i < n; i++) {
    const original = Math.round((parcelas[i].valor || 0) * 100)
    let centavos: number
    if (i === n - 1) {
      centavos = totalCentavos - acumulado
    } else {
      centavos = Math.round((totalCentavos * original) / somaOriginal)
      acumulado += centavos
    }
    resultado.push({ ...parcelas[i], valor: centavos / 100 })
  }
  return resultado
}

/**
 * Calcula os novos valores das parcelas pendentes distribuindo o valor novo igualmente
 * e ajustando os centavos na última parcela pendente (mesmo critério de gerarParcelasAutomaticas).
 * Retorna lista de { id, valorNovo, valorAnterior } para as parcelas pendentes.
 */
export function calcularReprecificacaoParcelasPendentes(
  parcelasPendentes: DespesaParcela[],
  valorNovoTotal: number,
): Array<{ id: string; valorNovo: number; valorAnterior: number }> {
  const n = parcelasPendentes.length
  if (n === 0) return []

  const totalCentavos = Math.max(0, Math.round(valorNovoTotal * 100))
  const centavosBase = Math.floor(totalCentavos / n)
  const restoCentavos = totalCentavos - centavosBase * n

  // Ordena por numero_parcela para garantir que a última parcela receba o ajuste de centavos
  const ordenadas = [...parcelasPendentes].sort(
    (a, b) => (a.numero_parcela || 0) - (b.numero_parcela || 0),
  )

  return ordenadas.map((p, idx) => {
    const ehUltima = idx === n - 1
    const centavosDesta = ehUltima ? centavosBase + restoCentavos : centavosBase
    const valorNovo = centavosDesta / 100
    return {
      id: p.id,
      valorNovo,
      valorAnterior: p.valor || 0,
    }
  })
}

// ==========================================
// AGENDA DE PRÓXIMOS PAGAMENTOS (PARCELAS)
// ==========================================

/**
 * Busca todas as parcelas de despesas uma única vez do backend,
 * sem filtro de status (traz Pendente e Paga), com sort e expand completos.
 * Usada para deduplicação no carregamento da tela /despesas.
 */
export async function carregarTodasParcelasUmaVez(): Promise<DespesaParcela[]> {
  try {
    return await comRetry(
      () =>
        pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
          sort: 'data_vencimento',
          expand: 'lancamento_id,loja_id,fornecedor_id,lancamento_id.descricao_id',
        }),
      2,
      300,
      'despesas_parcelas carga unica',
    )
  } catch (err) {
    console.error('Erro ao carregar todas as parcelas de despesas:', err)
    return []
  }
}

export async function listarParcelasDespesas(
  filtros?: {
    lojaId?: string
    status?: StatusDespesaParcela
    fornecedorId?: string
  },
  parcelasPrecarregadas?: DespesaParcela[],
): Promise<DespesaParcela[]> {
  try {
    if (parcelasPrecarregadas) {
      let lista = parcelasPrecarregadas
      if (filtros?.lojaId && filtros.lojaId !== 'todas') {
        lista = lista.filter((p) => p.loja_id === filtros.lojaId)
      }
      if (filtros?.status) {
        lista = lista.filter((p) => p.status === filtros.status)
      }
      if (filtros?.fornecedorId) {
        lista = lista.filter((p) => p.fornecedor_id === filtros.fornecedorId)
      }
      return [...lista].sort((a, b) =>
        (a.data_vencimento || '').localeCompare(b.data_vencimento || ''),
      )
    }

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
      expand: 'lancamento_id,loja_id,fornecedor_id,lancamento_id.descricao_id',
    })
  } catch (err) {
    console.error('Erro ao listar parcelas de despesas:', err)
    return []
  }
}

// Cache curto + dedup por lançamento (modal de edição): abre o lápis N vezes seguidas
// sem disparar N requisições iguais em rajada.
const cacheParcelasPorLancamento = new Map<string, { dados: DespesaParcela[]; timestamp: number }>()
const promessasEmVooParcelasPorLancamento = new Map<string, Promise<DespesaParcela[]>>()

export function listarParcelasPorLancamento(lancamentoId: string): Promise<DespesaParcela[]> {
  const agora = Date.now()
  const cache = cacheParcelasPorLancamento.get(lancamentoId)
  if (cache && agora - cache.timestamp < TTL_CACHE_PARCELAS_PAGAS_MS) {
    return Promise.resolve(cache.dados)
  }
  const emVoo = promessasEmVooParcelasPorLancamento.get(lancamentoId)
  if (emVoo) return emVoo
  const busca = pb
    .collection('despesas_parcelas')
    .getFullList<DespesaParcela>({
      filter: `lancamento_id = '${lancamentoId}'`,
      sort: 'numero_parcela',
    })
    .then((res) => {
      cacheParcelasPorLancamento.set(lancamentoId, { dados: res, timestamp: Date.now() })
      return res
    })
    .catch((err) => {
      console.error('Erro ao listar parcelas por lançamento:', err)
      return [] as DespesaParcela[]
    })
    .finally(() => {
      promessasEmVooParcelasPorLancamento.delete(lancamentoId)
    })
  promessasEmVooParcelasPorLancamento.set(lancamentoId, busca)
  return busca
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

/**
 * Grava status 'Paga' + data_pagamento informada em lote para múltiplas parcelas (Item 3).
 * Utiliza pb.createBatch() para uma única requisição atômica em bloco.
 */
export async function marcarParcelasComoPagasEmBloco(params: {
  parcelaIds: string[]
  dataPagamento: string // "YYYY-MM-DD"
  usuarioId?: string
  usuarioNome?: string
}): Promise<{ sucesso: boolean; atualizadas: DespesaParcela[]; total: number }> {
  const { parcelaIds, dataPagamento, usuarioId, usuarioNome } = params
  if (!parcelaIds || parcelaIds.length === 0) {
    return { sucesso: true, atualizadas: [], total: 0 }
  }

  const payload = {
    status: 'Paga',
    data_pagamento: dataPagamento,
    pago_por_id: usuarioId || null,
    pago_por_nome: usuarioNome || '',
  }

  const atualizadas: DespesaParcela[] = []

  try {
    const batch = pb.createBatch()
    for (const id of parcelaIds) {
      batch.collection('despesas_parcelas').update(id, payload)
    }
    const res = await batch.send()
    for (const item of res) {
      if ((item as any)?.body) {
        atualizadas.push((item as any).body as DespesaParcela)
      }
    }
    return { sucesso: true, atualizadas, total: atualizadas.length }
  } catch (errBatch) {
    console.warn('Erro ao atualizar parcelas em lote via batch, tentando fallback:', errBatch)
    // Fallback sequencial caso o endpoint de batch do backend apresente inconsistência
    for (const id of parcelaIds) {
      try {
        const at = await pb.collection('despesas_parcelas').update<DespesaParcela>(id, payload)
        atualizadas.push(at)
      } catch (errSingle) {
        console.error(`Erro ao atualizar parcela ${id}:`, errSingle)
      }
    }
    return { sucesso: atualizadas.length > 0, atualizadas, total: atualizadas.length }
  }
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

export async function obterTotaisEmAbertoPorFornecedor(
  parcelasPrecarregadas?: DespesaParcela[],
): Promise<Map<string, { totalEmAberto: number; qtdParcelas: number }>> {
  const mapa = new Map<string, { totalEmAberto: number; qtdParcelas: number }>()
  try {
    const parcelasPendentes = parcelasPrecarregadas
      ? parcelasPrecarregadas.filter((p) => p.status === 'Pendente')
      : await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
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

/**
 * Altera a loja de um lançamento existente e propaga a nova loja para TODAS as parcelas
 * vinculadas (inclusive parcelas com status 'Paga'), em loop de updates atômicos/sequenciais.
 * Registra auditoria com usuario_id obrigatório (relação users), loja_anterior e loja_nova.
 */
// ===== Anti N+1 / anti 429: carregamento de lançamentos por id em LOTE =====
// Motivação: telas que resolvem o lançamento de cada parcela (DRE, fechamento, auditoria)
// disparavam dezenas de GET individuais /despesas_lancamentos/records/{id} no mesmo segundo,
// saturando o rate limit (429) e derrubando a apuração do DRE.
// Estratégia: chamadas dentro da mesma janela de 10ms são agrupadas em UMA consulta
// (filter com id em lote), com cache curto por id e dedup de promessa em voo.

const CACHE_LANCAMENTOS_TTL_MS = 30_000
const TAMANHO_LOTE_IDS = 50
const cacheLancamentosPorId = new Map<string, { registro: DespesaLancamento; expiraEm: number }>()
const voosLancamentoPorId = new Map<string, Promise<DespesaLancamento | null>>()

/** Remove lançamentos do cache (tudo, ou apenas um id após alteração). */
export function invalidarCacheLancamentosDespesa(id?: string): void {
  if (id) {
    cacheLancamentosPorId.delete(id)
    voosLancamentoPorId.delete(id)
  } else {
    cacheLancamentosPorId.clear()
  }
}

async function buscarLancamentosEmLote(
  ids: string[],
): Promise<Map<string, DespesaLancamento | null>> {
  const resultado = new Map<string, DespesaLancamento | null>()
  for (const id of ids) {
    resultado.set(id, null)
  }
  try {
    for (let i = 0; i < ids.length; i += TAMANHO_LOTE_IDS) {
      const fatia = ids.slice(i, i + TAMANHO_LOTE_IDS)
      const filtro = fatia.map((id) => `id='${id}'`).join(' || ')
      const registros = await pb
        .collection('despesas_lancamentos')
        .getFullList<DespesaLancamento>({
          filter: filtro,
          expand: 'loja_id,fornecedor_id,descricao_id,grupo_id',
        })
      for (const reg of registros) {
        resultado.set(reg.id, reg)
      }
    }
  } catch (err) {
    console.warn('Erro ao carregar lançamentos em lote:', err)
    // Mantém o comportamento anterior: falha vira null por id, sem quebrar a apuração
  }
  return resultado
}

interface LoteEmVooLancamentos {
  ids: Set<string>
  promessa: Promise<Map<string, DespesaLancamento | null>>
}
let loteEmVooLancamentos: LoteEmVooLancamentos | null = null


export async function alterarLojaLancamento(
=======

export async function alterarLojaLancamento(
=======
  voosLancamentoPorId.set(id, voo)
  return voo
}

export async function alterarLojaLancamento(
=======
  return voo
}

export async function alterarLojaLancamento(
=======

export async function alterarLojaLancamento(
  id: string,
  novaLojaId: string,
  usuarioId?: string,
  motivo?: string,
): Promise<{ lancamento: DespesaLancamento; totalParcelasAtualizadas: number }> {
  const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''
  if (!userAuditId) {
    throw new Error(
      'Usuário autenticado é obrigatório para registrar a alteração de loja na auditoria.',
    )
  }
  if (!novaLojaId) {
    throw new Error('Loja de destino não informada.')
  }

  // 1. Carrega lançamento atual
  const lancAtual = await pb
    .collection('despesas_lancamentos')
    .getOne<DespesaLancamento>(id, { expand: 'loja_id' })

  const lojaAnteriorId = lancAtual.loja_id
  if (lojaAnteriorId === novaLojaId) {
    return { lancamento: lancAtual, totalParcelasAtualizadas: 0 }
  }

  // Busca lojas para obter identificação legível na justificativa
  const [lojaAntObj, lojaNovaObj] = await Promise.all([
    lojaAnteriorId
      ? pb
          .collection('lojas')
          .getOne<Loja>(lojaAnteriorId)
          .catch(() => null)
      : null,
    pb
      .collection('lojas')
      .getOne<Loja>(novaLojaId)
      .catch(() => null),
  ])

  const labelAnt = lojaAntObj?.codigo
    ? `${lojaAntObj.codigo} (${lojaAntObj.nome})`
    : lojaAnteriorId || 'vazio'
  const labelNova = lojaNovaObj?.codigo ? `${lojaNovaObj.codigo} (${lojaNovaObj.nome})` : novaLojaId
  const agoraIso = new Date().toISOString()

  // 2. Busca todas as parcelas do lançamento (incluindo Pagas e Pendentes)
  const parcelas = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
    filter: `lancamento_id = '${id}'`,
  })

  // 3. Atualiza todas as parcelas em loop
  let parcelasAtualizadasCount = 0
  for (const p of parcelas) {
    await pb.collection('despesas_parcelas').update(p.id, {
      loja_id: novaLojaId,
    })
    parcelasAtualizadasCount++
  }

  // 4. Monta trilha no historico_auditoria do lançamento
  const historicoAtual = Array.isArray(lancAtual.historico_auditoria)
    ? [...lancAtual.historico_auditoria]
    : []

  const usuarioNome =
    pb.authStore.record?.name ||
    pb.authStore.record?.email ||
    pb.authStore.model?.name ||
    pb.authStore.model?.email ||
    'Usuário'

  const justificativaTexto =
    motivo?.trim() ||
    `Troca de centro de custo de ${labelAnt} para ${labelNova} propagada para todas as ${parcelas.length} parcela(s) (incl. Pagas)`

  const entradaAuditoria: HistoricoAuditoriaLancamento = {
    data: agoraIso,
    usuario_id: userAuditId,
    usuario_nome: usuarioNome,
    acao: 'edicao',
    detalhes: justificativaTexto,
  }
  historicoAtual.push(entradaAuditoria)

  // 5. Atualiza o lançamento principal
  const lancamentoAtualizado = await pb
    .collection('despesas_lancamentos')
    .update<DespesaLancamento>(id, {
      loja_id: novaLojaId,
      atualizado_por_id: userAuditId,
      atualizado_por_nome: usuarioNome,
      historico_auditoria: historicoAtual,
    })

  // 6. Registra auditoria obrigatória na coleção 'auditoria' (com usuario_id relation users)
  try {
    await pb.collection('auditoria').create({
      usuario_id: userAuditId,
      entidade: 'despesas_lancamentos',
      registro_id: id,
      campo: 'loja_id',
      valor_anterior: String(lojaAnteriorId || ''),
      valor_novo: String(novaLojaId),
      justificativa: justificativaTexto,
    })
  } catch (eAudit) {
    console.warn('Aviso ao registrar auditoria de troca de loja:', eAudit)
  }

  return {
    lancamento: lancamentoAtualizado,
    totalParcelasAtualizadas: parcelasAtualizadasCount,
  }
}

/**
 * Altera SOMENTE a data de pagamento de uma parcela (autorização explícita do
 * usuário: data de parcela Paga é editável; valor, vencimento e status são
 * imutáveis). Ao mover uma parcela Paga, a data do lançamento pai é reposicionada
 * para a MENOR data de pagamento entre as parcelas Pagas (mantém o lançamento na
 * competência do regime de caixa), com trilha em historico_auditoria e registro
 * na coleção 'auditoria'. A Grade Dia a Dia lê data_pagamento da parcela, então
 * o reload pós-salvamento reposiciona a linha no novo dia imediatamente.
 */
export async function alterarDataPagamentoParcela(
  parcelaId: string,
  novaData: string,
  usuarioId?: string,
  usuarioNome?: string,
): Promise<DespesaParcela> {
  const dataLimpa = (novaData || '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataLimpa)) {
    throw new Error('Data de pagamento inválida.')
  }

  const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''
  if (!userAuditId) {
    throw new Error('Usuário autenticado é obrigatório para registrar a alteração na auditoria.')
  }

  const parcela = await pb.collection('despesas_parcelas').getOne<DespesaParcela>(parcelaId)
  if (!parcela) throw new Error('Parcela não encontrada.')
  if (parcela.status !== 'Paga') {
    throw new Error('Só parcelas com status Paga têm data de pagamento para alterar.')
  }
  if (!parcela.data_pagamento) {
    throw new Error('Parcela Paga sem data de pagamento gravada.')
  }
  const dataAnterior = String(parcela.data_pagamento).slice(0, 10)
  if (dataAnterior === dataLimpa) {
    return parcela // nada a fazer
  }

  await pb.collection('despesas_parcelas').update(parcelaId, {
    data_pagamento: dataLimpa,
  })
  const parcelaAtualizada = { ...parcela, data_pagamento: dataLimpa }

  // Reposiciona o lançamento pai para a menor data de pagamento entre as Pagas
  let lancamentoAtualizado: DespesaLancamento | null = null
  try {
    const todas = await pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
      filter: `lancamento_id = '${parcela.lancamento_id}'`,
    })
    const datasPagas = todas
      .filter((p) => p.status === 'Paga' && p.data_pagamento)
      .map((p) => String(p.data_pagamento).slice(0, 10))
      .sort()
    const novaDataLanc = datasPagas.length > 0 ? datasPagas[0] : null

    const lanc = await pb
      .collection('despesas_lancamentos')
      .getOne<DespesaLancamento>(parcela.lancamento_id)
      .catch(() => null)
    if (lanc && novaDataLanc && String(lanc.data || '').slice(0, 10) !== novaDataLanc) {
      const historicoAtual = Array.isArray(lanc.historico_auditoria)
        ? [...lanc.historico_auditoria]
        : []
      historicoAtual.push({
        data: new Date().toISOString(),
        usuario_id: userAuditId,
        usuario_nome: usuarioNome || 'Usuário',
        acao: 'edicao',
        detalhes: `Data de pagamento da parcela ${parcela.numero_parcela}/${parcela.total_parcelas || 1} alterada de ${dataAnterior} para ${dataLimpa}; data do lançamento reposicionada de ${String(lanc.data || '').slice(0, 10)} para ${novaDataLanc} (valor e status preservados).`,
      })
      lancamentoAtualizado = await pb
        .collection('despesas_lancamentos')
        .update<DespesaLancamento>(parcela.lancamento_id, {
          data: novaDataLanc,
          atualizado_por_id: userAuditId,
          atualizado_por_nome: usuarioNome || 'Usuário',
          historico_auditoria: historicoAtual,
        })
    }

    try {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'despesas_parcelas',
        registro_id: parcelaId,
        campo: 'data_pagamento',
        valor_anterior: dataAnterior,
        valor_novo: dataLimpa,
        justificativa: `Alteração da data de pagamento da parcela ${parcela.numero_parcela}/${parcela.total_parcelas || 1} (Paga) de ${dataAnterior} para ${dataLimpa} por ${usuarioNome || 'Usuário'}; valor e status preservados.`,
      })
    } catch (eAudit) {
      console.warn('Aviso ao registrar auditoria de data de pagamento:', eAudit)
    }
  } catch (eRepos) {
    console.warn('Aviso ao reposicionar lançamento/data de auditoria:', eRepos)
  }

  return parcelaAtualizada
}

export async function excluirLancamentoDespesa(
  id: string,
  usuarioId?: string,
  usuarioNome?: string,
  justificativa?: string,
): Promise<boolean> {
  const userAuditId = usuarioId || pb.authStore.record?.id || pb.authStore.model?.id || ''
  if (!userAuditId) {
    throw new Error('Usuário autenticado é obrigatório para registrar a exclusão na auditoria.')
  }

  try {
    const atual = await pb
      .collection('despesas_lancamentos')
      .getOne<DespesaLancamento>(id, { expand: 'loja_id,fornecedor_id,descricao_id,grupo_id' })
      .catch(() => null)

    // 1. Busca todas as parcelas do lançamento (Pagas, Pendentes, Vencidas)
    const parcelas = await pb
      .collection('despesas_parcelas')
      .getFullList<DespesaParcela>({
        filter: `lancamento_id = '${id}'`,
      })
      .catch(() => [])

    // 2. Exclusão em cascata explícita de todas as parcelas vinculadas (garantia de zero parcelas órfãs)
    for (const p of parcelas) {
      await pb
        .collection('despesas_parcelas')
        .delete(p.id)
        .catch((eParc) => {
          console.warn(`Aviso ao excluir parcela ${p.id} em cascata:`, eParc)
        })
    }

    // 3. Auditoria obrigatória na coleção 'auditoria' (usuario_id relation users)
    const valorAtual = atual?.valor || 0
    const lojaNome = atual?.expand?.loja_id?.codigo
      ? `${atual.expand.loja_id.codigo} — ${atual.expand.loja_id.nome}`
      : atual?.loja_id || 'Loja não informada'
    const descTexto =
      atual?.fornecedor_nome ||
      atual?.expand?.fornecedor_id?.nome_padronizado ||
      atual?.expand?.descricao_id?.descricao_padronizada ||
      atual?.expand?.grupo_id?.nome ||
      atual?.observacao ||
      'Lançamento'

    const auditJustificativa =
      justificativa?.trim() ||
      `Exclusão em cascata do boleto (${descTexto}) no valor de R$ ${valorAtual.toFixed(2)} [${lojaNome}] e suas ${parcelas.length} parcelas por ${usuarioNome || 'Usuário'}`

    try {
      await pb.collection('auditoria').create({
        usuario_id: userAuditId,
        entidade: 'despesas_lancamentos',
        registro_id: id,
        campo: 'exclusao',
        valor_anterior: String(valorAtual),
        valor_novo: '0',
        justificativa: auditJustificativa,
      })
    } catch (eAudit) {
      console.warn('Aviso ao registrar auditoria de exclusão de lançamento:', eAudit)
    }

    // 4. Exclui o lançamento pai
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

/**
 * Normaliza qualquer valor recebido para array de strings limpas e não vazias de forma defensiva:
 * - Se já for array: extrai apenas strings válidas (ou tenta converter array de char codes / JSON se aplicável).
 * - Se for string: tenta JSON.parse (caso seja array serializado como "[...]") ou separa por vírgula.
 * - Desconsidera qualquer elemento não-texto ou vazio.
 * - Nunca lança erro com dado malformado.
 */
export function normalizarArrayStrings(dado: unknown): string[] {
  if (!dado) return []

  // Caso 1: String única ou serializada
  if (typeof dado === 'string') {
    const limpa = dado.trim()
    if (!limpa) return []
    if (limpa.startsWith('[') && limpa.endsWith(']')) {
      try {
        const parsed = JSON.parse(limpa)
        return normalizarArrayStrings(parsed)
      } catch {
        // Se falhar o parse JSON, segue como string comum
      }
    }
    return limpa
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
  }

  // Caso 2: Array de itens
  if (Array.isArray(dado)) {
    const resultado: string[] = []

    // Verifica se é um array de números representando char codes (ex: [91, 57, ...])
    const todosNumeros = dado.length > 0 && dado.every((item) => typeof item === 'number')
    if (todosNumeros) {
      try {
        const decoded = String.fromCharCode(...(dado as number[]))
        const resDecoded = normalizarArrayStrings(decoded)
        if (resDecoded.length > 0) return resDecoded
      } catch {
        // Fallback se não decodificar
      }
    }

    for (const item of dado) {
      if (typeof item === 'string') {
        const sLimpa = item.trim()
        if (sLimpa.length > 0) {
          if (sLimpa.startsWith('[') && sLimpa.endsWith(']')) {
            resultado.push(...normalizarArrayStrings(sLimpa))
          } else if (sLimpa.includes(',')) {
            resultado.push(...normalizarArrayStrings(sLimpa))
          } else {
            resultado.push(sLimpa)
          }
        }
      } else if (typeof item === 'number') {
        // Descarta números isolados que não fazem parte de string de marca
        continue
      } else if (Array.isArray(item)) {
        resultado.push(...normalizarArrayStrings(item))
      }
    }

    // Deduplica mantendo ordem
    return Array.from(new Set(resultado))
  }

  return []
}

export function filtrarItensParaLoja<T extends { marcas?: any; lojas_codigos?: any }>(
  itens: T[],
  loja: Loja | null | undefined,
): T[] {
  if (!loja) return itens
  const marcaLoja = identificarMarcaLoja(loja)
  const siglaLoja = normalizarCodigoLojaParaSigla(loja.codigo)

  return itens.filter((item) => {
    const lojasNorm = normalizarArrayStrings(item?.lojas_codigos)
    const marcasNorm = normalizarArrayStrings(item?.marcas)

    // 1. Se tem lojas_codigos explicitamente
    if (lojasNorm.length > 0) {
      const matchLoja = lojasNorm.some((c) => {
        const norm = normalizarCodigoLojaParaSigla(c)
        return norm === siglaLoja || c.toUpperCase() === loja.codigo.toUpperCase()
      })
      if (matchLoja) return true
    }

    // 2. Se tem marcas vinculadas
    if (marcasNorm.length > 0) {
      const matchMarca = marcasNorm.some((m) => {
        if (typeof m !== 'string') return false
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
    if (lojasNorm.length === 0 && marcasNorm.length === 0) {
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
    const lancamentos = todosLancamentos.filter(
      (l) => l.classificacao !== 'CMV' && l.tipo !== 'fornecedor',
    )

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

// ==========================================
// REGIME DE CAIXA NA GRADE DIA A DIA (ITEM A)
// ==========================================

export interface ParcelaCaixaGradeItem {
  id: string
  lancamentoId: string
  lojaId: string
  tipo: TipoDespesaLancamento
  classificacao: ClassificacaoDespesa
  grupoId?: string
  fornecedorNome: string
  descricao: string
  valor: number
  dataPosicionada: string // "YYYY-MM-DD"
  diaDoMes: number
  usouFallbackVencimento: boolean
  dataPagamento?: string
  dataVencimento: string
  numeroParcela: number
  totalParcelas: number
  identificadorParcela: string
}

export interface ResultadoCaixaLojaItem {
  despesas: number
  cmv: number
  foraDre: number
}

export interface ResultadoGradeCaixaMes {
  competencia: string | string[]
  parcelasCaixa: ParcelaCaixaGradeItem[]
  temAvisoFallback: boolean
  qtdFallback: number
  totalDespesasCaixa: number
  totalCmvCaixa: number
  totalGeralCaixa: number
  totalForaDre: number
  porLoja: Map<string, ResultadoCaixaLojaItem>
  gruposExcluidosDreIds?: string[]
}

/**
 * Filtra e posiciona parcelas PAGAS na competência alvo usando o Regime de Caixa:
 * 1. Somente parcelas com status 'Paga' entram na grade.
 * 2. Posicionadas na DATA DA BAIXA (data_pagamento).
 * 3. Se não houver data_pagamento registrada na parcela paga, fallback para data_vencimento
 *    com marcação explicita de aviso ("baixa não registrada — usando vencimento").
 * 4. Parcelas 'Pendente' NUNCA entram na grade.
 */
export async function carregarParcelasCaixaMes(
  competencia: string | string[],
  lojaId?: string,
  parcelasPrecarregadas?: DespesaParcela[],
): Promise<ResultadoGradeCaixaMes> {
  const compsArray = Array.isArray(competencia) ? competencia : [competencia]

  let parcelasPagas: DespesaParcela[]
  if (parcelasPrecarregadas) {
    parcelasPagas = parcelasPrecarregadas.filter((p) => {
      if (p.status !== 'Paga') return false
      if (lojaId && lojaId !== 'todas' && p.loja_id !== lojaId) return false
      return true
    })
  } else {
    const filterParts: string[] = ["status = 'Paga'"]
    if (lojaId && lojaId !== 'todas') {
      filterParts.push(`loja_id = '${lojaId}'`)
    }
    const filterFinal = filterParts.join(' && ')
    // Cache + dedup chaveados pelo filtro exato (todas as lojas OU loja específica):
    // chamadas simultâneas com o MESMO filtro compartilham a requisição em voo e o
    // resultado é reutilizado por 30s — evita rajada que satura o rate limit (429).
    const chaveCache = `parcelas:${filterFinal}`
    const agora = Date.now()
    const cacheFiltro = cacheParcelasPagasPorFiltro.get(chaveCache)
    if (cacheFiltro && agora - cacheFiltro.timestamp < TTL_CACHE_PARCELAS_PAGAS_MS) {
      parcelasPagas = cacheFiltro.dados
    } else {
      const fetchBusca = async (): Promise<DespesaParcela[]> => {
        const res = await comRetry(
          () =>
            pb.collection('despesas_parcelas').getFullList<DespesaParcela>({
              filter: filterFinal,
              sort: 'data_pagamento,data_vencimento',
              expand: 'lancamento_id,loja_id,fornecedor_id',
            }),
          2,
          300,
          `despesas_parcelas caixa (${compsArray.join(',')})`,
        )
        cacheParcelasPagasPorFiltro.set(chaveCache, { dados: res, timestamp: Date.now() })
        return res
      }
      let emVoo = promessasEmVooParcelasPagas.get(chaveCache)
      if (!emVoo) {
        emVoo = fetchBusca().finally(() => {
          promessasEmVooParcelasPagas.delete(chaveCache)
        })
        promessasEmVooParcelasPagas.set(chaveCache, emVoo)
      }
      parcelasPagas = await emVoo
    }
  }

  const parcelasCaixa: ParcelaCaixaGradeItem[] = []
  let qtdFallback = 0

  for (const p of parcelasPagas) {
    let dataEfetiva = (p.data_pagamento || '').slice(0, 10)
    let usouFallback = false

    if (!dataEfetiva || !/^\d{4}-\d{2}-\d{2}$/.test(dataEfetiva)) {
      dataEfetiva = (p.data_vencimento || '').slice(0, 10)
      usouFallback = true
    }

    const pertence = compsArray.some((c) => dataEfetiva.startsWith(c))
    if (!pertence) {
      // Se a data efetiva (baixa ou fallback) não cai em nenhuma das competências selecionadas
      continue
    }

    if (usouFallback) {
      qtdFallback += 1
    }

    const diaDoMes = parseInt(dataEfetiva.slice(8, 10), 10) || 1
    const lancExpand = p.expand?.lancamento_id

    const tipoFinal: TipoDespesaLancamento =
      p.tipo || lancExpand?.tipo || (p.fornecedor_id ? 'fornecedor' : 'despesa')

    const classFinal: ClassificacaoDespesa =
      p.classificacao ||
      lancExpand?.classificacao ||
      (tipoFinal === 'fornecedor' ? 'CMV' : 'Despesa')

    const fornNome =
      p.fornecedor_nome ||
      p.expand?.fornecedor_id?.nome_padronizado ||
      lancExpand?.fornecedor_nome ||
      lancExpand?.expand?.fornecedor_id?.nome_padronizado ||
      ''

    const descNome =
      p.descricao ||
      lancExpand?.observacao ||
      lancExpand?.expand?.descricao_id?.descricao_padronizada ||
      (classFinal === 'CMV' ? 'Compra / CMV' : 'Despesa')

    const grpIdFinal = (p as any).grupo_id || lancExpand?.grupo_id || undefined

    parcelasCaixa.push({
      id: p.id,
      lancamentoId: p.lancamento_id,
      lojaId: p.loja_id,
      tipo: tipoFinal,
      classificacao: classFinal,
      grupoId: grpIdFinal,
      fornecedorNome: fornNome,
      descricao: descNome,
      valor: p.valor || 0,
      dataPosicionada: dataEfetiva,
      diaDoMes,
      usouFallbackVencimento: usouFallback,
      dataPagamento: p.data_pagamento,
      dataVencimento: p.data_vencimento,
      numeroParcela: p.numero_parcela,
      totalParcelas: p.total_parcelas,
      identificadorParcela: p.identificador_parcela || `${p.numero_parcela}/${p.total_parcelas}`,
    })
  }

  const gruposExcluidosDreIds = await listarIdsGruposExcluirDre()
  const setExcluidos = new Set(gruposExcluidosDreIds)

  let totDesp = 0
  let totCmv = 0
  let totForaDre = 0
  const porLoja = new Map<string, ResultadoCaixaLojaItem>()

  for (const item of parcelasCaixa) {
    const ljId = item.lojaId
    if (ljId && !porLoja.has(ljId)) {
      porLoja.set(ljId, { despesas: 0, cmv: 0, foraDre: 0 })
    }
    const lojaAcc = ljId ? porLoja.get(ljId)! : undefined

    if (item.classificacao === 'CMV') {
      totCmv += item.valor
      if (lojaAcc) {
        lojaAcc.cmv += item.valor
      }
    } else {
      const estaForaDre = Boolean(item.grupoId && setExcluidos.has(item.grupoId))
      if (estaForaDre) {
        totForaDre += item.valor
        if (lojaAcc) {
          lojaAcc.foraDre += item.valor
        }
      } else {
        // Alinhamento Desp: exclui parcelas de lançamentos tipo='fornecedor' (boletos ficam só no caixa/grade dia a dia)
        if (item.tipo !== 'fornecedor') {
          totDesp += item.valor
          if (lojaAcc) {
            lojaAcc.despesas += item.valor
          }
        }
      }
    }
  }

  return {
    competencia,
    parcelasCaixa,
    temAvisoFallback: qtdFallback > 0,
    qtdFallback,
    totalDespesasCaixa: totDesp,
    totalCmvCaixa: totCmv,
    totalGeralCaixa: totDesp + totCmv,
    totalForaDre: totForaDre,
    porLoja,
    gruposExcluidosDreIds,
  }
}

// ==========================================
// MÓDULO DRE/ILO (ITEM D)
// ==========================================

export function identificarOperacaoCodigoLoja(loja: Loja): { codigo: string; nome: string } {
  const seg = (loja.segmento || '').toLowerCase()
  const nome = (loja.nome || '').toLowerCase()
  const cod = (loja.codigo || '').toUpperCase()

  if (seg.includes('cacau') || nome.includes('cacau') || cod === 'CANAIS') {
    return { codigo: 'cacau_show', nome: 'Cacau Show' }
  }
  if (seg.includes('havaianas') || nome.includes('havaianas')) {
    return { codigo: 'havaianas', nome: 'Havaianas' }
  }
  if (seg.includes('pingo') || nome.includes('pingo') || seg.includes('doceria')) {
    return { codigo: 'pingo_doce', nome: 'Pingo Doce' }
  }
  if (seg.includes('under') || nome.includes('under') || seg.includes('vestuário')) {
    return { codigo: 'under_down', nome: 'Under Down' }
  }
  return { codigo: 'cacau_show', nome: 'Cacau Show' }
}

/**
 * Executa uma operação assíncrona com retry e espera exponencial leve
 */
async function comRetry<T>(
  fn: () => Promise<T>,
  tentativas = 2,
  esperaBaseMs = 300,
  contextoDesc = 'consulta',
): Promise<T> {
  let ultimoErro: any = null
  for (let t = 1; t <= tentativas; t++) {
    try {
      return await fn()
    } catch (err) {
      ultimoErro = err
      console.warn(`[DRE/ILO] Tentativa ${t}/${tentativas} falhou para ${contextoDesc}:`, err)
      if (t < tentativas) {
        await new Promise((resolve) => setTimeout(resolve, esperaBaseMs * t))
      }
    }
  }
  throw ultimoErro
}

export async function listarMargensDRE(competencia: string): Promise<DreMargemCmv[]> {
  return await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia = '${competencia}'`,
      }),
    2,
    300,
    `dre_margens_cmv (${competencia})`,
  )
}

/**
 * Salva a margem de lucro bruto especificamente para UMA loja x operação x competência.
 * Quando loja_id está presente, busca se já existe registro para essa loja+competencia+operacao.
 * Se existir, atualiza; senão, cria o registro apenas com o loja_id daquela loja, SEM alterar as demais.
 */
export async function salvarMargemLojaOperacao(input: {
  competencia: string
  loja_id: string
  operacao_codigo: string
  operacao_nome: string
  margem_cmv_percentual: number
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
}): Promise<DreMargemCmv> {
  const existentes = await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia = '${input.competencia}' && loja_id = '${input.loja_id}' && operacao_codigo = '${input.operacao_codigo}'`,
        sort: '-updated,-created',
      }),
    2,
    300,
    `dre_margens_cmv loja ${input.loja_id} ${input.competencia}`,
  ).catch(() => [] as DreMargemCmv[])

  if (existentes.length > 0) {
    const atualizado = await pb
      .collection('dre_margens_cmv')
      .update<DreMargemCmv>(existentes[0].id, {
        margem_cmv_percentual: input.margem_cmv_percentual,
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao:
          input.observacao || `Ajuste da margem de lucro bruto da loja ${input.competencia}`,
      })

    // Se porventura houver duplicatas legadas do mesmo par loja+operacao, exclui para manter a tabela limpa
    if (existentes.length > 1) {
      for (let i = 1; i < existentes.length; i++) {
        await pb
          .collection('dre_margens_cmv')
          .delete(existentes[i].id)
          .catch(async (err: any) => {
            if (err?.status === 429) {
              await comRetry429(() => pb.collection('dre_margens_cmv').delete(existentes[i].id))
            } else {
              // Ignora: limpeza de duplicatas é best-effort
            }
          })
      }
    }

    return atualizado
  }

  return await pb.collection('dre_margens_cmv').create<DreMargemCmv>({
    competencia: input.competencia,
    loja_id: input.loja_id,
    operacao_codigo: input.operacao_codigo,
    operacao_nome: input.operacao_nome,
    margem_cmv_percentual: input.margem_cmv_percentual,
    ajustado_por_id: input.ajustado_por_id || null,
    ajustado_por_nome: input.ajustado_por_nome || '',
    observacao: input.observacao || `Margem de lucro bruto da loja ${input.competencia}`,
  })
}

export async function salvarMargemDRE(input: {
  competencia: string
  loja_id?: string
  operacao_codigo: string
  operacao_nome: string
  margem_cmv_percentual: number
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
}): Promise<DreMargemCmv> {
  if (input.loja_id && input.loja_id !== 'todas') {
    return salvarMargemLojaOperacao({
      competencia: input.competencia,
      loja_id: input.loja_id,
      operacao_codigo: input.operacao_codigo,
      operacao_nome: input.operacao_nome,
      margem_cmv_percentual: input.margem_cmv_percentual,
      ajustado_por_id: input.ajustado_por_id,
      ajustado_por_nome: input.ajustado_por_nome,
      observacao: input.observacao,
    })
  }

  const registros = await salvarMargemOperacaoGrupo({
    competencia: input.competencia,
    operacao_codigo: input.operacao_codigo,
    operacao_nome: input.operacao_nome,
    margem_cmv_percentual: input.margem_cmv_percentual,
    ajustado_por_id: input.ajustado_por_id,
    ajustado_por_nome: input.ajustado_por_nome,
    observacao: input.observacao,
  })

  return registros[0] || ({} as DreMargemCmv)
}

/**
 * Grava a margem de lucro bruto para TODO o grupo de lojas da operação na competência informada.
 * Atualiza todos os registros existentes das lojas daquela operação e cria para as que faltarem,
 * mantendo o grupo 100% homogêneo.
 */
export async function salvarMargemOperacaoGrupo(input: {
  competencia: string
  operacao_codigo: string
  operacao_nome: string
  margem_cmv_percentual: number
  ajustado_por_id?: string
  ajustado_por_nome?: string
  observacao?: string
}): Promise<DreMargemCmv[]> {
  // 1. Carrega todas as lojas para identificar quais pertencem a esta operação
  const todasLojas = await comRetry(
    () => pb.collection('lojas').getFullList<Loja>(),
    2,
    300,
    'listar lojas salvarMargemOperacaoGrupo',
  ).catch(() => [] as Loja[])

  const lojasDaOperacao = todasLojas.filter(
    (l) => identificarOperacaoCodigoLoja(l).codigo === input.operacao_codigo,
  )

  // 2. Busca registros existentes de dre_margens_cmv para esta competência e operação
  const existentes = await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia = '${input.competencia}' && operacao_codigo = '${input.operacao_codigo}'`,
        sort: '-updated,-created',
      }),
    2,
    300,
    `dre_margens_cmv ${input.competencia} ${input.operacao_codigo}`,
  ).catch(() => [] as DreMargemCmv[])

  const mapaExistentesPorLoja = new Map<string, DreMargemCmv>()
  const duplicatasParaRemover: string[] = []
  for (const ex of existentes) {
    if (ex.loja_id) {
      if (!mapaExistentesPorLoja.has(ex.loja_id)) {
        mapaExistentesPorLoja.set(ex.loja_id, ex)
      } else {
        duplicatasParaRemover.push(ex.id)
      }
    }
  }

  // Remove duplicatas em segundo plano/segurança (fila com retry para 429)
  await executarFilaExclusoes(duplicatasParaRemover, (dupId) =>
    pb.collection('dre_margens_cmv').delete(dupId),
  )

  const resultados: DreMargemCmv[] = []

  // Se não houver lojas cadastradas na base para a operação, atualiza os registros órfãos ou cria um
  if (lojasDaOperacao.length === 0) {
    if (existentes.length > 0) {
      for (const ex of existentes) {
        const atualizado = await pb.collection('dre_margens_cmv').update<DreMargemCmv>(ex.id, {
          margem_cmv_percentual: input.margem_cmv_percentual,
          operacao_nome: input.operacao_nome,
          ajustado_por_id: input.ajustado_por_id || null,
          ajustado_por_nome: input.ajustado_por_nome || '',
          observacao: input.observacao || 'Atualizado por operação (grupo)',
        })
        resultados.push(atualizado)
      }
    } else {
      const criado = await pb.collection('dre_margens_cmv').create<DreMargemCmv>({
        competencia: input.competencia,
        loja_id: '',
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        margem_cmv_percentual: input.margem_cmv_percentual,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao: input.observacao || 'Cadastrado por operação (grupo)',
      })
      resultados.push(criado)
    }
    return resultados
  }

  // 3. Atualiza ou cria para cada loja da operação
  for (const lj of lojasDaOperacao) {
    const ex = mapaExistentesPorLoja.get(lj.id)
    if (ex) {
      const atualizado = await pb.collection('dre_margens_cmv').update<DreMargemCmv>(ex.id, {
        margem_cmv_percentual: input.margem_cmv_percentual,
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao: input.observacao || 'Atualizado por operação (grupo homogêneo)',
      })
      resultados.push(atualizado)
    } else {
      const criado = await pb.collection('dre_margens_cmv').create<DreMargemCmv>({
        competencia: input.competencia,
        loja_id: lj.id,
        operacao_codigo: input.operacao_codigo,
        operacao_nome: input.operacao_nome,
        margem_cmv_percentual: input.margem_cmv_percentual,
        ajustado_por_id: input.ajustado_por_id || null,
        ajustado_por_nome: input.ajustado_por_nome || '',
        observacao: input.observacao || 'Criado para loja do grupo da operação',
      })
      resultados.push(criado)
    }
  }

  return resultados
}

/**
 * Retorna as margens sugeridas do mês anterior (se existirem)
 */
export async function buscarMargensSugeridasMesAnterior(
  competenciaAtual: string,
): Promise<DreMargemCmv[]> {
  try {
    const [anoStr, mesStr] = competenciaAtual.split('-')
    const ano = parseInt(anoStr, 10)
    const mes = parseInt(mesStr, 10)
    let anoAnt = ano
    let mesAnt = mes - 1
    if (mesAnt === 0) {
      mesAnt = 12
      anoAnt -= 1
    }
    const compAnterior = `${anoAnt}-${String(mesAnt).padStart(2, '0')}`
    return await listarMargensDRE(compAnterior)
  } catch (err) {
    console.error('Erro ao buscar margens anteriores:', err)
    return []
  }
}

/**
 * Replicar margens do mês anterior para a competência destino informada.
 * Aplica o modelo homogêneo por operação para todas as lojas da operação na competência destino.
 */
export async function replicarMargensMesAnterior(params: {
  competenciaDestino: string
  usuarioId?: string
  usuarioNome?: string
}): Promise<{ totalCriados: number; registros: DreMargemCmv[] }> {
  const margensAnteriores = await buscarMargensSugeridasMesAnterior(params.competenciaDestino)
  if (margensAnteriores.length === 0) {
    return { totalCriados: 0, registros: [] }
  }

  // Agrupa margens anteriores por operacao_codigo (prevalecendo o registro mais recente)
  const mapaPorOperacao = new Map<string, DreMargemCmv>()
  for (const m of margensAnteriores) {
    const anterior = mapaPorOperacao.get(m.operacao_codigo)
    if (!anterior) {
      mapaPorOperacao.set(m.operacao_codigo, m)
    } else {
      const dtM = m.updated || m.created || ''
      const dtAnt = anterior.updated || anterior.created || ''
      if (dtM >= dtAnt) {
        mapaPorOperacao.set(m.operacao_codigo, m)
      }
    }
  }

  const criados: DreMargemCmv[] = []
  for (const m of mapaPorOperacao.values()) {
    const salvos = await salvarMargemOperacaoGrupo({
      competencia: params.competenciaDestino,
      operacao_codigo: m.operacao_codigo,
      operacao_nome: m.operacao_nome,
      margem_cmv_percentual: m.margem_cmv_percentual,
      ajustado_por_id: params.usuarioId,
      ajustado_por_nome: params.usuarioNome,
      observacao: `Replicado do mês anterior para ${params.competenciaDestino}`,
    })
    criados.push(...salvos)
  }

  return { totalCriados: criados.length, registros: criados }
}

/**
 * Replicar margens de janeiro do ano informado para todos os meses do mesmo ano
 * que ainda não possuam nenhuma margem cadastrada.
 * Retorna a quantidade de registros criados e os meses preenchidos.
 */
export async function replicarMargensAnoInteiro(params: {
  ano: number
  usuarioId?: string
  usuarioNome?: string
}): Promise<{
  mesesReplicados: string[]
  totalRegistrosCriados: number
  margensJaneiroQtd: number
}> {
  const compJaneiro = `${params.ano}-01`
  const margensJaneiro = await listarMargensDRE(compJaneiro)
  if (margensJaneiro.length === 0) {
    return { mesesReplicados: [], totalRegistrosCriados: 0, margensJaneiroQtd: 0 }
  }

  // Agrupa janeiro por operacao_codigo (prevalecendo o mais recente)
  const operacoesJaneiro = new Map<string, DreMargemCmv>()
  for (const base of margensJaneiro) {
    const anterior = operacoesJaneiro.get(base.operacao_codigo)
    if (!anterior) {
      operacoesJaneiro.set(base.operacao_codigo, base)
    } else {
      const dtB = base.updated || base.created || ''
      const dtAnt = anterior.updated || anterior.created || ''
      if (dtB >= dtAnt) {
        operacoesJaneiro.set(base.operacao_codigo, base)
      }
    }
  }

  // Busca todas as margens do ano para saber quais meses já têm margem cadastrada
  const todasMargensAno = await comRetry(
    () =>
      pb.collection('dre_margens_cmv').getFullList<DreMargemCmv>({
        filter: `competencia >= '${params.ano}-01' && competencia <= '${params.ano}-12'`,
      }),
    2,
    300,
    `dre_margens_cmv ano ${params.ano}`,
  )

  const mesesComMargem = new Set<string>()
  for (const m of todasMargensAno) {
    mesesComMargem.add(m.competencia)
  }

  const mesesReplicados: string[] = []
  let totalRegistrosCriados = 0

  for (let m = 2; m <= 12; m++) {
    const compMes = `${params.ano}-${String(m).padStart(2, '0')}`
    if (!mesesComMargem.has(compMes)) {
      mesesReplicados.push(compMes)
      for (const base of operacoesJaneiro.values()) {
        const salvos = await salvarMargemOperacaoGrupo({
          competencia: compMes,
          operacao_codigo: base.operacao_codigo,
          operacao_nome: base.operacao_nome,
          margem_cmv_percentual: base.margem_cmv_percentual,
          ajustado_por_id: params.usuarioId,
          ajustado_por_nome: params.usuarioNome,
          observacao: `Replicado de ${compJaneiro} para o ano ${params.ano}`,
        })
        totalRegistrosCriados += salvos.length
      }
    }
  }

  return {
    mesesReplicados,
    totalRegistrosCriados,
    margensJaneiroQtd: operacoesJaneiro.size,
  }
}
export interface DadosBrutosDreCompetencia {
  competencia: string
  fechamentos: Fechamento[]
  metasDistribuicao: MetaDistribuicaoDiaria[]
  margens: DreMargemCmv[]
  parcelasCaixa: ParcelaCaixaGradeItem[]
  gruposExcluidosDreIds?: string[]
}

/**
 * Busca de uma só vez (sem fan-out por loja) todos os dados brutos de uma competência:
 * - fechamentos diários do mês
 * - metas_distribuicao_diaria (se não houver fechamentos)
 * - dre_margens_cmv da competência
 * - despesas_parcelas em regime de caixa
 * Em caso de erro temporário, tenta com retry (2 tentativas). Persistindo a falha,
 * propaga o erro para a camada superior exibir aviso explícito sem zerar silenciosamente.
 */
export async function carregarDadosBrutosDreMes(
  competencia: string,
  parcelasPrecarregadas?: DespesaParcela[],
  fechamentosPrecarregados?: Fechamento[],
): Promise<DadosBrutosDreCompetencia> {
  const [anoStr, mesStr] = competencia.split('-')
  const ano = parseInt(anoStr, 10)
  const mes = parseInt(mesStr, 10)
  const ultimoDia = new Date(ano, mes, 0).getDate()
  const dataInicio = `${competencia}-01`
  const dataFim = `${competencia}-${String(ultimoDia).padStart(2, '0')}`

  // 1. Busca fechamentos (ou filtra em memória se pré-carregados), margens e parcelas de caixa
  const buscaFechamentos = async (): Promise<Fechamento[]> => {
    if (fechamentosPrecarregados) {
      return fechamentosPrecarregados.filter((f) => {
        const d = (f.data || '').slice(0, 10)
        return d >= dataInicio && d <= dataFim
      })
    }
    return await comRetry(
      () =>
        pb.collection('fechamentos').getFullList<Fechamento>({
          filter: `data >= '${dataInicio}' && data <= '${dataFim}'`,
          expand: 'loja_id',
        }),
      2,
      300,
      `fechamentos (${competencia})`,
    )
  }

  const [fechamentos, margens, caixaResumo, gruposExcluidos] = await Promise.all([
    buscaFechamentos(),
    listarMargensDRE(competencia),
    carregarParcelasCaixaMes(competencia, 'todas', parcelasPrecarregadas),
    listarIdsGruposExcluirDre(),
  ])

  // 2. Se NÃO houver fechamentos diários no mês, busca metas_distribuicao_diaria UMA vez para a competência inteira
  let metasDistribuicao: MetaDistribuicaoDiaria[] = []
  if (fechamentos.length === 0) {
    metasDistribuicao = await comRetry(
      () =>
        pb.collection('metas_distribuicao_diaria').getFullList<MetaDistribuicaoDiaria>({
          filter: `competencia = '${competencia}'`,
          sort: 'data',
        }),
      2,
      300,
      `metas_distribuicao_diaria (${competencia})`,
    )
  }

  return {
    competencia,
    fechamentos,
    metasDistribuicao,
    margens,
    parcelasCaixa: caixaResumo.parcelasCaixa,
    gruposExcluidosDreIds:
      gruposExcluidos && gruposExcluidos.length > 0
        ? gruposExcluidos
        : caixaResumo.gruposExcluidosDreIds || [],
  }
}

/**
 * Função pura e unificada que apura o DRE / ILO a partir dos dados brutos em memória:
 * Garante apuração centavo a centavo estritamente idêntica para o DRE individual da loja
 * e para a consolidação de múltiplas lojas/competências.
 */
export function apurarDreIloEmMemoria(params: {
  competencia: string
  lojaId?: string // 'todas' ou id específico
  lojas: Loja[]
  dadosBrutos: DadosBrutosDreCompetencia
  gruposExcluidosDreIds?: string[]
}): DreCompetenciaResumo {
  const { competencia, lojaId, lojas, dadosBrutos } = params
  const { fechamentos, metasDistribuicao, margens, parcelasCaixa } = dadosBrutos

  const listaExcluidos =
    params.gruposExcluidosDreIds ||
    dadosBrutos.gruposExcluidosDreIds ||
    cacheGruposExcluidosDre?.ids ||
    []
  const setGruposExcluidos = new Set(listaExcluidos)

  // Mapeia lojas
  const lojaMap = new Map<string, Loja>()
  for (const l of lojas) lojaMap.set(l.id, l)

  // Itens de faturamento detalhados
  const itensFaturamento: LinhaDreItem[] = []
  const faturamentoPorOperacao = new Map<
    string,
    {
      nome: string
      total: number
      lojasIds: Set<string>
      itens: Array<{ lojaId: string; valor: number }>
    }
  >()

  // Inicializa as 4 operações padrão
  const operacoesPadrao: { codigo: string; nome: string }[] = [
    { codigo: 'cacau_show', nome: 'Cacau Show' },
    { codigo: 'havaianas', nome: 'Havaianas' },
    { codigo: 'pingo_doce', nome: 'Pingo Doce' },
    { codigo: 'under_down', nome: 'Under Down' },
  ]
  for (const op of operacoesPadrao) {
    faturamentoPorOperacao.set(op.codigo, {
      nome: op.nome,
      total: 0,
      lojasIds: new Set(),
      itens: [],
    })
  }

  let fonteFaturamento: FonteFaturamentoDre = 'fechamentos'
  let fonteFaturamentoDescricao = 'Faturamento dos fechamentos diários'

  if (fechamentos.length > 0) {
    fonteFaturamento = 'fechamentos'
    fonteFaturamentoDescricao = 'Faturamento dos fechamentos diários'

    for (const f of fechamentos) {
      if (lojaId && lojaId !== 'todas' && f.loja_id !== lojaId) {
        continue
      }

      const lj = lojaMap.get(f.loja_id) || f.expand?.loja_id
      if (!lj) continue
      const opInfo = identificarOperacaoCodigoLoja(lj)
      const valFat = f.total_dia || f.total_pdv || 0

      if (!faturamentoPorOperacao.has(opInfo.codigo)) {
        faturamentoPorOperacao.set(opInfo.codigo, {
          nome: opInfo.nome,
          total: 0,
          lojasIds: new Set(),
          itens: [],
        })
      }
      const bucket = faturamentoPorOperacao.get(opInfo.codigo)!
      bucket.total += valFat
      bucket.lojasIds.add(lj.id)
      bucket.itens.push({ lojaId: lj.id, valor: valFat })

      itensFaturamento.push({
        id: f.id,
        data: f.data.slice(0, 10),
        descricao: `Fechamento diário — ${lj.codigo} (${lj.nome})`,
        lojaCodigo: lj.codigo,
        operacaoCodigo: opInfo.codigo,
        operacaoNome: opInfo.nome,
        valor: valFat,
        origem: 'fechamentos',
        tipo: 'faturamento',
      })
    }
  } else {
    fonteFaturamento = 'metas_distribuicao_diaria'
    fonteFaturamentoDescricao = 'Faturamento do realizado importado das planilhas de fechamento'

    for (const item of metasDistribuicao) {
      if (lojaId && lojaId !== 'todas' && item.loja_id !== lojaId) {
        continue
      }

      const valFat = Number(item.realizado_faturamento_dia) || 0
      if (valFat <= 0) continue

      const lj = lojaMap.get(item.loja_id)
      const opInfo = lj
        ? identificarOperacaoCodigoLoja(lj)
        : { codigo: 'cacau_show', nome: 'Cacau Show' }

      if (!faturamentoPorOperacao.has(opInfo.codigo)) {
        faturamentoPorOperacao.set(opInfo.codigo, {
          nome: opInfo.nome,
          total: 0,
          lojasIds: new Set(),
          itens: [],
        })
      }
      const bucket = faturamentoPorOperacao.get(opInfo.codigo)!
      bucket.total += valFat
      if (lj?.id) {
        bucket.lojasIds.add(lj.id)
        bucket.itens.push({ lojaId: lj.id, valor: valFat })
      }

      const dataDia =
        (item.data || '').slice(0, 10) || `${competencia}-${String(item.dia_mes).padStart(2, '0')}`

      itensFaturamento.push({
        id: item.id,
        data: dataDia,
        descricao: `Realizado importado — ${lj?.codigo || 'Loja'} (${lj?.nome || 'Operação'})`,
        lojaCodigo: lj?.codigo || '—',
        operacaoCodigo: opInfo.codigo,
        operacaoNome: opInfo.nome,
        valor: valFat,
        origem: 'metas_distribuicao_diaria',
        tipo: 'faturamento',
      })
    }
  }

  // Despesas operacionais do mês em regime de caixa (classificacao !== 'CMV' e grupo não marcado como excluir_dre)
  const itensDespesasCaixa: LinhaDreItem[] = []
  let despesasOperacionaisCaixa = 0

  for (const p of parcelasCaixa) {
    if (lojaId && lojaId !== 'todas' && p.lojaId !== lojaId) {
      continue
    }

    const lancExpand = (p as any).expand?.lancamento_id
    const classif =
      p.classificacao ||
      lancExpand?.classificacao ||
      (p.tipo === 'fornecedor' || lancExpand?.tipo === 'fornecedor' ? 'CMV' : 'Despesa')
    if (classif === 'CMV') continue

    // Alinhamento Desp / DRE: exclui parcelas de lançamentos tipo='fornecedor'
    const tipoEfetivo =
      p.tipo || lancExpand?.tipo || ((p as any).fornecedor_id ? 'fornecedor' : 'despesa')
    if (tipoEfetivo === 'fornecedor') continue

    const grpId = p.grupoId || (p as any).grupo_id || lancExpand?.grupo_id
    if (grpId && setGruposExcluidos.has(grpId)) {
      continue
    }

    despesasOperacionaisCaixa += p.valor || 0
    const lj = lojaMap.get(p.lojaId)
    const opInfo = lj
      ? identificarOperacaoCodigoLoja(lj)
      : { codigo: 'outras', nome: 'Operacional' }
    itensDespesasCaixa.push({
      id: p.id,
      data: p.dataPosicionada,
      descricao: `${p.descricao} (${p.identificadorParcela})`,
      lojaCodigo: lj?.codigo || '—',
      operacaoCodigo: opInfo.codigo,
      operacaoNome: opInfo.nome,
      valor: p.valor,
      origem: 'despesas_parcelas (caixa)',
      tipo: 'despesa',
    })
  }

  // Mapa de margens por operação x loja, com fallback para operação:
  // (a) Se lojaId for específico: busca margem exata daquela loja para a operação; se não houver, cai para margem geral da operação
  // (b) Se consolidado ('todas'): calcula o CMV loja a loja usando a margem de cada loja (ou fallback da operação para aquela loja),
  // e agrega no bloco da operação.
  // Mapa de margem específica por [loja_id, operacao_codigo] (prevalecendo o registro mais recente)
  const mapaMargemLojaOperacao = new Map<string, number>()
  const mapaTimestampLojaOperacao = new Map<string, string>()
  // Mapa de margem fallback por operacao_codigo (mais recente ou sem loja_id)
  const mapaMargemOperacaoFallback = new Map<string, number>()
  const mapaTimestampOperacaoFallback = new Map<string, string>()

  for (const m of margens) {
    const tsM = m.updated || m.created || ''
    if (m.loja_id) {
      const chaveLojaOp = `${m.loja_id}_${m.operacao_codigo}`
      const tsLojaAtual = mapaTimestampLojaOperacao.get(chaveLojaOp) || ''
      if (!mapaMargemLojaOperacao.has(chaveLojaOp) || tsM >= tsLojaAtual) {
        mapaMargemLojaOperacao.set(chaveLojaOp, m.margem_cmv_percentual)
        mapaTimestampLojaOperacao.set(chaveLojaOp, tsM)
      }
    }
    // Para fallback da operação
    const tsAtual = mapaTimestampOperacaoFallback.get(m.operacao_codigo) || ''
    if (!mapaMargemOperacaoFallback.has(m.operacao_codigo) || tsM >= tsAtual) {
      mapaMargemOperacaoFallback.set(m.operacao_codigo, m.margem_cmv_percentual)
      mapaTimestampOperacaoFallback.set(m.operacao_codigo, tsM)
    }
  }

  // Função auxiliar para resolver a margem de uma loja em uma operação
  const obterMargemLojaOperacao = (ljId: string | undefined, opCod: string): number | undefined => {
    if (ljId && mapaMargemLojaOperacao.has(`${ljId}_${opCod}`)) {
      return mapaMargemLojaOperacao.get(`${ljId}_${opCod}`)
    }
    return mapaMargemOperacaoFallback.get(opCod)
  }

  const operacoesBlocos: DreOperacaoBloco[] = []
  let faturamentoTotal = 0
  let cmvTotal = 0
  let temAlgumaMargemDefinida = false

  for (const [opCod, dados] of faturamentoPorOperacao.entries()) {
    faturamentoTotal += dados.total

    if (lojaId && lojaId !== 'todas') {
      // Loja específica: prioriza a margem da loja, cai no fallback da operação
      const margemDef = obterMargemLojaOperacao(lojaId, opCod)
      const temMargem = margemDef !== undefined && margemDef !== null

      if (temMargem) {
        temAlgumaMargemDefinida = true
        // O percentual cadastrado em dre_margens_cmv é a MARGEM DE LUCRO BRUTO.
        // CMV = faturamento × (100 − margem%) / 100.
        const valCmv = dados.total * ((100 - margemDef) / 100)
        cmvTotal += valCmv
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: margemDef,
          valorCmv: valCmv,
          temMargemDefinida: true,
        })
      } else {
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: undefined,
          valorCmv: 0,
          temMargemDefinida: false,
        })
      }
    } else {
      // Consolidado ('todas'): apura CMV somando o CMV estimado por cada item de faturamento da operação
      // com a margem da respectiva loja (ou fallback da operação)
      let cmvOperacaoConsolidado = 0
      let temMargemConsolidada = false
      let somaPonderadaMargem = 0
      let somaFatComMargem = 0

      for (const item of dados.itens) {
        const margemItem = obterMargemLojaOperacao(item.lojaId, opCod)
        if (margemItem !== undefined && margemItem !== null) {
          temMargemConsolidada = true
          const cmvItem = item.valor * ((100 - margemItem) / 100)
          cmvOperacaoConsolidado += cmvItem
          somaPonderadaMargem += margemItem * item.valor
          somaFatComMargem += item.valor
        }
      }

      // Se nenhum item individual teve loja associada ou não houve vendas, tenta fallback geral
      if (!temMargemConsolidada) {
        const margemFallback = mapaMargemOperacaoFallback.get(opCod)
        if (margemFallback !== undefined && margemFallback !== null) {
          temMargemConsolidada = true
          cmvOperacaoConsolidado = dados.total * ((100 - margemFallback) / 100)
          somaPonderadaMargem = margemFallback * dados.total
          somaFatComMargem = dados.total
        }
      }

      const margemMediaOperacao =
        somaFatComMargem > 0
          ? somaPonderadaMargem / somaFatComMargem
          : mapaMargemOperacaoFallback.get(opCod)

      if (temMargemConsolidada) {
        temAlgumaMargemDefinida = true
        cmvTotal += cmvOperacaoConsolidado
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: margemMediaOperacao,
          valorCmv: cmvOperacaoConsolidado,
          temMargemDefinida: true,
        })
      } else {
        operacoesBlocos.push({
          operacaoCodigo: opCod,
          operacaoNome: dados.nome,
          faturamento: dados.total,
          margemCmvPercentual: undefined,
          valorCmv: 0,
          temMargemDefinida: false,
        })
      }
    }
  }

  const cmvTotalFinal = temAlgumaMargemDefinida ? cmvTotal : 0
  const resultadoIlo = faturamentoTotal - despesasOperacionaisCaixa - cmvTotalFinal
  const iloMargemPct = faturamentoTotal > 0 ? (resultadoIlo / faturamentoTotal) * 100 : 0

  return {
    competencia,
    lojaId: lojaId || 'todas',
    faturamentoTotal,
    fonteFaturamento,
    fonteFaturamentoDescricao,
    operacoes: operacoesBlocos,
    despesasOperacionaisCaixa,
    cmvTotal: cmvTotalFinal,
    resultadoIlo,
    iloMargemPct,
    temAlgumaMargemDefinida,
    itensFaturamento,
    itensDespesasCaixa,
  }
}

/**
 * Computa o DRE / ILO do mês para a loja selecionada (ou consolidado 'todas'):
 * - Carrega os dados brutos da competência UMA vez
 * - Apura os valores usando apurarDreIloEmMemoria
 */
export async function calcularDreIloMes(params: {
  competencia: string
  lojaId?: string // 'todas' ou id específico
  lojas: Loja[]
}): Promise<DreCompetenciaResumo> {
  const dadosBrutos = await carregarDadosBrutosDreMes(params.competencia)
  return apurarDreIloEmMemoria({
    competencia: params.competencia,
    lojaId: params.lojaId,
    lojas: params.lojas,
    dadosBrutos,
  })
}

export interface CelulaDreIloGrade {
  faturamento: number
  despesas: number
  cmv: number
  resultado: number
  temMargem: boolean
}

/**
 * Calcula os dados de DRE/ILO (Faturamento, Despesas de Caixa, CMV e Resultado) para todo o ano
 * de todas as lojas e consolidados mensais e anuais, reutilizando as mesmas regras de calcularDreIloMes.
 */
export async function carregarDadosDreGradeAno(params: { ano: number; lojas: Loja[] }): Promise<{
  mapaCelula: Map<string, CelulaDreIloGrade> // chave: `${lojaNumero}_${competencia}`
  mapaTotalLoja: Map<number, CelulaDreIloGrade> // chave: lojaNumero (1..11)
  mapaTotalMes: Map<string, CelulaDreIloGrade> // chave: competencia YYYY-MM
  totalGeral: CelulaDreIloGrade
}> {
  const { ano, lojas } = params
  const competencias: string[] = []
  for (let m = 1; m <= 12; m++) {
    competencias.push(`${ano}-${String(m).padStart(2, '0')}`)
  }

  // Prepara mapeamento de lojas
  const lojaMap = new Map<string, Loja>()
  const lojaIdParaNumero = new Map<string, number>()
  for (const l of lojas) {
    lojaMap.set(l.id, l)
    const num = parseInt(l.codigo.replace(/\D/g, ''), 10)
    if (!isNaN(num) && num >= 1 && num <= 11) {
      lojaIdParaNumero.set(l.id, num)
    }
  }

  // Executa em paralelo ou em lote por competência chamando calcularDreIloMes para 'todas' e para cada loja
  // Para máxima performance e consistência 100% idêntica ao DRE, para cada mês chamamos calcularDreIloMes
  // tanto para cada loja individual quanto para 'todas' (consolidado do mês).
  const mapaCelula = new Map<string, CelulaDreIloGrade>()
  const mapaTotalLoja = new Map<number, CelulaDreIloGrade>()
  const mapaTotalMes = new Map<string, CelulaDreIloGrade>()
  const totalGeral: CelulaDreIloGrade = {
    faturamento: 0,
    despesas: 0,
    cmv: 0,
    resultado: 0,
    temMargem: false,
  }

  for (let num = 1; num <= 11; num++) {
    mapaTotalLoja.set(num, {
      faturamento: 0,
      despesas: 0,
      cmv: 0,
      resultado: 0,
      temMargem: false,
    })
  }

  // Processa os 12 meses buscando os dados brutos UMA vez por competência (sem fan-out de requisições por loja)
  await Promise.all(
    competencias.map(async (comp) => {
      const dadosBrutos = await carregarDadosBrutosDreMes(comp)

      // 1. DRE consolidado do mês ('todas') calculado em memória
      const dreMesConsolidado = apurarDreIloEmMemoria({
        competencia: comp,
        lojaId: 'todas',
        lojas,
        dadosBrutos,
      })

      mapaTotalMes.set(comp, {
        faturamento: dreMesConsolidado.faturamentoTotal,
        despesas: dreMesConsolidado.despesasOperacionaisCaixa,
        cmv: dreMesConsolidado.cmvTotal,
        resultado: dreMesConsolidado.resultadoIlo,
        temMargem: dreMesConsolidado.temAlgumaMargemDefinida,
      })

      // 2. DRE individual de cada loja no mês calculado em memória a partir dos mesmos dados brutos
      for (const l of lojas) {
        const num = lojaIdParaNumero.get(l.id)
        if (!num) continue

        const dreLoja = apurarDreIloEmMemoria({
          competencia: comp,
          lojaId: l.id,
          lojas,
          dadosBrutos,
        })

        const celula: CelulaDreIloGrade = {
          faturamento: dreLoja.faturamentoTotal,
          despesas: dreLoja.despesasOperacionaisCaixa,
          cmv: dreLoja.cmvTotal,
          resultado: dreLoja.resultadoIlo,
          temMargem: dreLoja.temAlgumaMargemDefinida,
        }

        mapaCelula.set(`${num}_${comp}`, celula)
      }
    }),
  )

  // Agora acumula os totais por loja (soma dos 12 meses daquela loja) e total geral
  for (let num = 1; num <= 11; num++) {
    const tLoja = mapaTotalLoja.get(num)!
    for (const comp of competencias) {
      const cel = mapaCelula.get(`${num}_${comp}`)
      if (cel) {
        tLoja.faturamento += cel.faturamento
        tLoja.despesas += cel.despesas
        tLoja.cmv += cel.cmv
        tLoja.resultado += cel.resultado
        if (cel.temMargem) tLoja.temMargem = true
      }
    }
  }

  for (const comp of competencias) {
    const tMes = mapaTotalMes.get(comp)
    if (tMes) {
      totalGeral.faturamento += tMes.faturamento
      totalGeral.despesas += tMes.despesas
      totalGeral.cmv += tMes.cmv
      totalGeral.resultado += tMes.resultado
      if (tMes.temMargem) totalGeral.temMargem = true
    }
  }

  return {
    mapaCelula,
    mapaTotalLoja,
    mapaTotalMes,
    totalGeral,
  }
}

/**
 * Carrega e consolida os dados de DRE/ILO (Faturamento, Despesas de Caixa, CMV e Resultado)
 * para uma lista arbitrária de competências e uma loja opcional (ou 'todas'),
 * reutilizando exatamente as mesmas apurações de calcularDreIloMes.
 * Retorna um mapa por lojaId contendo o acumulado de todas as competências informadas,
 * além do consolidado geral.
 */
export async function carregarDadosDreCompetencias(params: {
  competencias: string[]
  lojas: Loja[]
  lojaId?: string
  parcelasPrecarregadas?: DespesaParcela[]
}): Promise<{
  mapaPorLojaId: Map<string, CelulaDreIloGrade>
  totalConsolidado: CelulaDreIloGrade
}> {
  const { competencias, lojas, lojaId, parcelasPrecarregadas } = params

  const mapaPorLojaId = new Map<string, CelulaDreIloGrade>()
  for (const l of lojas) {
    mapaPorLojaId.set(l.id, {
      faturamento: 0,
      despesas: 0,
      cmv: 0,
      resultado: 0,
      temMargem: false,
    })
  }

  const totalConsolidado: CelulaDreIloGrade = {
    faturamento: 0,
    despesas: 0,
    cmv: 0,
    resultado: 0,
    temMargem: false,
  }

  if (competencias.length === 0) {
    return { mapaPorLojaId, totalConsolidado }
  }

  const lojasParaCalcular =
    lojaId && lojaId !== 'todas' ? lojas.filter((l) => l.id === lojaId) : lojas

  // Ordena competências para determinar o intervalo total [primeira-01, última-último-dia]
  const compsOrdenadas = [...competencias].sort()
  const primeiraComp = compsOrdenadas[0]
  const ultimaComp = compsOrdenadas[compsOrdenadas.length - 1]
  const [ultAnoStr, ultMesStr] = ultimaComp.split('-')
  const ultAno = parseInt(ultAnoStr, 10)
  const ultMes = parseInt(ultMesStr, 10)
  const ultDia = new Date(ultAno, ultMes, 0).getDate()
  const dataInicioTotal = `${primeiraComp}-01`
  const dataFimTotal = `${ultimaComp}-${String(ultDia).padStart(2, '0')}`

  // Busca os fechamentos UMA vez para o intervalo total das competências selecionadas
  let fechamentosTodos: Fechamento[] = []
  try {
    fechamentosTodos = await comRetry(
      () =>
        pb.collection('fechamentos').getFullList<Fechamento>({
          filter: `data >= '${dataInicioTotal}' && data <= '${dataFimTotal}'`,
          expand: 'loja_id',
        }),
      2,
      300,
      `fechamentos intervalo (${dataInicioTotal} a ${dataFimTotal})`,
    )
  } catch (err) {
    console.error('Erro ao buscar fechamentos consolidado DRE:', err)
  }

  await Promise.all(
    competencias.map(async (comp) => {
      // Repassa as parcelas pré-carregadas e o lote de fechamentos para agrupar em memória
      const dadosBrutos = await carregarDadosBrutosDreMes(
        comp,
        parcelasPrecarregadas,
        fechamentosTodos,
      )

      // 1. Apuração por loja individual da competência (em memória) garantindo todas as lojas mapeadas
      for (const l of lojas) {
        const dreLoja = apurarDreIloEmMemoria({
          competencia: comp,
          lojaId: l.id,
          lojas,
          dadosBrutos,
        })

        const acc = mapaPorLojaId.get(l.id)
        if (acc) {
          acc.faturamento += dreLoja.faturamentoTotal
          acc.despesas += dreLoja.despesasOperacionaisCaixa
          acc.cmv += dreLoja.cmvTotal
          acc.resultado += dreLoja.resultadoIlo
          if (dreLoja.temAlgumaMargemDefinida) {
            acc.temMargem = true
          }
        }
      }
    }),
  )

  // 2. Total consolidado apurado exatamente a partir da mesma fonte (soma das lojas)
  const lojasParaConsolidar =
    lojaId && lojaId !== 'todas' ? lojas.filter((l) => l.id === lojaId) : lojas

  for (const l of lojasParaConsolidar) {
    const dadosLoja = mapaPorLojaId.get(l.id)
    if (dadosLoja) {
      totalConsolidado.faturamento += dadosLoja.faturamento
      totalConsolidado.despesas += dadosLoja.despesas
      totalConsolidado.cmv += dadosLoja.cmv
      totalConsolidado.resultado += dadosLoja.resultado
      if (dadosLoja.temMargem) {
        totalConsolidado.temMargem = true
      }
    }
  }

  return {
    mapaPorLojaId,
    totalConsolidado,
  }
}
