import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { executarFilaExclusoes } from '@/lib/filaExclusao'
import { pb } from '@/lib/pocketbase/client'
import {
  ComprasCatalogoItem,
  LOJAS_COMPRAS_PERMITIDAS,
  normalizarChaveDedup,
  normalizarCodigoLojaCompras,
  registrarAuditoriaCompras,
} from './comprasTipos'

export async function listarItensCatalogo(filtros?: {
  somenteAtivos?: boolean
  lojaCodigo?: string
  categoria?: string
}): Promise<ComprasCatalogoItem[]> {
  try {
    const parts: string[] = []
    if (filtros?.somenteAtivos) {
      parts.push('ativo = true')
    }
    if (filtros?.categoria && filtros.categoria !== 'todas') {
      parts.push(`categoria = '${filtros.categoria.replace(/'/g, "\\'")}'`)
    }

    const filter = parts.length > 0 ? parts.join(' && ') : ''

    const itens = await pb.collection('compras_catalogo_itens').getFullList<ComprasCatalogoItem>({
      filter,
      sort: 'ordem,categoria,item',
    })

    if (filtros?.lojaCodigo) {
      const sigla = normalizarCodigoLojaCompras(filtros.lojaCodigo)
      return itens.filter((it) => {
        const cods = Array.isArray(it.lojas_codigos)
          ? it.lojas_codigos.map(normalizarCodigoLojaCompras)
          : []
        return cods.length === 0 || cods.includes(sigla)
      })
    }

    return itens
  } catch (err) {
    console.error('Erro ao listar itens do catálogo de compras:', err)
    return []
  }
}

export async function salvarItemCatalogo(dados: {
  id?: string
  item: string
  categoria: string
  lojas_codigos?: string[]
  unidade?: string
  ativo?: boolean
  ordem?: number
}): Promise<ComprasCatalogoItem> {
  const itemFormatado = capitalizarTitulo((dados.item || '').trim())
  const categoriaFormatada = capitalizarTitulo((dados.categoria || '').trim() || 'Geral')
  const unidadeFormatada = (dados.unidade || 'UN').trim().toUpperCase()

  const lojasCodigos =
    Array.isArray(dados.lojas_codigos) && dados.lojas_codigos.length > 0
      ? Array.from(new Set(dados.lojas_codigos.map(normalizarCodigoLojaCompras).filter(Boolean)))
      : ['L01', 'L06', 'L11']

  const payload = {
    item: itemFormatado,
    categoria: categoriaFormatada,
    lojas_codigos: lojasCodigos,
    unidade: unidadeFormatada,
    ativo: dados.ativo !== undefined ? dados.ativo : true,
    ordem: Number.isFinite(dados.ordem) ? Number(dados.ordem) : 0,
  }

  if (dados.id) {
    const res = await pb
      .collection('compras_catalogo_itens')
      .update<ComprasCatalogoItem>(dados.id, payload)
    await registrarAuditoriaCompras({
      acao: 'edicao_catalogo',
      entidade: 'compras_catalogo_itens',
      registroId: res.id,
      detalhes: `Item "${itemFormatado}" editado na categoria "${categoriaFormatada}"`,
    })
    return res
  }

  const res = await pb.collection('compras_catalogo_itens').create<ComprasCatalogoItem>(payload)
  await registrarAuditoriaCompras({
    acao: 'criacao_catalogo',
    entidade: 'compras_catalogo_itens',
    registroId: res.id,
    detalhes: `Item "${itemFormatado}" criado na categoria "${categoriaFormatada}"`,
  })
  return res
}

export async function alternarAtivoItemCatalogo(
  id: string,
  novoAtivo: boolean,
): Promise<ComprasCatalogoItem> {
  const res = await pb.collection('compras_catalogo_itens').update<ComprasCatalogoItem>(id, {
    ativo: novoAtivo,
  })
  await registrarAuditoriaCompras({
    acao: novoAtivo ? 'ativar_catalogo' : 'desativar_catalogo',
    entidade: 'compras_catalogo_itens',
    registroId: id,
    detalhes: `Item marcado como ${novoAtivo ? 'Ativo' : 'Desativado'}`,
  })
  return res
}

export async function excluirItemCatalogo(id: string): Promise<boolean> {
  const item = await pb
    .collection('compras_catalogo_itens')
    .getOne<ComprasCatalogoItem>(id)
    .catch(() => null)
  await pb.collection('compras_catalogo_itens').delete(id)
  await registrarAuditoriaCompras({
    acao: 'exclusao_catalogo',
    entidade: 'compras_catalogo_itens',
    registroId: id,
    detalhes: `Item "${item?.item || id}" excluído do catálogo`,
  })
  return true
}

export async function excluirItensCatalogoEmLote(
  ids: string[],
  onProgresso?: (progresso: { processados: number; total: number }) => void,
): Promise<{ sucessos: number; falhas: number }> {
  const resultados = await executarFilaExclusoes(
    ids,
    async (id) => {
      await pb.collection('compras_catalogo_itens').delete(id)
    },
    {
      delayMs: 80,
      onProgresso: (concluidos, total) => {
        onProgresso?.({ processados: concluidos, total })
      },
    },
  )
  const sucessos = resultados.filter((r) => r.sucesso).length
  const falhas = resultados.filter((r) => !r.sucesso).length
  return { sucessos, falhas }
}

// ==========================================
// IMPORTAÇÃO XLSX DO CATÁLOGO DE ITENS
// ==========================================

export interface LinhaPlanilhaItemImport {
  categoria: string
  item: string
  unidade: string
  lojas_codigos: string[]
  ordem?: number
}

export interface ResultadoImportacaoCatalogo {
  totalLidas: number
  inseridos: number
  atualizados: number
  ignoradasVazias: number
  erros: string[]
}

export function processarPlanilhaCatalogoXlsx(buffer: ArrayBuffer): LinhaPlanilhaItemImport[] {
  const wb = XLSX.read(buffer, { type: 'array' })
  const linhas: LinhaPlanilhaItemImport[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws) continue

    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' })
    if (!rows || rows.length === 0) continue

    const sheetNomeNorm = sheetName.toUpperCase()
    const lojaDaAba: string[] = []
    if (
      sheetNomeNorm.includes('L01') ||
      sheetNomeNorm.includes('LOJA 01') ||
      sheetNomeNorm.includes('LOJA 1')
    ) {
      lojaDaAba.push('L01')
    }
    if (
      sheetNomeNorm.includes('L06') ||
      sheetNomeNorm.includes('LOJA 06') ||
      sheetNomeNorm.includes('LOJA 6')
    ) {
      lojaDaAba.push('L06')
    }
    if (sheetNomeNorm.includes('L11') || sheetNomeNorm.includes('LOJA 11')) {
      lojaDaAba.push('L11')
    }

    let categoriaCorrente = 'Geral'

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx]
      const entries = Object.entries(row)

      let itemRaw = ''
      let catRaw = ''
      let unidadeRaw = 'UN'
      const lojasMarcadas: string[] = [...lojaDaAba]

      for (const [colKey, rawVal] of entries) {
        const k = colKey
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        const v = typeof rawVal === 'string' ? rawVal.trim() : String(rawVal || '').trim()

        if (!v) continue

        if (
          k === 'item' ||
          k === 'produto' ||
          k === 'descricao' ||
          k === 'nome' ||
          k === 'material' ||
          k.includes('item') ||
          k.includes('descricao')
        ) {
          itemRaw = v
        } else if (k === 'categoria' || k === 'grupo' || k === 'secao' || k.includes('categoria')) {
          catRaw = v
        } else if (k === 'unidade' || k === 'un' || k === 'und' || k === 'medida') {
          unidadeRaw = v.toUpperCase()
        } else if (k === 'lojas' || k === 'loja' || k === 'lojas_codigos') {
          if (v.toLowerCase().includes('todas')) {
            lojasMarcadas.push('L01', 'L06', 'L11')
          } else {
            const matches = v.match(/L\d{2}|L\d{1}|\b01\b|\b06\b|\b11\b/gi) || []
            matches.forEach((m) => lojasMarcadas.push(normalizarCodigoLojaCompras(m)))
          }
        } else if (k === 'l01' || k === 'loja 01' || k === 'loja 1') {
          if (
            v === '1' ||
            v.toLowerCase() === 'x' ||
            v.toLowerCase() === 'sim' ||
            v.toLowerCase() === 's' ||
            v.toLowerCase() === 'true'
          ) {
            lojasMarcadas.push('L01')
          }
        } else if (k === 'l06' || k === 'loja 06' || k === 'loja 6') {
          if (
            v === '1' ||
            v.toLowerCase() === 'x' ||
            v.toLowerCase() === 'sim' ||
            v.toLowerCase() === 's' ||
            v.toLowerCase() === 'true'
          ) {
            lojasMarcadas.push('L06')
          }
        } else if (k === 'l11' || k === 'loja 11') {
          if (
            v === '1' ||
            v.toLowerCase() === 'x' ||
            v.toLowerCase() === 'sim' ||
            v.toLowerCase() === 's' ||
            v.toLowerCase() === 'true'
          ) {
            lojasMarcadas.push('L11')
          }
        }
      }

      if (!itemRaw) {
        const firstVal = Object.values(row).find(
          (v) => typeof v === 'string' && (v as string).trim().length > 0,
        )
        if (firstVal) {
          const fStr = String(firstVal).trim()
          if (fStr.toUpperCase() === fStr && fStr.length < 30) {
            categoriaCorrente = capitalizarTitulo(fStr)
            continue
          }
          itemRaw = fStr
        }
      }

      if (!itemRaw) continue

      if (catRaw) {
        categoriaCorrente = capitalizarTitulo(catRaw)
      }

      const lojasFinais =
        lojasMarcadas.length > 0
          ? Array.from(
              new Set(
                lojasMarcadas
                  .map(normalizarCodigoLojaCompras)
                  .filter((c) => LOJAS_COMPRAS_PERMITIDAS.includes(c as any)),
              ),
            )
          : ['L01', 'L06', 'L11']

      linhas.push({
        item: capitalizarTitulo(itemRaw),
        categoria: capitalizarTitulo(categoriaCorrente || 'Geral'),
        unidade: unidadeRaw || 'UN',
        lojas_codigos: lojasFinais.length > 0 ? lojasFinais : ['L01', 'L06', 'L11'],
        ordem: rIdx,
      })
    }
  }

  return linhas
}

export async function importarCatalogoXlsx(
  linhas: LinhaPlanilhaItemImport[],
): Promise<ResultadoImportacaoCatalogo> {
  const resultado: ResultadoImportacaoCatalogo = {
    totalLidas: linhas.length,
    inseridos: 0,
    atualizados: 0,
    ignoradasVazias: 0,
    erros: [],
  }

  if (linhas.length === 0) {
    return resultado
  }

  try {
    const existentes = await pb
      .collection('compras_catalogo_itens')
      .getFullList<ComprasCatalogoItem>()
    const mapaExistentes = new Map<string, ComprasCatalogoItem>()

    for (const ex of existentes) {
      const chave = normalizarChaveDedup(ex.item)
      mapaExistentes.set(chave, ex)
    }

    for (const linha of linhas) {
      const chave = normalizarChaveDedup(linha.item)
      if (!chave) {
        resultado.ignoradasVazias++
        continue
      }

      const itemTitulo = capitalizarTitulo(linha.item)
      const catTitulo = capitalizarTitulo(linha.categoria || 'Geral')
      const lojasNorm = Array.from(new Set(linha.lojas_codigos.map(normalizarCodigoLojaCompras)))

      const existente = mapaExistentes.get(chave)

      if (existente) {
        const lojasAtuais = Array.isArray(existente.lojas_codigos)
          ? existente.lojas_codigos.map(normalizarCodigoLojaCompras)
          : []
        const novasLojas = Array.from(new Set([...lojasAtuais, ...lojasNorm]))

        try {
          await pb.collection('compras_catalogo_itens').update(existente.id, {
            categoria: catTitulo,
            lojas_codigos: novasLojas,
            unidade: linha.unidade || existente.unidade || 'UN',
            ativo: true,
          })
          resultado.atualizados++
        } catch (errUpd: any) {
          resultado.erros.push(
            `Falha ao atualizar "${itemTitulo}": ${errUpd?.message || String(errUpd)}`,
          )
        }
      } else {
        try {
          const novo = await pb.collection('compras_catalogo_itens').create<ComprasCatalogoItem>({
            item: itemTitulo,
            categoria: catTitulo,
            lojas_codigos: lojasNorm,
            unidade: linha.unidade || 'UN',
            ativo: true,
            ordem: linha.ordem || 0,
          })
          mapaExistentes.set(chave, novo)
          resultado.inseridos++
        } catch (errIns: any) {
          resultado.erros.push(
            `Falha ao inserir "${itemTitulo}": ${errIns?.message || String(errIns)}`,
          )
        }
      }
    }

    await registrarAuditoriaCompras({
      acao: 'importacao_catalogo_xlsx',
      detalhes: `Importação de planilha XLSX finalizada: ${resultado.inseridos} criados, ${resultado.atualizados} atualizados, ${resultado.erros.length} erros`,
    })
  } catch (err: any) {
    resultado.erros.push(`Erro geral na importação: ${err?.message || String(err)}`)
  }

  return resultado
}
