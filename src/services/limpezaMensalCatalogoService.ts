import pb from '@/lib/pocketbase/client'
import { executarFilaExclusoes } from '@/lib/filaExclusao'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import {
  CategoriaLimpeza,
  LOJAS_LIMPEZA,
  normalizarChaveItem,
  UsuarioAuditoria,
} from './limpezaMensalTipos'
import {
  ContagemAbaLimpeza,
  processarPlanilhaLimpeza,
  ResultadoImportacaoLimpeza,
} from './limpezaMensalParser'

// ==========================================
// CATÁLOGO — LIMPEZA E DESCARTÁVEL MENSAL
// Espelha comprasCatalogoService com campo fornecedor (coluna LOCAL da planilha).
// ==========================================

export interface LimpezaCatalogoItem {
  id: string
  item: string
  categoria: CategoriaLimpeza
  fornecedor: string
  fornecedor_id?: string
  lojas_codigos: string[]
  unidade: string
  ativo: boolean
  ordem: number
  created?: string
  updated?: string
}

export interface LimpezaFornecedor {
  id: string
  nome: string
  ativo: boolean
}

export async function listarItensCatalogoLimpeza(
  incluirInativos = false,
): Promise<LimpezaCatalogoItem[]> {
  try {
    const filter = incluirInativos ? '' : 'ativo != false'
    const registros = await pb
      .collection('limpeza_catalogo_itens')
      .getFullList<LimpezaCatalogoItem>({
        filter,
        sort: 'categoria,-ordem,item',
      })
    return registros
  } catch (err) {
    console.error('Erro ao listar catálogo de limpeza:', err)
    return []
  }
}

export async function listarFornecedoresLimpeza(): Promise<LimpezaFornecedor[]> {
  try {
    return await pb.collection('limpeza_fornecedores').getFullList<LimpezaFornecedor>({
      filter: 'ativo != false',
      sort: 'nome',
    })
  } catch (err) {
    console.error('Erro ao listar fornecedores de limpeza:', err)
    return []
  }
}

/** Busca fornecedor por nome normalizado; cadastra se não existir (dedup por nome). */
export async function obterOuCadastrarFornecedorLimpeza(
  nome: string,
): Promise<LimpezaFornecedor | null> {
  const limpo = capitalizarTitulo(String(nome || '').trim())
  if (!limpo) return null
  const chave = normalizarChaveItem(limpo)

  try {
    const existentes = await pb.collection('limpeza_fornecedores').getFullList<LimpezaFornecedor>({
      filter: `nome ~ '${limpo.replace(/'/g, "\\'")}'`,
    })
    const igual = existentes.find((f) => normalizarChaveItem(f.nome) === chave)
    if (igual) return igual
  } catch (err) {
    console.warn('Falha ao buscar fornecedor de limpeza:', err)
  }

  try {
    return await pb.collection('limpeza_fornecedores').create<LimpezaFornecedor>({
      nome: limpo,
      ativo: true,
    })
  } catch (err) {
    console.warn('Falha ao cadastrar fornecedor de limpeza:', err)
    return null
  }
}

export async function salvarItemCatalogoLimpeza(payload: {
  id?: string
  item: string
  categoria: CategoriaLimpeza
  fornecedor: string
  unidade: string
  lojas_codigos: string[]
  ativo: boolean
  auditoria: UsuarioAuditoria
}): Promise<{ ok: boolean; mensagem: string }> {
  const itemNome = capitalizarTitulo(String(payload.item || '').trim())
  if (!itemNome) return { ok: false, mensagem: 'Informe o nome do item.' }

  const chave = normalizarChaveItem(itemNome)

  // Dedup: nunca gravar dois itens com o mesmo nome normalizado
  const todos = await pb.collection('limpeza_catalogo_itens').getFullList<LimpezaCatalogoItem>({
    filter: payload.id ? `id != '${payload.id}'` : '',
  })
  const duplicado = todos.find((i) => normalizarChaveItem(i.item) === chave)
  if (duplicado) {
    return { ok: false, mensagem: `Já existe um item com este nome: ${duplicado.item}.` }
  }

  const fornecedor = capitalizarTitulo(String(payload.fornecedor || '').trim())
  const fornecedorReg = fornecedor ? await obterOuCadastrarFornecedorLimpeza(fornecedor) : null

  const dados: Record<string, unknown> = {
    item: itemNome,
    categoria: payload.categoria,
    fornecedor,
    fornecedor_id: fornecedorReg?.id || null,
    unidade: payload.unidade || '',
    lojas_codigos: JSON.stringify(payload.lojas_codigos),
    ativo: payload.ativo,
  }

  try {
    if (payload.id) {
      await pb.collection('limpeza_catalogo_itens').update(payload.id, dados)
    } else {
      const maxOrdem = await pb.collection('limpeza_catalogo_itens').getList(1, 1, {
        sort: '-ordem',
      })
      dados.ordem = (maxOrdem.items[0]?.ordem ?? 0) + 1
      await pb.collection('limpeza_catalogo_itens').create(dados)
    }
  } catch (err: any) {
    return { ok: false, mensagem: err?.message || 'Falha ao salvar item do catálogo.' }
  }

  await registrarAcaoLimpeza({
    auditoria: payload.auditoria,
    acao: payload.id ? 'catalogo_item_atualizado' : 'catalogo_item_criado',
    entidade: 'limpeza_catalogo_itens',
    registro_id: payload.id || '',
    detalhes: `Item ${itemNome} (${payload.categoria}) salvo no catálogo de limpeza`,
  })

  return { ok: true, mensagem: 'Item salvo com sucesso.' }
}

export async function alternarAtivoItemCatalogoLimpeza(
  item: LimpezaCatalogoItem,
  auditoria: UsuarioAuditoria,
): Promise<void> {
  const novoAtivo = !item.ativo
  await pb.collection('limpeza_catalogo_itens').update(item.id, { ativo: novoAtivo })
  await registrarAcaoLimpeza({
    auditoria,
    acao: novoAtivo ? 'catalogo_item_reativado' : 'catalogo_item_inativado',
    entidade: 'limpeza_catalogo_itens',
    registro_id: item.id,
    detalhes: `Item ${item.item} ${novoAtivo ? 'reativado' : 'inativado'}`,
  })
}

/**
 * Importação XLSX: dedup união de lojas, contagem arquivo × banco por aba,
 * limpeza de itens lixo e fila de exclusão anti-429.
 */
export async function importarCatalogoLimpezaXlsx(
  arquivo: File,
  auditoria: UsuarioAuditoria,
  onProgresso?: (mensagem: string) => void,
): Promise<ResultadoImportacaoLimpeza> {
  const XLSX = await import('xlsx')
  const buffer = await arquivo.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })

  const { itens, contagens, ignorados } = processarPlanilhaLimpeza(workbook)

  if (itens.length === 0) {
    return {
      ok: false,
      mensagem:
        'Nenhum item reconhecido na planilha. Verifique se as colunas de loja (L1..L11) estão no cabeçalho.',
      itensCriados: 0,
      itensAtualizados: 0,
      itensIgnorados: ignorados,
      fornecedoresCriados: 0,
      contagensPorAba: contagens,
    }
  }

  onProgresso?.(`Processando ${itens.length} itens reconhecidos na planilha...`)

  const existentes = await pb
    .collection('limpeza_catalogo_itens')
    .getFullList<LimpezaCatalogoItem>({})
  const mapaExistentes = new Map<string, LimpezaCatalogoItem>()
  for (const it of existentes) {
    mapaExistentes.set(normalizarChaveItem(it.item), it)
  }

  let criados = 0
  let atualizados = 0
  let fornecedoresCriados = 0
  const mapaFornecedoresAntes = new Set(mapaExistentes.values().map((i) => i.fornecedor_id))

  for (const it of itens) {
    const existente = mapaExistentes.get(normalizarChaveItem(it.item))
    const fornecedor = capitalizarTitulo(String(it.fornecedor || '').trim())
    let fornecedorId: string | null = null

    if (fornecedor) {
      const fornReg = await obterOuCadastrarFornecedorLimpeza(fornecedor)
      fornecedorId = fornReg?.id || null
      if (fornecedorId && !mapaFornecedoresAntes.has(fornecedorId)) {
        mapaFornecedoresAntes.add(fornecedorId)
        fornecedoresCriados++
      }
    }

    if (existente) {
      // ATUALIZA: união de lojas, categoria da planilha prevalece, fornecedor só se vazio
      const lojasUniao = new Set<string>([
        ...((existente.lojas_codigos as unknown as string[]) || []),
        ...it.lojas,
      ])
      await pb.collection('limpeza_catalogo_itens').update(existente.id, {
        categoria: it.categoria,
        fornecedor: fornecedor || existente.fornecedor || '',
        fornecedor_id: fornecedorId || existente.fornecedor_id || null,
        lojas_codigos: JSON.stringify(Array.from(lojasUniao).sort()),
      })
      atualizados++
    } else {
      const criado = await pb.collection('limpeza_catalogo_itens').create({
        item: it.item,
        categoria: it.categoria,
        fornecedor,
        fornecedor_id: fornecedorId,
        unidade: '',
        lojas_codigos: JSON.stringify(Array.from(it.lojas).sort()),
        ativo: true,
        ordem: it.ordem,
      })
      mapaExistentes.set(normalizarChaveItem(it.item), criado as LimpezaCatalogoItem)
      criados++
    }
  }

  // Contagem arquivo × banco por aba
  const bancoPorCategoria: Record<string, number> = { Limpeza: 0, Descartável: 0 }
  const apos = await pb.collection('limpeza_catalogo_itens').getFullList<LimpezaCatalogoItem>({})
  for (const it of apos) {
    if (it.ativo === false) continue
    if (bancoPorCategoria[it.categoria] !== undefined) bancoPorCategoria[it.categoria]++
  }
  const contagensFinais: ContagemAbaLimpeza[] = contagens.map((c) => ({
    ...c,
    itensNoBanco: bancoPorCategoria[c.categoria] ?? 0,
  }))

  await registrarAcaoLimpeza({
    auditoria,
    acao: 'catalogo_importado_xlsx',
    entidade: 'limpeza_catalogo_itens',
    detalhes: `Importação XLSX: ${criados} criados, ${atualizados} atualizados, ${ignorados} ignorados`,
  })

  return {
    ok: true,
    mensagem: `Importação concluída: ${criados} itens criados, ${atualizados} atualizados (união de lojas), ${fornecedoresCriados} fornecedor(es) cadastrado(s), ${ignorados} linha(s) ignorada(s).`,
    itensCriados: criados,
    itensAtualizados: atualizados,
    itensIgnorados: ignorados,
    fornecedoresCriados,
    contagensPorAba: contagensFinais,
  }
}

/** Exclusão em fila anti-429 de itens do catálogo (uso interno da aba Catálogo). */
export async function excluirItensCatalogoLimpeza(
  ids: string[],
  auditoria: UsuarioAuditoria,
  onProgresso?: (concluidos: number, total: number, falhas: number) => void,
): Promise<{ excluidos: number; falhas: number }> {
  const resultados = await executarFilaExclusoes(
    ids,
    (id) => pb.collection('limpeza_catalogo_itens').delete(id),
    { onProgresso },
  )
  const excluidos = resultados.filter((r) => r.sucesso).length
  const falhas = resultados.length - excluidos
  if (excluidos > 0) {
    await registrarAcaoLimpeza({
      auditoria,
      acao: 'catalogo_itens_excluidos',
      entidade: 'limpeza_catalogo_itens',
      detalhes: `${excluidos} item(ns) excluído(s) do catálogo em lote`,
    })
  }
  return { excluidos, falhas }
}

async function registrarAcaoLimpeza(params: {
  auditoria: UsuarioAuditoria
  acao: string
  entidade?: string
  registro_id?: string
  loja_id?: string
  competencia?: string
  detalhes?: string
}): Promise<void> {
  const { registrarAuditoriaLimpeza } = await import('./limpezaMensalTipos')
  await registrarAuditoriaLimpeza({
    usuario_id: params.auditoria.usuario_id,
    usuario_nome: params.auditoria.usuario_nome,
    acao: params.acao,
    entidade: params.entidade,
    registro_id: params.registro_id,
    loja_id: params.loja_id,
    competencia: params.competencia,
    detalhes: params.detalhes,
  })
}

export type { ContagemAbaLimpeza, ResultadoImportacaoLimpeza }
export { LOJAS_LIMPEZA }
