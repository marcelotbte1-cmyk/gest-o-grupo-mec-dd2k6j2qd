import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
import { salvarLancamentoDespesa } from '@/services/despesas'
=======
}

export async function listarRegistrosPerdas( from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
}
import pb from '@/lib/pocketbase/client'
import { salvarLancamentoDespesa } from '@/services/despesas'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
import { salvarLancamentoDespesa } from '@/services/despesas'
=======

export async function listarRegistrosPerdas( from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
import { salvarLancamentoDespesa } from '@/services/despesas'
=======
}

export async function listarRegistrosPerdas( from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
=======
import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
=======
}

export async function listarRegistrosPerdas( from '@/lib/capitalizacao'
import pb from '@/lib/pocketbase/client'
import { salvarLancamentoDespesa } from '@/services/despesas'

// ==========================================
// MÓDULO PERDAS (L06/L11) — catálogo de produtos e lançamentos
// ==========================================

export type LojaPerdasCodigo = 'L06' | 'L11'

export interface ProdutoCatalogoPerdas {
  id: string
  loja_id: string
  codigo: string
  descricao: string
  unidade?: string
  preco_custo: number
  preco_venda: number
  ativo: boolean
}

export interface RegistroPerda {
  id: string
  loja_id: string
  data: string
  produto_catalogo_id: string
  produto_descricao: string
  quantidade: number
  preco_custo: number
  preco_venda: number
  total_custo: number
  motivo: string
  observacao?: string
  status: string
  created?: string
}

export interface LinhaEstoqueImport {
  lojaCodigo: LojaPerdasCodigo
  aba: string
  codigo: string
  descricao: string
  preco_custo: number
  preco_venda: number
}

export interface ResultadoImportacaoEstoque {
  totalLidas: number
  inseridos: number
  atualizados: number
  ignoradas: number
  erros: string[]
  contagensPorAba: Array<{ aba: string; lojaCodigo: LojaPerdasCodigo; produtos: number }>
}

export const MOTIVOS_PERDAS = [
  'Impróprio',
  'Vencimento / validade',
  'Furto / extravio',
  'Erro de pedido',
  'Outro',
]

/** Normaliza '06'/'6'/'L06' → 'L06' e '11' → 'L11'; '' quando não é loja de Perdas. */
export function normalizarCodigoLojaPerdas(
  valor: string | null | undefined,
): LojaPerdasCodigo | '' {
  if (!valor) return ''
  const digitos = String(valor).replace(/\D/g, '')
  if (/^0?6$/.test(digitos)) return 'L06'
  if (/^11$/.test(digitos)) return 'L11'
  return ''
}

/** Converte valores de preço da planilha (1.234,56 / 1,234.56 / 1234.56) em número. */
function parseNumeroPreco(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') return isFinite(val) ? val : 0
  let s = String(val)
    .replace(/[^\d.,-]/g, '')
    .trim()
  if (!s) return 0
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (s.includes(',')) {
    s = s.replace(',', '.')
  }
  const n = Number.parseFloat(s)
  return isFinite(n) ? n : 0
}

function celulaStr(linha: any[], col: number): string {
  const val = linha?.[col]
  if (val === null || val === undefined) return ''
  const s = typeof val === 'string' ? val : String(val)
  return s.replace(/\s+/g, ' ').trim()
}

/** Detecta a loja (L06/L11) pelo nome da aba da planilha de estoque. */
function lojaDaAbaEstoque(nomeAba: string): LojaPerdasCodigo | '' {
  return normalizarCodigoLojaPerdas(nomeAba)
}

function processarAbaEstoque(
  matriz: any[][],
  nomeAba: string,
): { lojaCodigo: LojaPerdasCodigo | ''; produtos: LinhaEstoqueImport[] } {
  const lojaCodigo = lojaDaAbaEstoque(nomeAba)
  const produtos: LinhaEstoqueImport[] = []
  if (!lojaCodigo || !matriz || matriz.length === 0) {
    return { lojaCodigo, produtos }
  }

  // Localiza a linha de cabeçalho com Código / Descrição / Preço Custo / Preço Venda
  let colCodigo = -1
  let colDescricao = -1
  let colCusto = -1
  let colVenda = -1
  let linhaCabecalho = -1

  for (let r = 0; r < Math.min(matriz.length, 40); r++) {
    const linha = matriz[r]
    if (!Array.isArray(linha)) continue
    let cCod = -1
    let cDesc = -1
    let cCus = -1
    let cVen = -1
    for (let c = 0; c < linha.length; c++) {
      const val = celulaStr(linha, c).toLowerCase()
      if (!val) continue
      if (cCod < 0 && /c[óo]digo/.test(val)) cCod = c
      else if (cDesc < 0 && /descri/.test(val)) cDesc = c
      else if (cVen < 0 && /venda/.test(val)) cVen = c
      else if (cCus < 0 && /custo/.test(val)) cCus = c
    }
    if (cCod >= 0 && cDesc >= 0) {
      colCodigo = cCod
      colDescricao = cDesc
      colCusto = cCus
      colVenda = cVen
      linhaCabecalho = r
      break
    }
  }

  if (linhaCabecalho < 0) return { lojaCodigo, produtos }

  for (let r = linhaCabecalho + 1; r < matriz.length; r++) {
    const linha = matriz[r]
    if (!Array.isArray(linha)) continue

    // Cabeçalho repetido no meio das linhas ('Relatório de Produtos') e rodapé ('Emitido em')
    const juncao = linha
      .map((v) => (v === null || v === undefined ? '' : String(v)))
      .join(' ')
      .toLowerCase()
    if (/relat[óo]rio de produtos/.test(juncao)) continue
    if (/emitido em/.test(juncao)) continue

    const codigo = celulaStr(linha, colCodigo)
    const descricao = celulaStr(linha, colDescricao)
    if (!codigo && !descricao) continue
    if (!descricao) continue

    // Marcadores de inventário/baixa no meio das linhas — não são produtos
    const descLower = descricao.toLowerCase()
    if (
      /invent[áa]rio|(^|\s)baixa(\s|$)|saldo (inicial|final)|total|ajuste|transfer[êe]ncia/.test(
        descLower,
      )
    ) {
      continue
    }

    produtos.push({
      lojaCodigo,
      aba: nomeAba,
      codigo,
      descricao: capitalizarTitulo(descricao),
      preco_custo: colCusto >= 0 ? parseNumeroPreco(linha[colCusto]) : 0,
      preco_venda: colVenda >= 0 ? parseNumeroPreco(linha[colVenda]) : 0,
    })
  }

  return { lojaCodigo, produtos }
}

/**
 * Lê a planilha de estoque (uma aba por loja, L06 e L11) e devolve as linhas de
 * produto por loja, ignorando cabeçalhos repetidos, rodapés e marcadores de
 * inventário/baixa.
 */
export function processarPlanilhaEstoqueXlsx(buffer: ArrayBuffer): LinhaEstoqueImport[] {
  const wb = XLSX.read(buffer, { type: 'array' })
  const linhas: LinhaEstoqueImport[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws) continue
    const matriz: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    const { produtos } = processarAbaEstoque(matriz, sheetName)
    linhas.push(...produtos)
  }

  return linhas
}

/** Conta as linhas por aba (arquivo × loja) para o preview de importação. */
export function contarLinhasEstoquePorAba(
  linhas: LinhaEstoqueImport[],
): ResultadoImportacaoEstoque['contagensPorAba'] {
  const mapa = new Map<string, { aba: string; lojaCodigo: LojaPerdasCodigo; produtos: number }>()
  for (const l of linhas) {
    const atual = mapa.get(l.aba) || { aba: l.aba, lojaCodigo: l.lojaCodigo, produtos: 0 }
    atual.produtos++
    mapa.set(l.aba, atual)
  }
  return Array.from(mapa.values())
}

/**
 * Importa (upsert) as linhas de estoque em produtos_catalogo, chaveando por
 * loja_id + codigo: existente é atualizado, novo é criado.
 */
export async function importarCatalogoEstoque(
  linhas: LinhaEstoqueImport[],
  mapaLojaId: Record<string, string>,
): Promise<ResultadoImportacaoEstoque> {
  const resultado: ResultadoImportacaoEstoque = {
    totalLidas: linhas.length,
    inseridos: 0,
    atualizados: 0,
    ignoradas: 0,
    erros: [],
    contagensPorAba: contarLinhasEstoquePorAba(linhas),
  }

  const existentes = await pb.collection('produtos_catalogo').getFullList<ProdutoCatalogoPerdas>({})
  const mapaExistentes = new Map<string, ProdutoCatalogoPerdas>()
  for (const ex of existentes) {
    mapaExistentes.set(`${ex.loja_id}::${ex.codigo}`, ex)
  }

  for (const linha of linhas) {
    const lojaId = mapaLojaId[linha.lojaCodigo]
    if (!lojaId || !linha.descricao) {
      resultado.ignoradas++
      continue
    }
    const chave = `${lojaId}::${linha.codigo}`
    const existente = mapaExistentes.get(chave)
    const payload = {
      loja_id: lojaId,
      codigo: linha.codigo,
      descricao: linha.descricao,
      preco_custo: linha.preco_custo,
      preco_venda: linha.preco_venda,
      ativo: true,
    }
    try {
      if (existente) {
        await pb.collection('produtos_catalogo').update(existente.id, payload)
        resultado.atualizados++
      } else {
        const criado = await pb
          .collection('produtos_catalogo')
          .create<ProdutoCatalogoPerdas>(payload)
        mapaExistentes.set(chave, criado)
        resultado.inseridos++
      }
    } catch (err: any) {
      resultado.erros.push(`Falha ao gravar "${linha.descricao}": ${err?.message || String(err)}`)
    }
  }

  try {
    await pb.collection('auditoria').create({
      usuario_id: pb.authStore.record?.id || '',
      entidade: 'produtos_catalogo',
      registro_id: 'importacao_estoque',
      campo: 'IMPORTACAO_XLSX',
      valor_anterior: '',
      valor_novo: JSON.stringify({
        inseridos: resultado.inseridos,
        atualizados: resultado.atualizados,
        ignoradas: resultado.ignoradas,
      }),
      justificativa: `Upload de planilha de estoque (catálogo Perdas): ${resultado.inseridos} criado(s), ${resultado.atualizados} atualizado(s).`,
    })
  } catch (errAud) {
    console.warn('Falha ao registrar auditoria da importação de estoque:', errAud)
  }

  return resultado
}

export async function listarProdutosCatalogo(
  lojaId: string,
  apenasAtivos = true,
): Promise<ProdutoCatalogoPerdas[]> {
  const filtro = apenasAtivos ? `loja_id = '${lojaId}' && ativo = true` : `loja_id = '${lojaId}'`
  return pb.collection('produtos_catalogo').getFullList<ProdutoCatalogoPerdas>({
    filter: filtro,
    sort: 'descricao',
  })
}

/** Próximo código sugerido para produto novo do catálogo da loja (máx. numérico + 1). */
export async function sugerirCodigoProdutoCatalogo(lojaId: string): Promise<string> {
  const existentes = await pb.collection('produtos_catalogo').getFullList<ProdutoCatalogoPerdas>({
    filter: `loja_id = '${lojaId}'`,
  })
  let maior = 0
  for (const p of existentes) {
    const n = parseInt(p.codigo || '', 10)
    if (Number.isFinite(n) && n > maior) maior = n
  }
  return String(maior + 1)
}

/** Cria um produto no catálogo da loja (uso manual, além do upload de planilha). */
export async function criarProdutoCatalogo(
  lojaId: string,
  dados: {
    codigo: string
    descricao: string
    unidade?: string
    preco_custo: number
    preco_venda: number
  },
): Promise<ProdutoCatalogoPerdas> {
  const codigo = dados.codigo.trim() || (await sugerirCodigoProdutoCatalogo(lojaId))
  const rec = await pb.collection('produtos_catalogo').create<ProdutoCatalogoPerdas>({
    loja_id: lojaId,
    codigo,
    descricao: dados.descricao.trim(),
    unidade: (dados.unidade || '').trim(),
    preco_custo: dados.preco_custo || 0,
    preco_venda: dados.preco_venda || 0,
    ativo: true,
  })
  return rec
}

/** Atualiza um produto do catálogo (nome, unidade, preço/custo e venda). */
export async function atualizarProdutoCatalogo(
  id: string,
  dados: {
    codigo: string
    descricao: string
    unidade?: string
    preco_custo: number
    preco_venda: number
    ativo: boolean
  },
): Promise<void> {
  await pb.collection('produtos_catalogo').update(id, {
    codigo: dados.codigo.trim(),
    descricao: dados.descricao.trim(),
    unidade: (dados.unidade || '').trim(),
    preco_custo: dados.preco_custo || 0,
    preco_venda: dados.preco_venda || 0,
    ativo: dados.ativo,
  })
}

/** Exclui um produto do catálogo da loja. */
export async function excluirProdutoCatalogo(id: string): Promise<void> {
  await pb.collection('produtos_catalogo').delete(id)
}
=======

export async function listarRegistrosPerdas(
  lojaId: string,
  de?: string,
  ate?: string,
  motivo?: string,
): Promise<RegistroPerda[]> {
  const filtros: string[] = [`loja_id = '${lojaId}'`]
  if (de) filtros.push(`data >= '${de}'`)
  if (ate) filtros.push(`data <= '${ate}'`)
  if (motivo) filtros.push(`motivo = '${motivo.replace(/'/g, "\\'")}'`)
  return pb.collection('perdas_registros').getFullList<RegistroPerda>({
    filter: filtros.join(' && '),
    sort: '-data,-created',
  })
}

/** Cria/atualiza um lançamento de perda; total_custo = quantidade × preço custo. */
export async function salvarRegistroPerda(dados: {
  id?: string
  loja_id: string
  data: string
  produto_catalogo_id: string
  produto_descricao: string
  quantidade: number
  preco_custo: number
  preco_venda: number
  motivo: string
  observacao?: string
}): Promise<RegistroPerda> {
  const payload = {
    loja_id: dados.loja_id,
    data: dados.data,
    produto_catalogo_id: dados.produto_catalogo_id,
    produto_descricao: dados.produto_descricao,
    quantidade: dados.quantidade,
    preco_custo: dados.preco_custo,
    preco_venda: dados.preco_venda,
    total_custo: Number((dados.quantidade * dados.preco_custo).toFixed(2)),
    motivo: dados.motivo,
    observacao: (dados.observacao || '').trim(),
    status: 'rascunho',
  }
  if (dados.id) {
    return pb.collection('perdas_registros').update<RegistroPerda>(dados.id, payload)
  }
  return pb.collection('perdas_registros').create<RegistroPerda>(payload)
}

export async function excluirRegistroPerda(id: string): Promise<void> {
  await pb.collection('perdas_registros').delete(id)
}

/** Exporta os lançamentos filtrados para XLSX (colunas do relatório + totais no rodapé). */
export function exportarRelatorioPerdasXlsx(
  registros: RegistroPerda[],
  contexto: {
    lojaCodigo: string
    de?: string
    ate?: string
    motivo?: string
    mapaCodigoProduto?: Record<string, string>
  },
): void {
  const colunas = [
    'Data',
    'Código',
    'Produto',
    'Quantidade',
    'Preço Custo',
    'Preço Venda',
    'Total Custo',
    'Motivo',
    'Observação',
    'Status',
  ]

  const linhas = registros.map((r) => [
    r.data || '',
    contexto.mapaCodigoProduto?.[r.produto_catalogo_id] || '',
    capitalizarTitulo(r.produto_descricao || ''),
    r.quantidade || 0,
    Number((r.preco_custo || 0).toFixed(2)),
    Number((r.preco_venda || 0).toFixed(2)),
    Number((r.total_custo || 0).toFixed(2)),
    capitalizarTitulo(r.motivo || ''),
    r.observacao || '',
    r.status === 'fechado' ? 'Fechado' : 'Rascunho',
  ])

  const totalCusto = Number(registros.reduce((acc, r) => acc + (r.total_custo || 0), 0).toFixed(2))
  const totalQtd = registros.reduce((acc, r) => acc + (r.quantidade || 0), 0)
  const linhaTotais = [
    'TOTAIS',
    '',
    `${registros.length} registro(s)`,
    totalQtd,
    '',
    '',
    totalCusto,
  ]
  const linhaContexto = [
    `Loja ${contexto.lojaCodigo} · Período: ${contexto.de || 'início'} a ${contexto.ate || 'hoje'}${
      contexto.motivo ? ` · Motivo: ${contexto.motivo}` : ''
    }`,
  ]

  const ws = XLSX.utils.aoa_to_sheet([colunas, ...linhas, linhaTotais, linhaContexto])
  ws['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 38 },
    { wch: 11 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 22 },
    { wch: 34 },
    { wch: 10 },
  ]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, `Perdas ${contexto.lojaCodigo}`)
  const nome = `perdas-${contexto.lojaCodigo}-${contexto.de || 'inicio'}-a-${contexto.ate || 'hoje'}.xlsx`
  XLSX.writeFile(wb, nome)
}

/** Competência 'YYYY-MM' de uma data 'YYYY-MM-DD'. */
export function competenciaDaData(data: string): string {
  return (data || '').slice(0, 7)
}

/** Último dia do mês da competência, como 'YYYY-MM-DD'. */
export function ultimoDiaDaCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split('-').map(Number)
  return new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10)
}

/** Primeiro e último dia da competência ('YYYY-MM-DD'). */
export function intervaloDaCompetencia(competencia: string): { de: string; ate: string } {
  const [ano, mes] = competencia.split('-').map(Number)
  const de = new Date(Date.UTC(ano, (mes || 1) - 1, 1)).toISOString().slice(0, 10)
  return { de, ate: ultimoDiaDaCompetencia(competencia) }
}

export interface ResumoMesPerdas {
  competencia: string
  totalCusto: number
  totalRegistros: number
  mesFechado: boolean
  despesaLancada: boolean
  despesaId?: string
}

export async function obterGrupoPerdasId(): Promise<string | null> {
  const grupo = await pb
    .collection('despesas_grupos')
    .getFirstListItem<{ id: string }>(`nome = 'Perdas'`)
    .catch(() => null)
  return grupo?.id || null
}

/** Verifica se já existe a despesa automática de Perdas (idempotência loja×mês). */
export async function despesaPerdasDoMes(
  lojaId: string,
  competencia: string,
  grupoId: string,
): Promise<{ id: string } | null> {
  return pb
    .collection('despesas_lancamentos')
    .getFirstListItem<{ id: string }>(
      `loja_id = '${lojaId}' && competencia = '${competencia}' && grupo_id = '${grupoId}'`,
    )
    .catch(() => null)
}

/**
 * Fechamento do mês por loja: bloqueia edição (status 'fechado' nos registros),
 * lança/ajusta a despesa mensal com o TOTAL DO CUSTO no grupo 'Perdas'
 * (idempotente por loja×mês) e registra na auditoria.
 */
export async function fecharMesPerdas(params: {
  lojaId: string
  competencia: string
  usuarioId?: string
  usuarioNome?: string
}): Promise<ResumoMesPerdas> {
  const { lojaId, competencia } = params
  const { de, ate } = intervaloDaCompetencia(competencia)

  const registros = await pb.collection('perdas_registros').getFullList<RegistroPerda>({
    filter: `loja_id = '${lojaId}' && data >= '${de}' && data <= '${ate}'`,
  })

  for (const r of registros) {
    if (r.status !== 'fechado') {
      await pb.collection('perdas_registros').update(r.id, { status: 'fechado' })
    }
  }

  const totalCusto = registros.reduce((acc, r) => acc + (r.total_custo || 0), 0)

  const grupoId = await obterGrupoPerdasId()
  if (!grupoId) {
    throw new Error('Grupo "Perdas" não encontrado no catálogo de despesas.')
  }

  let despesa = await despesaPerdasDoMes(lojaId, competencia, grupoId)
  if (despesa) {
    // Idempotente: uma única despesa por loja×mês — atualiza o valor ao refechar
    await pb.collection('despesas_lancamentos').update(despesa.id, {
      valor: Number(totalCusto.toFixed(2)),
    })
  } else if (totalCusto > 0) {
    const criada = await salvarLancamentoDespesa({
      loja_id: lojaId,
      data: ate,
      competencia,
      grupo_id: grupoId,
      tipo: 'despesa',
      classificacao: 'Despesa',
      valor: Number(totalCusto.toFixed(2)),
      observacao: `Fechamento automático do módulo Perdas (${competencia})`,
      usuario_id: params.usuarioId,
      usuario_nome: params.usuarioNome,
      motivo_auditoria: `Fechamento de Perdas ${competencia} — total custo R$ ${totalCusto.toFixed(2)}`,
    })
    despesa = { id: criada.id }
  }

  try {
    await pb.collection('auditoria').create({
      usuario_id: params.usuarioId || '',
      entidade: 'perdas_registros',
      registro_id: `${lojaId}:${competencia}`,
      campo: 'FECHAMENTO_MES',
      valor_anterior: '',
      valor_novo: JSON.stringify({ totalCusto, registros: registros.length }),
      justificativa: `Fechamento do mês de Perdas (${competencia}) — despesa lançada no grupo Perdas.`,
    })
  } catch (errAud) {
    console.warn('Falha ao registrar auditoria do fechamento de Perdas:', errAud)
  }

  return {
    competencia,
    totalCusto,
    totalRegistros: registros.length,
    mesFechado: true,
    despesaLancada: Boolean(despesa),
    despesaId: despesa?.id,
  }
}

/**
 * Reabertura do mês (somente Administrador) com justificativa OBRIGATÓRIA
 * gravada na auditoria (coleção auditoria exige usuario_id).
 */
export async function reabrirMesPerdas(params: {
  lojaId: string
  competencia: string
  justificativa: string
  usuarioId?: string
  usuarioNome?: string
}): Promise<void> {
  const justificativa = (params.justificativa || '').trim()
  if (!justificativa) {
    throw new Error('Justificativa obrigatória para reabrir o mês de Perdas.')
  }
  const { de, ate } = intervaloDaCompetencia(params.competencia)
  const registros = await pb.collection('perdas_registros').getFullList<RegistroPerda>({
    filter: `loja_id = '${params.lojaId}' && data >= '${de}' && data <= '${ate}' && status = 'fechado'`,
  })
  for (const r of registros) {
    await pb.collection('perdas_registros').update(r.id, { status: 'rascunho' })
  }

  await pb.collection('auditoria').create({
    usuario_id: params.usuarioId || '',
    entidade: 'perdas_registros',
    registro_id: `${params.lojaId}:${params.competencia}`,
    campo: 'REABERTURA_MES',
    valor_anterior: 'fechado',
    valor_novo: 'rascunho',
    justificativa,
  })
}
