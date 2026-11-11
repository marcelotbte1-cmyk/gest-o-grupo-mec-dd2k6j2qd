import * as XLSX from 'xlsx'
import { capitalizarTitulo } from '@/lib/capitalizacao'
import { executarFilaExclusoes } from '@/lib/filaExclusao'
import { pb } from '@/lib/pocketbase/client'
import {
  CATEGORIAS_COMPRAS_FIXAS,
  CategoriaComprasFixa,
  ComprasCatalogoItem,
  LOJAS_COMPRAS_PERMITIDAS,
  normalizarCategoriaCompras,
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
  const categoriaFormatada = normalizarCategoriaCompras(dados.categoria)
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

    // Lê a planilha como matriz bidimensional (célula a célula)
    const matriz: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    if (!matriz || matriz.length === 0) continue

    // Identificação das lojas representadas pela aba
    // IMPORTANTE: reconhecer aba conjunta 'L6_L11', 'L6/L11', 'L06_L11', etc.
    const sheetNomeNorm = sheetName
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '_')

    const lojaDaAba: string[] = []

    // Detecção da aba conjunta L6/L11 ou L06/L11
    if (
      sheetNomeNorm.includes('L6_L11') ||
      sheetNomeNorm.includes('L06_L11') ||
      sheetNomeNorm.includes('L6/L11') ||
      sheetNomeNorm.includes('L06/L11') ||
      sheetNomeNorm.includes('L6E11') ||
      sheetNomeNorm.includes('L06E11') ||
      (sheetNomeNorm.includes('L6') && sheetNomeNorm.includes('L11')) ||
      (sheetNomeNorm.includes('L06') && sheetNomeNorm.includes('L11'))
    ) {
      lojaDaAba.push('L06', 'L11')
    } else {
      if (
        sheetNomeNorm.includes('L01') ||
        sheetNomeNorm.includes('LOJA_01') ||
        sheetNomeNorm.includes('LOJA_1') ||
        sheetNomeNorm.startsWith('L1_') ||
        sheetNomeNorm === 'L1' ||
        sheetNomeNorm === 'L01'
      ) {
        lojaDaAba.push('L01')
      }
      if (
        sheetNomeNorm.includes('L06') ||
        sheetNomeNorm.includes('LOJA_06') ||
        sheetNomeNorm.includes('LOJA_6') ||
        sheetNomeNorm.startsWith('L6_') ||
        sheetNomeNorm === 'L6' ||
        sheetNomeNorm === 'L06'
      ) {
        lojaDaAba.push('L06')
      }
      if (
        sheetNomeNorm.includes('L11') ||
        sheetNomeNorm.includes('LOJA_11') ||
        sheetNomeNorm === 'L11'
      ) {
        lojaDaAba.push('L11')
      }
    }

    let categoriaCorrente: CategoriaComprasFixa = 'Mercado em Geral'
    let colItemIdx = -1
    let colCatIdx = -1
    let colUnidadeIdx = -1
    let colL01Idx = -1
    let colL06Idx = -1
    let colL11Idx = -1
    let colLojasIdx = -1

    // Função auxiliar para testar se uma string é indicativa de cabeçalho
    const ehCabecalhoColuna = (k: string) => {
      return (
        k === 'item' ||
        k === 'produto' ||
        k === 'descricao' ||
        k === 'material' ||
        k === 'nome' ||
        k === 'categoria' ||
        k === 'grupo' ||
        k === 'secao' ||
        k === 'unidade' ||
        k === 'un' ||
        k === 'und' ||
        k === 'l01' ||
        k === 'l06' ||
        k === 'l11' ||
        k === 'lojas'
      )
    }

    // Função auxiliar para testar se um texto corresponde a uma categoria oficial
    const ehNomeDeCategoriaConhecida = (texto: string) => {
      const t = texto
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      return (
        t === 'bebidas' ||
        t === 'bebid' ||
        t === 'doces' ||
        t === 'doce' ||
        t === 'descartavel' ||
        t === 'descartaveis' ||
        t === 'descartaveis e embalagens' ||
        t === 'embalagens' ||
        t === 'mercado em geral' ||
        t === 'mercado' ||
        t === 'limpeza' ||
        t === 'mercearia' ||
        t === 'alimentos'
      )
    }

    for (let rIdx = 0; rIdx < matriz.length; rIdx++) {
      const linha = matriz[rIdx]
      if (!Array.isArray(linha)) continue

      // Extrai células preenchidas não-vazias com seus índices
      const celulasPreenchidas: Array<{ col: number; val: string }> = []
      for (let cIdx = 0; cIdx < linha.length; cIdx++) {
        const val = linha[cIdx]
        const str = (typeof val === 'string' ? val : String(val ?? '')).trim()
        if (str.length > 0) {
          celulasPreenchidas.push({ col: cIdx, val: str })
        }
      }

      if (celulasPreenchidas.length === 0) continue

      // 1. Verifica se a linha é um cabeçalho de colunas (ex: "ITEM", "UNIDADE", "L01", "L06", "L11")
      const temPalavrasDeCabecalho = celulasPreenchidas.some((c) => {
        const norm = c.val
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        return ehCabecalhoColuna(norm)
      })

      if (temPalavrasDeCabecalho && celulasPreenchidas.length >= 2) {
        // Redefine mapeamento de colunas baseado nesta linha de cabeçalho
        for (const c of celulasPreenchidas) {
          const k = c.val
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')

          if (
            k === 'item' ||
            k === 'produto' ||
            k === 'descricao' ||
            k === 'material' ||
            k === 'nome' ||
            k.includes('item') ||
            k.includes('descricao')
          ) {
            colItemIdx = c.col
          } else if (
            k === 'categoria' ||
            k === 'grupo' ||
            k === 'secao' ||
            k.includes('categoria')
          ) {
            colCatIdx = c.col
          } else if (k === 'unidade' || k === 'un' || k === 'und' || k === 'medida') {
            colUnidadeIdx = c.col
          } else if (k === 'l01' || k === 'loja 01' || k === 'loja 1') {
            colL01Idx = c.col
          } else if (k === 'l06' || k === 'loja 06' || k === 'loja 6') {
            colL06Idx = c.col
          } else if (k === 'l11' || k === 'loja 11') {
            colL11Idx = c.col
          } else if (k === 'lojas' || k === 'loja' || k === 'lojas_codigos') {
            colLojasIdx = c.col
          }
        }
        continue
      }

      // 2. Linha de CATEGORIA / SEÇÃO:
      // Ocorre quando há apenas 1 célula preenchida na linha inteira,
      // OU quando a primeira célula bate com o nome de uma das categorias fixas/conhecidas.
      // IMPORTANTE: NÃO descartar item em maiúsculas (ex: "NUTELLA 500G" tem tamanho e gramatura, ou colunas de loja ao lado).
      // Se houver apenas 1 célula preenchida:
      if (celulasPreenchidas.length === 1) {
        const textoUnico = celulasPreenchidas[0].val
        // Se bater com categoria conhecida ou parecer título de seção sem dígitos de embalagem/gramatura:
        if (
          ehNomeDeCategoriaConhecida(textoUnico) ||
          (!/\b\d+(\s*)?(g|kg|ml|l|un|pct|cx|cm)\b/i.test(textoUnico) && textoUnico.length < 35)
        ) {
          categoriaCorrente = normalizarCategoriaCompras(textoUnico)
          continue
        }
      }

      // Se houver coluna de categoria explícita na linha
      if (colCatIdx >= 0 && linha[colCatIdx]) {
        const catStr = String(linha[colCatIdx]).trim()
        if (catStr) {
          categoriaCorrente = normalizarCategoriaCompras(catStr)
        }
      }

      // 3. Extração do nome do Item:
      let itemRaw = ''
      if (colItemIdx >= 0 && linha[colItemIdx]) {
        itemRaw = String(linha[colItemIdx]).trim()
      } else {
        // Se não identificou coluna de item explícita, usa a primeira célula com texto significativo
        // que não seja número puro
        const candidata = celulasPreenchidas.find((c) => {
          if (c.col === colCatIdx || c.col === colUnidadeIdx) return false
          // Ignora marcadores de loja tipo 'X', '1', 'Sim'
          const vLower = c.val.toLowerCase()
          if (
            vLower === 'x' ||
            vLower === 's' ||
            vLower === 'sim' ||
            vLower === 'true' ||
            vLower === '1'
          ) {
            return false
          }
          return !/^\d+$/.test(c.val)
        })
        if (candidata) {
          itemRaw = candidata.val
        }
      }

      if (!itemRaw) continue

      // Se por acaso o item for exatamente o nome de uma categoria pura sem mais nada, atualiza a categoria
      if (ehNomeDeCategoriaConhecida(itemRaw) && celulasPreenchidas.length === 1) {
        categoriaCorrente = normalizarCategoriaCompras(itemRaw)
        continue
      }

      // 4. Extração de Unidade:
      let unidadeRaw = 'UN'
      if (colUnidadeIdx >= 0 && linha[colUnidadeIdx]) {
        unidadeRaw = String(linha[colUnidadeIdx]).trim().toUpperCase()
      } else {
        // Tenta achar célula que pareça unidade
        const cUnd = celulasPreenchidas.find((c) => {
          const v = c.val.toUpperCase()
          return [
            'UN',
            'UND',
            'CX',
            'PCT',
            'PACOTE',
            'KG',
            'L',
            'LT',
            'LATA',
            'GARRAFA',
            'ROLO',
            'FARDO',
          ].includes(v)
        })
        if (cUnd) {
          unidadeRaw = cUnd.val.toUpperCase()
        }
      }

      // 5. Extração de Lojas:
      const lojasMarcadas: string[] = [...lojaDaAba]

      const ehMarcado = (val: any) => {
        if (!val && val !== 0) return false
        const s = String(val).trim().toLowerCase()
        return s === 'x' || s === 'sim' || s === 's' || s === '1' || s === 'true'
      }

      if (colL01Idx >= 0 && ehMarcado(linha[colL01Idx])) lojasMarcadas.push('L01')
      if (colL06Idx >= 0 && ehMarcado(linha[colL06Idx])) lojasMarcadas.push('L06')
      if (colL11Idx >= 0 && ehMarcado(linha[colL11Idx])) lojasMarcadas.push('L11')

      if (colLojasIdx >= 0 && linha[colLojasIdx]) {
        const vLojas = String(linha[colLojasIdx])
        if (vLojas.toLowerCase().includes('todas')) {
          lojasMarcadas.push('L01', 'L06', 'L11')
        } else {
          const matches = vLojas.match(/L\d{2}|L\d{1}|\b01\b|\b06\b|\b11\b/gi) || []
          matches.forEach((m) => lojasMarcadas.push(normalizarCodigoLojaCompras(m)))
        }
      }

      // Se a aba for genérica (sem loja identificada) e nenhuma loja foi marcada em coluna, default para todas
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
        categoria: categoriaCorrente,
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
      const catTitulo = normalizarCategoriaCompras(linha.categoria)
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
