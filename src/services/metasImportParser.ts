import * as XLSX from 'xlsx'
import type { CodigoModeloOperacao, Loja, MetaMensal, MetaModeloOperacao } from '@/types'

export interface LinhaMetaImportada {
  idTemp: string
  lojaId?: string
  lojaCodigo?: string
  lojaNome?: string
  abaOrigem: string
  ano: number
  mes: number
  competencia: string // 'YYYY-MM'
  mesNome: string

  // Metas
  meta_1?: number
  meta_2?: number
  meta_3?: number
  meta_mec?: number
  meta_cacau?: number
  meta_tickets?: number
  meta_tm?: number
  meta_volume?: number
  meta_pm?: number
  meta_pa?: number

  // Realizados
  realizado_faturamento?: number
  realizado_tickets?: number
  realizado_tm?: number
  realizado_desconto_valor?: number
  realizado_desconto_percentual?: number
  realizado_volume?: number
  realizado_pm?: number
  realizado_pa?: number

  // Status de validação da linha
  statusValido: boolean
  erros: string[]
  avisos: string[]
  valoresOriginais: Record<string, any>
}

export interface BlocoAnualPlanilhaMeta {
  anoDetectado?: number
  headerRowIndex: number
  colunas: string[]
  linhasBrutas: Record<string, any>[]
}

export interface AbaPlanilhaMeta {
  nome: string
  colunas: string[]
  linhasBrutas: Record<string, any>[]
  lojaDetectada?: Loja
  headerRowIndex: number
  blocos?: BlocoAnualPlanilhaMeta[]
}

export interface ConsolidadoPorLoja {
  loja: Loja
  abaNome: string
  linhas: LinhaMetaImportada[]
  linhasValidasCount: number
  linhasComErroCount: number
  competencias: string[] // ex: ['2023-01', '2023-02'...]
  anosDetectados: number[]
  totalFaturamentoRealizado: number
  totalMeta1: number
  modeloOperacao: CodigoModeloOperacao | string
  outliersDetectados?: { competencia: string; motivo: string; valor: number }[]
}

export interface ResultadoParsePlanilhaMetas {
  abas: AbaPlanilhaMeta[]
  linhasMapeadas: LinhaMetaImportada[]
  colunasDetectadas: string[]
  linhasValidasCount: number
  linhasComErroCount: number
  consolidadoLojas: ConsolidadoPorLoja[]
  abasSemLoja: string[]
}

const MESES_NOMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const MESES_ABREV: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  fev: 2,
  fevereiro: 2,
  mar: 3,
  marco: 3,
  março: 3,
  abr: 4,
  abril: 4,
  mai: 5,
  maio: 5,
  jun: 6,
  junho: 6,
  jul: 7,
  julho: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  setembro: 9,
  out: 10,
  outubro: 10,
  nov: 11,
  novembro: 11,
  dez: 12,
  dezembro: 12,
}

/**
 * Converte valor numérico em moeda/número pt-BR para number
 * Trata R$, %, pontos de milhar, vírgulas, parênteses negativos (123)
 */
/**
 * Arredonda números para eliminar artefatos de ponto flutuante do JS / IEEE 754
 * Ex.: 184999.99997 -> 185000, 194249.9999685 -> 194250, 200000.00002 -> 200000
 */
export function arredondarPrecisao(valor: number, casasDecimais: number = 2): number {
  if (!valor || isNaN(valor)) return 0

  // Se a diferença para o inteiro mais próximo for ínfima (< 0.0005), ajusta para o inteiro
  const maisProximo = Math.round(valor)
  if (Math.abs(valor - maisProximo) < 0.0005) {
    return maisProximo
  }

  // Arredondamento padrão para N casas decimais
  const fator = Math.pow(10, casasDecimais)
  return Math.round((valor + Number.EPSILON) * fator) / fator
}

/**
 * Converte valor numérico em moeda/número pt-BR para number
 * Trata R$, %, pontos de milhar, vírgulas, parênteses negativos (123)
 * e aplica arredondamento de precisão para evitar ruídos de ponto flutuante
 */
export function parseNumeroBR(val: any): number {
  if (val === null || val === undefined || val === '') return 0
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : arredondarPrecisao(val, 4)
  }

  const s = String(val).trim()
  if (!s || s === '-' || s === '—' || s === 'N/A' || s === 'n/a') return 0

  // Tratamento de formato negativo entre parênteses: (1.234,50) -> -1234.50
  const isParenthesesNegative = /^\((.*)\)$/.test(s)
  let clean = isParenthesesNegative ? s.replace(/^\((.*)\)$/, '$1').trim() : s

  // Se já for formato puro '1234.56' ou '-1234.56'
  if (/^-?\d+(\.\d+)?$/.test(clean)) {
    const n = parseFloat(clean)
    const valFinal = isParenthesesNegative ? -Math.abs(n) : n
    return arredondarPrecisao(valFinal, 4)
  }

  // Remove R$, espaços, símbolos de porcentagem
  let limpo = clean.replace(/[R$\s%]/g, '')

  // Troca ponto separador de milhar por nada, e vírgula por ponto
  if (limpo.includes(',') && limpo.includes('.')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.')
  } else if (limpo.includes(',')) {
    limpo = limpo.replace(',', '.')
  }

  const num = parseFloat(limpo)
  if (isNaN(num)) return 0
  const res = isParenthesesNegative ? -Math.abs(num) : num
  return arredondarPrecisao(res, 4)
}

/**
 * Converte texto ou valor serial para objeto { ano, mes }
 */
export function extrairAnoDeTextoOuCelula(val: any): number | null {
  if (val === null || val === undefined || val === '') return null
  if (typeof val === 'number') {
    if (val >= 2020 && val <= 2035 && Number.isInteger(val)) return val
    if (val >= 20 && val <= 35 && Number.isInteger(val)) return 2000 + val
    return null
  }
  const s = String(val).trim()
  if (!s) return null

  // 1. Número de 4 dígitos isolado ou com delimitadores: "2022", "Ano 2023", "2024 - Metas", "Exercício 2025"
  const m4 = s.match(/(?:^|[^\d])(202[0-9]|203[0-5])(?:[^\d]|$)/)
  if (m4) {
    const a = parseInt(m4[1], 10)
    if (a >= 2020 && a <= 2035) return a
  }

  // 2. Formato tipo "2023 Jan", "2024/Dez", "2025-Mar"
  const mAnoMes = s.match(/^(202[0-9]|203[0-5])[\s/._-]+[a-zçãé]+/i)
  if (mAnoMes) {
    const a = parseInt(mAnoMes[1], 10)
    if (a >= 2020 && a <= 2035) return a
  }

  return null
}

export function parseMesAno(
  val: any,
  anoPadrao?: number | null,
): { ano: number; mes: number } | null {
  if (val === null || val === undefined || val === '') return null

  // Se for objeto Date JS
  if (val instanceof Date && !isNaN(val.getTime())) {
    return { ano: val.getUTCFullYear(), mes: val.getUTCMonth() + 1 }
  }

  // Se for número serial de data do Excel
  if (typeof val === 'number') {
    // Número inteiro 1 a 12
    if (val >= 1 && val <= 12 && Number.isInteger(val)) {
      return { ano: anoPadrao, mes: val }
    }
    // Serial date
    const dataJs = new Date(Math.round((val - 25569) * 86400 * 1000))
    if (!isNaN(dataJs.getTime()) && dataJs.getUTCFullYear() >= 2000) {
      return { ano: dataJs.getUTCFullYear(), mes: dataJs.getUTCMonth() + 1 }
    }
  }

  const s = String(val).trim().toLowerCase()
  if (
    !s ||
    s === 'total' ||
    s === 'total geral' ||
    s === 'soma' ||
    s === 'média' ||
    s === 'media'
  ) {
    return null
  }

  // Formato ISO YYYY-MM ou YYYY-MM-DD
  const matchIso = s.match(/^(\d{4})[-/](\d{1,2})/)
  if (matchIso) {
    const a = parseInt(matchIso[1], 10)
    const m = parseInt(matchIso[2], 10)
    if (a >= 2000 && a <= 2100 && m >= 1 && m <= 12) {
      return { ano: a, mes: m }
    }
  }

  // Formato MM/YYYY ou MM-YYYY
  const matchMmYyyy = s.match(/^(\d{1,2})[-/](\d{4})/)
  if (matchMmYyyy) {
    const m = parseInt(matchMmYyyy[1], 10)
    const a = parseInt(matchMmYyyy[2], 10)
    if (a >= 2000 && a <= 2100 && m >= 1 && m <= 12) {
      return { ano: a, mes: m }
    }
  }

  // Formato MM/YY ou MM-YY (ex: 01/24)
  const matchMmYy = s.match(/^(\d{1,2})[-/](\d{2})$/)
  if (matchMmYy) {
    const m = parseInt(matchMmYy[1], 10)
    const yy = parseInt(matchMmYy[2], 10)
    if (m >= 1 && m <= 12) {
      return { ano: 2000 + yy, mes: m }
    }
  }

  // Formato texto "Jan/2024", "Janeiro 2024", "Jan/24", "Jan-24", "Jan/23", "2024/Jan" ou "2024-Jan"
  // Caso 1: Mês antes e Ano depois (ex: Jan/2024, Janeiro 2023, Fev/25)
  const matchTextoAno = s.match(/^([a-zçãé]+)[\s/._-]*(\d{2,4})?/)
  if (matchTextoAno) {
    const nomeMes = matchTextoAno[1]
    const anoStr = matchTextoAno[2]
    const mesNum = MESES_ABREV[nomeMes]
    if (mesNum) {
      let ano = anoPadrao
      if (anoStr) {
        if (anoStr.length === 2) {
          ano = 2000 + parseInt(anoStr, 10)
        } else if (anoStr.length === 4) {
          ano = parseInt(anoStr, 10)
        }
      }
      return { ano, mes: mesNum }
    }
  }

  // Caso 2: Ano antes e Mês depois (ex: "2023 Jan", "2024/Fev", "2025-Mar")
  const matchAnoTexto = s.match(/^(\d{2,4})[\s/._-]+([a-zçãé]+)/)
  if (matchAnoTexto) {
    const anoStr = matchAnoTexto[1]
    const nomeMes = matchAnoTexto[2]
    const mesNum = MESES_ABREV[nomeMes]
    if (mesNum) {
      let ano = anoPadrao
      if (anoStr.length === 2) {
        ano = 2000 + parseInt(anoStr, 10)
      } else if (anoStr.length === 4) {
        ano = parseInt(anoStr, 10)
      }
      return { ano, mes: mesNum }
    }
  }

  // Apenas número 1 a 12
  const num = parseInt(s, 10)
  if (!isNaN(num) && num >= 1 && num <= 12 && /^\d{1,2}$/.test(s)) {
    if (anoPadrao) {
      return { ano: anoPadrao, mes: num }
    }
    return { ano: 0, mes: num }
  }

  return null
}

/**
 * Reconcilia o nome de uma aba do Excel com a lista de Lojas do sistema
 * Suporta L1..L12, L01..L12, Loja 1, Loja 01, nomes de shopping ou marcas
 */
export function reconciliarAbaComLoja(nomeAba: string, lojas: Loja[]): Loja | undefined {
  if (!nomeAba || !lojas || lojas.length === 0) return undefined

  const norm = nomeAba
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

  // 1. Abas a ignorar com certeza (resumos, consolidados, parametros)
  if (
    norm.includes('resumo') ||
    norm.includes('consolid') ||
    norm.includes('param') ||
    norm.includes('total') ||
    norm.includes('grafic') ||
    norm.includes('dashboard') ||
    norm.includes('indice') ||
    norm.includes('instruco')
  ) {
    return undefined
  }

  // 2. Extrair código direto tipo L1, L01, L10, L12 ou Loja 1, Loja 01
  const matchCodigoAba = norm.match(/^(?:l|loja)\s*0*([1-9]|1[0-2])(?:\b|_|-|\s|$)/i)
  if (matchCodigoAba) {
    const numLoja = parseInt(matchCodigoAba[1], 10)
    const porNum = lojas.find((l) => {
      const dig = (l.codigo || '').replace(/\D/g, '')
      return dig && parseInt(dig, 10) === numLoja
    })
    if (porNum) return porNum
  }

  // 3. Match por número contido em qualquer parte da aba se começar com L ou LOJA
  const matchEmQualquerParte = norm.match(/\b(?:l|loja)\s*0*([1-9]|1[0-2])\b/i)
  if (matchEmQualquerParte) {
    const numLoja = parseInt(matchEmQualquerParte[1], 10)
    const porNum = lojas.find((l) => {
      const dig = (l.codigo || '').replace(/\D/g, '')
      return dig && parseInt(dig, 10) === numLoja
    })
    if (porNum) return porNum
  }

  // 4. Match por código da loja exato (ex: "Loja 01", "RET")
  const porCodigoExato = lojas.find((l) => {
    const c = (l.codigo || '').toLowerCase().trim()
    return c === norm
  })
  if (porCodigoExato) return porCodigoExato

  // 5. Match por nome da loja contido na aba ou vice-versa
  const porNome = lojas.find((l) => {
    const n = (l.nome || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    return n && (norm.includes(n) || n.includes(norm))
  })
  if (porNome) return porNome

  return undefined
}

/**
 * Lê o arquivo ArrayBuffer usando SheetJS com detecção inteligente de cabeçalho
 * Suporta planilhas onde o cabeçalho não está na linha 0 (ex.: título na linha 1 ou 2)
 */
/**
 * Detecta se uma linha da matriz é um cabeçalho de colunas (mês, metas, realizado, tickets, etc.)
 */
function ehLinhaCabecalho(row: any[]): boolean {
  if (!Array.isArray(row)) return false
  const rowStr = row.map((cell) =>
    String(cell || '')
      .trim()
      .toLowerCase(),
  )
  const temMes = rowStr.some((c) =>
    /^(mês|mes|competencia|competência|periodo|período|data|mes\/ano)/i.test(c),
  )
  const temMetaOuFat = rowStr.some(
    (c) =>
      /meta/i.test(c) ||
      /realizado/i.test(c) ||
      /faturamento/i.test(c) ||
      /fat/i.test(c) ||
      /ticket/i.test(c) ||
      /volume/i.test(c) ||
      /pin\b/i.test(c),
  )
  return temMes || (temMetaOuFat && rowStr.filter((c) => c.length > 0).length >= 3)
}

/**
 * Normaliza os nomes de colunas mesclando a linha de subcabeçalho com linha pai ou tratando nomes duplicados
 */
function comporNomesColunas(linhaSuperior: any[] | null, linhaCabecalho: any[]): string[] {
  const colunas: string[] = []
  const contagemNomes: Record<string, number> = {}

  for (let c = 0; c < linhaCabecalho.length; c++) {
    const celulaCab = String(linhaCabecalho[c] || '').trim()
    const celulaSup =
      linhaSuperior && linhaSuperior[c] !== undefined ? String(linhaSuperior[c] || '').trim() : ''

    let nome = celulaCab
    // Se a célula superior tem informação relevante que não é o ano (ex: "Realizado", "Meta", "Volume") e a inferior é genérica
    if (celulaSup && celulaSup !== celulaCab && !/^\d{4}$/.test(celulaSup)) {
      if (!celulaCab) {
        nome = celulaSup
      } else if (
        !celulaCab.toLowerCase().includes(celulaSup.toLowerCase()) &&
        !celulaSup.toLowerCase().includes(celulaCab.toLowerCase())
      ) {
        nome = `${celulaSup} ${celulaCab}`
      }
    }

    if (!nome) {
      nome = `__COLUNA_${c}__`
    }

    // Desambiguação de nomes de coluna duplicados (ex: dois "Volume", dois "R$")
    if (contagemNomes[nome] !== undefined) {
      contagemNomes[nome]++
      nome = `${nome}_${contagemNomes[nome]}`
    } else {
      contagemNomes[nome] = 0
    }

    colunas.push(nome)
  }

  return colunas
}

/**
 * Lê o arquivo ArrayBuffer usando SheetJS com detecção inteligente de cabeçalhos
 * e suporte nativo a BLOCOS ANUAIS EMPILHADOS VERTICALMENTE (2022 a 2026) e células mescladas
 */
export function lerWorkbookMetas(buffer: ArrayBuffer, lojas: Loja[] = []): AbaPlanilhaMeta[] {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const abas: AbaPlanilhaMeta[] = []

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws || !ws['!ref']) continue

    // Converte a folha como matriz bidimensional 2D (linhas x colunas)
    const matriz = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' })
    if (!matriz || matriz.length === 0) continue

    // 1. Identificar todas as linhas candidatas a cabeçalho ou separador de bloco
    const indicesCabecalho: number[] = []
    for (let i = 0; i < matriz.length; i++) {
      const row = matriz[i]
      if (ehLinhaCabecalho(row)) {
        indicesCabecalho.push(i)
      }
    }

    // Se nenhuma linha atendeu ao critério estrito, procura a primeira linha não vazia
    if (indicesCabecalho.length === 0) {
      for (let i = 0; i < matriz.length; i++) {
        const row = matriz[i]
        if (Array.isArray(row) && row.some((c) => String(c).trim() !== '')) {
          indicesCabecalho.push(i)
          break
        }
      }
    }

    if (indicesCabecalho.length === 0) continue

    const blocos: BlocoAnualPlanilhaMeta[] = []
    const todasLinhasBrutasDaAba: Record<string, any>[] = []
    let colunasGerais: string[] = []

    // 2. Processar cada bloco identificado na folha
    for (let b = 0; b < indicesCabecalho.length; b++) {
      const cabIdx = indicesCabecalho[b]
      const proximoCabIdx =
        b + 1 < indicesCabecalho.length ? indicesCabecalho[b + 1] : matriz.length

      // Linha imediatamente acima do cabeçalho pode ser título de seção, ano mesclado ou categoria
      const linhaSuperior = cabIdx > 0 ? matriz[cabIdx - 1] : null
      const linhaCabecalho = matriz[cabIdx]

      // Detectar ano do bloco:
      // A) Linha imediatamente acima do cabeçalho (ex: célula mesclada "2022", "Metas 2023", etc.)
      let anoBloco: number | null = null
      if (linhaSuperior && Array.isArray(linhaSuperior)) {
        for (const cell of linhaSuperior) {
          const a = extrairAnoDeTextoOuCelula(cell)
          if (a) {
            anoBloco = a
            break
          }
        }
      }

      // B) Células na própria linha do cabeçalho ou até 2 linhas acima
      if (!anoBloco && cabIdx >= 2) {
        const linhaSup2 = matriz[cabIdx - 2]
        if (Array.isArray(linhaSup2)) {
          for (const cell of linhaSup2) {
            const a = extrairAnoDeTextoOuCelula(cell)
            if (a) {
              anoBloco = a
              break
            }
          }
        }
      }

      // C) Verificar na própria linha de cabeçalho (ex: cabeçalho com coluna "2024" ou "Meta 2024")
      if (!anoBloco && Array.isArray(linhaCabecalho)) {
        for (const cell of linhaCabecalho) {
          const a = extrairAnoDeTextoOuCelula(cell)
          if (a) {
            anoBloco = a
            break
          }
        }
      }

      // D) Se ainda não detectou, escanear as primeiras 5 linhas de dados deste bloco
      if (!anoBloco) {
        for (let r = cabIdx + 1; r < Math.min(cabIdx + 6, proximoCabIdx); r++) {
          const rowData = matriz[r]
          if (!Array.isArray(rowData)) continue
          for (const cell of rowData) {
            const a = extrairAnoDeTextoOuCelula(cell)
            if (a) {
              anoBloco = a
              break
            }
          }
          if (anoBloco) break
        }
      }

      const colunasBloco = comporNomesColunas(linhaSuperior, linhaCabecalho)
      if (colunasGerais.length === 0) {
        colunasGerais = colunasBloco.filter((c) => !c.startsWith('__COLUNA_'))
      } else {
        colunasGerais = Array.from(
          new Set([...colunasGerais, ...colunasBloco.filter((c) => !c.startsWith('__COLUNA_'))]),
        )
      }

      const linhasBloco: Record<string, any>[] = []

      // Converter as linhas deste bloco
      for (let r = cabIdx + 1; r < proximoCabIdx; r++) {
        const row = matriz[r]
        if (!Array.isArray(row)) continue

        const temConteudo = row.some((c) => c !== '' && c !== null && c !== undefined)
        if (!temConteudo) continue

        // Se a linha tem indício de ser um separador de ano sem linha de cabeçalho nova
        // Ex: uma linha com "2023" sozinho na primeira coluna antes dos próximos meses
        const anoIsolado = extrairAnoDeTextoOuCelula(row[0])
        const temApenasAno =
          anoIsolado && row.filter((c) => c !== '' && c !== null && c !== undefined).length <= 2
        if (temApenasAno) {
          anoBloco = anoIsolado
          continue
        }

        const obj: Record<string, any> = {}
        colunasBloco.forEach((colName, colIdx) => {
          if (!colName.startsWith('__COLUNA_')) {
            obj[colName] = row[colIdx] !== undefined ? row[colIdx] : ''
          }
        })

        // Guardar o ano detectado do bloco na linha para uso prioritário pelo processador
        if (anoBloco) {
          obj.__ANO_BLOCO__ = anoBloco
        }

        linhasBloco.push(obj)
        todasLinhasBrutasDaAba.push(obj)
      }

      blocos.push({
        anoDetectado: anoBloco || undefined,
        headerRowIndex: cabIdx,
        colunas: colunasBloco.filter((c) => !c.startsWith('__COLUNA_')),
        linhasBrutas: linhasBloco,
      })
    }

    if (todasLinhasBrutasDaAba.length === 0) continue

    const lojaDetectada = reconciliarAbaComLoja(sheetName, lojas)

    abas.push({
      nome: sheetName,
      colunas: colunasGerais,
      linhasBrutas: todasLinhasBrutasDaAba,
      lojaDetectada,
      headerRowIndex: indicesCabecalho[0],
      blocos,
    })
  }

  return abas
}

/**
 * Mapeamento sugerido inteligente de colunas da planilha para campos de MetaMensal
 * IMPORTANTE: Nunca mapeia colunas de "%" vs ano anterior ou variações para campos de valor absoluto!
 */
export function autoMapearColunas(
  colunas: string[],
  modeloCodigo: CodigoModeloOperacao | string,
): Record<string, string> {
  const mapeamento: Record<string, string> = {}

  for (const col of colunas) {
    const c = col.trim().toLowerCase()

    // Regra de segurança: Se for coluna de variação/crescimento vs ano anterior ou atingimento %, NÃO mapear para metas ou realizados
    const ehPercentualVariacao =
      c.includes('%') &&
      (c.includes('ano') ||
        c.includes('ant') ||
        c.includes('cresc') ||
        c.includes('ating') ||
        c.includes('var') ||
        c.includes('evol'))

    if (ehPercentualVariacao) {
      continue
    }

    // 1. Competência / Mês / Ano
    if (/^(mês|mes|competencia|competência|periodo|período|data|mes\/ano)/i.test(c)) {
      if (!mapeamento.competencia) mapeamento.competencia = col
    } else if (/^(ano)/i.test(c) && !c.includes('anterior')) {
      if (!mapeamento.ano) mapeamento.ano = col
    }
    // 2. Metas (M1, M2, M3, MEC, Cacau)
    // ATENÇÃO: Diferenciar rigidamente Meta 3 de Realizado! Meta 3 NÃO pode ser mapeada para realizado
    // Na Under Down e Havaianas os cabeçalhos podem ser mesclados como:
    // "Meta 1", "Meta1", "M1", "Meta R$ 1", "Meta (1)", "Meta 01", "Meta Fat 1", "Planejado 1"
    else if (
      /(meta\s*(?:r\$|fat)?\s*0?1\b|\bm1\b|meta_1|planejado\s*1)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('realiz')
    ) {
      if (!mapeamento.meta_1) mapeamento.meta_1 = col
    } else if (
      /(meta\s*(?:r\$|fat)?\s*0?2\b|\bm2\b|meta_2|planejado\s*2)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('realiz')
    ) {
      if (!mapeamento.meta_2) mapeamento.meta_2 = col
    } else if (
      /(meta\s*(?:r\$|fat)?\s*0?3\b|\bm3\b|meta_3|planejado\s*3)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('realiz') &&
      !c.includes('fat.*real')
    ) {
      if (!mapeamento.meta_3) mapeamento.meta_3 = col
    } else if (/(meta\s*mec|\bmec\b)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.meta_mec) mapeamento.meta_mec = col
    } else if (/(meta\s*cacau|\bcacau\b)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.meta_cacau) mapeamento.meta_cacau = col
    }
    // 3. Faturamento Realizado / Venda Realizada / Realizado
    // ATENÇÃO: NUNCA classificar como realizado_faturamento se o cabeçalho tiver 'meta', 'm3', 'm1', 'm2', 'ticket', 'tm', 'desc', 'peça', 'pm', 'pin'
    else if (
      (/(realizado.*fat|fat.*realizado|fat.*liq|faturamento.*real|venda\s*realizada|fat\s*r\$)/i.test(
        c,
      ) ||
        (/(realizado|faturamento|fat\b)/i.test(c) &&
          !c.includes('meta') &&
          !c.includes('m1') &&
          !c.includes('m2') &&
          !c.includes('m3') &&
          !c.includes('planejado'))) &&
      !c.includes('%') &&
      !c.includes('anterior') &&
      !c.includes('ant') &&
      !c.includes('ticket') &&
      !c.includes('tm') &&
      !c.includes('desc') &&
      !c.includes('pec') &&
      !c.includes('peç') &&
      !c.includes('vol') &&
      !c.includes('pm') &&
      !c.includes('pa') &&
      !c.includes('pin')
    ) {
      if (!mapeamento.realizado_faturamento) mapeamento.realizado_faturamento = col
    }
    // 4. Tickets
    else if (/(meta.*ticket|meta.*tiquete)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.meta_tickets) mapeamento.meta_tickets = col
    } else if (
      /(qtd.*ticket|quantidade.*ticket|tíquetes|tickets|ticket\s*total)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('médio') &&
      !c.includes('medio')
    ) {
      if (!mapeamento.realizado_tickets) mapeamento.realizado_tickets = col
    }
    // 5. Descontos (% e Valor R$) - Testar antes de TM para evitar falsos positivos
    // Suporta: % Desconto, Desconto %, % Desc, Perc Desc, Desconto R$, Desc R$, etc.
    // Também se a coluna for em fração decimal na planilha (0.012 -> 1.2%)
    else if (
      /(desconto.*%|%\s*desconto|perc.*desc|desc.*%|%\s*desc)/i.test(c) ||
      (c.includes('%') && (c.includes('desc') || c.includes('desconto')))
    ) {
      if (!mapeamento.realizado_desconto_percentual) mapeamento.realizado_desconto_percentual = col
    } else if (/(desconto|desc)/i.test(c) && !c.includes('%')) {
      if (!mapeamento.realizado_desconto_valor) mapeamento.realizado_desconto_valor = col
    }
    // 6. Ticket Médio (TM)
    // Na Under Down e outras abas, TM Realizado pode vir como: TM, TM Real, Ticket Medio, Ticket Médio, TM (R$)
    else if (
      /(ticket\s*m[eé]dio|ticket\s*medio|\btm\b)/i.test(c) &&
      !c.includes('%') &&
      !c.includes('desc')
    ) {
      if (c.includes('meta')) {
        if (!mapeamento.meta_tm) mapeamento.meta_tm = col
      } else {
        if (!mapeamento.realizado_tm) mapeamento.realizado_tm = col
      }
    }
    // 7. Volume de Peças (Havaianas / Under Down / Geral)
    // Suporta 'pin', 'volume pin', 'vol pin', 'volume', 'peças', 'pares', 'qtd peças', 'pin realizado', 'meta pin'
    else if (
      /(volume|pin\b|peças|pecas|pares|qtd\s*(pe[cç]as|pares))/i.test(c) &&
      !c.includes('%')
    ) {
      if (c.includes('meta') || c.includes('plan')) {
        if (!mapeamento.meta_volume) mapeamento.meta_volume = col
      } else {
        // Se já tiver mapeamento de volume mas a nova for explicitamente 'pin' (específica Havaianas)
        if (!mapeamento.realizado_volume || c.includes('pin')) {
          mapeamento.realizado_volume = col
        }
      }
    }
    // 8. Preço Médio (PM) (Havaianas)
    else if (/(pm\b|pre[cç]o\s*m[eé]dio|preco\s*medio)/i.test(c) && !c.includes('%')) {
      if (c.includes('meta')) {
        if (!mapeamento.meta_pm) mapeamento.meta_pm = col
      } else {
        if (!mapeamento.realizado_pm) mapeamento.realizado_pm = col
      }
    }
    // 9. P/A - Peças por Atendimento (Havaianas)
    else if (/(p\/a|\bpa\b|pe[cç]as\s*por\s*atendimento)/i.test(c) && !c.includes('%')) {
      if (c.includes('meta')) {
        if (!mapeamento.meta_pa) mapeamento.meta_pa = col
      } else {
        if (!mapeamento.realizado_pa) mapeamento.realizado_pa = col
      }
    }
  }

  return mapeamento
}

/**
 * Processa as linhas brutas mapeando para o formato LinhaMetaImportada com validação resiliente
 */
export function processarLinhasMapeadas(
  linhasBrutas: Record<string, any>[],
  mapeamento: Record<string, string>,
  anoPadrao: number,
  loja?: Loja,
  abaOrigem = '',
): LinhaMetaImportada[] {
  const resultado: LinhaMetaImportada[] = []

  let index = 0
  for (const raw of linhasBrutas) {
    index++
    const erros: string[] = []
    const avisos: string[] = []

    // 1. Descobrir ano e mês
    // Prioridade de Ano:
    // A) Ano detectado no bloco (__ANO_BLOCO__)
    // B) Ano explícito na coluna de ano mapeada ou presente na linha
    // C) Ano extraído da string da competência (ex: "2023 Jan", "Jan/24", "2024-05")
    // D) Ano padrão passado (apenas se nenhum bloco/ano for detectado)
    let ano = raw.__ANO_BLOCO__ ? Number(raw.__ANO_BLOCO__) : 0
    let mes = 0

    const campoComp = mapeamento.competencia ? raw[mapeamento.competencia] : null
    let campoAno = mapeamento.ano ? raw[mapeamento.ano] : null

    // Se não há mapeamento explícito de coluna 'ano', verificar se existe alguma coluna chamada 'ano' no objeto
    if ((campoAno === null || campoAno === undefined || campoAno === '') && raw) {
      const chaveAno = Object.keys(raw).find(
        (k) => /^ano\b/i.test(k.trim()) && !/ant/i.test(k) && k !== '__ANO_BLOCO__',
      )
      if (chaveAno) {
        campoAno = raw[chaveAno]
      }
    }

    if (campoAno !== null && campoAno !== undefined && campoAno !== '') {
      const a = parseInt(String(campoAno).trim(), 10)
      if (!isNaN(a) && a >= 2000 && a <= 2100) ano = a
    }

    // Verificar se qualquer coluna da linha contém menção a Total, Soma, Média, Acumulado
    const valoresLinhaStr = Object.values(raw).map((v) =>
      String(v || '')
        .trim()
        .toLowerCase(),
    )
    const ehLinhaTotal = valoresLinhaStr.some(
      (v) =>
        v === 'total' ||
        v === 'total geral' ||
        v === 'soma' ||
        v === 'média' ||
        v === 'media' ||
        v.startsWith('total ') ||
        v.startsWith('soma ') ||
        v.startsWith('acumulad') ||
        v.includes('subtotal') ||
        v === 'geral',
    )

    if (ehLinhaTotal) {
      continue
    }

    if (campoComp !== null && campoComp !== undefined && campoComp !== '') {
      const sComp = String(campoComp).trim().toLowerCase()
      // Se a competência for linha de total, ignorar silenciosamente sem gerar linha inválida de erro
      if (
        sComp.includes('total') ||
        sComp.includes('soma') ||
        sComp.includes('média') ||
        sComp.includes('media') ||
        sComp.includes('acumulad')
      ) {
        continue
      }

      const parsedMesAno = parseMesAno(campoComp, ano || anoPadrao)
      if (parsedMesAno) {
        // Se a competência trouxe um ano real (>= 2000), ela prevalece; caso contrário mantém o ano do bloco
        if (parsedMesAno.ano >= 2000) {
          ano = parsedMesAno.ano
        }
        mes = parsedMesAno.mes
      }
    } else if (index >= 1 && index <= 12) {
      // Se não tem coluna explícita, pode ser a ordem natural 1..12
      mes = index
    }

    // Se após todas as tentativas o ano ainda for 0, e anoPadrao não foi fornecido
    const anoNaoDetectavel = !ano || ano < 2000
    if (anoNaoDetectavel && anoPadrao) {
      // ATENÇÃO: De acordo com a tarefa, não assumir cegamente o ano vigente se o ano do bloco não for detectável.
      // Sinalizar explicitamente erro/aviso de ano não detectável para a pré-visualização.
      erros.push(
        `Ano do bloco não identificado para este mês (ano ausente ou não detectado na seção)`,
      )
      ano = anoPadrao
    } else if (anoNaoDetectavel) {
      erros.push(`Ano não identificado nesta seção da planilha`)
    }

    // Se não conseguiu identificar o mês, verificar se os valores de faturamento são zerados (linha em branco no fim da planilha)
    const getVal = (chave: string) => {
      const col = mapeamento[chave]
      return col ? parseNumeroBR(raw[col]) : 0
    }

    const meta_1 = arredondarPrecisao(getVal('meta_1'), 2)
    const meta_2 = arredondarPrecisao(getVal('meta_2'), 2)
    const meta_3 = arredondarPrecisao(getVal('meta_3'), 2)
    const meta_mec = arredondarPrecisao(getVal('meta_mec'), 2)
    const meta_cacau = arredondarPrecisao(getVal('meta_cacau'), 2)
    const meta_tickets = arredondarPrecisao(getVal('meta_tickets'), 0)
    const meta_tm = arredondarPrecisao(getVal('meta_tm'), 2)
    const meta_volume = arredondarPrecisao(getVal('meta_volume'), 0)
    const meta_pm = arredondarPrecisao(getVal('meta_pm'), 2)
    const meta_pa = arredondarPrecisao(getVal('meta_pa'), 2)

    const realizado_faturamento = arredondarPrecisao(getVal('realizado_faturamento'), 2)
    const realizado_tickets = arredondarPrecisao(getVal('realizado_tickets'), 0)
    let realizado_tm = arredondarPrecisao(getVal('realizado_tm'), 2)

    // Se TM veio zerado na coluna mas temos faturamento e tickets
    if (!realizado_tm && realizado_faturamento > 0 && realizado_tickets > 0) {
      realizado_tm = arredondarPrecisao(realizado_faturamento / realizado_tickets, 2)
    }

    const realizado_desconto_valor = arredondarPrecisao(getVal('realizado_desconto_valor'), 2)
    let rawDescPerc = getVal('realizado_desconto_percentual')

    // Se o desconto percentual veio como fração (ex.: 0.024 para 2.4% ou 0.05 para 5%), converter para porcentagem cheia
    if (rawDescPerc > 0 && rawDescPerc < 1) {
      rawDescPerc = rawDescPerc * 100
    }
    let realizado_desconto_percentual = arredondarPrecisao(rawDescPerc, 2)

    if (
      !realizado_desconto_percentual &&
      realizado_desconto_valor > 0 &&
      realizado_faturamento > 0
    ) {
      realizado_desconto_percentual = arredondarPrecisao(
        (realizado_desconto_valor / (realizado_faturamento + realizado_desconto_valor)) * 100,
        2,
      )
    }

    const realizado_volume = arredondarPrecisao(getVal('realizado_volume'), 0)
    let realizado_pm = arredondarPrecisao(getVal('realizado_pm'), 2)
    if (!realizado_pm && realizado_faturamento > 0 && realizado_volume > 0) {
      realizado_pm = arredondarPrecisao(realizado_faturamento / realizado_volume, 2)
    }

    let realizado_pa = arredondarPrecisao(getVal('realizado_pa'), 2)
    if (!realizado_pa && realizado_volume > 0 && realizado_tickets > 0) {
      realizado_pa = arredondarPrecisao(realizado_volume / realizado_tickets, 2)
    }

    const temAlgumDado =
      meta_1 > 0 ||
      meta_2 > 0 ||
      meta_3 > 0 ||
      meta_mec > 0 ||
      meta_cacau > 0 ||
      realizado_faturamento > 0 ||
      realizado_tickets > 0 ||
      realizado_volume > 0

    // Se for uma linha sem mês e sem dado nenhum, apenas pula
    if ((mes < 1 || mes > 12) && !temAlgumDado) {
      continue
    }

    if (mes < 1 || mes > 12) {
      erros.push(`Mês inválido ou não identificado na linha ${index}`)
    }

    // Se ano for menor que 2020 ou maior que 2035, alerta de validação
    if (ano < 2020 || ano > 2035) {
      erros.push(`Ano ${ano} fora do intervalo válido de histórico (2020-2035)`)
    }

    if (!temAlgumDado) {
      avisos.push('Mês com valores zerados (planejamento/realizado vazio)')
    }

    const competencia = `${ano}-${String(mes).padStart(2, '0')}`
    const mesNome = mes >= 1 && mes <= 12 ? MESES_NOMES[mes - 1] : `Mês ${mes}`

    resultado.push({
      idTemp: `import_${abaOrigem}_${ano}_${mes}_${Math.random().toString(36).substring(2, 6)}`,
      lojaId: loja?.id,
      lojaCodigo: loja?.codigo,
      lojaNome: loja?.nome,
      abaOrigem,
      ano,
      mes,
      competencia,
      mesNome,
      meta_1,
      meta_2,
      meta_3,
      meta_mec,
      meta_cacau,
      meta_tickets,
      meta_tm,
      meta_volume,
      meta_pm,
      meta_pa,
      realizado_faturamento,
      realizado_tickets,
      realizado_tm,
      realizado_desconto_valor,
      realizado_desconto_percentual,
      realizado_volume,
      realizado_pm,
      realizado_pa,
      statusValido: erros.length === 0,
      erros,
      avisos,
      valoresOriginais: raw,
    })
  }

  return resultado
}

/**
 * Processa TODAS as abas do workbook mapeando automaticamente cada loja detectada
 * Permite a importação global/consolidada em uma única operação
 */
export function processarTodasAbasLojas(
  abas: AbaPlanilhaMeta[],
  lojas: Loja[],
  modelos: MetaModeloOperacao[],
  anoPadrao: number,
): ResultadoParsePlanilhaMetas {
  const consolidadoLojas: ConsolidadoPorLoja[] = []
  const abasSemLoja: string[] = []
  const todasLinhasMapeadas: LinhaMetaImportada[] = []
  let colunasDetectadasGeral: string[] = []

  for (const aba of abas) {
    const loja = aba.lojaDetectada || reconciliarAbaComLoja(aba.nome, lojas)
    if (!loja) {
      abasSemLoja.push(aba.nome)
      continue
    }

    // Descobre o modelo padrão para a loja
    const cod = (loja.codigo || '').toUpperCase()
    const seg = (loja.segmento || '').toLowerCase()
    let codModelo: CodigoModeloOperacao = 'cacau_pingo'
    if (cod.includes('03') || cod.includes('UNDER') || seg.includes('multimarcas')) {
      codModelo = 'under_down'
    } else if (
      cod.includes('04') ||
      cod.includes('09') ||
      cod.includes('10') ||
      seg.includes('havaianas')
    ) {
      codModelo = 'havaianas'
    }

    // Se a aba foi dividida em blocos com cabeçalhos/colunas próprios, processamos bloco a bloco
    // para garantir o mapeamento perfeito e o ano exato de cada bloco!
    let linhas: LinhaMetaImportada[] = []

    if (aba.blocos && aba.blocos.length > 0) {
      for (const bloco of aba.blocos) {
        const mapBloco = autoMapearColunas(bloco.colunas, codModelo)
        const anoBloco = bloco.anoDetectado || anoPadrao
        const linhasBloco = processarLinhasMapeadas(
          bloco.linhasBrutas,
          mapBloco,
          anoBloco,
          loja,
          aba.nome,
        )
        linhas.push(...linhasBloco)
      }
    } else {
      const mapeamento = autoMapearColunas(aba.colunas, codModelo)
      linhas = processarLinhasMapeadas(aba.linhasBrutas, mapeamento, anoPadrao, loja, aba.nome)
    }

    if (linhas.length > 0) {
      colunasDetectadasGeral = Array.from(new Set([...colunasDetectadasGeral, ...aba.colunas]))

      const validas = linhas.filter((l) => l.statusValido)
      const erros = linhas.filter((l) => !l.statusValido)
      const anos = Array.from(new Set(linhas.map((l) => l.ano))).sort()
      const comps = Array.from(new Set(linhas.map((l) => l.competencia))).sort()

      const totalFat = validas.reduce((acc, l) => acc + (l.realizado_faturamento || 0), 0)
      const totalM1 = validas.reduce((acc, l) => acc + (l.meta_1 || 0), 0)

      // Detecção de Outliers e Anomalias (ex.: linha de total/trimestre lida como mês normal)
      const outliers: { competencia: string; motivo: string; valor: number }[] = []
      const mediaM1 = validas.length > 0 ? totalM1 / validas.length : 0

      for (const lin of validas) {
        // Se a meta_1 for > 3.2x a média dos meses da loja e houver pelo menos 4 meses no ano
        if (validas.length >= 4 && mediaM1 > 0 && (lin.meta_1 || 0) > mediaM1 * 3.2) {
          const motivo = `Valor muito acima da média (R$ ${Math.round(lin.meta_1 || 0).toLocaleString('pt-BR')} vs média R$ ${Math.round(mediaM1).toLocaleString('pt-BR')}) - provável linha de total/soma anual`
          lin.avisos.push(`Alerta de anomalia/outlier: ${motivo}`)
          outliers.push({
            competencia: lin.competencia,
            motivo,
            valor: lin.meta_1 || 0,
          })
        }
      }

      consolidadoLojas.push({
        loja,
        abaNome: aba.nome,
        linhas,
        linhasValidasCount: validas.length,
        linhasComErroCount: erros.length,
        competencias: comps,
        anosDetectados: anos,
        totalFaturamentoRealizado: totalFat,
        totalMeta1: totalM1,
        modeloOperacao: codModelo,
        outliersDetectados: outliers,
      })

      todasLinhasMapeadas.push(...linhas)
    }
  }

  const linhasValidasCount = todasLinhasMapeadas.filter((l) => l.statusValido).length
  const linhasComErroCount = todasLinhasMapeadas.filter((l) => !l.statusValido).length

  return {
    abas,
    linhasMapeadas: todasLinhasMapeadas,
    colunasDetectadas: colunasDetectadasGeral,
    linhasValidasCount,
    linhasComErroCount,
    consolidadoLojas,
    abasSemLoja,
  }
}
