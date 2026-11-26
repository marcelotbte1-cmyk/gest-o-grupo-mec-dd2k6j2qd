/**
 * Serviço da MATRIZ perfil_permissoes (fonte de verdade do servidor — Fase 1,
 * migração 0275) para a tela Usuários e Permissões (Fase 2).
 *
 * Formato da coleção: uma linha por (perfil texto, modulo texto, acao select
 * visualizar|criar|editar|excluir, permitido bool), índice único perfil+modulo+acao.
 *
 * Contratos da tela:
 * - CARREGAR: lê TODAS as linhas da matriz e devolve no formato
 *   {perfil: {modulo: {visualizar, criar, editar, excluir}}} — merge com a
 *   matriz de permissoes.ts (parametros_rh) para que nenhum perfil/módulo do
 *   backfill apareça desmarcado por ausência de linha.
 * - GRAVAR: para cada (perfil, modulo, acao) alterado faz UPSERT na coleção —
 *   linha existente é atualizada (permitido=true/false, NUNCA deletada) e
 *   linha inexistente é criada. Erros do servidor são SEMPRE propagados
 *   (nenhum erro engolido) e relatados item a item no retorno.
 * - RENOMEAR PERFIL: reescreve o campo perfil das linhas (não perde linhas).
 * - EXCLUIR PERFIL: remove as linhas daquele perfil (perfil deixa de existir).
 *
 * Batch server-side: o pocketbase SDK v0.26 não envia o token no batch nativo,
 * então o lote usa a rota custom /backend/v1/perfil-permissoes/lote
 * (pocketbase/hooks/perfil_permissoes_lote.js) com URL ABSOLUTA
 * (${pb.baseUrl}/backend/v1/...) — caminho relativo resolve contra o host
 * estático *.goskip.app que não serve backend. Fallback item a item via API
 * padrão do SDK quando a rota não responde.
 */

import pb from '@/lib/pocketbase/client'
import type { AcoesPermissao, MatrizPermissoes, SubmoduloPermissao } from '@/lib/permissoes'

export interface LinhaPerfilPermissao {
  id: string
  perfil: string
  modulo: string
  acao: 'visualizar' | 'criar' | 'editar' | 'excluir'
  permitido: boolean
}

export interface ResultadoGravacaoMatriz {
  ok: number
  falhas: Array<{ perfil: string; modulo: string; acao: string; erro: string }>
}

const ACOES: Array<keyof AcoesPermissao> = ['visualizar', 'criar', 'editar', 'excluir']

/** Escape de aspas simples para filtros PocketBase. */
const esc = (v: string) => v.replace(/'/g, "\\'")

/**
 * Carrega as marcações da matriz perfil_permissoes no formato da tela.
 * Retorna {} quando a coleção não tem linhas (aí a tela usa só o merge
 * com a matriz de permissoes.ts).
 */
export async function carregarMatrizPerfilPermissoes(): Promise<MatrizPermissoes> {
  const linhas = await pb
    .collection('perfil_permissoes')
    .getFullList<LinhaPerfilPermissao & { expand?: never }>({ sort: '-updated', batch: 500 })

  const matriz: MatrizPermissoes = {}
  for (const l of linhas) {
    if (!l.perfil || !l.modulo) continue
    if (!matriz[l.perfil]) matriz[l.perfil] = {} as Record<SubmoduloPermissao, AcoesPermissao>
    const linha = matriz[l.perfil] as Record<string, AcoesPermissao>
    if (!linha[l.modulo]) {
      linha[l.modulo] = { visualizar: false, criar: false, editar: false, excluir: false }
    }
    linha[l.modulo][l.acao] = Boolean(l.permitido)
  }
  return matriz
}

/** Opções do pb.send para a rota custom do backend (URL absoluta obrigatória). */
async function enviarLote(payload: unknown): Promise<unknown> {
  const url = `${pb.baseUrl}/backend/v1/perfil-permissoes/lote`
  return pb.send(url, {
    method: 'POST',
    body: payload,
  })
}

/**
 * Aplica UMA marcação (perfil, modulo, acao -> permitido) como UPSERT na
 * matriz: linha existente é atualizada (permitido=true/false — nunca deletada),
 * linha inexistente é criada. Erros do servidor são propagados.
 */
export async function upsertPermissaoPerfil(
  perfil: string,
  modulo: string,
  acao: keyof AcoesPermissao,
  permitido: boolean,
): Promise<void> {
  const filtro = `perfil = '${esc(perfil)}' && modulo = '${esc(modulo)}' && acao = '${acao}'`
  const existente = await pb
    .collection('perfil_permissoes')
    .getList<LinhaPerfilPermissao>(1, 1, { filter: filtro })

  if (existente.items.length > 0) {
    await pb.collection('perfil_permissoes').update(existente.items[0].id, { permitido })
  } else {
    await pb.collection('perfil_permissoes').create({ perfil, modulo, acao, permitido })
  }
}

/**
 * Grava na matriz TODAS as diferenças entre a matriz nova e a original
 * (somente as marcações que mudaram). Cada item é gravado com UPSERT; erros
 * do servidor ficam registrados em `falhas` com a mensagem do servidor e a
 * função lança no fim se houve qualquer falha (nenhum erro engolido).
 */
export async function gravarDiferencasMatriz(
  original: MatrizPermissoes,
  nova: MatrizPermissoes,
): Promise<ResultadoGravacaoMatriz> {
  const pendentes: Array<{
    perfil: string
    modulo: string
    acao: keyof AcoesPermissao
    permitido: boolean
  }> = []

  for (const perfil of Object.keys(nova)) {
    const linhaNova = nova[perfil] as Record<string, AcoesPermissao>
    const linhaOrig = (original[perfil] || {}) as Record<string, AcoesPermissao>
    for (const modulo of Object.keys(linhaNova)) {
      const acoesNova = linhaNova[modulo] || ({} as AcoesPermissao)
      const acoesOrig = linhaOrig[modulo] || ({} as AcoesPermissao)
      for (const acao of ACOES) {
        if (Boolean(acoesNova[acao]) !== Boolean(acoesOrig[acao])) {
          pendentes.push({ perfil, modulo, acao, permitido: Boolean(acoesNova[acao]) })
        }
      }
    }
  }

  const resultado: ResultadoGravacaoMatriz = { ok: 0, falhas: [] }
  if (pendentes.length === 0) return resultado

  // 1) Tentativa em lote server-side (rota custom /backend/v1/perfil-permissoes/lote).
  try {
    await enviarLote({ operacoes: pendentes })
    return { ok: pendentes.length, falhas: [] }
  } catch (erroLote) {
    console.warn(
      'gravarDiferencasMatriz: lote via /backend/v1 falhou — usando gravação item a item.',
      erroLote,
    )
  }

  // 2) Fallback item a item: cada falha carrega a mensagem do servidor.
  for (const item of pendentes) {
    try {
      await upsertPermissaoPerfil(item.perfil, item.modulo, item.acao, item.permitido)
      resultado.ok++
    } catch (e: any) {
      resultado.falhas.push({
        perfil: item.perfil,
        modulo: item.modulo,
        acao: item.acao,
        erro: e?.message || 'Falha ao gravar na matriz perfil_permissoes.',
      })
    }
  }

  if (resultado.falhas.length > 0) {
    const detalhe = resultado.falhas
      .slice(0, 5)
      .map((f) => `${f.perfil} / ${f.modulo} / ${f.acao}: ${f.erro}`)
      .join(' | ')
    throw new Error(
      `A matriz foi gravada parcialmente (${resultado.ok} ok, ${resultado.falhas.length} falha(s)): ${detalhe}`,
    )
  }
  return resultado
}

/**
 * Renomeia o perfil nas linhas da matriz (perfil antigo -> novo).
 * Linhas inexistantes não são criadas — só as existentes são reescritas.
 */
export async function renomearPerfilNaMatriz(
  perfilAntigo: string,
  perfilNovo: string,
): Promise<void> {
  if (perfilAntigo === perfilNovo) return
  const linhas = await pb
    .collection('perfil_permissoes')
    .getFullList<LinhaPerfilPermissao>({ filter: `perfil = '${esc(perfilAntigo)}'` })

  const operacoes = linhas.map((l) => ({ id: l.id, perfil: perfilNovo }))
  if (operacoes.length === 0) return

  try {
    await enviarLote({ operacoes })
    return
  } catch (erroLote) {
    console.warn('renomearPerfilNaMatriz: lote via /backend/v1 falhou — item a item.', erroLote)
  }
  for (const op of operacoes) {
    await pb.collection('perfil_permissoes').update(op.id, { perfil: op.perfil })
  }
}

/**
 * Remove todas as linhas da matriz de um perfil (usado ao excluir o perfil).
 */
export async function removerPerfilDaMatriz(perfil: string): Promise<void> {
  const linhas = await pb
    .collection('perfil_permissoes')
    .getFullList<LinhaPerfilPermissao>({ filter: `perfil = '${esc(perfil)}'` })
  for (const l of linhas) {
    await pb.collection('perfil_permissoes').delete(l.id)
  }
}

/**
 * Cria as linhas iniciais (4 ações zeradas) da matriz para um perfil novo,
 * com o módulo início liberado (decisão: Início sempre ativo).
 */
export async function inicializarPerfilNaMatriz(perfil: string): Promise<void> {
  const modulos: Array<{ modulo: string; acao: keyof AcoesPermissao; permitido: boolean }> = []
  for (const acao of ACOES) {
    modulos.push({ modulo: 'inicio', acao, permitido: true })
  }
  const operacoes = modulos.map((m) => ({
    perfil,
    modulo: m.modulo,
    acao: m.acao,
    permitido: m.permitido,
  }))
  try {
    await enviarLote({ operacoes })
    return
  } catch (erroLote) {
    console.warn('inicializarPerfilNaMatriz: lote via /backend/v1 falhou — item a item.', erroLote)
  }
  for (const op of operacoes) {
    await upsertPermissaoPerfil(op.perfil, op.modulo, op.acao, op.permitido)
  }
}
