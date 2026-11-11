import * as XLSX from 'xlsx'
import {
  CategoriaLimpeza,
  LOJAS_LIMPEZA,
  normalizarChaveItem,
  normalizarCodigoLojaLimpeza,
} from './limpezaMensalTipos'

// ==========================================
// PARSER XLSX — LIMPEZA E DESCARTÁVEL MENSAL
// Layout real da planilha "1 - PEDIDO":
// - Colunas de loja L1..L11 lado a lado, com colunas TOTAL e VALOR/UN a ignorar
// - Linha TOTAL nunca é item
// - Seção inline LIMPEZA / DESCARTÁVEL em célula única = troca de categoria, nunca item
// - Célula vazia na loja = item entra no catálogo sem pedido
// - Célula só com pontos/espaços = ignorar
// - Itens com menos de 2 letras são tratados como lixo e removidos
// ==========================================

const CONECTIVOS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'para', 'com'])

/** Title Case com conectivos em minúsculas (padrão permanente do projeto). */
export function capitalizarItemLimpeza(nome: string): string {
  const limpo = String(nome || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!limpo) return ''
  return limpo
    .split(' ')
    .map((palavra, idx) => {
      const minuscula = palavra.toLowerCase()
      if (idx > 0 && CONECTIVOS.has(minuscula)) {
        return minuscula
      }
      // Mantém numerações/medidas como estão (ex.: "500g", "2L")
      if (/^[\d.,]+[a-zA-Z]*$/.test(palavra)) return palavra
      return palavra.charAt(0).toUpperCase() + minuscula.slice(1)
    })
    .join(' ')
}

/** Linha TOTAL (ou variação) nunca é item de catálogo. */
export function ehLinhaTotal(label: string): boolean {
  const norm = normalizarChaveItem(label)
  return norm === 'total' || norm === 'totais' || norm === 'total geral'
}

/**
 * Detecta seção inline (célula única) LIMPEZA / DESCARTÁVEL — troca de categoria.
 * Aceita termos conhecidos na célula sozinha ou com poucos caracteres colados.
 */
export function detectarSecaoCategoria(texto: string): CategoriaLimpeza | null {
  const norm = normalizarChaveItem(texto)
  if (!norm || norm.length > 30) return null
  if (norm.includes('limpez')) return 'Limpeza'
  if (norm.includes('descart')) return 'Descartável'
  return null
}

/** Célula "só pontos/espaços/travessões" não é quantidade. */
export function ehCelulaLixa(valor: unknown): boolean {
  const t = String(valor ?? '').trim()
  if (!t) return true
  return /^[.\-–—_*xX/\s]+$/.test(t)
}

/** Identifica uma coluna de loja pelo cabeçalho (ex.: "L1", "L06", "Loja 6"). */
export function resolverColunaLoja(cabecalho: string): string | null {
  const norm = normalizarChaveItem(cabecalho)
  if (!norm) return null
  const m = norm.match(/(?:^|\s|)l\s*\.?\s*(\d{1,2})(?:\s|$)/) || norm.match(/^loja\s*(\d{1,2})$/)
  if (!m) return null
  const codigo = normalizarCodigoLojaLimpeza(m[1])
  return codigo && LOJAS_LIMPEZA.includes(codigo) ? codigo : null
}

export interface LinhaImportadaLimpeza {
  item: string
  categoria: CategoriaLimpeza
  loja: string | null
  linha: number
}

export interface ContagemAbaLimpeza {
  aba: string
  categoria: CategoriaLimpeza
  itensNoArquivo: number
  itensNoBanco: number
}

export interface ResultadoImportacaoLimpeza {
  ok: boolean
  mensagem: string
  itensCriados: number
  itensAtualizados: number
  itensIgnorados: number
  fornecedoresCriados: number
  contagensPorAba: ContagemAbaLimpeza[]
}

interface ItemProcessadoLimpeza {
  item: string
  categoria: CategoriaLimpeza
  lojas: Set<string>
  fornecedor: string
  ordem: number
}

/** Lê a planilha e devolve os itens consolidados (dedup por chave normalizada). */
export function processarPlanilhaLimpeza(
  workbook: XLSX.WorkBook,
  nomeAbaFiltro?: string,
): { itens: ItemProcessadoLimpeza[]; contagens: ContagemAbaLimpeza[]; ignorados: number } {
  const mapa = new Map<string, ItemProcessadoLimpeza>()
  const contagens: ContagemAbaLimpeza[] = []
  let ignorados = 0
  let ordem = 1

  const nomesAbas = workbook.SheetNames.filter((n) => !nomeAbaFiltro || n === nomeAbaFiltro)

  for (const nomeAba of nomesAbas) {
    const sheet = workbook.Sheets[nomeAba]
    if (!sheet) continue
    const grade: string[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: false,
      defval: '',
    })
    if (grade.length === 0) continue

    // 1. Cabeçalho: localizar colunas de loja L01..L11
    const colunasLoja = new Map<number, string>()
    let colItem = 0
    let colFornecedor = -1
    for (let r = 0; r < Math.min(10, grade.length); r++) {
      const linha = grade[r]
      for (let c = 0; c < linha.length; c++) {
        const cel = String(linha[c] ?? '')
        const loja = resolverColunaLoja(cel)
        if (loja && !Array.from(colunasLoja.values()).includes(loja)) {
          colunasLoja.set(c, loja)
        }
        if (colFornecedor < 0 && normalizarChaveItem(cel) === 'local') {
          colFornecedor = c
        }
      }
      if (colunasLoja.size > 0) break
    }

    // 2. Corpo: seções inline alternam categoria; linha TOTAL é pulada
    let categoriaAtual: CategoriaLimpeza = 'Limpeza'
    let itensAba = 0

    for (let r = 0; r < grade.length; r++) {
      const linha = grade[r]
      if (!linha || linha.length === 0) continue

      // Seção inline: célula única preenchida com LIMPEZA/DESCARTÁVEL
      const celulasPreenchidas = linha.filter((c) => String(c ?? '').trim() !== '')
      if (celulasPreenchidas.length === 1) {
        const secao = detectarSecaoCategoria(String(celulasPreenchidas[0]))
        if (secao) {
          categoriaAtual = secao
          continue
        }
      }

      const labelBruto = String(linha[colItem] ?? '').trim()
      if (!labelBruto || ehLinhaTotal(labelBruto)) continue

      // Liço: menos de 2 letras é lixo
      const letras = labelBruto.replace(/[^a-zA-ZÀ-ÿ]/g, '')
      if (letras.length < 2) {
        ignorados++
        continue
      }

      const item = capitalizarItemLimpeza(labelBruto)
      const chave = normalizarChaveItem(item)
      if (!chave) continue

      const existente = mapa.get(chave)
      const fornecedorBruto = colFornecedor >= 0 ? String(linha[colFornecedor] ?? '').trim() : ''
      const fornecedor = fornecedorBruto ? capitalizarItemLimpeza(fornecedorBruto) : ''

      if (existente) {
        // Itens existentes são ATUALIZADOS (união de lojas), nunca duplicados
        if (fornecedor && !existente.fornecedor) existente.fornecedor = fornecedor
        for (let c = 0; c < linha.length; c++) {
          const loja = colunasLoja.get(c)
          if (loja && !ehCelulaLixa(linha[c])) existente.lojas.add(loja)
        }
        itensAba++
        continue
      }

      const lojas = new Set<string>()
      for (let c = 0; c < linha.length; c++) {
        const loja = colunasLoja.get(c)
        if (loja && !ehCelulaLixa(linha[c])) lojas.add(loja)
      }

      const registro: ItemProcessadoLimpeza = {
        item,
        categoria: categoriaAtual,
        lojas,
        fornecedor,
        ordem: ordem++,
      }
      mapa.set(chave, registro)
      itensAba++
    }

    contagens.push({
      aba: nomeAba,
      categoria: categoriaAtual,
      itensNoArquivo: itensAba,
      itensNoBanco: 0,
    })
  }

  return { itens: Array.from(mapa.values()), contagens, ignorados }
}
